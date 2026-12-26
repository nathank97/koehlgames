/* The sea and the carrier's hull and deck. ../ship.js says where everything is and what is solid; this file only draws it.
 * The ship itself never moves. The water slides past it instead, with a bow wave and a wake, so it looks under way. */
import { THREE, V3, clamp, lerp, smooth, hash2, rng, TAU } from '../util.js';
import { SHIP, deckWidth, hullWidth } from '../ship.js';
import { SUN, FOG, FOGD } from './land.js';
import { Builder, canvas, texOf, pixels, tfbm, hex, SURF } from './make.js';

export const NAVY = hex('#8f9ca8'), NAVYD = hex('#5d6873'), NUMBER = '44';
/* painted steel: smooth, with faint plate seams and a few streaks */
SURF.navy = [6, (u, v) => { const s = Math.min((u * 3) % 1, 1 - (u * 3) % 1) < .012 || Math.min((v * 4) % 1, 1 - (v * 4) % 1) < .016, n = tfbm(u, v, 3, 4, 71), k = Math.max(0, tfbm(u, v * .16, 14, 3, 73) - .16) * .5, l = (s ? .86 : 1) * (.96 + n * .1 - k); return [205 * l, 211 * l, 216 * l]; }, null];
/* one square of open water that repeats: many small waves running roughly with the wind, added up. Red and green are the slope, blue the height */
function waves(n) {
  const r = rng(77), H = new Float32Array(n * n), DX = new Float32Array(n * n), DZ = new Float32Array(n * n), K = 46, sx = new Float32Array(n), cx = new Float32Array(n); for (let i = 0; i < K; i++) { const m = 2 + Math.pow(r(), 1.7) * 40, a = .9 + (r() + r() + r() - 1.5) * 1.15, kx = Math.round(Math.cos(a) * m), kz = Math.round(Math.sin(a) * m) || 1, l = Math.hypot(kx, kz), A = 1 / Math.pow(l, 1.12), p = r() * TAU; for (let x = 0; x < n; x++) { const q = kx * x / n * TAU + p; sx[x] = Math.sin(q); cx[x] = Math.cos(q); } for (let z = 0; z < n; z++) { const q = kz * z / n * TAU, sz = Math.sin(q), cz = Math.cos(q), o = z * n; for (let x = 0; x < n; x++) { const s = sx[x] * cz + cx[x] * sz, c = cx[x] * cz - sx[x] * sz; H[o + x] += A * s; DX[o + x] += A * kx * c; DZ[o + x] += A * kz * c; } } }
  let hm = 0, dm = 0; for (let i = 0; i < n * n; i++) { hm += H[i] * H[i]; dm += DX[i] * DX[i] + DZ[i] * DZ[i]; } hm = Math.sqrt(hm / n / n); dm = Math.sqrt(dm / n / n / 2); let j = 0; return pixels(n, () => { const h = H[j] / hm, k = .8 + clamp(h, -1, 2) * .3, o = [128 + DX[j] / dm * k * 40, 128 + DZ[j] / dm * k * 40, 128 + h * 42]; j++; return o; });
}
const f1 = v => { const s = String(+v.toFixed(5)); return s.includes('.') ? s : s + '.'; }, S = SHIP;
/* which part of the ship a spot belongs to, and how burned it is */
const BURN = `uniform vec4 uBurn;float charred(vec3 p,sampler2D t){if(uBurn.x+uBurn.y+uBurn.z+uBurn.w<=0.)return 0.;float n=texture2D(t,p.xz/61.+p.y*.07).g*.62+texture2D(t,p.zx/17.+p.y*.05).b*.38;float z=p.z+(n-.5)*70.;float b=mix(mix(mix(uBurn.x,uBurn.y,smoothstep(-94.,-82.,z)),uBurn.z,smoothstep(-14.,-2.,z)),uBurn.w,smoothstep(72.,84.,z));if(b<=0.)return 0.;return smoothstep(1.02-b*.86,1.1-b*.72,n+.12);}`;

