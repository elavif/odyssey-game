// The crawl space inside the wooden horse. Light is baked into four numbers per vertex:
// x cool moonlight, y lamp, z light from the open hatch, w own light (gaps between the planks, flame).
// All shell faces look inward only, so the tunnel is invisible from outside.
import * as THREE from 'three';
import { HORSE } from './layout.js';
import { V, grainTexture } from './horse-kit.js';

export const FLOOR = HORSE.floorY, Z0 = -3.9, Z1 = 10.6, LAMP = V(0.98, FLOOR + 1.12, 3.65);
const HX = 0.6, HZ0 = 8.35, HZ1 = 10.05, clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
// cross-section: half width and height above the floor
const PROF = [[1.24, 0], [1.42, 0.22], [1.53, 0.5], [1.55, 0.8], [1.47, 1.1], [1.27, 1.42], [0.96, 1.68], [0.52, 1.85], [0, 1.9]];
export const halfWidth = h => { for (let i = 0; i < 8; i++) if (h <= PROF[i + 1][1]) { const a = PROF[i], b = PROF[i + 1]; return a[0] + (b[0] - a[0]) * (h - a[1]) / (b[1] - a[1]); } return 0; };
/** w: -1 left foot of the wall (-x), 0 ridge, 1 right foot */
const sect = (w, z) => { const t = (1 - Math.abs(w)) * 8, i = Math.min(7, Math.floor(t)), f = t - i, a = PROF[i], b = PROF[i + 1]; return V(Math.sign(w || 1) * (a[0] + (b[0] - a[0]) * f), FLOOR + a[1] + (b[1] - a[1]) * f, z); };
const axis = z => V(0, FLOOR + 0.85, z);
const MOON = V(0.62, -0.74, -0.2).normalize(); // from the south-west, high

/** slits that let the moon in: {a, b: ends on the shell, dir, end: length of the ray} */
export function makeSlits(R) {
  const out = [];
  const add = (w, z, dw, dz, k, tilt = 0) => {
    const a = sect(w - dw, z - dz), b = sect(w + dw, z + dz), d = MOON.clone().add(V(0, 0, tilt)).normalize(), c = a.clone().lerp(b, 0.5); let L = 0.12;
    while (L < 3.2) { const p = c.clone().addScaledVector(d, L), h = p.y - FLOOR; if (h < 0 || (Math.abs(p.x) > halfWidth(Math.max(h, 0)) && L > 0.3)) break; L += 0.04; }
    const hit = c.clone().addScaledVector(d, L); if (Math.abs(hit.x) < HX + 0.2 && hit.z > HZ0 - 0.3 && hit.z < HZ1 + 0.3) return; // would end in the air over the hatch
    out.push({ a, b, c, d, L, k, hit });
  };
  for (let z = -3.2, i = 0; z < 10.2; z += R.range(0.55, 0.95), i++) add(-R.range(0.12, 0.62), z, R.range(0.035, 0.075), 0.012, R.range(0.55, 1), R.range(-0.12, 0.12)); // across the tunnel: seen broadside
  for (let z = -2.8; z < 9.8; z += R.range(1.1, 1.8)) add(-R.range(0.1, 0.55), z, 0.004, R.range(0.14, 0.34), R.range(0.35, 0.7)); // along the planks
  return out;
}

