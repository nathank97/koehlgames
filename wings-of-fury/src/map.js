/* The two battlefields: land shape, where everything stands, and what is solid. No graphics here.
 * Every player builds the same map from the same numbers, so nothing about the map is ever sent online.
 * To add a map: add an entry to MAPS and a layout function like `ironValley`. */
import { V3, clamp, lerp, smooth, fbm, perlin, hash2, rng, TAU } from './util.js';
import { OBJECTIVES, STATIONS } from './config.js';
import { makeShip } from './ship.js';

const IN = 256, IS = 16, IH = IN * IS / 2, ON = 256, OS = 64, OH = ON * OS / 2, FS = 220;
export const GRID = { IN, IS, IH, ON, OS, OH, FS };

/* ------------------------------------------------ solid things ------------------------------------------------ */
export class Colliders {
  constructor() { this.list = []; this.grid = new Map(); this.C = 24; this.mark = 0; }
  _put(c, rx, rz) {
    c.id = this.list.length; c.off = false; c.m = 0; this.list.push(c); c.top = c.y + c.hy; c.bot = c.y - c.hy;
    const C = this.C; for (let i = Math.floor((c.x - rx) / C); i <= Math.floor((c.x + rx) / C); i++) for (let j = Math.floor((c.z - rz) / C); j <= Math.floor((c.z + rz) / C); j++) { const k = i * 4096 + j; let a = this.grid.get(k); if (!a) this.grid.set(k, a = []); a.push(c); }
    return c;
  }
  /* box: center, half sizes, turn. o: {obj, sta, man:false (people pass), air:false (planes and shots pass)} */
  box(x, y, z, hx, hy, hz, ry = 0, o = {}) { const cs = Math.cos(ry), sn = Math.sin(ry); return this._put({ t: 0, x, y, z, hx, hy, hz, cs, sn, ry, man: true, air: true, shot: o.air !== false, obj: -1, sta: -1, ...o }, Math.abs(hx * cs) + Math.abs(hz * sn), Math.abs(hx * sn) + Math.abs(hz * cs)); }
  cyl(x, y, z, r, hy, o = {}) { return this._put({ t: 1, x, y, z, r, hy, man: true, air: true, shot: o.air !== false, obj: -1, sta: -1, ...o }, r, r); }
  near(x0, z0, x1, z1, fn) {
    const C = this.C, m = ++this.mark, i0 = Math.floor(Math.min(x0, x1) / C), i1 = Math.floor(Math.max(x0, x1) / C), j0 = Math.floor(Math.min(z0, z1) / C), j1 = Math.floor(Math.max(z0, z1) / C);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const a = this.grid.get(i * 4096 + j); if (a) for (const c of a) if (c.m !== m && !c.off) { c.m = m; fn(c); } }
  }
  /* first thing a straight line hits. Returns {t, c, nx, ny, nz} or null. `who`: 'air' (planes and what they fire), 'shot' (what soldiers fire, which passes their own big guns) or 'man' */
  ray(ax, ay, az, bx, by, bz, who = 'air', pad = 0) {
    let best = null; const L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(L / 40));
    for (let s = 0; s < n; s++) {
      const x0 = lerp(ax, bx, s / n), z0 = lerp(az, bz, s / n), x1 = lerp(ax, bx, (s + 1) / n), z1 = lerp(az, bz, (s + 1) / n);
      this.near(x0 - pad, z0 - pad, x1 + pad, z1 + pad, c => { if (!c[who]) return; const h = segCollider(c, ax, ay, az, bx, by, bz, pad); if (h && (!best || h.t < best.t)) { h.c = c; best = h; } });
      if (best && best.t <= (s + 1) / n) break;
    }
    return best;
  }
}
export function segCollider(c, ax, ay, az, bx, by, bz, pad = 0) {
  let ox = ax - c.x, oy = ay - c.y, oz = az - c.z, dx = bx - ax, dy = by - ay, dz = bz - az;
  if (c.t === 0) {
    const x = ox * c.cs - oz * c.sn, z = ox * c.sn + oz * c.cs, ex = dx * c.cs - dz * c.sn, ez = dx * c.sn + dz * c.cs; let t0 = 0, t1 = 1, ax_ = 1, sg = 1;
    for (const [o, d, h, k] of [[x, ex, c.hx + pad, 0], [oy, dy, c.hy + pad, 1], [z, ez, c.hz + pad, 2]]) {
      if (Math.abs(d) < 1e-9) { if (Math.abs(o) > h) return null; continue; }
      let a = (-h - o) / d, b = (h - o) / d, s = -1; if (a > b) { const q = a; a = b; b = q; s = 1; }
      if (a > t0) { t0 = a; ax_ = k; sg = s; } if (b < t1) t1 = b; if (t0 > t1) return null;
    }
    if (ax_ === 1) return { t: t0, nx: 0, ny: sg, nz: 0 };
    const lx = ax_ === 0 ? sg : 0, lz = ax_ === 2 ? sg : 0; return { t: t0, nx: lx * c.cs + lz * c.sn, ny: 0, nz: -lx * c.sn + lz * c.cs };
  }
  const r = c.r + pad, hy = c.hy + pad, A = dx * dx + dz * dz, B = ox * dx + oz * dz, C = ox * ox + oz * oz - r * r; let t0 = 0, t1 = 1, side = false;
  if (A < 1e-9) { if (C > 0) return null; } else { const D = B * B - A * C; if (D < 0) return null; const q = Math.sqrt(D), a = (-B - q) / A, b = (-B + q) / A; if (a > t0) { t0 = a; side = true; } if (b < t1) t1 = b; if (t0 > t1) return null; }
  if (Math.abs(dy) < 1e-9) { if (Math.abs(oy) > hy) return null; } else { let a = (-hy - oy) / dy, b = (hy - oy) / dy; if (a > b) { const q = a; a = b; b = q; } if (a > t0) { t0 = a; side = false; } if (b < t1) t1 = b; if (t0 > t1) return null; }
  if (!side) return { t: t0, nx: 0, ny: dy > 0 ? -1 : 1, nz: 0 };
  const px = ox + dx * t0, pz = oz + dz * t0, l = Math.hypot(px, pz) || 1; return { t: t0, nx: px / l, ny: 0, nz: pz / l };
}

