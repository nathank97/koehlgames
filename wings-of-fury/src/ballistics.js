/* Shots in the air: bullets (many, simple) and shells (rockets, bombs, flak). Only the shooter's own copy decides what was hit;
 * everyone else just draws the same shot. Hit checks sweep the whole path of each step, so nothing fast can skip through a plane. */
import { V3, Q4, clamp } from './util.js';
import { FLIGHT, WEAPONS } from './config.js';

/* ------------------------------ how a shot from the ground flies ------------------------------
 * The air slows it down and it keeps falling, so far away you have to aim well above the plane. These say exactly where a shot is,
 * and match the step by step flying below. */
export const flightTime = (W, d) => W.k ? (Math.exp(W.k * d) - 1) / (W.k * W.speed) : d / W.speed;
export const dropAt = (W, t) => { const g = W.g ?? 4; if (!W.k) return g * t * t / 2; const a = W.k * W.speed, u = 1 + a * t; return g / (2 * a * a) * ((u * u - 1) / 2 - Math.log(u)); };
/* where to point so the shot and the plane arrive together, the drop included. Returns seconds of flight */
export function solve(from, to, v, W, out) { let t = flightTime(W, from.distanceTo(to)); for (let i = 0; i < 7; i++) { out.set(to.x + v.x * t, to.y + v.y * t + dropAt(W, t), to.z + v.z * t); t = Math.min(12, flightTime(W, out.distanceTo(from))); } return t; }


const _a = new V3(), _b = new V3(), _iq = new Q4();
/* simple boxes around each type of plane, in plane space (forward is -Z), before scaling: [x, y, z, half x, half y, half z, critical] */
export const HULL = {
  fighter: [[0, .1, -2.7, .62, .62, 1.2, 1], [0, .15, .4, .62, .85, 2, 0], [0, .3, 3.7, .4, .8, 1.6, 0], [0, -.15, -.2, 5.6, .32, 1.15, 0], [0, .35, 4.6, 2.1, .3, .6, 0]],
  bomber: [[0, .1, -1, .75, .85, 4.2, 0], [0, .3, 4.4, .5, .7, 2, 0], [0, .1, -.3, 6.4, .35, 1.2, 0], [-2.1, 0, -1, .6, .6, 1.9, 1], [2.1, 0, -1, .6, .6, 1.9, 1], [0, .5, 5.7, 2.4, .7, .6, 0]],
  heavy: [[0, .08, -1.2, .52, .6, 3.2, 0], [0, .15, 3.6, .38, .45, 2, 0], [0, -.05, -.9, 7.1, .28, 1.25, 0], [-1.95, -.1, -1.9, .4, .42, 1, 1], [1.95, -.1, -1.9, .4, .42, 1, 1], [-3.6, 0, -1.6, .4, .42, 1, 1], [3.6, 0, -1.6, .4, .42, 1, 1], [0, .25, 4.6, 2.9, .16, .5, 0], [0, 1.2, 4.6, .15, 1, .7, 0]]
};
function segBox(ax, ay, az, dx, dy, dz, b, pad) {
  let t0 = 0, t1 = 1; const o = [ax - b[0], ay - b[1], az - b[2]], d = [dx, dy, dz];
  for (let k = 0; k < 3; k++) { const h = b[3 + k] + pad; if (Math.abs(d[k]) < 1e-9) { if (Math.abs(o[k]) > h) return -1; continue; } let p = (-h - o[k]) / d[k], q = (h - o[k]) / d[k]; if (p > q) { const s = p; p = q; q = s; } if (p > t0) t0 = p; if (q < t1) t1 = q; if (t0 > t1) return -1; }
  return t0;
}
/* does the path a→b hit this plane or soldier? returns share of the path (0 to 1) or -1. `last.crit` says if it hit an engine */
export const last = { crit: 0 };
export function hitEnt(e, ax, ay, az, bx, by, bz, pad = 0) {
  const p = e.p; last.crit = 0; if (e.kind === 'gunner') return -1;
  if (e.kind === 'plane') {
    const s = FLIGHT.scale * e.P.size, R = 7.5 * s + pad, dx = bx - ax, dy = by - ay, dz = bz - az, L2 = dx * dx + dy * dy + dz * dz || 1, t = clamp(((p.x - ax) * dx + (p.y - ay) * dy + (p.z - az) * dz) / L2, 0, 1), qx = ax + dx * t - p.x, qy = ay + dy * t - p.y, qz = az + dz * t - p.z;
    if (qx * qx + qy * qy + qz * qz > R * R) return -1; _iq.copy(e.q).invert(); _a.set(ax - p.x, ay - p.y, az - p.z).applyQuaternion(_iq).divideScalar(s); _b.set(dx, dy, dz).applyQuaternion(_iq).divideScalar(s);
    let best = 2; for (const b of HULL[e.P.heavy ? 'heavy' : e.P.type]) { const h = segBox(_a.x, _a.y, _a.z, _b.x, _b.y, _b.z, b, pad / s); if (h >= 0 && h < best) { best = h; last.crit = b[6]; } } return best > 1 ? -1 : best;
  }
  const h = (e.crouch > .5 ? 1.25 : 1.8), dx = bx - ax, dy = by - ay, dz = bz - az; const t = segBox(ax - p.x, ay - p.y - h / 2, az - p.z, dx, dy, dz, [0, 0, 0, .38, h / 2, .38], pad); if (t >= 0) last.crit = ay + dy * t - p.y > h - .32 ? 1 : 0; return t;
}

