/* The referee. Runs only on the host's computer and is the one source of truth for health, damage, kills, planes left,
 * guns, buildings, the clock and who won. Players send claims ("I hit him with 6 rounds"); the referee checks and applies them. */
import { V3, clamp, lerp, rand, yawOf } from './util.js';
import { PLANES, WEAPONS, FLIGHT, OBJECTIVES, STATIONS, STATION_REPAIR, STATION_COVER, SOLDIER, DOGFIGHT, BASE, LOADOUT, CRASH_INTO_OBJECTIVE, loadOf, planeFor, classOf, flyable, hasClass, rangeOf, PADS, QUAD, TICK } from './config.js';
import { hitEnt } from './ballistics.js';
import { arr } from './world.js';

const _a = new V3(), _b = new V3();
export class Match {
  constructor(w, send) { this.w = w; w.match = this; this.send = send || (() => {}); this.dm = new Map(); this.dmT = 0; this.fullT = 0; this.dn = 1; this.shells = new Map(); this.done = false; this.outT = 0; this.ramT = new Map(); this.last = new Map(); this.stats = {}; }
  get base() { return this.w.cfg.mode === 'base'; }
  /* the same rules, but on the aircraft carrier */
  get sea() { return this.base && !!this.w.cfg.sea; }
  /* the planes the host lets the attackers have */
  get air() { return this.base ? this.w.cfg.air : null; }
  emit(v) { this.w.apply(v); this.send(v); }
  start() { const L = this.w.ents.filter(Boolean), late = e => this.pilot(e) && (e.pickY || e.type) === 'gunner' ? 1 : 0; for (const e of L.sort((a, b) => late(a) - late(b))) { e.left = this.pilot(e) && this.base ? this.w.cfg.planes : 0; this.spawn(e, 1); } this.full(); }
  pilot(e) { return !this.base || e.team === 0; }

