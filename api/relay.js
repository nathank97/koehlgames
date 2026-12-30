/* POST /api/relay -> { iceServers: [...] }   the way in to our relay, for players whose Wi-Fi keeps devices apart.
 *
 * The relay is Cloudflare's (Realtime > TURN Server). Its key stays here, in TURN_KEY_ID and TURN_KEY_API_TOKEN, which Vercel
 * holds. Pages only ever get a password that stops working after a few hours. No key, or no answer from Cloudflare, gives an
 * empty list, and then games connect as they did before there was a relay.
 *
 * Cloudflare charges for what goes through the relay past 1,000 GB a month, so:
 *  - only pages of this site get an answer. That stops other websites, not somebody who fakes the header with a script
 *  - everybody shares one password, and a new one is made once an hour at most, however often this is called
 * If somebody does misuse it, delete the key at Cloudflare. Then no new passwords can be made, and direct play goes on without it.
 */
const TTL = 4 * 3600, KEEP = 3600; // seconds. A password handed out just before it is replaced still has 3 hours left

function makeHandler({ env = process.env, fetch: get = fetch, now = Date.now } = {}) {
  let list = [], until = 0, busy = null;
  async function make() {
    try {
      const r = await get(`https://rtc.live.cloudflare.com/v1/turn/keys/${env.TURN_KEY_ID}/credentials/generate-ice-servers`, {
        method: 'POST', headers: { Authorization: `Bearer ${env.TURN_KEY_API_TOKEN}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ttl: TTL }), signal: AbortSignal.timeout(5000)
      });
      if (!r.ok) throw new Error('Cloudflare said ' + r.status);
      const got = clean((await r.json()).iceServers); if (!got.length) throw new Error('Cloudflare sent no servers');
      list = got; until = now() + KEEP * 1000;
    } catch (e) { console.error('relay:', e.message); list = []; until = now() + 30000; } // don't keep knocking
    return list;
  }
  return async function handler(req, res) {
    res.setHeader('Cache-Control', 'no-store');
    if (req.method !== 'POST') return res.status(405).json({ error: 'method' });
    let host = ''; try { host = new URL(req.headers.origin).host; } catch (e) { }
    if (!host || host !== req.headers.host) return res.status(403).json({ error: 'origin' });
    if (!env.TURN_KEY_ID || !env.TURN_KEY_API_TOKEN) return res.status(200).json({ iceServers: [] });
    if (now() >= until) await (busy ||= make().finally(() => { busy = null; }));
    return res.status(200).json({ iceServers: list });
  };
}

// One bad entry makes a browser refuse to connect at all, so pass on only what it can use. Browsers block port 53.
function clean(servers) {
  return (Array.isArray(servers) ? servers : []).map(s => {
    const urls = [].concat(s?.urls || []).filter(u => typeof u === 'string' && /^(stun|turns?):/.test(u) && !/:53(\?|$)/.test(u));
    return s?.username && s?.credential ? { urls, username: String(s.username), credential: String(s.credential) } : { urls: urls.filter(u => u.startsWith('stun:')) };
  }).filter(s => s.urls.length);
}

module.exports = makeHandler();
module.exports.makeHandler = makeHandler;