/* ------------------------------------------------ the maps ------------------------------------------------ */
export const MAPS = {
  valley: { name: 'Operation Iron Valley', seed: 1944, river: { z: 1080, a: 170, f: 1 / 980, p: .6, b: 70, g: 1 / 390, q: 2, w: 34, y: 34 }, amp: 300, open: [760, 1900], layout: ironValley },
  country: { name: 'Black Oak Valley', seed: 77, river: { z: 60, a: 430, f: 1 / 1350, p: 2.2, b: 120, g: 1 / 520, q: .4, w: 32, y: 30 }, amp: 430, open: [260, 1250], layout: blackOak }
};

export function makeMap(id) {
  if (id === 'ship') return makeShip();
  const D = MAPS[id], S = D.seed, R = D.river, m = { id, name: D.name, seed: S, river: R, zones: [], roads: [], paved: [], items: [], villages: [], objectives: [], stations: [], spawns: [], supply: [], quads: [], pads: [], col: new Colliders(), sky: 0 };
  const rz = x => R.z + R.a * Math.sin(x * R.f + R.p) + R.b * Math.sin(x * R.g + R.q), rs = x => R.a * R.f * Math.cos(x * R.f + R.p) + R.b * R.g * Math.cos(x * R.g + R.q);
  m.riverZ = rz; m.riverDist = (x, z) => { const s = rs(x); return Math.abs(z - rz(x)) / Math.sqrt(1 + s * s); };
  D.layout(m, 0);
  const raw = (x, z) => {
    const d = m.riverDist(x, z), open = smooth(D.open[0], D.open[1], id === 'valley' ? Math.min(d + 500, Math.hypot(Math.max(0, Math.abs(x) - 500) * .55, Math.abs(z + 60))) : d);
    const n = fbm(x / 1500, z / 1500, 5, S), ridge = 1 - Math.abs(fbm(x / 1900 + 7, z / 1900 - 3, 4, S + 50));
    let h = R.y + 7 + open * D.amp * Math.pow(clamp(.5 + n * .75, 0, 1), 1.7) + open * D.amp * .5 * Math.pow(ridge, 5) + (perlin(x / 260, z / 260, S + 9) * 9 + 4) * smooth(100, 500, d);
    h = lerp(R.y + (d < R.w ? -1.4 : 1.6), h, smooth(R.w + 45, 330, d));
    for (const q of m.zones) { const dx = Math.max(0, Math.abs(x - q.x) - q.hw), dz = Math.max(0, Math.abs(z - q.z) - q.hd), e = Math.hypot(dx, dz); if (e < q.r) h = lerp(q.y, h, smooth(0, q.r, e)); }
    return h;
  };
  const oh = m.outer = new Float32Array((ON + 1) * (ON + 1)), ih = m.inner = new Float32Array((IN + 1) * (IN + 1));
  for (let j = 0; j <= ON; j++) for (let i = 0; i <= ON; i++) oh[j * (ON + 1) + i] = raw(i * OS - OH, j * OS - OH);
  const tri = (a, N, s, H, x, z) => { let u = clamp((x + H) / s, 0, N - 1e-4), v = clamp((z + H) / s, 0, N - 1e-4); const i = u | 0, j = v | 0; u -= i; v -= j; const k = j * (N + 1) + i, h00 = a[k], h10 = a[k + 1], h01 = a[k + N + 1], h11 = a[k + N + 2]; return u + v <= 1 ? h00 + (h10 - h00) * u + (h01 - h00) * v : h11 + (h01 - h11) * (1 - u) + (h10 - h11) * (1 - v); };
  for (let j = 0; j <= IN; j++) for (let i = 0; i <= IN; i++) { const x = i * IS - IH, z = j * IS - IH, edge = i === 0 || j === 0 || i === IN || j === IN; ih[j * (IN + 1) + i] = edge ? tri(oh, ON, OS, OH, x, z) : raw(x, z); }
  m.h = (x, z) => Math.abs(x) < IH && Math.abs(z) < IH ? tri(ih, IN, IS, IH, x, z) : tri(oh, ON, OS, OH, x, z);
  m.normal = (x, z, o = new V3()) => o.set(m.h(x - 4, z) - m.h(x + 4, z), 8, m.h(x, z - 4) - m.h(x, z + 4)).normalize();
  m.water = (x, z) => m.riverDist(x, z) < R.w;
  m.pavedAt = (x, z) => { for (const p of m.paved) { const dx = x - p.x, dz = z - p.z, c = Math.cos(p.ry || 0), s = Math.sin(p.ry || 0); if (Math.abs(dx * c - dz * s) < p.w / 2 && Math.abs(dx * s + dz * c) < p.l / 2) return p.k; } return ''; };
  m.roadDist = (x, z) => { let b = 1e9; for (const r of m.roads) for (let i = 1; i < r.p.length; i++) { const [ax, az] = r.p[i - 1], [bx, bz] = r.p[i], ex = bx - ax, ez = bz - az, t = clamp(((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez), 0, 1), d = Math.hypot(x - ax - ex * t, z - az - ez * t) - r.w / 2; if (d < b) b = d; } return b; };
  m.inZone = (x, z, pad = 0) => m.zones.some(q => Math.abs(x - q.x) < q.hw + pad && Math.abs(z - q.z) < q.hd + pad);
  /* patchwork of fields: a wobbly grid. Each cell is one kind of land. */
  m.corner = (i, j) => [(i + (hash2(i, j, S + 1) - .5) * .55) * FS, (j + (hash2(i, j, S + 2) - .5) * .55) * FS];
  const LAND = ['forest', 'wheat', 'green', 'plough', 'pasture', 'hay']; m.LAND = LAND;
  m.land = (i, j) => {
    const [x, z] = [(i + .5) * FS, (j + .5) * FS]; if (m.inZone(x, z, 60)) return m.zones.find(q => Math.abs(x - q.x) < q.hw + 60 && Math.abs(z - q.z) < q.hd + 60).k === 'base' ? 'base' : 'pasture';
    if (m.riverDist(x, z) < 95) return 'pasture';
    const h = m.h(x, z) - R.y, sl = Math.abs(m.h(x + 80, z) - m.h(x - 80, z)) + Math.abs(m.h(x, z + 80) - m.h(x, z - 80)), wood = perlin(x / 900, z / 900, S + 31), f = hash2(i, j, S + 3);
    if (f < clamp(.04 + wood * .55 + sl / 160 + h / 900, 0, .92)) return 'forest';
    const g = hash2(i, j, S + 4); return g < .24 ? 'wheat' : g < .46 ? 'green' : g < .6 ? 'plough' : g < .8 ? 'pasture' : 'hay';
  };
  D.layout(m, 1);
  plantTrees(m); return m;
}

/* trees: kind 0 broad, 1 pine, 2 poplar. Stored flat so they can be drawn in one go. */
function plantTrees(m) {
  const T = [], S = m.seed, add = (x, z, k, s) => T.push([x, m.h(x, z) - .1, z, k, s, hash2(x * 7, z * 7, 5) * TAU]);
  const ok = (x, z, p) => m.riverDist(x, z) > m.river.w + 8 && m.roadDist(x, z) > p && !m.inZone(x, z, 12) && !m.villages.some(v => Math.hypot(v.x - x, v.z - z) < v.r);
  const NC = 20; for (let j = -NC; j < NC; j++) for (let i = -NC; i < NC; i++) {
    const cx = (i + .5) * FS, cz = (j + .5) * FS, k = m.land(i, j), inner = Math.max(Math.abs(cx), Math.abs(cz)) < 2200; if (k === 'base') continue;
    const P = [m.corner(i, j), m.corner(i + 1, j), m.corner(i + 1, j + 1), m.corner(i, j + 1)], at = (u, v) => [lerp(lerp(P[0][0], P[1][0], u), lerp(P[3][0], P[2][0], u), v), lerp(lerp(P[0][1], P[1][1], u), lerp(P[3][1], P[2][1], u), v)], r = rng(i * 977 + j * 131 + S);
    if (k === 'forest') { const n = inner ? 13 : 6, pine = hash2(i, j, S + 8) < .42; for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) { if (r() < .12) continue; const [x, z] = at((a + .15 + r() * .7) / n, (b + .15 + r() * .7) / n); if (ok(x, z, 6)) add(x, z, r() < .85 === pine ? 1 : 0, (inner ? .85 : 1.45) + r() * .5); } }
    else for (let e = 0; e < 2; e++) if (r() < .42) { const n = inner ? 11 : 6, pop = r() < .2; for (let a = 0; a < n; a++) { if (r() < .3) continue; const t = (a + r() * .8) / n, [x, z] = e ? at(t, 0) : at(0, t); if (ok(x, z, 5)) add(x + r() * 4 - 2, z + r() * 4 - 2, pop ? 2 : 0, (inner ? .55 : .9) + r() * .45); } }
  }
  for (const q of m.items) if (q.k === 'tree') add(q.x, q.z, q.v || 0, q.s || .9);
  m.trees = T; m.treeGrid = new Map(); T.forEach((t, i) => { const k = Math.floor(t[0] / 32) * 4096 + Math.floor(t[2] / 32); let a = m.treeGrid.get(k); if (!a) m.treeGrid.set(k, a = []); a.push(i); });
}
export const TREE = [{ h: 11.5, r: 4.6 }, { h: 15.5, r: 3 }, { h: 17, r: 1.8 }];
export function treeHit(m, x, y, z) { const a = m.treeGrid.get(Math.floor(x / 32) * 4096 + Math.floor(z / 32)); if (a) for (const i of a) { const t = m.trees[i], q = TREE[t[3]], dx = x - t[0], dz = z - t[2], r = q.r * t[4] * .7; if (dx * dx + dz * dz < r * r && y < t[1] + q.h * t[4] * .86) return i; } return -1; }

