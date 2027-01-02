/**
 * How the computer players think about the board.
 *
 * 1. Every country gets a set of sensible order sets, built from what each province is worth to it.
 * 2. Those are played against each other many times with the real rules engine. Countries drift toward what works
 *    against what the others are likely to do (regret matching).
 * 3. The best of ours is then polished, one unit at a time.
 *
 * Nothing here can see another country's orders. Everyone else's are guesses made from the public board.
 */
import { CENTERS, POWERS, PROVINCES, PROVINCE_IDS, provOf, type Power } from "../map/provinces";
import { CONVOY, HOLD, INDEX, IS_SEA, LAND_TOUCH, MOVE, NP, POWER_INDEX, SEA_TOUCH, SUPPORT_HOLD, SUPPORT_MOVE, Turn } from "../engine/core";
import type { Board, Order } from "../engine/types";

// ---- tables ----
export const LOCS: string[] = [];
for (const p of PROVINCE_IDS) { const c = PROVINCES[p].coasts; if (c) LOCS.push(p, ...c.map((x) => `${p}/${x}`)); else LOCS.push(p); }
export const LOC: Record<string, number> = Object.fromEntries(LOCS.map((l, i) => [l, i]));
const NL = LOCS.length;
const LP = LOCS.map((l) => INDEX[provOf(l)]);
/** Steps by type (0 army, 1 fleet) and location. */
const STEP: number[][][] = [
  LOCS.map((l) => (l.length > 3 ? [] : PROVINCES[l].army.map((q) => LOC[q]))),
  LOCS.map((l) => (PROVINCES[provOf(l)].fleet[l.length > 3 ? l.slice(4) : ""] ?? []).map((q) => LOC[q])),
];
/** ENTER[type][loc * NP + prov]: can it step into that province? */
const ENTER = [new Uint8Array(NL * NP), new Uint8Array(NL * NP)];
STEP.forEach((byLoc, t) => byLoc.forEach((list, l) => list.forEach((q) => { ENTER[t][l * NP + LP[q]] = 1; })));
/** Moves needed to reach a province. */
const DIST = [new Uint8Array(NL * NP).fill(30), new Uint8Array(NL * NP).fill(30)];
for (const t of [0, 1]) for (let s = 0; s < NL; s++) {
  if (!STEP[t][s].length) continue;
  const seen = new Uint8Array(NL), q = [s], d = [0]; seen[s] = 1;
  for (let i = 0; i < q.length; i++) { const k = s * NP + LP[q[i]]; if (d[i] < DIST[t][k]) DIST[t][k] = d[i]; for (const x of STEP[t][q[i]]) if (!seen[x]) { seen[x] = 1; q.push(x); d.push(d[i] + 1); } }
}
// an army can also be shipped, so coasts are never "unreachable", just slow
for (let s = 0; s < NL; s++) for (let p = 0; p < NP; p++) if (DIST[0][s * NP + p] === 30 && STEP[0][s].length && PROVINCES[PROVINCE_IDS[p]].type !== "sea") DIST[0][s * NP + p] = 5;
const SC = CENTERS.map((c) => INDEX[c]);
const IS_SC = new Uint8Array(NP); SC.forEach((c) => { IS_SC[c] = 1; });
const HOME = PROVINCE_IDS.map((p) => (PROVINCES[p].center && PROVINCES[p].country ? POWER_INDEX[PROVINCES[p].country!] : -1));

export interface Skill { sets: number; rounds: number; samples: number; polish: number; noise: number; ms: number }
export const SKILL = {
  easy: { sets: 6, rounds: 10, samples: 4, polish: 0, noise: 2.6, ms: 120 },
  normal: { sets: 12, rounds: 30, samples: 8, polish: 1, noise: 1.2, ms: 350 },
  hard: { sets: 18, rounds: 60, samples: 14, polish: 2, noise: 0.9, ms: 800 },
} satisfies Record<string, Skill>;
export type Difficulty = keyof typeof SKILL;

/** One country's orders in compact form, lined up with its units. */
export interface Plan { k: number[]; t: number[]; to: number[]; s: number[]; bonus: number }