  /* ------------------------------ coming into the game ------------------------------ */
  spawn(e, first) {
    if (e.gone || this.done) return; const m = this.w.map, n = e.pickN || e.nation; let y = e.pickY || e.type || 'fighter';
    if (this.pilot(e) && y === 'gunner') { /* ride along on a teammate's heavy bomber, or wait a moment for one that is on its way */
      const r = this.w.heavyFor(e); if (r) return this.ride(e, r); if (!first && hasClass(this.air, 'heavy') && this.w.ents.some(o => o && o !== e && o.team === e.team && !o.out && !o.gone && (o.pickY || o.type) === 'heavy') && this.w.t - (e.deadT || 0) < 20) { e.back = this.w.t + .4; return; } y = 'fighter'; if (first) e.pickY = y;
    }
    if (this.pilot(e)) {
      const P = PLANES[flyable(this.air, n, y)], ld = this.sea && e.pickL === 'torp' ? 1 : 0, L = loadOf(P, ld), s = this.base ? this.baseSpawn(e, P.heavy && !ld) : this.airSpawn(e);
      const v = { e: 'spawn', id: e.id, k: 'p', n: P.nation, y: classOf(P), p: arr(s.p), yaw: s.yaw, left: e.left, hp: P.hp, prot: FLIGHT.spawnShield, rk: L.rk, bm: L.bm, ld, lf: (e.lf || 0) + 1 }; e.sp = v; this.emit(v);
    } else {
      let best = null, bs = -1e9; for (const q of m.spawns) { let s = rand(0, 60); this.w.obj.forEach((o, i) => { if (!o.dead) s = Math.max(s, 260 - Math.hypot(m.objectives[i].x - q[0], m.objectives[i].z - q[1]) + rand(0, 90)); }); for (const o of this.w.ents) if (o && o.alive && this.w.foes(o, e) && Math.hypot(o.p.x - q[0], o.p.z - q[1]) < 220) s -= 120; if (s > bs) { bs = s; best = q; } }
      const x = best[0] + rand(-2, 2), z = best[1] + rand(-2, 2), v = { e: 'spawn', id: e.id, k: 's', n, y: 'fighter', p: arr({ x, y: m.h(x, z), z }), yaw: best[2], left: 0, hp: SOLDIER.hp, prot: 2.5, lf: (e.lf || 0) + 1 }; e.sp = v; this.emit(v);
    }
    this.fresh(e);
  }
  fresh(e) { e.bud = {}; e.hurt = new Map(); e.supT = 0; e.lastHit = null; e.rkAt = 0; }
  /* onto a heavy bomber's guns. Costs no aircraft */
  ride(e, r) { const v = { e: 'spawn', id: e.id, k: 'g', n: e.pickN || e.nation, y: 'gunner', p: arr(r.p), yaw: 0, r: r.id, t: this.w.roomOn(r), left: e.left, hp: 100, prot: 0, lf: (e.lf || 0) + 1 }; e.out = false; e.sp = v; this.emit(v); this.fresh(e); }
  offGuns(e, wk) { if (wk === 'quit' && e.pickY === 'gunner') e.pickY = 'fighter'; const out = this.base && e.left <= 0; this.emit({ e: 'die', id: e.id, by: -1, w: wk, as: [], p: arr(e.p), v: arr(e.v), h: 0, s: 0, n: this.dn++, left: e.left, out, back: out ? 0 : this.w.t + (wk === 'quit' ? 3 : BASE.respawn), sc: this.sc() }); if (out) this.outT = 0; }
  /* a defender climbs into one of the parked fighters */
  board(e, i) {
    const w = this.w, q = w.pads[i], P = w.map.pads[i]; if (!q || !this.base || e.team !== 1 || !e.alive || e.kind !== 'soldier' || e.sta >= 0) return; if (q.back > 0 || Math.hypot(e.p.x - P.x, e.p.z - P.z) > PADS.reach + 3) { this.send({ e: 'pad', i, b: q.back }); return; }
    if (e.quad >= 0) this.quad(e, -1); if (!e.pickN) e.pickN = e.nation; const F = PLANES[P.plane], v = { e: 'spawn', id: e.id, k: 'p', g: 1, n: F.nation, y: 'fighter', p: [P.x, P.y, P.z], yaw: P.yaw, left: 0, hp: F.hp, prot: PADS.shield, rk: LOADOUT.fighterRockets, bm: 0, lf: (e.lf || 0) + 1 }; this.emit({ e: 'pad', i, b: w.t + PADS.ready }); e.sp = v; this.emit(v); this.fresh(e);
  }
  /* back on the ground and slow enough: climb out. The ground crew puts the plane back on the line */
  climbOut(e) {
    const w = this.w; if (e.kind !== 'plane' || e.team !== 1 || !this.base || !e.alive || !e.gnd || Math.hypot(e.v.x, e.v.z) > 5) return; const c = Math.cos(yawOf(_a.set(0, 0, -1).applyQuaternion(e.q))), s = Math.sin(yawOf(_a)), sd = w.map.h(e.p.x - c * 3.4, e.p.z + s * 3.4) < w.map.h(e.p.x, e.p.z) - 2 ? -3.4 : 3.4, x = e.p.x - c * sd, z = e.p.z + s * sd, i = w.pads.map((q, k) => [q.back, k]).filter(q => q[0] > 0).sort((a, b) => a[0] - b[0])[0]; if (i) this.emit({ e: 'pad', i: i[1], b: 0 });
    const v = { e: 'spawn', id: e.id, k: 's', n: e.pickN || e.nation, y: 'fighter', p: arr({ x, y: w.map.h(x, z), z }), yaw: yawOf(_a), left: 0, hp: SOLDIER.hp, prot: 1, lf: (e.lf || 0) + 1 }; e.sp = v; this.emit(v); this.fresh(e);
  }
  quad(e, i) {
    const w = this.w; if (i < 0) { if (e.quad >= 0) { const q = w.quads[e.quad]; this.emit({ e: 'qd', i: e.quad, o: -1, p: arr(q.p), w: Math.round(q.yaw * 1000) / 1000 }); } return; }
    const q = w.quads[i]; if (!q || !e.alive || e.kind !== 'soldier' || e.sta >= 0 || e.quad >= 0) return; if (q.by >= 0 || Math.hypot(e.p.x - q.p.x, e.p.z - q.p.z) > QUAD.reach + 3) { this.send({ e: 'qd', i, o: q.by, p: arr(q.p), w: q.yaw }); return; } this.emit({ e: 'qd', i, o: e.id, p: arr(q.p), w: q.yaw });
  }
  baseSpawn(e, high) { const m = this.w.map, mates = this.w.ents.filter(o => o && o.team === 0), i = mates.indexOf(e), a = rand(-.5, .5) + (i % 2 ? Math.PI : 0) + (Math.random() < .3 ? Math.PI / 2 : 0), d = BASE.spawnDist, p = new V3(Math.cos(a) * d, high ? rand(BASE.heavyLow, BASE.heavyHigh) : rand(BASE.spawnLow, BASE.spawnHigh), Math.sin(a) * d * .8); p.y = Math.max(p.y, m.h(p.x, p.z) + 160); return { p, yaw: yawOf(_a.copy(p).negate()) }; }
  airSpawn(e) {
    const m = this.w.map, c = m.center; let best = null, bs = -1e9;
    for (let i = 0; i < 14; i++) {
      const a = rand(0, Math.PI * 2), d = DOGFIGHT.spawnRing * rand(.75, 1.15), p = new V3(c.x + Math.cos(a) * d, 0, c.z + Math.sin(a) * d); p.y = m.h(p.x, p.z) + rand(DOGFIGHT.spawnLow, DOGFIGHT.spawnHigh); let s = rand(0, 200);
      for (const o of this.w.ents) if (o && o !== e && o.alive && this.w.foes(o, e)) { const L = o.p.distanceTo(p); s -= Math.max(0, 1600 - L); _a.copy(p).sub(o.p).normalize(); _b.copy(o.v).normalize(); if (L < 2200) s -= Math.max(0, -_a.dot(_b)) * 900 + Math.max(0, _a.dot(_b) - .7) * 1200; } else if (o && o !== e && o.alive && !this.base && o.team === e.team) s -= Math.abs(o.p.distanceTo(p) - 260) * .4;
      if (s > bs) { bs = s; best = p; }
    }
    return { p: best, yaw: yawOf(_a.set(c.x - best.x, 0, c.z - best.z)) + rand(-.25, .25) };
  }

