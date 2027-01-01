/* The battle screen and the controls. One game, two layouts: big buttons and fingers on a phone, mouse and shortcuts on a computer.
 * Everything here ends in send(orders). Nothing here touches the battle itself. */
(function (root) {
  'use strict';
  const S = root.FSSim, D = root.FSData, TYPE = S.TYPE, SUB = S.SUB, $ = s => document.querySelector(s);
  const svg = d => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`, dots = l => l.map(([x, y]) => `<circle class="f" cx="${x}" cy="${y}" r="1.9"/>`).join('');
  const ICON = {
    menu: svg('<path d="M4 7h16M4 12h16M4 17h16"/>'), line: svg(dots([[4, 9], [8, 9], [12, 9], [16, 9], [20, 9], [4, 15], [8, 15], [12, 15], [16, 15], [20, 15]])), column: svg(dots([[9, 4], [15, 4], [9, 9.3], [15, 9.3], [9, 14.6], [15, 14.6], [9, 20], [15, 20]])),
    square: svg(dots([[5, 5], [9.7, 5], [14.3, 5], [19, 5], [5, 9.7], [19, 9.7], [5, 14.3], [19, 14.3], [5, 19], [9.7, 19], [14.3, 19], [19, 19]])), hold: svg('<path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z"/>'),
    defend: svg('<path d="M10 3l6 2.6v4.6c0 4.4-2.6 7-6 8.8-3.4-1.8-6-4.4-6-8.8V5.6z"/><path d="M15 20h6m-2.5-2.5L21 20l-2.5 2.5"/>'), chase: svg('<path d="M3 12h13M11 6l6 6-6 6M20 5v14"/>'), charge: svg('<path d="M4 20L18 6M14 4h6v6M20 20L13.5 13.5M4 4l5 5M4 9V4h5"/>'),
    refill: svg('<circle cx="8" cy="7" r="3"/><path d="M2.5 19c0-4 2.5-6.5 5.5-6.5S13.5 15 13.5 19M18 9v8M14 13h8"/>'), patrol: svg('<path d="M4 8h14l-3-3M20 16H6l3 3"/>' + dots([[4, 12], [20, 12]])), guard: svg('<path d="M15 3l5 2v3.5c0 3.5-2 5.5-5 7-3-1.5-5-3.5-5-7V5z"/><circle cx="6" cy="13" r="2.4"/><path d="M2 21c0-3 1.8-4.6 4-4.6s4 1.6 4 4.6"/>'), quiet: svg('<path d="M3 15l12-6h4M6 13.5V17M4 4l16 16"/>'), more: svg(dots([[6, 12], [12, 12], [18, 12]])), join: svg('<path d="M4 6h5l6 6h5M4 18h5l6-6M17 9l3 3-3 3"/>'), stop: svg('<rect x="6" y="6" width="12" height="12" rx="1.5"/>'), all: svg('<rect x="3" y="3" width="18" height="18" rx="2" stroke-dasharray="4 3"/>' + dots([[9, 9], [15, 9], [9, 15], [15, 15]])), none: svg('<path d="M6 6l12 12M18 6L6 18"/>')
  };
  const STEADY = v => v > 640 ? 'steady' : v > 380 ? 'shaken' : 'about to break';

  function create({ view, at, field, send, menu }) {
    let sim = null, who = -1, pc = false, groups = {}, chips = [], drawnT = 0, mapT = 0, aimed = null, tipT = 0, live = false; const sel = view.me.picked, cam = view.cam, held = new Set();
    const town = root.FSTownHud.create({ view, send: l => { if (live) send(l); }, log: (...a) => log(...a), tip: (...a) => tip(...a), sel, fresh: () => fresh(), size: () => [W, H], under: (...a) => under(...a), pc: () => pc }); let build = false, raid = 0;   // the controls for Build-up
    let W = 1, H = 1, glide = null; const mouse = { x: -1, y: -1, over: false };

    /* ---------- buttons ---------- */
    const acts = [
      ['set', [['line', 'Line', 'L', () => give(S.SHAPE, S.LINE)], ['column', 'Column', 'K', () => give(S.SHAPE, S.COLUMN)], ['square', 'Square', 'J', () => give(S.SHAPE, S.SQUARE)]]],
      ['set', [['hold', 'Hold', 'H', () => give(S.STANCE, S.HOLD)], ['defend', 'Defend', 'D', () => give(S.STANCE, S.DEFEND)], ['chase', 'Chase', 'F', () => give(S.STANCE, S.CHASE)]]],
      ['one', [['charge', 'Charge', 'C', () => { give(S.CHARGE, -1); for (const f of sel) { const g = sim.fnear[f]; if (g >= 0) view.mark(sim.fx[g] / SUB, sim.fy[g] / SUB, 'attack'); } }]]], ['one', [['refill', 'Refill', 'R', () => give(S.REFILL)]]], ['one', [['patrol', 'Patrol', 'P', () => aim('patrol')]]], ['one', [['guard', 'Guard', 'E', () => aim('guard')]]], ['one', [['quiet', 'Hold fire', 'X', () => { const l = [...sel].filter(ready); give(S.QUIET, l.every(f => sim.fquiet[f]) ? 0 : 1); }]]], ['one', [['join', 'Join', 'G', () => { const l = [...sel].filter(ready); if (l.length && live) send([[who, S.T.JOIN, l]]); }]]], ['one', [['stop', 'Stop', 'S', () => give(S.HALT)]]], ['one', [['more', 'More', '', () => { page = 1 - page; fresh(); }]]], ['one', [['all', 'All', 'A', all]]], ['one', [['none', 'Clear', 'Esc', () => { sel.clear(); fresh(); }]]]
    ], btn = {};
    $('#hMenu').innerHTML = ICON.menu; $('#hMenu').onclick = () => menu();
    for (const [kind, l] of acts) { const box = kind === 'set' ? document.createElement('div') : null; if (box) box.className = 'set'; for (const [id, label, key, fn] of l) { const b = document.createElement('button'); b.className = 'act' + (id === 'charge' ? ' hot' : ''); b.innerHTML = ICON[id] + `<span>${label}</span><kbd>${key}</kbd>`; b.onclick = fn; btn[id] = b; (box || $('#hActs')).append(b); } if (box) $('#hActs').append(box); }
    const mine = () => { const l = []; if (sim && who >= 0) for (let f = sim.base[who] + sim.first; f < sim.base[who + 1]; f++) if (sim.fN[f] > 0) l.push(f); return l; }, ready = f => sim.fst[f] === 1;
    function give(what, ...more) { const l = [...sel].filter(ready); if (l.length && live) send([[who, what, l, ...more]]); aimed = null; if (what === S.SHAPE || what === S.STANCE || what === S.QUIET) { shown = { what, v: more[0], t: performance.now() }; } fresh(); }
    /* Patrol and Guard ask where or whom: the next tap answers. On a narrow screen they are behind More */
    const LATER = ['patrol', 'guard', 'quiet', 'join'], wide = () => pc && W >= 1180; let page = 0;
    function aim(what) { aimed = aimed === what || !what ? null : what; page = 0; if (aimed) tip(aimed === 'patrol' ? `${pc ? 'Click' : 'Tap'} the other end of the patrol. They walk back and forth from here.` : `${pc ? 'Click' : 'Tap'} ${build ? 'a formation or a building' : 'the formation'} they should guard.`, 6000); else tip(''); fresh(); }
    function aimAt(p, reach) {
      const l = [...sel].filter(ready); if (!l.length || !live) { aimed = null; return; }
      if (aimed === 'patrol') { const [x, y] = view.toField(p.x, p.y); send([[who, S.PATROL, l, x, y]]); view.mark(x, y, 'move'); for (const f of l) view.mark(sim.fx[f] / SUB, sim.fy[f] / SUB, 'move'); aimed = null; tip('On patrol.', 1500); fresh(); return; }
      const b = build ? town.friendly(p) : -1, f = b >= 0 ? -1 : under(p.x, p.y, reach), own = f >= 0 && sim.team[sim.fown[f]] === sim.team[who] && TYPE[sim.ftyp[f]].cls !== 'folk', some = l.filter(g => g !== f);
      if (b < 0 && (!own || !some.length)) { tip(own ? 'They cannot guard themselves. Pick another formation.' : build ? 'That is not one of yours. Pick a formation or a building.' : 'Pick one of your own formations.', 2600); return; }
      send([[who, S.GUARD, some, b >= 0 ? 1 : 0, b >= 0 ? b : f]]); if (b >= 0) view.mark(sim.town.bx[b], sim.town.by[b], 'move'); else view.mark(sim.fx[f] / SUB, sim.fy[f] / SUB, 'move'); aimed = null; tip(`Guarding the ${b >= 0 ? town.called(b) : TYPE[sim.ftyp[f]].name.toLowerCase()}.`, 1800); fresh();
    }
    let shown = null;   // lights up a button the moment it is pressed, before the order has gone around
    function all() { sel.clear(); for (const f of mine()) if (ready(f)) sel.add(f); town.picked(); fresh(); }
    const troop = f => f >= sim.base[who] + sim.first && f < sim.base[who + 1];   // one of my formations of soldiers. Peasants never are
    function pick(list, add) { if (!add) sel.clear(); for (const f of list) if (troop(f)) sel.add(f); town.picked(); fresh(); }
    Object.assign(town.hooks, { all, any: () => mine().some(ready), home: () => home(), look: (x, y) => { glide = { x, y: level(x, y) }; }, ping: (x, y) => view.mark(x, y, 'attack'), label: o => armies[o] ? armies[o].name.textContent : '' });

    function fresh() {
      if (!sim) return; if (build) { const s = chipList().map(f => f + '.' + sim.ftyp[f]).join(); if (s !== chipSig) makeChips(); } for (const f of sel) if (!sim.fN[f] || sim.fown[f] !== who) sel.delete(f); const l = [...sel].filter(ready), any = l.length > 0, same = (A, v) => any && l.every(f => A[f] === v);
      if (!any) { aimed = null; page = 0; } const wd = wide(), second = !wd && page === 1;
      for (const id in btn) btn[id].parentNode.className === 'set' ? btn[id].parentNode.hidden = !any || second : btn[id].hidden = any && !wd && id !== 'more' && id !== 'none' && LATER.includes(id) !== second ? true : id === 'more' ? !any || wd : id === 'all' ? build || any && !pc : id === 'join' ? !build || !l.some((f, i) => l.some((g, j) => j > i && sim.ftyp[f] === sim.ftyp[g])) : !any;
      const sh = shown && performance.now() - shown.t < 500 ? shown : null; ['line', 'column', 'square'].forEach((k, i) => btn[k].setAttribute('aria-pressed', String(sh && sh.what === S.SHAPE ? sh.v === i : same(sim.fshape, i)))); ['hold', 'defend', 'chase'].forEach((k, i) => btn[k].setAttribute('aria-pressed', String(sh && sh.what === S.STANCE ? sh.v === i : same(sim.fstance, i))));
      btn.more.querySelector('span').textContent = second ? 'Back' : 'More'; for (const k of ['patrol', 'guard']) btn[k].setAttribute('aria-pressed', String(aimed === k || !aimed && any && l.every(f => k === 'patrol' ? sim.fplan[f] === 1 : sim.fplan[f] > 1))); btn.quiet.setAttribute('aria-pressed', String(sh && sh.what === S.QUIET ? !!sh.v : same(sim.fquiet, 1)));
      btn.square.disabled = !l.some(f => TYPE[sim.ftyp[f]].cls === 'foot'); btn.column.disabled = btn.line.disabled = !l.some(f => TYPE[sim.ftyp[f]].cls !== 'guns'); btn.refill.disabled = !l.some(f => sim.fN[f] < sim.fn0[f]);
      const t = $('#hSel'); t.hidden = !any; if (any) { const n = l.reduce((s, f) => s + sim.fN[f], 0), v = Math.min(...l.map(f => sim.fmor[f])), hid = l.every(f => sim.fsee[f] !== 255 && !(sim.fsee[f] & ~(1 << sim.team[who]))); t.replaceChildren(l.length === 1 ? TYPE[sim.ftyp[l[0]]].name : l.length + ' formations', Object.assign(document.createElement('span'), { textContent: '  ' + (l.length === 1 ? `${n} of ${sim.fn0[l[0]]}` : n + ' soldiers') + ', ' + (build && l.length === 1 && sim.fin[l[0]] && !sim.fO[l[0]] ? 'inside a building' : sim.floose[l[0]] && l.length === 1 ? 'scattered' : STEADY(v)) + (l.every(f => sim.fplan[f] === 1) ? ', on patrol' : l.every(f => sim.fplan[f] > 1) ? ', on guard' : '') + (l.every(f => sim.fquiet[f]) ? ', holding fire' : '') + (hid ? ', hidden' : '') })); }
      for (const c of chips) { const f = c.f, n = sim.fN[f]; c.el.className = 'chip' + (n ? '' : ' gone') + (sim.fst[f] === 2 ? ' run' : ''); c.el.setAttribute('aria-pressed', String(sel.has(f))); c.n.textContent = sim.fst[f] === 2 ? 'runs' : n; const v = sim.fmor[f]; c.bar.style.width = Math.min(100, n / sim.fn0[f] * 100) + '%'; c.bar.style.background = v > 640 ? 'var(--good)' : v > 380 ? 'var(--warn)' : 'var(--bad)'; let g = ''; for (const k in groups) if (groups[k].includes(f)) g += k; c.g.textContent = g; }
      for (const a of armies) { a.el.className = 'army' + (sim.out[a.o] ? ' out' : '') + (a.o === who ? ' me' : '') + (build && who >= 0 && sim.team[a.o] !== sim.team[who] ? ' plain' : ''); a.bar.style.width = Math.round(Math.min(1, (build ? sim.town.pop[a.o] : sim.left[a.o]) / sim.start[a.o]) * 100) + '%'; }
      if (build) { town.refresh(); if (performance.now() - raid > 1000) { raid = performance.now(); town.alarm(); } }
    }
    let armies = [];
    function names(list) { for (const a of armies) a.name.textContent = list[a.o] || ''; }

    const cards = () => $('#hForms').classList.toggle('many', chips.length * (build ? pc ? 54 : 42 : pc ? 46 : 38) > W - (pc ? 275 : 190));   // too many to fit side by side: smaller ones, in rows
    /* a card for every formation. In Build-up they come and go */
    let chipSig = ''; const chipList = () => { const l = []; if (sim && who >= 0) for (let f = sim.base[who] + sim.first; f < sim.base[who + 1]; f++) if (sim.fN[f] > 0) l.push(f); return l; };
    function makeChips() {
      const s = sim, order = { foot: 0, guns: 1, horse: 2 }, l = chipList(); chipSig = l.map(f => f + '.' + s.ftyp[f]).join(); chips = l.sort((a, b) => order[TYPE[s.ftyp[a]].cls] - order[TYPE[s.ftyp[b]].cls] || s.ftyp[a] - s.ftyp[b] || a - b).map(f => {
        const el = document.createElement('button'), c = view.portrait(s.ftyp[f], s.opt.players[who].color, pc ? 80 : 68), n = document.createElement('b'), bar = document.createElement('i'), g = document.createElement('em'); el.append(c, n, bar, g); el.title = TYPE[s.ftyp[f]].name; el.setAttribute('aria-label', TYPE[s.ftyp[f]].name);
        el.onclick = e => { if (sel.size === 1 && sel.has(f)) look(f); else if (e.shiftKey && sel.has(f)) { sel.delete(f); fresh(); } else pick([f], e.shiftKey); }; return { f, el, n, bar, g };
      }); $('#hForms').replaceChildren(...chips.map(c => c.el)); cards();
    }
    function battle(s, seat, isPc, label) {
      sim = s; who = seat; pc = isPc; live = true; build = !!s.town; $('#hud').classList.toggle('build', build); sel.clear(); aimed = null; page = 0; groups = {}; view.me.who = who; view.me.bit = who >= 0 ? 1 << s.team[who] : 255; $('#hLog').replaceChildren(); shown = null;
      makeChips();
      armies = s.opt.players.map((p, o) => { const el = document.createElement('div'), i = document.createElement('i'), name = document.createElement('span'), u = document.createElement('u'), bar = document.createElement('s'); i.style.background = root.FSView.COLORS[p.color]; u.append(bar); el.append(i, name, u); return { o, el, name, bar }; }); $('#hArmies').replaceChildren(...armies.map(a => a.el)); names(label);
      town.begin(s, who); home(); fresh();
    }
    function home() { const o = who >= 0 ? who : 0; cam.x = sim.hx[o] / SUB; cam.y = sim.hy[o] / SUB * view.SY; cam.zoom = Math.max(pc ? 0.6 : 0.46, Math.min(pc ? 1 : 0.7, H / 700)); const m = sim.size / 2; cam.y = level(sim.hx[o] / SUB, sim.hy[o] / SUB); cam.x += (m - cam.x) * 0.14; cam.y += (m * view.SY - cam.y) * 0.14; }
    const level = (x, y) => cam.y + (view.toScreen(x, y)[1] - H / 2) / cam.zoom;   // hills lift what stands on them: where the camera must be to have this spot in the middle
    function look(f) { const x = sim.fx[f] / SUB, y = sim.fy[f] / SUB; glide = { x, y: level(x, y) }; }
    function log(text, kind) { const p = document.createElement('p'); p.textContent = text; if (kind) p.className = kind; $('#hLog').append(p); while ($('#hLog').children.length > 4) $('#hLog').firstChild.remove(); setTimeout(() => p.remove(), 5200); }
    function tip(text, ms) { const t = $('#hTip'); t.textContent = text || ''; t.hidden = !text; clearTimeout(tipT); if (text && ms) tipT = setTimeout(() => { t.hidden = true; }, ms); }

    /* news from the battle */
    function events(label) {
      const e = sim.ev, E = S.EV; for (let i = 0; i < e.length; i += 5) { const f = e[i + 4]; if (e[i] >= 20) { if (build) town.news(e, i, label); continue; } if (e[i] === E.ROUT && e[i + 3] === who && !sim.out[who]) log(`Your ${TYPE[sim.ftyp[f]].name.toLowerCase()} broke and ran`, 'bad'); else if (e[i] === E.RALLY && e[i + 3] === who) log(`Your ${TYPE[sim.ftyp[f]].name.toLowerCase()} rallied`, 'good'); else if (e[i] === E.OUT) log(e[i + 3] === who ? build ? 'Your town has fallen' : 'Your army is beaten' : `${label[e[i + 3]]} is beaten`, e[i + 3] === who ? 'bad' : who >= 0 && sim.team[e[i + 3]] === sim.team[who] ? 'bad' : 'good'); }
    }

    /* ---------- finding what is under a finger or the mouse ---------- */
    function under(x, y, reach) {   // the formation of the nearest soldier in sight. My own peasants do not count: townhud.js looks after them
      let best = -1, bd = reach * reach; const z = cam.zoom; for (let i = 0; i < sim.N; i++) {
        if (sim.hp[i] <= 0 || build && sim.inb[i]) continue; const f = sim.frm[i]; if (build && sim.fown[f] === who && !troop(f)) continue; if (!(sim.fsee[f] & view.me.bit) && sim.woodAt(sim.x[i], sim.y[i])) continue; const wx = sim.x[i] / SUB, ax = (wx - cam.x) * z + W / 2; if (ax < x - reach || ax > x + reach) continue;
        const ay = view.toScreen(wx, sim.y[i] / SUB)[1] - 14 * z, d = (ax - x) * (ax - x) + (ay - y) * (ay - y); if (d < bd) { bd = d; best = f; }
      } return best;
    }
    function boxed(a, b) { const x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x), y0 = Math.min(a.y, b.y), y1 = Math.max(a.y, b.y), hit = new Map(); for (let i = 0; i < sim.N; i++) { if (sim.hp[i] <= 0 || sim.own[i] !== who || build && sim.inb[i] || !troop(sim.frm[i])) continue; const [sx, sy] = view.toScreen(sim.x[i] / SUB, sim.y[i] / SUB); if (sx > x0 && sx < x1 && sy - 12 * cam.zoom > y0 && sy - 12 * cam.zoom < y1) hit.set(sim.frm[i], (hit.get(sim.frm[i]) || 0) + 1); } return [...hit.keys()].filter(f => ready(f) && (hit.get(f) > 2 || hit.get(f) * 3 > sim.fN[f])); }
    const foeOf = f => f >= 0 && who >= 0 && sim.team[sim.fown[f]] !== sim.team[who];
    function orderAt(p, face, charge, reach) {   // go there, or fight what is there
      const l = [...sel].filter(ready); if (!l.length || !live) return; const f = face === undefined ? under(p.x, p.y, reach) : -1;
      if (foeOf(f)) { send([[who, charge ? S.CHARGE : S.ATTACK, l, f]]); view.mark(sim.fx[f] / SUB, sim.fy[f] / SUB, 'attack'); }
      else { const [x, y] = view.toField(p.x, p.y); send([[who, S.MOVE, l, x, y, face === undefined ? -1 : face]]); view.mark(x, y, 'move'); }
    }
    const compass = (a, b) => { const [x0, y0] = view.toField(a.x, a.y), [x1, y1] = view.toField(b.x, b.y); return Math.atan2(y1 - y0, x1 - x0); }, byte = a => Math.round(a / Math.PI * 128) & 255;   // only turns a drag into an order, so it need not match on every device

    /* ---------- the camera ---------- */
    const lim = () => [Math.min(pc ? 0.3 : 0.36, W / (sim.size + 120)), 2.4],   // out as far as the whole width of the field, in to where you can count buttons
      zoomBy = (k, x, y) => { const a = cam.zoom, [lo, hi] = lim(), b = Math.max(lo, Math.min(hi, a * k)); cam.x += (x - W / 2) * (1 / a - 1 / b); cam.y += (y - H / 2) * (1 / a - 1 / b); cam.zoom = b; glide = null; }, slide = (dx, dy) => { cam.x -= dx / cam.zoom; cam.y -= dy / cam.zoom; glide = null; };

    /* ---------- fingers and mouse ---------- */
    const hands = new Map(), box = $('#hBox'); let touch = null, drag = null, pinch = 0, hush = 0;
    const paintBox = (a, b) => { box.hidden = false; box.style.left = Math.min(a.x, b.x) + 'px'; box.style.top = Math.min(a.y, b.y) + 'px'; box.style.width = Math.abs(a.x - b.x) + 'px'; box.style.height = Math.abs(a.y - b.y) + 'px'; };
    const drop = () => { box.hidden = true; view.me.guide = null; if (touch) clearTimeout(touch.timer); touch = drag = null; };
    field.addEventListener('pointerdown', e => {
      if (!sim) return; const p = at(e); try { field.setPointerCapture(e.pointerId); } catch (_) { }
      if (e.pointerType === 'mouse') { drag = { b: e.button, a: p, p, moved: false, shift: e.shiftKey, charge: e.ctrlKey || e.metaKey }; if (e.button === 1) e.preventDefault(); return; }
      hands.set(e.pointerId, p); if (hands.size === 1) { touch = { a: p, p, moved: false, aim: false, timer: setTimeout(() => { if (touch && !touch.moved && sel.size) { touch.aim = true; const [x, y] = view.toField(touch.a.x, touch.a.y); view.me.guide = [x, y, 0]; touch.face = null; if (navigator.vibrate) navigator.vibrate(12); } }, 380) }; } else { drop(); pinch = 0; hush = performance.now(); }
    });
    field.addEventListener('pointermove', e => {
      const p = at(e); if (e.pointerType === 'mouse') {
        mouse.x = p.x; mouse.y = p.y; mouse.over = true; if (build && town.planning) town.hover(p); if (!drag) return; if (Math.hypot(p.x - drag.a.x, p.y - drag.a.y) > 6) drag.moved = true;
        if (drag.b === 1) slide(p.x - drag.p.x, p.y - drag.p.y); else if (drag.b === 0 && drag.moved && !(build && town.planning)) paintBox(drag.a, p); else if (drag.b === 2 && drag.moved && sel.size) { const [x, y] = view.toField(drag.a.x, drag.a.y); view.me.guide = [x, y, compass(drag.a, p)]; } drag.p = p; return;
      }
      if (!hands.has(e.pointerId)) return; const o = hands.get(e.pointerId); hands.set(e.pointerId, p);
      if (hands.size === 1 && touch) { if (Math.hypot(p.x - touch.a.x, p.y - touch.a.y) > 11) touch.moved = true; touch.p = p; if (touch.aim) { if (touch.moved) { touch.face = compass(touch.a, p); view.me.guide[2] = touch.face; } } else if (touch.moved) { clearTimeout(touch.timer); if (build && town.planning) town.hover(p); else if (who >= 0) paintBox(touch.a, p); else slide(p.x - o.x, p.y - o.y); } }
      else if (hands.size === 2) { slide((p.x - o.x) / 2, (p.y - o.y) / 2); const l = [...hands.values()], d = Math.hypot(l[0].x - l[1].x, l[0].y - l[1].y); if (pinch) zoomBy(d / pinch, (l[0].x + l[1].x) / 2, (l[0].y + l[1].y) / 2); pinch = d; hush = performance.now(); }
    });
    let lastTap = { t: 0, f: -1 };
    const tap = (p, add, reach) => {   // pick a formation. Twice quickly: every one like it on the screen
      const f = under(p.x, p.y, reach), now = performance.now(); if (f < 0 || sim.fown[f] !== who || !ready(f)) return f; if (now - lastTap.t < 340 && lastTap.f === f) pick(mine().filter(g => { if (sim.ftyp[g] !== sim.ftyp[f] || !ready(g)) return false; const [x, y] = view.toScreen(sim.fx[g] / SUB, sim.fy[g] / SUB); return x > 0 && x < W && y > 0 && y < H; }), add); else if (add && sel.has(f)) { sel.delete(f); fresh(); } else pick([f], add); lastTap = { t: now, f }; return f;
    };
    field.addEventListener('pointerup', e => {
      const p = at(e); if (e.pointerType === 'mouse') {
        const d = drag; drop(); if (!d) return; if (d.b === 0) { if (d.moved && !(build && town.planning)) { const l = boxed(d.a, p); if (build && !l.length && town.box(d.a, p)) return; if (l.length || !d.shift) pick(l, d.shift); } else { if (aimed) { aimAt(p, 22); return; } if (build && town.tap(p, 20, d.shift)) return; const f = tap(p, d.shift, 20); if (f < 0 && !d.shift) { sel.clear(); fresh(); } } } else if (d.b === 2) { if (aimed) { aim(null); return; } if (build && town.command(d.a, d.moved)) return; orderAt(d.a, d.moved && sel.size ? byte(compass(d.a, p)) : undefined, d.charge, 22); } return;
      }
      if (!hands.delete(e.pointerId)) return; const t = touch; if (hands.size) { pinch = 0; return; } drop(); if (!t || performance.now() - hush < 220) return; if (build && town.planning) { town.hover(p); return; } if (aimed && !t.moved) { aimAt(t.a, 34); return; } aimed = null; if (build && !t.aim && !t.moved && town.tap(p, 34)) return;
      if (t.aim) orderAt(t.a, t.face === null || t.face === undefined ? undefined : byte(t.face), false, 34); else if (t.moved) { const l = boxed(t.a, p); if (l.length) pick(l); else if (build && town.box(t.a, p)) { } else if (Math.hypot(p.x - t.a.x, p.y - t.a.y) > 40 && !sel.size) tip('Drag a box around your men. Move the view with two fingers.', 3500); }
      else { const f = under(p.x, p.y, 34); if (f >= 0 && sim.fown[f] === who && ready(f)) tap(p, false, 34); else if (sel.size) orderAt(p, undefined, false, 34); else if (who >= 0) tip('Tap one of your formations first, or drag a box around several.', 3000); }
    });
    field.addEventListener('pointercancel', e => { hands.delete(e.pointerId); drop(); }); field.addEventListener('pointerleave', () => { mouse.over = false; });
    field.addEventListener('wheel', e => { e.preventDefault(); if (!sim) return; const p = at(e); zoomBy(Math.exp(-e.deltaY * (e.ctrlKey ? 0.008 : 0.0013)), p.x, p.y); }, { passive: false });
    const mapBox = $('#hMap'), jump = e => { const r = mapBox.getBoundingClientRect(), p = at(e), o = at({ clientX: r.left, clientY: r.top }), q = at({ clientX: r.right, clientY: r.bottom }), x0 = Math.min(o.x, q.x), y0 = Math.min(o.y, q.y), u = (p.x - x0) / Math.abs(q.x - o.x), v = (p.y - y0) / Math.abs(q.y - o.y); return [Math.max(0, Math.min(1, u)) * sim.size, Math.max(0, Math.min(1, v)) * sim.size]; };
    mapBox.addEventListener('pointerdown', e => { if (!sim) return; mapBox.setPointerCapture(e.pointerId); const [x, y] = jump(e); if (e.button === 2 && sel.size && live) { send([[who, S.MOVE, [...sel].filter(ready), Math.round(x), Math.round(y), -1]]); view.mark(x, y, 'move'); return; } cam.x = x; cam.y = y * view.SY; glide = null; });
    mapBox.addEventListener('pointermove', e => { if (sim && e.buttons & 1) { const [x, y] = jump(e); cam.x = x; cam.y = y * view.SY; } });

    const KEYS = { KeyL: 'line', KeyK: 'column', KeyJ: 'square', KeyH: 'hold', KeyD: 'defend', KeyF: 'chase', KeyC: 'charge', KeyR: 'refill', KeyG: 'join', KeyP: 'patrol', KeyE: 'guard', KeyX: 'quiet', KeyS: 'stop', KeyA: 'all' };
    addEventListener('keydown', e => {
      if (!sim || !live || $('#hud').hidden || !$('#menu').hidden || e.target.tagName === 'INPUT') return; if (/^Arrow/.test(e.key)) { held.add(e.key); glide = null; e.preventDefault(); return; }
      if (build && !e.ctrlKey && !e.metaKey && !e.altKey && !e.repeat && town.key(e)) { e.preventDefault(); return; } if (e.key === 'Escape') { if (aimed) { aim(null); return; } if (sel.size) { sel.clear(); fresh(); } else menu(); return; } if (e.key === ' ') { const f = [...sel][0]; if (f !== undefined) look(f); else home(); e.preventDefault(); return; }
      const d = /^Digit([1-9])$/.exec(e.code); if (d) { const k = d[1]; if (e.shiftKey || e.altKey) { if (sel.size) { for (const g in groups) groups[g] = groups[g].filter(f => !sel.has(f)); groups[k] = [...sel]; log(`Group ${k} saved`, 'good'); fresh(); } } else if (!e.ctrlKey && !e.metaKey && groups[k]) { const l = groups[k].filter(f => sim.fN[f] > 0); if (l.length) { if (l.every(f => sel.has(f)) && sel.size === l.length) look(l[0]); pick(l); } } if (!e.ctrlKey && !e.metaKey) e.preventDefault(); return; }
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return; const id = KEYS[e.code]; if (id && !btn[id].disabled && !btn[id].hidden && (id === 'all' || sel.size)) { e.preventDefault(); btn[id].onclick(); }
    });
    addEventListener('keyup', e => held.delete(e.key)); addEventListener('blur', () => { held.clear(); mouse.over = false; });

    function frame(now, dt) {
      if (!sim) return; const v = dt * 0.95 / cam.zoom; if (held.has('ArrowLeft')) cam.x -= v; if (held.has('ArrowRight')) cam.x += v; if (held.has('ArrowUp')) cam.y -= v; if (held.has('ArrowDown')) cam.y += v;
      if (pc && mouse.over && !drag && document.hasFocus() && $('#menu').hidden) { const e = 7; if (mouse.x < e) cam.x -= v; else if (mouse.x > W - e) cam.x += v; if (mouse.y < e) cam.y -= v; else if (mouse.y > H - e) cam.y += v; }
      if (glide) { const k = 1 - Math.exp(-dt / 130); cam.x += (glide.x - cam.x) * k; cam.y += (glide.y - cam.y) * k; glide.ms = (glide.ms || 0) + dt; if (glide.ms > 900 || Math.hypot(glide.x - cam.x, glide.y - cam.y) < 2) glide = null; }
      if (now - drawnT > 220) { drawnT = now; fresh(); } if (now - mapT > 200) { mapT = now; view.minimap($('#hMap canvas')); }
    }
    return { battle, frame, events, names, tip, log, all, sel, size(w, h) { W = w; H = h; cards(); }, set live(v) { live = v; if (!v) { sel.clear(); drop(); if (build) town.end(); } else if (build && sim) town.begin(sim, who); }, town, get who() { return who; }, close() { sim = null; live = false; drop(); town.close(); } };
  }
  root.FSHud = { create, ICON };
})(typeof self !== 'undefined' ? self : this);
