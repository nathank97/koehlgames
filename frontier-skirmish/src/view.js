/* Draws the battle. It only reads the numbers in sim.js and never changes them, so what a device shows can never put it out of step.
 * Everything on the field is a stamp from a few sheets of pictures (art.js), sent to the graphics chip in one go. */
(function (root) {
  'use strict';
  const S = root.FSSim, A = root.FSArt, D = root.FSData, SY = A.SY, SZ = A.SZ, SUB = S.SUB, TYPE = S.TYPE;
  const COLORS = ['#c03a2e', '#3566b8', '#e0ab2b', '#2f9a93', '#8a4fb5', '#dc7426', '#e9e3d2', '#3d3f49'], NAMES = ['Red', 'Blue', 'Gold', 'Teal', 'Purple', 'Orange', 'White', 'Black'];
  const EXTRA = ['#ffffff', '#8fe06a', '#ffd34d', '#ff6a4d', '#10140d', '#7fb7ff'], WHITE = 8, GREEN = 9, YELLOW = 10, RED = 11, DARK = 12, SKY = 13;
  const POSE = Object.keys(A.POSES), POSES = POSE.length, P = {}; POSE.forEach((n, i) => { P[n] = i; });
  const FLOATS = 12, MAXDOWN = 4000, rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
  // each step down saves work: sharpness of the picture, how many smoke puffs, how many of the fallen stay
  const LEVELS = [{ dpr: 2, smoke: 700, down: 4000 }, { dpr: 1.5, smoke: 500, down: 3000 }, { dpr: 1.2, smoke: 320, down: 2000 }, { dpr: 1, smoke: 180, down: 1200 }];

  const VS = `#version 300 es
    in vec2 q;in vec2 p;in vec4 r;in vec4 t;in vec2 k;uniform vec4 cam;uniform vec3 tint[14];out vec3 v;out vec4 c;
    void main(){vec2 s=(p+r.xy+q*r.zw-cam.xy)*cam.zw;gl_Position=vec4(s.x,-s.y,0.,1.);v=vec3(mix(t.xy,t.zw,q),k.y);int i=int(floor(k.x+.001));c=vec4(tint[i],fract(k.x+.001)*1.01);}`;
  const FS = `#version 300 es
    precision mediump float;precision mediump sampler2DArray;uniform sampler2DArray pic;in vec3 v;in vec4 c;out vec4 o;void main(){vec4 t=texture(pic,v);float m=max(0.,min(t.r,t.b)-t.g);o=vec4(t.rgb-m*vec3(1.,0.,1.)+m*c.rgb*1.12,t.a)*c.a;}`;
  const GVS = `#version 300 es
    in vec3 p;uniform vec4 cam;uniform float size;out vec2 u;out vec2 w;void main(){vec2 f=vec2(p.x,p.y*${SY}-p.z*${SZ});vec2 s=(f-cam.xy)*cam.zw;gl_Position=vec4(s.x,-s.y,0.,1.);u=p.xy/size;w=vec2(p.x,p.y*${SY});}`;
  const GFS = `#version 300 es
    precision highp float;uniform sampler2D base,det,riv;uniform float time,wet;in vec2 u;in vec2 w;out vec4 o;
    void main(){vec4 b=texture(base,u);vec3 d=texture(det,w/430.).rgb,e=texture(det,w/1510.+.37).rgb;float l=dot(b.rgb,vec3(.35,.5,.15));
    float open=1.-b.a+(d.g-.5)*.9+(e.b-.5)*.7-.04,s=999.,ford=0.;if(wet>.5){vec4 q=texture(riv,u);s=abs((q.r-.50196)*510.)+(e.b-.5)*12.;ford=q.g;open+=smoothstep(92.,56.,s)*.62;}
    float bare=smoothstep(.34,.62,open);vec3 grass=b.rgb*(.62+.76*d.r)*(.62+.76*e.b);vec3 dirt=vec3(.70,.57,.40)*(.42+1.05*l)*(.45+1.1*d.g)*(.7+.6*e.b);vec3 g=mix(grass,dirt,bare*.86);
    if(s<62.){float a=texture(det,w/310.+vec2(time*.012,time*.02)).b,a2=texture(det,w/190.-vec2(time*.017,time*.011)).b,depth=smoothstep(56.,24.,s)*(1.-ford*.72);float r=smoothstep(.55,.72,a+a2*.55-.27);
    vec3 water=mix(vec3(.33,.42,.33),vec3(.13,.27,.32),depth)+vec3(.16,.2,.2)*r*(.35+.65*depth);float k=smoothstep(56.,51.,s)*mix(.62,.93,depth);g=mix(g,water,k);g+=vec3(.2)*smoothstep(4.,0.,abs(s-50.-3.*sin(time*.8+w.x*.02)))*.55;}
    vec2 m=min(u,1.-u);float edge=smoothstep(0.,.03,min(m.x,m.y));o=vec4(g*mix(.35,1.,edge),1.);}`;

  function create(canvas, opt = {}) {
    let gl, prog, gprog, L, G, quad, dyn, still, gmesh, gn, picT, baseT, detT, rivT, lost = false;
    let sim = null, N = 0, hue = [], X0, Y0, phase, side, trees = [], downN = 0, downAt = 0, tufts = 0, stillData, gdata = null, detail = null, map = null;
    let W = 1, H = 1, dpr = 1, level = 0, sheets = [], layerOf = [], lut = {}, rects = [], from = {};
    const cam = { x: 0, y: 0, zoom: 1 }, scale = opt.scale || 2, puff = [], falls = [], shots = [], marks = []; let buf = new Float32Array(FLOATS * 9000);
    const stats = { drawn: 0, smoke: 0, cpu: 0, level: 0 }, me = { bit: 255, picked: new Set(), who: -1, guide: null };   // me: which team is looking, what is selected, and the way a new line will face

    function shader(vs, fs) { const p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(h)); gl.attachShader(p, h); } gl.linkProgram(p); return p; }
    function texture(src, wrap) { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); const w = wrap ? gl.REPEAT : gl.CLAMP_TO_EDGE; gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, w); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, w); return t; }
    function stack() {   // all sheets in one stack, so one drawing call can use any of them
      if (picT) gl.deleteTexture(picT); picT = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D_ARRAY, picT); gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 4, gl.RGBA8, 2048, 2048, sheets.length); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      sheets.forEach((s, i) => gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, 2048, 2048, 1, gl.RGBA, gl.UNSIGNED_BYTE, s.canvas)); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    }

    function boot() {   // also runs again when a phone throws the graphics away in the background
      gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' }); if (!gl) throw new Error('no-webgl'); picT = null;
      prog = shader(VS, FS); gprog = shader(GVS, GFS); L = {}; for (const k of ['q', 'p', 'r', 't', 'k']) L[k] = gl.getAttribLocation(prog, k); for (const k of ['cam', 'tint', 'pic']) L[k] = gl.getUniformLocation(prog, k);
      G = { p: gl.getAttribLocation(gprog, 'p') }; for (const k of ['cam', 'size', 'base', 'det', 'riv', 'time', 'wet']) G[k] = gl.getUniformLocation(gprog, k);
      quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW); dyn = gl.createBuffer(); still = gl.createBuffer(); gmesh = [gl.createBuffer(), gl.createBuffer()];
      if (!detail) detail = A.detail(); detT = texture(detail, true); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); if (sheets.length) stack(); if (sim) field();
    }
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); lost = true; }); canvas.addEventListener('webglcontextrestored', () => { lost = false; boot(); });

    /* A nation's pictures are a lot of work the first time. need() wants them right now. ahead() makes them in small bites, so
     * taps and the connection keep working meanwhile, and answers when they are ready. What was asked for last goes first */
    const work = new Map(), nameOf = n => n < 0 ? '' : D.NATIONS[n].key; let line = [], waits = [], biting = false;
    const bite = (key, till) => { if (from[key]) return true; let w = work.get(key), r; if (!w) work.set(key, w = A.bake(key || null, scale)); do r = w.next(); while (!r.done && performance.now() < till && (r.value !== 'wait' || till === Infinity)); if (r.done) { from[key] = r.value; work.delete(key); } return r.done; };
    function need(nation) { const key = nameOf(nation); bite(key, Infinity); return from[key]; }
    function ahead(nations) {
      const keys = [...new Set(nations.map(nameOf))]; line = [...keys, ...line.filter(k => !keys.includes(k))]; const p = new Promise(ok => waits.push({ keys, ok }));
      const go = () => { const till = performance.now() + 9; while (line.length && performance.now() < till) { if (!bite(line[0], till)) break; line.shift(); } waits = waits.filter(w => { if (w.keys.some(k => !from[k])) return true; w.ok(); return false; }); biting = line.length > 0; if (biting) setTimeout(go, 4); }; if (!biting) { biting = true; setTimeout(go, 0); } return p;
    }
    function pack(nations) {   // stack the sheets this battle uses, and make a list to find any picture quickly
      const use = [-1, ...nations]; sheets = use.map(need); layerOf = []; use.forEach((n, i) => { if (n >= 0) layerOf[n] = i; }); lut = {}; rects = []; stack();
      const put = (s, layer, a, flip) => { const u0 = a.x / s.W, u1 = (a.x + a.w) / s.W, v0 = a.y / s.H, v1 = (a.y + a.h) / s.H; rects.push(flip ? -a.ox - a.lw : a.ox, a.oy, a.lw, a.lh, flip ? u1 : u0, v0, flip ? u0 : u1, v1, layer); return rects.length / 9 - 1; };
      const c = sheets[0]; for (const k in c.at) if (!k.startsWith('arrow')) lut[k] = put(c, 0, c.at[k]); for (let s = 0; s < 8; s++) { const flip = s > 2 && s < 6; lut['arrow/' + s] = put(c, 0, c.at['arrow/' + (flip ? (12 - s) & 7 : s)], flip); }
      lut.men = TYPE.map(T => {   // for every troop type: pose, moment and side -> picture
        const i = layerOf[T.nation]; if (i === undefined) return null; const s = sheets[i], arms = A.KITS[D.NATIONS[T.nation].key][T.look].arms, o = new Int32Array(POSES * 48);
        POSE.forEach((pose, j) => { const real = A.has(arms, pose) ? pose : pose === 'run' ? 'walk' : 'stand', n = A.frames(arms, real); for (let k = 0; k < 6; k++) for (let d = 0; d < 8; d++) { const flip = d > 2 && d < 6; o[(j * 6 + k) * 8 + d] = put(s, i, s.at[T.look + '/' + real + '/' + (k % n) + '/' + (flip ? (12 - d) & 7 : d)], flip); } }); return o;
      }); rects = new Float32Array(rects);
    }
    const pic = (t, pose, k, s) => lut.men[t][(pose * 6 + k) * 8 + s];
    function put(b, n, x, y, r, z, k) { let o = n * FLOATS, q = r * 9; b[o] = x; b[o + 1] = y; b[o + 2] = rects[q] * z; b[o + 3] = rects[q + 1] * z; b[o + 4] = rects[q + 2] * z; b[o + 5] = rects[q + 3] * z; b[o + 6] = rects[q + 4]; b[o + 7] = rects[q + 5]; b[o + 8] = rects[q + 6]; b[o + 9] = rects[q + 7]; b[o + 10] = k; b[o + 11] = rects[q + 8]; }
    function bar(b, n, x, y, w, h, k) { put(b, n, x, y, lut.dot, 1, k); const o = n * FLOATS; b[o + 2] = b[o + 3] = 0; b[o + 4] = w; b[o + 5] = h; }

    const hAt = (x, y) => { const T = sim.TW, i = Math.max(0, Math.min(T - 1, x / 64 | 0)), j = Math.max(0, Math.min(T - 1, y / 64 | 0)), u = x / 64 - i, v = y / 64 - j, p = j * (T + 1) + i, h = sim.hgt; return (h[p] * (1 - u) + h[p + 1] * u) * (1 - v) + (h[p + T + 1] * (1 - u) + h[p + T + 2] * u) * v; };
    function field() {   // put the land on the graphics chip
      const T = sim.TW, n = T + 1, v = new Float32Array(n * n * 3), ix = new Uint16Array(T * T * 6); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) v.set([i * 64, j * 64, sim.hgt[j * n + i]], (j * n + i) * 3);
      let c = 0; for (let j = 0; j < T; j++) for (let i = 0; i < T; i++) { const a = j * n + i; ix.set([a, a + 1, a + n, a + 1, a + n + 1, a + n], c); c += 6; } gn = c;
      gl.bindBuffer(gl.ARRAY_BUFFER, gmesh[0]); gl.bufferData(gl.ARRAY_BUFFER, v, gl.STATIC_DRAW); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gmesh[1]); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ix, gl.STATIC_DRAW);
      for (const t of [baseT, rivT]) if (t) gl.deleteTexture(t); baseT = texture(gdata.image); rivT = texture(gdata.river || new ImageData(2, 2)); gl.bindBuffer(gl.ARRAY_BUFFER, still); gl.bufferData(gl.ARRAY_BUFFER, stillData, gl.DYNAMIC_DRAW);
    }

    function battle(s) {
      sim = s; N = s.N; hue = s.opt.players.map(p => p.color); line = []; pack([...new Set(s.nation)].sort((a, b) => a - b)); for (const w of work.values()) w.return(); work.clear(); X0 = new Int32Array(s.x); Y0 = new Int32Array(s.y); phase = new Float32Array(N); side = new Uint8Array(N); for (let i = 0; i < N; i++) { phase[i] = i % 6; side[i] = (s.dir[i] + 16 >> 5) & 7; }
      let r = s.seed * 31 + 7; const R = () => (r = (r * 16807) % 2147483647) / 2147483647; R(); trees = []; const T = s.TW;
      for (let j = 0; j < T; j++) for (let i = 0; i < T; i++) if (s.wood[j * T + i]) for (let k = 0; k < 2; k++) { const x = (i + R()) * 64, y = (j + R()) * 64, n = (i * 5 + j * 3) % 7 < 2 ? 4 + (R() * 2 | 0) : R() * 4 | 0; trees.push({ x, y, s: y * SY - hAt(x, y) * SZ, r: lut['tree/' + n], z: 0.85 + R() * 0.45 }); }
      stillData = new Float32Array(FLOATS * (2700 + MAXDOWN)); tufts = 0; for (let k = 0; k < 2600; k++) { const x = R() * s.size, y = R() * s.size; if (s.wet && Math.abs(s.side(x * SUB, y * SUB)) < 74) continue; put(stillData, tufts++, x, y * SY - hAt(x, y) * SZ, R() < 0.93 ? lut['tuft/' + (R() * 5 | 0)] : lut['rock/' + (R() * 2 | 0)], 0.8 + R() * 0.7, WHITE + 0.92); }
      for (const c of s.cross) if (c.bridge) put(stillData, tufts++, s.tall ? c.u : c.v, (s.tall ? c.v : c.u) * SY, lut['bridge/' + (s.tall ? 0 : 1)], 1, WHITE + 0.99);
      downN = downAt = 0; puff.length = falls.length = shots.length = marks.length = 0; me.picked.clear(); gdata = A.ground(s); map = null; if (!lost) field();
    }

    /* the battle calls these around every step */
    function before() { X0.set(sim.x); Y0.set(sim.y); }
    const smoke = (x, y, vx, vy, t, z, life) => { const room = LEVELS[level].smoke; if (puff.length >= room) puff.splice(0, puff.length - room + 1); puff.push({ x, y, vx, vy, t, life: life || 7000 + Math.random() * 5000, z, r: lut['smoke/' + (Math.random() * 4 | 0)] }); };
    const unseen = f => !(sim.fsee[f] & me.bit);
    function after() {
      const now = performance.now(), e = sim.ev, E = S.EV;
      for (let i = 0; i < e.length; i += 5) {
        const w = e[i], x = e[i + 1] / SUB, y = e[i + 2] / SUB, own = e[i + 3], v = e[i + 4]; if (w !== E.SHOT && w !== E.DEATH && w !== E.CANNON && w !== E.ARROW && w !== E.HIT) continue; const s = y * SY - hAt(x, y) * SZ;
        if (w === E.DEATH) { falls.push({ x, y, s, kind: v >> 8, side: ((v & 255) + 16 >> 5) & 7, own, t: now }); continue; } if (document.hidden) continue;
        const a = (v & 255) / 128 * Math.PI, c = Math.cos(a), n = Math.sin(a), far = v >> 8;
        if (w === E.SHOT) smoke(x + c * 29, s + n * 29 * SY - 22, c * 20 + 5, n * 9 - 2, now + Math.random() * 100, 32 + Math.random() * 20);
        else if (w === E.ARROW) { const ex = x + c * far, ey = y + n * far; if (shots.length < 400) shots.push({ x, s: s - 22, ex, es: ey * SY - hAt(ex, ey) * SZ - 12, t: now + Math.random() * 90, d: 260 + far * 1.5, up: far * 0.16, r: lut['arrow/' + (((v & 255) + 16 >> 5) & 7)] }); }
        else if (w === E.CANNON) { const mx = x + c * 26, my = s + n * 26 * SY - 9; for (let k = 0; k < 6; k++) smoke(mx + c * k * 7, my + n * k * 5, c * (34 + k * 9) + Math.random() * 12 - 6, n * (17 + k * 5) - 5, now + k * 14, 46 + Math.random() * 30, 9000 + Math.random() * 5000); if (far > 185) { const ex = x + c * far, ey = y + n * far; shots.push({ x: mx, s: my, ex, es: ey * SY - hAt(ex, ey) * SZ - 4, t: now, d: 120 + far * 0.55, up: far * 0.05, r: lut.ball }); } }
        else for (let k = 0; k < 4; k++) puff.push({ x: x + c * k * 26, y: s + n * k * 26 * SY - 3, vx: c * 14, vy: -8, t: now + 330 + k * 70, life: 1500, z: 24 + Math.random() * 16, r: lut.dust });
      }
      for (let i = 0; i < N; i++) { const dx = sim.x[i] - X0[i], dy = sim.y[i] - Y0[i], d = Math.abs(dx) + Math.abs(dy); if (d > 100 * SUB) { X0[i] = sim.x[i]; Y0[i] = sim.y[i]; } }
    }
    function lay(f) {   // the fallen stay where they fell
      const most = LEVELS[level].down, n = tufts + downAt; put(stillData, n, f.x, f.s, pic(f.kind, P.dead, (f.x | 0) % 2, f.side), 1, hue[f.own] + 0.93); if (gl && !lost) { gl.bindBuffer(gl.ARRAY_BUFFER, still); gl.bufferSubData(gl.ARRAY_BUFFER, n * FLOATS * 4, stillData.subarray(n * FLOATS, (n + 1) * FLOATS)); }
      downAt = (downAt + 1) % most; downN = Math.min(most, Math.max(downN, downAt || most));
    }
    function mark(x, y, kind) { marks.push({ x, y, s: y * SY - hAt(x, y) * SZ, t: performance.now(), kind }); if (marks.length > 12) marks.shift(); }   // shows an order the moment it is given

    function size(w, h) { W = w; H = h; dpr = Math.min(root.devicePixelRatio || 1, LEVELS[level].dpr, Math.sqrt(5.5e6 / (w * h)));   // huge screens do not need every last dot
      const a = Math.round(w * dpr), b = Math.round(h * dpr); if (canvas.width !== a || canvas.height !== b) { canvas.width = a; canvas.height = b; } }
    function clampCam() { const s = sim ? sim.size : 1, hw = W / 2 / cam.zoom, hh = H / 2 / cam.zoom; cam.x = hw * 2 > s ? s / 2 : Math.max(hw - 60, Math.min(s - hw + 60, cam.x)); cam.y = hh * 2 > s * SY ? s * SY / 2 : Math.max(hh - 90, Math.min(s * SY - hh + 90, cam.y)); }
    /* from the screen to the field and back, in pixels. Hills bend the picture, so look twice */
    function toField(x, y) { const fx = cam.x + (x - W / 2) / cam.zoom, s = cam.y + (y - H / 2) / cam.zoom; let fy = s / SY; for (let k = 0; k < 6; k++) fy = (s + hAt(fx, fy) * SZ) / SY; return [Math.max(0, Math.min(sim.size - 1, Math.round(fx))), Math.max(0, Math.min(sim.size - 1, Math.round(fy)))]; }
    function toScreen(x, y) { return [(x - cam.x) * cam.zoom + W / 2, (y * SY - hAt(x, y) * SZ - cam.y) * cam.zoom + H / 2]; }
    function bind(b) { gl.bindBuffer(gl.ARRAY_BUFFER, b); const f = (l, n, o) => { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, FLOATS * 4, o * 4); gl.vertexAttribDivisor(l, 1); }; f(L.p, 2, 0); f(L.r, 4, 2); f(L.t, 4, 6); f(L.k, 2, 10); }

    let last = 0; const MAX = 8192, keyS = new Float32Array(MAX), keyI = new Int32Array(MAX), order = new Int32Array(MAX), count = new Int32Array(4098), crowd = new Int32Array(4096), rec = { x: new Float32Array(MAX), r: new Int32Array(MAX), z: new Float32Array(MAX), k: new Float32Array(MAX) };
    function draw(alpha) {
      if (!sim || lost || !gl) return; const t0 = performance.now(), now = t0, dt = Math.min(100, now - (last || now)); last = now; clampCam();
      const z = cam.zoom, hw = W / 2 / z, hh = H / 2 / z, x0 = cam.x - hw - 70, x1 = cam.x + hw + 70, y0 = cam.y - hh - 20, y1 = cam.y + hh + 110, ACT = S.ACT, x = sim.x, y = sim.y, act = sim.act, hp = sim.hp, room = FLOATS * (N * 3 + trees.length + sim.F * 12 + 3200);
      if (buf.length < room) buf = new Float32Array(room);
      const TW = sim.TW, stamp = crowd[4095] = (crowd[4095] + 1) & 0x3fffffff; let n = 0, m = 0, men = 0; const shade = lut.shadow, add = (px, s, r, zz, k) => { if (n >= MAX - 2) return; rec.x[n] = px; keyS[n] = s; rec.r[n] = r; rec.z[n] = zz; rec.k[n] = k; n++; };
      for (const f of me.picked) if (sim.fN[f] > 0 && sim.ford[f] === S.MOVE) { const dx = sim.fdx[f] / SUB, dy = sim.fdy[f] / SUB; put(buf, m++, dx, dy * SY - hAt(dx, dy) * SZ, lut.ping, 46, GREEN + 0.55); }
      for (let i = 0; i < N; i++) {
        if (hp[i] <= 0) continue; const f = sim.frm[i], ty = sim.typ[i], T = TYPE[ty], ax = X0[i], ay = Y0[i], px = (ax + (x[i] - ax) * alpha) / SUB, wy = (ay + (y[i] - ay) * alpha) / SUB, a = act[i], horse = T.cls === 'horse', guns = T.cls === 'guns';
        if (a === ACT.WALK || a === ACT.RUN) phase[i] = (phase[i] + dt * (horse ? (a === ACT.RUN ? 0.0118 : 0.0085) : guns ? 0.0062 : a === ACT.RUN ? 0.0112 : 0.0076)) % 6; if (px < x0 || px > x1) continue;
        const s = wy * SY - hAt(px, wy) * SZ; if (s < y0 || s > y1 || unseen(f) && sim.woodAt(x[i], y[i])) continue;   // enemies nobody has spotted stay hidden in the woods
        { const c = (wy / 64 | 0) * TW + (px / 64 | 0); if (sim.wood[c]) crowd[c] = stamp; }
        const d = sim.dir[i], off = ((d - side[i] * 32 + 128) & 255) - 128; if (off > 21 || off < -21) side[i] = (d + 16 >> 5) & 7;
        let p = P.stand, k = 0; if (a === ACT.WALK) { p = P.walk; k = phase[i] | 0; } else if (a === ACT.RUN) { p = P.run; k = phase[i] | 0; } else if (a === ACT.AIM) p = P.aim; else if (a === ACT.FIRE) p = P.fire; else if (a === ACT.LOAD) { p = P.load; const q = T.shot === 2 ? 7 - Math.min(7, sim.rel[i] * 8 / T.reload | 0) : (sim.rel[i] >> 2) & 7; k = q < 3 ? q : q < 5 ? 2 : q < 7 ? 1 : 0; } else if (a === ACT.FIGHT) { p = P.fight; k = (now / 200 + i * 0.7) % 3 < 1 ? 1 : 0; }
        if (p === P.stand && T.role > 1) k = (now / (T.role === 3 ? 150 : 170) + i) % 6 | 0;
        const picked = me.picked.has(f); if (picked) put(buf, m++, px, s + 0.5, lut.ring, guns ? 2.6 : horse ? 1.7 : 1, GREEN + 0.95); put(buf, m++, px, s, shade, guns ? 2.4 : horse ? 1.7 : 1, WHITE + 0.9); add(px, s, pic(ty, p, k, side[i]), 1, hue[sim.own[i]] + 0.99); men++;
      }
      for (const t of trees) if (t.x > x0 && t.x < x1 && t.s > y0 && t.s < y1) { const c = (t.y / 64 | 0) * TW + (t.x / 64 | 0), thin = crowd[c] === stamp || crowd[c - TW] === stamp || crowd[c - TW - 1] === stamp || crowd[c - TW + 1] === stamp; put(buf, m++, t.x, t.s, shade, 2.4 * t.z, WHITE + 0.9); add(t.x, t.s, t.r, t.z, WHITE + (thin ? 0.4 : 0.99)); }   // see through the trees where there are men to see
      for (let i = falls.length - 1; i >= 0; i--) { const f = falls[i]; if (now - f.t > 330) { lay(f); falls.splice(i, 1); } else if (f.x > x0 && f.x < x1) add(f.x, f.s, pic(f.kind, P.fall, 0, f.side), 1, hue[f.own] + 0.99); }
      count.fill(0); const ks = 4095 / (y1 - y0 + 1); for (let i = 0; i < n; i++) { const c = Math.max(0, Math.min(4095, (keyS[i] - y0) * ks | 0)); keyI[i] = c; count[c + 1]++; } for (let c = 0; c < 4096; c++) count[c + 1] += count[c]; for (let i = 0; i < n; i++) order[count[keyI[i]]++] = i;   // farthest first, so nearer men cover them
      for (let j = 0; j < n; j++) { const i = order[j]; put(buf, m++, rec.x[i], keyS[i], rec.r[i], rec.z[i], rec.k[i]); }
      for (let i = shots.length - 1; i >= 0; i--) { const q = shots[i], u = (now - q.t) / q.d; if (u < 0) continue; if (u >= 1) { shots.splice(i, 1); continue; } put(buf, m++, q.x + (q.ex - q.x) * u, q.s + (q.es - q.s) * u - q.up * 4 * u * (1 - u), q.r, 1, WHITE + 0.99); }
      let seen = 0; for (let i = puff.length - 1; i >= 0; i--) {
        const p = puff[i], a = now - p.t; if (a < 0) continue; if (a > p.life) { puff.splice(i, 1); continue; } const u = a / p.life, sl = 1 - Math.exp(-a / 700), px = p.x + p.vx * sl + a * 0.004, py = p.y + p.vy * sl - a * 0.0012; if (px < x0 || px > x1 || py < y0 || py > y1 || m > room / FLOATS - 700) continue; seen++;
        const dust = p.r === lut.dust, zz = p.z * (0.35 + 1.5 * Math.pow(u, 0.42)), fade = a < 110 ? 0.75 : 0.62 * Math.pow(1 - u, 1.35); put(buf, m++, px, py, p.r, zz, WHITE + fade * 0.98); if (a < 85 && !dust) put(buf, m++, p.x - p.vx * 0.35, p.y + 1, lut.flash, p.z > 45 ? 1.8 : 0.9, WHITE + 0.98);
      }
      /* over everything: how many are left (bar) and how steady they are (its color), then the marks of orders just given */
      const u = Math.max(0.8, 1 / z); for (let f = 0; f < sim.F; f++) {
        if (!sim.fN[f] || unseen(f) || sim.fst[f] === 0) continue; const mine = sim.fown[f] === me.who, on = me.picked.has(f); if (!on && !(mine || me.who < 0) && sim.fst[f] !== 2) continue; const bx = sim.fx[f] / SUB, by = sim.fy[f] / SUB; if (bx < x0 || bx > x1) continue; const s = by * SY - hAt(bx, by) * SZ - (TYPE[sim.ftyp[f]].cls === 'foot' ? 66 : 62); if (s < y0 - 60 || s > y1) continue;
        const w = 34 * u, h = 3.6 * u, full = Math.min(1, sim.fN[f] / sim.fn0[f]), v = sim.fmor[f], c = sim.fst[f] === 2 ? WHITE : v > 640 ? GREEN : v > 380 ? YELLOW : RED, dim = on ? 0.98 : 0.72; if (sim.fst[f] === 2 && now % 700 < 260) continue;
        bar(buf, m++, bx - w / 2 - u, s - u, w + 2 * u, h + 2 * u, DARK + dim * 0.8); bar(buf, m++, bx - w / 2, s, w * full, h, c + dim);
      }
      if (me.guide) { const [gx, gy, ga] = me.guide; for (let k = 0; k < 7; k++) { const x = gx + Math.cos(ga) * k * 24, y = gy + Math.sin(ga) * k * 24; put(buf, m++, x, y * SY - hAt(x, y) * SZ, lut.ping, (k ? 15 - k : 40) * u, GREEN + 0.95); } }
      for (let i = marks.length - 1; i >= 0; i--) { const q = marks[i], a = (now - q.t) / 650; if (a > 1) { marks.splice(i, 1); continue; } const c = q.kind === 'attack' ? RED : q.kind === 'look' ? SKY : GREEN; for (const b of [a, a - 0.25]) if (b > 0) put(buf, m++, q.x, q.s, lut.ping, (92 - 66 * b) * u, c + (1 - b) * 0.95); }

      gl.viewport(0, 0, canvas.width, canvas.height); gl.clearColor(0.07, 0.1, 0.07, 1); gl.clear(gl.COLOR_BUFFER_BIT); const cw = 2 * z / W, ch = 2 * z / H;
      gl.disable(gl.BLEND); gl.useProgram(gprog); gl.uniform4f(G.cam, cam.x, cam.y, cw, ch); gl.uniform1f(G.size, sim.size); gl.uniform1f(G.time, now / 1000 % 3600); gl.uniform1f(G.wet, sim.wet); [[baseT, 0, G.base], [detT, 1, G.det], [rivT, 2, G.riv]].forEach(([t, i, l]) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(l, i); });
      for (const k of ['q', 'p', 'r', 't', 'k']) if (L[k] !== G.p) gl.disableVertexAttribArray(L[k]); gl.bindBuffer(gl.ARRAY_BUFFER, gmesh[0]); gl.enableVertexAttribArray(G.p); gl.vertexAttribPointer(G.p, 3, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(G.p, 0); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gmesh[1]); gl.drawElements(gl.TRIANGLES, gn, gl.UNSIGNED_SHORT, 0);
      gl.enable(gl.BLEND); gl.useProgram(prog); gl.uniform4f(L.cam, cam.x, cam.y, cw, ch); gl.uniform3fv(L.tint, tints); gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D_ARRAY, picT); gl.uniform1i(L.pic, 3); gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.enableVertexAttribArray(L.q); gl.vertexAttribPointer(L.q, 2, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(L.q, 0);
      bind(still); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, tufts + downN); gl.bindBuffer(gl.ARRAY_BUFFER, dyn); gl.bufferData(gl.ARRAY_BUFFER, buf.subarray(0, m * FLOATS), gl.STREAM_DRAW); bind(dyn); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, m);
      stats.drawn = men; stats.smoke = seen; stats.level = level; stats.cpu += (performance.now() - t0 - stats.cpu) * 0.05;
    }
    const tints = new Float32Array(42); [...COLORS, ...EXTRA].forEach((c, i) => tints.set(rgb(c), i * 3));

    function minimap(cv) {   // small map: land once, then a dot for every formation in sight
      const g = cv.getContext('2d'), w = cv.width, h = cv.height, k = w / sim.size; if (!map) {
        map = document.createElement('canvas'); map.width = w; map.height = h; const im = document.createElement('canvas'); im.width = im.height = gdata.canvas.width; const c = im.getContext('2d'), d = new ImageData(new Uint8ClampedArray(gdata.image.data), im.width, im.height); for (let i = 3; i < d.data.length; i += 4) d.data[i] = 255; c.putImageData(d, 0, 0);
        const q = map.getContext('2d'); q.drawImage(im, 0, 0, w, h); q.fillStyle = 'rgba(30,48,26,.8)'; for (const t of trees) q.fillRect(t.x * k, t.y * k, 1.5, 1.5);
        if (sim.wet) { q.strokeStyle = '#3f6f80'; q.lineWidth = 116 * k; q.beginPath(); for (let v = 0; v <= sim.size / 32; v++) { const u = sim.riv[v] * k, t = v * 32 * k; if (sim.tall) q.lineTo(u, t); else q.lineTo(t, u); } q.stroke(); for (const c of sim.cross) { q.fillStyle = c.bridge ? '#b58d5c' : '#a8a27c'; const a = 150 * k, b = c.half * 2 * k; if (sim.tall) q.fillRect(c.u * k - a / 2, c.v * k - b / 2, a, b); else q.fillRect(c.v * k - b / 2, c.u * k - a / 2, b, a); } }
      }
      g.drawImage(map, 0, 0); const r = Math.max(2, w / 66); for (let f = 0; f < sim.F; f++) if (sim.fN[f] && !unseen(f)) { const a = sim.fx[f] / SUB * k, b = sim.fy[f] / SUB * k; if (me.picked.has(f)) { g.fillStyle = '#fff'; g.fillRect(a - r - 1.5, b - r - 1.5, r * 2 + 3, r * 2 + 3); } g.fillStyle = COLORS[sim.opt.players[sim.fown[f]].color]; g.fillRect(a - r, b - r, r * 2, r * 2); }
      g.strokeStyle = 'rgba(255,248,220,.95)'; g.lineWidth = Math.max(1, w / 130); g.strokeRect((cam.x - W / 2 / cam.zoom) * k, (cam.y - H / 2 / cam.zoom) / SY * k, W / cam.zoom * k, H / cam.zoom / SY * k);
    }
    function setLevel(n) { level = Math.max(0, Math.min(LEVELS.length - 1, n)); downN = Math.min(downN, LEVELS[level].down); downAt %= LEVELS[level].down; size(W, H); }
    function portrait(t, color, px) {   // a soldier for the menus, on a small canvas of his own
      const T = TYPE[t], s = need(T.nation), a = s.at[T.look + '/stand/0/1'], c = document.createElement('canvas'), z = px / 46; c.width = Math.ceil(a.lw * z); c.height = Math.ceil(a.lh * z); const g = c.getContext('2d'); g.drawImage(s.canvas, a.x, a.y, a.w, a.h, 0, 0, c.width, c.height);
      const im = g.getImageData(0, 0, c.width, c.height), d = im.data, q = rgb(COLORS[color]); for (let i = 0; i < d.length; i += 4) { const m = Math.max(0, Math.min(d[i], d[i + 2]) - d[i + 1]); d[i] += -m + m * q[0] * 1.12; d[i + 1] += m * q[1] * 1.12; d[i + 2] += -m + m * q[2] * 1.12; } g.putImageData(im, 0, 0); return c;
    }
    boot();
    return { cam, stats, me, battle, before, after, draw, size, minimap, setLevel, mark, toField, toScreen, need, ahead, portrait, get level() { return level; }, get dpr() { return dpr; }, levels: LEVELS.length, SY };
  }
  root.FSView = { create, COLORS, NAMES };
})(typeof self !== 'undefined' ? self : this);
