/** The computer countries' diplomacy: when to open talks, what to accept, and what to say. */
import { CENTERS, POWERS, POWER_INFO, PROVINCES, homeCenters, provOf, touching, type Power } from "../map/provinces";
import { canEnter, steps, unitMap } from "../engine/legal";
import { centerCount, closedProvinces, idlePowers, isAlive } from "../engine/game";
import type { Board, Order, Report, Unit } from "../engine/types";
import type { VariantId } from "../engine/variants";
import { seasonIndex, type Proposal } from "../diplomacy/proposals";
import { TRAITS, active, atPeace, bond, isAlly, menace, outlook, publicMood, type Memory, type Pact } from "./memory";
import { SKILL, Thinker, hash, rng } from "./search";
import { say } from "./dialogue";
import { read, type Reading } from "./parse";

/**
 * Everything a computer country is allowed to know: the public board, the revealed past, and its own memory.
 * The server builds this and nothing else reaches the AI. There is no field for other countries' orders or chats.
 */
export interface View { me: Power; board: Board; variant: VariantId; recent: Report[]; memory: Memory; /** Countries run by the same player. */ family?: Power[] }
export interface Reply { memory: Memory; text: string; accept?: boolean; counter?: Proposal }
export interface Opening { to: Power; text: string; proposal?: Proposal; weight: number }

const N = (p: Power) => POWER_INFO[p].name, PN = (p: string) => PROVINCES[provOf(p)].name;
const live = (v: View) => POWERS.filter((p) => p !== v.me && !v.family?.includes(p) && isAlive(v.board, p) && !idlePowers(v.board, v.variant).includes(p));

/** How much two countries rub against each other: units and centers within two steps. */
export function friction(b: Board, a: Power, q: Power): number {
  const set = (p: Power) => new Set([...b.units.filter((u) => u.power === p).map((u) => provOf(u.loc)), ...CENTERS.filter((c) => b.centers[c] === p)]);
  const A = set(a), B = set(q); let f = 0;
  for (const x of A) for (const y of touching(x)) { if (B.has(y)) f += 1; else for (const z of touching(y)) if (B.has(z)) f += 0.18; }
  return f;
}

/** How attractive a deal with this country is, roughly -2 to 2. */
export function appeal(v: View, q: Power, salt = ""): number {
  const m = v.memory, t = TRAITS[m.personality], b = bond(m, q), mood = publicMood(v.recent), i = POWERS.indexOf(v.me), j = POWERS.indexOf(q), now = seasonIndex(v.board);
  const f = friction(v.board, v.me, q);
  let shared = 0;
  for (const r of live(v)) if (r !== q && (mood[i][POWERS.indexOf(r)] < -0.1 || m.rival === r || menace(v.board, r) > 0.1) && friction(v.board, q, r) > 0.5) shared = Math.max(shared, 0.5 + menace(v.board, r));
  const mine = centerCount(v.board, v.me), theirs = centerCount(v.board, q);
  return (b.trust - 0.5) * 3.2 + t.social * 0.6 + shared + mood[j][i] * 0.5 - (b.broken * 0.45 - b.kept * 0.15) - (b.lastAttack !== undefined && now - b.lastAttack <= 1 ? 0.35 : 0)
    - menace(v.board, q) * 2.2 * t.watch - (m.rival === q ? 0.9 : 0) + Math.min(0.5, f * 0.04) + Math.max(-0.5, Math.min(0.5, (mine - theirs) * 0.1)) + (rng(hash(`${salt}${v.me}${q}${now}${m.seed}`))() - 0.5) * 0.7 + 0.12 + 0.3 * Math.max(0, live(v).filter((r) => r !== q && mood[POWERS.indexOf(r)][i] < -0.15).length);
}

function thinker(v: View, ms = 120): Thinker {
  return new Thinker({ board: v.board, me: v.me, rel: outlook(v.memory, v.me, v.board, v.recent), skill: { ...SKILL.easy, noise: 0.8, ms }, seed: hash(`${v.memory.seed}${v.me}${seasonIndex(v.board)}`), idle: idlePowers(v.board, v.variant), closed: closedProvinces(v.board, v.variant), drive: TRAITS[v.memory.personality].drive, guard: TRAITS[v.memory.personality].guard });
}
/** What giving these orders would cost me, compared with what I'd do anyway. */
function cost(v: View, mine: Order[]): number { const t = thinker(v); return t.estimate([], 8) - t.estimate(mine, 8); }