export class Sea {
  constructor(m, q) {
    this.m = m; this.group = new THREE.Group(); this.res = [];
    const det = texOf(pixels(512, (u, v) => { const g = tfbm(u, v, 24, 4, 5), b = tfbm(u, v, 90, 2, 6), c = tfbm(u, v, 6, 5, 8); return [128 + g * 120 + b * 40, 128 + c * 130, 128 + tfbm(u, v, 5, 5, 14) * 120]; }), { raw: true, aniso: 8 });
    this.u = { uT: { value: 0 }, tD: { value: det }, uSun: { value: SUN }, uFog: { value: FOG }, tW: { value: texOf(waves(q === 'low' ? 256 : 512), { raw: true, aniso: 8 }) }, uBurn: { value: new THREE.Vector4(0, 0, 0, 0) } }; this.res.push(det, this.u.tW.value);
    const mat = new THREE.ShaderMaterial({ fog: false, uniforms: this.u, vertexShader: 'varying vec3 vW;void main(){vec4 p=modelMatrix*vec4(position,1.);vW=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;}', fragmentShader: `varying vec3 vW;uniform sampler2D tD,tW;uniform float uT;uniform vec3 uSun,uFog;
      float hw(float z){return z<-70.?${f1(S.hull)}*sqrt(clamp((z+163.)/93.,0.,1.)):z>110.?${f1(S.hull)}*(1.-.34*smoothstep(110.,162.,z)):${f1(S.hull)};}
      float inb(vec2 p,vec2 b){vec2 d=abs(p)-b;return 1.-smoothstep(-1.,2.5,max(d.x,d.y));}
      void main(){vec3 V=cameraPosition-vW;float d=length(V);V/=d;vec2 w=vW.xz,f=vec2(w.x,w.y-uT*9.);
        vec3 a=texture2D(tW,f/211.+vec2(uT*.006,uT*.004)).rgb-.5,b=texture2D(tW,vec2(f.y*.94+f.x*.34,f.x*.94-f.y*.34)/67.+vec2(-uT*.011,uT*.013)).rgb-.5,c=texture2D(tW,f/19.+vec2(uT*.034,uT*.021)).rgb-.5;
        #ifdef LOW
        vec3 e=vec3(0.);const int SN=2;const int BN=2;const float ST=9.2;
        #else
        vec3 e=texture2D(tW,vec2(f.y,-f.x)/6.1+vec2(uT*.06,-uT*.05)).rgb-.5;const int SN=4;const int BN=3;const float ST=4.6;
        #endif

        float k1=exp(-d/3800.),k2=exp(-d/900.),k3=exp(-d/190.),k4=exp(-d/55.);vec2 g=a.rg*(.25+.75*k1)*.62+vec2(b.g,b.r)*(.12+.88*k2)*.58+c.rg*k3*.55+vec2(-e.g,e.r)*k4*.42;vec3 N=normalize(vec3(-g.x*.72,1.,-g.y*.72));
        float nv=max(dot(V,N),.02),fr=.022+.978*pow(1.-nv,5.);vec3 R=reflect(-V,N);R.y=abs(R.y);vec3 sky=mix(vec3(.47,.60,.70),vec3(.085,.225,.46),smoothstep(0.,.5,R.y));
        float ht=a.b*.9+b.b*.8*k1+c.b*.35*k3,cr=smoothstep(-.35,.75,ht);vec3 col=mix(vec3(.006,.032,.060),vec3(.020,.098,.128),cr);col=mix(col,sky,min(fr,.74));
        /* the ship's shadow on the water */
        vec2 s=uSun.xz/uSun.y;float sh=0.;for(int i=0;i<SN;i++){float h=2.+float(i)*ST;vec2 p=w+s*h;sh=max(sh,(1.-smoothstep(-1.,2.,abs(p.x)-hw(p.y)))*step(abs(p.y),163.));}sh=max(sh,inb(w+s*17.5,vec2(${f1(S.w)},${f1(S.half)})));sh=max(sh,inb(w+s*27.-vec2(17.,-42.),vec2(4.,16.)));col*=1.-sh*.52;
        float su=max(dot(R,uSun),0.);col+=vec3(1.,.93,.8)*(pow(su,420.)*2.2*(.35+.65*k2)+pow(su,40.)*.13)*(1.-sh);
        /* foam: whitecaps, along the hull, the bow wave, and the wake */
        float n=texture2D(tD,f/13.).r*.55+texture2D(tD,f/41.+.3).g*.45,m2=texture2D(tD,f/57.).b*.5+texture2D(tD,f/19.).g*.5;float cap=smoothstep(.47,.72,a.b*.9+b.b*.75+(texture2D(tD,f/183.).g-.5)*.55)*smoothstep(.42,.60,n)*(.3+.7*k1);
        float zz=w.y,ax=abs(w.x),foam=0.;if(zz>-172.&&zz<1900.&&ax<520.){float al=zz+163.;
          if(zz<166.){float dd=ax-hw(clamp(zz,-162.9,163.));float wd=2.2+al*.02;foam=max(foam,(1.-smoothstep(0.,wd,dd))*smoothstep(-6.,4.,al)*smoothstep(.36,.60,n+.10));}
          for(int i=0;i<BN;i++){float o=float(i)*26.,l=al-o;if(l>-3.){float bx=min(hw(clamp(zz-o*.0,-162.9,-70.)),19.)+max(l,0.)*(.20+float(i)*.012)-o*.02,bw=1.5+l*.024,q=(ax-bx-.6)/bw;foam=max(foam,exp(-q*q)*smoothstep(-3.,5.,l)*exp(-l/(150.-float(i)*30.))*smoothstep(.30+l*.0009,.56+l*.0008,n*.62+m2*.46)*(1.15-float(i)*.25));}}
          float wk=zz-158.;if(wk>0.){float hwk=13.+wk*.036,ed=1.-smoothstep(hwk*.55,hwk*1.2,ax+(m2-.5)*hwk*.9);foam=max(foam,ed*exp(-wk/620.)*smoothstep(.34+.22*(1.-exp(-wk/420.)),.72,n*.6+m2*.5));col=mix(col,vec3(.10,.26,.29),ed*.55*exp(-wk/900.));}}
        foam=clamp(max(foam,cap*.62),0.,1.);col=mix(col,vec3(.80,.86,.88)*(1.-sh*.45),foam*.88);
        float fg=1.-exp(-d*d*${(FOGD * FOGD).toExponential(6)});gl_FragColor=vec4(mix(col,uFog,fg),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` });
    const g = new THREE.PlaneGeometry(28000, 28000, 14, 14); g.rotateX(-Math.PI / 2); if (q === 'low') mat.defines = { LOW: 1 }; this.sea = new THREE.Mesh(g, mat); this.sea.frustumCulled = false; this.sea.renderOrder = -5; this.group.add(this.sea); this.res.push(g, mat); this.build(q);
  }
  build(q) {
    const G = this.hullG = new THREE.Group(); this.group.add(G); const u = this.u;
    /* the hull: slices from bow to stern, joined up */
    const P = [], I = [], Y = [-4, 1.5, 5.5, 10, 16.02], Zs = []; for (let z = -163; z < -60; z += z < -140 ? 3 : 6) Zs.push(z); for (let z = -60; z <= 110; z += 17) Zs.push(z); for (let z = 116; z < 163.5; z += 6) Zs.push(z); Zs.push(164); const nY = Y.length;
    const at = (z, y) => { const t = clamp(y / 16, 0, 1), w0 = hullWidth(z), fl = smooth(-52, -140, z), top = Math.max(w0, Math.min(deckWidth(z) - 2.5, 19)), w = w0 + (top - w0) * fl * t * t; return [w, z + (1 - t) * 9 * smooth(-105, -163, z)]; };
    for (const sd of [-1, 1]) { const o = P.length / 3; for (const z of Zs) for (const y of Y) { const [w, zz] = at(z, y); P.push(sd * w, y, zz); } for (let i = 0; i < Zs.length - 1; i++) for (let j = 0; j < nY - 1; j++) { const k = o + i * nY + j; if (sd > 0) I.push(k, k + 1, k + nY, k + nY, k + 1, k + nY + 1); else I.push(k, k + nY, k + 1, k + nY, k + nY + 1, k + 1); } }
    { const o = P.length / 3; for (const y of Y) { const [w, zz] = at(164, y); P.push(-w, y, zz, w, y, zz); } for (let j = 0; j < nY - 1; j++) { const k = o + j * 2; I.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } }
    /* the deck's edge and its underside */
    const E = []; for (let z = -S.half; z < -126; z += 4) E.push(z); for (let z = -126; z <= 146; z += 34) E.push(z); for (let z = 149; z < S.half; z += 4) E.push(z); E.push(S.half); const D = E.map(z => [deckWidth(z), z]);
    const quad = (a, b, c, d) => { const o = P.length / 3; P.push(...a, ...b, ...c, ...d); I.push(o, o + 1, o + 2, o, o + 2, o + 3); }, y1 = S.deck, y0 = 15.95; for (let i = 0; i < D.length - 1; i++) { const [a, z] = D[i], [b, e] = D[i + 1]; quad([a, y0, z], [a, y1, z], [b, y1, e], [b, y0, e]); quad([-a, y0, z], [-b, y0, e], [-b, y1, e], [-a, y1, z]); quad([-a, y0, z], [a, y0, z], [b, y0, e], [-b, y0, e]); } { const [a, z] = D[0], [b, e] = D[D.length - 1]; quad([-a, y0, z], [-a, y1, z], [a, y1, z], [a, y0, z]); quad([-b, y0, e], [b, y0, e], [b, y1, e], [-b, y1, e]); }
    const hg = new THREE.BufferGeometry(); hg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); hg.setIndex(I); hg.computeVertexNormals(); const vw = s => { Object.assign(s.uniforms, u); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP=position;'); };
    const hm = new THREE.MeshLambertMaterial({ color: '#fff' }); hm.onBeforeCompile = s => { vw(s); s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vP;uniform sampler2D tD;${BURN}`).replace('#include <map_fragment>', `float pz=vP.z/7.4,py=vP.y/2.9,dd=length(vViewPosition),fd=exp(-dd/160.);vec3 h=vec3(.150,.190,.222);float n1=texture2D(tD,vec2(vP.z/37.,vP.y/9.)).g,n2=texture2D(tD,vec2(vP.z/9.,vP.y/43.)).r;h*=.80+n1*.42;h=mix(h,vec3(.20,.105,.06),smoothstep(.60,.78,n2)*.55*smoothstep(16.,4.,vP.y));
      float ln=max(1.-smoothstep(.0,.018,abs(fract(pz)-.5)),1.-smoothstep(.0,.035,abs(fract(py)-.5)));h*=1.-ln*.30*fd;vec2 ph=vec2(fract(vP.z/4.6)-.5,(vP.y-12.6))*vec2(4.6,1.);float po=(1.-smoothstep(.20,.27,length(ph)))*step(-132.,vP.z)*step(vP.z,150.);h=mix(h,vec3(.02,.025,.03),po*step(vP.y,15.));h=mix(h,vec3(.022,.022,.024),1.-smoothstep(1.35,1.5,vP.y));h=mix(h,vec3(.24,.055,.04),1.-smoothstep(.1,.25,vP.y));
      float bu=charred(vP,tD);h=mix(h,vec3(.014,.013,.013)+vec3(.032,.024,.019)*n2,bu*.95);diffuseColor.rgb=h;`); };
    const hull = new THREE.Mesh(hg, hm); hull.castShadow = hull.receiveShadow = true; G.add(hull); this.res.push(hg, hm);
    /* the flight deck: stained planks, white lines, landing wires, elevators, the ship's number */
    const W = q === 'low' ? 512 : 1024, H = q === 'low' ? 2048 : 4096, c = canvas(W, H), x = c.getContext('2d'), X = v => (v + 28) / 56 * W, Z = v => (v + 167) / 334 * H, kx = W / 56, kz = H / 334, r = rng(9); x.fillStyle = '#566067'; x.fillRect(0, 0, W, H);
    for (let i = 0; i < 420; i++) { const l = r(); x.fillStyle = `rgba(${l > .5 ? '150,160,165' : '20,26,30'},${.03 + r() * .06})`; x.fillRect(X(-28 + r() * 56), Z(-167 + r() * 330), (2 + r() * 12) * kx, (1 + r() * 9) * kz); } for (let i = 0; i < 90; i++) { x.fillStyle = `rgba(14,16,18,${.05 + r() * .12})`; x.beginPath(); x.ellipse(X(-20 + r() * 40), Z(-150 + r() * 310), (.6 + r() * 2.4) * kx, (.6 + r() * 3.4) * kz, 0, 0, TAU); x.fill(); }
    x.strokeStyle = 'rgba(12,13,15,.16)'; for (let i = 0; i < 40; i++) { const a = (r() - .5) * 13; x.lineWidth = .45 * kx; x.beginPath(); x.moveTo(X(a), Z(60 + r() * 95)); x.lineTo(X(a + (r() - .5) * 3), Z(-20 - r() * 130)); x.stroke(); }
    x.fillStyle = 'rgba(28,33,37,.5)'; for (let z = -160; z < 165; z += 15) x.fillRect(X(-27), Z(z), 54 * kx, Math.max(1, .22 * kz)); const wht = a => `rgba(226,230,226,${a})`; x.fillStyle = wht(.86); for (let z = -146; z < 158; z += 11) x.fillRect(X(-.3), Z(z), .6 * kx, 6 * kz); for (const sd of [-1, 1]) for (let z = -160; z < 162; z += 4) { const w = deckWidth(z) - 3.2; x.fillRect(X(sd * w - .22), Z(z), .44 * kx, 4.2 * kz); } for (let i = 0; i < 9; i++) { x.fillStyle = wht(i % 2 ? .1 : .8); x.fillRect(X(-13.5 + i * 3), Z(158), 3 * kx, 5 * kz); }
    x.strokeStyle = 'rgba(16,19,22,.85)'; x.lineWidth = .35 * kx; for (const [ex, ez, ew, el] of [[0, -74, 15, 15], [0, 62, 15, 16]]) { x.strokeRect(X(ex - ew / 2), Z(ez - el / 2), ew * kx, el * kz); x.fillStyle = 'rgba(20,24,27,.12)'; x.fillRect(X(ex - ew / 2), Z(ez - el / 2), ew * kx, el * kz); } x.fillStyle = 'rgba(210,190,90,.75)'; for (const [ex, ez] of [[0, -74], [0, 62]]) for (const a of [-1, 1]) for (const b of [-1, 1]) x.fillRect(X(ex + a * 7.5 - .8), Z(ez + b * 7.7 - .3), 1.6 * kx, .6 * kz);
    x.fillStyle = wht(.88); x.textAlign = 'center'; x.textBaseline = 'middle'; for (const [z, h] of [[-136, 15], [139, 13]]) { x.save(); x.translate(X(z < 0 ? 0 : 9), Z(z)); x.scale(kx, kz); x.font = `bold ${h}px Arial, sans-serif`; if (z < 0) { x.fillStyle = '#566067'; x.fillRect(-9, -8, 18, 16); x.fillStyle = wht(.88); } x.fillText(NUMBER, 0, .6); x.restore(); }
    const map = texOf(c, { clamp: true, flip: false, aniso: 8 }), pl = texOf(pixels(256, (a, b) => { const p = Math.floor(a * 16), e = Math.min((a * 16) % 1, 1 - (a * 16) % 1) < .07, j = Math.abs(((b + hash2(p, 1, 9)) % 1) - .5) < .006, k = hash2(p, 3, 4), n = tfbm(a, b * .12, 32, 3, 9); const v = e || j ? 74 : (178 + k * 46) * (.94 + n * .24); return [v, v, v]; }), { raw: true, aniso: 8 }); this.res.push(map, pl); u.tP = { value: pl };
    const dp = [], du = [], di = []; for (const [w, z] of D) for (const s of [-1, 1]) { dp.push(s * w, S.deck, z); du.push((s * w + 28) / 56, (z + 167) / 334); } for (let i = 0; i < D.length - 1; i++) { const k = i * 2; di.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); } const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.Float32BufferAttribute(dp, 3)); dg.setAttribute('uv', new THREE.Float32BufferAttribute(du, 2)); dg.setIndex(di); dg.computeVertexNormals();
    const dm = new THREE.MeshLambertMaterial({ map }); dm.onBeforeCompile = s => { vw(s); s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vP;uniform sampler2D tD,tP;${BURN}`).replace('#include <map_fragment>', `#include <map_fragment>\nfloat dd=length(vViewPosition),fd=exp(-dd/120.);diffuseColor.rgb*=mix(1.,texture2D(tP,vP.zx/vec2(5.2,5.2)).r*1.45,.35+.65*fd);diffuseColor.rgb*=.86+texture2D(tD,vP.xz/43.).g*.30;float bu=charred(vP,tD);vec3 ch=vec3(.010,.010,.011)+vec3(.050,.043,.038)*texture2D(tD,vP.xz/7.).r*.6;diffuseColor.rgb=mix(diffuseColor.rgb,ch,bu*.96);`); };
    const deck = new THREE.Mesh(dg, dm); deck.receiveShadow = true; deck.castShadow = false; G.add(deck); this.res.push(dg, dm);
    /* the bits along the outside: catwalks, brackets, hangar doors, boats, antennas */
    const B = new Builder(), bx = (m, w, h, d, X1, Y1, Z1, o) => B.box(m, w, h, d, X1, Y1, Z1, { flat: true, tint: NAVY, ...o }); for (const s of [-1, 1]) {
      bx('navy', S.walk, .16, 268, s * (S.w + S.walk / 2), S.low - .08, 0, { tint: NAVYD }); for (let z = -132; z <= 132; z += 12) B.bar('navy', .13, s * (S.w + S.walk - .1), S.low - .15, z, s * 19.1, 13.4, z, { tint: NAVYD, flat: true, seg: 5 });
      for (let i = 0; i < 5; i++) { const z = -44 + i * 31; if (Math.abs(z - 4) < 9) continue; bx('dark', .16, 5.4, 19, s * 19.04, 10.2, z, { tint: [.55, .55, .55] }); for (let k = -2; k <= 2; k++) bx('navy', .24, 5.6, .3, s * 19.08, 10.2, z + k * 4.75); bx('navy', .34, .3, 20, s * 19.1, 13.1, z); bx('navy', .34, .3, 20, s * 19.1, 7.3, z); }
      for (const z of [-75, 108]) { B.push(s * 21, 13.6, z); B.geo('wood', new THREE.SphereGeometry(1, 12, 7, 0, TAU, Math.PI / 2, Math.PI / 2), { sx: 1.25, sy: 1.15, sz: 3.9, tint: hex('#a7aca6'), flat: true }); B.box('cloth', 2.2, .12, 7, 0, .04, 0, { tint: hex('#9aa39a'), flat: true }); for (const e of [-2.6, 2.6]) { B.bar('navy', .09, 0, .1, e, s * .4, 2.4, e, { tint: NAVYD, flat: true }); B.bar('navy', .09, s * -1.8, -.9, e, s * .4, 2.4, e, { tint: NAVYD, flat: true }); } B.pop(); }
      for (const z of [-132, 132]) { B.bar('navy', .1, s * 28.4, S.low, z, s * 33.5, S.low + 7.5, z, { tint: NAVY, flat: true }); }
    }
    for (let i = 0; i < 9; i++) bx('navy', 48, .07, .1, 0, S.deck + .07, 150 - i * 9, { tint: [.2, .2, .2] }); for (const [z, w] of [[-S.half + .2, 13], [S.half - .2, 21]]) bx('navy', w * 2, .5, .3, 0, S.deck - .28, z, { tint: NAVYD });
    const d = B.build(); G.add(d); d.traverse(o => o.geometry && this.res.push(o.geometry)); G.traverse(o => { o.matrixAutoUpdate = false; o.updateMatrix(); });
  }
  /* i: which target, share: health left */
  burn(i, share) { const k = [0, 1, -1, 2, 3][i]; if (k >= 0) this.u.uBurn.value.setComponent(k, share <= 0 ? 1 : clamp(.85 - share, 0, .62)); }
  heal() { this.u.uBurn.value.set(0, 0, 0, 0); this.list(0); }
  /* how far the ship has settled after everything is gone. 0 to 1 */
  list(k) { this.k = k; this.hullG.matrixAutoUpdate = true; this.hullG.position.y = -k * 3.4; this.hullG.rotation.set(k * .022, 0, -k * .045); }
  follow(cam) { this.sea.position.set(Math.round(cam.position.x / 100) * 100, 0, Math.round(cam.position.z / 100) * 100); }
  dispose() { this.res.forEach(r => r.dispose()); }
}
/* a point on the ship after it has settled by k */
export function settle(k, p) { if (!(k > 0)) return p; const a = -k * .045, b = k * .022, x = p.x, y = p.y, z = p.z, y1 = y * Math.cos(a) + x * Math.sin(a), x1 = x * Math.cos(a) - y * Math.sin(a); p.set(x1, y1 * Math.cos(b) - z * Math.sin(b) - k * 3.4, z * Math.cos(b) + y1 * Math.sin(b)); return p; }
/* the ship's number, painted on the island */
export function numberSign() { const c = canvas(256, 192), x = c.getContext('2d'); x.font = 'bold 190px Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineWidth = 12; x.strokeStyle = 'rgba(30,36,40,.9)'; x.strokeText(NUMBER, 128, 104); x.fillStyle = '#e8ebe6'; x.fillText(NUMBER, 128, 104); return new THREE.MeshLambertMaterial({ map: texOf(c, { clamp: true }), transparent: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }); }
