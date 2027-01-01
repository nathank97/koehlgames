/* Keeping up to 8 devices in the same battle.
 *
 * The host is only a timekeeper. Ten times a second it sends everyone a "turn": a number plus whatever orders came in. Every
 * device then works out that step of the battle by itself (sim.js). Soldiers are never sent, so 1,600 cost the same as 16.
 * A slow device or a bad connection holds up nobody else: it falls behind, then hurries to catch up.
 *
 * Messages, all through the shared Koehl room:
 *   hi  guest -> host   "I'm here", with the version of the rules and who this is
 *   go  host -> guest   which army is yours, and the settings of the battle
 *   z   host -> guest   the whole battle packed up (about 45 KB, in small pieces). Only for joining late or repairing
 *   o   guest -> host   orders
 *   t   host -> all     a turn: [number, orders, which battle]
 *   c   guest -> host   once a second, a checksum: [step, number, which battle]. If it differs from the host's, that device is repaired
 *   k   guest -> host   "still here", when there has been nothing else to say for a second
 *
 * The fast lane. The room delivers everything strictly in order, so on a phone connection one lost packet holds up all that
 * follows for half a second or more. So this file opens a second, looser channel on the same connection. Every packet on it
 * repeats the last few turns (and any older ones, or orders, the other side has not confirmed), so a lost packet costs a tenth
 * of a second. It is kept small, about 2 KB a second each way, because phone connections choke when too much is pushed through.
 * If a device has no fast lane, its turns go through the room instead and the game still works.
 *
 * One device can have several connections at once. A phone that changes networks often loses its line to the matchmaking service
 * too, and when that comes back the room opens a second connection next to a good one. So never count on "the" connection:
 * both sides use the one they last heard something on, and say who they are again and again.
 */
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(require('./sim.js'), require('./data.js')); else root.FSNet = make(root.FSSim, root.FSData); })(typeof self !== 'undefined' ? self : this, function (S, D) {
  'use strict';
  const STEP = 1000 / S.TPS, CHECK = 10, PIECE = 1000;
  const clock = () => performance.now();

  /* The packed battle is squeezed to half its size when both browsers can do that */
  const canSqueeze = typeof CompressionStream !== 'undefined' && typeof DecompressionStream !== 'undefined';
  async function through(text, stream) {
    const raw = atob(text), a = new Uint8Array(raw.length); for (let i = 0; i < a.length; i++) a[i] = raw.charCodeAt(i);
    const out = new Uint8Array(await new Response(new Blob([a]).stream().pipeThrough(stream)).arrayBuffer()); let s = ''; for (let i = 0; i < out.length; i += 8190) s += btoa(String.fromCharCode.apply(null, out.subarray(i, i + 8190))); return s;
  }

  /* How every try to connect went, for the test readings. Only what kind of addresses there were, never the addresses:
   * host = on the same network, srflx = found from outside, relay = through a helper */
  const tries = [], count = (o, k) => { o[k] = (o[k] || 0) + 1; };
  function follow(pc) {
    const t0 = clock(), t = { at: Math.round(t0 / 1000), mine: {}, theirs: {}, state: 'new', secs: 0 }, out = [new Set(), new Set()]; tries.push(t); if (tries.length > 12) tries.shift();
    const note = (o, c, i) => { const m = / ([\da-f.:]+|\S+\.local) \d+ typ (\w+)/i.exec(c || ''); if (!m) return; count(o, m[2]); if (m[2] === 'srflx') out[i].add(m[1]); if (out[0].size && out[1].size) t.sameNetwork = [...out[0]].some(a => out[1].has(a)); };
    pc.addEventListener('icecandidate', e => { if (e.candidate) note(t.mine, e.candidate.candidate, 0); }); const add = pc.addIceCandidate; pc.addIceCandidate = function (c) { try { note(t.theirs, c && c.candidate, 1); } catch (_) { } return add.apply(pc, arguments); };
    pc.addEventListener('icecandidateerror', e => { const k = e.errorCode + ' ' + String(e.url || '').replace(/\?.*$/, ''); t.errors = t.errors || {}; if (t.errors[k] || Object.keys(t.errors).length < 6) count(t.errors, k); });
    for (const k of ['connectionstatechange', 'iceconnectionstatechange']) pc.addEventListener(k, () => { t.state = pc.connectionState; t.secs = Math.round((clock() - t0) / 100) / 10; });
  }
  const links = [];   // every connection the room opens: { pc, ch }. The room script never notices
  (function watch(g) {
    const R = g.RTCPeerConnection; if (!R) return;
    const W = function (cfg, x) {
      const pc = new R(cfg, x), l = { pc, ch: null, peer: null, at: -1e9, born: clock(), when: new Map() }; for (let i = links.length - 1; i >= 0; i--) if (links[i].pc.connectionState === 'closed') links.splice(i, 1);
      try { l.ch = pc.createDataChannel('fast', { negotiated: true, id: 77, ordered: false, maxRetransmits: 0 }); l.ch.onmessage = e => { let d = null; try { d = JSON.parse(e.data); } catch (_) { return; } if (d && lane) lane(l, d); }; } catch (_) { }
      try { follow(pc); } catch (_) { } links.push(l); return pc;
    };
    W.prototype = R.prototype; if (R.generateCertificate) W.generateCertificate = R.generateCertificate.bind(R); g.RTCPeerConnection = W;
  })(typeof window !== 'undefined' ? window : {});
  let lane = null;
  const ready = l => l && l.ch && l.ch.readyState === 'open' && l.ch.bufferedAmount < 6000, post = (l, d) => { try { l.ch.send(JSON.stringify(d)); } catch (_) { } };

  /* room = null means playing alone. Then this is just the host with nobody listening. */
  /* the settings of a battle come from somebody else's device, so look before using them */
  const int = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;
  const sound = q => !!q && int(q.seed, 0, 4294967295) && int(q.map, 1280, 7168) && q.map % 64 === 0 && int(q.people, 1, D.PEOPLE) && (q.land === undefined || int(q.land, 0, D.LANDS.length - 1)) && (q.river === undefined || int(q.river, 0, 1)) && (q.mode === undefined || q.mode === 0 || q.mode === 1 && int(q.len, 0, D.LENGTHS.length - 1) && int(q.rich, 0, D.RICH.length - 1)) && Array.isArray(q.players) && int(q.players.length, 1, D.SEATS)
    && q.players.every(p => p && int(p.nation, 0, D.NATIONS.length - 1) && int(p.mix, 0, D.NATIONS[p.nation].armies.length - 1) && int(p.team, 0, 7) && int(p.color, 0, 7) && int(p.brain, 0, 3) && int(p.men, 0, D.MOST) && (p.gift === undefined || int(p.gift, 0, D.GIFTS.length - 1))) && q.players.reduce((n, p) => n + (q.mode ? Math.max(D.LOWEST, p.men || q.people) : D.heads(D.army(p.nation, p.mix, q.people, p.men))), 0) <= D.MOST + 200;

  /* o.sim: carry on with a battle that is already going (another device was the host until now) */
  function create(o) {
    const host = o.role !== 'guest', H = {}; let room = o.room || null;
    const me = { host, get room() { return room; }, seat: o.seat !== undefined ? o.seat : host ? 0 : -1, sim: null, opt: null, paused: false, who: o.who || '', alpha: 0, ready: false, seats: new Map(), waiting: false, version: true,
      stats: o.stats || { delays: [], own: [], gaps: [], gapMax: 0, checks: 0, drifts: 0, repairs: 0, joins: 0, lost: 0, behind: 0, buffer: 0 } };
    const born = clock(), st = me.stats, late = [], sent = [], given = [], sums = new Map(), off = [];
    let queue = new Map(), pend = [], open = [], seq = 0, t0 = 0, made = 0, play = 0, last = 0, due = null, got = 0, parts = null, asked = 0, said = 0, stuck = 0, heardT = 0, battle = 0, coming = 0, stopped = false;
    const on = (t, f) => { if (room) off.push(room.on(t, f)); }, emit = (t, d) => { if (room) room.emit(t, d); };
    const tell = (k, v) => { if (o[k]) o[k](v, me); };

    function begin(opt) { Object.assign(st, { delays: [], own: [], gaps: [], gapMax: 0, checks: 0, drifts: 0, repairs: 0 }); me.opt = opt; me.sim = S.create(opt); queue.clear(); sums.clear(); sent.length = 0; tell('onBattle', me.sim); }
    function step(list) {
      tell('beforeStep'); const now = clock(); me.sim.step(list); const T = me.sim.tick;
      for (const x of list) if (x[0] === me.seat && sent.length) { const d = now - sent.shift(); if (typeof document === 'undefined' || !document.hidden) { const l = host ? st.own : st.delays; l.push(d); if (l.length > 400) l.shift(); } }
      if (T % CHECK === 0) { const h = me.sim.hash(); if (host) { sums.set(T, h); sums.delete(T - CHECK * 30); } else { emit('c', [T, h, battle]); said = now; } me.lastSum = [T, h]; }
      tell('afterStep');
    }

    /* ---------- host ---------- */
    const book = new Map(), acks = new Map(), seqs = new Map(), able = new Map();   // recent turns, how far each device got, the last order taken from it
    const laneOf = (p, ms) => { let b = null; for (const l of links) if (l.peer === p && ready(l) && clock() - l.at < ms && (!b || l.at > b.at)) b = l; return b; }, laneTo = p => laneOf(p, 1500);
    function hostTurn() {
      listen(); const list = pend.splice(0, 200); made++; book.set(made, list); book.delete(made - 300);
      let all = me.seats.size > 0; for (const p of me.seats.keys()) if (!laneTo(p)) all = false; if (!all) emit('t', [made, list, battle]);   // somebody has no fast lane: use the room
      hostLane(); step(list);
    }
    function hostLane() {   // to every device: the last 3 turns, or from the oldest one it seems to have missed
      const now = clock();
      for (const l of links) {
        if (!l.peer || !me.seats.has(l.peer) || laneOf(l.peer, 4000) !== l) continue; const a = acks.get(l.peer); if (a === undefined) continue; let from = Math.max(a + 1, made - 2);
        for (let n = a + 1; n < from; n++) if (now - (l.when.get(n) || -1e9) > 500) { from = n; break; }
        const t = []; for (let n = from; n <= made && t.length < 12; n++) { t.push(book.get(n) || []); l.when.set(n, now); } l.when.delete(made - 300); post(l, { n: from, t, m: made, b: battle, q: seqs.get(l.peer) || 0 });
      }
    }
    function takeOrders(peer, seq, list) {   // the same orders can arrive twice, or late. Take each once, in turn
      const s = me.seats.get(peer); if (s == null || !Array.isArray(list) || seq !== (seqs.get(peer) || 0) + 1) return; seqs.set(peer, seq);
      for (const x of list.slice(0, 20)) if (Array.isArray(x) && x[0] === s && pend.length < 400) pend.push(x);
    }
    /* Pack up the battle for one device and send it in small pieces. On the fast lane, pieces that got lost are simply sent again.
     * Without one they go through the room, a few at a time, so everybody still gets their turns in between. */
    const jobs = new Map(), turns = new Map();
    async function bringUp(peer, why) {   // asked again meanwhile? Then only the last answer goes out
      const turn = (turns.get(peer) || 0) + 1; turns.set(peer, turn); let pack = me.sim.save(); const go = { to: peer, v: S.VERSION, opt: me.opt, seat: me.seats.get(peer), id: me.sim.tick + '-' + (Math.random() * 1e6 | 0), battle, tick: me.sim.tick, why, c: 0 }, list = [];
      if (canSqueeze && able.get(peer)) try { pack = await through(pack, new CompressionStream('deflate-raw')); go.c = 1; } catch (_) { }
      if (go.battle !== battle || stopped || turns.get(peer) !== turn) return; for (let i = 0; i < pack.length; i += PIECE) list.push(pack.slice(i, i + PIECE));
      go.n = list.length; acks.set(peer, go.tick); jobs.set(peer, { go, list, left: new Set(list.keys()), when: [], at: clock(), told: 0, t: 0, next: 0 }); emit('go', go);
    }
    function deliver(now) {
      for (const [peer, j] of jobs) {
        if (now - j.t < 45) continue; j.t = now; if (now - j.at > 60000 || !j.left.size) { jobs.delete(peer); continue; } const l = laneTo(peer), id = j.go.id; let k = 0;
        if (l) { if (now - j.told > 250) { j.told = now; post(l, { go: j.go }); } for (const i of j.left) if (now - (j.when[i] || -1e9) < 900) k++; for (const i of [...j.left].sort((a, b) => (j.when[a] || 0) - (j.when[b] || 0) || a - b)) { if (k >= 8) break; if (now - (j.when[i] || -1e9) < 900) continue; j.when[i] = now; post(l, { z: id, i, d: j.list[i] }); k++; } }   // never more than 8 on the way, and those that were never sent go first
        else if (now - j.at > 1200) { while (k++ < 5 && j.next < j.list.length) { emit('z', { to: peer, id, i: j.next, d: j.list[j.next] }); j.next++; } if (j.next >= j.list.length) jobs.delete(peer); }
      }
    }
    /* Every device says something once a second, so silence means trouble. After 5 quiet seconds the host looks after that army.
     * If the device is heard again and nobody took its place, it gets its army back. */
    const heard = new Map(), away = new Map(), whose = new Map(), QUIET = 5000;
    me.hears = since => [...me.seats.keys()].some(p => (heard.get(p) || 0) > since);
    function hear(peer) { heard.set(peer, clock()); if (!away.has(peer)) return; const s = away.get(peer); away.delete(peer); if (![...me.seats.values()].includes(s)) { me.seats.set(peer, s); tell('onSeats'); } }
    function listen() { const now = clock(); for (const [p, s] of me.seats) if (now - (heard.get(p) || now) > QUIET) { me.seats.delete(p); away.set(p, s); tell('onSeats'); } }
    if (host) {
      me.fresh = () => { book.clear(); acks.clear(); jobs.clear(); for (const l of links) l.when.clear(); };
      const wire = () => {
      on('hi', m => {
        if (m.isMe || !me.sim) return; const d = m.data || {};
        if (d.v !== S.VERSION) { emit('go', { to: m.peer, v: S.VERSION }); return; }
        const w = String(d.who || '').slice(0, 20); if (w) { for (const [p, q] of whose) if (q === w && p !== m.peer) { whose.delete(p); away.delete(p); heard.delete(p); jobs.delete(p); acks.delete(p); me.seats.delete(p); } whose.set(m.peer, w); }   // back over a new connection before the old one was given up: the seat moves along
        hear(m.peer); seqs.set(m.peer, Number.isInteger(d.s) ? d.s : 0); able.set(m.peer, !!d.c); const knew = me.seats.has(m.peer); if (!knew) { const s = o.seatFor(d, m.peer); me.seats.set(m.peer, s); tell('onSeats'); }
        if (!knew || !d.fit) bringUp(m.peer, 'join');
      });
      on('o', m => { if (m.isMe) return; hear(m.peer); if (Array.isArray(m.data)) takeOrders(m.peer, m.data[0], m.data[1]); });
      lane = (l, d) => {
        if (typeof d.p === 'string' && d.p !== l.peer) { if (links.some(x => x !== l && x.peer === d.p && ready(x) && clock() - x.at < 1000)) return; l.peer = d.p; l.when.clear(); }   // the same connection can get a new name, but nobody can take a name that is in use
        if (!l.peer) return; const p = l.peer; l.at = clock();
        if (!me.seats.has(p) && !away.has(p)) return; hear(p); if (d.b === battle && Number.isInteger(d.a) && acks.has(p)) acks.set(p, Math.min(made, Math.max(d.a, acks.get(p))));
        const j = jobs.get(p); if (j && Array.isArray(d.h) && d.h[0] === j.go.id && typeof d.h[1] === 'string') if (d.h[1] === 'all') jobs.delete(p); else for (let i = 0; i < d.h[1].length; i++) if (d.h[1][i] === '1') j.left.delete(i);
        if (Array.isArray(d.o)) for (const x of d.o.slice(0, 40)) if (Array.isArray(x)) takeOrders(p, x[0], x[1]);
      };
      on('k', m => { if (!m.isMe) hear(m.peer); });
      on('c', m => {
        if (m.isMe) return; hear(m.peer); if (!me.seats.has(m.peer) || !Array.isArray(m.data) || m.data[2] !== battle) return; const [T, h] = m.data, mine = sums.get(T); if (mine === undefined) return;
        st.checks++; if (mine !== h) { st.drifts++; const now = clock(); if (now - (H[m.peer] || -1e9) > 4000) { H[m.peer] = now; st.repairs++; tell('onDrift', { peer: m.peer, tick: T }); bringUp(m.peer, 'repair'); } }
        else tell('onAgree', { seat: me.seats.get(m.peer), tick: T });
      });
      if (room) off.push(room.onPeers(ch => { for (const p of ch.left) { away.delete(p.peer); heard.delete(p.peer); jobs.delete(p.peer); whose.delete(p.peer); if (me.seats.delete(p.peer)) tell('onSeats'); } }));
      };
      if (room) wire();
      me.attach = q => { room = q; wire(); };   // a match against the computer opens its door
    }

    /* ---------- guest ---------- */
    let asking = -1e9, posts = 0; me.moved = clock();   // moved: when joining last got a step further
    function hello() { if (room.connected()) { if (clock() - asking < 700) return; asking = clock(); } asked = said = clock(); parts = null;   // once is enough: two answers at the same time only get in each other's way
       emit('hi', { v: S.VERSION, c: canSqueeze ? 1 : 0, who: o.who, name: o.name, s: open.length ? open[0][0] - 1 : seq }); }
    if (!host) {
      const mine = m => m.data && myId() === m.data.to;
      const myId = () => { const p = room.peers().find(q => q.isMe); return p && p.peer; };
      let had = null; const past = []; const go = d => { if (!d || d.id !== undefined && (d.id === had || parts && parts.id === d.id || past.includes(d.id))) return; if (d.v !== S.VERSION) { me.version = false; tell('onVersion'); return; }
        if (!sound(d.opt) || !int(d.n, 1, 400) || !int(d.seat, -1, 7)) return;
        if (parts) { past.push(parts.id); if (past.length > 20) past.shift(); } me.moved = clock(); parts = { id: d.id, n: d.n, list: [], have: 0, at: clock(), tick: d.tick, c: d.c, opt: d.opt, battle: d.battle, why: d.why }; me.seat = d.seat; };
      on('go', m => { if (mine(m)) go(m.data); });
      on('z', m => { if (mine(m)) piece(m.data.id, m.data.i, m.data.d); });
      const piece = async (id, i, text) => {
        if (!parts || id !== parts.id || !Number.isInteger(i) || i < 0 || i >= parts.n || typeof text !== 'string' || parts.list[i] !== undefined) return; parts.at = me.moved = clock(); parts.list[i] = text; if (++parts.have < parts.n) return;
        const p = parts; let whole = p.list.join(''); if (p.c) try { whole = await through(whole, new DecompressionStream('deflate-raw')); } catch (_) { whole = ''; }
        if (parts !== p || stopped) return; had = p.id; parts = null; const keep = coming === p.battle ? new Map(queue) : new Map(); if (coming !== p.battle) { coming = p.battle; got = 0; late.length = 0; }
        if (!me.sim || battle !== p.battle) { battle = p.battle; if (me.sim && JSON.stringify(me.opt) === JSON.stringify(p.opt)) sent.length = 0; else begin(p.opt); }
        if (!me.sim.load(whole)) { hello(); return; }
        queue = keep; for (const n of queue.keys()) if (n <= me.sim.tick) queue.delete(n);
        sent.length = 0; st.joins++; play = me.sim.tick; if (p.why === 'repair') st.repairs++; me.ready = true; heardT = heardT || clock(); late.splice(0, late.length - 2); tell('onReady', p.why);
      };
      const turn = (n, list, b, counts) => {
        if (!Number.isInteger(n) || !Array.isArray(list)) return; const now = clock();
        if (b !== coming) { if (b === battle && battle !== coming) return; coming = b; queue.clear(); late.length = 0; got = 0; heardT = 0; if (me.ready && coming !== battle) me.ready = false; }   // a new battle has begun
        if (queue.has(n) || (me.ready && n <= me.sim.tick)) return; queue.set(n, list); if (queue.size > 1200) queue.delete(queue.keys().next().value); if (n <= got) return; got = n;
        if (heardT) { const g = now - heardT; st.gaps.push(g); if (st.gaps.length > 900) st.gaps.shift(); if (g > st.gapMax) st.gapMax = g; } heardT = now;
        // When do turns get here, give or take? Play just late enough that 9 in 10 are already here. The odd straggler causes a
        // tiny pause, which nobody notices. Waiting for every straggler would make all orders feel slow. So after a dropout only
        // the newest turns count, not the pile that is still being sent again.
        if (!counts) return; const d = now - n * STEP; if (late.length && Math.abs(d - late[late.length - 1]) > 3000) late.length = 0; late.push(d); if (late.length > 80) late.shift();
        if (due === null || late.length < 12 || n % 5 === 0) { const q = [...late].sort((a, b) => a - b), k = Math.floor((q.length - 1) * 0.9); st.buffer = q[k] - q[0]; due = q[k] + 5; }
      };
      on('t', m => { if (!m.isMe && Array.isArray(m.data)) turn(m.data[0], m.data[1], m.data[2], true); });
      lane = (l, d) => { l.at = clock(); if (d.go) go(d.go); if (d.z !== undefined) piece(d.z, d.i, d.d); if (Array.isArray(d.t) && Number.isInteger(d.n) && d.t.length <= 12) d.t.forEach((x, i) => turn(d.n + i, x, d.b, d.n + i >= d.m - 1)); if (Number.isInteger(d.q)) while (open.length && open[0][0] <= d.q) open.shift(); };
      let laneT = 0;
      me.guestLane = now => {   // what this device has so far, and any orders the host has not confirmed
        if (!now) laneT = 0; now = clock(); if (now - laneT < (open.length ? 70 : parts ? 95 : 190)) return; const id = myId(), all = links.filter(l => ready(l) && !(me.hold && l.born > me.hold)); if (!id || !all.length) return; laneT = now; const best = all.reduce((a, b) => b.at > a.at ? b : a), use = now - best.at < 1200 ? [best] : all.slice(-3);   // nothing heard lately? Then try them all
        let a = me.ready ? me.sim.tick : parts ? parts.tick : 0; while (queue.has(a + 1)) a++; const h = parts ? [parts.id, Array.from({ length: parts.n }, (_, i) => parts.list[i] === undefined ? '0' : '1').join('')] : had ? [had, 'all'] : undefined;
        const d = { a, b: coming }; if (use.length > 1 || now - best.at > 1200 || now - asked < 3000 || ++posts % 8 === 0) d.p = id; if (open.length) d.o = open.slice(0, 12); if (parts || now - asked < 15000) d.h = h; for (const l of use) post(l, d);
      };
      off.push(room.onConnection(v => { if (!v && me.ready && !me.waiting) { st.lost++; tell('onLost'); } me.waiting = !v; if (!v) return; if (me.ready && links.some(l => ready(l) && clock() - l.at < 1200)) emit('hi', { v: S.VERSION, c: canSqueeze ? 1 : 0, who: o.who, name: o.name, s: open.length ? open[0][0] - 1 : seq, fit: 1 }); else hello(); }));   // fit: the fast lane never stopped, so no need to send the whole battle
    }

    /* ---------- both: call this as often as possible (every picture, and from a timer) ---------- */
    me.pump = function () {
      if (stopped || host && !me.sim) return; const now = clock();
      if (host) {
        if (me.paused) { last = 0; return; } if (!last) { t0 = now - made * STEP; } let want = (now - t0) / STEP;
        if (want - made > 12) { t0 = now - (made + 3) * STEP; want = made + 3; }   // this device was asleep. Carry on from here
        while (made < Math.floor(want)) hostTurn();
        deliver(now); me.alpha = want - Math.floor(want); last = now; return;
      }
      me.guestLane(now); if (now - said > 1000) { said = now; emit('k', 0); }
      if (!me.ready) { if (now - asked > 5000 && !(parts && now - parts.at < 4000)) hello(); return; }
      const dt = last ? Math.min(now - last, 250) : 0; last = now;
      const goal = (now - (due === null ? now : due)) / STEP, gap = goal - play; st.behind = got - me.sim.tick;
      play += dt / STEP * (gap > 0.15 ? 1.12 : gap < -0.15 ? 0.9 : 1); if (gap > 4 || gap < -8) play = goal;
      const stop = now + 10; while (me.sim.tick < Math.floor(play) && queue.has(me.sim.tick + 1)) { const n = me.sim.tick + 1, l = queue.get(n); queue.delete(n); step(l); if (clock() > stop) break; }
      if (me.sim.tick < Math.floor(play)) { if (play - me.sim.tick > 1) play = me.sim.tick + 1; if (!queue.has(me.sim.tick + 1) && got > me.sim.tick + 5 && now - asked > 6000 && now - stuck > 3000) hello(); } else stuck = now;
      me.alpha = Math.max(0, Math.min(1, play - me.sim.tick));
    };
    me.order = function (list) {   // orders from the person at this device. As late as possible is as fair as possible
      if (!list.length || !me.sim) return; const now = clock(); for (let i = 0; i < list.length; i++) sent.push(now); given.push([now, list]); if (given.length > 60) given.shift();
      if (host) pend.push(...list); else if (me.ready) { open.push([++seq, list]); if (open.length > 60) open.shift(); emit('o', [seq, list]); me.guestLane(0); } else sent.length = 0;
    };
    /* orders the others may not have: what the host never confirmed or, on a device that ran the battle alone, everything given lately */
    me.unsent = ms => host ? given.filter(g => clock() - g[0] < ms).map(g => g[1]) : open.map(x => x[1]);
    me.orderFor = list => { if (host) pend.push(...list); };   // orders of armies the host looks after
    me.fresh = me.fresh || (() => { });
    me.start = opt => { battle = 1 + Math.floor(Math.random() * 1e9); pend = []; begin(opt); made = 0; last = 0; play = 0; me.ready = true; me.fresh(); for (const p of me.seats.keys()) bringUp(p, 'join'); };
    Object.defineProperty(me, 'heard', { get: () => heardT || born });   // when the last turn got here
    me.stop = () => { stopped = true; lane = null;  off.forEach(f => { try { f(); } catch (e) { } }); };
    if (o.sim) { me.sim = o.sim; me.opt = o.sim.opt; if (host) { battle = 1 + Math.floor(Math.random() * 1e9); made = me.sim.tick; me.ready = true; } }
    if (!host) hello();
    return me;
  }
  return { create, links, tries: n => tries.filter(t => Object.keys(t.mine).length + Object.keys(t.theirs).length + (t.errors ? 1 : 0)).slice(-n) };
});
