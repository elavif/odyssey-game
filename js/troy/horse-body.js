// Outside of the wooden horse, in world coordinates. The horse looks north (-z); the ground is at BASE.
import { BASE, HORSE } from './layout.js';
import { V } from './horse-kit.js';

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), gauss = (x, s) => Math.exp(-x * x / (2 * s * s));
const WOOD = [0xbd8648, 0xa87440, 0xcc9654, 0x98683a, 0xb07f4c, 0x8a5e36], DARK = 0x4f3827, BRONZE = 0xc88a42, GOLD = 0xe3b252, ROPE = 0xb79c6c, RED = 0x9c2a22, SAFFRON = 0xe0a02c;
/** opening in the belly, a little larger than the hatch leaves */
export const HOLE = { x: 0.6, z0: 8.35, z1: 10.05, under: 6.72 };

const curve = (T, z) => { // non-uniform Catmull-Rom through rows [z, ...values]
  let i = 0; while (i < T.length - 2 && z > T[i + 1][0]) i++;
  const a = T[Math.max(i - 1, 0)], b = T[i], c = T[i + 1], d = T[Math.min(i + 2, T.length - 1)], h = c[0] - b[0], t = clamp((z - b[0]) / h), t2 = t * t, t3 = t2 * t;
  return b.map((_, k) => { if (!k) return z; const m0 = c[0] === a[0] ? 0 : (c[k] - a[k]) / (c[0] - a[0]) * h, m1 = d[0] === b[0] ? 0 : (d[k] - b[k]) / (d[0] - b[0]) * h; return (2 * t3 - 3 * t2 + 1) * b[k] + (t3 - 2 * t2 + t) * m0 + (3 * t2 - 2 * t3) * c[k] + (t3 - t2) * m1; });
};
const HULL = [[-3.7, 8.5, 9.0, 0.14], [-3.52, 7.85, 9.8, 0.95], [-3.0, 7.25, 10.4, 1.5], [-2, 6.85, 10.8, 1.85], [0, 6.75, 11.05, 2.1], [3, 6.68, 10.45, 2.12], [5.5, 6.7, 10.5, 2.12], [8, 6.72, 11.1, 2.2], [9.6, 6.74, 11, 2.08], [10.8, 6.95, 10.4, 1.65], [11.5, 7.7, 9.8, 0.95], [11.75, 8.6, 9.0, 0.12]];
/** a: 0 at the keel, 0.25 the right flank (+x), 0.5 the back; z along the body */
export function hull(a, z) {
  const [, y0, y1, w] = curve(HULL, z), t = a * Math.PI * 2, s = Math.sin(t), c = Math.cos(t), sg = (v, e) => Math.sign(v) * Math.abs(v) ** e;
  let x = w * sg(s, 0.86), y = (y0 + y1) / 2 - (y1 - y0) / 2 * sg(c, 0.86);
  x += Math.sign(x) * (0.3 * gauss(z + 0.2, 1.1) * gauss(y - 8.4, 1.1) + 0.36 * gauss(z - 8.1, 1.3) * gauss(y - 8.8, 1.2)) * clamp(Math.abs(x) - 0.6); // shoulders and haunches
  if (c < -0.8) y += 0.12 * (-c - 0.8) * 5; // ridge of the back
  return V(x, y, z);
}
export const hullOut = (p) => { const [, y0, y1] = curve(HULL, clamp(p.z, -3.7, 11.7)); return V(p.x, p.y - (y0 + y1) / 2, p.z < -2.5 ? (p.z + 2.5) * 2 : p.z > 10 ? (p.z - 10) * 2 : 0); };

// neck: centre y, z, half depth, half width, and the direction across (towards the crest)
const NECK = [[0, 8.9, 0.1, 2.5, 1.75], [0.25, 10.15, -1.4, 2.2, 1.42], [0.5, 11.5, -2.55, 1.56, 0.9], [0.75, 12.7, -3.35, 1.05, 0.62], [1, 13.35, -4.2, 0.86, 0.54]];
const neckC = v => { const n = curve(NECK, v); return V(0, n[1], n[2]); };
const neckFrame = v => { const t = V().subVectors(neckC(Math.min(1, v + 0.02)), neckC(Math.max(0, v - 0.02))).normalize(); return { t, b: V(0, -t.z, t.y) }; }; // b points back and up: the crest
export function neck(u, v) { const n = curve(NECK, v), { b } = neckFrame(v), a = u * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); return V(n[4] * Math.sign(s) * Math.abs(s) ** 0.9 * (c > 0 ? 1 - 0.35 * c * c : 1), n[1], n[2]).addScaledVector(b, n[3] * c); }

