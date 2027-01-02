/**
 * What a browser gets. Everything passes through here, and it only ever looks up the asker's own secrets: their drafts,
 * their conversations, their plans. Another player's orders are not even read from the database until they are revealed.
 */
import { POWERS, POWER_INFO, type Power } from "../map/provinces";
import { centerCount, isAlive, mustAct, seasonName } from "../engine/game";
import type { Report } from "../engine/types";
import type { AnyOrder, Conversation, GameCard, LobbyMember, Message, Plan, PublicGame, SeatInfo, Sync } from "../game/types";
import type { Proposal, ProposalStatus } from "../diplomacy/proposals";
import { TRAITS, type Memory } from "../ai/memory";
import { Refused, type Player } from "./auth";
import { q, type Row } from "./db";
import { canTalk, isHuman, loadGame, loadSeats, memories, ownerOf, powersOf, reconcile, toGame, type Game, type Seat } from "./match";

const at = (x: unknown) => new Date(x as string).getTime();
const toMsg = (r: Row): Message => ({
  id: Number(r.id), rev: Number(r.rev), conv: r.conv_id as string, from: r.sender as Power | null, text: r.body as string, replyTo: r.reply_to ? Number(r.reply_to) : null, when: r.season as string, at: at(r.at),
  ...(r.proposal ? { proposal: r.proposal as Proposal, status: r.status as ProposalStatus, answers: (r.answers ?? {}) as Message["answers"] } : {}), ...(r.plan ? { plan: r.plan as Message["plan"] } : {}),
});

async function member(p: Player, id: string) { const [m] = await q(`select 1 from $S.members where game_id = $1 and player_id = $2`, [id, p.id]); if (!m) throw new Refused("You're not in this game.", 403); }

export async function sync(p: Player, id: string, have: { version: number; rev: number; mine: string }): Promise<Sync> {
  await member(p, id);
  const g = await reconcile(id); if (!g) throw new Refused("That game doesn't exist.", 404);
  const out: Sync = { now: Date.now(), rev: have.rev };
  const seats = g.status === "lobby" ? [] : await loadSeats(id), mine = powersOf(g, seats, p.id);
  if (have.version !== g.version) out.game = await publicGame(p, g, seats, mine);
  if (g.status === "lobby") return out;
  const first = Math.min(...seats.filter((s) => mine.includes(s.power)).map((s) => s.firstMsg), Number.MAX_SAFE_INTEGER);
  const [orders, votes, plans, msgs] = await Promise.all([
    q(`select power, draft, submitted, final, rev from $S.orders where game_id = $1 and phase_no = $2 and power = any($3)`, [id, g.phaseNo, mine]),
    q(`select kind, value from $S.votes where game_id = $1 and voter = any($2)`, [id, [p.id, ...mine]]),
    q(`select id, name, marks, at from $S.plans where game_id = $1 and player_id = $2 order by at desc`, [id, p.id]),
    // the overlap of a few seconds catches a message whose number was handed out early but saved late
    q(have.rev
      ? `select m.* from $S.msgs m join $S.convs c on c.id = m.conv_id where m.game_id = $1 and c.members && $2::text[] and m.id > $3 and (m.rev > $4 or m.changed_at > now() - interval '8 seconds') order by m.id limit 400`
      : `select m.* from (select m.*, row_number() over (partition by m.conv_id order by m.id desc) as n from $S.msgs m join $S.convs c on c.id = m.conv_id where m.game_id = $1 and c.members && $2::text[] and m.id > $3 and m.rev > $4) m where n <= 40 order by m.id`, [id, mine, first === Number.MAX_SAFE_INTEGER ? 0 : first, have.rev]),
  ]);
  if (msgs.length) { out.msgs = msgs.map(toMsg); out.rev = Math.max(have.rev, ...out.msgs.map((m) => m.rev)); }
  const talk = canTalk(g, mine), code = seats.find((s) => s.invite && !mine.includes(s.power))?.invite;
  const key = [g.phaseNo, talk, mine.join(), ...orders.map((o) => `${o.power}${o.rev}${o.final}`), ...votes.map((v) => `${v.kind}${v.value}`), ...plans.map((x) => `${x.id}${at(x.at)}`), code ?? ""].join("|");
  if (key !== have.mine) out.mine = {
    powers: mine, rev: key, canTalk: talk, votes: Object.fromEntries(votes.map((v) => [v.kind, !!v.value])), plans: plans.map((x) => ({ id: x.id, name: x.name, marks: x.marks }) as Plan), ...(code ? { replaceCode: code } : {}),
    orders: Object.fromEntries(orders.map((o) => [o.power, { draft: (o.draft ?? []) as AnyOrder[], submitted: o.submitted as AnyOrder[] | null, final: !!o.final }])),
  };
  if (!have.rev || have.version !== g.version || out.msgs) {
    const convs = await q(`select c.id, c.kind, c.name, c.members, coalesce(max(r.last_id), 0) as read, coalesce(bool_or(r.muted), false) as muted from $S.convs c left join $S.reads r on r.conv_id = c.id and r.power = any($2) where c.game_id = $1 and c.members && $2::text[] group by c.id`, [id, mine]);
    out.convs = convs.map((c) => ({ id: c.id, kind: c.kind, name: c.name, members: c.members, read: Number(c.read), muted: !!c.muted }) as Conversation);
  }
  return out;
}

