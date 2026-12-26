/* How planes fly and how soldiers move. Arcade on purpose: point where you want to go and the plane banks and pulls itself there. */
import { V3, Q4, DEG, clamp, lerp, smooth, damp, fwd, wrapPi } from './util.js';
import { PLANES, FLIGHT as F, SHOW_KMH, SOLDIER as SO, QUAD, PADS } from './config.js';
import { treeHit } from './map.js';

const _a = new V3(), _f = new V3(), _q = new Q4(), _iq = new Q4(), _l = new V3(), _r = new V3(), _u = new V3();

export const stageOf = h => h > F.stage[0] ? 0 : h > F.stage[1] ? 1 : h > F.stage[2] ? 2 : 3;
export function newPlane(e, key, p, yaw, speedShare = .85) {
  const P = PLANES[key]; e.plane = key; e.P = P; e.kind = 'plane'; e.p.copy(p); e.q.setFromAxisAngle(_a.set(0, 1, 0), yaw); e.pp.copy(p); e.pq.copy(e.q);
  fwd(e.q, e.v).multiplyScalar(P.top / SHOW_KMH * speedShare); e.w.set(0, 0, 0); e.thr = 1; e.boost = 1; e.boosting = false; e.stalled = false; e.heat = 0; e.hot = false; e.ctl.aim.copy(fwd(e.q)); e.rollHold = 0; e.cs = { a: 0, e: 0, r: 0 }; e.gnd = false; e.gv = 0; e.upT = 0;
}

