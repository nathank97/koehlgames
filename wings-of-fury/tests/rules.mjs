/* Checks every rule in the game without graphics. Run:  node wings-of-fury/tests/rules.mjs */
import { V3, Q4, fwd, upv, leadPoint } from '../src/util.js';
import { makeMap } from '../src/map.js';
import { World, makeEnt } from '../src/world.js';
import { Match } from '../src/match.js';
import { stepPlane, newPlane, stepSoldier } from '../src/flight.js';
import { SHIP } from '../src/ship.js';
import { predictBomb, predictTorp, solve, dropAt, flightTime } from '../src/ballistics.js';
import { makeRoster, blankCfg } from '../src/net.js';
import * as C from '../src/config.js';
const T = 1 / 60; let good = 0, bad = 0;
const ok = (n, v, note = '') => { v ? good++ : bad++; console.log((v ? '  ok   ' : '  FAIL ') + n + (note !== '' ? '  (' + note + ')' : '')); };
const maps = { base: makeMap('valley'), dogfight: makeMap('country'), sea: makeMap('ship') };
function game(mode, teams, o = {}) {
  const cfg = { mode, ffa: false, kills: 10, minutes: 15, planes: 5, ff: false, ...o }; let m;
  const w = new World(maps[cfg.sea ? 'sea' : mode], cfg, { host: true, claim: (e, c) => m.handle(e.id, c) });
  w.ents = teams.map((t, id) => makeEnt({ id, name: 'P' + id, team: t, nation: ['us', 'su', 'de'][id % 3], type: 'fighter', bot: true, diff: 'normal', ...(o.each || {}) }));
  m = new Match(w); w.bots = { think: () => { } }; m.start();
  return { w, m, run: (s, f) => { const n = Math.round(s / T); for (let i = 0; i < n; i++) { if (f) f(i * T); w.step(T); } } };
}
const place = (e, p, d, v = 90) => {
  const dir = d.clone().normalize(); e.p.copy(p); e.pp.copy(p); e.q.setFromAxisAngle(new V3(0, 1, 0), Math.atan2(-dir.x, -dir.z)); if (Math.abs(dir.y) > .001) e.q.multiply(new Q4().setFromAxisAngle(new V3(1, 0, 0), Math.asin(dir.y)));
  e.v.copy(dir).multiplyScalar(v); e.w.set(0, 0, 0); e.ctl.aim.copy(dir); e.prot = 0;
};

console.log('Flying');
for (const k of Object.keys(C.PLANES)) {
  const e = makeEnt({ id: 0 }), f = new V3(), u = new V3(), P = C.PLANES[k], fresh = y => newPlane(e, k, new V3(0, y, 0), 0); e.hp = e.max = P.hp;
  fresh(900); let t = 0, inv = false, loop = 0; while (t < 20 && !loop) { fwd(e.q, f); upv(e.q, u); e.ctl.aim.copy(f).multiplyScalar(.5).addScaledVector(u, .86).normalize(); stepPlane(e, T); t += T; if (u.y < -.9) inv = true; if (inv && f.z < -.95 && u.y > .8) loop = t; }
  fresh(900); let turned = 0; e.ctl.roll = 1; for (t = 0; t < 8; t += T) { fwd(e.q, e.ctl.aim); stepPlane(e, T); turned += Math.abs(e.w.z) * T; } e.ctl.roll = 0;
  fresh(900); let turn = 99; for (t = 0; t < 14; t += T) { e.ctl.aim.set(1, 0, 0); stepPlane(e, T); if (fwd(e.q, f).x > .99) { turn = t; break; } }
  fresh(1500); let top = 0; for (t = 0; t < 7; t += T) { e.ctl.aim.set(0, -.85, -.5).normalize(); stepPlane(e, T); top = Math.max(top, e.v.length() * C.SHOW_KMH); } for (t = 0; t < (P.heavy ? 11 : 5); t += T) { e.ctl.aim.set(0, .1, -1).normalize(); stepPlane(e, T); } const out = fwd(e.q, f).y > 0;
  fresh(900); e.v.setLength(16); for (t = 0; t < 10; t += T) { e.ctl.aim.set(0, .2, -1).normalize(); stepPlane(e, T); } const flies = !e.stalled && e.v.length() * C.SHOW_KMH > P.stall;
  if (P.heavy) { ok(P.name + ' turns, dives and recovers from a stall, and is slow', turn > 4.5 && turn < 9 && out && flies && P.top < 400, `quarter turn ${turn.toFixed(1)} s, dive ${top.toFixed(0)} km/h`); continue; }
  ok(P.name + ' loops, rolls, dives, turns and recovers from a stall', loop && turned > 6.2 && turn < 6 && out && flies, `loop ${loop.toFixed(1)} s, quarter turn ${turn.toFixed(1)} s, dive ${top.toFixed(0)} km/h`);
}

