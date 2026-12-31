/* Koehl Games shared stats.
 *
 * Every phone or computer is one "device". The first time it opens the site it is asked once for a name, and every
 * match it finishes in any game is saved under that name. The board is at /stats/.
 *
 * In a game's <head>:   <script src="/shared/koehl-stats.js" defer></script>
 * When a match ends, once on every player's own device:
 *   window.KoehlStats?.match({ result: 'win' | 'loss' | 'draw', rivals: 2, mode: 'ffa', stats: { kills, deaths, shots, hits, level } });
 * For a time trial, once per finished run (time in milliseconds, best time ranks first):
 *   await window.KoehlStats?.match({ result: 'done', stats: { time: 412350 } });
 *   track: '<id>' when the game lists tracks in games.json. result: 'quit', stats: { ran: 41200 } = a run started over or left, at that point on the clock.
 *   rivals = how many PEOPLE were on the other side (0 = only the computer). mode and stats are optional.
 * Do not call it when two people share one screen: there is no telling whose win it was.
 * The ?. matters: in a Claude artifact this file does not exist and the game must still work.
 *
 * Nothing here may ever get in a game's way: every failure is silent, and matches that could not be sent are kept
 * and sent next time.
 */
(function () {
  'use strict';
  if (window.KoehlStats) return;
  var URL_ = '/api/stats', NAME = 'koehl-device-name', QUEUE = 'koehl-stats-queue', born = performance.now();
  function load(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function store(k, v) { try { localStorage.setItem(k, v); } catch (e) { } }
  var held = []; try { held = JSON.parse(load(QUEUE) || '[]'); if (!Array.isArray(held)) held = []; } catch (e) { held = []; }
  function game() { var m = document.querySelector('meta[name="koehl-game"]'); return (m && m.content) || location.pathname.split('/').filter(Boolean)[0] || ''; }
  function id() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, function () { return (Math.random() * 16 | 0).toString(16); });
  }
  function post(body) {
    return fetch(URL_, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), keepalive: true })
      .then(function (r) { if (r.ok) return r.json(); var e = new Error('stats ' + r.status); e.refused = r.status === 400; throw e; });
  }
  // One request at a time, so a brand new device is only created once.
  var line = Promise.resolve();
  function next(f) { var p = line.then(f); line = p.catch(function () { }); return p; }
  function flush() {
    return next(function step() {
      if (!held.length) return;
      var m = held[0];
      return post({ match: m }).catch(function (e) { if (!e.refused) throw e; }).then(function () { held = held.filter(function (x) { return x !== m; }); store(QUEUE, JSON.stringify(held)); return step(); });
    }).catch(function () { });
  }

  function match(o) {
    try {
      held.push({ id: id(), game: game(), result: o.result, rivals: o.rivals || 0, mode: o.mode || '', track: o.track || '', stats: o.stats || {} });
      while (held.length > 30) { var q = held.findIndex(function (x) { return x.result === 'quit'; }); held.splice(q < 0 ? 0 : q, 1); } // offline for long: finished matches outlast abandoned ones
      store(QUEUE, JSON.stringify(held)); return flush();
    } catch (e) { return Promise.resolve(); }
  }
  function rename(name) { return next(function () { return post({ name: name }); }).then(function (r) { store(NAME, r.name); return r.name; }); }

  var CSS = '#ks-ov{position:fixed;inset:0;z-index:2147483600;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(10,8,6,.6);font:16px/1.45 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#f6efe2;cursor:default;user-select:text;-webkit-user-select:text}' +
    '#ks-ov *{box-sizing:border-box}#ks-ov form{background:#241a12;border:2px solid #5a3a22;border-radius:16px;padding:18px;width:100%;max-width:360px;margin:0;box-shadow:0 12px 40px rgba(0,0,0,.5)}' +
    '#ks-ov h2{margin:0 0 4px;font:700 22px/1.2 system-ui,sans-serif;color:#f6efe2}#ks-ov p{margin:0 0 12px;opacity:.85;font-size:14px}' +
    '#ks-ov input{width:100%;font:700 18px system-ui,sans-serif;background:#140d08;color:#f6efe2;border:2px solid #5a3a22;border-radius:10px;padding:8px 12px;min-height:48px;margin:0 0 10px;text-transform:none;letter-spacing:normal;user-select:text;-webkit-user-select:text}' +
    '#ks-ov button{font:700 16px system-ui,sans-serif;width:100%;border:0;border-radius:10px;min-height:46px;padding:6px 14px;cursor:pointer;background:#8bd14b;color:#17240a}' +
    '#ks-ov button.ks-skip{background:transparent;color:#f6efe2;text-decoration:underline;opacity:.8;margin-top:4px}#ks-ov :focus-visible{outline:3px solid #ffd447;outline-offset:2px}' +
    '#ks-ov .ks-err{color:#ff9c8a;opacity:1;margin:8px 0 0}#ks-ov .ks-err:empty{display:none}';
  function ask(current) { // resolves with the saved name, or null when closed without saving
    return new Promise(function (resolve) {
      if (document.getElementById('ks-ov')) return resolve(null);
      var s = document.createElement('style'); s.textContent = CSS;
      var ov = document.createElement('div'); ov.id = 'ks-ov'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-labelledby', 'ks-t');
      ov.innerHTML = '<form><h2 id="ks-t">Name this device</h2><p></p><input maxlength="20" autocomplete="off" aria-label="Device name" placeholder="Like: Sam\'s phone"><button type="submit">Save</button><button type="button" class="ks-skip"></button><p class="ks-err" aria-live="polite"></p></form>';
      var first = current == null, input = ov.querySelector('input'), err = ov.querySelector('.ks-err'), skip = ov.querySelector('.ks-skip'), busy = false;
      ov.querySelector('p').textContent = first ? 'Your stats from every game are saved under this name, where all players can see them. We only ask once.' : 'All your stats move to the new name.';
      skip.textContent = first ? 'Skip' : 'Cancel'; input.value = current || ''; ov.appendChild(s);
      // games listen for keys and touches on the whole page, so keep ours in here
      ['keydown', 'keyup', 'keypress', 'pointerdown', 'pointerup', 'pointermove', 'mousedown', 'mouseup', 'mousemove', 'touchstart', 'touchmove', 'touchend', 'click', 'wheel', 'contextmenu'].forEach(function (t) { ov.addEventListener(t, function (e) { e.stopPropagation(); }); });
      function close(v) { ov.remove(); resolve(v); }
      function save(name) {
        if (busy) return; busy = true; err.textContent = '';
        rename(name).then(close, function () { busy = false; if (name) err.textContent = 'Could not save. Check your internet and try again.'; else close(null); });
      }
      ov.querySelector('form').onsubmit = function (e) { e.preventDefault(); var v = input.value.trim(); if (v) save(v); else { err.textContent = 'Type a name first.'; input.focus(); } };
      skip.onclick = function () { if (first) save(''); else close(null); };
      document.body.appendChild(ov); input.focus();
    });
  }

  window.KoehlStats = { match: match, rename: rename, ask: ask, send: function (body) { return next(function () { return post(body); }); } }; // send: for koehl-live.js

  if (held.length) flush();
  // Ask for a name once. The answer is kept here to save a trip, and on the server in case this browser forgets.
  if (load(NAME) === null) next(function () { return fetch(URL_ + '?me=1').then(function (r) { if (!r.ok) throw 0; return r.json(); }); }).then(function (me) {
    if (me.known) store(NAME, me.name);
    else if (performance.now() - born < 6000) return ask(null).then(function () { window.dispatchEvent(new Event('koehl-named')); }); // too late and someone may already be playing: ask next time
  }).catch(function () { });
})();
