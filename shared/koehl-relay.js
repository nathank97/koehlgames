/* Koehl Games: the relay, for Wi-Fi that keeps devices apart (schools, hotels, guest networks).
 *
 * Every copy of the room code loads this by itself, so a game never has to. Devices still connect directly when they can. The
 * browser only falls back on the relay when that fails.
 *
 *   KoehlRelay('host' | 'guest') -> Promise of the settings for new Peer(): window.__PEER_OPTS if the page has set it, with our
 *   relay added to its list of servers.
 *
 * An answer that comes later is added to settings already handed out, and PeerJS reads those at every new connection. So a host
 * never waits for the relay: it is there by the time somebody joins. A guest connects at once, so it waits up to 1.5 seconds. If
 * the answer takes longer, the next try has it.
 * No answer, or no relay, means connecting as before.
 */
(function () {
  'use strict';
  if (window.KoehlRelay) return;
  var WAIT = 1500, AGAIN = 3600000, relay = [], configs = [], began = Date.now(), first = ask();
  setInterval(ask, AGAIN); // the password runs out after a few hours, and a room can stay open longer

  function ask() {
    return fetch('/api/relay', { method: 'POST' }).then(function (r) { if (!r.ok) throw 0; return r.json(); }).then(function (d) {
      if (!Array.isArray(d.iceServers) || !d.iceServers.length) return;
      var old = relay; relay = d.iceServers;
      // on iPhones PeerJS swaps the list for a copy when it connects, so set it on the settings and never hold on to the list itself
      configs.forEach(function (c) { c.iceServers = c.iceServers.filter(function (s) { return old.indexOf(s) < 0; }).concat(relay); });
    }).catch(function () { });
  }

  window.KoehlRelay = function (role) {
    var opts = Object.assign({ debug: 0 }, window.__PEER_OPTS), config = Object.assign({}, opts.config || window.peerjs.util.defaultConfig);
    config.iceServers = (config.iceServers || []).concat(relay); configs.push(config); opts.config = config;
    var left = role === 'host' ? 0 : WAIT - (Date.now() - began);
    return left > 0 ? Promise.race([first, new Promise(function (r) { setTimeout(r, left); })]).then(function () { return opts; }) : Promise.resolve(opts);
  };
})();
