/* Stats for every game, kept per device.
 *
 * A device is known by a private cookie the server sets (kg_device). Nobody signs in, and the cookie value is never
 * sent back in any answer, so one player cannot post as another. A server cookie is used instead of localStorage
 * because iPhones clear localStorage after a week without a visit.
 *
 * GET  /api/stats?me=1                    -> { known, name }
 * GET  /api/stats?game=<id>&people=1      -> { board: [...] }   both filters optional. A game with times is ranked by best time,
 *                                            everything else by wins. Each row: id, name, me, played, runs, wins, draws,
 *                                            and every number in LIMITS (null = never sent). Without game=, each row has
 *                                            the totals plus games: [one such row per game]
 * POST /api/stats { name }                -> name this device (an empty name means "skipped, do not ask again")
 * POST /api/stats { match: {...} }        -> save one finished match for this device
 * GET  /api/stats?game=<id>&top=10         -> { top: [{ name, me, time, mode, at }] }   the fastest runs, one row per run, so a name can show
 *                                            more than once. Up to 100. at = when it was saved
 * GET  /api/stats?replay=<id>             -> { replay: { name, me, time, data } or null }   the recorded run to race in that game
 * POST /api/stats { replay: { game, time, data } } -> keep the recording of the fastest run in a game, one per game. { ok: false } unless this
 *                                            device already has that time and nobody is faster. data is any text up to 64 KB; only the game reads it
 */
const crypto = require('crypto');
const GAMES = require('../../games.json');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const RESULTS = ['win', 'loss', 'draw', 'done']; // done = finished a run with nobody to beat, like a time trial
// Every number a game may send, with the most one match can add. Anything else is dropped.
// Pairs that make a percentage: shots + hits, bombs + bombHits, drones + droneHits. level keeps the highest, time (milliseconds) the lowest, the rest add up.
const LIMITS = { kills: 1e4, deaths: 1e4, shots: 1e5, hits: 1e5, downed: 1e4, crashed: 1e4, bombs: 1e4, bombHits: 1e4, drones: 1e4, droneHits: 1e4, level: 1e5, time: 864e5 };
const REPLAY = 65536; // longest recording, in characters
const COOKIE = 'kg_device', YEAR = 60 * 60 * 24 * 365;

const cleanName = s => String(s ?? '').replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 20).trim();
const readKey = req => { const m = new RegExp('(?:^|;\\s*)' + COOKIE + '=([^;]+)').exec(req.headers.cookie || ''); return m && UUID.test(m[1]) ? m[1] : null; };
const whole = (v, max) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(max, Math.max(0, n)) : null; };

function cleanMatch(m) {
  if (!m || typeof m !== 'object' || !UUID.test(m.id) || !RESULTS.includes(m.result)) return null;
  const g = GAMES.find(g => g.id === m.game); if (!g) return null;
  const stats = {}; for (const k in LIMITS) { const n = m.stats && m.stats[k] != null ? whole(m.stats[k], LIMITS[k]) : null; if (n !== null && (n || k !== 'time')) stats[k] = n; }
  if (stats.time != null && stats.time < (g.minTime || 0)) return null; // faster than anyone could really drive it
  return { id: m.id, game: m.game, result: m.result, mode: String(m.mode || '').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 20), rivals: whole(m.rivals, 20) || 0, stats };
}

function cleanReplay(p) {
  if (!p || typeof p !== 'object' || !GAMES.some(g => g.id === p.game) || !Number.isInteger(p.time) || p.time < 1 || p.time > LIMITS.time) return null;
  return typeof p.data === 'string' && p.data && p.data.length <= REPLAY && !p.data.includes('\u0000') ? { game: p.game, time: p.time, data: p.data } : null;
}

// rows per device and game -> one row per device, with its games inside
function byDevice(rows) {
  const all = new Map();
  for (const { id, name, me, ...g } of rows) {
    if (!all.has(id)) all.set(id, { id, name, me, played: 0, runs: 0, wins: 0, draws: 0, games: [] });
    const d = all.get(id); for (const k of ['played', 'runs', 'wins', 'draws']) d[k] += g[k]; d.games.push(g);
  }
  return [...all.values()];
}