console.log('Weapons');
{
  const { w, m, run } = game('dogfight', [0, 1], { minutes: 60, kills: 999 }), [a, b] = w.ents, away = () => { place(a, new V3(0, 1500, 900), new V3(0, 0, 1)); if (b.alive) place(b, new V3(0, 1500, -2500), new V3(0, 0, 1)); };
  const L = new Set(), add = w.bullets.add.bind(w.bullets); w.bullets.add = (e, wk, p, v, l, t) => { if (e === a) { const q = p.clone().sub(e.p).applyQuaternion(e.q.clone().invert()); L.add(Math.round(q.x * 10) / 10); } return add(e, wk, p, v, l, t); };
  let hot = 0; run(12, t => { away(); a.ctl.fire = !a.hot; if (a.hot && !hot) hot = t; }); a.ctl.fire = false; w.bullets.add = add;
  ok('eight guns, four in each wing', L.size === 8 && [...L].filter(x => x < 0).length === 4, [...L].sort((x, y) => x - y).join(' ')); ok('guns overheat after 6 to 8 seconds', hot > 5.9 && hot < 8.1, hot.toFixed(1) + ' s');
  for (const [type, lo, hi] of [['fighter', 2.4, 5.2], ['bomber', 7, 25]]) {
    b.pickY = type; m.kill(b, -1, 'x'); run(5.3, away); a.heat = 0; a.hot = false; let t0 = 0;
    for (let i = 0; i < 60 * 40 && b.alive; i++) { place(b, new V3(0, 1200, -220), new V3(0, 0, -1), 80); place(a, new V3(Math.sin(i * .11) * 1.2, 1200 + Math.cos(i * .07) * 1.1, 0), new V3(Math.sin(i * .05) * .012, Math.cos(i * .083) * .009, -1), 80); a.ctl.fire = !a.hot; w.step(T); t0 += T; } a.ctl.fire = false; ok(`steady, accurate fire brings down a ${type} in a fair time`, t0 > lo && t0 < hi, t0.toFixed(1) + ' s'); run(6, away);
  }
  b.pickY = 'fighter'; m.kill(b, -1, 'x'); run(6, away); a.rk = 6; place(a, new V3(0, 1200, 0), new V3(0, 0, -1)); place(b, new V3(0, 1199, -170), new V3(0, 0, -1)); const h0 = b.hp; a.ctl.rocket = true; w.planeGuns(a, T); a.ctl.rocket = false; const left = a.rk; run(1.6, () => { a.ctl.aim.set(0, 0, -1); b.ctl.aim.set(0, 0, -1); }); ok('a rocket hurts another plane', b.hp < h0 || !b.alive, Math.round(h0 - b.hp) + ' damage');
  run(26, away); ok('rockets are used up, then come back in a dogfight', left === 5 && a.rk === 6);
}

console.log('Bombs');
{
  let worst = 0, n = 0;
  for (const nation of ['us', 'su', 'de']) {
    const { w } = game('base', [0, 1], { minutes: 60, each: { type: 'bomber', nation } }), e = w.ents[0];
    for (let i = 0; i < 14; i++) {
      const a = Math.random() * 6.28, d = new V3(Math.sin(a), (Math.random() - .7) * .3, Math.cos(a)); place(e, new V3((Math.random() - .5) * 3000, 180 + Math.random() * 500, (Math.random() - .5) * 2600), d, 60 + Math.random() * 40); e.p.y = Math.max(e.p.y, w.map.h(e.p.x, e.p.z) + 120); e.bm = 2; e.bmT = 0; let hit = null; const cb = w.claimBoom; w.claimBoom = (s, p) => { hit = p.clone(); };
      e.ctl.bomb = true; w.planeGuns(e, T); e.ctl.bomb = false; const s = w.shells.list[w.shells.list.length - 1], g = new V3(); predictBomb(s.p, s.v, w.map, g); for (let k = 0; k < 60 * 40 && !hit; k++) { place(e, new V3(0, 1500, 3000), new V3(0, 0, 1)); w.step(T); } w.claimBoom = cb; worst = Math.max(worst, hit ? hit.distanceTo(g) : 999); n++;
    }
  } ok('the bombsight ring is where the bomb lands', worst < 3, `${n} drops, worst miss ${worst.toFixed(2)} m`);
}

