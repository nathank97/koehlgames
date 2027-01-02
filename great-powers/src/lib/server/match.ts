/**
 * Running a match: loading it, moving the clock on, resolving turns, and everything the computers do.
 *
 * Safety: every change to a game names the version it was based on and is written as one statement. If somebody else got
 * there first nothing is written, and the work is done again on the newer game. So a turn can't be resolved twice, however
 * many browsers, phones and clock messages arrive at the same moment.
 */
import { randomInt } from "node:crypto";
import { POWERS, POWER_INFO, type Power } from "../map/provinces";
import { centerCount, closedProvinces, groupsNow, idlePowers, isAlive, leaders, mustAct, newBoard, resolveBuilds, resolveMovement, resolveRetreats, seasonName, winner, type Ending } from "../engine/game";
import { checkOrder, unitMap } from "../engine/legal";
import { provOf } from "../map/provinces";
import type { AnyOrder, Board, BuildOrder, Order, Report, RetreatOrder } from "../engine/types";
import { deadline, hasWriting, minutesFor, type Config, type Stage } from "../game/config";
import { PERSONALITIES, newMemory, remember, type Memory } from "../ai/memory";
import { decideBuilds, decideOrders, decideRetreats } from "../ai/decide";
import { holdTalks } from "../ai/council";
import { callsForDraw } from "../ai/talk";
import type { View } from "../ai/talk";
import { q, J, type Row } from "./db";
import { wakeAt } from "./wake";
import { notify } from "./push";

export interface Game {
  id: string; code: string; name: string; status: "lobby" | "active" | "over"; config: Config; board: Board | null; version: number; phaseNo: number; stage: Stage | null;
  phaseStart: number | null; deadline: number | null; endsAt: number | null; paused: { until: number | null; left: number | null } | null; host: string; seed: number; ending: (Ending & { at: number }) | null; next: string | null; updated: number;
}
export interface Seat { power: Power; player: string | null; level: Config["ai"] | null; missed: number; takeover: boolean; firstMsg: number; invite: string | null }

const ms = (x: unknown) => (x ? new Date(x as string).getTime() : null);
export const toGame = (r: Row): Game => ({
  id: r.id as string, code: r.code as string, name: r.name as string, status: r.status as Game["status"], config: r.config as Config, board: r.board as Board | null, version: Number(r.version), phaseNo: Number(r.phase_no), stage: r.stage as Stage | null,
  phaseStart: ms(r.phase_start), deadline: ms(r.deadline), endsAt: ms(r.ends_at), paused: r.paused as Game["paused"], host: r.host as string, seed: Number(r.seed), ending: r.ending as Game["ending"], next: r.next_game as string | null, updated: ms(r.updated_at)!,
});
export async function loadGame(id: string): Promise<Game | null> { const [r] = await q(`select * from $S.games where id = $1`, [id]); return r ? toGame(r) : null; }
export async function loadSeats(id: string): Promise<Seat[]> {
  const rows = await q(`select * from $S.seats where game_id = $1`, [id]);
  return rows.map((r) => ({ power: r.power as Power, player: r.player_id as string | null, level: r.level as Seat["level"], missed: Number(r.missed), takeover: !!r.takeover, firstMsg: Number(r.first_msg), invite: r.invite as string | null })).sort((a, b) => POWERS.indexOf(a.power) - POWERS.indexOf(b.power));
}
export const isHuman = (s: Seat) => !!s.player && !s.takeover;
export const convId = (game: string, a: Power, b: Power) => `${game}:${[a, b].sort().join("-")}`;
export const publicConv = (game: string) => `${game}:all`;
/** Two-player game: Italy's seat goes to whoever it joined. */
export const ownerOf = (g: Game, seats: Seat[], p: Power): Seat | undefined => {
  const s = seats.find((x) => x.power === p);
  if (p === "italy" && g.config.variant === "two" && g.board?.italyJoined !== undefined && g.board.year >= 1915) { const lead = groupsNow(g.board, "two")[g.board.italyJoined][0], b = seats.find((x) => x.power === lead); return b && s ? { ...s, player: b.player, takeover: b.takeover, missed: b.missed } : s; }
  return s;
};
export const powersOf = (g: Game, seats: Seat[], player: string): Power[] => POWERS.filter((p) => ownerOf(g, seats, p)?.player === player);

