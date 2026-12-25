/* Plays whole matches with computer players only, no graphics, to check the rules and the balance.
 *   node wings-of-fury/tests/sim.mjs [matches] [easy|normal|hard]
 */
import { makeMap } from '../src/map.js';
import { World, makeEnt } from '../src/world.js';
import { Match } from '../src/match.js';
import { Bots } from '../src/ai.js';
import { targetScale } from '../src/config.js';
const TICK = 1 / 60;
export function play(cfg, roster, maps, log) {
  const map = maps[cfg.mode] || (maps[cfg.mode] = makeMap(cfg.mode === 'base' ? 'valley' : 'country'));
  if (cfg.mode === 'base') cfg = { ...cfg, tough: targetScale(roster.filter(r => r.team === 0).length, roster.filter(r => r.team === 1).length) };
  let m; const count = {}; const w = new World(map, cfg, { host: true, claim: (e, c) => m.handle(e.id, c), fx: (k, d) => { count[k] = (count[k] || 0) + 1; if (log && k === 'die') log(w.t, d); } });
  w.ents = roster.map((r, id) => makeEnt({ id, bot: true, diff: 'normal', ...r })); m = new Match(w); new Bots(w); m.start(); let peak = 0;
  while (!w.over && w.t < cfg.minutes * 60 + 5) { w.step(TICK); for (const e of w.ents) { if (!isFinite(e.p.x + e.p.y + e.v.x)) throw new Error('bad position ' + e.id); if (e.alive && e.kind === 'plane') peak = Math.max(peak, e.v.length()); } }
  return { w, m, count, peak };
}
if (process.argv[1].endsWith('sim.mjs')) {
  const n = +process.argv[2] || 4, diff = process.argv[3] || 'normal', maps = {}, N = ['us', 'su', 'de'];
  let t0 = Date.now();
  for (let i = 0; i < Math.min(n, 3); i++) { const r = play({ mode: 'dogfight', kills: 10, minutes: 10 }, [0, 1, 2, 3].map(k => ({ name: 'P' + k, team: k, nation: N[k % 3], type: 'fighter', diff })), maps); console.log('dogfight', (r.w.t / 60).toFixed(1) + ' min', r.w.over?.why, r.w.ents.map(e => `${e.plane || '-'} ${e.k}/${e.d}/${e.a}`).join('  '), 'top speed', r.peak.toFixed(0), 'acc', r.w.ents.map(e => (e.hits / Math.max(1, e.shots) * 100).toFixed(0) + '%').join(' '), JSON.stringify(r.count)); }
  for (const [a, d, pl] of [[1, 1, 5], [2, 2, 5], [1, 2, 10], [2, 1, 3]]) { let wins = 0, tm = 0, obj = 0; const st = {}; for (let i = 0; i < n; i++) { const ro = []; for (let k = 0; k < a; k++) ro.push({ name: 'A' + k, team: 0, nation: N[(k + i) % 3], type: 'bomber', diff }); for (let k = 0; k < d; k++) ro.push({ name: 'D' + k, team: 1, nation: N[(k + 1 + i) % 3], type: 'fighter', diff }); const r = play({ mode: 'base', planes: pl, minutes: 15 }, ro, maps); wins += r.w.over?.win === 0; tm += r.w.t / 60; obj += r.w.obj.filter(o => o.dead).length; for (const k in r.m.stats) st[k] = (st[k] || 0) + Math.round(r.m.stats[k] / n); if (i === 0) console.log('  e.g.', r.w.over?.why, r.w.obj.map(o => Math.round(o.hp)).join(' '), r.w.ents.map(e => `${e.name} ${e.k}/${e.d} left ${e.left} dmg ${Math.round(e.dmg)} obj ${Math.round(e.obj)}`).join(' | '), JSON.stringify(r.count)); }
    console.log(`base ${a} air v ${d} ground, ${pl} planes: attackers won ${wins} of ${n}, ${(tm / n).toFixed(1)} min, ${(obj / n).toFixed(1)} targets down`, JSON.stringify(st)); }
  console.log('took', ((Date.now() - t0) / 1000).toFixed(1), 's');
}