/* the pilot's helper: turns "I want to go that way" into stick and rudder */
export function instructor(e, c, out) {
  _iq.copy(e.q).invert(); _l.copy(c.aim).applyQuaternion(_iq); fwd(e.q, _f); _r.set(1, 0, 0).applyQuaternion(e.q); _u.set(0, 1, 0).applyQuaternion(e.q);
  const ang = Math.acos(clamp(-_l.z, -1, 1)), brake = (e.P.type === 'bomber' ? 11 : 8) * DEG, x = _l.x, y = _l.y, m = Math.hypot(x, y) || 1e-6;
  const pull = clamp(ang / brake, 0, 1); let pitch = y / m * pull, yaw = x / m * pull;
  if (pitch < 0) pitch *= c.push || .5; // pushing the nose down is weaker than pulling up
  /* roll so the target sits above the canopy, unless it is close or just slightly below */
  const under = y < 0 && ang < 24 * DEG && Math.abs(x) < -y * 1.6, turnRoll = under ? 0 : Math.atan2(x, ang < 20 * DEG ? Math.abs(y) + .02 : y), big = smooth(1.5 * DEG, 9 * DEG, ang);
  const flat = 1 - smooth(.72, .93, Math.abs(_f.y)), bank = Math.atan2(-_r.y, _u.y); // bank: positive when the right wing is low
  let roll = lerp(clamp(-bank * 1.6, -1, 1) * flat * (e.rollHold > 0 ? 0 : 1), clamp(turnRoll * 2.1, -1, 1), e.rollHold > 0 ? 0 : big);
  if (ang > 100 * DEG && Math.abs(turnRoll) > 2.6) roll = Math.sign(turnRoll || 1) * .0; // dead behind: just pull through
  if (Math.abs(c.roll) > .05) { roll = c.roll; e.rollHold = 1.1; }
  /* the big four-engine types bank gently, which is also kinder to whoever is on their guns */
  if (e.P.heavy) { const lim = 58 * DEG, over = Math.abs(bank) - lim; if (over > -.12 && bank * roll > 0) roll = over > 0 ? -Math.sign(bank) * clamp(over * 3, 0, 1) : roll * clamp(-over / .12, 0, 1); }
  yaw = clamp(yaw + c.yaw, -1, 1); out.x = pitch; out.y = yaw; out.z = roll; return ang;
}
const cmd = { x: 0, y: 0, z: 0 };
/* rolling on wheels: steer toward where you look, and lift off once it is fast enough */
export function rollPlane(e, dt, map) {
  const P = e.P, c = e.ctl, stall = P.stall / SHOW_KMH; e.pp.copy(e.p); e.pq.copy(e.q); e.nudge = null; e.stalled = false; e.thr = clamp(e.thr + c.thr * dt * 1.1, 0, 1); const b = c.boost && e.boost > (e.boosting ? 0 : .12) && e.thr > .2; e.boosting = b; e.boost = clamp(e.boost + (b ? -dt / F.boostTime : dt / F.boostRefill), 0, 1);
  let v = e.gv; v += (P.accel * PADS.roll * e.thr * (b ? 1.35 : 1) - v * .05 - (e.thr < .05 ? 9 : .3)) * dt; /* caught a landing wire */ if (e.hook) { v -= PADS.wire * dt; if (v < 2) { e.hook = false; e.thr = 0; } } v = Math.max(0, v); fwd(e.q, _f); let yaw = Math.atan2(-_f.x, -_f.z); const off = wrapPi(Math.atan2(-c.aim.x, -c.aim.z) - yaw - c.yaw * .4), rate = 60 * DEG * clamp(v / 7, 0, 1) * (1 - .55 * clamp(v / stall, 0, 1)), turn = clamp(off * 2.5, -rate, rate); yaw += turn * dt; e.gv = v;
  const tail = 8 * DEG * (1 - smooth(stall * .35, stall * .75, v)); e.q.setFromAxisAngle(_a.set(0, 1, 0), yaw).multiply(_q.setFromAxisAngle(_a.set(1, 0, 0), tail)); e.w.set(0, turn, 0); e.v.set(-Math.sin(yaw) * v, 0, -Math.cos(yaw) * v); e.p.addScaledVector(e.v, dt); const g = map.h(e.p.x, e.p.z);
  if (map.sea && e.p.y - PADS.gear - g > 3) { /* off the end of the deck: flying now, ready or not */ e.gnd = false; e.hook = false; e.upT = 4; e.q.setFromAxisAngle(_a.set(0, 1, 0), yaw).multiply(_q.setFromAxisAngle(_a.set(1, 0, 0), 3 * DEG)); return; }
  e.p.y = g + PADS.gear; e.cs.a = lerp(e.cs.a, 0, .1); e.cs.e = lerp(e.cs.e, 0, .1); e.cs.r = lerp(e.cs.r, clamp(-turn * 2, -1, 1), .2);
  if (v > stall * 1.12 && e.thr > .4 && (c.aim.y > .05 || v > stall * 1.4)) { e.gnd = false; e.upT = 4; e.q.setFromAxisAngle(_a.set(0, 1, 0), yaw).multiply(_q.setFromAxisAngle(_a.set(1, 0, 0), 5 * DEG)); e.w.set(.15, 0, 0); fwd(e.q, e.v).multiplyScalar(v * 1.04); e.p.y += .25; }
}
/* gentle enough, level enough and slow enough to put the wheels down? Only on the base's own flat ground */
export function canLand(e, map) { _f.set(0, 1, 0).applyQuaternion(e.q); const up = _f.y; fwd(e.q, _f); const v = e.v.length(), st = e.P.stall / SHOW_KMH; return (map.sea ? map.deckAt(e.p.x, e.p.z) && e.p.y > map.sea.deck : Math.abs(e.p.x) < 640 && Math.abs(e.p.z) < 380) && up > .86 && _f.y > -.2 && e.v.y > -10 && v < st * 2.3; }
export function touchDown(e, map) { e.gnd = true; e.hook = !!map.sea; if (map.sea) e.p.y = e.pp.y = map.h(e.p.x, e.p.z) + PADS.gear; e.gv = Math.hypot(e.v.x, e.v.z) * .96; e.thr = Math.min(e.thr, e.upT > 0 ? 1 : .35); }
export function stepPlane(e, dt, map) {
  if (e.gnd) return rollPlane(e, dt, map); if (e.upT > 0) e.upT -= dt;
  const P = e.P, c = e.ctl, top = P.top / SHOW_KMH, stall = P.stall / SHOW_KMH, perf = F.perf[stageOf(e.hp / e.max)]; e.pp.copy(e.p); e.pq.copy(e.q); e.rollHold = Math.max(0, e.rollHold - dt); e.nudge = null;
  let v = e.v.length();
  /* running low on speed: the nose drops by itself until the wings bite again */
  if (v < stall && !(map && map.sea && e.upT > 1 && v > stall * .72)) e.stalled = true; else if (v > stall * 1.28) e.stalled = false;
  if (e.stalled) { _a.copy(e.v).setY(0); if (_a.lengthSq() < 4) fwd(e.q, _a).setY(0); _a.normalize().setY(-.75).normalize(); c.aim.lerp(_a, damp(2.6, dt)).normalize(); e.nudge = [_a.x, _a.y, _a.z, 2.6]; }
  instructor(e, c, cmd);
  const auth = clamp(smooth(stall * .55, stall * 1.55, v), .3, 1) * (1 - .32 * smooth(top * 1.02, top * 1.5, v)) * perf, bomber = P.type === 'bomber', rp = bomber ? 3.4 : 5.6, rr = bomber ? 4 : 7.5;
  const tx = cmd.x * P.turn * DEG * auth * (c.lim || 1), ty = -cmd.y * P.yaw * DEG * auth, tz = -cmd.z * P.roll * DEG * clamp(auth * 1.1, .4, 1);
  e.w.x += (tx - e.w.x) * damp(rp, dt); e.w.y += (ty - e.w.y) * damp(rp * .8, dt); e.w.z += (tz - e.w.z) * damp(rr, dt);
  e.cs.a = lerp(e.cs.a, cmd.z, damp(12, dt)); e.cs.e = lerp(e.cs.e, cmd.x, damp(12, dt)); e.cs.r = lerp(e.cs.r, cmd.y, damp(12, dt));
  const wl = e.w.length(); if (wl > 1e-5) { _q.setFromAxisAngle(_a.copy(e.w).divideScalar(wl), wl * dt); e.q.multiply(_q).normalize(); }
  /* speed */
  e.thr = clamp(e.thr + c.thr * dt * .9, 0, 1); const wantBoost = c.boost && e.boost > (e.boosting ? 0 : .12); e.boosting = wantBoost; e.boost = clamp(e.boost + (wantBoost ? -dt / F.boostTime : dt / F.boostRefill), 0, 1);
  fwd(e.q, _f); const k = wantBoost ? P.boost : 1, eng = P.accel * lerp(F.idle, 1, e.thr) * k * k * (wantBoost ? 1.25 : 1) * perf * (1 - .85 * smooth(F.ceiling - 700, F.ceiling, e.p.y)), drag = P.accel * (wantBoost ? 1.25 : 1) / (top * top), pullG = Math.abs(e.w.x) / (P.turn * DEG);
  const up = _f.y; v += (eng - drag * v * v - F.gravity * up * (up > 0 ? P.climb : P.dive) - F.turnDrag * pullG * pullG * (v / top)) * dt; v = Math.max(v, 9);
  /* the plane slides a little before it bites into the turn */
  _a.copy(e.v).normalize().lerp(_f, damp((bomber ? 3 : 4.4) * clamp(v / stall - .3, .25, 1), dt)).normalize(); const lift = clamp(v / stall, 0, 1); _a.multiplyScalar(v); _a.y -= (1 - lift) * F.gravity * 1.4 * dt * 8; e.v.copy(_a);
  e.p.addScaledVector(e.v, dt);
  /* far from home: warn, then steer back gently */
  const d = Math.hypot(e.p.x, e.p.z); e.away = d > F.boundary; if (d > F.boundary + 250) { _a.set(-e.p.x, 0, -e.p.z).normalize(); _a.y = clamp((700 - e.p.y) / 1500, -.3, .3); const k = lerp(.4, 2.2, smooth(F.boundary, F.boundaryHard, d)); _a.normalize(); if (_a.dot(c.aim) < -.8) _a.set(_a.z, 0, -_a.x); c.aim.lerp(_a, damp(k, dt)).normalize(); e.nudge = [_a.x, _a.y, _a.z, k]; }
}
/* touching the ground, a building or a tree. Returns '' | 'ground' | 'water' | 'wall' | 'tree' */
const PTS = [[0, 0, -4.2], [0, -.6, 0], [0, .3, 4.6], [-4.8, 0, .2], [4.8, 0, .2]];
export function planeTouch(e, map) {
  if (e.gnd) { const h = map.col.ray(e.pp.x, e.pp.y - .6, e.pp.z, e.p.x + e.v.x * .03, e.p.y - .6, e.p.z + e.v.z * .03, 'air', 1.1); if (!h) return map.water(e.p.x, e.p.z) ? 'water' : ''; if (e.gv > 16) { e.touch = e.p.clone(); return 'wall'; } e.p.copy(e.pp); e.gv = 0; e.v.set(0, 0, 0); return ''; }
  const p = e.p, s = F.scale * e.P.size, g = map.h(p.x, p.z);
  if (p.y - g > 40 * s && p.y > 95) return '';
  for (const t of PTS) { _a.set(t[0] * s, t[1] * s, t[2] * s).applyQuaternion(e.q).add(p); const gh = map.h(_a.x, _a.z); if (_a.y < gh + .15) { e.touch = _a.clone(); if (map.sea && gh > 0 && _a.y < gh - 1.6) return 'wall'; return map.water(_a.x, _a.z) ? 'water' : 'ground'; } }
  for (const [a, b] of [[0, 2], [3, 4]]) { const A = PTS[a], B = PTS[b]; _a.set(A[0] * s, A[1] * s, A[2] * s).applyQuaternion(e.q).add(p); _l.set(B[0] * s, B[1] * s, B[2] * s).applyQuaternion(e.q).add(p); const h = map.col.ray(_a.x, _a.y, _a.z, _l.x, _l.y, _l.z, 'air', .2); if (h) { e.touch = _a.clone(); return 'wall'; } }
  _a.copy(e.pp); const h = map.col.ray(_a.x, _a.y, _a.z, p.x, p.y, p.z, 'air', .8); if (h) { e.touch = p.clone(); return 'wall'; }
  if (p.y - g < 34) { const t = treeHit(map, p.x, p.y - 1, p.z); if (t >= 0) { e.tree = t; return 'tree'; } }
  return '';
}

