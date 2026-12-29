/* Online play. The host's computer runs the match; everyone else sends "here is where I am" thirty times a second and
 * "here is what I hit" when it happens. Uses the site's free peer-to-peer rooms (see ../room.js), no server and no cost. */
import { V3, Q4, clamp } from './util.js';
import { VERSION, SEATS, NET, suggestPlanes, targetScale, PLANES, classOf, allowed, hasClass, flyable } from './config.js';
import { FIRE } from './world.js';

export const GAME = 'wings-of-fury';
const BOTN = ['Hawk', 'Duke', 'Ace', 'Smokey', 'Ziggy', 'Boone', 'Rook', 'Tex'];
export const blankCfg = () => ({ mode: 'dogfight', ffa: true, kills: 10, minutes: 10, planes: 'auto', fill: true, size: 4, diff: 'normal', ff: false, air: null, sea: 0 });
/* turn who is here plus the settings into the list of everyone in the match, computers included */
export function makeRoster(cfg, seats) {
  const N = ['us', 'su', 'de'], air = cfg.mode === 'base' ? cfg.air : null, big = hasClass(air, 'heavy'), out = seats.map(s => ({ name: s.name, nation: s.nation, type: s.type === 'gunner' && !big ? 'bomber' : s.type, load: s.load === 'torp' ? 'torp' : 'std', team: s.team | 0, human: true, pid: s.pid, tok: s.tok })); let b = 0; const bot = team => out.push({ name: BOTN[b++ % BOTN.length], nation: N[(b + out.length) % 3], type: cfg.mode === 'base' && team === 0 ? (b % 3 === 2 ? 'fighter' : 'bomber') : 'fighter', team, human: false, bot: true, diff: cfg.diff });
  if (cfg.mode === 'dogfight' && cfg.ffa) { while (cfg.fill && out.length < cfg.size || out.length < 2) bot(0); out.forEach((o, i) => { o.team = i; }); }
  else for (const t of [0, 1]) { const lone = (cfg.mode !== 'base' || t === 0) && out.some(o => o.team === t && o.type === 'gunner') ? 2 : 1, per = Math.max(lone, cfg.fill ? Math.min(4, Math.max(Math.ceil(cfg.size / 2), ...[0, 1].map(k => seats.filter(s => (s.team | 0) === k).length))) : 1); while (out.filter(o => o.team === t).length < per) bot(t); }
  /* the host can limit which planes attack */
  if (air && air.length) { let i = Math.random() * air.length | 0; for (const o of out) if (o.bot && o.team === 0) { const P = PLANES[air[i++ % air.length]]; o.nation = P.nation; o.type = classOf(P); } }
  /* somebody wants to be a gunner: make sure a teammate brings a big bomber */
  if (!(cfg.mode === 'dogfight' && cfg.ffa)) for (const t of cfg.mode === 'base' ? [0] : [0, 1]) if (out.some(o => o.team === t && o.type === 'gunner') && !out.some(o => o.team === t && o.type === 'heavy')) { const b = out.find(o => o.team === t && o.bot); if (b) { b.type = 'heavy'; b.nation = PLANES[flyable(air, b.nation, 'heavy')].nation; } }
  /* at sea, some of the computer's planes bring torpedoes */
  if (cfg.mode === 'base' && cfg.sea) for (const o of out) if (o.bot && o.team === 0) o.load = Math.random() < TORP_SHARE[o.type] ? 'torp' : 'std';
  return out;
}
export const TORP_SHARE = { fighter: .35, bomber: .55, heavy: .25, gunner: 0 };
/* fill in the numbers that depend on who is playing */
export function finalCfg(cfg, roster) { const a = roster.filter(r => r.team === 0).length, d = roster.filter(r => r.team === 1).length; return { ...cfg, planes: cfg.planes === 'auto' ? suggestPlanes(a, d) : +cfg.planes, tough: cfg.mode === 'base' ? targetScale(a, d) : 1 }; }

