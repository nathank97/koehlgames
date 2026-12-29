/* Frontier Skirmish: the battle itself. No drawing, no sound, no internet in here.
 *
 * Every device runs this same file and must end up with exactly the same battle, so there are strict rules:
 *   - Whole numbers only. Positions are in 1/64ths of a pixel, angles go 0 to 255 (0 = right, 64 = toward the viewer).
 *   - No Math.sin, Math.cos, Math.atan2, Math.random, Date or anything else that can differ between browsers.
 *     Angles come from the tables below and luck comes from one shared random seed.
 *   - Nothing outside step() may change a number in here. Players change things only by sending orders to step().
 *   - hash() boils the whole battle down to one number. Same number on two devices = same battle.
 */
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(); else root.FSSim = make(); })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const VERSION = 's1-1';           // two devices may only play together when this matches. Raise it whenever a rule changes
  const TPS = 10, SUB = 64, CELL = 64 * SUB;   // steps per second, parts of a pixel, size of a land square

  /* ---------- whole-number math ---------- */
  const Q = [0,25,50,75,100,125,150,175,200,224,249,273,297,321,345,369,392,415,438,460,483,505,526,548,569,590,610,630,650,669,688,706,724,742,759,775,792,807,822,837,851,865,878,891,903,915,926,936,946,955,964,972,980,987,993,999,1004,1009,1013,1016,1019,1021,1023,1024,1024];
  const SIN = new Int32Array(256), COS = new Int32Array(256);   // times 1024
  for (let i = 0; i < 64; i++) { SIN[i] = Q[i]; SIN[64 + i] = Q[64 - i]; SIN[128 + i] = -Q[i]; SIN[192 + i] = -Q[64 - i]; }
  for (let i = 0; i < 256; i++) COS[i] = SIN[(i + 64) & 255];
  const AT = [0,1,1,2,3,3,4,4,5,6,6,7,8,8,9,9,10,11,11,12,12,13,13,14,15,15,16,16,17,17,18,18,19,19,20,20,21,21,22,22,23,23,24,24,25,25,25,26,26,27,27,27,28,28,29,29,29,30,30,30,31,31,31,32,32];
  function angle(dx, dy) {
    const ax = dx < 0 ? -dx : dx, ay = dy < 0 ? -dy : dy;
    if (ax === 0 && ay === 0) return 0;
    const a = ax >= ay ? AT[Math.floor(ay * 64 / ax)] : 64 - AT[Math.floor(ax * 64 / ay)];
    return (dx >= 0 ? (dy >= 0 ? a : 256 - a) : (dy >= 0 ? 128 - a : 128 + a)) & 255;
  }
  function isqrt(n) { let r = Math.floor(Math.sqrt(n)); while (r * r > n) r--; while ((r + 1) * (r + 1) <= n) r++; return r; }   // exact on every browser
  const turn = (from, to) => ((to - from + 128) & 255) - 128;   // shortest way round, -128 to 127
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

  /* ---------- the troops ---------- */
  const MUSKET = 0, OFFICER = 1, DRUMMER = 2, FLAG = 3, PIKE = 4, HORSE = 5;
  // hp, walk and run speed (64ths of a pixel per step), hand-to-hand damage, steps between blows, reach, and spacing side to side and front to back in pixels
  const TYPE = [
    { hp: 100, walk: 290, run: 520, dmg: 30, every: 11, reach: 17, gap: 15, deep: 18 },
    { hp: 160, walk: 290, run: 540, dmg: 42, every: 8, reach: 16, gap: 15, deep: 18 },
    { hp: 90, walk: 290, run: 520, dmg: 14, every: 12, reach: 14, gap: 15, deep: 18 },
    { hp: 110, walk: 290, run: 520, dmg: 22, every: 11, reach: 16, gap: 15, deep: 18 },
    { hp: 125, walk: 280, run: 520, dmg: 44, every: 11, reach: 24, gap: 15, deep: 18 },
    { hp: 190, walk: 560, run: 1020, dmg: 58, every: 10, reach: 22, gap: 24, deep: 42 }
  ];
  const RANGE = 300;                                       // musket range in pixels
  const ACC = [[0, 640], [45, 560], [110, 330], [190, 170], [300, 60]];   // distance -> chance out of 1000. Hits harder up close
  const RELOAD = 95, AIM = 11, MAXR = 40;                  // steps to reload, steps to take aim, how far men look for a fight (pixels)
  const LINE = 0, COLUMN = 1, SQUARE = 2;
  const MOVE = 1, ATTACK = 2, CHARGE = 3, SHAPE = 4, HALT = 5;
  const ACT = { STAND: 0, WALK: 1, RUN: 2, AIM: 3, FIRE: 4, LOAD: 5, FIGHT: 6 };
  const EV = { SHOT: 1, DEATH: 2, BLOW: 3, ROUT: 4, VOLLEY: 5 };

  function create(opt) {
    const seed = opt.seed >>> 0 || 1, armies = opt.armies, per = opt.per, refill = !!opt.refill, size = opt.map || 3584;
    const N = armies * per, FSIZE = 40, FP = Math.max(1, Math.floor(per / FSIZE)), F = armies * FP, W = size * SUB, TW = size / 64;
    const I = n => new Int32Array(n);

    /* what every soldier is doing */
    const own = I(N), typ = I(N), frm = I(N), slot = I(N), x = I(N), y = I(N), dir = I(N), hp = I(N), act = I(N), actT = I(N), rel = I(N), foe = I(N), wait = I(N), join = I(N);
    /* what every formation is doing */
    const fown = I(F), ftyp = I(F), fst = I(F), fx = I(F), fy = I(F), fdir = I(F), fshape = I(F), fcols = I(F), ford = I(F), fdx = I(F), fdy = I(F), fdd = I(F), ftgt = I(F), fmor = I(F), fvol = I(F), fvt = I(F),
      fvf = I(F), fstill = I(F), flag = I(F), fnear = I(F), fnd = I(F), fhot = I(F), fdirty = I(F), fload = I(F), fmov = I(F), frun = I(F), fcalm = I(F);
    const kills = I(armies), deaths = I(armies), team = I(armies), hx = I(armies), hy = I(armies), M = I(4);   // M: step number, luck, spare, spare
    const ALL = [M, own, typ, frm, slot, x, y, dir, hp, act, actT, rel, foe, wait, join, fown, ftyp, fst, fx, fy, fdir, fshape, fcols, ford, fdx, fdy, fdd, ftgt, fmor, fvol, fvt, fvf, fstill, flag, fnear, fnd, fhot, fdirty, fload, fmov, frun, fcalm, kills, deaths, team, hx, hy];

    /* worked out fresh every step, so never saved or compared */
    const fN = I(F), fA = I(F + 1), fL = I(N), GC = 48 * SUB, GW = Math.ceil(W / GC), gA = I(GW * GW + 1), gL = I(N), gCell = I(N), used = new Uint8Array(4096);
    const ev = []; let evOn = true, living = 0;

    function rnd(n) { let r = M[1]; r ^= r << 13; r ^= r >>> 17; r ^= r << 5; M[1] = r; return (r >>> 0) % n; }

    /* ---------- the land: heights and woods, grown from the seed ---------- */
    const hgt = I((TW + 1) * (TW + 1)), wood = new Uint8Array(TW * TW);
    (function land() {
      let r = (seed * 7 + 12345) | 0; const lr = n => { r ^= r << 13; r ^= r >>> 17; r ^= r << 5; return (r >>> 0) % n; };
      const field = (n, step) => {   // smooth bumps: random numbers on a coarse grid, filled in between
        const c = Math.floor(n / step) + 3, g = I(c * c); for (let i = 0; i < g.length; i++) g[i] = lr(1024);
        const o = I(n * n), ease = t => Math.floor(t * t * (3 * step - 2 * t) * 1024 / (step * step * step));
        for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
          const a = Math.floor(i / step), b = Math.floor(j / step), u = ease(i % step), v = ease(j % step), p = b * c + a;
          o[j * n + i] = Math.floor((Math.floor((g[p] * (1024 - u) + g[p + 1] * u) / 1024) * (1024 - v) + Math.floor((g[p + c] * (1024 - u) + g[p + c + 1] * u) / 1024) * v) / 1024);
        }
        return o;
      };
      const n = TW + 1, big = field(n, 14), mid = field(n, 6), w1 = field(n, 8), w2 = field(n, 3), c = TW / 2;
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) hgt[j * n + i] = clamp(Math.floor(((big[j * n + i] * 3 + mid[j * n + i]) / 4 - 470) * 150 / 554), 0, 110);
      for (let j = 0; j < TW; j++) for (let i = 0; i < TW; i++) {
        const d2 = (i - c) * (i - c) + (j - c) * (j - c), open = d2 < 50 ? 400 : 0, v = Math.floor((w1[j * n + i] * 2 + w2[j * n + i]) / 3) - open;
        wood[j * TW + i] = v > 680 ? 1 : 0;
      }
    })();
    function heightAt(px, py) {
      const i = clamp(Math.floor(px / CELL), 0, TW - 1), j = clamp(Math.floor(py / CELL), 0, TW - 1), u = clamp(px - i * CELL, 0, CELL), v = clamp(py - j * CELL, 0, CELL), p = j * (TW + 1) + i;
      return Math.floor(((hgt[p] * (CELL - u) + hgt[p + 1] * u) * (CELL - v) + (hgt[p + TW + 1] * (CELL - u) + hgt[p + TW + 2] * u) * v) / (CELL * CELL));
    }
    const woodAt = (px, py) => wood[clamp(Math.floor(py / CELL), 0, TW - 1) * TW + clamp(Math.floor(px / CELL), 0, TW - 1)];

    /* ---------- where each man stands in his formation: forward (sa) and right (sb) of the middle ---------- */
    let sa = 0, sb = 0, sd = 0;   // answers of place()
    function place(f, s, t) {
      const g = TYPE[ftyp[f]].gap * SUB, h = TYPE[ftyp[f]].deep * SUB, c = fcols[f]; sd = fdir[f];
      if (t === OFFICER || t === DRUMMER || t === FLAG) {   // leaders walk in front, and stand behind the men when they fight
        const n = fN[f], ranks = Math.ceil(n / c), out = fshape[f] === SQUARE ? 0 : fmov[f] ? 20 * SUB : -((ranks - 1) * h + 16 * SUB);
        sa = out; sb = t === FLAG ? 0 : t === OFFICER ? g * 2 : -g * 2; return;
      }
      if (fshape[f] === SQUARE) {
        const n = fN[f], side = Math.max(2, Math.ceil(n / 4)), q = s & 3, k = s >> 2, half = (side * g) >> 1, along = k * g - half + (g >> 1);
        if (q === 0) { sa = half; sb = along; } else if (q === 1) { sa = -along; sb = half; sd = (sd + 64) & 255; }
        else if (q === 2) { sa = -half; sb = -along; sd = (sd + 128) & 255; } else { sa = along; sb = -half; sd = (sd + 192) & 255; }
        return;
      }
      const r = Math.floor(s / c), k = s - r * c;
      sa = -r * h; sb = k * g - ((c - 1) * g >> 1);
      if (r & 1) sb += g >> 2;
    }
    function shapeUp(f, sh) { const n = Math.max(fN[f], 8); fshape[f] = sh; fcols[f] = sh === COLUMN ? (ftyp[f] === HORSE ? 3 : 4) : Math.max(4, Math.ceil(n / 2)); fdirty[f] = 1; }

    /* ---------- set up the armies in a ring, facing the middle ---------- */
    (function muster() {
      M[1] = (seed ^ 0x5bd1e995) | 0 || 1;
      const mid = W >> 1, rad = Math.floor(W * (opt.ring || 38) / 100);
      for (let o = 0, i = 0; o < armies; o++) {
        team[o] = opt.teams ? opt.teams[o] : o; const mix = opt.mixes ? opt.mixes[o % opt.mixes.length] : [MUSKET, MUSKET, MUSKET, PIKE, HORSE];   // what each formation of this army is made of
        const a = Math.floor(o * 256 / armies + 32) & 255, face = (a + 128) & 255;
        hx[o] = mid + Math.floor(COS[a] * rad / 1024); hy[o] = mid + Math.floor(SIN[a] * rad / 1024);
        for (let k = 0; k < FP; k++) {
          const f = o * FP + k, row = Math.floor(k / 5), col = k % 5, right = (face + 64) & 255, off = (col - 2) * 230 * SUB, back = row * 130 * SUB, t = mix[k % mix.length];
          fown[f] = o; ftyp[f] = t; fst[f] = 1; fdir[f] = face; fmor[f] = 1000; ftgt[f] = fnear[f] = -1; fnd[f] = 99999; fdd[f] = -1;
          fx[f] = clamp(hx[o] + Math.floor((COS[right] * off - COS[face] * back) / 1024), 40 * SUB, W - 40 * SUB);
          fy[f] = clamp(hy[o] + Math.floor((SIN[right] * off - SIN[face] * back) / 1024), 40 * SUB, W - 40 * SUB);
          const cnt = k === FP - 1 ? per - FSIZE * (FP - 1) : FSIZE; fN[f] = cnt - 3;
          fshape[f] = LINE; fcols[f] = Math.ceil((cnt - 3) / 2);
          for (let s = 0; s < cnt; s++, i++) {
            const lead = s >= cnt - 3 && t !== HORSE; own[i] = o; frm[i] = f; typ[i] = lead ? OFFICER + (s - (cnt - 3)) : t; slot[i] = lead ? 0 : s;
            place(f, slot[i], typ[i]); const C = COS[face], S = SIN[face];
            x[i] = clamp(fx[f] + Math.floor((sa * C - sb * S) / 1024), 0, W - 1); y[i] = clamp(fy[f] + Math.floor((sa * S + sb * C) / 1024), 0, W - 1);
            dir[i] = face; hp[i] = TYPE[typ[i]].hp; foe[i] = -1; rel[i] = t === MUSKET && !lead ? rnd(20) : 0;
          }
        }
      }
    })();

    /* ---------- once a step ---------- */
    function sortMen() {
      fN.fill(0); for (let i = 0; i < N; i++) if (hp[i] > 0) fN[frm[i]]++;
      let a = 0; for (let f = 0; f < F; f++) { fA[f] = a; a += fN[f]; } fA[F] = living = a;
      const at = fA.slice(0, F); for (let i = 0; i < N; i++) if (hp[i] > 0) fL[at[frm[i]]++] = i;
      gA.fill(0); for (let i = 0; i < N; i++) if (hp[i] > 0) { const c = Math.floor(y[i] / GC) * GW + Math.floor(x[i] / GC); gCell[i] = c; gA[c + 1]++; }
      for (let c = 0; c < GW * GW; c++) gA[c + 1] += gA[c];
      for (let i = N - 1; i >= 0; i--) if (hp[i] > 0) gL[--gA[gCell[i] + 1]] = i;   // afterwards gA[c+1] is where square c starts
    }
    function closeRanks(f) {   // men from the back fill the gaps in front
      const a = fA[f], n = fN[f]; let m = 0; for (let k = 0; k < n; k++) { const t = typ[fL[a + k]]; if (t !== OFFICER && t !== DRUMMER && t !== FLAG) m++; }
      if (m > used.length) return; used.fill(0, 0, m);
      for (let k = 0; k < n; k++) { const i = fL[a + k], t = typ[i]; if (t === OFFICER || t === DRUMMER || t === FLAG) continue; if (slot[i] < m && !used[slot[i]]) used[slot[i]] = 1; else slot[i] = -1; }
      let free = 0; for (let k = 0; k < n; k++) { const i = fL[a + k]; if (slot[i] >= 0) continue; while (used[free]) free++; slot[i] = free; used[free] = 1; }
      if (fshape[f] === LINE && m < fcols[f] && m >= 8) fcols[f] = Math.ceil(m / 2);
      fdirty[f] = 0;
    }
    function look(f) {   // the nearest enemy formation. Running ones count as twice as far
      let best = -1, bd = 9e15; const t = team[fown[f]];
      for (let g = 0; g < F; g++) { if (fN[g] === 0 || team[fown[g]] === t) continue; const dx = fx[g] - fx[f], dy = fy[g] - fy[f]; let d = dx * dx + dy * dy; if (fst[g] === 2) d *= 4; if (d < bd) { bd = d; best = g; } }
      fnear[f] = best; fnd[f] = best < 0 ? 99999 : Math.floor(isqrt(bd) / SUB);
    }
    function shaken(f, by) { if (fst[f] !== 1 || fN[f] === 0) return; fmor[f] = Math.max(0, fmor[f] - by); fcalm[f] = 40; if (fmor[f] < 230) rout(f); }
    function rout(f) {
      fst[f] = 2; ford[f] = 0; fvol[f] = 0; ftgt[f] = -1; fcalm[f] = 90; if (evOn) ev.push(EV.ROUT, fx[f], fy[f], fown[f], f);
      const t = team[fown[f]]; for (let g = 0; g < F; g++) if (g !== f && fst[g] === 1 && team[fown[g]] === t) { const dx = fx[g] - fx[f], dy = fy[g] - fy[f]; if (dx * dx + dy * dy < 260 * SUB * 260 * SUB) shaken(g, 90); }
    }
    function hurt(t, dmg, by) {
      if (hp[t] <= 0) return; hp[t] -= dmg; if (hp[t] > 0) return;
      hp[t] = 0; const f = frm[t], o = own[t]; deaths[o]++; kills[own[by]]++; fdirty[f] = 1; wait[t] = 6 + rnd(10);
      if (evOn) ev.push(EV.DEATH, x[t], y[t], o, typ[t] * 256 + dir[t]);
      const from = angle(x[by] - fx[f], y[by] - fy[f]), side = Math.abs(turn(fdir[f], from)) > 64 && fshape[f] !== SQUARE ? 2 : 1, lead = typ[t] === OFFICER ? 120 : typ[t] === FLAG || typ[t] === DRUMMER ? 60 : 0;
      shaken(f, 34 * side + lead);
    }
    function chance(px) { for (let k = 1; k < ACC.length; k++) if (px <= ACC[k][0]) { const a = ACC[k - 1], b = ACC[k]; return a[1] + Math.floor((b[1] - a[1]) * (px - a[0]) / (b[0] - a[0])); } return 0; }
    function shoot(i, g) {
      rel[i] = RELOAD + rnd(30); act[i] = ACT.FIRE; actT[i] = 4;
      if (g < 0 || fN[g] === 0) return;
      let best = -1, bd = 9e15; for (let k = 0; k < 3; k++) { const j = fL[fA[g] + rnd(fN[g])], dx = x[j] - x[i], dy = y[j] - y[i], d = dx * dx + dy * dy; if (hp[j] > 0 && d < bd) { bd = d; best = j; } }
      if (best < 0) return;
      dir[i] = angle(x[best] - x[i], y[best] - y[i]); if (evOn) ev.push(EV.SHOT, x[i], y[i], own[i], dir[i]);
      const px = Math.floor(isqrt(bd) / SUB), up = clamp(heightAt(x[i], y[i]) - heightAt(x[best], y[best]), -60, 60); let p = chance(px); p += Math.floor(p * up / 200); if (woodAt(x[best], y[best])) p >>= 1;
      if (rnd(1000) < p) hurt(best, 70 + rnd(70), i);
    }

    function lead(f) {   // decide what one formation does this step
      const n = fN[f], ty = TYPE[ftyp[f]], S = M[0];
      if (n === 0) { fst[f] = refill ? fst[f] : 0; if (!refill) return; }
      if (fdirty[f] && (S + f) % 8 === 0) closeRanks(f);
      if ((S + f) % 4 === 0) look(f);
      if (fcalm[f] > 0) fcalm[f]--; else if ((S + f) % 5 === 0) {   // calm down: faster with an officer, a drummer and a flag
        let up = 4; const a = fA[f]; for (let k = 0; k < n; k++) { const t = typ[fL[a + k]]; if (t === OFFICER) up += 6; else if (t === DRUMMER || t === FLAG) up += 3; }
        fmor[f] = Math.min(1000, fmor[f] + up);
      }
      fhot[f] = fnd[f] < 230 ? 1 : 0;
      let sp = 0, wantX = 0, wantY = 0, run = 0;
      if (fst[f] === 2) {   // running away: toward home until they calm down
        if (fmor[f] >= 520 && fcalm[f] === 0) { fst[f] = 1; ford[f] = 0; fdirty[f] = 1; fdir[f] = fnear[f] >= 0 ? angle(fx[fnear[f]] - fx[f], fy[fnear[f]] - fy[f]) : fdir[f]; }
        else { wantX = hx[fown[f]]; wantY = hy[fown[f]]; const dx = wantX - fx[f], dy = wantY - fy[f]; if (dx * dx + dy * dy > 90 * SUB * 90 * SUB) { sp = ty.run; run = 1; } }
      } else if (ford[f] === MOVE) { wantX = fdx[f]; wantY = fdy[f]; sp = ty.walk; }
      else if (ford[f] === ATTACK || ford[f] === CHARGE) {
        const g = ftgt[f];
        if (g < 0 || fN[g] === 0) { ford[f] = 0; ftgt[f] = -1; }
        else {
          const dx = fx[g] - fx[f], dy = fy[g] - fy[f], d = Math.floor(isqrt(dx * dx + dy * dy) / SUB), gun = ftyp[f] === MUSKET && ford[f] === ATTACK;
          if (d > (gun ? RANGE * 7 / 10 : 26)) { wantX = fx[g]; wantY = fy[g]; run = !gun && d < 420 ? 1 : 0; sp = run ? ty.run : ty.walk; }
        }
      }
      if (sp > 0) {
        const dx = wantX - fx[f], dy = wantY - fy[f], d = isqrt(dx * dx + dy * dy), a = angle(dx, dy), off = turn(fdir[f], a);
        if (!fmov[f] && Math.abs(off) > 90 && fshape[f] !== SQUARE) {   // about face: the back rank becomes the front
          fdir[f] = (fdir[f] + 128) & 255; const c = fcols[f], full = Math.ceil(n / c) * c; for (let k = 0; k < n; k++) { const i = fL[fA[f] + k]; slot[i] = Math.max(0, full - 1 - slot[i]); } fdirty[f] = 1;
        } else if (fshape[f] !== SQUARE) fdir[f] = (fdir[f] + clamp(off, -4, 4)) & 255;
        if (woodAt(fx[f], fy[f])) sp = Math.floor(sp * 6 / 10);
        const left = Math.abs(turn(fdir[f], a)); if (left > 24 && fshape[f] !== SQUARE) sp >>= 2;   // wheel first, then step off
        if (flag[f] > 46 && fst[f] === 1) sp = 0; else if (flag[f] > 24) sp >>= 1;        // wait for the men to keep up
        if (d <= sp || d < 64) { fx[f] = wantX; fy[f] = wantY; if (ford[f] === MOVE) { ford[f] = 0; if (fdd[f] >= 0) fdir[f] = fdd[f]; } }
        else if (sp > 0) {
          const nx = fx[f] + Math.trunc(dx * sp / d), ny = fy[f] + Math.trunc(dy * sp / d), climb = heightAt(nx, ny) - heightAt(fx[f], fy[f]);
          const k = climb > 1 ? 7 : 10; fx[f] = clamp(fx[f] + Math.trunc(dx * sp * k / (d * 10)), 0, W - 1); fy[f] = clamp(fy[f] + Math.trunc(dy * sp * k / (d * 10)), 0, W - 1);
        }
        if (fst[f] === 1 && sp > 0 && d > 110 * SUB) {   // steer around friends instead of marching through them
          let px = 0, py = 0; const t = team[fown[f]], R = 165 * SUB;
          for (let g = 0; g < F; g++) { if (g === f || fN[g] === 0 || fst[g] !== 1 || team[fown[g]] !== t) continue; const ax = fx[f] - fx[g], ay = fy[f] - fy[g], q = ax * ax + ay * ay; if (q >= R * R) continue; const l = isqrt(q); if (l < 64) { px += f > g ? 1000 : -1000; continue; } px += Math.trunc(ax * 1000 / l); py += Math.trunc(ay * 1000 / l); }
          if (px || py) { fx[f] = clamp(fx[f] + Math.trunc(clamp(px, -1000, 1000) * sp * 7 / 10000), 0, W - 1); fy[f] = clamp(fy[f] + Math.trunc(clamp(py, -1000, 1000) * sp * 7 / 10000), 0, W - 1); }
        }
        fmov[f] = 1; fstill[f] = 0; fvol[f] = 0;
      } else { fmov[f] = 0; if (fstill[f] < 9999) fstill[f]++; }
      frun[f] = run;

      if (ftyp[f] !== MUSKET || fst[f] !== 1 || fmov[f]) return;   // everything below is about firing volleys
      const g = ford[f] === ATTACK && ftgt[f] >= 0 ? ftgt[f] : fnear[f]; if (g < 0 || fN[g] === 0) { fvol[f] = 0; return; }
      if (fvol[f] === 0) {
        const dx = fx[g] - fx[f], dy = fy[g] - fy[f], d = Math.floor(isqrt(dx * dx + dy * dy) / SUB); if (d > RANGE) return;
        const off = turn(fdir[f], angle(dx, dy)); if (fshape[f] !== SQUARE && Math.abs(off) > 10) { fdir[f] = (fdir[f] + clamp(off, -5, 5)) & 255; return; }
        if (fstill[f] > 6 && fload[f] * 10 >= (n - 3) * 6) { fvol[f] = 1; fvt[f] = AIM; fvf[f] = g; }
      } else if (--fvt[f] <= 0) { if (fvol[f] === 1) { fvol[f] = 2; fvt[f] = 6; if (evOn) ev.push(EV.VOLLEY, fx[f], fy[f], fown[f], fload[f]); } else fvol[f] = 0; }
    }

    function fight(i, reach) {   // find somebody to hit, and keep from standing on top of each other
      const cx = Math.floor(x[i] / GC), cy = Math.floor(y[i] / GC), t = team[own[i]], R = reach * SUB; let best = -1, bd = R * R, px = 0, py = 0;
      for (let b = Math.max(0, cy - 1); b <= cy + 1 && b < GW; b++) for (let a = Math.max(0, cx - 1); a <= cx + 1 && a < GW; a++) {
        const c = b * GW + a, e = c + 2 <= GW * GW ? gA[c + 2] : living;
        for (let k = gA[c + 1]; k < e; k++) {
          const j = gL[k]; if (j === i || hp[j] <= 0) continue; const dx = x[j] - x[i], dy = y[j] - y[i], d = dx * dx + dy * dy;
          if (d < 100 * SUB * SUB) { px += dx > 0 || (dx === 0 && j > i) ? -1 : 1; py += dy > 0 || (dy === 0 && j > i) ? -1 : 1; }
          if (d < bd && team[own[j]] !== t) { bd = d; best = j; }
        }
      }
      if (px || py) { x[i] = clamp(x[i] + clamp(px, -2, 2) * 90, 0, W - 1); y[i] = clamp(y[i] + clamp(py, -2, 2) * 90, 0, W - 1); }
      return best;
    }

    function walkTo(i, tx, ty_, sp) {
      const dx = tx - x[i], dy = ty_ - y[i], d2 = dx * dx + dy * dy; if (d2 <= sp * sp) { x[i] = tx; y[i] = ty_; return d2 > 40 * 40 ? 1 : 0; }
      const d = isqrt(d2); x[i] = clamp(x[i] + Math.trunc(dx * sp / d), 0, W - 1); y[i] = clamp(y[i] + Math.trunc(dy * sp / d), 0, W - 1); return 1;
    }

    function men(f) {
      const n = fN[f]; if (n === 0) { flag[f] = 0; fload[f] = 0; return; }
      const a = fA[f], C = COS[fdir[f]], S = SIN[fdir[f]], T = M[0], away = fst[f] === 2, charging = ford[f] === CHARGE, hot = fhot[f]; let late = 0, count = 0, load = 0;
      for (let k = 0; k < n; k++) {
        const i = fL[a + k]; if (hp[i] <= 0) continue;
        const t = typ[i], ty = TYPE[t]; if (wait[i] > 0) wait[i]--; if (actT[i] > 0) actT[i]--;
        if (hot && !away) {   // hand to hand
          let e = foe[i]; if (e >= 0 && (hp[e] <= 0 || team[own[e]] === team[own[i]])) e = foe[i] = -1;
          if ((T + i) % 3 === 0) e = foe[i] = fight(i, charging ? MAXR : ty.reach + 12);
          if (e >= 0) {
            const dx = x[e] - x[i], dy = y[e] - y[i], d2 = dx * dx + dy * dy, r = ty.reach * SUB;
            if (d2 > MAXR * SUB * MAXR * SUB * 2) foe[i] = -1;
            else {
              dir[i] = angle(dx, dy);
              if (d2 > r * r) { walkTo(i, x[e], y[e], ty.run); act[i] = ACT.RUN; }
              else { act[i] = ACT.FIGHT; if (wait[i] <= 0) { wait[i] = ty.every + rnd(4); let dm = Math.floor(ty.dmg * (60 + rnd(80)) / 100); if (t === HORSE && typ[e] === PIKE) dm >>= 1; if (t === PIKE && typ[e] === HORSE) dm *= 2; if (evOn && (i & 3) === 0) ev.push(EV.BLOW, x[i], y[i], own[i], t); hurt(e, dm, i); } }
              count++; continue;
            }
          }
        }
        place(f, slot[i], t); if (away) { sa = sa * 2 + (((i * 37) % 60) - 30) * SUB; sb = sb * 2 + (((i * 53) % 80) - 40) * SUB; }
        const tx = clamp(fx[f] + Math.floor((sa * C - sb * S) / 1024), 0, W - 1), tyy = clamp(fy[f] + Math.floor((sa * S + sb * C) / 1024), 0, W - 1);
        const dx = tx - x[i], dy = tyy - y[i], d2 = dx * dx + dy * dy, near = d2 < 9 * SUB * 9 * SUB;
        if (d2 > 30 * 30) {
          let sp = away || frun[f] ? ty.run : near ? ty.walk : Math.floor(ty.walk * 14 / 10); if (away || frun[f]) { if (!near) sp = Math.floor(sp * 11 / 10); } if (join[i]) sp = ty.run;
          if (woodAt(x[i], y[i])) sp = Math.floor(sp * 7 / 10);
          walkTo(i, tx, tyy, sp); if (d2 > 4 * SUB * 4 * SUB) dir[i] = near && !away ? fdir[f] : angle(dx, dy); else if (fmov[f]) dir[i] = sd;
          act[i] = sp > ty.walk * 13 / 10 ? ACT.RUN : ACT.WALK;
        } else {
          dir[i] = sd; act[i] = fmov[f] ? ACT.WALK : ACT.STAND;
          if (t === MUSKET && !fmov[f]) {
            if (actT[i] > 0) act[i] = ACT.FIRE;
            else if (rel[i] > 0) { rel[i]--; act[i] = ACT.LOAD; }
            else { load++; if (fvol[f] === 1) act[i] = ACT.AIM; else if (fvol[f] === 2) { act[i] = ACT.AIM; if (fvt[f] === 1 + (i * 7) % 6) shoot(i, fvf[f]); } }
          }
        }
        if (join[i]) { if (d2 < 50 * SUB * 50 * SUB) join[i] = 0; } else { late += isqrt(d2); count++; }
      }
      flag[f] = count ? Math.floor(late / (count * SUB)) : 0; fload[f] = load;
    }

    function replace() {   // only in the proof test: fresh men walk in so the field stays full
      for (let i = 0; i < N; i++) if (hp[i] <= 0 && --wait[i] <= 0) {
        const o = own[i], f = frm[i]; hp[i] = TYPE[typ[i]].hp; x[i] = clamp(hx[o] + (rnd(240) - 120) * SUB, 0, W - 1); y[i] = clamp(hy[o] + (rnd(160) - 80) * SUB, 0, W - 1);
        rel[i] = 0; foe[i] = -1; join[i] = 1; act[i] = actT[i] = wait[i] = 0; fdirty[f] = 1; if (typ[i] === MUSKET || typ[i] === PIKE || typ[i] === HORSE) slot[i] = 4000;
        if (fst[f] === 0) fst[f] = 1;
      }
    }

    /* ---------- orders: the only way in. They come from other people's devices, so check everything ---------- */
    const whole = v => typeof v === 'number' && Number.isInteger(v);
    function order(o) {   // [who, what, [formations], ...numbers]
      if (!Array.isArray(o) || !whole(o[0]) || !whole(o[1]) || !Array.isArray(o[2])) return;
      const who = o[0], what = o[1], list = o[2].slice(0, F).filter(f => whole(f) && f >= 0 && f < F && fown[f] === who && fst[f] === 1 && fN[f] > 0), n = list.length; if (!n) return;
      if (what === MOVE) {
        if (!whole(o[3]) || !whole(o[4])) return; const face = whole(o[5]) && o[5] >= 0 ? o[5] & 255 : -1, tx = clamp(o[3], 0, size) * SUB, ty_ = clamp(o[4], 0, size) * SUB;
        let mx = 0, my = 0; for (const f of list) { mx += fx[f]; my += fy[f]; } mx = Math.floor(mx / n); my = Math.floor(my / n);
        for (const f of list) { ford[f] = MOVE; ftgt[f] = -1; fdx[f] = clamp(tx + (n > 1 ? fx[f] - mx : 0), 30 * SUB, W - 30 * SUB); fdy[f] = clamp(ty_ + (n > 1 ? fy[f] - my : 0), 30 * SUB, W - 30 * SUB); fdd[f] = face; }
      } else if (what === ATTACK || what === CHARGE) {
        const g = o[3]; if (!whole(g) || g < 0 || g >= F || fN[g] === 0 || team[fown[g]] === team[who]) return; for (const f of list) { ford[f] = what; ftgt[f] = g; }
      } else if (what === SHAPE) { if (o[3] === LINE || o[3] === COLUMN || o[3] === SQUARE) for (const f of list) shapeUp(f, o[3]); }
      else if (what === HALT) for (const f of list) { ford[f] = 0; ftgt[f] = -1; }
    }

    function step(orders) {
      ev.length = 0; sortMen();
      if (orders) for (const o of orders) order(o);
      M[0]++;
      for (let f = 0; f < F; f++) lead(f);
      for (let f = 0; f < F; f++) men(f);
      if (refill) replace();
    }

    function hash() {
      let h = 0x811c9dc5 | 0; for (const A of ALL) for (let i = 0; i < A.length; i++) { h = Math.imul(h ^ A[i], 0x01000193); h ^= h >>> 15; } return h >>> 0;
    }

    /* the whole battle packed into text, to bring a new or drifted device up to date */
    function save() {
      let len = 0; for (const A of ALL) len += A.length; const b = new Uint8Array(len * 5); let p = 0;
      for (const A of ALL) for (let i = 0; i < A.length; i++) { let v = ((A[i] << 1) ^ (A[i] >> 31)) >>> 0; while (v > 127) { b[p++] = v & 127 | 128; v >>>= 7; } b[p++] = v; }
      let s = ''; for (let i = 0; i < p; i += 8190) s += btoa(String.fromCharCode.apply(null, b.subarray(i, Math.min(p, i + 8190)))); return s;
    }
    function load(s) {
      const raw = atob(s); let p = 0; const got = ALL.map(A => new Int32Array(A.length));
      for (const A of got) for (let i = 0; i < A.length; i++) { let v = 0, sh = 0, c; do { if (p >= raw.length) return false; c = raw.charCodeAt(p++); v |= (c & 127) << sh; sh += 7; } while (c > 127); A[i] = (v >>> 1) ^ -(v & 1); }
      ALL.forEach((A, k) => A.set(got[k])); sortMen(); return true;
    }
    function alive() { let n = 0; for (let i = 0; i < N; i++) if (hp[i] > 0) n++; return n; }
    sortMen();
    return { N, F, FP, W, size, TW, armies, per, seed, step, hash, save, load, alive, heightAt, woodAt, hgt, wood, ev, quiet: v => { evOn = !v; }, get tick() { return M[0]; },
      own, typ, frm, x, y, dir, hp, act, actT, rel, fown, ftyp, fst, fx, fy, fdir, fshape, ford, ftgt, fmor, fnear, fnd, fN, kills, deaths, hx, hy, team };
  }

  return { VERSION, TPS, SUB, create, angle, isqrt, COS, SIN, TYPE, RANGE, ACT, EV, MUSKET, OFFICER, DRUMMER, FLAG, PIKE, HORSE, LINE, COLUMN, SQUARE, MOVE, ATTACK, CHARGE, SHAPE, HALT };
});
