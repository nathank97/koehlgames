/* Koehl Games: who is playing right now, and dropping into their match.
 *
 * In a game's <head>, after its room script:   <script src="/shared/koehl-live.js"></script>
 * Then once, with a function that says what this player is doing. It is called every second:
 *
 *   window.KoehlLive?.game(() =>
 *     onTheMenu ? 'menu'                                             // show matches this player could join
 *     : hosting ? { code, people: 1, seats: 2, doing: 'cpu' }        // let others see this match and join it
 *     : null);                                                       // neither: joined someone else, still loading, ...
 *
 *   code  = the 4-letter room code. people = real people in it. seats = the most real people it can take right now, so
 *           count every spot the computer holds. It is only listed while people < seats.
 *   doing = 'cpu' (playing the computer), 'match' (people playing) or 'wait' (waiting room, not started).
 *
 * A match against the computer can be joined too. When it starts, open a room in the background:
 *   const room = await window.KoehlLive?.room();     // null when online play is not possible. The match goes on either way
 * Keep playing as normal until somebody shows up in room.onPeers, then swap them with a computer player. When they leave,
 * the computer takes the spot back. Call room.leave() when the player goes back to the menu.
 *
 * KoehlLive.name() is the name this device picked, '' if none. Joining goes through the game's normal invite link, so a game
 * must join by itself when it is opened with one.
 *
 * The ?. matters: in a Claude artifact this file does not exist. Nothing here may ever get in a game's way: no connection
 * just means nobody shows up. It stops asking when the page is hidden or nobody has touched it for 10 minutes, which
 * lets the free database go to sleep.
 */
