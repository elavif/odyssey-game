// Sky, flames with their glow, smoke and embers: one draw call each, all movement in the shaders.
// uS = how far the fires of stage 0, 1 and 2 have grown (0..1).
import * as THREE from 'three';
import { FIRES, BLOCKS, heightAt } from './layout.js';
import { HASH } from './atmosphere-ground.js';

export function makeNoise() { // smooth random texture; one fetch = one octave of value noise with 1 unit = 1 texel
  const n = 256, d = new Uint8Array(n * n * 4); let s = 12345; for (let i = 0; i < d.length; i++) { s = (s * 16807) % 2147483647; d[i] = s >> 8 & 255; }
  const t = new THREE.DataTexture(d, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}
const NOISE = 'uniform sampler2D uNoise; float n(vec2 p){ vec2 i=floor(p),f=p-i; f=f*f*(3.-2.*f); return texture2D(uNoise,(i+f+.5)/256.).r; }\n';
const OUT = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n';
export const blockAt = (x, z) => BLOCKS.find(b => Math.abs(x - b.x) <= b.hx && Math.abs(z - b.z) <= b.hz);

export function makeSky(U) {
  const m = new THREE.ShaderMaterial({ uniforms: U, side: THREE.BackSide, depthWrite: false,
    vertexShader: 'varying vec3 vDir; void main(){ vDir=position; vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.); gl_Position=p.xyww; }',
    fragmentShader: HASH + NOISE + /* glsl */`varying vec3 vDir; uniform vec3 uMoon,uFog; uniform float t,uGlow,uFlash;
    void main(){ vec3 d=normalize(vDir); float h=max(d.y,0.), g=max(dot(d,uMoon),0.); vec2 az=normalize(d.xz+1e-5);
      vec3 c=mix(vec3(.050,.085,.20),vec3(.008,.014,.052),pow(h,.42)); c+=vec3(.05,.085,.17)*pow(g,5.)*.8;
      // stars and the milky way
      vec3 a=abs(d); vec2 s=a.y>max(a.x,a.z)?d.xz/a.y:a.x>a.z?d.yz/a.x+7.:d.xy/a.z+19.; float mw=exp(-pow(dot(d,normalize(vec3(.62,.28,-.55)))*4.2,2.)); mw*=.4+1.2*n(d.xy*8.+d.z*5.+30.)*n(d.zy*19.-d.x*11.+60.);
      c+=vec3(.040,.048,.085)*mw; float st=0.; for(int k=0;k<2;k++){ vec2 q=s*(k==0?46.:92.), i=floor(q), f=q-i-.5; float r=h1(i+float(k)*31.); vec2 o=(vec2(h1(i+3.),h1(i+8.))-.5)*.7; float b=step(k==0?.965:.945-.12*mw,r); st+=b*smoothstep(k==0?.11:.15,.02,length(f-o))*(k==0?1.:.45)*(.55+.9*h1(i+5.))*(.8+.2*sin(t*2.+r*400.)); }
      c+=vec3(.75,.85,1.)*st*.8*smoothstep(.02,.25,h)*(1.-.55*uGlow);
      // moon
      float ang=acos(min(g,1.)), R=.034, disc=smoothstep(R,R-.0022,ang); vec3 u=normalize(cross(uMoon,vec3(0.,1.,0.))), v=cross(u,uMoon); vec2 mp=vec2(dot(d,u),dot(d,v))/R; float mar=n(mp*1.7+5.)*.6+n(mp*3.6+1.)*.4;
      c=mix(c,vec3(1.9,1.95,1.9)*(1.-.42*smoothstep(.42,.68,mar))*(1.-.22*dot(mp,mp)),disc); c+=vec3(.30,.40,.62)*(exp(-ang*22.)*.75+exp(-ang*6.)*.20)*(1.-disc);
      // thin cloud, silver toward the moon; turning to smoke lit from below
      vec2 cu=d.xz/(h+.16); float f=n(cu*1.5+t*.012)*.55+n(cu*3.7-t*.02+9.)*.28+n(cu*9.+t*.03)*.17, den=smoothstep(.50-.16*uGlow,.80-.12*uGlow,f)*smoothstep(0.,.12,h);
      vec3 cl=mix(vec3(.030,.042,.095),vec3(.36,.43,.60),pow(g,9.)*(1.-.5*den)); cl+=vec3(.34,.062,.014)*uGlow*(.06+1.1*exp(-h*4.2))*(1.5-1.5*f)*(.75-.4*az.y); cl*=1.-.35*uGlow;
      c=mix(c,cl,den*(.62+.25*uGlow));
      // the burning city below
      float w=.55+.45*n(az*2.3+vec2(t*.05,0.)+20.)+.35*n(az*6.+vec2(h*6.-t*.12,40.)); w*=.80-.42*az.y; float rim=exp(-h*5.2);
      c*=1.-vec3(.45,.62,.85)*uGlow*exp(-h*1.1); c+=(vec3(.70,.165,.014)*exp(-h*7.5)*w+vec3(.080,.015,.007)*exp(-h*1.9))*uGlow; c+=vec3(1.,.42,.12)*uFlash*(.10+.6*rim);
      c=mix(uFog*1.15,c,smoothstep(-.02,.075,d.y)*(.86)+.14*step(0.,d.y));
      gl_FragColor=vec4(c,1.);${OUT}}` });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 20), m); sky.frustumCulled = false; sky.renderOrder = 1; sky.name = 'troySky'; return sky;
}

