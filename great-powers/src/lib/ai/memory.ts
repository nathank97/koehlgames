/** What one computer country remembers about the others, and its character. Saved with the game. */
import { CENTERS, POWERS, provOf, type Power } from "../map/provinces";
import type { Board, Order, Report } from "../engine/types";
import type { Proposal } from "../diplomacy/proposals";
import { seasonIndex } from "../diplomacy/proposals";
import { hash, rng, type Difficulty } from "./search";

export const PERSONALITIES = ["diplomat", "opportunist", "general", "defender", "manipulator", "balancer", "outsider"] as const;
export type Personality = (typeof PERSONALITIES)[number];
export interface Traits { name: string; about: string; /** weight on keeping its word */ honor: number; drive: number; guard: number; /** chance a promise is a lie */ deceit: number; /** how readily it makes deals */ social: number; /** how much a front-runner worries it */ watch: number; /** how fast trust moves */ feel: number }
export const TRAITS: Record<Personality, Traits> = {
  diplomat: { name: "The Diplomat", about: "Prefers cooperation and long friendships.", honor: 1, drive: 0.95, guard: 1, deceit: 0.03, social: 0.6, watch: 1, feel: 1.1 },
  opportunist: { name: "The Opportunist", about: "Goes where the door is open.", honor: 0.5, drive: 1.12, guard: 0.95, deceit: 0.2, social: 0.25, watch: 0.9, feel: 0.9 },
  general: { name: "The General", about: "Likes big coordinated offensives.", honor: 0.7, drive: 1.2, guard: 0.9, deceit: 0.1, social: 0.1, watch: 0.9, feel: 1 },
  defender: { name: "The Defender", about: "Secures its borders first.", honor: 0.85, drive: 0.92, guard: 1.35, deceit: 0.05, social: 0.35, watch: 1, feel: 1 },
  manipulator: { name: "The Manipulator", about: "Promises everybody something.", honor: 0.4, drive: 1.08, guard: 1, deceit: 0.45, social: 0.7, watch: 1, feel: 0.8 },
  balancer: { name: "The Balancer", about: "Works against whoever is ahead.", honor: 0.75, drive: 1, guard: 1.05, deceit: 0.1, social: 0.35, watch: 1.9, feel: 1 },
  outsider: { name: "The Outsider", about: "Keeps to itself and trusts slowly.", honor: 0.65, drive: 1.05, guard: 1.1, deceit: 0.15, social: -0.15, watch: 1, feel: 0.6 },
};

export interface Bond {
  /** 0 = never again, 0.5 = stranger, 1 = friend for life */
  trust: number;
  promised: number; kept: number; broken: number;      // what they promised me
  given: number; honored: number; betrayed: number;    // what I promised them
  attacks: number; helped: number; border: number; taken: number;
  lastAttack?: number;
  lastTalk?: number;
}
export interface Pact {
  kind: Proposal["kind"];
  with: Power;
  made: number;
  until: number;
  against?: Power;
  provinces?: string[];
  mine?: Order[];
  theirs?: Order[];
  /** False when I never meant it. */
  sincere: boolean;
  status: "active" | "kept" | "broken" | "ended";
  by?: Power;
}
export interface Memory {
  personality: Personality;
  difficulty: Difficulty;
  seed: number;
  bonds: Partial<Record<Power, Bond>>;
  pacts: Pact[];
  /** Who it is working against this year. */
  rival?: Power;
  /** Last lines said, so it doesn't repeat itself. */
  said: string[];
  /** Season it last opened talks. */
  talked?: number;
}

export function newMemory(me: Power, personality: Personality, difficulty: Difficulty, seed: number): Memory {
  const r = rng(seed ^ hash(me)), bonds: Memory["bonds"] = {};
  for (const p of POWERS) if (p !== me) bonds[p] = { trust: 0.42 + r() * 0.2 + TRAITS[personality].social * 0.06, promised: 0, kept: 0, broken: 0, given: 0, honored: 0, betrayed: 0, attacks: 0, helped: 0, border: 0, taken: 0 };
  return { personality, difficulty, seed, bonds, pacts: [], said: [] };
}
export const bond = (m: Memory, p: Power) => m.bonds[p]!;
const shift = (m: Memory, p: Power, d: number) => { const b = bond(m, p), f = TRAITS[m.personality].feel * (d < 0 ? 1 : 0.9); b.trust = Math.max(0, Math.min(1, b.trust + d * f)); };
export const active = (m: Memory, p?: Power) => m.pacts.filter((x) => x.status === "active" && (!p || x.with === p));
export const isAlly = (m: Memory, p: Power) => active(m, p).some((x) => x.kind === "alliance" && x.sincere);
export const atPeace = (m: Memory, p: Power) => active(m, p).some((x) => ["alliance", "peace", "ceasefire"].includes(x.kind));