export const canTalk = (g: Game, powers: Power[]) => g.status === "over" || (g.status === "active" && !!g.board && (g.config.talkAlways || (g.board.phase === "movement" && g.stage === "talk")) && (g.config.ghosts || powers.some((p) => isAlive(g.board!, p))));

// ---- the computers' restricted view ----

export async function recentReports(id: string, n = 8): Promise<Report[]> { const rows = await q(`select report from $S.history where game_id = $1 order by phase_no desc limit $2`, [id, n]); return rows.map((r) => r.report as Report).reverse(); }
export async function memories(id: string): Promise<Partial<Record<Power, { data: Memory; v: number }>>> { const rows = await q(`select power, data, v from $S.memory where game_id = $1`, [id]); return Object.fromEntries(rows.map((r) => [r.power, { data: r.data as Memory, v: Number(r.v) }])); }
/** The only thing handed to the AI. It is made from the public board, revealed turns and that country's own memory. */
export function viewFor(g: Game, p: Power, memory: Memory, recent: Report[], seats: Seat[]): View {
  const o = ownerOf(g, seats, p)?.player;
  return { me: p, board: g.board!, variant: g.config.variant, recent, memory, family: o ? powersOf(g, seats, o) : undefined };
}
export const freshMemory = (g: Game, p: Power, s?: Seat): Memory => newMemory(p, PERSONALITIES[(g.seed + POWERS.indexOf(p) * 3 + (g.seed >> (POWERS.indexOf(p) + 2))) % 7], s?.level ?? g.config.ai, g.seed + POWERS.indexOf(p) * 101);

// ---- starting ----

export async function startMatch(g: Game, groups: { powers: Power[]; player: string | null }[]): Promise<boolean> {
  const c = g.config, board = newBoard(c.variant), now = Date.now(), stage: Stage = "talk", due = deadline(now, minutesFor(c, stage, true), c);
  const seats: Seat[] = groups.flatMap((x) => x.powers.map((power) => ({ power, player: x.player, level: x.player ? null : c.aiBy[power] ?? c.ai, missed: 0, takeover: false, firstMsg: 0, invite: null })));
  for (const p of idlePowers(board, c.variant)) if (!seats.some((s) => s.power === p)) seats.push({ power: p, player: null, level: null, missed: 0, takeover: false, firstMsg: 0, invite: null });
  const game: Game = { ...g, board, status: "active", phaseNo: 1, stage };
  const live = POWERS.filter((p) => !idlePowers(board, c.variant).includes(p) || c.variant === "two");
  const mem = seats.filter((s) => !s.player && s.level).map((s) => ({ power: s.power, data: freshMemory(game, s.power, s) }));
  const talk = talks(game, seats, Object.fromEntries(mem.map((m) => [m.power, m.data])), []);
  const convs = [{ id: publicConv(g.id), kind: "public", members: live }, ...live.flatMap((a, i) => live.slice(i + 1).map((b) => ({ id: convId(g.id, a, b), kind: "private", members: [a, b] })))];
  const done = await q(`with g as (update $S.games set status = 'active', board = $3::json, phase_no = 1, stage = $4, phase_start = now(), deadline = $5, ends_at = $6, version = version + 1, updated_at = now() where id = $1 and version = $2 and status = 'lobby' returning id),
    s as (insert into $S.seats (game_id, power, player_id, level) select g.id, x.power, x.player, x.level from g, json_to_recordset($7::json) as x(power text, player text, level text)),
    m as (insert into $S.memory (game_id, power, data) select g.id, x.power, x.data from g, json_to_recordset($8::json) as x(power text, data json)),
    c as (insert into $S.convs (id, game_id, kind, members) select x.id, g.id, x.kind, array(select json_array_elements_text(x.members)) from g, json_to_recordset($9::json) as x(id text, kind text, members json)),
    t as (insert into $S.msgs (game_id, conv_id, sender, body, season, proposal, status) select g.id, x.conv, x.sender, x.body, $10, x.proposal, x.status from g, json_to_recordset($11::json) as x(conv text, sender text, body text, proposal json, status text))
    select id from g`,
    [g.id, g.version, J(board), stage, iso(due), iso(c.matchHours ? now + c.matchHours * 3600000 : null), J(seats), J(mem.map((m) => ({ power: m.power, data: talk.memory[m.power] ?? m.data }))), J(convs), seasonName(board), J(talk.msgs)]);
  if (!done.length) return false;
  await plan(g.id, 1, now, due);
  return true;
}
const iso = (t: number | null) => (t === null ? null : new Date(t).toISOString());
/** Books the callbacks for a window: its end, and a reminder before it. */
async function plan(id: string, phaseNo: number, start: number, due: number | null) {
  if (!due) return;
  await wakeAt({ gameId: id, phaseNo, kind: "deadline" }, due);
  const len = due - start, lead = len >= 6 * 3600000 ? 2 * 3600000 : len >= 3600000 ? len / 4 : 0;
  if (lead) await wakeAt({ gameId: id, phaseNo, kind: "remind" }, due - lead);
}