const MAXB = 1300;
export class Bullets {
  constructor(w) { this.w = w; this.n = 0; this.a = Array.from({ length: MAXB }, () => ({ p: new V3(), o: new V3(), v: new V3(), t: 0, life: 0, by: null, wk: '', live: false, trace: true, size: 1 })); }
  add(by, wk, p, v, live, trace = true) { if (this.n >= MAXB) return null; const b = this.a[this.n++]; b.p.copy(p); b.o.copy(p); b.v.copy(v); b.t = 0; b.life = WEAPONS[wk].life; b.by = by; b.wk = wk; b.live = live; b.trace = trace; return b; }
  /* a 20 mm shell that hit nothing blows up at the end of its range. Planes close by catch the pieces */
  pop(b, W) {
    const w = this.w; b.p.sub(b.o).setLength(W.burst).add(b.o); w.fx('airpuff', { p: b.p, s: 1, far: 1 }); if (!b.live) return; const F = W.frag;
    for (const e of w.ents) if (e && e.alive && e.kind === 'plane' && e !== b.by && !w.friends(e, b.by)) { const d = Math.max(0, e.p.distanceTo(b.p) - 3.5 * e.P.size); if (d < F.r) w.claimHit(b.by, 0, e.id, b.wk, W.burst, 0, e.p, 1 - (d / F.r) ** 1.3 * .85); }
  }
  kill(i) { const b = this.a[i]; this.a[i] = this.a[--this.n]; this.a[this.n] = b; }
  step(dt) {
    const w = this.w, m = w.map;
    for (let i = this.n - 1; i >= 0; i--) {
      const b = this.a[i]; b.t += dt; const W = WEAPONS[b.wk]; if (b.t > b.life) { this.kill(i); continue; }
      const ax = b.p.x, ay = b.p.y, az = b.p.z; if (W.k) b.v.multiplyScalar(1 - W.k * b.v.length() * dt); b.v.y -= (W.g ?? 4) * dt; b.p.addScaledVector(b.v, dt); const bx = b.p.x, by = b.p.y, bz = b.p.z; let tt = 2, hit = null, hc = 0;
      for (const e of w.ents) if (e && e.alive && e !== b.by && e.id !== b.by.ride && !w.friends(e, b.by)) { const t = hitEnt(e, ax, ay, az, bx, by, bz, e.kind === 'plane' ? (W.reach || .25) : .05); if (t >= 0 && t < tt) { tt = t; hit = e; hc = last.crit; } }
      let c = null; if (by < 140) { const h = m.col.ray(ax, ay, az, bx, by, bz, b.by && b.by.kind === 'soldier' ? 'shot' : 'air'); if (h && h.t < tt) { tt = h.t; c = h; hit = null; } }
      let g = false; if (tt > 1) { const gy = m.h(bx, bz); if (by < gy) { const oy = m.h(ax, az); tt = clamp((ay - oy) / ((ay - oy) - (by - gy) || 1), 0, 1); g = true; } }
      if (tt <= 1) {
        _a.set(ax + (bx - ax) * tt, ay + (by - ay) * tt, az + (bz - az) * tt); const wet = g && m.water(_a.x, _a.z);
        if (hit) { if (b.live) w.claimHit(b.by, 0, hit.id, b.wk, b.p.distanceTo(b.o), hc, _a); w.fx('spark', { p: _a, soft: hit.kind !== 'plane' }); }
        else { if (c && b.live) { if (c.c.obj >= 0) w.claimHit(b.by, 1, c.c.obj, b.wk, 0, 0, _a); else if (c.c.sta >= 0) w.claimHit(b.by, 2, c.c.sta, b.wk, 0, 0, _a); } w.fx(wet ? 'splash' : c ? 'chip' : 'dirt', { p: _a, n: c }); }
        if (W.burst) w.fx('airpuff', { p: _a, s: .8 }); this.kill(i);
      } else if (W.burst && b.p.distanceTo(b.o) >= W.burst) { this.pop(b, W); this.kill(i); }
    }
  }
}

