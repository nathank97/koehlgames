/* The running game on one computer: everyone in it, everything they fire, and what the host says happened.
 * "Owned" means this computer moves it (your own player, plus the computer players when you host). Everyone else is drawn from
 * what arrives online. Works with no graphics at all, which is how the tests play whole matches. */
import { V3, Q4, DEG, clamp, lerp, damp, wrapPi, rand, fwd, dirYP, yawOf, pitchOf, leadPoint } from './util.js';
import { PLANES, WEAPONS, FLIGHT, STATIONS, SOLDIER, NATIONS, NET, LOADOUT, loadOf, planeFor, OBJECTIVES, TURRET, PADS, QUAD } from './config.js';
import { stepPlane, planeTouch, stepSoldier, newPlane, newSoldier, canLand, touchDown } from './flight.js';
import { Bullets, Shells, solve } from './ballistics.js';
import { wreckObjective } from './map.js';

const _a = new V3(), _b = new V3(), _f = new V3(), _q = new Q4();
export const FIRE = 1, BOOST = 2, STALL = 4, GROUND = 8, AIM = 16, SPRINT = 32, RELOAD = 64, HOT = 128;

export function makeEnt(o) {
  return { kind: '', alive: false, hp: 0, max: 1, p: new V3(0, 500, 0), q: new Q4(), v: new V3(), w: new V3(), pp: new V3(), pq: new Q4(), ctl: { aim: new V3(0, 0, -1), at: new V3(), roll: 0, yaw: 0, thr: 0, boost: false, fire: false, rocket: false, bomb: false, mx: 0, mz: 0, jump: false, crouch: false, sprint: false, aimDown: false, reload: false },
    sta: -1, quad: -1, qs: 0, qh: 0, ride: -1, tur: 0, gnd: false, gv: 0, gy: 0, gp: 0, yaw: 0, pitch: 0, thr: 1, boost: 1, heat: 0, hot: false, mag: 0, reload: 0, rk: 0, bm: 0, left: 0, k: 0, d: 0, a: 0, streak: 0, best: 0, dmg: 0, obj: 0, shots: 0, hits: 0, downN: 0, crashN: 0, bombN: 0, bombHitN: 0, from: null, crouch: 0, step: 0, cs: { a: 0, e: 0, r: 0 }, gunT: 0, side: 0, buf: [], hist: [], flags: 0, back: 0, prot: 0, ld: 0, hook: false, out: false, gone: false, type: 'fighter', ...o };
}
const NOFX = () => {};
export class World {
  constructor(map, cfg, o = {}) {
    this.map = map; this.cfg = cfg; this.t = 0; this.ents = []; this.bullets = new Bullets(this); this.shells = new Shells(this); this.fx = o.fx || NOFX; this.claim = o.claim || NOFX; this.isHost = !!o.host; this.me = -1; this.match = null; this.bots = null; this.pid = 1; this.batch = new Map(); this.batchT = 0;
    const hs = cfg.tough || 1; this.obj = map.objectives.map(q => ({ hp: Math.round(q.hp * hs), max: Math.round(q.hp * hs), dead: false })); this.sta = map.stations.map(q => ({ hp: q.hp, max: q.hp, occ: -1, back: 0, yaw: q.yaw0, pitch: .35, heat: 0, hot: false, mag: WEAPONS[q.weapon].mag || 0, reload: 0 })); map.objectives.forEach((_, i) => wreckObjective(map, i, false));
    this.quads = map.quads.map(q => ({ p: new V3(q.x, q.y, q.z), yaw: q.yaw, by: -1, t: 0 })); this.pads = map.pads.map(() => ({ back: 0 }));
    this.over = null; this.score = [0, 0]; this.limit = cfg.minutes * 60;
  }
  get player() { return this.ents[this.me]; }
  owns(e) { return e.id === this.me || this.isHost && e.bot; }
  friends(a, b) { return !!a && !!b && a !== b && a.team === b.team && !this.cfg.ff; }
  foes(a, b) { return a && b && a !== b && a.team !== b.team; }
  /* who is on a heavy bomber's gun (0 top, 1 belly), and which heavy bombers have room for a gunner */
  gunnerOf(r, i) { return this.ents.find(g => g && g.alive && g.kind === 'gunner' && g.ride === r.id && g.tur === i); }
  roomOn(r) { return r && r.alive && r.kind === 'plane' && r.P.turrets ? [0, 1].find(i => !this.gunnerOf(r, i)) ?? -1 : -1; }
  heavyFor(e) { return this.ents.filter(r => r && r !== e && r.team === e.team && this.roomOn(r) >= 0).sort((a, b) => (b.human ? 1 : 0) - (a.human ? 1 : 0))[0] || null; }
  weaponOf(e) { return e.kind === 'gunner' ? 'turret' : e.kind === 'plane' ? (e.P.type === 'bomber' ? 'mg4' : 'mg8') : e.sta >= 0 ? this.map.stations[e.sta].weapon : NATIONS[e.nation].gun; }

