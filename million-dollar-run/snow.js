/* Falling snow: one box of flakes that travels with the camera. Each flake is stretched along the way it moves past you,
   so it drifts when you stand still and streaks when you drive. Returns the function that is called once a frame. */
export default function snow({ THREE, scene, camera, renderer, U, isTouch }) {
  const n = isTouch ? 750 : 1100, p = new Float32Array(n * 12), k = new Float32Array(n * 12), ix = []; let sd = 77; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < n; i++) { const b = [rnd() * 46, rnd() * 17, rnd() * 46], q = rnd(); [[0, -1], [0, 1], [1, 1], [1, -1]].forEach(([a, s], j) => { p.set(b, (i * 4 + j) * 3); k.set([a, s, q], (i * 4 + j) * 3); }); const v = i * 4; ix.push(v, v + 1, v + 2, v, v + 2, v + 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('k', new THREE.BufferAttribute(k, 3)); g.setIndex(ix);
  const own = { vel: { value: new THREE.Vector3() }, view: { value: new THREE.Vector2(800, 400) } }, m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { time: U.time, storm: U.storm, ...own },
    vertexShader: `precision highp float; attribute vec3 k; uniform float time, storm; uniform vec3 vel; uniform vec2 view; varying float al; varying vec2 uvv;
void main(){ vec3 b=vec3(46.,17.,46.), wind=vec3(9.,-2.3-k.z*1.4,7.6)*(.55+.6*storm), f=position+wind*time+vec3(sin(time*1.7+k.z*40.),0.,cos(time*1.3+k.z*31.))*.35, fw=-vec3(viewMatrix[0][2],0.,viewMatrix[2][2]), o=cameraPosition+fw*15.-b*.5; o.y=cameraPosition.y-6.5; vec3 w=o+mod(f-o,b);
 vec4 e0=viewMatrix*vec4(w,1.), e1=viewMatrix*vec4(w+(wind-vel)*.017,1.); float d=-e0.z; vec4 c0=projectionMatrix*e0, c1=projectionMatrix*e1; float ok=step(1.1,d)*step(.6,-e1.z);
 vec2 a=c0.xy/c0.w*view, z=c1.xy/c1.w*view, t=z-a; float L=length(t); t=L>.01?t/L:vec2(0.,1.); float size=.024*(.7+.7*k.z)*projectionMatrix[1][1]*view.y/max(d,1.), r=clamp(size,max(.75,view.y*.0024),view.y*.012); L=min(L,view.y*.30);
 vec2 s=a+t*(k.x*L+(k.x*2.-1.)*r)+vec2(-t.y,t.x)*k.y*r; uvv=vec2(k.x*2.-1.,k.y); al=ok*smoothstep(1.1,3.2,d)*smoothstep(37.,20.,d)*(.40+.45*storm)*mix(1.,.55,smoothstep(0.,60.,L))*step(k.z,.30+.75*storm); gl_Position=vec4(s/view,c0.z/c0.w,1.); if(al<.01) gl_Position=vec4(2.,2.,2.,1.); }`,
    fragmentShader: 'precision highp float; varying float al; varying vec2 uvv; void main(){ float e=(1.-uvv.y*uvv.y)*smoothstep(1.,.6,abs(uvv.x)); gl_FragColor=vec4(.96,.97,1.,al*e); }' }));
  m.frustumCulled = false; m.renderOrder = 9; scene.add(m);
  scene.fog = new THREE.FogExp2(new THREE.Color().setRGB(.80, .83, .87, THREE.SRGBColorSpace), .001);
  return (vx, vz, q) => { const s = U.storm.value, h = 1 - .07 * s; own.vel.value.set(vx, 0, vz); renderer.getDrawingBufferSize(own.view.value).multiplyScalar(.5); g.setDrawRange(0, Math.round(n * (q.keep < .5 ? .45 : q.keep < 1 ? .7 : 1)) * 6); scene.fog.density = .0008 + .0052 * Math.pow(s, 1.35); scene.fog.color.setRGB(.80 * h, .83 * h, .87 * h, THREE.SRGBColorSpace); };
}
