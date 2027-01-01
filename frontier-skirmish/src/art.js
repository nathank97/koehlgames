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
    british: { officer: { ...euro, arms: 'sword', hat: 'plumed', sash: 1, gold: 1 }, drummer: { ...euro, arms: 'drum', cuff: C.gold }, flag: { ...euro, arms: 'flag' }, line: { ...euro, arms: 'musket', pack: 1 }, horse: { ...euro, arms: 'horse', hat: 'dragoon', hide: hex('#6b4329') }, guns: { ...euro, arms: 'guns', metal: C.iron, carriage: hex('#5b6b72') } },
    spanish: { officer: { ...span, arms: 'sword', hat: 'morion', armor: 1, sash: 1, feather: 1 }, drummer: { ...span, arms: 'drum' }, flag: { ...span, arms: 'flag', hat: 'morion', armor: 1 }, pike: { ...span, arms: 'pike', hat: 'morion', armor: 1 }, shot: { ...span, arms: 'musket', bandolier: 1 }, horse: { ...span, arms: 'horse', hat: 'morion', armor: 1, lance: 1, hide: hex('#4b3224') }, guns: { ...span, arms: 'guns', metal: C.bronze, carriage: hex('#7d4a34') } },
    iroquois: { officer: { ...wood_, arms: 'sword', hat: 'feathers', coat: KEY, sleeve: KEY, cuff: C.white, axe: 1, gorget: 1 }, drummer: { ...wood_, arms: 'drum', sash_: KEY, small: 1 }, flag: { ...wood_, arms: 'flag', sash_: KEY, plume: 1 }, hunter: { ...wood_, arms: 'musket', coat: KEY, sleeve: KEY, cuff: C.cream, skirt: C.cream, tails: 1, bandolier: 1 }, warrior: { ...wood_, arms: 'club', axe: 1, sash_: KEY, paint: 1 } },
    aztec: { officer: { ...mex, arms: 'club', saw: 1, shield: 1, hat: 'headdress', coat: C.cream, sleeve: C.cream }, drummer: { ...mex, arms: 'drum', cape: KEY, tallDrum: 1 }, flag: { ...mex, arms: 'flag', coat: C.cream, sleeve: C.cream, plume: 1 }, club: { ...mex, arms: 'club', saw: 1, shield: 1, coat: C.cream, sleeve: C.tan, quilt: 1 }, bow: { ...mex, arms: 'bow', cape: KEY, band: KEY }, jaguar: { ...mex, arms: 'club', saw: 1, shield: 1, coat: C.spot, sleeve: C.spot, legs: C.spot, shin: C.spot, cuff: C.spot, hat: 'jaguar', spots: 1 } }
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
    if (K.saw) { F.limb(at(-2.5), at(14), 0.8, 1.3, C.wood, 6); const w = unit(cross(d, [0, 1, 0.2])); for (let k = 4; k < 14; k += 2.4) { F.limb(add(at(k), w, 1.1), add(at(k + 1.5), w, 1.5), 0.6, 0.6, C.glass, 5); F.limb(add(at(k), w, -1.1), add(at(k + 1.5), w, -1.5), 0.6, 0.6, C.glass, 5); } }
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
  const has = (arms, pose) => pose === 'fire' || pose === 'load' ? arms === 'musket' || arms === 'bow' || arms === 'guns' : pose === 'aim' ? arms !== 'horse' : pose === 'run' ? arms !== 'guns' : true;
  const SIDES = [0, 1, 2, 6, 7];   // the other three are these mirrored
  function* plan(nation) {   // everything on one sheet: a nation's soldiers, or (no nation) trees and bridges
    const list = [], K = KITS[nation], add = (F, all) => { const v = new Float32Array(F.v); for (const [key, th] of all) list.push({ key, v, th }); };
    if (!nation) {
      for (let n = 0; n < 6; n++) { add(tree(n), [['tree/' + n, 0.6]]); yield; } add(bridge(), [['bridge/0', 0], ['bridge/1', Math.PI / 2]]); const A = new Figure(); A.limb([-7, 0, 0], [6, 0, 0], 0.5, 0.5, C.bone, 5).limb([-8, 0, 0], [-4, 0, 0], 1, 0.6, C.white, 5).limb([6, 0, 0], [8.4, 0, 0], 0.8, 0.1, C.glass, 5); add(A, SIDES.map(s => ['arrow/' + s, s * TAU / 8]));
      const skin = hex('#c08a63'), raw = hex('#8c1512'), arm = new Figure(), leg = new Figure(), gun = new Figure(), four = [0, 1, 2, 3]; arm.ball([-4.4, 0, 1.6], 1.5, 1.6, 1.5, raw, 6).limb([-3.6, 0, 1.6], [0.6, 0.9, 1.6], 1.9, 1.6, KEY, 6).limb([0.6, 0.9, 1.6], [4, -0.4, 1.5], 1.3, 1.1, skin, 6).ball([4.9, -0.7, 1.5], 1.3, 1.3, 1.2, skin, 6);
      leg.ball([-5.6, 0, 2], 2, 2, 1.8, raw, 6).limb([-4.6, 0, 2], [0.4, 1, 2], 2.2, 1.8, hex('#cdbf9d'), 6).limb([0.4, 1, 2], [5, -0.6, 1.7], 1.7, 1.4, C.leather, 6).limb([5, -0.6, 1.7], [6, -2.6, 1.7], 1.4, 1, C.black, 6); gun.limb([-6, 0, 1], [0, 0, 1], 1.3, 0.9, C.wood, 6).limb([0, 0, 1], [6, 0.8, 1], 0.7, 0.6, C.wood, 5).limb([6, 0.8, 1], [7.4, 2, 1], 0.5, 0.1, C.bone, 4);
      add(arm, four.map(k => ['bit/' + k, k * TAU / 4 + 0.5])); add(leg, four.map(k => ['bit/' + (k + 4), k * TAU / 4 + 0.2])); add(gun, four.map(k => ['bit/' + (k + 8), k * TAU / 4 + 0.8])); return list;
    }
    for (const look in K) for (const pose in POSES) if (has(K[look].arms, pose)) for (let k = 0; k < frames(K[look].arms, pose); k++) { add(figure(K[look], pose, k), SIDES.map(s => [look + '/' + pose + '/' + k + '/' + s, s * TAU / 8])); yield; }
    return list;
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
      for (const e of order) { if (x + e.w + pad > W) { x = pad; y += row + pad; row = 0; } e.x = x; e.y = y; x += e.w + pad; row = Math.max(row, e.h); } if (y + row + (nation ? 4 : 260) <= H || scale <= 0.8) break;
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
    /* blood: pools, streaks thrown to one side, and the puff at the moment of the hit */
    const red = (g, x, y, r, a, flat = 0.62) => { const t = Math.random() * 18; g.fillStyle = `rgba(${132 + t | 0},${10 + t * 0.4 | 0},${8 + t * 0.3 | 0},${a})`; g.beginPath(); g.ellipse(x, y, r, r * flat, 0, 0, 7); g.fill(); }, row = ey + 130; let bx = pad; const put2 = (key, w, h, lw, lh, f) => { g.save(); g.translate(bx, row); g.beginPath(); g.rect(0, 0, w, h); g.clip(); f(g); g.restore(); at[key] = { x: bx, y: row, w, h, ox: -lw / 2, oy: -lh / 2, lw, lh }; bx += w + pad; };
    for (let n = 0; n < 5; n++) put2('blood/' + n, 104, 68, 48, 31.4, g => { for (let i = 0; i < 11; i++) { const a = Math.random() * TAU, q = Math.random() * 17; red(g, 52 + Math.cos(a) * q * 1.3, 34 + Math.sin(a) * q * 0.7, 10 + Math.random() * 10, 0.62); } for (let i = 0; i < 12; i++) { const a = Math.random() * TAU, q = 27 + Math.random() * 20; red(g, 52 + Math.cos(a) * q, 34 + Math.sin(a) * q * 0.6, 1.3 + Math.random() * 2.6, 0.75); } g.fillStyle = 'rgba(255,190,170,.1)'; g.beginPath(); g.ellipse(46, 29, 11, 4, -0.2, 0, 7); g.fill(); });
    for (let s = 0; s < 8; s++) put2('spray/' + s, 104, 72, 60, 41.5, g => { const a = s * TAU / 8, c = Math.cos(a), k = Math.sin(a); for (let i = 0; i < 30; i++) { const u = Math.pow(Math.random(), 0.8), q = u * 44, w = (Math.random() - 0.5) * (5 + u * 26), r = (1 - u) * 5 + 1 + Math.random() * 1.8; red(g, 52 + c * q - k * w, 36 + (k * q + c * w) * 0.62, r, 0.72, 0.7); } });
    put2('mist', 96, 96, 1, 1, g => { for (let i = 0; i < 24; i++) { const a = Math.random() * TAU, r = Math.random() * 24, q = 7 + Math.random() * 12, X = 48 + Math.cos(a) * r, Y = 48 + Math.sin(a) * r, gr = g.createRadialGradient(X, Y, 0, X, Y, q); gr.addColorStop(0, 'rgba(150,14,10,.5)'); gr.addColorStop(1, 'rgba(150,14,10,0)'); g.fillStyle = gr; g.fillRect(0, 0, 96, 96); } for (let i = 0; i < 16; i++) { const a = Math.random() * TAU, q = 14 + Math.random() * 28; red(g, 48 + Math.cos(a) * q, 48 + Math.sin(a) * q, 1.4 + Math.random() * 2, 0.8, 1); } });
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