async function publicGame(p: Player, g: Game, seats: Seat[], mine: Power[]): Promise<PublicGame> {
  const [people, votes, acts, last] = await Promise.all([
    q(`select m.player_id, m.want, m.ready, p.name from $S.members m join $S.players p on p.id = m.player_id where m.game_id = $1 order by m.joined_at, m.player_id`, [g.id]),
    q(`select kind, voter from $S.votes where game_id = $1 and value`, [g.id]),
    // only whether orders are in, never what they say
    g.board ? q(`select power, final, submitted is not null as submitted from $S.orders where game_id = $1 and phase_no = $2`, [g.id, g.phaseNo]) : Promise.resolve([]),
    q(`select coalesce(max(phase_no), 0) as n from $S.history where game_id = $1`, [g.id]),
  ]);
  const names = Object.fromEntries(people.map((m) => [m.player_id as string, m.name as string])), acting = g.board ? mustAct(g.board, g.config.variant) : [];
  const mem: Partial<Record<Power, { data: Memory }>> = g.status === "over" ? await memories(g.id) : {};
  const info: SeatInfo[] = seats.map((s0) => {
    const s = ownerOf(g, seats, s0.power)!, a = acts.find((x) => x.power === s.power);
    return { power: s.power, human: !!s.player, name: s.player ? names[s.player] ?? "Player" : s.level ? "Computer" : "Neutral", ...(s.player ? { player: s.player } : {}), me: mine.includes(s.power), ...(s.level ? { level: s.level } : {}), final: !!a?.final || (acting.includes(s.power) && !isHuman(s)), submitted: !!a?.submitted, acting: acting.includes(s.power), missed: s.missed, takeover: s.takeover, ...(g.status === "over" && mem[s.power] ? { personality: TRAITS[mem[s.power]!.data.personality].name } : {}) };
  });
  const living = [...new Set(seats.filter((s) => s.player && g.board && isAlive(g.board, s.power)).map((s) => s.player!))];
  const kinds = [...new Set(votes.map((v) => v.kind as string))].map((kind) => ({ kind, yes: votes.filter((v) => v.kind === kind).map((v) => (kind === "draw" ? POWER_INFO[v.voter as Power]?.name ?? "" : names[v.voter as string] ?? "")), need: kind === "draw" ? seats.filter((s) => g.board && isAlive(g.board, s.power) && (s.player || s.level)).length : kind === "reveal" ? people.length : kind.startsWith("replace") ? Math.max(1, living.length - 1) : living.length }));
  const sent = g.status === "over" ? await q(`select sender, count(*) as n from $S.msgs where game_id = $1 and sender is not null group by sender`, [g.id]) : null;
  return {
    id: g.id, code: g.code, name: g.name, status: g.status, version: g.version, config: g.config, hostName: names[g.host] ?? "", iAmHost: g.host === p.id,
    members: people.map((m): LobbyMember => ({ id: m.player_id as string, name: m.name as string, me: m.player_id === p.id, host: m.player_id === g.host, ready: !!m.ready, want: m.want as number | null })),
    board: g.board, phaseNo: g.phaseNo, stage: g.stage, phaseStart: g.phaseStart, deadline: g.deadline, endsAt: g.endsAt, paused: g.paused ? { until: g.paused.until } : null, seats: info, votes: kinds, ending: g.ending, next: g.next, lastReport: Number(last[0].n),
    ...(sent ? { messagesSent: Object.fromEntries(sent.map((r) => [r.sender, Number(r.n)])) } : {}),
  };
}