/* ------------------------------------------------ on foot ------------------------------------------------ */
export function newSoldier(e, p, yaw) { e.kind = 'soldier'; e.plane = ''; e.p.copy(p); e.pp.copy(p); e.v.set(0, 0, 0); e.yaw = yaw; e.pitch = 0; e.crouch = 0; e.ground = true; e.sta = -1; e.quad = -1; e.qs = 0; e.qh = yaw; e.step = 0; e.reload = 0; e.kick = 0; e.vis = 0; }
export function stepSoldier(e, dt, map) {
  const c = e.ctl; e.pp.copy(e.p);
  if (e.sta >= 0) { const s = map.stations[e.sta]; e.v.set(0, 0, 0); e.p.set(s.x + Math.sin(e.gy) * s.seat, s.y + .1, s.z + Math.cos(e.gy) * s.seat); return; }
  const low = c.crouch && e.ground, sp = low ? SO.crouch : c.aimDown ? SO.aimWalk : c.sprint && c.mz < -.3 ? SO.sprint : SO.walk, L = Math.hypot(c.mx, c.mz), n = L > 1 ? 1 / L : 1, cs = Math.cos(e.yaw), sn = Math.sin(e.yaw), ride = e.quad >= 0; let tx = (c.mx * cs + c.mz * sn) * n * sp, tz = (-c.mx * sn + c.mz * cs) * n * sp, k = damp(e.ground ? 13 : 3, dt);
  if (ride) { /* a four-wheeler: gas, brake and handlebars. The view turns along with it */
    const want = c.mz < 0 ? QUAD.top * -c.mz : QUAD.back * -c.mz, d = want - e.qs, up = Math.abs(want) > Math.abs(e.qs) && want * e.qs >= 0; e.qs += clamp(d, -(up ? QUAD.acc : QUAD.brake) * dt, (up ? QUAD.acc : QUAD.brake) * dt); const u = Math.abs(e.qs) / QUAD.top, tn = -c.mx * QUAD.turn * DEG * clamp(Math.abs(e.qs) / 4, 0, 1) * (1 - .5 * u) * (e.qs < 0 ? -1 : 1) * dt; e.qh = wrapPi(e.qh + tn); e.yaw = wrapPi(e.yaw + tn); tx = -Math.sin(e.qh) * e.qs; tz = -Math.cos(e.qh) * e.qs; k = damp(e.ground ? 16 : 1, dt); c.jump = false;
  }
  e.crouch += ((low ? 1 : 0) - e.crouch) * damp(12, dt); e.sprinting = sp === SO.sprint; e.v.x += (tx - e.v.x) * k; e.v.z += (tz - e.v.z) * k;
  if (c.jump && e.ground) { e.v.y = SO.jump; e.ground = false; c.jump = false; }
  e.v.y -= SO.gravity * dt; const p = e.p; p.x += e.v.x * dt; p.z += e.v.z * dt; p.y += e.v.y * dt;
  const h = lerp(SO.height, SO.low, e.crouch), R = ride ? QUAD.radius : SO.radius; let floor = map.h(p.x, p.z);
  for (let it = 0; it < 2; it++) map.col.near(p.x - 1, p.z - 1, p.x + 1, p.z + 1, q => {
    if (!q.man) return; const ox = p.x - q.x, oz = p.z - q.z;
    if (q.t === 0) {
      const x = ox * q.cs - oz * q.sn, z = ox * q.sn + oz * q.cs, cx = clamp(x, -q.hx, q.hx), cz = clamp(z, -q.hz, q.hz); let dx = x - cx, dz = z - cz, d = Math.hypot(dx, dz); if (d > R) return;
      if (q.top <= p.y + .48 && q.top > floor) { floor = q.top; return; } if (q.top <= p.y + .48 || q.bot > p.y + h) return;
      if (d < 1e-5) { const a = q.hx - Math.abs(x), b = q.hz - Math.abs(z); if (a < b) { dx = Math.sign(x) || 1; dz = 0; d = 0; const m = a + R; p.x += dx * m * q.cs; p.z += -dx * m * q.sn; } else { dz = Math.sign(z) || 1; const m = b + R; p.x += dz * m * q.sn; p.z += dz * m * q.cs; } return; }
      const m = (R - d) / d, wx = dx * m, wz = dz * m; p.x += wx * q.cs + wz * q.sn; p.z += -wx * q.sn + wz * q.cs;
    } else { const d = Math.hypot(ox, oz); if (d > R + q.r) return; if (q.top <= p.y + .48 && q.top > floor && d < q.r) { floor = q.top; return; } if (q.top <= p.y + .48 || q.bot > p.y + h) return; const m = (R + q.r - d) / (d || 1); p.x += ox * m; p.z += oz * m; }
  });
  if (p.y <= floor + .001 || e.ground && e.v.y <= 0 && p.y - floor < .5) { if (!e.ground && e.v.y < -4) e.landed = 1; p.y = floor; e.v.y = 0; e.ground = true; } else e.ground = false;
  if (ride) { const go = (-(p.x - e.pp.x) * Math.sin(e.qh) - (p.z - e.pp.z) * Math.cos(e.qh)) / dt; if (Math.abs(go) < Math.abs(e.qs) * .45 && Math.abs(e.qs) > 2) e.qs = go * .5; e.ctl.crouch = false; return; }
  const sv = Math.hypot(e.v.x, e.v.z); if (e.ground) e.step += sv * dt;
}