const rnd = seed => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
function quads(list, material, order) { // list of {x,y,z,w,h,seed,stage,type}
  const g = new THREE.InstancedBufferGeometry(), base = new THREE.PlaneGeometry(1, 1, 1, 6).translate(0, 0.5, 0); g.index = base.index; g.setAttribute('position', base.attributes.position); g.setAttribute('uv', base.attributes.uv);
  const a = new Float32Array(list.length * 4), b = new Float32Array(list.length * 4); list.forEach((f, i) => { a.set([f.x, f.y, f.z, f.seed], i * 4); b.set([f.w, f.h, f.stage, f.type || 0], i * 4); });
  g.setAttribute('aPos', new THREE.InstancedBufferAttribute(a, 4)); g.setAttribute('aInf', new THREE.InstancedBufferAttribute(b, 4)); g.instanceCount = list.length;
  const m = new THREE.Mesh(g, material); m.frustumCulled = false; m.renderOrder = order; return m;
}
const HEAD = /* glsl */`uniform float t; uniform vec3 uS; uniform float uHide; attribute vec4 aPos,aInf; varying vec2 vUv; varying vec4 vI; varying float vD;
 float grown(float st,float seed){ float g=st<.5?uS.x:st<1.5?uS.y:uS.z; return smoothstep(seed*.35,.65+seed*.35,g)*uHide; }
 vec3 side(){ return normalize(vec3(viewMatrix[0][0],0.,viewMatrix[2][0])); }`;

/** Flames (type 0) and round glows (type 1). */
export function makeFlames(U) {
  const list = [], r = rnd(99), add = (x, y, z, w, h, stage, type = 0) => list.push({ x, y, z, w, h, stage, type, seed: r() });
  for (const f of FIRES) {
    const b = f.roof && blockAt(f.x, f.z), y = f.y ?? (b ? b.top : heightAt(f.x, f.z));
    if (b) {
      add(f.x, y + f.size * 0.35, f.z, f.size * 6.5, f.size * 6.5, f.stage, 1);
      for (let i = 0; i < 9; i++) { // spread over the roof, highest in the middle, never past the edge
        const a = i * 2.4 + r(), q = i ? f.size * (0.3 + 0.75 * Math.sqrt(i / 9)) : 0, x = Math.max(b.x - b.hx + 0.6, Math.min(b.x + b.hx - 0.6, f.x + Math.cos(a) * q)), z = Math.max(b.z - b.hz + 0.6, Math.min(b.z + b.hz - 0.6, f.z + Math.sin(a) * q)), k = 1.15 - 0.6 * i / 9;
        add(x, y - 0.7, z, f.size * 1.05 * k, f.size * 1.3 * k * (0.8 + r() * 0.4), f.stage);
      }
    } else {
      const lift = f.lift ?? 0.12; add(f.x, y + lift + f.size * 0.45, f.z, f.size * 5, f.size * 5, f.stage, 1); add(f.x, y + lift, f.z, f.size * 0.95, f.size * 1.45, f.stage);
      if (f.size > 1.1) for (let i = 0; i < 3; i++) { const a = i * 2.1 + r(); add(f.x + Math.cos(a) * f.size * 0.38, y + lift, f.z + Math.sin(a) * f.size * 0.38, f.size * 0.6, f.size * 0.85, f.stage); }
    }
  }
  const m = new THREE.ShaderMaterial({ uniforms: U, transparent: true, premultipliedAlpha: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: HEAD + /* glsl */`void main(){ vUv=uv; vI=vec4(aPos.w*20.,aInf.xy,aInf.w); float g=grown(aInf.z,aPos.w); vec4 v;
      if(aInf.w>.5){ v=viewMatrix*vec4(aPos.xyz,1.); float k=min(aInf.x*.3,-v.z*.4); v.xy*=1.-k/max(-v.z,.1); v.z+=k; v.xy+=vec2(position.x*aInf.x,(position.y-.5)*aInf.y)*g*(1.-k/max(-v.z+k,.1)); vD=g*(.86+.14*sin(t*9.+vI.x)*sin(t*5.3+vI.x*2.)); }
      else { float hh=aInf.y*(.35+.65*g)*step(.01,g); v=viewMatrix*vec4(aPos.xyz+side()*position.x*aInf.x*(.5+.5*g)+vec3(position.y*position.y*hh*.12,position.y*hh,0.),1.); vD=g; }
      gl_Position=projectionMatrix*v; }`,
    fragmentShader: NOISE + /* glsl */`uniform float t; varying vec2 vUv; varying vec4 vI; varying float vD; void main(){
      if(vD<.01) discard;
      if(vI.w>.5){ float d=length(vUv*2.-1.), a=max(0.,1.-d); gl_FragColor=vec4(vec3(1.,.33,.07)*a*a*a*.36*vD*smoothstep(.34,.60,vUv.y),0.); }
      else { float P=vI.x; vec2 p=vec2(vUv.x*2.-1.,vUv.y); float q=n(vec2(p.x*2.2+P,p.y*2.8-t*2.6+P))*.62+n(vec2(p.x*5.+P,p.y*6.-t*4.6))*.38;
        p.x+=(q-.5)*.8*p.y; float body=1.-smoothstep(0.,1.,abs(p.x)/(.80*pow(max(1.-p.y,0.),.62)+.001)), f=body*(1.28-p.y*.95)+(q-.5)*1.25*(.35+p.y);
        f*=smoothstep(0.,.08,vUv.y)*smoothstep(1.,.8,vUv.y)*smoothstep(1.,.8,abs(vUv.x*2.-1.)); float s=smoothstep(.16,.30,f); if(s<.01) discard;
        vec3 c=mix(vec3(.80,.075,.01),vec3(1.7,.46,.05),smoothstep(.2,.48,f)); c=mix(c,vec3(2.4,1.45,.50),smoothstep(.50,.90,f)); s*=smoothstep(0.,.3,vD); gl_FragColor=vec4(c*s,s*.72); }${OUT}}` });
  m.forceSinglePass = true; const mesh = quads(list, m, 6); mesh.name = 'troyFlames'; return mesh;
}