/** Did this order go against country p: into its unit, its center, or helping somebody do that? */
export function strikes(o: Order, p: Power, before: Board["units"], centers: Record<string, Power>): boolean {
  const to = o.type === "move" ? o.to : o.type === "support" ? o.to : undefined;
  if (!to) return false;
  const t = provOf(to);
  return centers[t] === p || before.some((u) => u.power === p && provOf(u.loc) === t);
}
const same = (a: Order, b?: Order) => !!b && a.type === b.type && a.unit === b.unit && ("to" in a && a.to ? provOf(a.to) : "") === ("to" in b && b.to ? provOf(b.to) : "") && ("from" in a ? a.from : "") === ("from" in b ? b.from : "");

/** Looks at a revealed turn and updates trust. Uses only public orders and this country's own agreements. */
export function remember(m: Memory, me: Power, r: Report): Memory {
  const out: Memory = structuredClone(m);
  if (r.phase !== "movement") { if (r.phase === "builds") for (const p of POWERS) if (p !== me) { const b = bond(out, p); b.trust += (0.5 - b.trust) * 0.06; } return out; }
  const now = seasonIndex({ year: r.year, season: r.season }), orders = new Map(r.outcomes.map((o) => [provOf(o.unit!.loc), o]));
  const against = (p: Power, q: Power) => r.outcomes.filter((o) => o.power === p && o.code !== "illegal" && strikes(o.order as Order, q, r.before, r.centersBefore));
  for (const p of POWERS) {
    if (p === me) continue;
    const b = bond(out, p), hits = against(p, me);
    // a bounce both sides agreed on isn't an attack
    const agreed = active(out, p).flatMap((x) => x.theirs ?? []);
    const real = hits.filter((o) => !agreed.some((a) => same(a, o.order as Order)));
    if (real.length) { b.attacks += real.length; b.lastAttack = now; shift(out, p, -0.13 - 0.05 * real.length); }
    const aid = r.outcomes.filter((o) => o.power === p && o.code === "supported" && (o.order.type === "support") && r.before.find((u) => provOf(u.loc) === (o.order as { from: string }).from)?.power === me);
    if (aid.length) { b.helped += aid.length; shift(out, p, 0.12 * aid.length); }
    for (const c of r.captured) if (c.from === me && c.to === p) { b.taken++; shift(out, p, -0.15); }
    if (!real.length && atPeace(out, p)) shift(out, p, 0.03);
  }
  for (const x of out.pacts) {
    if (x.status !== "active") continue;
    const b = bond(out, x.with);
    if (["alliance", "peace", "ceasefire"].includes(x.kind)) {
      const agreed = (o: Order, list: "mine" | "theirs") => out.pacts.some((y) => y.with === x.with && y.made === now && (y[list] ?? []).some((a) => same(a, o)));
      const theirs = against(x.with, me).some((o) => !agreed(o.order as Order, "theirs")), ours = against(me, x.with).some((o) => !agreed(o.order as Order, "mine"));
      if (theirs) { x.status = "broken"; x.by = x.with; b.broken++; shift(out, x.with, -0.3); }
      else if (ours) { x.status = "broken"; x.by = me; b.betrayed++; }
      else if (now >= x.until) { x.status = "kept"; b.kept++; b.honored++; }
    } else if (x.kind === "dmz") {
      const inside = (p: Power) => r.outcomes.some((o) => o.power === p && o.order.type === "move" && x.provinces!.includes(provOf(o.order.to)));
      if (inside(x.with)) { x.status = "broken"; x.by = x.with; b.broken++; b.border++; shift(out, x.with, -0.2); } else if (inside(me)) { x.status = "broken"; x.by = me; b.betrayed++; } else if (now >= x.until) { x.status = "kept"; b.kept++; }
    } else if (x.made === now) {
      const did = (l?: Order[]) => !l?.length || l.every((a) => same(a, orders.get(a.unit)?.order as Order | undefined));
      const they = did(x.theirs), we = did(x.mine);
      x.status = they ? "kept" : "broken"; if (!they) x.by = x.with;
      if (x.theirs?.length) { if (they) { b.kept++; shift(out, x.with, 0.14); } else { b.broken++; shift(out, x.with, -0.2); } }
      if (x.mine?.length) { if (we) b.honored++; else b.betrayed++; }
    } else if (now > x.until) x.status = "ended";
  }
  out.pacts = out.pacts.filter((x) => x.status === "active" || now - x.made < 8).slice(-40);
  return out;
}

