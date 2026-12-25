/* Small math helpers shared by everything. No graphics here, so the rules can also run in Node for tests. */
import * as THREE from '../lib/three.module.min.js';
export { THREE };
export const V3 = THREE.Vector3, Q4 = THREE.Quaternion;
export const DEG = Math.PI / 180, TAU = Math.PI * 2;
export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const damp = (rate, dt) => 1 - Math.exp(-rate * dt);
export const wrapPi = a => { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; };
export const r1 = v => Math.round(v * 10) / 10, r2 = v => Math.round(v * 100) / 100, r3 = v => Math.round(v * 1000) / 1000;
export const rng = seed => { let s = (seed | 0) || 1; return () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };
export const hash2 = (x, y, s = 0) => { let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 1274126177); h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
export const rand = (a, b) => a + Math.random() * (b - a);
export const pick = a => a[Math.random() * a.length | 0];
const G = [[1, 0], [-1, 0], [0, 1], [0, -1], [.7071, .7071], [-.7071, .7071], [.7071, -.7071], [-.7071, -.7071]];
export function perlin(x, y, seed = 0) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * xf * (xf * (xf * 6 - 15) + 10), v = yf * yf * yf * (yf * (yf * 6 - 15) + 10);
  const g = (a, b, dx, dy) => { const q = G[hash2(a, b, seed) * 8 | 0]; return q[0] * dx + q[1] * dy; };
  return lerp(lerp(g(xi, yi, xf, yf), g(xi + 1, yi, xf - 1, yf), u), lerp(g(xi, yi + 1, xf, yf - 1), g(xi + 1, yi + 1, xf - 1, yf - 1), u), v) * 1.5;
}
export function fbm(x, y, oct, seed = 0) { let a = .5, s = 0, n = 0; for (let i = 0; i < oct; i++) { s += a * perlin(x, y, seed + i * 17); n += a; x *= 2.03; y *= 2.03; a *= .5; } return s / n; }
/* the forward / right / up of a turned object (forward is -Z) */
export const fwd = (q, o = new V3()) => o.set(0, 0, -1).applyQuaternion(q);
export const rgt = (q, o = new V3()) => o.set(1, 0, 0).applyQuaternion(q);
export const upv = (q, o = new V3()) => o.set(0, 1, 0).applyQuaternion(q);
export const dirYP = (yaw, pitch, o = new V3()) => o.set(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
export const yawOf = d => Math.atan2(-d.x, -d.z), pitchOf = d => Math.asin(clamp(d.y / (d.length() || 1), -1, 1));
/* where to aim so a shot of speed `s` meets a target. Returns seconds of flight. */
export function leadPoint(from, fromV, to, toV, s, out) {
  const rx = to.x - from.x, ry = to.y - from.y, rz = to.z - from.z, vx = toV.x - fromV.x, vy = toV.y - fromV.y, vz = toV.z - fromV.z;
  const a = vx * vx + vy * vy + vz * vz - s * s, b = 2 * (rx * vx + ry * vy + rz * vz), c = rx * rx + ry * ry + rz * rz;
  let t; if (Math.abs(a) < 1e-4) t = -c / (b || 1e-4); else { const d = b * b - 4 * a * c; if (d < 0) t = Math.sqrt(c) / s; else { const q = Math.sqrt(d), t1 = (-b - q) / (2 * a), t2 = (-b + q) / (2 * a); t = Math.min(t1 > 0 ? t1 : 1e9, t2 > 0 ? t2 : 1e9); if (t > 1e8) t = Math.sqrt(c) / s; } }
  t = clamp(t, 0, 6); out.set(to.x + vx * t, to.y + vy * t, to.z + vz * t); return t;
}