interface TalkRow { conv: string; sender: Power; body: string; proposal: unknown; status: string | null }
function talks(g: Game, seats: Seat[], mem: Partial<Record<Power, Memory>>, recent: Report[]): { msgs: TalkRow[]; memory: Partial<Record<Power, Memory>>; draw: Power[] } {
  const views: Partial<Record<Power, View>> = {}, b = g.board!, idle = idlePowers(b, g.config.variant);
  for (const p of POWERS) { const s = ownerOf(g, seats, p); if (s && !isHuman(s) && mem[p] && isAlive(b, p) && !idle.includes(p)) views[p] = viewFor(g, p, mem[p]!, recent, seats); }
  const humans = POWERS.filter((p) => { const s = ownerOf(g, seats, p); return s && isHuman(s) && isAlive(b, p) && !idle.includes(p); });
  const spoken = holdTalks(views, humans, humans.length > 2 ? 3 : 4);
  // the first country to call for a draw says so in front of everybody; others who want one just vote
  const calls = humans.length ? POWERS.flatMap((p) => { const text = views[p] && callsForDraw(views[p]!); return text ? [{ p, text }] : []; }) : [];
  return { draw: calls.map((c) => c.p), msgs: [...spoken.map((m) => ({ conv: convId(g.id, m.from, m.to), sender: m.from, body: m.text, proposal: m.proposal ?? null, status: m.status ?? null })), ...calls.slice(0, 1).map((c) => ({ conv: publicConv(g.id), sender: c.p, body: c.text, proposal: null, status: null }))], memory: Object.fromEntries(Object.entries(views).map(([p, v]) => [p, v!.memory])) };
}

// ---- moving on ----

/** Countries whose player still has to do something before the turn can end. */
export const waitingFor = (g: Game, seats: Seat[], final: Set<Power>): Power[] => (g.board ? mustAct(g.board, g.config.variant).filter((p) => { const s = ownerOf(g, seats, p); return s && isHuman(s) && !final.has(p); }) : []);

/**
 * Brings a game up to date: ends windows that ran out, resolves turns everybody finished, resumes after a pause.
 * Safe to call from anywhere, any number of times.
 * @param push also play a turn that only computers are left in (a beaten player watching on)
 */
