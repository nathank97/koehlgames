/** One round of talks at the start of a season: computer countries approach each other and the humans. */
import { POWERS, type Power } from "../map/provinces";
import type { Proposal, ProposalStatus } from "../diplomacy/proposals";
import { accepted, answerProposal, openTalks, type Opening, type View } from "./talk";

export interface Spoken { from: Power; to: Power; text: string; proposal?: Proposal; status?: ProposalStatus; /** index of the message this answers */ re?: number }

/**
 * @param views one per computer country. Each holds only what that country may know. Their memories are updated.
 * @param humans countries run by people: they get the message and answer when they like.
 * @param cap most messages one person gets per season, so six computers don't bury them.
 */
export function holdTalks(views: Partial<Record<Power, View>>, humans: Power[], cap = 4): Spoken[] {
  const out: Spoken[] = [], ais = POWERS.filter((p) => views[p]), toHumans: { from: Power; o: Opening }[] = [];
  const openings = ais.flatMap((p) => openTalks(views[p]!).map((o) => ({ from: p, o }))).sort((a, b) => b.o.weight - a.o.weight);
  const count: Partial<Record<Power, number>> = {}, pairs = new Set<string>();
  for (const { from, o } of openings) {
    if (humans.includes(o.to)) { toHumans.push({ from, o }); continue; }
    const other = views[o.to]; if (!other) continue;
    const pair = [from, o.to].sort().join();
    count[from] = (count[from] ?? 0) + 1;
    if (count[from]! > 3 || (pairs.has(pair) && !o.proposal)) continue;
    pairs.add(pair);
    const at = out.push({ from, to: o.to, text: o.text, proposal: o.proposal, status: o.proposal ? "open" : undefined }) - 1;
    if (!o.proposal) continue;
    const r = answerProposal(other, from, o.proposal);
    other.memory = r.memory;
    out[at].status = r.accept ? "accepted" : r.counter ? "countered" : "declined";
    out.push({ from: o.to, to: from, text: r.text, re: at, ...(r.counter ? { proposal: r.counter, status: "open" as const } : {}) });
    if (r.accept) accepted(views[from]!, o.to, o.proposal);
    else if (r.counter) {
      const back = answerProposal(views[from]!, o.to, r.counter), c = out.length - 1;
      views[from]!.memory = back.memory;
      out[c].status = back.accept ? "accepted" : "declined";
      out.push({ from, to: o.to, text: back.text, re: c });
      if (back.accept) accepted(other, from, r.counter);
    }
  }
  const got: Partial<Record<Power, number>> = {}, said = new Set<string>();
  for (const { from, o } of toHumans) {
    const k = `${from}>${o.to}`; if (said.has(k) || (got[o.to] ?? 0) >= cap) continue;
    said.add(k); got[o.to] = (got[o.to] ?? 0) + 1;
    out.push({ from, to: o.to, text: o.text, proposal: o.proposal, status: o.proposal ? "open" : undefined });
  }
  return out;
}