  step(dt) {
    this.t += dt; const m = this.map;
    for (const e of this.ents) {
      if (!e || !e.alive || e.kind === 'gunner') continue;
      if (this.owns(e)) {
        if (e.bot && this.bots) this.bots.think(e, dt);
        if (e.kind === 'plane') { stepPlane(e, dt, m); this.planeGuns(e, dt); let hit = planeTouch(e, m); if (hit === 'ground' && e.team === 1 && this.cfg.mode === 'base' && canLand(e, m)) { touchDown(e, m); hit = ''; this.fx('land', { e }); } if (hit === 'tree') { if (e.tree !== e.lastTree) { e.lastTree = e.tree; this.claim(e, { c: 'tree' }); this.fx('tree', { p: e.p, i: e.tree }); } } else if (hit && !e.crashed) { e.crashed = true; this.claim(e, { c: 'crash', w: hit, p: arr(e.touch || e.p) }); } }
        else { if (e.sta >= 0) this.manGun(e, dt); stepSoldier(e, dt, m); if (e.sta < 0) { if (e.quad < 0) this.handGun(e, dt); else e.firing = false; } }
        this.setFlags(e);
      } else { this.follow(e, dt); this.showFire(e, dt); }
    }
    /* gunners ride along, so they move after every plane has */
    for (const e of this.ents) if (e && e.alive) { if (e.kind === 'gunner') { if (this.owns(e)) { if (e.bot && this.bots) this.bots.think(e, dt); this.aboard(e); this.manTurret(e, dt); this.setFlags(e); } else { this.follow(e, dt); this.aboard(e); this.showFire(e, dt); } } else if (e.kind === 'plane' && e.P.turrets) this.crew(e, dt); else if (e.quad >= 0) { const q = this.quads[e.quad]; if (!this.owns(e)) { const s = Math.hypot(e.v.x, e.v.z); if (s > 1) { let y = Math.atan2(-e.v.x, -e.v.z); if (Math.abs(wrapPi(y - e.qh)) > 1.7) y = wrapPi(y + Math.PI); e.qh = wrapPi(e.qh + wrapPi(y - e.qh) * damp(12, dt)); } e.qs = s; } q.p.copy(e.p); q.yaw = e.qh; q.sp = e.qs; } }
    this.bullets.step(dt); this.shells.step(dt);
    for (const s of this.sta) if (s.occ < 0) { s.heat = Math.max(0, s.heat - dt / 3); }
    if ((this.batchT += dt) >= NET.hits) { this.batchT = 0; this.flush(); }
    if (this.match) this.match.step(dt);
  }
  setFlags(e) { const c = e.ctl; e.flags = (e.firing ? FIRE : 0) | (e.boosting ? BOOST : 0) | (e.stalled ? STALL : 0) | ((e.kind === 'plane' ? e.gnd : e.ground) ? GROUND : 0) | (c.aimDown ? AIM : 0) | (e.sprinting ? SPRINT : 0) | (e.reload > 0 ? RELOAD : 0) | (e.hot ? HOT : 0); }