  /* ------------------------------ every tick ------------------------------ */
  step(dt) {
    const w = this.w; if (this.done) { this.tickOut(dt); return; }
    for (const e of w.ents) {
      if (!e || e.gone) continue; e.prot = Math.max(0, e.prot - dt); if (e.bud) for (const k in e.bud) e.bud[k] = Math.min(e.bud[k] + WEAPONS[k].rate * 1.35 * dt, WEAPONS[k].rate * 1.8 + 6);
      if (!e.alive) { if (!e.out && e.back > 0 && w.t >= e.back) this.spawn(e); else if (e.pickY === 'gunner' && this.pilot(e) && w.t - (e.deadT || 0) > BASE.gunnerWait) { const r = w.heavyFor(e); if (r) this.ride(e, r); } continue; }
      if (e.kind === 'gunner') { const r = w.ents[e.ride]; if (!r || !r.alive || r.kind !== 'plane') this.offGuns(e, 'ride'); continue; }
      if (e.kind === 'plane') { if (this.pilot(e)) this.supply(e, dt); this.ram(e); } else { if (w.t - (e.hurtAt || 0) > SOLDIER.regenDelay && e.hp < e.max) e.hp = Math.min(e.max, e.hp + SOLDIER.regen * dt); if (Math.hypot(e.p.x, e.p.z) > SOLDIER.leash) this.kill(e, -1, 'lost'); else if (w.map.sea && e.p.y < 5) this.kill(e, -1, 'sea'); }
    }
    w.sta.forEach((s, i) => { if (s.back > 0 && w.t >= s.back) this.emit({ e: 'st', i, hp: s.max, o: -1, b: 0 }); });
    w.pads.forEach((q, i) => { if (q.back > 0 && w.t >= q.back) this.emit({ e: 'pad', i, b: 0 }); });
    /* a four-wheeler left somewhere odd goes back to its spot after a while */
    w.quads.forEach((q, i) => { const H = w.map.quads[i]; if (q.by < 0 && w.t - q.t > QUAD.home && Math.hypot(q.p.x - H.x, q.p.z - H.z) > 2 && !w.ents.some(e => e && e.alive && e.kind === 'soldier' && Math.hypot(e.p.x - q.p.x, e.p.z - q.p.z) < 25)) this.emit({ e: 'qd', i, o: -1, p: [H.x, H.y, H.z], w: H.yaw }); });
    this.tickOut(dt); this.judge(dt);
  }
  tickOut(dt) { if ((this.dmT += dt) > 1 / 14) { this.dmT = 0; this.flushDmg(); } if ((this.fullT += dt) > 1) this.full(); }
  flushDmg() { if (!this.dm.size) return; const l = []; for (const d of this.dm.values()) l.push([d.kind, d.idx, Math.max(0, Math.round(this.hpOf(d.kind, d.idx) * 10) / 10), d.by, Math.round(d.amt), d.crit, d.wk]); this.dm.clear(); this.emit({ e: 'dmg', l }); }
  hpOf(kind, i) { return kind === 0 ? this.w.ents[i].hp : kind === 1 ? this.w.obj[i].hp : this.w.sta[i].hp; }
  sc() { return this.w.ents.filter(Boolean).map(e => [e.id, e.k, e.d, e.a, e.streak, e.best, Math.round(e.dmg), Math.round(e.obj), e.shots, e.hits, e.downN, e.crashN, e.bombN, e.bombHitN]); }
  full() { this.fullT = 0; this.send(this.state()); }
  state() { const w = this.w; return { e: 'full', t: w.t, lim: w.limit, sc: this.sc(), ob: w.obj.map(o => Math.round(o.hp)), st: w.sta.map(s => [Math.round(s.hp), s.occ, s.back]), qd: this.base ? w.quads.map(q => [q.by, ...arr(q.p), Math.round(q.yaw * 1000) / 1000]) : undefined, pd: this.base ? w.pads.map(q => q.back) : undefined, en: w.ents.filter(Boolean).map(e => [e.id, e.alive ? 1 : 0, Math.round(e.hp * 10) / 10, e.left, e.back, e.rk, e.bm, e.out ? 1 : 0, e.gone ? 1 : 0, e.alive ? { ...e.sp, prot: 0, hp: e.max, rk: e.rk, bm: e.bm, g: e.kind === 'plane' && e.gnd ? 1 : 0, t: e.tur } : null]) }; }