/* ------------------------------------------------ building blocks ------------------------------------------------ */
/* put a thing on the map: what it is, where, which way, and its solid parts */
function put(m, k, x, z, ry = 0, o = {}) {
  const y = o.y ?? m.h(x, z), it = { k, x, y, z, ry, ...o }; m.items.push(it); const C = m.col, c = Math.cos(ry), s = Math.sin(ry), at = (lx, lz) => [x + lx * c + lz * s, z - lx * s + lz * c];
  const box = (lx, ly, lz, w, h, l, q = {}, a = 0) => { const [px, pz] = at(lx, lz); return C.box(px, y + ly + h / 2, pz, w / 2, h / 2, l / 2, ry + a, q); }, cyl = (lx, ly, lz, r, h, q = {}) => { const [px, pz] = at(lx, lz); return C.cyl(px, y + ly + h / 2, pz, r, h / 2, q); };
  switch (k) {
    case 'barracks': case 'house': case 'barn': case 'workshop': box(0, 0, 0, o.w, o.h, o.l); box(0, o.h, 0, o.w * .55, o.rh || o.w * .28, o.l, { man: false }); break;
    case 'church': box(0, 0, 0, 10, 8, 20); box(0, 0, 12, 6, 22, 6); break;
    case 'tower': box(0, 0, 0, 9, 9, 9); box(0, 9, 0, 7, 4, 7); break;
    case 'watch': for (const a of [-1, 1]) for (const b of [-1, 1]) box(a * 1.5, 0, b * 1.5, .3, 7, .3); box(0, 7, 0, 3.8, 3.4, 3.8); break;
    case 'watertower': cyl(0, 9, 0, 3.4, 6); for (const a of [-1, 1]) for (const b of [-1, 1]) box(a * 2, 0, b * 2, .4, 9, .4); break;
    case 'bags': box(0, 0, 0, o.l, o.h || 1.15, .85); break;
    case 'crates': (o.v ? [[0, 0, 0, 1.5, 1.2, 1.5], [1.6, 0, .2, 1.3, 1, 1.3]] : [[0, 0, 0, 1.6, 1.3, 1.6], [1.7, 0, 0, 1.4, 1.2, 1.4], [.7, 1.25, 0, 1.3, 1.1, 1.3], [0, 0, 1.7, 1.4, 1.1, 1.4]]).forEach(b => box(...b)); break;
    case 'barrels': (o.v ? 2 : 4); for (let i = 0; i < (o.v ? 2 : 4); i++) cyl((i % 2) * .75, 0, (i >> 1) * .75, .33, .95); break;
    case 'truck': box(0, .5, .8, 2.3, 2.3, 4.4); box(0, .5, -2.4, 2.1, 1.5, 2.2); break;
    case 'jeep': box(0, .3, 0, 1.6, 1, 3.2); break;
    case 'tent': box(0, 0, 0, 4.4, 2, 6); break;
    case 'light': cyl(0, 0, 0, .9, 2.2); break;
    case 'pole': cyl(0, 0, 0, .16, 9, { man: true }); break;
    case 'mast': cyl(0, 0, 0, .35, 24); break;
    case 'berm': box(0, 0, 0, o.l, o.h || 1.7, o.w || 3); break;
    case 'trench': box(0, 0, -2, o.l, 1.25, 1.3); box(0, 0, 2, o.l, 1.25, 1.3); break;
    case 'fence': box(0, 0, 0, o.l, 2.4, .1, { air: false }); break;
    case 'traps': for (let i = 0; i < 3; i++) box(i * 2.6 - 2.6, 0, 0, 1.2, 1.1, 1.2); break;
    case 'parked': box(0, .9, .6, 1.4, 1.7, 9); box(0, 1.3, -.6, 11, .5, 2.2, { man: false }); break;
    case 'bridge': box(0, -1, 0, 8, 1.6, o.l); box(-3.9, .6, 0, .3, 1, o.l); box(3.9, .6, 0, .3, 1, o.l); break;
    case 'tree': cyl(0, 0, 0, .35, 5, { air: false }); break;
  }
  return it;
}
const ring = (m, x, z, r, gap, h = 1.15) => { const n = 9; for (let i = 0; i < n; i++) { const a = gap + (i + 1) / (n + 1) * TAU; put(m, 'bags', x + Math.sin(a) * r, z + Math.cos(a) * r, a, { l: TAU * r / (n + 1) * 1.06, h }); } };