  /* ------------------------------ guns ------------------------------ */
  heatUp(o, W, firing, dt) { if (firing && !o.hot) { o.heat += dt / W.heat; if (o.heat >= 1) { o.heat = 1; o.hot = true; } } else { o.heat = Math.max(0, o.heat - dt / W.cool); if (o.hot && o.heat < .3) o.hot = false; } }
  planeGuns(e, dt) {
    const c = e.ctl, wk = this.weaponOf(e), W = WEAPONS[wk]; e.firing = c.fire && !e.hot && !this.over; this.heatUp(e, W, e.firing, dt);
    if (e.firing) { if (e.prot > 0) e.prot = 0; this.wingFire(e, wk, W, dt, true); } else e.gunT = Math.min(0, e.gunT + dt);
    e.rkT = Math.max(0, (e.rkT || 0) - dt); e.bmT = Math.max(0, (e.bmT || 0) - dt); if (this.over) return;
    if (c.rocket && e.rkT <= 0 && e.rk > 0) { e.rkT = WEAPONS.rocket.gap; e.rk--; e.side ^= 1; const s = FLIGHT.scale * e.P.size, i = (e.rk >> 1) % 3; _a.set((e.side ? 1 : -1) * (2.9 + i * .45) * s, -.55 * s, -.6 * s).applyQuaternion(e.q).add(e.p); this.aimFrom(e, _a, 420, _f); this.launch(e, 'rocket', _a, _b.copy(_f).multiplyScalar(WEAPONS.rocket.speed).add(e.v)); }
    if ((c.bomb || e.ld && c.rocket) && e.bmT <= 0 && e.bm > 0) { const k = e.ld ? 'torp' : 'bomb'; e.bmT = WEAPONS[k].gap; e.bm--; const s = FLIGHT.scale * e.P.size; _a.set((e.bm & 1 ? .35 : -.35) * s, -1.15 * s, .2 * s).applyQuaternion(e.q).add(e.p); this.launch(e, k, _a, e.v); }
  }
  /* guns sit in the wings and all point at one spot ahead of the nose */
  aimFrom(e, p, dist, out) { return out.set(0, 0, -1).applyQuaternion(e.q).multiplyScalar(dist).add(e.p).sub(p).normalize(); }
  wingFire(e, wk, W, dt, live) {
    e.gunT += dt; const s = FLIGHT.scale * e.P.size, hv = e.P.heavy, per = wk === 'mg8' ? 4 : 2, every = 2 / W.rate; let guard = 0;
    while (e.gunT > 0 && guard++ < 4) {
      e.gunT -= every; const i = e.gunI = ((e.gunI || 0) + 1) % per;
      for (const sd of [-1, 1]) { _a.set(sd * (hv ? .16 + i * .12 : e.P.type === 'bomber' ? 3.4 + i * .4 : 1.95 + i * .33) * s, (hv ? .02 : -.12) * s, (hv ? -4.25 : -1.25) * s).applyQuaternion(e.q).add(e.p); this.aimFrom(e, _a, W.converge, _f); _f.x += rand(-1, 1) * W.spread; _f.y += rand(-1, 1) * W.spread; _f.z += rand(-1, 1) * W.spread; _b.copy(_f).multiplyScalar(W.speed).add(e.v); this.bullets.add(e, wk, _a, _b, live, true); this.fx('muzzle', { p: _a, v: e.v, d: _f, s: 1 }); if (live) e.shots++; }
      this.fx('shot', { e, wk });
    }
  }
  handGun(e, dt) {
    const c = e.ctl, wk = this.weaponOf(e), W = WEAPONS[wk]; e.kick = Math.max(0, e.kick - dt * 5); e.gunT = Math.min(0, e.gunT + dt);
    if (e.reload > 0) { e.reload -= dt; if (e.reload <= 0) { e.mag = W.mag; e.reload = 0; } e.firing = false; return; }
    if ((c.reload || e.mag <= 0) && e.mag < W.mag) { e.reload = W.reload; c.reload = false; e.firing = false; this.fx('reload', { e }); return; }
    e.firing = c.fire && !this.over && !(e.sprinting && Math.hypot(e.v.x, e.v.z) > 6); if (!e.firing) return;
    while (e.gunT >= 0) { e.gunT -= 1 / W.rate; if (e.mag <= 0) break; e.mag--; this.muzzleAt(e, _a); _f.copy(c.at).sub(_a).normalize(); const sp = (c.aimDown ? W.aim : W.spread) * (e.crouch > .5 ? .7 : 1) * (1 + e.kick); _f.x += rand(-1, 1) * sp; _f.y += rand(-1, 1) * sp; _f.z += rand(-1, 1) * sp; this.bullets.add(e, wk, _a, _b.copy(_f).multiplyScalar(W.speed), true, e.mag % 3 === 0); e.kick = Math.min(1.2, e.kick + .12); e.shots++; this.fx('muzzle', { p: _a, v: e.v, d: _f, s: .45 }); this.fx('shot', { e, wk }); }
  }
  muzzleAt(e, o) { const h = lerp(1.42, 1.0, e.crouch); o.set(.17, 0, -.72).applyAxisAngle(_b.set(1, 0, 0), e.pitch).applyAxisAngle(_b.set(0, 1, 0), e.yaw); o.x += e.p.x; o.y += e.p.y + h; o.z += e.p.z; return o; }
  /* where a big gun's barrel ends */
  gunTip(i, yaw, pitch, o, side = 0) { const s = this.map.stations[i], H = s.type === 'heavy' ? 2.35 : 1.75, L = s.type === 'heavy' ? 5.4 : s.type === 'bofors' ? 3.4 : s.type === 'medium' ? 2.6 : 1.9; dirYP(yaw, pitch, o).multiplyScalar(L); o.x += s.x + Math.cos(yaw) * side; o.y += s.y + H; o.z += s.z - Math.sin(yaw) * side; return o; }
  manGun(e, dt) {
    const S = this.map.stations[e.sta], st = this.sta[e.sta], W = WEAPONS[S.weapon], c = e.ctl, max = S.slew * DEG * dt, ty = yawOf(c.aim), tp = clamp(pitchOf(c.aim), S.minEl * DEG, S.maxEl * DEG);
    e.gy = st.yaw = wrapPi(st.yaw + clamp(wrapPi(ty - st.yaw), -max, max)); e.gp = st.pitch = clamp(st.pitch + clamp(tp - st.pitch, -max, max), S.minEl * DEG, S.maxEl * DEG); e.yaw = e.gy; e.pitch = e.gp;
    if (st.reload > 0) { st.reload -= dt; if (st.reload <= 0) { st.reload = 0; st.mag = W.mag || 1; if (e.id === this.me) this.fx('ready', { e }); } }
    if (c.reload && W.mag && st.mag < W.mag && !st.reload) { st.reload = W.reload; this.fx('reload', { e }); } c.reload = false;
    if (S.weapon === 'flak') this.setFuse(e, S, st); const can = !this.over && !st.hot && !st.reload; e.firing = c.fire && can; if (W.heat) this.heatUp(st, W, e.firing, dt); e.heat = st.heat; e.hot = st.hot; e.gunT = Math.min(0, e.gunT + dt);
    if (!e.firing) return;
    if (S.weapon === 'flak') { st.reload = W.gap; st.mag = 0; this.gunTip(e.sta, st.yaw, st.pitch, _a); dirYP(st.yaw, st.pitch, _f); this.launch(e, 'flak', _a, _b.copy(_f).multiplyScalar(W.speed), st.fy); e.shots++; return; }
    while (e.gunT >= 0) { e.gunT -= 1 / W.rate; if (W.mag) { if (st.mag <= 0) { st.reload = W.reload; this.fx('reload', { e }); break; } st.mag--; } this.stationShot(e, S, st, W, true); }
  }
  stationShot(e, S, st, W, live) { e.side ^= 1; this.gunTip(e.sta, st.yaw, st.pitch, _a, (e.side ? 1 : -1) * (S.type === 'light' ? .3 : S.type === 'bofors' ? .34 : .22)); const big = S.type === 'medium' ? 1 : S.type === 'bofors' ? 1.5 : 0; dirYP(st.yaw, st.pitch, _f); _f.x += rand(-1, 1) * W.spread; _f.y += rand(-1, 1) * W.spread; _f.z += rand(-1, 1) * W.spread; const b = this.bullets.add(e, S.weapon, _a, _b.copy(_f).multiplyScalar(W.speed), live, big || e.side); if (b) b.size = big ? 1.4 + big * .6 : 1.2; if (live) e.shots++; this.fx('muzzle', { p: _a, v: e.v, d: _f, s: big ? 1 + big * .5 : 1 }); this.fx('shot', { e, wk: S.weapon }); }
  /* the 88's crew reads the height of the plane you are aiming at and sets the shell to burst there */
  setFuse(e, S, st) {
    const W = WEAPONS.flak; st.fy = null; st.low = false; let ba = W.cone * DEG; this.gunTip(e.sta, st.yaw, st.pitch, _a); const dir = dirYP(st.yaw, st.pitch, _f), at = new V3();
    for (const t of this.ents) if (t && t.alive && t.kind === 'plane' && this.foes(t, e)) { const T = solve(_a, t.p, t.v, W, at), y = t.p.y + t.v.y * T; if (at.distanceTo(_a) > W.range) continue; const a = Math.min(dir.angleTo(_b.copy(at).sub(_a).normalize()), dir.angleTo(_b.copy(t.p).sub(_a).normalize())); if (a < ba) { ba = a; st.low = y < this.map.h(at.x, at.z) + W.arm; st.fy = st.low ? null : y; } }
  }
  launch(e, k, p, v, fy) { const i = e.id * 100000 + (this.pid++ % 100000), s = this.shells.add({ k, by: e, p, v, i, mine: true, fy }); this.claim(e, { c: 'fire', k, i, p: arr(p), v: arr(v), y: fy == null ? undefined : Math.round(fy) }); this.fx('launch', { k, e, p, s }); if (e.prot > 0) e.prot = 0; }

