/* Checks every rule in the game without graphics. Run:  node wings-of-fury/tests/rules.mjs */
import { V3, Q4, fwd, upv, leadPoint } from '../src/util.js';
import { makeMap } from '../src/map.js';
import { World, makeEnt } from '../src/world.js';
import { Match } from '../src/match.js';
import { stepPlane, newPlane } from '../src/flight.js';
import { predictBomb } from '../src/ballistics.js';
import * as C from '../src/config.js';
const T = 1 / 60; let good = 0, bad = 0;
const ok = (n, v, note = '') => { v ? good++ : bad++; console.log((v ? '  ok   ' : '  FAIL ') + n + (note !== '' ? '  (' + note + ')' : '')); };
const maps = { base: makeMap('valley'), dogfight: makeMap('country') };
function game(mode, teams, o = {}) {
  const cfg = { mode, ffa: false, kills: 10, minutes: 15, planes: 5, ff: false, ...o }; let m;
  const w = new World(maps[mode], cfg, { host: true, claim: (e, c) => m.handle(e.id, c) });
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
  fresh(1500); let top = 0; for (t = 0; t < 7; t += T) { e.ctl.aim.set(0, -.85, -.5).normalize(); stepPlane(e, T); top = Math.max(top, e.v.length() * C.SHOW_KMH); } for (t = 0; t < 5; t += T) { e.ctl.aim.set(0, .1, -1).normalize(); stepPlane(e, T); } const out = fwd(e.q, f).y > 0;
  fresh(900); e.v.setLength(16); for (t = 0; t < 10; t += T) { e.ctl.aim.set(0, .2, -1).normalize(); stepPlane(e, T); } const flies = !e.stalled && e.v.length() * C.SHOW_KMH > P.stall;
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
    run(9, () => { leadPoint(c, new V3(), p.p, p.v, C.WEAPONS[S.weapon].speed, at); s.ctl.aim.copy(at.sub(c).normalize()); s.ctl.fire = true; if (p.alive) { p.ctl.aim.copy(dir).normalize(); p.prot = 0; } }); s.ctl.fire = false; kill.push(p.alive ? Math.round(hp0 - p.hp) : 'shot down'); w.claim(s, { c: 'sta', i: -1 }); if (s.sta >= 0) all = false; if (!p.alive) run(8.5); far();
  });
  ok('all eight guns can be manned and left', all); ok('two people never share a gun', dbl); ok('every gun can hit a plane', kill.every(k => k === 'shot down' || k > 0), kill.join(', '));
  { const S = w.map.stations[0]; s.p.set(S.x + 4, S.y, S.z); w.claim(s, { c: 'sta', i: 0 }); m.hurt(2, 0, 1e5, p.id, 'rocket', 0); const off = s.sta < 0 && w.sta[0].back > 0; run(44, far); const still = w.sta[0].back > 0; run(2, far); ok('a destroyed gun throws you off and is repaired in 45 seconds', off && still && !w.sta[0].back && w.sta[0].hp > 0); }
  { if (!s.alive) run(6, far); p.hp = p.max * .3; let t = 0; for (; t < 14 && p.alive; t += T) { place(p, new V3(s.p.x + 60, s.p.y + 45, s.p.z + 40), new V3(1, 0, 0), 70); s.ctl.at.copy(p.p); s.yaw = Math.atan2(-(p.p.x - s.p.x), -(p.p.z - s.p.z)); s.pitch = .5; s.ctl.fire = true; w.step(T); } s.ctl.fire = false; ok('a hand gun can finish off a damaged plane', !p.alive, t.toFixed(1) + ' s'); }
  { run(9); const n = p.left, z = w.map.supply[0]; p.rk = 0; p.hp = 400; place(p, new V3(z.x - 100, z.y, z.z), new V3(1, 0, 0)); run(1); ok('the supply ring refills rockets but does not repair', p.rk === 6 && Math.abs(p.hp - 400) < 1); m.handle(p.id, { c: 'crash', w: 'ground', p: [0, 40, 0] }); ok('a crash costs one plane', p.left === n - 1 && !p.alive); run(7.5); const early = p.alive; run(1); ok('pilots are back in the air after about 8 seconds', !early && p.alive); }
  { let n = 0; for (let i = 0; i < 12; i++) { m.kill(s, p.id, 'mg8'); run(5.2, far); if (s.alive) n++; } ok('defenders come back every time after 5 seconds', n === 12); }
  { run(3, far); m.handle(s.id, { c: 'hit', l: [[0, s2.id, 'thompson', 20, 0, 5, 0]], s: 0 }); ok('no friendly fire', s2.hp === s2.max); }
  { place(p, new V3(-5600, 700, 0), new V3(-1, 0, 0), 110); let mx = 0, back = 0; run(70, () => { const r = Math.hypot(p.p.x, p.p.z); mx = Math.max(mx, r); if (r > mx) mx = r; else if (r < mx - 400) back = 1; if (!back) p.ctl.aim.lerp(new V3(p.p.x / r, 0, p.p.z / r), .004).normalize(); }); ok('planes can fly past 6 km and are turned back gently', mx > 6200 && mx < 9500 && back && p.alive, 'reached ' + Math.round(mx) + ' m, then came home'); }
  { let stay = true; if (!p.alive) run(9); for (let i = 0; i < 4; i++) { m.hurt(1, i, 1e6, p.id, 'bomb', 1); run(.5, far); stay = stay && w.obj[i].dead && w.obj[i].hp === 0; } run(3, far); ok('targets are destroyed one by one and stay destroyed', stay && w.obj.slice(0, 4).every(o => o.dead) && !w.over); m.hurt(1, 4, 1e6, p.id, 'bomb', 1); run(.3, far); ok('attackers win when all five are gone', w.over && w.over.win === 0, w.over && w.over.why); }
}
{ const { w, m, run } = game('base', [0, 1], { planes: 3 }), p = w.ents[0]; for (let i = 0; i < 3; i++) { m.kill(p, 1, 'flak'); run(8.4); } run(6); ok('defenders win when the attackers run out of planes', w.over && w.over.win === 1 && p.out, w.over && w.over.why); }
{ const { w, run } = game('base', [0, 1], { minutes: .2 }); run(13); ok('defenders win when time runs out', w.over && w.over.win === 1, w.over && w.over.why); }
{ const { w, m, run } = game('base', [0, 1], { planes: 3, tough: 1 }), p = w.ents[0]; for (let i = 0; i < 4; i++) m.hurt(1, i, 1e6, 0, 'bomb', 1); p.left = 1; m.kill(p, 1, 'flak'); run(2); m.hurt(1, 4, 1e6, 0, 'bomb', 1); run(.2); ok('a last bomb still in the air counts after the last plane falls', w.over && w.over.win === 0); }