console.log('Base Defense');
{
  const { w, m, run } = game('base', [0, 1, 1], { minutes: 60, tough: 1 }), [p, s, s2] = w.ents, far = () => { if (p.alive) place(p, new V3(3000, 900, 3000), new V3(1, 0, 0)); }, kill = []; let all = true, dbl = true; far();
  w.map.stations.forEach((S, i) => {
    p.left = 9; s.p.set(S.x + S.reach - .5, S.y, S.z); s2.p.set(S.x - S.reach + .5, S.y, S.z); w.claim(s, { c: 'sta', i }); w.claim(s2, { c: 'sta', i }); if (s.sta !== i) all = false; if (s2.sta >= 0) dbl = false; if (!p.alive) run(8.5); p.hp = p.max; const c = new V3(S.x, S.y + 1.8, S.z), dir = new V3(1, 0, .2), hp0 = p.hp, at = new V3(); place(p, new V3(S.x - 260, S.y + 190, S.z + 160), dir, 80);
    let fell = false; run(S.type === 'heavy' ? 14 : 9, () => { if (!p.alive) fell = true; solve(c, p.p, p.v, C.WEAPONS[S.weapon], at); s.ctl.aim.copy(at.sub(c).normalize()); const g = w.sta[i], b = new V3(-Math.sin(g.yaw) * Math.cos(g.pitch), Math.sin(g.pitch), -Math.cos(g.yaw) * Math.cos(g.pitch)); s.ctl.fire = b.angleTo(s.ctl.aim) < .05; if (p.alive) { p.ctl.aim.copy(dir).normalize(); p.prot = 0; } }); s.ctl.fire = false; kill.push(p.alive && !fell ? Math.round(hp0 - p.hp) : 'shot down'); w.claim(s, { c: 'sta', i: -1 }); if (s.sta >= 0) all = false; if (!p.alive) run(8.5); far();
  });
  ok('all seventeen guns can be manned and left', all && w.map.stations.length === 17); ok('six of them are 88s', w.map.stations.filter(q => q.type === 'heavy').length === 6); ok('two people never share a gun', dbl); ok('every gun can hit a plane', kill.every(k => k === 'shot down' || k > 0), kill.join(', '));
  { const S = w.map.stations[0]; s.p.set(S.x + 4, S.y, S.z); w.claim(s, { c: 'sta', i: 0 }); m.hurt(2, 0, 1e5, p.id, 'rocket', 0); const off = s.sta < 0 && w.sta[0].back > 0; run(44, far); const still = w.sta[0].back > 0; run(2, far); ok('a destroyed gun throws you off and is repaired in 45 seconds', off && still && !w.sta[0].back && w.sta[0].hp > 0); }
  { if (!s.alive) run(6, far); p.hp = p.max * .3; let t = 0; for (; t < 14 && p.alive; t += T) { place(p, new V3(s.p.x + 60, s.p.y + 45, s.p.z + 40), new V3(1, 0, 0), 70); s.ctl.at.copy(p.p); s.yaw = Math.atan2(-(p.p.x - s.p.x), -(p.p.z - s.p.z)); s.pitch = .5; s.ctl.fire = true; w.step(T); } s.ctl.fire = false; ok('a hand gun can finish off a damaged plane', !p.alive, t.toFixed(1) + ' s'); }
  { run(9); const n = p.left, z = w.map.supply[0]; p.rk = 0; p.hp = 400; place(p, new V3(z.x - 100, z.y, z.z), new V3(1, 0, 0)); run(1); ok('the supply ring refills rockets but does not repair', p.rk === 6 && Math.abs(p.hp - 400) < 1); m.handle(p.id, { c: 'crash', w: 'ground', p: [0, 40, 0] }); ok('a crash costs one plane', p.left === n - 1 && !p.alive); run(7.5); const early = p.alive; run(1); ok('pilots are back in the air after about 8 seconds', !early && p.alive); }
  { let n = 0; for (let i = 0; i < 12; i++) { m.kill(s, p.id, 'mg8'); run(5.2, far); if (s.alive) n++; } ok('defenders come back every time after 5 seconds', n === 12); }
  { run(3, far); m.handle(s.id, { c: 'hit', l: [[0, s2.id, 'thompson', 20, 0, 5, 0]], s: 0 }); ok('no friendly fire', s2.hp === s2.max); }
  { place(p, new V3(-5600, 700, 0), new V3(-1, 0, 0), 110); let mx = 0, back = 0; run(70, () => { const r = Math.hypot(p.p.x, p.p.z); mx = Math.max(mx, r); if (r > mx) mx = r; else if (r < mx - 400) back = 1; if (!back) p.ctl.aim.lerp(new V3(p.p.x / r, 0, p.p.z / r), .004).normalize(); }); ok('planes can fly past 6 km and are turned back gently', mx > 6200 && mx < 9500 && back && p.alive, 'reached ' + Math.round(mx) + ' m, then came home'); }
  { let stay = true; if (!p.alive) run(9); for (let i = 0; i < 4; i++) { m.hurt(1, i, 1e6, p.id, 'bomb', 1); run(.5, far); stay = stay && w.obj[i].dead && w.obj[i].hp === 0; } run(3, far); ok('targets are destroyed one by one and stay destroyed', stay && w.obj.slice(0, 4).every(o => o.dead) && !w.over); m.hurt(1, 4, 1e6, p.id, 'bomb', 1); run(.3, far); ok('attackers win when all five are gone', w.over && w.over.win === 0, w.over && w.over.why); }
}
console.log('The 88');
{
  const { w, m, run } = game('base', [0, 1], { minutes: 60, each: { nation: 'us' } }), [p, s] = w.ents, i = w.map.stations.findIndex(q => q.type === 'heavy'), S = w.map.stations[i], c = new V3(S.x, S.y + 2.3, S.z), at = new V3(), W = C.WEAPONS.flak; p.pickY = 'heavy'; m.kill(p, -1, 'x'); run(8.4);
  const shoot = (from, dir, v, n, wide = 0, flat = 0) => { p.hp = p.max; s.p.set(S.x, S.y, S.z + 7); if (s.sta < 0) w.claim(s, { c: 'sta', i }); w.sta[i].reload = 0; s.flakT = -9; let burst = null, shots = 0; const cb = w.claimBoom.bind(w); w.claimBoom = (q, b, d) => { burst = [b.clone(), p.p.clone()]; cb(q, b, d); }; place(p, from, dir, v); const lim = p.hp; let t = 0, last = 0, h = 0; const gaps = [];
    for (; t < 60 && shots < n; t += T) { p.ctl.aim.copy(dir); p.prot = 0; if (!p.alive) break; p.v.copy(dir).multiplyScalar(v); solve(c, p.p, p.v, flat ? { ...W, g: 0 } : W, at); at.x += wide; s.ctl.aim.copy(at.sub(c).normalize()); const g = w.sta[i], b = new V3(-Math.sin(g.yaw) * Math.cos(g.pitch), Math.sin(g.pitch), -Math.cos(g.yaw) * Math.cos(g.pitch)); s.ctl.fire = b.angleTo(s.ctl.aim) < .01; const k = s.shots; w.step(T); if (s.shots > k) { shots++; if (last) gaps.push(t - last); last = t; } } s.ctl.fire = false; for (let q = 0; q < 6 && w.shells.list.length; q += T) { if (p.alive) { p.ctl.aim.copy(dir); p.v.copy(dir).multiplyScalar(v); } w.step(T); } w.claimBoom = cb; return { burst, dmg: lim - (p.alive ? p.hp : 0), gaps, down: !p.alive }; };
  const a = shoot(new V3(S.x - 3300, S.y + 1150, S.z + 300), new V3(1, 0, 0), 58, 1); ok('it reaches a Flying Fortress more than 3 km out', a.dmg > 900, Math.round(a.dmg) + ' damage from one shell'); ok('the shell bursts at the height of the plane', a.burst && Math.abs(a.burst[0].y - a.burst[1].y) < 25, a.burst && Math.round(Math.abs(a.burst[0].y - a.burst[1].y)) + ' m off');
  const b = shoot(new V3(S.x - 1500, S.y + 1000, S.z + 200), new V3(1, 0, 0), 58, 1, 45); ok('a shell aimed 45 m wide still bursts at the right height and hurts', b.dmg > 200 && Math.abs(b.burst[0].y - b.burst[1].y) < 25, Math.round(b.dmg) + ' damage');
  const fl = shoot(new V3(S.x - 3300, S.y + 1150, S.z + 300), new V3(1, 0, 0), 58, 1, 0, 1); ok('aimed straight, with no height added, the same shot misses', fl.dmg < a.dmg * .5, Math.round(fl.dmg) + ' damage'); 
  const d = shoot(new V3(S.x - 2600, S.y + 1000, S.z + 200), new V3(1, 0, 0), 58, 8); ok('it takes several hits to bring one down, six seconds apart', d.down && d.gaps.length >= 1 && d.gaps.every(g => g > 5.9), d.gaps.length + 1 + ' shells, ' + d.gaps.map(g => g.toFixed(1)).join(' ') + ' s'); if (!p.alive) run(8.4);
  const l = shoot(new V3(S.x - 500, S.y + 60, S.z + 60), new V3(1, 0, 0), 90, 1, 70); ok('it does not burst on a plane down low', l.dmg < 1);
}