/* rockets, bombs, flak shells. `mine` ones report where they went off */
export const GRAV = 9.8;
export function bombStep(p, v, dt) { v.y -= GRAV * dt; const k = 1 - .012 * dt; v.x *= k; v.z *= k; p.x += v.x * dt; p.y += v.y * dt; p.z += v.z * dt; }
export class Shells {
  constructor(w) { this.w = w; this.list = []; this.id = 1; }
  add(o) { const s = { t: 0, pp: new V3().copy(o.p), side: 0, ...o, p: new V3().copy(o.p), v: new V3().copy(o.v) }; s.d = new V3().copy(o.v).normalize(); this.list.push(s); return s; }
  step(dt) {
    const w = this.w, m = w.map;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const s = this.list[i], W = WEAPONS[s.k]; s.t += dt; s.pp.copy(s.p); if (s.k === 'torp') { this.swim(s, i, W, dt); continue; } let boom = null, direct = null;
      if (s.k === 'bomb') bombStep(s.p, s.v, dt); else if (s.k === 'rocket') { s.v.addScaledVector(s.d, W.accel * Math.max(0, 1 - s.t / 1.6) * dt); s.v.y -= 1.5 * dt; s.p.addScaledVector(s.v, dt); } else { s.v.multiplyScalar(1 - W.k * s.v.length() * dt); s.v.y -= W.g * dt; s.p.addScaledVector(s.v, dt); }
      const a = s.pp, b = s.p; let tt = 2;
      if (s.k !== 'bomb') for (const e of w.ents) if (e && e.alive && e.kind === 'plane' && e !== s.by && !w.friends(e, s.by)) {
        if (s.k === 'flak') { if (b.y - m.h(b.x, b.z) < W.arm) { const t = hitEnt(e, a.x, a.y, a.z, b.x, b.y, b.z, .6); if (t >= 0 && t < tt) { tt = t; direct = e; } continue; } const p = e.p, d = Math.hypot(p.x - b.x, p.y - b.y, p.z - b.z); if (d < W.fuse) { const nx = b.x + s.v.x * dt, ny = b.y + s.v.y * dt, nz = b.z + s.v.z * dt; if (d < 9 || Math.hypot(p.x + e.v.x * dt - nx, p.y + e.v.y * dt - ny, p.z + e.v.z * dt - nz) > d) { boom = b.clone(); direct = e; } } if (boom) break; }
        const t = hitEnt(e, a.x, a.y, a.z, b.x, b.y, b.z, 1.4); if (t >= 0 && t < tt) { tt = t; direct = e; }
      }
      if (!boom && tt <= 1) boom = a.clone().lerp(b, tt);
      /* set to burst at the height of the plane it was fired at */
      if (!boom && s.k === 'flak' && s.fy !== undefined && s.fy !== null && a.y < s.fy && b.y >= s.fy) boom = a.clone().lerp(b, (s.fy - a.y) / (b.y - a.y || 1));
      if (!boom && b.y < 140) { const h = m.col.ray(a.x, a.y, a.z, b.x, b.y, b.z, 'air', .1); if (h && !(s.t < .15 && h.c.sta >= 0)) { boom = a.clone().lerp(b, h.t); s.on = h.c; } }
      if (!boom && b.y < m.h(b.x, b.z)) { boom = b.clone(); let lo = 0, hi = 1; for (let k = 0; k < 6; k++) { const q = (lo + hi) / 2; boom.lerpVectors(a, b, q); if (boom.y < m.h(boom.x, boom.z)) hi = q; else lo = q; } }
      if (!boom && s.t > (W.life || 40)) { if (s.k === 'flak') boom = b.clone(); else { this.list.splice(i, 1); w.fx('gone', s); continue; } }
      if (boom) { this.list.splice(i, 1); w.fx('gone', s); if (s.mine) w.claimBoom(s, boom, direct); }
    }
  }
  /* a torpedo falls like a bomb, then runs straight just under the water until it meets the ship or runs out */
  swim(s, i, W, dt) {
    const w = this.w, m = w.map, end = why => { s.bad = why; this.list.splice(i, 1); w.fx('gone', s); };
    if (!s.run) {
      bombStep(s.p, s.v, dt); const h = m.col.ray(s.pp.x, s.pp.y, s.pp.z, s.p.x, s.p.y, s.p.z, 'air', .1); if (h || m.h(s.p.x, s.p.z) > Math.max(0, s.p.y)) { w.fx('dud', { p: s.p, on: 1 }); return end('It has to run through the water first'); }
      if (s.p.y > 0) return; const fast = -s.v.y, l = Math.hypot(s.v.x, s.v.z) || 1; s.p.y = 0; const bad = fast > W.drop; if (bad) { w.fx('torpin', { p: s.p, s, bad }); return end('It broke up. Drop below ' + W.high + ' m'); } s.run = .001; s.d = s.d || new V3(); s.d.set(s.v.x / l, 0, s.v.z / l); s.v.copy(s.d).multiplyScalar(W.speed); s.p.y = s.pp.y = -W.depth; w.fx('torpin', { p: s.p, s }); return;
    }
    s.p.addScaledVector(s.v, dt); s.run += W.speed * dt; const h = m.col.ray(s.pp.x, s.pp.y, s.pp.z, s.p.x, s.p.y, s.p.z, 'air', .1); if (h) { const p = s.pp.clone().lerp(s.p, h.t); s.on = h.c; this.list.splice(i, 1); w.fx('gone', s); if (s.mine) w.claimBoom(s, p, null); return; }
    if (s.run > W.range) end('It ran out before it got there');
  }
}
/* where a torpedo dropped right now goes into the water, how fast it hits, and what it would run into */
export function predictTorp(p, v, map, out) {
  const W = WEAPONS.torp; _p.copy(p); _v.copy(v); let t = 0; for (let i = 0; i < 900 && _p.y > 0; i++) { bombStep(_p, _v, 1 / 60); t += 1 / 60; if (map.h(_p.x, _p.z) > Math.max(0, _p.y)) { out.in = null; return out; } }
  const l = Math.hypot(_v.x, _v.z) || 1; out.in = (out.in || new V3()).set(_p.x, 0, _p.z); out.dx = _v.x / l; out.dz = _v.z / l; out.t = t; out.fast = -_v.y > W.drop; const far = W.range * 2.4, h = map.col.ray(_p.x, -W.depth, _p.z, _p.x + out.dx * far, -W.depth, _p.z + out.dz * far, 'air'); out.hit = h ? h.c.obj : -1; out.d = h ? h.t * far : W.range; return out;
}
/* where a bomb dropped right now would land: the very same steps the real bomb takes */
const _p = new V3(), _v = new V3();
export function predictBomb(p, v, map, out, dt = 1 / 60) {
  _p.copy(p); _v.copy(v); let t = 0; for (let i = 0; i < 2400; i++) { const x = _p.x, y = _p.y, z = _p.z; bombStep(_p, _v, dt); t += dt; if (_p.y < 80) { const h = map.col.ray(x, y, z, _p.x, _p.y, _p.z, 'air', .1); if (h) { _p.set(x + (_p.x - x) * h.t, y + (_p.y - y) * h.t, z + (_p.z - z) * h.t); break; } } if (_p.y < map.h(_p.x, _p.z)) break; } out.copy(_p); return t;
}
