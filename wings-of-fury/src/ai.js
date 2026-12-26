/* Computer pilots and gunners. They use the same controls and the same physics as people, see only so far, notice things late,
 * and their aim wanders, so they can be fooled and they miss. */
import { V3, DEG, clamp, lerp, damp, rand, pick, smooth, fwd, upv, leadPoint, dirYP, yawOf, pitchOf, wrapPi } from './util.js';
import { BOTS, WEAPONS, FLIGHT, SHOW_KMH, BASE, NATIONS, PADS, PLANES, classOf, allowed, hasClass } from './config.js';
import { predictBomb, predictTorp, solve } from './ballistics.js';
import { TORP_SHARE } from './net.js';

const _a = new V3(), _b = new V3(), _c = new V3(), _f = new V3(), Z = new V3();
export class Bots {
  constructor(w) { this.w = w; w.bots = this; this.nav = null; }
  think(e, dt) {
    const B = BOTS[e.diff] || BOTS.normal; let s = e.ai; if (!s || s.n !== e.dn) { s = e.ai = { n: e.dn, mode: 'look', tgt: null, t: rand(0, .3), err: new V3(), errTo: new V3(), errT: 0, seen: 0, burst: 0, rest: rand(.2, 1), evade: 0, side: Math.random() < .5 ? 1 : -1, wp: null, path: null, stuck: 0, run: null }; if (this.w.cfg.mode === 'base' && e.team === 0) this.choose(e); }
    if ((s.errT -= dt) <= 0) { s.errT = rand(.35, .9); s.errTo.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(B.aim * DEG); } s.err.lerp(s.errTo, damp(3.2, dt));
    if (e.kind === 'plane') this.fly(e, s, B, dt); else if (e.kind === 'gunner') this.gunner(e, s, B, dt); else this.guard(e, s, B, dt);
  }
  /* what to fly next. If a teammate wants to be a gunner, bring a big one. Out of planes: go and gun for somebody */
  choose(e) {
    const M = this.w.ents.filter(o => o && o !== e && o.team === e.team && !o.gone), air = this.w.cfg.air, big = hasClass(air, 'heavy'), take = t => { e.pickY = t; if (this.w.cfg.sea) e.pickL = this.hull().length && Math.random() < TORP_SHARE[t] ? 'torp' : 'std'; if (air && air.length) e.pickN = PLANES[pick(air.filter(k => classOf(PLANES[k]) === t))].nation; }; if (big && M.some(o => o.human && o.pickY === 'gunner')) return take('heavy');
    if (big && e.left <= 1 && M.some(o => (o.pickY || o.type) === 'heavy' && !o.out)) { e.pickY = 'gunner'; return; } const L = [['fighter', .34], ['bomber', .4], ['heavy', .26]].filter(q => hasClass(air, q[0])); let r = Math.random() * L.reduce((a, q) => a + q[1], 0); for (const [t, k] of L) if ((r -= k) <= 0) return take(t); take(L[L.length - 1][0]);
  }
  /* the ship's sections a torpedo can still reach */
  hull() { return this.w.map.objectives.filter((o, i) => o.hz && o.key !== 'island' && !this.w.obj[i].dead); }
  /* on a heavy bomber's guns: shoot at whoever is closest, and swap guns when he goes over or under */
  gunner(e, s, B, dt) {
    const w = this.w, c = e.ctl, r = w.ents[e.ride]; c.fire = false; if (!r || !r.alive || !r.P) return; s.t -= dt; if (s.t <= 0) { s.t = rand(.25, .5); let best = null, bd = 900; for (const o of w.ents) if (o && o.alive && o.kind === 'plane' && w.foes(o, e) && !o.gnd) { const d = o.p.distanceTo(r.p) * (o === s.tgt ? .8 : 1); if (d < bd) { bd = d; best = o; } } if (best !== s.tgt) { s.tgt = best; s.seen = w.t + B.react * rand(.6, 1.3); } }
    const t = s.tgt; if (!t || !t.alive || w.t < s.seen) { fwd(r.q, _a).negate(); _a.y = e.tur ? -.2 : .2; c.aim.lerp(_a.normalize(), damp(2, dt)).normalize(); return; }
    w.turretAt(r, e.tur, _a); leadPoint(_a, r.v, t.p, t.v, WEAPONS.turret.speed, _b); _c.copy(_b).sub(_a).normalize().addScaledVector(s.err, 1.3).normalize(); c.aim.lerp(_c, damp(lerp(4, 8, B.turn), dt)).normalize(); if (e.blind && w.t > (s.swT || 0)) { s.swT = w.t + 1.2; w.claim(e, { c: 'tur' }); }
    const v = w.tv(r)[e.tur]; dirYP(v.yaw, v.pitch, _f).applyQuaternion(r.q); if (_f.angleTo(_c) < B.hold * DEG * 1.3 && t.p.distanceTo(_a) < 720) { s.rest -= dt; if (s.rest <= 0) { c.fire = e.heat < .85; s.burst += dt; if (s.burst > (s.bl || 1)) { s.burst = 0; s.bl = rand(...B.burst) * 1.4; s.rest = rand(...B.rest); } } }
  }

