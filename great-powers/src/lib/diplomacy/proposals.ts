/** Structured offers between countries. Accepting one never changes anybody's orders. */
import { POWER_INFO, PROVINCES, provOf, type Power } from "../map/provinces";
import type { Board, Order, Unit } from "../engine/types";
import { checkOrder, unitMap } from "../engine/legal";
import { sentence } from "../engine/text";

export const PROPOSAL_KINDS = ["support", "offer-support", "attack", "convoy", "peace", "alliance", "ceasefire", "dmz", "territory", "draw"] as const;
export type ProposalKind = (typeof PROPOSAL_KINDS)[number];

export interface Proposal {
  kind: ProposalKind;
  /** Season it is about, as year * 2 + (fall ? 1 : 0). */
  season: number;
  /** Moves it asks for or offers, each with the country that would order it. */
  orders?: { power: Power; order: Order }[];
  /** Provinces to keep empty. */
  provinces?: string[];
  /** Who it is aimed at. */
  against?: Power;
  /** Who would get what. */
  split?: Partial<Record<Power, string[]>>;
  note?: string;
}
export type ProposalStatus = "open" | "accepted" | "declined" | "countered" | "expired";

export const KIND_NAMES: Record<ProposalKind, string> = {
  support: "Request support", "offer-support": "Offer support", attack: "Coordinated attack", convoy: "Request a convoy", peace: "Nonaggression agreement",
  alliance: "Alliance", ceasefire: "Ceasefire", dmz: "Demilitarized zone", territory: "Divide territory", draw: "Propose a draw",
};
export const seasonIndex = (b: { year: number; season: string }) => b.year * 2 + (b.season === "fall" ? 1 : 0);
export const seasonLabel = (i: number) => `${i % 2 ? "Fall" : "Spring"} ${Math.floor(i / 2)}`;
const names = (a: string[]) => a.map((p) => PROVINCES[provOf(p)].name).join(", ").replace(/, ([^,]*)$/, " and $1");

/** One or two plain sentences. */
export function describeProposal(p: Proposal, from: Power, units: Unit[]): string {
  const map = unitMap(units), me = POWER_INFO[from].name, when = seasonLabel(p.season);
  const orders = (p.orders ?? []).map((o) => `${POWER_INFO[o.power].name}: ${sentence(o.order, map)}`).join(". ");
  switch (p.kind) {
    case "support": return `${me} asks for support in ${when}. ${orders}.`;
    case "offer-support": return `${me} offers support in ${when}. ${orders}.`;
    case "attack": return `${me} proposes a joint attack${p.against ? ` on ${POWER_INFO[p.against].name}` : ""} in ${when}. ${orders}.`;
    case "convoy": return `${me} asks for a convoy in ${when}. ${orders}.`;
    case "peace": return `${me} proposes that neither side attacks the other.`;
    case "ceasefire": return `${me} asks for a ceasefire.`;
    case "alliance": return `${me} proposes an alliance${p.against ? ` against ${POWER_INFO[p.against].name}` : ""}.`;
    case "dmz": return `${me} proposes that nobody enters ${names(p.provinces ?? [])}.`;
    case "territory": return `${me} proposes a split: ${Object.entries(p.split ?? {}).map(([q, l]) => `${POWER_INFO[q as Power].name} gets ${names(l!)}`).join("; ")}.`;
    case "draw": return `${me} proposes that all surviving countries share a draw.`;
  }
}

/** Keeps only what makes sense, so a hand-made request can't store junk. Returns null if nothing useful is left. */
export function cleanProposal(raw: unknown, board: Board, members: Power[]): Proposal | null {
  const r = raw as Partial<Proposal> | null;
  if (!r || !PROPOSAL_KINDS.includes(r.kind as ProposalKind)) return null;
  const out: Proposal = { kind: r.kind as ProposalKind, season: seasonIndex(board) }, map = unitMap(board.units);
  const isPower = (x: unknown): x is Power => typeof x === "string" && x in POWER_INFO;
  const isProv = (x: unknown): x is string => typeof x === "string" && provOf(x) in PROVINCES;
  if (isPower(r.against) && !members.includes(r.against)) out.against = r.against;
  if (Array.isArray(r.orders)) {
    out.orders = [];
    for (const o of r.orders.slice(0, 10)) {
      if (!o || !isPower(o.power) || !members.includes(o.power) || typeof o.order !== "object" || !isProv(o.order?.unit)) continue;
      const c = checkOrder(map, o.power, o.order as Order);
      if (c.ok) out.orders.push({ power: o.power, order: c.order });
    }
  }
  if (Array.isArray(r.provinces)) out.provinces = [...new Set(r.provinces.filter(isProv).map(provOf))].slice(0, 6);
  if (r.split && typeof r.split === "object") {
    out.split = {};
    for (const [p, l] of Object.entries(r.split)) if (isPower(p) && members.includes(p) && Array.isArray(l)) out.split[p] = [...new Set(l.filter(isProv).map(provOf))].slice(0, 10);
  }
  if (typeof r.note === "string" && r.note.trim()) out.note = r.note.trim().slice(0, 300);
  if (["support", "offer-support", "attack", "convoy"].includes(out.kind) && !out.orders?.length) return null;
  if (out.kind === "dmz" && !out.provinces?.length) return null;
  if (out.kind === "territory" && !Object.values(out.split ?? {}).some((l) => l?.length)) return null;
  return out;
}