// head: s metres from the poll towards the muzzle; half width, up, down
const PHI = 0.98, HF = V(0, -Math.sin(PHI), -Math.cos(PHI)), HU = V(0, Math.cos(PHI), -Math.sin(PHI)), HO = V(0, 13.5, -4.15);
const HEAD = [[-0.35, 0.34, 0.3, 0.55], [0, 0.52, 0.48, 0.95], [0.55, 0.62, 0.52, 1.12], [1.1, 0.6, 0.48, 1.02], [1.7, 0.46, 0.42, 0.66], [2.4, 0.37, 0.36, 0.48], [2.95, 0.43, 0.38, 0.5], [3.3, 0.38, 0.3, 0.4], [3.46, 0.2, 0.12, 0.2]];
const headPt = (x, up, s) => HO.clone().addScaledVector(HF, s).addScaledVector(HU, up).setX(x);
export function head(u, s, grow = 0) { const [, w, a, b] = curve(HEAD, s), t = u * Math.PI * 2, S = Math.sin(t), C = Math.cos(t), e = 0.62; return headPt((w + grow) * Math.sign(S) * Math.abs(S) ** e, Math.sign(C) * Math.abs(C) ** e * ((C > 0 ? a : b) + grow), s); }
const range = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => a + (b - a) * i / n);

const under = (c, n) => (0.55 + 0.45 * clamp(n.y * 0.6 + 0.75)) * (0.8 + 0.2 * clamp((c.y - 6.5) / 4));