console.log('Shots from the ground');
{
  const { w, m, run } = game('base', [0, 1], { minutes: 60, each: { type: 'bomber', nation: 'us' } }), [p, s] = w.ents, W = C.WEAPONS, at = new V3(), tip = new V3();
  const fire = (type, off, dir, v, secs, o = {}) => { const i = w.map.stations.findIndex(q => q.type === type), S = w.map.stations[i]; if (!p.alive) run(8.4); p.hp = p.max; if (s.sta >= 0) w.claim(s, { c: 'sta', i: -1 }); s.p.set(S.x + S.reach - .5, S.y, S.z); w.claim(s, { c: 'sta', i }); w.sta[i].heat = 0; w.sta[i].hot = false; w.sta[i].mag = W[S.weapon].mag || 0; place(p, new V3(S.x, S.y, S.z).add(off), dir, v); const d = dir.clone().normalize();
    for (let t = 0; t < secs && p.alive; t += T) { p.v.copy(d).multiplyScalar(v); p.ctl.aim.copy(d); p.prot = 0; const g = w.sta[i]; w.gunTip(i, g.yaw, g.pitch, tip); if (o.at) at.copy(tip).add(o.at); else solve(tip, p.p, p.v, o.flat ? { ...W[S.weapon], g: 0 } : W[S.weapon], at); s.ctl.aim.copy(at.sub(tip).normalize()); s.ctl.fire = t > 1 && !g.hot; w.step(T); } s.ctl.fire = false; run(2, () => { p.v.copy(d).multiplyScalar(v); p.ctl.aim.copy(d); }); return p.alive ? p.max - p.hp : p.max; }, Z = new V3(0, 0, 1);
  const far = fire('light', new V3(-1425, 465, 0), Z, 70, 8), flat = fire('light', new V3(-1425, 465, 0), Z, 70, 8, { flat: 1 }); ok('a machine gun can hit a bomber 1.5 km out, if you aim well above it', far > 80 && flat < far * .15, `${Math.round(far)} damage aiming above, ${Math.round(flat)} aiming straight`);
  ok('its bullets drop more the farther they go', dropAt(W.aaLight, flightTime(W.aaLight, 1000)) > 10 && dropAt(W.aaLight, flightTime(W.aaLight, 2000)) > 60, [500, 1000, 2000].map(d => Math.round(dropAt(W.aaLight, flightTime(W.aaLight, d))) + ' m at ' + d).join(', '));
  { const burst = [], fx = w.fx; w.fx = (k, d) => { if (k === 'airpuff' && d.far) burst.push(d.p.distanceTo(new V3(w.sta && w.map.stations[4].x, w.map.stations[4].y + 1.75, w.map.stations[4].z))); }; const c = fire('medium', new V3(-960, 240, -420), Z, 70, 12, { at: new V3(-960, 254, 0) }); w.fx = fx; ok('20 mm shells that miss all burst at 1,000 m', burst.length > 30 && burst.every(d => Math.abs(d - 1000) < 6), burst.length + ' bursts'); ok('flying through that wall of bursts hurts, but does not kill', c > 100 && c < 900, Math.round(c) + ' of ' + p.max); }
  ok('20 mm shells cannot reach a bomber above their range', fire('medium', new V3(-300, 1100, 0), new V3(1, 0, 0), 58, 8) < 1);
}

console.log('Choosing which planes attack');
{
  const each = air => { const { w, m, run } = game('base', [0, 0, 1], { minutes: 60, air }), got = new Set(); for (const n of ['us', 'su', 'de']) for (const y of ['fighter', 'bomber', 'heavy']) { const e = w.ents[0]; e.left = 9; m.handle(0, { c: 'pick', n, y }); m.kill(e, -1, 'x'); run(8.4); got.add(e.plane); } return got; };
  const a = each(['b17']), b = each(['p51', 'he177']), c = each(null); ok('only B-17s when the host picks the B-17', a.size === 1 && a.has('b17')); ok('two planes picked, only those two fly', b.size === 2 && b.has('p51') && b.has('he177')); ok('nothing picked, all nine fly', c.size === 9);
  const r = makeRoster({ ...blankCfg(), mode: 'base', size: 6, air: ['b17'] }, [{ name: 'A', team: 1, nation: 'us', type: 'fighter' }]); ok('computer attackers follow the list too', r.filter(q => q.team === 0).length === 3 && r.filter(q => q.team === 0).every(q => q.type === 'heavy' && q.nation === 'us'));
}

console.log('Six people');
{
  const S = (n, f) => Array.from({ length: n }, (_, i) => ({ name: 'P' + i, nation: 'us', type: 'fighter', team: f(i), pid: i })), R = (o, s) => makeRoster({ ...blankCfg(), ...o }, s), cnt = (r, t) => r.filter(q => q.team === t).length;
  ok('six people, every plane for itself', R({ ffa: true }, S(6, () => 0)).length === 6 && new Set(R({ ffa: true }, S(6, () => 0)).map(q => q.team)).size === 6); const a = R({ mode: 'base' }, S(6, i => i % 2)); ok('three against three on the base', cnt(a, 0) === 3 && cnt(a, 1) === 3 && a.every(q => q.human)); const b = R({ mode: 'base' }, S(5, i => i % 2)); ok('five people: the computer evens it out', cnt(b, 0) === 3 && cnt(b, 1) === 3 && b.filter(q => q.bot).length === 1); const c = R({ mode: 'base', fill: false }, S(6, i => i ? 1 : 0)); ok('one against five if that is what you want', cnt(c, 0) === 1 && cnt(c, 1) === 5);
  const { w, run } = game('base', [0, 0, 0, 1, 1, 1], { minutes: 60 }); const ids = new Set(w.ents.map(e => e.p.toArray().map(Math.round).join())); ok('six come in at six different spots', ids.size === 6 && w.ents.every(e => e.alive)); run(2); ok('and nobody bumps into anybody', w.ents.every(e => e.alive));
}

