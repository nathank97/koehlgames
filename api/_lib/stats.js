/* Stats for every game, kept per device.
 *
 * A device is known by a private cookie the server sets (kg_device). Nobody signs in, and the cookie value is never
 * sent back in any answer, so one player cannot post as another. A server cookie is used instead of localStorage
 * because iPhones clear localStorage after a week without a visit.
 *
 * GET  /api/stats?me=1                    -> { known, name }
 * GET  /api/stats?game=<id>&people=1      -> { board: [...] }   both filters optional. A game with times is ranked by best time,
 *                                            everything else by wins. Each row: id, name, me, played, runs, wins, draws,
 *                                            kills, deaths, shots, hits, level, time (milliseconds). null = never sent
 * POST /api/stats { name }                -> name this device (an empty name means "skipped, do not ask again")
 * POST /api/stats { match: {...} }        -> save one finished match for this device
 */
const crypto = require('crypto');
const GAMES = require('../../games.json');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const RESULTS = ['win', 'loss', 'draw', 'done']; // done = finished a run with nobody to beat, like a time trial
const LIMITS = { kills: 1e5, deaths: 1e5, shots: 1e5, hits: 1e5, level: 1e5, time: 864e5 }; // time is in milliseconds. Everything else a game sends is dropped
const COOKIE = 'kg_device', YEAR = 60 * 60 * 24 * 365;

const cleanName = s => String(s ?? '').replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 20).trim();
const readKey = req => { const m = new RegExp('(?:^|;\\s*)' + COOKIE + '=([^;]+)').exec(req.headers.cookie || ''); return m && UUID.test(m[1]) ? m[1] : null; };
const whole = (v, max) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(max, Math.max(0, n)) : null; };

function cleanMatch(m) {
  if (!m || typeof m !== 'object' || !UUID.test(m.id) || !RESULTS.includes(m.result)) return null;
  if (!GAMES.some(g => g.id === m.game)) return null;
  const stats = {}; for (const k in LIMITS) { const n = m.stats && m.stats[k] != null ? whole(m.stats[k], LIMITS[k]) : null; if (n !== null && (n || k !== 'time')) stats[k] = n; }
  return { id: m.id, game: m.game, result: m.result, mode: String(m.mode || '').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 20), rivals: whole(m.rivals, 20) || 0, stats };
}

function makeHandler(query, schema) {
  const D = schema + '.devices', R = schema + '.results';
  const SETUP = [
    `create schema if not exists ${schema}`,
    `create table if not exists ${D} (id serial primary key, key uuid unique not null, name text, created_at timestamptz not null default now())`,
    `create table if not exists ${R} (id uuid primary key, device_id int not null references ${D}(id) on delete cascade, game text not null, mode text not null default '',
      result text not null, rivals int not null default 0, stats jsonb not null default '{}', played_at timestamptz not null default now())`,
    `create index if not exists results_game on ${R} (game, device_id)`
  ];
  // The tables make themselves the first time they are missing.
  async function db(text, params) {
    try { return await query(text, params); }
    catch (e) {
      if (e.code !== '42P01' && e.code !== '3F000') throw e;
      for (const s of SETUP) { try { await query(s, []); } catch (x) { if (!['23505', '42P06', '42P07'].includes(x.code)) throw x; } } // two visitors at once
      return query(text, params);
    }
  }

  return async function handler(req, res) {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const key = readKey(req);
      if (req.method === 'GET') {
        const q = req.query || {};
        if (q.me) {
          const [d] = key ? await db(`select name from ${D} where key = $1`, [key]) : [];
          return res.status(200).json({ known: !!d && d.name !== null, name: (d && d.name) || '' });
        }
        const sum = k => `sum((r.stats->>'${k}')::int)::int as ${k}`;
        const rows = await db(`select d.id, d.name, (d.key = $3::uuid) is true as me, count(*)::int as played, count(*) filter (where r.result = 'done')::int as runs,
            count(*) filter (where r.result = 'win')::int as wins, count(*) filter (where r.result = 'draw')::int as draws,
            ${['kills', 'deaths', 'shots', 'hits'].map(sum).join(', ')}, max((r.stats->>'level')::int)::int as level, min((r.stats->>'time')::int)::int as time
          from ${R} r join ${D} d on d.id = r.device_id
          where ($1 = '' or r.game = $1) and ($2 = 0 or r.rivals > 0)
          group by d.id order by case when $1 <> '' then min((r.stats->>'time')::int) end asc nulls last, wins desc, played asc, d.id limit 100`, [String(q.game || ''), q.people ? 1 : 0, key]);
        return res.status(200).json({ board: rows.map(r => ({ ...r, name: r.name || 'Device ' + r.id })) });
      }
      if (req.method !== 'POST') return res.status(405).json({ error: 'method' });

      const from = req.headers.origin; // only this site may write
      if (from) { let host = ''; try { host = new URL(from).host; } catch (e) { } if (host !== req.headers.host) return res.status(403).json({ error: 'origin' }); }
      const b = req.body; if (!b || typeof b !== 'object') return res.status(400).json({ error: 'body' });
      const naming = typeof b.name === 'string', match = b.match === undefined ? null : cleanMatch(b.match);
      if (!naming && !match) return res.status(400).json({ error: 'match' });

      const id = key || crypto.randomUUID(), name = naming ? cleanName(b.name) : null;
      const [d] = await db(`insert into ${D} (key, name) values ($1, $2) on conflict (key) do update set name = coalesce(excluded.name, ${D}.name) returning id, name`, [id, name]);
      if (match) await db(`insert into ${R} (id, device_id, game, mode, result, rivals, stats) values ($1, $2, $3, $4, $5, $6, $7::jsonb) on conflict (id) do nothing`,
        [match.id, d.id, match.game, match.mode, match.result, match.rivals, JSON.stringify(match.stats)]);
      const local = /^(localhost|127\.0\.0\.1)(:|$)/.test(req.headers.host || '');
      res.setHeader('Set-Cookie', `${COOKIE}=${id}; Path=/; Max-Age=${YEAR}; HttpOnly; SameSite=Lax${local ? '' : '; Secure'}`);
      return res.status(200).json({ ok: true, name: d.name || '' });
    } catch (e) {
      console.error('stats', e.code || '', e.message);
      return res.status(500).json({ error: 'server' });
    }
  };
}

module.exports = { makeHandler, cleanName, cleanMatch };