/* ------------------------------ squeezing a position into 42 bytes ------------------------------ */
const SZ = 42, i16 = (v, k) => clamp(Math.round(v * k), -32767, 32767);
export function pack(D, o, e, t) {
  const pl = e.kind === 'plane'; D.setUint8(o, e.id); D.setUint8(o + 1, (pl ? 0 : 1) | ((e.lf || 0) & 63) << 1); D.setUint8(o + 2, e.flags); D.setUint8(o + 3, pl ? Math.round(e.thr * 200) : Math.round((e.ctl && e.owned ? e.crouch : e.cr || e.crouch || 0) * 200)); D.setFloat32(o + 4, t); D.setFloat32(o + 8, e.p.x); D.setFloat32(o + 12, e.p.y); D.setFloat32(o + 16, e.p.z); D.setInt16(o + 20, i16(e.v.x, 100)); D.setInt16(o + 22, i16(e.v.y, 100)); D.setInt16(o + 24, i16(e.v.z, 100));
  if (pl) { D.setInt16(o + 26, i16(e.q.x, 32767)); D.setInt16(o + 28, i16(e.q.y, 32767)); D.setInt16(o + 30, i16(e.q.z, 32767)); D.setInt16(o + 32, i16(e.q.w, 32767)); D.setInt16(o + 34, i16(e.w.x, 6000)); D.setInt16(o + 36, i16(e.w.y, 6000)); D.setInt16(o + 38, i16(e.w.z, 6000)); D.setUint8(o + 40, e.rk); D.setUint8(o + 41, e.bm); } else { D.setInt16(o + 26, i16(Math.atan2(Math.sin(e.yaw), Math.cos(e.yaw)), 10000)); D.setInt16(o + 28, i16(e.pitch, 10000)); }
}
export function unpack(D, o) {
  const k = D.getUint8(o + 1), pl = !(k & 1), s = { id: D.getUint8(o), pl, lf: k >> 1 & 63, f: D.getUint8(o + 2), t: D.getFloat32(o + 4), p: new V3(D.getFloat32(o + 8), D.getFloat32(o + 12), D.getFloat32(o + 16)), v: new V3(D.getInt16(o + 20) / 100, D.getInt16(o + 22) / 100, D.getInt16(o + 24) / 100) }, x = D.getUint8(o + 3) / 200;
  if (pl) { s.thr = x; s.q = new Q4(D.getInt16(o + 26) / 32767, D.getInt16(o + 28) / 32767, D.getInt16(o + 30) / 32767, D.getInt16(o + 32) / 32767).normalize(); s.w = new V3(D.getInt16(o + 34) / 6000, D.getInt16(o + 36) / 6000, D.getInt16(o + 38) / 6000); s.rk = D.getUint8(o + 40); s.bm = D.getUint8(o + 41); } else { s.cr = x; s.yaw = D.getInt16(o + 26) / 10000; s.pitch = D.getInt16(o + 28) / 10000; } return s;
}
/* a position arrived for somebody else. Returns false if it makes no sense. */
export function feed(w, e, s, check) {
  if (!e || !e.alive || (e.kind === 'plane') !== s.pl || (e.lf & 63) !== s.lf || !isFinite(s.p.x + s.p.y + s.p.z)) return true; const B = e.buf, l = B[B.length - 1]; if (l && s.t <= l.t) return true; if (check && l && s.t - l.t < 2 && e.kind !== 'gunner') { const far = l.p.distanceTo(s.p), ok = (s.pl ? 260 : 26) * (s.t - l.t) + (s.pl ? 90 : 14); if (far > ok) return false; }
  B.push(s); if (B.length > 24) B.shift(); if (B.length === 1 && e.kind !== 'gunner') { e.p.copy(s.p); e.v.copy(s.v); if (s.pl) e.q.copy(s.q); } if (!s.pl) e.cr = s.cr; else if (!w.isHost) { e.rk = s.rk; e.bm = s.bm; } e.raw = s; if (w.isHost) { e.hist.push({ t: s.t, p: s.p }); if (e.hist.length > 40) e.hist.shift(); } return true;
}

