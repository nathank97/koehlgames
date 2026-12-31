/* The relay service with a pretend Cloudflare: node --test tests/relay.test.js */
const test = require('node:test'), assert = require('node:assert');
const { makeHandler } = require('../api/relay.js');
const KEYS = { TURN_KEY_ID: 'id', TURN_KEY_API_TOKEN: 'secret' }, HERE = { host: 'games.test', origin: 'https://games.test' };
const GOOD = { iceServers: [{ urls: ['stun:s:3478', 'stun:s:53'] }, { urls: ['turn:t:3478?transport=udp', 'turn:t:53?transport=udp', 'turns:t:5349?transport=tcp'], username: 'u', credential: 'c' }] };
const says = (body, status = 201) => async () => new Response(JSON.stringify(body), { status });

async function ask(h, headers = HERE, method = 'POST') {
  const out = { headers: {} };
  const res = { setHeader: (k, v) => { out.headers[k] = v; }, status: c => { out.status = c; return res; }, json: b => { out.body = b; } };
  await h({ method, headers }, res); return out;
}

test('hands out what a browser can use, and never the key', async () => {
  let sent; const h = makeHandler({ env: KEYS, fetch: async (url, o) => { sent = { url, o }; return says(GOOD)(); } }), r = await ask(h);
  assert.deepEqual(r.body.iceServers, [{ urls: ['stun:s:3478'] }, { urls: ['turn:t:3478?transport=udp', 'turns:t:5349?transport=tcp'], username: 'u', credential: 'c' }]);
  assert.equal(sent.url, 'https://rtc.live.cloudflare.com/v1/turn/keys/id/credentials/generate-ice-servers');
  assert.equal(sent.o.headers.Authorization, 'Bearer secret'); assert.deepEqual(JSON.parse(sent.o.body), { ttl: 14400 });
  assert.ok(!JSON.stringify(r).includes('secret')); assert.equal(r.headers['Cache-Control'], 'no-store');
});
test('only answers pages of this site', async () => {
  let n = 0; const h = makeHandler({ env: KEYS, fetch: async () => { n++; return says(GOOD)(); } });
  for (const headers of [{ host: 'games.test' }, { host: 'games.test', origin: 'https://evil.test' }, { host: 'games.test', origin: 'null' }]) assert.equal((await ask(h, headers)).status, 403);
  assert.equal((await ask(h, HERE, 'GET')).status, 405); assert.equal(n, 0);
});
test('one password an hour, however often it is asked', async () => {
  let n = 0, t = 1e12; const h = makeHandler({ env: KEYS, now: () => t, fetch: async () => { n++; return says(GOOD)(); } });
  await Promise.all(Array.from({ length: 50 }, () => ask(h))); assert.equal(n, 1);
  t += 3599e3; await ask(h); assert.equal(n, 1); t += 2e3; await ask(h); assert.equal(n, 2);
});
test('no keys, or trouble at Cloudflare, is an empty list', async () => {
  let n = 0; const none = await ask(makeHandler({ env: {}, fetch: async () => { n++; } })); assert.deepEqual([none.status, none.body, n], [200, { iceServers: [] }, 0]);
  const log = console.error; console.error = () => { };
  for (const f of [says({}, 401), says({}), says({ iceServers: 'x' }), says({ iceServers: [{ urls: 'turn:t:3478' }] }), async () => { throw new Error('down'); }, async () => new Response('<html>')])
    assert.deepEqual((await ask(makeHandler({ env: KEYS, fetch: f }))).body, { iceServers: [] });
  let t = 0, bad = true; const h = makeHandler({ env: KEYS, now: () => t + 1, fetch: async () => says(GOOD, bad ? 500 : 201)() }); await ask(h); bad = false; t = 31e3;
  assert.equal((await ask(h)).body.iceServers.length, 2); console.error = log;
});
