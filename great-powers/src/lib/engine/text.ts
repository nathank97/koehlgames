/** Orders as words and in the standard short notation, and back again. */
import { COAST_NAMES, POWERS, POWER_INFO, PROVINCES, PROVINCE_IDS, coastOf, provOf, type Coast, type Power } from "../map/provinces";
import type { AnyOrder, Order, Outcome, Unit } from "./types";
import type { UnitMap } from "./legal";

export const placeName = (loc: string) => PROVINCES[provOf(loc)].name + (coastOf(loc) ? ` (${COAST_NAMES[coastOf(loc)!]})` : "");
export const placeAbbr = (loc: string) => PROVINCES[provOf(loc)].abbr + (coastOf(loc) ? `(${coastOf(loc)})` : "");
export const unitName = (u: Unit) => `${u.type === "A" ? "Army" : "Fleet"} ${placeName(provOf(u.loc))}`;
const T = (map: UnitMap, p: string) => map[p]?.type ?? "A";
const W = (map: UnitMap, p: string) => (T(map, p) === "A" ? "Army" : "Fleet");

/** "A Mar S A Par–Bur" */
export function notation(o: AnyOrder, map: UnitMap): string {
  switch (o.type) {
    case "hold": return `${T(map, o.unit)} ${placeAbbr(o.unit)} Holds`;
    case "move": return `${T(map, o.unit)} ${placeAbbr(o.unit)}–${placeAbbr(o.to)}${o.viaConvoy ? " via convoy" : ""}`;
    case "support": return `${T(map, o.unit)} ${placeAbbr(o.unit)} S ${T(map, o.from)} ${placeAbbr(o.from)}${o.to ? `–${placeAbbr(o.to)}` : ""}`;
    case "convoy": return `F ${placeAbbr(o.unit)} C A ${placeAbbr(o.from)}–${placeAbbr(o.to)}`;
    case "retreat": return `${T(map, o.unit)} ${placeAbbr(o.unit)}–${placeAbbr(o.to)}`;
    case "disband": return `${T(map, o.unit)} ${placeAbbr(o.unit)} Disbands`;
    case "build": return `Build ${o.unitType} ${placeAbbr(o.loc)}`;
    case "remove": return `Remove ${T(map, o.unit)} ${placeAbbr(o.unit)}`;
    case "waive": return "Waive a build";
  }
}

/** "Army Marseilles supports Paris moving to Burgundy" */
export function sentence(o: AnyOrder, map: UnitMap): string {
  switch (o.type) {
    case "hold": return `${W(map, o.unit)} ${placeName(o.unit)} holds`;
    case "move": return `${W(map, o.unit)} ${placeName(o.unit)} moves to ${placeName(o.to)}${o.viaConvoy ? " by convoy" : ""}`;
    case "support": return o.to ? `${W(map, o.unit)} ${placeName(o.unit)} supports ${placeName(o.from)} moving to ${placeName(o.to)}` : `${W(map, o.unit)} ${placeName(o.unit)} supports ${placeName(o.from)} holding`;
    case "convoy": return `Fleet ${placeName(o.unit)} convoys ${placeName(o.from)} to ${placeName(o.to)}`;
    case "retreat": return `${W(map, o.unit)} ${placeName(o.unit)} retreats to ${placeName(o.to)}`;
    case "disband": return `${W(map, o.unit)} ${placeName(o.unit)} disbands`;
    case "build": return `Build ${o.unitType === "A" ? "an army" : "a fleet"} in ${placeName(o.loc)}`;
    case "remove": return `Remove the ${W(map, o.unit).toLowerCase()} in ${placeName(o.unit)}`;
    case "waive": return "Leave one build unused";
  }
}

