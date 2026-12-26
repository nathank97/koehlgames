// temporary: write, read back and clean up against the real database, in its own throwaway tables
const { neon } = require('@neondatabase/serverless'), crypto = require('crypto'), { makeHandler } = require('./api/_lib/stats.js');
(async () => {
  const sql = neon(process.env.DATABASE_URL), h = makeHandler((t, p) => sql.query(t, p), 'tmpcheck'); let cookie = '';
  const call = (method, query, body) => new Promise(r => { const H = {}, t = Date.now(); h({ method, query, body, headers: { cookie, host: 'x' } }, { setHeader: (k, v) => { H[k] = v; if (k === 'Set-Cookie') cookie = v.split(';')[0]; }, status(c) { this.c = c; return this; }, json(o) { r(JSON.stringify([this.c, o, (Date.now() - t) + 'ms'])); } }); });
  try {
    console.log('CHECK first read', await call('GET', { me: 1 })); console.log('CHECK name', await call('POST', {}, { name: "Test's phone" })); console.log('CHECK known', await call('GET', { me: 1 }));
    const m = { id: crypto.randomUUID(), game: 'propwash', result: 'win', rivals: 2, stats: { kills: 10, shots: 40, hits: 12 } };
    console.log('CHECK match', await call('POST', {}, { match: m })); console.log('CHECK again', await call('POST', {}, { match: m })); console.log('CHECK board', await call('GET', { game: 'propwash', people: '1' }));
    console.log('CHECK schemas', JSON.stringify(await sql.query("select table_schema, table_name from information_schema.tables where table_schema in ('live','test','public','tmpcheck') order by 1,2")));
  } finally { await sql.query('drop schema if exists tmpcheck cascade'); console.log('CHECK cleaned'); }
})().catch(e => { console.log('CHECK FAILED', e.message); });
