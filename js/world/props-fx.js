// Fire, smoke, running water, grass, gulls: instanced and animated in the shader where possible.
import * as THREE from 'three';
const NOISE = `float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}`;
const BILL = `uniform float t; varying vec2 vUv; varying float vP; varying float vD;
void main(){ vUv=uv; vec4 c=modelMatrix*instanceMatrix*vec4(0.,0.,0.,1.); vP=fract(c.x*.37+c.z*.61)*20.;
 float w=length(instanceMatrix[0].xyz), hh=length(instanceMatrix[1].xyz);
 vec3 r=normalize(vec3(viewMatrix[0][0],0.,viewMatrix[2][0])); LEAN
 vec4 v=viewMatrix*vec4(c.xyz+r*position.x*w*SPREAD+vec3(0.,position.y*hh,0.)+lean,1.); vD=-v.z; gl_Position=projectionMatrix*v; }`;
function billboards(list, frag, lean, spread, uniforms, order = 5) {
  const g = new THREE.PlaneGeometry(1, 1, 1, 8).translate(0, 0.5, 0);
  const m = new THREE.ShaderMaterial({ uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide, vertexShader: BILL.replace('LEAN', lean).replace('SPREAD', spread), fragmentShader: `uniform float t; varying vec2 vUv; varying float vP; varying float vD; ${NOISE} void main(){ ${frag}
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 }`});
  const mesh = new THREE.InstancedMesh(g, m, list.length), M = new THREE.Matrix4();
  list.forEach((f, i) => mesh.setMatrixAt(i, M.makeScale(f.w, f.h, f.w).setPosition(f.x, f.y, f.z)));
  mesh.frustumCulled = false; mesh.renderOrder = order; return mesh;
}
export const makeFires = (list, uniforms) => billboards(list, `vec2 p=vec2(vUv.x*2.-1.,vUv.y); float q=n(vec2(p.x*2.2+vP,p.y*2.6-t*2.6+vP))*.65+n(vec2(p.x*5.+vP,p.y*5.5-t*4.4))*.35;
 p.x+=(q-.5)*.75*p.y; float body=1.-smoothstep(.0,1.,abs(p.x)/(.78*pow(1.-p.y,.62)+.001)); float f=body*(1.25-p.y*.95)+(q-.5)*1.15*(.35+p.y); f*=smoothstep(0.,.06,vUv.y)*smoothstep(1.,.8,vUv.y)*smoothstep(1.,.8,abs(vUv.x*2.-1.));
 float s=smoothstep(.16,.32,f); if(s<.01) discard; vec3 c=mix(vec3(.85,.10,.015),vec3(1.,.38,.05),smoothstep(.2,.5,f)); c=mix(c,vec3(1.,.82,.36),smoothstep(.52,.88,f));
 gl_FragColor=vec4(c*c*1.15,s*.95);`, 'vec3 lean=vec3(0.);', '1.', uniforms);
export const makeSmoke = (list, uniforms) => billboards(list, `float y=vUv.y; float x=vUv.x*2.-1.; x+=(n(vec2(y*4.-t*.16,vP))-.5)*.9*y; float q=n(vec2(x*1.6+vP,y*7.-t*.33))*.6+n(vec2(x*3.6+vP,y*15.-t*.55))*.4;
 float a=(1.-smoothstep(.2,1.,abs(x)/(.35+.6*y)))*smoothstep(0.,.05,y)*pow(1.-y,1.25)*smoothstep(.15,.75,q+.12*(1.-y)); a*=smoothstep(3.,14.,vD)*smoothstep(1.,.82,abs(vUv.x*2.-1.));
 gl_FragColor=vec4(mix(vec3(.30,.20,.17),vec3(.42,.30,.33),y),a*.85);`, 'float k=position.y*position.y; vec3 lean=vec3(k*hh*.22+sin(t*.2+vP+position.y*3.)*k*1.5,0.,k*hh*-.05);', '(.45+.9*position.y)', uniforms, 4);