  /* ------------------------------ pilots ------------------------------ */
  fly(e, s, B, dt) {
    const w = this.w, c = e.ctl, m = w.map; c.fire = c.rocket = c.bomb = false; c.roll = c.yaw = 0; c.thr = 1; c.boost = false; s.t -= dt; s.evade -= dt; fwd(e.q, _f);
    if (e.gnd) { /* full power, straight ahead, and up */ s.off = 5; c.aim.set(_f.x, 0, _f.z).normalize(); if (m.sea) c.aim.set(clamp((m.sea.lane - e.p.x) / 26, -.7, .7), 0, -1).normalize(); c.aim.y = e.gv > e.P.stall / SHOW_KMH * 1.15 ? .22 : 0; c.aim.normalize(); return; } if (s.off > 0) { s.off -= dt; c.aim.set(_f.x, 0, _f.z).normalize(); c.aim.y = .3; c.aim.normalize(); return; }
    if (s.t <= 0) { s.t = rand(.25, .5); this.look(e, s, B); if (e.hurtT && w.t - e.hurtT < .6 && s.evade < -3 && Math.random() < B.evade) { s.evade = rand(1.2, 2.6); s.side *= -1; s.jink = rand(.4, 1.2); } }
    const want = _c; let fast = 1;
    if (s.evade > 0 && !(s.mode === 'run' && e.P.type === 'bomber')) { /* break hard to one side, weaving */
      const k = Math.sin(w.t * 2.2 + s.jink * 9); want.set(-_f.z * s.side, k * .55, _f.x * s.side).multiplyScalar(1.1).add(_f).normalize(); c.boost = true;
    } else if (w.cfg.mode === 'base' && e.team === 0 && !(e.P.type === 'fighter' && s.tgt && s.tgt.alive && s.tgt.p.distanceTo(e.p) < 800)) fast = this.strike(e, s, B, dt, want); else fast = this.duel(e, s, B, dt, want);
    /* never fly into the ground: look a few seconds ahead, and leave room to pull out of a dive */
    const v = e.v.length(), g = m.h(e.p.x, e.p.z), low = s.floor ?? 45, R = v / (e.P.turn * DEG * .72), down = Math.max(0, -e.v.y / v), room = R * (1 - Math.sqrt(1 - down * down)) * 1.25 + down * v * .35; let worst = e.p.y - g - low * .6 - room;
    for (const t of [.6, 1.2, 2, 3, 4.2]) { const y = e.p.y + e.v.y * t * (down > .2 ? .55 : 1); worst = Math.min(worst, y - m.h(e.p.x + e.v.x * t, e.p.z + e.v.z * t) - low * (1 - t * .1)); }
    if (worst < 0) { s.save = Math.max(s.save || 0, worst < -30 ? .5 : .15); c.bomb = c.bomb && worst > -60; c.fire = c.fire && worst > -20; } if ((s.save = (s.save || 0) - dt) > 0) { _a.set(_f.x, 0, _f.z).normalize().multiplyScalar(.75); _a.y = clamp(-worst / 50, .25, 1.6); c.aim.lerp(_a.normalize(), damp(14, dt)).normalize(); c.thr = 1; c.boost = false; c.rocket = false; s.floor = undefined; return; }
    s.floor = undefined;
    /* they don't pull as hard as the plane allows. A target dead behind means: pick a side and turn */
    const dot0 = _f.dot(want); if (w.t > (s.limT || 0)) { s.limT = w.t + rand(3, 7); s.limK = rand(.5, 1.12); } c.lim = Math.min(1, B.turn * (dot0 > .5 ? 1.1 : s.limK)); const dot = _f.dot(want), wy = want.y; if (dot < -.6) { _a.set(-_f.z, 0, _f.x).normalize(); if (_a.dot(want) * s.side < -.15) s.side *= -1; want.copy(_a).multiplyScalar(s.side).addScaledVector(_f, .2); want.y = clamp(wy, -.35, .25) - (e.p.y - g > 650 ? .15 : 0); want.normalize(); }
    c.aim.lerp(want, damp(lerp(3, 8, B.turn), dt)).normalize(); c.thr = e.thr < fast ? 1 : e.thr > fast + .05 ? -1 : 0;
  }
  look(e, s, B) {
    const w = this.w; let best = null, bs = 1e9; fwd(e.q, _f);
    for (const o of w.ents) { if (!o || !o.alive || !w.foes(o, e) || o.kind !== 'plane' && e.team !== 1) continue; if (o.kind !== e.kind && e.kind === 'plane' || o.gnd) continue; const d = o.p.distanceTo(e.p); if (d > B.see * (o === s.tgt ? 1.5 : o.P.heavy ? 1.4 : 1)) continue; _a.copy(o.p).sub(e.p).normalize(); const front = _a.dot(_f); if (front < -.35 && d > 420 && o !== s.tgt) continue; const k = d * (1.5 - front * .6) * (o === s.tgt ? .7 : 1) * lerp(.75, 1, o.hp / o.max) * (o.prot > 0 ? 1.6 : 1); if (k < bs) { bs = k; best = o; } }
    if (best !== s.tgt) { s.tgt = best; s.seen = best ? w.t + B.react * rand(.6, 1.3) : 0; } if (best) { s.lastSeen = best.p.clone(); s.lastT = w.t; }
  }
  duel(e, s, B, dt, want) {
    const w = this.w, m = w.map, c = e.ctl, t = s.tgt;
    if (!t || !t.alive || w.t < s.seen) { /* wander toward the middle, or where someone was last seen */
      if (!s.wp || s.wp.distanceTo(e.p) < 200 || w.t > (s.wpT || 0)) { const a = rand(0, 6.28), d = rand(100, 900); const heard = w.ents.filter(o => o && o.alive && o.kind === 'plane' && w.foes(o, e)); /* the radar gives them a rough idea, no better than yours */
        s.wp = s.lastSeen && w.t - s.lastT < 12 ? s.lastSeen.clone() : heard.length ? (s.hunt = s.hunt && s.hunt.alive && Math.random() < .8 ? s.hunt : heard.sort((p, q) => p.p.distanceTo(e.p) * rand(.6, 1.4) - q.p.distanceTo(e.p))[0]).p.clone().addScaledVector(s.hunt.v, 3).add(_a.set(rand(-260, 260), rand(-120, 60), rand(-260, 260))) : new V3(m.center.x + Math.cos(a) * d, 0, m.center.z + Math.sin(a) * d); if (!s.wp.y) s.wp.y = m.h(s.wp.x, s.wp.z) + rand(200, 480); s.wp.y = clamp(s.wp.y, m.h(s.wp.x, s.wp.z) + 120, m.h(s.wp.x, s.wp.z) + 750); s.lastSeen = null; s.wpT = w.t + 4.5; }
      want.copy(s.wp).sub(e.p).normalize(); return .85;
    }
    const W = WEAPONS[w.weaponOf(e)], d = t.p.distanceTo(e.p); leadPoint(e.p, e.v, t.p, t.v, W.speed, _a); want.copy(_a).sub(e.p).normalize(); const off = _f.angleTo(want); want.add(s.err).normalize();
    /* a turning target keeps sliding away, so push the stick a bit further ahead, the way a person learns to */
    s.pw = s.pw || want.clone(); s.pr = s.pr || new V3(); s.pr.lerp(_b.copy(want).sub(s.pw).divideScalar(dt), damp(6, dt)); s.pw.copy(want); if (s.pr.length() < 2.2) want.addScaledVector(s.pr, B.ahead).normalize();
    /* going round in circles gets nobody anywhere: break off, get some room, come back in */
    if (off > .55 && d < 800 && !(t.ai && t.ai.ext > w.t)) { s.stale = (s.stale || 0) + dt; if (s.stale > (s.patience || 6)) { s.stale = 0; s.patience = rand(4, 9); s.ext = w.t + rand(3.2, 5.5); s.extY = Math.atan2(_f.z, _f.x) + rand(-.5, .5); s.extU = rand(-.15, .3); } }
    if (s.ext > w.t) { const k = Math.sin(w.t * 1.7 + e.id * 2) * .35; want.set(Math.cos(s.extY + k), s.extU, Math.sin(s.extY + k)).normalize(); return .9; }
    /* too close head-on: pull off. Behind and closing too fast: ease back */
    if (d < 90 && off < .5) { upv(e.q, _b); want.addScaledVector(_b, .7).normalize(); }
    _b.copy(t.v).sub(e.v); _a.copy(t.p).sub(e.p); const ca = -_a.dot(_b) / (_b.lengthSq() || 1); if (ca > 0 && ca < 1.4) { _a.addScaledVector(_b, ca); const miss = _a.length(); if (miss < 26) want.addScaledVector(_a.divideScalar(-(miss || 1)), .8 * (1 - miss / 26) + .15).normalize(); }
    const closing = -_b.copy(t.v).sub(e.v).dot(_a.copy(t.p).sub(e.p).normalize());
    s.rest -= dt; if (off < B.hold * DEG * 1.5 && d < 640) { s.stale = 0; if (s.rest <= 0) { c.fire = !(e.heat > .82); s.burst += dt; if (s.burst > (s.bl || .8)) { s.burst = 0; s.bl = rand(...B.burst); s.rest = rand(...B.rest); } } if (e.rk > 0 && d < 330 && d > 120 && off < 1.6 * DEG && Math.random() < dt * .5) c.rocket = true; }
    c.boost = d > 420 && off < .5 || off > 1.4 && e.boost > .5; if (e.p.y - m.h(e.p.x, e.p.z) > Math.max(750, t.p.y - m.h(t.p.x, t.p.z) + 200)) { want.y -= .35; want.normalize(); } return d < 260 && closing > 12 ? .35 : off > .7 && d < 420 && !(s.limK > .8) ? .3 : 1;
  }
  strike(e, s, B, dt, want) {
    const w = this.w, m = w.map, c = e.ctl, bomber = e.P.type === 'bomber', spent = !!e.ld && !this.hull().length, dry = e.ld ? e.bm <= 0 || spent : bomber ? e.bm <= 0 : e.rk <= 0 && s.guns > 2; if (spent) e.pickL = 'std';
    if (dry && s.mode !== 'supply') { s.mode = 'supply'; s.run = null; const z = m.supply.map(q => [Math.hypot(q.x - e.p.x, q.z - e.p.z), q]).sort((a, b) => a[0] - b[0])[0][1]; s.wp = new V3(z.x, z.y, z.z); }
    if (s.mode === 'supply') { if (!spent && (bomber || e.ld ? e.bm > 0 : e.rk > 0)) { s.mode = 'look'; s.guns = 0; } else { want.copy(s.wp).sub(e.p).normalize(); c.boost = e.p.distanceTo(s.wp) > 900; return 1; } }
    if (e.ld) return this.torps(e, s, B, dt, want);
    if (!s.run) { /* pick what to hit next: a building, or a gun that is shooting back */
      const live = m.objectives.filter((_, i) => !w.obj[i].dead); if (!live.length) { want.copy(_f); return .8; }
      const o = live.map(q => [w.obj[q.i].hp / w.obj[q.i].max * 500 + rand(0, 500) + Math.hypot(q.x - e.p.x, q.z - e.p.z) * .1, q]).sort((a, b) => a[0] - b[0])[0][1]; let g = null; if (!bomber && Math.random() < .5) g = pick(m.stations.filter((_, i) => w.sta[i].occ >= 0 && !(w.sta[i].back > 0))) || null;
      s.run = { o: g || o, gun: !!g, phase: 'line', off: rand(-14, 14), alt: e.P.heavy ? rand(820, 1020) : bomber ? rand(170, 330) : rand(190, 300) }; s.mode = 'run'; const dx = e.p.x - s.run.o.x, dz = e.p.z - s.run.o.z, L = Math.hypot(dx, dz) || 1, far = L > 1100 ? L : 1500, a = Math.atan2(dz, dx) + rand(-.5, .5); s.run.start = new V3(s.run.o.x + Math.cos(a) * far, (m.y0 ?? 42) + s.run.alt, s.run.o.z + Math.sin(a) * far); if (L > 1100) s.run.phase = 'in';
    }
    const R = s.run, o = R.o, dx = o.x - e.p.x, dz = o.z - e.p.z, L = Math.hypot(dx, dz), ty = m.h(o.x, o.z);
    if (R.gun ? w.sta[o.i].back > 0 : w.obj[o.i].dead) { s.run = null; want.copy(_f); return 1; }
    if (R.phase === 'line') { want.copy(R.start).sub(e.p).normalize(); if (e.p.distanceTo(R.start) < 380 || L > 1500) R.phase = 'in'; c.boost = true; return 1; }
    if (R.phase === 'out') { want.set(R.dx, .22, R.dz).normalize(); if (e.p.y - ty > (e.P.heavy ? 900 : 420)) want.y = 0; R.t -= dt; c.boost = true; if (R.t <= 0 || L > 1250) s.run = null; return 1; }
    const flee = t => { R.phase = 'out'; R.t = t; const a = Math.atan2(_f.z, _f.x) + rand(-.6, .6); R.dx = Math.cos(a); R.dz = Math.sin(a); };
    if (bomber) {
      s.floor = 60; /* they judge the drop by eye, so every run is a bit off */ if (!R.off2) R.off2 = [rand(-1, 1) * B.bomb * 1.5, rand(-1, 1) * B.bomb * 1.5]; const T = predictBomb(e.p, e.v, m, _a); _a.x += R.off2[0]; _a.z += R.off2[1]; const along = (o.x - _a.x) * _f.x + (o.z - _a.z) * _f.z; want.set(dx + s.err.x * L * .5, 0, dz + s.err.z * L * .5).normalize(); want.y = clamp((ty + R.alt - e.p.y) / 260, -.45, .35); want.normalize();
      const reach = o.r * .85 + 6, side = Math.abs((o.x - _a.x) * _f.z - (o.z - _a.z) * _f.x); if (side < reach && along < reach + 12 + (e.P.heavy ? 28 : 0) && along > -reach - 12) { c.bomb = true; R.hit = true; } else if (along < -reach - 25 || L < 50 && !e.P.heavy) { flee(rand(6, 9)); } return 1;
    }
    /* fighters dive in with rockets and guns, then pull out */
    s.floor = 26; _b.set(o.x + R.off * .4, ty + (R.gun ? 1.5 : Math.min(6, (o.top || ty + 6) - ty) * .6), o.z + R.off * .4); if (L > 780) { want.set(dx, clamp((ty + R.alt - e.p.y) / 3, -200, 200), dz).normalize(); return 1; }
    want.copy(_b).sub(e.p).normalize(); const off = _f.angleTo(want); want.addScaledVector(s.err, .8).normalize(); if (off < 3.4 * DEG && L < 640) { c.fire = e.heat < .85; if (e.rk > 0 && L < 520 && (s.rkT = (s.rkT || 0) - dt) <= 0) { c.rocket = true; s.rkT = rand(.3, .7); } }
    if (L < 190 || e.p.y - ty < 34) { s.guns = (s.guns || 0) + 1; flee(rand(5, 8)); } return .9;
  }

