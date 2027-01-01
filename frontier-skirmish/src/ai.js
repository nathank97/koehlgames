/* The computer players. This runs inside the battle on every device, so it follows the same strict rules as sim.js: whole
 * numbers and the shared luck only. It gives ordinary orders, sees only what a person could see, and gets no extras.
 *
 * Easy   thinks every 7 seconds, sends formations in one by one, never picks its targets
 * Normal thinks every 2 seconds, picks targets, keeps cannons and horsemen out of trouble, fills up formations
 * Hard   thinks every second, strikes together, uses squares, charges men who are reloading, pulls shaken troops back
 *
 * Each nation has a style: line (British), push (Spanish), ambush (Iroquois), swarm (Aztec).
 * Notes kept per army: am1 = which army to go for, am2 = when to think again about the plan, am3 = hiding place (-1: no more hiding until am2), am4 = next thought
 */
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(require('./data.js')); else root.FSAI = make(root.FSData); })(typeof self !== 'undefined' ? self : this, function (D) {
  'use strict';
  const PERIOD = [0, 70, 20, 10];
  function create(s, K) {
    const { SUB, TYPE, COS, SIN, angle, isqrt, MOVE, ATTACK, CHARGE, SHAPE, REFILL, LINE, SQUARE } = K, { F, fx, fy, fN, fn0, fst, fown, ftyp, ford, ftgt, fmor, fnear, fnd, fsee, fload, floose, fshape, fauto, team, base, out, left, start, am1, am2, am3, am4 } = s;
    const px = v => Math.floor(v / SUB), far = (ax, ay, bx, by) => isqrt((ax - bx) * (ax - bx) + (ay - by) * (ay - by));
    const cls = f => TYPE[ftyp[f]].cls, shoots = f => TYPE[ftyp[f]].shot > 0, aimed = new Int32Array(F);

    /* the middle of an army, in pixels: all of it for our own, only what we can see of others. Answers in mx, my, mn */
    let mx = 0, my = 0, mn = 0;
    function middle(o, bit) { let a = 0, b = 0; mn = 0; for (let f = base[o] + s.first; f < base[o + 1]; f++) { if (!fN[f] || fst[f] !== 1 || floose[f] || (bit && !(fsee[f] & bit))) continue; const w = fN[f]; a += px(fx[f]) * w; b += px(fy[f]) * w; mn += w; } if (mn) { mx = Math.floor(a / mn); my = Math.floor(b / mn); } }

    /* war: in Build-up the mayor (mayor.js) has already chosen where to go, [x, y, is the enemy there in sight]. Then this only looks after
     * the formations that are fighting, and answers which ones have nothing to do */
    function think(o, war) {
      const lv = s.brain[o], T = s.tick, nat = D.NATIONS[s.nation[o]], style = nat.style, bit = 1 << team[o]; if (!war) am4[o] = T + PERIOD[lv] + s.rnd(4);
      const mine = [], loose = []; for (let f = base[o] + s.first; f < base[o + 1]; f++) if (fN[f] > 0 && fst[f] === 1 && !(war && s.fin[f] && ford[f] > 4) && !(war && s.fin[f] && !ford[f])) (floose[f] ? loose : mine).push(f); if (!mine.length && !loose.length) return [];
      const give = (what, list, ...more) => { if (list.length) s.order([o, what, list, ...more]); };
      middle(o, 0); let cx = mx, cy = my; if (!mn) { cx = px(fx[loose[0]]); cy = px(fy[loose[0]]); }

      let alive = 0; for (let e = 0; e < s.armies; e++) if (!out[e]) alive++;
      /* which army to go for: the nearest. Weak ones look better. Changes its mind rarely */
      if (!war && (am1[o] < 0 || out[am1[o]] || T >= am2[o] && am3[o] === 0)) {
        let best = -1, bd = 9e9; for (let e = 0; e < s.armies; e++) { if (out[e] || team[e] === team[o]) continue; middle(e, bit); const c = mn ? [mx, my] : s.camp(e); let d = far(cx, cy, c[0], c[1]); if (e === am1[o]) d = Math.floor(d * 7 / 10); if (lv === 3 || alive > 2 && lv > 1) d += Math.floor(left[e] * 800 / start[e]); if (d < bd) { bd = d; best = e; } }
        am1[o] = best; if (am3[o] === 0) am2[o] = T + 200;
      }
      const e = am1[o]; if (e < 0 && !war) return; if (!war) middle(e, bit); let tx = war ? war[0] : mx, ty = war ? war[1] : my; const seen = war ? war[2] : mn > 0;
      if (!seen && !war) { const c = s.camp(e), k = Math.floor(T * 9 / s.size) % 4, m = Math.floor(s.size / 2); if (far(cx, cy, c[0], c[1]) > 340 && k !== 3) { tx = c[0]; ty = c[1]; } else { const a = (Math.floor(T * 13 / s.size) * 77 + o * 31) & 255; tx = m + Math.floor(COS[a] * s.size * 28 / 102400); ty = m + Math.floor(SIN[a] * s.size * 28 / 102400); } }   // nobody in sight: search
      const D0 = far(cx, cy, tx, ty), to = angle(tx - cx, ty - cy);

      aimed.fill(0); let joined = 0; for (const f of mine) { if (ftgt[f] >= 0) aimed[ftgt[f]]++; if (fnd[f] < 420) joined++; } const battle = joined * 3 >= mine.length;

      /* the best enemy for this formation to run at */
      const pick = f => {
        if (lv === 1) return fnear[f]; if (ford[f] === CHARGE && ftgt[f] >= 0 && fN[ftgt[f]] > 0 && fst[ftgt[f]] === 1 && far(px(fx[f]), px(fy[f]), px(fx[ftgt[f]]), px(fy[ftgt[f]])) < 230) return ftgt[f];   // see a charge through
        const horse = cls(f) === 'horse'; let best = -1, bd = 9e9;
        for (let g = 0; g < F; g++) {
          if (!fN[g] || team[fown[g]] === team[o] || !(fsee[g] & bit) || out[fown[g]] || war && !s.fO[g]) continue; const G = TYPE[ftyp[g]]; let d = (G.cls === 'folk' ? 150 : 0) + far(px(fx[f]), px(fy[f]), px(fx[g]), px(fy[g])); if (d > 900) continue;
          if (fst[g] === 2) d += horse ? 60 : 400; if (G.cls === 'guns') d -= horse ? 260 : 120; else if (G.shot) d -= horse ? 200 : 90; if (horse && (G.brace || fshape[g] === SQUARE)) d += 420; if (G.cls === 'horse' && TYPE[ftyp[f]].brace) d -= 120;
          if (aimed[g] > 1 && ftgt[f] !== g) d += 110 * (aimed[g] - 1); if (g === ftgt[f]) d -= 120; if (d < bd) { bd = d; best = g; }
        }
        return best;
      };
      const back = (f, by) => { const g = fnear[f], a = g >= 0 ? angle(fx[f] - fx[g], fy[f] - fy[g]) : (to + 128) & 255; give(MOVE, [f], px(fx[f]) + Math.floor(COS[a] * by / 1024), px(fy[f]) + Math.floor(SIN[a] * by / 1024), (a + 128) & 255); };

      const free = [];   // formations with nothing better to do follow the plan
      for (const f of mine) {
        const Y = TYPE[ftyp[f]], g = fnear[f], d = fnd[f], c = Y.cls, busy = ford[f] === ATTACK || ford[f] === CHARGE;
        if (lv > 1 && fN[f] * 10 < fn0[f] * 7 && loose.some(l => ftyp[l] === ftyp[f] && far(px(fx[l]), px(fy[l]), px(fx[f]), px(fy[f])) < 440)) give(REFILL, [f]);
        if (lv === 3 && c === 'foot' && !Y.brace) { const cav = g >= 0 && cls(g) === 'horse' && d < 170 && fst[g] === 1 && ftgt[g] === f; if (cav && fshape[f] !== SQUARE) { give(SHAPE, [f], SQUARE); continue; } if (!cav && fshape[f] === SQUARE) give(SHAPE, [f], LINE); }
        if (c === 'guns') {
          if (g >= 0 && d < 190 && !shoots(g) && lv > 1) { if (ford[f] !== MOVE) back(f, 240); continue; }
          if (g >= 0 && d < Y.range + 60) { if (!busy) give(ATTACK, [f], g); continue; } if (!busy) free.push(f); continue;
        }
        if (c === 'horse') {
          if (lv > 1 && fmor[f] < (lv === 3 ? 330 : 420) && d < 260 && ford[f] !== MOVE) { back(f, 420); continue; }
          if (battle || (g >= 0 && d < 330) || lv === 1 && d < 700) { const q = pick(f); if (q >= 0 && far(px(fx[f]), px(fy[f]), px(fx[q]), px(fy[q])) < 820) { if (ftgt[f] !== q || !busy) give(CHARGE, [f], q); continue; } }
          if (!busy) free.push(f); continue;
        }
        if (Y.shot) {
          if (lv === 3 && fmor[f] < 380 && d < 200 && ford[f] !== MOVE) { back(f, 300); continue; }
          if (g >= 0 && d < Y.range + 90) {
            const weak = fmor[g] < 430 || shoots(g) && fload[g] * 4 < fN[g], hit = lv === 3 && Y.shot === 1 && d < 90 && weak && fN[f] * 10 > fN[g] * 8;
            if (hit) { if (ford[f] !== CHARGE) give(CHARGE, [f], g); } else if (!busy) give(ATTACK, [f], g); continue;
          }
          if (!busy || ford[f] === CHARGE && d > 400) free.push(f); continue;
        }
        const rush = style === 'swarm' ? 460 : style === 'ambush' ? 300 : 380;   // men with spears, clubs and axes
        if (g >= 0 && d < rush) { const q = pick(f); if (q >= 0 && (!busy || ftgt[f] !== q)) give(CHARGE, [f], q); continue; } if (!busy) free.push(f);
      }
      for (const f of loose) {   // the leftovers: join a formation that needs them, or fight on
        let best = -1, bd = 9e9; if (lv > 1) for (const g of mine) if (ftyp[g] === ftyp[f] && fN[g] < fn0[g]) { const d = far(px(fx[f]), px(fy[f]), px(fx[g]), px(fy[g])); if (d < bd) { bd = d; best = g; } }
        if (best >= 0 && bd > 400) { if (ford[f] !== MOVE || s.rnd(4) === 0) give(MOVE, [f], px(fx[best]), px(fy[best]), -1); } else if (best < 0 && fnear[f] >= 0 && !ford[f]) give(shoots(f) ? ATTACK : CHARGE, [f], fnear[f]);
      }
      if (war || !free.length) return free;

      if (style === 'ambush' && lv > 1 && plan(o, free, cx, cy, tx, ty, D0, seen, lv, give, alive)) return;
      if (lv === 1) { const f = free[s.rnd(free.length)]; if (!ford[f]) give(MOVE, [f], tx + s.rnd(300) - 150, ty + s.rnd(300) - 150, -1); return; }   // Easy: one at a time

      /* everybody else moves up together, a stretch at a time, so the line stays a line */
      let moving = 0, spread = 0; for (const f of free) { if (ford[f] === MOVE) moving++; spread = Math.max(spread, far(px(fx[f]), px(fy[f]), cx, cy)); }
      const stop = style === 'line' ? 330 : style === 'swarm' ? 330 : 300, leap = style === 'line' ? 330 : style === 'swarm' ? 620 : 420;
      if (moving * 3 > free.length && s.rnd(8)) return;
      if (D0 <= stop + 40 && seen) { for (const f of free) if (!ford[f] && fnear[f] >= 0) give(shoots(f) ? ATTACK : CHARGE, [f], fnear[f]); return; }
      const by = s.road(cx, cy, tx, ty), at = by ? angle(by[0] - cx, by[1] - cy) : to, go = by ? Math.min(leap, Math.max(150, far(cx, cy, by[0], by[1]))) : Math.min(leap, Math.max(120, D0 - (seen ? stop : 0)));   // a mountain in between? Past it first
      give(MOVE, free, cx + Math.floor(COS[at] * go / 1024), cy + Math.floor(SIN[at] * go / 1024), at);
    }

    /* Iroquois: slip into woods near the enemy, wait there, and strike when somebody comes by. Tired of waiting, move closer */
    function plan(o, free, cx, cy, tx, ty, D0, seen, lv, give, alive) {
      const T = s.tick, TW = s.TW, thick = (i, j) => { let n = 0; for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) if (i + a >= 0 && j + b >= 0 && i + a < TW && j + b < TW) n += s.wood[(j + b) * TW + i + a]; return n; };
      if (am3[o] < 0) { if (T < am2[o]) return false; am3[o] = 0; }
      if (am3[o] === 0 || T >= am2[o]) {
        if (alive < 5 && am3[o] > 0 && (!seen || D0 >= 560) && s.rnd(3) === 0) { am3[o] = -1; am2[o] = T + 900; return false; }   // nobody comes by: go and find them
        if (am3[o] > 0 && seen && D0 < 560 && (alive < 5 || s.rnd(3) === 0)) { am3[o] = 0; am2[o] = T + 300; return false; }   // waited long enough and they are close: go
        let best = -1, bd = 9e9; for (let j = 1; j < TW - 1; j++) for (let i = 1; i < TW - 1; i++) { if (!s.wood[j * TW + i] || thick(i, j) < 6) continue; const x = i * 64 + 32, y = j * 64 + 32, a = far(x, y, tx, ty), b = far(x, y, cx, cy); if (a < 230 || a > D0 + 100 || b > 1500) continue; const d = Math.abs(a - 330) * 2 + b; if (d < bd) { bd = d; best = j * TW + i; } }
        if (best >= 0 && best + 1 === am3[o] && alive > 4) { am2[o] = T + 300; return true; }   // a good place: let the others wear each other out
        if (best < 0 || best + 1 === am3[o]) { am3[o] = 0; am2[o] = T + 300; return false; } am3[o] = best + 1; am2[o] = T + 260 + Math.floor(bd / 5) + (lv === 3 ? 120 : 0) + (alive > 4 ? 420 : 0);
        const i0 = best % TW, j0 = Math.floor(best / TW), spots = []; for (let r = 0; r < 9 && spots.length < free.length; r++) for (let j = j0 - r; j <= j0 + r; j++) for (let i = i0 - r; i <= i0 + r; i++) { if (Math.max(Math.abs(i - i0), Math.abs(j - j0)) !== r || i < 1 || j < 1 || i >= TW - 1 || j >= TW - 1 || !s.wood[j * TW + i] || thick(i, j) < 4) continue; if (spots.every(q => Math.abs(q[0] - i) + Math.abs(q[1] - j) > 2)) spots.push([i, j]); }
        const face = angle(tx - i0 * 64, ty - j0 * 64); free.forEach((f, k) => { const q = spots[k % spots.length]; give(MOVE, [f], q[0] * 64 + 32, q[1] * 64 + 32, face); });
      }
      return true;
    }
    return { think };
  }
  return { create };
});
