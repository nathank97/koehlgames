/** Everything a player can do in a match. Each action checks who is asking before it does anything. */
import { randomInt } from "node:crypto";
import { POWERS, POWER_INFO, provOf, PROVINCES, type Power } from "../map/provinces";
import { VARIANTS } from "../engine/variants";
import { isAlive, mustAct, seasonName } from "../engine/game";
import type { AnyOrder } from "../engine/types";
import { cleanConfig, type Config } from "../game/config";
import type { PlanMark } from "../game/types";
import { cleanProposal, describeProposal, seasonIndex, type Proposal } from "../diplomacy/proposals";
import { accepted, answerProposal, answerText, voteDraw, type Reply } from "../ai/talk";
import type { Memory } from "../ai/memory";
import { Refused, code, newId, type Player } from "./auth";
import { J, q } from "./db";
import { canTalk, finish, isHuman, loadGame, loadSeats, memories, ownerOf, pause, powersOf, problems, publicConv, recentReports, reconcile, startMatch, unpause, viewFor, waitingFor, type Game, type Seat } from "./match";
import { notify } from "./push";

type In = Record<string, unknown>;
const text = (x: unknown, n: number) => String(x ?? "").replace(/[\u0000-\u0008\u000b-\u001f]/g, "").trim().slice(0, n);

// ---- making and joining ----

export async function createMatch(p: Player, body: In): Promise<string> {
  const solo = body.solo === true, config: Config = { ...cleanConfig(body.config), solo };
  if (solo) { config.variant = "standard"; config.speed = "untimed"; }
  const [{ n }] = await q<{ n: string }>(`select count(*) as n from $S.games where host = $1 and created_at > now() - interval '1 day'`, [p.id]);
  if (Number(n) >= 40) throw new Refused("That's a lot of new games for one day. Try again tomorrow.", 429);
  const id = newId(9), name = text(body.name, 40) || (solo ? "Solo campaign" : `${p.name}'s game`), want = POWERS.includes(body.power as Power) ? POWERS.indexOf(body.power as Power) : null;
  for (let i = 0; ; i++) {
    try {
      await q(`with g as (insert into $S.games (id, code, name, config, host, seed) values ($1, $2, $3, $4::json, $5, $6) returning id) insert into $S.members (game_id, player_id, want, ready) select id, $5, $7, $8 from g`, [id, code(6), name, J(config), p.id, randomInt(2 ** 30), want, solo]);
      break;
    } catch (e) { if (i > 4 || (e as { code?: string }).code !== "23505") throw e; } // room code taken, draw another
  }
  if (solo) await begin((await loadGame(id))!);
  return id;
}

async function members(id: string) { const r = await q(`select player_id, want, ready from $S.members where game_id = $1 order by joined_at, player_id`, [id]); return r.map((m) => ({ id: m.player_id as string, want: m.want as number | null, ready: !!m.ready })); }

async function begin(g: Game) {
  const v = VARIANTS[g.config.variant], people = await members(g.id);
  if (g.config.variant !== "standard" && people.length !== v.players) throw new Refused(`This arrangement needs exactly ${v.players} players.`);
  const slots: (string | null)[] = v.groups.map(() => null), left = [...people];
  if (g.config.assign !== "random" || g.config.solo) for (const m of people) if (m.want !== null && m.want < slots.length && !slots[m.want]) { slots[m.want] = m.id; left.splice(left.indexOf(m), 1); }
  const open = slots.flatMap((s, i) => (s ? [] : [i]));
  for (let i = open.length - 1; i > 0; i--) { const j = randomInt(i + 1); [open[i], open[j]] = [open[j], open[i]]; }
  for (const m of left) slots[open.pop()!] = m.id;
  if (!(await startMatch(g, v.groups.map((powers, i) => ({ powers, player: slots[i] }))))) throw new Refused("The game just changed. Try again.", 409);
  await notify(people.filter((m) => m.id !== g.host).map((m) => m.id), "turns", g.id, g.name, "The game has started.");
}

