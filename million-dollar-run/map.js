/* The map in the top right corner, for every track without a chase (Run for the State Line draws its own, see `strip` in chase.js).
   It is zoomed in on the car and turns with the road, so what is coming is always up. Faster driving zooms it out, to show the same few seconds of road.
   Corners are colored by how hard you have to brake: orange under about 65 mph, red under about 40. Road already driven is faded.
   The line along the bottom is the whole run: how far you are, your ghost, and the checkpoints (the long ticks show a split time). */
const ORANGE = 60, RED = 24, INK = '#15130f', COLORS = ['#ffffff', '#ff9a3d', '#ff4632'];
export function makeMap({ M, N, Road, CPS, SPLITS, at }) {
  const a0 = M.start / 2 | 0, a1 = Math.min(N - 1, M.finish / 2 + 60 | 0), kind = new Uint8Array(N), runs = [];
  for (let i = a0; i <= a1; i++) { let k = 0; for (let j = -2; j < 3; j++) k += Road.k[Math.min(N - 1, Math.max(0, i + j))] / 5; const r = 1 / Math.max(1e-6, Math.abs(k)); kind[i] = r < RED ? 2 : r < ORANGE ? 1 : 0; }
  for (const want of [2, 1]) for (let i = a0; i <= a1;) { // a corner is one color from end to end: close short gaps, and drop kinks that hardly turn (under about 30 degrees for red, 18 for orange)
    if (kind[i] < want) { i++; continue; } let j = i, last = i; while (j <= a1 && j - last < 7) { if (kind[j] >= want) last = j; j++; } let bend = 0; for (let q = i; q <= last; q++) bend += Math.abs(Road.k[q]) * 2; for (let q = i; q <= last; q++) kind[q] = bend < (want === 2 ? .5 : .32) ? want - 1 : Math.max(kind[q], want); i = last + 1;
  }
  for (let i = a0; i < a1;) { // the road in short pieces of one color, so only the ones in view are drawn
    let j = i + 1; while (j < a1 && kind[j] === kind[i] && j - i < 50) j++; const p = new Path2D(); let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let q = i; q <= j; q++) { const x = Road.x[q], z = Road.z[q]; p.lineTo(x, z); x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    runs.push({ p, c: kind[i], s0: i * 2, s1: j * 2, x: (x0 + x1) / 2, z: (z0 + z1) / 2, r: Math.hypot(x1 - x0, z1 - z0) / 2 }); i = j;
  }
  const o = {}, fin = { ...at(M.finish, {}) }, turn = a => Math.atan2(Math.sin(a), Math.cos(a)); let W = 0, H = 0, R = 1, big = 1, head = 0, reach = 150, was = -1e9, t0 = 0;
  return {
    runs, kind, get size() { return [W, H]; },
    fit(cv, w, h, dpr) { W = Math.round(w); H = Math.round(h); R = Math.min(2, dpr || 1); big = Math.min(1.4, Math.max(.84, W / 236)); cv.width = W * R; cv.height = H * R; cv.style.width = W + 'px'; cv.style.height = H + 'px'; },
    draw(cv, me, now, ghost, passed) {
      const g = cv.getContext('2d'), dt = Math.min(.2, Math.max(0, now - t0)), jump = Math.abs(me.s - was) > 40 || now < t0; t0 = now; was = me.s;
      at(Math.min(me.s + 8, M.finish + 100), o); const h1 = Math.atan2(o.tz, o.tx), far = 95 + 4.2 * Math.min(me.speed, 62); if (jump) { head = h1; reach = far; } else { head += turn(h1 - head) * (1 - Math.exp(-dt * 5)); reach += (far - reach) * (1 - Math.exp(-dt * 1.3)); }
      const cx = W / 2, cy = (H - 12) * .78, k = (cy - 6) / reach, c = Math.cos(head), s = Math.sin(head), view = Math.hypot(W / 2, cy) / k + 12, X = (x, z) => cx + (-(x - me.x) * s + (z - me.z) * c) * k, Y = (x, z) => cy - ((x - me.x) * c + (z - me.z) * s) * k;
      g.setTransform(R, 0, 0, R, 0, 0); g.clearRect(0, 0, W, H); g.fillStyle = 'rgba(21,19,15,.46)'; g.fillRect(0, 0, W, H); g.lineJoin = g.lineCap = 'round';
      const seen = runs.filter(q => Math.hypot(q.x - me.x, q.z - me.z) < view + q.r); g.setTransform(-s * k * R, -c * k * R, c * k * R, -s * k * R, (cx + (me.x * s - me.z * c) * k) * R, (cy + (me.x * c + me.z * s) * k) * R);
      for (const pass of [0, 1, 2]) for (const q of seen) { const old = q.s1 < me.s || q.s0 >= M.finish; if (pass ? old !== (pass === 1) : 0) continue; g.lineWidth = (pass ? 4.6 : 8.4) * big / k; g.strokeStyle = !pass ? 'rgba(21,19,15,.8)' : old ? '#8d8a84' : COLORS[q.c]; g.stroke(q.p); }
      g.setTransform(R, 0, 0, R, 0, 0); const fx = X(fin.x, fin.z), fy = Y(fin.x, fin.z); if (fx > -12 && fx < W + 12 && fy > -12 && fy < H) { g.fillStyle = INK; g.fillRect(fx - 8, fy - 8, 16, 16); g.fillStyle = '#fff'; for (let i = 0; i < 9; i++) if (i % 2 === 0) g.fillRect(fx - 6 + i % 3 * 4, fy - 6 + (i / 3 | 0) * 4, 4, 4); }
      const dot = (x, y, r, f) => { g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = f; g.fill(); g.lineWidth = 2; g.strokeStyle = INK; g.stroke(); }; if (ghost) dot(X(ghost.x, ghost.z), Y(ghost.x, ghost.z), 4.5 * big, ghost.color);
      g.save(); g.translate(cx, cy); g.rotate(turn(me.h - head)); g.scale(big, big); g.beginPath(); g.moveTo(0, -9.5); g.lineTo(6.8, 7); g.lineTo(0, 3.6); g.lineTo(-6.8, 7); g.closePath(); g.lineWidth = 3.4; g.strokeStyle = INK; g.stroke(); g.fillStyle = '#f7b718'; g.fill(); g.restore();
      const y = H - 8, L = v => 10 + (W - 20) * Math.min(1, Math.max(0, (v - M.start) / (M.finish - M.start))), bar = (a, b, w, f) => { g.beginPath(); g.moveTo(a, y); g.lineTo(b, y); g.lineWidth = w; g.strokeStyle = f; g.stroke(); }; g.fillStyle = 'rgba(21,19,15,.5)'; g.fillRect(0, H - 16, W, 16); bar(10, W - 10, 3, 'rgba(255,255,255,.45)'); bar(10, L(me.s), 3, '#f7b718');
      CPS.forEach((q, i) => { const t = SPLITS.includes(i) ? 5 : 3; g.fillStyle = i < passed ? '#f7b718' : '#fff'; g.fillRect(L(q.s) - 1, y - t, 2, t * 2); }); if (ghost) dot(L(ghost.s), y, 3.2, ghost.color); dot(L(me.s), y, 4.6, '#f7b718');
    }
  };
}
