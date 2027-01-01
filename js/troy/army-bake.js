// Turns real soldiers into cheap figures for the army: a few poses of each look are written into a texture (one texel per
// corner and pose), and the vertex shader blends two of them. Two levels of detail, one draw call each.
import * as THREE from 'three';
import { createSoldierModel, patchSoldierMaterial } from './soldierModel.js';
import { B, soldierGeometry } from './soldierModel-geo.js';

/** first pose of each clip; RUN.stride: metres per cycle; glow: torch flames; dark: how much of the cloth's colour shows */
export const RUN = { frames: 12, stride: 3, speed: 5.7, glow: { value: 1 }, dark: { value: 1 } }, CLIP = { run: 0, rally: 12, idle: 24, cheer: 26, guard: 28, strike: 29, die: 37 }, STRIKE = 8, FALL = 7;
const POSES = 44, WIDTH = 2048, CAP = 420;
const LOOKS = [['spearman', 1, 0, 4], ['spearman', 0, 0, 3], ['spearman', 3, 0, 3], ['swordsman', 2, 0, 2], ['swordsman', 1, 1, 1], ['archer', 0, 0, 1]]; // role, variant, torch, share
let cache = null;

const HEAD = /* glsl */`uniform highp sampler2D uPose; attribute vec4 iPlace, iPose;
vec3 posed(float f){ int i=int(f)*VERTS+gl_VertexID; return texelFetch(uPose,ivec2(i%${WIDTH},i/${WIDTH}),0).xyz; }
vec3 armyPos(){ float a=floor(iPose.x/64.), b=iPose.x-a*64.; vec3 p=mix(posed(a),posed(b),iPose.y)*iPose.z; float s=sin(iPlace.w), c=cos(iPlace.w); return vec3(p.x*c+p.z*s,p.y,p.z*c-p.x*s)+iPlace.xyz; }
`;
function patch(s, tex, verts, colour) {
  s.uniforms.uPose = { value: tex }; s.vertexShader = HEAD.replace('VERTS', verts) + s.vertexShader.replace('#include <begin_vertex>', 'vec3 transformed = armyPos();' + (colour ? ' vColor.rgb *= vColor.a > .25 && vColor.a < .75 ? 1. : iPose.w;' : '')).replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.,1.,0.);');
  if (colour) { patchSoldierMaterial(s); s.uniforms.uGlow = RUN.glow; s.uniforms.uDark = RUN.dark; s.fragmentShader = 'uniform float uGlow, uDark;\n' + s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb *= vColor.a > .25 ? 1. : uDark;').replace('3.2 * flm', '3.2 * flm * uGlow'); }
}

/** corners that share place, colour and bones are kept once (the faces are shaded flat anyway) */
function weld(geo) {
  const p = geo.attributes.position, c = geo.attributes.color, si = geo.attributes.skinIndex, sw = geo.attributes.skinWeight, map = new Map(), idx = new Uint16Array(p.count), from = [];
  for (let i = 0; i < p.count; i++) { let k = ''; for (let j = 0; j < 3; j++) k += Math.round(p.array[i * 3 + j] * 1e4) + ','; for (let j = 0; j < 4; j++) k += (c.array[i * 4 + j] >> 6) + ',' + si.array[i * 4 + j] + ',' + (sw.array[i * 4 + j] >> 8) + ','; let v = map.get(k); if (v === undefined) { map.set(k, v = from.length); from.push(i); } idx[i] = v; }
  return { idx, from };
}