export async function reconcile(id: string, push = false): Promise<Game | null> {
  for (let i = 0; i < 14; i++) {
    const g = await loadGame(id);
    if (!g || g.status !== "active" || !g.board) return g;
    const now = Date.now();
    if (g.paused) {
      if (!g.paused.until || g.paused.until > now) return g;
      await resume(g); continue;
    }
    if (g.endsAt && g.endsAt <= now) { await finish(g, leaders(g.board, g.config.variant, "time-limit")); continue; }
    const seats = await loadSeats(id), rows = await q(`select power, final from $S.orders where game_id = $1 and phase_no = $2`, [id, g.phaseNo]);
    const final = new Set(rows.filter((r) => r.final).map((r) => r.power as Power)), wait = waitingFor(g, seats, final), acting = mustAct(g.board, g.config.variant).filter((p) => { const s = ownerOf(g, seats, p); return s && isHuman(s); });
    const late = g.deadline !== null && g.deadline <= now;
    if (late && g.stage === "talk" && hasWriting(g.config) && wait.length) { await closeTalks(g); continue; }
    if (late) { await resolve(g, seats, true); continue; }
    if (acting.length ? !wait.length && g.config.early : g.board.phase !== "movement" || push) { await resolve(g, seats, false); push = false; continue; }
    return g;
  }
  return loadGame(id);
}

async function closeTalks(g: Game) {
  const now = Date.now(), due = deadline(now, minutesFor(g.config, "orders", false), g.config);
  const r = await q(`update $S.games set stage = 'orders', phase_start = now(), deadline = $3, version = version + 1, updated_at = now() where id = $1 and version = $2 returning id`, [g.id, g.version, iso(due)]);
  if (r.length && due) await wakeAt({ gameId: g.id, phaseNo: g.phaseNo, kind: "deadline" }, due);
}
async function resume(g: Game) {
  const due = g.paused!.left === null ? null : Date.now() + g.paused!.left;
  const r = await q(`update $S.games set paused = null, phase_start = now(), deadline = $3, version = version + 1, updated_at = now() where id = $1 and version = $2 returning id`, [g.id, g.version, iso(due)]);
  if (r.length && due) await wakeAt({ gameId: g.id, phaseNo: g.phaseNo, kind: "deadline" }, due);
}
export async function pause(g: Game, until: number) {
  const left = g.deadline ? Math.max(60000, g.deadline - Date.now()) : null;
  const r = await q(`with g as (update $S.games set paused = $3::json, deadline = null, version = version + 1, updated_at = now() where id = $1 and version = $2 returning id), v as (delete from $S.votes where game_id in (select id from g) and (kind like 'pause%' or kind = 'resume')) select id from g`, [g.id, g.version, J({ until, left })]);
  if (r.length) await wakeAt({ gameId: g.id, phaseNo: g.phaseNo, kind: "deadline" }, until);
}
export async function unpause(g: Game) { if (g.paused) { await q(`delete from $S.votes where game_id = $1 and kind = 'resume'`, [g.id]); await resume(g); } }

export async function finish(g: Game, e: Ending): Promise<boolean> {
  const r = await q(`update $S.games set status = 'over', ending = $3::json, deadline = null, stage = null, version = version + 1, updated_at = now() where id = $1 and version = $2 and status = 'active' returning id`, [g.id, g.version, J({ ...e, at: Date.now() })]);
  if (r.length) { const seats = await loadSeats(g.id); await notify(seats.flatMap((s) => (s.player ? [s.player] : [])), "turns", g.id, g.name, endText(e)); }
  return r.length > 0;
}
export const endText = (e: Ending) => `${e.winners.map((p) => POWER_INFO[p].name).join(" and ")} ${e.reason === "draw" ? "share a draw" : e.winners.length > 1 ? "share the win" : "wins"}.`;