console.log('Dogfight');
{ const { w, m, run } = game('dogfight', [0, 1, 2, 3], { kills: 3, ffa: true }); for (let i = 0; i < 3; i++) { m.kill(w.ents[1], 0, 'mg8'); run(5.2, () => { for (const e of w.ents) if (e.alive) place(e, new V3(e.id * 900, 1400, 0), new V3(0, 0, -1)); }); } run(.2); ok('first to the kill limit wins', w.over && w.over.win === 0, w.over && w.over.why); }
{ const { w, run } = game('dogfight', [0, 1], { minutes: .15 }); run(10); ok('a tie at the bell is a tie', w.over && w.over.win === -1, w.over && w.over.why); }
{
  let close = 0, behind = 0, n = 0; const { w, m, run } = game('dogfight', [0, 1, 2, 3], { kills: 999, minutes: 60 });
  for (let i = 0; i < 60; i++) { const e = w.ents[i % 4]; if (!e.alive) { run(5.1); } m.kill(e, -1, 'x'); m.spawn(e); for (const o of w.ents) if (o !== e && o.alive) { n++; const d = o.p.distanceTo(e.p); if (d < 500) close++; if (d < 1000 && e.p.clone().sub(o.p).normalize().dot(o.v.clone().normalize()) < -.8) behind++; } run(1, () => { for (const o of w.ents) if (o.alive && o.p.y < 700) o.ctl.aim.y = .3; }); } ok('nobody appears close behind somebody else', close + behind <= n * .02, `${close} close and ${behind} behind, of ${n}`);
}
console.log(`\n${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0);
