/* node frontier-skirmish/tests/sim.test.js   Same orders in, same battle out. Also save and load, bad orders, and speed. */
const S = require('../src/sim.js'), B = require('../src/bots.js'), assert = require('assert');
const opt = { seed: 1776, armies: 8, per: 200, refill: true };
const a = S.create(opt), b = S.create(opt), bots = Array.from({ length: 8 }, (_, i) => B.create(a, i));
let c = null, low = 1e9, spent = 0, worst = 0; const STEPS = +process.argv[2] || 6000, book = [];
for (let t = 0; t < STEPS; t++) {
  const o = bots.flatMap(k => k()); book.push(o);
  const q = performance.now(); a.step(o); const d = performance.now() - q; spent += d; if (t > 200) worst = Math.max(worst, d);
  b.step(JSON.parse(JSON.stringify(o))); if (c) c.step(o);
  if (t % 10 === 0) { assert.strictEqual(a.hash(), b.hash(), 'copies differ at step ' + t); if (c) assert.strictEqual(a.hash(), c.hash(), 'the late joiner differs at step ' + t); }
  if (t === STEPS / 2) { const s = a.save(); c = S.create(opt); assert.ok(c.load(s)); assert.strictEqual(c.hash(), a.hash()); console.log('whole battle packed: ' + (s.length / 1024 | 0) + ' KB'); }
  if (t > 100) low = Math.min(low, a.alive());
}
for (const bad of [null, [], [0, 1, 'x'], [0, 1, [0], NaN, 5], [0, 1, [9], 1.5, 2], [1, 2, [0], 3], [0, 2, [0], 999], [0, 4, [0], 77], [0, 1, [0, -1, 1e9], 1e12, -1e12]]) a.step([bad]);
assert.ok([...a.x, ...a.y].every(v => Number.isInteger(v) && v >= 0 && v < a.W));
console.log(`${STEPS} steps, 1,600 men: ${(spent / STEPS).toFixed(2)} ms a step, worst ${worst.toFixed(1)} ms. Fewest standing ${low}. Killed: ${[...a.kills]}. Orders: ${book.flat().length}`);