/** Plays out the current phase with whatever orders are in, and opens the next one. */
async function resolve(g: Game, seats: Seat[], late: boolean): Promise<boolean> {
  const b = g.board!, v = g.config.variant, acting = mustAct(b, v);
  const [rows, mem, recent] = await Promise.all([q(`select power, draft, submitted, final from $S.orders where game_id = $1 and phase_no = $2`, [g.id, g.phaseNo]), memories(g.id), recentReports(g.id)]);
  const given: Partial<Record<Power, AnyOrder[]>> = {}, seatUpdates: { power: Power; missed: number; takeover: boolean }[] = [], memory: Partial<Record<Power, Memory>> = Object.fromEntries(Object.entries(mem).map(([p, m]) => [p, m!.data]));
  for (const p of acting) {
    const s = ownerOf(g, seats, p);
    if (s && isHuman(s)) {
      const r = rows.find((x) => x.power === p), list = (r?.submitted ?? (g.config.missed === "draft" || !late ? r?.draft : null)) as AnyOrder[] | null | undefined;
      if (list?.length) { given[p] = list; if (s.missed && b.phase === "movement") seatUpdates.push({ power: p, missed: 0, takeover: false }); }
      else if (late && b.phase === "movement" && !r?.final) { const missed = s.missed + 1; seatUpdates.push({ power: p, missed, takeover: g.config.takeover > 0 && missed >= g.config.takeover }); }
      continue;
    }
    memory[p] ??= freshMemory(g, p, s);
    const view = viewFor(g, p, memory[p]!, recent, seats);
    given[p] = b.phase === "movement" ? decideOrders(view) : b.phase === "retreats" ? decideRetreats(view) : decideBuilds(view);
  }
  const byUnit = <T extends AnyOrder>() => { const o: Record<string, T> = {}; for (const p of acting) for (const x of given[p] ?? []) if ("unit" in x && ownsUnit(b, p, x.unit)) o[x.unit] = x as T; return o; };
  const coin = () => randomInt(1000) / 1000;
  const r = b.phase === "movement" ? resolveMovement(b, byUnit<Order>(), v, coin) : b.phase === "retreats" ? resolveRetreats(b, byUnit<RetreatOrder>(), v, coin) : resolveBuilds(b, given as Partial<Record<Power, BuildOrder[]>>, v);
  const fallDone = b.season === "fall" && b.phase !== "builds" && r.board.phase !== "retreats";
  let end: Ending | null = fallDone ? winner(r.board, v) : null;
  if (!end && fallDone && g.config.endYear && b.year >= g.config.endYear) end = leaders(r.board, v, "turn-limit");
  for (const u of seatUpdates) if (u.takeover && !memory[u.power]) memory[u.power] = freshMemory(g, u.power);
  for (const p of POWERS) if (memory[p]) memory[p] = remember(memory[p]!, p, r.report);
  const next: Game = { ...g, board: r.board, phaseNo: g.phaseNo + 1, stage: r.board.phase === "movement" ? "talk" : (r.board.phase as Stage) };
  const nextSeats = seats.map((s) => ({ ...s, ...(seatUpdates.find((u) => u.power === s.power) ?? {}) }));
  let msgs: TalkRow[] = [], draw: Power[] = [];
  if (!end && r.board.phase === "movement") { const t = talks(next, nextSeats, memory, [...recent.slice(-7), r.report]); msgs = t.msgs; draw = t.draw; Object.assign(memory, t.memory); }
  const now = Date.now(), due = end ? null : deadline(now, minutesFor(g.config, next.stage!, false), g.config);
  const done = await q(`with g as (update $S.games set board = $3::json, version = version + 1, phase_no = $4, stage = $5, phase_start = now(), deadline = $6, status = $7, ending = $8::json, updated_at = now() where id = $1 and version = $2 and status = 'active' returning id),
    h as (insert into $S.history (game_id, phase_no, report) select id, $9, $10::json from g),
    m as (insert into $S.memory (game_id, power, data) select g.id, x.power, x.data from g, json_to_recordset($11::json) as x(power text, data json) on conflict (game_id, power) do update set data = excluded.data, v = $S.memory.v + 1),
    s as (update $S.seats t set missed = x.missed, takeover = x.takeover from g, json_to_recordset($12::json) as x(power text, missed int, takeover boolean) where t.game_id = g.id and t.power = x.power),
    t as (insert into $S.msgs (game_id, conv_id, sender, body, season, proposal, status) select g.id, x.conv, x.sender, x.body, $13, x.proposal, x.status from g, json_to_recordset($14::json) as x(conv text, sender text, body text, proposal json, status text)),
    o as (update $S.msgs set status = 'expired', rev = nextval('$S.msg_rev'), changed_at = now() where game_id in (select id from g) and status = 'open' and $15),
    w as (delete from $S.votes where game_id in (select id from g) and kind = 'draw')
    select id from g`,
    [g.id, g.version, J(r.board), next.phaseNo, end ? null : next.stage, iso(due), end ? "over" : "active", end ? J({ ...end, at: now }) : null, g.phaseNo, J(r.report), J(Object.entries(memory).map(([power, data]) => ({ power, data }))), J(seatUpdates), seasonName(r.board), J(msgs), b.phase === "movement"]);
  if (!done.length) return false;
  // after the turn, because the turn itself clears the old votes
  if (draw.length) await q(`with v as (insert into $S.votes (game_id, kind, voter, value) select $1, 'draw', x, true from unnest($2::text[]) x on conflict (game_id, kind, voter) do nothing) update $S.games set version = version + 1 where id = $1`, [g.id, draw]);
  await plan(g.id, next.phaseNo, now, due);
  const people = (ps: Power[]) => ps.flatMap((p) => { const s = ownerOf(next, nextSeats, p); return s && isHuman(s) ? [s.player!] : []; });
  if (end) await notify(nextSeats.flatMap((s) => (s.player ? [s.player] : [])), "turns", g.id, g.name, endText(end));
  else if (!g.config.solo) await notify(people(mustAct(r.board, v)), "turns", g.id, `${g.name}: ${seasonName(r.board)}`, r.board.phase === "movement" ? "The last turn is in. Your orders are needed." : r.board.phase === "retreats" ? "One of your units must retreat." : "You have builds or removals to choose.");
  return true;
}
const ownsUnit = (b: Board, p: Power, prov: string) => b.units.some((u) => u.power === p && provOf(u.loc) === prov) || b.dislodged.some((d) => d.unit.power === p && provOf(d.unit.loc) === prov);