export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };

export interface ThinkInput {
  board: Board;
  me: Power;
  /** rel[a][b] from -1 (enemy) to 1 (ally): how a is thought to feel about b. */
  rel: number[][];
  skill: Skill;
  seed: number;
  /** Extra points for one of my plans: promises kept or broken. */
  promise?: (orders: Map<string, Order>) => number;
  /** Orders others have promised me, with how likely I think they are. */
  expect?: { order: Order; power: Power; chance: number }[];
  /** Always try plans that include these orders of mine. */
  must?: Order[];
  /** Countries that hold still. */
  idle?: Power[];
  closed?: Set<string>;
  /** Appetite for attack, about 0.7 to 1.3. */
  drive?: number;
  /** Weight on guarding what it has, about 0.7 to 1.5. */
  guard?: number;
}

export class Thinker {
  n: number; P: Int16Array; L: Int16Array; W: Int8Array; Y: Int8Array;
  own = new Int8Array(NP).fill(-1);
  at = new Int16Array(NP).fill(-1);
  mine: number[][] = POWERS.map(() => []);
  field: Float32Array[] = [];
  sc = new Int8Array(7);
  fall: boolean;
  me: number;
  turn = new Turn();
  rnd: () => number;
  closed: Uint8Array = new Uint8Array(NP);
  idle = new Set<number>();
  private nextOwn = new Int8Array(NP);
  private newLoc = new Int16Array(80);
  private cnt = new Float32Array(7);

  input: ThinkInput;
  constructor(input: ThinkInput) {
    this.input = input;
    const b = input.board;
    this.n = b.units.length; this.fall = b.season === "fall"; this.me = POWER_INDEX[input.me]; this.rnd = rng(input.seed);
    this.P = new Int16Array(this.n); this.L = new Int16Array(this.n); this.W = new Int8Array(this.n); this.Y = new Int8Array(this.n);
    b.units.forEach((u, i) => { this.L[i] = LOC[u.loc]; this.P[i] = LP[this.L[i]]; this.W[i] = POWER_INDEX[u.power]; this.Y[i] = u.type === "A" ? 0 : 1; this.at[this.P[i]] = i; this.mine[this.W[i]].push(i); });
    for (const [c, p] of Object.entries(b.centers)) { this.own[INDEX[c]] = POWER_INDEX[p]; this.sc[POWER_INDEX[p]]++; }
    input.closed?.forEach((c) => { this.closed[INDEX[c]] = 1; });
    input.idle?.forEach((p) => this.idle.add(POWER_INDEX[p]));
    for (let p = 0; p < 7; p++) this.field.push(this.makeField(p));
  }

  rel(a: number, b: number) { return a === b ? 1 : this.input.rel[a][b]; }

  /** How many units of others could step into a province, hostile ones counting more. */
  danger(p: number, prov: number): number {
    let d = 0;
    for (let i = 0; i < this.n; i++) if (this.W[i] !== p && !this.idle.has(this.W[i]) && ENTER[this.Y[i]][this.L[i] * NP + prov]) d += 1 - 0.8 * Math.max(0, this.rel(this.W[i], p));
    return d;
  }

  /** What it's worth to have an army or fleet standing at each location. */
  private makeField(p: number): Float32Array {
    const f = new Float32Array(NL * 2), drive = p === this.me ? this.input.drive ?? 1 : 1, guard = p === this.me ? this.input.guard ?? 1 : 1;
    const top = Math.max(...this.sc);
    const w: number[] = SC.map((c) => {
      const o = this.own[c];
      if (o === p) { const d = this.danger(p, c); return d > 0 ? guard * (0.5 + 0.6 * Math.min(2, d)) * (HOME[c] === p ? 1.2 : 1) : 0.05; }
      const r = o < 0 ? 0 : this.rel(p, o);
      let v = o < 0 ? 2.6 : 1.9 * (r > 0 ? 1 - 0.9 * r : 1 - 0.35 * r);
      if (o >= 0 && this.sc[o] === top && top >= 7) v *= 1 + (top - 6) * 0.11;
      const u = this.at[c];
      if (o >= 0 && (u < 0 || this.W[u] === p)) v *= 1.25;
      return v * drive;
    });
    for (let t = 0; t < 2; t++) for (let l = 0; l < NL; l++) {
      if (!STEP[t][l].length) continue;
      let s = 0;
      for (let i = 0; i < SC.length; i++) { const d = DIST[t][l * NP + SC[i]]; if (d < 7) s += w[i] * FALLOFF[d]; }
      // room to maneuver, and fleets belong at sea
      f[t * NL + l] = s + STEP[t][l].length * 0.03 + (t === 1 && IS_SEA[LP[l]] ? 0.25 : 0);
    }
    return f;
  }