const LOOKUP: Record<string, string> = {};
for (const p of PROVINCE_IDS) { LOOKUP[p] = p; LOOKUP[PROVINCES[p].name.toLowerCase()] = p; }
Object.assign(LOOKUP, { kiel: "kie", "st petersburg": "stp", stpetersburg: "stp", "mid-atlantic": "mid", "mid atlantic": "mid", lyo: "gol", iris: "iri", skagerrack: "ska", nwg: "nrg", tys: "tyn" });
export const findPlace = (s: string): string | undefined => LOOKUP[s.trim().toLowerCase().replace(/\.$/, "").replace(/\s+/g, " ")];
function loc(s: string): string {
  const m = s.trim().match(/^(.*?)\s*(?:\(?\s*\/?\s*(nc|sc|ec)\s*\)?)?$/i)!;
  const p = findPlace(m[1]);
  if (!p) throw new Error(`Unknown place: ${s}`);
  return p + (m[2] ? "/" + (m[2].toLowerCase() as Coast) : "");
}
const ADJ = new RegExp(`\\b(${POWERS.map((p) => POWER_INFO[p].adj).join("|")})\\b\\s*`, "gi");

/** Reads "A Par-Bur", "F Den S F Bal", "F Nth C A Lon-Nwy", "A Ven H". */
export function parseOrder(text: string): { order: Order; unit: { type: "A" | "F" | null; loc: string } } {
  const s = text.replace(ADJ, "").replace(/[–—]/g, "-").replace(/\bvia convoy\b/i, "@").trim();
  const via = s.includes("@"), b = s.replace("@", "").trim();
  const unit = (x: string) => { const m = x.trim().match(/^(?:(A|F)\s+)?(.+)$/)!; return { type: (m[1] as "A" | "F") ?? null, loc: loc(m[2]) }; };
  let m = b.match(/^(.+?)\s+([SC])\s+(.+?)(?:\s*-\s*(?:Holds?|H)|\s+(?:Holds?|H))?$/);
  if (m) {
    const me = unit(m[1]), [f, to] = splitMove(m[3]);
    const from = provOf(unit(f).loc);
    if (m[2] === "C") return { unit: me, order: { type: "convoy", unit: provOf(me.loc), from, to: loc(to!) } };
    return { unit: me, order: { type: "support", unit: provOf(me.loc), from, ...(to ? { to: loc(to) } : {}) } };
  }
  m = b.match(/^(.+?)(?:\s*-\s*|\s+)(?:Holds?|H)$/);
  if (m) { const me = unit(m[1]); return { unit: me, order: { type: "hold", unit: provOf(me.loc) } }; }
  const [f, to] = splitMove(b), me = unit(f);
  if (!to) throw new Error(`Can't read order: ${text}`);
  return { unit: me, order: { type: "move", unit: provOf(me.loc), to: loc(to), ...(via ? { viaConvoy: true } : {}) } };
}
/** Splits at the dash, without breaking "Mid-Atlantic". */
function splitMove(s: string): [string, string | undefined] {
  for (let i = s.indexOf("-"); i >= 0; i = s.indexOf("-", i + 1)) {
    try { loc(s.slice(0, i).trim().replace(/^[AF]\s+/, "")); loc(s.slice(i + 1)); return [s.slice(0, i).trim(), s.slice(i + 1).trim()]; } catch { /* try the next dash */ }
  }
  return [s, undefined];
}

const P = (id: string) => PROVINCES[provOf(id)].name;
const list = (a: string[]) => (a.length < 2 ? a.join("") : `${a.slice(0, -1).join(", ")} and ${a[a.length - 1]}`);
const who = (p: Power) => POWER_INFO[p].name;

