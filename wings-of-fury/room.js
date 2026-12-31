/* Wings of Fury copy of Propwash's room code (which is /shared/koehl-room.js with the slow-join fix), plus two additions
 * for a fast game, both marked ADDED:
 *   room.fast(bytes, peer?) / room.onFast(fn): a second channel that may drop a message but never waits for one.
 *     Positions go here, so one lost packet doesn't freeze everybody. Falls back to the normal channel by itself.
 *   room.direct(data, peer?) / room.onDirect(fn): guest to host, or host to one guest or all, without being relayed.
 *
 * Koehl Games shared online room.
 *
 * Gives every game on this site online play with no server of our own:
 * phones connect to each other directly (WebRTC via PeerJS, MIT licensed,
 * vendored in /shared/peerjs.min.js). The player who hosts is the hub; every
 * message from a guest goes through the host to the other players.
 *
 * Two ways to use it:
 *  1. Claude-artifact style (recommended): include this file, then call
 *       const room = await window.claude.use('room');
 *     exactly as in a Claude artifact. On this site a "Play online" panel
 *     appears (Host / Join by code / Play solo). Solo resolves null, so the
 *     game must work without a room, the same rule artifacts follow.
 *  2. Direct: KoehlRoom.connect('host'|'guest', CODE, gameId) -> Promise<room>
 *     for games that draw their own lobby (Grub Wars does this).
 *
 * The room object matches the artifact room API: emit, on, presence, peers,
 * onPeers, connected, onConnection, join, leave. Not provided: db, user,
 * sample and other capabilities (use() resolves null for them).
 */