const strikesAt = (o: Order, v: View, p: Power) => { const to = o.type === "move" ? o.to : o.type === "support" ? o.to : undefined; if (!to) return false; const t = provOf(to); return v.board.centers[t] === p || v.board.units.some((u) => u.power === p && provOf(u.loc) === t); };

function addPact(v: View, p: Omit<Pact, "made" | "status" | "sincere">, sincere?: boolean): void {
  const m = v.memory, now = seasonIndex(v.board), r = rng(hash(`${m.seed}${p.with}${p.kind}${now}lie`));
  const big = ["peace", "alliance", "ceasefire"].includes(p.kind);
  if (big) m.pacts.forEach((x) => { if (x.with === p.with && x.status === "active" && ["peace", "alliance", "ceasefire"].includes(x.kind)) x.status = "ended"; });
  m.pacts.push({ ...p, made: now, status: "active", sincere: sincere ?? r() > TRAITS[m.personality].deceit * (1.3 - bond(m, p.with).trust) });
  const b = bond(m, p.with); b.given++; b.promised++;
}
/** Records a deal this country made, from its own side. */
export function agree(v: View, q: Power, p: Proposal): void {
  const now = seasonIndex(v.board), mine = (p.orders ?? []).filter((o) => o.power === v.me).map((o) => o.order), theirs = (p.orders ?? []).filter((o) => o.power === q).map((o) => o.order);
  if (p.kind === "draw") return;
  const years = p.kind === "alliance" ? 6 : p.kind === "peace" ? 4 : p.kind === "territory" ? 4 : p.kind === "ceasefire" ? 2 : 1;
  addPact(v, { kind: p.kind === "territory" ? "peace" : p.kind, with: q, until: now + years, against: p.against, provinces: p.provinces, mine, theirs });
}

