// Things of daily life in the streets of Troy. All functions work in a local frame: the wall is z = 0 and faces +z.
import * as THREE from 'three';
import { C } from './city-kit.js';

export function jar(K, x, z, h, { color = K.rng.pick([C.clay, C.clay2, 0xc27a4c, 0xa8734a]), y = 0, handles = h > 0.62, r = h * 0.3 } = {}) {
  const p = h < 0.4 ? [[0.5, 0], [1, 0.45], [0.5, 0.86], [0.62, 1]] : [[0.45, 0], [0.95, 0.42], [0.97, 0.66], [0.45, 0.88], [0.6, 1]], band = K.rng() < 0.5;
  K.at(x, y, z, K.rng() * 6, () => {
    K.geo(new THREE.LatheGeometry(p.map(q => new THREE.Vector2(q[0] * r, q[1] * h)), h > 0.95 ? 9 : 7), (a, b) => band && b > h * 0.45 && b < h * 0.6 ? C.black : color, { vary: 0.1 });
    if (h > 0.4) K.geo(new THREE.CircleGeometry(r * 0.52, 5).rotateX(-Math.PI / 2).translate(0, h * 0.93, 0), C.dark, { vary: 0 });
    if (handles) for (const s of [-1, 1]) K.tube([[s * r * 0.45, h * 0.94, 0, 0.018], [s * r * 0.95, h * 0.92, 0, 0.022], [s * r * 0.98, h * 0.68, 0, 0.018]], 3, color);
  });
}
export function basket(K, x, y, z, r, fill) {
  K.geo(new THREE.CylinderGeometry(r, r * 0.78, r * 0.9, 9, 1, true).translate(x, y + r * 0.45, z), 0xb89255, { vary: 0.12 });
  K.geo(new THREE.CircleGeometry(r * 0.95, 9).rotateX(-Math.PI / 2).translate(x, y + r * 0.72, z), 0x7d5c30, { vary: 0 });
  if (fill) for (let i = 0; i < 7; i++) { const a = i * 0.9, q = i ? r * 0.55 : 0; K.geo(new THREE.IcosahedronGeometry(r * 0.3, 0).translate(x + Math.cos(a) * q, y + r * 0.85, z + Math.sin(a) * q), fill, { vary: 0.2 }); }
}
export function bench(K, x, w, z = 0.17, d = 0.3) { K.box(x, 0.43, z, w, 0.07, d, C.wood3, { vary: 0.1 }); for (const s of [-1, 1]) K.box(x + s * (w / 2 - 0.12), 0.2, z, 0.09, 0.42, d * 0.85, C.wood); }
export function loom(K, x, z, w = 1.3, h = 1.85) {
  const c = K.rng.pick([C.red, 0xc9822f, C.blue]); for (const s of [-1, 1]) K.pole(x + s * w / 2, 0, z + 0.12, x + s * w / 2, h, z - 0.12, 0.04, 0.035, C.wood3, { sides: 5 });
  K.pole(x - w / 2 - 0.1, h - 0.05, z - 0.1, x + w / 2 + 0.1, h - 0.05, z - 0.1, 0.045, 0.045, C.wood3, { sides: 5 });
  for (let i = 0; i < 5; i++) K.box(x, h - 0.17 - i * 0.14, z - 0.08, w * 0.84, 0.14, 0.02, i % 2 ? C.cream : c, { vary: 0.05 });
  for (let i = 0; i < 9; i++) { const X = x + (i / 8 - 0.5) * w * 0.8; K.box(X, 0.72, z, 0.012, 0.76, 0.012, C.cream); K.geo(new THREE.OctahedronGeometry(0.045, 0).translate(X, 0.32, z), C.clay); }
}
export function lamp(K, x, y, z, s = 1, halo = true) { // small oil lamp or torch flame
  K.geo(new THREE.ConeGeometry(0.09 * s, 0.1 * s, 7).rotateX(Math.PI).translate(x, y - 0.05 * s, z), C.clay2);
  K.flame(x, y + 0.03 * s, z, s * 1.05); if (halo) K.halo(x, y + 0.15, z - 0.1, 0.85 * s, 0.9 * s, 0.9);
}
export function torch(K, x, y, z = 0) { // bracket on a wall
  K.box(x, y - 0.3, z + 0.03, 0.12, 0.3, 0.06, C.bronze); K.pole(x, y - 0.38, z + 0.05, x, y, z + 0.17, 0.028, 0.045, C.wood2, { sides: 5 });
  K.flame(x, y + 0.05, z + 0.17, 1.9);
  K.halo(x, y + 0.15, z + 0.05, 1.7, 1.7, 1.25);
}
export function vine(K, x, w, h, z = 0.03) {
  const R = K.rng, n = Math.round(w * h * 9); jar(K, x, 0.18, 0.34, { r: 0.16 }); let px = x, pts = [[x, 0.3, z + 0.1, 0.03]];
  for (let y = 0.8; y < h; y += 0.6) { px = x + (R() - 0.5) * w * 0.5; pts.push([px, y, z + 0.04, 0.022]); } K.tube(pts, 3, 0x6a5238);
  for (let i = 0; i < n; i++) { const v = Math.sqrt(R()), y = 0.6 + v * (h - 0.6), a = (0.25 + 0.75 * v) * w / 2; K.leaf(x + (R() - 0.5) * 2 * a * (0.6 + 0.4 * R()), y, z + R() * 0.12, R.range(0.16, 0.28), R.pick(C.leaf)); }
}
export function garland(K, a, b, sag, { flowers = true, step = 0.24 } = {}) { // a, b world or local points
  const R = K.rng, L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), n = Math.round(L / step), P = t => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t];
  K.rope(...a, ...b, sag, 0.018, 0x5e6a35);
  for (let i = 0; i <= n; i++) { const p = P(i / n); for (let k = 0; k < 3; k++) K.leaf(p[0] + (R() - 0.5) * 0.16, p[1] - 0.02 - k * 0.04, p[2] + (R() - 0.5) * 0.12, R.range(0.12, 0.2), R.pick(C.leaf));
    if (flowers && i % 3 === 1) K.geo(new THREE.OctahedronGeometry(0.065, 0).translate(p[0], p[1] - 0.1, p[2]), R.pick([0xe8c15a, 0xd9583a, 0xf0e4cc]), { mat: 'fine' }); }
}
export function laundry(K, len, sag, drop) { // line along local x from -len/2 to len/2 at y = 0
  const R = K.rng; K.rope(-len / 2, 0, 0, len / 2, 0, 0, sag, 0.014, 0xb09a70); let x = -len / 2 + R.range(0.5, 0.9);
  while (x < len / 2 - 0.9) { const w = R.range(0.55, 1.15), t = (x + w / 2) / len + 0.5, y = -sag * 4 * t * (1 - t), c = R.pick(C.cloth); K.cloth(x, Math.min(x + w, len / 2 - 0.3), y, Math.min(drop, R.range(0.7, 1.25)), 0, c, { n: 3, m: 3, stripe: R() < 0.35 ? { row: true, c: R.pick([C.red, C.cream, 0xc9822f]) } : null }); x += w + R.range(0.08, 0.7); }
}
export function awning(K, x, w, y, proj, drop, color, alt) {
  const n = Math.max(3, Math.round(w / 0.45)), P = K.rng() * 9;
  for (let i = 0; i < n; i++) { const a = x - w / 2 + w * i / n, b = a + w / n, c = i % 2 ? alt : color;
    K.tris([a, y, 0.02, a, y - drop, proj, b, y - drop, proj, a, y, 0.02, b, y - drop, proj, b, y, 0.02], c, { mat: 'cloth', vary: 0.05, uv: [0, P, 0.35, P, 0.35, P, 0, P, 0.35, P, 0, P] });
    K.tris([a, y - drop, proj, (a + b) / 2, y - drop - 0.2, proj, b, y - drop, proj], c, { mat: 'cloth', vary: 0.05, uv: [0.35, P, 0.8, P, 0.35, P] }); }
  K.pole(x - w / 2 - 0.05, y - drop - 0.01, proj, x + w / 2 + 0.05, y - drop - 0.01, proj, 0.03, 0.03, C.wood3, { sides: 5 });
  for (const s of [-1, 1]) { const X = x + s * w / 2; K.pole(X, y, 0, X, y - drop, proj, 0.03, 0.03, C.wood3, { sides: 4 }); K.pole(X, y - drop - 0.45, 0, X, y - drop, proj * 0.75, 0.028, 0.028, C.wood, { sides: 4 }); }
}
/** a room open to the street: something to look at behind its low wall */
export function loggiaFill(K, x0, x1, depth, h, market) {
  const R = K.rng, w = x1 - x0, cx = (x0 + x1) / 2, zb = -depth + 0.02, kind = market ? 'shop' : R.pick(['loom', 'jars', 'bench', 'jars', 'loom', 'kitchen']);
  if (kind === 'loom') { loom(K, x0 + 0.95, -depth * 0.62); K.box(x0 + 2.2, 0.24, -depth * 0.5, 0.42, 0.45, 0.42, C.wood3); if (w > 2.9) basket(K, x1 - 0.45, 0, -0.55, 0.26, C.cream); }
  else if (kind === 'jars') for (let x = x0 + 0.42; x < x1 - 0.3; x += R.range(0.62, 0.85)) jar(K, x, -depth * 0.55 + (R() - 0.5) * 0.15, R.range(0.75, 1.35), { r: R.range(0.25, 0.34) });
  else if (kind === 'bench') { K.box(cx, 0.44, zb + 0.28, w * 0.7, 0.1, 0.5, C.wood3); K.box(cx, 0.2, zb + 0.28, w * 0.6, 0.4, 0.4, C.wood); K.box(cx - w * 0.15, 0.55, zb + 0.28, w * 0.3, 0.12, 0.44, C.red); jar(K, x1 - 0.4, -0.5, 0.9); }
  else if (kind === 'kitchen') { K.box(x0 + 0.7, 0.4, -depth * 0.6, 1, 0.8, 0.7, C.stone2, { jit: 0.06 }); jar(K, x0 + 0.55, -depth * 0.6, 0.35, { y: 0.8 }); basket(K, x0 + 0.98, 0.8, -depth * 0.55, 0.17, 0xb0703a); jar(K, x1 - 0.45, -depth * 0.5, 1.1, { r: 0.3 }); }
  else { K.box(cx, 0.72, -0.5, w - 0.3, 0.08, 0.6, C.wood3); for (const s of [-1, 1]) K.box(cx + s * (w / 2 - 0.35), 0.35, -0.5, 0.1, 0.7, 0.5, C.wood); for (let x = x0 + 0.45; x < x1 - 0.3; x += 0.52) R() < 0.55 ? basket(K, x, 0.76, -0.5, 0.2, R.pick([0xb8482e, 0x7a8a3a, 0xd9a03c, 0x5b3346])) : jar(K, x, -0.5, 0.42, { y: 0.76 }); }
  if (kind !== 'loom') { K.box(cx, 1.62, zb + 0.14, w * 0.75, 0.05, 0.26, C.wood3); for (let x = cx - w * 0.3; x < cx + w * 0.32; x += 0.34) if (R() < 0.75) jar(K, x, zb + 0.14, R.range(0.2, 0.32), { y: 1.645, handles: false }); }
  if (R() < 0.62) { const X = R.range(x0 + 0.5, x1 - 0.5); K.pole(X, h, -depth * 0.5, X, h - 0.45, -depth * 0.5, 0.01, 0.01, C.black, { sides: 3 }); lamp(K, X, h - 0.55, -depth * 0.5, 1.3, false); K.halo(X, h - 0.5, zb + 0.03, Math.min(1.5, w * 0.62), 1.5, 1.6); return true; }
}

