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
 * GET  /api/stats?game=<id>&top=10         -> { top: [{ id, name, me, time, mode, at }] }   the fastest runs, one row per run, so a name can show
 *                                            more than once. Up to 100. at = when it was saved, id = the device, for racer= below
 * GET  /api/stats?game=<id>&racer=<device> -> { racer: { name, me, rows: [{ track, mode, runs, quits, best, avg, quitAvg, first, last }] } or null }   everything one
 *                                            player has driven, on every device with that name. One row per track and mode. Times in milliseconds.
 *                                            quits = runs started over or left, quitAvg = where the clock stood on average when that happened
 * GET  /api/stats?replay=<id>             -> { replay: { name, me, time, data } or null }   the recorded run to race in that game
 * POST /api/stats { replay: { game, time, data } } -> keep the recording of the fastest run in a game, one per game. { ok: false } unless this
 *                                            device already has that time and nobody is faster. data is any text up to 64 KB; only the game reads it
 * A game with several tracks lists them in games.json ("tracks"). Send track: '<id>' with a match or replay, and add &track=<id> to game=, top= or replay=.
 * No track means the first one, so runs saved before a game had tracks count as that.
 * GET  /api/stats?rooms=1                 -> { rooms: [{ name, me, game, title, link, code, people, seats, doing }] }   matches with a free spot right now
 * POST /api/stats { room: { game, code, people, seats, doing } } -> this device is in a match others can join. Send it again every 15 seconds or so: it drops
 *                                            off the list after 45. people: 0 takes it off now. doing = cpu (against the computer), match or wait
 */
const crypto = require('crypto');
const GAMES = require('../../games.json');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const RESULTS = ['win', 'loss', 'draw', 'done', 'quit']; // done = finished a run with nobody to beat, like a time trial. quit = started one and gave up: only racer= counts those
// Every number a game may send, with the most one match can add. Anything else is dropped.
// Pairs that make a percentage: shots + hits, bombs + bombHits, drones + droneHits. level keeps the highest, time (milliseconds) the lowest, the rest add up.
const LIMITS = { kills: 1e4, deaths: 1e4, shots: 1e5, hits: 1e5, downed: 1e4, crashed: 1e4, bombs: 1e4, bombHits: 1e4, drones: 1e4, droneHits: 1e4, level: 1e5, time: 864e5 };
const REPLAY = 65536; // longest recording, in characters
const DOING = ['cpu', 'match', 'wait'], FRESH = 45; // seconds a match stays on the list without a sign of life
const COOKIE = 'kg_device', YEAR = 60 * 60 * 24 * 365;

const cleanName = s => String(s ?? '').replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 20).trim();
const readKey = req => { const m = new RegExp('(?:^|;\\s*)' + COOKIE + '=([^;]+)').exec(req.headers.cookie || ''); return m && UUID.test(m[1]) ? m[1] : null; };
const whole = (v, max) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(max, Math.max(0, n)) : null; };

const trackOf = (game, id) => { const g = GAMES.find(g => g.id === game); return g && (id ? (g.tracks || []).find(t => t.id === id) : (g.tracks || []).find(t => !t.id) || {}); }; // undefined = no such track

function cleanMatch(m) {
  if (!m || typeof m !== 'object' || !UUID.test(m.id) || !RESULTS.includes(m.result)) return null;
  const g = GAMES.find(g => g.id === m.game), t = trackOf(m.game, m.track); if (!t) return null;
  const base = { id: m.id, game: m.game, result: m.result, mode: String(m.mode || '').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 20), rivals: whole(m.rivals, 20) || 0 }, track = m.track ? { track: t.id } : {};
  if (m.result === 'quit') { const ran = whole(m.stats && m.stats.ran, LIMITS.time); return ran ? { ...base, stats: { ran, ...track } } : null; }
  const stats = {}; for (const k in LIMITS) { const n = m.stats && m.stats[k] != null ? whole(m.stats[k], LIMITS[k]) : null; if (n !== null && (n || k !== 'time')) stats[k] = n; }
  if (stats.time != null && stats.time < (t.minTime || g.minTime || 0)) return null; // faster than anyone could really drive it
  return { ...base, stats: { ...stats, ...track } };
}