/** Should this country say yes? Changes v.memory. */
export function answerProposal(v: View, from: Power, p: Proposal): Reply {
  const m = (v.memory = structuredClone(v.memory)), b = bond(m, from), like = appeal(v, from, p.kind), now = seasonIndex(v.board);
  b.lastTalk = now;
  const V = { q: N(from), r: p.against ? N(p.against) : "", p: (p.provinces ?? []).map(PN).join(" and "), t: "", h: "", f: "" };
  const yes = (key: string): Reply => { agree(v, from, p); return { memory: m, accept: true, text: say(m, key, V) }; };
  const no = (key: string): Reply => ({ memory: m, accept: false, text: say(m, key, V) });
  const distrust = b.trust < 0.25;
  const counter = (): Reply | null => {
    if (distrust || like < -0.25 || atPeace(m, from)) return null;
    const c: Proposal = { kind: "peace", season: now };
    return { memory: m, accept: false, counter: c, text: say(m, "counter-peace", V) };
  };
  switch (p.kind) {
    case "peace": case "ceasefire": {
      if (distrust && b.broken) return no("decline-trust");
      if (like > -0.05 || (p.kind === "ceasefire" && like > -0.4)) return yes("accept-peace");
      return no(b.trust < 0.35 ? "decline-trust" : "decline-peace");
    }
    case "alliance": {
      if (distrust) return no("decline-trust");
      if (p.against && isAlly(m, p.against) && bond(m, p.against).trust > b.trust - 0.1) { V.r = N(p.against); return no("decline-ally"); }
      const near = p.against ? friction(v.board, v.me, p.against) : 1;
      if (like > 0.2 && near > 0.3) { if (p.against && m.rival !== from) m.rival = p.against; return yes("accept-alliance"); }
      return (like > -0.05 && counter()) || no("decline-peace");
    }
    case "dmz": {
      if (distrust) return no("decline-trust");
      const inside = v.board.units.some((u) => u.power === v.me && p.provinces!.includes(provOf(u.loc)));
      const want = thinker(v).think().orders.some((o) => o.type === "move" && p.provinces!.includes(provOf(o.to)));
      return !inside && (like > (want ? 0.35 : -0.35)) ? yes("accept-dmz") : no("decline-peace");
    }
    case "support": case "offer-support": case "attack": case "convoy": {
      const mine = (p.orders ?? []).filter((o) => o.power === v.me).map((o) => o.order);
      const helps = (p.orders ?? []).filter((o) => o.power !== v.me && o.order.type === "support" && mine.some((x) => x.type === "move" && x.unit === (o.order as { from: string }).from));
      const first = mine[0], goal = (p.orders ?? []).map((o) => o.order).find((o) => o.type === "move") as Extract<Order, { type: "move" }> | undefined;
      V.t = goal ? PN(goal.to) : ""; V.h = first ? PN(first.unit) : ""; V.f = goal ? PN(goal.unit) : "";
      if (!mine.length) return like > -0.3 ? yes(p.kind === "convoy" ? "accept-convoy" : "accept-offer") : no("decline-trust");
      if (mine.some((o) => strikesAt(o, v, v.me) && o.type === "support")) return no("decline-self");
      const victim = live(v).find((q) => q !== from && mine.some((o) => strikesAt(o, v, q)) && (isAlly(m, q) || (atPeace(m, q) && TRAITS[m.personality].honor > 0.6)));
      if (victim && bond(m, victim).trust > 0.4) { V.r = N(victim); return no("decline-ally"); }
      if (distrust) return no("decline-trust");
      const c = cost(v, mine), price = 0.6 + like * 1.6 + (isAlly(m, from) ? 1.4 : atPeace(m, from) ? 0.5 : 0) + helps.length * 2 + (p.against && m.rival === p.against ? 1 : 0);
      if (c <= price) return yes(p.kind === "offer-support" ? "accept-offer" : p.kind === "attack" ? "accept-attack" : p.kind === "convoy" ? "accept-convoy" : "accept-support");
      return counter() ?? no("decline-support");
    }
    case "territory": {
      if (distrust) return no("decline-trust");
      const val = (l: string[] = []) => l.reduce((s, c) => s + (PROVINCES[c].center ? (v.board.centers[c] === v.me ? -1.4 : 1) : 0.2), 0), mine = val(p.split?.[v.me]), theirs = (p.split?.[from] ?? []).reduce((s, c) => s + (PROVINCES[c].center ? (v.board.centers[c] === v.me ? 2.5 : 1) : 0.2), 0);
      return mine + like >= theirs * 0.8 && like > -0.2 ? yes("accept-split") : no("decline-split");
    }
    case "draw": return voteDraw(v) ? { memory: m, accept: true, text: say(m, "accept-draw", V) } : no("decline-draw");
  }
}

export function voteDraw(v: View): boolean {
  const b = v.board, me = centerCount(b, v.me), sizes = live(v).map((p) => centerCount(b, p)), top = Math.max(0, ...sizes), years = b.year - (v.variant === "two" ? 1914 : 1901);
  if (me >= 12 && me > top + 1) return false;
  if (top >= 15) return true;
  if (me <= 3 && years >= 4) return true;
  const score = (top - me) * 0.14 + years * 0.07 - (me >= 9 ? 0.5 : 0) + (v.memory.personality === "diplomat" ? 0.2 : v.memory.personality === "general" ? -0.25 : 0);
  return score > 1.05;
}

/** A computer calls for a draw by itself: once a year, when somebody is about to win it all or nothing has moved for two years. */
export function callsForDraw(v: View): string | null {
  if (v.board.season !== "spring" || !voteDraw(v)) return null;
  const sizes = POWERS.map((p) => ({ p, n: centerCount(v.board, p) })).sort((a, b) => b.n - a.n), top = sizes[0], falls = v.recent.filter((r) => r.phase === "movement" && r.season === "fall").slice(-2), still = falls.length === 2 && v.recent.filter((r) => r.year >= falls[0].year).every((r) => r.captured.length <= 1);
  return (top.p !== v.me && top.n >= 15) || still ? say(v.memory, "open-draw", {}) : null;
}

