/** The calendar: what happens after orders, retreats and builds, and when the game is won. No clock, no players, no storage. */
import { CENTERS, POWERS, PROVINCES, PROVINCE_IDS, coastOf, homeCenters, provOf, touching, type Coast, type Power } from "../map/provinces";
import { adjudicate } from "./adjudicate";
import { unitMap } from "./legal";
import type { Board, BuildOrder, Order, Outcome, Report, RetreatOrder, Unit } from "./types";
import { VARIANTS, type VariantId } from "./variants";

const START: Record<Power, string> = {
  austria: "A vie,A bud,F tri", england: "F lon,F edi,A lvp", france: "A par,A mar,F bre", germany: "A ber,A mun,F kie",
  italy: "A rom,A ven,F nap", russia: "A mos,A war,F sev,F stp/sc", turkey: "A con,A smy,F ank",
};

export function newBoard(variant: VariantId = "standard"): Board {
  const units: Unit[] = [], centers: Record<string, Power> = {};
  for (const p of POWERS) {
    for (const s of START[p].split(",")) units.push({ power: p, type: s[0] as "A" | "F", loc: s.slice(2) });
    for (const c of homeCenters(p)) centers[c] = p;
  }
  return { year: VARIANTS[variant].startYear, season: "spring", phase: "movement", units, centers, dislodged: [] };
}

export const centerCount = (b: Board, p: Power) => Object.values(b.centers).filter((x) => x === p).length;
export const unitCount = (b: Board, p: Power) => b.units.filter((u) => u.power === p).length;
export const isAlive = (b: Board, p: Power) => unitCount(b, p) > 0 || centerCount(b, p) > 0 || b.dislodged.some((d) => d.unit.power === p);

/** Countries that hold still this turn. In the two-player game Italy wakes up once it has joined a side. */
export function idlePowers(b: Board, v: VariantId): Power[] {
  return v === "two" && b.italyJoined !== undefined && b.year >= 1915 ? [] : VARIANTS[v].idle;
}
/** Provinces nobody may enter: Italy while it is neutral in the two-player game. */
export function closedProvinces(b: Board, v: VariantId): Set<string> {
  return v === "two" && idlePowers(b, v).length ? new Set(PROVINCE_IDS.filter((p) => PROVINCES[p].country === "italy")) : new Set();
}
/** Which countries each player runs right now. */
export function groupsNow(b: Board, v: VariantId): Power[][] {
  const g = VARIANTS[v].groups.map((x) => [...x]);
  if (v === "two" && b.italyJoined !== undefined && b.year >= 1915) g[b.italyJoined].push("italy");
  return g;
}

// ---- movement ----

export function resolveMovement(b: Board, orders: Record<string, Order | undefined>, v: VariantId = "standard", coin?: () => number): { board: Board; report: Report } {
  const idle = new Set(idlePowers(b, v)), map = unitMap(b.units);
  const mine: Record<string, Order | undefined> = {};
  for (const [p, o] of Object.entries(orders)) if (map[p] && !idle.has(map[p].power)) mine[p] = o;
  for (const u of b.units) if (idle.has(u.power)) mine[provOf(u.loc)] = { type: "hold", unit: provOf(u.loc) };
  const r = adjudicate(b.units, mine, closedProvinces(b, v));
  const lost = r.dislodged.filter((d) => !d.options.length || idle.has(d.unit.power));
  for (const d of lost) {
    const o = r.outcomes.find((x) => x.unit === d.unit)!;
    o.note = idle.has(d.unit.power) ? "Nobody plays this country, so the unit is removed." : "There was nowhere to retreat, so the unit is removed.";
  }
  const board: Board = { ...b, units: r.units, dislodged: r.dislodged.filter((d) => !lost.includes(d)) };
  const report: Report = {
    year: b.year, season: b.season, phase: "movement", before: b.units, after: r.units, centersBefore: b.centers, centersAfter: b.centers,
    outcomes: r.outcomes, dislodged: r.dislodged, standoffs: r.standoffs, captured: [], eliminated: [],
  };
  if (board.dislodged.length) { board.phase = "retreats"; return { board, report }; }
  return { board: endSeason(board, report, v, coin), report };
}

// ---- retreats ----