console.log('Four-wheelers');
{
  const { w, m, run } = game('base', [0, 1, 1], { minutes: 60 }), [p, s, s2] = w.ents, far = () => { if (p.alive) place(p, new V3(3000, 900, 3000), new V3(1, 0, 0)); }; far();
  let every = true; w.quads.forEach((q, i) => { s.p.set(q.p.x + 2, q.p.y, q.p.z); w.claim(s, { c: 'quad', i }); if (s.quad !== i || q.by !== s.id) every = false; s2.p.copy(s.p); w.claim(s2, { c: 'quad', i }); if (s2.quad >= 0) every = false; w.claim(s, { c: 'quad', i: -1 }); if (s.quad >= 0 || q.by >= 0) every = false; }); ok('every one can be ridden, one person each', every, w.quads.length + ' of them');
  const q = w.quads[6]; s.p.set(q.p.x, q.p.y, q.p.z + 2); w.claim(s, { c: 'quad', i: 6 }); s.qh = s.yaw = -Math.PI / 2; const x0 = s.p.x; s.ctl.mz = -1; run(6, far); const got = s.p.x - x0, fast = s.qs; ok('about twice as fast as running', got > 85 && fast > C.SOLDIER.sprint * 1.9, `${got.toFixed(0)} m in 6 s`); s.ctl.mx = 1; const y0 = s.qh; run(1, far); ok('it steers', Math.abs(s.qh - y0) > .6); s.ctl.mx = 0; s.ctl.mz = 1; run(1.2, far); ok('it brakes and backs up', s.qs < 0); s.ctl.mz = 0; run(1, far);
  { const S = w.map.stations[2]; s.p.set(S.x + 5.2, S.y, S.z); s.qs = 0; w.step(T); w.claim(s, { c: 'sta', i: 2 }); ok('hop straight from it onto a gun', s.sta === 2 && s.quad < 0 && q.by < 0 && Math.hypot(q.p.x - S.x, q.p.z - S.z) < 6); w.claim(s, { c: 'sta', i: -1 }); }
  { s.p.set(q.p.x + 1, q.p.y, q.p.z); w.claim(s, { c: 'quad', i: 6 }); s.ctl.mz = -1; s.qh = s.yaw = 0; s.p.set(-54, w.map.h(-54, -120), -120); s.pp.copy(s.p); run(3, far); ok('a building stops it', s.p.z > -146 && Math.abs(s.qs) < 12, 'stopped at z ' + s.p.z.toFixed(0)); s.ctl.mz = 0; m.kill(s, p.id, 'mg8'); ok('the seat is free again when the rider is shot', q.by < 0); }
  s2.p.set(300, w.map.h(300, 0), 0); run(50, far); ok('left alone, it goes back to its spot', Math.hypot(q.p.x - w.map.quads[6].x, q.p.z - w.map.quads[6].z) < 1);
}

console.log('Taking off from the base');
{
  const { w, m, run } = game('base', [0, 1], { minutes: 60 }), [p, s] = w.ents, far = () => { if (p.alive) place(p, new V3(3000, 900, 3000), new V3(1, 0, 0)); }; far(); let up = [], roll = [], fine = true;
  w.map.pads.forEach((P, i) => {
    s.p.set(P.x + 3.5, P.y, P.z); s.pickN = 'su'; w.claim(s, { c: 'pad', i }); if (s.kind !== 'plane' || s.plane !== P.plane || !s.gnd || !(w.pads[i].back > 0)) fine = false; let t = 0; const z0 = s.p.z; for (; t < 20 && s.gnd; t += T) { far(); s.ctl.thr = 1; s.ctl.aim.set(0, .12, 1).normalize(); w.step(T); } up.push(t); roll.push(s.p.z - z0); for (t = 0; t < 8; t += T) { far(); s.ctl.aim.set(0, .2, 1).normalize(); w.step(T); } if (!s.alive || s.gnd || s.p.y - w.map.h(s.p.x, s.p.z) < 60) fine = false; m.kill(s, -1, 'quit'); run(5.3, far); if (s.kind !== 'soldier' || !s.alive || s.nation !== 'su') fine = false;
  }); ok('all four parked fighters take off and climb away', fine, `rolls ${roll.map(r => r.toFixed(0)).join(', ')} m in ${up.map(t => t.toFixed(1)).join(', ')} s`); ok('bailing out costs the defenders no aircraft', p.left === 5 && !w.over);
  run(C.PADS.ready, far); ok('new ones are rolled out', w.pads.every(q => !q.back));
  { const P = w.map.pads[0]; s.p.set(P.x + 3.5, P.y, P.z); w.claim(s, { c: 'pad', i: 0 }); s.ctl.thr = 0; run(.5, far); w.claim(s, { c: 'out' }); ok('you can change your mind and climb out', s.kind === 'soldier' && !w.pads[0].back); }
  { const P = w.map.pads[1]; s.p.set(P.x + 3.5, P.y, P.z); w.claim(s, { c: 'pad', i: 1 }); s.gnd = false; place(s, new V3(-500, w.map.h(-500, 250) + 14, 250), new V3(1, -.06, 0), 55); let t = 0; for (; t < 30 && s.alive && !s.gnd; t += T) { far(); s.ctl.thr = -1; s.ctl.aim.set(1, -.045, 0).normalize(); w.step(T); } const down = s.alive && s.gnd; for (t = 0; t < 25 && s.gv > 3; t += T) { far(); s.ctl.thr = -1; s.ctl.aim.set(1, 0, 0); w.step(T); } w.claim(s, { c: 'out' }); ok('they can land on the runway and climb out', down && s.kind === 'soldier', `stopped at x ${s.p.x.toFixed(0)}`); }
  { const P = w.map.pads[2]; s.p.set(P.x + 3.5, P.y, P.z); w.claim(s, { c: 'pad', i: 2 }); s.gnd = false; place(s, new V3(0, w.map.h(0, 250) + 60, 250), new V3(.7, -.7, 0), 100); run(2, () => { far(); s.ctl.aim.set(.7, -.7, 0).normalize(); }); ok('diving into the runway is still a crash', !s.alive || s.kind === 'soldier'); }
  { const q = w.map.pads[3]; p.p.set(q.x, q.y + 1, q.z); w.claim(p, { c: 'pad', i: 3 }); ok('attackers cannot take them', !w.pads[3].back); }
}

