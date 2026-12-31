// Ground of Troy: one draw call. The height comes from layout.heightAt; what lies on it (slabs, earth, grass, ruts, spilled wine
// and grain, the steps of the ramp) is drawn in the fragment shader, guided by two small painted maps.
import * as THREE from 'three';
import { heightAt, STREETS, BLOCKS, BASE } from './layout.js';

export const HASH = /* glsl */`float h1(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}`;
const X0 = -64, W = 128, Z0 = -176, D = 288;                 // area of the street map
const A0 = -24, AW = 48, AZ = -22, AD = 48;                  // area of the feast map (agora)
const rnd = seed => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c.getContext('2d', { willReadFrequently: false }); };
const texture = g => { const t = new THREE.CanvasTexture(g.canvas); t.flipY = false; t.anisotropy = 4; t.colorSpace = THREE.NoColorSpace; return t; };

/** red: paved, green: grass, blue: shade and dirt along the foot of the walls */
function streetMap() {
  const g = canvas(1024, 2048), sx = 1024 / W, sz = 2048 / D, r = rnd(77);
  g.setTransform(sx, 0, 0, sz, -X0 * sx, -Z0 * sz);
  g.fillStyle = '#0f0'; g.fillRect(X0, Z0, W, D);
  g.fillStyle = '#000'; g.fillRect(-57, -167, 114, 239);
  const paved = new Set(['agora', 'gateStreet', 'gateCourt', 'gateway', 'mainStreet', 'market', 'ramp', 'court']);
  g.fillStyle = '#f00'; for (const s of STREETS) if (paved.has(s.name)) g.fillRect(s.x0 - 0.4, s.z0 - 0.4, s.x1 - s.x0 + 0.8, s.z1 - s.z0 + 0.8);
  // paving that has gone: mostly where alleys meet the squares
  g.fillStyle = '#000';
  const blob = (x, z, a) => { g.beginPath(); for (let i = 0; i <= 12; i++) { const t = i / 12 * Math.PI * 2, q = a * (0.65 + r() * 0.6); g.lineTo(x + Math.cos(t) * q * 1.3, z + Math.sin(t) * q); } g.fill(); };
  for (const [x, z, a] of [[-21.5, 3, 2.6], [21.5, -7, 2.6], [-17.5, -81, 2.4], [17.5, -81, 2.4], [-5.6, -40, 1.7], [5.6, -40, 1.7], [-20, 22, 2], [19, 21, 1.6], [4.6, 29, 1.1], [-5, 47, 1.2], [5, -25, 1], [-5, -56, 1], [-3, 73, 3], [3, 73, 3], [15, -63, 1.6], [-16, -74, 1.4]]) blob(x, z, a);
  // the trodden way outside the gate, wide at the gate and narrowing
  g.beginPath(); g.moveTo(-13, 70); g.lineTo(13, 70); g.quadraticCurveTo(8, 84, 6, 100); g.lineTo(5.5, 114); g.lineTo(-5.5, 114); g.lineTo(-7, 98); g.quadraticCurveTo(-9, 84, -13, 70); g.fill();
  g.fillStyle = '#0f0'; for (let i = 0; i < 26; i++) blob((r() < 0.5 ? -1 : 1) * (6.5 + r() * 5), 78 + r() * 34, 0.3 + r() * 0.7);
  // soft dark foot of the walls
  g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 9; i++) { const e = 1.5 * ((9 - i) / 9) ** 1.5; g.fillStyle = 'rgb(0,0,26)'; for (const b of BLOCKS) g.fillRect(b.x - b.hx - e, b.z - b.hz - e, (b.hx + e) * 2, (b.hz + e) * 2); }
  return texture(g);
}