  /* ------------------------------ the guns on a heavy bomber ------------------------------ */
  aboard(e) { const r = this.ents[e.ride]; if (!r) return; e.p.copy(r.p); e.pp.copy(r.pp); e.v.copy(r.v); e.q.copy(r.q); }
  turretAt(r, i, o) { const t = r.P.turrets[i]; return o.set(t.at[0], t.at[1], t.at[2]).multiplyScalar(FLIGHT.scale).applyQuaternion(r.q).add(r.p); }
  tv(r) { return r.tvs || (r.tvs = [{ yaw: 0, pitch: .1, t: 0, on: 0 }, { yaw: 0, pitch: -.1, t: 0, on: 0 }]); }
  /* one shot out of both barrels in turn. dir is in plane space, `yaw` and `pitch` measured from the nose */
  turretShot(by, r, i, wk, W, live) {
    const t = this.tv(r)[i], sd = (by.side ^= 1) ? 1 : -1; dirYP(t.yaw, t.pitch, _f); _a.set(-_f.z * .16 * sd, 0, _f.x * .16 * sd).addScaledVector(_f, 1.5).multiplyScalar(FLIGHT.scale).applyQuaternion(r.q); this.turretAt(r, i, _b); _a.add(_b); _f.applyQuaternion(r.q);
    _f.x += rand(-1, 1) * W.spread; _f.y += rand(-1, 1) * W.spread; _f.z += rand(-1, 1) * W.spread; this.bullets.add(by, wk, _a, _b.copy(_f).multiplyScalar(W.speed).add(r.v), live, wk === 'turret' || sd > 0); this.fx('muzzle', { p: _a, v: r.v, d: _f, s: 1 }); this.fx('shot', { e: by, wk }); if (live && wk === 'turret') by.shots++;
  }
  manTurret(e, dt) {
    const r = this.ents[e.ride], c = e.ctl, W = WEAPONS.turret; if (!r || !r.P || !r.P.turrets) return; const L = r.P.turrets[e.tur], t = this.tv(r)[e.tur], max = TURRET.slew * DEG * dt; _a.copy(c.aim).applyQuaternion(_q.copy(r.q).invert()); const wp = pitchOf(_a), tp = clamp(wp, L.min * DEG, L.max * DEG); e.blind = Math.abs(wp - tp) > 5 * DEG;
    t.yaw = wrapPi(t.yaw + clamp(wrapPi(yawOf(_a) - t.yaw), -max, max)); t.pitch = clamp(t.pitch + clamp(tp - t.pitch, -max, max), L.min * DEG, L.max * DEG); t.on = this.t; e.yaw = t.yaw; e.pitch = t.pitch;
    e.firing = c.fire && !e.hot && !this.over; this.heatUp(e, W, e.firing, dt); e.gunT = Math.min(0, e.gunT + dt); if (!e.firing) return; while (e.gunT >= 0) { e.gunT -= 1 / W.rate; this.turretShot(e, r, e.tur, 'turret', W, true); }
  }
  /* with nobody on a gun the bomber's own crew does its best, which is not great. The host's copy counts, everyone else just sees it */
  crew(r, dt) {
    const W = WEAPONS.crew; for (let i = 0; i < 2; i++) {
      const t = this.tv(r)[i], L = r.P.turrets[i]; if (this.t - t.on < .5 && this.gunnerOf(r, i)) continue; if (this.over) continue; let best = null, bd = W.see; for (const o of this.ents) if (o && o.alive && o.kind === 'plane' && !o.gnd && this.foes(o, r) && !(o.prot > 0)) { const d = o.p.distanceTo(r.p); if (d < bd) { _a.copy(o.p).sub(r.p).normalize().applyQuaternion(_q.copy(r.q).invert()); const p = pitchOf(_a) / DEG; if (p > L.min && p < L.max && (i ? p < 2 : p >= 0)) { bd = d; best = o; } } }
      if (!best) { t.c = 0; continue; } this.turretAt(r, i, _b); const o = _b.clone(); leadPoint(o, r.v, best.p, best.v, W.speed, _a); _a.sub(o).normalize().applyQuaternion(_q.copy(r.q).invert()); const m = 70 * DEG * dt, dy = wrapPi(yawOf(_a) - t.yaw), dp = clamp(pitchOf(_a), L.min * DEG, L.max * DEG) - t.pitch; t.yaw = wrapPi(t.yaw + clamp(dy, -m, m)); t.pitch += clamp(dp, -m, m);
      t.c = (t.c || 0) + dt; if (Math.hypot(dy, dp) > .12 || t.c % (W.on + W.off) > W.on) { t.g = 0; continue; } t.g = (t.g || 0) + dt; while (t.g > 0) { t.g -= 1 / W.rate; this.turretShot(r, r, i, 'crew', W, this.isHost); }
    }
  }