  worth(p: number, t: number, l: number): number {
    const prov = LP[l]; let v = this.field[p][t * NL + l];
    if (IS_SC[prov]) {
      const o = this.own[prov];
      if (o !== p) { const r = o < 0 ? 0 : this.rel(p, o); v += (this.fall ? 10 : 5.5) * (r > 0 ? 1 - 0.95 * r : 1 - 0.1 * r); }
      else { const d = this.danger(p, prov); if (d > 0) v += (this.fall ? 4.5 : 3) * Math.min(1.5, d) * (p === this.me ? this.input.guard ?? 1 : 1); }
    }
    return v;
  }

  blank(p: number): Plan { const m = this.mine[p].length; return { k: new Array(m).fill(HOLD), t: new Array(m).fill(-1), to: new Array(m).fill(-1), s: new Array(m).fill(-1), bonus: 0 }; }

  /** One sensible, coordinated set of orders. More noise gives more unusual ones. */
  draft(p: number, noise: number, fixed: Order[] = []): Plan {
    const U = this.mine[p], plan = this.blank(p), rnd = this.rnd, slot = new Map(U.map((u, i) => [u, i]));
    const free = new Set(U), claimed = new Set<number>(), stays = new Set<number>();
    for (const o of fixed) this.put(p, plan, o, free, claimed, stays);
    interface Opt { u: number; to: number; v: number; via?: number[] }
    const opts: Opt[] = [], best = new Map<number, number>();
    for (const u of free) {
      const t = this.Y[u]; let top = -99;
      const add = (to: number, via?: number[]) => {
        const q = LP[to]; if (this.closed[q]) return;
        let v = this.worth(p, t, to) - (via ? 0.8 + via.length * 0.7 : 0);
        const x = this.at[q];
        if (x >= 0 && this.W[x] !== p) v *= this.rel(p, this.W[x]) > 0.4 ? 0.25 : 0.72;
        else if (x < 0) { const d = this.danger(p, q); if (d > 0.5) v *= 0.88; }
        v += (rnd() + rnd() - 1) * noise * 2.2;
        opts.push({ u, to, v, via }); if (v > top) top = v;
      };
      for (const to of STEP[t][this.L[u]]) add(to);
      if (t === 0 && PROVINCES[PROVINCE_IDS[this.P[u]]].type === "coastal") for (const [q, via] of this.ferry(p, u, free)) add(LOC[PROVINCE_IDS[q]], via);
      let h = this.worth(p, t, this.L[u]) * 0.97 + (rnd() + rnd() - 1) * noise * 1.6;
      if (IS_SC[this.P[u]] && this.own[this.P[u]] === p && HOME[this.P[u]] === p && this.fall && this.sc[p] > U.length) h -= 1.5; // leave room to build
      opts.push({ u, to: -1, v: h }); best.set(u, Math.max(top, h));
    }
    opts.sort((a, b) => b.v - a.v);
    for (let pass = 0; pass < 2; pass++) for (const o of opts) {
      if (!free.has(o.u)) continue;
      const i = slot.get(o.u)!;
      if (o.to < 0) {
        if (pass === 0 && rnd() < 0.5) continue;
        this.settle(p, plan, o.u, i, free, claimed); stays.add(this.P[o.u]); continue;
      }
      const q = LP[o.to], x = this.at[q];
      if (claimed.has(q) || stays.has(q)) continue;
      if (x >= 0 && this.W[x] === p && free.has(x)) { if (pass === 0) continue; continue; }
      if (o.via && o.via.some((f) => !free.has(f))) continue;
      const foe = x >= 0 && this.W[x] !== p, contest = this.danger(p, q);
      // helpers, cheapest first
      const helpers = [...free].filter((h) => h !== o.u && !o.via?.includes(h) && ENTER[this.Y[h]][this.L[h] * NP + q] && this.P[h] !== q).sort((a, b) => best.get(a)! - best.get(b)!);
      let need = foe ? 1 + (this.guards(this.W[x], q, x) > 0 && rnd() < 0.7 ? 1 : 0) + (rnd() < 0.15 ? 1 : 0) : contest >= 1 ? (rnd() < 0.55 ? 1 : 0) + (contest >= 2 && rnd() < 0.4 ? 1 : 0) : 0;
      if (foe && !helpers.length && rnd() < 0.55) continue; // alone it can only cut support
      need = Math.min(need, helpers.length);
      plan.k[i] = MOVE; plan.t[i] = q; plan.to[i] = o.to; free.delete(o.u); claimed.add(q);
      for (const f of o.via ?? []) { const j = slot.get(f)!; plan.k[j] = CONVOY; plan.s[j] = o.u; plan.t[j] = q; free.delete(f); stays.add(this.P[f]); }
      for (const h of helpers.slice(0, need)) { if (best.get(h)! > o.v * 1.25 && rnd() < 0.6) continue; const j = slot.get(h)!; plan.k[j] = SUPPORT_MOVE; plan.s[j] = o.u; plan.t[j] = q; free.delete(h); stays.add(this.P[h]); }
    }
    for (const u of [...free]) this.settle(p, plan, u, slot.get(u)!, free, claimed);
    return plan;
  }

