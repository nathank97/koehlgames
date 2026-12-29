/* Draws the battle. It only reads the numbers in sim.js and never changes them, so what a device shows can never put it out of step.
 * Everything on the field is a stamp from one sheet of pictures (art.js), sent to the graphics chip in one go. */
(function (root) {
  'use strict';
  const S = root.FSSim, A = root.FSArt, SY = A.SY, SZ = A.SZ, SUB = S.SUB;
  const COLORS = ['#c03a2e', '#3566b8', '#e0ab2b', '#2f9a93', '#7d49a8', '#dc7426', '#e9e3d2', '#45464f'];
  const KINDS = ['musket', 'officer', 'drummer', 'flag', 'pike', 'horse'], POSE = Object.keys(A.POSES);
  const FLOATS = 11, MAXDOWN = 4000, rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
  // each step down saves work: sharpness of the picture, how many smoke puffs, how many of the fallen stay
  const LEVELS = [{ dpr: 2, smoke: 700, down: 4000 }, { dpr: 1.5, smoke: 500, down: 3000 }, { dpr: 1.2, smoke: 320, down: 2000 }, { dpr: 1, smoke: 180, down: 1200 }];

  const VS = `attribute vec2 q;attribute vec2 p;attribute vec4 r;attribute vec4 t;attribute float k;uniform vec4 cam;varying vec2 v;varying vec4 c;uniform vec3 tint[9];
    void main(){vec2 s=(p+r.xy+q*r.zw-cam.xy)*cam.zw;gl_Position=vec4(s.x,-s.y,0.,1.);v=mix(t.xy,t.zw,q);int i=int(floor(k+.001));c=vec4(tint[8],1.);for(int j=0;j<8;j++)if(j==i)c.rgb=tint[j];c.a=fract(k+.001)*1.01;}`;
  const FS = `precision mediump float;uniform sampler2D pic;varying vec2 v;varying vec4 c;void main(){vec4 t=texture2D(pic,v);float m=max(0.,min(t.r,t.b)-t.g);gl_FragColor=vec4(t.rgb-m*vec3(1.,0.,1.)+m*c.rgb*1.12,t.a)*c.a;}`;
  const GVS = `attribute vec3 p;uniform vec4 cam;uniform float size;varying vec2 u;varying vec2 w;void main(){vec2 f=vec2(p.x,p.y*${SY}-p.z*${SZ});vec2 s=(f-cam.xy)*cam.zw;gl_Position=vec4(s.x,-s.y,0.,1.);u=p.xy/size;w=vec2(p.x,p.y*${SY});}`;
  const GFS = `precision highp float;uniform sampler2D base,det;varying vec2 u;varying vec2 w;
    void main(){vec4 b=texture2D(base,u);vec3 d=texture2D(det,w/430.).rgb,e=texture2D(det,w/1510.+.37).rgb;float bare=smoothstep(.34,.62,1.-b.a+(d.g-.5)*.9+(e.b-.5)*.7-.04);
    float l=dot(b.rgb,vec3(.35,.5,.15));vec3 grass=b.rgb*(.62+.76*d.r)*(.62+.76*e.b);vec3 dirt=vec3(.70,.57,.40)*(.42+1.05*l)*(.45+1.1*d.g)*(.7+.6*e.b);
    vec2 m=min(u,1.-u);float edge=smoothstep(0.,.03,min(m.x,m.y));gl_FragColor=vec4(mix(grass,dirt,bare*.86)*mix(.35,1.,edge),1.);}`;

  function create(canvas, opt = {}) {
    let gl, inst, prog, gprog, L, G, quad, dyn, still, gmesh, gn, picT, baseT, detT, sheet, lut, rects, lost = false;
    let sim = null, N = 0, X0, Y0, phase, side, trees = [], downN = 0, downAt = 0, tufts = 0, stillData, gdata = null, detail = null, map = null;
    let W = 1, H = 1, dpr = 1, level = 0;
    const cam = { x: 0, y: 0, zoom: 1 }, kit = A.KITS.redcoat, scale = opt.scale || 2;
    const sx = new Float32Array(8192), puff = [], falls = []; let buf = new Float32Array(FLOATS * 9000);
    const stats = { drawn: 0, smoke: 0, cpu: 0, level: 0 };

    function shader(vs, fs) { const p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(h)); gl.attachShader(p, h); } gl.linkProgram(p); return p; }
    function texture(src, wrap, plain) { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, !plain); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); const w = wrap ? gl.REPEAT : gl.CLAMP_TO_EDGE; gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, w); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, w); return t; }

    function boot() {   // also runs again when a phone throws the graphics away in the background
      const o = { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' };
      gl = canvas.getContext('webgl2', o); if (gl) inst = { div: (l, n) => gl.vertexAttribDivisor(l, n), draw: (n) => gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n) };
      else { gl = canvas.getContext('webgl', o); const x = gl && gl.getExtension('ANGLE_instanced_arrays'); if (!x) throw new Error('no-webgl'); inst = { div: (l, n) => x.vertexAttribDivisorANGLE(l, n), draw: n => x.drawArraysInstancedANGLE(gl.TRIANGLE_STRIP, 0, 4, n) }; }
      prog = shader(VS, FS); gprog = shader(GVS, GFS); L = { q: 0, p: 0, r: 0, t: 0, k: 0 }; for (const k in L) L[k] = gl.getAttribLocation(prog, k); L.cam = gl.getUniformLocation(prog, 'cam'); L.tint = gl.getUniformLocation(prog, 'tint'); L.pic = gl.getUniformLocation(prog, 'pic');
      G = { p: gl.getAttribLocation(gprog, 'p'), cam: gl.getUniformLocation(gprog, 'cam'), size: gl.getUniformLocation(gprog, 'size'), base: gl.getUniformLocation(gprog, 'base'), det: gl.getUniformLocation(gprog, 'det') };
      quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW); dyn = gl.createBuffer(); still = gl.createBuffer(); gmesh = [gl.createBuffer(), gl.createBuffer()];
      if (!sheet) { sheet = A.sheet(kit, scale); index(); } if (!detail) detail = A.detail();
      picT = texture(sheet.canvas); detT = texture(detail, true, true); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); if (sim) field();
    }
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); lost = true; }); canvas.addEventListener('webglcontextrestored', () => { lost = false; boot(); });

    /* find any picture quickly: kind, pose, moment and side -> 8 numbers */
    function index() {
      rects = []; lut = []; const put = (a, flip) => { const u0 = a.x / sheet.W, u1 = (a.x + a.w) / sheet.W, v0 = a.y / sheet.H, v1 = (a.y + a.h) / sheet.H; rects.push(flip ? -a.ox - a.lw : a.ox, a.oy, a.lw, a.lh, flip ? u1 : u0, v0, flip ? u0 : u1, v1); return rects.length / 8 - 1; };
      KINDS.forEach((kind, i) => POSE.forEach((pose, j) => { for (let k = 0; k < 6; k++) for (let s = 0; s < 8; s++) {
        const flip = s > 2 && s < 6, from = flip ? (12 - s) & 7 : s, n = A.frames(kind, pose); let a = sheet.at[kind + '/' + pose + '/' + (k % n) + '/' + from];
        if (!a) a = sheet.at[kind + '/' + (pose === 'fire' || pose === 'load' ? 'stand' : pose === 'aim' ? 'stand' : 'stand') + '/0/' + from]; lut[((i * POSE.length + j) * 6 + k) * 8 + s] = put(a, flip);
      } }));
      for (const k in sheet.at) if (/^(tree|smoke|flash|shadow|tuft|rock|dot)/.test(k)) lut[k] = put(sheet.at[k]); rects = new Float32Array(rects);
    }
    const pic = (kind, pose, k, s) => lut[((kind * POSE.length + pose) * 6 + k) * 8 + s], P = {}; POSE.forEach((n, i) => { P[n] = i; });
    function put(b, n, x, y, r, z, k) { let o = n * FLOATS, q = r * 8; b[o] = x; b[o + 1] = y; b[o + 2] = rects[q] * z; b[o + 3] = rects[q + 1] * z; b[o + 4] = rects[q + 2] * z; b[o + 5] = rects[q + 3] * z; b[o + 6] = rects[q + 4]; b[o + 7] = rects[q + 5]; b[o + 8] = rects[q + 6]; b[o + 9] = rects[q + 7]; b[o + 10] = k; }

    const hAt = (x, y) => { const T = sim.TW, i = Math.max(0, Math.min(T - 1, x / 64 | 0)), j = Math.max(0, Math.min(T - 1, y / 64 | 0)), u = x / 64 - i, v = y / 64 - j, p = j * (T + 1) + i, h = sim.hgt; return (h[p] * (1 - u) + h[p + 1] * u) * (1 - v) + (h[p + T + 1] * (1 - u) + h[p + T + 2] * u) * v; };
    function field() {   // put the land on the graphics chip
      const T = sim.TW, n = T + 1, v = new Float32Array(n * n * 3), ix = new Uint16Array(T * T * 6); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) v.set([i * 64, j * 64, sim.hgt[j * n + i]], (j * n + i) * 3);
      let c = 0; for (let j = 0; j < T; j++) for (let i = 0; i < T; i++) { const a = j * n + i; ix.set([a, a + 1, a + n, a + 1, a + n + 1, a + n], c); c += 6; } gn = c;
      gl.bindBuffer(gl.ARRAY_BUFFER, gmesh[0]); gl.bufferData(gl.ARRAY_BUFFER, v, gl.STATIC_DRAW); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gmesh[1]); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ix, gl.STATIC_DRAW);
      baseT = texture(gdata.image, false, true); gl.bindBuffer(gl.ARRAY_BUFFER, still); gl.bufferData(gl.ARRAY_BUFFER, stillData, gl.DYNAMIC_DRAW);
    }

    function battle(s) {
      sim = s; N = s.N; X0 = new Int32Array(s.x); Y0 = new Int32Array(s.y); phase = new Float32Array(N); side = new Uint8Array(N); for (let i = 0; i < N; i++) { phase[i] = i % 6; side[i] = (s.dir[i] + 16 >> 5) & 7; }
      let r = s.seed * 31 + 7; const R = () => (r = (r * 16807) % 2147483647) / 2147483647; R(); trees = []; const T = s.TW;
      for (let j = 0; j < T; j++) for (let i = 0; i < T; i++) if (s.wood[j * T + i]) for (let k = 0; k < 2; k++) { const x = (i + R()) * 64, y = (j + R()) * 64, n = (i * 5 + j * 3) % 7 < 2 ? 4 + (R() * 2 | 0) : R() * 4 | 0; trees.push({ x, y, s: y * SY - hAt(x, y) * SZ, r: lut['tree/' + n], z: 0.85 + R() * 0.45 }); }
      stillData = new Float32Array(FLOATS * (2600 + MAXDOWN)); tufts = 0; for (let k = 0; k < 2600; k++) { const x = R() * s.size, y = R() * s.size; put(stillData, tufts++, x, y * SY - hAt(x, y) * SZ, R() < 0.93 ? lut['tuft/' + (R() * 5 | 0)] : lut['rock/' + (R() * 2 | 0)], 0.8 + R() * 0.7, 8.92); }
      downN = downAt = 0; puff.length = falls.length = 0; gdata = A.ground(s); map = null; if (!lost) field();
    }

    /* the battle calls these around every step */
    function before() { X0.set(sim.x); Y0.set(sim.y); }
    function after() {
      const now = performance.now(), e = sim.ev, E = S.EV; let room = LEVELS[level].smoke;
      for (let i = 0; i < e.length; i += 5) {
        const x = e[i + 1] / SUB, y = e[i + 2] / SUB, own = e[i + 3], d = e[i + 4]; if (e[i] !== E.SHOT && e[i] !== E.DEATH) continue; const s = y * SY - hAt(x, y) * SZ;
        if (e[i] === E.SHOT) { if (document.hidden) continue; const a = d / 128 * Math.PI, c = Math.cos(a), n = Math.sin(a); if (puff.length >= room) puff.splice(0, puff.length - room + 1); puff.push({ x: x + c * 29, y: s + n * 29 * SY - 22, vx: c * 20 + 5, vy: n * 9 - 2, t: now + Math.random() * 100, life: 7000 + Math.random() * 5000, z: 32 + Math.random() * 20, r: lut['smoke/' + (Math.random() * 4 | 0)] }); }
        else { falls.push({ x, y, s, kind: d >> 8, side: ((d & 255) + 16 >> 5) & 7, own, t: now }); }
      }
      for (let i = 0; i < N; i++) { const dx = sim.x[i] - X0[i], dy = sim.y[i] - Y0[i], d = Math.abs(dx) + Math.abs(dy); if (d > 100 * SUB) { X0[i] = sim.x[i]; Y0[i] = sim.y[i]; } }
    }
    function lay(f) {   // the fallen stay where they fell
      const most = LEVELS[level].down, n = tufts + downAt; put(stillData, n, f.x, f.s, pic(f.kind, P.dead, (f.x | 0) % 2, f.side), 1, f.own + 0.93); if (gl && !lost) { gl.bindBuffer(gl.ARRAY_BUFFER, still); gl.bufferSubData(gl.ARRAY_BUFFER, n * FLOATS * 4, stillData.subarray(n * FLOATS, (n + 1) * FLOATS)); }
      downAt = (downAt + 1) % most; downN = Math.min(most, Math.max(downN, downAt || most));
    }

    function size(w, h) { W = w; H = h; dpr = Math.min(root.devicePixelRatio || 1, LEVELS[level].dpr, Math.sqrt(5.5e6 / (w * h)));   // huge screens do not need every last dot
      const a = Math.round(w * dpr), b = Math.round(h * dpr); if (canvas.width !== a || canvas.height !== b) { canvas.width = a; canvas.height = b; } }
    function clampCam() { const s = sim ? sim.size : 1, hw = W / 2 / cam.zoom, hh = H / 2 / cam.zoom; cam.x = hw * 2 > s ? s / 2 : Math.max(hw - 40, Math.min(s - hw + 40, cam.x)); cam.y = hh * 2 > s * SY ? s * SY / 2 : Math.max(hh - 90, Math.min(s * SY - hh + 40, cam.y)); }
    function bind(b, off) { gl.bindBuffer(gl.ARRAY_BUFFER, b); const f = (l, n, o) => { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, FLOATS * 4, off + o * 4); inst.div(l, 1); }; f(L.p, 2, 0); f(L.r, 4, 2); f(L.t, 4, 6); f(L.k, 1, 10); }

    let last = 0; const keyS = new Float32Array(8192), keyI = new Int32Array(8192), order = new Int32Array(8192), count = new Int32Array(4098);
    function draw(alpha) {
      if (!sim || lost || !gl) return; const t0 = performance.now(), now = t0, dt = Math.min(100, now - (last || now)); last = now; clampCam();
      const z = cam.zoom, hw = W / 2 / z, hh = H / 2 / z, x0 = cam.x - hw - 60, x1 = cam.x + hw + 60, y0 = cam.y - hh - 20, y1 = cam.y + hh + 110, ACT = S.ACT, x = sim.x, y = sim.y, act = sim.act, hp = sim.hp;
      if (buf.length < FLOATS * (N * 2 + trees.length + 1800)) buf = new Float32Array(FLOATS * (N * 2 + trees.length + 1800));
      let n = 0, shadows = 0; const rec = draw.rec || (draw.rec = { x: new Float32Array(8192), r: new Int32Array(8192), z: new Float32Array(8192), k: new Float32Array(8192) }), shade = lut.shadow, add = (px, s, r, zz, k) => { if (n >= 8190) return; rec.x[n] = px; keyS[n] = s; rec.r[n] = r; rec.z[n] = zz; rec.k[n] = k; n++; };
      for (let i = 0; i < N; i++) {
        if (hp[i] <= 0) continue; const ax = X0[i], ay = Y0[i], px = (ax + (x[i] - ax) * alpha) / SUB; const wy = (ay + (y[i] - ay) * alpha) / SUB, a = act[i];
        if (a === ACT.WALK || a === ACT.RUN) phase[i] = (phase[i] + dt * (sim.typ[i] === S.HORSE ? (a === ACT.RUN ? 0.0125 : 0.009) : a === ACT.RUN ? 0.0125 : 0.0088)) % 6; if (px < x0 || px > x1) continue;
        const s = wy * SY - hAt(px, wy) * SZ; if (s < y0 || s > y1) continue;
        const d = sim.dir[i], ty = sim.typ[i], off = ((d - side[i] * 32 + 128) & 255) - 128; if (off > 21 || off < -21) side[i] = (d + 16 >> 5) & 7;
        let p = P.stand, k = 0; if (a === ACT.WALK) { p = P.walk; k = phase[i] | 0; } else if (a === ACT.RUN) { p = P.run; k = phase[i] | 0; } else if (a === ACT.AIM) p = P.aim; else if (a === ACT.FIRE) p = P.fire; else if (a === ACT.LOAD) { p = P.load; const q = (sim.rel[i] >> 2) & 7; k = q < 3 ? q : q < 5 ? 2 : q < 7 ? 1 : 0; } else if (a === ACT.FIGHT) { p = P.fight; k = (now / 170 + i * 0.7) % 3 < 1 ? 1 : 0; }
        if (p === P.stand && (ty === S.FLAG || ty === S.DRUMMER)) k = (now / (ty === S.FLAG ? 150 : 170) + i) % 6 | 0;
        put(buf, shadows++, px, s, shade, ty === S.HORSE ? 1.7 : 1, 8.9); add(px, s, pic(ty, p, k, side[i]), 1, sim.own[i] + 0.99);
      }
      const men = shadows;
      for (const t of trees) if (t.x > x0 && t.x < x1 && t.s > y0 && t.s < y1) { put(buf, shadows++, t.x, t.s, shade, 2.4 * t.z, 8.9); add(t.x, t.s, t.r, t.z, 8.99); }
      for (let i = falls.length - 1; i >= 0; i--) { const f = falls[i]; if (now - f.t > 330) { lay(f); falls.splice(i, 1); } else if (f.x > x0 && f.x < x1) add(f.x, f.s, pic(f.kind, P.fall, 0, f.side), 1, f.own + 0.99); }
      count.fill(0); const ks = 4095 / (y1 - y0 + 1); for (let i = 0; i < n; i++) { const c = Math.max(0, Math.min(4095, (keyS[i] - y0) * ks | 0)); keyI[i] = c; count[c + 1]++; } for (let c = 0; c < 4096; c++) count[c + 1] += count[c]; for (let i = 0; i < n; i++) order[count[keyI[i]]++] = i;   // farthest first, so nearer men cover them
      let m = shadows; for (let j = 0; j < n; j++) { const i = order[j]; put(buf, m++, rec.x[i], keyS[i], rec.r[i], rec.z[i], rec.k[i]); }
      let seen = 0; for (let i = puff.length - 1; i >= 0; i--) {
        const p = puff[i], a = now - p.t; if (a < 0) continue; if (a > p.life) { puff.splice(i, 1); continue; } const u = a / p.life, sl = 1 - Math.exp(-a / 700), px = p.x + p.vx * sl + a * 0.004, py = p.y + p.vy * sl - a * 0.0012; if (px < x0 || px > x1 || py < y0 || py > y1) continue; seen++;
        const zz = p.z * (0.35 + 1.5 * Math.pow(u, 0.42)), fade = a < 110 ? 0.75 : 0.62 * Math.pow(1 - u, 1.35); if (m * FLOATS + FLOATS * 2 > buf.length) break; put(buf, m++, px, py, p.r, zz, 8 + fade * 0.98); if (a < 85) put(buf, m++, p.x - p.vx * 0.35, p.y + 1, lut.flash, 0.9, 8.98);
      }

      gl.viewport(0, 0, canvas.width, canvas.height); gl.clearColor(0.07, 0.1, 0.07, 1); gl.clear(gl.COLOR_BUFFER_BIT); const cw = 2 * z / W, ch = 2 * z / H;
      gl.disable(gl.BLEND); gl.useProgram(gprog); gl.uniform4f(G.cam, cam.x, cam.y, cw, ch); gl.uniform1f(G.size, sim.size); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, detT); gl.uniform1i(G.det, 1); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, baseT); gl.uniform1i(G.base, 0);
      for (const k of ['q', 'p', 'r', 't', 'k']) if (L[k] !== G.p) gl.disableVertexAttribArray(L[k]); gl.bindBuffer(gl.ARRAY_BUFFER, gmesh[0]); gl.enableVertexAttribArray(G.p); gl.vertexAttribPointer(G.p, 3, gl.FLOAT, false, 0, 0); inst.div(G.p, 0); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gmesh[1]); gl.drawElements(gl.TRIANGLES, gn, gl.UNSIGNED_SHORT, 0);
      gl.enable(gl.BLEND); gl.useProgram(prog); gl.uniform4f(L.cam, cam.x, cam.y, cw, ch); gl.uniform3fv(L.tint, tints); gl.uniform1i(L.pic, 0); gl.bindTexture(gl.TEXTURE_2D, picT); gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.enableVertexAttribArray(L.q); gl.vertexAttribPointer(L.q, 2, gl.FLOAT, false, 0, 0); inst.div(L.q, 0);
      bind(still, 0); inst.draw(tufts + downN); gl.bindBuffer(gl.ARRAY_BUFFER, dyn); gl.bufferData(gl.ARRAY_BUFFER, buf.subarray(0, m * FLOATS), gl.STREAM_DRAW); bind(dyn, 0); inst.draw(m);
      stats.drawn = men; stats.smoke = seen; stats.level = level; stats.cpu += (performance.now() - t0 - stats.cpu) * 0.05;
    }
    const tints = new Float32Array(27); COLORS.forEach((c, i) => tints.set(rgb(c), i * 3)); tints.set([1, 1, 1], 24);

    function minimap(cv) {   // small map: land once, then a dot for every formation
      const g = cv.getContext('2d'), w = cv.width, h = cv.height; if (!map) { map = document.createElement('canvas'); map.width = w; map.height = h; const im = document.createElement('canvas'); im.width = im.height = gdata.canvas.width; const c = im.getContext('2d'), d = new ImageData(new Uint8ClampedArray(gdata.image.data), im.width, im.height); for (let i = 3; i < d.data.length; i += 4) d.data[i] = 255; c.putImageData(d, 0, 0); const q = map.getContext('2d'); q.drawImage(im, 0, 0, w, h); q.fillStyle = 'rgba(30,48,26,.8)'; const k = w / sim.size; for (const t of trees) q.fillRect(t.x * k, t.y * k * h / w, 1.5, 1.5); }
      g.drawImage(map, 0, 0); const k = w / sim.size / SUB, r = Math.max(2, w / 70); for (let f = 0; f < sim.F; f++) if (sim.fN[f]) { g.fillStyle = COLORS[sim.fown[f]]; g.fillRect(sim.fx[f] * k - r, sim.fy[f] * k * h / w - r, r * 2, r * 2); }
      const q = w / sim.size; g.strokeStyle = 'rgba(255,248,220,.95)'; g.lineWidth = Math.max(1, w / 130); g.strokeRect((cam.x - W / 2 / cam.zoom) * q, (cam.y - H / 2 / cam.zoom) / SY * q * h / w, W / cam.zoom * q, H / cam.zoom / SY * q * h / w);
    }
    function setLevel(n) { level = Math.max(0, Math.min(LEVELS.length - 1, n)); downN = Math.min(downN, LEVELS[level].down); downAt %= LEVELS[level].down; size(W, H); }
    boot();
    return { cam, stats, battle, before, after, draw, size, minimap, setLevel, get level() { return level; }, get dpr() { return dpr; }, levels: LEVELS.length, colors: COLORS, SY };
  }
  root.FSView = { create, COLORS };
})(typeof self !== 'undefined' ? self : this);
