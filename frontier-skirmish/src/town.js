/* Build-up: peasants, goods, buildings, training, storming, unexplored land, score and the clock.
 *
 * It runs inside the battle (sim.js) under the same strict rules: whole numbers, the shared luck, nothing changed from outside.
 * Battles without building never touch this file.
 *
 * Peasants are people like the soldiers, kept in the same lists. Everybody is on his own: orders name the people they are for, and
 * each finds his own tree, his own patch of the field and his own way. Only for counting, those who do the same job at the same place
 * are a "gang", kept where soldiers have their formations. So soldiers can find them and fight them. Players never see gangs.
 * A player's peasants do only what he says: new ones, and those whose work is finished, stand around until they get an order (freed). A computer's find work themselves (useful).
 * Training: a fort has a list of how many of each kind it should still make (bwant). Every recruit is paid for when he puts on his coat, and joins the formation of his kind nearby.
 * Fields: 24 patches around the mill. A patch gives so many sheaves (crop), then lies bare and has to grow again (crop below 0, counting up).
 * Goods are kept in hundredths. Buildings are numbered: each army has room for LOTS of them, and a captured one keeps its number.
 */
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(require('./data.js')); else root.FSTown = make(root.FSData); })(typeof self !== 'undefined' ? self : this, function (D) {
  'use strict';
  const GANGS = 32, TROOPS = 20, LOTS = 32, UPS = D.UPS.length, KINDS = 8, PLOTS = 24, GROWN = 700, NEED = 88000;   // KINDS: the most kinds of troops a nation has. GROWN: steps until a harvested patch is ripe again. NEED: work in one new peasant
  const PX = [], PY = []; for (const d of [1, 2]) for (let k = 0; k < 8 * d; k++) { const e = Math.floor(k / (2 * d)), w = (k % (2 * d) - d) * 64, z = d * 64; PX.push([w, z, -w, -z][e]); PY.push([-z, w, z, -w][e]); }   // the patches, around the mill (pixels): 8 next to it, 16 around those
  const IDLE = 0, BUILD = 1, FARM = 2, MINE = 3, WOOD = 4, INTO = 5;                        // the jobs
  const JOB = 20, RAISE = 21, TRAIN = 22, ENTER = 23, UPGRADE = 24, RALLY = 25, LEAVE = 26, DEFEND = 27, ENLARGE = 28, MAKE = 29, LEARN = 30, JOIN = 31, TRADE = 32;   // the orders
  const EV = { BUILT: 20, TAKEN: 21, RUIN: 22, BORN: 23, READY: 24, EMPTY: 25, UP: 26, STORM: 27, HAMMER: 28, ALARM: 29, TIME: 30, BIG: 31, LEARNT: 32 };
  /* People in an order, packed: 30 of them in one number. [which thirty, who of them, ...], counted from the first place of the army */
  function pack(ids, from) { const m = new Map(); for (const i of ids) { const k = Math.floor((i - from) / 30); m.set(k, (m.get(k) || 0) | 1 << (i - from) % 30); } return [].concat(...m); }
  const { CENTER, HOUSE, FORT, STABLE, HALL, MARKET, STORE } = D, KFARM = D.FARM, KMINE = D.MINE, GOLDS = [0, 0, 30, 22, 20, 20];   // what a miner brings up every second, in hundredths, at the long length

  function create(E) {
    const { opt, armies, size, TW, W, SUB, CELL, I, ALL, TYPE, base, N, F, M, caps, pb, rnd, COS, SIN, angle, isqrt, clamp, wood, EVS } = E;
    const { brain, own, typ, frm, slot, x, y, dir, hp, act, actT, rel, foe, wait, join, inb, fown, ftyp, fst, fx, fy, fdir, fdd, fshape, ford, fdx, fdy, ftgt, fauto, fdirty, fmor, fvol, fruns, fcalm, fstill, flag, fn0, floose, fstance, fpx, fpy, fpd, fcr, fnar, fnear, fnd, fhot, fsee, frev, fwood, fplan, fquiet, fN, fO, fA, fL, fin, team, out, nation, kills, hx, hy } = E.a;
    const B = LOTS * armies, [, minutes, q] = D.LENGTHS[opt.len], limit = minutes * 600, rich = D.RICH[opt.rich][1];   // q: how fast everything grows

    /* peasants: pst 0 on the way to work, 1 at work, 2 carrying home. pcar: what he carries. pto: where he takes it (building). pat: his own tree (land square) or patch of the field, -1: none yet. pold: what he did before he went inside (see back) */
    const pst = I(N), pcar = I(N), pto = I(N), pat = I(N), pold = I(N);
    /* gangs. fjob, fjt: the job and where (a building or a land square). fque: the step a gang or a formation was started in, while nobody is in it yet */
    const fjob = I(F), fjt = I(F), fque = I(F);
    /* buildings. bown: owner + 1 (0 = nothing here), bwork: work left to do, bdep: deposit + 1, btrn: steps to the next recruit, bnear: nearest enemy formation, bhit: counts down after an attack
     * blvl: how often a mine was enlarged, bupt: steps until it is. bmake: new peasants still to come from here (-1: no end, 0: stopped), bbirth: progress to the next one. crop: the patches of every field
     * bwant: recruits still to train, for every kind (-1: no end), bturn: the kind that was last */
    const bown = I(B), bkind = I(B), bx = I(B), by = I(B), bnat = I(B), bhp = I(B), bwork = I(B), bdep = I(B), btrn = I(B), bnear = I(B), bhit = I(B), bdoor = I(B), blvl = I(B), bupt = I(B), bmake = I(B), bbirth = I(B), crop = I(B * PLOTS), bwant = I(B * KINDS), bturn = I(B);
    /* armies. goods: 6 each, in hundredths. slain: worth of the enemies defeated. rjob, rjt: what new peasants do (-1: what is needed). ups: levels, upt: steps left of an upgrade under way. know: kinds of troops learned, knt: steps left until one is. rate: what the trading post thinks of every good, 1000 = as usual */
    const goods = I(armies * 6), slain = I(armies), rjob = I(armies), rjt = I(armies), ups = I(armies * UPS), upt = I(armies * UPS), hungry = I(armies), know = I(armies * KINDS), knt = I(armies * KINDS), rate = I(armies * 6).fill(1000);
    const expl = I(TW * TW), deps = [], ALLD = [];   // expl: which teams have seen this square. deps: [what, x, y], their amounts in damt
    let damt = I(0);

    /* worked out fresh, never saved */
    const lot = I(TW * TW), pop = I(armies), folk = I(armies), bin = I(B), bfoe = I(B), bA = I(B + 1), bL = I(N), at = I(B), crew = I(B), wk = I(armies * 6), jobs = I(B), room = I(armies), units = I(armies);
    const px = v => Math.floor(v / SUB), K = b => D.TOWN[bkind[b]], sc = (v, o) => D.scaled(v, caps[o]), hold = b => bown[b] ? Math.max(5, sc(K(b).hold, bown[b] - 1)) : 0, places = b => !bown[b] || bwork[b] || !K(b).jobs ? 0 : bkind[b] === KMINE ? D.MINERS[blvl[b]] : Math.max(5, sc(K(b).jobs, bown[b] - 1));
    const dig = o => Math.max(100, Math.floor(caps[o] * 3 / 10)), sheaves = o => Math.max(3, sc(8, o));   // dig: a mine holds the same few people in a big army, so each brings up more, in percent. sheaves: harvests in one patch
    const done = b => bown[b] > 0 && bwork[b] === 0, mineAt = b => bdep[b] ? deps[bdep[b] - 1][0] : -1, far = (ax, ay, cx, cy) => (ax - cx) * (ax - cx) + (ay - cy) * (ay - cy);
    const say = (k, a, b, o, v) => { if (E.on()) E.ev.push(k, a, b, o, v); };

    /* ---------- the land for a town: deposits near every camp and more in between ---------- */
    (function lay() {
      let r = (E.seed * 13 + 991) | 0 || 7; const lr = n => { r ^= r << 13; r ^= r >>> 17; r ^= r << 5; return (r >>> 0) % n; };
      const camps = opt.players.map((p, o) => E.camp(o)), [mx, my] = E.heart(), cap = Math.floor(caps.reduce((a, b) => a + b, 0) / armies);
      const open = (u, v, near) => u >= 224 && v >= 224 && u <= size - 224 && v <= size - 224 && E.clear(u * SUB, v * SUB, 84) && deps.every(d => far(d[1], d[2], u, v) > 210 * 210) && camps.every(c => far(c[0], c[1], u, v) > near * near);
      const put = (k, u, v) => { deps.push([k, u, v]); ALLD.push(Math.floor([0, 0, 3000, 5400, 4000, 2400][k] * cap / 400 * rich / 100) * 100); for (let j = (v >> 6) - 2; j < (v >> 6) + 2; j++) for (let i = (u >> 6) - 2; i < (u >> 6) + 2; i++) if (i >= 0 && j >= 0 && i < TW && j < TW) wood[j * TW + i] = 0; };
      camps.forEach(([cx, cy]) => {
        const f = angle(mx - cx, my - cy), bank = E.wet ? E.side(cx * SUB, cy * SUB) : 0;
        [3, 2, 4, 5].forEach((k, j) => { const a0 = f + [70, -70, 112, -112][j]; for (let t = 0; t < 60; t++) { const a = a0 + (t & 1 ? -1 : 1) * (t >> 1) * 5 & 255, d = 400 + (t * 29) % 150, u = Math.round((cx + COS[a] * d / 1024) / 64) * 64, v = Math.round((cy + SIN[a] * d / 1024) / 64) * 64; if (open(u, v, 300) && (!bank || (E.side(u * SUB, v * SUB) < 0) === (bank < 0))) { put(k, u, v); return; } } });
        let trees = 0; for (let j = -8; j <= 8; j++) for (let i = -8; i <= 8; i++) { const a = (cx >> 6) + i, b = (cy >> 6) + j; if (a >= 0 && b >= 0 && a < TW && b < TW && i * i + j * j < 66 && wood[b * TW + a]) trees++; }
        for (let t = 0; t < 40 && trees < 16; t++) {   // nothing to chop nearby? Then a small wood
          const a = f + 128 + (t & 1 ? -1 : 1) * (t >> 1) * 9 & 255, d = 430 + lr(60), u = Math.floor(cx + COS[a] * d / 1024), v = Math.floor(cy + SIN[a] * d / 1024); if (u < 160 || v < 160 || u > size - 160 || v > size - 160 || deps.some(q => far(q[1], q[2], u, v) < 200 * 200)) continue;
          for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const p = (u >> 6) + i, s = (v >> 6) + j; if (i * i + j * j > 5 + lr(3) || p < 1 || s < 1 || p >= TW - 1 || s >= TW - 1 || wood[s * TW + p] || !E.clear((p * 64 + 32) * SUB, (s * 64 + 32) * SUB, 40)) continue; wood[s * TW + p] = 1; trees++; }
        }
      });
      const more = Math.floor(armies * [1, 2, 4][opt.rich] * size / 3600) + 1; for (let t = 0, n = 0; t < more * 50 && n < more; t++) { const u = Math.round((224 + lr(size - 448)) / 64) * 64, v = Math.round((224 + lr(size - 448)) / 64) * 64; if (!open(u, v, 560)) continue; put([3, 4, 2, 3, 5][n % 5], u, v); n++; }
      damt = I(deps.length); ALLD.forEach((v, k) => { damt[k] = v; });
    })();
    ALL.push(pst, pcar, pto, pat, pold, fjob, fjt, fque, bown, bkind, bx, by, bnat, bhp, bwork, bdep, btrn, bnear, bhit, bdoor, blvl, bupt, bmake, bbirth, crop, bwant, bturn, goods, slain, rjob, rjt, ups, upt, hungry, know, knt, rate, expl, damt);

    /* ---------- where buildings stand ---------- */
    function lots() { lot.fill(0); for (let b = 0; b < B; b++) if (bown[b]) { const h = K(b).half, i0 = (bx[b] >> 6) - (h >> 1), j0 = (by[b] >> 6) - (h >> 1); for (let j = j0; j < j0 + h; j++) for (let i = i0; i < i0 + h; i++) if (i >= 0 && j >= 0 && i < TW && j < TW) lot[j * TW + i] = b + 1; } }
    /* may army o put this kind of building here (pixels)? Answers where exactly, [x, y, deposit + 1], or null. Also used to show the plan before building */
    function fits(kind, u, v, o) {
      const h = D.TOWN[kind].half, bit = 1 << team[o]; let dep = 0;
      if (kind === KMINE) { let bd = 130 * 130; for (let k = 0; k < deps.length; k++) { const d = far(deps[k][1], deps[k][2], u, v); if (d < bd) { bd = d; dep = k + 1; } } if (!dep) return null; u = deps[dep - 1][1]; v = deps[dep - 1][2]; }
      else if (h & 1) { u = (u >> 6) * 64 + 32; v = (v >> 6) * 64 + 32; } else { u = (u + 32 >> 6) * 64; v = (v + 32 >> 6) * 64; }
      const i0 = (u >> 6) - (h >> 1), j0 = (v >> 6) - (h >> 1); if (i0 < 1 || j0 < 1 || i0 + h > TW - 1 || j0 + h > TW - 1) return null;
      for (let j = j0 - 1; j <= j0 + h; j++) for (let i = i0 - 1; i <= i0 + h; i++) { const c = j * TW + i; if (lot[c]) return null; if (i < i0 || j < j0 || i >= i0 + h || j >= j0 + h) continue; if (wood[c] || !(expl[c] & bit) || !E.clear((i * 64 + 32) * SUB, (j * 64 + 32) * SUB, 34)) return null; }
      if (!dep) for (const d of deps) if (d[1] > i0 * 64 - 128 && d[1] < (i0 + h) * 64 + 128 && d[2] > j0 * 64 - 128 && d[2] < (j0 + h) * 64 + 128) return null;   // leave room for a mine
      return [u, v, dep];
    }
    function raise(o, kind, u, v, dep, ready) {
      let b = -1; for (let k = o * LOTS; k < (o + 1) * LOTS; k++) if (!bown[k]) { b = k; break; } if (b < 0) return -1; const T = D.TOWN[kind];
      bown[b] = o + 1; bkind[b] = kind; bx[b] = u; by[b] = v; bnat[b] = nation[o]; bwork[b] = ready ? 0 : sc(T.work, o); bhp[b] = ready ? T.hp : Math.floor(T.hp / 10); bdep[b] = dep; btrn[b] = bhit[b] = bdoor[b] = blvl[b] = bupt[b] = bbirth[b] = 0; bnear[b] = -1; for (let p = b * PLOTS; p < (b + 1) * PLOTS; p++) crop[p] = 0; quit(b); bmake[b] = wanted(o, b); if (ready && kind === KFARM) sow(b, o); lots(); return b;
    }
    const makes = b => bkind[b] === CENTER || bkind[b] === HOUSE, wanted = (o, not) => { let any = 0; for (let b = 0; b < B; b++) if (b !== not && bown[b] === o + 1 && makes(b)) { if (bmake[b] < 0) return -1; any = 1; } return any ? 0 : -1; };   // a new house does as the others do: if all of them are stopped, it waits too
    function sow(b, o) { for (let p = 0; p < PLOTS; p++) crop[b * PLOTS + p] = p % 2 ? -Math.floor(GROWN * (p + 1) / (PLOTS + 2)) : sheaves(o); }   // a new field is half ripe
    const doorX = b => bx[b] * SUB, doorY = b => (by[b] + K(b).r + 8) * SUB;
    /* nobody walks through a building. Pushes a spot out to the edge, a little to one side so people slide around. Answers in gx, gy */
    let gx = 0, gy = 0;
    function shove(nx, ny, pass) {
      gx = nx; gy = ny; const c = lot[clamp(Math.floor(ny / CELL), 0, TW - 1) * TW + clamp(Math.floor(nx / CELL), 0, TW - 1)]; if (!c || c - 1 === pass) return false; const b = c - 1, R = K(b).r * SUB, a = nx - bx[b] * SUB, e = ny - by[b] * SUB, d2 = a * a + e * e; if (d2 >= R * R) return false;
      const d = isqrt(d2); if (d < 64) { gx = nx + R; return true; } gx = clamp(bx[b] * SUB + Math.trunc(a * R / d) - Math.trunc(e * 160 / d), 0, W - 1); gy = clamp(by[b] * SUB + Math.trunc(e * R / d) + Math.trunc(a * 160 / d), 0, W - 1); return true;
    }

    /* ---------- counting, at the start of every step ---------- */
    function count() {
      pop.fill(0); folk.fill(0); bin.fill(0); bfoe.fill(0); bA.fill(0); wk.fill(0); jobs.fill(0); units.fill(0); room.fill(0);
      for (let i = 0; i < N; i++) { if (hp[i] <= 0) continue; const o = own[i], T = TYPE[typ[i]]; pop[o] += T.cls === 'guns' ? 3 : 1; if (T.cls === 'folk') folk[o]++; if (inb[i]) { const b = inb[i] - 1; bA[b + 1]++; if (bown[b] && team[bown[b] - 1] === team[o]) bin[b]++; else bfoe[b]++; } }
      for (let b = 0; b < B; b++) { bA[b + 1] += bA[b]; at[b] = bA[b]; if (!done(b)) continue; const o = bown[b] - 1; if (bkind[b] === CENTER) { units[o] += 2; room[o] += Math.floor(caps[o] / 4); } else if (bkind[b] === HOUSE) { units[o]++; room[o] += Math.ceil(caps[o] / 8); } }
      for (let i = 0; i < N; i++) if (hp[i] > 0 && inb[i]) bL[at[inb[i] - 1]++] = i;
      for (let o = 0; o < armies; o++) { room[o] = Math.min(caps[o], Math.max(room[o], 5)); for (let g = base[o]; g < base[o] + GANGS; g++) if (fN[g]) { const j = fjob[g], t = fjt[g]; if (j === FARM) { wk[o * 6] += fN[g]; jobs[t] += fN[g]; } else if (j === WOOD) wk[o * 6 + 1] += fN[g]; else if (j === MINE) { jobs[t] += fN[g]; if (mineAt(t) > 0) wk[o * 6 + mineAt(t)] += fN[g]; } } }
    }
    const worth = i => TYPE[typ[i]].role ? TYPE[ftyp[frm[i]]].worth : TYPE[typ[i]].worth;
    const pay = (o, cost, n = 1) => { for (let r = 0; r < 6; r++) if (goods[o * 6 + r] < cost[r] * n * 100) return false; for (let r = 0; r < 6; r++) goods[o * 6 + r] -= cost[r] * n * 100; return true; };
    function score(o) {   // [people, enemies defeated, buildings]
      let a = 0, c = 0; for (let i = pb[o]; i < pb[o + 1]; i++) if (hp[i] > 0) a += worth(i); for (let b = 0; b < B; b++) if (bown[b] === o + 1) c += D.price(K(b).cost, caps[o]).reduce((s, v) => s + v, 0); return [a, Math.floor(slain[o] / 2), Math.floor(c / 2)];
    }

    /* ---------- peasants and their jobs ---------- */
    const busy = g => fN[g] > 0 || fque[g] >= M[0] - 1 && fque[g] > 0;   // also right after it was started, before anybody is counted in it
    function gangFor(o, job, t) {   // the gang that does this. Starts a new one if need be
      const a = base[o]; if (job === IDLE && t < 0) return a; let free = -1; for (let g = a + 1; g < a + GANGS; g++) if (busy(g)) { if (fjob[g] === job && fjt[g] === t) return g; } else if (free < 0) free = g;
      if (free < 0) return a; gang(free, o, job, t); return free;
    }
    function gang(g, o, job, t) {
      fjob[g] = job; fjt[g] = t; fque[g] = Math.max(1, M[0]); ftyp[g] = D.NATIONS[nation[o]].folk; fst[g] = 1; fmor[g] = 1000; fstance[g] = 0; ford[g] = 0; ftgt[g] = fnear[g] = fcr[g] = -1; fnd[g] = 99999; fhot[g] = 0; fsee[g] = 255; fn0[g] = 1; fin[g] = floose[g] = 0;
      const s = spotOf(o, job, t); fx[g] = s[0] * SUB; fy[g] = s[1] * SUB;
    }
    function spotOf(o, job, t) { return job === WOOD || job === IDLE && t >= 0 ? [(t % TW) * 64 + 32, Math.floor(t / TW) * 64 + 32] : job === IDLE ? [px(hx[o]), px(hy[o]) + 150] : [bx[t], by[t]]; }
    function assign(i, job, t) { const o = own[i], g = gangFor(o, job, t); frm[i] = g; pat[i] = -1; pst[i] = pcar[i] = pold[i] = 0; foe[i] = -1; if (job === FARM || job === MINE) { jobs[t]++; if (job === FARM) wk[o * 6]++; else wk[o * 6 + mineAt(t)]++; } else if (job === WOOD) wk[o * 6 + 1]++; }
    const takes = b => bkind[b] === CENTER || bkind[b] === KFARM || bkind[b] === STORE;   // where wood can be brought
    function treeFor(o, u, v) {   // the nearest wood with room around the nearest place that takes wood
      let b0 = -1, bd = 9e15; for (let b = 0; b < B; b++) if (bown[b] === o + 1 && done(b) && takes(b)) { const d = far(bx[b], by[b], u, v); if (d < bd) { bd = d; b0 = b; } } if (b0 < 0) return -1;
      const ci = bx[b0] >> 6, cj = by[b0] >> 6, most = Math.max(6, sc(14, o)); let best = -1; bd = 9e15;
      for (let r = 1; r < 24 && (best < 0 || r * r < bd); r++) for (let j = cj - r; j <= cj + r; j++) for (let i = ci - r; i <= ci + r; i += Math.abs(j - cj) === r ? 1 : 2 * r) { if (i < 0 || j < 0 || i >= TW || j >= TW || !wood[j * TW + i]) continue; const d = (i - ci) * (i - ci) + (j - cj) * (j - cj); if (d >= bd || E.wet && (E.side((i * 64 + 32) * SUB, (j * 64 + 32) * SUB) < 0) !== (E.side(bx[b0] * SUB, by[b0] * SUB) < 0)) continue; let full = false; for (let g = base[o] + 1; g < base[o] + GANGS; g++) if (busy(g) && fjob[g] === WOOD && fjt[g] === j * TW + i && Math.max(fN[g], 1) >= most) full = true; if (!full) { bd = d; best = j * TW + i; } }
      return best;
    }
    function useful(i) {   // find work where hands are missing most
      const o = own[i], u = px(x[i]), v = px(y[i]), need = D.NATIONS[nation[o]].need; let bs = 9e15, job = IDLE, to = -1;
      for (let r = 0; r < 6; r++) {
        let w = need[r]; if (!w) continue; const g = goods[o * 6 + r]; if (g < sc(60, o) * 100) w *= 2; else if (g > sc(900, o) * 100) w = Math.ceil(w / 4); const s = Math.floor((wk[o * 6 + r] + 1) * (r > 1 ? dig(o) : 100) * 10 / w); if (s >= bs) continue;
        if (r === 1) { const t = treeFor(o, u, v); if (t >= 0) { bs = s; job = WOOD; to = t; } continue; }
        let bd = 9e15, k = -1; for (let b = 0; b < B; b++) if (bown[b] === o + 1 && done(b) && (r ? bkind[b] === KMINE && mineAt(b) === r : bkind[b] === KFARM) && jobs[b] < places(b)) { const d = far(bx[b], by[b], u, v) + (r && !damt[bdep[b] - 1] ? 1e9 : 0); if (d < bd) { bd = d; k = b; } } if (k >= 0) { bs = s; job = r ? MINE : FARM; to = k; }
      }
      assign(i, job, to);
    }
    const rallies = o => { const j = rjob[o], t = rjt[o]; return j === WOOD && wood[t] || j === IDLE && t >= 0 || (j === FARM || j === MINE) && bown[t] === o + 1 && done(t) && jobs[t] < places(t) || j === INTO && bown[t] === o + 1 && done(t) && bin[t] < hold(t); };
    function fresh(i) {   // a new peasant. A player's goes where the player said, or stands around at home. A computer's goes to a fort that waits for recruits, or where he is needed
      const o = own[i]; if (brain[o]) for (let b = o * LOTS; b < B; b++) if (bown[b] === o + 1 && waits(b) && calls(b) > 0) { recruit(i, b); return; }
      if (rallies(o)) assign(i, rjob[o], rjt[o]); else if (brain[o] || rjob[o] === -1) useful(i); else assign(i, IDLE, -1);
    }
    function freed(i) {   // his work is finished: a player's peasant stands around right there, in front of the building he worked at, with others if some do already
      const o = own[i], j = fjob[frm[i]], b = fjt[frm[i]]; if (brain[o]) { fresh(i); return; } let u = px(x[i]), v = px(y[i]); if ((j === BUILD || j === FARM || j === MINE || j === INTO) && bown[b]) { u = bx[b]; v = Math.min(size - 80, by[b] + Math.max(K(b).r + 50, K(b).half * 32 + 26)); } let bd = 230 * 230, to = -2;
      for (let g = base[o]; g < base[o] + GANGS; g++) if (g === base[o] || busy(g) && fjob[g] === IDLE) { const s = g === base[o] ? [px(hx[o]), px(hy[o]) + 20] : spotOf(o, IDLE, fjt[g]), d = far(s[0], s[1], u, v); if (d < bd) { bd = d; to = g === base[o] ? -1 : fjt[g]; } }
      assign(i, IDLE, to === -2 ? clamp(v >> 6, 1, TW - 2) * TW + clamp(u >> 6, 1, TW - 2) : to);
    }
    function shelter(i, b) { const f = frm[i], j = fjob[f], t = fjt[f], was = pold[i]; assign(i, INTO, b); pold[i] = j === INTO ? was : j === IDLE ? 0 : 1 + j + 8 * (t + 1); }   // he goes inside and remembers his work
    function back(i) {   // everybody out: back to work, if it is still there
      const o = own[i], k = pold[i] - 1, j = k & 7, t = (k >> 3) - 1; if (k > 0 && j === WOOD) { const c = wood[t] ? t : treeFor(o, (t % TW) * 64, Math.floor(t / TW) * 64); if (c >= 0) { assign(i, WOOD, c); return; } } else if (k > 0 && workable(o, j, t) && (j === BUILD || jobs[t] < places(t))) { assign(i, j, t); return; } freed(i);
    }
    /* ---------- recruits ---------- */
    const quit = b => { for (let k = b * KINDS; k < (b + 1) * KINDS; k++) bwant[k] = 0; bturn[b] = 0; };
    const waits = b => { for (let k = b * KINDS; k < (b + 1) * KINDS; k++) if (bwant[k]) return true; return false; };   // does somebody train here?
    const knows = (o, t) => !TYPE[t].learn || know[o * KINDS + TYPE[t].kind] === 1;
    function calls(b) {   // how many more peasants should come here to be trained: as many as were ordered and can be paid, and two more
      const o = bown[b] - 1, kinds = D.NATIONS[nation[o]].kinds, purse = goods.slice(o * 6, o * 6 + 6); let n = 0;
      for (let k = 0; k < kinds.length; k++) { const w = bwant[b * KINDS + k]; if (!w) continue; const T = TYPE[kinds[k]], each = T.cls === 'guns' ? 3 : 1; let can = 9999; for (let r = 0; r < 6; r++) if (T.cost[r]) can = Math.min(can, Math.floor(Math.max(0, purse[r]) / (T.cost[r] * 100))); for (let r = 0; r < 6; r++) purse[r] -= can * T.cost[r] * 100; n += Math.min(w < 0 ? 9999 : w, can + (each > 1 ? 1 : 2)) * each; }
      n = Math.min(n, hold(b)); if (!n) return 0; for (let g = base[o]; g < base[o] + GANGS; g++) if (busy(g) && fjob[g] === INTO && fjt[g] === b) { for (let i = pb[o]; i < pb[o + 1]; i++) if (hp[i] > 0 && frm[i] === g) n--; } return n;
    }
    function recruit(i, b) { assign(i, INTO, b); pst[i] = 3; }   // 3: he goes inside to become a soldier, and comes out again if nobody is wanted
    function summon(b, o, all) { const n = calls(b); if (n > 0) for (const i of (all ? hands : free)(o, n, bx[b], by[b])) recruit(i, b); }
    /* the n peasants of these gangs who are nearest to a spot */
    function nearby(list, n, u, v) { const l = []; for (const g of list) for (let i = pb[fown[g]]; i < pb[fown[g] + 1]; i++) if (hp[i] > 0 && frm[i] === g) l.push(i); const d = i => far(px(x[i]), px(y[i]), u, v); return l.map(i => [d(i), i]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).slice(0, n).map(a => a[1]); }
    function free(o, n, u, v) { const gs = [base[o]]; for (let g = base[o] + 1; g < base[o] + GANGS; g++) if (busy(g) && fjob[g] === IDLE) gs.push(g); return nearby(gs, n, u, v); }   // the nearest of those who stand around
    function hands(o, n, u, v) {   // n people for something new: first those with nothing to do. A computer also takes some from the biggest gangs
      const l = free(o, n, u, v);
      if (l.length < n && brain[o]) { const gs = []; for (let g = base[o] + 1; g < base[o] + GANGS; g++) if (fN[g] > 1 && (fjob[g] === WOOD || fjob[g] === FARM || fjob[g] === MINE)) gs.push(g); let want = n - l.length, all = 0; for (const g of gs) all += fN[g]; if (all) { const share = Math.min(want, Math.floor(all / 2)); for (const g of gs) { const k = Math.min(want, Math.ceil(fN[g] * share / all)); l.push(...nearby([g], k, u, v)); want -= k; } } }
      return l;
    }

    function go(i, tx, ty, run) {   // one step toward a spot, around whatever is in the way. Answers how far it still is, in pixels
      tx = clamp(tx, 24 * SUB, W - 24 * SUB); ty = clamp(ty, 24 * SUB, W - 24 * SUB); const T = TYPE[typ[i]], dx = tx - x[i], dy = ty - y[i], d = px(isqrt(dx * dx + dy * dy)); if (d < 4) { act[i] = E.ACT.STAND; return d; }
      E.path(x[i], y[i], tx, ty, (i % 7 - 3) * 14); const ax = E.wx, ay = E.wy; let sp = run ? T.run : Math.floor(T.walk * 13 / 10); if (E.woodAt(x[i], y[i])) sp = Math.floor(sp * 8 / 10); else if (E.wet && E.water(x[i], y[i]) === 2) sp = Math.floor(sp * 6 / 10);
      const ox = x[i], oy = y[i]; E.walkTo(i, ax, ay, sp); const mx = x[i] - ox, my = y[i] - oy; if (mx || my) dir[i] = angle(mx, my); act[i] = run ? E.ACT.RUN : E.ACT.WALK; return d;
    }
    const ring = (i, r) => (i * 97 + r * 31) & 255;   // everybody has his own spot around a building
    function enter(i, b) { inb[i] = b + 1; x[i] = bx[b] * SUB; y[i] = by[b] * SUB; act[i] = 0; foe[i] = -1; rel[i] = TYPE[typ[i]].shot ? 20 + rnd(40) : 0; }
    function leave(i) { const b = inb[i] - 1, a = 64 + (i * 37) % 90 - 45, r = (bown[b] ? K(b).r : 40) + 10 + (i * 13) % 18; inb[i] = 0; x[i] = clamp(bx[b] * SUB + COS[a] * r * SUB / 1024 | 0, 0, W - 1); y[i] = clamp(by[b] * SUB + SIN[a] * r * SUB / 1024 | 0, 0, W - 1); foe[i] = -1; join[i] = 0; }
    /* somebody inside fires through the windows at whoever comes near */
    function guard(i, b) { act[i] = 0; const T = TYPE[typ[i]]; if (!T.shot || T.shot === 3 || fquiet[frm[i]]) return; if (rel[i] > 0) { rel[i]--; return; } const g = bnear[b]; if (bfoe[b] || g < 0 || !fO[g] || (M[0] + i * 7) % 9) return; const d = angle(fx[g] - bx[b] * SUB, fy[g] - by[b] * SUB), r = K(b).r; E.shoot(i, g, [bx[b] * SUB + Math.trunc(COS[d] * r * SUB / 1024), by[b] * SUB + Math.trunc(SIN[d] * r * SUB / 1024)]); }

    function stand(i, o, t, n, spot) {   // where somebody with nothing to do wants to be: at home (t -1) a new place every 42 seconds, else near the spot. Answers in E.wx, E.wy
      const home = t < 0; let h = Math.imul(i * 7919 + (home ? Math.floor((M[0] + i * 131) / 420) * 104729 : 0) + 77, 2654435761); h = Math.imul(h ^ h >>> 15, 739982445); h = Math.imul(h ^ h >>> 12, 695872825); h = (h ^ h >>> 15) >>> 6; const g = h & 255, r = home ? 112 + Math.floor((h >> 8 & 255) * (60 + 4 * isqrt(n * 16)) / 256) : isqrt((h >> 8 & 1023) * n) * 9 >> 5, cx = home ? px(hx[o]) : spot[0], cy = home ? px(hy[o]) + 20 : spot[1];
      E.standing(clamp(cx * SUB + Math.trunc(COS[g] * r * SUB / 1024), 24 * SUB, W - 24 * SUB), clamp(cy * SUB + Math.trunc(SIN[g] * r * SUB * 7 / 10240), 24 * SUB, W - 24 * SUB));
    }
    function toil() {   // every peasant, once a step
      const S = M[0], ACT = E.ACT;
      for (let o = 0; o < armies; o++) for (let f = base[o]; f < base[o] + GANGS; f++) {
        const n = fN[f]; if (!n) continue; const a = fA[f], job = fjob[f], t = fjt[f], hot = fhot[f] = fO[f] && fnd[f] < 200 ? 1 : 0, mine = job === BUILD || job === FARM || job === MINE || job === INTO ? bown[t] === o + 1 && (job === BUILD || !bwork[t]) : true, spot = mine ? spotOf(o, job, t) : [0, 0]; let sx = 0, sy = 0, c = 0;
        const gone = !mine || job === BUILD && !bwork[t] && bhp[t] >= K(t).hp || job === WOOD && !wood[t];
        if ((S + f) % 8 === 0) E.look(f); fsee[f] = seen(f) | 1 << team[o];
        for (let k = 0; k < n; k++) {
          const i = fL[a + k]; if (hp[i] <= 0 || frm[i] !== f) continue; if (wait[i] > 0) wait[i]--; if (actT[i] > 0) actT[i]--;
          if (inb[i]) { const b = inb[i] - 1; if (!gone && b === t && (job === MINE || job === INTO)) { if (pst[i] === 3 && (S + i) % 10 === 0 && !bfoe[b] && !waits(b)) { leave(i); freed(i); } else guard(i, b); continue; } if (bfoe[b] && bown[b] === o + 1) { guard(i, b); continue; } leave(i); }   // nobody gets out while the enemy is in the doorway
          sx += px(x[i]); sy += px(y[i]); c++;
          if (gone) { const c = job === WOOD && !brain[o] ? treeFor(o, px(x[i]), px(y[i])) : -1; if (c >= 0) assign(i, WOOD, c); else if (job === BUILD && brain[o] && mine && places(t) && jobs[t] < places(t)) assign(i, bkind[t] === KFARM ? FARM : MINE, t); else freed(i); continue; }   // this wood is gone: on to the next one
          if (hot && E.brawl(i, f, 28)) continue;   // they defend themselves as well as they can
          if (job === IDLE) {   // at home they stroll about. Sent to a spot, they stand around it
            stand(i, o, t, n, spot); if (go(i, E.wx, E.wy) < 8) { act[i] = ACT.STAND; if ((S + i * 7) % 90 === 0) dir[i] = rnd(256); }
          }
          else if (job === BUILD) { const g = ring(i, 0), r = (K(t).r + 12 + i % 3 * 7) * SUB; if (go(i, bx[t] * SUB + Math.trunc(COS[g] * r / 1024), by[t] * SUB + Math.trunc(SIN[g] * r / 1024)) < 16) { act[i] = ACT.FIGHT; dir[i] = angle(bx[t] * SUB - x[i], by[t] * SUB - y[i]); crew[t]++; if ((S + i) % 23 === 0) say(EVS.HAMMER, x[i], y[i], o, 0); } }
          else if (job === INTO || job === MINE) { if (go(i, doorX(t), doorY(t), job === INTO && bhit[t] > 0) < 14) { if (bfoe[t]) act[i] = ACT.STAND; else if (bin[t] < (job === MINE ? places(t) : hold(t))) { bin[t]++; enter(i, t); } else if (job === MINE) freed(i); else { act[i] = ACT.STAND; if ((S + i) % 20 === 0 && !(pst[i] === 3 && waits(t))) freed(i); } } }
          else toFarmOrWood(i, job, t, o);
        }
        if ((S + f) % 5 === 0) if (c) { fx[f] = Math.floor(sx / c) * SUB; fy[f] = Math.floor(sy / c) * SUB; } else if (mine) { fx[f] = spot[0] * SUB; fy[f] = spot[1] * SUB; }
      }
    }
    function tree(i, t) {   // one of the trees at the edge of this wood, everybody his own
      const ci = t % TW, cj = Math.floor(t / TW), l = []; for (let b = Math.max(1, cj - 3); b <= Math.min(TW - 2, cj + 3); b++) for (let a = Math.max(1, ci - 3); a <= Math.min(TW - 2, ci + 3); a++) { const c = b * TW + a; if (wood[c] && !(wood[c - 1] && wood[c + 1] && wood[c - TW] && wood[c + TW])) l.push(c); } return l.length ? l[(i * 7) % l.length] : t;
    }
    function toFarmOrWood(i, job, t, o) {   // work, carry it home, come back
      const ACT = E.ACT; if (pst[i] === 2) {
        const b = pto[i]; if (bown[b] !== o + 1 || !done(b)) { pst[i] = 0; return; } const g = ring(i, 1), r = (K(b).r + 8) * SUB; if (go(i, bx[b] * SUB + Math.trunc(COS[g] * r / 1024), by[b] * SUB + Math.trunc(SIN[g] * r / 1024)) < 14) { goods[o * 6 + (job === WOOD ? 1 : 0)] += pcar[i]; pcar[i] = 0; pst[i] = 0; } return;
      }
      let u, v, p = pat[i];
      if (job === WOOD) { if (p < 0 || !wood[p]) p = pat[i] = tree(i, t); u = (p % TW) * 64 + 8 + (i * 29) % 50; v = Math.floor(p / TW) * 64 + 8 + (i * 43) % 50; }
      else {
        if (pst[i] === 0 && (p < 0 || crop[t * PLOTS + p] <= 0) && (p < 0 || (M[0] + i) % 8 === 0)) { p = -1; for (let k = 0; k < PLOTS && p < 0; k++) { const c = ((i % 3) * 8 + k) % PLOTS; if (crop[t * PLOTS + c] > 0) p = c; } pat[i] = p; }   // three groups work their way around the field
        const c = p < 0 ? i % PLOTS : p; u = bx[t] + PX[c] - 25 + (i * 29) % 50; v = by[t] + PY[c] - 25 + (i * 43) % 50; if (p < 0) { if (go(i, u * SUB, v * SUB) < 12) { act[i] = (M[0] + i * 31) % 160 < 90 ? ACT.STAND : ACT.FIGHT; if ((M[0] + i * 11) % 80 === 0) dir[i] = rnd(256); } return; }   // nothing ripe: they weed and wait
      }
      if (pst[i] === 0) { if (go(i, u * SUB, v * SUB) < 12) { pst[i] = 1; wait[i] = 60 + rnd(20); } return; }
      act[i] = ACT.FIGHT; if ((M[0] + i * 11) % 40 === 0) dir[i] = rnd(256); if (wait[i] > 0) return;
      if (job === FARM) { const c = t * PLOTS + p; if (crop[c] <= 0) { pst[i] = 0; pat[i] = -1; return; } if (--crop[c] === 0) crop[c] = -GROWN; }
      pcar[i] = Math.floor((job === WOOD ? 180 : 300) * q * (100 + 20 * ups[o * UPS + (job === WOOD ? 3 : 2)]) / 100); pst[i] = 2; if (job === FARM) { pto[i] = t; return; }
      let best = -1, bd = 9e15; for (let b = 0; b < B; b++) if (bown[b] === o + 1 && done(b) && takes(b)) { const d = far(bx[b], by[b], px(x[i]), px(y[i])); if (d < bd) { bd = d; best = b; } } if (best < 0) { pst[i] = 0; freed(i); } else pto[i] = best;
    }

    /* ---------- buildings, once a step ---------- */
    function build() {
      const S = M[0];
      for (let b = 0; b < B; b++) {
        if (!bown[b]) continue; const o = bown[b] - 1, T = K(b); if (bhit[b] > 0) bhit[b]--; if (btrn[b] > 0) btrn[b]--;
        if (bwork[b] > 0) { if (crew[b]) { const all = sc(T.work, o), was = bwork[b]; bwork[b] = Math.max(0, was - crew[b] * q); bhp[b] = Math.min(T.hp, bhp[b] + Math.ceil((was - bwork[b]) * T.hp * 9 / (all * 10))); if (!bwork[b]) { if (bkind[b] === KFARM) sow(b, o); say(EVS.BUILT, bx[b] * SUB, by[b] * SUB, o, b); } } crew[b] = 0; continue; }
        if (crew[b]) { if (!bhit[b]) bhp[b] = Math.min(T.hp, bhp[b] + crew[b] * q); crew[b] = 0; }
        if ((S + b) % 6 === 0) near(b); if (bfoe[b]) { inside(b); if (!bown[b] || bown[b] - 1 !== o) continue; }
        if (bkind[b] === KFARM && S % 5 === 0) for (let p = b * PLOTS; p < (b + 1) * PLOTS; p++) if (crop[p] < 0 && (crop[p] += 5 + ups[o * UPS + 2]) >= 0) crop[p] = sheaves(o);
        if (bupt[b] > 0 && --bupt[b] === 0) { blvl[b]++; say(EVS.BIG, bx[b] * SUB, by[b] * SUB, o, b); } if (bmake[b] && makes(b) && !bfoe[b] && !out[o]) grow(b, o);
        if (T.key === 'mine' && S % 10 === 0) { const k = mineAt(b); let n = 0; for (let z = bA[b]; z < bA[b + 1]; z++) { const i = bL[z]; if (hp[i] > 0 && own[i] === o && fjob[frm[i]] === MINE && frm[i] < base[o] + GANGS) n++; } if (n) { const d = bdep[b] - 1, had = damt[d] > 0, got = Math.floor(n * GOLDS[k] * q * dig(o) * (100 + 20 * ups[o * UPS + 4]) / (had ? 10000 : 40000)); goods[o * 6 + k] += got; if (had) { damt[d] = Math.max(0, damt[d] - got); if (!damt[d]) say(EVS.EMPTY, bx[b] * SUB, by[b] * SUB, o, k); } } /* a worked-out mine still gives a quarter */ }
        if ((bkind[b] === FORT || bkind[b] === STABLE) && !bfoe[b] && !out[o]) { if ((S + b) % 10 === 0 && waits(b)) summon(b, o, false); if (!btrn[b] && bin[b]) drill(b, o); }
      }
      for (let o = 0; o < armies; o++) { if (out[o]) continue; feed(o); for (let k = 0; k < UPS; k++) if (upt[o * UPS + k] > 0 && --upt[o * UPS + k] === 0) { ups[o * UPS + k]++; say(EVS.UP, hx[o], hy[o], o, k * 8 + ups[o * UPS + k]); } for (let k = o * KINDS; k < (o + 1) * KINDS; k++) if (knt[k] > 0 && --knt[k] === 0) { know[k] = 1; say(EVS.LEARNT, hx[o], hy[o], o, D.NATIONS[nation[o]].kinds[k - o * KINDS]); } }
      if (S % 10 === 0) { explore((S / 10) % 3); for (let k = 0; k < armies * 6; k++) if (rate[k] !== 1000) rate[k] += rate[k] < 1000 ? Math.min(q, 1000 - rate[k]) : -Math.min(q, rate[k] - 1000); }   // prices calm down again
    }
    function feed(o) {   // everybody eats
      if (M[0] % 100 !== o * 7) return; const eat = Math.floor(pop[o] * q * 100 / 8); if (goods[o * 6] >= eat) { goods[o * 6] -= eat; hungry[o] = 0; } else { goods[o * 6] = 0; hungry[o] = 1; for (let f = base[o] + GANGS; f < base[o + 1]; f++) if (fN[f] && fst[f] === 1) fmor[f] = Math.max(Math.min(fmor[f], 420), fmor[f] - 90); }
    }
    const spare = o => !hungry[o] && goods[o * 6] >= TYPE[D.NATIONS[nation[o]].folk].cost[0] * 100 + (brain[o] ? 3 : 9) * Math.floor(pop[o] * q * 100 / 8);   // food for one more, and three meals for everybody besides. For a player nine, a minute and a half, so nobody starves while he thinks
    function grow(b, o) {   // new peasants from a house that makes them, as long as there is food and a roof for them
      if (hungry[o]) return; const fee = TYPE[D.NATIONS[nation[o]].folk].cost[0] * 100; bbirth[b] = Math.min(NEED, bbirth[b] + (bkind[b] === CENTER ? 2 : 1) * q * caps[o]); if (bbirth[b] < NEED || pop[o] >= room[o] || !spare(o)) return;
      let i = pb[o]; while (i < pb[o + 1] && hp[i] > 0) i++; if (i >= pb[o + 1]) return; bbirth[b] = 0; if (bmake[b] > 0) bmake[b]--; goods[o * 6] -= fee; born(i, o, b); pop[o]++; fresh(i);
    }
    function born(i, o, b) { const t = D.NATIONS[nation[o]].folk; own[i] = o; typ[i] = t; frm[i] = base[o]; slot[i] = 0; hp[i] = TYPE[t].hp; act[i] = actT[i] = rel[i] = wait[i] = pst[i] = pcar[i] = 0; pat[i] = -1; foe[i] = -1; dir[i] = 64; inb[i] = b + 1; leave(i); E.news(i); }
    function ranks(o, t, b) {   // the formation a new soldier joins: one of his kind that has room and stands nearby, or is just going somewhere nearby, or fights right here. Else a new one. -1: no room for another formation
      const most = D.company(t, caps[o]), away = (u, v) => far(px(u), px(v), bx[b], by[b]); let best = -1, bw = 0, empty = -1, other = -1;
      for (let f = base[o] + GANGS; f < base[o + 1]; f++) {
        if (!busy(f)) { if (empty < 0) empty = f; continue; } if (ftyp[f] !== t || fst[f] !== 1 || fin[f] || fN[f] >= most) continue;
        const calm = !fhot[f] && (!ford[f] && away(fx[f], fy[f]) < 640 * 640 || ford[f] === 1 && away(fdx[f], fdy[f]) < 640 * 640 && away(fx[f], fy[f]) < 800 * 800), w = calm ? 2 : away(fx[f], fy[f]) < 430 * 430 ? 1 : 0;
        if (w && (w > bw || w === bw && fN[f] > fN[best])) { bw = w; best = f; } else if (!w && (other < 0 || fN[f] > fN[other])) other = f;
      }
      if (best >= 0) return best; if (empty < 0) return other; muster(empty, o, t, b); return empty;
    }
    function drill(b, o) {   // the next recruit puts on his coat. The kinds that are wanted take turns
      const kinds = D.NATIONS[nation[o]].kinds, l = []; for (let z = bA[b]; z < bA[b + 1] && l.length < 3; z++) { const i = bL[z]; if (hp[i] > 0 && inb[i] === b + 1 && own[i] === o && TYPE[typ[i]].cls === 'folk') l.push(i); } if (!l.length) return;
      for (let z = 1; z <= KINDS; z++) {
        const k = (bturn[b] + z) % KINDS, c = b * KINDS + k; if (!bwant[c]) continue; const t = kinds[k], T = TYPE[t], guns = T.cls === 'guns'; if (T.cost.some((v, r) => goods[o * 6 + r] < v * 100)) continue; if (guns && l.length < 3) return;   // a cannon needs three men: wait for them
        const f = ranks(o, t, b); if (f < 0) continue; pay(o, T.cost); const i = l[0], have = [0, 0, 0, 0]; for (let m = pb[o]; m < pb[o + 1]; m++) if (hp[m] > 0 && frm[m] === f) have[TYPE[typ[m]].role]++; const n = have[0] + have[1] + have[2] + have[3] + 1;
        let as = t; if (!guns) for (let q_ = 1; q_ <= 3; q_++) if (!have[q_] && have[0] >= 3 + 3 * q_) { as = D.NATIONS[nation[o]].leaders[q_ - 1]; break; } if (guns) { hp[l[1]] = hp[l[2]] = 0; inb[l[1]] = inb[l[2]] = 0; }
        typ[i] = as; hp[i] = TYPE[as].hp; frm[i] = f; slot[i] = TYPE[as].role ? 0 : 4000; rel[i] = pst[i] = pold[i] = 0; bin[b] -= guns ? 3 : 1; leave(i); join[i] = 1; fdirty[f] = 1; bturn[b] = k; if (bwant[c] > 0) bwant[c]--; btrn[b] = Math.max(1, Math.floor(T.drill * 2 * 400 / (caps[o] * q) * (100 - 22 * ups[o * UPS + 1]) / 100));
        fn0[f] = Math.max(fn0[f], n); if (n > 6 && (floose[f] || n % 4 === 0)) { floose[f] = 0; E.shapeUp(f, fshape[f], n); } if (!bwant[c] || n === D.company(t, caps[o])) say(EVS.READY, fx[f], fy[f], o, f); return;
      }
    }
    function near(b) {   // the nearest enemy in reach of the windows
      const t = team[bown[b] - 1], bit = 1 << t; let best = -1, bd = 380 * 380; for (let g = 0; g < F; g++) if (fO[g] && team[fown[g]] !== t && fsee[g] & bit) { const d = far(px(fx[g]), px(fy[g]), bx[b], by[b]); if (d < bd) { bd = d; best = g; } } bnear[b] = best;
    }
    function inside(b) {   // hand to hand, from room to room. Whoever is left owns the place
      const o = bown[b] - 1, t = team[o], A = [], H = []; for (let z = bA[b]; z < bA[b + 1]; z++) { const i = bL[z]; if (hp[i] > 0 && inb[i] === b + 1) (team[own[i]] === t ? H : A).push(i); } bhit[b] = 60; if (!A.length) return; if ((M[0] + b) % 12 === 0) say(EVS.STORM, bx[b] * SUB, by[b] * SUB, o, b);
      if (!H.length) { take(b, own[A[0]]); return; } if ((M[0] + b) % 4) return; const n = Math.min(6, A.length, H.length), hit = (i, j, k) => { const T = TYPE[typ[i]]; E.hurt(j, Math.max(2, Math.floor(T.dmg * (60 + rnd(80)) * k / 32000)), i, 0, 0); };
      for (let k = 0; k < n; k++) { const i = A[rnd(A.length)], j = H[rnd(H.length)]; if (hp[i] > 0 && hp[j] > 0) { hit(i, j, 100); if (hp[j] > 0 || rnd(2)) hit(j, i, bkind[b] === FORT ? 135 : 115); } }
    }
    function take(b, o) {   // captured
      quit(b); bown[b] = o + 1; bupt[b] = bbirth[b] = 0; if (makes(b)) bmake[b] = wanted(o, b); btrn[b] = 40; bhit[b] = 30; crew[b] = 0; say(EVS.TAKEN, bx[b] * SUB, by[b] * SUB, o, b);
      for (let f = base[o] + GANGS; f < base[o + 1]; f++) if (fin[f] === b + 1 && fN[f]) { ford[f] = 0; E.post(f); } count();
    }
    function ruin(b, by_) {   // shot to pieces
      const o = bown[b] - 1; say(EVS.RUIN, bx[b] * SUB, by[b] * SUB, o, b); for (let i = 0; i < N; i++) if (hp[i] > 0 && inb[i] === b + 1) { leave(i); if (rnd(100) < 45) E.hurt(i, 400, by_, 0, 2); } for (let f = 0; f < F; f++) if (fin[f] === b + 1) { fin[f] = 0; if (ford[f] === ENTER) ford[f] = 0; } quit(b); bown[b] = 0; lots(); count();
    }
    function bombard(i, b) {   // a cannon against walls
      const T = TYPE[typ[i]], d = angle(bx[b] * SUB - x[i], by[b] * SUB - y[i]), l = px(isqrt(far(x[i], y[i], bx[b] * SUB, by[b] * SUB))); dir[i] = d; rel[i] = T.reload + rnd(40); actT[i] = 7; act[i] = E.ACT.FIRE; if (E.on()) { E.ev.push(E.EV.CANNON, x[i], y[i], own[i], d + 256 * Math.min(4095, l)); E.ev.push(E.EV.HIT, bx[b] * SUB, (by[b] + 20) * SUB, own[i], d); }
      light(px(x[i]), px(y[i]), 3, 1 << team[bown[b] - 1]); bhit[b] = 80; bhp[b] -= Math.floor((80 + rnd(50)) * (100 + 10 * ups[own[i] * UPS]) / 100); const n = bA[b + 1] - bA[b]; if (n && rnd(100) < 35) { const j = bL[bA[b] + rnd(n)]; if (hp[j] > 0 && team[own[j]] !== team[own[i]]) E.hurt(j, 140, i, 0, 2); } if (bhp[b] <= 0) ruin(b, i);
    }

    /* ---------- unexplored land ---------- */
    function light(u, v, r, bit) { const ci = u >> 6, cj = v >> 6; for (let j = Math.max(0, cj - r); j <= Math.min(TW - 1, cj + r); j++) for (let i = Math.max(0, ci - r); i <= Math.min(TW - 1, ci + r); i++) if ((i - ci) * (i - ci) + (j - cj) * (j - cj) <= r * r) expl[j * TW + i] |= bit; }
    function explore(part) { for (let f = part; f < F; f += 3) if (fO[f]) light(px(fx[f]), px(fy[f]), TYPE[ftyp[f]].cls === 'horse' ? 11 : 9, 1 << team[fown[f]]); for (let b = part; b < B; b += 3) if (bown[b]) light(bx[b], by[b], bwork[b] ? 5 : K(b).sight, 1 << team[bown[b] - 1]); }
    const seen = f => expl[clamp(Math.floor(fy[f] / CELL), 0, TW - 1) * TW + clamp(Math.floor(fx[f] / CELL), 0, TW - 1)];

    /* ---------- orders ---------- */
    const whole = v => typeof v === 'number' && Number.isInteger(v), within = (v, a, b) => whole(v) && v >= a && v <= b;
    function crewOf(who, list, u, v) {   // the peasants in a packed list (see pack), nearest to the spot first
      const l = new Set(), most = Math.ceil((pb[who + 1] - pb[who]) / 30); for (let k = 0; k + 1 < Math.min(list.length, 2 * most); k += 2) if (within(list[k], 0, most - 1) && within(list[k + 1], 1, 1073741823)) for (let z = 0; z < 30; z++) if (list[k + 1] >> z & 1) { const i = pb[who] + list[k] * 30 + z; if (i < pb[who + 1] && hp[i] > 0 && TYPE[typ[i]].cls === 'folk') l.add(i); }
      const d = i => far(px(x[i]), px(y[i]), u, v); return [...l].map(i => [d(i), i]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(a => a[1]);
    }
    const some = (g, n) => { const l = []; for (let i = pb[fown[g]]; i < pb[fown[g] + 1] && l.length < n; i++) if (hp[i] > 0 && frm[i] === g) l.push(i); return pack(l, pb[fown[g]]); };   // n of a gang, packed
    const workable = (o, j, t) => j === IDLE ? t === -1 || within(t, 0, TW * TW - 1) : j === WOOD ? within(t, 0, TW * TW - 1) && wood[t] === 1 : within(t, 0, B - 1) && bown[t] === o + 1 && (j === BUILD ? bwork[t] > 0 || bhp[t] < K(t).hp : j === FARM ? bkind[t] === KFARM && done(t) : j === MINE ? bkind[t] === KMINE && done(t) : j === INTO && done(t));
    function order(who, what, o) {
      if (!within(who, 0, armies - 1) || out[who] || M[2]) return;
      if (what === JOB) {   // [who, JOB, [people, packed], job, where]. job -1: whatever is needed. Nobody named: [..., how many], whoever is free
        const j = o[3], t = o[4]; if (j !== -1 && !workable(who, j, t)) return; const s = j === -1 ? [px(hx[who]), px(hy[who])] : spotOf(who, j, t); let left = j === FARM || j === MINE ? places(t) - jobs[t] : 9999;
        const l = o[2].length ? crewOf(who, o[2], s[0], s[1]) : hands(who, within(o[5], 1, N) ? o[5] : 5, s[0], s[1]); for (const i of l) { if (left-- <= 0) break; if (j === -1) useful(i); else if (j === INTO) shelter(i, t); else assign(i, j, t); }
      } else if (what === RAISE) {   // [who, RAISE, [people, packed], kind, x, y]
        const k = o[3]; if (!within(k, 0, D.TOWN.length - 1) || !within(o[4], 0, size) || !within(o[5], 0, size)) return; const at = fits(k, o[4], o[5], who); if (!at) return; let free = false; for (let b = who * LOTS; b < (who + 1) * LOTS; b++) if (!bown[b]) free = true; if (!free || !pay(who, D.price(D.TOWN[k].cost, caps[who]))) return;
        const b = raise(who, k, at[0], at[1], at[2]), want = Math.max(3, sc(7, who)), l = o[2].length ? crewOf(who, o[2], at[0], at[1]) : hands(who, want, at[0], at[1]); for (const i of l) assign(i, BUILD, b);
      } else if (what === TRAIN) {   // [who, TRAIN, [buildings], troop type, how many]: so many still to come, -1 without end, 0 no more
        const t = o[3], n = o[4]; if (!within(t, 0, TYPE.length - 1) || !within(n, -1, 999)) return; const T = TYPE[t]; if (T.nation !== nation[who] || T.role || T.cls === 'folk' || !knows(who, t)) return;
        for (const b of new Set(o[2].slice(0, B))) if (within(b, 0, B - 1) && bown[b] === who + 1 && done(b) && bkind[b] === T.home) { bwant[b * KINDS + T.kind] = n; if (n) summon(b, who, brain[who] > 0); }
      } else if (what === ENTER) {   // [who, ENTER, [formations], building]: go in and hold it, or take it
        const b = o[3]; if (!within(b, 0, B - 1) || !bown[b]) return; const ours = team[bown[b] - 1] === team[who]; if (ours ? !done(b) : !(expl[(by[b] >> 6) * TW + (bx[b] >> 6)] & 1 << team[who])) return;
        for (const f of new Set(o[2].slice(0, F))) { if (!within(f, base[who] + GANGS, base[who + 1] - 1) || !fN[f] || fst[f] !== 1) continue; const c = TYPE[ftyp[f]].cls; if (c === 'horse' || c === 'guns' && ours) { E.order([who, 1, [f], bx[b], by[b] + K(b).r + 90, -1]); continue; } fin[f] = b + 1; ford[f] = ENTER; fplan[f] = 0; ftgt[f] = -1; fauto[f] = 0; fcr[f] = -1; fvol[f] = 0; }
      } else if (what === LEAVE) { const b = o[3]; if (!within(b, 0, B - 1) || bown[b] !== who + 1) return; for (let f = base[who] + GANGS; f < base[who + 1]; f++) if (fin[f] === b + 1) { fin[f] = 0; ford[f] = 0; } for (let i = pb[who]; i < pb[who + 1]; i++) if (hp[i] > 0 && TYPE[typ[i]].cls === 'folk' && fjob[frm[i]] === INTO && fjt[frm[i]] === b && !(pst[i] === 3 && waits(b))) { if (inb[i] && !bfoe[b]) leave(i); back(i); } }
      else if (what === DEFEND) { const b = o[3]; if (!within(b, 0, B - 1) || bown[b] !== who + 1 || !done(b)) return; const gs = []; for (let g = base[who]; g < base[who] + GANGS; g++) if (fN[g] && fO[g] && !(fjob[g] === INTO && fjt[g] === b)) gs.push(g); let n = hold(b) - bin[b]; for (const i of nearby(gs, n * 2, bx[b], by[b])) if (!inb[i] && n > 0 && far(px(x[i]), px(y[i]), bx[b], by[b]) < 800 * 800) { shelter(i, b); n--; } bhit[b] = Math.max(bhit[b], 100); }
      else if (what === UPGRADE) { const k = o[3]; if (!within(k, 0, UPS - 1) || upt[who * UPS + k] || ups[who * UPS + k] >= D.UPMAX || !has(who, HALL)) return; if (pay(who, D.price(D.UPS[k].cost, caps[who]), ups[who * UPS + k] + 1)) upt[who * UPS + k] = Math.floor(900 / q); }
      else if (what === LEARN) { const k = o[3], t = within(k, 0, KINDS - 1) ? D.NATIONS[nation[who]].kinds[k] : undefined; if (t === undefined || knows(who, t) || knt[who * KINDS + k] || !has(who, HALL) || !pay(who, D.price(TYPE[t].learn, caps[who]))) return; knt[who * KINDS + k] = Math.floor(600 / q); }   // [who, LEARN, [], which of the nation's kinds]
      else if (what === TRADE) { const g = o[3], h = o[4], n = o[5]; if (!within(g, 0, 5) || !within(h, 0, 5) || g === h || !within(n, 1, 10000) || goods[who * 6 + g] < n * 100 || !has(who, MARKET)) return; swap(who, g, h, n, true); }   // [who, TRADE, [], give, get, how much]
      else if (what === JOIN) unite(who, o[2]);   // [who, JOIN, [formations]]
      else if (what === ENLARGE) { const b = o[3]; if (!within(b, 0, B - 1) || bown[b] !== who + 1 || !done(b) || bkind[b] !== KMINE || bupt[b] || blvl[b] >= D.MINERS.length - 1) return; if (pay(who, D.price(D.BIGGER, caps[who]), blvl[b] + 1)) bupt[b] = Math.floor(600 / q); }   // [who, ENLARGE, [], mine]: room for 5 more
      else if (what === MAKE) { const n = o[3]; if (!within(n, -1, 9999)) return; for (const b of o[2].slice(0, B)) if (within(b, 0, B - 1) && bown[b] === who + 1 && done(b) && makes(b)) bmake[b] = n; }   // [who, MAKE, [houses], how many]: new peasants, -1 without end, 0 none
      else if (what === RALLY) { const j = o[3], t = o[4]; if (j === -1) { rjob[who] = -1; rjt[who] = -1; } else if (workable(who, j, t) && j !== BUILD) { rjob[who] = j; rjt[who] = t; } }
    }
    const has = (o, kind) => { for (let b = 0; b < B; b++) if (bown[b] === o + 1 && bkind[b] === kind && done(b)) return true; return false; };
    function unite(o, list) {   // formations of the same kind, near each other, become one
      const l = [...new Set(list.slice(0, F))].filter(f => within(f, base[o] + GANGS, base[o + 1] - 1) && fN[f] && fst[f] === 1 && !fin[f]).sort((a, b) => fN[b] - fN[a] || a - b), was = new Set();
      for (const f of l) { if (was.has(f)) continue; was.add(f); let n = fN[f]; const T = TYPE[ftyp[f]], have = [0, 0, 0, 0]; for (let i = pb[o]; i < pb[o + 1]; i++) if (hp[i] > 0 && frm[i] === f) have[TYPE[typ[i]].role]++; const n0 = n;
        for (const g of l) { if (was.has(g) || ftyp[g] !== ftyp[f] || n + fN[g] > (T.cls === 'guns' ? 8 : 130) || far(px(fx[g]), px(fy[g]), px(fx[f]), px(fy[f])) > 900 * 900) continue; was.add(g); n += fN[g]; for (let i = pb[o]; i < pb[o + 1]; i++) if (hp[i] > 0 && frm[i] === g) { const c = TYPE[typ[i]].role; if (c && have[c]) { typ[i] = ftyp[f]; hp[i] = Math.min(hp[i], T.hp); } have[TYPE[typ[i]].role]++; frm[i] = f; slot[i] = TYPE[typ[i]].role ? 0 : 4000; join[i] = 1; foe[i] = -1; } fst[g] = 0; fdirty[g] = 1; }
        if (n > n0) { fn0[f] = n; if (n > 6) floose[f] = 0; fdirty[f] = 1; E.shapeUp(f, fshape[f], n); } }
    }
    function muster(f, o, t, b) {   // a new formation, still empty. Its men come out one by one. It gathers where no other formation stands
      const [mx, my] = E.heart(), side = angle(mx - bx[b], my - by[b]), spot = k => { const a = side + [0, 24, -24, 48, -48, 72, -72, 96][k % 8] & 255, r = K(b).r + 150 + (k >> 3) * 110; return [bx[b] + Math.trunc(COS[a] * r / 1024), by[b] + Math.trunc(SIN[a] * r / 1024)]; }; let at = spot(0); for (let k = 0; k < 24; k++) { const c = spot(k); let free_ = true; for (let g = base[o] + GANGS; g < base[o + 1] && free_; g++) if (g !== f && busy(g) && far(px(fx[g]), px(fy[g]), c[0], c[1]) < 95 * 95) free_ = false; if (free_) { at = c; break; } }
      fown[f] = o; ftyp[f] = t; fst[f] = 1; fdir[f] = fpd[f] = side; fmor[f] = 1000; ftgt[f] = fnear[f] = fcr[f] = -1; fnd[f] = 99999; fdd[f] = -1; fn0[f] = 1; fque[f] = Math.max(1, M[0]); fstance[f] = 1; fsee[f] = 255; fin[f] = ford[f] = fauto[f] = fvol[f] = fruns[f] = fcalm[f] = fstill[f] = flag[f] = floose[f] = fnar[f] = frev[f] = fwood[f] = fshape[f] = fplan[f] = fquiet[f] = 0;
      E.standing(clamp(at[0], 60, size - 60) * SUB, clamp(at[1], 60, size - 60) * SUB); fx[f] = fpx[f] = E.wx; fy[f] = fpy[f] = E.wy; E.shapeUp(f, 0, 8);
    }
    function topUp(f) {   // refill near a fort: order recruits for the gaps
      const o = fown[f], T = TYPE[ftyp[f]], n = fn0[f] - fN[f]; if (n <= 0) return; let b = -1, bd = 560 * 560; for (let c = 0; c < B; c++) if (bown[c] === o + 1 && done(c) && bkind[c] === T.home) { const d = far(bx[c], by[c], px(fx[f]), px(fy[f])); if (d < bd) { bd = d; b = c; } } if (b < 0) return;
      const c = b * KINDS + T.kind; if (bwant[c] >= 0) bwant[c] = Math.max(bwant[c], n); summon(b, o, brain[o] > 0);
    }

    /* ---------- the trading post ----------
     * What you sell gets cheaper, what you buy gets dearer, a little with every hundred. Goes through a big swap bit by bit, so many small ones are no better.
     * Answers how much comes in, in hundredths. really: do it */
    function swap(o, give, get, n, really) {
      let a = rate[o * 6 + give], b = rate[o * 6 + get], out_ = 0, rest = n * 100; const bit = Math.max(1, sc(100, o)) * 100; while (rest > 0) { const k = Math.min(rest, bit); out_ += Math.floor(k * D.VALUE[give] * a / (D.VALUE[get] * b) * (100 - D.FEE) / 100); rest -= k; a = Math.max(250, a - Math.ceil(a * 3 * k / (bit * 100))); b = Math.min(4000, b + Math.ceil(b * 3 * k / (bit * 100))); }
      if (really) { goods[o * 6 + give] -= n * 100; goods[o * 6 + get] += out_; rate[o * 6 + give] = a; rate[o * 6 + get] = b; } return out_;
    }

    /* ---------- who is out, and who wins ---------- */
    function alive(o) { if (folk[o] > 0) return true; for (let b = 0; b < B; b++) if (bown[b] === o + 1) return true; return false; }
    function clock() {   // warnings, and the score when time is up. Answers 0, or the winning team + 1 (255: a draw)
      const left = limit - M[0]; if (left === 3000 || left === 600) say(EVS.TIME, 0, 0, 0, left / 600); if (left > 0) return 0; const sum = [0, 0, 0, 0, 0, 0, 0, 0]; let best = -1, w = 255; for (let o = 0; o < armies; o++) if (!out[o]) { const s = score(o); sum[team[o]] += s[0] + s[1] + s[2]; } for (let t = 0; t < 8; t++) if (sum[t] > best) { best = sum[t]; w = t + 1; } else if (sum[t] === best && best > 0) w = 255; return w;
    }

    /* ---------- the beginning: a town hall, a house and a few peasants ---------- */
    function begin() {
      for (let o = 0; o < armies; o++) {
        rjob[o] = brain[o] ? -1 : IDLE; rjt[o] = -1; for (let g = base[o]; g < base[o + 1]; g++) { fown[g] = o; fst[g] = 0; fnear[g] = -1; } const bit = 1 << team[o], cx = px(hx[o]), cy = px(hy[o]); light(cx, cy, 13, bit);
        const gift = 100 + D.GIFTS[opt.players[o].gift | 0]; for (let r = 0; r < 6; r++) goods[o * 6 + r] = Math.floor(sc(D.START[r], o) * gift / 100) * 100;
        const u = (cx >> 6) * 64 + 32, v = (cy >> 6) * 64 + 32; raise(o, CENTER, u, v, 0, true); hx[o] = u * SUB; hy[o] = v * SUB; gang(base[o], o, IDLE, -1);
        let at = null; const [mx, my] = E.heart(), f = angle(u - mx, v - my); for (let t = 0; t < 64 && !at; t++) { const a = f + 50 + t * 11 & 255, d = 250 + t * 3; at = fits(HOUSE, Math.floor(u + COS[a] * d / 1024), Math.floor(v + SIN[a] * d / 1024), o); } if (at) raise(o, HOUSE, at[0], at[1], 0, true);
        const n = Math.max(6, Math.floor(caps[o] * D.FOLK / 100)); for (let k = 0; k < n; k++) { const i = pb[o] + k; born(i, o, o * LOTS); stand(i, o, -1, n); x[i] = E.wx; y[i] = E.wy; dir[i] = rnd(256); E.news(i); }
      }
    }
    const api = { GANGS, LOTS, B, q, limit, deps, damt, bown, bkind, bx, by, bnat, bhp, bwork, bdep, bnear, bhit, goods, pop, folk, room, caps, units, bin, bfoe, jobs, wk, ups, upt, rjob, rjt, hungry, expl, lot, pst, fjob, fjt, fque, fits, score, count, shove, toil, build, order, guard, leave, enter, bombard, ruin, take, topUp, know, knt, knows, bwant, free, freed, workable, busy, treeFor, takes, swap, rate, alive, clock, begin, lots, seen, hold, places, done, mineAt, calls, slain, worth, K, doorX, doorY, has, waits, light, spare, blvl, bupt, bmake, bbirth, crop, makes, some, dig, sheaves, get gx() { return gx; }, get gy() { return gy; } };
    return api;
  }
  return { create, GANGS, TROOPS, LOTS, IDLE, BUILD, FARM, MINE, WOOD, INTO, JOB, RAISE, TRAIN, ENTER, UPGRADE, RALLY, LEAVE, DEFEND, ENLARGE, MAKE, LEARN, JOIN, TRADE, KINDS, UPS, PLOTS, GROWN, NEED, PX, PY, pack, EV };
});
