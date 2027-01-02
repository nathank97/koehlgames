/** What a unit may be told to do, and why an order is not allowed. */
import { PROVINCES, SEAS, provOf, coastOf, type Power } from "../map/provinces";
import type { Order, Unit } from "./types";

export type UnitMap = Record<string, Unit>;
export const unitMap = (units: Unit[]): UnitMap => Object.fromEntries(units.map((u) => [provOf(u.loc), u]));

/** Provinces a unit can step to without help. Fleets get coasts ("spa/nc") where there is more than one. */
export function steps(u: Unit): string[] {
  const p = PROVINCES[provOf(u.loc)];
  return u.type === "A" ? p.army : p.fleet[coastOf(u.loc) ?? ""] ?? [];
}

/** Coasts an army could reach by sea, given where fleets are right now (whoever owns them). */
export function convoyReach(units: UnitMap, from: string, only?: (fleet: Unit) => boolean): string[] {
  if (PROVINCES[from].type !== "coastal") return [];
  const seen = new Set<string>(), out = new Set<string>(), queue: string[] = [];
  const visit = (sea: string) => {
    const u = units[sea];
    if (seen.has(sea) || PROVINCES[sea].type !== "sea" || u?.type !== "F" || (only && !only(u))) return;
    seen.add(sea); queue.push(sea);
  };
  for (const list of Object.values(PROVINCES[from].fleet)) list.forEach((q) => visit(provOf(q)));
  while (queue.length) for (const q of PROVINCES[queue.shift()!].fleet[""]) {
    const p = provOf(q);
    if (PROVINCES[p].type === "coastal") out.add(p); else visit(p);
  }
  out.delete(from);
  return [...out];
}

/** Could this unit move into that province at all (coasts don't matter)? This decides who can support whom. */
export const canEnter = (u: Unit, prov: string) => steps(u).some((s) => provOf(s) === prov);

export interface Choices {
  moves: string[];
  /** Coasts reachable only by convoy. */
  convoys: string[];
}
export function moveChoices(units: UnitMap, u: Unit, closed: Set<string> = NONE): Choices {
  const moves = steps(u).filter((s) => !closed.has(provOf(s)));
  const convoys = u.type === "A" ? convoyReach(units, provOf(u.loc)).filter((p) => !moves.includes(p) && !closed.has(p)) : [];
  return { moves, convoys };
}
const NONE = new Set<string>();

/** Provinces `target` could be heading for that `helper` can support. */
export function supportChoices(units: UnitMap, helper: Unit, target: Unit, closed: Set<string> = NONE): { hold: boolean; moves: string[] } {
  const here = provOf(helper.loc);
  const c = moveChoices(units, target, closed);
  const moves = [...new Set([...c.moves, ...c.convoys].map(provOf))].filter((p) => p !== here && canEnter(helper, p));
  return { hold: canEnter(helper, provOf(target.loc)), moves };
}

export type Check = { ok: true; order: Order } | { ok: false; reason: string };
const no = (reason: string): Check => ({ ok: false, reason });
const nameOf = (p: string) => PROVINCES[p]?.name ?? p;

/**
 * Is this order legal? Returns it tidied up (coasts filled in where only one is possible).
 * `closed` holds provinces nobody may enter (Italy in the two-player game).
 */