/** Smoke columns, lit by their own fire at the foot and by the burning city farther up. */
export function makeSmoke(U) {
  const list = [], r = rnd(7);
  for (const f of FIRES) { const b = f.roof && blockAt(f.x, f.z), y = f.y ?? (b ? b.top : heightAt(f.x, f.z)); list.push({ x: f.x, y: y + f.size * 0.6, z: f.z, w: b ? f.size * 3.6 : f.size * 1.3, h: b ? 34 + f.size * 4 : f.size * 6.5, stage: f.stage, type: b ? 1 : 0, seed: r() }); }
  for (const [x, z, s, st] of [[-49, -38, 7, 2], [49, 14, 7, 2], [47, -98, 8, 2], [-46, 42, 6, 2], [-46, -150, 7, 2], [48, -46, 6, 1]]) list.push({ x, y: 6, z, w: s * 4, h: 70, stage: st, type: 1, seed: r() });
  const m = new THREE.ShaderMaterial({ uniforms: U, transparent: true, premultipliedAlpha: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: HEAD + /* glsl */`void main(){ vUv=uv; vI=vec4(aPos.w*20.,aInf.yz,aInf.w); float g=grown(aInf.z,aPos.w), y=position.y*(.25+.75*g), P=vI.x; vD=g;
      vec3 c=aPos.xyz+vec3(y*y*aInf.y*.30+sin(t*.17+P+y*3.)*y*aInf.x*.16,y*aInf.y,-y*y*aInf.y*.12)+side()*position.x*aInf.x*(.42+1.7*y); vec4 v=viewMatrix*vec4(c,1.); vI.y=-v.z; gl_Position=projectionMatrix*v; }`,
    fragmentShader: NOISE + /* glsl */`uniform float t,uGlow; uniform vec3 uFog; varying vec2 vUv; varying vec4 vI; varying float vD; void main(){
      if(vD<.01) discard; float y=vUv.y, x=vUv.x*2.-1., P=vI.x, big=vI.w; float sc=mix(4.,9.,big); x+=(n(vec2(y*5.-t*.16,P))-.5)*.7*y;
      vec2 k=vec2(x*1.9*(.5+y)+P,y*sc-t*mix(.8,.62,big)); float q=n(k)*.5+n(k*2.3+3.)*.32+n(k*5.1+vec2(0.,-t*.3))*.18;
      float a=(1.-smoothstep(.30,1.,abs(x)))*smoothstep(0.,.05,y)*pow(1.-y,.9)*smoothstep(mix(.24,.14,big),mix(.66,.50,big),q+.16*(1.-y)); a*=smoothstep(2.,12.,vI.y)*smoothstep(1.,.85,abs(vUv.x*2.-1.))*vD*mix(.42,.94,big); if(a<.004) discard;
      float lump=smoothstep(.35,.75,q), under=n(k+vec2(0.,.45))*.5+n(k*2.3+vec2(3.,.6))*.32+.09; float edge=clamp((q-under)*2.6+.5,0.,1.);                       // lit where the lump below is thinner
      vec3 c=mix(vec3(.010,.011,.018),mix(vec3(.075,.085,.125),vec3(.040,.032,.034),uGlow),lump*.8); c+=vec3(1.05,.27,.045)*exp(-y*mix(5.,8.5,big))*(.25+.9*edge)*mix(.5,1.,big); c+=vec3(.26,.045,.012)*uGlow*exp(-y*3.2)*(.12+1.2*edge*edge); c=mix(c,uFog*1.1,smoothstep(60.,260.,vI.y)*.6);
      gl_FragColor=vec4(c*a,a);${OUT}}` });
  m.forceSinglePass = true; const mesh = quads(list, m, 4); mesh.name = 'troySmoke'; return mesh;
}

