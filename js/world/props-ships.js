// Greek ships, human-sized: about 19 m long, black hull, painted eye, curved stern. Prow points to +z, waterline at y=0.
import { PALETTE as P } from '../core/config.js';
const L = 19, BLACK = 0x1d1a1c, RED = 0x8e3420, WOOD = 0x8a6242, LINEN = 0xe4d5b2;
const beam = t => 0.07 + 1.95 * Math.pow(Math.max(0, Math.sin(Math.PI * Math.min(1, Math.max(0, t)))), 0.62);
const keel = t => -0.72 + 1.15 * Math.pow(Math.abs(2 * t - 1), 7);
const gun = t => 1.12 + (t < 0.5 ? 1.45 * Math.pow(1 - 2 * t, 3.2) : 1.05 * Math.pow(2 * t - 1, 3.2));
/** point on the hull; s 0 keel .. 1 gunwale, side +-1, k scales the width (inner skin < 1) */
function hullPoint(t, s, side, k = 1, lift = 0) {
  return [side * beam(t) * k * Math.pow(Math.sin(s * Math.PI / 2), 0.75), keel(t) + (gun(t) - keel(t)) * Math.pow(s, 1.45) + lift, (t - 0.5) * L];
}
/** hull between stations t0 and t1; broken ends are ragged */
export function hull(K, t0 = 0, t1 = 1) {
  const R = K.rng, N = Math.max(4, Math.round(20 * (t1 - t0))), M = 7;
  for (const side of [-1, 1]) {
    const rag0 = [], rag1 = []; for (let j = 0; j <= M; j++) { rag0.push(t0 > 0 ? R.range(-0.05, 0.06) : 0); rag1.push(t1 < 1 ? R.range(-0.06, 0.05) : 0); }
    const T = (i, j) => t0 + rag0[j] * Math.max(0, 1 - i / 2) + (t1 - t0) * i / N + rag1[j] * Math.max(0, 1 - (N - i) / 2);
    const outer = { [BLACK]: [], [RED]: [], [0x2c2422]: [], [0xc8a566]: [] }, inner = [], rail = [];
    const quad = (o, A, B, C, D) => { if (side > 0) o.push(...A, ...B, ...C, ...A, ...C, ...D); else o.push(...A, ...C, ...B, ...A, ...D, ...C); };
    for (let i = 0; i < N; i++) {
      for (let j = 0; j < M; j++) {
        const s0 = j / M, s1 = (j + 1) / M, col = j < 3 ? 0x2c2422 : j === 6 ? RED : BLACK;
        quad(outer[col], hullPoint(T(i, j), s0, side), hullPoint(T(i, j + 1), s1, side), hullPoint(T(i + 1, j + 1), s1, side), hullPoint(T(i + 1, j), s0, side));
        quad(inner, hullPoint(T(i + 1, j), s0, side, 0.93, 0.06), hullPoint(T(i + 1, j + 1), s1, side, 0.93, 0.02), hullPoint(T(i, j + 1), s1, side, 0.93, 0.02), hullPoint(T(i, j), s0, side, 0.93, 0.06));
      }
      const a = T(i, M), b = T(i + 1, M);
      quad(rail, hullPoint(a, 1, side, 1.05, 0), hullPoint(a, 1, side, 1.04, 0.1), hullPoint(b, 1, side, 1.04, 0.1), hullPoint(b, 1, side, 1.05, 0));
      quad(rail, hullPoint(a, 1, side, 1.04, 0.1), hullPoint(a, 1, side, 0.9, 0.1), hullPoint(b, 1, side, 0.9, 0.1), hullPoint(b, 1, side, 1.04, 0.1));
      quad(rail, hullPoint(a, 1, side, 0.9, 0.1), hullPoint(a, 1, side, 0.9, -0.08), hullPoint(b, 1, side, 0.9, -0.08), hullPoint(b, 1, side, 0.9, 0.1));
    }
    for (const c in outer) if (outer[c].length) K.tris(outer[c], +c, { vary: 0, facet: 0.12, mat: 'ship' });
    K.tris(inner, 0x6d4a31, { vary: 0, facet: 0.12, mat: 'ship' }); K.tris(rail, 0xa87b4a, { vary: 0, mat: 'ship' });
    // the painted eye follows the curve of the bow
    if (t1 === 1) {
      const ell = (rt, rs, off, col, pinch) => { const o = [], ct = 0.868, cs = 0.735, n = 12, pt = (a) => { const x = Math.cos(a), y = Math.sin(a) * (pinch ? 1 - 0.35 * x * x : 1); const p = hullPoint(ct + x * rt, cs + y * rs, side); p[0] += side * off; return p; }; const c = hullPoint(ct, cs, side); c[0] += side * (off + 0.02);
        for (let i = 0; i < n; i++) { const A = pt(i / n * 6.2832), B = pt((i + 1) / n * 6.2832); if (side > 0) o.push(...c, ...B, ...A); else o.push(...c, ...A, ...B); } K.tris(o, col, { vary: 0, facet: 0, mat: 'ship' }); };
      ell(0.048, 0.150, 0.05, 0xb5502c, true); ell(0.041, 0.118, 0.075, 0xf3e8cf, true); ell(0.0175, 0.085, 0.10, 0x14100f, false); ell(0.006, 0.028, 0.13, 0xf3e8cf, false);
    }
    // ribs
    for (let t = Math.max(0.12, t0 + 0.02); t < Math.min(0.9, t1); t += 0.075) { const p = []; for (let j = 1; j <= 6; j++) { const q = hullPoint(t, j / 6, side, 0.9, 0.05); p.push([...q, 0.055]); } K.tube(p, 4, 0x7d5638, { mat: 'ship' }); }
  }
  // floor boards, above the waterline
  const f = []; const y = 0.3, wid = t => { const s = Math.pow(Math.max(0, (y - keel(t)) / (gun(t) - keel(t))), 1 / 1.45); return keel(t) > y - 0.03 ? 0 : beam(t) * 0.93 * Math.pow(Math.sin(Math.min(1, s) * Math.PI / 2), 0.75); };
  const a0 = Math.max(0.06, t0 + 0.02), a1 = Math.min(0.94, t1 - 0.02), n = Math.round((a1 - a0) * 24);
  for (let i = 0; i < n; i++) { const a = a0 + (a1 - a0) * i / n, b = a0 + (a1 - a0) * (i + 1) / n, za = (a - 0.5) * L, zb = (b - 0.5) * L, wa = wid(a), wb = wid(b); f.push(-wa, y, za, -wb, y, zb, wb, y, zb, -wa, y, za, wb, y, zb, wa, y, za); }
  K.tris(f, 0x94693f, { vary: 0, facet: 0.14, mat: 'ship' });
  for (let t = 0.2; t < 0.82; t += 0.066) if (t > t0 + 0.03 && t < t1 - 0.03 && Math.abs(t - 0.53) > 0.03) K.box(0, 0.78, (t - 0.5) * L, beam(t) * 1.8, 0.09, 0.34, 0xa9794b, { mat: 'ship' });
  if (t1 === 1) { // stem post and fore deck
    K.tube([[0, -0.35, 8.9, 0.13], [0, 0.6, 9.45, 0.17], [0, 1.7, 9.62, 0.17], [0, 2.7, 9.6, 0.15], [0, 3.35, 9.85, 0.12], [0, 3.6, 10.3, 0.05]], 6, BLACK, { mat: 'ship' });
    K.box(0, 1.35, 7.2, 1.3, 0.1, 1.7, 0xa9794b, { mat: 'ship' });
  }
  if (t0 === 0) { // the high stern curls forward and ends in a fan
    const c = [[0, -0.35, -8.9, 0.13], [0, 0.7, -9.6, 0.19], [0, 2, -10.15, 0.19], [0, 3.3, -10.15, 0.17], [0, 4.4, -9.6, 0.14], [0, 5, -8.7, 0.1], [0, 5.05, -7.9, 0.05]];
    K.tube(c, 6, BLACK, { mat: 'ship' });
    for (let i = 0; i < 4; i++) K.tube([[0, 3.5 + i * 0.25, -10 + i * 0.2, 0.09], [0, 4.6 + i * 0.32, -10.1 + i * 0.42, 0.08], [0, 5.35 + i * 0.2, -9.7 + i * 0.6, 0.03]], 4, RED, { mat: 'ship' });
    K.box(0, 1.5, -7.2, 1.9, 0.1, 2, 0xa9794b, { mat: 'ship' });
    K.pole(1.35, 2.6, -7.2, 1.75, -0.9, -8.6, 0.06, 0.06, WOOD, { mat: 'ship' }); K.box(1.74, -0.65, -8.5, 0.07, 1.4, 0.42, WOOD, { rx: 0.38, mat: 'ship' });
  }
}
/** a patch of sailcloth in the xy plane hanging from y=0; ragged when torn */
export function cloth(K, w, h, torn, { stripe = true, nx = 10, ny = 8, belly = 0.5 } = {}) {
  const R = K.rng, g = [], rag = []; for (let i = 0; i <= nx; i++) rag.push(torn ? R.range(0.45, 1.05) : 1);
  for (let j = 0; j <= ny; j++) { g.push([]); for (let i = 0; i <= nx; i++) { const u = i / nx, v = j / ny; g[j].push([(u - 0.5) * w * (1 - 0.06 * v), -v * h * rag[i], Math.sin(v * Math.PI * 0.8) * belly * (0.6 + 0.4 * Math.sin(u * Math.PI)) + Math.sin(u * 19 + v * 2) * 0.09 * (torn ? 2 : 1)]); } }
  const plain = [], band = [];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { if (torn && j > 1 && R() < 0.13) continue; const o = stripe && (i === 2 || i === nx - 3) ? band : plain; const A = g[j][i], B = g[j][i + 1], C = g[j + 1][i + 1], D = g[j + 1][i]; o.push(...A, ...D, ...C); if (!(torn && j > 3 && R() < 0.15)) o.push(...A, ...C, ...B); }
  K.tris(plain, LINEN, { mat: 'ship', vary: 0.03 }); if (band.length) K.tris(band, 0xa8482c, { mat: 'ship', vary: 0.03 });
}
/** mast + yard + sail. sail: 'furled' | 'torn' | 'none' */
export function rig(K, sail, { broken = false, h = 8.6 } = {}) {
  const o = { mat: 'ship', sides: 7 }, z = 0.6;
  if (broken) {
    K.pole(0, 0.2, z, 0.15, 3.1, z + 0.1, 0.17, 0.15, WOOD, o); for (let i = 0; i < 4; i++) K.pole(0.12, 3, z + 0.1, 0.12 + K.rng.range(-0.15, 0.2), 3.7 + K.rng() * 0.4, z + K.rng.range(-0.1, 0.25), 0.06, 0.01, 0xc09058, { mat: 'ship', sides: 3 });
    K.pole(0.4, 3, z, 5.6, 0.6, z - 2.6, 0.13, 0.09, WOOD, o); return;
  }
  K.pole(0, 0.2, z, 0, h, z, 0.17, 0.09, WOOD, o); K.box(0, 0.5, z, 0.6, 0.5, 0.8, 0x7d5638, { mat: 'ship' });
  const y = h - 1.1; K.tube([[-3.7, y + 0.1, z + 0.2, 0.05], [0, y, z + 0.2, 0.1], [3.7, y + 0.1, z + 0.2, 0.05]], 6, WOOD, o);
  for (const [a, b] of [[8.6, 2.2], [-8, 2]]) K.rope(0, h - 0.2, z, 0, b, a, 0.15, 0.025);
  for (const s of [-1, 1]) { K.rope(0, h - 0.5, z, s * 1.9, 1.15, -1.2, 0.05, 0.025); K.rope(s * 3.6, y, z + 0.2, s * 1.4, 1.4, -6, 0.35, 0.02); }
  if (sail === 'furled') { const p = []; for (let i = 0; i <= 14; i++) { const u = i / 14 * 2 - 1; p.push([u * 3.45, y - 0.2 - 0.06 * Math.sin(i * 1.7), z + 0.24, (i % 2 ? 0.27 : 0.17) * (1.05 - 0.5 * u * u)]); } K.tube(p, 7, LINEN, { mat: 'ship', vary: 0.02 }); }
  if (sail === 'torn') K.at(0, y - 0.05, z + 0.3, 0, () => cloth(K, 6.6, 5, true));
}
export function oars(K, mode) {
  const R = K.rng, o = { mat: 'ship', sides: 5 };
  for (let i = 0; i < 9; i++) for (const s of [-1, 1]) {
    const z = (0.2 + i * 0.066 - 0.5) * L + 0.55;
    if (mode === 'stowed') { if (i > 5) continue; const x = s * (0.55 + (i % 3) * 0.17); K.pole(x, 0.95 + (i % 2) * 0.12, z - 1.5, x * 1.05, 1.02 + (i % 2) * 0.12, z + 2.4, 0.045, 0.045, 0xb98a55, o); K.box(x * 1.05, 1.02 + (i % 2) * 0.12, z + 2.7, 0.2, 0.05, 0.8, 0xb98a55, { mat: 'ship' }); continue; }
    if (R() < (mode === 'some' ? 0.45 : 0.08)) continue;
    const a = R.range(-0.5, 0.35) * (mode === 'some' ? 1.6 : 0.6), len = 3.3, bx = beam((z / L) + 0.5);
    const x1 = s * (bx + Math.cos(a) * len), z1 = z + Math.sin(a) * len; K.pole(s * (bx - 0.9), 1.55, z - Math.sin(a) * 0.9, x1, -0.12, z1, 0.045, 0.05, 0xb98a55, o);
    K.pole(x1 - s * 0.45 * Math.cos(a), 0.12, z1 - 0.45 * Math.sin(a), x1 + s * 0.35 * Math.cos(a), -0.3, z1 + 0.35 * Math.sin(a), 0.11, 0.12, 0xb98a55, { ...o, flat: 0.3 });
  }
}
export function shields(K, sides = [-1, 1]) { for (const s of sides) for (let i = 0; i < 5; i++) { const t = 0.3 + i * 0.1; K.at(s * (beam(t) * 1.07), 1.05, (t - 0.5) * L, s * Math.PI / 2, () => shield(K, 0.42, i, 'ship')); } }
/** round shield facing +z */
export function shield(K, r, i = 0, mat = 'solid') {
  const face = [0xb8552f, 0xb87a3a, 0x1d1a1c, 0x2b5c8f, 0xe4d5b2][i % 5], mark = [0x1d1a1c, 0x5a2a18, 0xe0b04a, 0xe9dcc0, 0x8e3420][i % 5];
  K.at(0, 0, 0, 0, () => { K.lathe([[r, 0], [r * 1.02, 0.05], [r * 0.86, 0.06], [r * 0.6, 0.12], [0.001, 0.17]], 14, (x, y, z) => { const q = Math.hypot(x, z) / r; return q > 0.8 ? 0xc79a4e : q < 0.3 ? mark : face; }, { mat, vary: 0.02 });
    K.lathe([[0.001, 0.02], [r * 0.95, 0.0]], 14, 0x6b4a30, { mat }); }, Math.PI / 2);
}
