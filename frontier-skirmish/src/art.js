/* All the pictures, made in code when the page opens. Nothing is loaded from anywhere.
 * Soldiers, horses and trees are small 3D figures built from rounded shapes. Each pose is turned into a flat picture from
 * eight sides, once, and packed onto one big sheet. After that the game only stamps pictures, which is what makes 1,600 easy.
 * Cloth that takes the army's color is painted in KEY (a purple nothing else uses). The drawing code swaps it for the color. */
(function (root) {
  'use strict';
  const KEY = [1, 0, 1], SY = 0.6, SZ = 0.8, TAU = Math.PI * 2;   // SY, SZ: how the angled view squashes the ground and heights
  const hex = h => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];
  const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

  /* ---------- a figure: a list of triangles, x forward, y right, z up ---------- */
  function Figure() { this.v = []; this.tip = 0; this.up = 0; }
  const FP = Figure.prototype;
  FP.push = function (p, n, c) { this.v.push(p[0], p[1], p[2], n[0], n[1], n[2], c[0], c[1], c[2]); };
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], len = a => Math.hypot(a[0], a[1], a[2]), unit = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  FP.limb = function (p, q, r0, r1, c, sides = 8) {   // a rounded stick
    const d = unit(sub(q, p)), u = unit(cross(d, Math.abs(d[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1])), w = cross(d, u), rings = [];
    const ring = (o, r, tilt) => { const a = []; for (let i = 0; i <= sides; i++) { const t = i / sides * TAU, n = add([u[0] * Math.cos(t), u[1] * Math.cos(t), u[2] * Math.cos(t)], w, Math.sin(t)); a.push([add(o, n, r), unit(add(n, d, tilt))]); } rings.push(a); };
    ring(add(p, d, -r0 * 0.9), r0 * 0.35, -2); ring(add(p, d, -r0 * 0.5), r0 * 0.85, -0.6); ring(p, r0, 0); ring(q, r1, 0); ring(add(q, d, r1 * 0.5), r1 * 0.85, 0.6); ring(add(q, d, r1 * 0.9), r1 * 0.35, 2);
    for (let k = 0; k + 1 < rings.length; k++) for (let i = 0; i < sides; i++) { const A = rings[k][i], B = rings[k][i + 1], C = rings[k + 1][i], D = rings[k + 1][i + 1]; for (const X of [A, B, C, B, D, C]) this.push(X[0], X[1], c); }
    return this;
  };
  FP.ball = function (o, rx, ry, rz, c, n = 8, pitch = 0) {
    const cp = Math.cos(pitch), sp = Math.sin(pitch), at = (i, j) => { const a = i / n * TAU, b = (j / (n / 2) - 0.5) * Math.PI, x = Math.cos(b) * Math.cos(a), y = Math.cos(b) * Math.sin(a), z = Math.sin(b), X = x * rx, Z = z * rz, nx = x / rx, nz = z / rz; return [[o[0] + X * cp - Z * sp, o[1] + y * ry, o[2] + X * sp + Z * cp], unit([nx * cp - nz * sp, y / ry, nx * sp + nz * cp])]; };
    for (let j = 0; j < n / 2; j++) for (let i = 0; i < n; i++) { const A = at(i, j), B = at(i + 1, j), C = at(i, j + 1), D = at(i + 1, j + 1); for (const X of [A, B, C, B, D, C]) this.push(X[0], X[1], c); }
    return this;
  };
  function bend(a, b, l, way) {   // where the elbow or knee goes
    const d = sub(b, a), n = len(d), h = Math.sqrt(Math.max(0, l * l - n * n / 4)), u = unit(d), k = way[0] * u[0] + way[1] * u[1] + way[2] * u[2], s = unit(add(way, u, -k)); return add(add(a, d, 0.5), s, h);
  }
  FP.arm = function (s, h, c, cuff, skin, out) { const e = bend(s, h, 6.4, [-0.5, out * 0.8, -0.8]); this.limb(s, e, 1.9, 1.6, c, 7).limb(e, add(e, sub(h, e), 0.72), 1.5, 1.5, c, 7).limb(add(e, sub(h, e), 0.7), add(e, sub(h, e), 0.86), 1.85, 1.75, cuff, 7).ball(h, 1.4, 1.4, 1.5, skin, 6); };
  FP.leg = function (h, f, c, boot, l = 7.9) { const k = bend(h, add(f, [0, 0, 1]), l, [1, 0, 0.2]); this.limb(h, k, 2.4, 1.9, c, 7).limb(k, add(k, sub(f, k), 0.9), 1.9, 1.4, boot, 7).limb(add(f, [-0.6, 0, 1]), add(f, [2.6, 0, 0.9]), 1.3, 1, boot, 6); };
  FP.tilt = function (ang, dz, da = 0, roll = 0) {   // lean the whole figure back, for falling and lying
    const c = Math.cos(ang), s = Math.sin(ang), cr = Math.cos(roll), sr = Math.sin(roll), v = this.v; for (let i = 0; i < v.length; i += 9) for (const k of [0, 3]) { const a = v[i + k], z = v[i + k + 2]; let A = a * c - z * s, Z = a * s + z * c; const b = v[i + k + 1]; if (k === 0) { A += da; Z += dz; } v[i + k] = A * cr - b * sr; v[i + k + 1] = A * sr + b * cr; v[i + k + 2] = Z; } return this;
  };

  /* ---------- people ---------- */
  const C = { skin: hex('#d9a27c'), hair: hex('#4a2f1e'), black: hex('#23211f'), white: hex('#efe9da'), cream: hex('#d9ccae'), wood: hex('#6d4526'), steel: hex('#a9b2b8'), bright: hex('#dfe6ea'), gold: hex('#e2b64a'), brown: hex('#5a3d26'), leather: hex('#7b5434'), drum: hex('#b9793f') };
  function head(F, z, a, kind, kit, dip = 0) {
    F.ball([a + 0.3, 0, z], 2.7, 2.6, 3.1, C.skin); F.ball([a - 1, 0, z + 0.7], 2.6, 2.75, 2.7, C.hair); F.limb([a - 2.8, 0, z - 0.4], [a - 3.6, 0, z - 4], 0.8, 0.5, C.hair, 5);
    if (kind === 'tricorne' || kind === 'officer') {
      const hat = kit.hat || C.black, z1 = z + 2.6 - dip; F.ball([a - 0.2, 0, z1 + 1], 3, 3, 2.4, hat);
      const e = kind === 'officer' ? C.gold : C.white, P = [[a + 4.8, 0, z1 + 0.5], [a - 2.8, 4.1, z1 + 1.6], [a - 2.8, -4.1, z1 + 1.6]];
      for (let i = 0; i < 3; i++) { const p = P[i], q = P[(i + 1) % 3]; F.limb(p, q, 0.95, 0.95, hat, 6); F.limb(add(p, [0, 0, 1.05]), add(q, [0, 0, 1.05]), 0.32, 0.32, e, 5); }
      if (kind === 'officer') F.limb([a - 1.5, -3.6, z1 + 2], [a - 4.5, -4.4, z1 + 6], 1.1, 0.7, C.white, 6); else F.ball([a + 0.8, -3.7, z1 + 2], 0.9, 0.9, 0.9, KEY, 5);
    } else if (kind === 'helmet') { F.ball([a, 0, z + 1.9], 3.4, 3.3, 3.4, C.steel); F.ball([a, 0, z + 1.6], 5.4, 4, 0.8, C.steel, 10, 0.08); F.limb([a + 2.6, 0, z + 4], [a - 3, 0, z + 4], 0.55, 0.55, C.bright, 5); }
  }
  function body(F, kit, o) {   // o: lean, bob, feet, hands, coat color, extras
    const z = o.bob || 0, l = o.lean || 0, coat = o.coat || KEY, cuff = o.cuff || kit.cuff;
    if (!o.riding) {
      F.leg([0, 2.1, 15 + z], o.fr, kit.legs, kit.boots); F.leg([0, -2.1, 15 + z], o.fl, kit.legs, kit.boots);
      F.limb([-2.2, 1.9, 14.5 + z], [-4.2 - l * 0.2, 2.6, 8.5 + z], 2, 1.2, coat, 7); F.limb([-2.2, -1.9, 14.5 + z], [-4.2 - l * 0.2, -2.6, 8.5 + z], 2, 1.2, coat, 7);   // coat tails
    }
    const t0 = [0, 0, 15.6 + z], t1 = [l, 0, 24.4 + z];
    F.limb(t0, t1, 3.6, 4.1, coat, 10); F.ball([l, 0, 24.8 + z], 3.5, 5.2, 2.4, coat);
    if (o.armor) { F.limb([l * 0.3 + 0.2, 0, 17.5 + z], [l + 0.3, 0, 24.6 + z], 4.1, 4.6, C.steel, 10); F.limb([l * 0.3 + 0.2, 0, 16.6 + z], [l * 0.3 + 0.2, 0, 17.2 + z], 4.5, 4.4, C.leather, 10); }
    else {
      F.limb([3.4 + l * 0.2, 2.6, 16.8 + z], [l + 3.3, -3, 25.4 + z], 0.75, 0.75, kit.belt, 5); if (!o.sash) F.limb([3.4 + l * 0.2, -2.6, 16.8 + z], [l + 3.3, 3, 25.4 + z], 0.75, 0.75, kit.belt, 5);
      F.limb([-3.4 + l * 0.2, 2.6, 16.8 + z], [l - 3.4, -3, 25.4 + z], 0.75, 0.75, kit.belt, 5); F.limb([l + 2.6, 0, 26.2 + z], [l + 1.6, 0, 27.6 + z], 1.5, 1.3, C.white, 6);
      if (o.pack) { F.ball([l * 0.7 - 5.2, 0, 21.5 + z], 2.1, 3.7, 3.2, C.leather, 8); F.limb([l * 0.7 - 5.2, -3.8, 25.2 + z], [l * 0.7 - 5.2, 3.8, 25.2 + z], 1.4, 1.4, C.cream, 6); }
    }
    if (o.sash) F.limb([0.4, 0, 16 + z], [0.4, 0, 16.9 + z], 4.1, 4.1, hex('#b3262e'), 10);
    if (o.gold) { F.ball([l, 4.9, 26 + z], 1.7, 1.7, 0.9, C.gold, 6); F.ball([l, -4.9, 26 + z], 1.7, 1.7, 0.9, C.gold, 6); }
    F.arm([l, 4.7, 24.9 + z], add(o.hr, [0, 0, z]), coat, cuff, C.skin, 1); F.arm([l, -4.7, 24.9 + z], add(o.hl, [0, 0, z]), coat, cuff, C.skin, -1);
    head(F, 30.6 + z, l * 1.15 + 0.3, o.hat || kit.hat3, kit);
  }
  function musket(F, p, q) { const d = unit(sub(q, p)), at = k => add(p, d, k); F.limb(at(0), at(6), 1.25, 0.95, C.wood, 6).limb(at(6), at(21), 0.85, 0.7, C.wood, 6).limb(add(at(8), [0, 0, 0.6]), add(at(25), [0, 0, 0.45]), 0.55, 0.5, C.steel, 5).limb(at(25), at(32), 0.45, 0.2, C.bright, 5); }
  const step6 = (p, big) => { const a = p / 6 * TAU, f = t => [Math.sin(t) * big, 0, Math.max(0, Math.cos(t)) * big * 0.42]; const r = f(a), l = f(a + Math.PI); return { fr: [r[0], 2.1, r[2]], fl: [l[0], -2.1, l[2]], bob: Math.abs(Math.cos(a)) * big * 0.1 - 0.4, sw: Math.sin(a) }; };
  const feet = { fr: [-0.6, 2.4, 0], fl: [0.6, -2.4, 0] }, wide = { fr: [-6, 2.4, 0], fl: [5, -2, 0] };

  /* every pose of every kind of soldier. Names of poses are shared, so the drawing code never cares who it is drawing */
  function foot(kind, kit, pose, k) {
    const F = new Figure(), P = { pack: kind === 'musket', coat: kit.coat }; let gun = null, pole = null, sword = null, sticks = null;
    if (kind === 'officer') { P.hat = 'officer'; P.sash = 1; P.gold = 1; } if (kind === 'drummer') P.cuff = C.gold; if (kind === 'pike') { P.armor = 1; P.hat = 'helmet'; }
    const dead = pose === 'dead' || pose === 'fall';
    if (pose === 'walk' || pose === 'run') { const g = step6(k, pose === 'run' ? 8.6 : 5.6); Object.assign(P, g, { lean: pose === 'run' ? 3 : 0.6 }); }
    else if (pose === 'aim' || pose === 'fire' || pose === 'fight') Object.assign(P, wide, { lean: pose === 'fight' ? (k ? 4.2 : 0.5) : 1.2 }); else if (dead) Object.assign(P, { fr: [k ? 4 : -2, 5, 0], fl: [k ? -3 : 3, -4.4, 0], lean: -1 }); else Object.assign(P, feet, { lean: 0 });
    const L = P.lean || 0, sw = P.sw || 0;
    if (kind === 'musket') {
      if (pose === 'aim' || pose === 'fire') { const r = pose === 'fire' ? -1.6 : 0; gun = [[-1.5 + r, 3, 25.6], [25, 1.4, 27.2 + (r ? 1.6 : 0)]]; P.hr = [4 + r, 3, 25]; P.hl = [12 + r, 1.8, 25.6]; }
      else if (pose === 'load') { const h = [23, 29, 34][k]; gun = [[7, 1, 0.6], [6, 1.5, 27]]; P.hl = [7, -0.4, 20]; P.hr = [6, 2, h]; F.limb([6.3, 1.9, h - 10], [6.1, 1.9, h + 1.5], 0.35, 0.35, C.steel, 5); }
      else if (pose === 'fight' || pose === 'run') { const r = pose === 'fight' && k ? 8 : 0; gun = pose === 'run' ? [[-5, 4, 14], [18, -1.5, 26]] : [[-6 + r, 4.4, 17], [19 + r, 0.5, 21.5]]; P.hr = pose === 'run' ? [0, 4, 16.5] : [-1 + r, 4.2, 18]; P.hl = pose === 'run' ? [8.5, 0.4, 21] : [8 + r, 2.4, 20]; }
      else if (dead) { P.hr = [1, 13, 20]; P.hl = [-1, -12, 26]; if (pose === 'dead') gun = [[-10, 13, 1], [-7, 13.5, 27]]; else gun = [[4, 7, 14], [10, 9, 38]]; }
      else { gun = [[3.4, -4.6, 13.6], [-2.6, -5, 40]]; P.hl = [4, -4.6, 15.6]; P.hr = [1 + sw * 5, 5.6, 14 + Math.abs(sw)]; }
    } else if (kind === 'officer') {
      const f = pose === 'fight'; P.hl = f ? [-3, -8, 17] : [0.5 - sw * 4, -5.8, 14.5]; P.hr = f ? (k ? [12, 2, 24] : [4, 6, 32]) : pose === 'aim' ? [7, 7, 34] : pose === 'run' ? [6, 6, 30] : [3, 6.4, 18]; if (dead) { P.hr = [2, 12, 24]; P.hl = [1, -11, 18]; }
      sword = f && k ? [[12, 2, 24], [27, 0, 23]] : f || pose === 'run' ? [P.hr, add(P.hr, [5, 1, 14])] : pose === 'aim' ? [P.hr, add(P.hr, [9, 0, 11])] : dead ? [[2, 13, 24], [6, 17, 38]] : [P.hr, add(P.hr, [-2.4, 0.5, 15])];
    } else if (kind === 'drummer') {
      const b = k % 2 ? 1 : 0; if (!dead) { F.limb([6.5, -2.4, 12.4 + (P.bob || 0)], [7.6, -2, 18.8 + (P.bob || 0)], 4.3, 4.3, KEY, 12); F.limb([7.6, -2, 18.6 + (P.bob || 0)], [7.7, -2, 19.2 + (P.bob || 0)], 4.7, 4.6, C.white, 12); F.limb([6.3, -2.4, 11.8 + (P.bob || 0)], [6.4, -2.4, 12.4 + (P.bob || 0)], 4.7, 4.6, C.white, 12); } else F.limb([9, 11, 3], [9, 11, 10], 4.3, 4.3, C.drum, 12);
      P.hr = dead ? [1, 12, 22] : [6, 3.6, 21 + b * 3.4]; P.hl = dead ? [0, -12, 25] : [5.4, -6.6, 24.4 - b * 3.4]; if (!dead) sticks = [[P.hr, [10, 0.4, 20.6 + b * 4]], [P.hl, [10, -4, 24.6 - b * 4]]];
    } else if (kind === 'flag') {
      P.hr = dead ? [1, 12, 22] : [5.4, 2.4, 22]; P.hl = dead ? [1, -12, 22] : [5.2, -1.4, 17]; const tip = pose === 'run' ? 8 : pose === 'fight' ? 12 : 2; pole = dead ? [[-4, 12, 2], [2, 15, 46]] : [[4.6, 0.6, 10], [6 + tip * 0.6, 0.9, 58]];
    } else if (kind === 'pike') {
      if (pose === 'fight' || pose === 'aim') { const r = pose === 'fight' && k ? 9 : 0; pole = [[-14 + r, 4.4, 17], [32 + r, 0.6, 22]]; P.hr = [-3 + r, 4, 18]; P.hl = [8 + r, 2.4, 19.4]; }
      else if (pose === 'run') { pole = [[-14, 5, 14], [28, -1, 34]]; P.hr = [-2, 4.6, 18]; P.hl = [8, 1.4, 23]; }
      else if (dead) { P.hr = [1, 13, 20]; P.hl = [-1, -12, 26]; pole = [[-6, 13, -4], [-2, 15, 42]]; }
      else { pole = [[3.6, 5.6, pose === 'walk' ? 6 : 0.5], [1.5, 6.4, 52]]; P.hr = [4, 5.6, 20]; P.hl = [0.5 - sw * 4, -5.8, 14.5]; }
    }
    body(F, kit, P); const z = P.bob || 0, up = q => dead ? q : [q[0], q[1], q[2] + z];
    if (gun) musket(F, up(gun[0]), up(gun[1])); if (sword) { F.limb(up(sword[0]), up(sword[1]), 0.6, 0.3, C.bright, 5); F.ball(up(sword[0]), 1.5, 1.5, 1.2, C.gold, 6); }
    if (sticks) for (const s of sticks) F.limb(up(s[0]), up(s[1]), 0.45, 0.45, C.wood, 5);
    if (pole) { const a = up(pole[0]), b = up(pole[1]); F.limb(a, b, 0.75, 0.6, C.wood, 6); const d = unit(sub(b, a)); if (kind === 'pike') F.limb(b, add(b, d, 5), 1.1, 0.15, C.bright, 6); else { F.limb(b, add(b, d, 2.6), 0.9, 0.2, C.gold, 6); banner(F, b, d, k, dead); } }
    if (pose === 'fall') F.tilt(0.85, 1.5, 4); if (pose === 'dead') F.tilt(1.52, 4.2, 15, k ? 0.5 : -0.35);
    return F;
  }
  function banner(F, top, d, k, flat) {   // army color, a pale band and a corner patch
    const W = 26, H = 17, nx = 9, ny = 6, ph = k / 6 * TAU, at = (i, j) => { const u = i / nx, w = flat ? 0 : Math.sin(u * 5.2 - ph) * 2.6 * u; return add(add(top, d, -j / ny * H - 0.6 - u * u * (flat ? 0 : 3)), [-u * W * (flat ? 0.2 : 0.93), w + (flat ? u * W * 0.9 : u * 4), 0]); };
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
      const A = at(i, j), B = at(i + 1, j), E = at(i, j + 1), D = at(i + 1, j + 1); let n = unit(cross(sub(B, A), sub(E, A))); if (n[1] < 0) n = n.map(v => -v);
      const c = i < 4 && j < 3 ? (i === 1 || i === 2) && j === 1 ? C.gold : C.white : j === 4 ? C.white : KEY; for (const X of [A, B, E, B, D, E]) F.push(X, unit(add(n, [0.3, 0, 0.7])), c);
    }
  }
  function horse(kit, pose, k) {
    const F = new Figure(), hide = [hex('#6b4329'), hex('#7d5535'), hex('#4b3224')][0], dark = hex('#2a1c14'), gallop = pose === 'run' || pose === 'fight', big = pose === 'run' ? 11 : pose === 'walk' ? 6 : pose === 'fight' ? 5 : 0, ph = k / 6 * TAU, b = big ? Math.sin(ph * (gallop ? 1 : 2)) * big * 0.12 : 0;
    const leg = (a, s, t, back) => { const x = big ? Math.sin(ph + t) * big : 0, up = big ? Math.max(0, Math.cos(ph + t)) * big * 0.55 : 0, h = [a, s, 18 + b], f = [a + x + (back ? -1 : 1), s, up], kn = bend(h, f, 9.6, [back ? -1 : 1, 0, 0]); F.limb(h, kn, back ? 3.6 : 2.9, 1.6, hide, 7).limb(kn, f, 1.5, 1.1, hide, 6).ball([f[0] + 0.4, s, f[2] + 0.7], 1.7, 1.5, 1.1, dark, 6); };
    const T = gallop ? [0, 0.7, 2.6, 3.3] : [0, Math.PI, Math.PI * 1.5, Math.PI * 0.5];
    leg(10, 3, T[0]); leg(10, -3, T[1]); leg(-11, 3.2, T[2], 1); leg(-11, -3.2, T[3], 1);
    F.limb([-10, 0, 21.5 + b], [9.5, 0, 21.5 + b], 6.3, 5.8, hide, 10); F.ball([-12, 0, 22 + b], 5.4, 5.6, 6, hide, 10); F.ball([11.5, 0, 21.5 + b], 4.6, 4.9, 6, hide, 10);
    const n = pose === 'run' ? 1 : 0; F.limb([12, 0, 24 + b], [19 + n * 2, 0, 33.5 + b - n * 2], 4.3, 2.8, hide, 8); F.limb([19 + n * 2, 0, 34.4 + b - n * 2], [26 + n * 3, 0, 29.6 + b - n], 2.8, 1.7, hide, 8); F.limb([20 + n * 2, 1.4, 36.4 + b - n * 2], [20 + n * 2, 1.8, 38.6 + b - n * 2], 0.8, 0.3, hide, 5); F.limb([20 + n * 2, -1.4, 36.4 + b - n * 2], [20 + n * 2, -1.8, 38.6 + b - n * 2], 0.8, 0.3, hide, 5);
    F.limb([10.5, 0, 29.5 + b], [17.6 + n * 2, 0, 37 + b - n * 2], 1.7, 1.2, dark, 6); F.limb([-16.5, 0, 24 + b], [-22 - n * 4, 0, 15 + b + n * 6], 1.8, 1, dark, 6); F.limb([22 + n * 2, 0, 33.4 + b - n * 2], [6, 3, 32 + b], 0.35, 0.35, dark, 4);
    F.ball([-2, 0, 25 + b], 7.6, 6.5, 3.4, KEY, 10); F.ball([-1, 0, 28 + b], 5, 4, 1.6, C.leather, 8);   // saddle cloth and saddle
    const z = 11.5 + b, l = gallop ? 3 : 0.6; for (const s of [1, -1]) { const kn = [5, s * 6.2, 24.5 + b]; F.limb([0, s * 2.6, 28 + b], kn, 2.5, 2.1, kit.legs, 7).limb(kn, [2.4, s * 6.8, 15.5 + b], 2, 1.6, C.black, 7).limb([2.2, s * 6.8, 15 + b], [5, s * 6.8, 14.8 + b], 1.3, 1, C.black, 6); }
    const cut = pose === 'fight' ? (k % 2 ? [13, 8, 15] : [2, 7, 35]) : pose === 'run' ? [8, 6.6, 31] : [4, 7, 19];
    body(F, kit, { riding: 1, lean: l, bob: z, hr: cut, hl: [8, -1.5, 19], hat: 'tricorne', coat: kit.coat });
    const h = add(cut, [0, 0, z]), e = pose === 'fight' ? (k % 2 ? [13, 6, -5] : [-6, 2, 13]) : pose === 'run' ? [12, 1, 9] : [-3, 1, 15]; F.limb(h, add(h, e), 0.65, 0.3, C.bright, 5); F.ball(h, 1.5, 1.5, 1.2, C.gold, 6);
    return F;
  }
  function deadHorse(kit) { const F = horse(kit, 'stand', 0), v = F.v; for (let i = 0; i < v.length; i += 9) for (const k of [0, 3]) { const b = v[i + k + 1], z = v[i + k + 2]; v[i + k + 1] = z - (k ? 0 : 20); v[i + k + 2] = -b + (k ? 0 : 6.4); if (k === 0 && v[i + 2] < 0) v[i + 2] = 0; } return F; }

  function tree(n) {
    const F = new Figure(); let s = n * 7919 + 13; const R = () => (s = (s * 16807) % 2147483647) / 2147483647, bark = hex('#574230');
    if (n < 4) {
      const h = 34 + R() * 12; F.limb([0, 0, 0], [R() * 4 - 2, 0, h], 4, 2.4, bark, 8); for (let i = 0; i < 4; i++) { const a = R() * TAU; F.limb([0, 0, h * 0.6], [Math.cos(a) * 16, Math.sin(a) * 16, h + 8], 1.8, 1, bark, 6); }
      const g = [hex('#4f6f33'), hex('#5d7c36'), hex('#44632f'), hex('#78833a')][n];
      for (let i = 0; i < 190; i++) { const a = R() * TAU, r = Math.sqrt(R()) * 27, z = h + 2 + R() * 40 * Math.sqrt(1 - r * r / 900), q = 2.6 + R() * 3.4; F.ball([Math.cos(a) * r, Math.sin(a) * r, z], q * 1.25, q * 1.25, q * 0.8, mix(mix(g, hex('#26391f'), Math.max(0, 0.75 - (z - h) / 40)), R() < 0.55 ? hex('#a3b25c') : hex('#35502a'), R() * 0.42), 5); }
    } else {
      F.limb([0, 0, 0], [0, 0, 30], 3.2, 2, bark, 8); const g = n === 4 ? hex('#35543a') : hex('#40603a');
      for (let i = 0; i < 7; i++) { const z = 16 + i * 10, r = 21 - i * 2.7; for (let j = 0; j < 10; j++) { const a = j / 10 * TAU + i + R() * 0.4; F.limb([0, 0, z + 7], [Math.cos(a) * r, Math.sin(a) * r, z - 2 + R() * 3], 3.4, 1.4, mix(g, hex('#6d8a50'), R() * 0.45), 5); } } F.limb([0, 0, 82], [0, 0, 93], 2.4, 0.4, g, 6);
    }
    return F;
  }

  /* ---------- pack every pose, from every side, onto one sheet ---------- */
  const POSES = { stand: 1, walk: 6, run: 6, aim: 1, fire: 1, load: 3, fight: 2, fall: 1, dead: 2 };
  const frames = (kind, pose) => pose === 'stand' && (kind === 'flag' || kind === 'drummer') ? 6 : POSES[pose];   // flags wave and drums beat while standing
  const SIDES = [0, 1, 2, 6, 7];   // the other three are these mirrored
  function plan(kit) {
    const list = [];
    for (const kind of ['musket', 'officer', 'drummer', 'flag', 'pike', 'horse']) for (const pose in POSES) for (let k = 0; k < frames(kind, pose); k++) {
      if ((pose === 'load' || pose === 'fire') && kind !== 'musket') continue; if (pose === 'aim' && kind === 'horse') continue;
      const F = kind === 'horse' ? (pose === 'dead' || pose === 'fall' ? deadHorse(kit) : horse(kit, pose, k)) : foot(kind, kit, pose, k); for (const s of SIDES) list.push({ key: kind + '/' + pose + '/' + k + '/' + s, F, th: s * TAU / 8 });
    }
    for (let n = 0; n < 6; n++) list.push({ key: 'tree/' + n, F: tree(n), th: 0.6 });
    return list;
  }
  const VS = 'attribute vec3 p;attribute vec3 n;attribute vec3 c;varying vec3 N;varying vec3 K;varying float H;void main(){gl_Position=vec4(p,1.);N=n;K=c;}';
  const FS = 'precision highp float;varying vec3 N;varying vec3 K;void main(){vec3 n=normalize(N);float d=max(0.,dot(n,normalize(vec3(-.55,-.62,.56))));float r=smoothstep(.02,.55,n.z);gl_FragColor=vec4(min(vec3(1.),K*(.5+.68*d)*mix(.42,1.,r)),1.);}';

  /* answers { canvas, at: {key: {u,v,w,h,ox,oy}}, size }. Sizes in the list are pixels at zoom 1 */
  function sheet(kit, scale) {
    const list = plan(kit), W = 2048, pad = 3;
    for (const e of list) {   // turn, squash to the angled view, and measure
      const c = Math.cos(e.th), s = Math.sin(e.th), v = e.F.v, soft = e.key[0] === 't' ? 1 : 0, o = new Float32Array(v.length); let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
      for (let i = 0; i < v.length; i += 9) {
        const X = v[i] * c - v[i + 1] * s, Y = v[i] * s + v[i + 1] * c, Z = v[i + 2], nX = v[i + 3] * c - v[i + 4] * s, nY = v[i + 3] * s + v[i + 4] * c, nZ = v[i + 5], sx = X, sy = Y * SY - Z * SZ;
        o[i] = sx; o[i + 1] = sy; o[i + 2] = Y * SZ + Z * SY; o[i + 3] = nX; o[i + 4] = nY * SY - nZ * SZ; o[i + 5] = nY * SZ + nZ * SY + soft; o[i + 6] = v[i + 6]; o[i + 7] = v[i + 7]; o[i + 8] = v[i + 8];
        if (sx < x0) x0 = sx; if (sx > x1) x1 = sx; if (sy < y0) y0 = sy; if (sy > y1) y1 = sy;
      }
      e.o = o; e.x0 = x0 - 0.5; e.y0 = y0 - 0.5; e.w = Math.ceil((x1 - x0 + 1) * scale); e.h = Math.ceil((y1 - y0 + 1) * scale);
    }
    list.sort((a, b) => b.h - a.h); let x = pad, y = pad, row = 0; for (const e of list) { if (x + e.w + pad > W) { x = pad; y += row + pad; row = 0; } e.x = x; e.y = y; x += e.w + pad; row = Math.max(row, e.h); }
    const H = Math.pow(2, Math.ceil(Math.log2(y + row + 260))), cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const gl = cv.getContext('webgl', { antialias: true, alpha: true, premultipliedAlpha: true, preserveDrawingBuffer: true }); if (!gl) throw new Error('no-webgl');
    const pr = gl.createProgram(); for (const [t, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]]) { const sh = gl.createShader(t); gl.shaderSource(sh, src); gl.compileShader(sh); gl.attachShader(pr, sh); } gl.linkProgram(pr); gl.useProgram(pr);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); ['p', 'n', 'c'].forEach((n, i) => { const l = gl.getAttribLocation(pr, n); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 3, gl.FLOAT, false, 36, i * 12); });
    gl.viewport(0, 0, W, H); gl.enable(gl.DEPTH_TEST); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); const at = {};
    for (const e of list) {
      const o = e.o; for (let i = 0; i < o.length; i += 9) { o[i] = ((o[i] - e.x0) * scale + e.x) / W * 2 - 1; o[i + 1] = 1 - ((o[i + 1] - e.y0) * scale + e.y) / H * 2; o[i + 2] = -o[i + 2] / 400; }
      gl.bufferData(gl.ARRAY_BUFFER, o, gl.STREAM_DRAW); gl.drawArrays(gl.TRIANGLES, 0, o.length / 9); at[e.key] = { x: e.x, y: e.y, w: e.w, h: e.h, ox: e.x0, oy: e.y0, lw: e.w / scale, lh: e.h / scale }; e.o = null;
    }
    const out = document.createElement('canvas'); out.width = W; out.height = H; const g = out.getContext('2d'); g.drawImage(cv, 0, 0); const lose = gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext();
    /* soft things: smoke, muzzle flash, shadow, grass tufts */
    let ex = pad; const ey = H - 256; const put = (key, w, h, lw, lh, ox, oy, f) => { g.save(); g.translate(ex, ey); g.beginPath(); g.rect(0, 0, w, h); g.clip(); f(g); g.restore(); at[key] = { x: ex, y: ey, w, h, ox, oy, lw, lh }; ex += w + pad; };
    for (let n = 0; n < 4; n++) put('smoke/' + n, 128, 128, 1, 1, -0.5, -0.5, g => { for (let i = 0; i < 34; i++) { const a = Math.random() * TAU, r = Math.pow(Math.random(), 0.7) * 34, q = 14 + Math.random() * 14, X = 64 + Math.cos(a) * r, Y = 64 + Math.sin(a) * r, l = 196 + Math.random() * 44 - (Y - 64) * 0.5, gr = g.createRadialGradient(X, Y, 0, X, Y, q); gr.addColorStop(0, `rgba(${l | 0},${l | 0},${l * 0.97 | 0},.2)`); gr.addColorStop(1, `rgba(${l | 0},${l | 0},${l * 0.97 | 0},0)`); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); } });
    put('flash', 48, 48, 24, 24, -12, -12, g => { const gr = g.createRadialGradient(24, 24, 0, 24, 24, 24); gr.addColorStop(0, 'rgba(255,250,214,1)'); gr.addColorStop(0.3, 'rgba(255,205,90,.95)'); gr.addColorStop(0.65, 'rgba(240,120,30,.4)'); gr.addColorStop(1, 'rgba(220,80,20,0)'); g.fillStyle = gr; g.fillRect(0, 0, 48, 48); });
    put('shadow', 96, 48, 30, 12, -7, -6, g => { g.scale(1, 0.5); const gr = g.createRadialGradient(34, 48, 0, 44, 48, 46); gr.addColorStop(0, 'rgba(16,20,10,.62)'); gr.addColorStop(0.5, 'rgba(16,20,10,.36)'); gr.addColorStop(1, 'rgba(16,20,10,0)'); g.fillStyle = gr; g.fillRect(0, 0, 96, 96); });
    for (let n = 0; n < 5; n++) put('tuft/' + n, 48, 40, 18, 15, -9, -13, g => { for (let i = 0; i < 16; i++) { const X = 10 + Math.random() * 28, l = 12 + Math.random() * 20, t = Math.random(); g.strokeStyle = n === 3 ? `rgb(${150 + t * 40 | 0},${140 + t * 30 | 0},${80 + t * 20 | 0})` : `rgb(${70 + t * 60 | 0},${96 + t * 44 | 0},${40 + t * 24 | 0})`; g.lineWidth = 1.6; g.beginPath(); g.moveTo(X, 37); g.quadraticCurveTo(X + (X - 24) * 0.2, 37 - l * 0.6, X + (X - 24) * 0.6 + Math.random() * 4, 37 - l); g.stroke(); if (n === 4 && i % 3 === 0) { g.fillStyle = ['#f1e4b4', '#e6c14e', '#d9dfe8'][i % 3 + (i % 2)] || '#f1e4b4'; g.beginPath(); g.arc(X + (X - 24) * 0.6, 37 - l, 2.6, 0, 7); g.fill(); } } });
    for (let n = 0; n < 2; n++) put('rock/' + n, 48, 36, 16, 12, -8, -9, g => { for (const [x, y, r, l] of n ? [[22, 22, 11, 128], [34, 26, 7, 112]] : [[24, 21, 13, 136]]) { const gr = g.createRadialGradient(x - r * 0.4, y - r * 0.6, 1, x, y, r * 1.2); gr.addColorStop(0, `rgb(${l + 52},${l + 48},${l + 36})`); gr.addColorStop(1, `rgb(${l - 54},${l - 54},${l - 56})`); g.fillStyle = gr; g.beginPath(); g.ellipse(x, y, r, r * 0.72, 0.1, 0, 7); g.fill(); } });
    put('dot', 8, 8, 1, 1, 0, 0, g => { g.fillStyle = '#fff'; g.fillRect(0, 0, 8, 8); });
    return { canvas: out, at, W, H };
  }

  /* fine grass (red), gravel (green) and slow patches (blue), made to repeat without a seam */
  function detail() {
    const N = 512, cv = document.createElement('canvas'); cv.width = cv.height = N; const g = cv.getContext('2d'), layer = f => { g.globalCompositeOperation = 'source-over'; g.fillStyle = '#808080'; g.fillRect(0, 0, N, N); f(); return g.getImageData(0, 0, N, N).data; }, wrap = (x, y, r, f) => { for (const a of [0, N, -N]) for (const b of [0, N, -N]) if (x + a > -r && x + a < N + r && y + b > -r && y + b < N + r) f(x + a, y + b); };
    const grass = layer(() => { for (let i = 0; i < 15000; i++) { const x = Math.random() * N, y = Math.random() * N, l = 5 + Math.random() * 9, k = Math.random() * 5 - 2.5, t = Math.random(); g.strokeStyle = t > 0.5 ? `rgba(255,255,255,${0.1 + Math.random() * 0.2})` : `rgba(0,0,0,${0.1 + Math.random() * 0.2})`; g.lineWidth = 1 + Math.random(); wrap(x, y, 14, (X, Y) => { g.beginPath(); g.moveTo(X, Y); g.lineTo(X + k, Y - l); g.stroke(); }); } });
    const dirt = layer(() => { for (let i = 0; i < 5200; i++) { const x = Math.random() * N, y = Math.random() * N, r = 0.6 + Math.pow(Math.random(), 4) * 5, t = Math.random() > 0.5; wrap(x, y, 8, (X, Y) => { g.fillStyle = t ? `rgba(255,255,255,${0.08 + Math.random() * 0.1})` : `rgba(0,0,0,${0.08 + Math.random() * 0.12})`; g.beginPath(); g.ellipse(X, Y, r * 1.4, r, 0, 0, 7); g.fill(); }); } });
    const slow = layer(() => { for (let i = 0; i < 260; i++) { const x = Math.random() * N, y = Math.random() * N, r = 16 + Math.random() * 60, t = Math.random() > 0.5 ? 255 : 0; wrap(x, y, r, (X, Y) => { const q = g.createRadialGradient(X, Y, 0, X, Y, r); q.addColorStop(0, `rgba(${t},${t},${t},.17)`); q.addColorStop(1, `rgba(${t},${t},${t},0)`); g.fillStyle = q; g.fillRect(X - r, Y - r, r * 2, r * 2); }); } });
    const o = g.createImageData(N, N); for (let i = 0; i < o.data.length; i += 4) { o.data[i] = grass[i]; o.data[i + 1] = dirt[i]; o.data[i + 2] = slow[i]; o.data[i + 3] = 255; } g.putImageData(o, 0, 0); return cv;
  }

  /* the color of the whole field, seen from straight above. See-through amount = how bare the ground is */
  function ground(sim) {
    const N = 512, cv = document.createElement('canvas'); cv.width = cv.height = N; const g = cv.getContext('2d'), im = g.createImageData(N, N), d = im.data, T = sim.TW, n1 = T + 1, K = T / N, hash = (x, y) => { let h = (x * 374761393 + y * 668265263 + sim.seed) | 0; h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
    const noise = (x, y) => { const a = Math.floor(x), b = Math.floor(y), u = x - a, v = y - b, s = u * u * (3 - 2 * u), t = v * v * (3 - 2 * v); return (hash(a, b) * (1 - s) + hash(a + 1, b) * s) * (1 - t) + (hash(a, b + 1) * (1 - s) + hash(a + 1, b + 1) * s) * t; };
    const H = (x, y) => { const i = Math.max(0, Math.min(T - 1, x | 0)), j = Math.max(0, Math.min(T - 1, y | 0)), u = x - i, v = y - j, p = j * n1 + i, h = sim.hgt; return (h[p] * (1 - u) + h[p + 1] * u) * (1 - v) + (h[p + n1] * (1 - u) + h[p + n1 + 1] * u) * v; };
    const woods = (x, y) => { let w = 0; for (const [a, b] of [[0, 0], [0.6, 0], [-0.6, 0], [0, 0.6], [0, -0.6]]) w += sim.wood[Math.max(0, Math.min(T - 1, y + b | 0)) * T + Math.max(0, Math.min(T - 1, x + a | 0))]; return w / 5; };
    const lush = hex('#66803a'), dry = hex('#94904a'), deep = hex('#4c6630'), floor = hex('#4a5229');
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const x = i * K, y = j * K, a = noise(x / 9, y / 9) * 0.6 + noise(x / 3.1 + 40, y / 3.1) * 0.4, b = noise(x / 5 + 9, y / 5 + 70), h = H(x, y); let c = a > 0.5 ? mix(lush, dry, Math.min(1, (a - 0.5) * 3.2)) : mix(lush, deep, Math.min(1, (0.5 - a) * 2.6));
      const w = woods(x, y); c = mix(c, floor, w * 0.75); const light = 1 + (H(x + 0.6, y + 0.5) - H(x - 0.6, y - 0.5)) * 0.016 + h * 0.0013, p = (j * N + i) * 4;
      d[p] = c[0] * light * 255; d[p + 1] = c[1] * light * 255; d[p + 2] = c[2] * light * 255; d[p + 3] = 255 - Math.max(0, Math.min(1, (b * 0.65 + noise(x * 1.7, y * 1.7) * 0.35 - 0.52) * 3.4 * (1 - w))) * 200;
    }
    g.putImageData(im, 0, 0); return { canvas: cv, image: im };
  }

  const KITS = { redcoat: { coat: KEY, cuff: C.cream, legs: C.white, boots: C.black, belt: C.white, hat: C.black, hat3: 'tricorne' } };
  root.FSArt = { sheet, detail, ground, frames, KITS, POSES, SIDES, SY, SZ };
})(typeof self !== 'undefined' ? self : this);
