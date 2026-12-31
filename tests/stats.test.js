/* npm install && npm test. Runs the stats service against a throwaway Postgres in memory. */
const test = require('node:test'), assert = require('node:assert'), crypto = require('crypto');
const { start } = require('./serve.js');
let S; test.before(async () => { S = await start(); }); test.after(() => S.stop());

function device() {
  let cookie = '';
  const call = async (path, body, headers = {}) => {
    const r = await fetch(S.url + '/api/stats' + path, { method: body === undefined ? 'GET' : 'POST', headers: { 'Content-Type': 'application/json', ...(cookie && { cookie }), ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
    const c = r.headers.get('set-cookie'); if (c) { d.set = c; cookie = c.split(';')[0]; } return { status: r.status, ...(await r.json()) };
  };
  const d = { call, name: n => call('', { name: n }), win: (game, o = {}) => call('', { match: { id: crypto.randomUUID(), game, result: 'win', ...o } }), board: q => call('?' + (q || '')).then(r => r.board) }; return d;
}

test('first visitors, all at once, before any tables exist', async () => {
  const all = await Promise.all([1, 2, 3, 4].map(() => device().call('?me=1'))); for (const r of all) assert.deepEqual(r, { status: 200, known: false, name: '' });
  assert.deepEqual(await device().board(), []);
});
test('a name is asked once and stays with the device in every game', async () => {
  const a = device(); await a.name("  Nathan's   phone "); assert.deepEqual(await a.call('?me=1'), { status: 200, known: true, name: "Nathan's phone" });
  await a.win('propwash', { rivals: 2, stats: { kills: 10, deaths: 3, shots: 40, hits: 12 } }); await a.win('propwash', { result: 'loss', stats: { kills: 4, shots: 10, hits: 1 } }); await a.win('grub-wars', { result: 'draw' });
  const [all] = await a.board(); assert.equal(all.name, "Nathan's phone"); assert.equal(all.me, true); assert.equal(all.played, 3); assert.equal(all.wins, 1); assert.equal(all.draws, 1);
  const [p] = await a.board('game=propwash'); assert.equal(p.played, 2); assert.equal(p.kills, 14); assert.equal(p.shots, 50); assert.equal(p.hits, 13);
  const [v] = await a.board('people=1'); assert.equal(v.played, 1);
  await a.name('Shop computer'); assert.equal((await a.board())[0].name, 'Shop computer'); assert.equal((await a.board())[0].played, 3);
});
test('skipping is remembered, and stats are still kept', async () => {
  const a = device(); await a.name(''); assert.deepEqual(await a.call('?me=1'), { status: 200, known: true, name: '' });
  await a.win('tic-tac-toe', { rivals: 1 }); assert.match((await a.board('game=tic-tac-toe'))[0].name, /^Device \d+$/);
});
test('a match finished before naming still gets asked about later', async () => { const a = device(); await a.win('grub-wars'); assert.equal((await a.call('?me=1')).known, false); });
test('the same match sent twice counts once', async () => { const a = device(), id = crypto.randomUUID(); await a.name('Twice'); for (let i = 0; i < 3; i++) await a.win('wings-of-fury', { id }); assert.equal((await a.board('game=wings-of-fury'))[0].played, 1); });
test('best level is the highest, not the total', async () => { const a = device(); for (const level of [2, 5, 3]) await a.win('snow-day-showdown', { stats: { level } }); assert.equal((await a.board('game=snow-day-showdown'))[0].level, 5); });
test('nobody can see or use another device', async () => {
  const a = device(), b = device(); await a.name('Mine'); await a.win('frontier-skirmish'); const text = JSON.stringify(await b.board()); const key = a.set.match(/kg_device=([^;]+)/)[1];
  assert.ok(!text.includes(key)); assert.match(a.set, /HttpOnly/); assert.equal((await b.board('game=frontier-skirmish'))[0].me, false);
  assert.equal((await a.call('', { name: 'x' }, { origin: 'https://elsewhere.example' })).status, 403);
});
test('junk is refused or cleaned', async () => {
  const a = device(), bad = m => a.call('', { match: { id: crypto.randomUUID(), game: 'propwash', result: 'win', ...m } }).then(r => r.status);
  assert.equal(await bad({ game: 'not-a-game' }), 400); assert.equal(await bad({ result: 'won' }), 400); assert.equal(await bad({ id: "1'; drop table" }), 400); assert.equal((await a.call('', {})).status, 400);
  await a.name('<img src=x onerror=alert(1)> and a very long name'); const n = (await a.call('?me=1')).name; assert.ok(n.length <= 20 && !/[<>]/.test(n));
  assert.equal(await bad({ stats: { kills: -5, shots: 1e12, hits: 'x', evil: 1 }, rivals: 'many' }), 200); const r = (await a.board('game=propwash')).find(x => x.me); assert.equal(r.kills, 0); assert.equal(r.shots, 100000); assert.equal(r.evil, undefined); assert.equal(r.hits, null);
});
test('a time trial ranks by best time and never counts as a win or loss', async () => {
  const a = device(), b = device(); await a.name('Slow'); await b.name('Fast'); const run = (d, time) => d.win('tic-tac-toe', { result: 'done', stats: { time } });
  await run(a, 700000); await run(a, 655120.4); await run(b, 612990); await run(b, 640000); await run(b, 0);
  const l = (await a.board('game=tic-tac-toe')).filter(r => r.time != null); assert.deepEqual(l.map(r => [r.name, r.time, r.runs, r.wins, r.me]), [['Fast', 612990, 3, 0, false], ['Slow', 655120, 2, 0, true]]);
  assert.equal((await a.board('game=tic-tac-toe'))[0].name, 'Fast'); // ahead of devices with wins but no time
});
test('the all-games board keeps each game apart, and every number adds up', async () => {
  const a = device(); await a.name('Pilot');
  await a.win('wings-of-fury', { stats: { kills: 6, downed: 4, crashed: 1, bombs: 24, bombHits: 9 } }); await a.win('wings-of-fury', { result: 'loss', stats: { kills: 2, downed: 1, crashed: 2, bombs: 6, bombHits: 0 } });
  await a.win('propwash', { stats: { kills: 5, drones: 12, droneHits: 3 } });
  const me = (await a.board()).find(r => r.me); assert.equal(me.played, 3); assert.equal(me.wins, 2); assert.deepEqual(me.games.map(g => g.game), ['wings-of-fury', 'propwash']);
  const [w, p] = me.games; assert.deepEqual([w.kills, w.downed, w.crashed, w.bombs, w.bombHits, w.drones], [8, 5, 3, 30, 9, null]); assert.deepEqual([p.kills, p.drones, p.droneHits, p.bombs], [5, 12, 3, null]);
  const one = (await a.board('game=wings-of-fury')).find(r => r.me); assert.equal(one.bombHits, 9); assert.equal(one.games, undefined); assert.equal(one.game, undefined);
});
test('a time faster than the game allows is refused', async () => {
  const a = device(), run = time => a.call('', { match: { id: crypto.randomUUID(), game: 'million-dollar-run', result: 'done', stats: { time } } }).then(r => r.status);
  assert.equal(await run(1000), 400); assert.equal(await run(129999), 400); assert.equal(await run(130000), 200); assert.equal((await a.board('game=million-dollar-run'))[0].time, 130000);
  const b = device(); assert.equal((await b.win('tic-tac-toe', { result: 'done', stats: { time: 5000 } })).status, 200); // games without a limit are not affected
});
test('one recording per game: the fastest run, from the device that drove it', async () => {
  const game = 'frontier-skirmish', a = device(), b = device(), c = device(), get = d => d.call('?replay=' + game).then(r => r.replay), put = (d, time, data) => d.call('', { replay: { game, time, data } });
  const run = (d, time, id = crypto.randomUUID()) => d.win(game, { id, result: 'done', stats: { time } }); await a.name('Ann'); await b.name('Bo');
  assert.equal(await get(a), null); assert.equal((await put(c, 90000, 'x')).ok, false); // never seen this device
  await run(a, 90000); assert.equal((await put(a, 80000, 'made up')).ok, false); assert.equal((await put(b, 90000, 'not mine')).ok, false); assert.equal(await get(a), null);
  assert.equal((await put(a, 90000, 'ann 90')).ok, true); assert.deepEqual(await get(b), { name: 'Ann', me: false, time: 90000, data: 'ann 90' });
  await run(b, 95000); assert.equal((await put(b, 95000, 'slower')).ok, false); assert.equal((await get(a)).me, true);
  const id = crypto.randomUUID(); await run(b, 85000, id); assert.equal((await get(a)).time, 90000); // the old one stays until the new one arrives
  assert.equal((await put(b, 85000, 'bo 85')).ok, true); assert.equal((await get(a)).name, 'Bo'); assert.equal((await put(a, 90000, 'ann 90')).ok, false);
  await S.query('delete from test.results where id = $1', [id]); assert.equal(await get(a), null); assert.equal((await put(a, 90000, 'ann 90')).ok, true); assert.equal((await get(b)).name, 'Ann'); // a bad time taken off the board
  for (const bad of [{ data: '' }, { data: 'x'.repeat(65537) }, { data: 5 }, { time: 1.5 }, { game: 'nope' }]) assert.equal((await a.call('', { replay: { game, time: 90000, data: 'ok', ...bad } })).status, 400);
});
test('a site that was set up before recordings existed makes the new table by itself', async () => {
  await S.query('drop table test.replays', []); assert.equal((await device().call('?replay=million-dollar-run')).replay, null);
});
test('the fastest runs, one row each, whoever drove them', async () => {
  const game = 'snow-day-showdown', a = device(), b = device(), c = device(), run = (d, time, mode = '') => d.win(game, { result: 'done', mode, stats: { time } }), top = (d, n) => d.call(`?game=${game}&top=${n}`).then(r => r.top);
  assert.deepEqual(await top(a, 10), []); await a.name('Ann'); await b.name('Bo'); await run(a, 205000, 'coupe'); await run(a, 200000, 'rally'); await run(b, 203000); await a.win(game, { result: 'win' }); // no time, so not a run
  const l = await top(a, 10); assert.deepEqual(l.map(r => [r.name, r.me, r.time, r.mode]), [['Ann', true, 200000, 'rally'], ['Bo', false, 203000, ''], ['Ann', true, 205000, 'coupe']]); assert.ok(Date.now() - new Date(l[0].at) < 60000); assert.equal(typeof l[0].id, 'number'); assert.equal('key' in l[0], false);
  for (let i = 0; i < 12; i++) await run(c, 210000 + i * 1000); const m = await top(c, 10); assert.equal(m.length, 10); assert.equal(m[9].time, 216000); assert.match(m[3].name, /^Device \d+$/); assert.equal((await top(c, 'x')).length, 10); assert.equal((await top(c, 1)).length, 1);
  assert.equal((await a.board('game=' + game)).filter(r => r.time).length, 3); // the one-row-per-device board is unchanged
});
test('tracks: each has its own board, limit and recording, and old runs count as the first one', async () => {
  const game = 'million-dollar-run', a = device(), b = device(), run = (d, time, track, mode = 'coupe') => d.win(game, { result: 'done', mode, stats: { time }, ...(track && { track }) }), top = (d, t) => d.call(`?game=${game}&top=20${t ? '&track=' + t : ''}`).then(r => r.top);
  await a.name('Tess'); await b.name('Uma'); await S.query("delete from test.results where game = $1", [game]);
  await run(a, 150000); await run(a, 280000, 'needles', 'rally'); await run(b, 270000, 'needles'); await run(b, 300000, 'sun');
  assert.deepEqual((await top(a)).map(r => r.time), [150000]); assert.deepEqual((await top(a, 'needles')).map(r => [r.name, r.time, r.mode]), [['Uma', 270000, 'coupe'], ['Tess', 280000, 'rally']]); assert.deepEqual((await top(a, 'sun')).map(r => r.time), [300000]);
  assert.equal((await run(a, 150000, 'needles')).status, 400); assert.equal((await run(a, 280000, 'nope')).status, 400); assert.equal((await a.win('propwash', { track: 'needles' })).status, 400); // too fast there, no such track, a game without tracks
  assert.deepEqual((await a.board('game=' + game)).map(r => [r.name, r.time]), [['Tess', 150000]]); assert.deepEqual((await a.board(`game=${game}&track=needles`)).map(r => r.name), ['Uma', 'Tess']);
  assert.deepEqual((await a.board()).find(r => r.me).games.map(g => [g.track, g.time]).sort(), [['', 150000], ['needles', 280000]]);
  const put = (d, time, track, data) => d.call('', { replay: { game, time, track, data } }), get = t => a.call(`?replay=${game}&track=${t}`).then(r => r.replay);
  assert.equal((await put(a, 280000, 'needles', 'slower')).ok, false); assert.equal((await put(b, 270000, 'needles', 'uma')).ok, true); assert.equal((await put(a, 150000, '', 'tess')).ok, true); assert.equal((await put(b, 270000, 'nope', 'x')).status, 400);
  assert.equal((await get('needles')).data, 'uma'); assert.equal((await get('')).data, 'tess'); assert.equal(await get('sun'), null);
});
test('a racer profile: every track and vehicle, finished runs and restarts, across devices with the same name', async () => {
  const game = 'million-dollar-run', a = device(), b = device(), c = device(), id = async d => (await d.board()).find(r => r.me).id, run = (d, time, o = {}) => d.win(game, { result: 'done', mode: 'rally', stats: { time }, ...o }), quit = (d, ran, o = {}) => d.win(game, { result: 'quit', mode: 'rally', stats: { ran }, ...o });
  await a.name('Vic Racer'); await b.name('vic racer'); await c.name('Someone else'); await run(a, 150000); await run(a, 160000); await quit(a, 30000); await quit(a, 50000); await run(b, 170000); await run(b, 290000, { track: 'sun', mode: 'pickup' }); await quit(b, 60000, { track: 'sun', mode: 'muscle' }); await run(c, 140000);
  const p = (await c.call(`?game=${game}&racer=${await id(a)}`)).racer; assert.equal(p.name, 'Vic Racer'); assert.equal(p.me, false); assert.equal((await b.call(`?game=${game}&racer=${await id(a)}`)).racer.me, true);
  assert.deepEqual(p.rows.map(r => [r.track, r.mode, r.runs, r.quits, r.best, r.avg, r.quitAvg]), [['', 'rally', 3, 2, 150000, 160000, 40000], ['sun', 'muscle', 0, 1, null, null, 60000], ['sun', 'pickup', 1, 0, 290000, 290000, null]]);
  assert.equal((await a.board('game=' + game)).find(r => r.me).played, 2); assert.equal((await a.board()).find(r => r.me).played, 2); // restarts never count as games played
  assert.equal((await quit(a, 0)).status, 400); assert.equal((await quit(a, 'x')).status, 400); assert.equal((await a.call(`?game=${game}&racer=999999`)).racer, null); assert.equal((await a.call(`?game=${game}&racer=zz`)).racer, null);
  const u = device(), v = device(); await u.name(''); await v.name(''); await run(u, 155000); await run(v, 156000); assert.equal((await u.call(`?game=${game}&racer=${await id(u)}`)).racer.rows[0].runs, 1); // two phones with no name are not the same person
});
test('who is playing right now, and how to join them', async () => {
  const a = device(), b = device(), c = device(), put = (d, r) => d.call('', { room: { game: 'grub-wars', code: 'ABCD', people: 1, seats: 2, doing: 'cpu', ...r } }), list = d => d.call('?rooms=1').then(r => r.rooms);
  assert.deepEqual(await list(a), []); assert.equal((await put(c, { people: 0 })).ok, true); assert.equal(c.set, undefined); // closing something that was never open makes no new device
  await a.name('Ann'); await put(a); assert.deepEqual(await list(b), [{ name: 'Ann', me: false, game: 'grub-wars', code: 'ABCD', people: 1, seats: 2, doing: 'cpu', title: 'Grub Wars', link: '/grub-wars/#join-ABCD' }]); assert.equal((await list(a))[0].me, true);
  await put(a, { game: 'propwash', code: 'WXYZ', seats: 4, doing: 'odd' }); const [r, ...more] = await list(b); assert.equal(more.length, 0); assert.equal(r.link, '/propwash/#room-WXYZ'); assert.equal(r.doing, 'match'); // one per device
  await put(a, { game: 'propwash', code: 'WXYZ', people: 4, seats: 4 }); assert.deepEqual(await list(b), []); // full
  await put(a, { game: 'propwash', code: 'WXYZ', people: 2, seats: 4 }); await put(b, { game: 'propwash', code: 'WXYZ', people: 0 }); assert.equal((await list(b)).length, 1); // nobody can close another device's match
  await put(a, { people: 0 }); assert.equal((await list(b)).length, 1); await put(a, { game: 'propwash', code: 'WXYZ', people: 0 }); assert.deepEqual(await list(b), []); // an old page closing late changes nothing
  await put(b); assert.match((await list(a))[0].name, /^Device \d+$/); await S.query("update test.rooms set seen_at = now() - interval '46 seconds'"); assert.deepEqual(await list(a), []); // gone quiet
  for (const bad of [{ game: 'million-dollar-run' }, { game: 'nope' }, { code: 'AB' }, { code: '"><b>' }, { people: 'x' }, { people: 1, seats: 0 }]) assert.equal((await put(a, bad)).status, 400);
  assert.equal((await a.call('', { room: { game: 'grub-wars', code: 'ABCD', people: 1, seats: 2 } }, { origin: 'https://elsewhere.example' })).status, 403);
  assert.equal((await a.board()).length > 0, true);
});