console.log('Heavy bombers and gunners');
{
  const { w, m, run } = game('base', [0, 0, 1], { minutes: 60, each: { nation: 'us' } }), [p, g, s] = w.ents, fly = () => { if (p.alive) { p.ctl.aim.set(1, 0, 0); } }; const pick = (e, y) => m.handle(e.id, { c: 'pick', n: 'us', y });
  pick(p, 'heavy'); pick(g, 'gunner'); m.kill(p, -1, 'x'); m.kill(g, -1, 'x'); const gl = g.left; run(11); ok('a teammate can come back as a gunner on a Flying Fortress', p.plane === 'b17' && g.alive && g.kind === 'gunner' && g.ride === p.id, `the big one starts ${Math.round(p.p.y - w.map.h(p.p.x, p.p.z))} m up`); ok('gunning costs no aircraft', g.left === gl); ok('twenty-four bombs', p.bm === 24);
  const P = w.map.pads[0]; s.p.set(P.x + 3.5, P.y, P.z); w.claim(s, { c: 'pad', i: 0 }); s.gnd = false; const at = new V3(), c = new V3(); const duel = (off, tur, secs) => { if (g.tur !== tur) w.claim(g, { c: 'tur' }); s.hp = s.max; g.heat = 0; g.hot = false; let t = 0; for (; t < secs && s.alive; t += T) { place(p, new V3(-800 + 58 * t, 1200, 0), new V3(1, 0, 0), 58); place(s, p.p.clone().add(off), new V3(1, 0, 0), 58); w.turretAt(p, g.tur, c); leadPoint(c, p.v, s.p, s.v, C.WEAPONS.turret.speed, at); g.ctl.aim.copy(at.sub(c).normalize()); g.ctl.fire = !g.hot; w.step(T); } g.ctl.fire = false; return { t, down: !s.alive, hurt: s.max - s.hp }; };
  const a = duel(new V3(-260, 90, 40), 0, 12); ok('the top turret shoots down a fighter above and behind', a.down && a.t > 2, a.t.toFixed(1) + ' s'); ok('the kill goes to the gunner', g.k === 1); run(6, () => place(p, new V3(-800, 1200, 0), new V3(1, 0, 0), 58)); s.p.set(P.x + 100, P.y, P.z); { const Q = w.map.pads[1]; s.p.set(Q.x + 3.5, Q.y, Q.z); w.claim(s, { c: 'pad', i: 1 }); s.gnd = false; }
  const b = duel(new V3(-240, -110, -40), 1, 12); ok('the belly gun covers underneath', b.down, b.t.toFixed(1) + ' s'); run(6, () => place(p, new V3(-800, 1200, 0), new V3(1, 0, 0), 58)); { const Q = w.map.pads[2]; s.p.set(Q.x + 3.5, Q.y, Q.z); w.claim(s, { c: 'pad', i: 2 }); s.gnd = false; }
  m.kill(g, -1, 'quit'); pick(g, 'fighter'); const e0 = g.left; { s.hp = s.max; for (let t = 0; t < 12 && s.alive; t += T) { place(p, new V3(-800 + 58 * t, 1200, 0), new V3(1, 0, 0), 58); place(s, p.p.clone().add(new V3(-200, 70, 30)), new V3(1, 0, 0), 58); if (g.alive) place(g, new V3(3000, 900, 3000), new V3(1, 0, 0)); w.step(T); } ok('with nobody aboard the crew fires back, but weakly', s.alive && s.hp < s.max - 20 || !s.alive, s.alive ? Math.round(s.max - s.hp) + ' damage in 12 s' : 'shot down in under 12 s'); } ok('leaving the guns costs nothing', g.left === e0 && g.d === 1);
  pick(g, 'gunner'); g.left = 1; m.kill(g, -1, 'x'); const was = g.out; run(3, fly); ok('out of planes, you can still be a gunner', was && g.alive && g.kind === 'gunner'); m.kill(p, s.id, 'flak'); ok('the gunner goes down with the plane', !g.alive && g.out && g.d === 2); ok('and the match is not over while a teammate still has planes', !w.over);
}

{ const { w, m, run } = game('base', [0, 1], { planes: 3 }), p = w.ents[0]; for (let i = 0; i < 3; i++) { m.kill(p, 1, 'flak'); run(8.4); } run(6); ok('defenders win when the attackers run out of planes', w.over && w.over.win === 1 && p.out, w.over && w.over.why); }
{ const { w, run } = game('base', [0, 1], { minutes: .2 }); run(13); ok('defenders win when time runs out', w.over && w.over.win === 1, w.over && w.over.why); }
{ const { w, m, run } = game('base', [0, 1], { planes: 3, tough: 1 }), p = w.ents[0]; for (let i = 0; i < 4; i++) m.hurt(1, i, 1e6, 0, 'bomb', 1); p.left = 1; m.kill(p, 1, 'flak'); run(2); m.hurt(1, 4, 1e6, 0, 'bomb', 1); run(.2); ok('a last bomb still in the air counts after the last plane falls', w.over && w.over.win === 0); }