export function buildBelly(g, slits) {
  const R = g.rng, front = z => clamp((z + 3.9) / 1.6, 0.35, 1);
  const light = (p, n, e) => {
    let cool = 0.17 + 0.05 * n.y; for (const s of slits) { const d2 = (p.x - s.hit.x) ** 2 + (p.y - s.hit.y) ** 2 + (p.z - s.hit.z) ** 2; if (d2 < 2.2) cool += s.k * 0.4 * Math.exp(-d2 / 0.34); }
    const l = V().subVectors(LAMP, p), d = l.length(); l.divideScalar(d); const lam = clamp(n.dot(l) * 0.75 + 0.25);
    const h = V(0, FLOOR - 0.5, 9.2).sub(p), dh = h.length(); h.divideScalar(dh); const up = clamp(n.dot(h) * 0.7 + 0.3) * clamp(-h.y * 1.6 + 0.25);
    const ao = clamp(0.5 + 0.5 * (halfWidth(clamp(p.y - FLOOR, 0, 1.89)) - Math.abs(p.x)) / 0.5 + n.y * 0.2, 0.45, 1) * front(p.z);
    e[0] = cool * ao; e[1] = lam * 1.5 / (0.35 + d * d * 0.85) * front(p.z); e[2] = up * 1.5 / (0.5 + dh * dh * 0.9); e[3] = 0;
  };
  const glow = (p, n, e) => { e[0] = e[1] = e[2] = 0; e[3] = 1; };
  g.extra = light; g.vary = 0.12;
  const WOOD = [0x9a7650, 0x846241, 0xa88259, 0x75563a, 0x8f6c49], DARK = 0x5d432e;
  const inward = c => axis(c.z).sub(c).setZ(0), rg = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => a + (b - a) * i / n);
  // shell and floor, with gaps between the planks
  const us = rg(-1, 1, 19), zs = rg(Z0, Z1, 40);
  g.boards(sect, us, zs, { cols: WOOD, inward: true, lift: [0, 0.018], gap: 0.034, len: [5, 9], out: inward, pegs: 0 });
  g.boards((x, z) => V(x, FLOOR, z), [-1.25, -0.9, -0.6, -0.3, 0, 0.3, 0.6, 0.9, 1.25], [...rg(Z0, HZ0, 34), 8.78, 9.2, 9.62, HZ1, 10.3, Z1], { cols: [0x8a6947, 0x755639, 0x957350, 0x674b33], inward: true, lift: [0, 0.006], gap: 0.03, len: [6, 11], out: () => V(0, 1, 0), skip: c => Math.abs(c.x) < HX && c.z > HZ0 && c.z < HZ1 });
  // what shines through the gaps: moon on the left and above, a trace of torchlight from below
  g.extra = glow;
  for (let i = 0; i <= 19; i++) for (let j = 0; j < 160; j++) {
    const w = us[i], z = Z0 + (Z1 - Z0) * j / 160, z2 = z + (Z1 - Z0) / 160, m = (w < 0.25 ? 1 : 0.22) * clamp(1.2 - Math.abs(w + 0.3)), n = Math.max(0, Math.sin(z * 2.3 + i * 4.1) * 0.5 + Math.sin(z * 5.9 + i * 1.7) * 0.4 + 0.12) + 0.04, k = m * n * front(z);
    const a = sect(clamp(w - 0.0055, -1, 1), z), b = sect(clamp(w + 0.0055, -1, 1), z), o = inward(a).normalize().multiplyScalar(-0.03), c = new THREE.Color(0.2, 0.42, 1).multiplyScalar(k * 0.9);
    g.quad(a.add(o), b.add(o), b.clone().setZ(z2), a.clone().setZ(z2), c, o.clone().negate());
  }
  for (const x of [-0.9, -0.6, -0.3, 0, 0.3, 0.6, 0.9]) for (let j = 0; j < 48; j++) { const z = Z0 + j * 0.25; if (z > HZ0 - 0.26) break; const k = clamp(Math.sin(z * 1.9 + x * 9) * 0.6 + 0.1) * 0.35 + 0.012; g.quad(V(x - .012, FLOOR - .02, z), V(x + .012, FLOOR - .02, z), V(x + .012, FLOOR - .02, z + .25), V(x - .012, FLOOR - .02, z + .25), new THREE.Color(1, .5, .2).multiplyScalar(k * .6), V(0, 1, 0)); }
  for (const s of slits) { // the slit itself and the patch where its light lands
    const o = inward(s.c).normalize().multiplyScalar(0.022), t = V().subVectors(s.b, s.a).normalize(), r = V().crossVectors(t, inward(s.c)).normalize().multiplyScalar(0.012);
    g.quad(s.a.clone().add(o).add(r), s.b.clone().add(o).add(r), s.b.clone().add(o).sub(r), s.a.clone().add(o).sub(r), new THREE.Color(0.5, 0.75, 1.25).multiplyScalar(1.3 * s.k), inward(s.c));
  }
  g.extra = light;
  // both ends, planked
  for (const [z, n] of [[Z0, 1], [Z1, -1]]) for (let i = 0; i < 10; i++) { const x0 = -1.55 + i * 0.31, x1 = x0 + 0.29; for (let j = 0; j < 4; j++) g.quad(V(x0, FLOOR + j * .48, z), V(x1, FLOOR + j * .48, z), V(x1, FLOOR + j * .48 + .48, z), V(x0, FLOOR + j * .48 + .48, z), g.tone(WOOD[i % 5]), V(0, 0, n), [0, i * .2, 0, i * .2 + .18, .2, i * .2 + .18, .2, i * .2]); }
  // the well of the hatch
  for (const s of [-1, 1]) for (let j = 0; j < 4; j++) { const a = HZ0 + j * .425, b = a + .425; g.quad(V(s * HX, FLOOR, a), V(s * HX, FLOOR, b), V(s * HX, 6.66, b), V(s * HX, 6.66, a), g.tone(DARK), V(-s, 0, 0)); }
  for (const [z, n] of [[HZ0, 1], [HZ1, -1]]) for (const x of [-.6, 0]) g.quad(V(x, FLOOR, z), V(x + .6, FLOOR, z), V(x + .6, 6.66, z), V(x, 6.66, z), g.tone(DARK), V(0, 0, n));
  for (const s of [-1, 1]) g.box(s * (HX + .07), FLOOR + .03, 9.2, .14, .07, 1.95, 0x4a3424); g.box(0, FLOOR + .03, HZ0 - .07, 1.35, .07, .14, 0x4a3424); g.box(0, FLOOR + .03, HZ1 + .07, 1.35, .07, .14, 0x4a3424);
  // ribs: hoops of 9 cm depth, with floor beams showing at their feet; two stringers
  const ribs = []; for (let z = -3.3; z < 10.5; z += 1.15) ribs.push(z);
  for (const z of ribs) { const N = 16, D = 0.09, W = 0.085, k = g.tone(DARK, .12);
    for (let i = 0; i < N; i++) { const w0 = -1 + 2 * i / N, w1 = w0 + 2 / N, a = sect(w0, z), b = sect(w1, z), ia = a.clone().addScaledVector(inward(a).normalize(), D), ib = b.clone().addScaledVector(inward(b).normalize(), D), q = (p, o) => p.clone().setZ(z + o), u = w0 * 1.2;
      g.quad(q(ia, -W), q(ib, -W), q(ib, W), q(ia, W), k, inward(a), [u, 0, u + .15, 0, u + .15, .2, u, .2]); g.quad(q(a, -W), q(b, -W), q(ib, -W), q(ia, -W), k, V(0, 0, -1)); g.quad(q(a, W), q(b, W), q(ib, W), q(ia, W), k, V(0, 0, 1));
      if (i % 3 === 1) g.peg(q(ia, 0).lerp(q(ib, 0), .5), inward(a).normalize(), .022, 0xb8905c); } }
  for (const s of [-1, 1]) for (let i = 0; i < 12; i++) g.beam(V(s * 1.36, FLOOR + 1.17, Z0 + i * 1.21), V(s * 1.36, FLOOR + 1.17, Z0 + i * 1.21 + 1.21), 0.07, 0.13, 0x6b4e35, V(0, 1, 0));
  g.box(0, FLOOR + 1.71, 9.2, 1.75, 0.13, 0.13, 0x4a3424); // beam that carries the rope
  for (let i = 0; i < 4; i++) { const p = []; for (let k = 0; k <= 8; k++) { const a = k / 8 * Math.PI * 2; p.push([(i - 1.5) * .045, FLOOR + 1.71 + Math.sin(a) * .1, 9.2 + Math.cos(a) * .1, .024]); } g.tube(p, 4, 0xb79c6c); }
  // shields strapped to the walls, spears in bundles along the foot of the walls
  const BLUE = 0x2b5f9e, BR = 0xd09448;
  [[-1, -2.7], [1, -1.55], [-1, 0.72], [1, 1.9], [-1, 3.02], [1, 5.35], [-1, 5.32], [-1, 7.62], [1, 7.6]].forEach(([s, z], i) => {
    const ax = V(-s, 0.18, R.range(-.12, .12)).normalize(), c = V(s * 1.42, FLOOR + 0.7, z); g.disc(c, ax, 0.44, 0.13, i % 3 === 2 ? 0xd8cdb4 : BR, 18, 0.03, BLUE); g.disc(c.clone().addScaledVector(ax, .11), ax, 0.1, 0.05, i % 3 === 2 ? BLUE : 0xe8b762, 8);
    g.rope(c.clone().add(V(-s * .02, .43, -.2)), c.clone().add(V(-s * .1, -.42, .12)), -.02, .014, 0xb79c6c, 5, 4); });
  [[-1, -3.4, 3], [1, -3.1, 3.1], [-1, 0.4, 3], [1, 1.0, 3], [-1, 4.4, 3], [1, 4.9, 3]].forEach(([s, z, L]) => {
    for (let i = 0; i < 5; i++) { const x = s * (1.02 + (i % 3) * .065), y = FLOOR + .06 + (i > 2 ? .055 : 0), o = R.range(-.12, .12), a = V(x, y, z + o), b = V(x + R.range(-.02, .02), y + .01, z + L + o - .4); g.tube([[a.x, a.y, a.z, .019], [b.x, b.y, b.z, .017]], 5, 0xa9824f); const t = b.z; for (const [dx, dy] of [[1, 0], [0, 1]]) for (const f of [-1, 1]) { g.quad(V(b.x, y, t), V(b.x + dx * .035, y + dy * .035, t + .1), V(b.x, y, t + .34), V(b.x - dx * .035, y - dy * .035, t + .1), BR, V(dy * f, dx * f, 0)); } }
    for (const f of [.2, .7]) { const p = []; for (let i = 0; i <= 8; i++) { const a = i / 8 * 6.283; p.push([s * 1.085 + Math.cos(a) * .11, FLOOR + .085 + Math.sin(a) * .075, z + L * f, .016]); } g.tube(p, 4, 0xc4aa78); } });
  // cloaks and a water skin pushed against the walls, coil of rope
  for (const [s, z, r, col] of [[1, -2.3, .26, 0x3b5f8c], [-1, 3.75, .24, 0x8c8270], [1, 4.35, .22, 0x6d4b30], [-1, 7.95, .24, 0x3b5f8c], [1, 8.5, .2, 0x8c8270]]) { const h = new THREE.IcosahedronGeometry(1, 1), a = h.attributes.position; for (let i = 0; i < a.count; i += 3) { const P = [0, 1, 2].map(k => { const p = V().fromBufferAttribute(a, i + k), b = 1 + .18 * Math.sin(p.x * 5 + z) * Math.cos(p.z * 4); return V(s * 1.13 + p.x * r * .8 * b, FLOOR + r * .5 + p.y * r * .62 * b, z + p.z * r * 1.5 * b); }); g.tri(P[0], P[1], P[2], g.tone(col, .08), V().fromBufferAttribute(a, i)); } h.dispose(); }
  // straw
  for (let i = 0; i < 1300; i++) { const e = R(), x = (R() < .5 ? -1 : 1) * (.25 + .97 * Math.sqrt(e)) * (R() < .25 ? R() : 1), z = R.range(Z0, Z1), a = R() * 6.283, L = R.range(.07, .2), w = .005, y = FLOOR + .012 + R() * (.02 + .05 * clamp(Math.abs(x) - .5)); if (Math.abs(x) < .78 && z > HZ0 - .2 && z < HZ1 + .2) continue; const d = V(Math.cos(a) * L, R() * .035, Math.sin(a) * L), q = V(-Math.sin(a) * w, 0, Math.cos(a) * w), p = V(x, y, z); g.tri(p.clone().add(q), p.clone().sub(q), p.add(d), g.tone(R.pick([0xc9a556, 0xb8923f, 0xd8bb72]), .15), V(0, 1, 0)); }
  // oil lamp on a hook
  const L = LAMP, br = 0xc88a42; g.extra = (p, n, e) => { e[0] = .1; e[1] = .55 + .35 * n.y; e[2] = e[3] = 0; }; g.tube([[L.x + .1, L.y + .5, L.z, .012], [L.x + .03, L.y + .55, L.z, .012], [L.x, L.y + .5, L.z, .012], [L.x, L.y + .44, L.z, .012]], 4, 0x3a2a20);
  for (let i = 0; i < 3; i++) { const a = i * 2.094 + .5; g.tube([[L.x, L.y + .45, L.z, .005], [L.x + Math.cos(a) * .1, L.y - .02, L.z + Math.sin(a) * .1, .005]], 3, 0x8a5c2c); }
  for (let i = 0; i < 10; i++) { const q = (k, r, y) => V(L.x + Math.cos(k * .6283) * r, L.y + y, L.z + Math.sin(k * .6283) * r), o = q(i + .5, 1, 0).sub(L); g.quad(q(i, .115, -.02), q(i + 1, .115, -.02), q(i + 1, .08, -.09), q(i, .08, -.09), br, o); g.tri(q(i, .08, -.09), q(i + 1, .08, -.09), q(0, 0, -.11), 0x8a5c2c, V(0, -1, 0)); g.tri(q(i, .115, -.02), q(i + 1, .115, -.02), q(0, 0, -.035), br, V(0, 1, 0)); }
  g.extra = glow; for (let i = 0; i < 6; i++) { const q = (k, r, y) => V(L.x + Math.cos(k * 1.047) * r, L.y + y, L.z + Math.sin(k * 1.047) * r), o = q(i + .5, 1, 0).sub(L); g.tri(q(i, .024, .02), q(i + 1, .024, .02), q(0, 0, .115), new THREE.Color(2, .8, .12), o); g.tri(q(i, .024, .02), q(i + 1, .024, .02), q(0, 0, -.02), new THREE.Color(1.6, .5, .08), o); }
  g.extra = light;
}