  /* the airborne supply zone, and slow rocket refills in a dogfight */
  supply(e, dt) {
    const P = e.P, ld = e.bot && this.sea ? (e.pickL === 'torp' ? 1 : 0) : e.ld | 0, { rk, bm } = loadOf(P, ld); e.supT = Math.max(0, (e.supT || 0) - dt); if (e.rk >= rk && e.bm >= bm && ld === (e.ld | 0)) return;
    if (this.base) { if (e.supT <= 0) for (const s of this.w.map.supply) if (Math.hypot(e.p.x - s.x, e.p.y - s.y, e.p.z - s.z) < BASE.supplyRadius) { e.supT = BASE.supplyWait; this.emit({ e: 'sup', id: e.id, rk, bm, ld, a: 1 }); } }
    else { const wait = rk ? LOADOUT.dogfightRocketRefill : LOADOUT.dogfightBombRefill; if (e.seenRk !== e.rk + e.bm) { e.seenRk = e.rk + e.bm; e.rkAt = this.w.t; } if (this.w.t - e.rkAt > wait) this.emit({ e: 'sup', id: e.id, rk, bm }); }
  }
  ram(e) { const w = this.w; if (e.gnd) return; for (const o of w.ents) if (o && o.id > e.id && o.alive && o.kind === 'plane' && !o.gnd && (w.foes(e, o) || w.cfg.ff)) { const r = 4.6 * FLIGHT.scale * (e.P.size + o.P.size) * .5; if (e.p.distanceToSquared(o.p) < r * r) { const k = e.id * 100 + o.id; if ((this.ramT.get(k) || -9) < w.t - 1.5) { this.ramT.set(k, w.t); this.hurt(0, e.id, FLIGHT.ram, o.id, 'ram', 1); this.hurt(0, o.id, FLIGHT.ram, e.id, 'ram', 1); } } } }