  /** A unit with nothing better to do helps a neighbor. */
  private settle(p: number, plan: Plan, u: number, i: number, free: Set<number>, claimed: Set<number>) {
    free.delete(u);
    let bi = -1, bv = 0.2, bk = SUPPORT_HOLD, bt = -1;
    this.mine[p].forEach((v, j) => {
      if (v === u) return;
      if (plan.k[j] === MOVE && plan.t[j] !== this.P[u] && ENTER[this.Y[u]][this.L[u] * NP + plan.t[j]]) {
        const x = this.at[plan.t[j]], s = (x >= 0 && this.W[x] !== p ? 2.5 : this.danger(p, plan.t[j]) * 0.9) + (IS_SC[plan.t[j]] ? 1.5 : 0) + this.rnd() * 0.8;
        if (s > bv + 0.4) { bv = s; bi = v; bk = SUPPORT_MOVE; bt = plan.t[j]; }
      } else if (plan.k[j] !== MOVE && !free.has(v) && ENTER[this.Y[u]][this.L[u] * NP + this.P[v]] && !claimed.has(this.P[v])) {
        const s = this.danger(p, this.P[v]) * (IS_SC[this.P[v]] ? 1.3 : 0.6) + this.rnd() * 0.6;
        if (s > bv) { bv = s; bi = v; bk = SUPPORT_HOLD; bt = this.P[v]; }
      }
    });
    if (bi >= 0) { plan.k[i] = bk; plan.s[i] = bi; plan.t[i] = bt; }
  }

  private guards(p: number, prov: number, not: number): number { let g = 0; for (const u of this.mine[p]) if (u !== not && ENTER[this.Y[u]][this.L[u] * NP + prov]) g++; return g; }

  /** Coasts an army can reach on this country's own free fleets, with the fleets used. */
  private ferry(p: number, army: number, free: Set<number>): [number, number[]][] {
    const out: [number, number[]][] = [], from = this.P[army], seen = new Set<number>(), q: number[][] = [], got = new Set<number>();
    const fleets = [...free].filter((f) => this.Y[f] === 1 && IS_SEA[this.P[f]]);
    for (const f of fleets) if (SEA_TOUCH[this.P[f] * NP + from]) { q.push([f]); seen.add(f); }
    for (let i = 0; i < q.length; i++) {
      const path = q[i], s = this.P[path[path.length - 1]];
      for (let c = 0; c < NP; c++) if (SEA_TOUCH[s * NP + c] && !IS_SEA[c] && c !== from && !LAND_TOUCH[from * NP + c] && !got.has(c) && LAND_ANY[c]) { got.add(c); out.push([c, path]); }
      if (path.length < 4) for (const f of fleets) if (!seen.has(f) && SEA_TOUCH[s * NP + this.P[f]]) { seen.add(f); q.push([...path, f]); }
    }
    return out;
  }