(function () {
  'use strict';
  if (window.KoehlRoom) return;
  var SCRIPT_BASE = '/shared/';
  var peerLoad = null;
  function loadPeer() {
    if (window.Peer) return Promise.resolve();
    if (!peerLoad) peerLoad = new Promise(function (res, rej) {
      var s = document.createElement('script');
      s.src = SCRIPT_BASE + 'peerjs.min.js';
      s.onload = res;
      s.onerror = function () { peerLoad = null; rej({ code: 'load-failed' }); };
      document.head.appendChild(s);
    });
    return peerLoad;
  }
  var relayLoad = null;
  function loadRelay() { // our relay, see /shared/koehl-relay.js. Without it we connect as before, so it never fails
    if (!relayLoad) relayLoad = new Promise(function (res) {
      var s = document.createElement('script');
      s.src = SCRIPT_BASE + 'koehl-relay.js';
      s.onload = s.onerror = res; setTimeout(res, 3000);
      document.head.appendChild(s);
    });
    return relayLoad;
  }
  var CH = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  function newCode() { var c = ''; for (var i = 0; i < 4; i++) c += CH[Math.random() * CH.length | 0]; return c; }
  function cleanCode(c) { return String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4); }
  function gameId() {
    var m = document.querySelector('meta[name="koehl-game"]');
    var id = (m && m.content) || location.pathname.split('/').filter(Boolean)[0] || 'game';
    return id.toLowerCase().replace(/[^a-z0-9-]/g, '') || 'game';
  }
  function clone(v) { try { return v === undefined ? undefined : JSON.parse(JSON.stringify(v)); } catch (e) { return undefined; } }
  function later(f) { setTimeout(f, 0); }

  function connect(role, code, game) {
    return Promise.all([loadPeer(), loadRelay()]).then(function () {
      return window.KoehlRelay ? window.KoehlRelay(role) : window.__PEER_OPTS || { debug: 0 };
    }).then(function (opts) {
      return new Promise(function (resolve, reject) {
        game = (game || gameId()).toLowerCase().replace(/[^a-z0-9-]/g, '');
        code = cleanCode(code);
        if (code.length !== 4) { reject({ code: 'bad-code' }); return; }
        var hostId = 'koehl-' + game + '-' + code.toLowerCase();
        var FAST = [], DIRECT = []; /* ADDED */
        function lane(c) { try { var pc = c.peerConnection; if (!pc || c.__fast) return; var ch = pc.createDataChannel('fast', { negotiated: true, id: 77, ordered: false, maxRetransmits: 0 }); ch.binaryType = 'arraybuffer'; ch.onmessage = function (e) { FAST.forEach(function (f) { try { f(e.data, c.peer); } catch (x) { console.error(x); } }); }; c.__fast = ch; } catch (e) {} }
        function quick(c, buf) { var ch = c.__fast; try { if (ch && ch.readyState === 'open') { if (ch.bufferedAmount < 60000) ch.send(buf); } else if (c.open) c.send({ t: 'f', d: buf }); } catch (e) {} }
        function extra(m, peer) { if (m.t === 'f' && m.d) { var b = m.d instanceof ArrayBuffer ? m.d : m.d.buffer ? m.d.buffer.slice(m.d.byteOffset, m.d.byteOffset + m.d.byteLength) : null; if (b) FAST.forEach(function (f) { try { f(b, peer); } catch (x) { console.error(x); } }); return true; } if (m.t === 'd') { DIRECT.forEach(function (f) { try { f(m.d, peer); } catch (x) { console.error(x); } }); return true; } return false; }
        var H = {}, PH = [], CHS = [], conns = new Map(), roster = new Map(), myPres = {};
        var myId = null, done = false, resolved = false, retryT = null, tryT = null, hostConn = null, open = false, lastList = [];

        function sender(peer) { return { peer: peer, isMe: peer === myId, sameTab: peer === myId, kind: 'viewer', guest: false, by: null }; }
        function list() {
          var a = [];
          roster.forEach(function (pr, p) {
            var o = sender(p); o.presence = Object.freeze(Object.assign({}, pr)); o.updatedAt = Date.now();
            a.push(Object.freeze(o));
          });
          return Object.freeze(a);
        }
        function notify() {
          var now = list(), before = {}, after = {};
          lastList.forEach(function (p) { before[p.peer] = 1; });
          now.forEach(function (p) { after[p.peer] = 1; });
          var ch = {
            peers: now,
            joined: now.filter(function (p) { return !before[p.peer]; }),
            left: lastList.filter(function (p) { return !after[p.peer]; }),
            updated: now.filter(function (p) { return before[p.peer]; })
          };
          lastList = now;
          PH.slice().forEach(function (f) { try { f(ch); } catch (e) { console.error(e); } });
        }
        function deliver(topic, data, from) {
          (H[topic] || []).slice().forEach(function (f) {
            var m = sender(from); m.topic = topic; m.data = clone(data);
            try { f(m); } catch (e) { console.error(e); }
          });
        }
        function hostSend(msg, except) {
          conns.forEach(function (c, p) { if (p !== except && c.open) { try { c.send(msg); } catch (e) {} } });
        }
        function hostRoster() {
          var l = []; roster.forEach(function (pr, p) { l.push([p, pr]); });
          hostSend({ t: 'roster', l: l }); notify();
        }
        function setConn(v) { open = v; CHS.slice().forEach(function (f) { try { f(v); } catch (e) {} }); }

        var peer;
        try { peer = role === 'host' ? new Peer(hostId, opts) : new Peer(opts); }
        catch (e) { reject({ code: 'peer-init' }); return; }

        function hostAttach(c) {
          c.on('open', function () { lane(c); conns.set(c.peer, c); roster.set(c.peer, {}); hostRoster(); });
          c.on('data', function (m) {
            if (!m || typeof m !== 'object' || extra(m, c.peer)) return;
            if (m.t === 'pres') { roster.set(c.peer, (m.p && typeof m.p === 'object') ? m.p : {}); hostRoster(); }
            else if (m.t === 'ev' && typeof m.topic === 'string') {
              deliver(m.topic, m.data, c.peer);
              hostSend({ t: 'ev', topic: m.topic, data: m.data, from: c.peer }, c.peer);
            }
          });
          function gone() { if (conns.get(c.peer) === c) { conns.delete(c.peer); roster.delete(c.peer); hostRoster(); } }
          c.on('close', gone); c.on('error', gone);
        }
        function retry() { clearTimeout(retryT); retryT = setTimeout(function () { if (!open && !done && !hostConn) guestConnect(); }, 1200); }
        function guestConnect() {
          if (done || peer.destroyed) return;
          var c = peer.connect(hostId, { reliable: true }); hostConn = c;
          c.on('open', function () { if (hostConn !== c) return; lane(c); setConn(true); try { c.send({ t: 'pres', p: myPres }); } catch (e) {} });
          c.on('data', function (m) {
            if (hostConn !== c || !m || typeof m !== 'object' || extra(m, c.peer)) return;
            if (m.t === 'roster' && Array.isArray(m.l)) {
              roster = new Map();
              m.l.forEach(function (x) { if (Array.isArray(x) && typeof x[0] === 'string') roster.set(x[0], (x[1] && typeof x[1] === 'object') ? x[1] : {}); });
              roster.set(myId, Object.assign({}, myPres)); notify();
            } else if (m.t === 'ev' && typeof m.topic === 'string') {
              deliver(m.topic, m.data, typeof m.from === 'string' ? m.from : hostId);
            }
          });
          function gone() {
            if (hostConn !== c) return; hostConn = null; setConn(false);
            roster = new Map([[myId, Object.assign({}, myPres)]]); notify(); retry();
          }
          c.on('close', gone); c.on('error', gone);
          clearTimeout(tryT); tryT = setTimeout(function () { if (open || done || hostConn !== c) return; hostConn = null; try { c.close(); } catch (e) {} guestConnect(); }, 14000);
        }

        function scoped(prefix) {
          var P = prefix ? prefix + '/' : '';
          return {
            name: prefix || undefined,
            emit: function (topic, data) {
              topic = P + topic;
              if (role === 'host') hostSend({ t: 'ev', topic: topic, data: data, from: myId });
              else if (hostConn && open) { try { hostConn.send({ t: 'ev', topic: topic, data: data }); } catch (e) {} }
              later(function () { deliver(topic, data, myId); });
              return Promise.resolve();
            },
            on: function (topic, fn) {
              topic = P + topic; (H[topic] = H[topic] || []).push(fn);
              return function () { H[topic] = (H[topic] || []).filter(function (x) { return x !== fn; }); };
            },
            presence: function (p) {
              for (var k in p) { if (p[k] == null) delete myPres[k]; else myPres[k] = p[k]; }
              roster.set(myId, Object.assign({}, myPres));
              if (role === 'host') hostRoster();
              else { if (hostConn && open) { try { hostConn.send({ t: 'pres', p: myPres }); } catch (e) {} } notify(); }
              return Promise.resolve();
            },
            peers: function () { return lastList.length ? lastList : list(); },
            onPeers: function (fn) {
              PH.push(fn);
              later(function () { var l = list(); try { fn({ peers: l, joined: l, left: [], updated: [] }); } catch (e) { console.error(e); } });
              return function () { var i = PH.indexOf(fn); if (i >= 0) PH.splice(i, 1); };
            },
            connected: function () { return role === 'host' ? !!(peer.open && !peer.disconnected) : open; },
            onConnection: function (fn) {
              CHS.push(fn); later(function () { try { fn(api.connected()); } catch (e) {} });
              return function () { var i = CHS.indexOf(fn); if (i >= 0) CHS.splice(i, 1); };
            },
            leave: function () { if (!prefix) { done = true; clearTimeout(retryT); try { peer.destroy(); } catch (e) {} } return Promise.resolve(); }
          };
        }
        var api = scoped('');
        api.code = code; api.role = role; api.game = game; api.id = function () { return myId; }; api.hostId = hostId; /* ADDED */
        api.onFast = function (f) { FAST.push(f); return function () { FAST = FAST.filter(function (x) { return x !== f; }); }; };
        api.onDirect = function (f) { DIRECT.push(f); return function () { DIRECT = DIRECT.filter(function (x) { return x !== f; }); }; };
        api.fast = function (buf, peer) { if (role === 'host') conns.forEach(function (c, p) { if (!peer || p === peer) quick(c, buf); }); else if (hostConn && open) quick(hostConn, buf); };
        api.direct = function (d, peer) { if (role === 'host') conns.forEach(function (c, p) { if ((!peer || p === peer) && c.open) { try { c.send({ t: 'd', d: d }); } catch (e) {} } }); else if (hostConn && open) { try { hostConn.send({ t: 'd', d: d }); } catch (e) {} } };
        api.drop = function (peer) { var c = conns.get(peer); if (c) { try { c.close(); } catch (e) {} } };
        api.inviteUrl = location.origin + location.pathname + '#room-' + code;
        api.join = function (name) { return Promise.resolve(scoped('r-' + String(name))); };
        api.canSendToClaudeSession = function () { return Promise.resolve('off'); };
        api.sendToClaudeSession = function () { return Promise.reject({ code: 'claude_unavailable' }); };

        peer.on('open', function (id) {
          myId = id; roster.set(myId, Object.assign({}, myPres)); lastList = list();
          if (role === 'host') setConn(true);
          if (!resolved) { resolved = true; resolve(api); }
          if (role === 'guest') guestConnect();
        });
        peer.on('connection', function (c) { if (role === 'host') hostAttach(c); else { try { c.close(); } catch (e) {} } });
        peer.on('disconnected', function () {
          if (role === 'host' && open) setConn(false);
          if (!done) setTimeout(function () { try { if (!peer.destroyed) peer.reconnect(); } catch (e) {} }, 1000);
        });
        peer.on('open', function () { if (role === 'host' && !open) setConn(true); });
        peer.on('error', function (e) {
          var t = (e && e.type) || 'error';
          if (t === 'peer-unavailable') { if (role === 'guest' && !open) { hostConn = null; api.missing = (api.missing || 0) + 1; retry(); } return; }
          if (!resolved) { resolved = true; try { peer.destroy(); } catch (_) {} reject({ code: t === 'unavailable-id' ? 'code-taken' : t }); }
        });
        setTimeout(function () { if (!resolved) { resolved = true; try { peer.destroy(); } catch (_) {} reject({ code: 'timeout' }); } }, 15000);
      });
    });
  }

  /* ---- "Play online" panel for artifact-style games ---- */
  var CSS = '#kr-ov{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(10,8,6,.55);font:16px/1.45 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#f6efe2}' +
    '#kr-ov .kr-c{background:#241a12;border:2px solid #5a3a22;border-radius:16px;padding:18px;width:100%;max-width:360px;box-shadow:0 12px 40px rgba(0,0,0,.5)}' +
    '#kr-ov h2{margin:0 0 4px;font-size:22px}#kr-ov p{margin:0 0 12px;opacity:.85;font-size:14px}' +
    '#kr-ov button,#kr-chip button{font:inherit;font-weight:700;border:0;border-radius:10px;min-height:44px;padding:6px 14px;cursor:pointer;background:#3f2818;color:#f6efe2}' +
    '#kr-ov button.kr-p{background:#8bd14b;color:#17240a;width:100%}#kr-ov .kr-row{display:flex;gap:8px;margin:10px 0}' +
    '#kr-ov input{flex:1;min-width:0;font:inherit;font-size:18px;font-weight:700;letter-spacing:4px;text-transform:uppercase;background:#140d08;color:#f6efe2;border:2px solid #5a3a22;border-radius:10px;padding:6px 10px;min-height:44px}' +
    '#kr-ov .kr-err{color:#ff9c8a;font-size:14px;min-height:1em;margin:6px 0 0}#kr-ov .kr-solo{width:100%;background:transparent;text-decoration:underline;opacity:.8}' +
    '#kr-chip{position:fixed;left:8px;bottom:8px;z-index:2147482999;display:flex;gap:6px;align-items:center;background:rgba(36,26,18,.92);color:#f6efe2;border-radius:12px;padding:4px 4px 4px 10px;font:600 13px system-ui,sans-serif}' +
    '#kr-chip b{letter-spacing:2px}#kr-chip button{min-height:34px;padding:2px 10px;font-size:13px}';
  function el(html) { var d = document.createElement('div'); d.innerHTML = html; return d.firstChild; }
  function style() { if (!document.getElementById('kr-css')) { var s = document.createElement('style'); s.id = 'kr-css'; s.textContent = CSS; document.head.appendChild(s); } }

  function chip(room) {
    style();
    var c = el('<div id="kr-chip"><span>Room <b></b> · <span class="kr-n">1</span> here</span><button type="button">Invite</button></div>');
    c.querySelector('b').textContent = room.code;
    document.body.appendChild(c);
    room.onPeers(function (ch) { c.querySelector('.kr-n').textContent = ch.peers.length; });
    var btn = c.querySelector('button');
    btn.onclick = function () { invite(room, btn); };
  }
  function invite(room, btn) {
    var url = room.inviteUrl, text = 'Join my game on Koehl Games (room ' + room.code + '): ' + url;
    var done = function (t) { if (btn) { btn.textContent = t; setTimeout(function () { btn.textContent = 'Invite'; }, 2500); } };
    if (navigator.share) { navigator.share({ title: document.title, text: text, url: url }).catch(function () {}); return; }
    if (navigator.clipboard) navigator.clipboard.writeText(text).then(function () { done('Copied!'); }, function () { prompt('Send this link:', url); });
    else prompt('Send this link:', url);
  }

  var pickerP = null;
  function picker() {
    if (pickerP) return pickerP;
    pickerP = new Promise(function (resolve) {
      function start() {
        style();
        var hash = /^#room-([A-Za-z0-9]{4})$/.exec(location.hash);
        var ov = el('<div id="kr-ov" role="dialog" aria-modal="true" aria-label="Play online"><div class="kr-c">' +
          '<h2>Play online</h2><p>Host a room and send the invite link, or join with a 4-letter code.</p>' +
          '<button type="button" class="kr-p kr-host">Host a room</button>' +
          '<div class="kr-row"><input class="kr-code" maxlength="4" placeholder="CODE" aria-label="Room code" autocomplete="off" autocapitalize="characters"><button type="button" class="kr-join">Join</button></div>' +
          '<button type="button" class="kr-solo">Play solo</button><div class="kr-err" aria-live="polite"></div></div></div>');
        document.body.appendChild(ov);
        var err = ov.querySelector('.kr-err'), input = ov.querySelector('.kr-code');
        var busy = false;
        function fail(e) {
          busy = false;
          var c = (e && e.code) || 'error';
          err.textContent = c === 'code-taken' ? 'That room code is in use — try again.' :
            c === 'bad-code' ? 'Enter the 4-letter code.' : 'Could not connect (' + c + '). Check your internet and try again.';
        }
        function go(role, code) {
          if (busy) return; busy = true; err.textContent = role === 'host' ? 'Opening a room…' : 'Joining ' + code + '…';
          connect(role, code).then(function (room) {
            ov.remove(); chip(room);
            if (role === 'host') invite(room, null);
            resolve(room);
          }, fail);
        }
        ov.querySelector('.kr-host').onclick = function () { go('host', newCode()); };
        ov.querySelector('.kr-join').onclick = function () { go('guest', cleanCode(input.value)); };
        input.onkeydown = function (e) { if (e.key === 'Enter') go('guest', cleanCode(input.value)); };
        ov.querySelector('.kr-solo').onclick = function () { ov.remove(); resolve(null); };
        if (hash) { input.value = hash[1].toUpperCase(); go('guest', hash[1]); }
      }
      if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
    });
    return pickerP;
  }

  window.KoehlRoom = { connect: connect, newCode: newCode, picker: picker, invite: invite, gameId: gameId };
  if (!window.claude || typeof window.claude.use !== 'function') {
    window.claude = { use: function (name) { return name === 'room' ? picker() : Promise.resolve(null); } };
  }
})();