export function resolveRetreats(b: Board, orders: Record<string, RetreatOrder | undefined>, v: VariantId = "standard", coin?: () => number): { board: Board; report: Report } {
  const wants = b.dislodged.map((d) => {
    const p = provOf(d.unit.loc), o = orders[p];
    return { d, p, o: o?.type === "retreat" && d.options.includes(o.to) ? o : o?.type === "disband" ? o : undefined };
  });
  const crowd: Record<string, number> = {};
  for (const w of wants) if (w.o?.type === "retreat") crowd[provOf(w.o.to)] = (crowd[provOf(w.o.to)] ?? 0) + 1;
  const units = [...b.units], outcomes: Outcome[] = [];
  for (const { d, p, o } of wants) {
    const base = { power: d.unit.power, unit: d.unit };
    if (o?.type !== "retreat") outcomes.push({ ...base, order: { type: "disband", unit: p }, ok: !!o, code: "disbanded", ...(o ? {} : { missing: true }) });
    else if (crowd[provOf(o.to)] > 1) outcomes.push({ ...base, order: o, ok: false, code: "retreat-clash", by: wants.filter((w) => w.p !== p && w.o?.type === "retreat" && provOf(w.o.to) === provOf(o.to)).map((w) => w.p) });
    else { units.push({ ...d.unit, loc: o.to }); outcomes.push({ ...base, order: o, ok: true, code: "retreated" }); }
  }
  const board: Board = { ...b, units, dislodged: [] };
  const report: Report = { year: b.year, season: b.season, phase: "retreats", before: b.units, after: units, centersBefore: b.centers, centersAfter: b.centers, outcomes, dislodged: b.dislodged, standoffs: [], captured: [], eliminated: [] };
  return { board: endSeason(board, report, v, coin), report };
}

/** After Spring: on to Fall. After Fall: centers change hands, then builds or the next Spring. */
function endSeason(b: Board, report: Report, v: VariantId, coin?: () => number): Board {
  const alive = POWERS.filter((p) => isAlive({ ...b, centers: report.centersBefore }, p) || report.before.some((u) => u.power === p));
  if (b.season === "spring") return { ...b, season: "fall", phase: "movement" };
  const centers = { ...b.centers };
  for (const u of b.units) {
    const c = provOf(u.loc);
    if (!CENTERS.includes(c) || centers[c] === u.power) continue;
    report.captured.push({ center: c, from: centers[c], to: u.power });
    centers[c] = u.power;
  }
  report.centersAfter = centers;
  let next: Board = { ...b, centers, phase: "builds" };
  if (v === "two" && next.year === 1914 && next.italyJoined === undefined) next = { ...next, italyJoined: (coin ?? Math.random)() < 0.5 ? 0 : 1 };
  report.eliminated = alive.filter((p) => !isAlive(next, p));
  return POWERS.some((p) => needsBuild(next, p, v)) ? next : nextYear(next);
}
const nextYear = (b: Board): Board => ({ ...b, year: b.year + 1, season: "spring", phase: "movement", dislodged: [] });

// ---- builds ----

export interface Adjustment { builds: number; removals: number; sites: string[] }
/** What a country may build or must remove this winter. Builds are capped by free home centers. */
export function adjustment(b: Board, p: Power, v: VariantId = "standard"): Adjustment {
  if (idlePowers(b, v).includes(p)) return { builds: 0, removals: 0, sites: [] };
  const diff = centerCount(b, p) - unitCount(b, p), busy = new Set(b.units.map((u) => provOf(u.loc)));
  const sites = homeCenters(p).filter((c) => b.centers[c] === p && !busy.has(c));
  return { builds: Math.max(0, Math.min(diff, sites.length)), removals: Math.max(0, -diff), sites };
}
/** Does this country have a decision to make? (Losing every unit it has is not one.) */
export function needsBuild(b: Board, p: Power, v: VariantId = "standard"): boolean {
  const a = adjustment(b, p, v);
  return a.builds > 0 || (a.removals > 0);
}

/**
 * Rulebook page 15: units on supply centers go last. Among the rest, the one farthest from any center its country owns goes
 * first, counting provinces whoever could cross them. Ties: fleets before armies, then the alphabet.
 */
export function civilDisorderRemovals(b: Board, p: Power, count: number): string[] {
  const dist: Record<string, number> = {}, q: string[] = [];
  for (const c of CENTERS) if (b.centers[c] === p) { dist[c] = 0; q.push(c); }
  while (q.length) { const x = q.shift()!; for (const y of touching(x)) if (dist[y] === undefined) { dist[y] = dist[x] + 1; q.push(y); } }
  return b.units.filter((u) => u.power === p).map((u) => ({ u, c: provOf(u.loc) }))
    .sort((x, y) => Number(PROVINCES[x.c].center) - Number(PROVINCES[y.c].center) || (dist[y.c] ?? 99) - (dist[x.c] ?? 99)
      || (x.u.type === y.u.type ? 0 : x.u.type === "F" ? -1 : 1) || PROVINCES[x.c].name.localeCompare(PROVINCES[y.c].name, "en"))
    .slice(0, count).map((x) => x.c);
}