/** Finished turns, which everybody in the match may see. They never change, so browsers keep them. */
export async function history(p: Player, id: string, after: number): Promise<{ n: number; report: Report }[]> {
  await member(p, id);
  const rows = await q(`select phase_no, report from $S.history where game_id = $1 and phase_no > $2 order by phase_no limit 400`, [id, after]);
  return rows.map((r) => ({ n: Number(r.phase_no), report: r.report as Report }));
}
/** Older messages of one conversation. */
export async function older(p: Player, id: string, conv: string, before: number): Promise<Message[]> {
  const g = await loadGame(id); if (!g) throw new Refused("That game doesn't exist.", 404); await member(p, id);
  const seats = await loadSeats(id), mine = powersOf(g, seats, p.id), first = Math.min(...seats.filter((s) => mine.includes(s.power)).map((s) => s.firstMsg), Number.MAX_SAFE_INTEGER);
  const rows = await q(`select m.* from $S.msgs m join $S.convs c on c.id = m.conv_id where m.game_id = $1 and m.conv_id = $2 and c.members && $3::text[] and m.id < $4 and m.id > $5 order by m.id desc limit 50`, [id, conv, mine, before, first === Number.MAX_SAFE_INTEGER ? 0 : first]);
  return rows.map(toMsg).reverse();
}
/** Every conversation of a finished game, and only once every person who played has said yes. */
export async function revealed(p: Player, id: string): Promise<{ convs: Conversation[]; msgs: Message[] }> {
  await member(p, id);
  const g = await loadGame(id); if (!g || g.status !== "over") throw new Refused("The game isn't over.", 403);
  const [r] = await q(`select (select count(*) from $S.members where game_id = $1) as people, (select count(*) from $S.votes v join $S.members m on m.game_id = v.game_id and m.player_id = v.voter where v.game_id = $1 and v.kind = 'reveal' and v.value) as yes`, [id]);
  if (Number(r.yes) < Number(r.people)) throw new Refused("Not everybody has agreed to open the conversations.", 403);
  const [convs, msgs] = await Promise.all([q(`select id, kind, name, members from $S.convs where game_id = $1`, [id]), q(`select * from $S.msgs where game_id = $1 order by id limit 8000`, [id])]);
  return { convs: convs.map((c) => ({ id: c.id, kind: c.kind, name: c.name, members: c.members, read: 0, muted: false }) as Conversation), msgs: msgs.map(toMsg) };
}

