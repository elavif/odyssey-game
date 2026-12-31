// Building blocks for Troy: walls with openings, windows, cloth, and the shared materials. Extends the props geometry kit.
import * as THREE from 'three';
import { Kit } from '../world/props-kit.js';
export { makeRng } from '../world/props-kit.js';

export const C = {
  plaster: [0xd9a35c, 0xe6d2a4, 0xc87c50, 0xe9dcc0, 0xcf9a72, 0xb9824f, 0xdcb679, 0xd8c09a, 0xbf6a48],
  stone: 0xb7a487, stone2: 0x93836d, stone3: 0xcbb898, wood: 0x83593a, wood2: 0x684630, wood3: 0x9a7048, dark: 0x1b1310, room: 0x30221a,
  roof: 0xb08a5e, clay: 0xb0603a, clay2: 0x8a4429, black: 0x2a1d18, bronze: 0xc98f42, gold: 0xe8b84e, red: 0x9e2f22, blue: 0x2f5f86, cream: 0xead9b4,
  paint: [0x8c3426, 0x3f6d78, 0x6f4a2d, 0xa9743a, 0x54683c, 0x7a5236], cloth: [0xe9dcc0, 0xc9822f, 0xa23a27, 0xd9b56a, 0xe2cfa6, 0x7c3b2c, 0x5f7f7a, 0xcf9b4a],
  lamp: 0xffa03c, leaf: [0x7f9c4c, 0x94ad55, 0x688a44],
};

