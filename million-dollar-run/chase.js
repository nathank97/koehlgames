/* Run for the State Line: the police on US 212.
   Rules: patrol cars come from behind or lie in wait, pull alongside and shove. Roadblocks close the road, and spike strips take a tire.
   Every run is laid out fresh (layout, below): the same number of each, in new places and on either side, with nothing on screen to give them away.
   Stop near a patrol car, or wreck, and the run is over. Nobody is hurt: hit cars spin out and stop.
   Once a run is laid out there is no more luck in it: everything moves in the same fixed 1/120 s steps as the player's car. */
import prairie from './prairie.js';

/* how many of each, and their sizes. blocks and spikes are filled in anew for every run: s is metres along the road (from S1 on it is the gravel road), gap is the open side */
export const PLAN = {
  behind: 2, waiting: 3, roadblocks: 3, strips: 2,             // on the highway, every run. The gravel shortcut gets one patrol car, and a roadblock or a strip
  rows: 90, width: 5.6, edge: 10.4,                            // metres between the two rows of a roadblock, width of the open side, how far out it is walled
  blocks: [], spikes: []
};
/* how heavy each vehicle is against a patrol car, which weighs 1.8 */
export const MASS = { coupe: 1.4, rally: 1.2, muscle: 1.7, pickup: 2.6 }, COP = { mass: 1.8, top: 75, dirtTop: 39, pull: 8.2, power: 700, brake: 9.5, grip: 1.16, dirtGrip: .72, half: 1.35, R: 1.0 };
const BUST = { near: 11, slow: 8, time: 2.3 };