/** A headline and a few sentences saying why an order turned out the way it did, from the actual calculation. */
export function explain(r: Outcome, before: Unit[]): { title: string; lines: string[] } {
  const map: UnitMap = Object.fromEntries(before.map((u) => [provOf(u.loc), u]));
  const o = r.order, owner = (p: string) => (map[p] ? POWER_INFO[map[p].power].adj : ""), lines: string[] = [];
  const unitAt = (p: string) => `the ${owner(p)} ${W(map, p).toLowerCase()} in ${P(p)}`;
  const gone = r.dislodgedFrom && r.code !== "dislodged" ? [`It was then driven out of ${P((o as { unit: string }).unit)} by an attack from ${P(r.dislodgedFrom)}.`] : [];
  const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
  switch (r.code) {
    case "moved": {
      const to = (o as { to: string }).to, s = r.strength ?? 1;
      if (s > 1) lines.push(`${who(r.power)} attacked with strength ${s} (1 for the unit, ${s - 1} from support).`);
      if (r.convoy) lines.push("The army crossed by sea, and the convoy held.");
      return { title: `Moved to ${placeName(to)}`, lines: lines.length ? lines : ["Nothing stood in the way."] };
    }
    case "blocked": return { title: `Attack on ${P((o as { to: string }).to)} failed`, lines: [`${who(r.power)} attacked with strength ${r.strength}.`, r.dislodgedFrom === r.by![0] ? `${cap(unitAt(r.by![0]))} came the other way with strength ${r.against}.` : `${cap(unitAt(r.by![0]))} met it with strength ${r.against}.`, "An attack has to be stronger than what it meets, not just equal.", ...gone] };
    case "bounced": return { title: `Standoff in ${P((o as { to: string }).to)}`, lines: [`${who(r.power)} moved with strength ${r.strength}.`, `${cap(list(r.by!.map(unitAt)))} tried to enter with strength ${r.against}.`, r.strength === r.against ? "Equal strength, so nobody got in." : "The other move was stronger.", ...gone] };
    case "own-unit": return { title: `Attack on ${P((o as { to: string }).to)} failed`, lines: [`${cap(unitAt(r.by![0]))} was still there.`, "A country can't drive out its own unit.", ...gone] };
    case "no-convoy": return { title: "No convoy", lines: ["The army needed fleets to carry it, and no unbroken chain was ordered to do that.", ...gone] };
    case "convoy-failed": return o.type === "convoy"
      ? { title: "Convoy failed", lines: ["This fleet did its part, but the route was broken somewhere else.", ...gone] }
      : { title: "Convoy failed", lines: [r.by?.length ? `${cap(list(r.by.map(unitAt)))} ${r.by.length > 1 ? "were" : "was"} driven out.` : "The attack on the convoy and the landing depended on each other, so the convoy is blocked.", "No other sea route was left.", ...gone] };
    case "held": return { title: `${P((o as { unit: string }).unit)} held`, lines: r.against ? [`Attacked with strength ${r.against}, defended with strength ${r.strength}.`] : ["Nobody attacked."] };
    case "dislodged": return { title: `Driven out of ${P((o as { unit: string }).unit)}`, lines: [o.type === "convoy" ? "The convoying fleet was attacked and beaten." : `Attacked from ${P(r.dislodgedFrom!)} with strength ${r.against}, defended with strength ${r.strength}.`, "It must retreat or disband."] };
    case "supported": return { title: "Support given", lines: [(o as { to?: string }).to ? `Added 1 to the attack on ${P((o as { to: string }).to)}.` : `Added 1 to the defense of ${P((o as { from: string }).from)}.`, ...gone] };
    case "cut": return { title: `Support from ${P((o as { unit: string }).unit)} was cut`, lines: [`${cap(unitAt(r.by![0]))} attacked ${P((o as { unit: string }).unit)}, so its support was cancelled.`, ...gone] };
    case "unmatched": {
      const s = o as { from: string; to?: string };
      return { title: "Support not used", lines: [s.to ? `The unit in ${P(s.from)} did not move to ${placeName(s.to)}.` : `The unit in ${P(s.from)} moved instead of staying, so it couldn't be supported in place.`, ...gone] };
    }
    case "convoyed": return { title: "Convoy completed", lines: ["The sea route stayed open.", ...gone] };
    case "idle-convoy": return { title: "Convoy not used", lines: ["The army did not make the move this fleet was told to carry.", ...gone] };
    case "illegal": return { title: "Order not possible", lines: [r.note ?? "", "The unit held its position.", ...gone] };
    case "retreated": return { title: `Retreated to ${placeName((o as { to: string }).to)}`, lines: [] };
    case "retreat-clash": return { title: "Retreat failed", lines: [`More than one unit retreated to ${P((o as { to: string }).to)}, so all of them were disbanded.`] };
    case "disbanded": return { title: "Disbanded", lines: [r.missing ? "No retreat was ordered." : r.note ?? "By choice."] };
    case "built": return { title: sentence(o, map), lines: [] };
    case "removed": return { title: sentence(o, map), lines: [r.missing ? "No removal was ordered, so the civil disorder rule picked this unit." : ""].filter(Boolean) };
    case "waived": return { title: "Build left unused", lines: [] };
  }
}
