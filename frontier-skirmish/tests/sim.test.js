/* node frontier-skirmish/tests/sim.test.js   Same orders in, same battle out. Also joining late, bad orders, refilling, takeovers and speed. */
const S = require('../src/sim.js'), D = require('../src/data.js'), assert = require('assert');
const opt = (n, seed, brain, land = 0, map = 0, men = []) => ({ seed, land, map: map || S.mapFor(n), people: Math.floor(1600 / n), players: [...Array(n)].map((_, i) => ({ nation: (i + seed) % 4, mix: i % 3, team: i, brain, men: men[i] || 0 })) });
let spent = 0, steps = 0, worst = 0;
for (const [n, seed, land, map, men] of [[8, 1776], [2, 7], [4, 31], [2, 12, 1, 0, [10, 200]], [4, 77, 2], [8, 9, 3, 5632, Array(8).fill(400)], [3, 5, 2, 7168, [2900, 10, 290]], [5, 21, 3]]) {
  const o = opt(n, seed, 2, land, map, men), a = S.create(o), b = S.create(JSON.parse(JSON.stringify(o))); let c = null; a.quiet(true);
  while (a.tick < 3000 && !(a.winner && c)) {
    const t = a.tick, list = []; if (t === 50) list.push([255, S.BRAIN, [0], 0]); if (t === 900) list.push([255, S.BRAIN, [0], 3]);   // a person takes over army 0, then leaves again
    if (t > 50 && t < 900 && Math.random() < 0.15) { const f = Math.floor(Math.random() * a.base[1]), r = v => Math.floor(Math.random() * v); list.push([[0, S.MOVE, [f, r(a.base[1])], r(a.size), r(a.size), r(256)], [0, S.CHARGE, [f], -1], [0, S.ATTACK, [f], r(a.F)], [0, S.SHAPE, [f], r(3)], [0, S.STANCE, [f], r(3)], [0, S.REFILL, [...Array(a.base[1]).keys()]], [0, S.HALT, [f]]][r(7)]); }
    const q = performance.now(); a.step(list); const d = performance.now() - q; spent += d; steps++; if (t > 300) worst = Math.max(worst, d); b.step(JSON.parse(JSON.stringify(list))); if (c) c.step(list);
    if (t % 10 === 0) { assert.strictEqual(a.hash(), b.hash(), 'copies differ at step ' + t); if (c) assert.strictEqual(a.hash(), c.hash(), 'the late joiner differs at step ' + t); }
    if (t === 700) { const s = a.save(); c = S.create(o); assert.ok(c.load(s)); assert.strictEqual(c.hash(), a.hash()); }
  }
  for (const bad of [null, [], [0, 1, 'x'], [0, 1, [0], NaN, 5], [0, 1, [9], 1.5, 2], [1, 2, [0], 3], [0, 2, [0], 999], [0, 4, [0], 77], [0, 1, [0, -1, 1e9], 1e12, -1e12], [0, 9, [0], 1], [255, 9, [99], 1], [0, 6, [0], 9], [0, 7, 5]]) a.step([bad]);
  assert.ok([...a.x, ...a.y].every(v => Number.isInteger(v) && v >= 0 && v < a.W)); assert.ok(!a.load('nonsense!') && !a.load('AAAA'));
  for (let i = 0; i < a.N; i++) if (a.hp[i] > 0) { assert.ok(!a.coast || a.deep(a.x[i], a.y[i]) <= 0, 'a man in the sea'); for (const [u, v, r] of a.peaks) { const p = a.x[i] / 64 - u, q = a.y[i] / 64 - v; assert.ok(p * p + q * q > (r - 1) * (r - 1), 'a man inside a mountain'); } }
  if (men) men.forEach((k, i) => assert.strictEqual(D.heads(D.army(o.players[i].nation, o.players[i].mix, o.people, k)), k));
  console.log(`${n} armies, ${a.N} men, ${D.LANDS[a.land]}${a.wet ? ' with a river' : ''}, ${a.size} wide: matched to step ${a.tick}, winner ${a.winner}, kills ${[...a.kills]}`);
}
for (const n of D.NATIONS) for (let m = 0; m < 3; m++) { assert.ok(D.army(n.id, m, 200, 0).length >= 6); for (let k = D.LEAST; k <= D.MOST; k++) assert.strictEqual(D.heads(D.army(n.id, m, 200, k)), k); }
console.log(`all good. ${(spent / steps).toFixed(2)} ms a step, worst ${worst.toFixed(1)} ms`);
