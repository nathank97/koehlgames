/* Frontier Skirmish: the battle itself. No drawing, no sound, no internet in here.
 *
 * Every device runs this same file and must end up with exactly the same battle, so there are strict rules:
 *   - Whole numbers only. Positions are in 1/64ths of a pixel, angles go 0 to 255 (0 = right, 64 = toward the viewer).
 *   - No Math.sin, Math.cos, Math.atan2, Math.random, Date or anything else that can differ between browsers.
 *     Angles come from the tables below and luck comes from one shared random seed.
 *   - Nothing outside step() may change a number in here. Players change things only by sending orders to step().
 *   - hash() boils the whole battle down to one number. Same number on two devices = same battle.
 */
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(require('./data.js'), require('./ai.js'), require('./town.js'), require('./mayor.js')); else root.FSSim = make(root.FSData, root.FSAI, root.FSTown, root.FSMayor); })(typeof self !== 'undefined' ? self : this, function (D, AI, Town, Mayor) {
  'use strict';
  const VERSION = 's3-5';           // two devices may only play together when this matches. Raise it whenever a rule changes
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

  /* ---------- fixed numbers of the rules ---------- */
  const TYPE = D.TYPES, OFFICER = D.OFFICER, DRUMMER = D.DRUMMER, FLAG = D.FLAG;
  const ACC = [[[0, 600], [45, 500], [110, 290], [200, 185], [320, 90], [400, 45], [460, 15]], [[0, 190], [60, 165], [140, 105], [280, 55], [340, 20]]];   // muskets, bows: distance -> chance out of 1000
  const AIM = 11, MAXR = 40;                               // steps to take aim, how far men look for a fight (pixels)
  const LINE = 0, COLUMN = 1, SQUARE = 2;
  const HOLD = 0, DEFEND = 1, CHASE = 2;
  const MOVE = 1, ATTACK = 2, CHARGE = 3, SHAPE = 4, HALT = 5, STANCE = 6, REFILL = 7, BRAIN = 9, PATROL = 10, GUARD = 11, QUIET = 12;
  const ACT = { STAND: 0, WALK: 1, RUN: 2, AIM: 3, FIRE: 4, LOAD: 5, FIGHT: 6 };
  const EV = { SHOT: 1, DEATH: 2, BLOW: 3, ROUT: 4, VOLLEY: 5, CANNON: 6, ARROW: 7, HIT: 8, OUT: 9, RALLY: 10 };
  const HALFW = 58, BANK = 62;                             // half the width of the river, and how far past the water a crossing begins and ends

  const ENTER = Town.ENTER;

  /* opt: { seed, map (size in pixels), land (which kind, see D.LANDS), players: [{ nation, mix, team, men (0 = recommended), brain }], people (fair share each) }
   * For Build-up also mode: 1, len (see D.LENGTHS), rich (see D.RICH), and for a player gift (see D.GIFTS). men is then the most people he can have */
  function create(opt) {
    const seed = opt.seed >>> 0 || 1, armies = opt.players.length, size = opt.map || 3200;
    const build = opt.mode === 1, caps = opt.players.map(p => Math.max(D.LOWEST, p.men || opt.people)), pb = [0]; caps.forEach((c, o) => pb.push(pb[o] + c));   // Build-up: the most people each army can have, and where its places in the lists begin
    const lists = opt.players.map(p => build ? [] : D.army(p.nation, p.mix, opt.people, p.men)), W = size * SUB, TW = size / 64, base = [];
    const heads = ([t, n]) => TYPE[t].cls === 'guns' ? n : n + 3, N = build ? pb[armies] : lists.reduce((n, l) => n + l.reduce((m, x) => m + heads(x), 0), 0);
    base[0] = 0; for (let o = 0; o < armies; o++) base[o + 1] = base[o] + (build ? Town.GANGS + Town.TROOPS : lists[o].length); const F = base[armies];
    const I = n => new Int32Array(n);

    /* what every soldier is doing */
    const own = I(N), typ = I(N), frm = I(N), slot = I(N), x = I(N), y = I(N), dir = I(N), hp = I(N), act = I(N), actT = I(N), rel = I(N), foe = I(N), wait = I(N), join = I(N), inb = I(N);   // inb: inside which building, + 1
    /* what every formation is doing. ftyp is the troop type, fn0 its full size, fpx/fpy/fpd the post it returns to, fsee which teams can see it */
    const fown = I(F), ftyp = I(F), fst = I(F), fx = I(F), fy = I(F), fdir = I(F), fshape = I(F), fcols = I(F), ford = I(F), fdx = I(F), fdy = I(F), fdd = I(F), ftgt = I(F), fmor = I(F), fvol = I(F), fvt = I(F),
      fvf = I(F), fstill = I(F), flag = I(F), fnear = I(F), fnd = I(F), fhot = I(F), fdirty = I(F), fload = I(F), fmov = I(F), frun = I(F), fcalm = I(F),
      fn0 = I(F), floose = I(F), fstance = I(F), fpx = I(F), fpy = I(F), fpd = I(F), fcr = I(F), fnar = I(F), fsee = I(F), frev = I(F), fwood = I(F), fruns = I(F), fauto = I(F), fsteps = I(F), fin = I(F);   // fin: the building they go into or storm, + 1
    /* orders that last. fplan: 1 patrols, 2 guards a formation, 3 guards a building (fplat: which one). fplx, fply: one end of the patrol, or where to stand next to the guarded. fplu, fplv: the other end. fquiet: holds its fire */
    const fplan = I(F), fplat = I(F), fplx = I(F), fply = I(F), fplu = I(F), fplv = I(F), fquiet = I(F);
    /* what every army is doing. brain: 0 a person, 1 to 3 the computer. am1 to am4 are the computer's notes to itself */
    const kills = I(armies), deaths = I(armies), team = I(armies), hx = I(armies), hy = I(armies), ex = I(armies), ey = I(armies), start = I(armies), out = I(armies), brain = I(armies), am1 = I(armies), am2 = I(armies), am3 = I(armies), am4 = I(armies), nation = I(armies), M = I(4);   // M: step number, luck, winning team + 1, step it ended
    const ALL = [M, own, typ, frm, slot, x, y, dir, hp, act, actT, rel, foe, wait, join, fown, ftyp, fst, fx, fy, fdir, fshape, fcols, ford, fdx, fdy, fdd, ftgt, fmor, fvol, fvt, fvf, fstill, flag, fnear, fnd, fhot, fdirty, fload, fmov, frun, fcalm,
      fn0, floose, fstance, fpx, fpy, fpd, fcr, fnar, fsee, frev, fwood, fruns, fauto, fsteps, fplan, fplat, fplx, fply, fplu, fplv, fquiet, fin, inb, kills, deaths, team, hx, hy, ex, ey, start, out, brain, am1, am2, am3, am4, nation];

    /* worked out fresh every step, so never saved or compared */
    const fN = I(F), fO = I(F), fA = I(F + 1), fL = I(N), GC = 48 * SUB, GW = Math.ceil(W / GC), gA = I(GW * GW + 1), gL = I(N), gCell = I(N), used = new Uint8Array(4096), left = I(armies);
    const ev = []; let evOn = true, living = 0, onGrid = 0, town = null;   // fO: how many of a formation are outside

    function rnd(n) { let r = M[1]; r ^= r << 13; r ^= r >>> 17; r ^= r << 5; M[1] = r; return (r >>> 0) % n; }

    /* ---------- the land: heights, woods and perhaps a river, grown from the seed ---------- */
    const hgt = I((TW + 1) * (TW + 1)), wood = new Uint8Array(TW * TW), RN = size / 32, riv = I(RN + 2), cross = [], peaks = [], LAND = opt.land | 0, sea = I(RN + 2);   // riv: middle of the river for every 32 pixels along it. peaks: mountains nobody can climb [x, y, radius]. sea: how far the water reaches in from its edge
    let wx = 0, wy = 0;   // answers from the questions about the way
    let coast = 0, seaTall = 0, seaFar = 0, shore = 0;   // is there a sea, is it on the left or right (1) or at the top or bottom (0), is that the far edge, and how far in on average
    let wet = 0, tall = 0;   // is there a river, and does it run up and down (1) or side to side (0)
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
      const n = TW + 1, big = field(n, 14), mid = field(n, 6), w1 = field(n, 8), w2 = field(n, 3), c = TW / 2, bends = field(RN + 2, 26), at = lr(1024);
      for (let k = 0; k < 6; k++) lr(9);
      wet = opt.river === undefined ? (lr(100) < 55 && LAND === 0 ? 1 : 0) : opt.river; tall = lr(2);
      const mean = Math.floor(size / 2) + Math.floor((at - 512) * size / 5000);
      for (let v = 0; v < RN + 2; v++) { const u = mean + Math.floor((bends[v] - 512) * size / 5200); riv[v] = v ? clamp(u, riv[v - 1] - 24, riv[v - 1] + 24) : u; }   // never so steep that an army cannot step off a bridge
      if (wet) { const k = size > 6000 ? 6 : size > 5000 ? 5 : size > 3300 ? 4 : 3, gap = Math.floor(size / k); for (let i = 0; i < k; i++) { const v = Math.floor(gap * i + gap / 2 + (lr(1024) - 512) * gap / 3000), bridge = (i + tall) % 2; const w = Math.floor(v / 32), t = v - w * 32; cross.push({ v, u: Math.floor((riv[w] * (32 - t) + riv[w + 1] * t) / 32), bridge, half: bridge ? 46 : 105 }); } }
      if (LAND === 3) {   // the sea: one edge of the field, with bays and headlands
        coast = 1; seaTall = lr(2); seaFar = lr(2); shore = Math.floor(size * (21 + lr(5)) / 100); const bays = field(RN + 2, 22);
        for (let v = 0; v < RN + 2; v++) sea[v] = clamp(shore + Math.floor((bays[v] - 512) * size / 5600), Math.floor(size * 9 / 100), Math.floor(size * 34 / 100));
      }
      if (LAND === 2) {   // mountains, with passes between them wide enough for an army
        const want = Math.floor(size / 64 * size / 64 / 480), spots = opt.players.map((p, o) => camp(o));
        for (let t = 0; t < want * 60 && peaks.length < want; t++) {
          const r = 170 + lr(peaks.length < want / 2 ? 250 : 110), px = r + 230 + lr(Math.max(1, size - 2 * r - 460)), py = r + 230 + lr(Math.max(1, size - 2 * r - 460)), clear = (a, b, m) => (a - px) * (a - px) + (b - py) * (b - py) > m * m;
          if (peaks.every(q => clear(q[0], q[1], q[2] + r + 290)) && spots.every(q => clear(q[0], q[1], r + 430))) peaks.push([px, py, r]);
        }
      }
      const crag = peaks.length ? field(n, 2) : null, rise = [[470, 150, 110], [470, 40, 30], [380, 210, 150], [470, 150, 110]][LAND];
      const off = (px, py) => wet ? Math.abs((tall ? px : py) - riv[clamp(Math.floor((tall ? py : px) / 32), 0, RN)]) : 9999;
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { let h = clamp(Math.floor(((big[j * n + i] * 3 + mid[j * n + i]) / 4 - rise[0]) * rise[1] / 554), 0, rise[2]); const q = Math.min(off(i * 64, j * 64), coast ? 90 - deep(i * CELL, j * CELL) : 9999); h = q < 130 ? 0 : q < 400 ? Math.floor(h * (q - 130) / 270) : h;
        for (const [a, b, r] of peaks) { const m = Math.floor(r * 135 / 100), d = isqrt((i * 64 - a) * (i * 64 - a) + (j * 64 - b) * (j * 64 - b)); if (d >= m) continue; const t = Math.floor((m - d) * 1024 / m), up = Math.floor(Math.floor(t * t / 1024) * (2048 - t) / 1024), tip = Math.floor(r * 72 / 100) + 12; h = Math.max(0, h + Math.floor(tip * up / 1024) + (d < r ? Math.floor(Math.floor((crag[j * n + i] - 512) * tip / 1024) * up / 2400) : 0)); }
        hgt[j * n + i] = h; }
      for (let j = 0; j < TW; j++) for (let i = 0; i < TW; i++) {
        const d2 = (i - c) * (i - c) + (j - c) * (j - c), open = d2 < 12 ? 250 : 0, home = build ? 410 : 300, v = Math.floor((w1[j * n + i] * 2 + w2[j * n + i]) / 3) - open; let near = off(i * 64 + 32, j * 64 + 32) < 110 || coast && deep(i * CELL + CELL / 2, j * CELL + CELL / 2) > -90, skirt = 0;
          for (const [a, b, r] of peaks) { const d2 = (i * 64 + 32 - a) * (i * 64 + 32 - a) + (j * 64 + 32 - b) * (j * 64 + 32 - b); if (d2 < (r + 50) * (r + 50)) near = true; else if (d2 < (r + 330) * (r + 330)) skirt = 55; }
        for (const k of cross) { const a = (tall ? j : i) * 64 + 32 - k.v, b = (tall ? i : j) * 64 + 32 - k.u; if (a * a + b * b < 230 * 230) near = true; }
        for (let o = 0; o < armies; o++) { const [sx, sy] = camp(o), a = i * 64 + 32 - sx, b = j * 64 + 32 - sy; if (a * a + b * b < home * home) near = true; }
        wood[j * TW + i] = v + skirt > (LAND === 1 ? 790 : 660) && !near ? 1 : 0;
      }
    })();
    function heart() { const m = Math.floor(size / 2); if (!coast) return [m, m]; const u = seaFar ? Math.floor((size - shore) / 2) : Math.floor((size + shore) / 2); return seaTall ? [u, m] : [m, u]; }   // the middle of the dry land
    function camp(o) {   // where an army starts, in pixels: a ring around the middle, with teammates side by side
      const order = opt.players.map((p, i) => i).sort((a, b) => opt.players[a].team - opt.players[b].team || a - b), k = order.indexOf(o), a = Math.floor(k * 256 / armies + (armies === 2 ? 128 : 224) + (coast && seaTall ? 64 : 0)) & 255, rad = Math.floor(size * (armies < 3 ? 36 : 37) / 100), [mx, my] = heart(), in_ = Math.floor(rad * (size - shore) / size);
      let px = Math.floor(mx + COS[a] * (coast && seaTall ? in_ : rad) / 1024), py = Math.floor(my + SIN[a] * (coast && !seaTall ? in_ : rad) / 1024);
      if (coast) { keep(px * SUB, py * SUB, 330); px = Math.floor(wx / SUB); py = Math.floor(wy / SUB); }
      if (wet) { const m = riv[clamp(Math.floor((tall ? py : px) / 32), 0, RN)], q = (tall ? px : py) - m; if (Math.abs(q) < 330) { const to = clamp(m + (q < 0 ? -330 : 330), 260, size - 260); if (tall) px = to; else py = to; } }
      return [px, py];
    }
    function heightAt(px, py) {
      const i = clamp(Math.floor(px / CELL), 0, TW - 1), j = clamp(Math.floor(py / CELL), 0, TW - 1), u = clamp(px - i * CELL, 0, CELL), v = clamp(py - j * CELL, 0, CELL), p = j * (TW + 1) + i;
      return Math.floor(((hgt[p] * (CELL - u) + hgt[p + 1] * u) * (CELL - v) + (hgt[p + TW + 1] * (CELL - u) + hgt[p + TW + 2] * u) * v) / (CELL * CELL));
    }
    const woodAt = (px, py) => wood[clamp(Math.floor(py / CELL), 0, TW - 1) * TW + clamp(Math.floor(px / CELL), 0, TW - 1)];

    /* the river. How far from its middle a spot is (minus on one bank, plus on the other), and what is there: 0 land, 1 water, 2 ford, 3 bridge */
    function side(px, py) { const u = tall ? px : py, v = Math.floor((tall ? py : px) / SUB), k = clamp(Math.floor(v / 32), 0, RN), t = clamp(v - k * 32, 0, 32); return Math.floor(u / SUB) - Math.floor((riv[k] * (32 - t) + riv[k + 1] * t) / 32); }
    function water(px, py) {
      if (coast) return deep(px, py) > 0 ? 1 : 0; if (!wet) return 0; const s = side(px, py); if (s > HALFW || s < -HALFW) return 0;
      const v = Math.floor((tall ? py : px) / SUB); for (let k = 0; k < cross.length; k++) { const d = v - cross[k].v; if (d <= cross[k].half && d >= -cross[k].half) return cross[k].bridge ? 3 : 2; } return 1;
    }
    /* the sea and the mountains. deep: how far out in the water a spot is (0 or less: on land). keep: the nearest spot at least m pixels clear of
     * both, in wx, wy. around: is a mountain in the way? Then wx, wy is where to go first to get past it */
    function deep(px, py) { const b = Math.floor((seaTall ? py : px) / SUB), k = clamp(Math.floor(b / 32), 0, RN), t = clamp(b - k * 32, 0, 32), u = Math.floor((seaTall ? px : py) / SUB); return Math.floor((sea[k] * (32 - t) + sea[k + 1] * t) / 32) - (seaFar ? size - u : u); }
    function rock(px, py, m) { for (let k = 0; k < peaks.length; k++) { const q = peaks[k], a = px - q[0] * SUB, b = py - q[1] * SUB, R = (q[2] + m) * SUB; if (a < R && a > -R && b < R && b > -R && a * a + b * b < R * R) return k; } return -1; }
    function keep(px, py, m) {
      wx = px; wy = py; if (coast) { const d = deep(px, py) + m; if (d > 0) { const by = (seaFar ? -d : d) * SUB; if (seaTall) wx = clamp(px + by, 0, W - 1); else wy = clamp(py + by, 0, W - 1); } return; }
      const k = rock(px, py, m); if (k < 0) return; const q = peaks[k], a = px - q[0] * SUB, b = py - q[1] * SUB, R = (q[2] + m) * SUB, d = isqrt(a * a + b * b); if (d < 64) { wx = q[0] * SUB + R; return; } wx = q[0] * SUB + Math.trunc(a * R / d); wy = q[1] * SUB + Math.trunc(b * R / d);
    }
    function around(px, py, tx, ty, pad) {
      wx = tx; wy = ty; const a = Math.floor((tx - px) / 16), b = Math.floor((ty - py) / 16), len = isqrt(a * a + b * b); if (len < 8) return false; let best = -1, bd = 9e15, turnTo = 1;   // sixteenths keep the products small enough to be exact
      for (let k = 0; k < peaks.length; k++) { const q = peaks[k], c = Math.floor((q[0] * SUB - px) / 16), d = Math.floor((q[1] * SUB - py) / 16), along = Math.floor((c * a + d * b) / len); if (along <= 0 || along >= len || along >= bd) continue; const off = Math.floor((a * d - b * c) / len), R = (q[2] + pad) * SUB / 16; if (off < R && off > -R) { bd = along; best = k; turnTo = off > 0 || (off === 0 && k & 1) ? 1 : -1; } }
      if (best < 0) return false; const q = peaks[best], R = (q[2] + pad + 24) * SUB; wx = clamp(q[0] * SUB + Math.trunc(b * R / len) * turnTo, 0, W - 1); wy = clamp(q[1] * SUB - Math.trunc(a * R / len) * turnTo, 0, W - 1); return true;
    }
    const hard = () => coast || peaks.length > 0, shut = (px, py) => water(px, py) === 1 || rock(px, py, 0) >= 0;
    /* the way from here to there. Straight, unless the river is in between: then by way of a crossing. Answers in wx, wy */

    function nearest(px, py, tx, ty) { const at = q => Math.floor((tall ? q[1] : q[0]) / SUB), a = at([px, py]), b = at([tx, ty]); let best = 0, bd = 9e9; for (let k = 0; k < cross.length; k++) { const d = Math.abs(cross[k].v - a) + Math.abs(cross[k].v - b); if (d < bd) { bd = d; best = k; } } return best; }
    function way(px, py, tx, ty, k, spread) {
      wx = tx; wy = ty; if (!wet) return false; const s = side(px, py), e = side(tx, ty), inside = s < HALFW + 8 && s > -HALFW - 8; if ((s < 0) === (e < 0) && !inside) return false;
      const c = cross[k < 0 ? nearest(px, py, tx, ty) : k], v = Math.floor((tall ? py : px) / SUB), lane = clamp(spread, -c.half + 14, c.half - 14), near = Math.abs(v - c.v) <= c.half - 4 && Math.abs(Math.floor((tall ? px : py) / SUB) - c.u) < HALFW + BANK + 26, to = e < 0 ? -1 : 1;
      const u = c.u + (near ? to : s < 0 ? -1 : 1) * (HALFW + BANK), q = c.v + lane; if (tall) { wx = u * SUB; wy = q * SUB; } else { wx = q * SUB; wy = u * SUB; } return true;
    }
    function dry(px, py, own, more) {   // the nearest spot to stand that is not in or right beside the river. own: on that side of it (less or more than 0), more: so much further back
      if (hard()) { keep(px, py, 46); return; } wx = px; wy = py; if (!wet) return; const s = side(px, py), m = HALFW + 46 + (more | 0); if (own ? own < 0 ? s < -m : s > m : s > m || s < -m) return; const by = ((own || s) < 0 ? -m - s : m - s) * SUB; if (tall) wx = clamp(px + by, 0, W - 1); else wy = clamp(py + by, 0, W - 1);
    }

    /* ---------- where each man stands in his formation: forward (sa) and right (sb) of the middle ---------- */
    let sa = 0, sb = 0, sd = 0;   // answers of place()
    const ranksFor = n => n > 90 ? 4 : n > 44 ? 3 : 2;
    function place(f, s, role) {
      const T = TYPE[ftyp[f]], g = T.gap * SUB, h = T.deep * SUB, thin = fnar[f], c = thin ? Math.min(fcols[f], T.cls === 'foot' ? 5 : T.cls === 'horse' ? 3 : 1) : fcols[f]; sd = fdir[f];
      if (role) {   // leaders walk in front, and stand behind the men when they fight
        const n = fN[f], ranks = Math.ceil(n / c), o = fshape[f] === SQUARE && !thin ? 0 : fmov[f] ? 20 * SUB : -((ranks - 1) * h + 17 * SUB);
        sa = o; sb = role === FLAG ? 0 : (role === OFFICER ? g * 2 : -g * 2); if (thin) sb = Math.floor(sb * 2 / 3); return;
      }
      if (fshape[f] === SQUARE && !thin) {
        const n = fN[f], sideN = Math.max(2, Math.ceil(n / 4)), q = s & 3, k = s >> 2, half = (sideN * g) >> 1, along = k * g - half + (g >> 1);
        if (q === 0) { sa = half; sb = along; } else if (q === 1) { sa = -along; sb = half; sd = (sd + 64) & 255; }
        else if (q === 2) { sa = -half; sb = -along; sd = (sd + 128) & 255; } else { sa = along; sb = -half; sd = (sd + 192) & 255; }
        return;
      }
      const r = Math.floor(s / c), k = s - r * c;
      sa = -r * h; sb = k * g - ((c - 1) * g >> 1);
      if (floose[f]) { sa += ((s * 37) % 40 - 20) * SUB; sb = Math.floor(sb * 13 / 10) + ((s * 53) % 30 - 15) * SUB; } else if (r & 1) sb += g >> 2;
    }
    function shapeUp(f, sh, full) {
      const n = Math.max(full || fN[f], 6), cls = TYPE[ftyp[f]].cls; if (cls === 'guns') sh = LINE; if (cls === 'horse' && sh === SQUARE) sh = LINE;
      fshape[f] = sh; fcols[f] = cls === 'guns' ? Math.max(1, fN[f]) : sh === COLUMN ? (cls === 'horse' ? 3 : 4) : Math.max(4, Math.ceil(n / ranksFor(n))); fdirty[f] = 1;
    }

    /* ---------- set up the armies, facing the middle ---------- */
    (function muster() {
      if (build) { M[1] = (seed ^ 0x5bd1e995) | 0 || 1; for (let o = 0; o < armies; o++) { const P = opt.players[o], [cx, cy] = camp(o); nation[o] = P.nation; team[o] = P.team; brain[o] = P.brain | 0; am1[o] = -1; am4[o] = 5 + o * 3; hx[o] = cx * SUB; hy[o] = cy * SUB; ex[o] = cx * 2 < size ? 0 : W - 1; ey[o] = hy[o]; keep(ex[o], ey[o], 60); ex[o] = wx; ey[o] = wy; start[o] = caps[o]; for (let i = pb[o]; i < pb[o + 1]; i++) { own[i] = o; frm[i] = base[o]; typ[i] = D.NATIONS[P.nation].folk; foe[i] = -1; } } return; }
      M[1] = (seed ^ 0x5bd1e995) | 0 || 1; const mid = size / 2, [hx_, hy_] = heart(), room = armies < 3 ? Math.floor(size * 62 / 100) : Math.floor(size * 74 / 100 * SIN[Math.floor(128 / armies)] / 1024 * 92 / 100);   // how wide an army may stand
      for (let o = 0, i = 0; o < armies; o++) {
        const P = opt.players[o], list = lists[o], nat = D.NATIONS[P.nation]; nation[o] = P.nation; team[o] = P.team; brain[o] = P.brain | 0; am1[o] = -1; am4[o] = o * 3;
        const [cx, cy] = camp(o), face = angle(hx_ - cx, hy_ - cy), right = (face + 64) & 255; hx[o] = cx * SUB; hy[o] = cy * SUB;
        { const m = Math.max(1, Math.max(Math.abs(cx - mid), Math.abs(cy - mid))); ex[o] = clamp(Math.floor(mid + (cx - mid) * mid / m), 0, size - 1) * SUB; ey[o] = clamp(Math.floor(mid + (cy - mid) * mid / m), 0, size - 1) * SUB; if (coast && deep(ex[o], ey[o]) > -60) { if (seaTall) ey[o] = cy < mid ? 0 : W - 1; else ex[o] = cx < mid ? 0 : W - 1; keep(ex[o], ey[o], 60); ex[o] = wx; ey[o] = wy; } }   // the way off the field
        const rows = [[], [], []]; list.forEach((x, k) => { const c = TYPE[x[0]].cls; rows[c === 'guns' ? 1 : c === 'horse' ? 2 : 0].push(k); });   // foot in front, guns behind, horses at the back
        const width = k => { const n = list[k][1], T = TYPE[list[k][0]]; return (T.cls === 'guns' ? n : Math.ceil(n / ranksFor(n))) * T.gap + 46; };
        const spot = [], lines = []; for (const row of rows) { let part = [], all = 0; for (const k of row) { const w = width(k); if (part.length && (all + w > room || part.length > 4)) { lines.push([part, all]); part = []; all = 0; } part.push(k); all += w; } if (part.length) lines.push([part, all]); }
        let back = -Math.floor(Math.max(0, (lines.length - 3) * 115) / 2); for (const [part, all] of lines) { let at = -all / 2; for (const k of part) { const w = width(k); spot[k] = [Math.floor(at + w / 2), back]; at += w; } back += 115; }
        for (let k = 0; k < list.length; k++) {
          const f = base[o] + k, [t, cnt] = list[k], T = TYPE[t], guns = T.cls === 'guns';
          fown[f] = o; ftyp[f] = t; fst[f] = 1; fdir[f] = fpd[f] = face; fmor[f] = 1000; ftgt[f] = fnear[f] = fcr[f] = -1; fnd[f] = 99999; fdd[f] = -1; fn0[f] = heads(list[k]); fstance[f] = DEFEND; fsee[f] = 255;
          fx[f] = clamp(hx[o] + Math.floor((COS[right] * spot[k][0] - COS[face] * spot[k][1]) * SUB / 1024), 40 * SUB, W - 40 * SUB); fy[f] = clamp(hy[o] + Math.floor((SIN[right] * spot[k][0] - SIN[face] * spot[k][1]) * SUB / 1024), 40 * SUB, W - 40 * SUB); if (hard()) { keep(fx[f], fy[f], coast ? 190 : 120); fx[f] = wx; fy[f] = wy; }
          dry(fx[f], fy[f]); fx[f] = fpx[f] = wx; fy[f] = fpy[f] = wy; fN[f] = cnt; fcols[f] = guns ? cnt : Math.max(4, Math.ceil(cnt / ranksFor(cnt)));
          for (let s = 0; s < fn0[f]; s++, i++) {
            const lead = s >= cnt ? s - cnt : -1; own[i] = o; frm[i] = f; typ[i] = lead >= 0 ? nat.leaders[lead] : t; slot[i] = lead >= 0 ? 0 : s;
            place(f, slot[i], TYPE[typ[i]].role); const C = COS[face], S = SIN[face];
            x[i] = clamp(fx[f] + Math.floor((sa * C - sb * S) / 1024), 0, W - 1); y[i] = clamp(fy[f] + Math.floor((sa * S + sb * C) / 1024), 0, W - 1); if (hard()) { keep(x[i], y[i], 8); x[i] = wx; y[i] = wy; }
            dir[i] = face; hp[i] = TYPE[typ[i]].hp; foe[i] = -1; rel[i] = T.shot && lead < 0 ? rnd(12) : 0; start[o]++;
          }
        }
      }
    })();

    /* ---------- once a step ---------- */
    function sortMen() {
      fN.fill(0); fO.fill(0); left.fill(0); for (let i = 0; i < N; i++) if (hp[i] > 0) { fN[frm[i]]++; if (!inb[i]) fO[frm[i]]++; left[own[i]]++; }
      let a = 0; for (let f = 0; f < F; f++) { fA[f] = a; a += fN[f]; } fA[F] = living = a;
      const at = fA.slice(0, F); for (let i = 0; i < N; i++) if (hp[i] > 0) fL[at[frm[i]]++] = i;
      gA.fill(0); onGrid = 0; for (let i = 0; i < N; i++) if (hp[i] > 0 && !inb[i]) { onGrid++; const c = Math.floor(y[i] / GC) * GW + Math.floor(x[i] / GC); gCell[i] = c; gA[c + 1]++; }
      for (let c = 0; c < GW * GW; c++) gA[c + 1] += gA[c];
      for (let i = N - 1; i >= 0; i--) if (hp[i] > 0 && !inb[i]) gL[--gA[gCell[i] + 1]] = i;   // afterwards gA[c+1] is where square c starts
      if (town) town.count();
    }
    function closeRanks(f) {   // men from the back fill the gaps in front
      const a = fA[f], n = fN[f]; let m = 0; for (let k = 0; k < n; k++) if (!TYPE[typ[fL[a + k]]].role) m++;
      if (m > used.length) return; used.fill(0, 0, m);
      for (let k = 0; k < n; k++) { const i = fL[a + k]; if (TYPE[typ[i]].role) continue; if (slot[i] >= 0 && slot[i] < m && !used[slot[i]]) used[slot[i]] = 1; else slot[i] = -1; }
      let free = 0; for (let k = 0; k < n; k++) { const i = fL[a + k]; if (slot[i] >= 0) continue; while (used[free]) free++; slot[i] = free; used[free] = 1; }
      if (TYPE[ftyp[f]].cls === 'guns') fcols[f] = Math.max(1, m); else if (fshape[f] === LINE && m < fcols[f] && m >= 8 ) fcols[f] = Math.ceil(m / 2);
      fdirty[f] = 0;
    }
    function away2(f, g) { const dx = fx[g] - fx[f], dy = fy[g] - fy[f]; return dx * dx + dy * dy; }
    function sees(f) {   // men in woods stay unseen until an enemy comes close or they give themselves away. Nobody sees into unexplored land
      hides(f); if (town) fsee[f] = fsee[f] & town.seen(f) | 1 << team[fown[f]];
    }
    function hides(f) {
      if (frev[f] > 0 || fwood[f] * 2 < fN[f]) { fsee[f] = 255; return; }
      const t = team[fown[f]], R = TYPE[ftyp[f]].spot * SUB; let m = 1 << t; for (let g = 0; g < F; g++) if (fN[g] > 0 && team[fown[g]] !== t && away2(f, g) < R * R) m |= 1 << team[fown[g]]; fsee[f] = m;
    }
    function look(f) {   // the nearest enemy formation in sight. Running ones count as twice as far
      let best = -1, bd = 9e15; const t = team[fown[f]], bit = 1 << t, blade = !TYPE[ftyp[f]].shot;
      for (let g = 0; g < F; g++) { if (fN[g] === 0 || team[fown[g]] === t || !(fsee[g] & bit) || !fO[g] && blade) continue; let d = away2(f, g); if (fst[g] === 2) d *= 4; else if (town && (!fO[g] || TYPE[ftyp[g]].cls === 'folk')) d *= 3; if (d < bd) { bd = d; best = g; } }
      fnear[f] = best; fnd[f] = best < 0 ? 99999 : Math.floor(isqrt(bd) / SUB);
    }
    function shaken(f, by) { if (fst[f] !== 1 || fN[f] === 0 || town && TYPE[ftyp[f]].cls === 'folk') return; fmor[f] = Math.max(0, fmor[f] - Math.floor(by * TYPE[ftyp[f]].nerve / 100)); fcalm[f] = 40; if (fmor[f] < 230) rout(f); }
    function rout(f) {
      fst[f] = 2; ford[f] = fin[f] = fplan[f] = 0; fvol[f] = 0; fauto[f] = 0; ftgt[f] = -1; fcalm[f] = 50; fruns[f]++; if (evOn) ev.push(EV.ROUT, fx[f], fy[f], fown[f], f);
      const t = team[fown[f]]; for (let g = 0; g < F; g++) if (g !== f && fst[g] === 1 && team[fown[g]] === t && away2(f, g) < 260 * SUB * 260 * SUB) shaken(g, 80);
    }
    const SOFT = build ? 88 : [100, 100, 65, 74, 80, 84, 87, 90, 90][armies];   // the fewer the armies, the bigger they are and the faster they meet, so blows count for a little less and a battle lasts 5 to 10 minutes
    /* shot: armor helps. how, for the eyes only: 0 blade, 1 shot, 2 cannon */
    function hurt(t, dmg, by, shot, how) {
      dmg = Math.floor(dmg * SOFT / 100); if (town) { dmg = Math.floor(dmg * (100 + 10 * town.ups[own[by] * Town.UPS]) / 100); if (inb[t]) town.bhit[inb[t] - 1] = 60; }
      if (hp[t] <= 0) return; if (shot) dmg = Math.floor(dmg * (100 - TYPE[typ[t]].armor) / 100); hp[t] -= dmg; if (hp[t] > 0) return;
      hp[t] = 0; const f = frm[t], o = own[t], r = TYPE[typ[t]].role; deaths[o]++; kills[own[by]]++; fdirty[f] = 1; if (town) { town.slain[own[by]] += town.worth(t); if (inb[t]) return; }
      if (evOn) ev.push(EV.DEATH, x[t], y[t], o + 8 * angle(x[t] - x[by], y[t] - y[by]), (typ[t] * 4 + (how | 0)) * 256 + dir[t]);
      const from = angle(x[by] - fx[f], y[by] - fy[f]), flank = Math.abs(turn(fdir[f], from)) > 64 && (fshape[f] !== SQUARE || fnar[f]);
      shaken(f, Math.floor(1450 / Math.max(6, fn0[f])) * (flank ? 17 : 10) / 10 + (r === OFFICER ? 110 : r ? 55 : 0) | 0);
    }
    function chance(px, k) { const A = ACC[k]; for (let q = 1; q < A.length; q++) if (px <= A[q][0]) { const a = A[q - 1], b = A[q]; return a[1] + Math.floor((b[1] - a[1]) * (px - a[0]) / (b[0] - a[0])); } return 0; }
    function shoot(i, g, out_) {   // out_: the window he fires from
      const T = TYPE[typ[i]]; rel[i] = T.reload + rnd(Math.floor(T.reload / 3)); act[i] = ACT.FIRE; actT[i] = T.shot === 3 ? 7 : 4;
      if (g < 0 || fN[g] === 0) return; frev[frm[i]] = 40;
      let best = -1, bd = 9e15; for (let k = 0; k < 3; k++) { const j = fL[fA[g] + rnd(fN[g])], dx = x[j] - x[i], dy = y[j] - y[i], d = dx * dx + dy * dy; if (hp[j] > 0 && d < bd && !(out_ && inb[j])) { bd = d; best = j; } }
      if (best < 0) return;
      const px = Math.floor(isqrt(bd) / SUB); dir[i] = angle(x[best] - x[i], y[best] - y[i]);
      if (T.shot === 3) { cannon(i, g, best, px); return; }
      if (evOn) ev.push(T.shot === 2 ? EV.ARROW : EV.SHOT, out_ ? out_[0] : x[i], out_ ? out_[1] : y[i], own[i], dir[i] + 256 * Math.min(px, 1023));
      const up = clamp(heightAt(x[i], y[i]) - heightAt(x[best], y[best]), -60, 60); let p = Math.floor(chance(px, T.shot - 1) * T.acc / 100); p += Math.floor(p * up / 200); if (inb[best]) p >>= 3; else if (woodAt(x[best], y[best])) p >>= 1;
      if (floose[frm[i]]) p = Math.floor(p * 8 / 10); if (rnd(1000) < p) hurt(best, T.shot === 2 ? 48 + rnd(50) : 105 + rnd(90), i, 1, 1);
    }
    function cannon(i, g, j, px) {   // up close a spray of small shot, farther off a ball that skips through the ranks
      const T = TYPE[typ[i]]; let hits = 0; if (evOn) ev.push(EV.CANNON, x[i], y[i], own[i], dir[i] + 256 * Math.min(px, 4095)); if (town) town.light(Math.floor(x[i] / SUB), Math.floor(y[i] / SUB), 3, 1 << team[own[j]]);   // the smoke gives the gun away
      if (px < 190) { for (let k = 0; k < 10; k++) { const m = fL[fA[g] + rnd(fN[g])]; if (hp[m] > 0 && rnd(100) < 46 - Math.floor(px / 8)) hurt(m, 60 + rnd(60), i, 1, 2); } return; }
      const e = Math.floor(px * 100 / (15 * T.acc)) + Math.floor(Math.max(0, px - 500) / 9), C = COS[dir[i]], S = SIN[dir[i]], off = (rnd(2 * e + 1) - e) * SUB, bx = x[j] - Math.floor(S * off / 1024), by = y[j] + Math.floor(C * off / 1024), a = fA[g], n = fN[g];
      if (evOn) ev.push(EV.HIT, bx, by, own[i], dir[i]);
      for (let k = 0; k < n && hits < 6; k++) { const m = fL[a + k]; if (hp[m] <= 0) continue; const dx = x[m] - bx, dy = y[m] - by, along = Math.floor((dx * C + dy * S) / 1024), side_ = Math.floor((dy * C - dx * S) / 1024); if (along > -34 * SUB && along < 125 * SUB && side_ < 11 * SUB && side_ > -11 * SUB && rnd(100) < 50) { hits++; hurt(m, 130 + rnd(80), i, 0, 2); } }
      shaken(g, 16);
    }
    /* what a formation guards: where it is now, in wx, wy. False when it is gone or no longer a friend */
    function ward(f) {
      const g = fplat[f]; if (fplan[f] === 2) { if (!fN[g] || fst[g] === 0 || team[fown[g]] !== team[fown[f]]) return false; wx = fx[g]; wy = fy[g]; return true; }
      if (!town || !town.bown[g] || team[town.bown[g] - 1] !== team[fown[f]]) return false; wx = town.bx[g] * SUB; wy = town.by[g] * SUB; return true;
    }
    const calm = f => { fplan[f] = 0; };   // any order to go somewhere ends a patrol or a guard
    function post(f) { fpx[f] = fx[f]; fpy[f] = fy[f]; fpd[f] = fdir[f]; }

    function lead(f) {   // decide what one formation does this step
      const n = fN[f], T = TYPE[ftyp[f]], S = M[0], o = fown[f];
      if (n === 0) { if (!(town && town.busy(f))) fst[f] = 0; return; }
      if (fdirty[f] && (S + f) % 8 === 0) closeRanks(f);
      if (frev[f] > 0) frev[f]--; if ((S + f) % 5 === 0) sees(f); if ((S + f) % 4 === 0) look(f);
      if (fcalm[f] > 0) fcalm[f]--; else if ((S + f) % 5 === 0) {   // calm down: faster with an officer, a drummer and a flag
        let up = 4; const a = fA[f]; for (let k = 0; k < n; k++) { const r = TYPE[typ[fL[a + k]]].role; if (r === OFFICER) up += 6; else if (r) up += 3; }
        fmor[f] = Math.min(1000, fmor[f] + (fst[f] === 2 ? up * 3 : up));
      }
      if (!floose[f] && (S + f) % 10 === 0 && T.cls !== 'guns' && (n <= 6 || n * 4 < fn0[f])) { floose[f] = 1; fshape[f] = LINE; fvol[f] = 0; shapeUp(f, LINE); }   // too few left to hold a formation
      fhot[f] = fnd[f] < 260 ? 1 : 0;
      let sp = 0, tx = 0, ty = 0, run = 0, mode = 0;
      if (fst[f] === 2) {   // running away, off the field unless they calm down first
        if (!out[o] && fruns[f] < 5 && fmor[f] >= 460 + 50 * fruns[f] && fcalm[f] === 0 && fnd[f] > 240) { fst[f] = 1; ford[f] = 0; fdirty[f] = 1; if (fnear[f] >= 0) fdir[f] = angle(fx[fnear[f]] - fx[f], fy[fnear[f]] - fy[f]); fstance[f] = DEFEND; post(f); if (evOn) ev.push(EV.RALLY, fx[f], fy[f], o, f); }
        else { tx = ex[o]; ty = ey[o]; const h = haven(f); if (h >= 0) { tx = town.bx[h] * SUB; ty = (town.by[h] + town.K(h).r + 50) * SUB; } const dx = tx - fx[f], dy = ty - fy[f]; if (dx * dx + dy * dy > 20 * SUB * 20 * SUB) { run = fcalm[f] > 0 || out[o] ? 1 : 0; sp = run ? T.run : T.walk; } }
      } else {
        const t = team[o], bit = 1 << t; mode = ford[f];
        if (mode === 0 && (S + f) % 4 === 0) {   // no orders: do what the stance says
          const g = fquiet[f] ? -1 : fnear[f], guards = fplan[f] > 1 && ward(f), cx = guards ? wx : fpx[f], cy = guards ? wy : fpy[f];   // a guard goes for whoever comes near what he guards
          if (fstance[f] === CHASE) { if (g >= 0 && fnd[f] < 760) { fauto[f] = 1; ftgt[f] = g; } else if (fauto[f]) { fauto[f] = 0; ftgt[f] = -1; post(f); } }
          else if (fstance[f] === DEFEND && !T.shot && !floose[f]) {   // step out to meet them, then go back to the post
            let close = 0; if (g >= 0) { const dx = fx[g] - cx, dy = fy[g] - cy, R = ((fauto[f] ? 270 : 210) + (guards ? 110 : 0)) * SUB; close = dx * dx + dy * dy < R * R ? 1 : 0; }
            if (close) { fauto[f] = 1; ftgt[f] = g; } else if (fauto[f]) { fauto[f] = 0; ftgt[f] = -1; ford[f] = MOVE; fdx[f] = fpx[f]; fdy[f] = fpy[f]; fdd[f] = fpd[f]; mode = MOVE; }
          } else if (fauto[f]) { fauto[f] = 0; ftgt[f] = -1; }
        }
        if (mode === 0 && fauto[f]) mode = T.shot ? ATTACK : CHARGE;
        if (mode === 0 && fplan[f]) {   // on patrol or on guard, and nobody to fight: walk on. Shooters stop as soon as somebody is in range
          if (fplan[f] > 1 && !ward(f)) fplan[f] = 0;
          else if (fquiet[f] || fnear[f] < 0 || fnd[f] > (T.shot ? Math.floor(T.range * 95 / 100) : 190)) {
            const on = fplan[f] === 1, u = on ? fplx[f] : clamp(wx + fplx[f], 40 * SUB, W - 40 * SUB), v = on ? fply[f] : clamp(wy + fply[f], 40 * SUB, W - 40 * SUB); dry(u, v); const a = wx - fx[f], b = wy - fy[f], q = Math.floor(isqrt(a * a + b * b) / SUB);
            if (on && q < 26) { const e = fplx[f], h = fply[f]; fplx[f] = fplu[f]; fply[f] = fplv[f]; fplu[f] = e; fplv[f] = h; } else if (q > (on ? 0 : fmov[f] ? 12 : 60)) { tx = wx; ty = wy; run = !on && q > 320 && T.cls !== 'guns' ? 1 : 0; sp = run ? T.run : T.walk; }
          }
          post(f);
        }
        if (mode === MOVE) { tx = fdx[f]; ty = fdy[f]; sp = T.walk; }
        else if (mode === ENTER) {   // into a building, or against its walls
          const b = fin[f] - 1, ours = b >= 0 && town.bown[b] && team[town.bown[b] - 1] === t; if (b < 0 || !town.bown[b] || ours && T.cls === 'guns') { fin[f] = ford[f] = mode = 0; post(f); }
          else { const gun = T.cls === 'guns', dx = town.doorX(b) - fx[f], dy = (gun ? town.by[b] * SUB : town.doorY(b) + 26 * SUB) - fy[f], d = Math.floor(isqrt(dx * dx + dy * dy) / SUB); if (d > (gun ? Math.floor(T.range * 80 / 100) : 24)) { tx = fx[f] + dx; ty = fy[f] + dy; run = !gun && !ours && d < 260 ? 1 : 0; sp = run ? T.run : T.walk; } else if (gun) fdir[f] = (fdir[f] + clamp(turn(fdir[f], angle(dx, dy)), -5, 5)) & 255; }
        }
        else if (mode === ATTACK || mode === CHARGE) {
          const g = ftgt[f]; if (g >= 0 && fN[g] > 0 && (fsee[g] & bit)) fsteps[f] = 0; else fsteps[f]++;
          if (town && g >= 0 && fN[g] > 0 && !fO[g] && !(T.shot && T.shot < 3 && mode === ATTACK && fauto[f])) { const b = hideout(g); if (b >= 0 && T.cls !== 'horse') { fin[f] = b + 1; ford[f] = mode = ENTER; fauto[f] = 0; ftgt[f] = -1; } else fsteps[f] = 99; }   // they are all inside a building: go in after them
          if (mode === ENTER) { } else if (g < 0 || fN[g] === 0 || fsteps[f] > 40) { ford[f] = 0; ftgt[f] = -1; fauto[f] = 0; fsteps[f] = 0; mode = 0; post(f); }
          else {
            const dx = fx[g] - fx[f], dy = fy[g] - fy[f], d = Math.floor(isqrt(dx * dx + dy * dy) / SUB), gun = T.shot > 0 && mode === ATTACK;
            if (d > (gun ? Math.floor(T.range * (T.shot === 1 ? 78 : 86) / 100) : 22)) { tx = fx[g]; ty = fy[g]; run = !gun && T.cls !== 'guns' && d < (T.cls === 'horse' ? 420 : 230) ? 1 : 0; sp = run ? T.run : T.walk; }
          }
        }
      }
      if (sp > 0) {
        const far = peaks.length ? around(fx[f], fy[f], tx, ty, 80) : way(fx[f], fy[f], tx, ty, fcr[f], 0); let last = 1;
        if (far) { if (fcr[f] < 0 && wet) { fcr[f] = nearest(fx[f], fy[f], tx, ty); way(fx[f], fy[f], tx, ty, fcr[f], 0); } last = 0; const a = wx - fx[f], b = wy - fy[f]; fnar[f] = a * a + b * b < 330 * SUB * 330 * SUB ? 1 : 0; if (fnar[f] && run && fst[f] === 1 && T.cls !== 'horse') { run = 0; sp = T.walk; } } else { fcr[f] = -1; if (fnar[f] && flag[f] < 30) fnar[f] = 0; }
        const dx = wx - fx[f], dy = wy - fy[f], d = isqrt(dx * dx + dy * dy), a = angle(dx, dy), off = turn(fdir[f], a), sq = fshape[f] === SQUARE && !fnar[f];
        if (!fmov[f] && Math.abs(off) > 90 && !sq) {   // about face: the back rank becomes the front
          fdir[f] = (fdir[f] + 128) & 255; const c = fcols[f], full = Math.ceil(n / c) * c; for (let k = 0; k < n; k++) { const i = fL[fA[f] + k]; slot[i] = Math.max(0, full - 1 - slot[i]); } fdirty[f] = 1;
        } else if (!sq) fdir[f] = (fdir[f] + clamp(off, -5, 5)) & 255;
        const w = water(fx[f], fy[f]); if (w === 2) sp = Math.floor(sp * 6 / 10); else if (woodAt(fx[f], fy[f])) sp = Math.floor(sp * T.woods / 100);
        const turnLeft = Math.abs(turn(fdir[f], a)); if (turnLeft > 24 && !sq) sp >>= 2;   // wheel first, then step off
        const lag = fnar[f] ? 70 : 46; if (flag[f] > lag && fst[f] === 1) sp = 0; else if (flag[f] > lag >> 1) sp >>= 1;        // wait for the men to keep up
        if (d <= sp || d < 64) { fx[f] = wx; fy[f] = wy; if (last && mode === MOVE) { ford[f] = 0; if (fdd[f] >= 0) fdir[f] = fdd[f]; post(f); } }
        else if (sp > 0) {
          const nx = fx[f] + Math.trunc(dx * sp / d), ny = fy[f] + Math.trunc(dy * sp / d), climb = heightAt(nx, ny) - heightAt(fx[f], fy[f]), k = climb * 640 > sp * 4 ? 5 : climb > 1 ? 7 : 10;
          fx[f] = clamp(fx[f] + Math.trunc(dx * sp * k / (d * 10)), 0, W - 1); fy[f] = clamp(fy[f] + Math.trunc(dy * sp * k / (d * 10)), 0, W - 1);
        }
        if (fst[f] === 1 && sp > 0 && !far && d > 110 * SUB) {   // steer around friends instead of marching through them
          let px = 0, py = 0; const t = team[o], R = 150 * SUB;
          for (let g = 0; g < F; g++) { if (g === f || fN[g] === 0 || fst[g] !== 1 || team[fown[g]] !== t) continue; const ax = fx[f] - fx[g], ay = fy[f] - fy[g], q = ax * ax + ay * ay; if (q >= R * R) continue; const l = isqrt(q); if (l < 64) { px += f > g ? 1000 : -1000; continue; } px += Math.trunc(ax * 1000 / l); py += Math.trunc(ay * 1000 / l); }
          if (px || py) { const nx = clamp(fx[f] + Math.trunc(clamp(px, -1000, 1000) * sp * 6 / 10000), 0, W - 1), ny = clamp(fy[f] + Math.trunc(clamp(py, -1000, 1000) * sp * 6 / 10000), 0, W - 1); if (!water(nx, ny) && rock(nx, ny, 40) < 0) { fx[f] = nx; fy[f] = ny; } }
        }
        if (hard()) { keep(fx[f], fy[f], 40); fx[f] = wx; fy[f] = wy; }
        fmov[f] = 1; fstill[f] = 0; fvol[f] = 0;
      } else { fmov[f] = 0; if (fnar[f] && !water(fx[f], fy[f])) fnar[f] = 0; if (fstill[f] < 9999) fstill[f]++; }
      frun[f] = run;

      if (!T.shot || fst[f] !== 1 || fmov[f] || mode === CHARGE || mode === ENTER || fquiet[f] && mode !== ATTACK) { fvol[f] = 0; return; }   // everything below is about shooting
      const g = mode === ATTACK && ftgt[f] >= 0 ? ftgt[f] : fnear[f]; if (g < 0 || fN[g] === 0 || !(fsee[g] & 1 << team[o])) { fvol[f] = 0; return; }
      if (fvol[f] === 0 || fvol[f] === 3) {
        const dx = fx[g] - fx[f], dy = fy[g] - fy[f], d = Math.floor(isqrt(dx * dx + dy * dy) / SUB), reach = T.range + clamp(heightAt(fx[f], fy[f]) - heightAt(fx[g], fy[g]), -40, 60); if (d > reach) { fvol[f] = 0; return; }
        const off = turn(fdir[f], angle(dx, dy)); if (fshape[f] !== SQUARE && Math.abs(off) > 14) { fdir[f] = (fdir[f] + clamp(off, -5, 5)) & 255; if (Math.abs(off) > 34) { fvol[f] = 0; return; } }
        if (fstill[f] < 6 || T.volley && !floose[f] && d > 265 && fmov[g] && !TYPE[ftyp[g]].shot) return; fvf[f] = g;   // let a charge come close before the volley
        if (!T.volley || floose[f]) fvol[f] = 3; else if (fload[f] * 10 >= (n - 3) * 6) { fvol[f] = 1; fvt[f] = AIM; }
      } else if (--fvt[f] <= 0) { if (fvol[f] === 1) { fvol[f] = 2; fvt[f] = 6; if (evOn) ev.push(EV.VOLLEY, fx[f], fy[f], o, fload[f]); } else fvol[f] = 0; }
    }

    function fight(i, reach) {   // find somebody to hit, and keep from standing on top of each other
      const cx = Math.floor(x[i] / GC), cy = Math.floor(y[i] / GC), t = team[own[i]], R = reach * SUB; let best = -1, bd = R * R, px = 0, py = 0;
      for (let b = Math.max(0, cy - 1); b <= cy + 1 && b < GW; b++) for (let a = Math.max(0, cx - 1); a <= cx + 1 && a < GW; a++) {
        const c = b * GW + a, e = c + 2 <= GW * GW ? gA[c + 2] : onGrid;
        for (let k = gA[c + 1]; k < e; k++) {
          const j = gL[k]; if (j === i || hp[j] <= 0) continue; const dx = x[j] - x[i], dy = y[j] - y[i], d = dx * dx + dy * dy;
          if (d < 100 * SUB * SUB) { px += dx > 0 || (dx === 0 && j > i) ? -1 : 1; py += dy > 0 || (dy === 0 && j > i) ? -1 : 1; }
          if (d < bd && team[own[j]] !== t) { bd = d; best = j; }
        }
      }
      if (px || py) { const nx = clamp(x[i] + clamp(px, -2, 2) * 90, 0, W - 1), ny = clamp(y[i] + clamp(py, -2, 2) * 90, 0, W - 1); if (!shut(nx, ny)) { x[i] = nx; y[i] = ny; } }
      return best;
    }

    function walkTo(i, tx, ty_, sp) {
      const dx = tx - x[i], dy = ty_ - y[i], d2 = dx * dx + dy * dy; let nx = tx, ny = ty_; if (d2 > sp * sp) { const d = isqrt(d2); nx = clamp(x[i] + Math.trunc(dx * sp / d), 0, W - 1); ny = clamp(y[i] + Math.trunc(dy * sp / d), 0, W - 1); }
      if (wet && water(nx, ny) === 1 && water(x[i], y[i]) !== 1) {   // not into the water: along the bank
        if (tall) { nx = x[i]; ny = clamp(y[i] + (dy < 0 ? -sp : sp), 0, W - 1); if (Math.abs(dy) < sp) ny = ty_; } else { ny = y[i]; nx = clamp(x[i] + (dx < 0 ? -sp : sp), 0, W - 1); if (Math.abs(dx) < sp) nx = tx; }
        if (water(nx, ny) === 1) { const o = (side(x[i], y[i]) < 0 ? -1 : 1) * sp; nx = clamp(tall ? x[i] + o : x[i], 0, W - 1); ny = clamp(tall ? y[i] : y[i] + o, 0, W - 1); }   // a bend in the way: step back from it
      }
      if (hard()) { keep(nx, ny, 5); nx = wx; ny = wy; } if (town && town.shove(nx, ny, -1)) { nx = town.gx; ny = town.gy; } x[i] = nx; y[i] = ny;
    }

    function brawl(i, f, reach) {   // hand to hand. Answers whether he is busy with somebody
      const T = TYPE[typ[i]], Z = M[0]; let e = foe[i]; if (e >= 0 && (hp[e] <= 0 || inb[e] || team[own[e]] === team[own[i]])) e = foe[i] = -1;
      if ((Z + i) % 3 === 0) e = foe[i] = fight(i, reach); if (e < 0) return false;
      const dx = x[e] - x[i], dy = y[e] - y[i], d2 = dx * dx + dy * dy, r = T.reach * SUB; if (d2 > MAXR * SUB * MAXR * SUB * 2) { foe[i] = -1; return false; }
      const rushed = T.charge && rel[i] >= 12; dir[i] = angle(dx, dy); if (d2 > r * r) { walkTo(i, x[e], y[e], T.run); act[i] = ACT.RUN; return true; }
      act[i] = ACT.FIGHT; if (wait[i] > 0) return true;
      const E = TYPE[typ[e]], ef = frm[e], ready = E.brace && Math.abs(turn(dir[e], angle(-dx, -dy))) < 48 || fshape[ef] === SQUARE && E.cls === 'foot'; let dm = Math.max(1, Math.floor(T.dmg * (60 + rnd(80)) / 950));
      if (T.cls === 'horse') { if (ready) dm >>= 1; else if (rushed) dm += Math.floor(T.charge * (50 + rnd(60)) / 100); } else if (E.cls === 'horse' && (T.brace || fshape[f] === SQUARE)) dm *= 2;
      wait[i] = T.every * 2 + rnd(6); if (T.charge) rel[i] = 0; frev[f] = 30; if (evOn && (i & 3) === 0) ev.push(EV.BLOW, x[i], y[i], own[i], typ[i]); hurt(e, dm, i, 0); return true;
    }
    /* where beaten men run to: their nearest building. -1: off the field */
    function haven(f) { if (!town || out[fown[f]]) return -1; let best = -1, bd = 9e15; for (let b = 0; b < town.B; b++) if (town.bown[b] === fown[f] + 1 && town.done(b)) { const a = town.bx[b] - Math.floor(fx[f] / SUB), c = town.by[b] - Math.floor(fy[f] / SUB), d = a * a + c * c; if (d < bd) { bd = d; best = b; } } return best; }
    const hideout = g => { for (let k = 0; k < fN[g]; k++) { const i = fL[fA[g] + k]; if (hp[i] > 0 && inb[i]) return inb[i] - 1; } return -1; };
    function storm(i, f) {   // at the door. Friends go in if there is room, enemies push in
      const b = fin[f] - 1, ours = town.bown[b] && team[town.bown[b] - 1] === team[own[i]]; if (!ours && town.bwork[b]) { town.take(b, own[i]); return false; } if (ours ? town.bin[b] >= town.hold(b) : town.bfoe[b] >= 40) return false; if (ours) town.bin[b]++; else town.bfoe[b]++; town.enter(i, b); return true;
    }

    function men(f) {
      const n = fN[f]; if (n === 0) { flag[f] = 0; fload[f] = 0; return; }
      const a = fA[f], C = COS[fdir[f]], S = SIN[fdir[f]], Z = M[0], away = fst[f] === 2, F_ = TYPE[ftyp[f]], charging = ford[f] === CHARGE || fauto[f] && !F_.shot || ford[f] === ATTACK && !F_.shot, hot = fhot[f], goal = town && fin[f] && F_.cls === 'foot' && !away ? fin[f] : 0, atDoor = goal && Math.abs(fx[f] - town.doorX(goal - 1)) + Math.abs(fy[f] - town.doorY(goal - 1)) < 230 * SUB, flee = town && away ? haven(f) : -1, mid = wet ? side(fx[f], fy[f]) : 0, bank = mid > HALFW + 8 ? 1 : mid < -HALFW - 8 ? -1 : 0; let late = 0, count = 0, load = 0, trees = 0;
      for (let k = 0; k < n; k++) {
        const i = fL[a + k]; if (hp[i] <= 0) continue;
        const T = TYPE[typ[i]], inWood = woodAt(x[i], y[i]); if (inWood) trees++; if (wait[i] > 0) wait[i]--; if (actT[i] > 0) actT[i]--;
        if (inb[i]) { if (goal === inb[i] && town.bown[goal - 1]) { town.guard(i, goal - 1); continue; } town.leave(i); }
        if (hot && !away && brawl(i, f, charging ? MAXR : T.reach + 12)) { count++; continue; }
        place(f, slot[i], T.role); if (away) { sa = sa * 2 + (((i * 37) % 60) - 30) * SUB; sb = sb * 2 + (((i * 53) % 80) - 40) * SUB; }
        let tx = clamp(fx[f] + Math.floor((sa * C - sb * S) / 1024), 0, W - 1), ty = clamp(fy[f] + Math.floor((sa * S + sb * C) / 1024), 0, W - 1); const face = sd;
        if (atDoor && !(town.bown[goal - 1] && team[town.bown[goal - 1] - 1] === team[own[i]] && town.bin[goal - 1] >= town.hold(goal - 1))) { tx = town.doorX(goal - 1) + (i % 5 - 2) * 5 * SUB; ty = town.doorY(goal - 1); const a = tx - x[i], b = ty - y[i]; if (a * a + b * b < 15 * SUB * 15 * SUB && storm(i, f)) continue; } else if (town && town.shove(tx, ty, -1)) { tx = town.gx; ty = town.gy; }
        if (hard()) { keep(tx, ty, 12); tx = wx; ty = wy; } else if (wet && !away) { const s = side(tx, ty); if (bank ? (s < 0) !== (bank < 0) || water(tx, ty) === 1 : water(tx, ty) === 1) { dry(tx, ty, bank, bank ? slot[i] % 6 * 11 - 30 : 0); tx = wx; ty = wy; } }   // nobody stands on the other side of the river from his officer
        let dx = tx - x[i], dy = ty - y[i], d2 = dx * dx + dy * dy; const lag = join[i] ? 0 : isqrt(d2); if (lag > 380 * SUB) join[i] = 1;   // the formation does not wait for stragglers. They run to catch up
        if (wet && d2 > 900) { if (away && water(tx, ty) === 1) { dry(tx, ty); tx = wx; ty = wy; } if (way(x[i], y[i], tx, ty, fcr[f], ((slot[i] % 7) - 3) * 14)) { tx = wx; ty = wy; } dx = tx - x[i]; dy = ty - y[i]; d2 = dx * dx + dy * dy; }
        if (d2 > 900 && peaks.length && around(x[i], y[i], tx, ty, 12)) { tx = wx; ty = wy; dx = tx - x[i]; dy = ty - y[i]; d2 = dx * dx + dy * dy; }
        if (away && flee < 0 && (x[i] < 50 * SUB || y[i] < 50 * SUB || x[i] > W - 50 * SUB || y[i] > W - 50 * SUB || lag < 40 * SUB && Math.abs(fx[f] - ex[own[i]]) + Math.abs(fy[f] - ey[own[i]]) < 90 * SUB)) { const ax = ex[own[i]] - x[i], ay = ey[own[i]] - y[i]; if (ax * ax + ay * ay < 420 * SUB * 420 * SUB) { hp[i] = 0; deaths[own[i]]++; fdirty[f] = 1; continue; } }   // off the field for good
        const steady = T.shot && !fmov[f] && !away && d2 < 36 * SUB * SUB;   // shuffling to keep in line does not stop a man from loading
        if (d2 > 30 * 30) {
          const near = d2 < 9 * SUB * 9 * SUB; let sp = frun[f] ? T.run : near ? F_.walk : Math.floor(F_.walk * 14 / 10); if (frun[f] && !near) sp = Math.floor(sp * 11 / 10); if (join[i]) sp = T.run;
          if (F_.cls === 'guns' && !frun[f]) sp = Math.floor(F_.walk * (near ? 10 : 13) / 10);
          if (inWood) sp = Math.floor(sp * (T.role ? F_.woods : T.woods) / 100); else if (wet && water(x[i], y[i]) === 2) sp = Math.floor(sp * 6 / 10);
          const ox = x[i], oy = y[i]; walkTo(i, tx, ty, Math.max(sp, 40)); if (d2 > 4 * SUB * 4 * SUB) dir[i] = near && !away ? fdir[f] : angle(dx, dy); else if (fmov[f]) dir[i] = face;
          act[i] = ox === x[i] && oy === y[i] ? ACT.STAND : sp > T.walk * 13 / 10 ? ACT.RUN : ACT.WALK; if (T.charge) rel[i] = act[i] === ACT.RUN ? Math.min(20, rel[i] + 1) : 0;   // a horse needs a run-up to hit hard
        } else { dir[i] = face; act[i] = fmov[f] ? ACT.WALK : ACT.STAND; }
        if (steady) {
          {
            if (actT[i] > 0) act[i] = ACT.FIRE;
            else if (rel[i] > 0) { rel[i]--; act[i] = ACT.LOAD; }
            else if (T.shot === 3 && fin[f] && ford[f] === ENTER) town.bombard(i, fin[f] - 1);
            else { load++; const v = fvol[f]; if (v === 1) act[i] = ACT.AIM; else if (v === 2) { act[i] = ACT.AIM; if (fvt[f] === 1 + (i * 7) % 6) shoot(i, fvf[f]); } else if (v === 3) { act[i] = ACT.AIM; if ((Z + i * 7) % 9 === 0) shoot(i, fvf[f]); } }
          }
        }
        if (join[i]) { if (d2 < 50 * SUB * 50 * SUB) join[i] = 0; } else { late += lag; count++; }
      }
      flag[f] = count ? Math.floor(late / (count * SUB)) : 0; fload[f] = load; fwood[f] = trees;
    }

    /* one tap: loose men nearby (and smaller formations picked at the same time) fill up a damaged formation of the same troops */
    function refill_(f, picked) {
      const o = fown[f], T = TYPE[ftyp[f]]; if (T.cls === 'guns' || fst[f] !== 1) return 0; let need = fn0[f] - fN[f], got = 0; const R = 480 * SUB; if (need <= 0) return 0;
      const from = []; for (let g = 0; g < F; g++) if (g !== f && fown[g] === o && ftyp[g] === ftyp[f] && fN[g] > 0 && fst[g] === 1 && (floose[g] || picked.indexOf(g) >= 0 && fN[g] < fN[f]) && away2(f, g) < R * R) from.push(g);
      const have = [0, 0, 0, 0]; for (let k = 0; k < fN[f]; k++) have[TYPE[typ[fL[fA[f] + k]]].role]++;
      for (const g of from) for (let k = 0; k < fN[g] && need > 0; k++) { const i = fL[fA[g] + k]; if (hp[i] <= 0 || frm[i] !== g) continue; const r = TYPE[typ[i]].role; if (r && have[r]) { typ[i] = ftyp[f]; hp[i] = Math.min(hp[i], T.hp); } else have[r]++; frm[i] = f; slot[i] = 4000; join[i] = 1; foe[i] = -1; need--; got++; }
      if (!got) return 0; const lead_ = D.NATIONS[nation[o]].leaders; for (let r = 1; r <= 3; r++) if (!have[r] && have[0] > 12) for (let k = 0; k < fN[f]; k++) { const i = fL[fA[f] + k]; if (!TYPE[typ[i]].role && hp[i] > 0) { typ[i] = lead_[r - 1]; slot[i] = 0; have[r]++; break; } }   // somebody steps up to lead
      sortMen(); if (fN[f] * 3 > fn0[f]) floose[f] = 0; closeRanks(f); shapeUp(f, fshape[f]); fmor[f] = Math.min(1000, fmor[f] + 120); return got;
    }

    /* ---------- orders: the only way in. They come from other people's devices, so check everything ---------- */
    const whole = v => typeof v === 'number' && Number.isInteger(v);
    function order(o) {   // [who, what, [formations], ...numbers]
      if (!Array.isArray(o) || !whole(o[0]) || !whole(o[1]) || !Array.isArray(o[2])) return;
      const who = o[0], what = o[1]; if (what >= 20) { if (town) town.order(who, what, o); return; }
      if (what === BRAIN) { const s = o[2][0]; if (who === 255 && whole(s) && s >= 0 && s < armies && whole(o[3]) && o[3] >= 0 && o[3] <= 3) { brain[s] = o[3]; am1[s] = -1; am2[s] = am3[s] = 0; for (let f = base[s]; f < base[s + 1]; f++) fplan[f] = fquiet[f] = 0; if (town && !o[3]) { town.rjob[s] = Town.IDLE; town.rjt[s] = -1; } } return; }   // only the host sends this one: a person comes or goes
      const seen = new Set(), list = o[2].slice(0, F).filter(f => whole(f) && f >= 0 && f < F && fown[f] === who && fst[f] === 1 && fN[f] > 0 && !seen.has(f) && seen.add(f)), n = list.length; if (!n) return;
      if (what === MOVE) {
        if (!whole(o[3]) || !whole(o[4])) return; let face = whole(o[5]) && o[5] >= 0 ? o[5] & 255 : -1; const tx = clamp(o[3], 0, size) * SUB, ty = clamp(o[4], 0, size) * SUB;
        const go = (f, px, py) => { dry(clamp(px, 40 * SUB, W - 40 * SUB), clamp(py, 40 * SUB, W - 40 * SUB)); ford[f] = MOVE; fin[f] = 0; fauto[f] = 0; ftgt[f] = -1; fcr[f] = -1; fdx[f] = wx; fdy[f] = wy; fdd[f] = face; calm(f); };
        if (n === 1) { go(list[0], tx, ty); return; }
        let mx = 0, my = 0; for (const f of list) { mx += fx[f]; my += fy[f]; } mx = Math.floor(mx / n); my = Math.floor(my / n); if (face < 0) face = angle(tx - mx, ty - my);
        const right = (face + 64) & 255, C = COS[right], S = SIN[right], pos = f => Math.floor(((fx[f] - mx) * C + (fy[f] - my) * S) / 1024), row = f => TYPE[ftyp[f]].cls === 'foot' ? 0 : 1, wide = f => fcols[f] * TYPE[ftyp[f]].gap + 46;
        const rows = [list.filter(f => !row(f)), list.filter(row)], lines = []; for (const r of rows) { r.sort((a, b) => pos(a) - pos(b) || a - b); const per = r.length > 6 ? Math.ceil(r.length / 2) : 6; const parts = []; for (let k = 0; k * per < r.length; k++) parts.push([]); r.forEach((f, k) => parts[k % parts.length].push(f)); lines.push(...parts); }
        lines.forEach((l, k) => { const all = l.reduce((s, f) => s + wide(f), 0); let at = -Math.floor(all / 2); for (const f of l) { const w = wide(f), b = (at + (w >> 1)) * SUB, a = -k * 105 * SUB; at += w; go(f, tx + Math.floor((a * COS[face] + b * C) / 1024), ty + Math.floor((a * SIN[face] + b * S) / 1024)); } });
      } else if (what === ATTACK || what === CHARGE) {
        const g = o[3]; for (const f of list) { const t = whole(g) && g >= 0 ? g : fnear[f]; if (t < 0 || t >= F || fN[t] === 0 || team[fown[t]] === team[who] || !(fsee[t] & 1 << team[who])) continue; ford[f] = what; fin[f] = 0; ftgt[f] = t; fauto[f] = 0; fsteps[f] = 0; fcr[f] = -1; fquiet[f] = 0; calm(f); }
      } else if (what === SHAPE) { if (o[3] === LINE || o[3] === COLUMN || o[3] === SQUARE) for (const f of list) if (!floose[f]) shapeUp(f, o[3]); }
      else if (what === HALT) for (const f of list) { ford[f] = fin[f] = 0; ftgt[f] = -1; fauto[f] = 0; calm(f); post(f); }
      else if (what === PATROL) {   // [who, PATROL, [formations], x, y]: back and forth between here and there
        if (!whole(o[3]) || !whole(o[4])) return; const tx = clamp(o[3], 0, size) * SUB, ty = clamp(o[4], 0, size) * SUB; let mx = 0, my = 0; for (const f of list) { mx += fx[f]; my += fy[f]; } mx = Math.floor(mx / n); my = Math.floor(my / n);
        for (const f of list) { ford[f] = fin[f] = fauto[f] = 0; ftgt[f] = fcr[f] = -1; fplan[f] = 1; fplu[f] = clamp(fx[f], 40 * SUB, W - 40 * SUB); fplv[f] = clamp(fy[f], 40 * SUB, W - 40 * SUB); dry(clamp(tx + fx[f] - mx, 40 * SUB, W - 40 * SUB), clamp(ty + fy[f] - my, 40 * SUB, W - 40 * SUB)); fplx[f] = wx; fply[f] = wy; }
      } else if (what === GUARD) {   // [who, GUARD, [formations], 0 a formation or 1 a building, which]: stay next to it, wherever it goes
        const b = o[3] === 1, g = o[4]; if (!whole(g) || g < 0 || g >= (b ? town ? town.B : 0 : F) || b && (!town.bown[g] || team[town.bown[g] - 1] !== team[who]) || !b && (!fN[g] || fst[g] !== 1 || team[fown[g]] !== team[who] || TYPE[ftyp[g]].cls === 'folk')) return;
        const px = b ? town.bx[g] * SUB : fx[g], py = b ? town.by[g] * SUB : fy[g], far_ = (b ? town.K(g).r + 70 : 115) * SUB; let k = 0;
        for (const f of list) { if (!b) { let q = g, loop = f === g; for (let z = 0; z < F && !loop && fplan[q] === 2; z++) { q = fplat[q]; if (q === f) loop = true; } if (loop) continue; }   // two that guard each other would walk off together
          const a = angle(fx[f] - px, fy[f] - py) + [0, 40, -40, 80, -80, 120, -120, 160][k++ % 8] & 255; ford[f] = fin[f] = fauto[f] = 0; ftgt[f] = fcr[f] = -1; fplan[f] = b ? 3 : 2; fplat[f] = g; fplx[f] = Math.trunc(COS[a] * far_ / 1024); fply[f] = Math.trunc(SIN[a] * far_ / 1024); }
      } else if (what === QUIET) { const v = o[3] === 1 ? 1 : 0; for (const f of list) { fquiet[f] = v; if (v) { if (fauto[f] || ford[f] === ATTACK || ford[f] === CHARGE) { ford[f] = fauto[f] = 0; ftgt[f] = -1; post(f); } fvol[f] = 0; } } }   // [who, QUIET, [formations], 1 hold your fire, 0 fire at will]
      else if (what === STANCE) { if (o[3] === HOLD || o[3] === DEFEND || o[3] === CHASE) for (const f of list) { fstance[f] = o[3]; if (!ford[f]) post(f); } }
      else if (what === REFILL) for (const f of list.sort((a, b) => fN[b] - fN[a] || a - b)) if (fN[f] > 0) { refill_(f, list); if (town) town.topUp(f); }
    }

    function referee() {   // which armies are finished, and has somebody won?
      for (let o = 0; o < armies; o++) { if (out[o]) continue; let stand = 0; for (let f = base[o]; f < base[o + 1]; f++) if (fst[f] === 1 && fN[f] > 0) stand++; const few = left[o] * 100 < start[o] * 9 || left[o] < 5; if (town ? !town.alive(o) : few || !stand && left[o] * 100 < start[o] * 30) { out[o] = Math.max(1, M[0]); if (evOn) ev.push(EV.OUT, hx[o], hy[o], o, 0); for (let f = base[o]; f < base[o + 1]; f++) if (fst[f] === 1 && fN[f] > 0) rout(f); } }
      if (town && !M[2]) { const w = town.clock(); if (w) { M[2] = w; M[3] = M[0]; } }
      if (M[2]) return; let who = 0, n = 0; for (let o = 0; o < armies; o++) if (!out[o] && who !== team[o] + 1) { who = team[o] + 1; n++; }
      if (n < 2 && opt.players.some(p => p.team !== opt.players[0].team)) { M[2] = n ? who : 255; M[3] = M[0]; }
    }

    function step(orders) {
      ev.length = 0; sortMen();
      if (orders) for (const o of orders) order(o);
      M[0]++;
      if (!M[2]) for (let o = 0; o < armies; o++) if (brain[o] && !out[o] && M[0] >= am4[o]) (town ? mayor : mind).think(o);
      for (let o = 0; o < armies; o++) for (let f = base[o] + first; f < base[o + 1]; f++) lead(f);
      for (let o = 0; o < armies; o++) for (let f = base[o] + first; f < base[o + 1]; f++) men(f);
      if (town) { town.toil(); town.build(); }
      if (M[0] % 10 === 0) referee();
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
      let raw = ''; try { raw = atob(s); } catch (e) { return false; } let p = 0; const got = ALL.map(A => new Int32Array(A.length));
      for (const A of got) for (let i = 0; i < A.length; i++) { let v = 0, sh = 0, c; do { if (p >= raw.length) return false; c = raw.charCodeAt(p++); v |= (c & 127) << sh; sh += 7; } while (c > 127); A[i] = (v >>> 1) ^ -(v & 1); }
      ALL.forEach((A, k) => A.set(got[k])); if (town) town.lots(); sortMen(); return true;
    }
    const first = build ? Town.GANGS : 0;   // an army's drilled formations come after its gangs of peasants
    const clear = (px, py, m) => !(coast && deep(px, py) > -m) && rock(px, py, m) < 0 && !(wet && Math.abs(side(px, py)) < HALFW + m);
    const path = (px, py, tx, ty, lane) => { if (wet) way(px, py, tx, ty, -1, lane); else if (!peaks.length || !around(px, py, tx, ty, 12)) { wx = tx; wy = ty; } };
    const standing = (px, py) => { dry(px, py); if (town && town.shove(wx, wy, -1)) { wx = town.gx; wy = town.gy; } };
    if (build) town = Town.create({ opt, seed, armies, size, TW, W, SUB, CELL, I, ALL, TYPE, base, N, F, M, caps, pb, rnd, COS, SIN, angle, isqrt, clamp, wood, EVS: Town.EV, EV, ACT, ev, on: () => evOn, camp, heart, clear, path, standing, walkTo, woodAt, water, side, look, brawl, shoot, hurt, post, shapeUp, order, wet, get wx() { return wx; }, get wy() { return wy; }, news: () => { },
      a: { brain, own, typ, frm, slot, x, y, dir, hp, act, actT, rel, foe, wait, join, inb, fown, ftyp, fst, fx, fy, fdir, fdd, fshape, ford, fdx, fdy, ftgt, fauto, fdirty, fmor, fvol, fruns, fcalm, fstill, flag, fn0, floose, fstance, fpx, fpy, fpd, fcr, fnar, fnear, fnd, fhot, fsee, frev, fwood, fplan, fquiet, fN, fO, fA, fL, fin, team, out, nation, kills, hx, hy } });
    const self = { N, F, W, size, build, caps, pb, first, get town() { return town; }, inb, fO, fin, TW, armies, seed, opt, base, step, hash, save, load, heightAt, woodAt, hgt, wood, wet, tall, riv, cross, land: LAND, peaks, coast, sea, deep, seaTall, seaFar, HALFW, side, water, camp, ev, quiet: v => { evOn = !v; }, get tick() { return M[0]; }, get winner() { return M[2]; }, get ended() { return M[3]; }, get living() { return living; },
      own, typ, frm, x, y, dir, hp, act, actT, rel, wait, fown, ftyp, fst, fx, fy, fdir, fshape, fcols, ford, fdx, fdy, ftgt, fmor, fnear, fnd, fN, fA, fL, fn0, floose, fstance, fsee, fload, fvol, fmov, fauto, fhot, fwood, frev, flag, fnar, fcr, slot, foe, join, fplan, fplat, fplx, fply, fplu, fplv, fquiet, kills, deaths, left, start, out, brain, nation, hx, hy, team, am1, am2, am3, am4, rnd, order, away2, dry: (px, py) => { dry(px, py); return [wx, wy]; }, road: (px, py, tx, ty) => peaks.length && around(px * SUB, py * SUB, tx * SUB, ty * SUB, 170) ? [Math.floor(wx / SUB), Math.floor(wy / SUB)] : null };
    const words = { SUB, TYPE, COS, SIN, angle, isqrt, turn, MOVE, ATTACK, CHARGE, SHAPE, HALT, STANCE, REFILL, LINE, COLUMN, SQUARE, HOLD, DEFEND, CHASE }, mind = AI.create(self, words), mayor = town ? Mayor.create(self, words, mind, Town) : null;
    sortMen(); if (town) { town.begin(); sortMen(); } return self;
  }

  const mapFor = (n, all, len) => len >= 0 ? [[3456, 4224, 4992], [4224, 4992, 5632], [5120, 5632, 6400]][n < 3 ? 0 : n < 5 ? 1 : 2][len] : all > 2000 ? 4224 : n < 3 ? 3200 : n < 5 ? 3456 : 3840;   // the recommended size of the field for so many armies and people
  return { VERSION, TPS, TOWN: Town.EV, T: Town, SUB, create, mapFor, angle, isqrt, turn, COS, SIN, TYPE, ACT, EV, LINE, COLUMN, SQUARE, HOLD, DEFEND, CHASE, MOVE, ATTACK, CHARGE, SHAPE, HALT, STANCE, REFILL, BRAIN, PATROL, GUARD, QUIET };
});
