/* Draws the battle. It only reads the numbers in sim.js and never changes them, so what a device shows can never put it out of step.
 * Everything on the field is a stamp from a few sheets of pictures (art.js), sent to the graphics chip in one go. */
(function (root) {
  'use strict';
  const S = root.FSSim, A = root.FSArt, D = root.FSData, SY = A.SY, SZ = A.SZ, SUB = S.SUB, TYPE = S.TYPE;
  const COLORS = ['#c03a2e', '#3566b8', '#e0ab2b', '#2f9a93', '#8a4fb5', '#dc7426', '#e9e3d2', '#3d3f49'], NAMES = ['Red', 'Blue', 'Gold', 'Teal', 'Purple', 'Orange', 'White', 'Black'];
  const EXTRA = ['#ffffff', '#8fe06a', '#ffd34d', '#ff6a4d', '#10140d', '#7fb7ff'], WHITE = 8, GREEN = 9, YELLOW = 10, RED = 11, DARK = 12, SKY = 13;
  const POSE = Object.keys(A.POSES), POSES = POSE.length, P = {}; POSE.forEach((n, i) => { P[n] = i; });
  const FLOATS = 12, MAXDOWN = 9000, rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
  // each step down saves work: sharpness of the picture, how many smoke puffs, how many marks of the fallen stay (a body and the shadow under it are two), how many dropped muskets fly about
  const LEVELS = [{ dpr: 2, smoke: 700, down: 9000, bits: 160 }, { dpr: 1.5, smoke: 500, down: 7000, bits: 100 }, { dpr: 1.2, smoke: 320, down: 4500, bits: 50 }, { dpr: 1, smoke: 180, down: 2500, bits: 20 }];

  const VS = `#version 300 es
    in vec2 q;in vec2 p;in vec4 r;in vec4 t;in vec2 k;uniform vec4 cam;uniform vec3 tint[14];out vec3 v;out vec4 c;
    void main(){vec2 s=(p+r.xy+q*r.zw-cam.xy)*cam.zw;gl_Position=vec4(s.x,-s.y,0.,1.);v=vec3(mix(t.xy,t.zw,q),k.y);int i=int(floor(k.x+.001));c=vec4(tint[i],fract(k.x+.001)*1.01);}`;
  const FS = `#version 300 es
    precision mediump float;precision mediump sampler2DArray;uniform sampler2DArray pic;in vec3 v;in vec4 c;out vec4 o;void main(){vec4 t=texture(pic,v);float m=max(0.,min(t.r,t.b)-t.g);o=vec4(t.rgb-m*vec3(1.,0.,1.)+m*c.rgb*1.12,t.a)*c.a;}`;
  const GVS = `#version 300 es
    in vec3 p;uniform vec4 cam;uniform float size;out vec2 u;out vec2 w;void main(){vec2 f=vec2(p.x,p.y*${SY}-p.z*${SZ});vec2 s=(f-cam.xy)*cam.zw;gl_Position=vec4(s.x,-s.y,0.,1.);u=p.xy/size;w=vec2(p.x,p.y*${SY});}`;
  const GFS = `#version 300 es
    precision highp float;uniform sampler2D base,det,riv;uniform float time,wet;in vec2 u;in vec2 w;out vec4 o;
    float crag(vec2 p){return (1.-abs(texture(det,p/560.).b-.5)*5.)*.62+(1.-abs(texture(det,p/210.+.3).b-.5)*5.)*.3+texture(det,p/300.).g*.3;}
    void main(){vec4 b=texture(base,u);vec3 d=texture(det,w/430.).rgb,e=texture(det,w/1510.+.37).rgb;float l=dot(b.rgb,vec3(.35,.5,.15));
    float open=1.-b.a+(d.g-.5)*.9+(e.b-.5)*.7-.04,s=999.,ford=0.,sea=-999.;vec4 q=texture(riv,u);if(wet>1.5){sea=(q.r-.50196)*510.+(.5-e.b)*16.;s=56.-sea;open+=smoothstep(-130.,-60.,sea)*.9;}else if(wet>.5){s=abs((q.r-.50196)*510.)+(e.b-.5)*12.;ford=q.g;open+=smoothstep(92.,56.,s)*.62;}
    float bare=smoothstep(.34,.62,open);vec3 grass=b.rgb*(.62+.76*d.r)*(.62+.76*e.b);vec3 dirt=vec3(.70,.57,.40)*(.42+1.05*l)*(.45+1.1*d.g)*(.7+.6*e.b);dirt=mix(dirt,vec3(.80,.70,.50)*(.55+.62*d.g)*(.75+.5*e.b),smoothstep(-120.,-50.,sea));vec3 g=mix(grass,dirt,bare*mix(.86,1.,smoothstep(-110.,-50.,sea)));
    if(q.b>.01){vec2 k=vec2(2.6,2.1);float c=clamp(1.+(crag(w+k)-crag(w-k))*2.1,.5,1.55);g=mix(g,b.rgb*c*(.66+.68*d.g),smoothstep(.2,.6,q.b+(d.g-.5)*.9+(e.b-.5)*.8));}
    if(s<62.){float a=texture(det,w/310.+vec2(time*.012,time*.02)).b,a2=texture(det,w/190.-vec2(time*.017,time*.011)).b,depth=wet>1.5?smoothstep(0.,210.,sea):smoothstep(56.,24.,s)*(1.-ford*.72);float r=smoothstep(.55,.72,a+a2*.55-.27);vec3 west=wet>1.5?vec3(.07,.21,.31):vec3(.13,.27,.32);
    vec3 water=mix(wet>1.5?vec3(.34,.52,.47):vec3(.33,.42,.33),west,depth)+vec3(.16,.2,.2)*r*(wet>1.5?.2:.35+.65*depth);float k=smoothstep(56.,51.,s)*mix(.62,.93,depth);g=mix(g,water,k);g+=vec3(.2)*smoothstep(4.,0.,abs(s-50.-3.*sin(time*.8+w.x*.02)))*.55;if(wet>1.5){float f=fract(time*.07+e.b*.9);g+=vec3(.2)*smoothstep(7.,0.,abs(sea-70.*(1.-f)+4.))*f*(1.-f)*3.;}}
    vec2 m=min(u,1.-u);float edge=smoothstep(0.,.03,min(m.x,m.y));o=vec4(g*mix(.35,1.,edge),1.);}`;

  const FFS = `#version 300 es
    precision mediump float;uniform sampler2D base;in vec2 u;in vec2 w;out vec4 o;void main(){float a=1.-smoothstep(.25,.75,texture(base,u).r);o=vec4(vec3(.055,.075,.05)*a,a);}`;   // unexplored land

  function create(canvas, opt = {}) {
    let gl, prog, gprog, fprog, Q, fogT = null, fogAt = -1, L, G, quad, dyn, still, gmesh, gn, picT, baseT, detT, rivT, lost = false;
    let sim = null, N = 0, hue = [], X0, Y0, phase, side, trees = [], downN = 0, downAt = 0, freshA = 0, freshN = 0, tufts = 0, stillData, gdata = null, detail = null, map = null;
    let W = 1, H = 1, dpr = 1, level = 0, sheets = [], layerOf = [], lut = {}, rects = [], from = {};
    const cam = { x: 0, y: 0, zoom: 1 }, scale = opt.scale || 2, puff = [], falls = [], bits = [], shots = [], marks = []; let buf = new Float32Array(FLOATS * 9000);
    const stats = { drawn: 0, smoke: 0, cpu: 0, level: 0 }, me = { bit: 255, picked: new Set(), folk: new Set(), plot: -1, plan: null, rally: null, who: -1, guide: null };   // me: which team is looking, what is selected, and the way a new line will face

    function shader(vs, fs) { const p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(h)); gl.attachShader(p, h); } gl.linkProgram(p); return p; }
    function texture(src, wrap) { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); const w = wrap ? gl.REPEAT : gl.CLAMP_TO_EDGE; gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, w); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, w); return t; }
    function stack() {   // all sheets in one stack, so one drawing call can use any of them
      if (picT) gl.deleteTexture(picT); picT = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D_ARRAY, picT); gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 4, gl.RGBA8, 2048, 2048, sheets.length); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      sheets.forEach((s, i) => gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, 2048, 2048, 1, gl.RGBA, gl.UNSIGNED_BYTE, s.canvas)); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    }

    function boot() {   // also runs again when a phone throws the graphics away in the background
      gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' }); if (!gl) throw new Error('no-webgl'); picT = null;
      prog = shader(VS, FS); gprog = shader(GVS, GFS); fprog = shader(GVS, FFS); Q = { p: gl.getAttribLocation(fprog, 'p') }; for (const k of ['cam', 'size', 'base']) Q[k] = gl.getUniformLocation(fprog, k); fogT = null; fogAt = -1; L = {}; for (const k of ['q', 'p', 'r', 't', 'k']) L[k] = gl.getAttribLocation(prog, k); for (const k of ['cam', 'tint', 'pic']) L[k] = gl.getUniformLocation(prog, k);
      G = { p: gl.getAttribLocation(gprog, 'p') }; for (const k of ['cam', 'size', 'base', 'det', 'riv', 'time', 'wet']) G[k] = gl.getUniformLocation(gprog, k);
      quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW); dyn = gl.createBuffer(); still = gl.createBuffer(); gmesh = [gl.createBuffer(), gl.createBuffer()];
      if (!detail) detail = A.detail(); detT = texture(detail, true); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); if (sheets.length) stack(); if (sim) field();
    }
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); lost = true; }); canvas.addEventListener('webglcontextrestored', () => { lost = false; boot(); });

    /* A nation's pictures are a lot of work the first time. need() wants them right now. ahead() makes them in small bites, so
     * taps and the connection keep working meanwhile, and answers when they are ready. What was asked for last goes first */
    const work = new Map(), nameOf = n => n < 0 ? '' : n >= 1000 ? '+' + D.NATIONS.filter((q, i) => n - 1000 >> i & 1).map(q => q.key).join(',') : n >= 100 ? '@' + D.NATIONS.filter((q, i) => n - 100 >> i & 1).map(q => q.key).join(',') : D.NATIONS[n].key;   // 100 and up: the buildings of several nations, one bit each. 1000 and up: the soldiers that are only in Build-up, of two nations
    const townOf = list => 100 + [...new Set(list)].reduce((m, n) => m | 1 << n, 0), moreOf = list => { const l = [...new Set(list)].sort((a, b) => a - b), out = []; for (let i = 0; i < l.length; i += 2) out.push(1000 + (1 << l[i]) + (i + 1 < l.length ? 1 << l[i + 1] : 0)); return out; };
    const forTown = list => [townOf(list), ...moreOf(list)];   // everything a Build-up match needs besides the nations themselves. Only the first is needed to begin: see pack()
    let line = [], waits = [], biting = false, extra = {};
    const bite = (key, till) => { if (from[key]) return true; let w = work.get(key), r; if (!w) work.set(key, w = A.bake(key || null, key[0] === '@' ? 1.4 : key[0] === '+' ? 1.65 : scale)); do r = w.next(); while (!r.done && performance.now() < till && (r.value !== 'wait' || till === Infinity)); if (r.done) { from[key] = r.value; work.delete(key); } return r.done; };
    function need(nation) { const key = nameOf(nation); bite(key, Infinity); return from[key]; }
    let gentle = false;   // during a battle only small bites, so it runs on smoothly
    function ahead(nations) {
      const keys = [...new Set(nations.map(nameOf))]; line = [...keys, ...line.filter(k => !keys.includes(k))]; const p = new Promise(ok => waits.push({ keys, ok }));
      const go = () => { const till = performance.now() + (gentle ? 4 : 9); while (line.length && performance.now() < till) { if (!bite(line[0], till)) break; line.shift(); } waits = waits.filter(w => { if (w.keys.some(k => !from[k])) return true; w.ok(); return false; }); biting = line.length > 0; if (biting) setTimeout(go, gentle ? 12 : 4); }; if (!biting) { biting = true; setTimeout(go, 0); } return p;
    }
    function pack(nations, town) {   // stack the sheets this battle uses, and make a list to find any picture quickly
      const more = town ? moreOf(nations) : [], ready = more.filter(m => from[nameOf(m)]), use = town ? [-1, ...nations, townOf(nations), ...ready] : [-1, ...nations], keep = [...use, ...more].map(nameOf); for (const key in from) if ((key[0] === '+' || key[0] === '@') && !keep.includes(key)) delete from[key];   // other matches' buildings only take up memory
      sheets = use.map(need); layerOf = []; use.forEach((n, i) => { if (n >= 0) layerOf[n] = i; }); const moreAt = n => layerOf[ready.find(m => m - 1000 >> n & 1)]; extra = {}; if (town) for (const n of nations) extra[n] = sheets[moreAt(n)]; lut = {}; rects = []; stack();
      const put = (s, layer, a, flip) => { const u0 = a.x / s.W, u1 = (a.x + a.w) / s.W, v0 = a.y / s.H, v1 = (a.y + a.h) / s.H; rects.push(flip ? -a.ox - a.lw : a.ox, a.oy, a.lw, a.lh, flip ? u1 : u0, v0, flip ? u0 : u1, v1, layer); return rects.length / 9 - 1; };
      const c = sheets[0]; for (const k in c.at) if (!k.startsWith('arrow')) lut[k] = put(c, 0, c.at[k]); for (let s = 0; s < 8; s++) { const flip = s > 2 && s < 6; lut['arrow/' + s] = put(c, 0, c.at['arrow/' + (flip ? (12 - s) & 7 : s)], flip); }
      if (town) { const i = nations.length + 1, c = sheets[i]; for (const k in c.at) lut[k] = put(c, i, c.at[k]); }
      lut.men = TYPE.map(T => {   // for every troop type: pose, moment and side -> picture
        if (T.more && (!town || layerOf[T.nation] === undefined)) return null; if (T.more && moreAt(T.nation) === undefined) T = alike(T); const i = T.more ? moreAt(T.nation) : layerOf[T.nation]; if (i === undefined) return null; const key = D.NATIONS[T.nation].key, s = sheets[i], arms = A.kit(key, T.look).arms, look = (T.more ? key + '.' : '') + T.look, o = new Int32Array(POSES * 48);
        POSE.forEach((pose, j) => { const real = A.has(arms, pose) ? pose : pose === 'run' ? 'walk' : 'stand', n = A.frames(arms, real); for (let k = 0; k < 6; k++) for (let d = 0; d < 8; d++) { const flip = d > 2 && d < 6; o[(j * 6 + k) * 8 + d] = put(s, i, s.at[look + '/' + real + '/' + (k % n) + '/' + (flip ? (12 - d) & 7 : d)], flip); } }); return o;
      }); rects = new Float32Array(rects);
      if (ready.length < more.length) { const s = sim; gentle = true; ahead(more).then(() => { gentle = false; if (sim === s) pack(nations, town); }); } else gentle = false;   // the kinds that come later in the match are still being drawn: until then they look like their countrymen. All numbers in lut stay the same
    }
    const alike = T => { const l = D.NATIONS[T.nation].kinds.map(k => TYPE[k]).filter(q => !q.more); return l.find(q => q.cls === T.cls && q.shot === T.shot) || l.find(q => q.cls === T.cls) || l[0]; };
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
      sim = s; N = s.N; hue = s.opt.players.map(p => p.color); line = []; pack([...new Set(s.nation)].sort((a, b) => a - b), !!s.town); fogAt = -1; me.folk.clear(); me.plot = -1; me.plan = me.rally = null; for (const w of work.values()) w.return(); work.clear(); X0 = new Int32Array(s.x); Y0 = new Int32Array(s.y); phase = new Float32Array(N); side = new Uint8Array(N); for (let i = 0; i < N; i++) { phase[i] = i % 6; side[i] = (s.dir[i] + 16 >> 5) & 7; }
      let r = s.seed * 31 + 7; const R = () => (r = (r * 16807) % 2147483647) / 2147483647; R(); trees = []; const T = s.TW;
      for (let j = 0; j < T; j++) for (let i = 0; i < T; i++) if (s.wood[j * T + i]) for (let k = 0; k < 2; k++) { const x = (i + R()) * 64, y = (j + R()) * 64, n = (i * 5 + j * 3) % 7 < 2 ? 4 + (R() * 2 | 0) : R() * 4 | 0; trees.push({ x, y, s: y * SY - hAt(x, y) * SZ, r: lut['tree/' + n], z: 0.85 + R() * 0.45 }); }
      const grass = Math.min(9000, Math.round(s.size * s.size / 4600)); stillData = new Float32Array(FLOATS * (grass + 100 + MAXDOWN)); tufts = 0; for (let k = 0; k < grass; k++) { const x = R() * s.size, y = R() * s.size; if (s.wet && Math.abs(s.side(x * SUB, y * SUB)) < 74 || s.coast && s.deep(x * SUB, y * SUB) > -70) continue; const bare = s.peaks.some(q => (x - q[0]) * (x - q[0]) + (y - q[1]) * (y - q[1]) < q[2] * q[2] * 1.2); if (bare && k % 2) continue; put(stillData, tufts++, x, y * SY - hAt(x, y) * SZ, !bare && R() < 0.93 ? lut['tuft/' + (R() * 5 | 0)] : lut['rock/' + (R() * 2 | 0)], 0.8 + R() * 0.7, WHITE + 0.92); }
      for (const c of s.cross) if (c.bridge) put(stillData, tufts++, s.tall ? c.u : c.v, (s.tall ? c.v : c.u) * SY, lut['bridge/' + (s.tall ? 0 : 1)], 1, WHITE + 0.99);
      downN = downAt = freshN = 0; puff.length = falls.length = bits.length = shots.length = marks.length = 0; me.picked.clear(); gdata = A.ground(s); map = null; if (!lost) field();
    }

    /* the battle calls these around every step */
    function before() { X0.set(sim.x); Y0.set(sim.y); }
    const smoke = (x, y, vx, vy, t, z, life) => { const room = LEVELS[level].smoke; if (puff.length >= room) puff.splice(0, puff.length - room + 1); puff.push({ x, y, vx, vy, t, life: life || 7000 + Math.random() * 5000, z, r: lut['smoke/' + (Math.random() * 4 | 0)] }); };
    const unseen = f => !(sim.fsee[f] & me.bit), known = (x, y) => !sim.town || !!(sim.town.expl[Math.max(0, Math.min(sim.TW - 1, y >> 6)) * sim.TW + Math.max(0, Math.min(sim.TW - 1, x >> 6))] & me.bit);
    function after() {
      const now = performance.now(), e = sim.ev, E = S.EV; let flight = 330;   // flight: how long the last cannonball is in the air
      for (let i = 0; i < e.length; i += 5) {
        const w = e[i], x = e[i + 1] / SUB, y = e[i + 2] / SUB, own = e[i + 3] & 7, v = e[i + 4]; if (w >= 20) { news(w, x, y, v, now); continue; } if (w !== E.SHOT && w !== E.DEATH && w !== E.CANNON && w !== E.ARROW && w !== E.HIT) continue; const s = y * SY - hAt(x, y) * SZ;
        if (w === E.DEATH) { death(x, y, s, v >> 10, (v >> 8) & 3, v & 255, e[i + 3] >> 3, own, now); continue; } if (document.hidden) continue;
        const a = (v & 255) / 128 * Math.PI, c = Math.cos(a), n = Math.sin(a), far = v >> 8;
        if (w === E.SHOT) smoke(x + c * 29, s + n * 29 * SY - 22, c * 20 + 5, n * 9 - 2, now + Math.random() * 100, 32 + Math.random() * 20);
        else if (w === E.ARROW) { const ex = x + c * far, ey = y + n * far; if (shots.length < 400) shots.push({ x, s: s - 22, ex, es: ey * SY - hAt(ex, ey) * SZ - 12, t: now + Math.random() * 90, d: 260 + far * 1.5, up: far * 0.16, r: lut['arrow/' + (((v & 255) + 16 >> 5) & 7)] }); }
        else if (w === E.CANNON) { const mx = x + c * 26, my = s + n * 26 * SY - 9; for (let k = 0; k < 6; k++) smoke(mx + c * k * 7, my + n * k * 5, c * (34 + k * 9) + Math.random() * 12 - 6, n * (17 + k * 5) - 5, now + k * 14, 46 + Math.random() * 30, 9000 + Math.random() * 5000); if (far > 185) { const ex = x + c * far, ey = y + n * far; shots.push({ x: mx, s: my, ex, es: ey * SY - hAt(ex, ey) * SZ - 4, t: now, d: flight = 90 + far * 0.24, up: far * 0.05, r: lut.ball }); } }
        else for (let k = 0; k < 4; k++) puff.push({ x: x + c * k * 26, y: s + n * k * 26 * SY - 3, vx: c * 14, vy: -8, t: now + flight + k * 50, life: 1500, z: 24 + Math.random() * 16, r: lut.dust });
      }
      for (let i = 0; i < N; i++) { const dx = sim.x[i] - X0[i], dy = sim.y[i] - Y0[i], d = Math.abs(dx) + Math.abs(dy); if (d > 100 * SUB) { X0[i] = sim.x[i]; Y0[i] = sim.y[i]; } }
    }
    function news(w, x, y, v, now) {   // dust when something is built, smoke from the windows when it is stormed
      const V = S.TOWN; if (document.hidden || !known(x, y)) return; const s = y * SY - hAt(x, y) * SZ, cloud = (n, r, z, life) => { for (let k = 0; k < n; k++) puff.push({ x: x + (Math.random() - 0.5) * r * 2, y: s + (Math.random() - 0.6) * r, vx: (Math.random() - 0.5) * 30, vy: -14 * Math.random(), t: now + Math.random() * 260, life: life + Math.random() * 900, z: z + Math.random() * z, r: lut.dust }); };
      if (w === V.HAMMER) { if (Math.random() < 0.4) cloud(1, 6, 9, 500); } else if (w === V.BUILT) cloud(12, 60, 26, 1100); else if (w === V.RUIN) { cloud(46, 80, 44, 2600); for (let k = 0; k < 9; k++) decal(x + (Math.random() - 0.5) * 120, s + (Math.random() - 0.5) * 70, lut['rock/' + any(2)], 1.5 + Math.random() * 1.6, WHITE + 0.95); } else if (w === V.STORM) for (let k = 0; k < 2; k++) smoke(x + (Math.random() - 0.5) * 90, s - 14 - Math.random() * 30, 8, -12, now + Math.random() * 400, 24 + Math.random() * 16, 2400);
    }
    /* Somebody dies. how: 0 cut down in a fight, he drops where he stands; 1 shot, he is knocked over backwards;
     * 2 hit by a cannon, he is thrown through the air. Some lose their musket. No blood (Andrew, 2027-01-01). push: which way the blow went */
    const any = n => Math.random() * n | 0;
    function death(x, y, s, kind, how, dir, push, own, now) {
      const T = TYPE[kind], man = T.cls === 'foot', a = push / 128 * Math.PI, c = Math.cos(a), n = Math.sin(a), far = !man ? (T.cls === 'horse' ? how * 6 : 0) : how === 2 ? 26 + Math.random() * 34 : how ? 7 + Math.random() * 8 : 0, ex = x + c * far, ey = y + n * far;
      falls.push({ x, s, ex, es: ey * SY - hAt(ex, ey) * SZ, kind, side: ((man && how ? push + 128 : dir) + 16 >> 5) & 7, own, t: now, d: how === 2 ? 560 : how ? 400 : 460, up: how === 2 && man ? 16 + Math.random() * 14 : 0, z: man ? (how === 2 ? 1.25 : 0.85 + Math.random() * 0.25) : T.cls === 'horse' ? 1.7 : 1.9, r: lut.lie }); if (document.hidden) return;
      puff.push({ x: ex, y: s + (ey - y) * SY - 3, vx: c * 9, vy: -5, t: now + (how === 2 ? 480 : 330), life: 800, z: how === 2 ? 30 : 17, r: lut.dust });   // dust where he comes down
      if (man && Math.random() < (how === 2 ? 0.5 : how ? 0.08 : 0)) for (let k = 1; k > 0 && bits.length < LEVELS[level].bits; k--) { const b = a + (Math.random() - 0.5) * 1.7, q = 24 + Math.random() * (how === 2 ? 82 : 14), bx = x + Math.cos(b) * q, by = y + Math.sin(b) * q; bits.push({ x, s: s - 14, ex: bx, es: by * SY - hAt(bx, by) * SZ, t: now, d: 380 + q * 5, up: 20 + q * 0.42, w: any(4), own }); }
    }
    function decal(x, s, r, z, k) {   // a mark that stays on the ground. When there are too many, the oldest go
      const most = LEVELS[level].down; put(stillData, tufts + downAt, x, s, r, z, k); if (!freshN) freshA = downAt; freshN = Math.min(most, freshN + 1); downAt = (downAt + 1) % most; downN = Math.min(most, Math.max(downN, downAt || most));
    }
    function sendMarks() {   // the new marks go to the graphics chip together, once a picture
      if (!freshN || lost) return; const most = LEVELS[level].down, part = (a, n) => { if (n > 0) gl.bufferSubData(gl.ARRAY_BUFFER, (tufts + a) * FLOATS * 4, stillData.subarray((tufts + a) * FLOATS, (tufts + a + n) * FLOATS)); }; gl.bindBuffer(gl.ARRAY_BUFFER, still);
      if (freshA >= most || freshN >= most) part(0, most); else { const n = Math.min(freshN, most - freshA); part(freshA, n); part(0, freshN - n); } freshN = 0;
    }
    function mark(x, y, kind) { marks.push({ x, y, s: y * SY - hAt(x, y) * SZ, t: performance.now(), kind }); if (marks.length > 12) marks.shift(); }   // shows an order the moment it is given

    function size(w, h) { W = w; H = h; dpr = Math.min(root.devicePixelRatio || 1, LEVELS[level].dpr, Math.sqrt(5.5e6 / (w * h)));   // huge screens do not need every last dot
      const a = Math.round(w * dpr), b = Math.round(h * dpr); if (canvas.width !== a || canvas.height !== b) { canvas.width = a; canvas.height = b; } }
    function clampCam() { const s = sim ? sim.size : 1, hw = W / 2 / cam.zoom, hh = H / 2 / cam.zoom; cam.x = hw * 2 > s ? s / 2 : Math.max(hw - 60, Math.min(s - hw + 60, cam.x)); cam.y = hh * 2 > s * SY ? s * SY / 2 : Math.max(hh - 90, Math.min(s * SY - hh + 90, cam.y)); }
    /* from the screen to the field and back, in pixels. Hills bend the picture, so look twice */
    function toField(x, y) { const fx = cam.x + (x - W / 2) / cam.zoom, s = cam.y + (y - H / 2) / cam.zoom; let fy = s / SY; for (let k = 0; k < 6; k++) fy = (s + hAt(fx, fy) * SZ) / SY; return [Math.max(0, Math.min(sim.size - 1, Math.round(fx))), Math.max(0, Math.min(sim.size - 1, Math.round(fy)))]; }
    function toScreen(x, y) { return [(x - cam.x) * cam.zoom + W / 2, (y * SY - hAt(x, y) * SZ - cam.y) * cam.zoom + H / 2]; }
    function bind(b) { gl.bindBuffer(gl.ARRAY_BUFFER, b); const f = (l, n, o) => { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, FLOATS * 4, o * 4); gl.vertexAttribDivisor(l, 1); }; f(L.p, 2, 0); f(L.r, 4, 2); f(L.t, 4, 6); f(L.k, 2, 10); }

    /* ---------- towns ---------- */
    const style = n => D.NATIONS[n].key === 'iroquois' || D.NATIONS[n].key === 'aztec' ? 1 : 0, look = (t, b) => t.bkind[b] === D.MINE ? lut['mine/' + style(t.bnat[b]) + '/' + t.mineAt(b)] : lut['b/' + D.NATIONS[t.bnat[b]].key + '/' + t.bkind[b]];
    function part(i, n) { buf[i * FLOATS + 3] += buf[i * FLOATS + 5] * (1 - n); const o = i * FLOATS, v0 = buf[o + 7], v1 = buf[o + 9]; buf[o + 5] *= n; buf[o + 7] = v0 + (v1 - v0) * (1 - n); }   // only the lower part of a picture
    function field_(m, x, y, n, a, b) {   // the 12 patches around a mill, each as far along as it is. b: which farm, -1 only to show the plan
      const t = sim.town, T = S.T, full = b < 0 ? 1 : t.sheaves(t.bown[b] - 1); for (let p = 0; p < T.PLOTS; p++) { const u = x + T.PX[p], v = y + T.PY[p], c = b < 0 ? 1 : t.bwork[b] ? -T.GROWN : t.crop[b * T.PLOTS + p], f = 1 + c / T.GROWN; put(buf, m++, u, v * SY - hAt(u, v) * SZ, lut['field/' + style(n) + '/' + (c > 0 ? c * 2 > full ? 4 : 3 : f < 0.3 ? 0 : f < 0.65 ? 1 : 2)], 64 / 60, WHITE + a); } return m;
    }
    function village(x0, x1, y0, y1, m, add, now) {   // what lies flat goes first, buildings are sorted in with the people
      const t = sim.town, near = (x, s) => x > x0 - 160 && x < x1 + 160 && s > y0 - 150 && s < y1 + 200, half = []; cut.length = 0;
      t.deps.forEach((d, k) => { if (!known(d[1], d[2]) || t.lot[(d[2] >> 6) * sim.TW + (d[1] >> 6)]) return; const s = d[2] * SY - hAt(d[1], d[2]) * SZ; if (near(d[1], s)) put(buf, m++, d[1], s, lut['dep/' + d[0]], t.damt[k] ? 1 : 0.7, WHITE + 0.99); });
      for (let b = 0; b < t.B; b++) {
        if (!t.bown[b] || !known(t.bx[b], t.by[b])) continue; const x = t.bx[b], y = t.by[b], s = y * SY - hAt(x, y) * SZ; if (!near(x, s)) continue; const T = D.TOWN[t.bkind[b]], k = hue[t.bown[b] - 1];
        if (b === me.plot) put(buf, m++, x, s, lut.ping, T.r * 2.5, GREEN + 0.95); if (T.key === 'farm') m = field_(m, x, y, t.bnat[b], t.bwork[b] ? 0.6 : 0.99, b); put(buf, m++, x + T.r * 0.2, s, shadeR, T.r / 12, WHITE + 0.85);
        if (t.bwork[b]) { put(buf, m++, x, s, lut['site/' + (T.half > 2 && T.key !== 'farm' ? 3 : 2)], 1, WHITE + 0.99); const all = D.scaled(T.work, sim.caps[t.bown[b] - 1]), done = 1 - t.bwork[b] / all; if (done > 0.04) { cut.push([x, s, look(t, b), Math.min(1, done), k]); } } else add(x, s, look(t, b), 1, k + 0.99);
      }
      for (const c of cut) { put(buf, m, c[0], c[1], c[2], 1, c[4] + 0.99); part(m++, c[3]); } return m;
    }
    const cut = []; let shadeR = 0;
    function signs(x0, x1, y0, y1, m, u, now) {   // over the buildings: how whole they are, who is fighting for them, and the plan for a new one
      const t = sim.town; for (let b = 0; b < t.B; b++) {
        if (!t.bown[b] || !known(t.bx[b], t.by[b])) continue; const T = D.TOWN[t.bkind[b]], x = t.bx[b], s = t.by[b] * SY - hAt(x, t.by[b]) * SZ - T.r * 0.9 - 46; if (x < x0 || x > x1 || s < y0 - 60 || s > y1) continue; const all = D.scaled(T.work, sim.caps[t.bown[b] - 1]), hurt = t.bhp[b] < T.hp, w = 46 * u, h = 4.4 * u;
        if (t.bwork[b] || hurt || b === me.plot || t.bfoe[b]) { const v = t.bwork[b] ? 1 - t.bwork[b] / all : t.bhp[b] / T.hp; bar(buf, m++, x - w / 2 - u, s - u, w + 2 * u, h + 2 * u, DARK + 0.8); bar(buf, m++, x - w / 2, s, w * v, h, (t.bwork[b] ? SKY : v > 0.6 ? GREEN : v > 0.3 ? YELLOW : RED) + 0.98); }
        if (t.bfoe[b]) { const n = t.bin[b] + t.bfoe[b], v = t.bin[b] / n; bar(buf, m++, x - w / 2 - u, s + 7 * u, w + 2 * u, h + 2 * u, DARK + 0.8); bar(buf, m++, x - w / 2, s + 8 * u, w * v, h, hue[t.bown[b] - 1] + 0.98); if (now % 500 < 320) bar(buf, m++, x - w / 2 + w * v, s + 8 * u, w * (1 - v), h, WHITE + 0.98); }   // the fight inside: defenders in their color, attackers white
      }
      if (me.rally) { const [x, y] = me.rally; put(buf, m++, x, y * SY - hAt(x, y) * SZ, lut.ping, 40 * u + Math.sin(now / 200) * 4, SKY + 0.9); }
      const p = me.plan; if (p) { const T = D.TOWN[p.kind], s = p.y * SY - hAt(p.x, p.y) * SZ, a = T.half * 32, c = p.ok ? GREEN : RED, key = p.kind === D.MINE ? 'mine/' + style(p.nation) + '/' + p.ore : 'b/' + D.NATIONS[p.nation].key + '/' + p.kind; if (T.key === 'farm') m = field_(m, p.x, p.y, p.nation, 0.5, -1); put(buf, m++, p.x, s, lut[key] || lut['site/2'], 1, hue[me.who] + 0.66); for (const [u0, v0, w, h] of [[-a, -a, a * 2, 3], [-a, a, a * 2, 3], [-a, -a, 3, a * 2], [a, -a, 3, a * 2]]) bar(buf, m++, p.x + u0, s + v0 * SY, w * (w > 3 ? 1 : u), h > 3 ? h * SY : h * u, c + 0.95); }
      return m;
    }
    const fogData = () => { const T = sim.TW, d = new Uint8Array(T * T); for (let i = 0; i < d.length; i++) d[i] = sim.town.expl[i] & me.bit ? 255 : 0; return d; };
    function fog(cw, ch) {
      const at = Math.floor(sim.tick / 6) + me.bit * 1e7; if (!fogT || at !== fogAt) { fogAt = at; if (!fogT) { fogT = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, fogT); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); } gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, fogT); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, sim.TW, sim.TW, 0, gl.RED, gl.UNSIGNED_BYTE, fogData()); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); }
      for (const k of ['q', 'p', 'r', 't', 'k']) { gl.vertexAttribDivisor(L[k], 0); gl.disableVertexAttribArray(L[k]); } gl.useProgram(fprog); gl.uniform4f(Q.cam, cam.x, cam.y, cw, ch); gl.uniform1f(Q.size, sim.size); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, fogT); gl.uniform1i(Q.base, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, gmesh[0]); gl.enableVertexAttribArray(Q.p); gl.vertexAttribPointer(Q.p, 3, gl.FLOAT, false, 0, 0); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gmesh[1]); gl.drawElements(gl.TRIANGLES, gn, gl.UNSIGNED_SHORT, 0); gl.disableVertexAttribArray(Q.p);
    }

    let last = 0; const MAX = 16384, keyS = new Float32Array(MAX), keyI = new Int32Array(MAX), order = new Int32Array(MAX), count = new Int32Array(4098), crowd = new Int32Array(128 * 128 + 1), rec = { x: new Float32Array(MAX), r: new Int32Array(MAX), z: new Float32Array(MAX), k: new Float32Array(MAX) };
    function draw(alpha) {
      if (!sim || lost || !gl) return; const t0 = performance.now(), now = t0, dt = Math.min(100, now - (last || now)); last = now; clampCam();
      const z = cam.zoom, hw = W / 2 / z, hh = H / 2 / z, x0 = cam.x - hw - 70, x1 = cam.x + hw + 70, y0 = cam.y - hh - 20, y1 = cam.y + hh + 110, ACT = S.ACT, x = sim.x, y = sim.y, act = sim.act, hp = sim.hp, room = FLOATS * ((sim.town ? 900 : 0) + N * 3 + trees.length * 2 + sim.F * 12 + falls.length * 2 + bits.length + 3200);
      if (buf.length < room) buf = new Float32Array(room);
      const TW = sim.TW, stamp = crowd[16384] = (crowd[16384] + 1) & 0x3fffffff; let n = 0, m = 0, men = 0; const shade = shadeR = lut.shadow, add = (px, s, r, zz, k) => { if (n >= MAX - 2) return; rec.x[n] = px; keyS[n] = s; rec.r[n] = r; rec.z[n] = zz; rec.k[n] = k; n++; };
      for (const f of me.picked) if (sim.fN[f] > 0 && sim.ford[f] === S.MOVE) { const dx = sim.fdx[f] / SUB, dy = sim.fdy[f] / SUB; put(buf, m++, dx, dy * SY - hAt(dx, dy) * SZ, lut.ping, 46, GREEN + 0.55); }
      for (let i = 0; i < N; i++) {
        if (hp[i] <= 0 || sim.inb[i]) continue; const f = sim.frm[i], ty = sim.typ[i], T = TYPE[ty], ax = X0[i], ay = Y0[i], px = (ax + (x[i] - ax) * alpha) / SUB, wy = (ay + (y[i] - ay) * alpha) / SUB, a = act[i], horse = T.cls === 'horse', guns = T.cls === 'guns';
        if (a === ACT.WALK || a === ACT.RUN) phase[i] = (phase[i] + dt * (horse ? (a === ACT.RUN ? 0.0118 : 0.0085) : guns ? 0.0062 : a === ACT.RUN ? 0.0112 : 0.0076)) % 6; if (px < x0 || px > x1) continue;
        const s = wy * SY - hAt(px, wy) * SZ; if (s < y0 || s > y1 || unseen(f) && sim.woodAt(x[i], y[i])) continue;   // enemies nobody has spotted stay hidden in the woods
        { const c = (wy / 64 | 0) * TW + (px / 64 | 0); if (sim.wood[c]) crowd[c] = stamp; }
        const d = sim.dir[i], off = ((d - side[i] * 32 + 128) & 255) - 128; if (off > 21 || off < -21) side[i] = (d + 16 >> 5) & 7;
        let p = P.stand, k = 0; if (a === ACT.WALK) { p = P.walk; k = phase[i] | 0; } else if (a === ACT.RUN) { p = P.run; k = phase[i] | 0; } else if (a === ACT.AIM) p = P.aim; else if (a === ACT.FIRE) p = P.fire; else if (a === ACT.LOAD) { p = P.load; const q = T.shot === 2 ? 7 - Math.min(7, sim.rel[i] * 8 / T.reload | 0) : (sim.rel[i] >> 2) & 7; k = q < 3 ? q : q < 5 ? 2 : q < 7 ? 1 : 0; } else if (a === ACT.FIGHT) { p = P.fight; k = (now / 200 + i * 0.7) % 3 < 1 ? 1 : 0; }
        if (p === P.stand && T.role > 1) k = (now / (T.role === 3 ? 150 : 170) + i) % 6 | 0;
        const picked = me.picked.has(f) || me.folk.has(i); if (picked) put(buf, m++, px, s + 0.5, lut.ring, guns ? 2.6 : horse ? 1.7 : 1, GREEN + 0.95); put(buf, m++, px, s, shade, guns ? 2.4 : horse ? 1.7 : 1, WHITE + 0.9); add(px, s, pic(ty, p, k, side[i]), 1, hue[sim.own[i]] + 0.99); men++;
      }
      if (sim.town) m = village(x0, x1, y0, y1, m, add, now);
      for (const t of trees) if (t.x > x0 && t.x < x1 && t.s > y0 && t.s < y1 && known(t.x, t.y)) { const c = (t.y / 64 | 0) * TW + (t.x / 64 | 0), thin = crowd[c] === stamp || crowd[c - TW] === stamp || crowd[c - TW - 1] === stamp || crowd[c - TW + 1] === stamp; if (z > 0.16) put(buf, m++, t.x, t.s, shade, 2.4 * t.z, WHITE + 0.9); add(t.x, t.s, t.r, t.z, WHITE + (thin ? 0.4 : 0.99)); }   // see through the trees where there are men to see
      for (let i = falls.length - 1; i >= 0; i--) {   // falling, then lying still. After that they are part of the ground
        const f = falls[i], u = (now - f.t) / f.d, v = (now - f.t - f.d) / 900, dead = pic(f.kind, P.dead, (f.x | 0) % 2, f.side); if (v >= 1) { decal(f.ex, f.es, f.r, f.z, WHITE + 0.95); decal(f.ex, f.es, dead, 1, hue[f.own] + 0.96); falls.splice(i, 1); continue; } if (f.ex < x0 || f.ex > x1 || f.es < y0 || f.es > y1) continue;
        if (u >= 1) { put(buf, m++, f.ex, f.es, f.r, f.z, WHITE + 0.95); add(f.ex, f.es - 3, dead, 1, hue[f.own] + 0.99); continue; } const q = 1 - (1 - u) * (1 - u), px = f.x + (f.ex - f.x) * q, ps = f.s + (f.es - f.s) * q; put(buf, m++, px, ps, shade, 1, WHITE + 0.7); add(px, ps, pic(f.kind, P.fall, 0, f.side), 1, hue[f.own] + 0.99); if (f.up) keyS[n - 1] = ps - f.up * 4 * u * (1 - u);
      }
      for (let i = bits.length - 1; i >= 0; i--) { const b = bits[i], u = (now - b.t) / b.d; if (u >= 1) { decal(b.ex, b.es, lut['bit/' + b.w], 1, hue[b.own] + 0.97); bits.splice(i, 1); continue; } const px = b.x + (b.ex - b.x) * u; if (px > x0 && px < x1) add(px, b.s + (b.es - b.s) * u - b.up * 4 * u * (1 - u), lut['bit/' + ((now / 90 + b.w | 0) & 3)], 1, hue[b.own] + 0.99); }
      count.fill(0); const ks = 4095 / (y1 - y0 + 1); for (let i = 0; i < n; i++) { const c = Math.max(0, Math.min(4095, (keyS[i] - y0) * ks | 0)); keyI[i] = c; count[c + 1]++; } for (let c = 0; c < 4096; c++) count[c + 1] += count[c]; for (let i = 0; i < n; i++) order[count[keyI[i]]++] = i;   // farthest first, so nearer men cover them
      for (let j = 0; j < n; j++) { const i = order[j]; put(buf, m++, rec.x[i], keyS[i], rec.r[i], rec.z[i], rec.k[i]); }
      for (let i = shots.length - 1; i >= 0; i--) { const q = shots[i], u = (now - q.t) / q.d; if (u < 0) continue; if (u >= 1) { shots.splice(i, 1); continue; } put(buf, m++, q.x + (q.ex - q.x) * u, q.s + (q.es - q.s) * u - q.up * 4 * u * (1 - u), q.r, 1, WHITE + 0.99); }
      let seen = 0; for (let i = puff.length - 1; i >= 0; i--) {
        const p = puff[i], a = now - p.t; if (a < 0) continue; if (a > p.life) { puff.splice(i, 1); continue; } const u = a / p.life, sl = 1 - Math.exp(-a / 700), px = p.x + p.vx * sl + a * 0.004, py = p.y + p.vy * sl - a * 0.0012; if (px < x0 || px > x1 || py < y0 || py > y1 || m > room / FLOATS - 700) continue; seen++;
        const dust = p.r === lut.dust, zz = p.z * (0.35 + 1.5 * Math.pow(u, 0.42)), fade = a < 110 ? 0.75 : 0.62 * Math.pow(1 - u, 1.35); put(buf, m++, px, py, p.r, zz, WHITE + fade * 0.98); if (a < 85 && !dust) put(buf, m++, p.x - p.vx * 0.35, p.y + 1, lut.flash, p.z > 45 ? 1.8 : 0.9, WHITE + 0.98);
      }
      /* over everything: how many are left (bar) and how steady they are (its color), then the marks of orders just given */
      const u = Math.max(0.8, 1 / z); for (let f = 0; f < sim.F; f++) {
        if (!sim.fN[f] || !sim.fO[f] || unseen(f) || sim.fst[f] === 0 || TYPE[sim.ftyp[f]].cls === 'folk') continue; const mine = sim.fown[f] === me.who, on = me.picked.has(f); if (!on && !(mine || me.who < 0) && sim.fst[f] !== 2) continue; const bx = sim.fx[f] / SUB, by = sim.fy[f] / SUB; if (bx < x0 || bx > x1) continue; const s = by * SY - hAt(bx, by) * SZ - (TYPE[sim.ftyp[f]].cls === 'foot' ? 66 : 62); if (s < y0 - 60 || s > y1) continue;
        const w = 34 * u, h = 3.6 * u, full = Math.min(1, sim.fN[f] / sim.fn0[f]), v = sim.fmor[f], c = sim.fst[f] === 2 ? WHITE : v > 640 ? GREEN : v > 380 ? YELLOW : RED, dim = on ? 0.98 : 0.72; if (sim.fst[f] === 2 && now % 700 < 260) continue;
        bar(buf, m++, bx - w / 2 - u, s - u, w + 2 * u, h + 2 * u, DARK + dim * 0.8); bar(buf, m++, bx - w / 2, s, w * full, h, c + dim);
      }
      if (sim.town) m = signs(x0, x1, y0, y1, m, u, now);
      if (me.guide) { const [gx, gy, ga] = me.guide; for (let k = 0; k < 7; k++) { const x = gx + Math.cos(ga) * k * 24, y = gy + Math.sin(ga) * k * 24; put(buf, m++, x, y * SY - hAt(x, y) * SZ, lut.ping, (k ? 15 - k : 40) * u, GREEN + 0.95); } }
      for (let i = marks.length - 1; i >= 0; i--) { const q = marks[i], a = (now - q.t) / 650; if (a > 1) { marks.splice(i, 1); continue; } const c = q.kind === 'attack' ? RED : q.kind === 'look' ? SKY : GREEN; for (const b of [a, a - 0.25]) if (b > 0) put(buf, m++, q.x, q.s, lut.ping, (92 - 66 * b) * u, c + (1 - b) * 0.95); }

      gl.viewport(0, 0, canvas.width, canvas.height); gl.clearColor(0.055, 0.075, 0.05, 1); gl.clear(gl.COLOR_BUFFER_BIT); const cw = 2 * z / W, ch = 2 * z / H;
      gl.disable(gl.BLEND); gl.useProgram(gprog); gl.uniform4f(G.cam, cam.x, cam.y, cw, ch); gl.uniform1f(G.size, sim.size); gl.uniform1f(G.time, now / 1000 % 3600); gl.uniform1f(G.wet, sim.coast ? 2 : sim.wet); [[baseT, 0, G.base], [detT, 1, G.det], [rivT, 2, G.riv]].forEach(([t, i, l]) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(l, i); });
      for (const k of ['q', 'p', 'r', 't', 'k']) if (L[k] !== G.p) gl.disableVertexAttribArray(L[k]); gl.bindBuffer(gl.ARRAY_BUFFER, gmesh[0]); gl.enableVertexAttribArray(G.p); gl.vertexAttribPointer(G.p, 3, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(G.p, 0); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gmesh[1]); gl.drawElements(gl.TRIANGLES, gn, gl.UNSIGNED_SHORT, 0);
      gl.enable(gl.BLEND); gl.useProgram(prog); gl.uniform4f(L.cam, cam.x, cam.y, cw, ch); gl.uniform3fv(L.tint, tints); gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D_ARRAY, picT); gl.uniform1i(L.pic, 3); gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.enableVertexAttribArray(L.q); gl.vertexAttribPointer(L.q, 2, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(L.q, 0);
      sendMarks(); bind(still); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, tufts + downN); gl.bindBuffer(gl.ARRAY_BUFFER, dyn); gl.bufferData(gl.ARRAY_BUFFER, buf.subarray(0, m * FLOATS), gl.STREAM_DRAW); bind(dyn); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, m);
      if (sim.town && me.bit !== 255) fog(cw, ch);
      stats.drawn = men; stats.smoke = seen; stats.level = level; stats.cpu += (performance.now() - t0 - stats.cpu) * 0.05;
    }
    const tints = new Float32Array(42); [...COLORS, ...EXTRA].forEach((c, i) => tints.set(rgb(c), i * 3));

    let veil = null;
    function minimap(cv) {   // small map: land once, then a dot for every formation in sight
      const g = cv.getContext('2d'), w = cv.width, h = cv.height, k = w / sim.size; if (!map) {
        map = document.createElement('canvas'); map.width = w; map.height = h; const im = document.createElement('canvas'); im.width = im.height = gdata.canvas.width; const c = im.getContext('2d'), d = new ImageData(new Uint8ClampedArray(gdata.image.data), im.width, im.height); const sea = sim.coast ? gdata.river.data : null; for (let i = 3; i < d.data.length; i += 4) { d.data[i] = 255; if (sea && sea[i - 3] > 127) { const k = Math.min(1, (sea[i - 3] - 127) / 90); d.data[i - 3] = 74 - 50 * k; d.data[i - 2] = 122 - 60 * k; d.data[i - 1] = 128 - 42 * k; } } c.putImageData(d, 0, 0);
        const q = map.getContext('2d'); q.drawImage(im, 0, 0, w, h); q.fillStyle = 'rgba(30,48,26,.8)'; for (const t of trees) q.fillRect(t.x * k, t.y * k, 1.5, 1.5);
        if (sim.wet) { q.strokeStyle = '#3f6f80'; q.lineWidth = 116 * k; q.beginPath(); for (let v = 0; v <= sim.size / 32; v++) { const u = sim.riv[v] * k, t = v * 32 * k; if (sim.tall) q.lineTo(u, t); else q.lineTo(t, u); } q.stroke(); for (const c of sim.cross) { q.fillStyle = c.bridge ? '#b58d5c' : '#a8a27c'; const a = 150 * k, b = c.half * 2 * k; if (sim.tall) q.fillRect(c.u * k - a / 2, c.v * k - b / 2, a, b); else q.fillRect(c.v * k - b / 2, c.u * k - a / 2, b, a); } }
      }
      g.drawImage(map, 0, 0); const r = Math.max(2, w / 66); if (sim.town) {
        const t = sim.town; t.deps.forEach((d, i) => { if (!known(d[1], d[2])) return; g.fillStyle = ['', '', '#e6e0d0', '#ffd24a', '#d0724a', '#1d1c1e'][d[0]]; g.beginPath(); g.arc(d[1] * k, d[2] * k, r * 0.8, 0, 7); g.fill(); }); for (let b = 0; b < t.B; b++) if (t.bown[b] && known(t.bx[b], t.by[b])) { const a = D.TOWN[t.bkind[b]].half * 32 * k; g.fillStyle = '#14180f'; g.fillRect(t.bx[b] * k - a - 1, t.by[b] * k - a - 1, a * 2 + 2, a * 2 + 2); g.fillStyle = COLORS[sim.opt.players[t.bown[b] - 1].color]; g.fillRect(t.bx[b] * k - a, t.by[b] * k - a, a * 2, a * 2); }
        if (me.bit !== 255) { const T = sim.TW; if (!veil) { veil = document.createElement('canvas'); veil.width = veil.height = T; } if (veil.width !== T) veil.width = veil.height = T; const c = veil.getContext('2d'), im = c.createImageData(T, T); for (let i = 0; i < T * T; i++) { im.data[i * 4] = 14; im.data[i * 4 + 1] = 19; im.data[i * 4 + 2] = 12; im.data[i * 4 + 3] = t.expl[i] & me.bit ? 0 : 255; } c.putImageData(im, 0, 0); g.drawImage(veil, 0, 0, w, h); }
      }
      for (let f = 0; f < sim.F; f++) if (sim.fO[f] && !unseen(f) && TYPE[sim.ftyp[f]].cls !== 'folk') { const a = sim.fx[f] / SUB * k, b = sim.fy[f] / SUB * k; if (me.picked.has(f)) { g.fillStyle = '#fff'; g.fillRect(a - r - 1.5, b - r - 1.5, r * 2 + 3, r * 2 + 3); } g.fillStyle = COLORS[sim.opt.players[sim.fown[f]].color]; g.fillRect(a - r, b - r, r * 2, r * 2); }
      g.strokeStyle = 'rgba(255,248,220,.95)'; g.lineWidth = Math.max(1, w / 130); g.strokeRect((cam.x - W / 2 / cam.zoom) * k, (cam.y - H / 2 / cam.zoom) / SY * k, W / cam.zoom * k, H / cam.zoom / SY * k);
    }
    function setLevel(n) { level = Math.max(0, Math.min(LEVELS.length - 1, n)); downN = Math.min(downN, LEVELS[level].down); downAt %= LEVELS[level].down; freshA = 0; freshN = LEVELS[level].down; size(W, H); }
    function icon(nation, kind, color, px, list) {   // a building for the menus
      const s = need(townOf(list || [nation])), n = D.NATIONS[nation].key, a = s.at[kind === D.MINE ? 'mine/' + style(nation) + '/3' : 'b/' + n + '/' + kind]; return stamp(s, a, color, px / Math.max(a.lw * 0.72, a.lh));
    }
    function portrait(t, color, px) {   // a soldier for the menus, on a small canvas of his own
      let T = TYPE[t]; if (T.more && sim && sim.town && !extra[T.nation]) T = alike(T); const s = T.more ? extra[T.nation] || need(moreOf([T.nation])[0]) : need(T.nation), a = s.at[(T.more ? D.NATIONS[T.nation].key + '.' : '') + T.look + '/stand/0/1']; return stamp(s, a, color, px / 46);
    }
    function stamp(s, a, color, z) {
      const c = document.createElement('canvas'); c.width = Math.ceil(a.lw * z); c.height = Math.ceil(a.lh * z); const g = c.getContext('2d'); g.drawImage(s.canvas, a.x, a.y, a.w, a.h, 0, 0, c.width, c.height);
      const im = g.getImageData(0, 0, c.width, c.height), d = im.data, q = rgb(COLORS[color]); for (let i = 0; i < d.length; i += 4) { const m = Math.max(0, Math.min(d[i], d[i + 2]) - d[i + 1]); d[i] += -m + m * q[0] * 1.12; d[i + 1] += m * q[1] * 1.12; d[i + 2] += -m + m * q[2] * 1.12; } g.putImageData(im, 0, 0); return c;
    }
    boot();
    return { cam, stats, me, battle, before, after, draw, size, minimap, setLevel, mark, toField, toScreen, need, ahead, portrait, icon, townOf, forTown, known, get level() { return level; }, get dpr() { return dpr; }, levels: LEVELS.length, SY };
  }
  root.FSView = { create, COLORS, NAMES };
})(typeof self !== 'undefined' ? self : this);
