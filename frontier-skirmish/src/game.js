/* Menus, setup, online play, results. The battle is in sim.js, sharing it is in net.js, showing it is in view.js and hud.js.
 *
 * Who is who: every open page has its own secret-free tag (WHO). Seats belong to tags, not to connections, so somebody who
 * drops out and comes back, even through a different host, gets the same army again.
 *
 * If the host goes silent, everybody works out the same next room code from the first one. The first in line opens that room
 * and carries on from the battle on their own device. The old host joins as an ordinary player when it wakes up.
 */
(function () {
  'use strict';
  const S = window.FSSim, D = window.FSData, $ = s => document.querySelector(s), ID = 'frontier-skirmish', COLORS = window.FSView.COLORS, CNAMES = window.FSView.NAMES, stage = $('#stage'), field = $('#field');
  const store = { get(k, s = localStorage) { try { return JSON.parse(s.getItem(k)); } catch (e) { return null; } }, set(k, v, s = localStorage) { try { s.setItem(k, JSON.stringify(v)); } catch (e) { } } };
  const WHO = store.get('fs-who', sessionStorage) || Math.random().toString(36).slice(2, 12);
  { const keep = on => { try { if (on) store.set('fs-who', WHO, sessionStorage); else sessionStorage.removeItem('fs-who'); } catch (e) { } }; keep(false); addEventListener('pagehide', () => keep(true)); document.addEventListener('visibilitychange', () => keep(document.hidden)); }   // kept for a reload, but a copy of this tab must not pass for the same person
  const clean = s => String(s || '').replace(/[^\p{L}\p{N} .'_-]/gu, '').trim().slice(0, 14), myName = () => clean(window.KoehlLive && KoehlLive.name()) || 'Player', sleep = ms => new Promise(r => setTimeout(r, ms)), now = () => performance.now();
  const PC = matchMedia('(pointer:fine)').matches && matchMedia('(hover:hover)').matches; stage.classList.toggle('pc', PC);
  const TEAMS = ['Alone', 'Team 1', 'Team 2', 'Team 3', 'Team 4'], num = v => v.toLocaleString('en-US');

  let view = null, hud = null, net = null, room = null, demo = null, W = 1, H = 1, turned = false;
  /* G.phase: home, setup (choosing), battle. G.people: tag -> { name, seat }. G.levels: what the computer plays each army at when nobody holds it. G.land: the kind of land. G.map: 0 the recommended size, else one of D.MAPS.
   * G.mode: 0 Battle, 1 Build-up. G.len, G.rich: how long a Build-up is and how much there is to mine (D.LENGTHS, D.RICH) */
  const G = { phase: 'home', host: true, seats: [], people: new Map(), levels: [], hostWho: WHO, base: '', epoch: 0, moving: false, over: 0, kept: false, k0: 0, d0: 0, peers: new Map(), sent: new Set(), had: 0, alone: 0, land: 0, map: 0, mode: 0, len: 1, rich: 1, was: '', took: 0, looked: 0, rivals: 0, solo: false };

  /* ---------- the screen: always sideways ---------- */
  function fit() { const w = innerWidth, h = innerHeight; turned = h > w && matchMedia('(pointer:coarse)').matches; W = turned ? h : w; H = turned ? w : h; stage.classList.toggle('turned', turned); stage.classList.toggle('slim', W < (PC ? 960 : 830)); stage.style.width = W + 'px'; stage.style.height = H + 'px'; stage.style.transform = turned ? `translateX(${w}px) rotate(90deg)` : 'none'; if (view) view.size(W, H); if (hud) hud.size(W, H); }
  const at = e => turned ? { x: e.clientY, y: innerWidth - e.clientX } : { x: e.clientX, y: e.clientY };
  addEventListener('resize', fit); addEventListener('orientationchange', () => setTimeout(fit, 250)); addEventListener('gesturestart', e => e.preventDefault()); document.addEventListener('contextmenu', e => { if (e.target.tagName !== 'INPUT') e.preventDefault(); });
  let toastT = 0; const toast = (t, ms = 3600) => { $('#toast').textContent = t; clearTimeout(toastT); if (ms) toastT = setTimeout(() => { $('#toast').textContent = ''; }, ms); };
  function show(id) { for (const s of ['sHome', 'sSetup', 'sCard']) $('#' + s).hidden = s !== id; $('#menu').hidden = !id; }

  /* ---------- home ---------- */
  function home(text) {
    { const old = store.get(SAVE); if (old && !saved()) { forget(); text = text || 'Your saved battle was played with older rules, so it cannot be opened any more.'; } const v = saved(); $('#bCarry').hidden = !v; if (v) $('#bCarry small').textContent = spell(v); }
    leaveRoom(); if (net) net.stop(); net = null; if (hud) hud.close(); G.phase = 'home'; $('#hud').hidden = true; $('#hNet').hidden = true; show('sHome'); $('#why').hidden = true; $('#hello').hidden = false; if (location.hash) history.replaceState(null, '', location.pathname + location.search); if (text) toast(text, 5000);
    const b = store.get('fs-back', sessionStorage); $('#bBack').hidden = !(b && Date.now() - b.t < 240000); $('#bBack').onclick = () => { store.set('fs-back', null, sessionStorage); enter(b.code); }; startDemo();
  }
  /* ---------- a battle against the computer is kept on this device, so it can be finished another day ----------
   * Saved every 15 seconds, when it is paused and when the page goes away. Not while friends are in it: then it goes on without us. One at a time. G.solo: this battle began without a room for friends */
  const SAVE = 'fs-save', saved = () => { const v = store.get(SAVE); return v && v.v === S.VERSION && v.opt && typeof v.text === 'string' ? v : null; }, forget = () => { try { localStorage.removeItem(SAVE); } catch (e) { } };
  let savedT = 0; const alone = () => G.solo && G.phase === 'battle' && net && net.host && net.sim && !net.sim.winner && !net.seats.size && net.seat >= 0 && !net.sim.out[net.seat];
  function save() { if (!alone() || net.sim.tick < 50) return false; savedT = now(); const q = net.sim; try { localStorage.setItem(SAVE, JSON.stringify({ v: S.VERSION, t: Date.now(), tick: q.tick, seat: net.seat, opt: net.opt, levels: G.levels, seats: G.seats.map(s => ({ ...s, who: s.who === WHO ? 'me' : '' })), rivals: G.rivals, text: q.save() })); return true; } catch (e) { return false; } }   // false: no room, or a private window
  const spell = v => { const p = v.opt.players[v.seat], left = v.opt.mode ? D.LENGTHS[v.opt.len][1] * 60 - Math.floor(v.tick / 10) : 0; return `${v.opt.mode ? 'Build-up' : 'Battle'}, ${D.NATIONS[p.nation].name}, ` + (v.opt.mode ? `${Math.max(1, Math.round(left / 60))} min left` : `${Math.max(1, Math.round(v.tick / 600))} min played`); };
  function carryOn() {
    const v = saved(); if (!v) return home('That battle cannot be opened any more.'); stopDemo(); G.solo = G.host = true; G.hostWho = WHO; G.phase = 'battle'; G.mode = v.opt.mode ? 1 : 0; G.seats = v.seats.map(s => ({ ...s, who: s.who ? WHO : '', name: s.who ? myName() : '' })); G.levels = v.levels; G.people = new Map([[WHO, { name: myName(), seat: v.seat }]]); G.sent.clear(); G.was = ''; toast('Painting the field…', 0); show(null);
    setTimeout(() => {
      let q = null; try { q = S.create(v.opt); if (!q.load(v.text)) q = null; } catch (e) { q = null; } if (!q) { forget(); return home('That battle cannot be opened any more.'); }
      if (net) net.stop(); net = session({ role: 'host', room: null, sim: q, seat: v.seat }); net.paused = true; G.had = G.alone = 0; hooks.onBattle(q, net); G.rivals = v.rivals | 0; toast(''); openHud(); pauseMenu(); door();
    }, 40);
  }

  function leaveRoom() { if (room) room.leave(); room = null; G.peers.clear(); G.base = ''; G.epoch = 0; G.moving = false; }
  $('#bCarry').onclick = () => carryOn();
  $('#bSolo').onclick = () => { newSetup(); setup(); };
  $('#bHost').onclick = async () => { if (!window.KoehlRoom) return toast('Online play is not available here.'); toast('Opening a room…', 0); try { room = await KoehlRoom.connect('host', KoehlRoom.newCode(), ID); } catch (e) { return toast('Could not open a room. Check your internet and try again.'); } toast(''); newSetup(); G.base = room.code; wire(); setup(); };
  $('#bJoin').onclick = () => { card(`<h2>Join a battle</h2><p>Type the 4-letter code your friend sees on their screen.</p><div class="btns" style="margin:0"><input id="iCode" maxlength="4" placeholder="CODE" autocomplete="off" autocapitalize="characters" spellcheck="false" aria-label="Room code"><button class="go" id="iGo">Join</button><button id="iNo">Cancel</button></div>`); const go = () => { const c = $('#iCode').value.toUpperCase().replace(/[^A-Z0-9]/g, ''); if (c.length === 4) enter(c); }; $('#iGo').onclick = go; $('#iCode').onkeydown = e => { if (e.key === 'Enter') go(); }; $('#iNo').onclick = () => show('sHome'); $('#iCode').focus(); };
  $('#bHelp').onclick = () => help(() => show('sHome'));
  function card(html) { $('#card').innerHTML = html; $('#card').scrollTop = 0; show('sCard'); }
  function help(back) {
    const l = PC ? [['Select', 'Click a formation, or drag a box around several. Double-click picks every one like it.'], ['Move', 'Right-click the ground. Hold and drag to choose which way they face.'], ['Attack', 'Right-click an enemy. Muskets walk into range and fire. Others charge.'], ['Charge', 'C sends the selected formations in hand to hand.'], ['View', 'Mouse wheel zooms. Arrow keys, screen edges or the middle button move the view. Space jumps to your men.'], ['Groups', 'Shift and a number saves a group. The number alone picks it again.']]
      : [['Select', 'Tap a formation, or drag a box around several. Double-tap picks every one like it.'], ['Move', 'Tap the ground. Press and hold, then drag, to choose which way they face.'], ['Attack', 'Tap an enemy. Muskets walk into range and fire. Others charge.'], ['View', 'Two fingers move and zoom. Tap the small map to jump.']];
    l.push(['Muskets', 'Hit hardest up close and take about 8 seconds to reload. Men caught reloading have to fight by hand.'], ['Nerve', 'The bar over a formation shows how many are left. Its color shows their nerve. Losses, attacks from the side and friends running away wear it down. Officers, drummers and flags steady it.'], ['Shapes', 'A line shoots best, a column marches through tight places, a square stands up to horsemen.'], ['Stances', 'Hold never moves. Defend steps out to meet the enemy, then returns. Chase goes after them.'], ['Lasting orders', `${PC ? '' : 'They are behind More. '}Patrol walks back and forth between two places. Guard stays next to a formation or one of your buildings and goes for whoever comes near. Hold fire keeps men quiet until you say otherwise, or order them to attack: good for waiting hidden in the woods.`], ['Refill', 'Fills a damaged formation with scattered men nearby. In Build-up, next to your fort, it also trains new ones.'], ['Land', 'Woods hide troops until an enemy comes close. Hills help shooters. Cross rivers at bridges and fords. Mountains and the sea have to be walked around.']);
    const b = [['Peasants', `${PC ? 'Click' : 'Tap'} one, ${PC ? 'double-click' : 'tap him twice'} for everybody in view who does the same work, or drag a box around some. Then ${PC ? 'right-click' : 'tap'} a wood, field, mine or building to send them there. They stand around until you do. Idle picks everybody who has no work.`], ['More people', 'The town hall and houses make peasants: nonstop, none, or as many as you ask for. They go tells new ones where to go by themselves. Houses also give everybody a roof.'], ['Goods', 'Farms give food and take in wood. A storehouse near the trees also takes in wood and saves a long walk. A harvested patch of a field needs about a minute to grow again. Mines stand on deposits of gold, iron, coal and stone. They start with room for 5 workers, and every enlargement adds 5. Everybody eats.'], ['Soldiers', 'Pick a fort or a stable and train one, five or nonstop of each kind. Peasants without work walk in and come out as soldiers, and you pay for each one as he is trained. They gather in formations of their kind. Join makes one out of several.'], ['Trading', 'At the trading post you swap what you have too much of. It keeps a part, and the same swap gets worse for a while each time.'], ['Government', 'Its house sells better weapons, faster training, farming, woodcutting and mining, and teaches you new kinds of soldiers.'], ['Buildings', 'Anybody inside shoots from the windows. Defend calls peasants in. Send foot soldiers at an enemy building to storm it. Cannons shoot it down.'], ['Winning', 'You are out when you have no buildings and no peasants left. When time is up, the best score wins: your people, half of the enemies you defeated and half of your buildings.']];
    l.unshift(['', '<b>Fighting</b>']); b.unshift(['', '<b>Build-up</b>']); l.push(['Saving', 'A battle against the computer is saved on this device by itself. Save and leave in the menu, then Carry on from the first screen.']); l.push(...b); card('<h2>How to play</h2><dl>' + l.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('') + '</dl><div class="btns"><button class="go" id="cOk">Got it</button></div>'); $('#cOk').onclick = back;
  }

  /* ---------- setup ---------- */
  const freeColor = () => { for (let c = 0; c < 8; c++) if (!G.seats.some(s => s.color === c)) return c; return 0; };
  const seat = o => Object.assign({ who: '', name: '', nation: 0, mix: 0, team: 0, color: freeColor(), level: 2, men: 0, gift: 0 }, o);   // men: how many soldiers, 0 = the recommended number
  function newSetup() { G.solo = false; G.sent.clear(); G.was = ''; G.host = true; G.hostWho = WHO; const p = store.get('fs-setup') || {}, ok = (v, n) => Number.isInteger(v) && v >= 0 && v < n, men = v => ok(v, D.MOST + 1) && v >= D.LEAST ? v : 0; G.land = ok(p.land, D.LANDS.length) ? p.land : 0; G.map = ok(p.map, D.MAPS.length + 1) ? p.map : 0; G.mode = p.mode === 1 ? 1 : 0; G.len = ok(p.len, 3) ? p.len : 1; G.rich = ok(p.rich, 3) ? p.rich : 1; G.seats = []; G.seats.push(seat({ who: WHO, name: myName(), nation: ok(p.nation, 4) ? p.nation : 0, mix: ok(p.mix, 3) ? p.mix : 0, men: men(p.men), level: 0 })); const l = Array.isArray(p.cpus) ? p.cpus.slice(0, 7) : [{ nation: 1, level: 2 }]; for (const c of l) G.seats.push(seat({ nation: ok(c.nation, 4) ? c.nation : 1, mix: ok(c.mix, 3) ? c.mix : 0, level: [1, 2, 3].includes(c.level) ? c.level : 2, men: men(c.men), gift: ok(c.gift, D.GIFTS.length) ? c.gift : 0, team: ok(c.team, 5) ? c.team : 0 })); if (ok(p.team, 5)) G.seats[0].team = p.team; }
  const mySeat = () => G.seats.find(s => s.who === WHO);
  function setup() { G.phase = 'setup'; $('#hud').hidden = true; if (hud) hud.close(); show('sSetup'); paint(); dress(); }
  function changed() { if (G.host) { if (room) lobby(); const me = mySeat(); store.set('fs-setup', { nation: me.nation, mix: me.mix, team: me.team, men: me.men, land: G.land, map: G.map, mode: G.mode, len: G.len, rich: G.rich, cpus: G.seats.filter(s => !s.who).map(s => ({ nation: s.nation, mix: s.mix, level: s.level, men: s.men, gift: s.gift, team: s.team })) }); } else if (room) { const m = mySeat(); if (m) room.emit('S', { who: WHO, nation: m.nation, mix: m.mix, color: m.color, men: m.men }); } paint(); }
  const fair = () => Math.floor(D.PEOPLE / Math.max(1, G.seats.length)), menOf = (s, men = s.men) => G.mode ? Math.max(D.LOWEST, men || fair()) : D.heads(D.army(s.nation, s.mix, fair(), men)), least = () => G.mode ? D.LOWEST : D.LEAST, total = () => G.seats.reduce((n, s) => n + menOf(s), 0), room4 = s => D.MOST - G.seats.reduce((n, q) => q === s ? n : n + menOf(q), 0);   // soldiers in an army, on the whole field, and the most this army may still have
  const btn = (label, cls, fn, title) => { const b = document.createElement('button'); b.textContent = label; b.className = cls; if (title) b.title = title, b.setAttribute('aria-label', title); if (fn) b.onclick = fn; else b.tabIndex = -1; return b; };
  const mixText = (n, m) => { const c = {}; for (const t of D.NATIONS[n].armies[m].list) c[D.TYPES[t].name] = (c[D.TYPES[t].name] || 0) + 1; return Object.entries(c).map(([k, v]) => v > 1 ? v + ' ' + k.toLowerCase() : k.toLowerCase()).join(', '); };
  function paint() {
    if (G.phase !== 'setup') return; const me = mySeat(), n = me ? D.NATIONS[me.nation] : null; $('#tCode').textContent = room ? room.code : ''; $('#bInvite').hidden = !room; $('#tSetup').textContent = G.host ? 'Set up the battle' : `${G.people.get(G.hostWho) ? G.people.get(G.hostWho).name : 'A friend'} is setting up`;
    [...$('#nations').children].forEach((b, i) => b.setAttribute('aria-pressed', String(!!me && me.nation === i))); if (n) $('#about').textContent = G.mode ? n.about + ' ' + n.grow : n.about; $('#sSetup').classList.toggle('build', !!G.mode);
    $('#kinds').replaceChildren(...[['Battle', 'Armies face off right away'], ['Build-up', 'Start with a few peasants']].map(([name, text], i) => { const b = btn('', G.host ? '' : 'flat', G.host ? () => { G.mode = i; changed(); } : null), t = document.createElement('small'); b.append(name, t); t.textContent = text; b.setAttribute('aria-pressed', String(G.mode === i)); return b; }));
    if (me) $('#mixes').replaceChildren(...n.armies.map((a, i) => { const b = btn('', 'mix', () => { me.mix = i; changed(); }), t = document.createElement('b'), s = document.createElement('span'); t.textContent = a.name; s.textContent = mixText(me.nation, i); b.append(t, s); b.setAttribute('aria-pressed', String(me.mix === i)); return b; })), $('#mixText').textContent = mixText(me.nation, me.mix);
    $('#rows').replaceChildren(...G.seats.map((s, k) => {
      const r = document.createElement('div'), mine = s.who === WHO, edit = G.host || mine, own = G.host; r.className = 'row'; const cyc = (key, list) => () => { s[key] = list[(list.indexOf(s[key]) + 1) % list.length]; if (key === 'nation') s.mix = 0; changed(); };
      const c = btn('', 'c' + (edit ? '' : ' flat'), edit ? () => { let q = s.color; do q = (q + 1) % 8; while (G.seats.some(o => o !== s && o.color === q)); s.color = q; changed(); } : null, CNAMES[s.color] + ', change color'), i = document.createElement('i'); i.style.background = COLORS[s.color]; c.append(i);
      const name = document.createElement('div'); name.className = 'n'; name.textContent = s.who ? (mine ? 'You' : s.name) : W < 700 ? 'CPU' : 'Computer'; const sm = document.createElement('small'); const men = menOf(s); sm.textContent = G.mode ? s.gift ? `+${D.GIFTS[s.gift]}%` : D.NATIONS[s.nation].town[0] : D.NATIONS[s.nation].armies[s.mix].name; name.append(sm);
      const cpu = !s.who; r.append(c, name, btn(D.NATIONS[s.nation].name, edit && (cpu || mine) ? '' : 'flat', edit && (cpu || mine) ? cyc('nation', [0, 1, 2, 3]) : null, 'Nation: ' + D.NATIONS[s.nation].name), btn(TEAMS[s.team], own ? '' : 'flat', own ? cyc('team', [0, 1, 2, 3, 4]) : null, TEAMS[s.team]), btn(cpu ? D.LEVELS[s.level] : 'Person', own && cpu ? '' : 'flat', own && cpu ? cyc('level', [1, 2, 3]) : null), btn(num(men), (edit ? 'men' : 'men flat') + (s.men ? ' own' : ''), edit ? () => sizes(s) : null, num(men) + ' soldiers' + (edit ? '. Change' : '')), own && !mine ? btn('✕', '', () => { if (s.who) G.sent.add(s.who); G.seats.splice(k, 1); changed(); }, 'Remove') : btn('', 'flat', null)); return r;
    }));
    const sides = new Set(G.seats.map((s, i) => s.team || 'a' + i)).size, all = total(), over = all > D.MOST, picked = G.seats.some(s => s.men); $('#tRows').textContent = `${G.seats.length} of 8 armies, ${num(all)} of at most ${num(D.MOST)} ${G.mode ? 'people' : 'soldiers'}`; $('#tRows').classList.toggle('err', over);
    const pick = (label, value, fn, title) => { const b = btn('', fn ? '' : 'flat', fn, title), t = document.createElement('small'), v = document.createElement('span'); t.textContent = label; v.textContent = value; b.append(t, v); return b; }, own = G.host;
    const grow = G.mode ? [pick('Length', `${D.LENGTHS[G.len][0]}, ${D.LENGTHS[G.len][1]} min`, own ? () => { G.len = (G.len + 1) % 3; changed(); } : null, 'Length: ' + D.LENGTHS[G.len][0]), pick('To mine', D.RICH[G.rich][0], own ? () => { G.rich = (G.rich + 1) % 3; changed(); } : null, 'How much there is to mine: ' + D.RICH[G.rich][0])] : [];
    $('#picks').replaceChildren(...grow, pick('Land', D.LANDS[G.land], own ? () => { G.land = (G.land + 1) % D.LANDS.length; changed(); } : null, 'Land: ' + D.LANDS[G.land]), pick('Map size', G.map ? D.MAPS[G.map - 1][0] : 'Recommended', own ? () => { G.map = (G.map + 1) % (D.MAPS.length + 1); changed(); } : null, 'Map size: ' + (G.map ? D.MAPS[G.map - 1][0] : 'Recommended')),
      pick(picked && own ? 'Set army sizes to' : 'Army sizes', picked && !own ? 'Chosen' : 'Recommended', own && picked ? () => { for (const s of G.seats) s.men = 0; changed(); } : null, picked ? 'Set every army to the recommended size' : 'Army sizes: recommended'));
    $('#bAdd').hidden = !G.host; $('#bAdd').disabled = G.seats.length >= 8; $('#bStart').hidden = !G.host; $('#bStart').disabled = sides < 2 || over; $('#tNote').textContent = !G.host ? 'Waiting for the host to start. You can change your nation, army, soldiers and color.' : over ? `That is ${num(all - D.MOST)} ${G.mode ? 'people' : 'soldiers'} too many. Make an army smaller or take one out.` : sides < 2 ? 'Everybody is on one side. Add an enemy or change the teams.' : room ? 'Friends can also join after the battle starts.' : saved() ? 'This takes the place of your saved battle.' : '';
  }
  /* how many soldiers one army brings: any number, as long as the whole field stays under the limit */
  function sizes(s) {
    const LEAST = least(), most = Math.max(LEAST, room4(s)), rec = menOf(s, 0), who = s.who === WHO ? 'your army' : s.who ? s.name : 'the computer’s ' + D.NATIONS[s.nation].name; let v = Math.min(most, menOf(s)), own = s.men > 0;
    card(`<h2></h2><p>${G.mode ? 'The most people this town can ever have, peasants and soldiers together. ' : ''}From ${LEAST} to ${num(most)}. The other armies have ${num(D.MOST - room4(s))}, and ${num(D.MOST)} is the most for one battle.</p><div class="count"><button id="nLess" aria-label="Fewer">−</button><input id="nMen" inputmode="numeric" maxlength="4" aria-label="Soldiers"><button id="nMore" aria-label="More">+</button><button class="go" id="nOk">Done</button></div><div class="btns" id="nQuick"><button id="nRec">Recommended: ${num(rec)}</button></div>`);
    $('#card h2').textContent = (G.mode ? 'People for ' : 'Soldiers for ') + who; if (G.mode && !s.who && G.host) { const p = document.createElement('p'), d = document.createElement('div'); p.textContent = 'Extra goods for this computer player at the start:'; p.style.margin = '12px 0 0'; d.className = 'btns'; d.style.marginTop = '6px'; D.GIFTS.forEach((g, i) => { const b = btn(g ? `+${g}%` : 'None', '', () => { s.gift = i; mark(); }); d.append(b); }); const mark = () => [...d.children].forEach((b, i) => { b.className = i === s.gift ? 'go' : ''; }); mark(); $('#card').append(p, d); } const box = $('#nMen'), set = (n, typing) => { v = Math.max(LEAST, Math.min(most, n | 0)); own = true; if (!typing) box.value = v; }, step = k => { const n = v + (k > 0 ? 0 : -1), by = n < 100 ? 10 : n < 400 ? 20 : n < 1000 ? 50 : 100; set(k > 0 ? Math.floor(v / by) * by + by : Math.ceil(v / by) * by - by); };
    box.value = v; box.oninput = () => { const n = parseInt(box.value.replace(/\D/g, ''), 10); if (n) set(n, true); }; box.onfocus = () => box.select(); box.onchange = () => { box.value = v; }; let t = 0; for (const [id, k] of [['#nLess', -1], ['#nMore', 1]]) { const b = $(id), stop = () => clearInterval(t); b.onpointerdown = () => { stop(); step(k); let n = 0; t = setInterval(() => { if (++n > 3) step(k); }, 110); }; b.onpointerup = b.onpointerleave = b.onpointercancel = stop; b.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); step(k); } }; }
    $('#nQuick').append(...[10, 50, 100, 200, 400, 800, 1600].filter(n => n >= LEAST && n < most).concat(most).map(n => btn(num(n), '', () => set(n))));
    const done = () => { clearInterval(t); if (G.phase !== 'setup') return; const q = G.seats.includes(s) ? s : G.seats.find(x => s.who && x.who === s.who); if (q) { q.men = own ? v : 0; changed(); } show('sSetup'); }; $('#nOk').onclick = done; $('#nRec').onclick = () => { own = false; done(); }; box.addEventListener('keydown', e => { if (e.key === 'Enter') { box.blur(); done(); } });
  }
  function dress() {   // the soldiers on the nation buttons. Painted the first time they are needed
    const box = $('#nations'); if (!box.children.length) D.NATIONS.forEach((n, i) => { const b = btn('', 'nat', () => { const m = mySeat(); if (!m) return; m.nation = i; m.mix = 0; changed(); }), s = document.createElement('span'); s.textContent = n.name; b.append(s); box.append(b); });
    if (G.mode) view.ahead(view.forTown(G.seats.map(s => s.nation)));
    let i = 0; (function next() { if (!view || i >= 4 || G.phase !== 'setup') return; const b = box.children[i], n = i++; if (b.children.length > 1) next(); else view.ahead([n]).then(() => { if (b.children.length < 2) b.prepend(view.portrait(D.NATIONS[n].armies[0].list[0], [0, 2, 3, 4][n], 108)); next(); }); })(); paint();
  }
  $('#bAdd').onclick = () => { if (G.seats.length < 8) { G.seats.push(seat({ nation: G.seats.length % 4, level: (G.seats.filter(s => !s.who).pop() || { level: 2 }).level })); changed(); } };
  $('#bLeave').onclick = () => home(); $('#bStart').onclick = () => start(); $('#bInvite').onclick = e => invite(e.target);
  function invite(b) { const url = location.origin + location.pathname + '#room-' + room.code, old = b.textContent, ok = () => { b.textContent = 'Copied'; setTimeout(() => { b.textContent = old; }, 1800); }; if (navigator.share && !PC) navigator.share({ title: 'Frontier Skirmish', text: 'Join my battle', url }).catch(() => { }); else if (navigator.clipboard) navigator.clipboard.writeText(url).then(ok, () => prompt('Send this link:', url)); else prompt('Send this link:', url); }

  /* ---------- the room ---------- */
  function lobby(to) { if (room && G.host) room.emit('L', { phase: G.phase === 'battle' ? 'battle' : 'setup', seats: G.seats, land: G.land, map: G.map, mode: G.mode, len: G.len, rich: G.rich, host: WHO, name: myName(), base: G.base, epoch: G.epoch, v: S.VERSION }); }
  function crowd() { if (room && G.host) room.emit('P', { people: [...G.people].map(([w, p]) => [w, p.name, p.seat]), host: WHO, base: G.base, epoch: G.epoch, away: G.away ? 1 : 0 }); }
  function wire() {
    const r = room, off = f => (...a) => { if (room === r) f(...a); };
    if (G.host) {
      r.on('J', off(m => { if (m.isMe || !m.data) return; const w = String(m.data.who || '').slice(0, 20), name = clean(m.data.name) || 'Player'; if (!w) return; if (G.sent.has(w) && G.phase === 'setup') { room.emit('F', { to: m.peer, why: 1 }); return; } G.peers.set(m.peer, w); if (G.phase === 'setup' && !G.seats.some(s => s.who === w)) { if (G.seats.length >= 8) { const k = G.seats.map(s => !s.who).lastIndexOf(true); if (k < 0) { room.emit('F', { to: m.peer }); return; } G.seats.splice(k, 1); } G.seats.push(seat({ who: w, name, level: 0, nation: G.seats.length % 4 })); toast(name + ' joined'); } lobby(); paint(); }));
      r.on('S', off(m => { const s = m.data && G.seats.find(q => q.who === m.data.who && q.who === G.peers.get(m.peer)), d = m.data, n = (v, k) => Number.isInteger(v) && v >= 0 && v < k; if (!s || G.phase !== 'setup') return; if (n(d.nation, 4)) s.nation = d.nation; if (n(d.mix, 3)) s.mix = d.mix; if (n(d.color, 8) && !G.seats.some(q => q !== s && q.color === d.color)) s.color = d.color; if (d.men === 0) s.men = 0; else if (Number.isInteger(d.men) && d.men >= least()) s.men = Math.max(least(), Math.min(room4(s), d.men)); lobby(); paint(); }));
      r.onPeers(off(ch => { if (G.phase === 'battle' && ch.joined.length) crowd(); for (const p of ch.left) { const w = G.peers.get(p.peer); G.peers.delete(p.peer); if (w && G.phase === 'setup' && ![...G.peers.values()].includes(w)) { const s = G.seats.find(q => q.who === w); if (s) { G.seats.splice(G.seats.indexOf(s), 1); toast(s.name + ' left'); changed(); } } } }));
    } else {
      r.on('L', off(m => { const d = m.data; if (m.isMe || !d || !Array.isArray(d.seats)) return; if (d.v !== S.VERSION) { home('Your page and the host’s page are different versions. Reload both.'); return; } G.hostWho = String(d.host); G.people.set(G.hostWho, { name: clean(d.name) || 'Host', seat: G.people.get(G.hostWho) ? G.people.get(G.hostWho).seat : -1 }); G.base = String(d.base).slice(0, 4); G.epoch = d.epoch | 0;
        G.seats = d.seats.slice(0, 8).map(q => { const n = (v, k) => Number.isInteger(v) && v >= 0 && v < k ? v : 0; return { who: String(q.who || '').slice(0, 20), name: clean(q.name), nation: n(q.nation, 4), mix: n(q.mix, 3), team: n(q.team, 5), color: n(q.color, 8), level: n(q.level, 4), men: n(q.men, D.MOST + 1), gift: n(q.gift, D.GIFTS.length) }; }); { const n = (v, k) => Number.isInteger(v) && v >= 0 && v < k ? v : 0; G.land = n(d.land, D.LANDS.length); G.map = n(d.map, D.MAPS.length + 1); G.mode = n(d.mode, 2); G.len = n(d.len, 3); G.rich = n(d.rich, 3); }
        if (d.phase === 'battle') { if (G.phase !== 'battle') { G.phase = 'battle'; toast('Joining the battle…', 0); show(null); view.ahead([-1, ...G.seats.map(q => q.nation), ...(G.mode ? [view.townOf(G.seats.map(q => q.nation))] : [])]).then(() => { if (room === r && G.phase === 'battle' && !G.host) { G.tryT = now(); follow(r); } }); } } else if (G.phase !== 'setup') { if (net) net.stop(); net = null; toast(''); setup(); } else paint(); }));
      r.on('F', off(m => { if (m.data && r.peers().some(p => p.isMe && p.peer === m.data.to)) home(m.data.why ? 'The host took you out of this battle.' : 'That room is full.'); }));
      r.on('P', off(m => { const d = m.data; if (m.isMe || !d || !Array.isArray(d.people)) return; G.people = new Map(d.people.slice(0, 40).filter(Array.isArray).map(([w, n, s]) => [String(w).slice(0, 20), { name: clean(n) || 'Player', seat: Number.isInteger(s) ? s : -1 }])); G.hostWho = String(d.host); G.base = String(d.base).slice(0, 4); G.epoch = d.epoch | 0; if (hud) hud.names(labels()); }));
    }
  }
  /* Could not get in. Say what can be done about it, and let the readings be copied from here */
  function noWay(code) {
    const l = FSNet.tries(4), met = l.some(t => Object.keys(t.theirs).length); home(); toast(''); $('#why').hidden = false; $('#hello').hidden = true;
    $('#why p').textContent = l.some(t => t.sameNetwork) ? 'Both devices are on the same Wi-Fi, but it keeps them apart, as many school, hotel and guest networks do. Switch one of them to cellular and try again.'
      : met ? `Room ${code} is there, but the two devices cannot reach each other. Switch one of them to another network, for example cellular, and try again.` : `Room ${code} did not answer. Try again in a moment.`;
    $('#bWhy').textContent = 'Copy test readings'; $('#bWhy').onclick = async e => copy(e.target, { joining: code, tries: FSNet.tries(6), network: kind(), onLine: navigator.onLine });
  }
  async function enter(code) {   // join somebody's room, whether they are setting up or already fighting
    stopDemo(); G.host = false; G.phase = 'joining'; G.people = new Map(); show(null); toast('Joining ' + code + '…', 0); let r;
    (async () => { for (const n of [-1, 0, 1, 2, 3]) if (view && G.phase === 'joining') await view.ahead([n]); })();   // connecting takes a moment: get the soldiers ready meanwhile
    try { r = await KoehlRoom.connect('guest', code, ID); } catch (e) { return home('Could not connect. Check your internet and try again.'); }
    room = r; G.base = code; G.epoch = 0; wire(); const t0 = now(); let said = 0, slow = false; history.replaceState(null, '', '#room-' + code);
    while (room === r && G.phase === 'joining') { if (!slow && !r.connected() && now() - t0 > 12000) { slow = true; toast('Still looking for a way to reach ' + code + '…', 0); } if (r.connected() && now() - said > 3000) { said = now(); r.emit('J', { who: WHO, name: myName() }); } if (now() - t0 > (r.missing > 3 ? 9000 : 40000)) return r.missing > 3 ? home('Nobody is in room ' + code + '. The battle may be over.') : noWay(code); await sleep(200); }
  }

  let knocked = 0; setInterval(() => { if (room && !G.host && G.phase === 'setup' && !mySeat() && room.connected() && now() - knocked > 1500) { knocked = now(); room.emit('J', { who: WHO, name: myName() }); } }, 400);   // the setup can arrive before our own hello has: keep saying it until there is a seat for us

  /* ---------- the battle ---------- */
  const labels = () => { const sim = net && net.sim; if (!sim) return []; const l = sim.opt.players.map(p => CNAMES[p.color] + ' ' + D.NATIONS[p.nation].name); for (const [w, p] of G.people) if (p.seat >= 0 && l[p.seat] && !(sim.brain[p.seat] && w !== WHO)) l[p.seat] = w === WHO ? 'You' : p.name; return l; };
  const hooks = {
    seatFor(d, peer) {   // which army does somebody who joins get? Their own, else the strongest one the computer holds
      const w = String(d.who || peer).slice(0, 20), name = clean(d.name) || 'Player', sim = net.sim, held = new Set(net.seats.values()); if (net.seat >= 0) held.add(net.seat); const p = G.people.get(w); if (p && p.seat >= 0 && !held.has(p.seat)) { p.name = name; return p.seat; }
      const kept = new Set([...G.people].filter(([k, q]) => q.gone && now() - q.gone < 45000).map(([, q]) => q.seat)); let best = -1, bv = -1; for (let o = 0; o < sim.armies; o++) if (!held.has(o) && !sim.out[o] && !sim.winner) { const v = sim.left[o] - (kept.has(o) ? 5000 : 0) + 10000; if (v > bv) { bv = v; best = o; } }
      G.people.set(w, { name, seat: best }); if (hud) hud.log(best < 0 ? `${name} is watching` : `${name} takes over the ${CNAMES[sim.opt.players[best].color]} ${D.NATIONS[sim.opt.players[best].nation].name}`, 'good'); return best;
    },
    onBattle(sim, me) { stopDemo(); view.battle(sim); view.setLevel(0); hud.battle(sim, me.seat, PC, labels()); measureFrom(); G.over = 0; G.kept = false; G.k0 = G.d0 = 0; G.rivals = 0; },
    beforeStep() { view.before(); stepT = now(); }, afterStep() { const d = now() - stepT; if (run) { run.steps++; run.ms += d; if (d > run.max) run.max = d; } view.after(); if (!document.hidden) hud.events(labels()); },
    onReady(why, me) { toast(''); $('#hNet').hidden = true; note('caught up at step ' + me.sim.tick + ' (' + why + ')'); if (hud.who !== me.seat) hud.battle(me.sim, me.seat, PC, labels()); else if (G.carry && now() - G.carry.t < 15000) for (const l of G.carry.list) me.order(l); G.carry = null; if (why === 'join' && !G.kept && me.seat >= 0) { G.k0 = me.sim.kills[me.seat]; G.d0 = me.sim.deaths[me.seat]; } openHud(); },
    onSeats() { settleT = 0; }, onDrift(d) { note('drift at step ' + d.tick); }, onLost() { note('connection lost'); }, onVersion() { home('Your page and the host’s page are different versions. Reload both.'); }
  };
  const session = o => FSNet.create({ who: WHO, name: myName(), ...hooks, ...o });
  function openHud() { $('#hud').hidden = false; show(null); hud.live = net.seat >= 0; keepAwake(); if (!store.get('fs-seen')) { store.set('fs-seen', 1); hud.tip(net.sim.town ? (PC ? 'Click' : 'Tap') + ' Idle, then ' + (PC ? 'right-click' : 'tap') + ' a wood to put your first peasants to work. Nobody works until you say so. Build a mill, mines and houses, then a fort.' : PC ? 'Drag a box around your men, then right-click where they should go.' : 'Tap a formation, then tap where it should go. Two fingers move the view.', 9000); } else if (net.seat < 0) hud.tip('No army is free, so you are watching.', 6000); }
  function start() {
    const ids = new Map(), team = s => { const k = s.team ? 't' + s.team : s; if (!ids.has(k)) ids.set(k, ids.size); return ids.get(k); }, l = G.seats; stopDemo(); G.phase = 'battle'; G.host = true; G.hostWho = WHO; G.levels = l.map(s => s.who ? 2 : s.level); G.people = new Map(l.map((s, i) => [s, i]).filter(([s]) => s.who).map(([s, i]) => [s.who, { name: s.who === WHO ? myName() : s.name, seat: i }]));
    const opt = { seed: 1 + Math.floor(Math.random() * 4294967290), ...(G.mode ? { mode: 1, len: G.len, rich: G.rich } : {}), land: G.land, map: G.map ? D.MAPS[G.map - 1][1] : S.mapFor(l.length, total(), G.mode ? G.len : -1), people: fair(), players: l.map(s => ({ nation: s.nation, mix: s.mix, team: team(s), color: s.color, brain: s.who ? 0 : s.level, men: s.men, ...(G.mode ? { gift: s.who ? 0 : s.gift } : {}) })) }, mine = l.findIndex(s => s.who === WHO);
    G.solo = !room || G.solo && !(net && net.seats.size); toast('Painting the field…', 0); show(null); setTimeout(() => { if (!net || !net.host || net.room !== room) { if (net) net.stop(); net = session({ role: 'host', room, seat: mine }); } net.seat = mine; net.paused = false; G.had = G.alone = 0; net.start(opt); toast(''); openHud(); if (room) { lobby(); crowd(); } else door(); }, 40);
  }
  async function door() {   // a match against the computer can be joined too. Nothing changes until somebody shows up
    const n = net; if (!window.KoehlLive) return; const r = await KoehlLive.room(); if (!r) return; if (net !== n || room || G.phase !== 'battle') { r.leave(); return; } room = r; G.base = r.code; G.epoch = 0; n.attach(r); wire();
  }
  function follow(r, sim) { G.solo = false; const old = net; G.carry = sim && old ? { t: now(), list: old.unsent(10000) } : null; if (old) old.stop(); G.host = false; net = session({ role: 'guest', room: r, sim, seat: old ? old.seat : -1, stats: sim && old ? old.stats : null }); if (sim) hud.live = false; }
  const others = () => net && net.host ? net.seats.size : 1;

  let settleT = 0, stepT = 0;
  function settle() {   // the host's housekeeping, once a second: armies without a person get the computer, and the other way around
    const t = now(); if (t - settleT < 1000 || !net || !net.sim) return; settleT = t; const sim = net.sim; if (G.phase !== 'battle') return;
    if (net.host) {
      const held = new Set(net.seats.values()); if (net.seat >= 0) held.add(net.seat); for (let o = 0; o < sim.armies; o++) if (!sim.out[o] && !sim.winner) { if (held.has(o) && sim.brain[o]) net.orderFor([[255, S.BRAIN, [o], 0]]); else if (!held.has(o) && !sim.brain[o]) net.orderFor([[255, S.BRAIN, [o], G.levels[o] || 2]]); }
      for (const [w, p] of G.people) if (w !== WHO && p.seat >= 0) { if (held.has(p.seat)) p.gone = 0; else if (!p.gone) { p.gone = t; hud.log(`${p.name} dropped out. The computer takes over`, 'bad'); } }
      if (net.seats.size) { G.had = t; if (net.paused) { net.paused = false; if (!$('#sCard').hidden && !G.over) show(null); hud.log('Somebody joined, so the battle goes on', 'good'); } } crowd(); G.rivals = Math.max(G.rivals, [...net.seats.values()].filter(o => o >= 0 && net.seat >= 0 && sim.team[o] !== sim.team[net.seat]).length); if (G.solo && (net.seats.size || net.seat >= 0 && sim.out[net.seat])) forget(); else if (t - savedT > 15000 && !net.paused) save(); store.set('fs-back', G.had ? { code: nextCode(1), t: Date.now() } : null, sessionStorage);
    } else { G.rivals = Math.max(G.rivals, [...G.people].filter(([w, p]) => w !== WHO && p.seat >= 0 && net.seat >= 0 && sim.team[p.seat] !== sim.team[net.seat]).length); store.set('fs-back', { code: room ? room.code : G.base, t: Date.now() }, sessionStorage); }
    hud.names(labels()); if (sim.winner && !G.over) { G.over = t; if (G.solo) forget(); keepScore(); setTimeout(() => { if (G.phase === 'battle' && net && net.sim === sim) finish(); }, 2600); }
    if (net.seat >= 0 && sim.out[net.seat] && !G.told) { G.told = 1; hud.live = false; if (!sim.winner) hud.tip((sim.town ? 'Your town has fallen.' : 'Your army is beaten.') + ' You can keep watching or leave from the menu.', 9000); } else if (net.seat >= 0 && !sim.out[net.seat]) G.told = 0;
  }
  function keepScore(quit) {   // once per match, for this player only
    if (G.kept || !net || net.seat < 0) return; G.kept = true; const sim = net.sim, o = net.seat, w = sim.winner, result = quit || !w ? 'loss' : w === 255 ? 'draw' : w === sim.team[o] + 1 ? 'win' : 'loss';
    if (window.KoehlStats) KoehlStats.match({ result, rivals: G.rivals, mode: sim.town ? 'build-up' : 'battle', stats: { kills: Math.max(0, sim.kills[o] - G.k0), deaths: Math.max(0, sim.deaths[o] - G.d0) } });
  }
  function finish() {
    const sim = net.sim, o = net.seat, w = sim.winner, won = o >= 0 && w === sim.team[o] + 1, l = labels(), title = w === 255 ? 'A draw' : o < 0 ? 'The battle is over' : won ? 'Victory' : 'Defeat', who = sim.opt.players.map((p, i) => i).filter(i => sim.team[i] + 1 === w).map(i => l[i]), t = Math.round(sim.ended / 10);
    const rows = sim.opt.players.map((p, i) => i).sort((a, b) => (sim.team[b] + 1 === w) - (sim.team[a] + 1 === w) || sim.kills[b] - sim.kills[a]); store.set('fs-back', null, sessionStorage);
    if (sim.town) return townEnd(title, l, who, t); card(`<h2>${title}</h2><p></p><table><tr><th>Army</th><th>Nation</th><th>Defeated</th><th>Lost</th><th>Left</th></tr>${rows.map(i => `<tr><td><i style="background:${COLORS[sim.opt.players[i].color]}"></i><span></span></td><td>${D.NATIONS[sim.nation[i]].name}</td><td>${sim.kills[i]}</td><td>${sim.deaths[i]}</td><td>${sim.left[i]} of ${sim.start[i]}</td></tr>`).join('')}</table><div class="btns">${G.host ? '<button class="go" id="cAgain">Play again</button><button id="cSet">Change the setup</button>' : ''}<button id="cHome">Leave</button><button id="cRead">Copy test readings</button></div>`);
    const p = $('#card p'); p.textContent = (w === 255 ? 'Nobody was left standing' : (who.join(' and ') === 'You' ? 'You held' : who.join(' and ') + (who.length > 1 || who[0] === 'You' ? ' held' : ' holds')) + ' the field') + ` after ${Math.floor(t / 60)} min ${t % 60} s.` + (G.host ? '' : ' The host can start another battle.'); [...$('#card').querySelectorAll('td span')].forEach((s, k) => { s.textContent = l[rows[k]]; });
    if (G.host) { $('#cAgain').onclick = () => { backToSeats(); start(); }; $('#cSet').onclick = () => { backToSeats(); if (net) net.stop(); net = null; setup(); lobby(); }; } $('#cHome').onclick = () => home(); $('#cRead').onclick = e => readings(e.target);
  }
  function townEnd(title, l, who, secs) {   // Build-up: everybody's score, and where it came from
    const sim = net.sim, t = sim.town, w = sim.winner, sc = sim.opt.players.map((p, i) => t.score(i)), sum = i => sc[i][0] + sc[i][1] + sc[i][2], rows = sim.opt.players.map((p, i) => i).sort((a, b) => (sim.team[b] + 1 === w) - (sim.team[a] + 1 === w) || !!sim.out[a] - !!sim.out[b] || sum(b) - sum(a)), timed = sim.ended >= t.limit, teams = new Set(sim.team).size < sim.armies;
    card(`<h2>${title}</h2><p></p><table><tr><th>Army</th><th>Nation</th><th>People</th><th>Enemies defeated</th><th>Buildings</th><th>Score</th></tr>${rows.map(i => `<tr><td><i style="background:${COLORS[sim.opt.players[i].color]}"></i><span></span></td><td>${D.NATIONS[sim.nation[i]].name}</td>${sc[i].map(v => `<td>${num(v)}</td>`).join('')}<td><b>${sim.out[i] ? 'Out' : num(sum(i))}</b></td></tr>`).join('')}</table><div class="btns">${G.host ? '<button class="go" id="cAgain">Play again</button><button id="cSet">Change the setup</button>' : ''}<button id="cHome">Leave</button><button id="cRead">Copy test readings</button></div>`);
    const names = who.join(' and '); $('#card p').textContent = (w === 255 ? timed ? 'Time is up, and the best scores are equal' : 'Nobody is left' : timed ? `Time is up. ${names} ${names === 'You' || who.length > 1 ? 'have' : 'has'} the best score` : `${names} ${names === 'You' || who.length > 1 ? 'are' : 'is'} the last one standing after ${Math.floor(secs / 60)} min ${secs % 60} s`) + '.' + (teams && timed ? ' Teams add their scores together.' : '') + (G.host ? '' : ' The host can start another one.');
    [...$('#card').querySelectorAll('td span')].forEach((s, k) => { s.textContent = l[rows[k]]; }); if (G.host) { $('#cAgain').onclick = () => { backToSeats(); start(); }; $('#cSet').onclick = () => { backToSeats(); if (net) net.stop(); net = null; setup(); lobby(); }; } $('#cHome').onclick = () => home(); $('#cRead').onclick = e => readings(e.target);
  }
  function backToSeats() {   // people who joined along the way keep their army for the next battle
    const sim = net.sim, here = new Set(net.seats.values()); G.seats = sim.opt.players.map((p, i) => { const h = [...G.people].find(([w, q]) => q.seat === i && (w === WHO || here.has(i))); const s = G.seats[i] || {}; return { who: h ? h[0] : '', name: h ? h[1].name : '', nation: p.nation, mix: p.mix, team: s.team || 0, color: p.color, level: h ? 0 : G.levels[i] || 2, men: p.men || 0, gift: p.gift || 0 }; });
  }
  function pauseMenu() {
    if (!net || !net.sim) return; const solo = net.host && !net.seats.size; if (solo && !net.sim.winner) net.paused = true; if (net.sim.winner && G.over) return finish(); const kept = solo && save();
    card(`<h2>${solo ? 'Paused' : 'Menu'}</h2><p id="cTxt"></p><div class="btns"><button class="go" id="cGo">Back to the battle</button>${room ? '<button id="cInv">Invite a friend</button>' : ''}<button id="cHow">How to play</button>${kept ? '<button id="cKeep">Save and leave</button><button id="cQuit">Give up</button>' : '<button id="cQuit">Leave the battle</button>'}</div><div class="btns"><button id="cRead">Copy test readings</button></div>`);
    const m = readout(); $('#cTxt').textContent = (solo ? kept ? 'The battle waits for you, even if you close the page.' : 'The battle waits for you.' : 'The battle goes on while this is open.') + ` ${m.fps} frames a second.` + (room && !solo ? ` ${m.link ? (m.link.path === 'relay' ? 'Connected through a relay' : m.link.path === 'direct' ? 'Connected across the internet' : 'Connected') + ', ' : ''}orders take ${(m.delay / 1000).toFixed(2)} s.` : '') + (room ? ` Room ${room.code}.` : '');
    $('#cGo').onclick = resume; $('#cHow').onclick = () => help(pauseMenu); if (room) $('#cInv').onclick = e => invite(e.target); $('#cRead').onclick = e => readings(e.target); if (kept) $('#cKeep').onclick = () => { save(); store.set('fs-back', null, sessionStorage); home('Saved. Carry on whenever you like.'); }; $('#cQuit').onclick = () => { const sim = net.sim; if (G.solo) forget(); if (net.seat >= 0 && (sim.tick > 300 || sim.out[net.seat])) keepScore(true); store.set('fs-back', null, sessionStorage); home(); };
  }
  function resume() { show(null); if (net) net.paused = false; }

  /* ---------- the host is gone: somebody else takes over ---------- */
  function nextCode(step) { const CH = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; let h = 2166136261, s = ''; for (const c of G.base + '#' + (G.epoch + step)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); for (let i = 0; i < 4; i++) { h = Math.imul(h ^ (h >>> 15), 0x5bd1e995); s += CH[(h >>> 0) % CH.length]; } return s; }
  const until = async (f, ms) => { const t = now(); while (now() - t < ms) { if (f()) return true; await sleep(100); } return false; };
  async function handover() {
    G.moving = true; const n = net, old = room, code = nextCode(1), back = () => now() - n.heard < 1500, here = () => net === n && G.phase === 'battle'; note('host silent'); $('#hNet').textContent = 'The host is gone. Finding a new one…'; $('#hNet').hidden = false;
    const line = [...G.people].filter(([w, p]) => p.seat >= 0 && w !== G.hostWho).sort((a, b) => a[1].seat - b[1].seat).map(([w]) => w), place = line.indexOf(WHO) < 0 ? line.length : line.indexOf(WHO);
    for (let go = 0; go < 14 && here(); go++) {
      if (back()) break; let r = null;
      if (go >= place) {   // this device's turn to try. Being able to open the room also proves it is not our own internet that is down
        try { r = await KoehlRoom.connect('host', code, ID); } catch (e) { r = null; if (!e || e.code !== 'code-taken') { await sleep(1500); continue; } }
        if (r) { if (await until(back, 1500) || !here()) { r.leave(); break; } const sim = n.sim, s = n.seat, list = n.unsent(); n.stop(); G.was = old.code; G.took = now(); G.looked = 0; old.leave(); room = r; G.host = true; G.hostWho = WHO; G.epoch++; G.peers.clear(); G.levels = G.levels.length === sim.armies ? G.levels : sim.opt.players.map(p => p.brain || 2); G.had = now(); G.alone = now() - 14000; net = session({ role: 'host', room: r, sim, seat: s, stats: n.stats }); for (const l of list) net.order(l); wire(); lobby(); crowd(); note('took over as host'); hud.log('The host left. This device runs the battle now', 'good'); history.replaceState(null, '', location.pathname + location.search); break; }
      }
      try { r = await KoehlRoom.connect('guest', code, ID); } catch (e) { await sleep(1000); continue; }
      const ok = await until(() => r.connected() || back(), 6500); if (back() || !here()) { r.leave(); break; } if (ok) { switchTo(r, code); break; } r.leave();
    }
    G.moving = false; $('#hNet').hidden = true; if (here() && !back()) { note('no new host'); n.heardAt = now(); }
  }
  function switchTo(r, code, step = 1) { const sim = net.sim, old = room; note('follows a new host'); follow(r, sim); room = r; if (old) old.leave(); G.epoch += step; G.was = ''; G.peers.clear(); wire(); history.replaceState(null, '', '#room-' + code); $('#hNet').textContent = 'Catching up…'; $('#hNet').hidden = false; }
  /* Knock on a room over fresh connections until its host is heard. A new try starts every 3.5 seconds without giving up on the
   * last ones, because slow networks need the time and dead ones never answer. Answers the room, or null when give() says stop.
   * home: only a host that is not itself looking for a new home, so two devices never swap places */
  function seek(code, give, home) {
    return new Promise(done => {
      const tries = []; let next = 0, busy = 0, over = false; const end = r => { if (over) return; over = true; clearInterval(timer); for (const q of tries) if (q !== r) q.leave(); done(r); };
      const knock = async () => {
        busy++; let r = null; try { r = await KoehlRoom.connect('guest', code, ID); } catch (e) { next = Math.min(next, now() + 700); } busy--; if (!r) return; if (over) { r.leave(); return; }
        tries.push(r); if (tries.length > 3) tries.shift().leave(); r.on('P', m => { if (!m.isMe && m.data && m.data.host !== WHO && !(home && m.data.away)) end(r); });
      };
      const look = () => { if (give(tries)) end(null); else if (now() >= next && busy < 3) { next = now() + 3500; knock(); } }, timer = setInterval(look, 100); look();
    });
  }
  /* The host went quiet. It may only be the connection, as when a phone goes from Wi-Fi to cellular and every old link is dead.
   * Try new ones right away, long before anybody takes over */
  async function reconnect() {
    const n = net, code = room.code, fine = () => net !== n || G.phase !== 'battle' || n.ready && now() - n.heard < 900; G.seeking = true; n.hold = now(); note(n.ready ? 'quiet, reconnecting' : 'joining got stuck, reconnecting'); if (!G.moving) { $('#hNet').textContent = 'Reconnecting…'; $('#hNet').hidden = false; }
    const r = await seek(code, fine); n.hold = 0; if (r && !fine()) { switchTo(r, code, 0); note('reconnected'); } else { if (r) r.leave(); if (net === n && !G.moving) $('#hNet').hidden = true; } G.seeking = false;
  }
  /* This device took over, but nobody came along. Perhaps the old host is fine and it was our own connection that broke. Then the
   * others are still playing in the old room, so go back there */
  async function lookBack() {
    G.seeking = true; const n = net, code = G.was, t = now(), stay = () => net !== n || G.phase !== 'battle' || n.seats.size > 0;
    const r = await seek(code, () => stay() || now() - t > 20000, true); if (r && !stay()) { switchTo(r, code, -1); note('back with the old host'); hud.log('Back with the others', 'good'); } else if (r) r.leave(); G.looked = now(); G.seeking = false;
  }
  async function amIReplaced(hold) {   // this device was the host and lost touch. Did the others carry on without it?
    if (G.moving || G.seeking || !room) return; G.seeking = G.away = true; const n = net, code = nextCode(1), t = now(), stay = () => net !== n || G.phase !== 'battle' || (hold ? n.hears(t + 1500) : n.seats.size > 0);   // just awake? Then old messages are still coming in, and old friends are still on the list
    if (hold) { G.moving = n.paused = true; $('#hNet').textContent = 'Welcome back. Looking for the others…'; $('#hNet').hidden = false; }
    const r = await seek(code, tries => stay() || now() - t > (hold ? 7000 : 15000) || hold && tries.some(q => q.missing > 1)); if (r && !stay()) switchTo(r, code); else { if (r) r.leave(); if (hold && net === n) { n.paused = false; $('#hNet').hidden = true; } } if (hold) G.moving = false; G.seeking = G.away = false;
  }

  /* ---------- a battle behind the menu ---------- */
  let demoTurn = 0; async function startDemo() { if (demo || !view || G.phase === 'battle') return; const a = Math.floor(Math.random() * 4), b = (a + 1 + Math.floor(Math.random() * 3)) % 4, turn = ++demoTurn; await view.ahead([-1, a, b]); if (demo || turn !== demoTurn || G.phase === 'battle' || G.phase === 'joining') return; demo = { sim: S.create({ seed: 1 + Math.floor(Math.random() * 1e9), map: 2560, people: 420, players: [a, b].map((n, i) => ({ nation: n, mix: Math.floor(Math.random() * 3), team: i, brain: 2, color: [0, 2, 3, 4][n] })) }), t: now(), a: 0 }; view.me.who = -2; view.me.bit = 255; view.battle(demo.sim); view.cam.x = demo.sim.size / 2; view.cam.y = demo.sim.size / 2 * view.SY; view.cam.zoom = PC ? 0.95 : 0.62; }
  function stopDemo() { demo = null; demoTurn++; }
  function playDemo(t, dt) { const s = demo.sim; demo.a += Math.min(dt, 120) / 100; while (demo.a >= 1) { demo.a--; view.before(); s.step(); view.after(); } let x = 0, y = 0, n = 0; for (let f = 0; f < s.F; f++) if (s.fN[f] && s.fst[f] === 1) { const w = s.fhot[f] ? 6 : 1; x += s.fx[f] / 64 * w; y += s.fy[f] / 64 * w; n += w; } if (n) { const k = 1 - Math.exp(-dt / 2600), off = W * 0.16 / view.cam.zoom; view.cam.x += (x / n - off - view.cam.x) * k; view.cam.y += (y / n * view.SY - view.cam.y) * k; } view.draw(demo.a); if (s.winner && s.tick - s.ended > 60) { demo = null; startDemo(); } }

  /* ---------- how is this device doing? Pictures get simpler if they cannot keep up, the battle never does ---------- */
  let run = null, judge = { t: 0, n: 0, before: 0, locked: false }, link = null, linkWas = ''; const mid = (a, q) => { if (!a.length) return 0; const b = [...a].sort((x, y) => x - y); return b[Math.min(b.length - 1, Math.floor(b.length * q))]; }, note = t => { if (run && run.log.length < 80) run.log.push(Math.round((now() - run.t0) / 100) / 10 + ' ' + t); };
  function measureFrom() { run = { t0: now(), wait: now() + 3000, frames: [], steps: 0, ms: 0, max: 0, log: [] }; judge = { t: 0, n: 0, before: 0, locked: false }; }
  function pace(gap) { judge.t += gap; judge.n++; if (judge.t < 4000) return; const f = judge.n / judge.t * 1000; judge.t = judge.n = 0; if (judge.locked) return; if (judge.before) { if (f < judge.before * 1.08) { view.setLevel(view.level - 1); judge.locked = true; } judge.before = 0; return; } if (f < 48 && view.level < view.levels - 1) { judge.before = f; view.setLevel(view.level + 1); run.frames.length = 0; } }
  function readout() { const f = run.frames, tot = f.reduce((a, b) => a + b, 0), st = net.stats, sim = net.sim; return { ...(sim.town ? { kind: 'build-up', size: sim.size, people: [...sim.town.pop], buildings: [...sim.town.bown].filter(b => b).length } : {}), soldiers: sim.N, living: sim.living, armies: sim.armies, seconds: Math.round((now() - run.t0) / 1000), tick: sim.tick, fps: tot ? Math.round(f.length / tot * 1000) : 0, slow: f.length ? Math.round(1000 / mid(f, 0.99)) : 0, step: +(run.ms / Math.max(1, run.steps)).toFixed(2), stepMax: +run.max.toFixed(1), draw: +view.stats.cpu.toFixed(2), level: view.level, role: net.host ? 'host' : 'guest', network: kind(), linked: others(), link: room && (!net.host || net.seats.size) ? link : null, checks: st.checks, drifts: st.drifts, repairs: st.repairs, orders: st.delays.length, delay: Math.round(mid(st.delays, 0.5)), delay95: Math.round(mid(st.delays, 0.95)), ownOrders: st.own.length, ownDelay: Math.round(mid(st.own, 0.5)), gap95: Math.round(mid(st.gaps, 0.95)), gapMax: Math.round(st.gapMax), log: run.log }; }
  const readings = b => copy(b, { ...readout(), tries: FSNet.tries(5) });
  async function copy(b, what) { const t = 'Frontier Skirmish stage 3, build 12\n' + JSON.stringify({ ...what, screen: [W, H, devicePixelRatio], device: navigator.userAgent }); try { await navigator.clipboard.writeText(t); b.textContent = 'Copied'; } catch (e) { prompt('Copy this:', t); } }
  setInterval(async () => {
    const l = FSNet.links.map(q => q.pc).filter(c => c.connectionState !== 'closed' && c.connectionState !== 'new'), c = l.filter(q => q.connectionState === 'connected').pop() || l[l.length - 1]; if (!c || !run) return; let pair = null, by = {}; try { (await c.getStats()).forEach(r => { by[r.id] = r; if (r.type === 'transport' && r.selectedCandidatePairId) pair = r.selectedCandidatePairId; if (!pair && r.type === 'candidate-pair' && r.selected) pair = r.id; }); } catch (e) { return; }
    const p = by[pair], k = [p && by[p.localCandidateId], p && by[p.remoteCandidateId]].map(q => q && q.candidateType); link = { path: !p ? 'none' : k.includes('relay') ? 'relay' : k.every(q => q === 'host') ? 'same network' : 'direct', kinds: k.join('-'), rtt: p && p.currentRoundTripTime != null ? Math.round(p.currentRoundTripTime * 1000) : null, state: c.connectionState }; const w = link.path + ' ' + link.state; if (w !== linkWas) { linkWas = w; note('link: ' + w + ' ' + (link.rtt || '?') + ' ms'); }
  }, 1000);

  /* ---------- the main loop ---------- */
  let last = 0, beat = now(), shownAt = now(), lock = null; const LINE = navigator.connection, kind = () => LINE && LINE.type || undefined; let lineWas = kind();   // Android tells what the phone is connected to
  if (LINE && LINE.addEventListener) LINE.addEventListener('change', () => { if (kind() === lineWas) return; note('network: ' + lineWas + ' to ' + (lineWas = kind())); });
  async function keepAwake() { try { if (navigator.wakeLock && !lock) { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null; }); } } catch (e) { } }
  function pulse() {   // also runs from a timer, so the battle goes on when pictures are paused
    const t = now(), slept = t - beat; beat = t; if (G.phase !== 'battle' || !net) return; if (slept > 1500) net.heardAt = t;   // it was this device that stood still, so give the host a moment to be heard again
    if (net.host && slept > 6000 && G.had) { G.had = t; G.alone = t - 10000; note('slept ' + Math.round(slept / 1000) + ' s'); amIReplaced(true); } else if (net.host && room && G.had && !G.seeking && !net.seats.size && t - G.had > 3000 && t - G.had < 80000 && t - (G.alone || 0) > 18000) { G.alone = t; amIReplaced(false); }
    if (net.host && G.was && room && !G.moving && !G.seeking && !net.seats.size && t - G.took > 300 && t - G.took < 180000 && t - G.looked > 8000) lookBack();
    net.pump(); settle(); if (net.host || document.hidden || net.sim && net.sim.winner) return;
    if (!net.ready) {   // still getting the battle. No progress for a while? Then this connection is no good, so try another
      const still = Math.min(t - shownAt, t - net.moved, t - (net.heardAt || 0)); if (!G.seeking && !G.moving && still > 7000) reconnect(); if (net.sim && !G.moving && still > 15000) handover(); else if (!net.sim && t - G.tryT > 60000) home('Could not get into that battle. Please try again.'); return;
    }
    const quiet = Math.min(t - shownAt, t - Math.max(net.heard, net.heardAt || 0));
    if (!G.seeking && quiet > 2200) reconnect();   // not sooner: just after a network change new connections get cut again, and the room often recovers by itself
    if (!G.moving && quiet > 5500) handover();
  }
  function frame(t) {
    requestAnimationFrame(frame); const gap = t - last, dt = Math.min(200, gap); last = t; pulse(); if (demo && G.phase !== 'battle') { playDemo(t, dt); return; } if (!net || !net.sim || G.phase !== 'battle') return;
    hud.frame(t, dt); view.draw(net.paused ? 1 : net.alpha); if (run && !document.hidden && t > run.wait && gap < 1000 && !net.paused) { run.frames.push(gap); if (run.frames.length > 60000) run.frames.shift(); pace(gap); } else if (run && gap > 1500 && gap < 1e6 && !document.hidden && t - shownAt > gap + 500) note('froze ' + (gap / 1000).toFixed(1) + ' s');
  }
  document.addEventListener('visibilitychange', () => { note(document.hidden ? 'page hidden' : 'page shown'); if (!document.hidden) { shownAt = now(); if (net) net.heardAt = now(); if (G.phase === 'battle') keepAwake(); } if (run) run.wait = now() + 1500; judge.t = judge.n = 0; if (document.hidden && G.phase === 'battle' && net && net.host && !net.seats.size && !net.sim.winner) { if (net.paused) save(); else pauseMenu(); } });
  setInterval(pulse, 40);
  addEventListener('pagehide', () => { save(); if (G.phase === 'battle' && net && net.sim && net.sim.tick > 300 && net.sim.winner) keepScore(); });
  addEventListener('hashchange', () => { const h = /^#room-([A-Za-z0-9]{4})$/.exec(location.hash); if (h && G.phase !== 'battle') enter(h[1].toUpperCase()); });

  /* who is playing right now (shared by every game on the hub) */
  if (window.KoehlLive) KoehlLive.game(() => {
    if (G.phase === 'home') return $('#sHome').hidden ? null : 'menu'; if (!room || !G.host || G.moving) return null; if (G.phase === 'setup') return { code: room.code, people: G.seats.filter(s => s.who).length, seats: 8, doing: 'wait' };
    if (G.phase !== 'battle' || !net || !net.sim || net.sim.winner) return null; const sim = net.sim, people = 1 + net.seats.size; let free = 0; const held = new Set(net.seats.values()); held.add(net.seat); for (let o = 0; o < sim.armies; o++) if (!held.has(o) && !sim.out[o]) free++; return { code: room.code, people, seats: people + free, doing: people > 1 ? 'match' : 'cpu' };
  });

  /* ---------- begin ---------- */
  window.FS = { G, get net() { return net; }, get view() { return view; }, get hud() { return hud; }, get room() { return room; }, readout, start, enter, home, nextCode, save, carryOn };   // for tests
  fit(); const h = /^#room-([A-Za-z0-9]{4})$/.exec(location.hash); if (h) { show(null); toast('Joining ' + h[1].toUpperCase() + '…', 0); }
  setTimeout(() => {
    try { view = FSView.create(field); } catch (e) { toast('This browser cannot draw the battle. Try an up-to-date Chrome, Safari or Firefox.', 0); $('#bSolo').disabled = $('#bHost').disabled = $('#bJoin').disabled = true; console.error(e); return; }
    hud = FSHud.create({ view, at, field, send: l => net && net.order(l), menu: pauseMenu }); fit(); requestAnimationFrame(frame); if (h) enter(h[1].toUpperCase()); else home();
  }, 50);
})();