/** Sparks over every fire, and a slow drift of embers round the player once the city burns. */
export function makeEmbers(U) {
  const p = [], a = [], r = rnd(31), one = (x, y, z, size, stage, kind) => { p.push(x, y, z); a.push(r(), size, stage, kind); };
  for (const f of FIRES) { const b = f.roof && blockAt(f.x, f.z), y = f.y ?? (b ? b.top : heightAt(f.x, f.z)); for (let i = 0, n = b ? 60 : 16; i < n; i++) one(f.x + (r() - 0.5) * f.size, y + f.size * 0.3, f.z + (r() - 0.5) * f.size, f.size, f.stage, 0); }
  for (let i = 0; i < 300; i++) one(r() * 44, r() * 13, r() * 44, 0, i < 60 ? 1 : 2, 1);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('aE', new THREE.Float32BufferAttribute(a, 4));
  const m = new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */`uniform float t,uPx,uHide; uniform vec3 uS,uFocus; attribute vec4 aE; varying float vA; void main(){ float s=aE.x, g=aE.z<.5?uS.x:aE.z<1.5?uS.y:uS.z; vec3 c; float sz;
      if(aE.w<.5){ float L=1.6+s*2.2+aE.y*.25, k=fract(t/L+s*17.); c=position+vec3(sin(t*1.3+s*40.+k*5.)*.35*aE.y*k+k*k*aE.y*1.1,k*aE.y*(1.7+1.6*fract(s*7.)),cos(t*1.1+s*60.+k*4.)*.35*aE.y*k); vA=(1.-k)*smoothstep(0.,.08,k); sz=.028+.012*aE.y; }
      else { vec3 q=position+vec3(t*(.7+s*.8)+sin(t*.6+s*50.)*1.2,sin(t*.4+s*30.)*.9+t*(.12+.25*s),sin(t*.5+s*70.)*1.2-t*.3); q.xz=mod(q.xz-uFocus.xz+22.,44.)-22.+uFocus.xz; q.y=mod(q.y,13.)+uFocus.y+.2; c=q; vec2 d=abs(q.xz-uFocus.xz); vA=smoothstep(22.,16.,max(d.x,d.y))*(.35+.65*pow(.5+.5*sin(t*(2.+s*3.)+s*90.),2.))*smoothstep(13.2,10.,q.y-uFocus.y); sz=.032+.022*fract(s*9.); }
      vec4 v=viewMatrix*vec4(c,1.); vA*=smoothstep(.1,1.,g)*uHide*smoothstep(.6,2.5,-v.z); float px=sz*uPx*projectionMatrix[1][1]/max(-v.z,.1); vA*=min(1.,px/1.6); gl_PointSize=vA<.01?0.:clamp(px,1.6,9.); gl_Position=vA<.01?vec4(2.,2.,2.,1.):projectionMatrix*v; }`,
    fragmentShader: `varying float vA; void main(){ float d=length(gl_PointCoord-.5)*2.; float a=smoothstep(1.,.2,d)*vA; gl_FragColor=vec4(vec3(1.7,.42,.06),a);${OUT}}` });
  const mesh = new THREE.Points(g, m); mesh.frustumCulled = false; mesh.renderOrder = 7; mesh.name = 'troyEmbers'; return mesh;
}