function cleanReplay(p) {
  if (!p || typeof p !== 'object' || !trackOf(p.game, p.track) || !Number.isInteger(p.time) || p.time < 1 || p.time > LIMITS.time) return null;
  return typeof p.data === 'string' && p.data && p.data.length <= REPLAY && !p.data.includes('\u0000') ? { game: p.game, track: p.track || '', time: p.time, data: p.data } : null;
}

// a match other people can drop into. One per device
function cleanRoom(r) {
  if (!r || typeof r !== 'object' || !/^[A-Z0-9]{4}$/.test(r.code) || !GAMES.some(g => g.id === r.game && g.online)) return null;
  const people = whole(r.people, 20), seats = whole(r.seats, 20); if (people === null || people && !seats) return null;
  return { game: r.game, code: r.code, people, seats: seats || 0, doing: DOING.includes(r.doing) ? r.doing : 'match' };
}
const linkTo = (id, code) => { const g = GAMES.find(g => g.id === id); return '/' + id + '/' + (/^#[a-z-]+$/.test(g.joinHash || '') ? g.joinHash : '#room-') + code; };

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
  const ON = "coalesce(r.stats->>'track', '')", slot = (game, track) => game + (track ? '/' + track : ''); // a run's track. A recording is kept under game/track
  const D = schema + '.devices', R = schema + '.results', P = schema + '.replays', O = schema + '.rooms';
  const SETUP = [
    `create schema if not exists ${schema}`,
    `create table if not exists ${D} (id serial primary key, key uuid unique not null, name text, created_at timestamptz not null default now())`,
    `create table if not exists ${R} (id uuid primary key, device_id int not null references ${D}(id) on delete cascade, game text not null, mode text not null default '',
      result text not null, rivals int not null default 0, stats jsonb not null default '{}', played_at timestamptz not null default now())`,
    `create index if not exists results_game on ${R} (game, device_id)`,
    `create table if not exists ${P} (game text primary key, device_id int not null references ${D}(id) on delete cascade, time int not null, data text not null)`,
    `create table if not exists ${O} (device_id int primary key references ${D}(id) on delete cascade, game text not null, code text not null, people int not null,
      seats int not null, doing text not null, seen_at timestamptz not null default now())`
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
        const q = req.query || {}, track = String(q.track || '');
        if (q.me) {
          const [d] = key ? await db(`select name from ${D} where key = $1`, [key]) : [];
          return res.status(200).json({ known: !!d && d.name !== null, name: (d && d.name) || '' });
        }
        if (q.rooms) {
          const open = await db(`select d.id, d.name, (d.key = $1::uuid) is true as me, o.game, o.code, o.people, o.seats, o.doing from ${O} o join ${D} d on d.id = o.device_id
            where o.seen_at > now() - interval '${FRESH} seconds' and o.people < o.seats order by d.id limit 20`, [key]);
          return res.status(200).json({ rooms: open.filter(r => GAMES.some(g => g.id === r.game)).map(({ id, name, ...r }) => ({ name: name || 'Device ' + id, ...r, title: GAMES.find(g => g.id === r.game).name, link: linkTo(r.game, r.code) })) });
        }
        if (q.replay) { // only while the run it came from is still on the board, so deleting a result takes its recording away too
          const [p] = await db(`select d.id, d.name, (d.key = $2::uuid) is true as me, p.time, p.data from ${P} p join ${D} d on d.id = p.device_id
            where p.game = $1 and exists (select 1 from ${R} r where r.device_id = p.device_id and r.game = $3 and ${ON} = $4 and (r.stats->>'time')::int = p.time)`, [slot(q.replay, track), key, String(q.replay), track]);
          return res.status(200).json({ replay: p ? { name: p.name || 'Device ' + p.id, me: p.me, time: p.time, data: p.data } : null });
        }
        if (q.game && q.racer) { // one player's own record. A second phone with the same name is the same player
          const who = whole(q.racer, 2147483647) || 0, [d] = await db(`select name from ${D} where id = $1`, [who]);
          const rows = d ? await db(`select ${ON} as track, r.mode, bool_or(d.key = $3::uuid) is true as me, count(*) filter (where r.result = 'done')::int as runs, count(*) filter (where r.result = 'quit')::int as quits,
              min((r.stats->>'time')::int) as best, round(avg((r.stats->>'time')::int))::int as avg, round(avg((r.stats->>'ran')::int))::int as "quitAvg", min(r.played_at) as first, max(r.played_at) as last
            from ${R} r join ${D} d on d.id = r.device_id where r.game = $1 and r.result in ('done', 'quit') and (d.id = $2 or d.name <> '' and lower(d.name) = (select lower(x.name) from ${D} x where x.id = $2))
            group by 1, 2 order by 1, count(*) desc, 2`, [String(q.game), who, key]) : [];
          return res.status(200).json({ racer: d ? { name: d.name || 'Device ' + who, me: rows.some(r => r.me), rows: rows.map(({ me, ...r }) => r) } : null });
        }
        if (q.game && q.top) {
          const top = await db(`select d.id, d.name, (d.key = $3::uuid) is true as me, (r.stats->>'time')::int as time, r.mode, r.played_at as at
            from ${R} r join ${D} d on d.id = r.device_id where r.game = $1 and ${ON} = $4 and r.stats->>'time' is not null
            order by 4, r.played_at, r.id limit $2::int`, [String(q.game), Math.max(1, whole(q.top, 100) || 10), key, track]);
          return res.status(200).json({ top: top.map(r => ({ ...r, name: r.name || 'Device ' + r.id })) });
        }
        const game = String(q.game || ''), pull = k => `${k === 'level' ? 'max' : k === 'time' ? 'min' : 'sum'}((r.stats->>'${k}')::int)::int as "${k}"`;
        const rows = await db(`select d.id, d.name, (d.key = $3::uuid) is true as me, r.game, ${ON} as track, count(*)::int as played,
            ${['done', 'win', 'draw'].map((x, i) => `count(*) filter (where r.result = '${x}')::int as ${['runs', 'wins', 'draws'][i]}`).join(', ')}, ${Object.keys(LIMITS).map(pull).join(', ')}
          from ${R} r join ${D} d on d.id = r.device_id
          where ($1 = '' or r.game = $1 and ${ON} = $4) and ($2 = 0 or r.rivals > 0) and r.result <> 'quit'
          group by d.id, r.game, ${ON} order by played desc, r.game, track limit 3000`, [game, q.people ? 1 : 0, key, track]);
        const board = game ? rows.map(({ game: _, track: t, ...r }) => r) : byDevice(rows);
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
            and exists (select 1 from ${R} r where r.device_id = d.id and r.game = $5 and ${ON} = $6 and (r.stats->>'time')::int = $2::int)
            and not exists (select 1 from ${R} r where r.game = $5 and ${ON} = $6 and (r.stats->>'time')::int < $2::int)
          on conflict (game) do update set device_id = excluded.device_id, time = excluded.time, data = excluded.data returning time`, [slot(p.game, p.track), p.time, p.data, key, p.game, p.track]) : [];
        return res.status(200).json({ ok: kept.length > 0 });
      }
      const room = b.room === undefined ? null : cleanRoom(b.room); if (b.room !== undefined && !room) return res.status(400).json({ error: 'room' });
      if (room && !room.people) { // over. The code is checked so a page that is closing cannot take down the match the next page just opened
        if (key) await db(`delete from ${O} o using ${D} d where d.id = o.device_id and d.key = $1 and o.game = $2 and o.code = $3`, [key, room.game, room.code]);
        return res.status(200).json({ ok: true });
      }
      const naming = typeof b.name === 'string', match = b.match === undefined ? null : cleanMatch(b.match);
      if (!naming && !match && !room) return res.status(400).json({ error: 'match' });

      const id = key || crypto.randomUUID(), name = naming ? cleanName(b.name) : null;
      const [d] = await db(`insert into ${D} (key, name) values ($1, $2) on conflict (key) do update set name = coalesce(excluded.name, ${D}.name) returning id, name`, [id, name]);
      if (match) await db(`insert into ${R} (id, device_id, game, mode, result, rivals, stats) values ($1, $2, $3, $4, $5, $6, $7::jsonb) on conflict (id) do nothing`,
        [match.id, d.id, match.game, match.mode, match.result, match.rivals, JSON.stringify(match.stats)]);
      if (room) await db(`insert into ${O} (device_id, game, code, people, seats, doing) values ($1, $2, $3, $4, $5, $6)
          on conflict (device_id) do update set game = excluded.game, code = excluded.code, people = excluded.people, seats = excluded.seats, doing = excluded.doing, seen_at = now()`, [d.id, room.game, room.code, room.people, room.seats, room.doing]);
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