export function buildWood(g) {
  const R = g.rng, X = HOLE.x;
  // belly: plank edges chosen so that two of them run exactly along the sides of the hatch
  let a0 = 0; while (hull(a0, 9.2).x < X) a0 += 0.0005;
  const side = range(a0, 0.5, 15), us = [...side.map(a => -a).reverse(), ...side.slice(0)].sort((a, b) => a - b); // -0.5..-a0, a0..0.5
  const zs = [-3.69, -3.52, -3.25, -2.8, ...range(-2.3, HOLE.z0, 20), ...range(HOLE.z0, HOLE.z1, 4).slice(1), 10.5, 10.95, 11.3, 11.55, 11.74];
  g.boards(hull, us, zs, { cols: WOOD, lift: [0.02, 0.1], len: [4, 8], out: hullOut, shade: under, pegs: 0.042, skip: c => Math.abs(c.x) < X - 0.05 && c.y < 7.4 && c.z > HOLE.z0 && c.z < HOLE.z1 });
  // frame around the hatch, seen from below
  for (const s of [-1, 1]) g.box(s * (X + 0.13), 6.7, 9.2, 0.24, 0.12, 2.2, DARK); for (const z of [HOLE.z0 - 0.13, HOLE.z1 + 0.13]) g.box(0, 6.69, z, 1.7, 0.12, 0.24, DARK);
  // heavy outer ribs, like the frames of a ship turned outward
  for (const z of [-1.7, 2.1, 6.1, 10.5]) for (let i = 0; i < 26; i++) {
    const a = i / 26, b = (i + 1) / 26, p = hull(a, z), q = hull(b, z), o = hullOut(p).add(hullOut(q)).setZ(0).normalize();
    p.addScaledVector(o, 0.13); q.addScaledVector(o, 0.13); g.beam(p, q.addScaledVector(V().subVectors(q, p).normalize(), 0.05), 0.24, 0.16, DARK, V(0, 0, 1), 0.06);
  }
  g.boards(neck, range(0, 1, 18), range(0.04, 0.985, 13), { cols: WOOD, lift: [0.01, 0.075], len: [4, 7], pegs: 0.036, out: (c, u, v) => V().subVectors(c, neckC(clamp(v))), shade: (c, n) => 0.62 + 0.38 * clamp(n.y * 0.5 + 0.7) });
  const hc = c => { const s = V().subVectors(c, HO).dot(HF); return headPt(0, s < 1.4 ? -0.25 : 0, clamp(s, 0.2, 2.9)); };
  g.boards(head, range(1 / 28, 1 + 1 / 28, 14), [-0.34, 0, 0.3, 0.55, 0.85, 1.15, 1.45, 1.75, 2.1, 2.45, 2.75, 3.0, 3.25, 3.45], { cols: [0xcc9654, 0xbd8648, 0xd4a262, 0xb07f4c], lift: [0.005, 0.04], len: [4, 9], pegs: 0.026, out: c => V().subVectors(c, hc(c)), shade: (c, n) => 0.66 + 0.34 * clamp(n.y * 0.5 + 0.7) });
  for (let i = 0; i < 28; i++) g.tri(head(i / 28, 3.43, 0.035), head((i + 1) / 28, 3.43, 0.035), headPt(0, -0.04, 3.52), 0x7a5330, HF);
  for (const s of [-1, 1]) {
    // brow ridge, cheek bone, ears
    g.beam(headPt(s * 0.58, 0.4, 0.62), headPt(s * 0.61, 0.31, 1.3), 0.11, 0.13, 0x7a5a3e, V(1, 0, 0)); g.beam(headPt(s * 0.6, -0.22, 1.25), headPt(s * 0.42, -0.02, 2.2), 0.09, 0.14, 0xa67f52, V(1, 0, 0));
    const tip = headPt(s * 0.5, 1.45, -0.42), ea = headPt(s * 0.12, 0.42, 0.02), eb = headPt(s * 0.56, 0.36, 0.2), ec = headPt(s * 0.4, 0.4, -0.32), mid = headPt(s * 0.62, 0.95, -0.02), mi = headPt(s * 0.2, 0.98, -0.12), mb = headPt(s * 0.44, 0.98, -0.5), cup = headPt(s * 0.36, 0.86, -0.2);
    for (const [p, q, r, k] of [[ea, mi, ec, 1], [mi, mb, ec, 1], [mi, tip, mb, 1], [eb, ec, mid, .9], [ec, mb, mid, .9], [mb, tip, mid, .9]]) { g.tri(p, q, r, g.tone(0x9c7a55, 0.05).multiplyScalar(k)); g.tri(p, r, q, g.tone(0x9c7a55, 0.05).multiplyScalar(k)); }
    for (const [p, q] of [[ea, mi], [mi, tip], [tip, mid], [mid, eb], [eb, ea]]) g.tri(p, q, cup, g.tone(0x6a4630, 0.05), HF);
  }
  // mane: standing boards along the crest, cut to points, in two alternating depths
  for (let i = 0; i < 34; i++) {
    const v = 0.17 + i / 33 * 0.83, { t, b } = neckFrame(v), c = neck(0, v), h = (0.62 + 0.42 * Math.sin(Math.min(1, v * 1.1) * Math.PI) ** 0.7) * (i % 2 ? 1 : 0.84), w = 0.15, k = g.tone(i % 2 ? 0x5a2a1c : 0x3c2519, 0.12);
    const d = b.clone().addScaledVector(t, -0.5).normalize(), T = 0.075 + (i % 2) * 0.03, q = (x, o, l) => c.clone().addScaledVector(d, l).addScaledVector(t, o).setX(x), A = [q(-T, -w, -0.2), q(-T, w, -0.2), q(-T, w, h * 0.78), q(-T, -w * 0.3, h), q(-T, -w, h * 0.7)], B = A.map(p => p.clone().setX(T));
    for (const [P, s] of [[A, -1], [B, 1]]) { g.quad(P[0], P[1], P[2], P[4], k, V(s, 0, 0), [i * .3, 0, i * .3, .12, i * .3 + .4, .12, i * .3 + .4, 0]); g.tri(P[4], P[2], P[3], k, V(s, 0, 0)); }
    for (let j = 1; j < 5; j++) { const l = (j + 1) % 5, m = A[j].clone().add(A[l]).multiplyScalar(0.5).sub(q(0, 0, h * 0.4)).setX(0); g.quad(A[j], A[l], B[l], B[j], k.clone().multiplyScalar(0.8), m); }
  }
  for (let i = 0; i < 5; i++) { const x = (i - 2) * 0.13; g.beam(headPt(x * 0.7, 0.5, -0.3), headPt(x * 1.5, 0.56, 0.75 - Math.abs(x) * 0.9), 0.13, 0.08, i % 2 ? 0x5a2a1c : 0x3c2519, V(1, 0, 0)); } // forelock
  // legs
  const FL = [[2.0, 0, 0, 0.47, 0.5], [2.45, 0, 0.02, 0.43, 0.46], [2.8, 0, 0.1, 0.3, 0.32], [3.3, 0, 0.05, 0.27, 0.29], [4.1, 0, -0.02, 0.29, 0.32], [4.55, 0, -0.1, 0.4, 0.43], [5.0, 0, -0.05, 0.36, 0.42], [6, 0.02, 0, 0.5, 0.66], [7, 0, 0.0, 0.6, 0.94], [7.9, -0.02, -0.05, 0.66, 1.08], [8.7, -0.2, -0.1, 0.5, 0.85], [9.3, -0.6, -0.1, 0.25, 0.4]];
  const HL = [[2.0, 0, 0, 0.47, 0.5], [2.45, 0, 0.02, 0.43, 0.46], [2.8, 0, 0.12, 0.3, 0.32], [3.4, 0, 0.26, 0.28, 0.3], [4.3, 0, 0.42, 0.31, 0.35], [4.8, 0, 0.5, 0.38, 0.48], [5.3, 0, 0.3, 0.36, 0.5], [6.1, 0.02, 0.05, 0.52, 0.86], [7, 0, -0.02, 0.64, 1.22], [8, 0, 0.1, 0.72, 1.42], [8.9, -0.15, 0.2, 0.58, 1.1], [9.6, -0.6, 0.2, 0.25, 0.5]];
  for (const [lx, lz] of HORSE.legs) {
    const T = lz > 4 ? HL : FL, sg = Math.sign(lx), P = (u, y) => { const [, dx, dz, rx, rz] = curve(T, y), a = u * Math.PI * 2, S = Math.sin(a), C = Math.cos(a); return V(lx + sg * (dx - 0.75 * C * C * C * C * clamp((y - 6.5) / 1.6)) + rx * Math.sign(S) * Math.abs(S) ** 0.8, y, lz + dz + rz * Math.sign(C) * Math.abs(C) ** 0.8); };
    g.boards(P, range(0, 1, 12), [2.5, 2.8, 3.1, 3.5, 3.9, 4.25, 4.55, 4.85, 5.2, 5.6, 6.1, 6.6, 7.1, 7.6, 8.1, 8.5, 8.9, 9.25], { cols: WOOD, lift: [0.0, 0.05], len: [5, 9], pegs: 0.034, out: (c, u, y) => { const [, dx, dz] = curve(T, y); return V(c.x - lx - sg * dx, 0, c.z - lz - dz); }, shade: (c) => 0.72 + 0.28 * clamp((c.y - 2) / 4) });
    // hoof, its block, axle, two solid wheels, the track board
    for (let i = 0; i < 10; i++) { const y = [2.0, 2.52], a = i / 10, b = (i + 1) / 10, c = V(lx, 2.2, lz); const q = (u, h) => P(u, h).addScaledVector(V().subVectors(P(u, h), V(lx, h, lz)), h < 2.2 ? 0.12 : 0.05); g.quad(q(a, y[0]), q(b, y[0]), q(b, y[1]), q(a, y[1]), g.tone(0x33241b, 0.12), V().subVectors(q((a + b) / 2, 2.2), c)); g.tri(q(a, 2.52), q(b, 2.52), V(lx, 2.52, lz), 0x33241b, V(0, 1, 0)); }
    g.box(lx, 1.88, lz, 0.98, 0.2, 1.08, 0x8a6644); for (const s of [-1, 1]) g.box(lx, 1.66, lz + s * 0.0, 0.5, 0.26, 1.0, DARK);
    g.beam(V(lx - 0.55, 1.62, lz), V(lx + 0.55, 1.62, lz), 0.17, 0.17, DARK, V(0, 0, 1));
    for (const s of [-1, 1]) { const c = V(lx + s * 0.42, 1.62, lz), k = [g.tone(0x8a6644), g.tone(0x745238), g.tone(0x94704a)], r = 0.55, N = 20; // wheels of three planks
      for (const f of [-1, 1]) for (let i = 0; i < N; i++) { const a = i / N * Math.PI * 2, b = (i + 1) / N * Math.PI * 2, q = w => V(c.x + f * 0.075, c.y + Math.sin(w) * r, c.z + Math.cos(w) * r), m = Math.sin((a + b) / 2) * r; g.tri(q(a), q(b), V(c.x + f * 0.075, c.y, c.z), k[m > 0.2 ? 0 : m < -0.2 ? 2 : 1], V(f, 0, 0), [q(a).z / 2.4, q(a).y / 1.4, q(b).z / 2.4, q(b).y / 1.4, c.z / 2.4, c.y / 1.4]); }
      for (let i = 0; i < N; i++) { const a = i / N * Math.PI * 2, b = (i + 1) / N * Math.PI * 2, q = (w, x) => V(c.x + x, c.y + Math.sin(w) * r, c.z + Math.cos(w) * r); g.quad(q(a, -0.075), q(b, -0.075), q(b, 0.075), q(a, 0.075), 0x4a3424, V().subVectors(q((a + b) / 2, 0), c)); }
      for (const z of [-0.24, 0.24]) g.beam(V(c.x + s * 0.09, 1.62 - 0.42, lz + z), V(c.x + s * 0.09, 1.62 + 0.42, lz + z), 0.09, 0.05, DARK, V(0, 0, 1)); }
  }
  for (const x of [-1.7, 1.7]) for (const o of [-0.42, 0.42]) for (let i = 0; i < 4; i++) g.beam(V(x + o + R.range(-.02, .02), BASE + 0.035, -2.4 + i * 3.4), V(x + o + R.range(-.03, .03), BASE + 0.035, 0.95 + i * 3.4), 0.3, 0.07, 0x7a5a3e, V(1, 0, 0)); // boards it was rolled in on
}