export const bellyUniforms = { uTime: { value: 0 }, uLamp: { value: 1 }, uHatch: { value: 0 }, uMap: { value: null }, uGain: { value: 1 } };
const HEAD = 'uniform float uTime, uLamp, uHatch, uGain;';
// true when the camera is in the tunnel
export const INSIDE = `(cameraPosition.z > ${(Z0 - .1).toFixed(2)} && cameraPosition.z < 10.7 && abs(cameraPosition.x) < 1.7 && cameraPosition.y > 6.9 && cameraPosition.y < 9.3)`;
export function bellyMaterial() {
  bellyUniforms.uMap.value = grainTexture();
  return new THREE.ShaderMaterial({ uniforms: bellyUniforms, vertexColors: true,
    vertexShader: `${HEAD} attribute vec4 aL; varying vec3 vC; varying vec4 vL; varying vec2 vU; varying float vZ;
      void main() { vC = color; vL = aL; vU = uv; vec4 w = modelMatrix * vec4(position, 1.); vZ = w.z; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `${HEAD} uniform sampler2D uMap; varying vec3 vC; varying vec4 vL; varying vec2 vU; varying float vZ;
      void main() { if (vZ < -1.5 && !${INSIDE}) discard; float g = texture2D(uMap, vU).r; g = mix(.25, 1.1, g);
        vec3 l = vec3(.30, .50, .95) * vL.x + vec3(1., .56, .24) * vL.y * uLamp + vec3(1., .60, .30) * vL.z * uHatch;
        gl_FragColor = vec4(vC * (l * g + vL.w) * uGain, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` });
}

/** additive light: blades of moonlight, warm light standing in the hatch, halo of the lamp */
export function buildFx(slits) {
  const pos = [], uv = [], col = [], kind = [];
  const quad = (a, b, c, d, C, k) => { for (const [p, u, v] of [[a, 0, 0], [b, 1, 0], [c, 1, 1], [a, 0, 0], [c, 1, 1], [d, 0, 1]]) { pos.push(p.x, p.y, p.z); uv.push(u, v); col.push(C[0], C[1], C[2]); kind.push(k); } };
  for (const s of slits) { const t = V().subVectors(s.b, s.a).multiplyScalar(0.12), e = s.d.clone().multiplyScalar(s.L + .02), K = s.k * (Math.abs(s.b.z - s.a.z) > .1 ? .06 : .15); // spreads a little
    quad(s.a, s.b, s.b.clone().add(e).add(t), s.a.clone().add(e).sub(t), [.42 * K, .66 * K, 1.15 * K], 0);
    const r = V().crossVectors(e, t).normalize().multiplyScalar(.035); quad(s.a.clone().add(r), s.b.clone().add(r), s.b.clone().add(e).add(t).addScaledVector(r, 2), s.a.clone().add(e).sub(t).addScaledVector(r, 2), [.2 * K, .33 * K, .6 * K], 0); }
  for (const s of slits) if (s.hit.y < FLOOR + .06) { const y = FLOOR + .016, t = V().subVectors(s.b, s.a).setY(0).multiplyScalar(.75), n = V(t.z, 0, -t.x).normalize().multiplyScalar(.05), c = s.hit.clone().setY(y); quad(c.clone().sub(t).sub(n), c.clone().add(t).sub(n), c.clone().add(t).add(n), c.clone().sub(t).add(n), [.1 * s.k, .2 * s.k, .42 * s.k], 1); }
  for (let i = 0; i < 5; i++) { const z = 8.5 + i * .35; quad(V(-.58, 6.7, z), V(.58, 6.7, z), V(.95, FLOOR + 1.6, z), V(-.95, FLOOR + 1.6, z), [.07, .036, .014], 2); }
  for (const x of [-.4, 0, .4]) quad(V(x, 6.7, 8.4), V(x, 6.7, 10), V(x * 1.4, FLOOR + 1.6, 10.3), V(x * 1.4, FLOOR + 1.6, 8), [.05, .025, .01], 2);
  const L = LAMP, r = .62; quad(V(L.x - r, L.y - r + .06, L.z), V(L.x + r, L.y - r + .06, L.z), V(L.x + r, L.y + r + .06, L.z), V(L.x - r, L.y + r + .06, L.z), [.62, .3, .1], 3);
  const g = new THREE.BufferGeometry(), f = (n, a, k) => g.setAttribute(n, new THREE.Float32BufferAttribute(a, k)); f('position', pos, 3); f('uv', uv, 2); f('aC', col, 3); f('aK', kind, 1); g.computeBoundingSphere();
  return new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: bellyUniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    vertexShader: `${HEAD} attribute vec3 aC; attribute float aK; varying vec3 vC; varying vec2 vU; varying float vK, vD, vP;
      void main() { vC = aC; vU = uv; vK = aK; vP = position.z; vec4 m = modelViewMatrix * vec4(position, 1.); vD = -m.z; gl_Position = projectionMatrix * m; }`,
    fragmentShader: `${HEAD} varying vec3 vC; varying vec2 vU; varying float vK, vD, vP;
      void main() { float s = smoothstep(0., .3, vU.x) * smoothstep(0., .3, 1. - vU.x), a;
        if (vK < .5) a = s * mix(1., .35, vU.y) * (.8 + .2 * sin(uTime * .35 + vP * 5.) + .12 * sin(vU.y * 9. - uTime * .5 + vP * 3.));
        else if (vK < 1.5) a = s * smoothstep(0., .3, vU.y) * smoothstep(0., .3, 1. - vU.y);
        else if (vK < 2.5) a = s * 1.6 * smoothstep(0., .45, vU.y) * pow(1. - vU.y, 1.4) * uHatch * uLamp;
        else { float r = length(vU - .5) * 2.; a = pow(max(0., 1. - r), 2.4) * uLamp; }
        a *= smoothstep(.25, 1.1, vD) / (1. + .16 * vD); gl_FragColor = vec4(vC * a * uGain, 1.);
        #include <colorspace_fragment>
      }` }));
}
export function buildDust(slits, R, n = 420) {
  const pos = [], a = [];
  for (let i = 0; i < n; i++) {
    if (i < n * .6) { const s = R.pick(slits), p = s.a.clone().lerp(s.b, R()).addScaledVector(s.d, R() * s.L); pos.push(p.x, p.y, p.z); a.push(R() * 6.28, R.range(.5, 1)); }
    else if (i < n * .8) { pos.push(R.range(-.7, .7), FLOOR + R() * 1.5, R.range(8.3, 10.1)); a.push(R() * 6.28, -R.range(.5, 1)); }
    else { const h = R.range(.1, 1.7); pos.push(R.range(-.9, .9) * halfWidth(h), FLOOR + h, R.range(Z0, Z1)); a.push(R() * 6.28, R.range(.08, .25)); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aD', new THREE.Float32BufferAttribute(a, 2)); g.computeBoundingSphere();
  return new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: bellyUniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `${HEAD} attribute vec2 aD; varying vec3 vC; void main() { vec3 p = position; float t = uTime, f = aD.x; p += vec3(sin(t * .21 + f), sin(t * .17 + f * 2.3) , cos(t * .19 + f * 1.7)) * .07;
      float tw = .55 + .45 * sin(t * .8 + f * 5.); vC = aD.y > 0. ? vec3(.55, .75, 1.) * aD.y * tw : vec3(1., .62, .3) * -aD.y * tw * uHatch; vec4 m = modelViewMatrix * vec4(p, 1.); float d = -m.z; vC *= smoothstep(.3, .9, d); gl_PointSize = clamp(9. / d, 1.5, 6.); gl_Position = projectionMatrix * m; }`,
    fragmentShader: 'varying vec3 vC; void main() { float r = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(vC * pow(max(0., 1. - r), 1.5), 1.); }' }));
}