  /** Writes a real order into a plan. */
  put(p: number, plan: Plan, o: Order, free?: Set<number>, claimed?: Set<number>, stays?: Set<number>): boolean {
    const u = this.at[INDEX[o.unit]], i = this.mine[p].indexOf(u);
    if (i < 0) return false;
    plan.k[i] = HOLD; plan.s[i] = plan.t[i] = plan.to[i] = -1;
    if (o.type === "move") { plan.k[i] = MOVE; plan.to[i] = LOC[o.to]; plan.t[i] = LP[LOC[o.to]]; claimed?.add(plan.t[i]); }
    else {
      stays?.add(this.P[u]);
      if (o.type === "support") { plan.k[i] = o.to ? SUPPORT_MOVE : SUPPORT_HOLD; plan.s[i] = this.at[INDEX[o.from]]; plan.t[i] = INDEX[provOf(o.to ?? o.from)]; }
      if (o.type === "convoy") { plan.k[i] = CONVOY; plan.s[i] = this.at[INDEX[o.from]]; plan.t[i] = INDEX[o.to]; }
    }
    free?.delete(u);
    return true;
  }

  orders(p: number, plan: Plan): Order[] {
    return this.mine[p].map((u, i) => {
      const unit = PROVINCE_IDS[this.P[u]], from = plan.s[i] >= 0 ? PROVINCE_IDS[this.P[plan.s[i]]] : "";
      switch (plan.k[i]) {
        case MOVE: return { type: "move", unit, to: LOCS[plan.to[i]] };
        case SUPPORT_MOVE: return { type: "support", unit, from, to: PROVINCE_IDS[plan.t[i]] };
        case SUPPORT_HOLD: return { type: "support", unit, from };
        case CONVOY: return { type: "convoy", unit, from, to: PROVINCE_IDS[plan.t[i]] };
        default: return { type: "hold", unit };
      }
    });
  }

  /** Plays one full set of plans and returns how it turned out for country p. */
  play(plans: Plan[], p: number): number {
    const t = this.turn, { n, P, W, Y } = this;
    t.n = n;
    for (let w = 0; w < 7; w++) { const U = this.mine[w], pl = plans[w]; for (let i = 0; i < U.length; i++) { const u = U[i]; t.P[u] = P[u]; t.W[u] = w; t.K[u] = pl.k[i]; t.T[u] = pl.t[i]; t.S[u] = pl.s[i]; t.V[u] = 0; this.newLoc[u] = pl.to[i]; } }
    for (let u = 0; u < n; u++) {
      const k = t.K[u];
      if (k === SUPPORT_MOVE) { const s = t.S[u]; if (s < 0 || t.K[s] !== MOVE || t.T[s] !== t.T[u]) { t.K[u] = HOLD; t.S[u] = -1; } }
      else if (k === SUPPORT_HOLD) { const s = t.S[u]; if (s < 0 || t.K[s] === MOVE) { t.K[u] = HOLD; t.S[u] = -1; } }
      else if (k === CONVOY) { const s = t.S[u]; if (s < 0 || t.K[s] !== MOVE || t.T[s] !== t.T[u]) { t.K[u] = HOLD; t.S[u] = -1; } }
      else if (k === MOVE && Y[u] === 0 && !LAND_TOUCH[P[u] * NP + t.T[u]]) t.V[u] = 1;
    }
    t.resolve();
    return this.judge(p);
  }