console.log('The carrier');
{
  const M = maps.sea, n = t => M.stations.filter(s => s.type === t).length; ok('guns on the edge: at least 4 twin guns, 4 of the 20 mm, 40 mm Bofors, and two 88s', n('light') >= 4 && n('medium') >= 4 && n('bofors') >= 2 && n('heavy') === 2, ['light', 'medium', 'bofors', 'heavy'].map(t => n(t) + ' ' + t).join(', '));
  ok('the 88s sit in the middle, one on each side', M.stations.filter(s => s.type === 'heavy').every(s => Math.abs(s.z) < 12 && Math.abs(s.x) > SHIP.w) && M.stations.filter(s => s.type === 'heavy').reduce((a, s) => a + s.x, 0) === 0); ok('every gun is outside the deck edge', M.stations.every(s => Math.abs(s.x) > SHIP.w && M.h(s.x, s.z) === SHIP.low)); ok('there are five targets', M.objectives.length === 5 && M.objectives.every((o, i) => o.letter === 'ABCDE'[i]));
  /* walk from the deck to every gun */
  const { w, m, run } = game('base', [0, 1], { sea: 1 }), s = w.ents[1]; let far = []; for (const g of M.stations) { if (s.sta >= 0) m.off?.(s); s.sta = -1; s.p.set(g.side * 21, SHIP.deck, g.z); s.v.set(0, 0, 0); s.ctl.mz = -1; s.ctl.mx = 0; s.ctl.sprint = false; const y = g.side < 0 ? Math.PI / 2 : -Math.PI / 2; for (let t = 0; t < 2.6; t += T) { s.yaw = y; s.ctl.aim.set(g.side, 0, 0); stepSoldier(s, T, M); } if (Math.hypot(s.p.x - g.x, s.p.z - g.z) > g.reach || s.p.y < SHIP.low - .2) far.push(g.type + g.z + ' ' + s.p.toArray().map(v => v.toFixed(1))); } ok('you can walk up to every gun', !far.length, far.join(' | '));
  let wet = 0; for (let i = 0; i < 90; i++) { const sd = i & 1 ? 1 : -1; s.p.set(sd * 24, SHIP.deck, -130 + i * 2.9); s.v.set(0, 0, 0); s.ctl.mz = -1; s.ctl.sprint = true; for (let t = 0; t < 3; t += T) { s.ctl.jump = Math.random() < .2; s.yaw = sd < 0 ? Math.PI / 2 : -Math.PI / 2; s.ctl.aim.set(sd, 0, 0); stepSoldier(s, T, M); } if (s.p.y < 15) wet++; } ok('rails keep you from running or hopping off the side', wet === 0, wet + ' of 90 went over'); s.ctl.mz = 0; s.ctl.jump = false;
  s.p.set(0, 3, -190); run(.2); ok('fall in the water and you are out', !s.alive); run(9); ok('then you are back on deck', s.alive && s.p.y > SHIP.low - .1);
}
{ /* torpedoes */
  const { w, m, run } = game('base', [0, 1], { sea: 1, each: { type: 'bomber', pickL: 'torp' } }), [p, s] = w.ents; ok('a bomber brings two torpedoes and no bombs', p.ld === 1 && p.bm === 2); s.p.set(8, SHIP.deck, 104);
  const M = maps.sea, drop = (x, y, z, v, dive = 0) => { place(p, new V3(x, y, z), new V3(-Math.sign(x) * Math.cos(dive), -Math.sin(dive), 0), v); p.ld = 1; p.bm = 1; p.bmT = 0; const hp = w.obj.map(o => o.hp), T0 = predictTorp(p.p, p.v, M, {}); p.ctl.bomb = true; w.step(T); p.ctl.bomb = false; const hold = () => { place(p, new V3(x * 3, 900, z), new V3(1, 0, 0), 60); }; run(34, hold); return { hit: w.obj.map((o, i) => hp[i] - o.hp), T0 }; };
  const a = drop(480, 40, 35, 62); ok('dropped low, it runs to the ship and hits the section you aimed at', a.hit[3] > 2500 && a.T0.hit === 3 && !a.T0.fast, a.hit.map(Math.round).join(' ')); const b = drop(-480, 40, -120, 62); ok('it works from the other side too', b.hit[0] > 2500, b.hit.map(Math.round).join(' ')); const c = drop(480, 160, 35, 62); ok('dropped too high, it breaks up', c.hit.every(v => v === 0) && c.T0.fast); const d = drop(1500, 40, 35, 62); ok('dropped too far out, it runs dry', d.hit.every(v => v === 0)); const f = drop(480, 40, 260, 62); ok('aimed wide, it misses', f.hit.every(v => v === 0) && f.T0.hit < 0); const isl = w.obj[2].hp; ok('torpedoes cannot reach the island', isl === w.obj[2].max);
  const z = M.supply[0]; p.bm = 0; p.pickL = 'torp'; place(p, new V3(z.x, z.y, z.z), new V3(0, 0, -1), 60); run(.3); ok('supply gives you torpedoes again', p.bm === 2 && p.ld === 1); w.claim(p, { c: 'pick', n: 'us', y: 'bomber', l: 'std' }); m.kill(p, -1, 'x'); run(8.4); ok('next plane can switch back to bombs', p.ld === 0 && p.bm === p.P.bombs);
}
{ /* bombs */ const { w, m } = game('base', [0, 1], { sea: 1 }), M = maps.sea; for (const i of [0, 1, 3, 4]) { const o = M.objectives[i], hp = w.obj[i].hp; m.blast(w.ents[0], 'bomb', new V3(-8, SHIP.deck, o.z), -1, 0); ok('a bomb on the deck hurts the ' + o.name, hp - w.obj[i].hp > 500, Math.round(hp - w.obj[i].hp)); } const hp = w.obj[2].hp; m.blast(w.ents[0], 'bomb', new V3(17, SHIP.deck + 9, -40), -1, 0); ok('a bomb on the island hurts the island', hp - w.obj[2].hp > 500); for (let i = 0; i < 5; i++) m.hurt(1, i, 1e6, 0, 'bomb', 1); for (let i = 0; i < 12; i++) w.step(T); ok('all five gone and the carrier is lost', w.over && w.over.win === 0, w.over && w.over.why); }
{ /* flying off the deck and coming home */
  const { w, m, run } = game('base', [0, 1], { sea: 1 }), s = w.ents[1], M = maps.sea; let up = 0; for (let i = 0; i < 4; i++) { const P = M.pads[i]; if (s.kind !== 'soldier') { m.kill(s, -1, 'x'); } run(9); s.p.set(P.x + 3.5, P.y, P.z); w.claim(s, { c: 'pad', i }); if (!s.gnd) continue; let t = 0, low = 99; for (; t < 26 && s.alive; t += T) { s.ctl.thr = 1; s.thr = 1; const x = s.gnd ? Math.max(-.7, Math.min(.7, -s.p.x / 26)) : 0; s.ctl.aim.set(x, s.gnd ? 0 : .16, -1).normalize(); w.step(T); if (!s.gnd) low = Math.min(low, s.p.y); } if (s.alive && !s.gnd && s.p.y > 60 && low > 6) up++; } ok('all four parked fighters can take off from the deck', up === 4, up + ' of 4');
  /* the slow way: roll off the bow without enough speed */ m.kill(s, -1, 'x'); run(60); const P = M.pads[0]; s.p.set(P.x + 3.5, P.y, P.z); w.claim(s, { c: 'pad', i: 0 }); s.p.set(0, SHIP.deck + 1.95, -90); s.q.identity(); s.gv = 14; run(5, () => { s.ctl.thr = 1; s.ctl.aim.set(0, .1, -1).normalize(); }); ok('rolling off the bow slowly, you can still save it', s.alive && !s.gnd, s.alive ? Math.round(s.p.y) + ' m up' : 'crashed');
  /* landing over the stern */ place(s, new V3(0, SHIP.deck + 14, 235), new V3(0, -.09, -1), 40); let z0 = 0; s.thr = .2; for (let t = 0; t < 16 && s.alive && s.kind === 'plane'; t += T) { const g = s.gnd; s.ctl.thr = -1; s.ctl.aim.set(0, s.gnd ? 0 : -.09, -1).normalize(); w.step(T); if (!g && s.gnd) z0 = s.p.z; } ok('land over the stern and the wires stop you', s.alive && z0 > 60 && s.p.z > -100 && (s.gnd || s.kind === 'soldier'), `down at ${Math.round(z0)}, stopped at ${Math.round(s.p.z)}`);
}
{ /* the 40 mm */ const { w, run } = game('base', [0, 1], { sea: 1 }), [p, s] = w.ents, M = maps.sea, i = M.stations.findIndex(q => q.type === 'bofors' && q.side > 0), g = M.stations[i]; s.p.set(g.x - 5, SHIP.deck, g.z); w.claim(s, { c: 'sta', i }); ok('you can take the 40 mm', s.sta === i); let t = 0; const st = w.sta[i], c = new V3(); p.hp = p.max; for (; t < 14 && p.alive; t += T) { place(p, new V3(1100 - 60 * t, 260, g.z + 40), new V3(-1, 0, 0), 60); w.gunTip(i, st.yaw, st.pitch, c); const L = new V3(); leadPoint(c, p.v, p.p, p.v, 860, L); leadPoint(c, new V3(), p.p, p.v, 800, L); L.y += 6; s.ctl.aim.copy(L).sub(c).normalize(); s.ctl.fire = t > 1.2; w.step(T); } ok('and it brings down a fighter', !p.alive, t.toFixed(1) + ' s'); }

