/** Orders, retreats and builds for one computer country. Sees only its View. */
import { PROVINCES, provOf, type Power } from "../map/provinces";
import { adjustment, closedProvinces, idlePowers } from "../engine/game";
import type { Board, BuildOrder, Order, RetreatOrder } from "../engine/types";
import { seasonIndex } from "../diplomacy/proposals";
import { SKILL, Thinker, hash, pickBuilds, pickRemovals, pickRetreat } from "./search";
import { TRAITS, active, bond, outlook, strikes } from "./memory";
import type { View } from "./talk";

function thinker(v: View, board: Board = v.board): Thinker {
  const m = v.memory, t = TRAITS[m.personality], now = seasonIndex(v.board), deals = active(m), mine = deals.filter((p) => p.sincere);
  const due = mine.filter((p) => p.made === now && p.mine?.length).flatMap((p) => p.mine!);
  const expect = deals.filter((p) => p.made === now && p.theirs?.length).flatMap((p) => p.theirs!.map((order) => ({ order, power: p.with, chance: Math.min(0.95, 0.35 + bond(m, p.with).trust * 0.7) })));
  const same = (a: Order, b?: Order) => !!b && JSON.stringify(a) === JSON.stringify(b);
  /** Points for keeping promises, and the price of breaking them. A big enough prize can still be worth it. */
  const promise = (orders: Map<string, Order>) => {
    let s = 0;
    for (const p of mine) {
      const w = t.honor * (0.55 + bond(m, p.with).trust * 0.9), year = Math.max(0, v.board.year - 1906) * 0.05;
      if (["peace", "alliance", "ceasefire"].includes(p.kind)) { for (const o of orders.values()) if (strikes(o, p.with, v.board.units, v.board.centers) && !due.some((d) => same(d, o))) s -= 25 * w * Math.max(0.35, 1 - year); }
      else if (p.kind === "dmz") { for (const o of orders.values()) if (o.type === "move" && p.provinces!.includes(provOf(o.to))) s -= 3.5 * w; }
      else if (p.made === now) for (const d of p.mine ?? []) s += same(d, orders.get(d.unit)) ? 3 * w : -3 * w;
    }
    return s;
  };
  const skill = SKILL[m.difficulty];
  return new Thinker({ board, me: v.me, rel: outlook(m, v.me, v.board, v.recent), skill, seed: hash(`${m.seed}${v.me}${now}${board.phase}`), promise: mine.length ? promise : undefined, expect, must: due.length ? due : undefined, idle: idlePowers(v.board, v.variant), closed: closedProvinces(v.board, v.variant), drive: t.drive, guard: t.guard });
}

export const decideOrders = (v: View): Order[] => thinker(v).think().orders;

export function decideRetreats(v: View): RetreatOrder[] {
  const t = thinker(v), used = new Set<string>();
  return v.board.dislodged.filter((d) => d.unit.power === v.me).map((d) => {
    const unit = provOf(d.unit.loc), to = pickRetreat(t, d.unit, d.options.filter((o) => !used.has(provOf(o))));
    if (to) used.add(provOf(to));
    return to ? { type: "retreat", unit, to } : { type: "disband", unit };
  });
}
export function decideBuilds(v: View): BuildOrder[] {
  const a = adjustment(v.board, v.me, v.variant), t = thinker(v);
  if (a.builds) return pickBuilds(t, v.board, v.me, a.builds, a.sites);
  return pickRemovals(t, a.removals).map((unit) => ({ type: "remove", unit }));
}
/** The countries this one could be drawn into, for tests and logs. */
export const nearby = (b: Board, p: Power) => new Set(b.units.filter((u) => u.power === p).flatMap((u) => PROVINCES[provOf(u.loc)].army));
