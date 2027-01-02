/**
 * The heart of the rules engine: resolves all orders of one turn at the same time.
 *
 * It answers "does this order succeed?" by asking the same question about the orders it depends on. When the questions
 * run in a circle it tries both answers. If only one is consistent, that is the result. If both are, it is either units
 * rotating (they all move, rule 7) or a convoy paradox (the convoy fails).
 * Nothing here depends on the order in which countries, units or players are listed.
 *
 * Everything is numbers in flat arrays because the computer players resolve thousands of imagined turns with it.
 */
import { PROVINCES, PROVINCE_IDS, POWERS, provOf } from "../map/provinces";

export const INDEX: Record<string, number> = Object.fromEntries(PROVINCE_IDS.map((p, i) => [p, i]));
export const NP = PROVINCE_IDS.length;
export const IS_SEA = PROVINCE_IDS.map((p) => PROVINCES[p].type === "sea");
/** seaTouch[a * NP + b]: province a (sea) touches b by water */
export const SEA_TOUCH = new Uint8Array(NP * NP);
export const LAND_TOUCH = new Uint8Array(NP * NP);
for (const p of PROVINCE_IDS) {
  for (const list of Object.values(PROVINCES[p].fleet)) for (const q of list) SEA_TOUCH[INDEX[p] * NP + INDEX[provOf(q)]] = 1;
  for (const q of PROVINCES[p].army) LAND_TOUCH[INDEX[p] * NP + INDEX[q]] = 1;
}
export const POWER_INDEX: Record<string, number> = Object.fromEntries(POWERS.map((p, i) => [p, i]));

export const HOLD = 0, MOVE = 1, SUPPORT_HOLD = 2, SUPPORT_MOVE = 3, CONVOY = 4;
const MAX = 80;

/** One turn's orders in compact form. Unit i stands in P[i], belongs to W[i] and has order K[i]. */
export class Turn {
  n = 0;
  P = new Int16Array(MAX);
  W = new Int8Array(MAX);
  K = new Int8Array(MAX);
  /** Where a move goes, or the province a support is given into. */
  T = new Int16Array(MAX);
  /** The unit being supported or convoyed. */
  S = new Int16Array(MAX);
  /** The move goes by sea. */
  V = new Uint8Array(MAX);
  at = new Int16Array(NP);

  private head = new Int16Array(NP);
  private next = new Int16Array(MAX);
  /** 0 = not looked at, 1 = guessing, 2 = decided */
  private state = new Uint8Array(MAX);
  ok = new Uint8Array(MAX);
  private dep = new Int16Array(MAX * 4);
  private deps = 0;
  paradox = false;

  /** Call after n, P, W, K, T, S, V are filled in. */
  resolve() {
    const { n, P, K, T, at, head, next, state } = this;
    at.fill(-1); head.fill(-1); state.fill(0, 0, n); this.deps = 0; this.paradox = false;
    for (let i = 0; i < n; i++) at[P[i]] = i;
    for (let i = 0; i < n; i++) if (K[i] === MOVE) { next[i] = head[T[i]]; head[T[i]] = i; }
    for (let i = 0; i < n; i++) if (K[i] !== HOLD) this.success(i);
  }

  success(i: number): boolean {
    const { state, ok, dep } = this;
    if (state[i] === 2) return ok[i] === 1;
    if (state[i] === 1) {
      for (let d = 0; d < this.deps; d++) if (dep[d] === i) return ok[i] === 1;
      dep[this.deps++] = i;
      return ok[i] === 1;
    }
    const old = this.deps;
    ok[i] = 0; state[i] = 1;
    const first = this.judge(i);
    if (this.deps === old) {
      if (state[i] !== 2) { ok[i] = first ? 1 : 0; state[i] = 2; }
      return ok[i] === 1;
    }
    if (dep[old] !== i) { dep[this.deps++] = i; ok[i] = first ? 1 : 0; return first; }
    while (this.deps > old) state[dep[--this.deps]] = 0;
    ok[i] = 1; state[i] = 1;
    const second = this.judge(i);
    if (first === second) {
      while (this.deps > old) state[dep[--this.deps]] = 0;
      ok[i] = first ? 1 : 0; state[i] = 2;
      return first;
    }
    this.breakCircle(old);
    return this.success(i);
  }

  /** Both answers fit, or neither does. */
  private breakCircle(old: number) {
    const { state, ok, dep, K } = this;
    let convoy = false;
    for (let d = old; d < this.deps; d++) if (K[dep[d]] === CONVOY) convoy = true;
    while (this.deps > old) {
      const j = dep[--this.deps];
      if (convoy) {
        if (K[j] === CONVOY) { ok[j] = 0; state[j] = 2; this.paradox = true; } else state[j] = 0;
      } else if (K[j] === MOVE) { ok[j] = 1; state[j] = 2; } else state[j] = 0;
    }
  }

  private judge(i: number): boolean {
    switch (this.K[i]) {
      case MOVE: return this.judgeMove(i);
      case CONVOY: return !this.driven(this.P[i]);
      default: return !this.cutBy(i);
    }
  }