console.log('Dogfight');
{ const { w, m, run } = game('dogfight', [0, 1, 2, 3], { kills: 3, ffa: true }); for (let i = 0; i < 3; i++) { m.kill(w.ents[1], 0, 'mg8'); run(5.2, () => { for (const e of w.ents) if (e.alive) place(e, new V3(e.id * 900, 1400, 0), new V3(0, 0, -1)); }); } run(.2); ok('first to the kill limit wins', w.over && w.over.win === 0, w.over && w.over.why); }
{ const { w, run } = game('dogfight', [0, 1], { minutes: .15 }); run(10); ok('a tie at the bell is a tie', w.over && w.over.win === -1, w.over && w.over.why); }
{
  let close = 0, behind = 0, n = 0; const { w, m, run } = game('dogfight', [0, 1, 2, 3], { kills: 999, minutes: 60 });
  for (let i = 0; i < 60; i++) { const e = w.ents[i % 4]; if (!e.alive) { run(5.1); } m.kill(e, -1, 'x'); m.spawn(e); for (const o of w.ents) if (o !== e && o.alive) { n++; const d = o.p.distanceTo(e.p); if (d < 500) close++; if (d < 1000 && e.p.clone().sub(o.p).normalize().dot(o.v.clone().normalize()) < -.8) behind++; } run(1, () => { for (const o of w.ents) if (o.alive && o.p.y < 700) o.ctl.aim.y = .3; }); } ok('nobody appears close behind somebody else', close + behind <= n * .02, `${close} close and ${behind} behind, of ${n}`);
}
console.log('Online');
{ /* a guest's shots show up on the host's own screen */
  const { w, m } = game('base', [0, 1], { sea: 1, each: { type: 'bomber', pickL: 'torp' } }), p = w.ents[0]; p.bot = false; p.human = true; const seen = []; w.fx = k => seen.push(k); m.handle(0, { c: 'fire', k: 'torp', i: 7, p: [500, 30, 30], v: [-60, 0, 0] }); ok('the host sees a guest drop a torpedo', w.shells.list.length === 1 && !w.shells.list[0].mine && seen.includes('launch')); const hp = w.obj[3].hp; m.handle(0, { c: 'imp', i: 7, k: 'torp', p: [19, -1.4, 30], d: -1, t: w.t }); ok('and sees and scores it when it hits', seen.includes('boom') && w.shells.list.length === 0 && w.obj[3].hp < hp);
  m.handle(0, { c: 'fire', k: 'torp', i: 8, p: [500, 30, 30], v: [-60, 0, 0] }); m.handle(0, { c: 'fire', k: 'torp', i: 9, p: [500, 30, 30], v: [-60, 0, 0] }); ok('nobody can drop more than they carry', w.shells.list.length === 1);
}
console.log('Counting for the stats page');
{
  const { w, m, run } = game('base', [0, 1], { planes: 5 }), [p, s] = w.ents; m.kill(p, 1, 'flak'); ok('a plane shot down counts for the shooter', s.downN === 1 && p.crashN === 0); run(8.4); m.kill(p, -1, 'crash'); ok('flying into the ground counts as a crash', p.crashN === 1 && s.downN === 1); run(8.4);
  m.kill(s, 0, 'mg8'); ok('a soldier is a kill but not a plane shot down', p.k === 1 && p.downN === 0);
  const o = w.map.objectives[0], c = o.cols[0], bh = p.bombHitN; m.blast(p, 'bomb', new V3(c.x, c.y, c.z), -1, 0); const one = p.bombHitN - bh; m.blast(p, 'bomb', new V3(c.x, c.y + 4000, c.z), -1, 0); ok('a bomb on a building counts once, a miss does not', one === 1 && p.bombHitN - bh === 1);
}
console.log(`\n${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0);
