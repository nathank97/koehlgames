// temporary: use the test copy over the internet the way a phone does, then remove what it wrote
const { neon } = require('@neondatabase/serverless'), crypto = require('crypto');
const SITE = 'https://koehlgames-git-device-stats-nathan-koehls-projects.vercel.app';
(async () => {
  let cookie = ''; const sql = neon(process.env.DATABASE_URL);
  const call = async (q, body, origin = SITE) => { const r = await fetch(SITE + '/api/stats' + q, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', origin, cookie }, body: body && JSON.stringify(body) }); const c = r.headers.get('set-cookie'); if (c) cookie = c.split(';')[0]; return r.status + ' ' + (await r.text()).slice(0, 400) + (c ? ' cookie:' + c.replace(/=[0-9a-f-]{36}/, '=(hidden)') : ''); };
  try {
    console.log('CHECK name', await call('', { name: 'Checker phone' })); console.log('CHECK known', await call('?me=1'));
    for (const time of [655120, 612990]) console.log('CHECK run', await call('', { match: { id: crypto.randomUUID(), game: 'grub-wars', result: 'done', stats: { time } } }));
    console.log('CHECK board', await call('?game=grub-wars')); console.log('CHECK outsider refused', await call('', { name: 'x' }, 'https://elsewhere.example'));
  } finally { const d = await sql.query("delete from test.devices where name = 'Checker phone' returning id"); console.log('CHECK cleaned', d.length); }
})().catch(e => console.log('CHECK FAILED', e.message));