  /** Scores the position after the turn in this.turn, from one country's point of view. */
  private judge(p: number): number {
    const t = this.turn, { n, P, L, W, Y, nextOwn, newLoc, cnt } = this;
    nextOwn.set(this.own); cnt.fill(0);
    let v = 0;
    for (let u = 0; u < n; u++) {
      const moved = t.K[u] === MOVE && t.ok[u] === 1;
      if (!moved) { if (t.driven(P[u])) { newLoc[u] = -1; if (W[u] === p) v -= 3.2; else v += 1.1 * (1 - Math.max(0, this.rel(p, W[u])) * 1.6); continue; } newLoc[u] = L[u]; }
      const q = LP[newLoc[u]];
      if (IS_SC[q] && nextOwn[q] !== W[u]) { if (this.fall) nextOwn[q] = W[u]; else { cnt[W[u]] += 0.55; if (nextOwn[q] >= 0) cnt[nextOwn[q]] -= 0.45; } }
      if (W[u] === p) v += this.field[p][Y[u] * NL + newLoc[u]] * 0.55;
    }
    const guard = p === this.me ? this.input.guard ?? 1 : 1;
    for (let i = 0; i < SC.length; i++) {
      const c = SC[i], o = nextOwn[c];
      if (o < 0) continue;
      cnt[o]++;
      if (o !== p) continue;
      let att = 0, def = 0;
      for (let u = 0; u < n; u++) { const l = newLoc[u]; if (l < 0) continue; if (LP[l] === c) { if (W[u] === p) def += 1; else att += 1; } else if (ENTER[Y[u]][l * NP + c]) { if (W[u] === p) def += 0.8; else if (!this.idle.has(W[u])) att += 1 - 0.75 * Math.max(0, this.rel(W[u], p)); } }
      if (att > def) v -= Math.min(2, att - def) * 1.2 * guard * (this.fall ? 0.7 : 1);
    }
    v += cnt[p] * 10;
    if (cnt[p] >= 18) v += 400; else if (cnt[p] > 13) v += (cnt[p] - 13) * 2;
    for (let q = 0; q < 7; q++) if (q !== p) { const c = cnt[q], r = this.rel(p, q); v -= c * (r > 0 ? 0.25 - 0.45 * r : 0.25 - 0.3 * r) + (c >= 18 ? 300 : c > 8 ? (c - 8) * (c - 8) * 0.45 : 0); }
    return v;
  }

  asMap(p: number, plan: Plan): Map<string, Order> { return new Map(this.orders(p, plan).map((o) => [o.unit, o])); }

