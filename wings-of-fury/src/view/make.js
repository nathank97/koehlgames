/* Drawing tools: textures painted in code, and a builder that joins many small shapes into a few big ones so they draw fast. */
import { THREE, V3, Q4, clamp, lerp, smooth, hash2, rng, TAU } from '../util.js';

/* ------------------------------ repeating noise ------------------------------ */
const G = [[1, 0], [-1, 0], [0, 1], [0, -1], [.7, .7], [-.7, .7], [.7, -.7], [-.7, -.7]];
export function tnoise(x, y, per, s = 0) { const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = n => ((n % per) + per) % per, g = (a, b, dx, dy) => { const q = G[hash2(w(a), w(b), s) * 8 | 0]; return q[0] * dx + q[1] * dy; }; return lerp(lerp(g(xi, yi, xf, yf), g(xi + 1, yi, xf - 1, yf), u), lerp(g(xi, yi + 1, xf, yf - 1), g(xi + 1, yi + 1, xf - 1, yf - 1), u), v) * 1.45; }
export function tfbm(u, v, per, oct, s = 0) { let a = .5, t = 0, n = 0; for (let i = 0; i < oct; i++) { t += a * tnoise(u * per, v * per, per, s + i); n += a; per *= 2; a *= .55; } return t / n; }
export function canvas(w, h = w) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
export function pixels(n, fn, m = n) { const c = canvas(n, m), x = c.getContext('2d'), d = x.createImageData(n, m), a = d.data; for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { const k = (j * n + i) * 4, q = fn(i / n, j / m); a[k] = q[0]; a[k + 1] = q[1]; a[k + 2] = q[2]; a[k + 3] = q[3] === undefined ? 255 : q[3]; } x.putImageData(d, 0, 0); return c; }
export function texOf(c, o = {}) { const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = o.clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping; t.colorSpace = o.raw ? THREE.NoColorSpace : THREE.SRGBColorSpace; t.anisotropy = o.aniso || 4; if (o.flip === false) t.flipY = false; return t; }
/* bumps from a height picture */
export function normalsFrom(n, h, k) { return pixels(n, (u, v) => { const e = 1 / n, dx = (h((u + 1 - e) % 1, v) - h((u + e) % 1, v)) * k, dy = (h(u, (v + 1 - e) % 1) - h(u, (v + e) % 1)) * k, l = Math.hypot(dx, dy, 1); return [(dx / l * .5 + .5) * 255, (-dy / l * .5 + .5) * 255, (1 / l * .5 + .5) * 255]; }); }