  /** Is the unit in this province driven out? */
  driven(p: number): boolean {
    for (let m = this.head[p]; m >= 0; m = this.next[m]) if (this.success(m)) return true;
    return false;
  }

  /** Does the army have an unbroken chain of fleets? `without` leaves one sea out. */
  route(i: number, without = -1, ordersOnly = false): boolean {
    const { n, P, K, T, S } = this;
    const start = P[i], goal = T[i];
    let top = 0, seen = 0, seenHi = 0;
    const q: number[] = [];
    const mark = (c: number) => { if (c < 30) seen |= 1 << c; else seenHi |= 1 << (c - 30); };
    const isMarked = (c: number) => (c < 30 ? (seen >> c) & 1 : (seenHi >> (c - 30)) & 1);
    for (let c = 0; c < n; c++) if (K[c] === CONVOY && S[c] === i && P[c] !== without && SEA_TOUCH[P[c] * NP + start]) { mark(c); if (ordersOnly || this.success(c)) q.push(c); }
    while (top < q.length) {
      const c = q[top++];
      if (SEA_TOUCH[P[c] * NP + goal]) return true;
      for (let d = 0; d < n; d++) if (K[d] === CONVOY && S[d] === i && P[d] !== without && !isMarked(d) && SEA_TOUCH[P[c] * NP + P[d]]) { mark(d); if (ordersOnly || this.success(d)) q.push(d); }
    }
    return false;
  }

  pathOpen(i: number): boolean { return this.V[i] === 0 || this.route(i); }

  /** The attack that cuts this support, or 0. Returns index + 1. */
  cutBy(i: number): number {
    const { P, W, K, T, S, V, head, next } = this;
    for (let m = head[P[i]]; m >= 0; m = next[m]) {
      if (W[m] === W[i]) continue; // rule 16
      if (P[m] === T[i]) { if (this.success(m)) return m + 1; continue; } // rules 13 and 14
      if (V[m]) {
        // rules 21 and 22: a convoyed army can't cut support for an attack on a fleet it can't do without
        const sea = K[i] === SUPPORT_MOVE && IS_SEA[T[i]] && this.at[T[i]] >= 0 && K[this.at[T[i]]] === CONVOY && S[this.at[T[i]]] === m ? T[i] : -1;
        if (!this.route(m, sea)) { if (sea >= 0 && this.success(m)) return m + 1; continue; }
      }
      return m + 1;
    }
    return 0;
  }

  /** Support counted for a move; `except` is a country whose help doesn't count. */
  supports(i: number, except = -1): number {
    let c = 0;
    for (let s = 0; s < this.n; s++) if (this.S[s] === i && this.K[s] === SUPPORT_MOVE && this.W[s] !== except && this.success(s)) c++;
    return c;
  }

  holdStrength(p: number): number {
    const u = this.at[p];
    if (u < 0) return 0;
    if (this.K[u] === MOVE) return this.success(u) ? 0 : 1;
    let c = 1;
    for (let s = 0; s < this.n; s++) if (this.S[s] === u && this.K[s] === SUPPORT_HOLD && this.success(s)) c++;
    return c;
  }

  headToHead(i: number): number {
    const u = this.at[this.T[i]];
    return u >= 0 && this.K[u] === MOVE && this.T[u] === this.P[i] && !this.V[u] && !this.V[i] ? u : -1;
  }

  attackStrength(i: number): number {
    if (!this.pathOpen(i)) return 0;
    const u = this.at[this.T[i]];
    if (u < 0 || (this.K[u] === MOVE && this.headToHead(i) < 0 && this.success(u))) return 1 + this.supports(i);
    if (this.W[u] === this.W[i]) return 0; // rule 12
    return 1 + this.supports(i, this.W[u]);
  }

  /** How strongly a move keeps others out of the same province. */
  preventStrength(i: number): number {
    if (!this.pathOpen(i)) return 0;
    const u = this.at[this.T[i]];
    // rule 11: a unit driven out has no effect on the province its attacker came from
    if (u >= 0 && this.K[u] === MOVE && this.T[u] === this.P[i] && this.success(u) && (this.headToHead(i) >= 0 || !this.success(i))) return 0;
    return 1 + this.supports(i);
  }

  private judgeMove(i: number): boolean {
    const a = this.attackStrength(i);
    if (a === 0) return false;
    const h = this.headToHead(i);
    if (a <= (h >= 0 ? 1 + this.supports(h) : this.holdStrength(this.T[i]))) return false;
    for (let m = this.head[this.T[i]]; m >= 0; m = this.next[m]) if (m !== i && a <= this.preventStrength(m)) return false;
    return true;
  }

  rivals(i: number): number[] {
    const out: number[] = [];
    for (let m = this.head[this.T[i]]; m >= 0; m = this.next[m]) if (m !== i) out.push(m);
    return out;
  }
  attackers(p: number): number[] {
    const out: number[] = [];
    for (let m = this.head[p]; m >= 0; m = this.next[m]) out.push(m);
    return out;
  }
}