/** Picks who to work against this year. */
function chooseRival(v: View): Power | undefined {
  const m = v.memory, r = rng(hash(`${m.seed}${v.me}${v.board.year}rival`)), mood = publicMood(v.recent); let best: Power | undefined, top = 0.55;
  for (const q of live(v)) {
    const f = friction(v.board, v.me, q); if (f < 0.8 && menace(v.board, q) < 0.3) continue;
    const near = CENTERS.filter((c) => v.board.centers[c] === q && touching(c).some((x) => v.board.units.some((u) => u.power === v.me && (provOf(u.loc) === x || touching(x).includes(provOf(u.loc)))))).length;
    // the neighbor that is growing is the one to worry about; a shrinking one is a useful buffer
    const lead = centerCount(v.board, q) - centerCount(v.board, v.me), piled = live(v).filter((x) => x !== q && mood[POWERS.indexOf(x)][POWERS.indexOf(q)] < -0.25).length;
    const s = Math.min(3, near) * 0.15 + (1 - bond(m, q).trust) * 1.1 + menace(v.board, q) * 3 * TRAITS[m.personality].watch + Math.max(-4, Math.min(4, lead)) * 0.13 * TRAITS[m.personality].watch - (lead < 0 ? piled * 0.18 : 0) - (isAlly(m, q) ? 1 : atPeace(m, q) ? 0.5 : 0) + r() * 0.5;
    if (s > top) { top = s; best = q; }
  }
  return best;
}

/** Lands that both could enter next turn and neither holds: natural buffers. */
function buffers(v: View, q: Power): string[] {
  const map = unitMap(v.board.units), mine = v.board.units.filter((u) => u.power === v.me), theirs = v.board.units.filter((u) => u.power === q), classic = ["gal", "tyr", "bur", "boh", "pie", "bla", "eng", "arm", "sil", "pru", "ukr", "ska", "gol", "ion", "ruh"];
  return classic.filter((p) => !map[p] && !PROVINCES[p].center && mine.some((u) => canEnter(u, p)) && theirs.some((u) => canEnter(u, p)));
}

/** A supported attack across the border between two friends. `helper` supports, `mover` goes. */
function jointMove(v: View, mover: Power, helper: Power, avoid: (p: Power) => boolean): { move: Order; support: Order; gain: number } | null {
  const b = v.board, map = unitMap(b.units); let best: { move: Order; support: Order; gain: number } | null = null;
  const good = (to: string, u: Unit) => {
    const t = provOf(to), owner = b.centers[t], there = map[t];
    if ((owner && (avoid(owner) || owner === mover || owner === helper)) || (there && (avoid(there.power) || there.power === mover || there.power === helper))) return 0;
    let g = PROVINCES[t].center ? (owner ? 3 : there ? 2.6 : 1.6) : there ? 1.2 : 0;
    if (homeCenters(helper).includes(t)) g = 0;
    if (owner === v.memory.rival || there?.power === v.memory.rival) g += 1;
    if (provOf(u.loc) === t) g = 0;
    return g;
  };
  for (const u of b.units) if (u.power === mover) for (const to of steps(u)) {
    const g = good(to, u); if (!g) continue;
    for (const h of b.units) if (h.power === helper && canEnter(h, provOf(to)) && provOf(h.loc) !== provOf(to)) {
      const busy = PROVINCES[provOf(h.loc)].center ? 0.5 : 0, s = g - busy;
      if (!best || s > best.gain) best = { gain: s, move: { type: "move", unit: provOf(u.loc), to }, support: { type: "support", unit: provOf(h.loc), from: provOf(u.loc), to: provOf(to) } };
    }
  }
  return best;
}