/** what the feast left in the agora. red: wine, green: grain, blue: leaves and petals */
function feastMap() {
  const g = canvas(1024, 1024), s = 1024 / AW, r = rnd(4321);
  g.fillStyle = '#000'; g.fillRect(0, 0, 1024, 1024); g.setTransform(s, 0, 0, s, -A0 * s, -AZ * s); g.globalCompositeOperation = 'lighter';
  const splash = (x, z, a, c, run) => {
    g.fillStyle = c; g.beginPath(); for (let i = 0; i < 18; i++) { const t = i / 18 * Math.PI * 2, q = a * (0.6 + r() * 0.55); g.lineTo(x + Math.cos(t) * q, z + Math.sin(t) * q * 0.8); } g.fill();
    for (let i = 0; i < 26; i++) { const t = r() * 6.3, q = a * (1 + r() * r() * 1.8), k = 0.03 + r() * 0.09; g.beginPath(); g.arc(x + Math.cos(t) * q, z + Math.sin(t) * q, k, 0, 7); g.fill(); }
    if (run) { g.strokeStyle = c; g.lineWidth = 0.12; g.beginPath(); g.moveTo(x, z); let u = x, v = z; for (let i = 0; i < 9; i++) { u += run[0] + (r() - 0.5) * 0.35; v += run[1] + (r() - 0.5) * 0.35; g.lineTo(u, v); } g.stroke(); }
  };
  splash(-8, 8.5, 0.9, '#f00', [0.3, 0.25]); splash(9, 13, 1.1, '#f00', [-0.25, 0.3]); splash(12.5, -4.5, 0.8, '#f00', [0.1, 0.35]); splash(-15, -4, 0.7, '#f00', [0.35, 0]); splash(5.5, -14, 0.8, '#f00', [0, 0.3]); splash(-6, -9, 0.5, '#f00');
  g.fillStyle = '#0f0';
  for (const [x, z, a] of [[-14.5, -11.5, 1.2], [16, 5, 1.0], [-6, 17, 0.8], [8, -10, 0.7]]) { splash(x, z, a * 0.7, '#0f0'); for (let i = 0; i < 420; i++) { const t = r() * 6.3, q = a * (0.5 + r() * r() * 2.6), k = 0.025 + r() * 0.03; g.beginPath(); g.arc(x + Math.cos(t) * q, z + Math.sin(t) * q * 0.8, k, 0, 7); g.fill(); } }
  g.fillStyle = '#00f'; // petals and olive leaves, thickest round the horse and along the way it came
  for (let i = 0; i < 1500; i++) { const near = i < 950, t = r() * 6.3, q = 2.4 + r() * r() * 8; const x = near ? Math.cos(t) * q : (r() - 0.5) * 9, z = near ? 4 + Math.sin(t) * q * 1.25 : 10 + r() * 14; g.save(); g.translate(x, z); g.rotate(r() * 6.3); g.fillRect(-0.055, -0.03, 0.11, 0.06); g.restore(); }
  return texture(g);
}

function groundGeometry() {
  const pos = [], idx = [], grid = (xs, zs, h, skip) => {
    const b = pos.length / 3; for (const z of zs) for (const x of xs) pos.push(x, h(x, z), z);
    for (let j = 0; j < zs.length - 1; j++) for (let i = 0; i < xs.length - 1; i++) { if (skip?.((xs[i] + xs[i + 1]) / 2, (zs[j] + zs[j + 1]) / 2)) continue; const a = b + j * xs.length + i, c = a + xs.length; idx.push(a, c, a + 1, a + 1, c, c + 1); }
  };
  const zs = [-172, -146, -112]; for (let z = -111; z < -92.7; z += 0.4) zs.push(z); zs.push(-92, -40, 24, 72);
  grid([-62, -20, 20, 62], zs, heightAt);
  // the plain round the city: flat where the army stands, rolling farther off
  const line = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => a + (b - a) * i / n), X = [...line(-420, -62, 14), ...line(-62, 62, 12).slice(1), ...line(62, 420, 14).slice(1)], Z = [...line(-420, -172, 8), ...line(-172, 72, 12).slice(1), ...line(72, 100, 3).slice(1), ...line(100, 520, 20).slice(1)];
  const roll = (x, z) => { const out = Math.max(Math.abs(x) - 62, z - 100, -172 - z, 0), k = Math.min(1, out / 60); return heightAt(x, z) + k * (Math.sin(x * 0.031 + 1) * Math.cos(z * 0.027) * 2.2 + Math.sin(x * 0.011 + z * 0.017) * 3 - 2.5); };
  grid(X, Z, roll, (x, z) => Math.abs(x) < 62 && z > -172 && z < 72);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}

const DECL = /* glsl */`varying vec3 vW; uniform sampler2D uStreet,uFeast,uNoise; vec2 gTilt; float gRough; ${HASH}
float nz(vec2 p){ return texture2D(uNoise,p/256.).r; }
// irregular slabs in courses: returns distance to the joint (m), a slab id and the position inside the slab
float slab(vec2 p, vec2 s, out vec2 id, out vec2 q){
  p.y+=(nz(p*1.1)-.5)*.10; float r=floor(p.y/s.y), x=p.x/s.x+h1(vec2(r,7.))*3., c=floor(x), b=c+.42*h1(vec2(c,r)); if(x<b){c-=1.; b=c+.42*h1(vec2(c,r));}
  float e=c+1.+.42*h1(vec2(c+1.,r)), fy=fract(p.y/s.y); id=vec2(c,r); q=vec2((x-b)/(e-b)*2.-1.,fy*2.-1.);
  return min(min(x-b,e-x)*s.x,min(fy,1.-fy)*s.y); }`;