  /* torpedo run: get out to one side, come down low over the water, point at the ship, let go, and get away */
  torps(e, s, B, dt, want) {
    const m = this.w.map, c = e.ctl, S = m.sea; if (!s.run) { const o = pick(this.hull()); s.run = { o, phase: 'line', side: Math.abs(e.p.x) > 260 ? Math.sign(e.p.x) : Math.random() < .5 ? 1 : -1, alt: e.P.heavy ? rand(38, 50) : rand(26, 42), at: rand(430, 680), off: rand(-1, 1) * (6 + B.bomb * 1.8) }; s.mode = 'run'; if (Math.abs(e.p.x) > 1000 && Math.abs(e.p.z - o.z) < Math.abs(e.p.x) * .7) s.run.phase = 'in'; }
    const R = s.run, o = R.o; if (this.w.obj[o.i].dead && R.phase !== 'out') { s.run = null; want.copy(_f); return 1; } s.floor = e.P.heavy ? 26 : 13;
    if (R.phase === 'line') { _a.set(R.side * 1350, 170, o.z + rand(-20, 20)); want.copy(_a).sub(e.p).normalize(); if (Math.hypot(_a.x - e.p.x, _a.z - e.p.z) < 330 || Math.abs(e.p.x) > 1250 && e.p.x * R.side > 0) R.phase = 'in'; c.boost = true; return 1; }
    if (R.phase === 'out') { want.set(R.dx, .2, R.dz).normalize(); if (e.p.y > 330) want.y = 0; R.t -= dt; c.boost = true; if (R.t <= 0) s.run = null; return 1; }
    const z = o.z + clamp(R.off, -o.hz * 1.3, o.hz * 1.3), dx = -e.p.x, dz = z - e.p.z, L = Math.abs(e.p.x) - S.hull; want.set(dx + s.err.x * L * .3, 0, dz + s.err.z * L * .3).normalize(); want.y = clamp((R.alt - e.p.y) / 130, -.42, .3); want.normalize();
    const T = predictTorp(e.p, e.v, m, this.pt || (this.pt = {})), near = L < R.at + 150; if (near && T.in && !T.fast && T.hit >= 0 && T.d < WEAPONS.torp.range * .92 && L > 190) { c.bomb = true; R.shot = true; }
    if (e.bm <= 0 || L < 250 || dx * _f.x < 0 && L < 900) { R.phase = 'out'; R.t = rand(6, 9); const a = Math.atan2(_f.z, _f.x) + (Math.random() < .5 ? 1 : -1) * rand(.7, 1.5); R.dx = Math.cos(a); R.dz = Math.sin(a); } return L < 700 ? .8 : 1;
  }