/** What this country wants to say at the start of a season. Changes v.memory. Strongest first. */
export function openTalks(v: View): Opening[] {
  const m = (v.memory = structuredClone(v.memory)), now = seasonIndex(v.board), out: Opening[] = [], t = TRAITS[m.personality];
  if (m.talked === now || !v.board.units.some((u) => u.power === v.me)) return out;
  m.talked = now;
  if (v.board.season === "spring" || !m.rival || !isAlive(v.board, m.rival)) m.rival = chooseRival(v);
  const last = [...v.recent].reverse().find((r) => r.phase === "movement"), others = live(v), rnd = rng(hash(`${m.seed}${v.me}${now}open`));
  const leader = others.filter((p) => menace(v.board, p) > 0.25).sort((a, b) => menace(v.board, b) - menace(v.board, a))[0];
  for (const q of others) {
    const b = bond(m, q), like = appeal(v, q, "open"), f = friction(v.board, v.me, q), V: Record<string, string> = { q: N(q) };
    // first, react to what just happened
    const broken = m.pacts.find((x) => x.with === q && x.status === "broken" && x.by === q && now - x.made <= 6 && !m.said.includes(`done-${x.made}-${x.kind}-${q}`));
    const hit = last?.outcomes.find((o) => o.power === q && strikesAt(o.order as Order, { ...v, board: { ...v.board, units: last.before, centers: last.centersBefore } }, v.me));
    const help = last?.outcomes.find((o) => o.power === q && o.code === "supported" && o.order.type === "support" && last.before.find((u) => provOf(u.loc) === (o.order as { from: string }).from)?.power === v.me);
    if (hit) V.p = PN((hit.order as { to: string }).to);
    if (broken) { m.said.push(`done-${broken.made}-${broken.kind}-${q}`); out.push({ to: q, text: say(m, "protest-broken", V), weight: 3 }); continue; }
    if (hit && b.lastAttack === now - 1 && rnd() < 0.75) { out.push({ to: q, text: say(m, "protest-attack", V), weight: 2.4, ...(like > -0.6 && rnd() < 0.5 && !atPeace(m, q) ? { proposal: { kind: "ceasefire", season: now } as Proposal } : {}) }); continue; }
    if (help && rnd() < 0.7) { out.push({ to: q, text: say(m, "thanks-support", V), weight: 1.4 }); }
    if (leader && leader !== q && rnd() < 0.5 * t.watch) {
      V.r = N(leader); V.n = String(centerCount(v.board, leader));
      const ally = like > 0 && !isAlly(m, q) && friction(v.board, q, leader) > 0.3;
      out.push({ to: q, text: say(m, "warn-leader", V), weight: 2.2, ...(ally ? { proposal: { kind: "alliance", against: leader, season: now } as Proposal } : {}) }); continue;
    }
    if (isAlly(m, q) || (atPeace(m, q) && b.trust > 0.45)) {
      const avoid = (p: Power) => p !== m.rival && (isAlly(m, p) || atPeace(m, p));
      const ask = jointMove(v, v.me, q, avoid), give = jointMove(v, q, v.me, avoid);
      if (ask && ask.gain >= 1.6 && rnd() < 0.75) { const mv = ask.move as { unit: string; to: string }; out.push({ to: q, weight: 1.2 + ask.gain * 0.3, text: say(m, "ask-support", { ...V, t: PN(mv.to), h: PN(ask.support.unit), f: PN(mv.unit) }), proposal: { kind: "support", season: now, orders: [{ power: q, order: ask.support }, { power: v.me, order: ask.move }] } }); continue; }
      if (give && give.gain >= 2 && rnd() < 0.45 + t.social * 0.3 && cost(v, [give.support]) < 1 + like) { const mv = give.move as { unit: string; to: string }; out.push({ to: q, weight: 1.1 + give.gain * 0.25, text: say(m, "offer-support", { ...V, t: PN(mv.to), h: PN(give.support.unit), f: PN(mv.unit) }), proposal: { kind: "offer-support", season: now, orders: [{ power: v.me, order: give.support }, { power: q, order: give.move }] } }); continue; }
      const danger = others.find((r) => r !== q && v.board.units.some((u) => u.power === r && homeCenters(q).some((c) => canEnter(u, c))));
      if (danger && rnd() < 0.2) { const c = homeCenters(q).find((h) => v.board.units.some((u) => u.power === danger && canEnter(u, h)))!; out.push({ to: q, weight: 0.8, text: say(m, "warn-attack", { ...V, r: N(danger), p: PN(c) }) }); }
      continue;
    }
    if (f < 0.25 && !leader) continue;
    if (m.rival && m.rival !== q && like > 0.15 && friction(v.board, q, m.rival) > 0.6 && rnd() < 0.7) { V.r = N(m.rival); out.push({ to: q, weight: 1.6 + like * 0.4, text: say(m, "ask-alliance", V), proposal: { kind: "alliance", against: m.rival, season: now } }); continue; }
    if (like > -0.05 && f > 0.5 && m.rival !== q && rnd() < 0.7) { out.push({ to: q, weight: 1.2 + f * 0.03, text: say(m, "ask-peace", V), proposal: { kind: "peace", season: now } }); continue; }
    const buf = buffers(v, q);
    if (buf.length && like > -0.5 && rnd() < 0.45) { const p = buf[Math.floor(rnd() * Math.min(2, buf.length))]; out.push({ to: q, weight: 1, text: say(m, "ask-dmz", { ...V, p: PN(p) }), proposal: { kind: "dmz", provinces: [p], season: now } }); }
  }
  return out.sort((a, b) => b.weight - a.weight);
}