  /* ------------------------------ claims from players ------------------------------ */
  handle(id, c) {
    const w = this.w, e = w.ents[id]; if (!e || e.gone || !c) return;
    if (c.c === 'pick') { if (['us', 'su', 'de'].includes(c.n)) e.pickN = c.n; e.pickY = ['bomber', 'heavy', 'gunner'].includes(c.y) ? c.y : 'fighter'; e.pickL = c.l === 'torp' ? 'torp' : 'std'; return; }
    if (this.done) return;
    switch (c.c) {
      case 'hit': {
        if (!e.alive && w.t - (e.deadT || 0) > 1.2) return; if (!w.owns(e) && c.s > e.shots) e.shots = Math.min(c.s, e.shots + 200);
        for (const [kind, idx, wk, n0, c0, d, h0] of c.l || []) {
          const W = WEAPONS[wk]; if (!W || !W.rate) continue; e.bud = e.bud || {}; const have = e.bud[wk] ?? W.rate * 1.8 + 6, hh = Math.max(0, +h0 || 0), want = Math.max(0, n0 | 0) + Math.ceil(hh), ok = Math.min(want, Math.floor(have)); if (ok <= 0) continue; e.bud[wk] = have - ok; const f = ok / want, n = n0 * f, h = hh * f, cr = Math.min(c0, n0) * f;
          const R = rangeOf(W); if (d > R * 1.7) continue; if (!w.owns(e)) e.hits += ok; const fall = d <= W.far ? 1 : clamp(1 - (d - W.far) / (R - W.far) * (1 - W.floor), W.floor, 1); let amt = W.dmg * (n + cr * (W.crit - 1)) * fall + (W.frag ? W.frag.dmg * h : 0);
          if (kind === 0) { const t = w.ents[idx]; if (!t || !t.alive || w.friends(t, e) || t === e) continue; if (!this.plausible(e, t, d)) continue; if (t.kind === 'soldier') amt = e.kind === 'plane' ? W.vsMan * n * (t.sta >= 0 ? STATION_COVER : 1) : amt; this.hurt(0, idx, amt, e.id, wk, cr >= .5 ? 1 : 0); }
          else if (kind === 1 && e.team === 0 && this.base) this.hurt(1, idx, W.dmg * n * W.vsObj, e.id, wk, 0); else if (kind === 2 && e.team === 0) this.hurt(2, idx, W.dmg * n * W.vsSta, e.id, wk, 0);
        } break;
      }
      case 'fire': {
        const W = WEAPONS[c.k]; if (!W || !e.alive || !Array.isArray(c.p) || !Array.isArray(c.v)) return;
        if (c.k === 'flak') { if (e.sta < 0 || w.map.stations[e.sta].type !== 'heavy' || w.t - (e.flakT || -9) < W.gap * .8) return; e.flakT = w.t; }
        else if (c.k === 'torp' && !e.ld) return;
        else if (!w.owns(e)) { if (c.k === 'rocket') { if (e.rk <= 0) return; e.rk--; } else { if (e.bm <= 0) return; e.bm--; } }
        if (c.k === 'bomb' || c.k === 'torp') e.bombN++;
        e.prot = 0; this.shells.set(c.i, { by: id, k: c.k, t: w.t }); /* the host shows it too, not just the guests */ this.emit({ e: 'fire', id, k: c.k, i: c.i, p: c.p, v: c.v, y: c.y }); if (this.shells.size > 200) for (const [k, s] of this.shells) if (w.t - s.t > 60) this.shells.delete(k); break;
      }
      case 'imp': { const s = this.shells.get(c.i); if (!s || s.by !== id || !Array.isArray(c.p)) return; this.shells.delete(c.i); _a.fromArray(c.p); this.emit({ e: 'boom', i: c.i, id, k: s.k, p: c.p, a: s.k === 'flak' || c.d >= 0 ? 1 : 0 }); this.blast(e, s.k, _a.clone(), c.d, clamp(w.t - (c.t || w.t), 0, .5)); break; }
      case 'crash': { if (!e.alive || e.kind !== 'plane') return; if (Array.isArray(c.p)) { _a.fromArray(c.p); if (this.base) w.map.objectives.forEach((o, i) => { if (!w.obj[i].dead && Math.hypot(o.x - _a.x, o.z - _a.z) < o.r + 6 && _a.y < o.top + 6) this.hurt(1, i, CRASH_INTO_OBJECTIVE, id, 'crash', 0); }); } this.kill(e, -1, c.w === 'water' ? 'water' : 'crash', 1); break; }
      case 'tree': if (e.alive) this.hurt(0, id, 150, -1, 'tree', 0); break;
      case 'quit': if (e.alive) this.kill(e, -1, 'quit', 1); break;
      case 'sta': this.man(e, c.i | 0); break;
      case 'quad': this.quad(e, c.i | 0); break;
      case 'pad': this.board(e, c.i | 0); break;
      case 'out': this.climbOut(e); break;
      /* swap between the top turret and the belly gun */
      case 'tur': if (e.alive && e.kind === 'gunner') { const r = w.ents[e.ride], o = 1 - e.tur; if (r && r.alive && !w.gunnerOf(r, o)) this.emit({ e: 'tur', id, t: o }); } break;
    }
  }
  /* was the target really about where the shooter says? Looks back over the last second to allow for slow connections */
  plausible(e, t, d) { const w = this.w, seen = t.hist.length ? t.hist : [{ p: t.p }]; const from = e.sta >= 0 || e.kind === 'soldier' ? e.p : e.p; return seen.some(h => Math.abs(h.p.distanceTo(from) - d) < 160 + d * .35); }
  man(e, i) {
    const w = this.w; if (i < 0) { if (e.sta >= 0) this.emit({ e: 'st', i: e.sta, hp: w.sta[e.sta].hp, o: -1, b: w.sta[e.sta].back }); return; }
    const s = w.sta[i], S = w.map.stations[i]; if (!s || !e.alive || e.kind !== 'soldier' || e.sta >= 0) return; if (e.quad >= 0 && s.occ < 0 && !(s.back > 0) && Math.hypot(e.p.x - S.x, e.p.z - S.z) <= S.reach + 3) this.quad(e, -1); if (s.occ >= 0 || s.back > 0 || Math.hypot(e.p.x - S.x, e.p.z - S.z) > S.reach + 3) { this.send({ e: 'st', i, hp: s.hp, o: s.occ, b: s.back }); return; } this.emit({ e: 'st', i, hp: s.hp, o: e.id, b: 0 });
  }