  /* ------------------------------ defenders ------------------------------ */
  guard(e, s, B, dt) {
    const w = this.w, m = w.map, c = e.ctl; c.fire = c.sprint = c.crouch = false; c.mx = c.mz = 0; c.aimDown = false; s.t -= dt;
    if (s.t <= 0) { s.t = rand(.3, .6); this.watch(e, s, B); }
    const t = s.tgt && s.tgt.alive ? s.tgt : null, ready = t && w.t > s.seen;
    if (e.sta >= 0) {
      const S = m.stations[e.sta], st = w.sta[e.sta], W = WEAPONS[S.weapon]; s.idle = t ? 0 : (s.idle || 0) + dt; if (s.idle > 14 && Math.random() < dt * .1) { w.claim(e, { c: 'sta', i: -1 }); s.avoid = e.sta; s.avoidT = w.t + 25; return; }
      if (!ready) { _a.set(Math.sin(w.t * .3 + e.id), .35, Math.cos(w.t * .3 + e.id)).normalize(); c.aim.lerp(_a, damp(1, dt)).normalize(); return; }
      w.gunTip(e.sta, st.yaw, st.pitch, _a); const d = t.p.distanceTo(_a); solve(_a, t.p, t.v, W, _b); _c.copy(_b).sub(_a).normalize().addScaledVector(s.err, S.weapon === 'flak' ? 1.5 : 1.25).normalize(); s.pw = s.pw || _c.clone(); s.pr = s.pr || new V3(); s.pr.lerp(_a.copy(_c).sub(s.pw).divideScalar(dt), damp(5, dt)); s.pw.copy(_c); w.gunTip(e.sta, st.yaw, st.pitch, _a); if (s.pr.length() < 1.6) _b.copy(_c).addScaledVector(s.pr, .24 * (B.ahead / .4)).normalize(); else _b.copy(_c); c.aim.lerp(_b, damp(lerp(3, 7, B.turn), dt)).normalize();
      dirYP(st.yaw, st.pitch, _f); const off = _f.angleTo(_c), range = W.open; if (off < B.hold * DEG * 1.2 && d < range && (S.weapon !== 'flak' || t.p.y - m.h(t.p.x, t.p.z) > W.arm * .8) && !m.col.ray(_a.x, _a.y, _a.z, _a.x + _f.x * 60, _a.y + _f.y * 60, _a.z + _f.z * 60, 'air')) { s.rest -= dt; if (s.rest <= 0) { c.fire = !(st.heat > .85); s.burst += dt; if (s.burst > (s.bl || 1)) { s.burst = 0; s.bl = rand(...B.burst) * 1.5; s.rest = rand(...B.rest); } } }
      return;
    }
    /* head for a good gun, stopping to shoot at anything low and close */
    if (!s.goal || s.goal.pad === undefined && w.sta[s.goal.i]?.occ >= 0 || w.sta[s.goal.i]?.back > 0 || w.t > s.goalT) this.station(e, s);
    if (s.goal) { const g = s.goal, d = Math.hypot(g.x - e.p.x, g.z - e.p.z); if (g.pad !== undefined && d < 5) { if (w.pads[g.pad].back > 0) s.goal = null; else if (w.t > (s.askT || 0)) { s.askT = w.t + .8; w.claim(e, { c: 'pad', i: g.pad }); return; } } else if (g.i !== undefined && d < 3) { if (w.t > (s.askT || 0)) { s.askT = w.t + .8; w.claim(e, { c: 'sta', i: g.i }); } } this.walk(e, s, g, dt); }
    if (ready) { const d = t.p.distanceTo(e.p), W = WEAPONS[NATIONS[e.nation].gun]; if (d < 300) { _a.copy(e.p); _a.y += 1.4; leadPoint(_a, Z, t.p, t.v, W.speed, _b); c.at.copy(_b).addScaledVector(s.err, d * 1.3); _c.copy(c.at).sub(_a); const y = yawOf(_c); const mx = c.mx, mz = c.mz, turn = wrapPi(e.yaw - y); e.yaw += wrapPi(y - e.yaw) * damp(9, dt); e.pitch += (pitchOf(_c) - e.pitch) * damp(9, dt); const cs = Math.cos(-turn), sn = Math.sin(-turn); c.mx = mx * cs - mz * sn; c.mz = mx * sn + mz * cs; c.sprint = false; c.aimDown = true; c.fire = Math.abs(turn) < .3; } } else e.pitch *= .95;
  }
  watch(e, s, B) { const w = this.w; let best = null, bs = 1e9; for (const o of w.ents) { if (!o || !o.alive || !w.foes(o, e) || o.kind !== 'plane') continue; const d = o.p.distanceTo(e.p), big = e.sta >= 0 && w.map.stations[e.sta].type === 'heavy'; if (d > B.see * (big ? 1.9 : 1.1) || (big ? !o.P.heavy && o.p.y - e.p.y < 320 : o.p.y - e.p.y > (e.sta >= 0 && w.map.stations[e.sta].type === 'bofors' ? 1500 : 950))) continue; _a.copy(e.p).sub(o.p).normalize(); const toward = _a.dot(_b.copy(o.v).normalize()), k = d * (1.4 - toward * .5) * (o.P.heavy && big ? .45 : o.P.type === 'bomber' ? .8 : 1) * (o === s.tgt ? .75 : 1) * lerp(.7, 1, o.hp / o.max); if (k < bs) { bs = k; best = o; } } if (best !== s.tgt) { s.tgt = best; s.seen = w.t + B.react * rand(.7, 1.4); } }
  station(e, s) {
    const w = this.w, m = w.map, nh = w.ents.filter(o => o && o.alive && o.kind === 'plane' && o.P.heavy && w.foes(o, e)).length, on88 = m.stations.filter((q, i) => q.type === 'heavy' && (w.sta[i].occ >= 0 || w.ents.some(o => o && o !== e && o.bot && o.alive && o.ai && o.ai.goal && o.ai.goal.i === i))).length, high = nh > on88; /* one 88 for each big bomber up there, the rest stay on the quick guns */ let best = null, bs = 1e9;
    /* some of them scramble a fighter, as long as somebody stays on the guns */
    if (s.wing === undefined) { const D = w.ents.filter(o => o && o !== e && o.team === e.team && !o.gone); s.wing = Math.random() < (high ? .5 : .3) && !D.some(o => o.bot && (o.kind === 'plane' && o.alive || o.ai && o.ai.wing)) && (D.length > 0 || Math.random() < .4); }
    if (s.wing) { const P = m.pads.filter((_, i) => !(w.pads[i].back > 0)).sort((a, b) => Math.hypot(a.x - e.p.x, a.z - e.p.z) - Math.hypot(b.x - e.p.x, b.z - e.p.z))[0]; if (P) { s.goalT = w.t + 45; s.path = null; s.goal = { pad: P.i, x: P.x + 3.6, z: P.z }; return; } }
    m.stations.forEach((q, i) => { const S = w.sta[i]; if (S.occ >= 0 || S.back > 0 || i === s.avoid && w.t < s.avoidT) return; if (w.ents.some(o => o && o !== e && o.bot && o.alive && o.ai && o.ai.goal && o.ai.goal.i === i)) return; let k = Math.hypot(q.x - e.p.x, q.z - e.p.z) * (q.type === 'medium' ? .75 : q.type === 'bofors' ? .6 : q.type === 'heavy' ? (high ? .5 : 2.4) : 1) + rand(0, 90); m.objectives.forEach((o, j) => { if (!w.obj[j].dead) k -= Math.max(0, 140 - Math.hypot(o.x - q.x, o.z - q.z)) * .4; }); if (k < bs) { bs = k; best = q; } });
    s.goalT = w.t + 25; s.path = null; s.goal = best ? { i: best.i, x: best.x + Math.sin(m.items.find(q => q.k === 'station' && q.i === best.i).ry) * (best.reach - .6), z: best.z + Math.cos(m.items.find(q => q.k === 'station' && q.i === best.i).ry) * (best.reach - .6) } : { x: e.p.x + rand(-40, 40), z: e.p.z + rand(-40, 40) };
  }
  walk(e, s, g, dt) {
    if (!s.path || w0(s.pathT, this.w.t)) { s.path = this.route(e.p, g); s.pathT = this.w.t + 6; s.pi = 0; } while (s.pi < s.path.length - 1 && Math.hypot(s.path[s.pi][0] - e.p.x, s.path[s.pi][1] - e.p.z) < 2.2) s.pi++;
    const q = s.path[s.pi] || [g.x, g.z], dx = q[0] - e.p.x, dz = q[1] - e.p.z, d = Math.hypot(dx, dz); if (d < .5) { s.stuck = 0; return; } const y = Math.atan2(-dx, -dz); e.yaw += wrapPi(y - e.yaw) * damp(8, dt); const c = e.ctl; c.mz = -1; c.sprint = d > 4 || s.path.length - s.pi > 2;
    if (w0(s.posT || 0, this.w.t)) { const moved = s.pos ? Math.hypot(e.p.x - s.pos.x, e.p.z - s.pos.z) : 9; s.pos = e.p.clone(); s.posT = this.w.t + .5; s.stuck = moved < .7 ? s.stuck + .5 : 0; } if (s.stuck > .5) { c.jump = true; c.mx = s.side; if (s.stuck > 1.6) { s.stuck = 0; s.side *= -1; s.path = null; c.mz = 1; } }
  }
  /* find a way around buildings on a 4 meter grid */
  route(p, g) {
    const m = this.w.map, C = 4, N = 210, H = N * C / 2; if (!this.nav) { const a = this.nav = new Uint8Array(N * N), y = m.h(0, 0); for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = (i + .5) * C - H, z = (j + .5) * C - H; if (m.sea && m.h(x, z) < y - 1) { a[j * N + i] = 1; continue; } m.col.near(x - 1.4, z - 1.4, x + 1.4, z + 1.4, c => { if (!c.man || c.bot > y + 1.7 || c.top < y + .5) return; const ox = x - c.x, oz = z - c.z, d = c.t === 0 ? Math.hypot(Math.max(0, Math.abs(ox * c.cs - oz * c.sn) - c.hx), Math.max(0, Math.abs(ox * c.sn + oz * c.cs) - c.hz)) : Math.hypot(ox, oz) - c.r; if (d < 1.25) a[j * N + i] = 1; }); } }
    const cell = (x, z) => [clamp((x + H) / C | 0, 0, N - 1), clamp((z + H) / C | 0, 0, N - 1)], [sx, sz] = cell(p.x, p.z), [gx, gz] = cell(g.x, g.z), A = this.nav, cost = new Float32Array(N * N).fill(1e9), from = new Int32Array(N * N).fill(-1), open = [[0, sz * N + sx]], goal = gz * N + gx; cost[sz * N + sx] = 0; let n = 0;
    while (open.length && n++ < 9000) { let b = 0; for (let i = 1; i < open.length; i++) if (open[i][0] < open[b][0]) b = i; const k = open[b][1]; open[b] = open[open.length - 1]; open.pop(); if (k === goal) break; const i = k % N, j = k / N | 0; for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) { const a = i + dx, d = j + dz; if (a < 0 || d < 0 || a >= N || d >= N) continue; const q = d * N + a; if (A[q] && q !== goal && Math.hypot(a - gx, d - gz) > 1.6) continue; if (dx && dz && (A[j * N + a] || A[d * N + i])) continue; const v = cost[k] + (dx && dz ? 1.414 : 1); if (v < cost[q]) { cost[q] = v; from[q] = k; open.push([v + Math.hypot(a - gx, d - gz), q]); } } }
    const out = [[g.x, g.z]]; let k = from[goal]; while (k >= 0 && from[k] >= 0) { out.push([(k % N + .5) * C - H, ((k / N | 0) + .5) * C - H]); k = from[k]; } return out.reverse();
  }
}
const w0 = (t, now) => now > t;