export function makeWater(uniforms) {
  return new THREE.ShaderMaterial({ uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: 'varying vec2 vUv; void main(){vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `uniform float t; varying vec2 vUv; ${NOISE} void main(){ // uv.x<2: falling stream; uv.x>=2: pool, uv-2 = metres/4
 vec3 c; float a; if(vUv.x<1.5){ float s=n(vec2(vUv.x*9.,vUv.y*2.2-t*3.4))*.6+n(vec2(vUv.x*22.,vUv.y*5.-t*6.))*.4; c=mix(vec3(.13,.36,.42),vec3(.95,.93,.86),smoothstep(.3,.75,s)); a=.55+.4*s; a*=smoothstep(0.,.14,vUv.x)*smoothstep(1.,.86,vUv.x); }
 else { vec2 p=(vUv-2.-4.)*4.; float d=length(p-vec2(0.,-.8)); float r=sin(d*6.-t*7.)*exp(-d*.55); float w=n(p*1.7+t*.4)*.5+n(p*3.7-t*.6)*.5; c=mix(vec3(.05,.20,.24),vec3(.30,.50,.52),w*.7+r*.25); c+=vec3(1.,.62,.32)*smoothstep(.62,.8,w+r*.2)*.55; c=mix(c,vec3(.9,.92,.88),smoothstep(1.1,.2,d+w*.8)); a=.9; }
 gl_FragColor=vec4(c*.8,a);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 }` });
}
export function makeGrass(spots, uniforms, rng) {
  const p = [], c = [], N = []; for (let i = 0; i < 6; i++) { const a = i * 1.05 + 0.3, x = Math.cos(a), z = Math.sin(a), l = 0.28 + 0.2 * ((i * 7) % 3) / 2, h = 0.75 + 0.25 * ((i * 5) % 4) / 3; p.push(x * 0.05 - z * 0.055, -0.12, z * 0.05 + x * 0.055, x * 0.05 + z * 0.055, -0.12, z * 0.05 - x * 0.055, x * l, h, z * l); c.push(0.42, 0.42, 0.42, 0.42, 0.42, 0.42, 1.15, 1.1, 0.9); for (let k = 0; k < 3; k++) N.push(0, 1, 0); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  m.onBeforeCompile = s => { s.uniforms.t = uniforms.t; s.vertexShader = 'uniform float t;\n' + s.vertexShader.replace('#include <begin_vertex>', `vec3 transformed=position; float bend=max(0.,position.y); vec3 ip=instanceMatrix[3].xyz; transformed.x+=bend*bend*(sin(t*1.7+ip.x*.35+ip.z*.2)*.16+sin(t*4.1+ip.x*1.7)*.05+.1);`).replace('#include <beginnormal_vertex>', 'vec3 objectNormal=vec3(0.,1.,0.);').replace('#include <defaultnormal_vertex>', 'vec3 transformedNormal=normalMatrix*vec3(0.,1.,0.);'); s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', 'vec3 normal=normalize(vNormal); vec3 nonPerturbedNormal=normal;'); };
  const mesh = new THREE.InstancedMesh(g, m, spots.length), M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), s = new THREE.Vector3(), col = new THREE.Color(), tones = [0x8f9a4e, 0x7d8a4a, 0xa89a55, 0xb7a062, 0x6f7f45].map(x => new THREE.Color(x));
  spots.forEach((o, i) => { const k = rng.range(0.5, 1.05) * o.s; mesh.setMatrixAt(i, M.compose(v.set(o.x, o.y, o.z), q.setFromEuler(e.set(0, rng() * 6.3, 0)), s.set(k * 1.25, k, k * 1.25))); mesh.setColorAt(i, col.copy(rng.pick(tones))); });
  mesh.receiveShadow = true; mesh.computeBoundingSphere(); return mesh;
}
export function makeGulls(n) {
  const g = new THREE.BufferGeometry(), p = [], c = [], t = (a, col) => { p.push(...a); for (let i = 0; i < 3; i++) c.push(...col); };
  for (const s of [-1, 1]) { t([0, 0, 0.16, 0, 0, -0.14, s * 0.55, 0.3, 0.04], [1, 0.97, 0.9]); t([s * 0.55, 0.3, 0.12, s * 0.5, 0.29, -0.1, s * 1.15, 0.12, -0.18], [0.55, 0.55, 0.6]); t([s * 0.07, 0, 0, 0, 0.02, 0.45, 0, 0.0, -0.45], [1, 0.95, 0.88]); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  const mesh = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }), n); mesh.frustumCulled = false;
  const birds = []; for (let i = 0; i < n; i++) birds.push({ r: 14 + (i * 7.3) % 26, h: 20 + (i * 5.1) % 20, a: i * 2.1, w: (i % 2 ? 1 : -1) * (0.16 + (i % 4) * 0.03), cx: ((i * 13) % 40) - 20, cz: 45 + (i * 17) % 60, f: 4 + i % 3 });
  const M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YXZ'), v = new THREE.Vector3(), s = new THREE.Vector3();
  mesh.userData.update = el => { for (let i = 0; i < n; i++) { const b = birds[i], a = b.a + el * b.w, glide = Math.sin(el * 0.7 + i * 2) > 0.1 ? 1 : 0.25; e.set(0, -a + (b.w > 0 ? 0 : Math.PI), b.w > 0 ? -0.35 : 0.35); M.compose(v.set(b.cx + Math.cos(a) * b.r, b.h + Math.sin(el * 0.5 + i) * 1.6, b.cz + Math.sin(a) * b.r), q.setFromEuler(e), s.set(1.15, 0.6 + Math.sin(el * b.f + i) * 1.6 * glide, 1.15)); mesh.setMatrixAt(i, M); } mesh.instanceMatrix.needsUpdate = true; };
  return mesh;
}
