/* Keeping up to 8 devices in the same battle.
 *
 * The host is only a timekeeper. Ten times a second it sends everyone a "turn": a number plus whatever orders came in. Every
 * device then works out that step of the battle by itself (sim.js). Soldiers are never sent, so 1,600 cost the same as 16.
 * A slow device or a bad connection holds up nobody else: it falls behind, then hurries to catch up.
 *
 * Messages, all through the shared Koehl room:
 *   hi  guest -> host   "I'm here", with the version of the rules
 *   go  host -> guest   which army is yours, and the settings of the battle
 *   z   host -> guest   the whole battle packed up (about 45 KB, in small pieces). Only for joining late or repairing
 *   o   guest -> host   orders
 *   t   host -> all     a turn: [number, orders]
 *   c   guest -> host   once a second, a checksum: [step, number]. If it differs from the host's, that device is repaired
 */
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(require('./sim.js')); else root.FSNet = make(root.FSSim); })(typeof self !== 'undefined' ? self : this, function (S) {
  'use strict';
  const STEP = 1000 / S.TPS, CHECK = 10, PIECE = 6000;
  const clock = () => performance.now();

  /* room = null means playing alone. Then this is just the host with nobody listening. */
  function create(o) {
    const host = o.role !== 'guest', room = o.room || null, H = {};
    const me = { host, room, seat: host ? 0 : -1, sim: null, opt: null, alpha: 0, ready: false, seats: new Map(), waiting: false, version: true,
      stats: { delays: [], checks: 0, drifts: 0, repairs: 0, behind: 0, buffer: 0, bytes: 0, turns: 0 } };
    const st = me.stats, late = [], sent = [], sums = new Map(), off = [];
    let queue = new Map(), pend = [], t0 = 0, made = 0, play = 0, last = 0, due = null, got = 0, parts = null, asked = 0, stopped = false;
    const on = (t, f) => { if (room) off.push(room.on(t, f)); }, emit = (t, d) => { if (room) room.emit(t, d); };
    const tell = (k, v) => { if (o[k]) o[k](v, me); };

    function begin(opt) { me.opt = opt; me.sim = S.create(opt); queue.clear(); sums.clear(); sent.length = 0; tell('onBattle', me.sim); }
    function step(list) {
      tell('beforeStep'); const now = clock(); me.sim.step(list); const T = me.sim.tick;
      for (const x of list) if (x[0] === me.seat && sent.length) { st.delays.push(now - sent.shift()); if (st.delays.length > 400) st.delays.shift(); }
      if (T % CHECK === 0) { const h = me.sim.hash(); if (host) { sums.set(T, h); sums.delete(T - CHECK * 30); } else emit('c', [T, h]); me.lastSum = [T, h]; }
      tell('afterStep');
    }

    /* ---------- host ---------- */
    function hostTurn() { listen(); const list = pend.splice(0, 200); made++; st.turns++; emit('t', [made, list]); step(list); }
    function bringUp(peer, why) {   // pack up the battle for one device and send it in pieces, a few per turn, so the turns are never held up
      const seat = me.seats.get(peer), pack = me.sim.save(), n = Math.ceil(pack.length / PIECE), id = me.sim.tick + '-' + (Math.random() * 1e6 | 0);
      emit('go', { to: peer, v: S.VERSION, opt: me.opt, seat, id, tick: me.sim.tick, n, why }); let i = 0;
      (function next() { if (stopped || !me.seats.has(peer)) return; for (let k = 0; k < 2 && i < n; k++, i++) emit('z', { to: peer, id, i, d: pack.slice(i * PIECE, (i + 1) * PIECE) }); if (i < n) setTimeout(next, 30); })();
    }
    /* Every device sends a checksum once a second, so silence means trouble. After 5 quiet seconds the host looks after that army.
     * If the device is heard again and nobody took its place, it gets its army back. */
    const heard = new Map(), away = new Map(), QUIET = 5000;
    function hear(peer) { heard.set(peer, clock()); if (!away.has(peer)) return; const s = away.get(peer); away.delete(peer); if (![...me.seats.values()].includes(s)) { me.seats.set(peer, s); tell('onSeats'); } }
    function listen() { const now = clock(); for (const [p, s] of me.seats) if (now - (heard.get(p) || now) > QUIET) { me.seats.delete(p); away.set(p, s); tell('onSeats'); } }
    if (host) {
      on('hi', m => {
        if (m.isMe || !me.sim) return; const d = m.data || {};
        if (d.v !== S.VERSION) { emit('go', { to: m.peer, v: S.VERSION }); return; }
        hear(m.peer); if (!me.seats.has(m.peer)) { const taken = new Set(me.seats.values()); let s = 1; while (taken.has(s) && s < me.opt.armies) s++; if (s >= me.opt.armies) return; me.seats.set(m.peer, s); tell('onSeats'); }
        bringUp(m.peer, 'join');
      });
      on('o', m => { if (m.isMe) return; hear(m.peer); const s = me.seats.get(m.peer); if (s == null || !Array.isArray(m.data)) return; for (const x of m.data.slice(0, 20)) if (Array.isArray(x) && x[0] === s && pend.length < 400) pend.push(x); });
      on('c', m => {
        if (m.isMe) return; hear(m.peer); if (!me.seats.has(m.peer) || !Array.isArray(m.data)) return; const [T, h] = m.data, mine = sums.get(T); if (mine === undefined) return;
        st.checks++; if (mine !== h) { st.drifts++; const now = clock(); if (now - (H[m.peer] || -1e9) > 4000) { H[m.peer] = now; st.repairs++; tell('onDrift', { peer: m.peer, tick: T }); bringUp(m.peer, 'repair'); } }
        else tell('onAgree', { seat: me.seats.get(m.peer), tick: T });
      });
      if (room) off.push(room.onPeers(ch => { for (const p of ch.left) { away.delete(p.peer); heard.delete(p.peer); if (me.seats.delete(p.peer)) tell('onSeats'); } }));
    }

    /* ---------- guest ---------- */
    function hello() { asked = clock(); emit('hi', { v: S.VERSION }); }
    if (!host) {
      const mine = m => m.data && myId() === m.data.to;
      const myId = () => { const p = room.peers().find(q => q.isMe); return p && p.peer; };
      on('go', m => { if (!mine(m)) return; const d = m.data; if (d.v !== S.VERSION) { me.version = false; tell('onVersion'); return; }
        const q = d.opt, ok = (v, a, b) => Number.isInteger(v) && v >= a && v <= b; if (!q || !ok(q.armies, 1, 8) || !ok(q.per, 1, 2000) || !ok(d.n, 1, 400) || !ok(d.seat, 0, 7)) return;
        parts = { id: d.id, n: d.n, list: [], have: 0, opt: d.opt, tick: d.tick, why: d.why }; me.seat = d.seat; });
      on('z', m => {
        if (!mine(m) || !parts || m.data.id !== parts.id || parts.list[m.data.i] !== undefined) return; parts.list[m.data.i] = m.data.d; if (++parts.have < parts.n) return;
        const p = parts; parts = null; const same = me.sim && JSON.stringify(me.opt) === JSON.stringify(p.opt), keep = new Map(queue);
        if (!same) begin(p.opt);
        if (!me.sim.load(p.list.join(''))) { hello(); return; }
        queue = keep; for (const n of queue.keys()) if (n <= me.sim.tick) queue.delete(n);
        sent.length = 0; play = me.sim.tick; if (p.why === 'repair') st.repairs++; me.ready = true; tell('onReady', p.why);
      });
      on('t', m => {
        if (m.isMe || !Array.isArray(m.data)) return; const n = m.data[0], now = clock(); queue.set(n, m.data[1] || []); got = Math.max(got, n); st.turns++;
        if (queue.size > 1200) queue.delete(queue.keys().next().value);
        // When do turns get here, give or take? Play just late enough that 9 in 10 are already here. The odd straggler causes a
        // tiny pause, which nobody notices. Waiting for every straggler would make all orders feel slow.
        const d = now - n * STEP; if (late.length && Math.abs(d - late[late.length - 1]) > 3000) late.length = 0; late.push(d); if (late.length > 80) late.shift();
        if (due === null || late.length < 12 || n % 5 === 0) { const q = [...late].sort((a, b) => a - b), k = Math.floor((q.length - 1) * 0.9); st.buffer = q[k] - q[0]; due = q[k] + 5; }
      });
      off.push(room.onConnection(v => { me.waiting = !v; if (v) hello(); }));
    }

    /* ---------- both: call this as often as possible (every picture, and from a timer) ---------- */
    me.pump = function () {
      if (stopped || !me.sim) { if (!host && !me.sim && clock() - asked > 4000) hello(); return; }
      const now = clock();
      if (host) {
        if (!last) { t0 = now - made * STEP; } let want = (now - t0) / STEP;
        if (want - made > 12) { t0 = now - (made + 3) * STEP; want = made + 3; }   // this device was asleep. Carry on from here
        while (made < Math.floor(want)) hostTurn();
        me.alpha = want - Math.floor(want); last = now; return;
      }
      if (!me.ready) { if (now - asked > 6000 && !parts) hello(); return; }
      const dt = last ? Math.min(now - last, 250) : 0; last = now;
      const goal = (now - (due === null ? now : due)) / STEP, gap = goal - play; st.behind = got - me.sim.tick;
      play += dt / STEP * (gap > 0.15 ? 1.12 : gap < -0.15 ? 0.9 : 1); if (gap > 4 || gap < -8) play = goal;
      const stop = now + 10; while (me.sim.tick < Math.floor(play) && queue.has(me.sim.tick + 1)) { const n = me.sim.tick + 1, l = queue.get(n); queue.delete(n); step(l); if (clock() > stop) break; }
      if (me.sim.tick < Math.floor(play)) { if (play - me.sim.tick > 1) play = me.sim.tick + 1; if (!queue.has(me.sim.tick + 1) && got > me.sim.tick + 5 && now - asked > 4000) hello(); }
      me.alpha = Math.max(0, Math.min(1, play - me.sim.tick));
    };
    me.order = function (list) {   // orders from the person at this device. As late as possible is as fair as possible
      if (!list.length || !me.sim) return; const now = clock(); for (let i = 0; i < list.length; i++) sent.push(now);
      if (host) pend.push(...list); else if (me.ready) emit('o', list); else sent.length = 0;
    };
    me.orderFor = list => { if (host) pend.push(...list); };   // orders of armies the host looks after
    me.start = opt => { begin(opt); made = 0; last = 0; play = 0; me.ready = true; for (const p of me.seats.keys()) bringUp(p, 'join'); };
    me.stop = () => { stopped = true; off.forEach(f => { try { f(); } catch (e) { } }); };
    if (!host) hello();
    return me;
  }
  return { create };
});