export function buildBronze(g) {
  const ring = (s, w, grow, col = BRONZE) => { for (let i = 0; i < 20; i++) { const a = i / 20, b = (i + 1) / 20, A = head(a, s - w, grow), B = head(b, s - w, grow), C = head(b, s + w, grow), D = head(a, s + w, grow), o = V().addVectors(A, C).multiplyScalar(0.5).sub(headPt(0, 0, s)).projectOnPlane(HF); g.quad(A, B, C, D, g.tone(col, 0.06), o); for (const [P, Q, f] of [[A, B, -1], [D, C, 1]]) g.quad(P, Q, headPt(Q.x * .92, V().subVectors(Q, HO).dot(HU) * .92, s + f * w), headPt(P.x * .92, V().subVectors(P, HO).dot(HU) * .92, s + f * w), 0x7a5226, HF.clone().multiplyScalar(f)); } };
  ring(1.62, 0.075, 0.075); ring(2.55, 0.085, 0.07); ring(0.12, 0.07, 0.08);
  for (const s of [-1, 1]) {
    const strap = (a, b, w = 0.13) => g.beam(a, b, 0.05, w, BRONZE, V(1, 0, 0), 0.06);
    strap(headPt(s * 0.67, -0.05, 0.1), headPt(s * 0.7, -0.3, 0.72)); strap(headPt(s * 0.7, -0.3, 0.72), headPt(s * 0.52, -0.2, 1.62)); strap(headPt(s * 0.53, -0.1, 1.62), headPt(s * 0.45, -0.16, 2.55), 0.11);
    g.disc(headPt(s * 0.7, -0.42, 0.7), V(s, 0, 0), 0.25, 0.09, GOLD, 14, 0.08, BRONZE); g.disc(headPt(s * 0.55, -0.16, 1.62), V(s, 0, 0), 0.15, 0.07, GOLD, 10, 0.06, BRONZE); // cheek discs
    g.disc(headPt(s * 0.47, -0.18, 2.58), V(s, 0, 0), 0.17, 0.05, BRONZE, 12, 0.05, GOLD);
    const N = 14, ey = (a, k, x) => headPt(s * (0.635 + x), 0.12 + Math.sin(a) * 0.17 * k + Math.cos(a) * 0.05 * k, 0.98 + Math.cos(a) * 0.3 * k); // bronze rim of the eye
    for (let i = 0; i < N; i++) { const a = i / N * Math.PI * 2, b = (i + 1) / N * Math.PI * 2; g.quad(ey(a, 1.3, -0.03), ey(b, 1.3, -0.03), ey(b, 1, 0.055), ey(a, 1, 0.055), GOLD, V(s, 0, 0)); }
  }
  // frontlet with a sun disc between the eyes
  const f = (x, s) => headPt(x, curve(HEAD, s)[2] + 0.07, s), F = [[0.17, 0.85], [0.26, 1.2], [0.17, 1.6], [0.1, 2.5]];
  for (let i = 0; i < 3; i++) for (const s of [-1, 1]) g.quad(f(0, F[i][1]).addScaledVector(HU, .06), f(0, F[i + 1][1]).addScaledVector(HU, .06), f(s * F[i + 1][0], F[i + 1][1]), f(s * F[i][0], F[i][1]), g.tone(BRONZE, 0.05), HU);
  g.disc(f(0, 1.18).addScaledVector(HU, 0.04), HU, 0.23, 0.08, GOLD, 14);
  for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2, c = f(0, 1.18).addScaledVector(HU, 0.06), q = (w, r) => c.clone().addScaledVector(HF, Math.cos(w) * r).add(V(Math.sin(w) * r, 0, 0)); g.tri(q(a - 0.16, 0.24), q(a + 0.16, 0.24), q(a, 0.37), GOLD, HU); }
  // chest boss, bands on the legs, wheel hubs
  g.disc(V(0, 9.0, -3.7), V(0, 0.1, -1), 0.72, 0.22, GOLD, 20, 0.14, BRONZE);
  for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2, q = (w, r) => V(Math.cos(w) * r, 9 + Math.sin(w) * r, -3.8 + (r > .6 ? .05 : -.03)); g.tri(q(a - .13, .44), q(a + .13, .44), q(a, .7), BRONZE, V(0, 0, -1)); }
  const band = (x, y, z, rx, rz, h) => { for (let i = 0; i < 14; i++) { const q = (k, Y, f = 1) => { const a = k / 14 * Math.PI * 2, S = Math.sin(a), C = Math.cos(a); return V(x + f * rx * Math.sign(S) * Math.abs(S) ** 0.8, Y, z + f * rz * Math.sign(C) * Math.abs(C) ** 0.8); }; g.quad(q(i, y - h), q(i + 1, y - h), q(i + 1, y + h), q(i, y + h), g.tone(BRONZE, 0.05), q(i + .5, y).sub(V(x, y, z))); for (const s of [-1, 1]) g.quad(q(i, y + s * h), q(i + 1, y + s * h), q(i + 1, y + s * h, .8), q(i, y + s * h, .8), 0x7a5226, V(0, s, 0)); } };
  for (const [x, z] of HORSE.legs) { const h = z > 4; band(x, 2.56, z + 0.02, 0.5, 0.53, 0.06); band(x, h ? 5.2 : 4.95, z + (h ? 0.34 : -0.05), 0.45, h ? 0.58 : 0.5, 0.08); for (const s of [-1, 1]) g.disc(V(x + s * 0.5, 1.62, z), V(s, 0, 0), 0.15, 0.06, BRONZE, 10); }
}