export class Net {
  constructor(on) { this.on = on; this.room = null; this.role = ''; this.L = null; this.tok = ''; try { this.tok = localStorage.getItem('wof-tok') || ''; if (!this.tok) { this.tok = Math.random().toString(36).slice(2, 10); localStorage.setItem('wof-tok', this.tok); } } catch (e) { this.tok = Math.random().toString(36).slice(2, 10); } this.offs = []; this.game = null; this.q = []; this.ready = new Set(); this.sendT = 0; this.evT = 0; this.pingT = 0; this.ping = 0; this.pings = []; this.seen = new Map(); this.seenT = 0; this.got = false; this.dr = null; this.hi = []; this.via = false; }
  get live() { return !!this.room; }
  get host() { return this.role === 'host'; }
  async open(role, code, me) {
    this.leave(); let room = null, err = null; for (let i = 0; i < (role === 'host' ? 4 : 1) && !room; i++) { try { room = await KoehlRoom.connect(role, role === 'host' ? KoehlRoom.newCode() : code, GAME); } catch (e) { err = e; if (!e || e.code !== 'code-taken') break; } } if (!room) throw err || { code: 'error' };
    this.room = room; this.role = role; this.me = { ...me }; this.hook(room);
    if (this.host) { this.L = { cfg: { ...blankCfg(), ...(this.on.cfg || {}) }, seats: [{ pid: 'host', tok: this.tok, name: me.name, nation: me.nation, type: me.type, load: me.load, team: 0, ready: false }], playing: false, v: 1 }; this.on.lobby(this.L); }
    else { /* wait for the host to answer */ await new Promise((res, rej) => { const t0 = performance.now(), t = setInterval(() => { if (this.room !== room) { clearInterval(t); rej({ code: 'cancelled' }); } else if (this.L) { clearInterval(t); res(); } else if ((room.missing || 0) > 3) { clearInterval(t); rej({ code: 'no-room' }); } else if (performance.now() - t0 > 40000) { clearInterval(t); rej({ code: 'timeout' }); } }, 120); }).catch(e => { this.leave(); throw e; }); } return room;
  }
  hook(room) { this.offs.push(room.onDirect((d, p) => this.message(d, p)), room.onFast((b, p) => this.bytes(b, p)), room.onPeers(c => { if (this.host) for (const l of c.left) this.gone(l.peer); }), room.onConnection(up => { if (!up && !this.host && this.L) { this.lostT = setTimeout(() => { if (this.room === room && !room.connected()) this.on.lost('The host left or the connection dropped.'); }, 6000); } else if (up && !this.host) { clearTimeout(this.lostT); this.hello(); } })); }
  /* ------------------------------ dropping in ------------------------------
   * A match against the computer quietly opens a room (the door, this.dr), so people on the site can see it and join. It stays an ordinary
   * solo match until somebody says hi. Then it is hosted from here (adopt) and they get a computer's spot the way a late joiner does.
   * When the last of them leaves, it goes back to being solo (alone). */
  async door() {
    if (!window.KoehlLive || this.room) return; if (this.dr) { this.knock(); return; } this.dr = 'wait'; const r = await KoehlLive.room(); if (this.dr !== 'wait' || this.room || !r) { if (r) r.leave(); if (this.dr === 'wait') this.dr = null; return; }
    this.dr = r; r.onDirect((d, p) => { if (d && d.k === 'hi' && this.dr === r && !this.room) { this.hi.push([d, p]); this.knock(); } });
  }
  knock() { const o = !this.room && this.hi.length ? this.on.solo() : null; if (!o) return; this.adopt(o); const l = this.hi; this.hi = []; for (const [d, p] of l) this.message(d, p); }
  adopt({ game, cfg, me }) { const w = game.world, e = w.player; this.room = this.dr; this.role = 'host'; this.via = true; this.me = { ...me }; e.pid = 'host'; e.name = me.name; /* alone it just says You */ this.L = { cfg: { ...cfg }, seats: [{ pid: 'host', tok: this.tok, ...me, team: e.team, ready: false }], playing: true, v: 1 }; this.ready.clear(); this.seen.clear(); this.hook(this.room); this.attach(game); game.net = this; game.solo = false; game.match.send = v => this.event(v); this.started = true; }
  alone() { const g = this.game; this.offs.forEach(f => f()); this.offs = []; this.room = null; this.role = ''; this.L = null; this.game = null; this.via = false; this.q = []; this.ready.clear(); this.seen.clear(); if (g) { g.net = null; g.solo = true; if (g.match) g.match.send = () => { }; } }
  hello() { this.room.direct({ k: 'hi', v: VERSION, tok: this.tok, me: this.me }); }
  leave() { const r = this.room, d = this.dr; this.dr = null; this.hi = []; this.via = false; if (d && d !== 'wait' && d !== r) try { d.leave(); } catch (e) { } clearTimeout(this.lostT); this.offs.forEach(f => { try { f(); } catch (e) { } }); this.offs = []; this.room = null; this.L = null; this.role = ''; this.game = null; this.ready.clear(); this.seen.clear(); this.q = []; this.badVersion = false; if (r) try { r.leave(); } catch (e) { } }
  mySeat() { return this.L && this.L.seats.find(s => this.host ? s.pid === 'host' : s.tok === this.tok); }
  publish() { if (!this.host) return; this.L.v++; this.room.direct({ k: 'lobby', L: this.L }); this.on.lobby(this.L); }
  /* change my own choices, or (host only) the match settings */
  set(o) { Object.assign(this.me, o); if (this.host) { Object.assign(this.mySeat(), o); this.publish(); } else this.room.direct({ k: 'me', o }); }
  setCfg(o) { if (!this.host) return; const c = this.L.cfg, was = c.mode + (c.mode === 'dogfight' && c.ffa); Object.assign(c, o); if (was !== c.mode + (c.mode === 'dogfight' && c.ffa)) this.sides(); for (const s of this.L.seats) if (s.pid !== 'host') s.ready = false; this.publish(); }
  sides() { const c = this.L.cfg; if (c.mode === 'dogfight' && c.ffa) return; this.L.seats.forEach((s, i) => { s.team = i % 2; }); }
  /* ------------------------------ messages ------------------------------ */
  message(d, p) {
    if (!d || typeof d !== 'object') return; this.seen.set(this.host ? p : 'host', performance.now());
    if (this.host) {
      if (d.k === 'hi') { if (d.v !== VERSION) { this.room.direct({ k: 'no', why: 'version' }, p); return; } const nm = String(d.me && d.me.name || 'Player').slice(0, 14); let s = this.L.seats.find(q => q.tok === d.tok && q.pid !== 'host'); if (s) { s.pid = p; s.off = false; } else { if (this.L.seats.length >= SEATS) { this.room.direct({ k: 'no', why: 'full' }, p); return; } s = { pid: p, tok: String(d.tok).slice(0, 12), name: this.unique(nm), nation: d.me.nation, load: d.me.load === 'torp' ? 'torp' : 'std', type: this.L.cfg.mode === 'base' ? 'bomber' : 'fighter', team: this.L.seats.filter(q => q.team === 0).length > this.L.seats.filter(q => q.team === 1).length ? 1 : 0, ready: false }; this.L.seats.push(s); } this.publish(); this.on.say(s.name + ' is in the room.'); if (this.L.playing && this.game) this.lateJoin(s); return; }
      const s = this.L.seats.find(q => q.pid === p); if (!s) return;
      if (d.k === 'me' && d.o) { if (d.o.type !== undefined && !['fighter', 'bomber', 'heavy', 'gunner'].includes(d.o.type)) delete d.o.type; for (const k of ['name', 'nation', 'type', 'load', 'ready', 'team']) if (d.o[k] !== undefined) s[k] = k === 'name' ? this.unique(String(d.o[k]).slice(0, 14), s) : d.o[k]; this.publish(); }
      else if (d.k === 'c' && this.game && this.game.match) { const e = this.game.world.ents.find(e => e && e.pid === p && e.human); if (e) this.game.match.handle(e.id, d.c); }
      else if (d.k === 'loaded') { this.ready.add(p); if (this.started && this.game && this.game.match) this.room.direct({ k: 'ev', l: [this.game.match.state(), ...(this.game.world.over ? [this.game.world.over] : [])] }, p); if (this.onReady) this.onReady(); }
    } else {
      if (d.k === 'lobby') { const was = this.L; this.L = d.L; const s = this.mySeat(); if (s) this.me = { name: s.name, nation: s.nation, type: s.type, load: s.load }; this.on.lobby(this.L, was); } else if (d.k === 'no') { this.on.lost(d.why === 'full' ? 'That room already has ' + SEATS + ' players.' : d.why === 'version' ? 'The host has a different version of the game. Both of you: reload the page.' : 'The host said no.'); }
      else if (d.k === 'start') this.on.start(d); else if (d.k === 'ev' && this.game) { this.got = true; for (const v of d.l) this.game.world && this.game.world.apply(v); } else if (d.k === 'back') this.on.back();
    }
  }
  unique(n, self) { let s = n || 'Player', i = 2; while (this.L.seats.some(q => q !== self && q.name === s)) s = n.slice(0, 11) + ' ' + i++; return s; }
  gone(p) { const s = this.L && this.L.seats.find(q => q.pid === p); this.ready.delete(p); if (this.onReady) this.onReady(); if (!s) return; if (this.game && this.game.match && this.L.playing) { const e = this.game.world.ents.find(e => e && e.pid === p && e.human); if (e) { e.pid = null; e.lostTok = s.tok; this.game.match.leave(e.id, this.L.cfg.fill || this.game.world.ents.filter(q => q && q.team === e.team && !q.gone).length < 2); } } else this.on.say(s.name + ' left the room.'); this.L.seats = this.L.seats.filter(q => q !== s); this.publish(); if (this.via && this.L.playing && this.L.seats.length < 2) this.alone(); }
  /* somebody shows up while a match is on: give them their old spot, or a computer's */
  lateJoin(s) { const w = this.game.world, E = w.ents.filter(e => e && !e.human && !e.out), e = E.find(e => e.lostTok === s.tok) || E.find(e => e.gone) || E.find(e => e.bot); if (!e || w.over) return; if (e.lostTok !== s.tok) e.from = [e.k, e.d, e.downN, e.crashN, e.bombN, e.bombHitN]; /* taking over a computer: its score so far is not theirs */ e.pid = s.pid; s.team = e.team; this.game.match.take(e.id, { name: s.name, nation: s.nation }); e.pickN = s.nation; e.pickY = e.team === 0 && w.cfg.mode === 'base' || w.cfg.mode === 'dogfight' ? s.type : e.pickY; e.pickL = s.load === 'torp' ? 'torp' : 'std'; this.room.direct({ k: 'start', cfg: w.cfg, roster: w.ents.map(q => ({ name: q.name, nation: q.nation, type: q.type, team: q.team, human: q.human, bot: q.bot, diff: q.diff, from: q.from, load: q.pickL })), you: e.id }, s.pid); }
  /* ------------------------------ starting ------------------------------ */
  launch() { const L = this.L, roster = makeRoster(L.cfg, L.seats), cfg = finalCfg(L.cfg, roster); L.playing = true; this.started = false; this.ready.clear(); roster.forEach((r, i) => { if (r.pid && r.pid !== 'host') this.room.direct({ k: 'start', cfg, roster: roster.map(q => ({ ...q, pid: undefined, tok: undefined })), you: i }, r.pid); }); this.publish(); return { cfg, roster, you: roster.findIndex(r => r.pid === 'host') }; }
  /* hold the start until everyone has the map, but not forever */
  async everyone(ms = 25000) { const need = () => this.L.seats.filter(s => s.pid !== 'host' && !this.ready.has(s.pid)).length; if (need()) await new Promise(r => { const t = setTimeout(r, ms); this.onReady = () => { if (!need()) { clearTimeout(t); r(); } }; }); this.onReady = null; }
  attach(game) { this.game = game; this.q = []; this.synced = false; this.pings = []; this.got = false; const n = performance.now(); for (const k of this.seen.keys()) this.seen.set(k, n + 4000); }
  /* a dropped connection can take a minute to notice on its own, so go by silence instead */
  silence() { const n = performance.now(), room = this.room; if (this.host) { for (const s of [...this.L.seats]) if (s.pid !== 'host' && this.ready.has(s.pid) && n - (this.seen.get(s.pid) || n) > 7000) { const p = s.pid; this.seen.delete(p); this.gone(p); room.drop(p); } } else if (n - (this.seen.get('host') || n) > 12000) this.on.lost('The host left or the connection dropped.'); }
  /* guests hold until the host says go */
  async first(ms = 40000) { const t = performance.now(); while (this.room && !this.got && performance.now() - t < ms) await new Promise(r => setTimeout(r, 60)); }
  loaded() { if (!this.host && this.room) this.room.direct({ k: 'loaded' }); }
  claim(c) { if (this.room) this.room.direct({ k: 'c', c }); }
  event(v) { this.q.push(v); }
  backToRoom() { if (this.host) { this.L.playing = false; this.via = false; this.L.seats.forEach(s => { s.ready = false; }); this.room.direct({ k: 'back' }); this.publish(); } }