const mixc = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)], mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const N = 256;
/* each surface: [meters one picture covers, picture maker, bump maker, bump strength, shininess] */
export const SURF = {
  concrete: [4, (u, v) => { const n = tfbm(u, v, 4, 5, 1), c = tfbm(u, v, 16, 3, 5); return mul([206, 201, 190], .92 + n * .22 + c * .12); }, null],
  plaster: [4, (u, v) => { const n = tfbm(u, v, 3, 5, 11), st = Math.max(0, tfbm(u, v * .3, 6, 3, 12) - .1) * .5; return mul([226, 219, 203], .95 + n * .16 - st); }, null],
  brick: [2, (u, v) => { const r = Math.floor(v * 16), x = u * 8 + (r & 1) * .5, m = Math.min((x % 1), 1 - (x % 1)) < .04 || (v * 16) % 1 < .12, k = hash2(Math.floor(x) % 8, r, 3), n = tfbm(u, v, 16, 3, 7); return m ? mul([164, 156, 142], .95 + n * .2) : mul(mixc([140, 74, 54], [168, 98, 72], k), .9 + n * .3); }, (u, v) => { const r = Math.floor(v * 16), x = u * 8 + (r & 1) * .5; return Math.min((x % 1), 1 - (x % 1)) < .04 || (v * 16) % 1 < .12 ? 0 : 1; }, 1.2],
  planks: [2.4, (u, v) => { const p = Math.floor(u * 10), e = Math.min((u * 10) % 1, 1 - (u * 10) % 1) < .05, k = hash2(p, 1, 4), n = tfbm(u * 1, v * .15, 32, 3, 9); return e ? [112, 98, 78] : mul(mixc([198, 182, 152], [222, 206, 176], k), .9 + n * .36); }, (u, v) => Math.min((u * 10) % 1, 1 - (u * 10) % 1) < .05 ? 0 : 1, 1],
  corr: [3, (u, v) => { const w = Math.sin(u * TAU * 18) * .5 + .5, r = Math.max(0, tfbm(u, v, 5, 4, 21) - .12) * 2.2, n = tfbm(u, v, 12, 3, 23); return mixc(mul([186, 190, 184], .74 + w * .3 + n * .12), [124, 82, 54], clamp(r, 0, .7)); }, (u, v) => Math.sin(u * TAU * 18) * .5 + .5, 2.2],
  tiles: [2.4, (u, v) => { const r = Math.floor(v * 9), x = u * 10 + (r & 1) * .5, k = hash2(Math.floor(x) % 10, r, 8), f = (v * 9) % 1, n = tfbm(u, v, 12, 3, 31), g = Math.sin((x % 1) * Math.PI); return mul(mixc([146, 78, 54], [176, 104, 74], k), (.62 + .3 * g + .16 * f) * (1 + n * .25)); }, (u, v) => { const r = Math.floor(v * 9), x = u * 10 + (r & 1) * .5; return Math.sin((x % 1) * Math.PI) * .7 + ((v * 9) % 1) * .3; }, 1.8],
  slate: [2.4, (u, v) => { const r = Math.floor(v * 10), x = u * 9 + (r & 1) * .5, k = hash2(Math.floor(x) % 9, r, 18), e = (x % 1) < .06 || (v * 10) % 1 < .1, n = tfbm(u, v, 12, 3, 33); return mul([104, 108, 112], (e ? .62 : .84 + k * .28) * (1 + n * .2)); }, null],
  bags: [1.7, (u, v) => { const r = Math.floor(v * 5), x = u * 3 + (r & 1) * .5, a = (x % 1) - .5, b = (v * 5) % 1 - .5, d = Math.pow(Math.abs(a) * 2, 4) + Math.pow(Math.abs(b) * 2, 3), k = hash2(Math.floor(x) % 3, r, 41), w = (Math.sin(u * 512) + Math.sin(v * 512)) * .025, n = tfbm(u, v, 10, 3, 42); return mul(mixc([196, 178, 138], [216, 198, 158], k), clamp(1.05 - d * .62, .28, 1.1) + w + n * .14); }, (u, v) => { const r = Math.floor(v * 5), x = u * 3 + (r & 1) * .5, a = (x % 1) - .5, b = (v * 5) % 1 - .5; return Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(a) * 2, 4) - Math.pow(Math.abs(b) * 2, 3))); }, 3],
  cloth: [2, (u, v) => { const n = tfbm(u, v, 4, 5, 51), w = (Math.sin(u * 800) * Math.sin(v * 800)) * .03; return mul([198, 194, 178], .9 + n * .3 + w); }, (u, v) => tfbm(u, v, 4, 3, 51) + .5, 2.4],
  metal: [3, (u, v) => { const n = tfbm(u, v, 5, 5, 61), s = Math.max(0, tfbm(u, v, 9, 3, 62) - .25) * 1.6; return mixc(mul([196, 196, 192], .93 + n * .16), [120, 84, 58], clamp(s, 0, .6)); }, null],
  wood: [2, (u, v) => { const n = tfbm(u * .2, v, 24, 3, 71), k = tfbm(u, v, 4, 4, 72); return mul([190, 162, 122], .86 + n * .32 + k * .16); }, null],
  earth: [5, (u, v) => { const n = tfbm(u, v, 5, 6, 81), g = tfbm(u, v, 9, 4, 82); return mixc(mul([132, 112, 82], .9 + n * .4), [104, 116, 62], clamp(g * 2 + .35, 0, 1)); }, (u, v) => tfbm(u, v, 5, 5, 81) + .5, 3],
  bark: [1.5, (u, v) => { const n = tfbm(u, v * .3, 12, 4, 91); return mul([112, 94, 74], .72 + n * .8 + .2); }, null],
  dark: [2, () => [58, 60, 60], null], glass: [2, (u, v) => { const n = tfbm(u, v, 3, 3, 93); return mul([52, 64, 72], .8 + n * .6); }, null], char: [3, (u, v) => { const n = tfbm(u, v, 6, 5, 95); return mul([48, 44, 40], .7 + n * 1.2); }, (u, v) => tfbm(u, v, 6, 4, 95) + .5, 4]
};
const MATS = {};
export function surface(name) {
  if (MATS[name]) return MATS[name]; const [m, col, bump, k] = SURF[name], o = { map: texOf(pixels(N, col)), vertexColors: true }; if (bump) o.normalMap = texOf(normalsFrom(N, bump, k || 1), { raw: true });
  const mat = name === 'glass' ? new THREE.MeshStandardMaterial({ ...o, roughness: .12, metalness: .2 }) : new THREE.MeshLambertMaterial(o); mat.name = name; return MATS[name] = mat;
}
export const hex = h => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
const WHITE = [1, 1, 1];

