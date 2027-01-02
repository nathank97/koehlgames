import { adjudicate } from "@/lib/engine/adjudicate";
import { parseOrder } from "@/lib/engine/text";
import { POWERS, POWER_INFO, provOf, type Power } from "@/lib/map/provinces";
import type { Order, Unit } from "@/lib/engine/types";

const powerOf = (s: string) => POWERS.find((p) => p === s.trim().toLowerCase() || POWER_INFO[p].adj.toLowerCase() === s.trim().toLowerCase())!;

/** "Germany: A Ber-Sil; A Mun Holds" per line. A word in [brackets] after a unit's order is ignored. */
export function setup(text: string) {
  const units: Unit[] = [], orders: Record<string, Order> = {};
  for (const line of text.trim().split("\n")) {
    const i = line.indexOf(":"), power = powerOf(line.slice(0, i)) as Power;
    for (const part of line.slice(i + 1).split(";")) {
      const t = part.trim().replace(/\.$/, "");
      if (!t) continue;
      const o = parseOrder(t);
      units.push({ power, type: o.unit.type ?? "A", loc: o.unit.loc });
      orders[provOf(o.unit.loc)] = o.order;
    }
  }
  return { units, orders };
}

/** Runs the orders. Returns the provinces whose orders failed, who was driven out, and where everyone stands. */
export function run(text: string) {
  const { units, orders } = setup(text);
  const r = adjudicate(units, orders);
  return {
    failed: r.outcomes.filter((o) => !o.ok).map((o) => provOf(o.unit!.loc)).sort().join(" "),
    out: r.dislodged.map((d) => provOf(d.unit.loc)).sort().join(" "),
    at: (p: string) => { const u = r.units.find((x) => provOf(x.loc) === p); return u ? `${u.power} ${u.type}` : ""; },
    ...r,
  };
}
export const sorted = (s: string) => s.split(" ").filter(Boolean).sort().join(" ");
