/* node frontier-skirmish/tests/duel.js [matches] [armies] [level]   Computer against computer: who wins, and how long does it take? */
const S = require('../src/sim.js'), D = require('../src/data.js'); const n = +process.argv[2] || 60, A = +process.argv[3] || 2, L = +process.argv[4] || 2, K = D.NATIONS.length;
const win = Array(K).fill(0), play = Array(K).fill(0), vs = [...Array(K)].map(() => Array(K).fill(0).map(() => [0, 0])), len = []; let open = 0, ms = 0, steps = 0;
for (let m = 0; m < n; m++) {
  const players = [...Array(A)].map((_, i) => ({ nation: A === 2 ? [m % K, Math.floor(m / K) % K][i] : (i + m) % K, mix: Math.floor(Math.random() * 3), team: i, brain: L }));
  const s = S.create({ seed: m * 7919 + 17 + Math.floor(Math.random() * 1e6), map: S.mapFor(A), people: Math.floor(D.PEOPLE / A), players }); s.quiet(true);
  const q = performance.now(); while (!s.winner && s.tick < 12000) s.step(); ms += performance.now() - q; steps += s.tick; if (!s.winner) open++; len.push(s.tick / 600);
  players.forEach((p, i) => { play[p.nation]++; if (s.winner === i + 1) win[p.nation]++; }); if (A === 2 && s.winner && s.winner < 9) { const w = players[s.winner - 1].nation, l = players[2 - s.winner].nation; vs[w][l][0]++; vs[l][w][1]++; }
}
len.sort((a, b) => a - b); console.log(`${n} matches, ${A} armies, ${D.LEVELS[L]}: middle length ${len[n >> 1].toFixed(1)} min (${len[n * 0.1 | 0].toFixed(1)} to ${len[n * 0.9 | 0].toFixed(1)}), unfinished after 20 min: ${open}, ${(ms / steps).toFixed(2)} ms a step`);
D.NATIONS.forEach((x, i) => console.log(x.name.padEnd(9), 'won', win[i], 'of', play[i], '=', Math.round(win[i] / play[i] * 100) + '%', A === 2 ? D.NATIONS.map((y, j) => i === j ? '' : 'v ' + y.name.slice(0, 4) + ' ' + vs[i][j].join('-')).filter(Boolean).join('  ') : ''));