export function checkOrder(units: UnitMap, power: Power | null, o: Order, closed: Set<string> = NONE): Check {
  const u = units[o.unit];
  if (!u) return no(`There is no unit in ${nameOf(o.unit)}.`);
  if (power && u.power !== power) return no(`The unit in ${nameOf(o.unit)} isn't yours.`);
  const here = o.unit;
  if (o.type === "hold") return { ok: true, order: { type: "hold", unit: here } };

  const target = "to" in o && o.to ? provOf(o.to) : undefined;
  if (target && !PROVINCES[target]) return no(`${o.to} isn't a place on this map.`);
  if (target && closed.has(target)) return no(`${nameOf(target)} is closed while Italy is neutral.`);

  if (o.type === "move") {
    if (target === here) return no("A unit can't move to where it already is.");
    if (u.type === "A") {
      if (PROVINCES[target!].type === "sea") return no("Armies can't enter the sea. A fleet has to convoy them across.");
      const land = PROVINCES[here].army.includes(target!);
      const sea = convoyReach(units, here).includes(target!);
      if (!land && !sea) return no(PROVINCES[target!].type === "coastal" && PROVINCES[here].type === "coastal"
        ? `${nameOf(target!)} doesn't touch ${nameOf(here)}, and no chain of fleets joins them.` : `${nameOf(target!)} doesn't touch ${nameOf(here)}.`);
      return { ok: true, order: { type: "move", unit: here, to: target!, ...(o.viaConvoy && sea ? { viaConvoy: true } : {}) } };
    }
    if (PROVINCES[target!].type === "inland") return no("Fleets can't go inland.");
    const fits = steps(u).filter((s) => provOf(s) === target);
    if (!fits.length) return no(PROVINCES[here].army.includes(target!)
      ? `A fleet follows the coast, and ${nameOf(here)} and ${nameOf(target!)} don't share one${coastOf(u.loc) ? " from this side" : ""}.` : `${nameOf(target!)} can't be reached from ${nameOf(here)} by sea.`);
    if (coastOf(o.to)) return fits.includes(o.to) ? { ok: true, order: { type: "move", unit: here, to: o.to } } : no(`That coast of ${nameOf(target!)} can't be reached from here.`);
    if (fits.length > 1) return no(`Say which coast of ${nameOf(target!)}.`);
    return { ok: true, order: { type: "move", unit: here, to: fits[0] } };
  }

  const other = units[o.from];
  if (!other) return no(`There is no unit in ${nameOf(o.from)}.`);

  if (o.type === "support") {
    if (o.from === here) return no("A unit can't support itself.");
    if (!target) return canEnter(u, o.from) ? { ok: true, order: { type: "support", unit: here, from: o.from } } : no(`A unit can only support into a province it could move to itself, and it can't move to ${nameOf(o.from)}.`);
    if (target === here) return no("A unit can't support an attack on its own province.");
    if (target === o.from) return { ok: true, order: { type: "support", unit: here, from: o.from } };
    if (!canEnter(u, target)) return no(`A unit can only support into a province it could move to itself, and it can't move to ${nameOf(target)}.`);
    const c = moveChoices(units, other, closed);
    if (![...c.moves, ...c.convoys].some((s) => provOf(s) === target)) return no(`The unit in ${nameOf(o.from)} can't get to ${nameOf(target)}.`);
    const coast = coastOf(o.to!);
    return { ok: true, order: { type: "support", unit: here, from: o.from, to: coast && other.type === "F" ? o.to! : target } };
  }

  if (u.type !== "F" || PROVINCES[here].type !== "sea") return no("Only a fleet out at sea can convoy.");
  if (other.type !== "A") return no("Only armies can be convoyed.");
  if (target === o.from) return no("The army has to be taken somewhere else.");
  if (PROVINCES[target!].type !== "coastal" || PROVINCES[o.from].type !== "coastal") return no("A convoy runs from one coast to another.");
  if (!convoyReach(units, o.from).includes(target!)) return no(`No chain of fleets joins ${nameOf(o.from)} and ${nameOf(target!)}.`);
  return { ok: true, order: { type: "convoy", unit: here, from: o.from, to: target! } };
}

/** Where a fleet at sea can help take an army. */
export function convoyChoices(units: UnitMap, fleet: Unit, closed: Set<string> = NONE): { army: string; to: string[] }[] {
  const sea = provOf(fleet.loc);
  if (fleet.type !== "F" || PROVINCES[sea].type !== "sea") return [];
  const out: { army: string; to: string[] }[] = [];
  for (const u of Object.values(units)) {
    if (u.type !== "A") continue;
    const from = provOf(u.loc);
    const to = convoyReach(units, from).filter((t) => !closed.has(t) && usesSea(units, from, t, sea));
    if (to.length) out.push({ army: from, to });
  }
  return out;
}

/** Could this sea be part of a route from one coast to the other? */
function usesSea(units: UnitMap, from: string, to: string, sea: string): boolean {
  const spread = (coast: string) => {
    const seen = new Set<string>(), q: string[] = [];
    const visit = (s: string) => { if (PROVINCES[s].type === "sea" && units[s]?.type === "F" && !seen.has(s)) { seen.add(s); q.push(s); } };
    for (const l of Object.values(PROVINCES[coast].fleet)) l.forEach((x) => visit(provOf(x)));
    while (q.length) PROVINCES[q.pop()!].fleet[""].forEach((x) => visit(provOf(x)));
    return seen;
  };
  return spread(from).has(sea) && spread(to).has(sea);
}
export const seasNextTo = (p: string) => SEAS.filter((s) => PROVINCES[s].fleet[""].some((q) => provOf(q) === p));