function bakeLook([role, v, torch, share]) {
  const m = createSoldierModel({ faction: 'greek', role, seed: v }), M = new THREE.Matrix4(), bones = m.mesh.skeleton.bones, inv = m.mesh.skeleton.boneInverses, mats = bones.map(() => new THREE.Matrix4());
  const lods = [1, 2].map(lod => { const geo = soldierGeometry('greek', role, v, lod, !!torch).geometry, w = weld(geo), n = w.from.length; return { geo, ...w, n, data: new Uint16Array(WIDTH * Math.ceil(n * POSES / WIDTH) * 4), triangles: geo.attributes.position.count / 3 }; });
  const half = THREE.DataUtils.toHalfFloat, one = half(1); if (torch) m.setTorch(true);
  const grab = pose => {
    m.root.updateMatrixWorld(true); bones.forEach((b, i) => mats[i].multiplyMatrices(b.matrixWorld, inv[i])); if (torch) { let t = null; m.body.traverse(o => { if (o.isMesh && !o.isSkinnedMesh) t = o; }); if (t) mats[B.left].copy(t.matrixWorld); }
    for (const l of lods) { const p = l.geo.attributes.position.array, si = l.geo.attributes.skinIndex.array, sw = l.geo.attributes.skinWeight.array;
      for (let q = 0; q < l.n; q++) { const i = l.from[q], x = p[i * 3], y = p[i * 3 + 1], z = p[i * 3 + 2]; let X = 0, Y = 0, Z = 0, W = 0; for (let j = 0; j < 4; j++) { const w = sw[i * 4 + j]; if (!w) continue; const e = mats[si[i * 4 + j]].elements; X += w * (e[0] * x + e[4] * y + e[8] * z + e[12]); Y += w * (e[1] * x + e[5] * y + e[9] * z + e[13]); Z += w * (e[2] * x + e[6] * y + e[10] * z + e[14]); W += w; }
        const o = (pose * l.n + q) * 4; l.data[o] = half(X / W); l.data[o + 1] = half(Y / W); l.data[o + 2] = half(Z / W); l.data[o + 3] = one; } }
  };
  const s = { speed: RUN.speed, moveX: 0, moveZ: 1, yawRate: 0, alert: .5, guard: 0, action: null, t: 0, elapsed: 0, rally: 0, sneak: 0, search: 0, lookX: 0 }, run = base => { for (let i = 0; i < 40; i++) m.animate(s, .05); for (let k = 0; k < RUN.frames; k++) { m.gait.phase = (k / RUN.frames - s.speed * 1e-4 / m.gait.stride + 1) % 1; m.animate(s, 1e-4); grab(base + k); } };
  run(CLIP.run); RUN.stride = m.gait.stride; s.rally = 1; run(CLIP.rally);
  s.speed = s.moveZ = 0; s.alert = .15; s.rally = 0; for (let k = 0; k < 2; k++) { s.lookX = k ? .45 : -.35; for (let i = 0; i < 40; i++) m.animate(s, .05); grab(CLIP.idle + k); }
  s.lookX = 0; s.alert = .5; for (let k = 0; k < 2; k++) { s.rally = k ? 1 : .72; for (let i = 0; i < 40; i++) m.animate(s, .05); grab(CLIP.cheer + k); }
  s.rally = 0; s.alert = 1; s.guard = .6; for (let i = 0; i < 40; i++) m.animate(s, .05); grab(CLIP.guard);
  const act = (name, time, first, n) => { s.action = name; for (let k = 0, t = 0; k < n; k++) { const to = k / (n - 1); while (t < to) { t = Math.min(to, t + .02 / time); s.t = t; s.elapsed += .02; m.animate(s, .02); } s.t = t; m.animate(s, .001); grab(first + k); } s.action = null; s.t = 0; };
  act(role === 'spearman' ? 'thrust' : 'slash', 1.1, CLIP.strike, STRIKE); for (let i = 0; i < 20; i++) m.animate(s, .05); act('die', 1.5, CLIP.die, FALL);
  m.dispose();
  return { role, share, torch: !!torch, lods: lods.map((l, li) => {
    const tex = new THREE.DataTexture(l.data, WIDTH, l.data.length / 4 / WIDTH, THREE.RGBAFormat, THREE.HalfFloatType); tex.needsUpdate = true;
    const g = new THREE.InstancedBufferGeometry(), pos = new Float32Array(l.n * 3), col = new Uint16Array(l.n * 4), src = l.geo.attributes; l.from.forEach((i, q) => { for (let j = 0; j < 3; j++) pos[q * 3 + j] = src.position.array[i * 3 + j]; for (let j = 0; j < 4; j++) col[q * 4 + j] = src.color.array[i * 4 + j]; });
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 4, true)); g.setIndex(new THREE.BufferAttribute(l.idx, 1)); g.instanceCount = 0;
    const a = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 4), 4).setUsage(THREE.DynamicDrawUsage), b = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 4), 4).setUsage(THREE.DynamicDrawUsage); g.setAttribute('iPlace', a); g.setAttribute('iPose', b);
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 1, metalness: 1 }); mat.onBeforeCompile = s => patch(s, tex, l.n, true); mat.customProgramCacheKey = () => 'troy-army' + l.n;
    const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.visible = false; mesh.name = `army:${role}${v}:${li}`;
    if (!li) { mesh.castShadow = true; mesh.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); mesh.customDepthMaterial.onBeforeCompile = s => patch(s, tex, l.n, false); mesh.customDepthMaterial.customProgramCacheKey = () => 'troy-army-d' + l.n; }
    return { mesh, a, b, count: 0, triangles: l.triangles, verts: l.n };
  }) };
}

export function bakeArmy() { return cache || (cache = LOOKS.map(bakeLook)); }