// ---- things to hide behind (COVER). Local frame: origin on the ground at the centre; c has hx, hz or r, and h
export const cover = {
  altar(K, c) {
    K.box(0, 0.11, 0, c.hx * 2, 0.22, c.hz * 2, C.stone2, { jit: 0.03 }); K.box(0, c.h * 0.5, 0, c.hx * 1.72, c.h - 0.3, c.hz * 1.6, C.stone3, { vary: 0.03 }); K.box(0, c.h - 0.1, 0, c.hx * 1.95, 0.2, c.hz * 1.9, C.stone, { jit: 0.02 });
    for (const s of [-1, 1]) { K.box(0, c.h * 0.55, s * c.hz * 0.8, c.hx * 1.74, 0.2, 0.05, C.red); for (let i = -2; i <= 2; i++) K.geo(new THREE.CircleGeometry(0.1, 8).rotateY(s < 0 ? Math.PI : 0).translate(i * c.hx * 0.3, c.h * 0.55, s * (c.hz * 0.8 + 0.035)), C.gold); }
    for (const s of [-1, 1]) for (const q of [-1, 1]) K.tube([[s * c.hx * 0.6, c.h, q * 0.42, 0.12], [s * c.hx * 0.78, c.h + 0.16, q * 0.42, 0.1], [s * c.hx * 0.84, c.h + 0.42, q * 0.42, 0.02]], 5, C.cream);
    K.at(0, c.h, 0, 0, () => { jar(K, -0.4, 0, 0.4); K.geo(new THREE.CylinderGeometry(0.34, 0.2, 0.14, 10).translate(0.35, 0.07, 0), C.bronze); for (let i = 0; i < 12; i++) K.leaf((K.rng() - 0.5) * 1.2, 0.08, (K.rng() - 0.5) * 0.8, 0.2, K.rng.pick(C.leaf)); });
    garland(K, [-c.hx * 0.95, c.h - 0.18, c.hz * 0.98], [0, c.h - 0.18, c.hz * 0.98], 0.22); garland(K, [0, c.h - 0.18, c.hz * 0.98], [c.hx * 0.95, c.h - 0.18, c.hz * 0.98], 0.22);
  },
  cart(K, c) {
    const L = c.hx * 2, W = c.hz * 2; K.box(-0.2, 0.72, 0, L - 0.5, 0.09, W - 0.5, C.wood3, { vary: 0.1 });
    for (const s of [-1, 1]) { K.box(-0.2, 0.9, s * (W / 2 - 0.27), L - 0.5, 0.09, 0.06, C.wood); K.box(-0.2, 1.12, s * (W / 2 - 0.27), L - 0.5, 0.09, 0.06, C.wood); for (let i = 0; i < 5; i++) K.box(-L / 2 + 0.1 + i * (L - 0.6) / 4, 0.96, s * (W / 2 - 0.27), 0.07, 0.5, 0.07, C.wood2);
      K.at(-0.35, 0.56, s * (W / 2 - 0.08), 0, () => { K.geo(new THREE.CylinderGeometry(0.56, 0.56, 0.1, 14).rotateX(Math.PI / 2), C.wood, { vary: 0.05 }); K.geo(new THREE.CylinderGeometry(0.13, 0.13, 0.2, 8).rotateX(Math.PI / 2), C.bronze); for (const y of [-0.24, 0.24]) K.box(0, y, 0, 0.92, 0.09, 0.14, C.wood2); }); }
    K.pole(0.9, 0.7, 0, L / 2 - 0.02, 0.32, 0, 0.055, 0.045, C.wood3); K.pole(-0.35, 0.56, -W / 2 + 0.1, -0.35, 0.56, W / 2 - 0.1, 0.05, 0.05, C.wood2);
    for (let i = 0; i < 3; i++) K.at(-1.05 + i * 0.68, 0.95, (i % 2 - 0.5) * 0.35, i * 1.3, () => K.geo(new THREE.IcosahedronGeometry(0.34, 1).scale(1.15, 0.72, 0.85), K.rng.pick([0xc9ab78, 0xb8955e]), { vary: 0.08 })); jar(K, 0.75, 0.25, 0.68, { y: 0.76 }); jar(K, 0.62, -0.32, 0.55, { y: 0.76 });
  },
  well(K, c) {
    const n = 12; for (let r = 0; r < 3; r++) for (let i = 0; i < n; i++) K.at(0, (r + 0.5) * c.h / 3, 0, (i + r * 0.5) / n * Math.PI * 2, () => K.box(0, 0, c.r - 0.2, c.r * 0.5, c.h / 3 - 0.02, 0.38, r === 2 ? C.stone3 : C.stone, { jit: 0.05, vary: 0.13 }));
    K.geo(new THREE.CircleGeometry(c.r - 0.3, 12).rotateX(-Math.PI / 2).translate(0, c.h - 0.35, 0), 0x0d1a24, { vary: 0 });
    for (const s of [-1, 1]) K.pole(s * (c.r - 0.2), c.h - 0.05, 0, s * (c.r - 0.22), 2.75, 0, 0.08, 0.07, C.wood); K.pole(-c.r, 2.6, 0, c.r, 2.6, 0, 0.07, 0.07, C.wood3); K.geo(new THREE.CylinderGeometry(0.15, 0.15, 0.5, 8).rotateZ(Math.PI / 2).translate(0, 2.6, 0), 0xa08a62);
    K.pole(0.1, 2.5, 0, 0.1, c.h + 0.35, 0, 0.015, 0.015, 0xb09a70, { sides: 4 }); K.geo(new THREE.CylinderGeometry(0.17, 0.13, 0.3, 8).translate(0.1, c.h + 0.2, 0), C.wood3); jar(K, c.r - 0.22, 0.45, 0.38, { y: c.h });
  },
  barricade(K, c) { // furniture, beams and sacks thrown together
    const R = K.rng, L = c.hx; K.at(-L * 0.45, 0.62, 0.05, 0, () => { K.box(0, 0, 0, 1.7, 0.09, 1.15, C.wood3); for (const a of [-1, 1]) for (const b of [-1, 1]) K.box(a * 0.72, -0.3, b * 0.45, 0.09, 0.62, 0.09, C.wood); }, 1.15);
    for (let i = 0; i < 6; i++) { const x = L * (-0.8 + i * 0.32); K.pole(x - 0.35, 0.02, 0.5 - R() * 0.2, x + 0.4, c.h * R.range(0.95, 1.2), -0.35 + R() * 0.3, 0.07, 0.05, R.pick([C.wood, C.wood3, C.wood2]), { sides: 5 }); }
    K.pole(-L * 0.96, 0.62, -0.25, L * 0.96, 0.85, -0.2, 0.08, 0.07, C.wood3); K.pole(-L * 0.9, 1.08, 0.05, L * 0.95, 1.12, 0.1, 0.07, 0.06, C.wood);
    for (let i = 0; i < 5; i++) K.at(L * (0.1 + 0.18 * i), 0.2 + (i % 2) * 0.32, (i % 2 ? 0.05 : 0.22) - 0.1, i, () => K.geo(new THREE.IcosahedronGeometry(0.36, 1).scale(1.2, 0.6, 0.85), 0xbd9c66, { vary: 0.1 })); jar(K, -L * 0.85, 0.35, 0.8); K.box(L * 0.5, 0.95, -0.15, 0.9, 0.5, 0.55, C.wood3, { rz: 0.25, vary: 0.1 });
  },
  stall(K, c) {
    const x = c.hx, z = c.hz, R = K.rng; for (const a of [-1, 1]) for (const b of [-1, 1]) K.pole(a * (x - 0.1), 0, b * (z - 0.1), a * (x - 0.1), b < 0 ? c.h : c.h - 0.4, b * (z - 0.1), 0.055, 0.045, C.wood3, { sides: 5 });
    const n = 9, a1 = R.pick([C.red, 0xc9822f, 0x3f6d78]); for (let i = 0; i < n; i++) { const X = -x - 0.1 + (x * 2 + 0.2) * i / n, Y = X + (x * 2 + 0.2) / n, q = i % 2 ? C.cream : a1; K.tris([X, c.h, -z - 0.1, X, c.h - 0.4, z + 0.15, Y, c.h - 0.4, z + 0.15, X, c.h, -z - 0.1, Y, c.h - 0.4, z + 0.15, Y, c.h, -z - 0.1], q, { mat: 'cloth', vary: 0.04, uv: [0.05, 1, 0.3, 1, 0.3, 1, 0.05, 1, 0.3, 1, 0.05, 1] }); K.tris([X, c.h - 0.4, z + 0.15, (X + Y) / 2, c.h - 0.62, z + 0.16, Y, c.h - 0.4, z + 0.15], q, { mat: 'cloth', uv: [0.3, 1, 0.7, 1, 0.3, 1] }); }
    K.box(0, 0.88, 0.45, x * 2 - 0.1, 0.09, 1.2, C.wood3, { vary: 0.1 }); K.box(0, 0.45, 0.95, x * 2 - 0.3, 0.8, 0.06, C.wood, { vary: 0.12 }); for (const s of [-1, 1]) K.box(s * (x - 0.2), 0.45, 0.4, 0.08, 0.85, 1, C.wood2);
    for (let i = 0; i < 6; i++) basket(K, -x + 0.5 + i * (x * 2 - 1) / 5, 0.92, 0.65, 0.26, [0xb8482e, 0x7a8a3a, 0xd9a03c, 0x5b3346, 0xc9ab78, 0x8a4a2a][(i * 5 + (c.x > 0 ? 2 : 0)) % 6]); for (let i = 0; i < 5; i++) jar(K, -x + 0.7 + i * 0.75, 0.2, 0.4, { y: 0.92 });
    for (let i = 0; i < 4; i++) K.cloth(-x + 0.35 + i * 0.98, -x + 1.15 + i * 0.98, c.h - 0.18, 1.35, -z + 0.12, R.pick(C.cloth), { n: 3, stripe: i % 2 ? { row: true, c: C.red } : null }); for (let i = 0; i < 3; i++) jar(K, -x + 0.6 + i * 1.1, -z + 0.55, 0.95);
    lamp(K, x - 0.5, c.h - 0.75, 0.55, 1.2, false);
  },
  column(K, c) { // votive column with a bronze bowl
    const r = c.r, h = c.h - 0.7; K.box(0, 0.16, 0, r * 2, 0.32, r * 2, C.stone2); K.geo(new THREE.LatheGeometry([[r * 0.95, 0.32], [r * 0.95, 0.5], [r * 0.62, 0.55], [r * 0.8, h - 0.55]].map(p => new THREE.Vector2(...p)), 14), 0xa8402c, { vary: 0.03, facet: 0.04 });
    K.geo(new THREE.LatheGeometry([[r * 0.8, h - 0.55], [r * 1.25, h - 0.25], [r * 1.2, h - 0.12]].map(p => new THREE.Vector2(...p)), 14), 0x2a3f55); K.box(0, h, 0, r * 2.5, 0.24, r * 2.5, C.cream); K.geo(new THREE.CylinderGeometry(r * 0.85, r * 0.3, 0.42, 12).translate(0, h + 0.36, 0), C.bronze);
    for (let i = 0; i < 4; i++) K.flame(Math.cos(i * 2) * 0.17, h + 0.6 - i * 0.04, Math.sin(i * 2) * 0.17, 3.4 - i * 0.4);
    garland(K, [-r * 0.85, h * 0.72, r * 0.6], [r * 0.85, h * 0.72, r * 0.6], 0.3, { step: 0.15 });
  },
};
/** the winch that works the gate; front towards +z */
export function winch(K) {
  for (const s of [-1, 1]) { K.box(s * 0.62, 0.75, 0, 0.17, 1.5, 0.24, 0xb58a5c); K.pole(s * 0.62, 0.05, 0.62, s * 0.62, 0.95, 0.05, 0.06, 0.06, C.wood3); K.pole(s * 0.62, 0.05, -0.62, s * 0.62, 0.95, -0.05, 0.06, 0.06, C.wood); K.box(s * 0.62, 0.06, 0, 0.2, 0.12, 1.5, C.wood2); K.box(s * 0.62, 1.13, 0.0, 0.2, 0.3, 0.3, C.bronze); }
  K.pole(-0.62, 1.4, 0, -0.62, 1.95, 0, 0.045, 0.04, C.wood); lamp(K, -0.62, 2.05, 0, 2, true); // a light, so that it can be found
}
export function winchDrum(K) { // turns about local x
  K.geo(new THREE.CylinderGeometry(0.17, 0.17, 1.3, 10).rotateZ(Math.PI / 2), C.wood3); K.geo(new THREE.CylinderGeometry(0.22, 0.22, 0.62, 10).rotateZ(Math.PI / 2), 0xc4a970, { vary: 0.16 });
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + (s > 0 ? 0.4 : 0); K.pole(s * 0.78, 0, 0, s * 0.78, Math.cos(a) * 0.62, Math.sin(a) * 0.62, 0.035, 0.03, 0xc79a5a, { sides: 5 }); } K.geo(new THREE.CylinderGeometry(0.1, 0.1, 1.76, 8).rotateZ(Math.PI / 2), C.bronze);
}