/** The other side said yes to something this country proposed. */
export function accepted(v: View, by: Power, p: Proposal): Memory { v.memory = structuredClone(v.memory); agree(v, by, p); bond(v.memory, by).trust = Math.min(1, bond(v.memory, by).trust + 0.03); return v.memory; }

/** Answers something a person typed. `open` is the last offer this country made them that is still waiting. */
export function answerText(v: View, from: Power, text: string, open?: Proposal, group = false): Reply & { acceptsOpen?: boolean; declinesOpen?: boolean } {
  const m = (v.memory = structuredClone(v.memory)), r = read(text), now = seasonIndex(v.board), b = bond(m, from), like = appeal(v, from, "chat");
  const third = r.powers.filter((p) => p !== v.me && p !== from && isAlive(v.board, p)), V: Record<string, string> = { q: N(from), r: third[0] ? N(third[0]) : "", t: r.to ? PN(r.to) : "", p: r.places.map(PN).join(" and ") };
  const plain = (key: string): Reply => ({ memory: m, text: say(m, key, V, text) });
  const weigh = (p: Proposal): Reply => answerProposal(v, from, p);
  if (open && r.intent === "accept") return { ...plain(open.kind === "draw" ? "accept-draw" : "thanks"), acceptsOpen: true };
  if (open && r.intent === "decline") return { memory: m, text: say(m, "no-more", V), declinesOpen: true };
  switch (r.intent) {
    case "peace": return weigh({ kind: "peace", season: now });
    case "alliance": return weigh({ kind: "alliance", season: now, ...(third[0] ? { against: third[0] } : {}) });
    case "attack": {
      if (r.powers.includes(v.me) && !third.length) return plain(like > 0 ? "threat-afraid" : "threat-weak");
      const both = third[0] && jointMove({ ...v, memory: { ...m, rival: third[0] } }, from, v.me, (p) => p !== third[0]);
      if (r.to || both) { const p = supportFrom(v, r, from, "ask"); if (p) return weigh({ ...p, kind: "attack", against: third[0] }); }
      if (third[0]) return weigh({ kind: "alliance", against: third[0], season: now });
      return plain("clarify-support");
    }
    case "ask-support": {
      if (!r.to) return plain("clarify-support");
      const p = supportFrom(v, r, from, "ask");
      return p ? weigh(p) : plain("clarify-impossible");
    }
    case "offer-support": {
      const p = r.to ? supportFrom(v, r, from, "give") : null;
      if (p) return weigh(p);
      return r.to ? plain("clarify-impossible") : plain("clarify-support");
    }
    case "convoy": {
      const map = unitMap(v.board.units), army = [r.from, r.to].find((x) => x && map[x]?.power === from && map[x]?.type === "A"), goal = r.places.find((x) => x !== army && PROVINCES[x].type === "coastal");
      const fleet = v.board.units.find((u) => u.power === v.me && u.type === "F" && PROVINCES[provOf(u.loc)].type === "sea" && army && goal && canEnter(u, army) && canEnter(u, goal));
      if (!army || !goal) return plain("clarify");
      V.t = PN(goal);
      return fleet ? weigh({ kind: "convoy", season: now, orders: [{ power: v.me, order: { type: "convoy", unit: provOf(fleet.loc), from: army, to: goal } }, { power: from, order: { type: "move", unit: army, to: goal } }] }) : plain("clarify-impossible");
    }
    case "dmz": return r.places.length ? weigh({ kind: "dmz", provinces: r.places.slice(0, 4), season: now }) : weigh({ kind: "peace", season: now });
    case "territory": {
      const i = r.text.search(/\b(i|i'll|me|we)\b/i), y = r.text.search(/\byou\b/i), split: Proposal["split"] = { [v.me]: [], [from]: [] };
      for (const pl of r.places) { const at = r.text.toLowerCase().indexOf(PROVINCES[pl].name.toLowerCase()); const mine = i >= 0 && y >= 0 ? (y < i ? at < i : at > y) : true; split[mine ? v.me : from]!.push(pl); }
      return r.places.length ? weigh({ kind: "territory", split, season: now }) : plain("clarify");
    }
    case "draw": return weigh({ kind: "draw", season: now });
    case "accept": return plain(isAlly(m, from) ? "trust-yes" : "greet");
    case "decline": return plain("no-more");
    case "greet": return plain(group ? "group-hello" : "greet");
    case "thanks": return plain("thanks");
    case "plans": {
      const lie = rng(hash(m.seed + text))() < TRAITS[m.personality].deceit, target = lie ? live(v).find((p) => p !== from && p !== m.rival) : m.rival && m.rival !== from ? m.rival : undefined;
      if (!target || b.trust < 0.4) return plain("plans-vague");
      V.r = N(target); return plain("plans-friend");
    }
    case "trust": return plain(atPeace(m, from) ? "trust-yes" : "trust-no");
    case "threat": b.trust = Math.max(0, b.trust - 0.06); return plain(centerCount(v.board, from) > centerCount(v.board, v.me) + 2 && like > -0.5 ? "threat-afraid" : "threat-weak");
    case "accuse": return plain(b.betrayed > 0 || strikeRecently(v, from) ? "accused-guilty" : "accused-innocent");
    case "moving": {
      if (!r.to) return third[0] ? plain("noted-info") : plain("noted-move");
      const close = v.board.centers[r.to] === v.me || homeCenters(v.me).some((h) => touching(h).includes(r.to!) || h === r.to);
      return plain(close ? "noted-move-bad" : "noted-move");
    }
    case "info": return third[0] ? plain("noted-info") : plain("clarify");
    default: return plain("clarify");
  }
}
const strikeRecently = (v: View, q: Power) => v.recent.filter((r) => r.phase === "movement").slice(-2).some((r) => r.outcomes.some((o) => o.power === v.me && strikesAt(o.order as Order, { ...v, board: { ...v.board, units: r.before, centers: r.centersBefore } }, q)));

/** Turns "support me into Belgium from the North Sea" into actual orders, filling in what wasn't said. */
function supportFrom(v: View, r: Reading, from: Power, way: "ask" | "give"): Proposal | null {
  const map = unitMap(v.board.units), mover = way === "ask" ? from : v.me, helper = way === "ask" ? v.me : from, now = seasonIndex(v.board);
  let goal = r.to, unit = r.from && map[r.from]?.power === mover ? map[r.from] : undefined;
  // "support Paris to Burgundy": the first place is the mover's unit
  for (const pl of r.places) if (!unit && map[pl]?.power === mover && r.places.length > 1) { unit = map[pl]; goal = r.places.find((x) => x !== pl && canEnter(map[pl], x)) ?? goal; }
  if (!goal) return null;
  const helpers = v.board.units.filter((u) => u.power === helper && canEnter(u, goal!) && provOf(u.loc) !== goal).sort((a, b) => Number(PROVINCES[provOf(a.loc)].center) - Number(PROVINCES[provOf(b.loc)].center));
  const named = r.places.map((p) => map[p]).find((u) => u && u.power === helper && helpers.includes(u)), h = named ?? helpers[0];
  if (!h) return null;
  // the place named is where their own unit stands: support it holding
  if (map[goal]?.power === mover) return { kind: way === "ask" ? "support" : "offer-support", season: now, orders: [{ power: helper, order: { type: "support", unit: provOf(h.loc), from: goal } }] };
  const movers = unit && canEnter(unit, goal) ? [unit] : v.board.units.filter((u) => u.power === mover && canEnter(u, goal!));
  const mv = movers.find((u) => provOf(u.loc) !== provOf(h.loc)); if (!mv) return null;
  const to = steps(mv).find((s) => provOf(s) === goal)!;
  return { kind: way === "ask" ? "support" : "offer-support", season: now, orders: [{ power: helper, order: { type: "support", unit: provOf(h.loc), from: provOf(mv.loc), to: goal } }, { power: mover, order: { type: "move", unit: provOf(mv.loc), to } }] };
}
export { active };
