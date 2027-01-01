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
  FP.leg = function (h, f, c, boot, l = 7.9) { const k = bend(h, add(f, [0, 0, 1]), l, [1, 0, 0.2]); this.limb(h, k, 2.4, 1.9, c, 7).limb(k, add(k, sub(f, k), 0.9), 1.9, 1.4, boot, 7); };
  FP.tilt = function (ang, dz, da = 0, roll = 0) {   // lean the whole figure back, for falling and lying
    const c = Math.cos(ang), s = Math.sin(ang), cr = Math.cos(roll), sr = Math.sin(roll), v = this.v; for (let i = 0; i < v.length; i += 9) for (const k of [0, 3]) { const a = v[i + k], z = v[i + k + 2]; let A = a * c - z * s, Z = a * s + z * c; const b = v[i + k + 1]; if (k === 0) { A += da; Z += dz; } v[i + k] = A * cr - b * sr; v[i + k + 1] = A * sr + b * cr; v[i + k + 2] = Z; } return this;
  };

  /* ---------- people ---------- */
  const C = { skin: hex('#d9a27c'), tan: hex('#b27a52'), hair: hex('#4a2f1e'), night: hex('#1d1613'), black: hex('#23211f'), white: hex('#efe9da'), cream: hex('#d9ccae'), wood: hex('#6d4526'), steel: hex('#a9b2b8'), bright: hex('#dfe6ea'), gold: hex('#e2b64a'), brown: hex('#5a3d26'), leather: hex('#7b5434'), drum: hex('#b9793f'), buck: hex('#b08a58'), iron: hex('#4b4f52'), bronze: hex('#b98a42'), red: hex('#b3262e'), leaf: hex('#3f8f5a'), glass: hex('#3a4248'), spot: hex('#c98f3f'), bone: hex('#e8dcc0') };
  /* what every kind of soldier wears and carries. arms: what is in his hands */
  const euro = { skin: C.skin, hair: C.hair, coat: KEY, sleeve: KEY, cuff: C.cream, legs: C.white, shin: C.black, boot: C.black, belts: C.white, tails: 1, collar: 1, hat: 'tricorne' };
  const span = { ...euro, legs: C.brown, shin: C.leather, boot: C.leather, belts: 0, cuff: C.white, tails: 0, hat: 'felt' };
  const wood_ = { skin: C.tan, hair: C.night, coat: C.tan, sleeve: C.tan, cuff: C.tan, legs: C.buck, shin: C.buck, boot: C.leather, skirt: KEY, hat: 'roach' };
  const mex = { skin: C.tan, hair: C.night, coat: C.tan, sleeve: C.tan, cuff: C.gold, legs: C.tan, shin: C.tan, boot: C.leather, skirt: KEY, hat: 'knot' };
  const KITS = {
    british: { officer: { ...euro, arms: 'sword', hat: 'plumed', sash: 1, gold: 1 }, drummer: { ...euro, arms: 'drum', cuff: C.gold }, flag: { ...euro, arms: 'flag' }, line: { ...euro, arms: 'musket', pack: 1 }, horse: { ...euro, arms: 'horse', hat: 'dragoon', hide: hex('#6b4329') }, guns: { ...euro, arms: 'guns', metal: C.iron, carriage: hex('#5b6b72') }, folk: { ...euro, arms: 'tool', belts: 0, tails: 0, collar: 0, sleeve: C.cream, cuff: C.cream, legs: C.brown, shin: C.brown, boot: C.leather, hat: 'straw' } },
    spanish: { officer: { ...span, arms: 'sword', hat: 'morion', armor: 1, sash: 1, feather: 1 }, drummer: { ...span, arms: 'drum' }, flag: { ...span, arms: 'flag', hat: 'morion', armor: 1 }, pike: { ...span, arms: 'pike', hat: 'morion', armor: 1 }, shot: { ...span, arms: 'musket', bandolier: 1 }, horse: { ...span, arms: 'horse', hat: 'morion', armor: 1, lance: 1, hide: hex('#4b3224') }, guns: { ...span, arms: 'guns', metal: C.bronze, carriage: hex('#7d4a34') }, folk: { ...span, arms: 'tool', coat: C.white, sleeve: C.white, cuff: C.white, sash_: KEY, skirt: KEY, legs: C.cream, shin: C.cream, hat: 'straw', wide: 1 } },
    iroquois: { officer: { ...wood_, arms: 'sword', hat: 'feathers', coat: KEY, sleeve: KEY, cuff: C.white, axe: 1, gorget: 1 }, drummer: { ...wood_, arms: 'drum', sash_: KEY, small: 1 }, flag: { ...wood_, arms: 'flag', sash_: KEY, plume: 1 }, hunter: { ...wood_, arms: 'musket', coat: KEY, sleeve: KEY, cuff: C.cream, skirt: C.cream, tails: 1, bandolier: 1 }, warrior: { ...wood_, arms: 'club', axe: 1, sash_: KEY, paint: 1 }, folk: { ...wood_, arms: 'tool', coat: C.buck, sleeve: C.buck, cuff: C.cream, sash_: KEY, hat: 'knot', band: KEY } },
    aztec: { officer: { ...mex, arms: 'club', saw: 1, shield: 1, hat: 'headdress', coat: C.cream, sleeve: C.cream }, drummer: { ...mex, arms: 'drum', cape: KEY, tallDrum: 1 }, flag: { ...mex, arms: 'flag', coat: C.cream, sleeve: C.cream, plume: 1 }, club: { ...mex, arms: 'club', saw: 1, shield: 1, coat: C.cream, sleeve: C.tan, quilt: 1 }, bow: { ...mex, arms: 'bow', cape: KEY, band: KEY }, jaguar: { ...mex, arms: 'club', saw: 1, shield: 1, coat: C.spot, sleeve: C.spot, legs: C.spot, shin: C.spot, cuff: C.spot, hat: 'jaguar', spots: 1 }, folk: { ...mex, arms: 'tool', coat: C.cream, sleeve: C.tan, hat: 'knot', band: KEY, cuff: C.tan } }
  };
  function head(F, z, a, K, dip = 0) {
    const kind = K.hat; F.ball([a + 0.3, 0, z], 2.7, 2.6, 3.1, K.skin); if (K.paint) F.limb([a + 2.7, -1.9, z + 0.3], [a + 2.7, 1.9, z + 0.3], 0.55, 0.55, KEY, 5);
    if (kind !== 'jaguar' && kind !== 'roach') F.ball([a - 1, 0, z + 0.7], 2.6, 2.75, 2.7, K.hair); if (K.skin === C.skin) F.limb([a - 2.8, 0, z - 0.4], [a - 3.6, 0, z - 4], 0.8, 0.5, K.hair, 5);
    const z1 = z + 2.6 - dip;
    if (kind === 'tricorne' || kind === 'plumed') {
      F.ball([a - 0.2, 0, z1 + 1], 3, 3, 2.4, C.black); const e = kind === 'plumed' ? C.gold : C.white, P = [[a + 4.8, 0, z1 + 0.5], [a - 2.8, 4.1, z1 + 1.6], [a - 2.8, -4.1, z1 + 1.6]];
      for (let i = 0; i < 3; i++) { const p = P[i], q = P[(i + 1) % 3]; F.limb(p, q, 0.95, 0.95, C.black, 6); F.limb(add(p, [0, 0, 1.05]), add(q, [0, 0, 1.05]), 0.32, 0.32, e, 5); }
      if (kind === 'plumed') F.limb([a - 1.5, -3.6, z1 + 2], [a - 4.5, -4.4, z1 + 6], 1.1, 0.7, C.white, 6); else F.ball([a + 0.8, -3.7, z1 + 2], 0.9, 0.9, 0.9, KEY, 5);
    } else if (kind === 'dragoon') { F.ball([a, 0, z1 + 0.6], 3.3, 3.2, 3, C.black); F.limb([a + 3, 0, z1 + 2.4], [a - 3.4, 0, z1 + 3.4], 1, 1.3, KEY, 6); F.limb([a - 3.4, 0, z1 + 3.4], [a - 5.4, 0, z1 - 2.4], 1.2, 0.6, KEY, 6); }
    else if (kind === 'morion') { F.ball([a, 0, z + 1.9], 3.4, 3.2, 3.6, C.steel); F.ball([a, 0, z + 1.6], 5.4, 3.8, 0.8, C.steel, 10, 0.08); F.limb([a + 2.6, 0, z + 4.4], [a - 3, 0, z + 4.4], 0.6, 0.6, C.bright, 5); if (K.feather) F.limb([a - 1, 0, z + 4.6], [a - 6, 0, z + 7.6], 1.3, 0.8, KEY, 6); }
    else if (kind === 'felt') { F.ball([a, 0, z1 + 0.4], 5.6, 5.1, 0.8, C.brown, 10, 0.05); F.ball([a - 0.2, 0, z1 + 1.8], 3, 3, 2.5, C.brown); F.limb([a - 0.4, -3, z1 + 1.6], [a - 5.2, -4, z1 + 4.4], 1.1, 0.6, KEY, 6); }
    else if (kind === 'straw') { const s = hex('#d8bd78'), r = K.wide ? 7 : 5.8; F.ball([a, 0, z1 + 0.2], r, r, 0.8, s, 10, 0.05); F.ball([a - 0.2, 0, z1 + 1.6], 3, 3, 2.5, s); F.limb([a - 0.2, 0, z1 + 0.8], [a - 0.2, 0, z1 + 1.2], 3.15, 3.1, KEY, 9); }
    else if (kind === 'roach') { F.limb([a + 2, 0, z + 3], [a - 2.6, 0, z + 2.6], 1.1, 1.2, hex('#5a2f22'), 6); F.limb([a - 2.6, 0, z + 2.6], [a - 3.4, 0, z - 2], 1, 0.6, hex('#2d1d18'), 6); F.limb([a - 2.2, 0.6, z + 3], [a - 5.4, 1.4, z + 7.6], 0.55, 0.3, C.white, 5); }
    else if (kind === 'feathers') { F.ball([a, 0, z + 2], 3.2, 3.1, 2.2, C.bone); F.limb([a + 2.8, -2.2, z + 1.4], [a + 2.8, 2.2, z + 1.4], 0.6, 0.6, KEY, 5); for (const s of [-1.6, 0, 1.6]) F.limb([a - 0.8, s, z + 3.6], [a - 2.6, s * 2, z + 9.6], 0.8, 0.45, s ? C.white : hex('#8c8478'), 5); }
    else if (kind === 'knot') { F.ball([a - 1, 0, z + 3.6], 1.5, 1.5, 1.8, K.hair, 6); if (K.band) F.limb([a - 0.4, 0, z + 1.5], [a - 0.4, 0, z + 2], 2.75, 2.7, K.band, 9); else { F.limb([a - 0.8, 0, z + 3], [a - 0.8, 0, z + 3.9], 1.6, 1.6, KEY, 6); F.limb([a - 1.4, 0.4, z + 4.4], [a - 3.4, 1, z + 8], 0.6, 0.35, C.leaf, 5); } }
    else if (kind === 'headdress') { F.limb([a - 0.3, 0, z + 1.7], [a - 0.3, 0, z + 2.6], 2.85, 2.8, C.gold, 9); for (let i = -4; i <= 4; i++) { const t = i / 4 * 1.25; F.limb([a - 1.6, Math.sin(t) * 2.6, z + 3 + Math.cos(t) * 1.4], [a - 4.2, Math.sin(t) * 8.6, z + 2.6 + Math.cos(t) * 9], 0.95, 0.8, i % 2 ? KEY : C.leaf, 5); } }
    else if (kind === 'jaguar') { F.ball([a - 0.6, 0, z + 1.3], 3.7, 3.6, 3.7, C.spot); F.limb([a + 1.6, 0, z + 3.6], [a + 4.4, 0, z + 2.6], 1.7, 1.1, C.spot, 7); F.ball([a + 4.8, 0, z + 2.7], 0.7, 0.8, 0.6, C.night, 5); for (const s of [1, -1]) { F.ball([a - 0.6, s * 2.6, z + 4.8], 0.9, 0.8, 1.1, C.spot, 5); F.ball([a + 2.6, s * 1.4, z + 4], 0.5, 0.5, 0.5, C.night, 5); } }
  }
  function body(F, K, o) {   // o: lean, bob, feet and hands
    const z = o.bob || 0, l = o.lean || 0, coat = K.coat;
    if (!o.riding) {
      F.leg([0, 2.1, 15 + z], o.fr, K.legs, K.shin); F.leg([0, -2.1, 15 + z], o.fl, K.legs, K.shin); for (const f of [o.fr, o.fl]) F.limb(add(f, [-0.6, 0, 1]), add(f, [2.7, 0, 0.95]), 1.35, 1.05, K.boot, 6);
      if (K.tails) { F.limb([-2.2, 1.9, 14.5 + z], [-4.2 - l * 0.2, 2.6, 8.5 + z], 2, 1.2, coat, 7); F.limb([-2.2, -1.9, 14.5 + z], [-4.2 - l * 0.2, -2.6, 8.5 + z], 2, 1.2, coat, 7); }
      if (K.skirt) { F.limb([2.6, 0, 15.6 + z], [3.4 + l * 0.2, 0, 8.6 + z], 1.9, 2.2, K.skirt, 7); F.limb([-2.6, 0, 15.6 + z], [-3.2, 0, 8.8 + z], 1.9, 2.2, K.skirt, 7); F.limb([0, 0, 15.2 + z], [0, 0, 16.4 + z], 3.9, 3.9, K.skirt, 9); }
    }
    F.limb([0, 0, 15.6 + z], [l, 0, 24.4 + z], 3.6, 4.1, coat, 10); F.ball([l, 0, 24.8 + z], 3.5, 5.2, 2.4, coat);
    if (K.quilt) for (const h of [17.5, 20, 22.5]) F.limb([l * (h - 16) / 9, 0, h + z], [l * (h - 16) / 9, 0, h + 0.4 + z], 4.35, 4.35, hex('#c4b48e'), 10);
    if (K.spots) for (const [x, y, h] of [[3.6, 1.6, 18], [3.7, -1.4, 21], [3.4, 1.4, 23.6], [-3.6, 1.2, 19], [-3.8, -1.6, 22.4], [0.4, 4, 19.6], [0.4, -4.2, 22]]) F.ball([x + l * (h - 16) / 9, y, h + z], 0.9, 0.9, 0.9, C.night, 5);
    if (K.armor) { F.limb([l * 0.3 + 0.2, 0, 17.5 + z], [l + 0.3, 0, 24.6 + z], 4.1, 4.6, C.steel, 10); F.limb([l * 0.3 + 0.2, 0, 16.6 + z], [l * 0.3 + 0.2, 0, 17.2 + z], 4.5, 4.4, C.leather, 10); }
    else if (K.belts) { for (const s of [1, -1]) { F.limb([3.4 + l * 0.2, 2.6 * s, 16.8 + z], [l + 3.3, -3 * s, 25.4 + z], 0.75, 0.75, K.belts, 5); } F.limb([-3.4 + l * 0.2, 2.6, 16.8 + z], [l - 3.4, -3, 25.4 + z], 0.75, 0.75, K.belts, 5); }
    if (K.bandolier) { F.limb([3.4 + l * 0.2, 2.8, 16.8 + z], [l + 3.3, -3, 25.4 + z], 0.9, 0.9, C.leather, 5); F.limb([-3.4 + l * 0.2, 2.8, 16.8 + z], [l - 3.4, -3, 25.4 + z], 0.9, 0.9, C.leather, 5); F.ball([0.4, 4.6, 16.6 + z], 2, 1.3, 2, C.leather, 6); }
    if (K.sash_) { F.limb([3.4 + l * 0.2, 2.6, 16.8 + z], [l + 3.2, -3, 25.4 + z], 1.2, 1.2, K.sash_, 5); F.limb([-3.4 + l * 0.2, 2.6, 16.8 + z], [l - 3.4, -3, 25.4 + z], 1.2, 1.2, K.sash_, 5); }
    if (K.collar && !K.armor) F.limb([l + 2.6, 0, 26.2 + z], [l + 1.6, 0, 27.6 + z], 1.5, 1.3, C.white, 6); if (K.gorget) F.ball([l + 3.4, 0, 25.6 + z], 0.8, 2, 1.1, C.gold, 6);
    if (K.pack) { F.ball([l * 0.7 - 5.2, 0, 21.5 + z], 2.1, 3.7, 3.2, C.leather, 8); F.limb([l * 0.7 - 5.2, -3.8, 25.2 + z], [l * 0.7 - 5.2, 3.8, 25.2 + z], 1.4, 1.4, C.cream, 6); }
    if (K.cape) { F.limb([l - 2.6, 1.6, 25.4 + z], [l * 0.4 - 5, 2.4, 11 + z], 2.6, 3, K.cape, 8); F.limb([l - 2.6, -1.6, 25.4 + z], [l * 0.4 - 5, -2.4, 11 + z], 2.6, 3, K.cape, 8); }
    if (K.arms === 'bow' && !o.riding) { F.limb([l - 4.6, 1.4, 16 + z], [l - 4.4, -2.6, 27 + z], 1.5, 1.7, C.leather, 7); F.limb([l - 4.4, -2.6, 27 + z], [l - 4.6, -3.4, 30 + z], 0.9, 0.5, C.white, 5); }
    if (K.sash) F.limb([0.4, 0, 16 + z], [0.4, 0, 16.9 + z], 4.3, 4.3, K.armor ? KEY : C.red, 10);
    if (K.gold) { F.ball([l, 4.9, 26 + z], 1.7, 1.7, 0.9, C.gold, 6); F.ball([l, -4.9, 26 + z], 1.7, 1.7, 0.9, C.gold, 6); }
    F.arm([l, 4.7, 24.9 + z], add(o.hr, [0, 0, z]), K.sleeve, K.cuff, K.skin, 1); F.arm([l, -4.7, 24.9 + z], add(o.hl, [0, 0, z]), K.sleeve, K.cuff, K.skin, -1);
    head(F, 30.6 + z, l * 1.15 + 0.3, K);
  }
  function musket(F, p, q) { const d = unit(sub(q, p)), at = k => add(p, d, k); F.limb(at(0), at(6), 1.25, 0.95, C.wood, 6).limb(at(6), at(21), 0.85, 0.7, C.wood, 6).limb(add(at(8), [0, 0, 0.6]), add(at(25), [0, 0, 0.45]), 0.55, 0.5, C.steel, 5); if (F.bayonet) F.limb(at(25), at(32), 0.45, 0.2, C.bright, 5); else F.limb(at(25), at(28), 0.5, 0.45, C.steel, 5); }
  function blade(F, h, e, K) {   // what a one-handed fighter swings, from the hand h along e
    const d = unit(e), at = k => add(h, d, k);
    if (K.arms === 'tool') { F.limb(at(-7), at(13), 0.6, 0.6, C.wood, 6); const w = unit(cross(d, [0, 1, 0.1])); F.limb(add(at(12.4), w, -3.6), add(at(12.8), w, 3.8), 0.9, 0.5, C.steel, 6); }
    else if (K.saw) { F.limb(at(-2.5), at(14), 0.8, 1.3, C.wood, 6); const w = unit(cross(d, [0, 1, 0.2])); for (let k = 4; k < 14; k += 2.4) { F.limb(add(at(k), w, 1.1), add(at(k + 1.5), w, 1.5), 0.6, 0.6, C.glass, 5); F.limb(add(at(k), w, -1.1), add(at(k + 1.5), w, -1.5), 0.6, 0.6, C.glass, 5); } }
    else if (K.axe) { F.limb(at(-2.5), at(11), 0.65, 0.6, C.wood, 6); const w = unit(cross(d, [0, 1, 0.1])); F.limb(at(9.6), add(at(9.8), w, 3.8), 1, 1.5, C.steel, 6); F.limb(at(9.6), add(at(9.6), w, -1.6), 0.8, 0.5, C.steel, 5); }
    else { F.limb(h, at(15), 0.6, 0.3, C.bright, 5); F.ball(h, 1.5, 1.5, 1.2, C.gold, 6); }
  }
  const step6 = (p, big) => { const a = p / 6 * TAU, f = t => [Math.sin(t) * big, 0, Math.max(0, Math.cos(t)) * big * 0.42]; const r = f(a), l = f(a + Math.PI); return { fr: [r[0], 2.1, r[2]], fl: [l[0], -2.1, l[2]], bob: Math.abs(Math.cos(a)) * big * 0.1 - 0.4, sw: Math.sin(a) }; };
  const feet = { fr: [-0.6, 2.4, 0], fl: [0.6, -2.4, 0] }, wide = { fr: [-6, 2.4, 0], fl: [5, -2, 0] };

  /* every pose of every kind of soldier. Names of poses are shared, so the drawing code never cares who it is drawing */
  function foot(K, pose, k) {
    const F = new Figure(), P = {}, arms = K.arms; F.bayonet = K.belts; let gun = null, pole = null, swing = null, sticks = null;
    const dead = pose === 'dead' || pose === 'fall';
    if (pose === 'walk' || pose === 'run') { const g = step6(k, pose === 'run' ? 8.6 : 5.6); Object.assign(P, g, { lean: pose === 'run' ? 3 : 0.6 }); }
    else if (pose === 'aim' || pose === 'fire' || pose === 'fight') Object.assign(P, wide, { lean: pose === 'fight' ? (k ? 4.2 : 0.5) : 1.2 }); else if (dead) Object.assign(P, { fr: [k ? 4 : -2, 5, 0], fl: [k ? -3 : 3, -4.4, 0], lean: -1 }); else Object.assign(P, feet, { lean: 0 });
    const sw = P.sw || 0, B = P.bob || 0;
    if (arms === 'musket') {
      if (pose === 'aim' || pose === 'fire') { const r = pose === 'fire' ? -1.6 : 0; gun = [[-1.5 + r, 3, 25.6], [25, 1.4, 27.2 + (r ? 1.6 : 0)]]; P.hr = [4 + r, 3, 25]; P.hl = [12 + r, 1.8, 25.6]; }
      else if (pose === 'load') { const h = [23, 29, 34][k]; gun = [[7, 1, 0.6], [6, 1.5, 27]]; P.hl = [7, -0.4, 20]; P.hr = [6, 2, h]; F.limb([6.3, 1.9, h - 10], [6.1, 1.9, h + 1.5], 0.35, 0.35, C.steel, 5); }
      else if (pose === 'fight' || pose === 'run') { const r = pose === 'fight' && k ? 8 : 0; gun = pose === 'run' ? [[-5, 4, 14], [18, -1.5, 26]] : [[-6 + r, 4.4, 17], [19 + r, 0.5, 21.5]]; P.hr = pose === 'run' ? [0, 4, 16.5] : [-1 + r, 4.2, 18]; P.hl = pose === 'run' ? [8.5, 0.4, 21] : [8 + r, 2.4, 20]; }
      else if (dead) { P.hr = [1, 13, 20]; P.hl = [-1, -12, 26]; gun = pose === 'dead' ? [[-10, 13, 1], [-7, 13.5, 27]] : [[4, 7, 14], [10, 9, 38]]; }
      else { gun = [[3.4, -4.6, 13.6], [-2.6, -5, 40]]; P.hl = [4, -4.6, 15.6]; P.hr = [1 + sw * 5, 5.6, 14 + Math.abs(sw)]; }
    } else if (arms === 'sword' || arms === 'club') {
      const f = pose === 'fight', sh = K.shield; P.hl = dead ? [1, -11, 18] : sh ? (f || pose === 'run' ? [7.5, -4.4, 20.5] : [4.6, -6, 18]) : f ? [-3, -8, 17] : [0.5 - sw * 4, -5.8, 14.5];
      P.hr = dead ? [2, 12, 24] : f ? (k ? [12, 2, 23] : [1, 6.4, 33]) : pose === 'aim' ? [7, 7, 34] : pose === 'run' ? [2, 7, 30] : [2.6 + sw * 3, 6.6, 15.5];
      swing = [P.hr, dead ? [4, 4, 14] : f ? (k ? [15, -1, -3] : [-5, 0, 13]) : pose === 'aim' ? [9, 0, 11] : pose === 'run' ? [-3, 0.5, 13] : arms === 'sword' && !K.axe ? [-2.4, 0.5, 15] : [7, 0.5, 9]];
      if (sh) { const h = add(P.hl, [1.6, -0.6, B]); F.ball(h, 1.1, 5.4, 5.4, C.bone, 10); F.ball(add(h, [0.55, 0, 0]), 0.95, 4.3, 4.3, KEY, 10); F.ball(add(h, [1.3, 0, 0]), 0.6, 1.4, 1.4, C.gold, 6); if (!dead) for (const s of [-2.6, 0, 2.6]) F.limb(add(h, [0, s, -4.8]), add(h, [-0.6, s * 1.15, -8.4]), 0.8, 0.35, s ? C.white : C.leaf, 5); }
    } else if (arms === 'tool') {
      const f = pose === 'fight'; P.hr = dead ? [2, 12, 24] : f ? (k ? [11, 1.4, 15] : [1, 3, 32]) : [3.4 + sw * 2, 4, 20.5]; P.hl = dead ? [1, -11, 18] : f ? (k ? [8, -1.6, 18] : [3, -2, 27]) : [1 - sw * 4, -5.8, 14.5];
      swing = [P.hr, dead ? [4, 4, 14] : f ? (k ? [12, -1, -7] : [-8, 0, 11]) : [-9, 1, 11]];
    } else if (arms === 'bow') {
      const drawn = pose === 'aim' || pose === 'fire'; let g; if (drawn) { P.hl = [12.5, 0.4, 25.6]; P.hr = pose === 'aim' ? [1.6, 3.6, 26.4] : [-1.5, 5.4, 26]; g = P.hl; } else if (pose === 'load') { P.hl = [8, -2, 20]; P.hr = [[-3, 4.4, 29], [2, 4, 25], [6, 1.4, 21.6]][k]; g = P.hl; } else if (dead) { P.hr = [1, 13, 20]; P.hl = [-1, -12, 26]; g = [2, -14, 24]; } else if (pose === 'fight') { P.hr = k ? [11, 2, 22] : [2, 6, 31]; P.hl = [2, -7, 18]; g = P.hl; } else { P.hl = [2.5 - sw * 3, -6.2, 15.5]; P.hr = [1 + sw * 4, 5.8, 14.6]; g = P.hl; }
      const b = B, top = [g[0] - (drawn ? 4.5 : 2.6), g[1], g[2] + 11 + b], low = [g[0] - (drawn ? 4.5 : 2.6), g[1], g[2] - 11 + b], c = [g[0], g[1], g[2] + b]; F.limb(c, [g[0] - 0.8, g[1], g[2] + 6 + b], 0.8, 0.65, C.wood, 6).limb([g[0] - 0.8, g[1], g[2] + 6 + b], top, 0.65, 0.4, C.wood, 6).limb(c, [g[0] - 0.8, g[1], g[2] - 6 + b], 0.8, 0.65, C.wood, 6).limb([g[0] - 0.8, g[1], g[2] - 6 + b], low, 0.65, 0.4, C.wood, 6);
      const nock = pose === 'aim' ? add(P.hr, [0, -0.8, b]) : null; if (nock) { F.limb(top, nock, 0.2, 0.2, C.white, 4).limb(nock, low, 0.2, 0.2, C.white, 4).limb(nock, add(c, [4, 0, 0.4]), 0.35, 0.3, C.bone, 5); } else F.limb(top, low, 0.2, 0.2, C.white, 4);
      if (pose === 'fight') swing = [P.hr, k ? [12, 0, -2] : [-3, 0, 10]];
    } else if (arms === 'drum') {
      const b = k % 2 ? 1 : 0, big = K.tallDrum, dc = K.skin === C.skin ? KEY : C.drum; if (!dead) { if (K.small) { F.limb([7, -2.6, 15 + B], [7.6, -2.3, 18.6 + B], 3.1, 3.2, dc, 10); F.limb([7.6, -2.3, 18.4 + B], [7.7, -2.3, 19 + B], 3.4, 3.3, C.bone, 10); } else { F.limb([6.5, -2.4, (big ? 9 : 12.4) + B], [7.6, -2, 18.8 + B], 4.3, 4.3, dc, 12); F.limb([7.6, -2, 18.6 + B], [7.7, -2, 19.2 + B], 4.7, 4.6, C.white, 12); F.limb([6.3, -2.4, 11.8 + B], [6.4, -2.4, 12.4 + B], 4.7, 4.6, C.white, 12); } } else F.limb([9, 11, 3], [9, 11, 10], 4.3, 4.3, C.drum, 12);
      P.hr = dead ? [1, 12, 22] : [6, 3.6, 21 + b * 3.4]; P.hl = dead ? [0, -12, 25] : [5.4, -6.6, 24.4 - b * 3.4]; if (!dead) sticks = [[P.hr, [10, 0.4, 20.6 + b * 4]], [P.hl, [10, -4, 24.6 - b * 4]]];
    } else if (arms === 'flag') {
      P.hr = dead ? [1, 12, 22] : [5.4, 2.4, 22]; P.hl = dead ? [1, -12, 22] : [5.2, -1.4, 17]; const tip = pose === 'run' ? 8 : pose === 'fight' ? 12 : 2; pole = dead ? [[-4, 12, 2], [2, 15, 46]] : [[4.6, 0.6, 10], [6 + tip * 0.6, 0.9, 58]];
    } else if (arms === 'pike') {
      if (pose === 'fight' || pose === 'aim') { const r = pose === 'fight' && k ? 9 : 0; pole = [[-14 + r, 4.4, 17], [32 + r, 0.6, 22]]; P.hr = [-3 + r, 4, 18]; P.hl = [8 + r, 2.4, 19.4]; }
      else if (pose === 'run') { pole = [[-14, 5, 14], [28, -1, 34]]; P.hr = [-2, 4.6, 18]; P.hl = [8, 1.4, 23]; }
      else if (dead) { P.hr = [1, 13, 20]; P.hl = [-1, -12, 26]; pole = [[-6, 13, -4], [-2, 15, 42]]; }
      else { pole = [[3.6, 5.6, pose === 'walk' ? 6 : 0.5], [1.5, 6.4, 52]]; P.hr = [4, 5.6, 20]; P.hl = [0.5 - sw * 4, -5.8, 14.5]; }
    } else if (arms === 'crew') { const r = K.ram; if (dead) { P.hr = [2, 12, 24]; P.hl = [1, -11, 18]; } else if (r && pose === 'load') { P.hr = [[6, 3, 21], [10, 2.4, 21], [14, 1.6, 21]][k]; P.hl = add(P.hr, [5, -2, 0.4]); P.lean = [0, 2, 4.5][k]; F.limb(add(P.hr, [-9, 1, 0]), add(P.hr, [16, -3, 0.6]), 0.5, 0.5, C.wood, 5); } else { P.hr = [5, 4.4, 17 + (pose === 'fire' ? 9 : 0)]; P.hl = [4 - sw * 3, -5, 16 + (pose === 'fire' ? 11 : 0)]; } if (pose === 'fight') { P.hr = k ? [12, 2, 23] : [2, 6, 32]; swing = [P.hr, k ? [14, 0, -2] : [-4, 0, 13]]; } }
    body(F, K, P); const up = q => dead ? q : [q[0], q[1], q[2] + B];
    if (gun) musket(F, up(gun[0]), up(gun[1])); if (swing) blade(F, up(swing[0]), swing[1], arms === 'bow' ? { axe: 1 } : K); if (sticks) for (const s of sticks) F.limb(up(s[0]), up(s[1]), 0.45, 0.45, C.wood, 5);
    if (pole) { const a = up(pole[0]), b = up(pole[1]); F.limb(a, b, 0.75, 0.6, C.wood, 6); const d = unit(sub(b, a)); if (arms === 'pike') F.limb(b, add(b, d, 5), 1.1, 0.15, C.bright, 6); else { if (K.plume) for (const s of [-1.3, 0, 1.3]) F.limb(b, add(b, [-2, s * 2.4, 6.5]), 0.8, 0.35, s ? C.white : C.leaf, 5); else F.limb(b, add(b, d, 2.6), 0.9, 0.2, C.gold, 6); banner(F, b, d, k, dead, K); } }
    if (pose === 'fall') F.tilt(0.85, 1.5, 4); if (pose === 'dead') F.tilt(1.52, 4.2, 15, k ? 0.5 : -0.35);
    return F;
  }
  function banner(F, top, d, k, flat, K) {   // army color. Each nation has its own pattern
    const native = K.plume, W = native ? 20 : 26, H = native ? 15 : 17, nx = 9, ny = 6, ph = k / 6 * TAU, at = (i, j) => { const u = i / nx, w = flat ? 0 : Math.sin(u * 5.2 - ph) * 2.6 * u, taper = native && K.hat === 'roach' ? 1 - u * 0.55 : 1; return add(add(top, d, (-(j / ny - 0.5) * taper - 0.5) * H - 0.6 - u * u * (flat ? 0 : 3)), [-u * W * (flat ? 0.2 : 0.93), w + (flat ? u * W * 0.9 : u * 4), 0]); };
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
      const A = at(i, j), B = at(i + 1, j), E = at(i, j + 1), D = at(i + 1, j + 1); let n = unit(cross(sub(B, A), sub(E, A))); if (n[1] < 0) n = n.map(v => -v);
      const c = K.hat === 'roach' ? (j === 2 || j === 3 ? C.white : KEY) : native ? ((i + j) % 4 === 0 || i === 8 ? C.gold : KEY) : K.armor ? (Math.abs(i - j * 1.6) < 1 || Math.abs(nx - 1 - i - j * 1.6) < 1 ? C.white : KEY) : i < 4 && j < 3 ? (i === 1 || i === 2) && j === 1 ? C.gold : C.white : j === 4 ? C.white : KEY; for (const X of [A, B, E, B, D, E]) F.push(X, unit(add(n, [0.3, 0, 0.7])), c);
    }
  }
  function horse(K, pose, k) {
    const F = new Figure(), hide = K.hide, dark = hex('#2a1c14'), gallop = pose === 'run' || pose === 'fight', big = pose === 'run' ? 11 : pose === 'walk' ? 6 : pose === 'fight' ? 5 : 0, ph = k / 6 * TAU, b = big ? Math.sin(ph * (gallop ? 1 : 2)) * big * 0.12 : 0;
    const leg = (a, s, t, back) => { const x = big ? Math.sin(ph + t) * big : 0, up = big ? Math.max(0, Math.cos(ph + t)) * big * 0.55 : 0, h = [a, s, 18 + b], f = [a + x + (back ? -1 : 1), s, up], kn = bend(h, f, 9.6, [back ? -1 : 1, 0, 0]); F.limb(h, kn, back ? 3.6 : 2.9, 1.6, hide, 7).limb(kn, f, 1.5, 1.1, hide, 6).ball([f[0] + 0.4, s, f[2] + 0.7], 1.7, 1.5, 1.1, dark, 6); };
    const T = gallop ? [0, 0.7, 2.6, 3.3] : [0, Math.PI, Math.PI * 1.5, Math.PI * 0.5];
    leg(10, 3, T[0]); leg(10, -3, T[1]); leg(-11, 3.2, T[2], 1); leg(-11, -3.2, T[3], 1);
    F.limb([-10, 0, 21.5 + b], [9.5, 0, 21.5 + b], 6.3, 5.8, hide, 10); F.ball([-12, 0, 22 + b], 5.4, 5.6, 6, hide, 10); F.ball([11.5, 0, 21.5 + b], 4.6, 4.9, 6, hide, 10);
    const n = pose === 'run' ? 1 : 0; F.limb([12, 0, 24 + b], [19 + n * 2, 0, 33.5 + b - n * 2], 4.3, 2.8, hide, 8); F.limb([19 + n * 2, 0, 34.4 + b - n * 2], [26 + n * 3, 0, 29.6 + b - n], 2.8, 1.7, hide, 8); F.limb([20 + n * 2, 1.4, 36.4 + b - n * 2], [20 + n * 2, 1.8, 38.6 + b - n * 2], 0.8, 0.3, hide, 5); F.limb([20 + n * 2, -1.4, 36.4 + b - n * 2], [20 + n * 2, -1.8, 38.6 + b - n * 2], 0.8, 0.3, hide, 5);
    F.limb([10.5, 0, 29.5 + b], [17.6 + n * 2, 0, 37 + b - n * 2], 1.7, 1.2, dark, 6); F.limb([-16.5, 0, 24 + b], [-22 - n * 4, 0, 15 + b + n * 6], 1.8, 1, dark, 6); F.limb([22 + n * 2, 0, 33.4 + b - n * 2], [6, 3, 32 + b], 0.35, 0.35, dark, 4);
    if (K.armor) F.limb([13.6, 0, 18.6 + b], [14.6, 0, 25.4 + b], 4.6, 4, C.steel, 9);
    F.ball([-2, 0, 25 + b], 7.6, 6.5, 3.4, KEY, 10); F.ball([-1, 0, 28 + b], 5, 4, 1.6, C.leather, 8);   // saddle cloth and saddle
    const z = 11.5 + b, l = gallop ? 3 : 0.6; for (const s of [1, -1]) { const kn = [5, s * 6.2, 24.5 + b]; F.limb([0, s * 2.6, 28 + b], kn, 2.5, 2.1, K.legs, 7).limb(kn, [2.4, s * 6.8, 15.5 + b], 2, 1.6, K.boot, 7).limb([2.2, s * 6.8, 15 + b], [5, s * 6.8, 14.8 + b], 1.3, 1, K.boot, 6); }
    const low = pose === 'fight' ? (k % 2 ? 9 : 0) : 0, cut = K.lance ? (gallop ? [4 + low, 6.2, 20] : [3, 6.6, 20]) : pose === 'fight' ? (k % 2 ? [13, 8, 15] : [2, 7, 35]) : pose === 'run' ? [8, 6.6, 31] : [4, 7, 19];
    body(F, K, { riding: 1, lean: l, bob: z, hr: cut, hl: [8, -1.5, 19] }); const h = add(cut, [0, 0, z]);
    if (K.lance) { const d = unit(gallop ? [30, -2, 1] : [-3, 0.5, 30]), a = add(h, d, -14), q = add(h, d, gallop ? 33 : 30); F.limb(a, q, 0.8, 0.6, C.wood, 6); F.limb(q, add(q, d, 5), 1.1, 0.15, C.bright, 6); for (const s of [0, 1]) F.limb(add(q, d, -1 - s * 3), add(add(q, d, -7 - s * 2), [-1, 2, -2.4 - s]), 1.3, 0.5, KEY, 5); }
    else { const e = pose === 'fight' ? (k % 2 ? [13, 6, -5] : [-6, 2, 13]) : pose === 'run' ? [12, 1, 9] : [-3, 1, 15]; blade(F, h, e, {}); }
    return F;
  }
  function deadHorse(K) { const F = horse({ ...K, lance: 0 }, 'stand', 0), v = F.v; for (let i = 0; i < v.length; i += 9) for (const k of [0, 3]) { const b = v[i + k + 1], z = v[i + k + 2]; v[i + k + 1] = z - (k ? 0 : 20); v[i + k + 2] = -b + (k ? 0 : 6.4); if (k === 0 && v[i + 2] < 0) v[i + 2] = 0; } return F; }

  FP.join = function (G, a, b, th = 0) { const c = Math.cos(th), s = Math.sin(th), v = G.v; for (let i = 0; i < v.length; i += 9) this.v.push(v[i] * c - v[i + 1] * s + a, v[i] * s + v[i + 1] * c + b, v[i + 2], v[i + 3] * c - v[i + 4] * s, v[i + 3] * s + v[i + 4] * c, v[i + 5], v[i + 6], v[i + 7], v[i + 8]); return this; };
  function cannon(K, pose, k) {   // a gun on two wheels and the three men who serve it
    const F = new Figure(), wreck = pose === 'dead' || pose === 'fall', back = pose === 'fire' ? -5 : 0, roll = pose === 'walk' || pose === 'run' ? k / 6 * TAU / 8 : 0, w = K.carriage, tip = wreck ? 0.35 : 0;
    F.limb([-4 + back, 0, 9.4], [20 + back, 0, 11.4 - tip * 14], 2.9, 2, K.metal, 10); F.ball([-6.4 + back, 0, 9.2], 1.5, 1.5, 1.5, K.metal, 6); for (const x of [-3, 6, 19]) F.limb([x + back, 0, 9.5 + (x + 4) * 0.083 - (x > 10 ? tip * 14 : 0)], [x + 1.2 + back, 0, 9.6 + (x + 4) * 0.083 - (x > 10 ? tip * 14 : 0)], 3.1 - x * 0.03, 3.1 - x * 0.03, K.metal, 10); F.ball([20.4 + back, 0, 11.4 - tip * 14], 0.5, 1.5, 1.5, C.black, 8);
    for (const s of [1, -1]) F.limb([5 + back, s * 2.8, 7.6], [-17 + back, s * 1.4, 1.4], 1.5, 1.2, w, 6); F.limb([4 + back, -6.4, 7.8], [4 + back, 6.4, 7.8], 1.1, 1.1, w, 6);
    for (const s of [1, -1]) { const flat = wreck && s < 0, o = [4 + back, s * 6.4, 7.8], R = 7.4, pt = a => flat ? [o[0] + Math.cos(a) * R, o[1] - 5 + Math.sin(a) * R, 0.8] : [o[0] + Math.cos(a) * R, o[1], o[2] + Math.sin(a) * R]; for (let i = 0; i < 12; i++) F.limb(pt(i / 12 * TAU), pt((i + 1) / 12 * TAU), 0.95, 0.95, w, 5); for (let i = 0; i < 8; i++) F.limb(flat ? [o[0], o[1] - 5, 0.8] : o, pt(i / 8 * TAU - roll), 0.5, 0.5, w, 4); F.ball(flat ? [o[0], o[1] - 5, 1] : o, 1.5, 1.3, 1.5, C.iron, 6); }
    const kit = { ...K, arms: 'crew', pack: 0, hat: K.hat === 'felt' ? 'felt' : 'tricorne' }, man = (p, i, a, b, th, ram) => F.join(foot({ ...kit, ram }, p, i), a, b, th);
    if (wreck) { man('dead', 0, -12, 14, 0.6); man('dead', 1, 12, -16, 2.4); man('dead', 0, -22, -8, -2); return F; }
    const p = pose === 'aim' ? 'stand' : pose; if (p === 'load') { man('load', k, 31, 9, Math.PI - 0.25, 1); man('stand', 0, -4, -13, 0.4); man('stand', 0, -20, 7, 0); } else { man(p, k, 9, 14, p === 'stand' || p === 'fire' ? -0.5 : 0); man(p, (k + 2) % 6 % (p === 'fight' ? 2 : 6), -4, -14, p === 'stand' || p === 'fire' ? 0.5 : 0); man(p, (k + 4) % 6 % (p === 'fight' ? 2 : 6), -21, 6, 0); }
    return F;
  }
  function figure(K, pose, k) { return K.arms === 'horse' ? (pose === 'dead' || pose === 'fall' ? deadHorse(K) : horse(K, pose, k)) : K.arms === 'guns' ? cannon(K, pose, k) : foot(K, pose, k); }

  function bridge() {   // planks across, a rail on each side
    const F = new Figure(), L = 76, wood = hex('#8a6a45'), dark = hex('#5f4630'); for (let i = -L; i <= L; i += 5.2) { const n = 0.86 + ((i * 7919) % 13 + 13) % 13 / 60; F.limb([i, -44, 1.6], [i, 44, 1.6], 2.5, 2.5, wood.map(v => v * n), 5); }
    for (const s of [1, -1]) { F.limb([-L, s * 45, 9], [L, s * 45, 9], 1.2, 1.2, dark, 6); for (let i = -L; i <= L; i += 19) F.limb([i, s * 45, 0], [i, s * 45, 10.5], 1.5, 1.4, dark, 6); } return F;
  }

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
  const frames = (arms, pose) => pose === 'stand' && (arms === 'flag' || arms === 'drum') ? 6 : POSES[pose];   // flags wave and drums beat while standing
  const has = (arms, pose) => arms === 'tool' ? pose === 'stand' || pose === 'walk' || pose === 'fight' || pose === 'fall' || pose === 'dead' : pose === 'fire' || pose === 'load' ? arms === 'musket' || arms === 'bow' || arms === 'guns' : pose === 'aim' ? arms !== 'horse' : pose === 'run' ? arms !== 'guns' : true;
  const SIDES = [0, 1, 2, 6, 7];   // the other three are these mirrored
  function* plan(nation) {   // everything on one sheet: a nation's soldiers, or (no nation) trees and bridges
    if (nation && nation[0] === '@') return yield* town(nation.slice(1).split(','));
    const list = [], K = KITS[nation], add = (F, all) => { const v = new Float32Array(F.v); for (const [key, th] of all) list.push({ key, v, th }); };
    if (!nation) {
      for (let n = 0; n < 6; n++) { add(tree(n), [['tree/' + n, 0.6]]); yield; } add(bridge(), [['bridge/0', 0], ['bridge/1', Math.PI / 2]]); const A = new Figure(); A.limb([-7, 0, 0], [6, 0, 0], 0.5, 0.5, C.bone, 5).limb([-8, 0, 0], [-4, 0, 0], 1, 0.6, C.white, 5).limb([6, 0, 0], [8.4, 0, 0], 0.8, 0.1, C.glass, 5); add(A, SIDES.map(s => ['arrow/' + s, s * TAU / 8]));
      const gun = new Figure(), four = [0, 1, 2, 3]; gun.limb([-6, 0, 1], [0, 0, 1], 1.3, 0.9, C.wood, 6).limb([0, 0, 1], [6, 0.8, 1], 0.7, 0.6, C.wood, 5).limb([6, 0.8, 1], [7.4, 2, 1], 0.5, 0.1, C.bone, 4);
      add(gun, four.map(k => ['bit/' + k, k * TAU / 4 + 0.8])); return list;
    }
    for (const look in K) for (const pose in POSES) if (has(K[look].arms, pose)) for (let k = 0; k < frames(K[look].arms, pose); k++) { add(figure(K[look], pose, k), SIDES.map(s => [look + '/' + pose + '/' + k + '/' + s, s * TAU / 8])); yield; }
    return list;
  }
  /* ---------- buildings: boxes, roofs and logs. Every nation builds in its own way ---------- */
  FP.face = function (a, b, c, d, col) { const n = unit(cross(sub(b, a), sub(d, a))); for (const p of [a, b, c, a, c, d]) this.push(p, n, col); return this; };
  FP.back = function (a, b, c, d, col) { return this.face(a, d, c, b, col); };
  FP.box = function (x, y, z, a, b, h, c, top) { const A = x - a, B = x + a, E = y - b, D = y + b, Z = z + h; this.back([A, D, z], [B, D, z], [B, D, Z], [A, D, Z], c).back([B, E, z], [A, E, z], [A, E, Z], [B, E, Z], c).back([B, D, z], [B, E, z], [B, E, Z], [B, D, Z], c).back([A, E, z], [A, D, z], [A, D, Z], [A, E, Z], c).back([A, E, Z], [A, D, Z], [B, D, Z], [B, E, Z], top || c); return this; };
  FP.gable = function (x, y, z, a, b, h, c, wall) {   // a roof with the ridge along x. Rows of slightly different color look like shingles
    const n = 6; for (const s of [1, -1]) for (let i = 0; i < n; i++) { const t0 = i / n, t1 = (i + 1) / n, y0 = s * b * (1 - t0), y1 = s * b * (1 - t1), z0 = z + h * t0, z1 = z + h * t1 + 0.5, q = c.map(v => v * (0.86 + (i * 37 % 7) / 24)); const P = [[x - a, y + y0, z0], [x + a, y + y0, z0], [x + a, y + y1, z1], [x - a, y + y1, z1]]; s > 0 ? this.back(P[0], P[1], P[2], P[3], q) : this.back(P[1], P[0], P[3], P[2], q); }
    if (wall) for (const s of [1, -1]) { const X = x + s * (a - 3), k = (b - 3) / b, n2 = [s, 0, 0]; for (const p of [[X, y - b * k, z], [X, y + b * k, z], [X, y, z + h * k]]) this.push(p, n2, wall); } return this;
  };
  FP.cone = function (x, y, z, r0, r1, h, c, n = 12, turn_ = 0) { for (let i = 0; i < n; i++) { const a = (i + turn_) / n * TAU, b = (i + 1 + turn_) / n * TAU, p = (r, t, Z) => [x + Math.cos(t) * r, y + Math.sin(t) * r, Z], q = c.map(v => v * (0.92 + (i * 5 % 4) / 24)); this.face(p(r0, a, z), p(r0, b, z), p(r1, b, z + h), p(r1, a, z + h), q); if (r1 > 0.5) for (const u of [[x, y, z + h], p(r1, a, z + h), p(r1, b, z + h)]) this.push(u, [0, 0, 1], c); } return this; };
  FP.vault = function (x, y, z, a, b, h, c, ribs) {   // a longhouse: a half barrel covered in bark
    const n = 9, m = Math.round(a / 5); for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const t0 = i / n * Math.PI, t1 = (i + 1) / n * Math.PI, X0 = x - a + j / m * 2 * a, X1 = x - a + (j + 1) / m * 2 * a, p = (X, t) => [X, y + Math.cos(t) * b, z + Math.pow(Math.sin(t), 0.72) * h], q = c.map(v => v * (0.84 + ((i * 31 + j * 17) % 9) / 30)); this.back(p(X0, t0), p(X1, t0), p(X1, t1), p(X0, t1), q); }
    for (const s of [1, -1]) for (let i = 0; i < n; i++) { const t0 = i / n * Math.PI, t1 = (i + 1) / n * Math.PI, p = t => [x + s * a, y + Math.cos(t) * b, z + Math.pow(Math.sin(t), 0.72) * h]; for (const u of [[x + s * a, y, z], p(t0), p(t1)]) this.push(u, [s, 0, 0], c.map(v => v * 0.8)); }
    for (let j = 0; ribs && j <= ribs; j++) { const X = x - a + j / ribs * 2 * a; for (let i = 0; i < n; i++) { const p = t => [X, y + Math.cos(t) * (b + 0.8), z + Math.pow(Math.sin(t), 0.72) * (h + 0.8)]; this.limb(p(i / n * Math.PI), p((i + 1) / n * Math.PI), 0.8, 0.8, C.wood, 4); } } return this;
  };
  const W_ = { brick: hex('#a2553f'), trim: hex('#eee6d2'), slate: hex('#5b6268'), shingle: hex('#7b5a3c'), plank: hex('#a98a5e'), log: hex('#7d5b3a'), dark: hex('#2b241d'), glow: hex('#e9c878'), adobe: hex('#e0c9a0'), white: hex('#efe7d6'), tile: hex('#b9573a'), bark: hex('#9a7a55'), thatch: hex('#c2a35c'), stone: hex('#b4ab98'), paint: hex('#b2402f'), teal: hex('#3f8f86'), rock: hex('#8d867a') };
  function standard(F, x, y, z, h, w = 20) { F.limb([x, y, z], [x, y, z + h], 0.9, 0.7, C.wood, 6); const n = 7; for (let i = 0; i < n; i++) { const p = (u, v) => [x + 1 + u * w, y + Math.sin(u * 5) * 2.4 * u, z + h - v * w * 0.62 - u * u * 2], a = i / n, b = (i + 1) / n; for (const k of [0, 1]) { const q = [p(a, 0), p(b, 0), p(b, 1), p(a, 1)]; F.push(q[0], [0.2, 0.9, 0.5], KEY); F.push(q[1], [0.2, 0.9, 0.5], KEY); F.push(q[2], [0.2, 0.9, 0.5], KEY); F.push(q[0], [0.2, 0.9, 0.5], KEY); F.push(q[2], [0.2, 0.9, 0.5], KEY); F.push(q[3], [0.2, 0.9, 0.5], KEY); } } return F; }
  const opening = (F, x, y, z, a, b, h, c) => F.box(x, y, z, a, b, h, c);
  function windows(F, x0, x1, y, z, n, c = W_.dark) { for (let i = 0; i < n; i++) { const x = n === 1 ? (x0 + x1) / 2 : x0 + (x1 - x0) * i / (n - 1); F.box(x, y, z - 0.6, 3.6, 0.7, 9.2, W_.trim); F.box(x, y + (y > 0 ? 0.5 : -0.5), z, 2.7, 0.7, 7.6, c); } }
  function palisade(F, pts, h, c) { for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; if (p[2]) continue; const l = Math.hypot(q[0] - p[0], q[1] - p[1]), n = Math.round(l / 4.6); for (let k = 0; k < n; k++) { const t = k / n, x = p[0] + (q[0] - p[0]) * t, y = p[1] + (q[1] - p[1]) * t, e = h + (k * 7 % 5) * 0.7, m = c.map(v => v * (0.82 + (k * 13 % 7) / 24)); F.limb([x, y, 0], [x, y, e], 2.4, 2.2, m, 5).limb([x, y, e], [x, y, e + 5], 2.1, 0.2, m, 5); } } }
  function cottage(F, x, y, a, b, h, wall, roof, chim) { F.box(x, y, 0, a, b, h, wall); F.gable(x, y, h - 1, a + 3.5, b + 4, b * 0.95, roof, wall); F.box(x + a * 0.35, y + b, 0, 3.2, 0.9, 9, W_.dark); F.box(x - a * 0.4, y + b, 4, 2.6, 0.8, 5, W_.glow); if (chim) F.box(x - a * 0.6, y - 2, h, 3, 3, b + 7, W_.brick); }
  function sails(F, x, y, z, r, tilt) { for (let k = 0; k < 4; k++) { const a = k / 4 * TAU + 0.4, d = [Math.cos(a), 0, Math.sin(a)], w = [-Math.sin(a), 0, Math.cos(a)], at = (u, v) => [x + d[0] * u + w[0] * v, y, z + d[2] * u + w[2] * v]; F.limb(at(0, 0), at(r, 0), 0.9, 0.6, C.wood, 5); const q = [at(r * 0.22, 0.6), at(r, 0.6), at(r, 7), at(r * 0.22, 7)], n = [0, 1, 0.25]; for (const i of [0, 1, 2, 0, 2, 3]) F.push(q[i], n, k % 2 ? W_.trim : KEY); for (let i = 1; i < 5; i++) F.limb(at(r * (0.2 + i * 0.16), 0.4), at(r * (0.2 + i * 0.16), 7), 0.35, 0.35, C.wood, 4); } F.ball([x, y + 0.8, z], 2, 2, 2, C.wood, 6); }
  function steps(F, x, y, z, a, b, h, n, c, shrink) { for (let i = 0; i < n; i++) { const k = 1 - i * shrink; F.box(x, y, z + i * h, a * k, b * k, h, c.map(v => v * (0.95 - (i % 2) * 0.06)), c.map(v => Math.min(1, v * 1.06))); F.box(x, y, z + i * h + h - 2.2, a * k + 1, b * k + 1, 2.2, W_.paint); } return z + n * h; }
  function stair(F, x, y0, y1, z1, a, c) { const n = Math.round(z1 / 3.4); for (let i = 0; i < n; i++) { const y = y0 + (y1 - y0) * i / n; F.box(x, (y + y1) / 2, i * z1 / n, a, Math.abs(y - y1) / 2 + 1, z1 / n, c, c.map(v => Math.min(1, v * 1.1))); } for (const s of [1, -1]) F.face([x + s * (a + 2), y0 + 2, 0], [x + s * (a + 2), y1, z1 + 2], [x + s * (a - 1), y1, z1 + 2], [x + s * (a - 1), y0 + 2, 0], W_.trim); }
  function temple(F, x, y, z, a, b, h, roof) { F.box(x, y, z, a, b, h, W_.white); F.box(x, y, z + h - 3, a + 1, b + 1, 3, W_.paint); F.box(x, y + b, z, a * 0.45, 0.9, h * 0.72, W_.dark); F.cone(x, y, z + h, a * 1.3, a * 0.55, h * 0.85, roof, 4, 0.5); F.box(x, y, z + h * 1.85, a * 0.5, a * 0.3, 3, W_.teal); }
  function longhouse(F, x, y, a, b, h, door) { F.vault(x, y, 0, a, b, h, W_.bark, Math.round(a / 11)); F.box(x + a, y, 0, 1, 4, h * 0.62, W_.dark); F.box(x + a + 0.6, y, h * 0.66, 0.8, 5.5, 3, KEY); for (let i = -1; i <= 1; i++) F.box(x + i * a * 0.5, y, h - 0.6, 3, 2, 1.6, W_.dark); if (door) F.box(x - a * 0.2, y + b - 0.6, 0, 4, 1, h * 0.55, W_.dark); }
  const BUILD = {
    british: [
      F => { F.box(0, 0, 0, 60, 30, 34, W_.brick); F.box(0, 0, 33, 62, 32, 3, W_.trim); F.gable(0, 0, 36, 64, 35, 24, W_.slate, W_.brick); windows(F, -50, -18, 30, 6, 3); windows(F, 18, 50, 30, 6, 3); windows(F, -50, 50, 30, 21, 7); F.box(0, 32, 0, 12, 4, 30, W_.trim); F.gable(0, 33, 30, 14, 6, 6, W_.slate, W_.trim); F.box(0, 36, 0, 5, 1, 15, W_.dark); for (const s of [1, -1]) F.limb([s * 9, 38, 0], [s * 9, 38, 28], 1.6, 1.4, W_.trim, 7); F.box(0, 4, 46, 11, 11, 26, W_.trim); F.ball([0, 15.4, 62], 4.4, 0.8, 4.4, W_.dark, 10); F.ball([0, 15.9, 62], 3.6, 0.8, 3.6, W_.trim, 10); F.cone(0, 4, 72, 14, 0, 22, W_.slate, 8, 0.5); standard(F, 0, 4, 92, 24, 24); for (const s of [1, -1]) F.box(s * 44, -8, 48, 4, 4, 16, W_.brick); },
      F => { cottage(F, -24, -18, 20, 13, 15, W_.trim, W_.shingle, 1); cottage(F, 22, -6, 18, 13, 14, W_.plank, W_.slate, 1); cottage(F, -14, 26, 17, 12, 13, W_.brick, W_.shingle, 0); for (let i = 0; i < 6; i++) F.limb([14 + i * 6, 30, 0], [14 + i * 6, 30, 7], 0.9, 0.8, C.wood, 5); F.limb([13, 30, 5], [46, 30, 5], 0.7, 0.7, C.wood, 5); standard(F, 44, 24, 0, 30, 13); },
      F => { F.cone(0, 0, 0, 20, 12, 46, W_.trim, 8, 0.5); F.cone(0, 0, 0, 22, 21, 7, W_.rock, 8, 0.5); F.cone(0, 0, 46, 14, 2, 13, W_.shingle, 8, 0.5); F.box(0, 17.5, 0, 4, 2.5, 12, W_.dark); F.box(0, 15, 24, 2.4, 2.5, 5, W_.dark); sails(F, 0, 17.5, 46, 34); F.box(-26, 12, 0, 6, 5, 7, W_.thatch); F.ball([27, 14, 4], 6, 5, 6, W_.thatch, 8); },
      null,
      F => { palisade(F, [[-74, -58], [74, -58], [74, 58], [14, 58, 1], [-14, 58], [-74, 58]], 21, W_.log); for (const [x, y] of [[-74, -58], [74, -58], [74, 58], [-74, 58]]) { F.box(x, y, 0, 13, 13, 22, W_.log); F.box(x, y, 21, 17, 17, 14, W_.plank); F.cone(x, y, 35, 25, 2, 15, W_.shingle, 4, 0.5); for (const s of [-7, 7]) { F.box(x + s, y + 17, 27, 2, 0.8, 3, W_.dark); F.box(x - 17, y + s, 27, 0.8, 2, 3, W_.dark); F.box(x + 17, y + s, 27, 0.8, 2, 3, W_.dark); } } for (const s of [1, -1]) F.limb([s * 14, 58, 0], [s * 14, 58, 32], 2.6, 2.4, W_.log, 7); F.limb([-16, 58, 30], [16, 58, 30], 2, 2, W_.log, 6); F.box(-14, -22, 0, 38, 16, 18, W_.plank); F.gable(-14, -22, 18, 42, 20, 14, W_.slate, W_.plank); windows(F, -44, 16, -6, 5, 5); F.box(42, 6, 0, 14, 20, 15, W_.brick); F.gable(42, 6, 15, 18, 23, 12, W_.shingle, W_.brick); standard(F, 4, 24, 0, 62, 30); },
      F => { F.box(0, -14, 0, 56, 18, 20, W_.plank); F.gable(0, -14, 19, 61, 24, 19, W_.shingle, W_.plank); for (let i = 0; i < 5; i++) F.box(-42 + i * 21, 4, 0, 7, 0.8, 14, W_.dark); for (let i = 0; i < 6; i++) F.box(-52.5 + i * 21, 4.4, 0, 1.3, 1, 17, W_.trim); for (let i = 0; i <= 11; i++) F.limb([-58 + i * 10.5, 50, 0], [-58 + i * 10.5, 50, 12], 1.1, 1, C.wood, 5); for (const z of [6, 10.5]) { F.limb([-58, 50, z], [57, 50, z], 0.8, 0.8, C.wood, 5); for (const s of [-58, 57]) F.limb([s, 6, z], [s, 50, z], 0.8, 0.8, C.wood, 5); } F.ball([-40, 28, 4], 9, 8, 7, W_.thatch, 9); F.box(34, 30, 0, 9, 3.4, 5, C.wood); standard(F, 58, -14, 0, 44, 18); },
      F => { F.box(0, 0, 0, 21, 21, 24, W_.log); for (let i = 1; i < 6; i++) F.box(0, 0, i * 4, 21.5, 21.5, 0.8, W_.dark); F.box(0, 0, 24, 27, 27, 17, W_.plank); F.cone(0, 0, 41, 40, 3, 19, W_.shingle, 4, 0.5); F.box(0, 21.5, 0, 4.4, 1, 13, W_.dark); for (const s of [-14, 0, 14]) { F.box(s, 27, 31, 2.6, 0.9, 3.4, W_.dark); F.box(27, s, 31, 0.9, 2.6, 3.4, W_.dark); F.box(-27, s, 31, 0.9, 2.6, 3.4, W_.dark); } standard(F, 0, 0, 58, 20, 18); }
    ],
    spanish: [
      F => { F.box(-8, -6, 0, 50, 24, 36, W_.white); F.gable(-8, -6, 36, 54, 28, 17, W_.tile, W_.white); for (let i = 0; i < 4; i++) F.box(-46 + i * 24, 18.6, 14, 3, 1, 11, W_.dark); F.box(52, 0, 0, 13, 28, 46, W_.white); for (const s of [1, -1]) { F.box(52, s * 19, 46, 11, 9, 22, W_.white); F.box(52, s * 19 + 9, 52, 4, 1, 11, W_.dark); F.box(63, s * 19, 52, 1, 4, 11, W_.dark); F.ball([57, s * 19, 57], 2.6, 2.6, 3.2, C.bronze, 7); F.cone(52, s * 19, 68, 11, 2, 13, W_.tile, 8, 0.5); F.limb([52, s * 19, 80], [52, s * 19, 90], 0.8, 0.8, C.gold, 5); F.limb([52, s * 19 - 3, 87], [52, s * 19 + 3, 87], 0.7, 0.7, C.gold, 5); } F.box(65, 0, 0, 1, 7, 19, W_.dark); F.box(65.6, 0, 20, 1, 9, 2.6, KEY); F.box(-46, 34, 0, 12, 12, 16, W_.adobe); F.box(-20, 40, 0, 40, 2, 9, W_.adobe); F.box(-60, 6, 0, 2, 32, 9, W_.adobe); standard(F, 18, 46, 0, 46, 24); },
      F => { const hut = (x, y, a, b, h) => { F.box(x, y, 0, a, b, h, W_.adobe, W_.adobe.map(v => v * 0.9)); F.box(x, y, h, a + 0.4, b + 0.4, 2.6, W_.adobe.map(v => v * 1.05)); F.box(x, y, h + 1.2, a - 2, b - 2, 1.6, W_.adobe.map(v => v * 0.72)); for (let i = -2; i <= 2; i++) F.limb([x + i * a * 0.4, y + b - 1, h - 3], [x + i * a * 0.4, y + b + 3, h - 3], 0.8, 0.8, C.wood, 5); F.box(x + a * 0.3, y + b, 0, 3, 0.9, 9, W_.dark); F.box(x - a * 0.4, y + b, 5, 2.2, 0.8, 4, W_.teal); }; hut(-22, -18, 21, 15, 16); hut(22, -12, 17, 15, 21); hut(-10, 22, 18, 13, 13); F.cone(30, 28, 0, 6, 5, 8, W_.adobe, 9); standard(F, 44, 14, 0, 30, 13); },
      F => { F.cone(0, 0, 0, 20, 17, 40, W_.white, 12); F.cone(0, 0, 40, 22, 1, 17, W_.tile, 12); F.box(0, 18, 0, 4, 2.5, 12, W_.dark); F.box(0, 17, 24, 2.4, 2, 5, W_.dark); sails(F, 0, 20, 41, 33); F.ball([-28, 12, 4], 7, 6, 6, W_.thatch, 8); F.cone(28, 14, 0, 5, 4, 7, W_.adobe, 8); },
      null,
      F => { const wall = (x, y, a, b) => { F.box(x, y, 0, a, b, 21, W_.adobe); for (let t = -1; t <= 1.001; t += 0.2) F.box(x + (a > b ? t * (a - 3) : 0), y + (a > b ? 0 : t * (b - 3)), 21, a > b ? 2.6 : b > a ? a : 2.6, a > b ? b : 2.6, 4, W_.adobe); }; wall(0, -58, 72, 4); wall(-72, 0, 4, 58); wall(72, 0, 4, 58); wall(-45, 58, 27, 4); wall(45, 58, 27, 4); F.box(0, 58, 0, 18, 7, 31, W_.white); F.box(0, 65.5, 0, 9, 1, 20, W_.dark); F.box(0, 65, 24, 14, 1, 4, KEY); F.gable(0, 58, 31, 21, 9, 8, W_.tile, W_.white); for (const [x, y] of [[-72, -58], [72, -58], [72, 58], [-72, 58]]) { F.cone(x, y, 0, 17, 15, 31, W_.adobe, 12); F.cone(x, y, 31, 17, 17, 4, W_.white, 12); F.cone(x, y, 35, 18, 1, 13, W_.tile, 12); } F.box(-26, -26, 0, 36, 15, 18, W_.white); F.gable(-26, -26, 18, 39, 19, 12, W_.tile, W_.white); F.box(40, -14, 0, 14, 28, 16, W_.white); F.cone(40, -14, 16, 34, 6, 10, W_.tile, 4, 0.5); standard(F, 2, 16, 0, 60, 30); },
      F => { F.box(0, -16, 0, 56, 17, 20, W_.adobe); F.gable(0, -16, 19, 60, 23, 14, W_.tile, W_.adobe); for (let i = 0; i < 5; i++) { F.box(-42 + i * 21, 1, 0, 7, 0.9, 11, W_.dark); F.cone(-42 + i * 21, 1.2, 11, 7, 0.1, 4, W_.dark, 8); } for (const [x, y, a, b] of [[0, 50, 58, 2.4], [-58, 26, 2.4, 24], [58, 26, 2.4, 24]]) F.box(x, y, 0, a, b, 9, W_.adobe); F.ball([-36, 28, 4], 9, 8, 7, W_.thatch, 9); F.box(32, 28, 0, 9, 3.4, 5, C.wood); standard(F, 58, -16, 0, 44, 18); },
      F => { F.cone(0, 0, 0, 24, 19, 42, W_.stone, 14); for (let i = 1; i < 6; i++) F.cone(0, 0, i * 7, 24.4 - i * 0.85, 24.3 - i * 0.85, 0.9, W_.stone.map(v => v * 0.7), 14); F.cone(0, 0, 42, 24, 24, 5, W_.stone, 14); for (let i = 0; i < 9; i++) { const a = i / 9 * TAU; F.box(Math.cos(a) * 21, Math.sin(a) * 21, 47, 3, 3, 5, W_.stone); } F.box(0, 23, 0, 4.4, 2, 13, W_.dark); for (const a of [0.2, 1.1, 2, 2.9]) F.box(Math.cos(a) * 21, Math.sin(a) * 21, 27, 1.6, 1.6, 7, W_.dark); standard(F, 0, 0, 47, 32, 20); }
    ],
    iroquois: [
      F => { longhouse(F, -4, -22, 66, 23, 33, 1); longhouse(F, 6, 34, 44, 17, 24, 1); F.cone(-58, 34, 0, 9, 9, 2, W_.rock, 10); F.limb([-62, 31, 2], [-54, 37, 4], 1.4, 1.4, C.wood, 5); F.limb([-62, 37, 2], [-54, 31, 4], 1.4, 1.4, C.wood, 5); F.ball([-58, 34, 5], 2.6, 2.6, 4, W_.glow, 6); standard(F, 64, 14, 0, 58, 26); for (let i = 0; i < 4; i++) F.limb([-30 + i * 14, 62, 0], [-30 + i * 14, 62, 13], 1, 0.9, C.wood, 5); F.limb([-32, 62, 12], [14, 62, 12], 0.8, 0.8, C.wood, 5); for (let i = 0; i < 6; i++) F.box(-28 + i * 7.5, 62, 4, 2.6, 0.5, 8, i % 2 ? C.buck : W_.bark); },
      F => { longhouse(F, 0, -14, 46, 18, 25, 1); longhouse(F, -8, 28, 30, 13, 18, 1); standard(F, 44, 22, 0, 30, 13); F.ball([38, 34, 3], 5, 5, 5, C.buck, 7); },
      F => { F.box(0, -6, 7, 15, 11, 15, W_.bark); for (const [x, y] of [[-13, -15], [13, -15], [-13, 3], [13, 3]]) F.limb([x, y, 0], [x, y, 8], 1.5, 1.4, C.wood, 6); F.gable(0, -6, 21, 19, 15, 13, W_.bark.map(v => v * 0.86), W_.bark); for (let i = 0; i < 2; i++) { F.limb([-22 + i * 44, 20, 0], [-22 + i * 44, 20, 20], 1.2, 1, C.wood, 5); } F.limb([-24, 20, 19], [24, 20, 19], 1, 1, C.wood, 5); for (let i = 0; i < 11; i++) F.limb([-20 + i * 4, 20, 18], [-20 + i * 4, 20.6, 10], 1.5, 0.9, i % 4 ? hex('#e0b548') : W_.paint, 5); F.box(0, 5.4, 10, 3.4, 0.8, 9, W_.dark); F.box(0, 6, 20, 6, 0.6, 2.4, KEY); },
      null,
      F => { const ringP = []; for (let i = 0; i < 20; i++) { const a = (i + 5.5) / 20 * TAU; ringP.push([Math.cos(a) * 84, Math.sin(a) * 66, i === 19 ? 1 : 0]); } palisade(F, ringP, 25, W_.log); longhouse(F, -10, -22, 48, 18, 25, 1); longhouse(F, 30, 18, 24, 12, 18, 0); for (const [x, y] of [[-70, -36], [70, -36], [-62, 44], [60, 46]]) { for (const [a, b] of [[-6, -6], [6, -6], [-6, 6], [6, 6]]) F.limb([x + a, y + b, 0], [x + a, y + b, 36], 1.5, 1.3, W_.log, 6); F.box(x, y, 30, 10, 10, 2, W_.plank); F.box(x, y, 32, 10.6, 10.6, 6, W_.bark); F.cone(x, y, 46, 16, 1, 9, W_.bark, 4, 0.5); } standard(F, -34, 24, 0, 58, 28); },
      F => { longhouse(F, 0, -14, 56, 20, 29, 1); for (let i = 0; i < 6; i++) { const x = -45 + i * 18; F.limb([x, 34, 0], [x, 34, 22], 1.5, 1.3, W_.log, 6); F.ball([x, 35, 17], 4.6, 1, 4.6, i % 2 ? KEY : C.buck, 9); F.limb([x - 4, 36, 4], [x + 4, 36, 24], 0.5, 0.5, C.wood, 4); } F.limb([-46, 34, 21], [46, 34, 21], 1, 1, C.wood, 5); standard(F, 62, 10, 0, 46, 20); },
      F => { for (const [a, b] of [[-15, -15], [15, -15], [-15, 15], [15, 15]]) F.limb([a * 1.2, b * 1.2, 0], [a, b, 44], 2.2, 1.9, W_.log, 7); for (const z of [14, 28]) { F.limb([-17, 17, z], [17, 17, z + 8], 1, 1, C.wood, 5); F.limb([17, -17, z], [17, 17, z + 8], 1, 1, C.wood, 5); F.limb([-17, -17, z], [-17, 17, z + 8], 1, 1, C.wood, 5); } F.box(0, 0, 40, 20, 20, 2.6, W_.plank); F.box(0, 20, 42, 20, 1, 9, W_.bark); F.box(20, 0, 42, 1, 20, 9, W_.bark); F.box(-20, 0, 42, 1, 20, 9, W_.bark); F.cone(0, 0, 62, 32, 2, 15, W_.bark, 4, 0.5); for (const [a, b] of [[-18, -18], [18, -18], [-18, 18], [18, 18]]) F.limb([a, b, 42], [a, b, 63], 1.3, 1.2, W_.log, 5); for (let i = 0; i < 9; i++) F.limb([-5, 24 - i * 0.6, i * 4.6], [5, 24 - i * 0.6, i * 4.6], 0.8, 0.8, C.wood, 5); standard(F, 0, 0, 76, 18, 18); }
    ],
    aztec: [
      F => { const c = W_.stone.map(v => Math.min(1, v * 1.08)), z = steps(F, 0, -6, 0, 78, 64, 15, 4, c, 0.19); stair(F, 0, 78, 24, z, 15, W_.stone); temple(F, -15, -12, z, 12, 9, 17, W_.teal.map(v => v * 0.9)); temple(F, 15, -12, z, 12, 9, 17, W_.paint); standard(F, 0, 4, z, 34, 22); for (const s of [1, -1]) { F.cone(s * 24, 72, 0, 4, 5, 7, W_.stone, 8); F.ball([s * 24, 72, 9], 2.8, 2.8, 4, W_.glow, 6); } },
      F => { const hut = (x, y, a, b, h) => { F.box(x, y, 0, a + 3, b + 3, 3, W_.stone); F.box(x, y, 3, a, b, h, W_.adobe.map(v => v * 0.95)); F.box(x, y, 4, a + 0.5, b + 0.5, 3, W_.paint); F.cone(x, y, h + 3, a * 1.5, 3, h * 0.95, W_.thatch, 4, 0.5); F.box(x, y + b, 3, 3.4, 0.9, 10, W_.dark); }; hut(-25, -18, 15, 13, 15); hut(22, -16, 16, 13, 15); hut(-4, 24, 15, 12, 14); F.ball([28, 26, 4], 4, 4, 5, W_.tile, 7); F.ball([35, 21, 3], 3, 3, 4, W_.tile, 7); standard(F, 46, 8, 0, 30, 13); },
      F => { for (const [x, y, k] of [[-13, -6, 1], [15, -4, 0.85]]) { F.cone(x, y, 0, 8 * k, 10 * k, 5, W_.stone, 10); F.ball([x, y, 17 * k], 13 * k, 13 * k, 13 * k, W_.adobe, 12); F.cone(x, y, 27 * k, 15 * k, 1, 13 * k, W_.thatch, 12); F.box(x, y + 12.4 * k, 13 * k, 2.4, 1, 5, W_.dark); } for (let i = 0; i < 5; i++) F.ball([-18 + i * 9, 24, 2.4], 3, 2.4, 2.4, i % 2 ? hex('#e0b548') : W_.tile, 6); F.box(-13, 7.4, 22, 5, 0.6, 2.4, KEY); },
      null,
      F => { const c = W_.stone, z = steps(F, 0, 0, 0, 84, 66, 12, 1, c, 0); for (const [x, y, a, b] of [[0, -62, 80, 3], [-80, 0, 3, 62], [80, 0, 3, 62], [-50, 62, 30, 3], [50, 62, 30, 3]]) { F.box(x, y, z, a, b, 15, W_.white); F.box(x, y, z + 12, a + 0.6, b + 0.6, 3, W_.paint); for (let t = -0.9; t <= 0.91; t += 0.3) F.box(x + (a > b ? t * a : 0), y + (a > b ? 0 : t * b), z + 15, a > b ? 4 : 3, a > b ? 3 : 4, 5, W_.white); } stair(F, 0, 78, 62, z, 17, W_.stone); for (const s of [1, -1]) { F.box(s * 20, 62, z, 5, 5, 24, W_.stone); F.box(s * 20, 62, z + 21, 6, 6, 4, W_.teal); } F.box(-34, -26, z, 32, 18, 17, W_.white); F.box(-34, -26, z + 14, 33, 19, 3.4, W_.paint); for (let i = 0; i < 4; i++) F.box(-58 + i * 16, -7.6, z, 4, 1, 12, W_.dark); temple(F, 42, -18, z + 10, 14, 11, 17, W_.thatch); F.box(42, -18, z, 20, 17, 10, W_.stone); standard(F, 4, 22, z, 50, 28); },
      F => { const c = C.spot.map(v => Math.min(1, v * 1.02)), z = steps(F, 0, -6, 0, 62, 42, 10, 2, W_.stone, 0.15); stair(F, 0, 54, 30, z, 11, W_.stone); F.box(0, -12, z, 42, 18, 20, c); for (let i = 0; i < 17; i++) F.ball([-38 + (i * 23) % 77, 6.2, z + 4 + (i * 7) % 14], 1.8, 0.8, 1.6, C.night, 5); F.box(0, -12, z + 17, 43.5, 19.5, 4, W_.paint); F.cone(0, -12, z + 21, 40, 16, 14, W_.thatch, 4, 0.5); F.box(0, 6.4, z, 6, 1, 14, W_.dark); for (const s of [1, -1]) { F.ball([s * 22, 42, 9], 6, 8, 8, c, 8); F.ball([s * 22, 48, 16], 5, 5, 5, c, 8); F.ball([s * 22 - 3, 48, 21], 1.6, 1.4, 2, c, 5); F.ball([s * 22 + 3, 48, 21], 1.6, 1.4, 2, c, 5); } standard(F, 52, 10, z, 40, 18); },
      F => { const z = steps(F, 0, 0, 0, 26, 26, 11, 4, W_.stone, 0.12); F.box(0, 27, 0, 4.4, 1, 13, W_.dark); F.box(0, 0, z, 17, 17, 3, W_.white); for (const [a, b] of [[-13, -13], [13, -13], [-13, 13], [13, 13]]) F.limb([a, b, z + 3], [a, b, z + 16], 1.5, 1.4, C.wood, 6); F.cone(0, 0, z + 15, 26, 3, 14, W_.thatch, 4, 0.5); standard(F, 0, 0, z + 28, 18, 18); }
    ]
  };
  const ORE = { 2: hex('#a8a294'), 3: hex('#e0b03a'), 4: hex('#a8593c'), 5: hex('#2c2b2d') };
  function boulders(F, k, n, r, seed) { let s = seed; const R = () => (s = (s * 16807) % 2147483647) / 2147483647; for (let i = 0; i < n; i++) { const a = R() * TAU, d = Math.sqrt(R()) * r, q = 5 + R() * 8, x = Math.cos(a) * d, y = Math.sin(a) * d * 0.9, m = 0.85 + R() * 0.25, c = mix(W_.rock, k === 2 ? hex('#c9c2b2') : k === 5 ? hex('#4a484a') : W_.rock, 0.7).map(v => v * m); F.ball([x, y, q * 0.35], q * 1.2, q, q * 0.8, c, 6); for (let j = 0; j < (k === 2 ? 1 : 3); j++) { const b = R() * TAU, u = R() * 0.9; F.ball([x + Math.cos(b) * q * 0.8 * u, y + Math.sin(b) * q * 0.8 * u, q * 0.35 + q * 0.72 * Math.sqrt(1 - u * u * 0.6)], 2.4, 2.2, 1.9, ORE[k], 5); } } return F; }
  function mine(native, k) {
    const F = new Figure(); boulders(F, k, 15, 40, k * 77 + 5); F.ball([0, -12, 0], 36, 26, 24, W_.rock, 12); F.ball([-18, -4, 0], 20, 18, 17, W_.rock.map(v => v * 0.92), 10); F.ball([20, -2, 0], 18, 17, 15, W_.rock.map(v => v * 1.06), 10);
    F.box(0, 15, 0, 9, 2, 17, W_.dark); const w = native ? W_.log : W_.plank; for (const s of [1, -1]) F.limb([s * 10, 17, 0], [s * 9, 17, 19], 2, 1.8, w, 6); F.limb([-13, 17, 19], [13, 17, 19], 2.2, 2.2, w, 6); F.box(0, 17.8, 21, 8, 0.8, 3.4, KEY);
    if (!native) { for (const s of [1, -1]) { F.limb([s * 15, -24, 0], [s * 3, -12, 48], 1.8, 1.5, w, 6); F.limb([s * 15, 4, 8], [s * 3, -12, 48], 1.8, 1.5, w, 6); } F.ball([0, -12, 49], 1.6, 5, 5, C.iron, 9); F.limb([0, -12, 49], [0, 2, 16], 0.5, 0.5, C.iron, 4); for (const s of [1, -1]) F.limb([s * 4, 18, 0.6], [s * 4, 44, 0.6], 0.7, 0.7, C.iron, 4); } else for (let i = 0; i < 7; i++) F.limb([-24, 20 - i * 2.4, i * 3.2], [-15, 20 - i * 2.4, i * 3.2], 0.8, 0.8, C.wood, 5);
    F.box(0, 34, 2.4, 6.5, 8, 7, native ? W_.bark : C.iron); F.ball([0, 34, 9], 6, 7.4, 4, ORE[k], 7); F.ball([30, 26, 2], 9, 8, 6, ORE[k], 8); return F;
  }
  /* one patch of a field. stage: 0 bare, 1 sprouts, 2 green, 3 half harvested, 4 ripe */
  function field_(maize, stage) {
    const F = new Figure(); let s = 99; const R = () => (s = (s * 16807) % 2147483647) / 2147483647, soil = hex('#8a6a43'), straw = hex('#cdb273'), leaf = [hex('#7fa043'), hex('#a3bb55')];
    F.box(0, 1, -3, 30, 29.5, 3, soil); for (let y = -24, row = 0; y <= 26; y += 10, row++) {
      F.limb([-29.5, y + 4, -1.5], [29.5, y + 4, -1.5], 2, 2, mix(soil, hex('#75583a'), 0.5 + R() * 0.5), 6);
      for (let x = -27; x <= 27; x += 5.2) {
        const q = R(), a = x + R() * 2 - 1, cut = stage === 3 && row % 2; if (stage === 0 || cut) { if (q > 0.35) F.limb([a, y, 0], [a + q - 0.5, y, 1.8 + q * 1.4], 0.9, 0.8, straw, 4); continue; }
        if (stage === 1) { F.limb([a, y, 0], [a + q * 2 - 1, y, 2.6 + q * 1.8], 0.9, 0.5, mix(leaf[0], leaf[1], q), 4); continue; }
        if (maize) { const h = stage === 2 ? 7 + q * 4 : 11 + q * 6; F.limb([a, y, 0], [a + R() * 2 - 1, y, h], 0.9, 0.5, stage === 2 ? mix(hex('#5f8a33'), leaf[0], q) : mix(hex('#6f8f35'), hex('#9aa946'), q), 4); if (stage > 2 && q > 0.45) F.ball([a, y + 0.8, h * 0.62], 1.3, 1.3, 2.5, hex('#e6bf4b'), 4); F.limb([a, y, h * 0.5], [a + 4 * (q - 0.5) * 2, y + 2, h * 0.9], 0.8, 0.3, hex('#7c9a3c'), 4); }
        else F.limb([a, y, 0], [a + R() * 3 - 1, y + R() * 2 - 1, stage === 2 ? 5 + q * 3 : 7 + q * 4], 1.3, 1.5, stage === 2 ? mix(leaf[0], leaf[1], q) : mix(hex('#c9a244'), hex('#e6c868'), q), 4);
      }
    } return F;
  }
  function site(h) { const F = new Figure(), a = h * 27; for (const s of [1, -1]) { F.limb([-a, s * a * 0.8, 1.6], [a, s * a * 0.8, 1.6], 1.8, 1.8, W_.plank, 6); F.limb([s * a, -a * 0.8, 1.6], [s * a, a * 0.8, 1.6], 1.8, 1.8, W_.plank, 6); for (const t of [1, -1]) F.limb([s * a, t * a * 0.8, 0], [s * a, t * a * 0.8, 16], 1.7, 1.5, W_.log, 6); } for (let i = 0; i < 5; i++) F.limb([-a * 0.5, a * 0.1 + i * 3.4, 1.8 + (i % 2)], [a * 0.3, a * 0.16 + i * 3.4, 1.8 + (i % 2)], 1.7, 1.6, W_.log, 6); for (let i = 0; i < 7; i++) F.ball([a * 0.55 + (i * 5) % 12, -a * 0.3 + (i * 7) % 16, 3 + (i % 3) * 2], 4, 3.6, 3, W_.stone, 6); return F; }
  function* town(nations) {   // all buildings of a battle on one sheet, seen from one side
    const list = [], turn_ = 0.42, add = (F, key, th) => list.push({ key, v: new Float32Array(F.v), th }); let native = 0, euro_ = 0;
    for (const n of nations) { for (let k = 0; k < 7; k++) { if (!BUILD[n][k]) continue; const F = new Figure(); BUILD[n][k](F); add(F, 'b/' + n + '/' + k, n === 'aztec' ? 0.2 : turn_); yield; } if (n === 'iroquois' || n === 'aztec') native = 1; else euro_ = 1; }
    for (let t = 0; t < 2; t++) if (t ? native : euro_) { for (const k of [2, 3, 4, 5]) { add(mine(t, k), 'mine/' + t + '/' + k, 0.25); yield; } for (let k = 0; k < 5; k++) { add(field_(t, k), 'field/' + t + '/' + k, 0); yield; } }
    for (const k of [2, 3, 4, 5]) add(boulders(new Figure(), k, 17, 46, k * 31 + 3), 'dep/' + k, 0); yield; for (const h of [2, 3]) add(site(h), 'site/' + h, turn_); return list;
  }

  /* turn.xy: which way it faces. turn.z: 1 = leaves, lit a little softer. place: where its corner is, and where that goes on the sheet */
  const VS = `attribute vec3 p;attribute vec3 n;attribute vec3 c;uniform vec3 turn;uniform vec4 place;uniform float size;varying vec3 N;varying vec3 K;
    vec3 tilt(vec3 a){vec2 q=vec2(a.x*turn.x-a.y*turn.y,a.x*turn.y+a.y*turn.x);return vec3(q.x,q.y*${SY}-a.z*${SZ},q.y*${SZ}+a.z*${SY});}
    void main(){vec3 a=tilt(p);vec2 s=(a.xy-place.xy)*size+place.zw;gl_Position=vec4(s.x/1024.-1.,1.-s.y/1024.,-a.z/400.,1.);N=tilt(n)+vec3(0.,0.,turn.z);K=c;}`;
  const FS = 'precision highp float;varying vec3 N;varying vec3 K;void main(){vec3 n=normalize(N);float d=max(0.,dot(n,normalize(vec3(-.55,-.62,.56))));float r=smoothstep(.02,.55,n.z);gl_FragColor=vec4(min(vec3(1.),K*(.5+.68*d)*mix(.42,1.,r)),1.);}';

  /* Answers { canvas, at: {key: {x,y,w,h,ox,oy}}, size }. Sizes in the list are pixels at zoom 1. A nation is a lot of work for a
   * phone, so this stops after every little bit (yield, 'wait' = nothing to do right now) and can be carried on later. sheet() does all of it in one go. */
  function sheet(nation, scale) { const b = bake(nation, scale); let r; do r = b.next(); while (!r.done); return r.value; }
  function* bake(nation, scale) {
    const list = yield* plan(nation), W = 2048, H = 2048, pad = 3;
    for (const e of list) {   // measure it from the angled view
      const c = Math.cos(e.th), s = Math.sin(e.th), v = e.v; let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
      for (let i = 0; i < v.length; i += 9) { const x = v[i] * c - v[i + 1] * s, y = (v[i] * s + v[i + 1] * c) * SY - v[i + 2] * SZ; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      e.x0 = x0 - 0.5; e.y0 = y0 - 0.5; e.lw = x1 - x0 + 1; e.lh = y1 - y0 + 1; yield;
    }
    for (const order = [...list]; ; scale *= 0.94) {   // too much for one sheet? A little smaller, then
      let x = pad, y = pad, row = 0; for (const e of list) { e.w = Math.ceil(e.lw * scale); e.h = Math.ceil(e.lh * scale); } order.sort((a, b) => b.h - a.h);
      for (const e of order) { if (x + e.w + pad > W) { x = pad; y += row + pad; row = 0; } e.x = x; e.y = y; x += e.w + pad; row = Math.max(row, e.h); } if (y + row + (nation ? 4 : 260) <= H || scale <= 0.5) break;
    }
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const gl = cv.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: true, preserveDrawingBuffer: true }); if (!gl) throw new Error('no-webgl'); const lose = gl.getExtension('WEBGL_lose_context');
    const pr = gl.createProgram(); for (const [t, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]]) { const sh = gl.createShader(t); gl.shaderSource(sh, src); gl.compileShader(sh); gl.attachShader(pr, sh); } gl.linkProgram(pr); gl.useProgram(pr); const [turn, place, size] = ['turn', 'place', 'size'].map(n => gl.getUniformLocation(pr, n));
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); ['p', 'n', 'c'].forEach((n, i) => { const l = gl.getAttribLocation(pr, n); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 3, gl.FLOAT, false, 36, i * 12); });
    gl.viewport(0, 0, W, H); gl.enable(gl.DEPTH_TEST); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.uniform1f(size, scale); const at = {}, out = document.createElement('canvas'), g = out.getContext('2d'); let on = null;
    try {
      for (const e of list) {
        if (e.v !== on) { on = e.v; yield; gl.bufferData(gl.ARRAY_BUFFER, on, gl.STREAM_DRAW); }
        gl.uniform3f(turn, Math.cos(e.th), Math.sin(e.th), e.key.startsWith('tr') ? 1 : 0); gl.uniform4f(place, e.x0, e.y0, e.x, e.y); gl.drawArrays(gl.TRIANGLES, 0, on.length / 9); at[e.key] = { x: e.x, y: e.y, w: e.w, h: e.h, ox: e.x0, oy: e.y0, lw: e.w / scale, lh: e.h / scale }; e.v = null;
      }
      const sent = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); for (let i = 0; i < 300 && gl.getSyncParameter(sent, gl.SYNC_STATUS) !== gl.SIGNALED; i++) yield 'wait';   // the graphics chip is still busy: come back later
      out.width = W; out.height = H; g.drawImage(cv, 0, 0);
    } finally { if (lose) lose.loseContext(); }
    if (nation) return { canvas: out, at, W, H, scale };
    /* soft things: smoke, muzzle flash, shadow, grass tufts */
    let ex = pad; const ey = H - 256; const put = (key, w, h, lw, lh, ox, oy, f) => { g.save(); g.translate(ex, ey); g.beginPath(); g.rect(0, 0, w, h); g.clip(); f(g); g.restore(); at[key] = { x: ex, y: ey, w, h, ox, oy, lw, lh }; ex += w + pad; };
    for (let n = 0; n < 4; n++) put('smoke/' + n, 128, 128, 1, 1, -0.5, -0.5, g => { for (let i = 0; i < 34; i++) { const a = Math.random() * TAU, r = Math.pow(Math.random(), 0.7) * 34, q = 14 + Math.random() * 14, X = 64 + Math.cos(a) * r, Y = 64 + Math.sin(a) * r, l = 196 + Math.random() * 44 - (Y - 64) * 0.5, gr = g.createRadialGradient(X, Y, 0, X, Y, q); gr.addColorStop(0, `rgba(${l | 0},${l | 0},${l * 0.97 | 0},.2)`); gr.addColorStop(1, `rgba(${l | 0},${l | 0},${l * 0.97 | 0},0)`); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); } });
    put('flash', 48, 48, 24, 24, -12, -12, g => { const gr = g.createRadialGradient(24, 24, 0, 24, 24, 24); gr.addColorStop(0, 'rgba(255,250,214,1)'); gr.addColorStop(0.3, 'rgba(255,205,90,.95)'); gr.addColorStop(0.65, 'rgba(240,120,30,.4)'); gr.addColorStop(1, 'rgba(220,80,20,0)'); g.fillStyle = gr; g.fillRect(0, 0, 48, 48); });
    put('shadow', 96, 48, 30, 12, -7, -6, g => { g.scale(1, 0.5); const gr = g.createRadialGradient(34, 48, 0, 44, 48, 46); gr.addColorStop(0, 'rgba(16,20,10,.62)'); gr.addColorStop(0.5, 'rgba(16,20,10,.36)'); gr.addColorStop(1, 'rgba(16,20,10,0)'); g.fillStyle = gr; g.fillRect(0, 0, 96, 96); });
    for (let n = 0; n < 5; n++) put('tuft/' + n, 48, 40, 18, 15, -9, -13, g => { for (let i = 0; i < 16; i++) { const X = 10 + Math.random() * 28, l = 12 + Math.random() * 20, t = Math.random(); g.strokeStyle = n === 3 ? `rgb(${150 + t * 40 | 0},${140 + t * 30 | 0},${80 + t * 20 | 0})` : `rgb(${70 + t * 60 | 0},${96 + t * 44 | 0},${40 + t * 24 | 0})`; g.lineWidth = 1.6; g.beginPath(); g.moveTo(X, 37); g.quadraticCurveTo(X + (X - 24) * 0.2, 37 - l * 0.6, X + (X - 24) * 0.6 + Math.random() * 4, 37 - l); g.stroke(); if (n === 4 && i % 3 === 0) { g.fillStyle = ['#f1e4b4', '#e6c14e', '#d9dfe8'][i % 3 + (i % 2)] || '#f1e4b4'; g.beginPath(); g.arc(X + (X - 24) * 0.6, 37 - l, 2.6, 0, 7); g.fill(); } } });
    for (let n = 0; n < 2; n++) put('rock/' + n, 48, 36, 16, 12, -8, -9, g => { for (const [x, y, r, l] of n ? [[22, 22, 11, 128], [34, 26, 7, 112]] : [[24, 21, 13, 136]]) { const gr = g.createRadialGradient(x - r * 0.4, y - r * 0.6, 1, x, y, r * 1.2); gr.addColorStop(0, `rgb(${l + 52},${l + 48},${l + 36})`); gr.addColorStop(1, `rgb(${l - 54},${l - 54},${l - 56})`); g.fillStyle = gr; g.beginPath(); g.ellipse(x, y, r, r * 0.72, 0.1, 0, 7); g.fill(); } });
    put('dust', 96, 96, 1, 1, -0.5, -0.5, g => { for (let i = 0; i < 26; i++) { const a = Math.random() * TAU, r = Math.random() * 26, q = 9 + Math.random() * 12, X = 48 + Math.cos(a) * r, Y = 48 + Math.sin(a) * r, l = Math.random() * 30, gr = g.createRadialGradient(X, Y, 0, X, Y, q); gr.addColorStop(0, `rgba(${118 + l | 0},${92 + l | 0},${60 + l | 0},.34)`); gr.addColorStop(1, `rgba(${118 + l | 0},${92 + l | 0},${60 + l | 0},0)`); g.fillStyle = gr; g.fillRect(0, 0, 96, 96); } });
    put('ball', 16, 16, 6, 6, -3, -3, g => { g.fillStyle = '#1c1a18'; g.beginPath(); g.arc(8, 8, 7, 0, 7); g.fill(); g.fillStyle = 'rgba(255,255,255,.3)'; g.beginPath(); g.arc(6, 6, 2.4, 0, 7); g.fill(); });
    put('ring', 64, 40, 20, 12.5, -10, -6.2, g => { g.strokeStyle = 'rgba(255,0,255,1)'; g.lineWidth = 5; g.beginPath(); g.ellipse(32, 20, 27, 15.5, 0, 0, 7); g.stroke(); g.fillStyle = 'rgba(255,0,255,.22)'; g.fill(); });
    put('ping', 160, 100, 1, 0.625, -0.5, -0.3125, g => { g.strokeStyle = 'rgba(255,0,255,1)'; g.lineWidth = 9; g.beginPath(); g.ellipse(80, 50, 72, 43, 0, 0, 7); g.stroke(); });
    /* the dark under somebody who lies on the ground */
    put('lie', 96, 60, 40, 25, -20, -12.5, g => { g.scale(1, 0.625); const gr = g.createRadialGradient(48, 48, 6, 48, 48, 46); gr.addColorStop(0, 'rgba(18,20,10,.5)'); gr.addColorStop(0.6, 'rgba(18,20,10,.28)'); gr.addColorStop(1, 'rgba(18,20,10,0)'); g.fillStyle = gr; g.fillRect(0, 0, 96, 96); });
    put('dot', 8, 8, 1, 1, 0, 0, g => { g.fillStyle = '#f0f'; g.fillRect(0, 0, 8, 8); });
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
    const N = sim.TW > 68 ? 768 : 512, cv = document.createElement('canvas'); cv.width = cv.height = N; const g = cv.getContext('2d'), im = g.createImageData(N, N), d = im.data, T = sim.TW, n1 = T + 1, K = T / N, hash = (x, y) => { let h = (x * 374761393 + y * 668265263 + sim.seed) | 0; h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
    const noise = (x, y) => { const a = Math.floor(x), b = Math.floor(y), u = x - a, v = y - b, s = u * u * (3 - 2 * u), t = v * v * (3 - 2 * v); return (hash(a, b) * (1 - s) + hash(a + 1, b) * s) * (1 - t) + (hash(a, b + 1) * (1 - s) + hash(a + 1, b + 1) * s) * t; };
    const H = (x, y) => { const i = Math.max(0, Math.min(T - 1, x | 0)), j = Math.max(0, Math.min(T - 1, y | 0)), u = x - i, v = y - j, p = j * n1 + i, h = sim.hgt; return (h[p] * (1 - u) + h[p + 1] * u) * (1 - v) + (h[p + n1] * (1 - u) + h[p + n1 + 1] * u) * v; };
    const woods = (x, y) => { let w = 0; for (const [a, b] of [[0, 0], [0.6, 0], [-0.6, 0], [0, 0.6], [0, -0.6]]) w += sim.wood[Math.max(0, Math.min(T - 1, y + b | 0)) * T + Math.max(0, Math.min(T - 1, x + a | 0))]; return w / 5; };
    let tip = 0; const rock = (x, y) => { let k = 0; for (const [a, b, r] of sim.peaks) { const u = x * 64 - a, v = y * 64 - b, q = r * 1.13; if (u < q && u > -q && v < q && v > -q) { const d = Math.sqrt(u * u + v * v), w = Math.min(1, (q - d) / (r * 0.17)), up = 1 - d / (r * 1.35); if (w > k) { k = w; tip = up * up * (2 - up); } } } return k; }, ridge = (X, Y) => { const e = noise(X * 0.55 + 31, Y * 0.55) * 1.6, x = X * 0.8 + Y * 0.6 + e, y = Y * 0.8 - X * 0.6 + e; return (1 - Math.abs(2 * noise(x * 0.7 + 3, y * 0.7) - 1)) * 38 + (1 - Math.abs(2 * noise(x * 1.7, y * 1.7 + 8) - 1)) * 16; }, stone = hex('#8b8276'), slate = hex('#5f5a55'), snow = hex('#f1f3f4'), rocks = sim.peaks.length ? new Float32Array(N * N) : null;
    const lush = hex(sim.land === 1 ? '#7f8a3f' : '#66803a'), dry = hex(sim.land === 1 ? '#a89a52' : '#94904a'), deep = hex('#4c6630'), floor = hex('#4a5229');
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const x = i * K, y = j * K, a = noise(x / 9, y / 9) * 0.6 + noise(x / 3.1 + 40, y / 3.1) * 0.4, b = noise(x / 5 + 9, y / 5 + 70), h = H(x, y); let c = a > 0.5 ? mix(lush, dry, Math.min(1, (a - 0.5) * 3.2)) : mix(lush, deep, Math.min(1, (0.5 - a) * 2.6));
      const w = woods(x, y); c = mix(c, floor, w * 0.75); let light = Math.max(0.6, Math.min(1.3, 1 + (H(x + 0.6, y + 0.5) - H(x - 0.6, y - 0.5)) * 0.016 + Math.min(110, h) * 0.0013)); const k = rocks ? rock(x, y) : 0; if (k > 0) { rocks[j * N + i] = k; const f = noise(x * 2.3 + 5, y * 2.3), z = ridge(x, y), t = Math.max(0, Math.min(1, (tip - 0.6 + (z / 54 - 0.5) * 0.42 + (b - 0.5) * 0.2) / 0.07)); c = mix(c, mix(mix(slate, stone, a * 0.4 + f * 0.6), snow, t), k); light += (Math.max(0.42, Math.min(1.5, 0.94 + (H(x + 0.6, y + 0.5) - H(x - 0.6, y - 0.5)) * 0.0048 + (ridge(x + 0.2, y + 0.16) - ridge(x - 0.2, y - 0.16)) * 0.017)) - light) * k; } const p = (j * N + i) * 4;
      d[p] = c[0] * light * 255; d[p + 1] = c[1] * light * 255; d[p + 2] = c[2] * light * 255; d[p + 3] = 255 - Math.max(0, Math.min(1, (b * 0.65 + noise(x * 1.7, y * 1.7) * 0.35 - 0.52) * 3.4 * (1 - w) * (1 - k))) * 200;
    }
    g.putImageData(im, 0, 0); let river = null;
    if (sim.coast || rocks) {   // red: how far out at sea (128 = the shore, 2 pixels a shade). blue: bare rock
      river = new ImageData(N, N); const q = river.data, S = sim.size / N * 64; for (let j = 0, p = 0; j < N; j++) for (let i = 0; i < N; i++, p += 4) { q[p] = sim.coast ? Math.max(0, Math.min(255, 128 + sim.deep(i * S, j * S) / 2)) : 0; q[p + 2] = rocks ? rocks[p / 4] * 255 : 0; q[p + 3] = 255; }
    }
    if (sim.wet) {   // red: how far from the middle of the river (128 = middle, 2 pixels a shade). green: how much of a ford it is
      river = new ImageData(N, N); const q = river.data, S = sim.size / N; for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        const x = i * S, y = j * S, p = (j * N + i) * 4, v = sim.tall ? y : x, k = Math.max(0, Math.min(sim.riv.length - 2, v / 32 | 0)), m = sim.riv[k] + (sim.riv[k + 1] - sim.riv[k]) * (v / 32 - k), s = (sim.tall ? x : y) - m; let f = 0; for (const c of sim.cross) if (!c.bridge) f = Math.max(f, 1 - Math.max(0, Math.abs(v - c.v) - c.half + 26) / 52);
        q[p] = Math.max(0, Math.min(255, 128 + s / 2)); q[p + 1] = Math.max(0, f) * 255; q[p + 2] = 0; q[p + 3] = 255;
      }
    }
    return { canvas: cv, image: im, river };
  }

  root.FSArt = { sheet, bake, detail, ground, frames, has, KITS, POSES, SIDES, SY, SZ };
})(typeof self !== 'undefined' ? self : this);