export default function setup(X) {
  const { THREE, scene, camera, VEH, M, Road, N, N1, S1, S2, RTS, FORK, HW, EDGE, G, DT, TK, TRUNK, tk, PAINTS, SHAPES, makeCar, Build, rockMat, mat, PX, at, groundY, edgeAt, locate, route, prog, sign, signMat, paintSign, font, shadowTex, clamp, lerp, ss, wrap, calm, stormAt, ride, U, me, S, AU, say, tone, burst, crash, puff, bust } = X;
  const $ = i => document.getElementById(i), tmp = {}, tmp2 = {}, far = {}, END = (N1 - 1) * 2, N2 = RTS[0] ? RTS[0][1] : N, GL = (N2 - 1) * 2;

  /* ---------- the lie of the road: edges, walls, speed a patrol car can carry ---------- */
  for (let i = 0; i < N; i++) EDGE[i * 4 + 1] = EDGE[i * 4 + 3] = 1;      // every fence, hedge and wall on this road can bend a car
  if (RTS[1]) { // the grass road: open field, and the highway fence only opens where the road goes through it
    const [i0, i1, a, b] = RTS[1]; for (let i = i0; i < i1; i++) { at(i * 2, tmp); const early = i - i0 < (i1 - i0) / 2, w = locate(tmp.x, tmp.z, (early ? a + (i - i0) * 2 : b - (i1 - 1 - i) * 2) / 2 | 0, far), D = Math.abs(w.d); at(w.s, tmp2); const cos = Math.max(.5, Math.abs(tmp.tx * tmp2.tx + tmp.tz * tmp2.tz)), side = Math.sign((tmp2.x - tmp.x) * tmp.nx + (tmp2.z - tmp.z) * tmp.nz) || 1, gap = (D - 15.4) / cos, near = D < 60;      // side: which way the highway lies
      for (const c of [-1, 1]) { const j = i * 4 + (c < 0 ? 0 : 2), v = !near ? 12.6 : c === side ? (D < 15.4 ? 15.3 : clamp(gap - .7, 6.3, 12.6)) : D < 15.4 ? clamp(-gap - .7, 6.3, 15.3) : 12.6; EDGE[j] = v * 10; EDGE[j + 1] = 0; } }
  }
  const setEdge = (a, b, v) => { for (let i = a / 2 | 0; i <= b / 2; i++) for (const c of [0, 2]) EDGE[i * 4 + c] = Math.min(EDGE[i * 4 + c], v * 10); };
  const solid = (x, z, y, r) => { const c = tk(x, z); const t = [x, z, y, r, 1.6]; (TRUNK.get(c) || TRUNK.set(c, []).get(c)).push(t); placed.push([c, t]); };
  const rows = [], CON = [.70, .69, .65], EDGE0 = EDGE.slice(), placed = []; let walls = null, wallMesh = null;
  const barrier = (s, d, turn = 0) => { at(s, tmp); const x = tmp.x + tmp.nx * d, z = tmp.z + tmp.nz * d, y = groundY(s, d), h = tmp.h + turn, c = Math.cos(h), n = Math.sin(h); walls.box({ x, y: y - .3, z, h }, .62, .62, 2.9, CON); walls.box({ x, y: y + .3, z, h }, .26, .62, 2.9, CON); walls.box({ x: x + c * 1.0, y: y + .62, z: z + n * 1.0, h }, .28, .16, .5, [.92, .38, .06]); return [x, z, y, c, n]; };

  /* ---------- where things may stand ---------- */
  const crest = i => i > 1 && i < N2 - 1 && i !== N1 && i !== N1 - 1 && (Road.gr[i + 1] - Road.gr[i - 1]) / 4 < -.0021, bend = (a, b) => { let m = 0; for (let s = a; s <= b; s += 4) m = Math.max(m, Math.abs(Road.k[clamp(s / 2 | 0, 0, N2 - 1)])); return m; }, hill = (a, b) => { for (let s = a; s <= b; s += 4) if (crest(s / 2 | 0)) return true; return false; };
  const mouths = FORK ? [[FORK[0] - 70, FORK[0] + 70], [FORK[1] - 70, FORK[1] + 70], [S1 - 10, S1 + 110], [GL - 110, GL + 10]] : []; if (RTS[1]) mouths.push([RTS[1][2] - 20, RTS[1][2] + 100], [RTS[1][3] - 100, RTS[1][3] + 20]);
  const open = (a, b) => (b < S1 ? a > 0 && b < M.finish : a >= S1 && b < GL) && !mouths.some(m => a < m[1] && b > m[0]);
  const spots = ok => { const main = [], dirt = []; for (let s = 240; s < GL; s += 5) if (ok(s)) (s < S1 ? main : dirt).push(s); const parts = l => { const m = {}; for (const s of l) (m[s / 450 | 0] ??= []).push(s); return Object.values(m); }; return { main: parts(main), dirt: parts(dirt) }; };      // in stretches of 450 m, so a stretch with few good spots gets its turn too
  /* a roadblock wants a fairly straight 90 m with no landing on top of it. A strip wants the same just before it */
  const FIT = { block: spots(s => (s >= S1 || s > 700) && open(s - 40, s + PLAN.rows + 40) && !hill(s - 70, s + PLAN.rows - 6) && bend(s - 30, s + PLAN.rows + 20) < 1 / 220), strip: spots(s => (s >= S1 || s > 500) && open(s - 25, s + 25) && !hill(s - 85, s + 10) && bend(s - 25, s + 15) < 1 / 130), wait: spots(s => (s >= S1 || s < M.finish - 260) && open(s - 25, s + 45) && !hill(s - 10, s + 10) && bend(s - 10, s + 40) < 1 / 90) };
  const limit = new Float32Array(N); for (let i = 0; i < N; i++) { const dirt = i >= N1; limit[i] = Math.min(dirt ? COP.dirtTop : COP.top, Math.sqrt((dirt ? COP.dirtGrip : COP.grip) * (1 - .22 * stormAt(prog(i * 2))) * G / Math.max(Math.abs(Road.k[i]), 1e-5))); }
  const TURN = FORK ? (at(FORK[0], tmp), at(S1 + 8, tmp2), lerp(30, 11, clamp(Math.acos(clamp(tmp.tx * tmp2.tx + tmp.tz * tmp2.tz, -1, 1)) * 2 / Math.PI, 0, 1))) : 0;      // how fast they take the turn onto the gravel road: 11 m/s when it is square
  if (FORK) { limit[N1] = limit[N2 - 1] = TURN; } for (const [a, b] of [[0, N1], [N1, N2]]) for (let i = b - 2; i >= a; i--) limit[i] = Math.min(limit[i], Math.sqrt(limit[i + 1] ** 2 + 4 * COP.brake * .8));

  /* ---------- the patrol car: our own sedan, black with white doors and roof ---------- */
  SHAPES.patrol = ({ loft, S, C, box, tube, m: { paint, glass, dark, rim, lampF, lampR, white, hay } }) => {
    loft(paint, [S(2.40, .78, .36, .44, .62, .79, .81, .88), S(2.24, .92, .24, .36, .64, .87, .90, .84), S(1.55, .955, .22, .33, .66, .95, .99, .8), S(.98, .955, .22, .33, .67, .99, 1.03, .8), S(-.9, .955, .22, .33, .68, 1.02, 1.05, .82), S(-1.6, .955, .24, .36, .70, 1.04, 1.07, .82), S(-2.24, .92, .30, .42, .70, 1.02, 1.04, .84), S(-2.44, .86, .40, .48, .70, .95, .96, .86)]);
    loft(glass, [C(.94, .80, 1.01, .70, 1.04), C(.16, .84, 1.03, .62, 1.43), C(-.75, .84, 1.05, .62, 1.46), C(-1.35, .80, 1.06, .60, 1.31), C(-1.98, .74, 1.04, .62, 1.07)]);
    loft(white, [{ x: .12, p: [[.64, 1.42], [.61, 1.455], [0, 1.47]] }, { x: -.72, p: [[.64, 1.455], [.61, 1.49], [0, 1.505]] }, { x: -1.32, p: [[.615, 1.31], [.59, 1.345], [0, 1.36]] }]);
    for (const s of [-1, 1]) { box(white, .014, .56, 1.98, -.30, .70, s * .958); box(hay, .016, .07, 1.98, -.30, .80, s * .962); box(dark, .016, .02, 1.98, -.30, .965, s * .958); box(dark, .017, .56, .02, -.34, .70, s * .96); box(paint, .20, .11, .14, .74, 1.10, s * .93); box(lampF, .36, .11, .10, 2.30, .70, s * .66, 0, s * .3); box(lampR, .34, .13, .06, -2.44, .78, s * .62); box(dark, .06, .44, .06, 2.50, .56, s * .34); }
    box(dark, 1.30, .07, .07, 2.52, .70, 0); box(dark, 1.30, .07, .07, 2.52, .46, 0); box(dark, 1.4, .16, .08, 2.40, .52, 0); box(dark, 1.72, .05, 4.3, 0, .20, 0); box(dark, 1.62, .18, .10, -2.44, .46, 0); box(dark, 1.16, .05, .30, -.28, 1.49, 0);
    return { x: [1.48, -1.45], z: [.83, .83], face: [.945, .945], r: .345, w: .24, arch: .415, spokes: 5 };
  };
  const bake = () => { // the whole car as one coloured mesh, so a road full of them stays cheap to draw
    const c = makeCar('patrol'), p = [], n = [], k = [], v = new THREE.Vector3(), nm = new THREE.Matrix3(); c.paint.color.set('#0c0e12'); c.car.updateMatrixWorld(true);
    c.car.traverse(o => { if (!o.isMesh) return; const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry, P = g.attributes.position, Q = g.attributes.normal, col = o.material.color; nm.getNormalMatrix(o.matrixWorld); for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld); p.push(v.x, v.y, v.z); v.fromBufferAttribute(Q, i).applyMatrix3(nm).normalize(); n.push(v.x, v.y, v.z); k.push(col.r, col.g, col.b); } });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(k, 3)); return g;
  };
  const bar = on => { const p = [], k = []; for (const s of [-1, 1]) { const lit = on === s, c = s < 0 ? (lit ? [1, .10, .06] : [.24, .01, .01]) : lit ? [.16, .34, 1] : [.01, .03, .26], g = new THREE.BoxGeometry(.26, .12, .52).toNonIndexed(); g.translate(-.28, 1.58, s * .29); p.push(...g.attributes.position.array); for (let i = 0; i < g.attributes.position.count; i++) k.push(...c); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(k, 3)); return g; };
  const carGeo = bake(), carMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .36, metalness: .12, side: THREE.DoubleSide, envMapIntensity: .9 }), BARS = [bar(0), bar(-1), bar(1)], barMat = new THREE.MeshBasicMaterial({ vertexColors: true }), shGeo = new THREE.PlaneGeometry(6, 2.8).rotateX(-Math.PI / 2), shMat = new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, opacity: .66, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  const cops = [], model = () => { const own = new THREE.BufferGeometry(); own.setAttribute('position', new THREE.BufferAttribute(carGeo.attributes.position.array.slice(), 3)); own.setAttribute('normal', carGeo.attributes.normal); own.setAttribute('color', carGeo.attributes.color); own.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, .8, 0), 3.4); const g = new THREE.Group(), b = new THREE.Mesh(own, carMat), l = new THREE.Mesh(BARS[0], barMat), s = new THREE.Mesh(shGeo, shMat); s.position.y = .04; g.add(b, l, s); g.visible = false; scene.add(g); return { g, l, own }; };
  /* crumple the bodywork around one spot: x forward, z right. The wheels keep their shape */
  const base = carGeo.attributes.position.array, dent = (c, amt, x, z) => { const P = c.own.attributes.position, a = P.array, R = .8 + amt * 2.2, deep = Math.min(.46, .13 + amt * 1.0), l = Math.hypot(x * .45, .3, z) || 1, ux = -x * .45 / l, uz = -z / l; for (let i = 0; i < a.length; i += 3) { if (base[i + 1] < .42 || base[i + 1] < .70 && Math.abs(base[i + 2]) > .69 && Math.min(Math.abs(base[i] - 1.48), Math.abs(base[i] + 1.45)) < .36) continue; const q = Math.hypot(base[i] - x, (base[i + 1] - .72) * 1.1, base[i + 2] - z) / R; if (q >= 1) continue; const n = Math.sin(base[i] * 31.7 + base[i + 1] * 47.3 + Math.abs(base[i + 2]) * 23.9) * .5 + .5, w = (1 - q * q) * deep * (.35 + n), lim = (v, k) => clamp(v, base[i + k] - .45, base[i + k] + .45); a[i] = lim(a[i] + ux * w, 0); a[i + 1] = lim(a[i + 1] - w * .35, 1); a[i + 2] = lim(a[i + 2] + uz * w, 2); } P.needsUpdate = true; c.bentUp = 1; };
  /* damage to a patrol car, 0 to 1. It smokes past half, gets slower all the way, and at 1 it is done for good */
  const hurt = (c, amt, x, z) => { if (amt < .015) return; dent(c, amt, x, z); const was = c.dmg; c.dmg = Math.min(1, c.dmg + amt); if (c.dmg >= 1 && was < 1 && c.role !== 'park') { wrecked++; c.lives = 0; if (c.st === 'on') { c.st = 'out'; c.out = 1; c.r = clamp(c.r, -1, 1); } if (S.mode === 'drive') say('Patrol car wrecked', 1, 1.3); } };
  const add = o => { cops.push({ ev: {}, ...o, ...model(), id: cops.length }); };
  for (let k = 0; k < PLAN.behind; k++) add({ role: 'start' }); for (let k = 0; k <= PLAN.waiting; k++) add({ role: 'join', dirtRoad: k === PLAN.waiting });
  for (let b = 0; b <= PLAN.roadblocks; b++) for (const row of [0, 1]) for (const k of [0, 1]) add({ role: 'park', block: b, row, k }); for (let k = 0; k <= PLAN.strips; k++) add({ role: 'park', strip: k, watch: 1 });
  /* glow around the lights */
  const GN = cops.length * 2, glow = { p: new Float32Array(GN * 3), c: new Float32Array(GN * 4) }; { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(glow.p, 3)); g.setAttribute('c', new THREE.BufferAttribute(glow.c, 4)); glow.m = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { px: PX }, vertexShader: 'attribute vec4 c; varying vec4 v; uniform float px; void main(){ v=c; vec4 p=modelViewMatrix*vec4(position,1.); p.z+=.5; gl_Position=projectionMatrix*p; gl_PointSize=c.a>.01?clamp(px*2.6/max(-p.z,1.),9.,300.):0.; }', fragmentShader: 'varying vec4 v; void main(){ float r=length(gl_PointCoord-.5)*2.; float k=pow(max(0.,1.-r),2.2)+.5*smoothstep(.22,.0,r); gl_FragColor=vec4(v.rgb*k*v.a,1.); }' })); glow.m.frustumCulled = false; glow.m.renderOrder = 8; scene.add(glow.m); }
  /* spike strips */
  const tape = signMat(paintSign(512, 32, (g, w, h) => { g.fillStyle = '#16150f'; g.fillRect(0, 0, w, h); g.fillStyle = '#e8b51a'; for (let x = 0; x < w; x += 64) g.fillRect(x, 0, 20, h); g.fillStyle = '#e9ecee'; for (let x = 6; x < w; x += 16) { g.beginPath(); g.moveTo(x, 26); g.lineTo(x + 4, 4); g.lineTo(x + 8, 26); g.fill(); } })); tape.polygonOffset = true; tape.polygonOffsetFactor = tape.polygonOffsetUnits = -4; tape.uniforms.sl.value = .8;
  const tapes = Array.from({ length: PLAN.strips + 1 }, () => { const m = new THREE.Mesh(new THREE.PlaneGeometry(6.6, 1.1).rotateX(-Math.PI / 2), tape); m.matrixAutoUpdate = false; scene.add(m); return m; });
  const strip_ = (p, m) => { for (const [s, d] of [[-9, p.from - .5], [-9, p.to + .5], [-4.5, p.from - .5], [-4.5, p.to + .5], [0, p.from - .5], [0, p.to + .5]]) { at(p.s + s, tmp); const c = { x: tmp.x + tmp.nx * d, y: groundY(p.s + s, d), z: tmp.z + tmp.nz * d, h: tmp.h }; walls.box(c, .5, .06, .5, [.10, .10, .10]); [[.36, .26], [.27, .26], [.18, .28]].forEach(([w, q], i) => walls.box({ ...c, y: c.y + .06 + i * .26 }, w, q, w, i === 1 ? [.95, .94, .90] : [.96, .36, .05])); }      // cones at both ends
    at(p.s, tmp); const d = (p.to + p.from) / 2; m.position.set(tmp.x + tmp.nx * d, groundY(p.s, d) + .07, tmp.z + tmp.nz * d); m.rotation.y = -tmp.h - Math.PI / 2; m.updateMatrix(); for (let u = p.from + .2; u < p.to; u += .32) { const x = tmp.x + tmp.nx * u, z = tmp.z + tmp.nz * u; walls.box({ x, y: groundY(p.s, u), z, h: tmp.h }, .035, .17, .035, [.75, .76, .78]); } };
  prairie(X);

  /* ---------- a fresh layout for every run ---------- */
  let sd = 1; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647, side = () => rnd() < .5 ? -1 : 1, any = l => l[rnd() * l.length | 0];
  function layout(seed) {
    sd = seed % 2147483646 + 1; for (let i = 0; i < 5; i++) rnd();
    EDGE.set(EDGE0); for (const [c, t] of placed) { const l = TRUNK.get(c), k = l.indexOf(t); if (k >= 0) l.splice(k, 1); } placed.length = rows.length = 0; if (wallMesh) { scene.remove(wallMesh); wallMesh.geometry.dispose(); } walls = new Build();
    const one = (list, ok) => { for (let k = 0; k < 300; k++) { const s = any(any(list)); if (ok(s)) return s; } return null; }; let blocks, strips;
    const farBlock = s => blocks.every(b => Math.abs(b.s - s) > 430), farStrip = s => blocks.every(b => s < b.s - 150 || s > b.s + PLAN.rows + 120) && strips.every(p => Math.abs(p.s - s) > 300);
    const newBlock = l => { const s = one(l, farBlock); if (s !== null) blocks.push({ s, gap: side() }); return s !== null; }, newStrip = l => { const s = one(l, farStrip); if (s !== null) { const g = side(); strips.push(g < 0 ? { s, from: -5.4, to: 1.2 } : { s, from: -1.2, to: 5.4 }); } return s !== null; };
    for (let t = 0; t < 30; t++) { blocks = []; strips = []; let ok = true; for (let k = 0; k < PLAN.roadblocks; k++) ok = newBlock(FIT.block.main) && ok; for (let k = 0; k < PLAN.strips; k++) ok = newStrip(FIT.strip.main) && ok; if (ok) break; }
    if (rnd() < .5 || !newStrip(FIT.strip.dirt)) newBlock(FIT.block.dirt); PLAN.blocks = blocks; PLAN.spikes = strips;
    for (const b of blocks) {
      const e = Math.min(PLAN.edge, edgeAt(b.s, 1).dist, edgeAt(b.s, -1).dist); b.e = e; if (edgeAt(b.s, 1).dist > PLAN.edge + .5) { setEdge(b.s - 34, b.s + PLAN.rows + 30, e + .9); for (let s = b.s - 36; s < b.s + PLAN.rows + 32; s += 3.1) for (const sd of [-1, 1]) barrier(s, sd * (e + 1.2)); }
      b.rows = [0, 1].map(k => { const g = k ? -b.gap : b.gap, s = b.s + k * PLAN.rows, in_ = e - PLAN.width, r = { s, g, mid: g * (e - PLAN.width / 2), b, k }; rows.push(r); for (let d = -e + .9; d < in_ - 11.4; d += 1.45) { const [x, z, y] = barrier(s + 1, g * d, Math.PI / 2 * .98); solid(x, z, y, .55); } return r; });
    }
    tapes.forEach((m, k) => { m.visible = !!strips[k]; if (strips[k]) strip_(strips[k], m); }); wallMesh = walls.mesh();
    const taken = []; let n = 0; for (const c of cops) {
      if (c.role === 'start') { c.side = n ? -cops[0].side : side(); c.t = n ? lerp(6, 13, rnd()) : lerp(3, 6.5, rnd()); c.follow = !n; n++; }
      else if (c.role === 'join') { // half pull out behind you, half well ahead so they are in your way
        c.side = side(); c.follow = rnd() < .35; c.lie = (rnd() - .5) * .7; const s = one(c.dirtRoad ? FIT.wait.dirt : FIT.wait.main, s => blocks.every(b => s < b.s - 60 || s > b.s + PLAN.rows + 50) && strips.every(p => Math.abs(p.s - s) > 45) && taken.every(q => Math.abs(q - s) > 260)); c.home = s ?? 260; taken.push(c.home); c.trig = c.home + (rnd() < .55 ? lerp(12, 45, rnd()) : -lerp(170, 260, rnd())); }
      else if (c.watch) { const p = strips[c.strip]; c.gone = !p; if (p) { const sd = p.from < -3 ? -1 : 1; c.home = p.s + 7; c.d0 = sd * 9.2; c.turn = 1.35 * sd; } }
      else { const b = blocks[c.block]; c.gone = !b; if (b) { const r = b.rows[c.row]; c.home = r.s; c.d0 = r.g * (b.e - PLAN.width - 2.55 - c.k * 5.75); c.turn = Math.PI / 2 + (c.k ? .16 : -.16); } }
    }
  }

  /* ---------- how a patrol car moves ---------- */
  const put = (c, s, d, h) => { at(s, tmp); c.i = s / 2 | 0; c.s = s; c.d = d; c.x = c.px = tmp.x + tmp.nx * d; c.z = c.pz = tmp.z + tmp.nz * d; c.h = c.ph = h ?? tmp.h; c.v = c.ux = c.uz = c.r = 0; c.y = c.py = c.gy = groundY(s, d); };
  const reset = c => { c.dmg = 0; c.up = c.vy = c.airT = 0; if (c.bentUp) { c.bentUp = 0; c.own.attributes.position.array.set(base); c.own.attributes.position.needsUpdate = true; } c.lives = 1; c.rest = 0; c.out = 0; c.hit = 0; c.mode = 'tail'; c.tm = 0; c.aim = c.side * 2.2; c.dirt = 0; c.smoke = 0; if (c.role === 'start') { put(c, 4, c.side * 1.9); c.st = 'wait'; } else if (c.role === 'join') { put(c, c.home, c.side * Math.min(8.6, edgeAt(c.home, c.side).dist - 1.6)); c.h = c.ph = tmp.h + c.lie; c.st = 'wait'; } else if (c.gone) { c.st = 'none'; c.x = c.z = 1e6; c.d = c.s = c.i = 0; } else { put(c, c.home, c.d0); c.h = c.ph = tmp.h + c.turn; c.st = 'park'; } };
  /* a spot L metres further along the way this car is going */
  const ahead = (c, L) => { const s = c.s + L; if (!FORK) return s; if (c.s >= S1) return s > GL - 2 ? FORK[1] + s - GL + 2 : s; return c.dirt && c.s < FORK[0] + 25 && s > FORK[0] ? S1 + s - FORK[0] : Math.min(s, END - 2); };
  const obstacles = c => { // keep to the open side of roadblocks and spikes
    for (const r of rows) if (c.s > r.s - (r.k ? PLAN.rows - 6 : 85) && c.s < r.s + 5) return [r.mid, 30]; for (const p of PLAN.spikes) if (c.s > p.s - 70 && c.s < p.s + 2) return [p.from < -3 ? 4.2 : -4.2, 60]; return null; };
  let P = { q: 0, v: 0, d: 0, s: 0, dirt: false, turf: false }, busy = 0, B = 0, warn = 0, knocked = 0, popped = 0, stormy = 0, wrecked = 0, found = 0, mine = 1.5, rammed = -9;
  function drive(c, dt) {
    const q = prog(c.s), gap = P.q - q, same = !P.turf && c.s >= S1 === P.dirt, L = 7 + c.v * .42, dirt = c.s >= S1; c.tm += dt; c.gap = same || Math.abs(gap) > 60 ? gap : 1e3;
    if (FORK && c.s < FORK[0] + 20) c.dirt = P.dirt && c.follow ? 1 : 0;
    let cap = limit[clamp(c.s / 2 | 0, 0, N - 1)], want = cap, aim = clamp(P.d, -3, 3) * .5 + c.side * 1.2; if (c.dirt && c.s < FORK[0]) cap = Math.min(cap, Math.sqrt(TURN * TURN + 2 * COP.brake * .7 * Math.max(0, FORK[0] - c.s)));
    const near = Math.hypot(me.x - c.x, me.z - c.z), ob = P.v < 10 && near < 60 ? null : obstacles(c); if (ob) { aim = ob[0]; cap = Math.min(cap, ob[1]); }
    const D0 = Math.hypot(me.x - c.x, me.z - c.z), lost = FORK && P.dirt && c.follow && !dirt && c.s > FORK[0] - 10 && c.s < FORK[0] + 260; let goal = null;      // went past: turn round and come back
    if (S.mode === 'drive' && !ob && (lost || same && gap < (c.mode === 'back' ? -7 : -10.5) && P.v < 12 && D0 < 900)) { c.mode = 'back'; const s = lost && Math.abs(c.s - FORK[0]) < 14 ? S1 + 18 : c.s - 12; goal = !lost && D0 < 34 ? [me.x, me.z] : (at(Math.max(s, 6), tmp), [tmp.x + tmp.nx * c.side * 1.5, tmp.z + tmp.nz * c.side * 1.5]); want = lost ? 16 : clamp((P.v < 1 ? me.speed : 0) + (D0 - 6) * .7, 0, 24); cap = Math.min(cap, 24); }
    else if (S.mode !== 'drive') { want = S.mode === 'end' ? Math.min(cap, Math.sqrt(2 * 6 * Math.max(0, M.finish - 8 - q))) : 0; if (S.mode === 'bust') want = Math.max(0, Math.min(cap, P.v + (gap - 7 - c.id * 3) * .8)); }
    else if (same && !ob && gap < 42 && gap > -40) {
      const slow = P.v < BUST.slow + 3; c.near = 1;
      if (slow) { const spots = [[-6.5, 1.2], [6.5, 0], [0, 3.6]], k = spots[c.rank % 3]; want = Math.max(0, P.v + (gap - k[0]) * 1.1); if (gap > k[0]) want = Math.min(want, P.v + Math.sqrt(2 * (dirt ? 3.4 : 5) * (gap - k[0]))); aim = P.d + (k[1] ? k[1] * c.side : 0); c.mode = 'box'; }
      else {
        if (/box|back/.test(c.mode)) { c.mode = 'tail'; c.tm = 0; }
        if (gap < -5 && c.mode !== 'front') { c.mode = 'front'; c.tm = 0; }
        if (c.mode === 'tail') { want = P.v + clamp((gap - 11 - c.rank * 7) * .8, -9, 15); aim = P.d + c.side * 1.6; if (c.tm > 2.4 + c.id * .5 && gap < 20 + c.rank * 7 && busy === 0) { c.mode = 'pull'; c.tm = 0; } }
        else if (c.mode === 'pull') { busy = 1; want = P.v + clamp((gap - 1.7) * 1.3, -8, 13); aim = P.d + c.side * 2.9; if (gap < 3.2 && Math.abs(c.d - aim) < .8) { c.mode = 'shove'; c.tm = 0; } else if (c.tm > 5) { c.mode = 'rest'; c.tm = 0; } }
        else if (c.mode === 'shove') { busy = 1; want = P.v + clamp((gap - 1.7) * 1.5, -8, 8); aim = P.d - c.side * 1.4; if (c.tm > 1.1 || c.hit) { c.mode = 'rest'; c.tm = 0; c.hit = 0; } }
        else if (c.mode === 'front') { busy = Math.max(busy, .5); want = Math.max(0, P.v * .86 - 1.5); aim = P.d; if (gap > -4 && Math.abs(c.d - P.d) > 1.9 || c.tm > (P.v < 22 ? 10 : 4.5)) { c.mode = 'rest'; c.tm = 0; } }
        else { want = P.v + clamp((gap - 17) * .8, -10, 10); aim = P.d + c.side * 3.2; if (gap < -3) want = P.v * .7; if (c.tm > 3.6 + c.rank) { c.mode = 'tail'; c.tm = 0; } }
      }
    } else { c.mode = 'tail'; if (P.turf && gap < -50) want = Math.min(cap, 27); if (same && gap > 42) want = Math.min(cap, Math.sqrt((P.v + 6) ** 2 + 2 * (dirt ? 3.6 : 6) * (gap - 30))); if (gap < -40) want = Math.min(cap, P.v * .7); }
    want = Math.min(want, c.near && gap < 42 ? Math.min(cap * 1.06, dirt ? COP.dirtTop : COP.top) : cap); c.near = 0;
    for (const o of cops) if (o !== c && o.st === 'on') { const dx = o.x - c.x, dz = o.z - c.z, D = dx * dx + dz * dz; if (D < 42) { const f = dx * Math.cos(c.h) + dz * Math.sin(c.h), l = -dx * Math.sin(c.h) + dz * Math.cos(c.h); if (f > 1.5 && Math.abs(l) < 1.9) want = Math.min(want, o.v - 1.5); else if (Math.abs(l) < 2.5) aim -= Math.sign(l || c.side) * 1.5; } }
    want = Math.min(want, (dirt ? COP.dirtTop : COP.top) * (1 - .30 * c.dmg)); const a = clamp((want - c.v) * 3, -COP.brake * (dirt ? .6 : 1), Math.min(COP.pull * (dirt ? .75 : 1), COP.power / Math.max(c.v, 8)) - 700 / 78 ** 3 * c.v * c.v); c.v = Math.max(0, c.v + a * dt);
    const e = edgeAt(c.s, aim < 0 ? -1 : 1).dist - 1.3; aim = clamp(aim, -Math.min(e, 10.4), Math.min(e, 10.4)); c.aim += clamp(aim - c.aim, -5.5 * dt, 5.5 * dt); at(ahead(c, L), tmp); const tx = goal ? goal[0] : tmp.x + tmp.nx * c.aim, tz = goal ? goal[1] : tmp.z + tmp.nz * c.aim, al = wrap(Math.atan2(tz - c.z, tx - c.x) - c.h), D = Math.hypot(tx - c.x, tz - c.z), most = (dirt ? COP.dirtGrip : COP.grip) * 1.25 * G / Math.max(c.v, 5);
    if (Math.abs(al) > 1.1 && c.v > 7) c.v = Math.max(6, c.v - COP.brake * dt); const turn = Math.abs(al) > 1.1 ? Math.sign(al) * Math.min(1.7, c.v * .3) : clamp(2 * Math.sin(al) / Math.max(D, 2) * c.v, -most, most);
    c.r += (turn - c.r) * Math.min(1, dt * 9); c.h = wrap(c.h + c.r * dt); const k = Math.exp(-dt * 3.2); c.ux *= k; c.uz *= k;
    c.vx = Math.cos(c.h) * c.v + c.ux; c.vz = Math.sin(c.h) * c.v + c.uz; c.x += c.vx * dt; c.z += c.vz * dt;
  }
  function slide(c, dt) { // spun out: slides to a stop wherever it ends up
    const sp = Math.hypot(c.vx, c.vz), k = Math.max(0, 1 - 6.8 * dt / Math.max(sp, .01)); c.vx *= k; c.vz *= k; c.r *= Math.exp(-dt * (sp < 3 ? 4 : .7)); c.h = wrap(c.h + c.r * dt); c.x += c.vx * dt; c.z += c.vz * dt; if (sp > 6 && (c.smoke += dt * 14) > 1) { c.smoke = 0; puff(c.x, groundY(c.s, clamp(c.d, -15.5, 15.5)) + .3, c.z, c.vx * .3, c.vz * .3, Math.abs(c.d) > HW + 1 ? 1 : .1, 2); }
  }
  /* one that was only spun round gets going again a while later. The second time it stays there */
  const again = (c, dt) => { if (c.role === 'park' || c.lives < 1 || c.dmg >= 1 || Math.hypot(c.vx, c.vz) > 1.5) return; if ((c.rest = (c.rest || 0) + dt) > 7) { c.rest = 0; c.lives--; c.out = 0; c.st = 'on'; c.mode = 'tail'; c.tm = 0; c.v = c.ux = c.uz = c.r = 0; c.aim = c.d; } };
  function keepIn(c) { const gy = groundY(c.s, clamp(c.d, -15.4, 15.4)); ride(c, gy, DT); c.gy = gy; if (c.ev.land) c.ev.land = null; if (c.out && Math.abs(c.d) > HW + 3) pole(c); locate(c.x, c.z, c.i, c); if (FORK) route(c, RTS.slice(0, 1)); const e = edgeAt(c.s, c.d < 0 ? -1 : 1).dist - .6, over = Math.abs(c.d) - e; if (over > 0) { at(c.s, tmp); const sd = Math.sign(c.d); c.x -= tmp.nx * sd * over; c.z -= tmp.nz * sd * over; c.d = sd * e; if (c.out) { const vn = c.vx * tmp.nx * sd + c.vz * tmp.nz * sd; if (vn > 0) { c.vx -= tmp.nx * sd * vn * 1.3; c.vz -= tmp.nz * sd * vn * 1.3; if (vn > 2.5) { const gx = Math.cos(c.h), gz = Math.sin(c.h), fx = tmp.nx * sd * gx + tmp.nz * sd * gz, lx = -tmp.nx * sd * gz + tmp.nz * sd * gx; hurt(c, Math.min(.4, vn * .02), fx * 2.1, lx * .9); } } } } }
  /* a spun-out patrol car can wrap itself round a power pole too */
  function pole(c) { for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (const t of TRUNK.get(tk(c.x + a * 8, c.z + b * 8)) || []) { const dx = c.x - t[0], dz = c.z - t[1], L = Math.hypot(dx, dz) || .01, R = 1.35 + t[3]; if (L > R) continue; const ux = dx / L, uz = dz / L, vn = -(c.vx * ux + c.vz * uz); c.x += ux * (R - L); c.z += uz * (R - L); if (vn <= 0) continue; c.vx = (c.vx + ux * vn * 1.2) * .6; c.vz = (c.vz + uz * vn * 1.2) * .6; const gx = Math.cos(c.h), gz = Math.sin(c.h); if (vn > 1.5) hurt(c, Math.min(.7, vn * .045), -(ux * gx + uz * gz) * 2, -(-ux * gz + uz * gx) * .9); } }
  const spin = (c, r) => { if (!c.out) { c.out = 1; c.st = 'out'; knocked++; S.knock = knocked; } c.r = clamp(r, -5, 5); };
  /* two cars touching: each is two circles, nose and tail */
  function touch(c) {
    const p = me, dx = p.x - c.x, dz = p.z - c.z; if (dx * dx + dz * dz > 42) return; const fx = Math.cos(p.h), fz = Math.sin(p.h), gx = Math.cos(c.h), gz = Math.sin(c.h), mp = mine; let best = null;
    for (const a of [p.v.nose, -p.v.nose]) for (const b of [COP.half, -COP.half]) { const ux = p.x + fx * a - c.x - gx * b, uz = p.z + fz * a - c.z - gz * b, D = Math.hypot(ux, uz) || .01, o = COP.R + 1.0 - D; if (o > 0 && (!best || o > best.o)) best = { o, nx: ux / D, nz: uz / D, a, b }; }
    if (!best) return; const { o, nx, nz, a, b } = best, parked = c.st === 'park' || c.st === 'wait', arm = clamp(dx * gx + dz * gz, -2.3, 2.3), mc = c.st === 'on' ? COP.mass : COP.mass / (1 + arm * arm / 2.3), tot = mp + mc;
    p.x += nx * o * mc / tot; p.z += nz * o * mc / tot; c.x -= nx * o * mp / tot; c.z -= nz * o * mp / tot;
    const vn = (c.vx - p.vx) * nx + (c.vz - p.vz) * nz; if (vn <= 0) return; const j = 1.12 * vn * mp * mc / tot * (parked ? 1.08 : 1), dp = j / mp, dc = j / mc; p.vx += nx * dp; p.vz += nz * dp;
    const lx = -fz, lz = fx, side = (nx * lx + nz * lz); p.r += clamp(side * a * dp * .20 * MASS.coupe / mp, -1.1, 1.1); p.hitSide = side > 0 ? -1 : 1; if (vn > 1.2) p.ev.hit = Math.max(p.ev.hit || 0, vn * .7); const dents = parked ? S.t - rammed > .35 ? (rammed = S.t, vn * .21 * Math.pow(MASS.pickup / mp, .8)) : 0 : vn * .5; p.harm(dents, clamp(a - (nx * fx + nz * fz), -2, 2), -side * .95 || .1); c.hit = 1;
    { const f = nx * gx + nz * gz, l = -nx * gz + nz * gx; hurt(c, parked ? .30 + Math.min(.3, vn * .006) : clamp((vn - 1) * .026 * mp / COP.mass, 0, .45), clamp(b + f, -2.35, 2.35), l * .92); }
    if (c.st === 'on') { c.ux -= nx * dc; c.uz -= nz * dc; const l = Math.abs((nx * -gz + nz * gx) * dc); const own = -(p.vx * nx + p.vz * nz) > (c.vx * nx + c.vz * nz) * .8; if (own && (l > 2.55 || dc > 7)) { c.vx = gx * c.v - nx * dc; c.vz = gz * c.v - nz * dc; spin(c, Math.sign((nx * -gz + nz * gx) * b || 1) * -(1.6 + dc * .35)); hurt(c, .18, b, 0); if (c.dmg < 1) say('Patrol car spun out', 1, 1.3); crash(9); } }
    else { c.vx -= nx * dc * .9; c.vz -= nz * dc * .9; if (dc > 1.5 || c.out) spin(c, (c.r || 0) + (nx * -gz + nz * gx) * -arm * dc * -.22); if (c.st === 'park') c.st = 'park'; }
  }
  /* a wreck that can still roll over the line gets to: crossing it counts, busted car or not. Judged a little kindly, as a dead car slows by 3 to 6 m/s each second */
  const rolling = () => P.v > .3 && M.finish - P.q < P.v * P.v / 6;
  function tick() {
    if (!/drive|end|bust/.test(S.mode)) return; const dt = DT, live = S.mode === 'drive'; at(me.s, tmp2); P.q = prog(me.s); P.s = me.s; P.d = me.d; P.turf = me.s >= S2; P.dirt = me.s >= S1 && !P.turf; P.v = Math.max(0, me.vx * tmp2.tx + me.vz * tmp2.tz); busy = 0; for (const c of cops) if (c.st === 'on' && /pull|shove/.test(c.mode) && c.gap < 42) busy = 1;
    const on = cops.filter(c => c.st === 'on').sort((a, b) => Math.abs(a.gap ?? 1e3) - Math.abs(b.gap ?? 1e3) || a.id - b.id); on.forEach((c, k) => { c.rank = k; });
    if (live) for (const c of cops) if (c.st === 'wait') {
      if (c.role === 'start' && S.t > c.t) { c.st = 'on'; c.v = 60; }
      if (c.role === 'join') { const here = c.s >= S1 ? P.dirt : me.s < S1; if (here && me.s > c.trig && me.s < c.trig + 80 || P.v < 10 && S.t > 3 && Math.hypot(c.x - me.x, c.z - me.z) < 45) { c.st = 'on'; c.v = 14; } }
    }
    let close = 1e9; for (const c of cops) { if (c.st === 'none' || c.st === 'wait' && c.role === 'start') continue; c.px = c.x; c.pz = c.z; c.py = c.y; c.ph = c.h; if (c.st === 'on') { drive(c, dt); keepIn(c); } else if (c.out) { slide(c, dt); keepIn(c); again(c, dt); } if (!me.fall) touch(c); if (c.st === 'on' || !c.watch && c.st !== 'wait' && Math.hypot(c.vx, c.vz) < 3) close = Math.min(close, Math.hypot(c.x - me.x, c.z - me.z)); }
    if (!live) return;
    for (const p of PLAN.spikes) if (me.s >= p.s && me.s < p.s + 3 && P.last < p.s && P.last > p.s - 4 && !me.flat) { if (me.d > p.from - .9 && me.d < p.to + .9) { me.flat = 1; me.bent = clamp(me.bent, -1, 1); popped = 1; burst(900, .3, .9); tone(120, .3, .4, 'square', 0, 50); say('Tire gone', 0, 1.1); } } P.last = me.s;
    if (P.turf && !found && me.s > S2 + 95 && me.s < S2 + 400) { found = 1; say('You found the old road', 1, 2.2); }
    if (!me.wreck) { if (me.vx * Math.cos(me.h) + me.vz * Math.sin(me.h) < BUST.slow && me.speed < 20 && close < BUST.near) B += dt / BUST.time; else B = Math.max(0, B - dt * .9); if (B >= 1) { B = 1; bust('They boxed you in.'); } } else if (me.wreck > 1.1 && rolling()) me.wreck = 1.1; else if (me.wreck > 1.1) bust('Your ' + (me.v.name || 'car').toLowerCase() + ' is wrecked.');
    if (FORK && !warn && P.q > FORK[0] - 330) { warn = 1; say('Gravel shortcut on the left', 1, 2.6); }
    if (TK.snow && !stormy && P.q > TK.stormSay) { stormy = 1; say('Storm closing in. The road is slick', 1, 2.4); }
  }
  /* the game would tow a stuck car back to the last checkpoint. With the police about, that is the end of the run */
  const stuck = () => cops.some(c => c.st === 'on') && (bust('You got stuck, and they caught up.'), true);
  function begin() { layout(api.seed ?? Math.random() * 2147483646 | 0); for (const c of cops) { c.gap = 1e3; c.rank = 0; c.vx = c.vz = 0; reset(c); } B = warn = knocked = popped = stormy = wrecked = found = 0; rammed = -9; P.last = 0; S.knock = 0; mine = MASS[Object.keys(VEH).find(k => VEH[k] === me.v)]; }

  /* ---------- what you see and hear ---------- */
  const css = document.createElement('style'); css.textContent = '#dmg{position:absolute;right:116px;top:25px;white-space:nowrap}#bar{position:absolute;left:50%;bottom:20px;width:30%;max-width:300px;transform:translateX(-50%);text-align:center;font:900 20px/1.1 var(--f);opacity:0}#bar i{display:block;height:12px;margin-top:5px;border-radius:6px;background:rgba(21,19,15,.6);overflow:hidden}#bar b{display:block;height:100%;width:0;background:linear-gradient(90deg,#e33124,#2b62f0)}#back{position:absolute;left:0;right:0;bottom:6px;height:40px}#back span{position:absolute;bottom:0;width:64px;margin-left:-32px;text-align:center;font:800 14px/1 var(--f);opacity:0}#back span::before{content:"";display:block;width:0;margin:0 auto 3px;border:11px solid transparent;border-top:0;border-bottom:13px solid var(--c)}'; document.head.append(css);
  $('hud').insertAdjacentHTML('beforeend', '<div id="back"></div><div id="bar">Get moving<i><b></b></i></div>'); const tags = cops.filter(c => c.role !== 'park').map(c => { const e = document.createElement('span'); $('back').append(e); return [c, e]; }); let shown = 0;
  const pose = (c, a) => { const x = lerp(c.px, c.x, a), z = lerp(c.pz, c.z, a), h = c.ph + wrap(c.h - c.ph) * a; at(c.s, tmp); const d = clamp(c.d, -15.4, 15.4), y = c.st === 'park' && !c.out ? groundY(c.s, d) : lerp(c.py, c.y, a), fly = c.up > .12, t = (groundY(c.s, Math.min(d + .9, 15.9)) - groundY(c.s, Math.max(d - .9, -15.9))) / 1.8, rel = h - tmp.h, g = c.g; g.position.set(x, y, z); g.rotation.set(0, 0, 0); const want = fly ? Math.atan(c.vy / Math.max(c.v, 12)) * .6 : Math.atan(tmp.gr * Math.cos(rel) + t * Math.sin(rel)); c.nose = c.nose === undefined || !fly && Math.abs(want - c.nose) < .02 ? want : c.nose + (want - c.nose) * (fly ? .06 : .35); g.rotateY(-h); g.rotateZ(c.nose); g.rotateX(-Math.atan(-tmp.gr * Math.sin(rel) + t * Math.cos(rel))); g.children[2].position.y = .04 - Math.max(0, c.up || 0); return [x, y, z, h]; };
  const SIR = { n: null };
  function siren(dt) { const c = AU.ctx; if (!c) return; if (SIR.c !== c) SIR.c = c, SIR.n = [0, 1].map(() => { const o = c.createOscillator(), o2 = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain(); o.type = 'sawtooth'; o2.type = 'square'; f.type = 'bandpass'; f.frequency.value = 1250; f.Q.value = .9; g.gain.value = 0; o.connect(f); o2.connect(f); f.connect(g); g.connect(AU.bus); o.start(); o2.start(); return { o, o2, g }; });
    const l = /drive|bust/.test(S.mode) ? cops.filter(q => q.st === 'on').map(q => [q, Math.hypot(q.x - me.x, q.z - me.z)]).sort((a, b) => a[1] - b[1]) : [], t = AU.now(), k = X.clock; SIR.n.forEach((n, i) => { const [q, D] = l[i] || [null, 1e3], yelp = D < 32, w = yelp ? Math.abs((k * 1.7 + i * .37) % 1 * 2 - 1) : .5 - .5 * Math.cos(k * 1.5 + i * 2.1), rel = q ? 1 + clamp(((q.vx || 0) - me.vx) * (me.x - q.x) + ((q.vz || 0) - me.vz) * (me.z - q.z), -2e3, 2e3) / Math.max(D, 5) / 343 : 1, f = (yelp ? 720 + 780 * w : 560 + 760 * w) * clamp(rel, .8, 1.25); n.o.frequency.setTargetAtTime(f, t, .02); n.o2.frequency.setTargetAtTime(f * 1.006, t, .02); n.g.gain.setTargetAtTime(q ? .13 * Math.min(1, 26 / (D + 12)) * (i ? .6 : 1) : 0, t, .08); }); }
  function draw(a, dt, p) {
    const k = X.clock, fx = Math.cos(p.h), fz = Math.sin(p.h); let gi = 0; glow.c.fill(0);
    for (const c of cops) { const show = c.st !== 'none' && (c.st !== 'wait' || c.role === 'join'); const cx = c.x - camera.position.x, cz = c.z - camera.position.z, D = Math.hypot(cx, cz); c.g.visible = show && D < 900; if (!c.g.visible) { gi += 2; continue; } const [x, y, z, h] = pose(c, c.st === 'wait' || c.st === 'park' && !c.out ? 1 : a), lit = c.st !== 'wait', f = !lit ? 0 : calm ? (c.id % 2 ? 1 : -1) : Math.floor(k * 2.6 + c.id * .37) % 2 ? 1 : -1; c.l.geometry = BARS[f ? (f < 0 ? 1 : 2) : 0]; c.g.children[2].visible = D < 260;
      for (const s of [-1, 1]) { const u = s * .29, X0 = x + Math.cos(h) * -.28 - Math.sin(h) * u, Z0 = z + Math.sin(h) * -.28 + Math.cos(h) * u; const dim = Math.exp(-D * .0045 * U.storm.value); glow.p.set([X0, y + 1.62, Z0], gi * 3); glow.c.set(s < 0 ? [1, .16, .10, f === s ? .85 * dim : 0] : [.16, .34, 1, f === s ? dim : 0], gi * 4); gi++; } }
    if (TK.snow) for (const c of cops) if (c.st === 'on' && c.v > 14 && c.g.visible) { c.sp = (c.sp || 0) + dt * 15 * U.storm.value; if (c.sp > 1 && Math.hypot(c.x - p.x, c.z - p.z) < 90) { c.sp = 0; puff(c.x - Math.cos(c.h) * 1.8, groundY(c.s, clamp(c.d, -15.5, 15.5)) + .2, c.z - Math.sin(c.h) * 1.8, c.vx * .5, c.vz * .5, 0, 1.7); } }
    for (const c of cops) if (c.dmg > .5 && c.g.visible && (c.sm = (c.sm || 0) + dt * (c.dmg >= 1 ? 16 : (c.dmg - .4) * 20)) > 1) { c.sm = 0; if (Math.hypot(c.x - p.x, c.z - p.z) < 130) puff(c.x + Math.cos(c.h) * 1.7, c.y + 1, c.z + Math.sin(c.h) * 1.7, (c.vx || 0) * .8, (c.vz || 0) * .8, c.dmg > .8 ? 2 : 0, 1.1); }
    glow.m.geometry.attributes.position.needsUpdate = glow.m.geometry.attributes.c.needsUpdate = true;
    /* who is behind you, and how far */
    let first = null; for (const [c] of tags) if (c.st === 'on') { const f = (c.x - p.x) * fx + (c.z - p.z) * fz; if (f < -5 && (!first || f > first[1])) first = [c, f]; }
    for (const [c, e] of tags) { const dx = c.x - p.x, dz = c.z - p.z, f = dx * fx + dz * fz, l = -dx * fz + dz * fx, v = c.st === 'on' && S.mode === 'drive' && f < -5 && f > -420; e.style.opacity = v ? 1 : 0; if (v) { e.style.left = clamp(50 + l / Math.max(8, -f * .45 + 5) * 26, 27, 73) + '%'; const t = c === first?.[0] ? Math.round(-f * 3.28 / 10) * 10 + ' ft' : '\u00a0'; if (e.textContent !== t) e.textContent = t; e.style.setProperty('--c', Math.floor(k * 2.6 + c.id * .37) % 2 && !calm ? '#ff5a4a' : '#6d9bff'); } }
    if (Math.abs(shown - B) > .01 || B === 0 && shown) { shown = B; $('bar').style.opacity = B > .06 && S.mode === 'drive' ? 1 : 0; $('bar').lastElementChild.firstElementChild.style.width = Math.round(B * 100) + '%'; } siren(dt);
  }
  /* the map in the corner */
  const MAP = {}; { let a = 1e9, b = -1e9, c = 1e9, d = -1e9; const L = i => i < N1 ? i * 2 >= M.start - 10 && i * 2 <= M.finish + 20 : i < N2; for (let i = 0; i < N; i++) if (L(i)) { a = Math.min(a, Road.x[i]); b = Math.max(b, Road.x[i]); c = Math.min(c, Road.z[i]); d = Math.max(d, Road.z[i]); } const h = 156, k = (h - 22) / (d - c); MAP.h = h; MAP.X = x => 366 - (b - x) * k; MAP.Z = z => 11 + (z - c) * k; const path = (i0, i1) => { const p = new Path2D(); for (let i = i0; i < i1; i += 4) p.lineTo(MAP.X(Road.x[i]), MAP.Z(Road.z[i])); return p; }; MAP.road = path(M.start / 2 | 0, M.finish / 2 + 1 | 0); if (FORK) MAP.dirt = path(N1, N2); const st = $('strip'); st.height = h; }
  function strip(cv) {
    const g = cv.getContext('2d'), { X: mx, Z: mz } = MAP, dot = (x, z, r, c) => { g.beginPath(); g.arc(mx(x), mz(z), r, 0, 7); g.fillStyle = c; g.fill(); g.lineWidth = 3; g.strokeStyle = '#15130f'; g.stroke(); }; g.clearRect(0, 0, cv.width, cv.height); g.lineJoin = g.lineCap = 'round';
    for (const [w, c, e] of [[11, 'rgba(21,19,15,.75)', '#0000'], [5, '#fff', '#d9b06a']]) { g.lineWidth = w; if (MAP.dirt) { g.strokeStyle = e === '#0000' ? c : e; g.stroke(MAP.dirt); } g.strokeStyle = c; g.stroke(MAP.road); }
    at(M.finish, tmp); g.fillStyle = '#15130f'; g.fillRect(mx(tmp.x) - 9, mz(tmp.z) - 9, 18, 18); g.fillStyle = '#fff'; for (let i = 0; i < 9; i++) if (i % 2 === 0) g.fillRect(mx(tmp.x) - 7.5 + i % 3 * 5, mz(tmp.z) - 7.5 + (i / 3 | 0) * 5, 5, 5);
    const f = Math.floor(X.clock * 2.6) % 2; for (const c of cops) if (c.st === 'on') dot(c.x, c.z, 7, (f + c.id) % 2 && !calm ? '#ff5a4a' : '#5b8dff'); if (X.ghost?.car.visible) dot(X.ghost.car.position.x, X.ghost.car.position.z, 7, X.ghost.rec ? '#ff6cc4' : '#bfe6ff'); dot(me.x, me.z, 9, '#f7b718');
  }
  const where = () => { const m = Math.max(0, M.finish - prog(me.s)); return m < 1 ? 'Wyoming' : m < 480 ? Math.round(m * 3.281 / 50) * 50 + ' ft to Wyoming' : (m / 1609.34).toFixed(1) + ' mi to Wyoming'; };
  const facts = () => `<b>${knocked || 'None'}</b><span>${knocked === 1 ? 'patrol car' : 'patrol cars'} spun out${wrecked ? `, ${wrecked} wrecked` : ''}</span>` + (S.fly > 15 ? `<b>${Math.round(S.fly * 3.281 / 5) * 5} ft</b><span>longest jump</span>` : '') + (popped ? '<b>1</b><span>tire lost</span>' : '');
  const api = { seed: null, layout, fit: FIT, tick, begin, stuck, draw, strip, where, facts, cops, PLAN, rows, get B() { return B; }, limit }; layout(1 + Math.random() * 1e9 | 0); cops.forEach(reset); return api;
}