(function () {
  'use strict';
  if (window.KoehlLive) return;
  var API = '/api/stats', BEAT = 15000, LOOK = 8000, IDLE = 600000, HID = 'koehl-live-hid';
  var ask = null, draw = null, mine = null, sentAt = 0, rooms = [], lookAt = -1e9, looking = false, touched = Date.now(), card = null, drawn = '', hid = [];
  try { hid = JSON.parse(sessionStorage.getItem(HID) || '[]'); if (!Array.isArray(hid)) hid = []; } catch (e) { hid = []; }
  ['pointerdown', 'pointermove', 'touchstart', 'keydown', 'wheel'].forEach(function (t) { addEventListener(t, function () { touched = Date.now(); }, { capture: true, passive: true }); });

  function gameId() { var m = document.querySelector('meta[name="koehl-game"]'); return (m && m.content) || location.pathname.split('/').filter(Boolean)[0] || ''; }
  function name() { try { return localStorage.getItem('koehl-device-name') || ''; } catch (e) { return ''; } }
  function send(room) { var S = window.KoehlStats; if (!S || !S.send) return false; S.send({ room: room }).catch(function () { }); return true; }
  function shut(room) { return { game: room.game, code: room.code, people: 0 }; }

  function tick() {
    var v = null, awake = !document.hidden && Date.now() - touched < IDLE, now = Date.now(); try { v = ask(); } catch (e) { console.error(e); }
    var r = awake && v && typeof v === 'object' && /^[A-Z0-9]{4}$/.test(v.code) && v.people > 0 ? { game: gameId(), code: v.code, people: v.people, seats: Math.max(v.seats | 0, v.people), doing: v.doing || 'match' } : null;
    if (r) {
      if (mine && (mine.code !== r.code || mine.game !== r.game)) mine = null;
      if (!mine || now - sentAt > BEAT || mine.people !== r.people || mine.seats !== r.seats || mine.doing !== r.doing) { if (send(r)) { mine = r; sentAt = now; } }
    } else if (mine) { send(shut(mine)); mine = null; }
    if (v !== 'menu') { rooms = []; lookAt = -1e9; return paint(); }
    if (awake && !looking && now - lookAt > LOOK) look();
    paint();
  }
  function look() {
    looking = true; lookAt = Date.now();
    fetch(API + '?rooms=1').then(function (q) { if (!q.ok) throw 0; return q.json(); }).then(function (d) { return d.rooms; }, function () { return []; }).then(function (l) {
      looking = false; if (lookAt < 0) return; var g = gameId(); // the menu closed while we were asking
      rooms = (Array.isArray(l) ? l : []).filter(function (r) { return r && !r.me && /^\/[a-z0-9-]+\/#[a-z-]+[A-Z0-9]{4}$/.test(r.link); }).sort(function (a, b) { return (b.game === g) - (a.game === g); }); paint();
    });
  }
  function says(r) { var n = r.people - 1; return r.doing === 'cpu' ? 'is playing the computer' : r.doing === 'wait' ? (n > 0 ? 'and ' + n + (n > 1 ? ' others are' : ' other are') + ' getting a game together' : 'is waiting for someone to play') : n > 0 ? 'and ' + n + (n > 1 ? ' others are' : ' other are') + ' playing' : 'is playing'; }
  function join(r) { var i = r.link.indexOf('#'); if (location.pathname === r.link.slice(0, i)) { location.hash = r.link.slice(i); location.reload(); } else location.href = r.link; }

  var CSS = '#kl{position:fixed;left:50%;bottom:max(10px,env(safe-area-inset-bottom));transform:translateX(-50%);z-index:2147483100;width:min(430px,calc(100vw - 20px));max-height:45vh;overflow:auto;box-sizing:border-box;background:#241a12;color:#f6efe2;border:2px solid #8bd14b;border-radius:16px;padding:10px 12px;box-shadow:0 10px 34px rgba(0,0,0,.55);font:15px/1.35 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;text-align:left;letter-spacing:normal;text-transform:none;cursor:default}' +
    '#kl *{box-sizing:border-box}#kl .kl-h{display:flex;align-items:center;gap:8px;font-weight:700;font-size:13px}#kl .kl-h i{width:9px;height:9px;border-radius:50%;background:#8bd14b;flex:none}#kl .kl-h span{flex:1}' +
    '#kl .kl-r{display:flex;align-items:center;gap:10px;margin-top:8px}#kl .kl-r p{flex:1;min-width:0;margin:0;font:inherit;color:inherit;overflow-wrap:anywhere}#kl b{font-weight:800}#kl em{font-style:normal;display:block;opacity:.75;font-size:13px}' +
    '#kl button{font:700 16px system-ui,sans-serif;letter-spacing:normal;text-transform:none;border:0;border-radius:10px;min-height:44px;width:auto;margin:0;padding:6px 18px;cursor:pointer;background:#8bd14b;color:#17240a;box-shadow:none;transform:none;flex:none}' +
    '#kl .kl-x{background:transparent;color:#f6efe2;font-weight:600;font-size:13px;min-height:32px;padding:0 6px;text-decoration:underline;opacity:.85}#kl :focus-visible{outline:3px solid #ffd447;outline-offset:2px}';
  function paint() {
    if (draw) { var k0 = JSON.stringify(rooms); if (k0 !== drawn) { drawn = k0; draw(rooms); } return; }
    var l = rooms.filter(function (r) { return hid.indexOf(r.code) < 0; }).slice(0, 3), k = l.length ? JSON.stringify(l) : ''; if (k === drawn) return; drawn = k;
    if (card) { card.remove(); card = null; } if (!l.length) return;
    card = document.createElement('div'); card.id = 'kl'; card.setAttribute('role', 'region'); card.setAttribute('aria-label', 'Playing now'); card.setAttribute('aria-live', 'polite');
    card.innerHTML = '<div class="kl-h"><i></i><span>Playing now</span><button type="button" class="kl-x">Not now</button></div>';
    var s = document.createElement('style'); s.textContent = CSS; card.appendChild(s);
    l.forEach(function (r) {
      var d = document.createElement('div'), p = document.createElement('p'), b = document.createElement('b'), e = document.createElement('em'), j = document.createElement('button'); d.className = 'kl-r'; b.textContent = r.name; e.textContent = r.title;
      p.append(b, ' ' + says(r), e); j.type = 'button'; j.textContent = 'Join'; j.setAttribute('aria-label', 'Join ' + r.name + ' in ' + r.title); j.onclick = function () { j.textContent = 'Joining'; j.disabled = true; join(r); }; d.append(p, j); card.appendChild(d);
    });
    card.querySelector('.kl-x').onclick = function () { hid = hid.concat(l.map(function (r) { return r.code; })).slice(-40); try { sessionStorage.setItem(HID, JSON.stringify(hid)); } catch (e) { } paint(); };
    // games listen for keys and touches on the whole page, so keep ours in here
    ['keydown', 'keyup', 'pointerdown', 'pointerup', 'pointermove', 'mousedown', 'mouseup', 'mousemove', 'touchstart', 'touchmove', 'touchend', 'click', 'wheel'].forEach(function (t) { card.addEventListener(t, function (e) { e.stopPropagation(); }); });
    document.body.appendChild(card);
  }
  function closeNow() { if (!mine) return; var r = shut(mine); mine = null; try { fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ room: r }), keepalive: true }).catch(function () { }); } catch (e) { } }
  addEventListener('pagehide', closeNow); document.addEventListener('visibilitychange', function () { if (document.hidden) closeNow(); else { touched = Date.now(); lookAt = Math.min(lookAt, touched - LOOK); } });

  function room(code) { // a room nobody asked for, so somebody can drop in later
    var R = window.KoehlRoom, left = code ? 1 : 3; if (!R || !R.connect) return Promise.resolve(null);
    return (function go() { return R.connect('host', code || R.newCode(), gameId()).catch(function (e) { return e && e.code === 'code-taken' && --left > 0 ? go() : null; }); })();
  }
  window.KoehlLive = { game: function (f, own) { ask = f; draw = own || null; setInterval(tick, 1000); setTimeout(tick, 60); }, room: room, name: name, says: says, join: join };
})();