const COLOR = /* glsl */`{
  vec2 P=vW.xz; vec2 suv=(P-vec2(${X0}.,${Z0}.))/vec2(${W}.,${D}.); vec3 M=texture2D(uStreet,suv).rgb; float far=length(vViewPosition), fw=max(fwidth(P.x),fwidth(P.y));
  float n0=nz(P*.35+9.), n1=nz(P*1.7), n2=nz(P*7.+30.), fine=1.-smoothstep(.03,.12,fw);
  float inCourt=step(P.y,-111.5), ramp=step(-111.5,P.y)*step(P.y,-92.6), street=step(abs(P.x),6.4)*(step(-60.,P.y)*step(P.y,-20.)+step(24.,P.y)*step(P.y,53.));
  // earth: packed, scuffed, with small stones
  vec3 earth=mix(vec3(.235,.165,.115),vec3(.40,.30,.21),n0*.55+n1*.45); earth*=.86+.28*n2; float peb=smoothstep(.72,.80,nz(P*9.3+77.))*smoothstep(.45,.7,nz(P*.9+20.)); earth=mix(earth,vec3(.40,.35,.29),peb*.5*fine); earth*=1.-.22*smoothstep(.45,.85,nz(P*vec2(2.1,.7)+61.));
  vec3 col=earth; gTilt=(vec2(nz(P*1.3+3.),nz(P*1.3+51.))-.5)*.34; gRough=.96;
  // grass, in tufts of two tones
  float gr=smoothstep(.42,.58,M.g+(n1-.5)*.7*step(.02,M.g)*step(M.g,.99)+(nz(P*.22)-.5)*.35*step(.5,M.g)*step(0.,40.-abs(P.x)));
  float tuft=nz(P*vec2(5.,2.6)+13.); vec3 grass=mix(vec3(.095,.125,.055),vec3(.26,.27,.12),tuft*.7+n0*.4-.1); col=mix(col,grass,gr); gTilt=mix(gTilt,(vec2(tuft,nz(P*4.+90.))-.5)*.9,gr);
  // slabs
  vec2 id,q; float e; vec2 sz=inCourt>.5?vec2(1.9,1.7):street>.5?vec2(1.25,.86):vec2(1.55,1.2);
  e=slab(P,sz,id,q); float idh=h1(id+vec2(3.,11.)), wear=nz(P*.13+40.);
  float hole=step(.945,h1(id+71.))*(1.-inCourt)*(1.-ramp);                                 // a slab here and there has gone
  float pave=smoothstep(.45,.55,M.r+(n1-.5)*.5*step(M.r,.97))*(1.-hole*smoothstep(.01,.05+fw,e+(n2-.5)*.06));
  vec3 stone=mix(vec3(.215,.205,.20),vec3(.43,.385,.32),idh*.75+.25*n1); stone=mix(stone,vec3(.36,.25,.19),step(.84,h1(id+5.))*.7); stone=mix(stone,vec3(.47,.44,.39)*(.8+.3*idh),inCourt*.8);
  stone*=mix(1.,.80+.36*n0,.9)*(.90+.2*n2); stone=mix(stone,stone*vec3(.70,.66,.62),smoothstep(.45,.8,wear)*.7);
  float jw=.022+.022*n1, joint=(1.-smoothstep(jw,jw+.02+fw,e))*mix(1.,.35,smoothstep(.04,.3,fw)); vec2 tilt=(vec2(h1(id+17.),h1(id+29.))-.5)*.17;
  vec2 bev=q*vec2(1.,1.)*(1.-smoothstep(.02,.11,e))*.5*fine; tilt+=bev+(vec2(n2,n1)-.5)*.10;
  vec2 cd=vec2(cos(idh*40.),sin(idh*40.)); float crack=(1.-smoothstep(.006,.012+fw,abs(dot(q*sz*.5,cd)+(nz(P*3.1)-.5)*.35+(nz(P*9.)-.5)*.08)))*step(.86,h1(id+43.))*fine*(1.-inCourt*.6); joint=max(joint,crack*.75); stone*=1.-.30*(1.-smoothstep(.03,.22,e))*(.4+n1);
  // ramp: broad low steps, drawn on the smooth slope
  if(ramp>.5){ float st=1.26, k=(-92.6-P.y)/st, f=fract(k)*st, i=floor(k); vec2 rid=vec2(floor(P.x/2.1+h1(vec2(i,2.))),i); idh=h1(rid); float rx=abs(fract(P.x/2.1+h1(vec2(i,2.)))-.5)*2.;
    stone=mix(vec3(.32,.295,.265),vec3(.44,.40,.345),idh)*(.88+.24*n0)*(.92+.16*n2); float riser=1.-smoothstep(.24,.26+fw,f), nose=smoothstep(.24,.26,f)*(1.-smoothstep(.33,.37+fw,f));
    stone*=mix(1.,.30,riser); stone*=1.+.55*nose; stone*=mix(1.,.62,smoothstep(.75,1.26,f)); joint=(1.-smoothstep(.975-fw,.99,rx))*0.+smoothstep(.98-fw,.995,rx)*.8; tilt=vec2((idh-.5)*.08,mix(-.12,.75,riser)); pave=1.; }
  vec3 grout=mix(vec3(.115,.090,.070),vec3(.125,.13,.075),smoothstep(.52,.72,n0)*(1.-inCourt)); vec3 pv=mix(stone,grout,joint);
  // gutters along both sides of the main street, crossed by cover slabs
  float gx=abs(abs(P.x)-5.05), inG=street*(1.-smoothstep(.19,.21+fw,gx))*step(.16,abs(fract(P.y/6.5)-.5)); float curb=street*smoothstep(.19,.21,gx)*(1.-smoothstep(.33,.35+fw,gx)); pv=mix(pv,stone*1.12,curb*.8);
  pv=mix(pv,vec3(.045,.05,.055),inG); gRough=mix(gRough,mix(.70+.16*n2,.95,joint),pave); gRough=mix(gRough,.22,inG*pave); tilt=mix(tilt,vec2(0.),inG);
  // two pale scars where the wheels of the horse were dragged in from the gate
  float rut=(1.-smoothstep(.10,.24,abs(abs(P.x+sin(P.y*.11)*.25)-1.8)))*step(6.,P.y)*smoothstep(.30,.6,n1+.18); pv=mix(pv,vec3(.46,.42,.37),rut*.5); col*=1.-rut*.35*(1.-gr*.4);
  col=mix(col,pv,pave); gTilt=mix(gTilt,tilt,pave);
  // the feast
  vec3 F=texture2D(uFeast,clamp((P-vec2(${A0}.,${AZ}.))/vec2(${AW}.,${AD}.),0.,1.)).rgb*step(abs(P.x),23.)*step(abs(P.y-2.),23.);
  float wine=smoothstep(.35,.6,F.r+(n2-.5)*.25); col=mix(col,vec3(.115,.012,.022),wine*.86); gRough=mix(gRough,.16,wine); gTilt*=1.-wine*.8;
  col=mix(col,mix(vec3(.42,.29,.10),vec3(.58,.43,.18),n2),smoothstep(.3,.6,F.g)); vec3 leaf=h1(floor(P*2.5))>.5?vec3(.36,.09,.075):h1(floor(P*2.5)+9.)>.4?vec3(.12,.17,.06):vec3(.50,.43,.34); col=mix(col,leaf,smoothstep(.25,.6,F.b)*.85);
  col*=1.-min(M.b*1.05,1.)*.52*(1.-gr); gTilt*=mix(1.,.25,smoothstep(12.,70.,far));
  diffuseColor.rgb=col; }`;

export function createGround(noise) {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0 });
  const U = { uStreet: { value: streetMap() }, uFeast: { value: feastMap() }, uNoise: { value: noise } };
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, U);
    s.vertexShader = 'varying vec3 vW;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vW=(modelMatrix*vec4(position,1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + DECL).replace('#include <color_fragment>', COLOR)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=gRough;').replace('#include <normal_fragment_maps>', 'normal=normalize(normal+(viewMatrix*vec4(gTilt.x,0.,gTilt.y,0.)).xyz);');
  };
  const mesh = new THREE.Mesh(groundGeometry(), mat); mesh.receiveShadow = true; mesh.name = 'troyGround'; mesh.frustumCulled = false; mesh.matrixAutoUpdate = false;
  return mesh;
}
export { BASE };