/* ------------------------------ the builder ------------------------------ */
const _v = new V3(), _n = new V3(), _m = new THREE.Matrix4(), _q = new Q4(), _e = new THREE.Euler(), _s = new V3(1, 1, 1);
export class Builder {
  constructor(chunk = 0) { this.b = {}; this.chunk = chunk; this.base = new THREE.Matrix4(); this.stack = []; this.ground = null; }
  push(x, y, z, ry = 0, rx = 0, rz = 0) { this.stack.push(this.base.clone()); this.base.multiply(_m.compose(_v.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz, 'YXZ')), _s)); return this; }
  pop() { this.base.copy(this.stack.pop()); return this; }
  bucket(mat) { let k = mat; if (this.chunk) { const e = this.base.elements; k = mat + '|' + Math.floor(e[12] / this.chunk) + ',' + Math.floor(e[14] / this.chunk); } return this.b[k] || (this.b[k] = { p: [], n: [], u: [], c: [], i: [], mat }); }
  /* add any three.js shape. uv: 'keep' leaves the picture placement alone, otherwise it is laid on in meters */
  geo(mat, g, o = {}) {
    const B = this.bucket(mat), P = g.attributes.position, NN = g.attributes.normal, UV = g.attributes.uv, off = B.p.length / 3, sc = 1 / (SURF[mat] ? SURF[mat][0] : 1), t = o.tint || WHITE, M = new THREE.Matrix4().compose(new V3(o.x || 0, o.y || 0, o.z || 0), new Q4().setFromEuler(new THREE.Euler(o.rx || 0, o.ry || 0, o.rz || 0, 'YXZ')), new V3(o.sx || 1, o.sy || 1, o.sz || 1)).premultiply(this.base), nm = new THREE.Matrix3().getNormalMatrix(M), jit = o.jit ?? hash2(off, B.p.length, 2), gy = this.ground;
    for (let i = 0; i < P.count; i++) {
      const lx = P.getX(i) * (o.sx || 1), ly = P.getY(i) * (o.sy || 1), lz = P.getZ(i) * (o.sz || 1), nx = NN.getX(i), ny = NN.getY(i), nz = NN.getZ(i); _v.fromBufferAttribute(P, i).applyMatrix4(M); _n.set(nx, ny, nz).applyMatrix3(nm).normalize(); B.p.push(_v.x, _v.y, _v.z); B.n.push(_n.x, _n.y, _n.z);
      if (o.uv === 'keep') B.u.push(UV.getX(i) * (o.us || 1), UV.getY(i) * (o.vs || 1)); else if (o.round) B.u.push(UV.getX(i) * o.round * sc + jit, ly * sc); else { const ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz); if (ay > ax && ay > az) B.u.push(lx * sc + jit, lz * sc); else if (ax > az) B.u.push(lz * sc + jit, ly * sc); else B.u.push(lx * sc + jit, ly * sc); }
      let k = 1; if (gy !== null && !o.flat) k = .72 + .28 * smooth(-.1, 1.8, _v.y - gy); if (o.shade) k *= o.shade(lx, ly, lz); B.c.push(t[0] * k, t[1] * k, t[2] * k);
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) B.i.push(g.index.getX(i) + off); else for (let i = 0; i < P.count; i++) B.i.push(i + off); return this;
  }
  box(mat, w, h, d, x = 0, y = 0, z = 0, o = {}) { return this.geo(mat, new THREE.BoxGeometry(w, h, d), { x, y, z, ...o }); }
  cyl(mat, r, h, x = 0, y = 0, z = 0, o = {}) { return this.geo(mat, new THREE.CylinderGeometry(o.r2 ?? r, r, h, o.seg || 14, 1, !!o.open), { x, y, z, round: TAU * r, ...o }); }
  bar(mat, r, ax, ay, az, bx, by, bz, o = {}) { const a = new V3(ax, ay, az), b = new V3(bx, by, bz), l = a.distanceTo(b), q = new Q4().setFromUnitVectors(new V3(0, 1, 0), b.clone().sub(a).normalize()), e = new THREE.Euler().setFromQuaternion(q, 'YXZ'), g = o.sq ? new THREE.BoxGeometry(r * 2, l, r * 2) : new THREE.CylinderGeometry(r, r, l, o.seg || 6, 1); a.add(b).multiplyScalar(.5); return this.geo(mat, g, { x: a.x, y: a.y, z: a.z, rx: e.x, ry: e.y, rz: e.z, round: o.sq ? 0 : TAU * r, ...o }); }
  /* a house roof: w across, l along (z), h high */
  gable(mat, w, l, h, y, o = {}) { const ov = o.over ?? .4, W = w / 2 + ov, L = l / 2 + ov, s = Math.hypot(W, h + ov * h / (w / 2)), k = h / (w / 2), a = Math.atan(k), T = o.th || .16; for (const d of [-1, 1]) this.box(mat, s, T, L * 2, d * W / 2, y + h - W / 2 * k + T / 2, 0, { rz: -d * a, tint: o.tint, x: d * W / 2 }); if (o.end) for (const d of [-1, 1]) this.tri(o.end, [-w / 2, y, d * l / 2], [w / 2, y, d * l / 2], [0, y + h, d * l / 2], d, o.endTint); return this; }
  tri(mat, a, b, c, d = 1, tint) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(d > 0 ? [...a, ...b, ...c] : [...b, ...a, ...c], 3)); g.computeVertexNormals(); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, .5, 1], 2)); return this.geo(mat, g, { tint }); }
  build(o = {}) {
    const grp = new THREE.Group(); for (const k in this.b) { const b = this.b[k], g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(b.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(b.u, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(b.c, 3)); g.setIndex(b.p.length / 3 > 65000 ? new THREE.Uint32BufferAttribute(b.i, 1) : new THREE.Uint16BufferAttribute(b.i, 1)); g.computeBoundingSphere(); const m = new THREE.Mesh(g, o.mat ? o.mat(b.mat) : surface(b.mat)); m.castShadow = o.cast !== false; m.receiveShadow = true; m.matrixAutoUpdate = !!o.moving; grp.add(m); } this.b = {}; return grp;
  }
}
export function dispose(o) { o.traverse(m => { if (m.geometry) m.geometry.dispose(); }); }