function makeHandler(query, schema) {
  const D = schema + '.devices', R = schema + '.results', P = schema + '.replays';
  const SETUP = [
    `create schema if not exists ${schema}`,
    `create table if not exists ${D} (id serial primary key, key uuid unique not null, name text, created_at timestamptz not null default now())`,
    `create table if not exists ${R} (id uuid primary key, device_id int not null references ${D}(id) on delete cascade, game text not null, mode text not null default '',
      result text not null, rivals int not null default 0, stats jsonb not null default '{}', played_at timestamptz not null default now())`,
    `create index if not exists results_game on ${R} (game, device_id)`,
    `create table if not exists ${P} (game text primary key, device_id int not null references ${D}(id) on delete cascade, time int not null, data text not null)`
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
        if (q.replay) { // only while the run it came from is still on the board, so deleting a result takes its recording away too
          const [p] = await db(`select d.id, d.name, (d.key = $2::uuid) is true as me, p.time, p.data from ${P} p join ${D} d on d.id = p.device_id
            where p.game = $1 and exists (select 1 from ${R} r where r.device_id = p.device_id and r.game = p.game and (r.stats->>'time')::int = p.time)`, [String(q.replay), key]);
          return res.status(200).json({ replay: p ? { name: p.name || 'Device ' + p.id, me: p.me, time: p.time, data: p.data } : null });
        }
        if (q.game && q.top) {
          const top = await db(`select d.id, d.name, (d.key = $3::uuid) is true as me, (r.stats->>'time')::int as time, r.mode, r.played_at as at
            from ${R} r join ${D} d on d.id = r.device_id where r.game = $1 and r.stats->>'time' is not null
            order by 4, r.played_at, r.id limit $2::int`, [String(q.game), Math.max(1, whole(q.top, 100) || 10), key]);
          return res.status(200).json({ top: top.map(({ id, name, ...r }) => ({ name: name || 'Device ' + id, ...r })) });
        }
        const game = String(q.game || ''), pull = k => `${k === 'level' ? 'max' : k === 'time' ? 'min' : 'sum'}((r.stats->>'${k}')::int)::int as "${k}"`;
        const rows = await db(`select d.id, d.name, (d.key = $3::uuid) is true as me, r.game, count(*)::int as played,
            ${['done', 'win', 'draw'].map((x, i) => `count(*) filter (where r.result = '${x}')::int as ${['runs', 'wins', 'draws'][i]}`).join(', ')}, ${Object.keys(LIMITS).map(pull).join(', ')}
          from ${R} r join ${D} d on d.id = r.device_id
          where ($1 = '' or r.game = $1) and ($2 = 0 or r.rivals > 0)
          group by d.id, r.game order by played desc, r.game limit 3000`, [game, q.people ? 1 : 0, key]);
        const board = game ? rows.map(({ game: _, ...r }) => r) : byDevice(rows);
        board.sort((x, y) => (x.time ?? Infinity) - (y.time ?? Infinity) || y.wins - x.wins || x.played - y.played || x.id - y.id);
        return res.status(200).json({ board: board.slice(0, 100).map(r => ({ ...r, name: r.name || 'Device ' + r.id })) });
      }
      if (req.method !== 'POST') return res.status(405).json({ error: 'method' });

      const from = req.headers.origin; // only this site may write
      if (from) { let host = ''; try { host = new URL(from).host; } catch (e) { } if (host !== req.headers.host) return res.status(403).json({ error: 'origin' }); }
      const b = req.body; if (!b || typeof b !== 'object') return res.status(400).json({ error: 'body' });
      if (b.replay !== undefined) {
        const p = cleanReplay(b.replay); if (!p) return res.status(400).json({ error: 'replay' });
        const kept = key ? await db(`insert into ${P} (game, device_id, time, data) select $1, d.id, $2::int, $3 from ${D} d where d.key = $4::uuid
            and exists (select 1 from ${R} r where r.device_id = d.id and r.game = $1 and (r.stats->>'time')::int = $2::int)
            and not exists (select 1 from ${R} r where r.game = $1 and (r.stats->>'time')::int < $2::int)
          on conflict (game) do update set device_id = excluded.device_id, time = excluded.time, data = excluded.data returning time`, [p.game, p.time, p.data, key]) : [];
        return res.status(200).json({ ok: kept.length > 0 });
      }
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