  /* ------------------------------ damage ------------------------------ */
  blast(by, k, p, direct, ago) { if (this.strike(by, k, p, direct, ago) && (k === 'bomb' || k === 'torp')) by.bombHitN++; }
  /* returns whether it hurt anything on the other side */
  strike(by, k, p, direct, ago) {
    let got = false; const w = this.w, W = WEAPONS[k], dmg = k === 'bomb' ? (by.P && by.P.bombDmg || 1000) : W.dmg, fall = (d, r = W.radius) => d >= r ? 0 : 1 - Math.pow(d / r, 1.4) * .85;
    for (const t of w.ents) {
      if (!t || !t.alive || t === by || t.kind === 'gunner' || w.friends(t, by)) continue; const at = this.past(t, w.t - ago); let d = at.distanceTo(p); d = Math.max(0, d - (t.kind === 'plane' ? 4 * t.P.size : .5)); if (t.id === direct) d = Math.min(d, 2);
      const a = dmg * fall(d) * (t.kind === 'plane' ? W.vsAir : W.vsMan * (t.sta >= 0 ? STATION_COVER : 1) * .4); if (a > 1) { got = true; this.hurt(0, t.id, a, by.id, k, t.id === direct ? 1 : 0); }
    }
    if (by.team !== 0 || !this.base) return got;
    w.map.objectives.forEach((o, i) => { if (w.obj[i].dead) return; let d = 1e9; for (const c of o.cols) { const x = p.x - c.x, z = p.z - c.z; let q; if (c.t === 0) { const lx = x * c.cs - z * c.sn, lz = x * c.sn + z * c.cs; q = Math.hypot(Math.max(0, Math.abs(lx) - c.hx), Math.max(0, Math.abs(p.y - c.y) - c.hy), Math.max(0, Math.abs(lz) - c.hz)); } else q = Math.hypot(Math.max(0, Math.hypot(x, z) - c.r), Math.max(0, Math.abs(p.y - c.y) - c.hy)); d = Math.min(d, q); } const a = dmg * fall(d, W.radius * .62) * (W.vsObj ?? 1); if (a > 1) { got = true; this.hurt(1, i, a, by.id, k, d < 1 ? 1 : 0); } });
    w.map.stations.forEach((s, i) => { if (w.sta[i].back > 0) return; const d = Math.max(0, Math.hypot(p.x - s.x, p.y - s.y - 1, p.z - s.z) - 1.6), a = dmg * fall(d, W.radius * .7) * W.vsSta; if (a > 1) { got = true; this.hurt(2, i, a, by.id, k, 0); } });
    return got;
  }
  past(t, at) { const H = t.hist; if (H.length < 2 || this.w.owns(t)) return t.p; for (let i = H.length - 1; i > 0; i--) if (H[i - 1].t <= at) { const k = clamp((at - H[i - 1].t) / (H[i].t - H[i - 1].t || 1), 0, 1); return new V3().lerpVectors(H[i - 1].p, H[i].p, k); } return t.p; }
  hurt(kind, idx, amt, by, wk, crit) {
    const w = this.w, from = w.ents[by]; if (this.done || !(amt > 0)) return; let q;
    if (kind === 0) {
      q = w.ents[idx]; if (!q || !q.alive || q.prot > 0 && by !== idx) return; q.hp -= amt; q.hurtAt = w.t; if (from && from !== q) { q.hurt.set(by, { a: (q.hurt.get(by)?.a || 0) + amt, t: w.t }); q.lastHit = { by, t: w.t, wk }; from.dmg += Math.min(amt, amt + q.hp); }
    } else if (kind === 1) { q = w.obj[idx]; if (!q || q.dead) return; q.hp -= amt; if (from) from.obj += Math.min(amt, amt + q.hp); }
    else { q = w.sta[idx]; if (!q || q.back > 0) return; q.hp -= amt; }
    const key = kind + '|' + idx + '|' + by; let d = this.dm.get(key); if (!d) this.dm.set(key, d = { kind, idx, by, amt: 0, crit: 0, wk }); d.amt += amt; d.crit |= crit; d.wk = wk; this.stats[wk + kind] = (this.stats[wk + kind] || 0) + amt;
    if (q.hp <= 0) {
      if (kind === 0) this.kill(q, by, wk); else if (kind === 1) { q.hp = 0; this.flushDmg(); this.emit({ e: 'obj', i: idx, by }); this.full(); }
      else { this.flushDmg(); const o = w.ents[q.occ]; this.emit({ e: 'st', i: idx, hp: 0, o: -1, b: w.t + STATION_REPAIR }); if (o) this.hurt(0, o.id, 45, by, wk, 0); }
    }
  }
  kill(e, by, wk, hard) {
    const w = this.w; if (!e.alive || this.done) return; if (e.kind === 'gunner') return this.offGuns(e, wk); const own = by < 0 || by === e.id; if (own && e.lastHit && w.t - e.lastHit.t < 9 && wk !== 'quit') { by = e.lastHit.by; if (e.kind === 'plane') wk = 'forced'; } if (wk === 'quit' && e.lastHit && w.t - e.lastHit.t < 6) by = e.lastHit.by;
    const f = w.ents[by], as = []; if (e.kind === 'plane') { if (f && f !== e) f.downN++; else if (['crash', 'water', 'tree'].includes(wk)) e.crashN++; } if (f && f !== e) { f.k++; f.streak++; f.best = Math.max(f.best, f.streak); if (!this.base) w.score[0] = 0; } e.d++; e.streak = 0;
    e.hurt.forEach((h, id) => { if (id !== by && w.ents[id] && h.a > e.max * DOGFIGHT.assist && w.t - h.t < DOGFIGHT.assistTime) { w.ents[id].a++; as.push(id); } });
    const pilot = this.pilot(e); let left = e.left, out = false; if (this.base && pilot) { left = Math.max(0, e.left - 1); out = left <= 0; }
    this.flushDmg(); this.emit({ e: 'die', id: e.id, by: f && f !== e ? by : -1, w: wk, as, p: arr(e.p), v: arr(e.v), h: hard ? 1 : 0, s: Math.random() * 1e6 | 0, n: this.dn++, left, out, back: out ? 0 : w.t + (this.base ? pilot ? BASE.respawn : SOLDIER.respawn : DOGFIGHT.respawn), sc: this.sc() }); if (out) this.outT = 0;
    /* whoever was on its guns goes down with it, and picks what to do next */
    if (e.kind === 'plane') for (const g of w.ents) if (g && g.alive && g.kind === 'gunner' && g.ride === e.id) this.offGuns(g, 'ride');
  }