/** How countries have treated each other lately, from public orders only. feel[a][b] from -1 to 1. */
export function publicMood(recent: Report[]): number[][] {
  const f = POWERS.map(() => POWERS.map(() => 0)), moves = recent.filter((r) => r.phase === "movement").slice(-4);
  moves.forEach((r, i) => {
    const w = (i + 1) / moves.length;
    for (const o of r.outcomes) {
      if (o.code === "illegal") continue;
      const a = POWERS.indexOf(o.power), ord = o.order as Order;
      for (let q = 0; q < 7; q++) if (q !== a && strikes(ord, POWERS[q], r.before, r.centersBefore)) f[a][q] -= 0.2 * w;
      if (ord.type === "support") { const u = r.before.find((x) => provOf(x.loc) === ord.from); if (u && u.power !== o.power) f[a][POWERS.indexOf(u.power)] += 0.25 * w; }
    }
  });
  return f.map((r) => r.map((x) => Math.max(-1, Math.min(1, x))));
}

const size = (b: Board, p: Power) => CENTERS.reduce((n, c) => n + (b.centers[c] === p ? 1 : 0), 0);
/** How worrying a country's lead is, 0 and up. */
export function menace(b: Board, p: Power): number {
  const n = size(b, p); let second = 0; for (const q of POWERS) if (q !== p) second = Math.max(second, size(b, q));
  return Math.max(0, n - 5) * 0.15 + Math.max(0, n - second - 1) * 0.05 + (n >= 12 ? 0.3 : 0) + (n >= 15 ? 0.6 : 0);
}

/**
 * What experienced players know about the map: England and Turkey sit in corners and are hard to stop once they grow, so
 * they are watched early. Austria and Germany are open on every side, and a neighbor is usually better off with them as a
 * buffer. This is only how computers judge each other. The rules and the map treat every country the same.
 */
const CORNER: Partial<Record<Power, number>> = { england: 0.9, turkey: 1 }, MIDDLE: Partial<Record<Power, number>> = { austria: 1, germany: 0.75, italy: 0.2, russia: 0.2 };
const lean = (b: Board, q: Power) => { const n = size(b, q); return (n <= 7 ? (MIDDLE[q] ?? 0) * 0.8 : 0) - (CORNER[q] ?? 0) * 0.28 * Math.min(4, Math.max(0, n - 3)); };
/** Who feels how about whom, as this country sees it. */
export function outlook(m: Memory, me: Power, b: Board, recent: Report[]): number[][] {
  const mood = publicMood(recent), i = POWERS.indexOf(me), t = TRAITS[m.personality], clamp = (x: number) => Math.max(-1, Math.min(0.95, x));
  const rel = mood.map((row, a) => row.map((x, q) => clamp(-0.08 + x + (a === q ? 0 : lean(b, POWERS[q])) - menace(b, POWERS[q]) * (a === q ? 0 : 0.9))));
  for (const p of POWERS) {
    if (p === me) continue;
    const q = POWERS.indexOf(p), d = bond(m, p), threat = menace(b, p) * t.watch;
    const pact = active(m, p).filter((x) => x.sincere), ally = pact.some((x) => x.kind === "alliance"), peace = ally || pact.some((x) => x.kind === "peace" || x.kind === "ceasefire");
    rel[i][q] = clamp(lean(b, p) + (m.rival && m.rival !== p ? 0.45 : 0.02) + (d.trust - 0.5) * 0.9 + (ally ? 0.55 : peace ? 0.38 : 0) * (0.5 + t.honor * 0.5) - threat - (m.rival === p ? 0.45 : 0));
    const said = active(m, p), friend = said.some((x) => x.kind === "alliance") ? 0.5 : said.some((x) => ["peace", "ceasefire"].includes(x.kind)) ? 0.35 : 0;
    rel[q][i] = clamp(rel[q][i] * 0.6 + (d.trust - 0.5) * 0.8 + friend * (0.3 + d.trust) - menace(b, me) * 0.8);
  }
  return rel;
}