function objective(m, key, x, z, parts) {
  const i = m.objectives.length, y = m.h(x, z), O = OBJECTIVES[key], o = { i, key, ...O, x, y, z, cols: [], top: 0, r: 0 };
  for (const p of parts) { const c = p.r ? m.col.cyl(x + p.x, y + (p.y || 0) + p.h / 2, z + p.z, p.r, p.h / 2, { obj: i }) : m.col.box(x + p.x, y + (p.y || 0) + p.h / 2, z + p.z, p.w / 2, p.h / 2, p.l / 2, p.ry || 0, { obj: i, man: p.man !== false }); c.low = p.low ?? 1.6; o.cols.push(c); o.top = Math.max(o.top, c.top); o.r = Math.max(o.r, Math.hypot(p.x, p.z) + (p.r || Math.hypot(p.w, p.l) / 2)); }
  m.objectives.push(o); return o;
}
function station(m, type, x, z, gap) {
  const i = m.stations.length, y = m.h(x, z); ring(m, x, z, type === 'heavy' ? 6 : 3.9, gap);
  const c = m.col.cyl(x, y + 1.3, z, type === 'heavy' ? 2.8 : 1.9, 1.3, { sta: i, man: false, shot: false }); m.col.cyl(x, y + .6, z, type === 'heavy' ? 1.7 : .8, .6, { air: false });
  m.stations.push({ i, type, ...STATIONS[type], x, y, z, yaw0: gap + Math.PI, seat: type === 'heavy' ? 2.3 : 1.35, col: c }); m.items.push({ k: 'station', i, type, x, y, z, ry: gap });
}
/* once a building is destroyed only low rubble is left standing */
export function wreckObjective(m, i, on = true) { for (const c of m.objectives[i].cols) { if (c.hy0 === undefined) { c.hy0 = c.hy; c.y0 = c.y; } if (on) { const b = c.y0 - c.hy0; c.hy = Math.min(c.hy0, c.low / 2); c.y = b + c.hy; } else { c.hy = c.hy0; c.y = c.y0; } c.top = c.y + c.hy; c.bot = c.y - c.hy; } }