  /* ------------------------------ winning ------------------------------ */
  teamKills() { const w = this.w; const s = {}; for (const e of w.ents) if (e) s[e.team] = (s[e.team] || 0) + e.k; return s; }
  judge(dt) {
    const w = this.w, left = w.limit - w.t; let win = null, why = '';
    if (this.base) {
      if (w.obj.every(o => o.dead)) { win = 0; why = this.sea ? 'The carrier went down' : 'All five targets destroyed'; }
      else { const at = w.ents.filter(e => e && e.team === 0 && !e.gone); if (!at.length || at.every(e => e.out && !e.alive)) { this.outT += dt; if (this.outT > 5 || !at.length) { win = 1; why = at.length ? 'Every attacking aircraft was shot down' : 'The attackers left'; } } else if (left <= 0) { win = 1; why = this.sea ? 'The carrier held until time ran out' : 'The base held until time ran out'; } else if (!w.ents.some(e => e && e.team === 1 && !e.gone)) { win = 0; why = 'The defenders left'; } }
    } else {
      const s = this.teamKills(), l = Object.entries(s).sort((a, b) => b[1] - a[1]); if (l.length && l[0][1] >= w.cfg.kills) { win = +l[0][0]; why = 'First to ' + w.cfg.kills; }
      else if (left <= 0) { win = l.length > 1 && l[0][1] === l[1][1] ? -1 : +l[0][0]; why = win < 0 ? 'Time ran out, dead even' : 'Most kills when time ran out'; }
      const teams = new Set(w.ents.filter(e => e && !e.gone).map(e => e.team)); if (win === null && teams.size < 2) { win = [...teams][0] ?? -1; why = 'Everyone else left'; }
    }
    if (win !== null) this.finish(win, why);
  }
  finish(win, why) { this.flushDmg(); this.done = true; this.emit({ e: 'over', win, why, sc: this.sc(), ob: this.w.obj.map(o => Math.round(o.hp)), t: this.w.t }); }

  /* someone's connection dropped, or someone came back */
  leave(id, bot) { const e = this.w.ents[id]; if (!e) return; if (e.sta >= 0) this.man(e, -1); if (e.quad >= 0) this.quad(e, -1); if (bot) { this.emit({ e: 'who', id, o: { bot: true, human: false, name: e.name + ' (CPU)', nameWas: e.name }, say: e.name + ' left. The computer took over.' }); e.buf.length = 0; if (e.kind === 'plane') e.thr = 1; } else { if (e.alive) this.kill(e, -1, 'quit'); this.emit({ e: 'who', id, o: { gone: true, alive: false }, say: e.name + ' left the match.' }); } }
  take(id, o) { this.emit({ e: 'who', id, o: { bot: false, human: true, gone: false, ...o }, say: o.name + ' joined the match.' }); const e = this.w.ents[id]; e.buf.length = 0; e.hist.length = 0; if (!e.alive && !e.out && !e.back) e.back = this.w.t + 2; }
}