/** A room code gets you into a lobby. A seat code (given out by the other players) gets you an abandoned country. */
export async function joinMatch(p: Player, raw: unknown): Promise<string> {
  const c = String(raw ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (c.length === 8) {
    const [s] = await q(`select game_id from $S.seats where invite = $1`, [c]);
    if (!s) throw new Refused("That code isn't right, or the seat was already taken.", 404);
    const taken = await q(`with s as (update $S.seats set player_id = $2, invite = null, missed = 0, takeover = false, first_msg = (select coalesce(max(id), 0) from $S.msgs) where invite = $1 returning game_id), g as (update $S.games set version = version + 1, updated_at = now() where id in (select game_id from s)) insert into $S.members (game_id, player_id, ready) select distinct game_id, $2, true from s on conflict do nothing returning game_id`, [c, p.id]);
    void taken; return s.game_id as string;
  }
  if (c.length !== 6) throw new Refused("A room code has 6 letters and numbers.");
  const [r] = await q(`select id, status, config from $S.games where code = $1`, [c]);
  if (!r) throw new Refused("No game has that code.", 404);
  const [mine] = await q(`select 1 from $S.members where game_id = $1 and player_id = $2`, [r.id, p.id]);
  if (mine) return r.id as string;
  if (r.status !== "lobby" || (r.config as Config).solo) throw new Refused("That game has already started.", 409);
  const max = VARIANTS[(r.config as Config).variant].players;
  const ok = await q(`with g as (update $S.games set version = version + 1, updated_at = now() where id = $1 and status = 'lobby' and (select count(*) from $S.members where game_id = $1) < $3 returning id) insert into $S.members (game_id, player_id) select id, $2 from g on conflict do nothing returning game_id`, [r.id, p.id, max]);
  if (!ok.length) throw new Refused("That game is full.", 409);
  return r.id as string;
}

// ---- actions inside a match ----

export async function act(p: Player, id: string, body: In): Promise<Record<string, unknown>> {
  const [m] = await q(`select 1 from $S.members where game_id = $1 and player_id = $2`, [id, p.id]);
  if (!m) throw new Refused("You're not in this game.", 403);
  const g = await reconcile(id);
  if (!g) throw new Refused("That game doesn't exist.", 404);
  if (g.status === "lobby") return lobby(p, g, body);
  const seats = await loadSeats(id), mine = powersOf(g, seats, p.id), type = String(body.type);
  switch (type) {
    case "draft": case "submit": case "finalize": case "reopen": return orders(p, g, seats, mine, type, body);
    case "say": return say(p, g, seats, mine, body);
    case "answer": return answer(g, seats, mine, body);
    case "group": {
      const as = mine.includes(body.as as Power) ? (body.as as Power) : mine[0], list = [...new Set([as, ...(Array.isArray(body.members) ? body.members : []).filter((x): x is Power => POWERS.includes(x as Power))])].sort();
      if (!as || list.length < 3) throw new Refused("Pick at least two other countries.");
      if (list.length > 6) throw new Refused("That's everybody. Use the General Assembly.");
      if (!canTalk(g, mine)) throw new Refused("Talks are closed right now.");
      const [{ n }] = await q<{ n: string }>(`select count(*) as n from $S.convs where game_id = $1 and kind = 'group' and $2 = any(members)`, [id, as]);
      if (Number(n) >= 20) throw new Refused("That's enough groups for one game.");
      const conv = `${id}:${newId(6)}`;
      await q(`insert into $S.convs (id, game_id, kind, name, members) values ($1, $2, 'group', $3, $4)`, [conv, id, text(body.name, 40) || list.map((x) => POWER_INFO[x].name).join(", "), list]);
      return { conv };
    }
    case "read": await q(`insert into $S.reads (conv_id, power, last_id) select c.id, x, $3 from $S.convs c, unnest($4::text[]) x where c.id = $1 and c.game_id = $2 and x = any(c.members) on conflict (conv_id, power) do update set last_id = greatest($S.reads.last_id, excluded.last_id)`, [String(body.conv), id, Math.max(0, Math.floor(Number(body.id) || 0)), mine]); return {};
    case "mute": await q(`insert into $S.reads (conv_id, power, muted) select c.id, x, $3 from $S.convs c, unnest($4::text[]) x where c.id = $1 and c.game_id = $2 and x = any(c.members) on conflict (conv_id, power) do update set muted = excluded.muted`, [String(body.conv), id, body.muted === true, mine]); return {};
    case "vote": return vote(p, g, seats, mine, body);
    case "plan-save": {
      const marks = cleanMarks(body.marks), pid = typeof body.id === "string" && body.id ? body.id : newId(8);
      const [{ n }] = await q<{ n: string }>(`select count(*) as n from $S.plans where game_id = $1 and player_id = $2`, [id, p.id]); if (Number(n) >= 30) throw new Refused("Delete an old plan first.");
      await q(`insert into $S.plans (id, game_id, player_id, name, marks) values ($1, $2, $3, $4, $5::json) on conflict (id) do update set name = excluded.name, marks = excluded.marks, at = now() where $S.plans.player_id = $3 and $S.plans.game_id = $2`, [pid, id, p.id, text(body.name, 40) || "Plan", J(marks)]);
      return { id: pid };
    }
    case "plan-delete": await q(`delete from $S.plans where id = $1 and player_id = $2`, [String(body.id), p.id]); return {};
    case "reclaim": await q(`with s as (update $S.seats set takeover = false, missed = 0 where game_id = $1 and player_id = $2 returning 1) update $S.games set version = version + 1, updated_at = now() where id = $1 and exists (select 1 from s)`, [id, p.id]); return {};
    case "next": {
      // nobody human has anything to order: all of them are beaten, or what is left of a country has centers but no units
      if (g.deadline || (g.board && waitingFor(g, seats, new Set()).length)) throw new Refused("The turn isn't over yet.");
      await reconcile(id, true); return {};
    }
    case "rematch": return rematch(p, g, seats, body.shuffle === true);
    case "hide": await q(`update $S.members set hidden = true where game_id = $1 and player_id = $2`, [id, p.id]); return {};
    default: throw new Refused("Unknown action.");
  }
}

async function lobby(p: Player, g: Game, body: In): Promise<Record<string, unknown>> {
  const host = g.host === p.id, bump = () => q(`update $S.games set version = version + 1, updated_at = now() where id = $1`, [g.id]);
  const needHost = () => { if (!host) throw new Refused("Only the host can do that.", 403); };
  const groups = VARIANTS[g.config.variant].groups.length, slot = (x: unknown) => (x === null || x === undefined ? null : Math.max(0, Math.min(groups - 1, Math.floor(Number(x) || 0))));
  switch (body.type) {
    case "ready": await q(`update $S.members set ready = $3 where game_id = $1 and player_id = $2`, [g.id, p.id, body.ready === true]); await bump(); return {};
    case "want": case "assign": {
      if (body.type === "assign") needHost(); else if (g.config.assign === "host" && !host) throw new Refused("The host hands out countries in this game.");
      const who = body.type === "assign" ? String(body.player) : p.id, w = slot(body.want);
      if (body.type === "assign") await q(`update $S.members set want = null where game_id = $1 and want = $2 and player_id <> $3`, [g.id, w, who]);
      const ok = await q(`update $S.members set want = $3 where game_id = $1 and player_id = $2 and ($3::int is null or not exists (select 1 from $S.members where game_id = $1 and want = $3 and player_id <> $2)) returning 1`, [g.id, who, w]);
      if (!ok.length) throw new Refused("Somebody else already picked that one.", 409);
      await bump(); return {};
    }
    case "settings": {
      needHost(); const c = { ...cleanConfig(body.config, g.config), solo: false };
      const r = await q(`update $S.games set config = $3::json, name = $4, version = version + 1, updated_at = now() where id = $1 and version = $2 and status = 'lobby' returning id`, [g.id, g.version, J(c), text(body.name, 40) || g.name]);
      if (!r.length) throw new Refused("The lobby just changed. Try again.", 409);
      if (c.variant !== g.config.variant) await q(`update $S.members set want = null, ready = false where game_id = $1`, [g.id]);
      return {};
    }
    case "kick": needHost(); if (body.player === p.id) throw new Refused("You're the host. Leave instead."); await q(`delete from $S.members where game_id = $1 and player_id = $2`, [g.id, String(body.player)]); await bump(); return {};
    case "leave": {
      await q(`delete from $S.members where game_id = $1 and player_id = $2`, [g.id, p.id]);
      const left = await members(g.id);
      if (!left.length) await q(`delete from $S.games where id = $1 and status = 'lobby'`, [g.id]);
      else if (host) await q(`update $S.games set host = $2, version = version + 1, updated_at = now() where id = $1`, [g.id, left[0].id]); else await bump();
      return { left: true };
    }
    case "start": {
      needHost(); const ppl = await members(g.id), slow = ppl.filter((m) => !m.ready && m.id !== g.host);
      if (slow.length) throw new Refused(`${slow.length} player${slow.length > 1 ? "s aren't" : " isn't"} ready yet.`);
      await begin(g); return {};
    }
    default: throw new Refused("The game hasn't started yet.");
  }
}

/** Keeps only orders for the player's own units, in a shape that is safe to store. */
function tidyOrders(g: Game, power: Power, raw: unknown): AnyOrder[] {
  const b = g.board!, out: AnyOrder[] = [], seen = new Set<string>(), place = (x: unknown): x is string => typeof x === "string" && x.length <= 6 && provOf(x) in PROVINCES;
  const unitsHere = new Set(b.phase === "retreats" ? b.dislodged.filter((d) => d.unit.power === power).map((d) => provOf(d.unit.loc)) : b.units.filter((u) => u.power === power).map((u) => provOf(u.loc)));
  for (const o of Array.isArray(raw) ? raw.slice(0, 40) : []) {
    const x = o as Record<string, unknown>; if (!x || typeof x !== "object") continue;
    const unit = x.unit as string, mine = place(unit) && unitsHere.has(unit) && !seen.has(unit);
    if (b.phase === "movement" && mine) {
      if (x.type === "hold") out.push({ type: "hold", unit });
      else if (x.type === "move" && place(x.to)) out.push({ type: "move", unit, to: x.to, ...(x.viaConvoy === true ? { viaConvoy: true } : {}) });
      else if (x.type === "support" && place(x.from) && (x.to === undefined || place(x.to))) out.push({ type: "support", unit, from: provOf(x.from), ...(x.to ? { to: x.to as string } : {}) });
      else if (x.type === "convoy" && place(x.from) && place(x.to)) out.push({ type: "convoy", unit, from: provOf(x.from), to: provOf(x.to) });
      else continue;
      seen.add(unit);
    } else if (b.phase === "retreats" && mine) { if (x.type === "retreat" && place(x.to)) out.push({ type: "retreat", unit, to: x.to }); else if (x.type === "disband") out.push({ type: "disband", unit }); else continue; seen.add(unit); }
    else if (b.phase === "builds") {
      if (x.type === "build" && place(x.loc) && (x.unitType === "A" || x.unitType === "F")) out.push({ type: "build", unitType: x.unitType, loc: x.loc });
      else if (x.type === "remove" && mine) { out.push({ type: "remove", unit }); seen.add(unit); } else if (x.type === "waive") out.push({ type: "waive" });
    }
  }
  return out;
}

async function orders(p: Player, g: Game, seats: Seat[], mine: Power[], type: string, body: In): Promise<Record<string, unknown>> {
  if (g.status !== "active" || !g.board) throw new Refused("The game is over.");
  if (g.paused) throw new Refused("The game is paused.");
  // a page that slept through a deadline must not write into the new turn
  if (Number(body.phaseNo) !== g.phaseNo) throw new Refused("That turn is over. Here is the new one.", 409);
  const acting = mustAct(g.board, g.config.variant).filter((x) => mine.includes(x));
  if (!acting.length) throw new Refused("You have nothing to order right now.");
  if (seats.some((s) => mine.includes(s.power) && s.takeover)) throw new Refused("A computer is running your country. Take it back first.");
  if (type === "reopen") await q(`update $S.orders set final = false, rev = rev + 1 where game_id = $1 and phase_no = $2 and power = any($3)`, [g.id, g.phaseNo, acting]);
  else {
    const given = (body.orders ?? {}) as Partial<Record<Power, unknown>>, rows = acting.map((power) => ({ power, list: tidyOrders(g, power, given[power]) }));
    const bad = type === "draft" ? [] : rows.flatMap((r) => problems(g, r.power, r.list));
    const send = type !== "draft", final = type === "finalize";
    const saved = await q(`insert into $S.orders (game_id, phase_no, power, draft, submitted, final) select $1, $2, x.power, x.list, case when $4 then x.list end, $5 from json_to_recordset($3::json) as x(power text, list json)
      where exists (select 1 from $S.games where id = $1 and phase_no = $2 and status = 'active')
      on conflict (game_id, phase_no, power) do update set draft = excluded.draft, submitted = case when $4 then excluded.submitted else $S.orders.submitted end, final = case when $4 then $5 else $S.orders.final end, rev = $S.orders.rev + 1
      where not $S.orders.final or $4 returning power`, [g.id, g.phaseNo, J(rows), send, final]);
    if (!saved.length && !send) throw new Refused("Your orders are final. Reopen them to change anything.", 409);
    if (!saved.length) throw new Refused("That turn is over. Here is the new one.", 409);
    if (send) await q(`update $S.games set version = version + 1, updated_at = now() where id = $1 and phase_no = $2`, [g.id, g.phaseNo]);
    if (final) await reconcile(g.id);
    return { problems: bad };
  }
  await q(`update $S.games set version = version + 1, updated_at = now() where id = $1 and phase_no = $2`, [g.id, g.phaseNo]);
  return {};
}

// ---- talking ----

interface Conv { id: string; kind: string; members: Power[]; name: string | null }
/** The conversation, but only if one of the asker's countries belongs to it. */
async function myConv(g: Game, mine: Power[], id: unknown): Promise<Conv> {
  const [c] = await q(`select id, kind, members, name from $S.convs where id = $1 and game_id = $2 and members && $3::text[]`, [String(id), g.id, mine]);
  if (!c) throw new Refused("You're not part of that conversation.", 403);
  return c as unknown as Conv;
}
const now = (g: Game) => (g.board ? seasonName(g.board) : "");
async function post(g: Game, conv: string, from: Power | null, body: string, extra: { replyTo?: number | null; proposal?: Proposal | null; status?: string | null; answers?: unknown; plan?: PlanMark[] | null } = {}): Promise<number> {
  const [r] = await q(`insert into $S.msgs (game_id, conv_id, sender, body, reply_to, season, proposal, status, answers, plan) values ($1, $2, $3, $4, $5, $6, $7::json, $8, $9::json, $10::json) returning id`,
    [g.id, conv, from, body, extra.replyTo ?? null, now(g), extra.proposal ? J(extra.proposal) : null, extra.status ?? null, extra.answers ? J(extra.answers) : null, extra.plan ? J(extra.plan) : null]);
  return Number(r.id);
}
export function cleanMarks(raw: unknown): PlanMark[] {
  const ok = (x: unknown): x is string => typeof x === "string" && x.length <= 6 && provOf(x) in PROVINCES;
  return (Array.isArray(raw) ? raw.slice(0, 60) : []).flatMap((m) => {
    if (!m || !ok(m.from) || !["move", "support", "defend", "convoy", "note"].includes(m.kind) || (m.kind === "note" && !text(m.note, 120)) || (m.to !== undefined && !ok(m.to))) return [];
    return [{ from: m.from, kind: m.kind, ...(m.to ? { to: m.to } : {}), ...(m.note ? { note: text(m.note, 120) } : {}), ...(POWERS.includes(m.power) ? { power: m.power } : {}) }];
  });
}

const bursts = new Map<string, number[]>();
function slowDown(key: string, most: number, seconds: number) {
  const t = Date.now(), list = (bursts.get(key) ?? []).filter((x) => t - x < seconds * 1000);
  if (list.length >= most) throw new Refused("Slow down a little.", 429);
  list.push(t); bursts.set(key, list); if (bursts.size > 2000) bursts.clear();
}

async function say(p: Player, g: Game, seats: Seat[], mine: Power[], body: In): Promise<Record<string, unknown>> {
  if (!canTalk(g, mine)) throw new Refused(g.board?.phase === "movement" ? "Talks are closed while orders are written." : "Talks are closed until the next season.");
  slowDown(p.id, 20, 60);
  const c = await myConv(g, mine, body.conv), from = mine.includes(body.as as Power) && c.members.includes(body.as as Power) ? (body.as as Power) : c.members.find((x) => mine.includes(x))!;
  if (g.status === "over" && c.kind !== "public") throw new Refused("The game is over. Everybody can still talk in the General Assembly.");
  const words = text(body.text, 1000), others = c.members.filter((x) => x !== from && !mine.includes(x));
  const proposal = body.proposal && g.status === "active" ? cleanProposal(body.proposal, g.board!, c.members) : null;
  if (body.proposal && !proposal) throw new Refused("That proposal doesn't work on the current map.");
  const plan = body.plan ? cleanMarks(body.plan) : null;
  if (!words && !proposal && !plan?.length) throw new Refused("Type a message.");
  const id = await post(g, c.id, from, words || (proposal ? describeProposal(proposal, from, g.board!.units) : "Shared a plan."), { replyTo: Number(body.replyTo) || null, proposal, status: proposal ? "open" : null, plan });
  if (proposal?.kind === "draw") await castDraw(g, mine, true);
  // computers answer at once; people get a notification
  const people = others.flatMap((x) => { const s = ownerOf(g, seats, x); return s && isHuman(s) ? [s.player!] : []; });
  const title = c.kind === "public" ? `${POWER_INFO[from].name} spoke in the General Assembly` : `New message from ${POWER_INFO[from].name}`;
  if (people.length && !g.config.solo) await notify(people, "messages", g.id, g.name, title);
  const bots = others.filter((x) => { const s = ownerOf(g, seats, x); return s && !isHuman(s) && g.board && isAlive(g.board, x) && (s.level || s.takeover); });
  if (bots.length && g.status === "active") await botsAnswer(g, seats, c, from, bots, words, proposal, id);
  return { id };
}

/** Saves what a computer remembers, without losing a change made at the same moment. */
async function withMemory(g: Game, bot: Power, work: (m: Memory) => Promise<Memory | null> | Memory | null) {
  for (let i = 0; i < 5; i++) {
    const m = (await memories(g.id))[bot]; if (!m) return;
    const out = await work(m.data); if (!out) return;
    const r = await q(`update $S.memory set data = $3::json, v = v + 1 where game_id = $1 and power = $2 and v = $4 returning 1`, [g.id, bot, J(out), m.v]);
    if (r.length) return;
  }
}

async function botsAnswer(g: Game, seats: Seat[], c: Conv, from: Power, bots: Power[], words: string, proposal: Proposal | null, msg: number) {
  const named = bots.filter((b) => new RegExp(`\\b(${POWER_INFO[b].name.split("-")[0]}|${POWER_INFO[b].adj})`, "i").test(words));
  const talkers = proposal ? bots : c.kind === "private" ? bots : c.kind === "public" ? named.slice(0, 1) : named.length ? named.slice(0, 2) : bots.slice(0, 1);
  if (!talkers.length) return;
  const recent = await recentReports(g.id), answers: Partial<Record<Power, string>> = {};
  for (const bot of talkers) {
    if (c.kind === "public" && !proposal) { await post(g, c.id, bot, ["I prefer to discuss that in private.", "Not in front of everybody.", "You know where to find me.", "I have nothing to add here."][(msg + bot.length) % 4], { replyTo: msg }); continue; }
    const [open] = await q(`select id, proposal from $S.msgs where conv_id = $1 and sender = $2 and status = 'open' order by id desc limit 1`, [c.id, bot]);
    let reply: (Reply & { acceptsOpen?: boolean; declinesOpen?: boolean }) | null = null;
    await withMemory(g, bot, (m) => {
      const v = viewFor(g, bot, m, recent, seats);
      reply = proposal ? answerProposal(v, from, proposal) : answerText(v, from, words, open?.proposal as Proposal | undefined, c.kind === "group");
      if (reply.acceptsOpen && open) reply.memory = accepted({ ...v, memory: reply.memory }, from, open.proposal as Proposal);
      return reply.memory;
    });
    const r = reply as (Reply & { acceptsOpen?: boolean; declinesOpen?: boolean }) | null; if (!r) continue;
    if (open && (r.acceptsOpen || r.declinesOpen)) await setStatus(Number(open.id), from, r.acceptsOpen ? "accepted" : "declined", r.acceptsOpen ? "accepted" : "declined");
    answers[bot] = r.accept ? "accepted" : r.counter ? "countered" : "declined";
    await post(g, c.id, bot, r.text, { replyTo: c.kind === "private" ? null : msg, proposal: r.counter ?? null, status: r.counter ? "open" : null });
  }
  if (proposal) { const all = Object.values(answers), people = c.members.length - 1 - talkers.length; await q(`update $S.msgs set answers = $2::json, status = $3, rev = nextval('$S.msg_rev'), changed_at = now() where id = $1`, [msg, J(answers), people > 0 ? "open" : all.every((a) => a === "accepted") ? "accepted" : all.includes("countered") ? "countered" : "declined"]); }
}
async function setStatus(id: number, who: Power, a: "accepted" | "declined" | "countered", status: string) {
  await q(`update $S.msgs set status = $4, answers = (coalesce(answers::jsonb, '{}'::jsonb) || jsonb_build_object($2::text, $3::text))::json, rev = nextval('$S.msg_rev'), changed_at = now() where id = $1`, [id, who, a, status]);
}

async function answer(g: Game, seats: Seat[], mine: Power[], body: In): Promise<Record<string, unknown>> {
  const a = body.answer === "accepted" ? "accepted" : body.answer === "declined" ? "declined" : body.answer === "countered" ? "countered" : null; if (!a) throw new Refused("Say yes or no.");
  const [m] = await q(`select m.id, m.sender, m.proposal, m.status, m.answers, m.conv_id, c.members from $S.msgs m join $S.convs c on c.id = m.conv_id where m.id = $1 and m.game_id = $2 and c.members && $3::text[]`, [Number(body.id) || 0, g.id, mine]);
  if (!m || !m.proposal) throw new Refused("That proposal isn't there any more.", 404);
  if (!canTalk(g, mine)) throw new Refused("Talks are closed right now.");
  const from = m.sender as Power, members = m.members as Power[], who = members.find((x) => mine.includes(x) && x !== from);
  if (!who || mine.includes(from)) throw new Refused("It's for the others to answer that.");
  if (m.status !== "open") throw new Refused("That proposal has already been settled.", 409);
  const all = { ...((m.answers ?? {}) as Record<string, string>), [who]: a }, need = members.filter((x) => x !== from), p = m.proposal as Proposal;
  await setStatus(Number(m.id), who, a, a !== "accepted" ? a : need.every((x) => all[x] === "accepted") ? "accepted" : "open");
  if (p.kind === "draw" && a === "accepted") await castDraw(g, mine, true);
  const s = ownerOf(g, seats, from);
  if (s && !isHuman(s) && a === "accepted") { const recent = await recentReports(g.id); await withMemory(g, from, (mem) => accepted(viewFor(g, from, mem, recent, seats), who, p)); }
  else if (s && isHuman(s) && !g.config.solo) await notify([s.player!], "messages", g.id, g.name, `${POWER_INFO[who].name} answered your proposal`);
  return {};
}

// ---- votes ----

async function castDraw(g: Game, mine: Power[], yes: boolean) { await q(`insert into $S.votes (game_id, kind, voter, value) select $1, 'draw', x, $3 from unnest($2::text[]) x on conflict (game_id, kind, voter) do update set value = excluded.value`, [g.id, mine.filter((x) => isAlive(g.board!, x)), yes]); await settleDraw(g); }
async function settleDraw(g0: Game) {
  const g = (await loadGame(g0.id))!; if (g.status !== "active" || !g.board) return;
  const seats = await loadSeats(g.id), rows = await q(`select voter, value from $S.votes where game_id = $1 and kind = 'draw'`, [g.id]), yes = new Set(rows.filter((r) => r.value).map((r) => r.voter as Power));
  const alive = seats.filter((s) => isAlive(g.board!, s.power) && (ownerOf(g, seats, s.power)?.player || s.level)).map((s) => s.power), people = alive.filter((x) => isHuman(ownerOf(g, seats, x)!)), bots = alive.filter((x) => !people.includes(x));
  if (yes.size) {
    const [mem, recent] = await Promise.all([memories(g.id), recentReports(g.id)]);
    const ai = bots.map((x) => ({ x, v: mem[x] ? voteDraw(viewFor(g, x, mem[x]!.data, recent, seats)) : true }));
    if (ai.length) await q(`insert into $S.votes (game_id, kind, voter, value) select $1, 'draw', x.p, x.v from json_to_recordset($2::json) as x(p text, v boolean) on conflict (game_id, kind, voter) do update set value = excluded.value`, [g.id, J(ai.map((a) => ({ p: a.x, v: a.v })))]);
    if (people.every((x) => yes.has(x)) && ai.every((a) => a.v)) { await finish(g, { reason: "draw", winners: alive }); return; }
  }
  await q(`update $S.games set version = version + 1, updated_at = now() where id = $1`, [g.id]);
}

async function vote(p: Player, g: Game, seats: Seat[], mine: Power[], body: In): Promise<Record<string, unknown>> {
  const kind = String(body.kind), yes = body.value !== false;
  if (kind === "draw") { if (g.status !== "active" || !mine.some((x) => isAlive(g.board!, x))) throw new Refused("Only surviving countries vote on a draw."); await castDraw(g, mine, yes); return {}; }
  const put = () => q(`with v as (insert into $S.votes (game_id, kind, voter, value) values ($1, $2, $3, $4) on conflict (game_id, kind, voter) do update set value = excluded.value) update $S.games set version = version + 1, updated_at = now() where id = $1`, [g.id, kind, p.id, yes]);
  const tally = async () => new Set((await q(`select voter from $S.votes where game_id = $1 and kind = $2 and value`, [g.id, kind])).map((r) => r.voter as string));
  const living = [...new Set(seats.filter((s) => s.player && g.board && isAlive(g.board, s.power)).map((s) => s.player!))];
  if (kind === "reveal") {
    if (g.status !== "over") throw new Refused("Only after the game.");
    await put(); return {};
  }
  if (g.status !== "active") throw new Refused("The game is over.");
  const hours = kind.match(/^pause:(24|72|168|336)$/);
  if (hours) { if (g.paused) throw new Refused("The game is already paused."); await put(); const t = await tally(); if (living.every((x) => t.has(x))) await pause((await loadGame(g.id))!, Date.now() + Number(hours[1]) * 3600000); return {}; }
  if (kind === "resume") { if (!g.paused) throw new Refused("The game isn't paused."); await put(); const t = await tally(); if (living.every((x) => t.has(x))) await unpause((await loadGame(g.id))!); return {}; }
  const rep = kind.match(/^replace:(\w+)$/)?.[1] as Power | undefined;
  if (rep && POWERS.includes(rep)) {
    const s = seats.find((x) => x.power === rep); if (!g.config.replace) throw new Refused("This game doesn't allow replacement players.");
    if (!s?.player || s.player === p.id || (!s.takeover && !s.missed)) throw new Refused("That player hasn't missed a turn.");
    await put(); const t = await tally();
    if (living.filter((x) => x !== s.player && seats.some((y) => y.player === x && !y.takeover)).every((x) => t.has(x))) await q(`update $S.seats set invite = $3 where game_id = $1 and power = any($2) and invite is null`, [g.id, seats.filter((x) => x.player === s.player).map((x) => x.power), code(8)]);
    return {};
  }
  throw new Refused("Unknown vote.");
}

async function rematch(p: Player, g: Game, seats: Seat[], shuffle: boolean): Promise<Record<string, unknown>> {
  if (g.status !== "over") throw new Refused("Finish this one first.");
  if (g.next) { const n = await loadGame(g.next); if (n && n.status === "lobby") { await joinMatch(p, n.code); return { game: n.id }; } if (n && (await q(`select 1 from $S.members where game_id = $1 and player_id = $2`, [n.id, p.id])).length) return { game: n.id }; }
  const mine = seats.find((s) => s.player === p.id)?.power, groups = VARIANTS[g.config.variant].groups, want = shuffle || !mine ? null : groups.findIndex((x) => x.includes(mine));
  const id = await createMatch(p, { solo: g.config.solo, name: g.config.solo ? g.name : `${g.name} again`.slice(0, 40), config: { ...g.config, assign: shuffle ? "random" : "choose" }, power: want !== null && g.config.solo ? mine : undefined });
  if (!g.config.solo) {
    if (want !== null) await q(`update $S.members set want = $3 where game_id = $1 and player_id = $2`, [id, p.id, want]);
    await q(`update $S.games set next_game = $2, version = version + 1, updated_at = now() where id = $1`, [g.id, id]);
  }
  return { game: id };
}
export { waitingFor, publicConv, seasonIndex };
