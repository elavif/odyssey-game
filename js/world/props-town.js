// Things built by and for people 7 to 10 m tall.
import * as THREE from 'three';
import { shield } from './props-ships.js';
export const STONE = 0xcdb592, STONE2 = 0xb39a7c, STONE3 = 0xc4a58c, TIMBER = 0x6b4a30, CLAY = 0xa9603f, BRONZE = 0xb87a3a;

const recess = (K, w, h, deep, y0, z) => { // dark room seen through a door
  const a = w / 2, q = [], g = [];
  const Q = (A, B, C, D, o) => o.push(...A, ...B, ...C, ...A, ...C, ...D), lb = [-a, y0, z], rb = [a, y0, z], lt = [-a, y0 + h, z], rt = [a, y0 + h, z], b = p => [p[0], p[1], z - deep];
  Q(b(lb), lb, lt, b(lt), q); Q(rb, b(rb), b(rt), rt, q); Q(lb, rb, b(rb), b(lb), q); Q(b(lt), b(rt), rt, lt, q); K.tris(q, 0x4a372c, { vary: 0 });
  Q(b(lb), b(rb), b(rt), b(lt), g); K.tris(g, 0x2a1d18, { vary: 0 });
};
function tileSlope(K, len, run, rise, y, color, dir, tile = 1.7) { // slope falling towards +x*dir, ridge along z
  const L = Math.hypot(run, rise), n = Math.max(3, Math.round(L / tile)), m = Math.round(len / tile), a = Math.atan2(rise, run);
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) {
    if (K.rng() < 0.012) continue; const u = (i + 0.5) / n;
    K.box(dir * run * u, y + rise * (1 - u) + 0.12 + K.rng() * 0.07, (j + 0.5) / m * len - len / 2, L / n * 1.18, 0.2, len / m * 0.93, color, { rz: -dir * (a - 0.06), ry: (K.rng() - 0.5) * 0.05, vary: 0.2 });
  }
  for (let j = 0; j <= m; j++) { const z = j / m * len - len / 2; K.pole(dir * run * 1.02, y + 0.33, z, 0, y + rise + 0.33, z, 0.17, 0.17, color, { sides: 4, vary: 0.15 }); }
}
export function gable(K, w, d, y, rise, over, color = CLAY, tympanum = STONE) { // ridge along z
  const r = w / 2 + over, L = d + over * 1.6; for (const s of [-1, 1]) tileSlope(K, L, r, rise, y, color, s);
  K.pole(0, y + rise + 0.35, -L / 2 - 0.2, 0, y + rise + 0.35, L / 2 + 0.2, 0.42, 0.42, color, { sides: 7 });
  for (const s of [-1, 1]) { K.tris([-r, y, s * d / 2, r, y, s * d / 2, 0, y + rise, s * d / 2], tympanum); for (const k of [-1, 1]) K.pole(k * r * 1.02, y + 0.1, s * (L / 2 - 0.1), 0, y + rise + 0.2, s * (L / 2 - 0.1), 0.3, 0.3, TIMBER, { sides: 4 }); }
  for (let z = -d / 2 + 1; z < d / 2; z += 2.6) for (const s of [-1, 1]) K.pole(s * (w / 2 - 1), y + 0.1, z, s * (r - 0.15), y - 0.25, z, 0.24, 0.2, TIMBER, { sides: 6 });
}
/** a house; door on +z. origin at floor level, foundation reaches 3 m down */
export function house(K, w, d, h, { roof = 'gable', door = 8.4, dw = 4.6, color = STONE, block = 2.1, open = 0.6, ridge = 'z' } = {}) {
  const old = K.deform, R = K.rng; K.deform = p => { const k = 1 - 0.05 * Math.max(0, Math.min(1, p.y / h)); p.x *= k; p.z *= k; };
  K.ringWall(w + 1.2, d + 1.2, -3, 3.7, block * 1.35, STONE2, { bulge: 0.3 });
  K.box(0, 0.35, 0, w + 1.2, 0.7, d + 1.2, STONE2);
  K.ringWall(w, d, 0.7, h - 0.7, block, color, { skip: 0 });
  const side = (w - dw) / 2; for (const s of [-1, 1]) K.masonry(side, 0.7, h - 0.7, block, color, { x: s * (dw / 2 + side / 2), z: d / 2 });
  K.masonry(dw, 0.7 + door + 1.5, h - door - 2.2, block, color, { z: d / 2 });
  for (const s of [-1, 1]) { K.box(s * (dw / 2 + 0.25), 0.7 + door / 2, d / 2 + 0.1, 1.15, door, 1.3, 0xd9c4a2, { jit: 0.14 }); }
  K.box(0, 0.7 + door + 0.75, d / 2 + 0.15, dw + 3.4, 1.6, 1.6, 0xe0cba8, { jit: 0.25 });
  recess(K, dw, door, 3.5, 0.7, d / 2);
  // plank door, half open, with bronze bands
  K.at(-dw / 2 + 0.3, 0.7, d / 2 - 0.35, -open, () => { for (let i = 0; i < 5; i++) K.box((i + 0.5) * dw / 5.2, door / 2, 0, dw / 5.4, door - 0.2, 0.28, TIMBER, { jit: 0.05, vary: 0.2 }); for (const y of [1.4, 4.2, 7]) K.box(dw / 2.1, y, 0, dw * 0.97, 0.4, 0.4, BRONZE, { mat: 'metal' }); K.at(dw * 0.82, 3.9, 0.35, 0, () => K.geo(new THREE.TorusGeometry(0.42, 0.09, 5, 10), BRONZE, { mat: 'metal' })); });
  // corner stones, windows, steps
  for (let i = 0, y = 0.7; y < h - 0.9; i++) { const q = R.range(1.1, 1.7); for (const a of [-1, 1]) for (const b of [-1, 1]) K.box(a * (w / 2 - (i % 2 ? 0.55 : 0.15)), y + q / 2, b * (d / 2 - (i % 2 ? 0.15 : 0.55)), i % 2 ? 2.2 : 1.1, q * 0.96, i % 2 ? 1.1 : 2.2, color, { jit: 0.12, vary: 0.12 }); y += q; }
  for (const s of [-1, 1]) { K.box(s * w / 2, h * 0.72, 0, 0.75, 1.9, 1.3, 0x2a1d18); K.box(s * (w / 2 + 0.1), h * 0.72 - 1.15, 0, 1, 0.45, 2.2, 0xd9c4a2); }
  K.box(0, 0.1, d / 2 + 1.2, dw + 2.6, 0.85, 1.7, STONE2, { jit: 0.15 });
  K.deform = old;
  const W = w * 0.955, D = d * 0.955;
  if (roof === 'gable') { K.at(0, 0, 0, ridge === 'x' ? Math.PI / 2 : 0, () => gable(K, ridge === 'x' ? D : W, ridge === 'x' ? W : D, h, (ridge === 'x' ? D : W) * 0.27, 1.2)); }
  else {
    for (let i = 0; i < 7; i++) K.pole((i / 6 - 0.5) * (W - 1.6), h - 0.35, -D / 2 - 0.9, (i / 6 - 0.5) * (W - 1.6), h - 0.35, D / 2 + 1.3, 0.38, 0.33, TIMBER, { sides: 7 });
    K.box(0, h + 0.25, 0, W + 1, 0.6, D + 1, 0xa9805a, { jit: 0.2 });
    for (let i = 0; i < 4; i++) K.at(0, 0, 0, i * Math.PI / 2, () => { const l = i % 2 ? D : W, o = (i % 2 ? W : D) / 2; const n = Math.round(l / 2.3); for (let j = 0; j < n; j++) { const q = R.range(0.8, 1.4); K.box(((j + 0.5) / n - 0.5) * l, h + 0.55 + q / 2, o, l / n * 0.95, q, 1.1, color, { jit: 0.25 }); } });
  }
}
/** the hall of Antiphates. origin on the ground at the middle of the building, porch towards +z */
export function hall(K, w = 34, d = 13, h = 14) {
  const porch = 7.5, floor = 1.9, z0 = d / 2;
  K.ringWall(w + 4, d + 2, -3, 3 + floor, 2.9, STONE2, { bulge: 0.3 }); K.box(0, floor - 0.35, 0, w + 4, 0.7, d + 2, STONE2);
  for (let i = 0; i < 3; i++) { const y = floor * (1 - i / 3), e = i * 1.15; K.box(0, y / 2 - 1.5, z0 + porch / 2 + 0.3 + e / 2, w + 3 + e * 1.6, y + 3, porch + 1 + e, i % 2 ? 0xc2ab89 : 0xd2bc98, { jit: 0.06 }); }
  for (let i = -5; i <= 5; i++) K.box(i * 3.2, floor + 0.02, z0 + porch / 2 + 0.3, 0.09, 0.04, porch, 0x7f6a55);
  K.at(0, floor, 0, 0, () => {
    const H = h - floor, dw = 6.6, dh = 11; K.ringWall(w, d, 0, H, 2.5, STONE, { skip: 0 });
    const side = (w - dw) / 2; for (const s of [-1, 1]) K.masonry(side, 0, H, 2.5, STONE, { x: s * (dw / 2 + side / 2), z: z0 });
    for (const s of [-1, 1]) { K.box(s * (dw / 2 + 0.4), dh / 2, z0 + 0.2, 1.5, dh, 1.6, 0xe0cba8); for (let i = 0; i < 7; i++) K.geo(new THREE.IcosahedronGeometry(0.28, 0).translate(s * (dw / 2 + 0.4), 1 + i * 1.5, z0 + 1.05), 0xd99b45, { mat: 'metal' }); }
    K.box(0, dh + 0.55, z0 + 0.2, dw + 5, 1.6, 1.9, 0xe0cba8, { jit: 0.12 }); recess(K, dw, dh, 5, 0, z0);
    for (const s of [-1, 1]) K.at(s * (dw / 2), 0, z0 - 0.4, s < 0 ? 1.15 : Math.PI - 1.15, () => { K.box(1.6, dh / 2, 0, 3.1, dh - 0.1, 0.4, 0x5a3826); for (const y of [1.5, 4.2, 6.9, 9.6]) K.box(1.6, y, 0, 3.15, 0.55, 0.52, BRONZE, { mat: 'metal' }); });
    // painted columns, wider at the top
    for (let i = 0; i < 6; i++) { const x = (i - 2.5) * 6.3 + (i < 3 ? -0.6 : 0.6), z = z0 + porch - 1; K.at(x, 0, z, 0, () => {
      K.lathe([[1.35, 0], [1.4, 0.55], [0.95, 0.6]], 14, 0x9c8a78); K.lathe([[0.9, 0.55], [1.18, H - 2.3]], 14, 0x9a4530, { facet: 0.06 });
      K.lathe([[1.2, H - 2.3], [1.25, H - 2.1], [1.85, H - 1.55], [1.8, H - 1.25], [1.3, H - 1.1]], 14, 0x2a2226); K.box(0, H - 0.85, 0, 3.5, 0.55, 3.5, 0x2a2226); }); }
    // entablature, with round beam ends and a painted band
    K.box(0, H + 0.35, porch / 2, w + 1.4, 1.5, d + porch + 0.6, 0x7a4b30); const fz = porch + z0 + 0.35;
    K.box(0, H + 0.35, fz, w + 1.5, 0.95, 0.35, 0x2f5f86); for (let i = 0; i < 21; i++) K.at((i - 10) * 1.68, H + 0.35, fz + 0.1, 0, () => K.lathe([[0.001, 0.3], [0.42, 0.28], [0.44, 0]], 10, i % 2 ? 0xe9d3a0 : 0xc4512f), Math.PI / 2);
    K.box(0, H + 1.15, porch / 2, w + 2.4, 0.4, d + porch + 1.6, 0xe0cba8);
    K.at(0, 0, porch / 2, 0, () => gable(K, w + 1, d + porch, H + 1.3, 6.4, 1.1, CLAY, 0x94553f));
    // bull's horns on the ridge and a great bronze shield in the gable
    K.at(0, H + 3.6, porch / 2 + (d + porch) / 2 + 0.1, 0, () => shield(K, 1.75, 1));
    for (const s of [-1, 1]) K.tube([[0, H + 8, fz + 0.8, 0.5], [s * 1.6, H + 8.3, fz + 0.8, 0.5], [s * 2.5, H + 9.6, fz + 0.8, 0.32], [s * 2.2, H + 11.2, fz + 0.8, 0.05]], 6, 0xe6d6b4);
  });
}
/** gate towers either side of the road and the lintel they carry. half = half the clear width */
export function gate(K, half, tw, td, h) {
  for (const s of [-1, 1]) K.at(s * (half + tw / 2), 0, 0, 0, () => { K.deform = p => { const k = 1 - 0.09 * Math.max(0, p.y / h); p.x *= k; p.z *= k; }; K.ringWall(tw, td, -3, h + 3, 2.9, STONE2, { bulge: 0.34 }); for (const a of [-1, 1]) for (const b of [-1, 1]) for (let y = -1, i = 0; y < h - 1; y += 2.1, i++) K.box(a * (tw / 2 - 0.4), y + 1, b * (td / 2 - 0.4), i % 2 ? 1.8 : 1.3, 2, i % 2 ? 1.3 : 1.8, STONE2, { jit: 0.2 }); K.box(0, h, 0, tw + 0.7, 0.9, td + 0.7, 0xd2bc98, { jit: 0.2 }); K.deform = null; });
  K.box(0, h + 1.5, 0, half * 2 + 7, 2.3, td * 0.72, 0xc9b190, { jit: 0.5 }); K.box(0, h + 2.8, 0, half * 2 + 5.4, 0.55, td * 0.86, 0xb39a7c, { jit: 0.25 }); for (const f of [-1, 1]) for (let i = -4; i <= 4; i++) K.at(i * 1.75, h + 1.5, f * td * 0.37, f < 0 ? Math.PI : 0, () => K.lathe([[0.001, 0.12], [0.3, 0.1], [0.34, 0.26], [0.6, 0.24], [0.66, 0]], 12, i % 2 ? 0xb39a7c : 0xe0cba8), Math.PI / 2);
  // two standing boar shapes carved on the slab above
  K.tris([-4.6, h + 2.7, 0.9, 4.6, h + 2.7, 0.9, 0, h + 7.6, 0.6], 0xc2ab89); K.tris([-4.6, h + 2.7, -0.9, 4.6, h + 2.7, -0.9, 0, h + 7.6, -0.6], 0xc2ab89);
  for (const s of [-1, 1]) { K.tris([s * 4.6, h + 2.7, 0.9, s * 4.6, h + 2.7, -0.9, 0, h + 7.6, 0], 0xb39a7c); K.tube([[s * 3, h + 3, 1, 0.3], [s * 2.1, h + 4, 1.05, 0.62], [s * 1.1, h + 5, 1.05, 0.5], [s * 0.75, h + 5.8, 1.1, 0.36]], 6, 0xd8c3a0); K.pole(s * 1.7, h + 4, 1.1, s * 0.6, h + 3.6, 1.1, 0.25, 0.2, 0xd8c3a0); }
  K.pole(0, h + 2.7, 1, 0, h + 6, 0.9, 0.28, 0.38, 0xa53a24);
}
export function amphora(K, h, color = CLAY, fallen = false) {
  const s = h / 4, body = () => {
    K.lathe([[0.001, 0], [0.34, 0], [0.3, 0.18], [0.62, 0.7], [1.08, 1.6], [1.18, 2.2], [0.98, 2.75], [0.5, 3.12], [0.38, 3.35], [0.4, 3.75], [0.62, 3.95], [0.6, 4.02], [0.4, 3.98], [0.3, 3.4]].map(p => [p[0] * s, p[1] * s]), 14,
      (x, y) => { y /= s; return y > 3.3 ? 0x2a1d18 : y > 2.4 && y < 2.75 ? 0x2a1d18 : y < 0.75 ? 0x2a1d18 : y > 1.5 && y < 1.7 ? 0xe4c79a : color; }, { vary: 0.08 });
    for (const k of [-1, 1]) K.tube([[k * 0.38 * s, 3.65 * s, 0, 0.09 * s], [k * 0.85 * s, 3.6 * s, 0, 0.1 * s], [k * 1.02 * s, 3.2 * s, 0, 0.1 * s], [k * 0.9 * s, 2.75 * s, 0, 0.09 * s]], 5, 0x2a1d18);
  };
  if (fallen) K.at(0, 1.1 * s, 0, 0, body, Math.PI / 2 - 0.1); else body();
}
export function bronzeJar(K, h) { // hydria for drawing water
  const s = h / 3, m = { mat: 'metal', facet: 0.03, vary: 0 };
  K.lathe([[0.001, 0], [0.55, 0], [0.42, 0.2], [0.8, 0.75], [1.2, 1.5], [1.22, 1.85], [0.95, 2.2], [0.48, 2.42], [0.42, 2.7], [0.7, 2.98], [0.66, 3.03], [0.36, 2.7], [0.3, 2.4]].map(p => [p[0] * s, p[1] * s]), 18, (x, y) => { y /= s; return y > 1.8 && y < 2.2 ? 0x7d4a22 : y > 0.75 && y < 1 ? 0x8f5a2b : 0xcf8a40; }, { ...m, quad: true });
  for (const k of [-1, 1]) K.tube([[k * 1.1 * s, 1.55 * s, 0, 0.09 * s], [k * 1.6 * s, 1.75 * s, 0, 0.1 * s], [k * 1.55 * s, 2.05 * s, 0, 0.1 * s], [k * 1.0 * s, 2.1 * s, 0, 0.09 * s]], 6, 0x9a6230, m);
  K.tube([[0, 2.9 * s, -0.5 * s, 0.09 * s], [0, 3.1 * s, -1.0 * s, 0.1 * s], [0, 2.6 * s, -1.25 * s, 0.1 * s], [0, 2.0 * s, -1.02 * s, 0.09 * s]], 6, 0x9a6230, m);
}
export function fish(K, L, color = 0x5f7f8c) { // hangs head down from the origin
  K.at(0, 0, 0, 0, () => {
    K.tube([[0, 0, 0, 0.05 * L], [0, -0.14 * L, 0, 0.045 * L], [0, -0.35 * L, 0.01 * L, 0.115 * L], [0, -0.62 * L, 0.02 * L, 0.15 * L], [0, -0.86 * L, 0.01 * L, 0.1 * L], [0, -L, 0, 0.02 * L]], 7, (x, y, z) => z > 0.05 * L ? 0xd9d6c4 : y > -0.2 * L ? 0x47606c : color, { quad: true, facet: 0.1 });
    K.tris([0, 0.03 * L, 0, 0, 0.13 * L, 0.18 * L, 0, -0.06 * L, 0.03 * L, 0, 0.03 * L, 0, 0, 0.13 * L, -0.18 * L, 0, -0.06 * L, -0.03 * L, 0, -0.4 * L, -0.1 * L, 0, -0.3 * L, -0.22 * L, 0, -0.55 * L, -0.12 * L], 0x47606c);
  });
}
/** drying rack along x; poles are whole trunks */
export function fishRack(K, len, h, n) {
  const R = K.rng; for (const s of [-1, 1]) { const x = s * len / 2; for (const k of [-1, 1]) K.pole(x + s * 0.5, -1, k * 2.1, x - s * 0.1, h + 1.1, -k * 0.45, 0.36, 0.24, TIMBER, { sides: 7 }); K.geo(new THREE.TorusGeometry(0.42, 0.16, 5, 8).rotateX(1.2).translate(x, h + 0.1, 0), 0xb59a6a); }
  for (const [y, z] of [[h, 0], [h * 0.62, 0.85]]) K.tube([[-len / 2 - 1.3, y + 0.1, z, 0.24], [0, y - 0.14, z, 0.22], [len / 2 + 1.3, y + 0.12, z, 0.17]], 7, 0x7b573a);
  for (let i = 0; i < n; i++) { const x = ((i + 0.5) / n - 0.5) * (len - 1.6), low = i % 3 === 2, y = low ? h * 0.62 : h, L = R.range(2.2, 3.6) * (low ? 0.75 : 1); K.rope(x, y + 0.2, low ? 0.85 : 0, x, y - 0.75, low ? 0.85 : 0, 0, 0.05); K.at(x, y - 0.75, low ? 0.85 : 0, R.range(-0.6, 0.6), () => fish(K, L, R.pick([0x5f7f8c, 0x6d8a86, 0x7c8590, 0x9a7f6a]))); }
}
export function fishingSpear(K, len, prongs = 3) { // stands on its butt, points up
  K.tube([[0, -1.2, 0, 0.17], [0.05, len * 0.5, 0, 0.19], [0, len, 0, 0.14]], 7, 0x7b573a); K.pole(0, len - 0.9, 0, 0, len + 0.2, 0, 0.24, 0.2, BRONZE, { mat: 'metal' });
  if (prongs === 1) { K.lathe([[0.16, len], [0.42, len + 0.6], [0.02, len + 2.3]], 4, 0xcf8a40, { mat: 'metal' }); return; }
  for (let i = -1; i <= 1; i++) { K.tube([[0, len, 0, 0.13], [i * 0.62, len + 0.45, 0, 0.12], [i * 0.72, len + 2 + (i ? 0 : 0.4), 0, 0.03]], 5, 0xcf8a40, { mat: 'metal' }); if (i) K.tris([i * 0.7, len + 1.7, 0, i * 0.98, len + 1.15, 0, i * 0.68, len + 1.3, 0], 0xcf8a40, { mat: 'metal' }); }
}
export function brazier(K, h, r = 1.1) {
  const m = { mat: 'metal', facet: 0.04 }; K.lathe([[0.001, h - r * 0.75], [r * 0.6, h - r * 0.6], [r, h - 0.12], [r * 1.12, h], [r * 0.9, h - 0.05], [0.001, h - r * 0.4]], 12, (x, y, z) => Math.hypot(x, z) < r * 0.75 && y > h - r * 0.45 ? 0x2a1712 : 0xb87a3a, { ...m, quad: true });
  for (let i = 0; i < 3; i++) { const a = i / 3 * 6.283 + 0.5, c = Math.cos(a), s = Math.sin(a); K.tube([[c * r * 0.75, h - r * 0.4, s * r * 0.75, 0.11], [c * r * 0.62, h * 0.45, s * r * 0.62, 0.1], [c * r * 1.05, 0.1, s * r * 1.05, 0.12], [c * r * 1.3, 0, s * r * 1.3, 0.13]], 5, 0x8f5a2b, m); }
  for (let i = 0; i < 6; i++) { const a = i * 1.1; K.pole(Math.cos(a) * r * 0.7, h - 0.15, Math.sin(a) * r * 0.7, -Math.cos(a + 0.5) * r * 0.4, h + 0.25, -Math.sin(a + 0.5) * r * 0.4, 0.12, 0.1, 0x3a241a); }
}
const BONE = 0xe6d9bb;
export function skull(K, s = 1) { // a man's skull, about 0.23 m
  K.at(0, 0.12 * s, 0, 0, () => { K.geo(new THREE.IcosahedronGeometry(0.115 * s, 1), BONE); K.box(0, -0.075 * s, 0.07 * s, 0.11 * s, 0.09 * s, 0.09 * s, BONE); for (const k of [-1, 1]) K.box(k * 0.042 * s, 0.005 * s, 0.099 * s, 0.045 * s, 0.045 * s, 0.03 * s, 0x2a1d18); });
}
export function bones(K, s = 1) { // rib cage and spine lying on the ground
  K.tube([[0, 0.1 * s, -0.9 * s, 0.05 * s], [0, 0.16 * s, 0, 0.05 * s], [0, 0.1 * s, 0.9 * s, 0.04 * s]], 5, BONE);
  for (let i = 0; i < 6; i++) { const z = (-0.5 + i * 0.19) * s, r = (0.36 + 0.1 * Math.sin(i * 0.6)) * s; for (const k of [-1, 1]) K.tube([[0, 0.14 * s, z, 0.032 * s], [k * r, 0.34 * s, z + 0.03 * s, 0.03 * s], [k * r * 0.95, 0.7 * s, z + 0.07 * s, 0.026 * s], [k * r * 0.35, 0.92 * s, z + 0.1 * s, 0.014 * s]], 4, BONE); }
}
export function longBone(K, l) { K.pole(-l / 2, 0.06, 0, l / 2, 0.06, 0, l * 0.06, l * 0.055, BONE, { sides: 5 }); for (const k of [-1, 1]) for (const j of [-1, 1]) K.geo(new THREE.IcosahedronGeometry(l * 0.085, 0).translate(k * l / 2, 0.07, j * l * 0.06), BONE); }
export function cypress(K, h) {
  const R = K.rng, r = h * R.range(0.1, 0.13), a = R() * 9; K.pole(0, -0.6, 0, 0, h * 0.2, 0, r * 0.28, r * 0.2, 0x5a4030);
  const p = [], n = 9; for (let i = 0; i <= n; i++) { const t = i / n; p.push([Math.sin(i * 1.7 + a) * r * 0.07, h * (0.08 + 0.92 * t), Math.cos(i * 2.1 + a) * r * 0.07, r * (t === 1 ? 0.03 : Math.pow(Math.sin(Math.PI * Math.min(0.995, 0.1 + 0.9 * Math.pow(t, 0.72))), 0.8)) * (i % 2 ? 1.12 : 0.9) + 0.01]); }
  K.tube(p, 9, (x, y) => (y / h > 0.6 ? 0x4b6238 : 0x37502f), { facet: 0.22 });
}
export function olive(K, h) {
  const R = K.rng, a = R() * 6; K.tube([[0, -0.4, 0, h * 0.1], [Math.cos(a) * 0.15 * h, h * 0.22, 0, h * 0.075], [-0.02 * h, h * 0.42, Math.sin(a) * 0.1 * h, h * 0.05]], 6, 0x7a6450, { facet: 0.12 });
  for (let i = 0; i < 6; i++) { const b = a + i * 1.05, q = i === 5 ? 0 : h * 0.26, y = h * (i === 5 ? 0.88 : 0.6 + 0.1 * Math.sin(i * 2.3)), x = Math.cos(b) * q, z = Math.sin(b) * q; K.pole(-0.02 * h, h * 0.38, 0, x, y, z, h * 0.03, h * 0.015, 0x7a6450, { sides: 4 }); K.rock(x, y, z, h * R.range(0.17, 0.23), R.pick([0x7f8f63, 0x8c9a6e, 0x6f8059]), { squash: 0.72, lump: 0.5, detail: 1 }); }
}