  /* ------------------------------ every step ------------------------------ */
  tick(dt) {
    const w = this.game && this.game.world; if (!w || !this.room) return; this.sendT += dt; this.evT += dt; this.pingT -= dt; const me = w.player; if ((this.seenT -= dt) < 0) { this.seenT = 1; this.silence(); if (!this.room) return; }
    if (this.host) {
      if (this.q.length && this.evT > .03) { this.evT = 0; const l = this.q; this.q = []; for (const p of this.ready) this.room.direct({ k: 'ev', l }, p); }
      if (this.sendT >= NET.send) { this.sendT %= NET.send; this.hT = (this.hT || 0) + 1; const A = w.ents.filter(e => e && e.alive && !e.gone); if (this.hT % 2 === 0) for (const e of A) if (w.owns(e)) { e.hist.push({ t: w.t, p: e.p.clone() }); if (e.hist.length > 40) e.hist.shift(); } for (const p of this.ready) { const L = A.filter(e => e.pid !== p), b = new ArrayBuffer(6 + L.length * SZ), D = new DataView(b); D.setUint8(0, 2); D.setUint8(1, L.length); D.setFloat32(2, w.t); L.forEach((e, i) => { const own = w.owns(e); e.owned = own; if (own || !e.raw) pack(D, 6 + i * SZ, e, w.t); else { const r = e.raw; pack(D, 6 + i * SZ, { id: e.id, kind: e.kind, lf: e.lf, flags: r.f, thr: r.thr, cr: r.cr, p: r.p, v: r.v, q: r.q, w: r.w, yaw: r.yaw, pitch: r.pitch, rk: e.rk, bm: e.bm }, r.t); } }); this.room.fast(b, p); } }
    } else {
      if (this.pingT <= 0) { this.pingT = this.pings.length < 5 ? .15 : 1; const b = new ArrayBuffer(9), D = new DataView(b); D.setUint8(0, 3); D.setFloat64(1, performance.now()); this.room.fast(b); }
      if (this.sendT >= NET.send && me && me.alive) { this.sendT %= NET.send; me.owned = true; const b = new ArrayBuffer(1 + SZ), D = new DataView(b); D.setUint8(0, 1); pack(D, 1, me, w.t); this.room.fast(b); }
    }
  }
  bytes(b, p) {
    if (!(b instanceof ArrayBuffer) || !b.byteLength) return; this.seen.set(this.host ? p : 'host', performance.now()); const D = new DataView(b), k = D.getUint8(0), w = this.game && this.game.world;
    if (k === 3 && this.host) { const o = new ArrayBuffer(14), E = new DataView(o); E.setUint8(0, 4); E.setFloat64(1, D.getFloat64(1)); E.setFloat32(9, w ? w.t : 0); E.setUint8(13, w && this.started ? 1 : 0); this.room.fast(o, p); return; }
    if (!w) return;
    if (k === 1 && this.host && b.byteLength >= 1 + SZ) { const s = unpack(D, 1), e = w.ents[s.id]; if (e && e.pid === p && s.t < w.t + 1.5) { if (!feed(w, e, s, true)) { const l = e.buf[e.buf.length - 1]; e.bad = (e.bad || 0) + 1; if (e.bad > 12) { e.bad = 0; e.buf.length = 0; } else if (l) this.room.direct({ k: 'ev', l: [{ e: 'fix', id: e.id, p: l.p.toArray(), v: l.v.toArray() }] }, p); } else e.bad = 0; } }
    else if (k === 2 && !this.host) { const n = D.getUint8(1); for (let i = 0; i < n && 6 + (i + 1) * SZ <= b.byteLength; i++) { const s = unpack(D, 6 + i * SZ); if (s.id !== w.me) feed(w, w.ents[s.id], s); } }
    else if (k === 4 && !this.host && D.getUint8(13)) { const rtt = performance.now() - D.getFloat64(1), at = D.getFloat32(9) + rtt / 2000; this.pings.push([rtt, at - w.t]); if (this.pings.length > 12) this.pings.shift(); this.ping = Math.round(this.pings.reduce((a, q) => a + q[0], 0) / this.pings.length); const best = this.pings.reduce((a, q) => q[0] < a[0] ? q : a), off = rtt <= best[0] * 1.25 + 4 ? at - w.t : 0; if (!this.synced || Math.abs(off) > .4) { w.t += off; this.synced = true; this.pings.length = 0; } else w.t += clamp(off, -.02, .02); }
  }
}