/** The My Games list. Also nudges any game whose clock ran out. */
export async function myGames(p: Player): Promise<GameCard[]> {
  const load = () => q(`select g.*, (select count(*) from $S.members x where x.game_id = g.id) as people from $S.games g join $S.members m on m.game_id = g.id where m.player_id = $1 and not m.hidden order by g.updated_at desc limit 60`, [p.id]);
  let rows = await load();
  const late = rows.map(toGame).filter((g) => g.status === "active" && ((g.deadline && g.deadline <= Date.now()) || (g.endsAt && g.endsAt <= Date.now()) || (g.paused?.until && g.paused.until <= Date.now())));
  if (late.length) { for (const g of late.slice(0, 6)) await reconcile(g.id); rows = await load(); }
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const [seatRows, orderRows, unread] = await Promise.all([
    q(`select * from $S.seats where game_id = any($1)`, [ids]),
    q(`select o.game_id, o.power, o.final, o.submitted is not null as submitted from $S.orders o join $S.games g on g.id = o.game_id and g.phase_no = o.phase_no join $S.seats s on s.game_id = o.game_id and s.power = o.power where o.game_id = any($1) and s.player_id = $2`, [ids, p.id]),
    q(`select m.game_id, count(*) as n from $S.msgs m join $S.convs c on c.id = m.conv_id where m.game_id = any($1) and exists (select 1 from $S.seats s where s.game_id = m.game_id and s.player_id = $2 and s.power = any(c.members) and m.id > s.first_msg)
      and not exists (select 1 from $S.seats s where s.game_id = m.game_id and s.player_id = $2 and s.power = m.sender) and m.id > coalesce((select max(r.last_id) from $S.reads r join $S.seats s on s.game_id = m.game_id and s.power = r.power and s.player_id = $2 where r.conv_id = c.id), 0) group by m.game_id`, [ids, p.id]),
  ]);
  const cards = rows.map((r): GameCard => {
    const g = toGame(r), seats: Seat[] = seatRows.filter((s) => s.game_id === g.id).map((s) => ({ power: s.power as Power, player: s.player_id as string | null, level: null, missed: Number(s.missed), takeover: !!s.takeover, firstMsg: 0, invite: null })), mine = powersOf(g, seats, p.id);
    const acting = g.board && g.status === "active" ? mustAct(g.board, g.config.variant).filter((x) => mine.includes(x)) : [], ord = orderRows.filter((o) => o.game_id === g.id), final = acting.length > 0 && acting.every((x) => ord.find((o) => o.power === x)?.final), sub = acting.length > 0 && acting.every((x) => ord.find((o) => o.power === x)?.submitted);
    const need: GameCard["need"] = g.status === "over" ? "over" : g.status === "lobby" ? "lobby" : g.paused ? "paused" : !acting.length || final ? "waiting" : sub ? "submitted" : g.board!.phase === "retreats" ? "retreat" : g.board!.phase === "builds" ? "build" : "action";
    return { id: g.id, name: g.name, code: g.code, status: g.status, powers: mine, season: g.board ? seasonName(g.board) : "", phase: g.stage ?? "", centers: g.board ? mine.reduce((n, x) => n + centerCount(g.board!, x), 0) : 0, deadline: g.deadline, unread: Number(unread.find((u) => u.game_id === g.id)?.n ?? 0), need, final, ending: g.ending, solo: g.config.solo, updated: g.updated, people: Number(r.people) };
  });
  const rank: Record<GameCard["need"], number> = { action: 0, retreat: 0, build: 0, lobby: 2, submitted: 3, waiting: 4, paused: 5, over: 9 };
  return cards.sort((a, b) => rank[a.need] - rank[b.need] || (a.deadline ?? Infinity) - (b.deadline ?? Infinity) || b.updated - a.updated);
}
/** The daily safety net: finishes any window whose callback never came. */
export async function sweep(): Promise<number> {
  const rows = await q(`select id from $S.games where status = 'active' and (deadline < now() or ends_at < now() or (paused is not null and (paused->>'until')::bigint < extract(epoch from now()) * 1000)) limit 50`);
  for (const r of rows) await reconcile(r.id as string);
  await q(`delete from $S.links where expires_at < now()`);
  return rows.length;
}
export { POWERS };