  /** Picks this country's orders. */
  think(): { orders: Order[]; value: number; plans: { orders: Order[]; value: number }[] } {
    const { skill, promise, must } = this.input, me = this.me, rnd = this.rnd, stop = Date.now() + skill.ms;
    if (!this.mine[me].length) return { orders: [], value: 0, plans: [] };
    const sets: Plan[][] = POWERS.map((_, p) => {
      if (this.idle.has(p) || !this.mine[p].length) return [this.blank(p)];
      const k = p === me ? skill.sets : Math.max(4, Math.round(skill.sets * 0.6)), out: Plan[] = [], keys = new Set<string>();
      for (let i = 0; i < k * 2 && out.length < k; i++) {
        const fixed = p === me ? (must && i % 2 === 0 ? must : []) : (this.input.expect ?? []).filter((e) => POWER_INDEX[e.power] === p && rnd() < e.chance).map((e) => e.order);
        const pl = this.draft(p, skill.noise * (i === 0 ? 0.15 : 0.4 + (i / k) * 1.1), fixed), key = pl.k.join() + pl.t.join() + pl.s.join();
        if (keys.has(key)) continue;
        keys.add(key); if (p === me && promise) pl.bonus = promise(this.asMap(p, pl)); out.push(pl);
      }
      return out;
    });
    const regret = sets.map((s) => new Float64Array(s.length)), total = sets.map((s) => new Float64Array(s.length)), joint: Plan[] = sets.map((s) => s[0]), pick = new Int16Array(7);
    const choose = (w: Float64Array) => { let s = 0; for (const x of w) if (x > 0) s += x; if (s <= 0) return Math.floor(rnd() * w.length); let r = rnd() * s; for (let i = 0; i < w.length; i++) if (w[i] > 0 && (r -= w[i]) <= 0) return i; return w.length - 1; };
    for (let it = 0; it < skill.rounds; it++) {
      if (it > 6 && Date.now() > stop) break;
      for (let p = 0; p < 7; p++) { pick[p] = it === 0 ? 0 : choose(regret[p]); joint[p] = sets[p][pick[p]]; }
      for (let p = 0; p < 7; p++) {
        const S = sets[p]; if (S.length < 2) continue;
        // only countries near the action need a careful answer every time
        if (p !== me && it > 8 && it % 2 === p % 2) continue;
        const keep = joint[p], vals = S.map((pl) => { joint[p] = pl; return this.play(joint, p) + pl.bonus; }); joint[p] = keep;
        const got = vals[pick[p]], w = it + 1;
        for (let i = 0; i < S.length; i++) { regret[p][i] = Math.max(0, regret[p][i] + vals[i] - got); }
        let s = 0; for (const x of regret[p]) s += x;
        for (let i = 0; i < S.length; i++) total[p][i] += s > 0 ? (regret[p][i] / s) * w : i === pick[p] ? w : 0;
      }
    }
    // judge my plans against what the others settled on
    const worlds: Plan[][] = Array.from({ length: skill.samples }, () => sets.map((S, p) => S[p === me ? 0 : choose(total[p])]));
    const value = (pl: Plan) => { let s = 0; for (const w of worlds) { w[me] = pl; s += this.play(w, me); } return s / worlds.length + pl.bonus; };
    let ranked = sets[me].map((pl) => ({ pl, v: value(pl) })).sort((a, b) => b.v - a.v);
    for (let r = 0; r < skill.polish; r++) {
      for (const cand of ranked.slice(0, 2)) {
        for (let i = 0; i < this.mine[me].length; i++) {
          if (Date.now() > stop + skill.ms * 0.5) break;
          for (const alt of this.variants(me, cand.pl, i)) {
            if (promise) alt.bonus = promise(this.asMap(me, alt));
            const v = value(alt); if (v > cand.v + 0.05) { cand.pl = alt; cand.v = v; }
          }
        }
      }
      ranked = ranked.sort((a, b) => b.v - a.v);
    }
    // weaker players don't always see the best line
    let i = 0;
    if (skill === (SKILL.easy as Skill)) i = Math.min(ranked.length - 1, Math.floor(rnd() * rnd() * 3.2));
    return { orders: this.orders(me, ranked[i].pl), value: ranked[i].v, plans: ranked.slice(0, 5).map((x) => ({ orders: this.orders(me, x.pl), value: x.v })) };
  }

  /** The same plan with one unit doing something else. */
  private variants(p: number, pl: Plan, i: number): Plan[] {
    const out: Plan[] = [], U = this.mine[p], u = U[i], copy = () => ({ k: [...pl.k], t: [...pl.t], to: [...pl.to], s: [...pl.s], bonus: 0 });
    const put = (k: number, t: number, to: number, s: number) => { const c = copy(); c.k[i] = k; c.t[i] = t; c.to[i] = to; c.s[i] = s; out.push(c); };
    if (pl.k[i] !== HOLD) put(HOLD, -1, -1, -1);
    for (const to of STEP[this.Y[u]][this.L[u]]) {
      const q = LP[to]; if (this.closed[q] || (pl.k[i] === MOVE && pl.to[i] === to)) continue;
      const x = this.at[q], xi = x >= 0 && this.W[x] === p ? U.indexOf(x) : -1;
      if (xi >= 0 && pl.k[xi] !== MOVE) continue;
      if (U.some((_, j) => j !== i && pl.k[j] === MOVE && pl.t[j] === q)) continue;
      put(MOVE, q, to, -1);
    }
    U.forEach((v, j) => {
      if (v === u) return;
      if (pl.k[j] === MOVE) { if (pl.t[j] !== this.P[u] && ENTER[this.Y[u]][this.L[u] * NP + pl.t[j]] && !(pl.k[i] === SUPPORT_MOVE && pl.s[i] === v)) put(SUPPORT_MOVE, pl.t[j], -1, v); }
      else if (ENTER[this.Y[u]][this.L[u] * NP + this.P[v]] && !(pl.k[i] === SUPPORT_HOLD && pl.s[i] === v)) put(SUPPORT_HOLD, this.P[v], -1, v);
    });
    return out;
  }

