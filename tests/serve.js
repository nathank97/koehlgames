/* The whole site on this computer with a throwaway database: node tests/serve.js [port]. Needs npm install once. */
const http = require('http'), fs = require('fs'), path = require('path');
const { makeHandler } = require('../api/_lib/stats.js');
const ROOT = path.join(__dirname, '..'), TYPES = { html: 'text/html', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', json: 'application/json', woff2: 'font/woff2' };

// relay: a stand-in for /api/relay. Without one it runs the real thing, which says "no relay" unless the TURN_ keys are set
async function start(port = 0, relay = require('../api/relay.js')) {
  const { PGlite } = await import('@electric-sql/pglite'), pg = new PGlite();
  const query = async (text, params) => (await pg.query(text, params)).rows, api = makeHandler(query, 'test');
  const server = http.createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x');
    if (u.pathname === '/api/stats' || u.pathname === '/api/relay') { // the few helpers Vercel adds
      let raw = ''; for await (const c of req) raw += c;
      try { req.body = raw ? JSON.parse(raw) : undefined; } catch (e) { req.body = undefined; }
      req.query = Object.fromEntries(u.searchParams); res.status = c => { res.statusCode = c; return res; }; res.json = o => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(o)); };
      return (u.pathname === '/api/relay' ? relay : api)(req, res);
    }
    let f = path.join(ROOT, path.normalize(decodeURIComponent(u.pathname))); if (f.endsWith(path.sep)) f = path.join(f, 'index.html');
    fs.readFile(f, (e, d) => { if (e || !f.startsWith(ROOT)) { res.statusCode = 404; return res.end('not found'); } res.setHeader('Content-Type', TYPES[f.split('.').pop()] || 'application/octet-stream'); res.end(d); });
  });
  await new Promise(r => server.listen(port, '127.0.0.1', r));
  return { url: 'http://127.0.0.1:' + server.address().port, query, stop: () => { server.close(); return pg.close(); } };
}
module.exports = { start };
if (require.main === module) start(+process.argv[2] || 3000).then(s => console.log(s.url));
