/** Turns a set of written orders into a result: who moved, who was driven out, and why. */
import { PROVINCES, PROVINCE_IDS, provOf, type Power } from "../map/provinces";
import { CONVOY, HOLD, INDEX, MOVE, POWER_INDEX, SUPPORT_HOLD, SUPPORT_MOVE, Turn } from "./core";
import { checkOrder, steps, unitMap } from "./legal";
import type { Dislodged, Order, Outcome, Unit } from "./types";

export interface Resolution { outcomes: Outcome[]; units: Unit[]; dislodged: Dislodged[]; standoffs: string[] }
const LAND_ADJ = (a: string, b: string) => PROVINCES[a].army.includes(b);

/**
 * @param orders by province of the unit. A unit without one holds.
 * @param idle countries nobody plays: their units hold and never support (official games for fewer players, civil disorder).
 */
export function adjudicate(units: Unit[], orders: Record<string, Order | undefined>, closed: Set<string> = new Set()): Resolution {
  // Sorted by province, so the result can't depend on how the list was made.
  const list = [...units].sort((a, b) => INDEX[provOf(a.loc)] - INDEX[provOf(b.loc)]);
  const map = unitMap(list), t = new Turn(), pos: Record<string, number> = {};
  t.n = list.length;
  const used: Order[] = [], notes: (string | undefined)[] = [], written: (Order | undefined)[] = [];
  list.forEach((u, i) => {
    const p = provOf(u.loc), o = orders[p];
    pos[p] = i; written[i] = o;
    const c = o ? checkOrder(map, null, { ...o, unit: p } as Order, closed) : null;
    used[i] = c?.ok ? c.order : { type: "hold", unit: p };
    notes[i] = c && !c.ok ? c.reason : undefined;
    t.P[i] = INDEX[p]; t.W[i] = POWER_INDEX[u.power]; t.K[i] = HOLD; t.T[i] = -1; t.S[i] = -1; t.V[i] = 0;
  });
  const matched: boolean[] = list.map(() => true);
  used.forEach((o, i) => {
    if (o.type === "move") { t.K[i] = MOVE; t.T[i] = INDEX[provOf(o.to)]; }
    else if (o.type === "support") {
      const j = pos[o.from], them = used[j];
      if (!o.to) matched[i] = them.type !== "move";
      else matched[i] = them.type === "move" && provOf(them.to) === provOf(o.to) && (o.to.length <= 3 || o.to === them.to);
      if (matched[i]) { t.K[i] = o.to ? SUPPORT_MOVE : SUPPORT_HOLD; t.S[i] = j; t.T[i] = INDEX[provOf(o.to ?? o.from)]; }
    } else if (o.type === "convoy") {
      const j = pos[o.from], them = used[j];
      matched[i] = them.type === "move" && them.to === o.to;
      if (matched[i]) { t.K[i] = CONVOY; t.S[i] = j; }
    }
  });
  // By land or by sea? (rulebook page 18)
  t.at.fill(-1); list.forEach((_, i) => { t.at[t.P[i]] = i; });
  used.forEach((o, i) => {
    if (o.type !== "move" || list[i].type !== "A") return;
    if (!LAND_ADJ(o.unit, o.to)) { t.V[i] = 1; return; }
    if (!t.route(i, -1, true)) return;
    const own = list.some((f, c) => t.K[c] === CONVOY && t.S[c] === i && f.power === list[i].power && onRoute(t, i, c));
    if (own || o.viaConvoy) t.V[i] = 1;
  });
  t.resolve();

  const success = (i: number) => t.success(i);
  const attackerOf = (p: string) => t.attackers(INDEX[p]).find(success);
  const after: Unit[] = [], out: number[] = [];
  list.forEach((u, i) => {
    const o = used[i];
    if (o.type === "move" && success(i)) after.push({ ...u, loc: o.to });
    else if (attackerOf(o.unit) !== undefined) out.push(i);
    else after.push(u);
  });
  const taken = new Set(after.map((u) => provOf(u.loc)));
  const standoffs = PROVINCE_IDS.filter((p) => !taken.has(p) && t.attackers(INDEX[p]).some((m) => !success(m) && t.preventStrength(m) > 0));
  const dislodged: Dislodged[] = out.map((i) => {
    const u = list[i], a = attackerOf(provOf(u.loc))!, from = provOf(list[a].loc);
    return { unit: u, from, options: steps(u).filter((s) => { const p = provOf(s); return !taken.has(p) && !standoffs.includes(p) && !closed.has(p) && (p !== from || t.V[a] === 1); }) };
  });

  const outcomes: Outcome[] = list.map((u, i) => {
    const o = used[i], here = provOf(u.loc), a = attackerOf(here);
    const base = { power: u.power, unit: u, order: notes[i] ? written[i]! : o, ...(written[i] ? {} : { missing: true }) };
    const gone = a !== undefined && !(o.type === "move" && success(i)) ? { dislodgedFrom: provOf(list[a].loc) } : {};
    if (notes[i]) return { ...base, ok: false, code: "illegal", note: notes[i], ...gone } as Outcome;
    if (o.type === "hold") {
      const d = t.holdStrength(t.P[i]);
      return a === undefined ? { ...base, ok: true, code: "held", strength: d, against: Math.max(0, ...t.attackers(t.P[i]).map((m) => t.attackStrength(m))) } as Outcome
        : { ...base, ok: false, code: "dislodged", strength: d, against: t.attackStrength(a), ...gone } as Outcome;
    }
    if (o.type === "move") {
      const sea = t.V[i] ? { convoy: true } : {}, full = 1 + t.supports(i);
      if (success(i)) return { ...base, ok: true, code: "moved", strength: t.attackStrength(i), ...sea } as Outcome;
      if (!t.pathOpen(i)) {
        const fleets = list.filter((_, c) => t.K[c] === CONVOY && t.S[c] === i);
        const lost = fleets.filter((f) => attackerOf(provOf(f.loc)) !== undefined).map((f) => provOf(f.loc));
        return { ...base, ok: false, code: t.route(i, -1, true) ? "convoy-failed" : "no-convoy", by: lost, ...sea, ...gone } as Outcome;
      }
      const s = t.attackStrength(i), T = t.T[i], them = t.at[T], h = t.headToHead(i);
      const rivals = t.rivals(i).map((m) => ({ m, v: t.preventStrength(m) })).filter((r) => r.v > 0).sort((x, y) => y.v - x.v || t.P[x.m] - t.P[y.m]);
      const occupied = h >= 0 || (them >= 0 && !(t.K[them] === MOVE && success(them)));
      if (occupied && list[them].power === u.power && full > t.holdStrength(T) && full > (rivals[0]?.v ?? 0)) return { ...base, ok: false, code: "own-unit", strength: full, by: [provOf(list[them].loc)], ...sea, ...gone } as Outcome;
      const wall = occupied ? (h >= 0 ? 1 + t.supports(h) : t.holdStrength(T)) : 0;
      if (occupied && (s <= wall || !rivals.length)) return { ...base, ok: false, code: "blocked", strength: s || full, against: wall, by: [provOf(list[them].loc)], ...sea, ...gone } as Outcome;
      return { ...base, ok: false, code: "bounced", strength: s || full, against: rivals[0]?.v ?? wall, by: rivals.filter((r) => r.v === rivals[0].v).map((r) => provOf(list[r.m].loc)), ...sea, ...gone } as Outcome;
    }
    if (o.type === "support") {
      if (!matched[i]) return { ...base, ok: false, code: "unmatched", ...gone } as Outcome;
      if (success(i)) return { ...base, ok: true, code: "supported", ...gone } as Outcome;
      return { ...base, ok: false, code: "cut", by: [PROVINCE_IDS[t.P[t.cutBy(i) - 1]]], ...gone } as Outcome;
    }
    if (!matched[i]) return { ...base, ok: false, code: "idle-convoy", ...gone } as Outcome;
    const army = t.S[i], fine = a === undefined;
    return { ...base, ok: fine && t.pathOpen(army), code: fine ? (t.pathOpen(army) ? "convoyed" : "convoy-failed") : "dislodged", ...gone } as Outcome;
  });
  return { outcomes, units: after, dislodged, standoffs };
}

/** Is fleet c useful for some complete route of army i? */
function onRoute(t: Turn, i: number, c: number): boolean {
  // it is, unless dropping every other link leaves it apart from the army or the landing
  const reach = (from: number) => {
    const seen = new Set<number>(), q: number[] = [];
    const add = (x: number) => { if (!seen.has(x)) { seen.add(x); q.push(x); } };
    for (let x = 0; x < t.n; x++) if (t.K[x] === CONVOY && t.S[x] === i && touch(t.P[x], from)) add(x);
    while (q.length) { const y = q.pop()!; for (let x = 0; x < t.n; x++) if (t.K[x] === CONVOY && t.S[x] === i && touch(t.P[x], t.P[y])) add(x); }
    return seen;
  };
  return reach(t.P[i]).has(c) && reach(t.T[i]).has(c);
}
const touch = (a: number, b: number) => Object.values(PROVINCES[PROVINCE_IDS[a]].fleet).some((l) => l.some((q) => provOf(q) === PROVINCE_IDS[b]));
