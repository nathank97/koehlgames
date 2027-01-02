/** Turns orders, finished turns and plans into things the map can draw. */
import { POWER_INFO, provOf, type Power } from "@/lib/map/provinces";
import type { AnyOrder, Report, Unit } from "@/lib/engine/types";
import type { PlanMark } from "@/lib/game/types";
import type { Arrow, Tracked } from "../map/GameMap";

export function orderArrow(o: AnyOrder, color: string, state: Arrow["state"], id: string, at?: string): Arrow | null {
  switch (o.type) {
    case "move": return { id, kind: "move", from: at ?? o.unit, to: o.to, color, state };
    case "hold": return { id, kind: "hold", from: at ?? o.unit, color, state };
    case "support": return { id, kind: "support", from: at ?? o.unit, via: o.from, to: o.to, color, state };
    case "convoy": return { id, kind: "convoy", from: o.unit, via: o.from, to: o.to, color, state };
    case "retreat": return { id, kind: "retreat", from: at ?? o.unit, to: o.to, color, state };
    case "build": return { id, kind: "build", from: o.loc, unit: o.unitType, color, state };
    case "remove": case "disband": return { id, kind: "remove", from: at ?? o.unit, color, state };
    default: return null;
  }
}
export const planArrows = (marks: PlanMark[], tag = "p"): Arrow[] => marks.map((m, i) => ({ id: `${tag}${i}`, note: m.kind === "note" ? m.note : undefined, kind: m.kind === "note" ? "note" : m.kind === "defend" ? "hold" : m.kind === "convoy" ? "move" : m.kind, from: m.from, to: m.to, via: m.kind === "support" ? m.to : undefined, color: m.power ? tint(m.power) : m.kind === "support" ? "#ffe9a8" : m.kind === "convoy" ? "#8fd3ff" : "#ffffff", state: "plan" })).map((a) => (a.kind === "support" ? { ...a, to: undefined } : a)) as Arrow[];
/** Bright enough to see on the dark countries. */
export const tint = (p: Power) => ({ england: "#7f9fe8", france: "#8fc4f2", germany: "#b9bcc4", austria: "#f07b86", italy: "#7fcf8f", russia: "#fbf7ea", turkey: "#ffd25e" })[p];

export interface Frame { caption: string; units: Tracked[]; out: Unit[]; arrows: Arrow[]; clash: string[]; sound?: "battle" }
const idOf = (u: Unit) => `${u.power}${u.type}${provOf(u.loc)}`;
/** The steps of a turn's reveal. The result was worked out all at once; this only shows it in a readable order. */
export function frames(r: Report): Frame[] {
  const before: Tracked[] = r.before.map((u) => ({ ...u, id: idOf(u) })), locOf = Object.fromEntries(r.before.map((u) => [provOf(u.loc), u.loc])), out: Frame[] = [];
  const mk = (pick: (o: Report["outcomes"][number]) => boolean, done: boolean, cuts: boolean): Arrow[] => r.outcomes.flatMap((o, i) => { if (!pick(o) || o.missing) return []; const u = "unit" in o.order ? o.order.unit : undefined, st: Arrow["state"] = (cuts || done) && o.code === "cut" ? "cut" : done ? (o.ok ? "ok" : "fail") : undefined, a = orderArrow(o.order, tint(o.power), st, `o${i}`, u ? o.unit?.loc ?? locOf[u] : undefined); return a ? [{ ...a, dim: done && a.kind !== "move" && a.kind !== "retreat" }] : []; });
  if (r.phase === "movement") {
    const is = (...t: string[]) => (o: Report["outcomes"][number]) => t.includes(o.order.type), n = (t: string) => r.outcomes.filter((o) => o.order.type === t && !o.missing).length, cut = r.outcomes.filter((o) => o.code === "cut").length;
    const clash = [...new Set([...r.standoffs, ...r.outcomes.filter((o) => (o.code === "bounced" || o.code === "blocked") && o.order.type === "move").map((o) => provOf((o.order as { to: string }).to)), ...r.dislodged.map((d) => provOf(d.unit.loc))])];
    const moved: Tracked[] = before.filter((u) => !r.dislodged.some((d) => idOf(d.unit) === u.id)).map((u) => { const o = r.outcomes.find((x) => x.unit && idOf(x.unit) === u.id); return o?.code === "moved" ? { ...u, loc: (o.order as { to: string }).to } : u; });
    out.push({ caption: "The orders are opened", units: before, out: [], arrows: [], clash: [] });
    if (n("move")) out.push({ caption: `${n("move")} units are on the move`, units: before, out: [], arrows: mk(is("move"), false, false), clash: [] });
    if (n("support") + n("hold")) out.push({ caption: n("support") ? `${n("support")} give support` : "The rest hold", units: before, out: [], arrows: mk(is("move", "support", "hold"), false, false), clash: [] });
    if (n("convoy")) out.push({ caption: `${n("convoy")} fleet${n("convoy") > 1 ? "s" : ""} on convoy duty`, units: before, out: [], arrows: mk(() => true, false, false), clash: [] });
    if (cut) out.push({ caption: `${cut} support${cut > 1 ? "s are" : " is"} cut`, units: before, out: [], arrows: mk(() => true, false, true), clash: [] });
    if (clash.length) out.push({ caption: clash.length > 1 ? `${clash.length} provinces are contested` : "One province is contested", units: before, out: [], arrows: mk(() => true, false, true), clash, sound: "battle" });
    out.push({ caption: r.captured.length ? r.captured.map((c) => `${POWER_INFO[c.to].name} takes ${name(c.center)}`).join(". ") : "The result", units: moved, out: r.dislodged.map((d) => ({ ...d.unit, id: idOf(d.unit) }) as Tracked), arrows: mk(() => true, true, true), clash: [] });
    if (r.dislodged.length) out.push({ caption: r.dislodged.map((d) => `The ${POWER_INFO[d.unit.power].adj} ${d.unit.type === "A" ? "army" : "fleet"} is driven out of ${name(d.unit.loc)}`).join(". "), units: moved, out: r.dislodged.map((d) => ({ ...d.unit, id: idOf(d.unit) }) as Tracked), arrows: mk((o) => !!o.dislodgedFrom || o.order.type === "move", true, true), clash: [] });
  } else if (r.phase === "retreats") {
    out.push({ caption: "Retreats", units: before, out: r.dislodged.map((d) => d.unit), arrows: mk(() => true, false, false), clash: [] });
    out.push({ caption: r.captured.length ? r.captured.map((c) => `${POWER_INFO[c.to].name} takes ${name(c.center)}`).join(". ") : "Retreats are done", units: r.after.map((u) => ({ ...u })), out: [], arrows: mk(() => true, true, true), clash: [] });
  } else {
    out.push({ caption: `Winter ${r.year}: builds and removals`, units: before, out: [], arrows: mk((o) => o.order.type !== "waive", false, false), clash: [] });
    out.push({ caption: "The new year begins", units: r.after.map((u) => ({ ...u, id: idOf(u) })), out: [], arrows: mk((o) => o.order.type === "build", false, false), clash: [] });
  }
  return out;
}
import { PROVINCES } from "@/lib/map/provinces";
const name = (l: string) => PROVINCES[provOf(l)].name;