  /* other people's guns: same tracers, no damage */
  showFire(e, dt) {
    const f = e.flags & FIRE; e.firing = !!f; if (!f) { e.gunT = Math.min(0, e.gunT + dt); return; }
    if (e.kind === 'plane') { const wk = this.weaponOf(e); this.wingFire(e, wk, WEAPONS[wk], dt, false); return; }
    const wk = this.weaponOf(e), W = WEAPONS[wk]; if (wk === 'flak') return; e.gunT += dt; let g = 0; while (e.gunT > 0 && g++ < 3) { e.gunT -= 1 / W.rate; if (e.kind === 'gunner') { const r = this.ents[e.ride]; if (r && r.alive && r.P.turrets) this.turretShot(e, r, e.tur, 'turret', W, false); } else if (e.sta >= 0) this.stationShot(e, this.map.stations[e.sta], this.sta[e.sta], W, false); else { this.muzzleAt(e, _a); dirYP(e.yaw, e.pitch, _f); _f.x += rand(-.01, .01); _f.y += rand(-.01, .01); this.bullets.add(e, wk, _a, _b.copy(_f).multiplyScalar(W.speed), false, Math.random() < .35); this.fx('muzzle', { p: _a, v: e.v, d: _f, s: .45 }); this.fx('shot', { e, wk }); } }
  }
  /* glide everyone else between the positions that arrived, a tenth of a second behind */
  follow(e, dt) {
    const B = e.buf; e.pp.copy(e.p); e.pq.copy(e.q); if (!B.length) { if (e.kind === 'plane') e.p.addScaledVector(e.v, dt); return; }
    const t = this.t - NET.delay; while (B.length > 2 && B[1].t <= t) B.shift(); const a = B[0], b = B[1];
    if (b && t >= a.t && t <= b.t) { const h = b.t - a.t || .001, k = clamp((t - a.t) / h, 0, 1), k2 = k * k, k3 = k2 * k, f1 = 2 * k3 - 3 * k2 + 1, f2 = k3 - 2 * k2 + k, f3 = -2 * k3 + 3 * k2, f4 = k3 - k2;
      for (const x of ['x', 'y', 'z']) e.p[x] = f1 * a.p[x] + f2 * h * a.v[x] + f3 * b.p[x] + f4 * h * b.v[x]; e.v.lerpVectors(a.v, b.v, k); if (e.kind === 'plane') { e.q.slerpQuaternions(a.q, b.q, k); e.w.lerpVectors(a.w, b.w, k); } else { e.yaw = a.yaw + wrapPi(b.yaw - a.yaw) * k; e.pitch = lerp(a.pitch, b.pitch, k); } e.flags = k < .5 ? a.f : b.f; e.thr = a.thr; }
    else { const l = b && t > b.t ? b : a, d = clamp(t - l.t, -.1, .35); e.p.copy(l.p).addScaledVector(l.v, d); e.v.copy(l.v); e.flags = l.f; if (e.kind === 'plane') { const w = l.w.length(); e.q.copy(l.q); if (w > .01 && d > 0) e.q.multiply(_q.setFromAxisAngle(_a.copy(l.w).divideScalar(w), w * d)); e.w.copy(l.w); } else { e.yaw = l.yaw; e.pitch = l.pitch; } if (t - l.t > 1.2) e.flags &= ~FIRE; }
    if (e.kind === 'gunner') { const r = this.ents[e.ride]; if (r && r.P && r.P.turrets) { const T = this.tv(r)[e.tur]; T.yaw = e.yaw; T.pitch = e.pitch; T.on = this.t; } return; }
    /* late or missing messages make small jumps, so ease into the right place instead of snapping */
    if (e.eased === e.lf) { _a.copy(e.pp).addScaledVector(e.v, dt); _b.copy(e.p).sub(_a); const off = _b.length(); if (off < 45 && off > .02) e.p.copy(_a).addScaledVector(_b, .22); } e.eased = e.lf;
    e.boosting = !!(e.flags & BOOST); e.stalled = !!(e.flags & STALL); if (e.kind === 'plane') { e.gnd = !!(e.flags & GROUND); const P = e.P; e.cs.a = lerp(e.cs.a, clamp(-e.w.z / (P.roll * DEG), -1, 1), .2); e.cs.e = lerp(e.cs.e, clamp(e.w.x / (P.turn * DEG), -1, 1), .2); e.cs.r = lerp(e.cs.r, clamp(-e.w.y / (P.yaw * DEG), -1, 1), .2); }
    else { e.ground = !!(e.flags & GROUND); e.crouch += ((e.cr || 0) - e.crouch) * damp(12, dt); if (e.ground) e.step += Math.hypot(e.v.x, e.v.z) * dt; e.reload = e.flags & RELOAD ? 1 : 0; if (e.sta >= 0) { const st = this.sta[e.sta], s = this.map.stations[e.sta]; st.yaw = e.gy = e.yaw; st.pitch = e.gp = e.pitch; e.p.set(s.x + Math.sin(e.gy) * s.seat, s.y + .1, s.z + Math.cos(e.gy) * s.seat); } }
  }