/** Checks a list of orders against the rules. Talks only about the player's own orders and the visible board. */
export function problems(g: Game, p: Power, list: AnyOrder[]): { unit: string; reason: string }[] {
  const b = g.board!; if (b.phase !== "movement") return [];
  const map = unitMap(b.units), closed = closedProvinces(b, g.config.variant), out: { unit: string; reason: string }[] = [];
  for (const o of list) { const c = checkOrder(map, p, o as Order, closed); if (!c.ok) out.push({ unit: (o as Order).unit, reason: c.reason }); }
  return out;
}
export const strength = (b: Board, ps: Power[]) => ps.reduce((n, p) => n + centerCount(b, p), 0);
/** Called by the clock queue. */
export async function remind(id: string, phaseNo: number) {
  const g = await loadGame(id); if (!g || g.status !== "active" || g.phaseNo !== phaseNo || !g.deadline || g.paused) return;
  const seats = await loadSeats(id), rows = await q(`select power from $S.orders where game_id = $1 and phase_no = $2 and (final or submitted is not null)`, [id, phaseNo]), done = new Set(rows.map((r) => r.power as Power));
  const mins = Math.round((g.deadline - Date.now()) / 60000);
  await notify(waitingFor(g, seats, done).map((p) => ownerOf(g, seats, p)!.player!), "deadlines", id, `${g.name}: ${seasonName(g.board!)}`, `About ${mins >= 90 ? `${Math.round(mins / 60)} hours` : `${mins} minutes`} left to hand in your orders.`);
}