export class CityKit extends Kit {
  constructor(seed) { super(seed); this.glowR = 1; }
  /** quad, counter-clockwise seen from the front */
  quad(a, b, c, d, color, o = {}) { this.tris([...a, ...b, ...c, ...a, ...c, ...d], color, o); }
  /** rectangle [x0,x1]x[y0,y1] at depth z facing +z, minus the holes */
  panel(x0, x1, y0, y1, z, holes, color, o = {}) {
    const hs = holes.filter(h => h.x1 > x0 && h.x0 < x1 && h.y1 > y0 && h.y0 < y1), cut = (a, b, k0, k1) => [...new Set([a, b, ...hs.flatMap(h => [h[k0], h[k1]])])].filter(v => v >= a && v <= b).sort((p, q) => p - q);
    const xs = cut(x0, x1, 'x0', 'x1'), ys = cut(y0, y1, 'y0', 'y1'), out = [];
    for (let j = 0; j < ys.length - 1; j++) for (let i = 0; i < xs.length - 1; i++) {
      const cx = (xs[i] + xs[i + 1]) / 2, cy = (ys[j] + ys[j + 1]) / 2;
      if (hs.some(h => cx > h.x0 && cx < h.x1 && cy > h.y0 && cy < h.y1)) continue;
      const A = xs[i], B = xs[i + 1], E = ys[j], F = ys[j + 1]; out.push(A, E, z, B, E, z, B, F, z, A, E, z, B, F, z, A, F, z);
    }
    if (out.length) this.tris(out, color, { vary: 0, facet: 0, ...o });
  }
  /** horizontal version: [x0,x1]x[z0,z1] at height y facing up; holes in {x0,x1,y0,y1} with y = z */
  slab(x0, x1, z0, z1, y, holes, color, o) { this.at(0, y, 0, 0, () => this.panel(x0, x1, -z1, -z0, 0, holes.map(h => ({ x0: h.x0, x1: h.x1, y0: -h.y1, y1: -h.y0 })), color, o), -Math.PI / 2); }
  /** the inside of an opening: jambs, sill, ceiling, back; colours (side, back) */
  recess(h, z, depth, side, back, o = {}) {
    const { x0, x1, y0, y1 } = h, q = z - depth, m = { vary: 0, facet: 0, ...o };
    this.quad([x0, y0, z], [x0, y0, q], [x0, y1, q], [x0, y1, z], side, m); this.quad([x1, y0, q], [x1, y0, z], [x1, y1, z], [x1, y1, q], side, m);
    this.quad([x0, y0, z], [x1, y0, z], [x1, y0, q], [x0, y0, q], o.floor || side, m); if (!o.open) this.quad([x0, y1, q], [x1, y1, q], [x1, y1, z], [x0, y1, z], side, m);
    if (back !== null) this.quad([x0, y0, q], [x1, y0, q], [x1, y1, q], [x0, y1, q], back, m);
  }
  /** soft light on the wall around a flame or window */
  halo(x, y, z, w, h, power = 1) {
    const p = this.rng() * 50, c = new THREE.Color(1, 0.5, 0.17).multiplyScalar(0.34 * power).getHex(THREE.LinearSRGBColorSpace), uv = [];
    for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) uv.push(u, v);
    this.tris([x - w, y - h, z, x + w, y - h, z, x + w, y + h, z, x - w, y - h, z, x + w, y + h, z, x - w, y + h, z], c, { mat: 'glow', vary: 0, facet: 0, uv }); void p;
  }
  lampColor(k = 1) { return new THREE.Color(1.0, 0.47 * (0.9 + 0.25 * this.rng()), 0.15).multiplyScalar(k).getHex(THREE.LinearSRGBColorSpace); }
  /** glowing triangles that flicker together */
  lit(fn) { const p = this.rng() * 40, t = this.tris; this.tris = (a, c, o = {}) => t.call(this, a, c, { ...o, mat: 'win', vary: 0, facet: 0, uv: Array.from({ length: a.length / 3 * 2 }, (_, i) => i % 2 ? 0 : p) }); fn(); this.tris = t; }
  flame(x, y, z, s) { this.lit(() => { for (const [k, c] of [[1, null], [0.5, 0xffc860]]) { const g = new THREE.LatheGeometry([[0, -0.05], [0.05, 0.01], [0.042, 0.07], [0.016, 0.15], [0, 0.21]].map(p => new THREE.Vector2(p[0] * k * s, p[1] * k * s)), 6); g.translate(x, y, z + (c ? 0.035 * s : 0)); this.geo(g, c || ((a, b) => b > y + 0.1 * s ? 0xf05a10 : 0xff9420)); } }); }
  /** window in a wall at z; h = hole rectangle (cut it out of the panel as well unless flat) */
  window(h, z, { lit = false, shutter = null, flat = false, bars = 1 } = {}) {
    const w = h.x1 - h.x0, H = h.y1 - h.y0, cx = (h.x0 + h.x1) / 2, d = flat ? -0.015 : 0.2, R = this.rng;
    if (lit) { this.lit(() => { if (!flat) this.recess(h, z, d, this.lampColor(0.42), null); this.quad([h.x0, h.y0, z - d], [h.x1, h.y0, z - d], [h.x1, h.y1, z - d], [h.x0, h.y1, z - d], (x, y) => this._lc || (this._lc = this.lampColor(0.95))); this._lc = 0; }); this.halo(cx, h.y0 + H * 0.45, z + 0.03, w * 1.7, H * 1.5, 0.8); }
    else if (flat) this.quad([h.x0, h.y0, z - d], [h.x1, h.y0, z - d], [h.x1, h.y1, z - d], [h.x0, h.y1, z - d], C.dark, { vary: 0 });
    else this.recess(h, z, d, C.room, C.dark);
    const wood = R() < 0.5 ? C.wood : C.wood2;
    this.fbox(cx, h.y1 + 0.07, z + 0.02, w + 0.34, 0.14, 0.16, wood); this.fbox(cx, h.y0 - 0.04, z + 0.03, w + 0.2, 0.08, 0.18, flat ? C.stone2 : C.stone3);
    const zb = flat ? z + 0.03 : z - 0.09; for (let i = 1; i <= bars; i++) this.fbox(h.x0 + w * i / (bars + 1), h.y0 + H / 2, zb, 0.05, H, 0.05, C.wood2, { skip: [2, 3, 5] }); if (bars) this.fbox(cx, h.y0 + H * 0.52, zb, w, 0.05, 0.05, C.wood2, { skip: [0, 1, 5] });
    if (shutter !== null) for (const s of [-1, 1]) this.at(cx + s * w / 2, h.y0, z + 0.03, s * -(0.12 + R() * 0.35), () => { const q = w * 0.5; for (let i = 0; i < 2; i++) this.fbox(s * q * (i + 0.5) / 2, H / 2, 0, q / 2 - 0.015, H, 0.04, shutter, { vary: 0.14 }); for (const y of [0.2, 0.8]) this.fbox(s * q / 2, H * y, 0.03, q * 0.94, 0.06, 0.03, C.wood2, { skip: [0, 1, 3, 5] }); });
  }
  /** hanging cloth from (x0,y) to (x1,y), length l, in the local xy plane; sways in the wind */
  cloth(x0, x1, y, l, z, color, { stripe = null, n = 4, m = 2, hem = 0.06 } = {}) {
    const P = this.rng() * 20, pt = (i, j) => { const u = i / n, v = j / m; return [x0 + (x1 - x0) * u, y - l * v - (j === m ? Math.sin(u * 9 + P) * hem : 0), z + Math.sin(u * 7 + P) * 0.07 * v]; };
    for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { const w0 = j / m, w1 = (j + 1) / m; this.tris([...pt(i, j + 1), ...pt(i + 1, j + 1), ...pt(i + 1, j), ...pt(i, j + 1), ...pt(i + 1, j), ...pt(i, j)], stripe !== null && (stripe.row ? j : i) % 2 ? stripe.c ?? stripe : color, { mat: 'cloth', vary: 0.03, uv: [w1, P, w1, P, w0, P, w1, P, w0, P, w0, P] }); }
  }
  /** box fixed to a wall: without the faces nobody sees. skip lists faces: 0 +x, 1 -x, 2 top, 3 bottom, 4 front, 5 back */
  fbox(x, y, z, w, h, d, color, o = {}) {
    const g = new THREE.BoxGeometry(w, h, d).toNonIndexed(), a = g.attributes.position.array, s = o.skip || [5], q = []; g.dispose();
    for (let f = 0; f < 6; f++) if (!s.includes(f)) for (let i = f * 18; i < f * 18 + 18; i++) q.push(a[i] + [x, y, z][i % 3]);
    if (o.jit) for (let i = 0; i < q.length; i += 3) { const v = Math.sin(q[i] * 91.7 + q[i + 1] * 37.1) * 4375.85; q[i + 1] += (v - Math.floor(v) - 0.5) * o.jit; q[i + 2] += (v * 7 - Math.floor(v * 7) - 0.5) * o.jit; }
    this.tris(q, color, o);
  }
  leaf(x, y, z, s, color) { const R = this.rng, a = R() * 6.3, b = R() * 6.3, d = s * 0.5; this.tris([x, y + s * 0.5, z, x + Math.cos(a) * d, y - s * 0.3, z + Math.abs(Math.sin(a)) * d * 0.7, x + Math.cos(b) * d, y - s * 0.15 * R(), z + Math.abs(Math.sin(b)) * d * 0.4], color, { mat: 'cloth', vary: 0.2, uv: [0.05, a, 0.18, a, 0.18, a] }); }
}