  /* ------------------------------ telling the host ------------------------------ */
  /* near: a shell that went off beside it instead of hitting it, as a share of the full blast */
  claimHit(by, kind, idx, wk, dist, crit, p, near) {
    if (!by) return; const W = WEAPONS[wk], k = by.id + '|' + kind + '|' + idx + '|' + wk; let b = this.batch.get(k); if (!b) this.batch.set(k, b = { by, kind, idx, wk, n: 0, c: 0, d: 0, h: 0, m: 0, p: new V3() }); b.m++; if (near) b.h += near; else b.n++; if (crit) b.c++; b.d += dist; b.p.copy(p); by.hits++;
    if (by.id === this.me && !(kind === 1 && !W.vsObj) && !(kind === 2 && !W.vsSta)) this.fx('hit', { kind, idx, crit, p });
  }
  flush() { if (!this.batch.size) return; const by = new Map(); for (const b of this.batch.values()) { let l = by.get(b.by); if (!l) by.set(b.by, l = []); l.push([b.kind, b.idx, b.wk, b.n, b.c, Math.round(b.d / b.m), Math.round(b.h * 100) / 100]); } this.batch.clear(); by.forEach((l, e) => this.claim(e, { c: 'hit', l, s: e.shots })); }
  claimBoom(s, p, direct) { this.fx('boom', { k: s.k, i: s.i, p, by: s.by, on: s.on, air: s.k === 'flak' || !!direct }); this.claim(s.by, { c: 'imp', i: s.i, k: s.k, p: arr(p), d: direct ? direct.id : -1, t: this.t }); }