/* ------------------------------------------------ Operation Iron Valley ------------------------------------------------ */
function ironValley(m, step) {
  if (!step) {
    m.zones.push({ x: 0, z: 0, hw: 640, hd: 380, r: 420, y: 42, k: 'base' }, { x: -1420, z: -260, hw: 130, hd: 130, r: 260, y: 48, k: 'village' }, { x: 1480, z: 330, hw: 140, hd: 120, r: 260, y: 45, k: 'village' }, { x: 250, z: 1420, hw: 120, hd: 110, r: 220, y: 46, k: 'village' });
    m.villages.push({ x: -1420, z: -260, r: 150, n: 22, s: 3 }, { x: 1480, z: 330, r: 150, n: 24, s: 9 }, { x: 250, z: 1420, r: 130, n: 16, s: 14 });
    m.paved.push({ x: 0, z: 250, w: 1120, l: 42, k: 'runway' }, { x: 0, z: 186, w: 860, l: 15, k: 'taxi' }, { x: -420, z: 216, w: 15, l: 60, k: 'taxi' }, { x: 0, z: 216, w: 15, l: 60, k: 'taxi' }, { x: 420, z: 216, w: 15, l: 60, k: 'taxi' }, { x: -70, z: 158, w: 66, l: 50, k: 'apron' }, { x: 5, z: -46, w: 60, l: 46, k: 'apron' }, { x: 150, z: -8, w: 62, l: 34, k: 'apron' }, { x: 250, z: 158, w: 150, l: 44, k: 'apron' }, { x: 245, z: 45, w: 30, l: 30, k: 'apron' }, { x: -505, z: -120, w: 36, l: 480, k: 'grass' });
    m.roads.push({ w: 7, p: [[-1420, -260], [-1150, -150], [-820, -60], [-560, -8], [-400, 0], [-165, 0], [5, 0], [170, 0], [400, 0], [560, 10], [800, 90], [1150, 260], [1480, 330]] }, { w: 6, p: [[-165, 186], [-165, -260]] }, { w: 6, p: [[170, 186], [170, -260]] }, { w: 6, p: [[-330, -118], [330, -118]] }, { w: 6, p: [[-330, -118], [-330, 0]] }, { w: 6, p: [[330, -118], [330, 0]] }, { w: 5, p: [[-165, -260], [170, -260]] },
      { w: 6, p: [[800, 90], [860, 420], [700, 780], [330, m.riverZ(330) - 20], [250, 1420]] }, { w: 5, p: [[-1420, -260], [-1700, -900], [-1500, -1900]] }, { w: 5, p: [[1480, 330], [2100, 300], [3200, 700]] }, { w: 5, p: [[-1420, -260], [-2300, 60], [-3600, -200]] });
    return;
  }
  const P = (k, x, z, ry, o) => put(m, k, x, z, ry, o), H = Math.PI / 2;
  /* five targets */
  objective(m, 'fuel', -235, -168, [{ x: -13, z: -11, r: 9.5, h: 11 }, { x: 13, z: -11, r: 9.5, h: 11 }, { x: -13, z: 13, r: 9.5, h: 11 }, { x: 13, z: 13, r: 9.5, h: 11 }, { x: 34, z: 2, r: 6, h: 8 }, { x: 34, z: -16, w: 7, l: 6, h: 4 }]);
  objective(m, 'hangar', -70, 112, [{ x: -23, z: 0, w: 3, l: 40, h: 11 }, { x: 23, z: 0, w: 3, l: 40, h: 11 }, { x: 0, z: -19, w: 46, l: 3, h: 15 }, { x: 0, z: 0, y: 11, w: 38, l: 40, h: 5, low: .1 }]);
  objective(m, 'ammo', 238, -190, [{ x: -24, z: 0, w: 15, l: 24, h: 6.5 }, { x: 0, z: -4, w: 15, l: 24, h: 6.5 }, { x: 24, z: 0, w: 15, l: 24, h: 6.5 }]);
  objective(m, 'radar', 245, 45, [{ x: 0, z: 0, w: 9, l: 9, h: 7 }, { x: 0, z: 0, y: 7, r: 5.5, h: 11, low: .1 }, { x: 11, z: 5, w: 6, l: 9, h: 3.6 }]);
  objective(m, 'hq', 5, -60, [{ x: 0, z: 0, w: 34, l: 20, h: 10, low: 3 }, { x: -11, z: 2, y: 10, w: 10, l: 12, h: 5, low: .1 }, { x: 21, z: 3, w: 9, l: 13, h: 5, low: 2 }]);
  /* seventeen guns. Six 88s, spread around the edge, reach the high bombers. Everything else covers the low ones */
  station(m, 'light', -120, -92, 0); station(m, 'light', 112, 100, Math.PI); station(m, 'light', 118, -222, H * .4); station(m, 'light', -205, 86, H);
  station(m, 'medium', -300, -52, H); station(m, 'medium', 312, -62, -H); station(m, 'medium', 58, 44, 0); station(m, 'heavy', -36, -226, 0);
  station(m, 'heavy', 92, 298, Math.PI); station(m, 'light', -96, 298, Math.PI); station(m, 'medium', 352, 186, -H); station(m, 'medium', -352, -160, H); station(m, 'light', 286, -256, -H);
  for (const [x, z] of [[-345, -252], [185, -291], [-200, 291], [293, 97]]) station(m, 'heavy', x, z, Math.atan2(-x, -z));
  /* living and working buildings */
  for (const [x, z, r] of [[-86, -158, 0], [-54, -158, 0], [-22, -158, 0], [36, -158, 0], [68, -158, 0], [100, -158, 0]]) P('barracks', x, z, r, { w: 11, l: 28, h: 3.8, rh: 2.9 });
  P('barracks', -112, 34, H, { w: 13, l: 34, h: 4.2, rh: 3.2 }); P('barracks', -262, 40, 0, { w: 11, l: 28, h: 3.8, rh: 2.9 }); P('barracks', -286, 40, 0, { w: 11, l: 28, h: 3.8, rh: 2.9 });
  P('workshop', 18, 118, H, { w: 15, l: 24, h: 5.2, rh: 2.6 }); P('workshop', 205, -52, 0, { w: 15, l: 26, h: 5.2, rh: 2.6 }); P('workshop', 226, 118, H, { w: 14, l: 22, h: 5, rh: 2.4 });
  P('tower', 62, 148, 0); P('watertower', -330, -210, 0); P('mast', 40, -88, 0); P('mast', 264, 22, 0);
  for (const [x, z] of [[-388, -305], [388, -305], [-388, 135], [388, 135], [-388, -20], [388, -20]]) P('watch', x, z, 0);
  P('barracks', -112, 62, H, { w: 11, l: 28, h: 3.8, rh: 2.9 }); P('barracks', 96, -28, H, { w: 11, l: 26, h: 3.8, rh: 2.9 }); P('workshop', 300, 24, 0, { w: 13, l: 20, h: 4.8, rh: 2.2 }); P('barracks', -206, -46, H, { w: 11, l: 28, h: 3.8, rh: 2.9 }); P('workshop', 154, 28, H, { w: 13, l: 20, h: 4.8, rh: 2.2 }); P('barracks', 206, -88, H, { w: 11, l: 26, h: 3.8, rh: 2.9 }); P('workshop', -20, 60, 0, { w: 12, l: 18, h: 4.6, rh: 2.2 }); P('barracks', -296, 100, H, { w: 11, l: 28, h: 3.8, rh: 2.9 });
  for (const z of [-290, -272]) for (const x of [-70, -38, -6, 26, 58]) P('barracks', x, z, H, { w: 10, l: 24, h: 3.6, rh: 2.7 });
  /* the supply yard: neat rows with lanes to run down */
  for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) { P('crates', 322 + i * 8, -190 + j * 11, 0, { v: (i + j) % 3 === 0 ? 1 : 0 }); if ((i + j) % 2) P('barrels', 326 + i * 8, -185 + j * 11, 0, { v: 1 }); }
  for (const [x, z, r] of [[322, -146, 0], [332, -146, 0], [342, -146, .1], [-318, -98, 1.5], [-318, -90, 1.6]]) P('truck', x, z, r);
  for (const [x, z] of [[-24, -250], [40, -250], [-270, -262], [-256, -262], [-242, -262], [-270, -248], [-256, -248], [340, 40], [340, 54], [354, 40], [354, 54]]) P('tent', x, z, 0);
  /* trucks, crates and barrels, each spot is cover on a walk between a gun and a target */
  for (const [x, z, r] of [[132, -10, 0], [140, -10, 0], [148, -10, 0], [164, -8, .1], [-155, -30, 0], [-240, -112, H], [60, -112, H], [205, -124, H], [-60, 8, H], [90, 8, H], [-300, 90, 0]]) P('truck', x, z, r);
  for (const [x, z, r] of [[-20, -18, .4], [22, -20, -.5], [-140, 60, 1], [180, 30, 0]]) P('jeep', x, z, r);
  for (const [x, z, r, v] of [[-180, -112, .2], [-150, -60, 1, 1], [-86, -62, .7], [-50, -108, .1], [-55, -30, 1.2, 1], [52, -40, .3], [90, -70, .9], [84, -108, .2, 1], [150, -128, .5], [196, -160, .1], [238, -152, 1.1], [276, -150, .4], [300, -110, .8, 1], [262, -20, .2], [214, 8, .6], [150, 60, .1], [92, 62, 1.3, 1], [30, 70, .2], [-10, 26, .8], [-30, 72, .1, 1], [-104, 84, .5], [-150, 98, .3], [-36, 148, 0], [-104, 150, 1.4], [-176, 40, .9], [-232, 0, .2], [-262, -100, .7], [-190, -150, .1], [-196, -200, .5], [-120, -205, .3, 1], [40, -210, .6], [80, -240, .2], [180, -212, .4], [120, 150, .3, 1], [170, 118, .7]]) P('crates', x, z, r, { v: v || 0 });
  for (const [x, z, r, v] of [[-190, -140, 0], [-206, -128, .4], [-172, -178, 1], [-262, -140, .3, 1], [-46, 92, 0], [-96, 130, .5, 1], [40, 104, .2], [128, 4, 1], [170, 14, .2, 1], [226, -40, .7], [12, -30, .3, 1], [-120, -60, 0, 1], [196, 100, .4]]) P('barrels', x, z, r, { v: v || 0 });
  for (const [x, z] of [[-338, 62], [-338, 78], [-338, 94], [-352, 62], [-352, 78], [-352, 94]]) P('tent', x, z, H);
  /* sandbag walls and dug-in lines */
  for (const [x, z, r, l] of [[-14, -40, 0, 9], [22, -40, 0, 9], [-24, -52, H, 8], [-196, -104, .2, 8], [-272, -120, -.2, 8], [210, -148, 0, 9], [262, -142, .1, 9], [222, 24, .2, 7], [272, 66, H, 8], [-30, 86, 0, 8], [-110, 98, .1, 8], [-70, 172, 0, 10], [-90, 60, 0, 7], [150, -80, .3, 8], [70, 0, 0, 7], [-170, -40, H, 7], [170, 80, H, 7], [-20, -190, 0, 8], [10, -196, .2, 7], [320, -20, H, 7], [-320, -20, H, 7]]) P('bags', x, z, r, { l });
  for (const [x, z, r, l] of [[-150, -196, .15, 30], [70, -196, -.1, 28], [200, -96, 0, 28], [-215, -66, 0, 30], [-20, 60, .05, 26], [160, 140, 0, 26]]) P('trench', x, z, r, { l });
  for (const [x, z, r] of [[-60, -20, .5], [390, 14, H], [-390, 14, H], [390, -34, H]]) P('traps', x, z, r);
  /* parked aircraft in earth pens */
  for (const [x, z, v] of [[200, 158, 0], [250, 158, 1], [300, 158, 0], [-270, 160, 1], [-320, 160, 0]]) { P('parked', x, z, Math.PI, { v }); P('berm', x, z - 13, 0, { l: 26, h: 2.6 }); P('berm', x - 13, z - 2, H, { l: 24, h: 2.6 }); P('berm', x + 13, z - 2, H, { l: 24, h: 2.6 }); if (v) m.items.push({ k: 'net', x, y: m.h(x, z), z, ry: 0, w: 22, l: 18, hh: 5 }); }
  for (const [x, z] of [[-300, -52], [312, -62], [150, -8]]) m.items.push({ k: 'net', x, y: m.h(x, z), z, ry: 0, w: x === 150 ? 40 : 15, l: x === 150 ? 12 : 13, hh: x === 150 ? 5.4 : 6.6, edge: x !== 150 });
  for (const [x, z] of [[-170, -230], [320, -235], [330, 100], [-350, 20]]) P('light', x, z, 0);
  for (const [x, z] of [[-540, 215], [90, 170], [540, 215]]) P('sock', x, z, 0);
  /* fence with gates for the road and gaps for the runway */
  const fence = (x0, z0, x1, z1) => { const L = Math.hypot(x1 - x0, z1 - z0), n = Math.round(L / 20); for (let i = 0; i < n; i++) { const t = (i + .5) / n; P('fence', lerp(x0, x1, t), lerp(z0, z1, t), Math.abs(x1 - x0) > 1 ? 0 : H, { l: L / n }); } };
  fence(-400, -320, 400, -320); fence(-400, -320, -400, -12); fence(-400, 12, -400, 150); fence(400, -320, 400, -12); fence(400, 12, 400, 150); fence(-400, 330, 400, 330);
  for (let x = -1100; x <= -440; x += 60) P('pole', x, m.roadZ ? 0 : (x < -820 ? lerp(-150, -60, (x + 1150) / 330) : lerp(-60, -8, (x + 820) / 260)) - 9, 0, { wire: x < -440 ? 60 : 0 });
  for (let i = 0; i < 15; i++) { P('tree', -178, -240 + i * 28, 0, { v: 2, s: .75 + hash2(i, 1, 6) * .2 }); if (i !== 6 && i !== 9) P('tree', 182, -246 + i * 28, 0, { v: 2, s: .75 + hash2(i, 2, 6) * .2 }); }
  for (const [x, z, v, s] of [[-140, -140, 0, .8], [-140, -170, 0, .7], [130, -150, 0, .8], [-130, 4, 2, .7], [-90, 4, 2, .7], [-40, -84, 0, .7], [50, -72, 0, .6], [-300, -10, 0, .9], [-310, -290, 0, 1], [-280, -298, 1, .9], [-240, -300, 0, .9], [280, -295, 1, .9], [320, -290, 0, 1], [0, -290, 0, .9], [60, -300, 1, .8], [-100, -296, 0, 1], [350, 60, 0, .9], [360, 90, 0, .8], [-370, 130, 0, .9], [20, 20, 2, .6], [-250, 90, 0, .8], [340, -200, 0, .9], [-360, -120, 0, .9]]) P('tree', x, z, 0, { v, s });
  { const x = 330, z = m.riverZ(330); P('bridge', x, z, .18, { l: 96, y: m.river.y + 3.2 }); }
  village(m); m.trails = []; { const N = [...m.stations.map(q => [q.x, q.z]), ...m.objectives.map(q => [q.x, q.z + q.r * .7]), [-128, 14], [128, -52], [-190, -80], [60, 76], [190, -140], [-340, 78], [-20, -280], [340, -170], [240, 140], [-290, 140]]; N.forEach((a, i) => N.map((b, j) => [Math.hypot(a[0] - b[0], a[1] - b[1]), j]).sort((p, q) => p[0] - q[0]).slice(1, 4).forEach(([d, j]) => { if (j > i || d > 150) m.trails.push([...a, ...N[j]]); })); }
  /* fighters the base can scramble: parked on the grass beside the runway, nose toward it */
  for (const [x, plane] of [[-262, 'yak9'], [-168, 'p51'], [168, 'bf109'], [262, 'p51']]) m.pads.push({ i: m.pads.length, x, z: 206, y: m.h(x, 206), yaw: Math.PI, plane });
  /* four-wheelers, near where people come in and near the far guns */
  for (const [x, z, yaw] of [[10, -14, H], [-121, 7, 0], [121, -57, 0], [-183, -86, H], [67, 82, 0], [184, -147, H], [-60, 186, H], [210, 192, -H], [-214, 192, H], [330, -40, 0]]) m.quads.push({ i: m.quads.length, x, z, y: m.h(x, z), yaw });
  m.spawns = [[4, -22, Math.PI], [-128, 14, H], [128, -52, -H], [-190, -80, 0], [60, 76, Math.PI], [190, -140, 0]];
  m.supply = [{ x: -2350, y: 430, z: -350 }, { x: 2350, y: 430, z: -200 }]; m.center = { x: 0, y: 42, z: 0 };
}