const swag = (n, a, b, za, zb, sag) => Array.from({ length: n + 1 }, (_, i) => { const t = i / n, z = za + (zb - za) * t; let u = a + (b - a) * t - Math.sign(a) * sag * 4 * t * (1 - t); const p = hull(u, z); return p.addScaledVector(hullOut(p).setZ(0).normalize(), 0.18); });
/** ropes, cloth, garlands, eyes; the extra attribute holds the sway: x amplitude, y phase */
export function buildSoft(g) {
  const R = g.rng, still = (p, n, e) => { e[0] = e[1] = 0; };
  g.extra = still;
  const leaves = (pts, r, dens, flower = 0.16) => { // a garland: a dark core with leaves and flowers around it
    g.tube(pts.filter((_, i) => i % 2 === 0 || i === pts.length - 1).map(p => [p.x, p.y, p.z, r * 0.38]), 5, 0x26331b);
    for (let i = 0; i < pts.length - 1; i++) { const L = pts[i].distanceTo(pts[i + 1]), n = Math.round(L * dens);
      for (let k = 0; k < n; k++) {
        const c = pts[i].clone().lerp(pts[i + 1], R()), t = V().subVectors(pts[i + 1], pts[i]).normalize(), d = V(R() - .5, R() - .5, R() - .5).projectOnPlane(t).normalize(), fl = R() < flower;
        c.addScaledVector(d, r * (fl ? 0.95 : 0.55));
        if (fl) { const s = R.range(0.07, 0.12), e = V().crossVectors(d, t), col = R.pick([0xf0e6d0, 0xf0e6d0, SAFFRON, 0xc23a34]), tip = c.clone().addScaledVector(d, s * 0.5); for (let j = 0; j < 5; j++) { const q = w => c.clone().addScaledVector(t, Math.cos(w) * s).addScaledVector(e, Math.sin(w) * s); g.tri(q(j * 1.257), q(j * 1.257 + 1.25), tip, g.tone(col, .08), d); } }
        else { const l = R.range(0.2, 0.36), e = V().crossVectors(d, t).multiplyScalar(R.range(0.05, 0.08)), f = d.clone().addScaledVector(t, R.range(-1.4, 1.4)).normalize(), m = c.clone().addScaledVector(f, l * 0.45), tip = c.clone().addScaledVector(f, l), k = g.tone(R.pick([0x5f7a38, 0x4a6530, 0x7a8c48, 0x3d5530]), .12); g.tri(c, m.clone().add(e), tip, k, d); g.tri(c, tip, m.clone().sub(e), k, d); }
      } }
  };
  const ribbon = (p, dir, L, w, col, seg = 6) => { // hangs down and sways
    const ph = R() * 6; g.extra = (q, n, e) => { e[0] = clamp((p.y - q.y) / L) ** 1.4 * 0.32; e[1] = ph; };
    let a = p.clone(), k = g.tone(col, .06); for (let i = 0; i < seg; i++) { const b = p.clone().add(V(Math.sin(i * 1.1 + ph) * 0.05, -L * (i + 1) / seg, 0)).addScaledVector(dir, 0.1 * Math.sin(i * 1.3 + ph)), s = V().crossVectors(dir, V(0, 1, 0)).normalize().multiplyScalar(w / 2), tl = i === seg - 1; if (tl) { g.tri(a.clone().add(s), a.clone().sub(s), b.clone().add(s), k, dir); g.tri(a.clone().add(s), a.clone().sub(s), b.clone().sub(s), k, dir); } else g.quad(a.clone().add(s), a.clone().sub(s), b.clone().sub(s), b.clone().add(s), k, dir); a = b; }
    g.extra = still;
  };
  // wreath around the neck, low on the chest
  const wreath = range(0, 1, 34).map(u => { const v = 0.57 + 0.11 * Math.cos(u * Math.PI * 2), p = neck(u, v); return p.addScaledVector(V().subVectors(p, neckC(v)).normalize(), 0.2); }); leaves(wreath, 0.32, 95, 0.17);
  for (const u of [0.38, 0.45, 0.55, 0.62]) { const p = wreath[Math.round(u * 34)]; ribbon(p.clone(), V((u - .5) * 3, 0, -1).normalize(), R.range(1.4, 2.4), 0.16, R.pick([RED, SAFFRON, 0xe9dcc0])); }
  // swags along the flanks, tied up with ribbons
  for (const s of [-1, 1]) {
    const Z = [-1.2, 2.1, 6.1, 10.2]; for (let i = 0; i < 3; i++) leaves(swag(16, s * 0.36, s * 0.36, Z[i], Z[i + 1], 0.085), 0.2, 62);
    for (const z of Z) { const p = hull(s * 0.355, z); p.addScaledVector(hullOut(p).setZ(0).normalize(), 0.3); for (let j = 0; j < 2; j++) ribbon(p.clone().add(V(0.02 * s, 0, (j - .5) * 0.2)), V(s, 0, 0), R.range(1.1, 1.9), 0.13, j ? SAFFRON : RED); }
    ribbon(headPt(s * 0.72, -0.1, 0.12), V(s, 0, 0), 1.7, 0.12, RED); ribbon(headPt(s * 0.7, -0.05, 0.02), V(s, 0, 0), 1.3, 0.1, SAFFRON);
  }
  leaves(range(0.1, 0.9, 16).map(u => head(u - 0.5, -0.12, 0.12)), 0.15, 60, .25); // crown behind the ears
  // the cloth on its back: crimson with a saffron border and rays
  const nz = 24, na = 54, A0 = 0.245, cl = (i, j) => { const a = A0 + (1 - 2 * A0) * i / na, z = 2.75 + 2.9 * j / nz, p = hull(a, z); return p.addScaledVector(hullOut(p).setZ(0).normalize(), 0.19 + 0.02 * Math.sin(j * 1.1 + i * .6)); };
  for (let i = 0; i < na; i++) for (let j = 0; j < nz; j++) {
    const e = Math.min(i, na - 1 - i, j, nz - 1 - j), dx = Math.min(Math.abs(i - 13), Math.abs(i - na + 14)), dz = j - 11.5, r = Math.hypot(dx * 1.1, dz), col = e < 2 ? SAFFRON : e === 3 || e === 4 ? ((i + (e === 3 ? 0 : 2)) % 4 < 2 === (j % 4 < 2) ? 0x2b2c52 : 0xd9b36a) : r < 2.6 ? 0xe8b545 : r > 3.2 && r < 6 - ((Math.atan2(dz, dx * 1.1) * 8 / Math.PI + 20) % 1 > .5 ? 2 : 0) && ((Math.atan2(dz, dx * 1.1) * 8 / Math.PI + 20.25) % 1 < .5) ? SAFFRON : RED;
    g.quad(cl(i, j), cl(i + 1, j), cl(i + 1, j + 1), cl(i, j + 1), g.tone(col, .05), hullOut(cl(i, j)));
  }
  for (const i of [0, na]) for (let j = 0; j <= nz; j++) { const p = cl(i, j); g.extra = (q, n, e) => { e[0] = clamp((p.y - q.y) / .5) * 0.06; e[1] = j; }; g.tube([[p.x, p.y, p.z, .022], [p.x, p.y - .3, p.z, .03], [p.x, p.y - .46, p.z, .05]], 4, j % 2 ? SAFFRON : 0xe9dcc0); } g.extra = still;
  // tail: thick plaited ropes, tied three times. It ends well above head height.
  for (let i = 0; i < 17; i++) { const a = i * 2.4, r = 0.3 * Math.sqrt((i + 0.5) / 17), p = []; for (let k = 0; k <= 12; k++) { const t = k / 12, sp = [1, 1.2, .95, 1.3, 1.5, 1.2, 1.45, 1.6, 1.35, 1.1, 1.4, 1.6, 1.8][k], w = a + t * 3, y = 10.5 - R() * .08 + 0.5 * Math.sin(Math.min(1, t * 3.2) * Math.PI) * .9 - (5.7 + (i * 7 % 5) * .15) * t ** 1.35, z = 11.1 + 1.45 * Math.sin(Math.min(1, t * 1.55) * Math.PI / 2) - 0.35 * t; p.push([Math.cos(w) * r * sp, y + (t < .2 ? Math.sin(w) * r : 0), z + Math.sin(w) * r * sp, 0.105 - 0.085 * t ** 4]); } g.extra = (q, n, e) => { e[0] = clamp((10 - q.y) / 6) ** 2 * 0.14; e[1] = 1; }; g.tube(p, 5, i % 3 ? 0x5e4632 : 0x8a6d49, .1); }
  for (const [y, z, r] of [[9.95, 12.17, .4], [8.1, 12.38, .4], [6.4, 12.3, .42]]) for (let k = 0; k < 3; k++) { const p = []; for (let i = 0; i <= 12; i++) { const a = i / 12 * Math.PI * 2; p.push([Math.cos(a) * r, y + k * .1 - .1, z + Math.sin(a) * r, .06]); } g.tube(p, 4, k === 1 ? SAFFRON : RED); }
  g.extra = still;
  // lashings on the legs and at the neck, reins, tow ropes lying in front
  for (const [x, z] of HORSE.legs) for (const [y, dz, r] of z > 4 ? [[3.45, .26, .36], [3.55, .28, .36], [3.65, .3, .36], [6.2, .02, .78], [6.32, .02, .8]] : [[3.4, .04, .35], [3.5, .03, .35], [3.6, .02, .35], [6, 0, .68], [6.12, 0, .7]]) { const p = [], rx = Math.min(r, .3 + r * .32) + .03; for (let i = 0; i <= 12; i++) { const a = i / 12 * Math.PI * 2; p.push([x + Math.cos(a) * rx * 1.08, y + Math.sin(a * 2) * .03, z + dz + Math.sin(a) * r * 1.06, .045]); } g.tube(p, 5, ROPE); }
  for (const s of [-1, 1]) { g.rope(headPt(s * 0.5, -0.25, 2.62), neck(s * 0.2, 0.36).add(V(s * 0.12, 0, 0)), 0.75, 0.05, 0x7c2a20, 12); g.rope(neck(s * 0.2, 0.36).add(V(s * 0.12, 0, 0)), V(s * 0.3, 11.15, 1), 0.1, 0.05, 0x7c2a20, 6);
    const p = [[s * 1.7, 1.6, -0.55, .06], [s * 1.68, 1.12, -0.95, .06]]; for (let i = 0; i < 16; i++) p.push([s * (1.7 + Math.sin(i * .7 + s) * .35 * i / 8), 1.06, -1.5 - i * .5, .06]); p.push([s * 2.55, 1.07, -9.15, .06]); g.tube(p, 6, ROPE);
    for (let k = 0; k < 3; k++) { const q = []; for (let i = 0; i <= 14; i++) { const a = i / 14 * Math.PI * 2; q.push([s * 2.3 + Math.cos(a) * (.42 - k * .05), 1.06 + k * .1, -9.4 + Math.sin(a) * (.42 - k * .05), .055]); } g.tube(q, 5, ROPE); } }
  // eyes: near-black with one small cold glint; nostrils and mouth
  for (const s of [-1, 1]) {
    const ey = (a, k, x) => headPt(s * (0.635 + x), 0.12 + Math.sin(a) * 0.17 * k + Math.cos(a) * 0.05 * k, 0.98 + Math.cos(a) * 0.3 * k);
    for (let i = 0; i < 14; i++) { const a = i / 14 * Math.PI * 2, b = a + Math.PI / 7; g.quad(ey(a, 1.05, .035), ey(b, 1.05, .035), ey(b, .5, .1), ey(a, .5, .1), 0x0a0708, V(s, 0, 0)); g.tri(ey(a, .5, .1), ey(b, .5, .1), ey(0, 0, .12), 0x060405, V(s, 0, 0)); }
    g.tri(headPt(s * .752, .19, .88), headPt(s * .752, .22, .95), headPt(s * .752, .17, .95), 0xdfe8ff, V(s, 0, 0));
    const N = headPt(s * 0.445, 0.02, 3.02), nq = (a, k) => N.clone().addScaledVector(HF, Math.cos(a) * .15 * k).addScaledVector(HU, Math.sin(a) * .1 * k + Math.cos(a) * .05).add(V(s * (.03 - Math.max(0, Math.cos(a)) * .05), 0, 0));
    for (let i = 0; i < 8; i++) g.tri(nq(i * .785, 1), nq(i * .785 + .785, 1), nq(0, 0), 0x120b08, V(s, 0, 0));
    g.beam(headPt(s * 0.4, -0.22, 2.5), headPt(s * 0.34, -0.2, 3.38), 0.1, 0.045, 0x1a0f0a, V(1, 0, 0), 0);
  }
  g.beam(headPt(-.3, -.21, 3.4), headPt(.3, -.21, 3.4), 0.05, .05, 0x1a0f0a, HF, 0);
}