  /* ------------------------------ what the host says happened ------------------------------ */
  apply(v) {
    const e = v.id !== undefined ? this.ents[v.id] : null;
    switch (v.e) {
      case 'spawn': {
        if (!e) return; e.nation = v.n; e.type = v.y; e.max = e.hp = v.hp; e.alive = true; e.left = v.left; e.prot = v.prot; e.crashed = false; e.buf.length = 0; e.hist.length = 0; e.flags = 0; e.firing = false; e.sta = -1; e.ride = -1; if (e.quad >= 0 && this.quads[e.quad].by === e.id) this.quads[e.quad].by = -1; e.quad = -1; e.gnd = false; e.back = 0; e.tree = e.lastTree = -1; e.lf = v.lf || 0; e.raw = null; e.ai = null;
        _a.fromArray(v.p); if (v.k === 'p') { newPlane(e, planeFor(v.n, v.y), _a, v.yaw); e.rk = v.rk; e.bm = v.bm; e.ld = v.ld | 0; e.hook = false; e.tvs = null; if (v.g) { e.gnd = true; e.gv = 0; e.thr = 0; e.v.set(0, 0, 0); e.p.y = this.map.h(e.p.x, e.p.z) + PADS.gear; e.pp.copy(e.p); } } else if (v.k === 'g') { e.kind = 'gunner'; e.plane = ''; e.ride = v.r; e.tur = v.t; e.heat = 0; e.hot = false; e.yaw = 0; e.pitch = 0; e.gunT = 0; const r = this.ents[v.r]; if (r) { this.aboard(e); fwd(r.q, e.ctl.aim); } } else { newSoldier(e, _a, v.yaw); e.cr = 0; e.mag = WEAPONS[NATIONS[e.nation].gun].mag; } this.fx('spawn', { e }); break;
      }
      case 'fire': { const o = this.ents[v.id]; if (this.owns(o)) return; this.shells.add({ k: v.k, by: o, p: _a.fromArray(v.p), v: _b.fromArray(v.v), i: v.i, mine: false, fy: v.y }); if (v.k === 'flak' && o.sta >= 0) this.sta[o.sta].kick = 1; this.fx('launch', { k: v.k, e: o, p: _a.fromArray(v.p) }); break; }
      case 'boom': { const L = this.shells.list, i = L.findIndex(s => s.i === v.i); if (i >= 0) { this.fx('gone', L[i]); L.splice(i, 1); } const o = this.ents[v.id]; if (!o || !this.owns(o)) this.fx('boom', { k: v.k, p: new V3().fromArray(v.p), by: o, air: v.a }); break; }
      case 'dmg': for (const [kind, idx, hp, by, amt, crit, wk] of v.l) { if (kind === 0) { const q = this.ents[idx]; if (q && q.alive) { q.hp = hp; q.hurtT = this.t; } } else if (kind === 1) this.obj[idx].hp = hp; else this.sta[idx].hp = hp; this.fx('dmg', { kind, idx, hp, by: this.ents[by], amt, crit, wk }); } break;
      case 'die': { if (!e || !e.alive && v.n === e.dn) return; e.dn = v.n; e.alive = false; e.hp = 0; e.firing = false; e.back = v.back; e.left = v.left; e.out = v.out; e.deadT = this.t; e.dieBy = v.by; if (e.sta >= 0) { this.sta[e.sta].occ = -1; e.sta = -1; } if (e.quad >= 0) { this.quads[e.quad].by = -1; e.quad = -1; } this.scores(v.sc); this.fx('die', { e, v, by: this.ents[v.by] }); break; }
      case 'obj': { const o = this.obj[v.i]; if (o.dead) return; o.dead = true; o.hp = 0; wreckObjective(this.map, v.i); this.fx('objdown', { i: v.i, by: this.ents[v.by], quiet: v.q }); break; }
      case 'st': {
        const s = this.sta[v.i], was = s.occ, dead = s.back > 0; s.hp = v.hp; s.back = v.b; s.occ = v.o; if (was >= 0 && was !== v.o && this.ents[was]) { const q = this.ents[was]; if (q.sta === v.i) { q.sta = -1; const S = this.map.stations[v.i]; q.p.set(S.x + Math.sin(s.yaw) * 2.7, S.y, S.z + Math.cos(s.yaw) * 2.7); q.v.set(0, 0, 0); q.buf.length = 0; } }
        if (v.o >= 0 && this.ents[v.o]) { const q = this.ents[v.o]; if (q.sta !== v.i) { q.sta = v.i; q.gy = s.yaw; q.gp = s.pitch; q.gunT = 0; q.reload = 0; dirYP(s.yaw, s.pitch, q.ctl.aim); this.fx('mount', { e: q }); } }
        if (v.b && !dead) { s.heat = 0; s.hot = false; s.reload = 0; this.fx('stadown', { i: v.i }); } else if (!v.b && dead) { s.mag = WEAPONS[this.map.stations[v.i].weapon].mag || 0; this.fx('staup', { i: v.i }); } break;
      }
      /* somebody got on or off a four-wheeler, or one went back to its spot */
      case 'qd': {
        const q = this.quads[v.i], was = this.ents[q.by]; if (was && was.id !== v.o && was.quad === v.i) { was.quad = -1; was.qs = 0; was.v.set(0, 0, 0); was.buf.length = 0; if (was.alive && was.kind === 'soldier') { const c = Math.cos(q.yaw), s = Math.sin(q.yaw); was.p.set(q.p.x - c * 1.25, q.p.y + .1, q.p.z + s * 1.25); was.pp.copy(was.p); } }
        q.by = v.o; q.t = this.t; if (v.p) { q.p.fromArray(v.p); q.yaw = v.w; } const e2 = this.ents[v.o]; if (e2) { e2.quad = v.i; e2.qs = 0; e2.qh = q.yaw; e2.yaw = q.yaw; e2.pitch = -.08; e2.p.copy(q.p); e2.pp.copy(q.p); e2.buf.length = 0; e2.firing = false; e2.reload = 0; this.fx('quad', { e: e2 }); } break;
      }
      case 'pad': this.pads[v.i].back = v.b; this.fx('pad', { i: v.i, on: !v.b }); break;
      case 'tur': if (e && e.kind === 'gunner') { e.tur = v.t; e.gunT = 0; this.fx('turret', { e }); } break;
      case 'sup': if (e) { e.rk = v.rk; e.bm = v.bm; e.ld = v.ld | 0; this.fx('supply', { e, air: v.a }); } break;
      case 'fix': if (e && e.id === this.me && e.alive) { e.p.fromArray(v.p); e.pp.copy(e.p); e.v.fromArray(v.v); } break;
      case 'who': Object.assign(e, v.o); this.fx('who', { e, say: v.say }); break;
      case 'over': this.over = v; this.scores(v.sc); this.fx('over', v); break;
      case 'full': this.applyFull(v); break;
    }
  }
  scores(l) { if (l) for (const [id, k, d, a, streak, best, dmg, obj, shots, hits, dn, cr, bn, bh] of l) { const e = this.ents[id]; if (e) { e.k = k; e.d = d; e.a = a; e.streak = streak; e.best = best; e.dmg = dmg; e.obj = obj; e.downN = dn || 0; e.crashN = cr || 0; e.bombN = bn || 0; e.bombHitN = bh || 0; if (!this.owns(e)) { e.shots = shots; e.hits = hits; } } } }
  /* the host sends the whole truth every second, so nothing can stay out of step */
  applyFull(v) {
    this.limit = v.lim; this.scores(v.sc); v.ob.forEach((hp, i) => { this.obj[i].hp = hp; if (hp <= 0 && !this.obj[i].dead) this.apply({ e: 'obj', i, by: -1, q: 1 }); });
    for (const [id, alive, hp, left, back, rk, bm, out, gone, sp] of v.en) { const e = this.ents[id]; if (!e) continue; e.left = left; e.out = !!out; e.gone = !!gone; e.back = back; if (alive && !e.alive && sp) this.apply(sp); else if (!alive && e.alive) { e.alive = false; e.sta = -1; } if (e.alive) { e.hp = hp; if (!this.owns(e)) { e.rk = rk; e.bm = bm; } } }
    v.st.forEach(([hp, occ, back], i) => { const s = this.sta[i]; s.hp = hp; if (s.occ !== occ || !!s.back !== !!back) this.apply({ e: 'st', i, hp, o: occ, b: back }); });
    if (v.qd) v.qd.forEach(([by, x, y, z, yaw], i) => { const q = this.quads[i]; if (q.by !== by) this.apply({ e: 'qd', i, o: by, p: [x, y, z], w: yaw }); else if (by < 0) { q.p.set(x, y, z); q.yaw = yaw; } }); if (v.pd) v.pd.forEach((b, i) => { if (this.pads[i].back !== b) this.apply({ e: 'pad', i, b }); });
  }
}
export const arr = v => [Math.round(v.x * 100) / 100, Math.round(v.y * 100) / 100, Math.round(v.z * 100) / 100];