/** Materials share one time uniform. */
export function cityMaterials() {
  const t = { value: 0 };
  const noise = `
    float cH(vec3 p){ p=fract(p*0.3183099+.1); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
    float cN(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.-2.*f);
      return mix(mix(mix(cH(i),cH(i+vec3(1,0,0)),f.x),mix(cH(i+vec3(0,1,0)),cH(i+vec3(1,1,0)),f.x),f.y),mix(mix(cH(i+vec3(0,0,1)),cH(i+vec3(1,0,1)),f.x),mix(cH(i+vec3(0,1,1)),cH(i+vec3(1,1,1)),f.x),f.y),f.z); }`;
  const solid = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0 });
  solid.onBeforeCompile = s => { // hand-trowelled unevenness of tone, so that walls are not blank up close
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vCity;').replace('#include <project_vertex>', '#include <project_vertex>\nvCity=(modelMatrix*vec4(transformed,1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vCity;' + noise)
      .replace('#include <color_fragment>', '#include <color_fragment>\nfloat cq=cN(vCity*vec3(.9,.55,.9)); float cr=cN(vCity*vec3(4.5,3.2,4.5)); diffuseColor.rgb*=.8+.26*cq+.16*cr; diffuseColor.rgb*=mix(vec3(1.),vec3(1.05,.95,.84),smoothstep(.55,.8,cq));');
  };
  const cloth = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide });
  cloth.onBeforeCompile = s => {
    s.uniforms.uT = t; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 uv0; uniform float uT;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nfloat cw=uv0.x*uv0.x*.16; transformed.x+=sin(uT*1.3+uv0.y+position.z*.7)*cw; transformed.z+=sin(uT*1.7+uv0.y*2.+position.x*.8)*cw;');
  };
  const win = new THREE.MeshBasicMaterial({ vertexColors: true });
  win.onBeforeCompile = s => { s.uniforms.uT = t; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 uv0; uniform float uT;')
    .replace('#include <color_vertex>', '#include <color_vertex>\nvColor.rgb*=1.25*(.9+.07*sin(uT*7.3+uv0.x*3.)+.06*sin(uT*3.1+uv0.x*7.)*sin(uT*11.+uv0.x));'); };
  const glow = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uT: t }, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
    vertexShader: 'attribute vec3 color; attribute vec2 uv0; varying vec2 q; varying vec3 c; varying float d; uniform float uT; void main(){ q=uv0; c=color*(.93+.07*sin(uT*5.+position.x+position.z)); vec4 p=modelViewMatrix*vec4(position,1.); d=-p.z; gl_Position=projectionMatrix*p; }',
    fragmentShader: 'varying vec2 q; varying vec3 c; varying float d; void main(){ float r=max(0.,1.-length(q)); gl_FragColor=vec4(c*r*r*exp(-d*.012),1.); \n#include <colorspace_fragment>\n}' });
  return { t, solid, fine: solid, cloth, win, glow };
}
/** Turn the kit's buckets into meshes. */
export function buildMeshes(K, M, group) {
  let triangles = 0;
  for (const b of K.buckets.values()) {
    const g = K.build(b); if (g.attributes.uv) { g.setAttribute('uv0', g.attributes.uv); g.deleteAttribute('uv'); }
    const m = new THREE.Mesh(g, M[b.mat]); m.name = 'city:' + b.region + ':' + b.mat; triangles += b.pos.length / 9;
    m.castShadow = b.mat === 'solid' || b.mat === 'cloth'; m.receiveShadow = b.mat !== 'win' && b.mat !== 'glow'; if (b.mat === 'glow') { m.renderOrder = 2; g.deleteAttribute('normal'); }
    if (b.mat === 'cloth') g.boundingSphere.radius += 0.3;
    m.matrixAutoUpdate = false; group.add(m);
  }
  K.buckets.clear(); return triangles;
}
