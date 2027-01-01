/* The computer players in Build-up. Same strict rules as ai.js: whole numbers, the shared luck, ordinary orders only. It knows
 * what its own people have seen, no more, and gets nothing for free.
 *
 * Every time it thinks it (1) gives idle hands work, (2) builds the one thing it misses most, (3) trains soldiers, (4) buys
 * upgrades and learns new kinds of soldiers, and (5) leads the army: gather in front of the town, defend it, or march on an enemy and take his buildings.
 * Easy thinks rarely, grows slowly and attacks late. Hard thinks often, keeps more soldiers and attacks early.
 * Notes: am1 = the army it marches on (-1 none), am2 = soldiers it set out with, am3 = 0 gathering, 1 marching, am4 = next thought */
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(require('./data.js')); else root.FSMayor = make(root.FSData); })(typeof self !== 'undefined' ? self : this, function (D) {
  'use strict';
  const PERIOD = [0, 90, 46, 14], { CENTER, HOUSE, FARM, MINE, FORT, STABLE, BLOCK, HALL, MARKET, STORE } = D;
  function create(s, K, mind, J) {
    const { SUB, TYPE, COS, SIN, angle, isqrt, MOVE, HALT, REFILL } = K, { base, caps, fN, fO, fn0, fx, fy, fst, ftyp, fown, ford, fin, floose, fnear, fnd, fsee, team, out, hx, hy, am1, am2, am3, am4, first } = s;
    const px = v => Math.floor(v / SUB), far = (a, b, c, d) => isqrt((a - c) * (a - c) + (b - d) * (b - d));

    function think(o) {
      const t = s.town, lv = s.brain[o], T = s.tick, cap = caps[o], z = v => D.scaled(v, cap), nat = D.NATIONS[s.nation[o]], bit = 1 << team[o], goods = r => Math.floor(t.goods[o * 6 + r] / 100), G = [0, 1, 2, 3, 4, 5].map(goods);
      am4[o] = T + PERIOD[lv] + s.rnd(5); const give = (...x) => s.order([o, ...x]), can = (cost, n = 1) => cost.every((v, r) => G[r] >= v * n), cx = px(hx[o]), cy = px(hy[o]);
      const have = D.TOWN.map(() => 0), soon = D.TOWN.map(() => 0), own = [], mines = [0, 0, 0, 0, 0, 0]; let farmPlaces = 0, raw = 0;
      for (let b = 0; b < t.B; b++) if (t.bown[b] === o + 1) { own.push(b); const k = t.bkind[b]; if (t.bwork[b]) { soon[k]++; raw++; if (k === FARM) farmPlaces += Math.max(5, z(D.TOWN[FARM].jobs)); if (k === MINE) mines[t.mineAt(b)]++; } else { have[k]++; if (k === FARM) farmPlaces += t.places(b); if (k === MINE && t.damt[t.bdep[b] - 1] > 0) mines[t.mineAt(b)]++; } }
      const folk = t.folk[o], pop = t.pop[o], part = Math.floor(pop * 100 / cap), all = k => have[k] + soon[k];
      const due = TYPE.map(() => 0), dueAt = b => nat.kinds.reduce((n, k, j) => n + Math.max(0, t.bwant[b * J.KINDS + j]), 0); let coming = 0;   // soldiers already ordered: they are as good as paid
      for (const b of own) nat.kinds.forEach((k, j) => { const n = Math.max(0, t.bwant[b * J.KINDS + j]); if (!n) return; due[k] += n; coming += n * (TYPE[k].cls === 'guns' ? 3 : 1); for (let r = 0; r < 6; r++) G[r] -= n * TYPE[k].cost[r]; });

      let rich = -1, poor_ = -1; for (let r = 0; r < 6; r++) { if (G[r] > z(1600) && (rich < 0 || G[r] > G[rich])) rich = r; if (nat.need[r] && G[r] < z(260) && (poor_ < 0 || G[r] < G[poor_])) poor_ = r; }   // what there is plenty of, and what is missing most

      /* 1. hands */
      if (t.rjob[o] !== -1) give(J.RALLY, [], -1, -1); const births = lv > 1 || pop < cap * (10 + Math.floor(75 * T / t.limit)) / 100 ? -1 : 0, still = own.filter(b => t.makes(b) && !t.bwork[b] && t.bmake[b] !== births); if (still.length) give(J.MAKE, still, births);   // Easy lets its town grow slowly
      for (let g = base[o]; g < base[o] + first; g++) if (fN[g] > 0 && t.fjob[g] === J.IDLE) give(J.JOB, t.some(g, fN[g]), -1);
      if (folk > z(60) && s.rnd(lv === 3 ? 3 : 2) === 0) {   // too many at one thing while another runs out: move a few
        const eff = r => r > 1 ? Math.floor(t.wk[o * 6 + r] * t.dig(o) / 100) : t.wk[o * 6 + r]; let most = -1, ms = 0, sum = 0, parts = 0, poor = false; for (let r = 0; r < 6; r++) { sum += eff(r); parts += nat.need[r]; if (nat.need[r] && G[r] < z(450)) poor = true; }
        for (let r = 0; r < 6; r++) { const n = eff(r), w = nat.need[r]; if (!w || !sum || G[r] < z(r > 1 ? 2500 : 700)) continue; const q = Math.floor(n * parts * 100 / (w * sum)) + Math.min(200, Math.floor(G[r] * 100 / z(1500))); if (n > z(4) && q > ms) { ms = q; most = r; } }
        if (poor && most >= 0 && ms > 130) { let gg = -1; for (let g = base[o] + 1; g < base[o] + t.GANGS; g++) if (fN[g] && (most === 1 ? t.fjob[g] === J.WOOD : most === 0 ? t.fjob[g] === J.FARM : t.fjob[g] === J.MINE && t.mineAt(t.fjt[g]) === most) && (gg < 0 || fN[g] > fN[gg])) gg = g; if (gg >= 0) give(J.JOB, t.some(gg, Math.min(fN[gg], z(5))), -1, -1); }
      }
      for (const b of own) { const need = t.bwork[b] > 0 || t.bhp[b] * 10 < t.K(b).hp * 7 && !t.bhit[b]; if (!need) continue; let busy = false; for (let g = base[o]; g < base[o] + first; g++) if (fN[g] && t.fjob[g] === J.BUILD && t.fjt[g] === b) busy = true; if (!busy) give(J.JOB, [], J.BUILD, b, z(lv === 1 ? 4 : 7)); }

      /* 2. the building it misses most. If it cannot pay for that one yet, it saves up */
      const face = angle(px(s.size * SUB >> 1) - cx, px(s.size * SUB >> 1) - cy), put = (kind, dir, from, to) => {   // look for room, from close by to farther out
        for (let d = from; d <= to; d += 64) for (let k = 0; k < 23; k++) { const a = face + dir + (k & 1 ? -1 : 1) * (k + 1 >> 1) * 11 & 255, at = t.fits(kind, cx + Math.trunc(COS[a] * d / 1024), cy + Math.trunc(SIN[a] * d / 1024), o); if (at) return at; } return null;
      }, deposit = r => { let best = null, bd = part > 55 ? 2600 : 1100; t.deps.forEach((q, k) => { if (q[0] !== r || t.damt[k] <= 0) return; let d = far(q[1], q[2], cx, cy); for (const b of own) d = Math.min(d, 200 + far(q[1], q[2], t.bx[b], t.by[b])); if (d < bd) { const at = t.fits(MINE, q[1], q[2], o); if (at) { bd = d; best = at; } } }); return best; };
      if (raw < (lv === 3 ? 3 : lv === 2 ? 2 : 1) && own.length < 30) {
        const want = [], need = nat.need, full = r => { for (const b of own) if (t.bkind[b] === MINE && t.mineAt(b) === r && (t.bwork[b] || t.jobs[b] < t.places(b) && t.damt[t.bdep[b] - 1] > 0)) return false; return true; };
        if (!all(CENTER)) want.push([CENTER]); if (farmPlaces * 100 < folk * (need[0] + (lv === 3 ? 4 : 0)) && all(FARM) < 9) want.push([FARM]); if (pop + Math.max(z(40), pop >> (lv === 1 ? 3 : 1)) > t.room[o] + soon[HOUSE] * Math.ceil(cap / 8) && t.room[o] + soon[HOUSE] * Math.ceil(cap / 8) < cap && soon[HOUSE] < 2) want.push([HOUSE]);
        for (const r of [3, 2, 4, 5]) if (need[r] && !mines[r] && (r !== 2 || G[2] < z(700))) want.push([MINE, r]); if (!all(FORT) && part >= (lv === 1 ? 22 : 15)) want.push([FORT]); if (have[FORT] && !all(STABLE) && part >= 34) want.push([STABLE]); if (have[FORT] && !all(HALL) && part >= (lv === 1 ? 62 : 40)) want.push([HALL]); if (have[HALL] && !all(MARKET) && part >= (lv === 1 ? 70 : 50) && rich >= 0 && poor_ >= 0) want.push([MARKET]);
        if (!soon[STORE] && all(STORE) < 1 + lv && part > 25 && t.wk[o * 6 + 1] > z(20)) { const w = t.treeFor(o, cx, cy); if (w >= 0) { const u = (w % s.TW) * 64 + 32, v = Math.floor(w / s.TW) * 64 + 32; let near = 9e9; for (const b of own) if (t.takes(b)) near = Math.min(near, far(t.bx[b], t.by[b], u, v)); if (near > 430) { const a = angle(cx - u, cy - v); for (let d = 110; d < 260; d += 50) { const at = t.fits(STORE, u + Math.trunc(COS[a] * d / 1024), v + Math.trunc(SIN[a] * d / 1024), o); if (at) { want.push([STORE, at]); break; } } } } }   // the wood is far away by now
        for (const r of [3, 4, 5, 2]) if (need[r] && mines[r] && mines[r] < lv + 1 && part > (lv === 3 ? 30 : 40) && G[r] < z(lv === 1 ? 250 : 600) && full(r)) want.push([MINE, r]); if (lv > 1 && have[FORT] && all(BLOCK) < lv - 1 && part >= 45) want.push([BLOCK]); if (lv > 1 && all(FORT) === 1 && have[FORT] && part >= 62) want.push([FORT]); if (lv === 3 && part >= 75 && all(STABLE) === 1 && have[STABLE]) want.push([STABLE]);
        for (const [k, r] of want) { const at = k === STORE ? r : k === MINE ? deposit(r) : put(k, k === FORT || k === BLOCK ? 0 : k === STABLE ? 40 : k === HALL ? 90 : 128, k === BLOCK ? 460 : k === FORT ? 300 : 230, 900); if (!at) continue; if (can(D.price(D.TOWN[k].cost, cap))) give(J.RAISE, [], k, at[0], at[1]); break; }
      }

      /* the trading post: too much of one thing for what is missing most */
      if (have[MARKET] && rich >= 0 && poor_ >= 0) give(J.TRADE, [], rich, poor_, z(300));

      /* a mine that is full and not enough gets bigger */
      if (part > (lv === 1 ? 25 : 12)) for (const r of [3, 4, 5, 2]) { if (!nat.need[r] || G[r] > z(900)) continue; const b = own.find(b => t.bkind[b] === MINE && !t.bwork[b] && t.mineAt(b) === r && !t.bupt[b] && t.blvl[b] < Math.min(3, lv + 1) && t.jobs[b] >= t.places(b) && t.damt[t.bdep[b] - 1] > 0); if (b === undefined) continue; if (can(D.price(D.BIGGER, cap), t.blvl[b] + 2)) give(J.ENLARGE, [], b); break; }

      /* 3. soldiers */
      const men = pop - folk + coming, goal = Math.floor(cap * Math.max(0, part - 26) * (lv === 3 ? 94 : lv === 2 ? 68 : 56) / 10000) + (lv === 3 && G[0] > z(1800) && G[3] > z(900) ? z(60) : 0), full = k => D.company(k, cap);
      if (have[FORT] + have[STABLE] && men < goal) {   // the mix it was given, a few of the other kinds, and more of those it paid to learn
        const list = nat.armies[s.opt.players[o].mix % nat.armies.length].list, n = due.slice(); for (let f = base[o] + first; f < base[o + 1]; f++) n[ftyp[f]] += fN[f];
        const kinds = nat.kinds.filter(k => t.knows(o, k)).map(k => { const w = list.filter(q => q === k).length * 2 + (TYPE[k].learn ? 4 : TYPE[k].more ? 1 : 0); return [w ? Math.floor((n[k] * 100 / full(k) + 50) * 10 / w) : 1e9, k]; }).filter(a => a[0] < 1e9).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
        for (const [, k] of kinds) { const Y = TYPE[k], guns = Y.cls === 'guns'; let b = -1, bq = 1e9; for (const c of own) if (t.bkind[c] === Y.home && t.done(c) && !t.bfoe[c]) { const w = dueAt(c); if (w < bq) { bq = w; b = c; } } if (b < 0 || bq > z(lv > 1 ? 16 : 4)) continue;
          let m = Math.min(full(k), Math.ceil((goal - men) / (guns ? 3 : 1)) + 2); for (let r = 0; r < 6; r++) if (Y.cost[r]) m = Math.min(m, Math.floor(Math.max(0, G[r]) / Y.cost[r])); if (m >= (guns ? 1 : Math.ceil(full(k) / 3))) { give(J.TRAIN, [b], k, t.bwant[b * J.KINDS + Y.kind] + m); break; } if (Y.cls === 'foot') break; }   // wait for the goods rather than train only the cheap kind
      }

      /* 4. improvements and new kinds of warriors, at the government house */
      if (have[HALL] && men * 10 >= goal * 7) {
        let bought = false; for (const [k, from] of [[2, 30], [4, 42], [0, 48], [3, 54], [1, 58]]) { const lvl = t.ups[o * J.UPS + k]; if (part >= from + lvl * 16 && lvl < (lv === 3 ? 3 : lv) && !t.upt[o * J.UPS + k] && can(D.price(D.UPS[k].cost, cap), lvl + 2)) { give(J.UPGRADE, [], k); bought = true; break; } }
        const learn = nat.kinds.filter(k => TYPE[k].learn), got = learn.filter(k => t.knows(o, k) || t.knt[o * J.KINDS + TYPE[k].kind]).length; if (!bought && got < lv && part >= 44 + got * 14) { const k = learn[(Math.floor(s.seed % 97) + o + got) % learn.length]; if (!t.knows(o, k) && !t.knt[o * J.KINDS + TYPE[k].kind] && can(D.price(TYPE[k].learn, cap))) give(J.LEARN, [], TYPE[k].kind); }
      }

      /* 5. the army */
      const troops = [], filling = f => due[ftyp[f]] > 0 && fN[f] < full(ftyp[f]) && !ford[f] && !fin[f] && !(fnear[f] >= 0 && fnd[f] < 500); let strong = 0; /* filling: more men are on their way to this one */ for (let f = base[o] + first; f < base[o + 1]; f++) if (fN[f] > 0 && fst[f] === 1 && !floose[f]) { if (am3[o] === 0 && filling(f)) continue; troops.push(f); strong += fN[f] * (TYPE[ftyp[f]].cls === 'guns' ? 6 : 1); }
      let foe = -1, fd = 9e9, near = -1; for (let g = 0; g < s.F; g++) { if (!fO[g] || team[fown[g]] === team[o] || !(fsee[g] & bit) || fst[g] !== 1 || TYPE[ftyp[g]].cls === 'folk') continue; for (const b of own) { const d = far(px(fx[g]), px(fy[g]), t.bx[b], t.by[b]); if (d < (TYPE[ftyp[g]].cls === 'guns' ? 1300 : 620) && d < fd) { fd = d; foe = g; near = b; } } }
      if (foe >= 0 && lv > 1) { if (t.bin[near] < 3 + (t.hold(near) >> 1) && fd < 420 && t.bkind[near] !== FARM && t.bkind[near] !== MINE) give(J.DEFEND, [], near); } else for (const b of own) if (t.bin[b] && !t.bhit[b] && t.bkind[b] !== MINE && !t.waits(b)) { give(J.LEAVE, [], b); break; }
      const bits = []; for (let f = base[o] + first; f < base[o + 1]; f++) if (fN[f] > 0 && fst[f] === 1 && !fin[f] && TYPE[ftyp[f]].cls !== 'guns' && !(fnear[f] >= 0 && fnd[f] < 330)) bits.push(f); bits.sort((a, b) => fN[a] - fN[b] || a - b); let joined = 0;   // what is left of several formations of a kind becomes one again
      for (const f of bits) { if (joined >= lv || fN[f] * 10 >= full(ftyp[f]) * 6) break; let to = -1; for (const g of bits) if (g !== f && ftyp[g] === ftyp[f] && fN[g] >= fN[f] && fN[g] + fN[f] <= full(ftyp[f]) * 5 / 4 && far(px(fx[f]), px(fy[f]), px(fx[g]), px(fy[g])) < 850) to = g; if (to >= 0) { give(J.JOIN, [to, f]); joined++; } }
      for (const f of troops) if (fin[f] && !ford[f] && t.bown[fin[f] - 1] === o + 1 && t.bnear[fin[f] - 1] < 0 && (fN[f] * 3 > fn0[f] || am3[o] === 0)) give(HALT, [f]);   // the place is ours: on to the next. A few worn-out men stay and hold it
      if (!troops.length) { if (am3[o]) { am3[o] = 0; am1[o] = -1; } return; } let ax = 0, ay = 0, an = 0; for (const f of troops) { ax += px(fx[f]) * fN[f]; ay += px(fy[f]) * fN[f]; an += fN[f]; } ax = Math.floor(ax / an); ay = Math.floor(ay / an);
      if (foe >= 0 && lv === 3 && am3[o] === 1 && am1[o] >= 0) { let raid = 0; for (let g = 0; g < s.F; g++) if (fO[g] && team[fown[g]] !== team[o] && fsee[g] & bit && TYPE[ftyp[g]].cls !== 'folk' && far(px(fx[g]), px(fy[g]), cx, cy) < 1300) raid += fO[g]; if (raid * 4 > strong && far(ax, ay, cx, cy) < far(ax, ay, px(hx[am1[o]]), px(hy[am1[o]])) * 2) { am3[o] = 0; am1[o] = -1; give(MOVE, troops, px(fx[foe]), px(fy[foe]), -1); return; } }   // Hard turns back to save its town
      if (foe >= 0 && (am3[o] === 0 || far(ax, ay, px(fx[foe]), px(fy[foe])) < 900)) { const free = mind.think(o, [px(fx[foe]), px(fy[foe]), true]); for (const f of free) if (!ford[f]) give(MOVE, [f], px(fx[foe]), px(fy[foe]), -1); return; }   // the town comes first

      if (am3[o] === 0) {
        const left = Math.max(0, 100 - Math.floor(T * 100 / t.limit)), ahead = s.kills[o] - s.deaths[o], set = Math.floor(cap * ([0, 26, 24, 32][lv] + Math.floor(left * [0, 20, 24, 20][lv] / 100)) / 100) - (lv === 3 ? Math.max(-z(40), Math.min(z(80), ahead >> 1)) : 0);   // Hard strikes back when an attack on its town has failed, and waits after losses of its own
        if (strong >= set || T * 100 > t.limit * 88 && strong > 20 && (lv < 3 || ahead > 0)) { let best = -1, bd = 9e9; for (let e = 0; e < s.armies; e++) { if (out[e] || team[e] === team[o]) continue; let d = far(ax, ay, px(hx[e]), px(hy[e])); if (d < bd) { bd = d; best = e; } } if (best >= 0) { am1[o] = best; am2[o] = strong; am3[o] = 1; } }
        const free = mind.think(o, [cx, cy, false]), g = [cx + Math.trunc(COS[face] * 420 / 1024), cy + Math.trunc(SIN[face] * 420 / 1024)]; if (am3[o] === 0) { const stray = free.filter(f => !ford[f] && !filling(f) && far(px(fx[f]), px(fy[f]), g[0], g[1]) > 330); if (stray.length) give(MOVE, stray, g[0], g[1], face); for (const f of free) if (fN[f] * 10 < fn0[f] * 8 && lv > 1 && s.rnd(4) === 0) give(REFILL, [f]);
          return; }
      }
      const e = am1[o]; if (e < 0 || out[e] || strong * 100 < am2[o] * [0, 22, 38, 50][lv]) { am3[o] = 0; am1[o] = -1; give(MOVE, troops, cx, cy + 200, -1); return; }
      /* march on the nearest building of any enemy that is known, else on where he started */
      let goalB = -1, bd = 9e9; for (let b = 0; b < t.B; b++) if (t.bown[b] && team[t.bown[b] - 1] !== team[o] && t.expl[(t.by[b] >> 6) * s.TW + (t.bx[b] >> 6)] & bit) { let d = far(ax, ay, t.bx[b], t.by[b]); if (t.bown[b] - 1 !== e) d += 500; if (d < bd) { bd = d; goalB = b; } }
      let gx = goalB >= 0 ? t.bx[goalB] : px(hx[e]), gy = goalB >= 0 ? t.by[goalB] : px(hy[e]); if (goalB < 0 && far(ax, ay, gx, gy) < 420) { const q = t.deps[(Math.floor(T * 7 / s.size) + o) % t.deps.length]; gx = q[1]; gy = q[2]; }   // nothing left here? Look around the mines
      const D0 = far(ax, ay, gx, gy), free = mind.think(o, [gx, gy, D0 < 500]); let sent = 0;
      if (goalB >= 0 && D0 < 760) {
        const inside = t.bin[goalB]; let going = 0; for (const f of troops) if (fin[f] === goalB + 1 && TYPE[ftyp[f]].cls === 'foot') going += fN[f]; const list = free.slice().sort((a, b) => (TYPE[ftyp[a]].shot ? 1 : 0) - (TYPE[ftyp[b]].shot ? 1 : 0) || a - b);
        for (const f of list) { const Y = TYPE[ftyp[f]]; if (fnd[f] < 200 && fnear[f] >= 0 && fO[fnear[f]] && TYPE[ftyp[fnear[f]]].cls !== 'folk') continue; if (Y.cls === 'guns') { give(J.ENTER, [f], goalB); sent++; } else if (Y.cls === 'foot' && going < inside * 2 + 12) { give(J.ENTER, [f], goalB); going += fN[f]; sent++; } else if (!ford[f] && far(px(fx[f]), px(fy[f]), gx, gy) > 330) { const a = angle(ax - gx, ay - gy) + s.rnd(60) - 30 & 255; give(MOVE, [f], gx + Math.trunc(COS[a] * 230 / 1024), gy + Math.trunc(SIN[a] * 230 / 1024), (a + 128) & 255); } }
        return;
      }
      let moving = 0; for (const f of free) if (ford[f] === MOVE) moving++; if (!free.length || moving * 3 > free.length && s.rnd(6)) return;
      const by = s.road(ax, ay, gx, gy), at = by ? angle(by[0] - ax, by[1] - ay) : angle(gx - ax, gy - ay), step = Math.min(620, by ? Math.max(150, far(ax, ay, by[0], by[1])) : Math.max(150, D0 - 380)); give(MOVE, free, ax + Math.trunc(COS[at] * step / 1024), ay + Math.trunc(SIN[at] * step / 1024), at);
    }
    return { think };
  }
  return { create };
});