/* ------------------------------------------------ Black Oak Valley, the dogfight map ------------------------------------------------ */
function blackOak(m, step) {
  const ax = -700, az = m.riverZ(-700) - 470;
  if (!step) {
    const V = [[900, -330, 20, 4], [-1500, 300, 18, 8], [2300, 280, 18, 12], [250, 340, 14, 21]];
    m.zones.push({ x: ax, z: az, hw: 380, hd: 120, r: 330, y: 44, k: 'base' });
    for (const [x, dz, n, s] of V) { const z = m.riverZ(x) + dz; m.zones.push({ x, z, hw: 120, hd: 110, r: 250, y: 42, k: 'village' }); m.villages.push({ x, z, r: 140, n, s }); }
    m.paved.push({ x: ax, z: az + 50, w: 720, l: 36, k: 'runway' }, { x: ax, z: az, w: 520, l: 14, k: 'taxi' }, { x: ax - 200, z: az + 25, w: 14, l: 50, k: 'taxi' }, { x: ax + 200, z: az + 25, w: 14, l: 50, k: 'taxi' }, { x: ax, z: az - 32, w: 260, l: 44, k: 'apron' });
    const W = m.villages; m.roads.push({ w: 6, p: [[W[1].x, W[1].z], [-1250, m.riverZ(-1250) - 90], [ax - 330, az - 60], [ax + 330, az - 60], [300, m.riverZ(300) - 190], [W[0].x, W[0].z], [1700, m.riverZ(1700) - 160], [W[2].x, W[2].z]] }, { w: 5, p: [[300, m.riverZ(300) - 190], [W[3].x, W[3].z], [600, 1500], [900, 2600]] }, { w: 5, p: [[W[0].x, W[0].z], [1100, -1400], [700, -2600]] });
    return;
  }
  const P = (k, x, z, ry, o) => put(m, k, x, z, ry, o), H = Math.PI / 2;
  for (const dx of [-90, -40, 10]) P('workshop', ax + dx, az - 74, H, { w: 22, l: 34, h: 7, rh: 4 }); P('tower', ax + 80, az - 40, 0); for (const dx of [-120, -90, -60, 40, 110]) P('parked', ax + dx, az - 30, Math.PI, { v: dx & 1 });
  for (const dx of [150, 180, 210]) P('barracks', ax + dx, az - 80, 0, { w: 11, l: 28, h: 3.8, rh: 2.9 }); P('sock', ax + 130, az + 20, 0); P('watertower', ax - 170, az - 90, 0); for (const [dx, dz] of [[60, -60], [130, -34], [-150, -40]]) P('truck', ax + dx, az + dz, dx); for (const dx of [-20, 24, 140]) P('crates', ax + dx, az - 46, .3, { v: 0 });
  { const x = 270, z = m.riverZ(270); P('bridge', x, z, .2, { l: 90, y: m.river.y + 3.2 }); }
  village(m); for (let i = 0; i < 14; i++) { const x = lerp(-3200, 3400, hash2(i, 5, 9)), z = lerp(-2600, 2600, hash2(i, 6, 9)); if (m.riverDist(x, z) > 120 && !m.inZone(x, z, 60) && Math.abs(m.h(x + 14, z) - m.h(x - 14, z)) < 5) { const r = hash2(i, 7, 9) * 3; P('barn', x, z, r, { w: 12, l: 22, h: 5, rh: 4 }); P('house', x + 26, z + 8, r + .4, { w: 8, l: 11, h: 5, rh: 3.6, v: i % 4 }); } }
  m.center = { x: 0, y: m.river.y, z: m.riverZ(0) };
}
function village(m) {
  for (const v of m.villages) {
    const r = rng(v.s * 71), z0 = v.z, x0 = v.x, done = [[x0, z0 - 26, 16]]; put(m, 'church', x0, z0 - 28, r() * .6);
    for (let i = 0, t = 0; i < v.n && t < 400; t++) { const a = r() * TAU, d = 26 + Math.sqrt(r()) * (v.r - 34), x = x0 + Math.cos(a) * d, z = z0 + Math.sin(a) * d * .85; if (m.roadDist(x, z) < 8 || m.riverDist(x, z) < 70 || done.some(q => Math.hypot(q[0] - x, q[1] - z) < q[2] + 9)) continue; const w = 7 + r() * 2.5, l = 9 + r() * 5; put(m, 'house', x, z, Math.round(r() * 4) * Math.PI / 2 + (r() - .5) * .5, { w, l, h: 4.4 + (r() < .4 ? 2.6 : 0), rh: w * .5, v: r() * 4 | 0 }); done.push([x, z, l * .6]); i++; }
    for (let i = 0; i < 14; i++) { const a = r() * TAU, d = v.r * (.35 + r() * .62), x = x0 + Math.cos(a) * d, z = z0 + Math.sin(a) * d; if (m.roadDist(x, z) > 5 && !done.some(q => Math.hypot(q[0] - x, q[1] - z) < q[2] + 3)) m.items.push({ k: 'tree', x, y: m.h(x, z), z, ry: 0, v: r() < .25 ? 2 : 0, s: .6 + r() * .4 }); }
  }
}