  /** What a given set of orders is worth, with the others playing sensibly. Used to weigh proposals. */
  estimate(fixed: Order[], tries = 10): number {
    const me = this.me; let s = 0;
    const others = POWERS.map((_, p) => (p === me ? [] : this.idle.has(p) ? [this.blank(p)] : Array.from({ length: 4 }, () => this.draft(p, 0.8))));
    for (let i = 0; i < tries; i++) {
      const pl = this.draft(me, 0.3 + i * 0.12, fixed); let v = 0;
      for (let k = 0; k < 4; k++) { const w = others.map((o, p) => (p === me ? pl : o[k % o.length])); v += this.play(w, me); }
      s = i === 0 ? v / 4 : Math.max(s, v / 4);
    }
    return s;
  }
}
const FALLOFF = [1, 0.62, 0.34, 0.17, 0.08, 0.04, 0.02];
const LAND_ANY = PROVINCE_IDS.map((p) => PROVINCES[p].army.length > 0);

// ---- retreats and winter ----
export function pickRetreat(t: Thinker, unit: { type: "A" | "F" }, options: string[]): string | null {
  let best: string | null = null, bv = -99;
  for (const o of options) {
    const q = INDEX[provOf(o)];
    let v = t.worth(t.me, unit.type === "A" ? 0 : 1, LOC[o]) - t.danger(t.me, q) * 0.25;
    if (IS_SC[q] && t.own[q] !== t.me && t.fall) v += 4;
    if (v > bv) { bv = v; best = o; }
  }
  return best;
}
/** Where and what to build: whatever adds the most, without piling everything into one corner. */
export function pickBuilds(t: Thinker, board: Board, me: Power, count: number, sites: string[]): { type: "build"; unitType: "A" | "F"; loc: string }[] {
  const out: { type: "build"; unitType: "A" | "F"; loc: string }[] = [], left = [...sites];
  let fleets = board.units.filter((u) => u.power === me && u.type === "F").length, all = board.units.filter((u) => u.power === me).length;
  const naval = ({ england: 0.7, turkey: 0.42, italy: 0.45, france: 0.42, russia: 0.3, germany: 0.28, austria: 0.16 } as Record<Power, number>)[me];
  while (out.length < count && left.length) {
    let b = { v: -99, s: left[0], type: "A" as "A" | "F", loc: left[0] };
    for (const s of left) {
      const P = PROVINCES[s], need = t.danger(t.me, INDEX[s]) * 1.4;
      const locs: ["A" | "F", string][] = [["A", s], ...(P.type === "coastal" ? (P.coasts ? P.coasts.map((c) => ["F", `${s}/${c}`] as ["F", string]) : [["F", s] as ["F", string]]) : [])];
      for (const [type, loc] of locs) {
        const share = (fleets + (type === "F" ? 1 : 0)) / (all + 1);
        const v = t.field[t.me][(type === "A" ? 0 : 1) * NL + LOC[loc]] + need - Math.max(0, share - naval) * (type === "F" ? 9 : 0) - Math.max(0, naval - share) * (type === "A" ? 7 : 0) + t.rnd() * 0.5;
        if (v > b.v) b = { v, s, type, loc };
      }
    }
    out.push({ type: "build", unitType: b.type, loc: b.loc }); left.splice(left.indexOf(b.s), 1); all++; if (b.type === "F") fleets++;
  }
  return out;
}
export function pickRemovals(t: Thinker, count: number): string[] {
  return t.mine[t.me].map((u) => ({ p: PROVINCE_IDS[t.P[u]], v: t.field[t.me][t.Y[u] * NL + t.L[u]] + (IS_SC[t.P[u]] ? 2.5 : 0) + (t.danger(t.me, t.P[u]) > 0 && IS_SC[t.P[u]] ? 2 : 0) })).sort((a, b) => a.v - b.v).slice(0, count).map((x) => x.p);
}