export function checkBuild(b: Board, p: Power, o: BuildOrder, v: VariantId = "standard"): string | null {
  const a = adjustment(b, p, v);
  if (o.type === "waive") return a.builds ? null : "There is no build to leave unused.";
  if (o.type === "remove") return !a.removals ? "No unit has to be removed." : b.units.some((u) => provOf(u.loc) === o.unit && u.power === p) ? null : "That isn't one of your units.";
  const c = provOf(o.loc), info = PROVINCES[c];
  if (!a.builds) return "There is no build available.";
  if (!a.sites.includes(c)) return "Units are built only in your own home centers that you still hold and that are empty.";
  if (o.unitType === "A") return null;
  if (info.type === "inland") return "Only armies can be built inland.";
  if (info.coasts && !info.coasts.includes(coastOf(o.loc) as Coast)) return "Say which coast the fleet is built on.";
  return null;
}

export function resolveBuilds(b: Board, orders: Partial<Record<Power, BuildOrder[]>>, v: VariantId = "standard"): { board: Board; report: Report } {
  let units = [...b.units];
  const outcomes: Outcome[] = [];
  for (const p of POWERS) {
    const a = adjustment(b, p, v), list = orders[p] ?? [], seen = new Set<string>();
    if (a.removals) {
      const gone: string[] = [];
      for (const o of list) if (o.type === "remove" && gone.length < a.removals && !seen.has(o.unit) && !checkBuild(b, p, o, v)) { seen.add(o.unit); gone.push(o.unit); }
      const chosen = gone.length;
      if (gone.length < a.removals) gone.push(...civilDisorderRemovals({ ...b, units: b.units.filter((u) => !gone.includes(provOf(u.loc))) }, p, a.removals - gone.length));
      gone.forEach((g, i) => outcomes.push({ power: p, unit: b.units.find((u) => provOf(u.loc) === g)!, order: { type: "remove", unit: g }, ok: true, code: "removed", ...(i >= chosen ? { missing: true } : {}) }));
      units = units.filter((u) => !(u.power === p && gone.includes(provOf(u.loc))));
    } else if (a.builds) {
      let used = 0;
      for (const o of list) {
        if (used >= a.builds) break;
        if (o.type === "waive") { used++; outcomes.push({ power: p, unit: null, order: o, ok: true, code: "waived" }); continue; }
        if (o.type !== "build" || seen.has(provOf(o.loc)) || checkBuild(b, p, o, v)) continue;
        seen.add(provOf(o.loc)); used++;
        const u: Unit = { power: p, type: o.unitType, loc: o.unitType === "A" ? provOf(o.loc) : o.loc };
        units.push(u); outcomes.push({ power: p, unit: u, order: o, ok: true, code: "built" });
      }
      for (; used < a.builds; used++) outcomes.push({ power: p, unit: null, order: { type: "waive" }, ok: true, code: "waived", missing: true });
    }
  }
  const report: Report = { year: b.year, season: "winter", phase: "builds", before: b.units, after: units, centersBefore: b.centers, centersAfter: b.centers, outcomes, dislodged: [], standoffs: [], captured: [], eliminated: [] };
  return { board: nextYear({ ...b, units }), report };
}

// ---- who has to act ----

/** Countries that owe a decision in this phase. Idle countries never do. */
export function mustAct(b: Board, v: VariantId = "standard"): Power[] {
  const idle = new Set(idlePowers(b, v));
  return POWERS.filter((p) => !idle.has(p) && (b.phase === "movement" ? unitCount(b, p) > 0 : b.phase === "retreats" ? b.dislodged.some((d) => d.unit.power === p) : b.phase === "builds" && needsBuild(b, p, v)));
}

// ---- winning ----

export type EndReason = "solo" | "draw" | "turn-limit" | "time-limit";
export interface Ending { reason: EndReason; winners: Power[] }

const totals = (b: Board, v: VariantId) => groupsNow(b, v).map((g) => ({ g, n: g.reduce((s, p) => s + centerCount(b, p), 0) }));

/** Checked after every completed Fall. */
export function winner(b: Board, v: VariantId): Ending | null {
  const rule = VARIANTS[v];
  if (rule.countBy === "player") {
    const best = totals(b, v).find((t) => t.n >= rule.target);
    return best ? { reason: "solo", winners: best.g } : null;
  }
  const p = POWERS.find((x) => !rule.idle.includes(x) && centerCount(b, x) >= rule.target);
  return p ? { reason: "solo", winners: [p] } : null;
}
/** Most centers wins when turns or time run out, counted per player. Tied leaders share it. */
export function leaders(b: Board, v: VariantId, reason: "turn-limit" | "time-limit"): Ending {
  const t = totals(b, v), top = Math.max(...t.map((x) => x.n));
  return { reason, winners: t.filter((x) => x.n === top).flatMap((x) => x.g) };
}
export function seasonName(b: { year: number; season: string; phase: string }): string {
  return b.phase === "builds" ? `Winter ${b.year}` : `${b.season === "spring" ? "Spring" : "Fall"} ${b.year}`;
}
