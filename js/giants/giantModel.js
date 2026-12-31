// Laestrygonian giants: procedural skinned models and procedural animation.
//
// Space: everything is authored in "units" for a giant 7 units tall, facing +z, feet on y=0; an inner group scales
// to KINDS[kind].height. Facing +z with y up, the giant's RIGHT side is -x and LEFT is +x.
// Body: signed-distance muscles -> surface nets -> one skinned mesh. Cloth, hair, rope, metal: more skinned meshes on the
// same skeleton. Geometry is cached per kind and build variant (see prewarmGiantModels).
// Animation: a pose is a flat parameter vector (pelvis, chest, head, wrists, feet, weapon direction). Tracks of key poses
// are blended in that space and solved with two-bone IK, so feet stay planted and blows land where they were authored.
import * as THREE from 'three';
import { KINDS, GIANT_ACTIONS, PALETTE } from '../core/config.js';
import { clamp, lerp, smooth, damp, wrapAngle } from '../core/physics.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const PI = Math.PI;
const rng = seed => { let a = (seed * 2654435761) >>> 0 || 1; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const sstep = (a, b, x) => smooth((x - a) / (b - a));
const hash3 = (x, y, z) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };
function noise(x, y, z) {
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), u = smooth(x - X), v = smooth(y - Y), w = smooth(z - Z);
  const m = (k) => lerp(lerp(hash3(X, Y, k), hash3(X + 1, Y, k), u), lerp(hash3(X, Y + 1, k), hash3(X + 1, Y + 1, k), u), v);
  return lerp(m(Z), m(Z + 1), w) * 2 - 1;
}

// ------------------------------------------------------------------------------------------------ builds
// sw shoulder half width, t torso girth, a arm girth, l leg girth, b belly, arm/leg = length factors
const BUILDS = {
  brute: { sw: 1.24, t: 1.06, a: 1.08, l: 1.04, b: 1, arm: 1, leg: 0.97, hand: 1.12, head: 0.87, skin: [0x9c7f66, 0x8c7462, 0xa88a6e], hair: [0x2c1c13, 0x4a2a17, 0x3a3029], hide: 0x6a4a30 },
  hurler: { sw: 1.06, t: 0.76, a: 0.78, l: 0.76, b: 0, arm: 1.09, leg: 1.07, hand: 1.08, head: 0.84, skin: [0x8f7a66, 0x9c8468, 0x857263], hair: [0x8d8577, 0x5b4632, 0x6e2f1a], hide: 0x5d5a48 },
  king: { sw: 1.3, t: 1.12, a: 1.12, l: 1.08, b: 0.55, arm: 1, leg: 1, hand: 1.1, head: 0.89, skin: [0x937560, 0x937560, 0x937560], hair: [0x8b8378, 0x8b8378, 0x8b8378], hide: 0x4a2230 },
};
const VARIANTS = { brute: 3, hurler: 2, king: 1 };
const SIDES = [['R', -1], ['L', 1]];

function bindSkeleton(B) {
  const p = {}, parent = {}, order = [];
  const add = (n, par, v) => { p[n] = v; parent[n] = par; order.push(n); };
  const legK = B.leg, hipY = 0.32 + 2.9 * legK, up = hipY - 3.22;
  add('hips', null, V(0, hipY + 0.1, 0));
  add('spine', 'hips', V(0, 3.85 + up, -0.02));
  add('chest', 'spine', V(0, 4.45 + up, -0.02));
  add('neck', 'chest', V(0, 5.6 + up, 0.05));
  add('head', 'neck', V(0, 6.02 + up, 0.2));
  add('jaw', 'head', V(0, 6.22 + up, 0.32));
  add('beard', 'jaw', V(0, 6.0 + up, 0.62));
  add('mane', 'head', V(0, 6.35 + up, -0.12));
  for (let i = 0; i < 4; i++) add('cloak' + i, i ? 'cloak' + (i - 1) : 'chest', V(0, 5.45 + up - i * 1.05, -0.62));
  const La = 1.45 * B.arm, Lf = 1.38 * B.arm, hs = B.hand;
  for (const [s, x] of SIDES) {
    const d = V(0.72 * x, -0.694, 0).normalize(), n = V(-0.694 * x, -0.72, 0).normalize(), g = V(0, 0, 1);
    const at = (o, a, b, c) => o.clone().addScaledVector(d, a * hs).addScaledVector(n, b * hs).addScaledVector(g, c * hs);
    add('clav' + s, 'chest', V(0.28 * x, 5.3 + up, -0.02));
    const sh = V(B.sw * x, 5.28 + up, -0.05), el = sh.clone().addScaledVector(d, La), wr = el.clone().addScaledVector(d, Lf);
    add('arm' + s, 'clav' + s, sh); add('fore' + s, 'arm' + s, el);
    add('wrist' + s, 'fore' + s, el.clone().addScaledVector(d, Lf * 0.5)); add('hand' + s, 'wrist' + s, wr);
    for (let i = 0; i < 4; i++) {
      const c = -0.215 + i * 0.143, len = [0.8, 0.96, 1, 0.92][i];
      add(`f${i}a${s}`, 'hand' + s, at(wr, 0.46 + (i === 0 ? -0.05 : 0), 0, c));
      add(`f${i}b${s}`, `f${i}a${s}`, at(wr, 0.46 + 0.27 * len, 0.0, c * 1.12));
    }
    add('t0' + s, 'hand' + s, at(wr, 0.12, 0.05, 0.2)); add('t1' + s, 't0' + s, at(wr, 0.33, 0.12, 0.4));
    p['palm' + s] = at(wr, 0.4, 0.17, 0);
    p['tip' + s] = at(wr, 0.95, 0, 0);
    const th = V(0.52 * x, hipY, 0);
    add('thigh' + s, 'hips', th);
    add('shin' + s, 'thigh' + s, V(0.58 * x, 0.32 + 1.4 * legK, 0.05));
    add('foot' + s, 'shin' + s, V(0.62 * x, 0.32, -0.02));
    add('toe' + s, 'foot' + s, V(0.64 * x, 0.1, 0.62));
  }
  return { p, parent, order, index: Object.fromEntries(order.map((n, i) => [n, i])), up };
}
const isAdj = (par, a, b) => a === b || par[a] === b || par[b] === a || (par[a] && par[a] === par[b] && !/^thigh/.test(a) && !/^(f\d|t\d)/.test(a)) || (par[par[a]] === b) || (par[par[b]] === a);

// ------------------------------------------------------------------------------------------------ distance fields
class Field {
  constructor(sk) { this.sk = sk; this.prims = []; this.cuts = []; }
  cap(bone, a, b, ra, rb, k = 0.16) { const d = b.clone().sub(a); this.prims.push({ bone, type: 0, ax: a.x, ay: a.y, az: a.z, dx: d.x, dy: d.y, dz: d.z, il: 1 / Math.max(1e-9, d.lengthSq()), ra, rb, k }); return this; }
  ell(bone, c, r, k = 0.2) { this.prims.push({ bone, type: 1, ax: c.x, ay: c.y, az: c.z, dx: 1 / r.x, dy: 1 / r.y, dz: 1 / r.z, k }); return this; }
  cut(c, r, k = 0.04) { this.cuts.push({ type: 1, ax: c.x, ay: c.y, az: c.z, dx: 1 / r.x, dy: 1 / r.y, dz: 1 / r.z, k }); return this; }
  static one(q, x, y, z) {
    x -= q.ax; y -= q.ay; z -= q.az;
    if (q.type === 0) {
      let h = (x * q.dx + y * q.dy + z * q.dz) * q.il; h = h < 0 ? 0 : h > 1 ? 1 : h;
      x -= q.dx * h; y -= q.dy * h; z -= q.dz * h;
      return Math.sqrt(x * x + y * y + z * z) - (q.ra + (q.rb - q.ra) * h);
    }
    const X = x * q.dx, Y = y * q.dy, Z = z * q.dz, k0 = Math.sqrt(X * X + Y * Y + Z * Z);
    if (k0 < 1e-4) return -1 / Math.max(q.dx, q.dy, q.dz);
    const a = X * q.dx, b = Y * q.dy, c = Z * q.dz;
    return k0 * (k0 - 1) / Math.sqrt(a * a + b * b + c * c);
  }
  at(x, y, z) {
    let d = 1e3;
    for (const q of this.prims) {
      const e = Field.one(q, x, y, z), k = q.k, h = k - Math.abs(d - e);
      d = (d < e ? d : e) - (h > 0 ? h * h / (4 * k) : 0);
    }
    for (const q of this.cuts) { const e = -Field.one(q, x, y, z), k = q.k, h = k - Math.abs(d - e); d = (d > e ? d : e) + (h > 0 ? h * h / (4 * k) : 0); }
    return d;
  }
  normal(x, y, z, out) { const e = 0.02, d = this.at(x, y, z); return out.set(this.at(x + e, y, z) - d, this.at(x, y + e, z) - d, this.at(x, y, z + e) - d).normalize(); }
  /** Up to four [boneIndex, weight], limited to neighbours of the nearest bone. */
  weights(x, y, z, s = 0.1) {
    const m = new Map(); let best = null, bd = 1e9;
    for (const q of this.prims) { const e = Field.one(q, x, y, z); if (!(m.get(q.bone) <= e)) m.set(q.bone, e); if (e < bd) { bd = e; best = q.bone; } }
    let l = [];
    for (const [b, e] of m) if (isAdj(this.sk.parent, best, b)) { const w = Math.exp(-(e - bd) / s); if (w > 0.02) l.push([this.sk.index[b], w]); }
    l.sort((a, b) => b[1] - a[1]); l = l.slice(0, 4); const t = l.reduce((a, b) => a + b[1], 0); for (const e of l) e[1] /= t; return l;
  }
  /** Trace from a point toward another; returns the surface hit pushed out by off. */
  hit(from, to, off = 0) {
    const d = to.clone().sub(from), L = d.length(); d.divideScalar(L); let t = 0;
    for (let i = 0; i < 60 && t < L; i++) { const e = this.at(from.x + d.x * t, from.y + d.y * t, from.z + d.z * t); if (e < 0.004) break; t += e * 0.9; }
    return from.clone().addScaledVector(d, Math.min(t, L) - off);
  }
}

/** Naive surface nets, one tangential relaxation and a projection back on the surface. Returns {pos, idx}. */
function mesh(field, min, max, h) {
  const nx = Math.ceil((max.x - min.x) / h) + 1, ny = Math.ceil((max.y - min.y) / h) + 1, nz = Math.ceil((max.z - min.z) / h) + 1;
  const g = new Float32Array(nx * ny * nz), id = new Int32Array(nx * ny * nz).fill(-1), at = (i, j, k) => i + nx * (j + ny * k);
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; ) {
    const d = field.at(min.x + i * h, min.y + j * h, min.z + k * h); g[at(i, j, k)] = d;
    for (let n = Math.max(1, Math.floor(Math.abs(d) * 0.55 / h)), c = 0; c < n && i < nx; c++, i++) g[at(i, j, k)] = d; // skip empty space
  }
  const pos = [], idx = [];
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let c = 0, x = 0, y = 0, z = 0, neg = 0;
    for (let q = 0; q < 8; q++) if (g[at(i + (q & 1), j + (q >> 1 & 1), k + (q >> 2))] < 0) neg++;
    if (neg === 0 || neg === 8) continue;
    for (let a = 0; a < 8; a++) for (let b = 0; b < 3; b++) {
      const e = a | (1 << b); if (e === a) continue;
      const da = g[at(i + (a & 1), j + (a >> 1 & 1), k + (a >> 2))], db = g[at(i + (e & 1), j + (e >> 1 & 1), k + (e >> 2))];
      if ((da < 0) === (db < 0)) continue;
      const t = da / (da - db); x += (a & 1) + (b === 0 ? t : 0); y += (a >> 1 & 1) + (b === 1 ? t : 0); z += (a >> 2) + (b === 2 ? t : 0); c++;
    }
    id[at(i, j, k)] = pos.length / 3; pos.push(min.x + (i + x / c) * h, min.y + (j + y / c) * h, min.z + (k + z / c) * h);
  }
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const s = g[at(i, j, k)] < 0;
    const quad = (a, b, c, d, f) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (f) idx.push(a, b, c, a, c, d); else idx.push(a, c, b, a, d, c); };
    if (s !== g[at(i + 1, j, k)] < 0) quad(id[at(i, j - 1, k - 1)], id[at(i, j, k - 1)], id[at(i, j, k)], id[at(i, j - 1, k)], s);
    if (s !== g[at(i, j + 1, k)] < 0) quad(id[at(i - 1, j, k - 1)], id[at(i - 1, j, k)], id[at(i, j, k)], id[at(i, j, k - 1)], s);
    if (s !== g[at(i, j, k + 1)] < 0) quad(id[at(i - 1, j - 1, k)], id[at(i, j - 1, k)], id[at(i, j, k)], id[at(i - 1, j, k)], s);
  }
  const n = pos.length / 3, acc = new Float32Array(n * 3), cnt = new Uint16Array(n), nv = V();
  for (let i = 0; i < idx.length; i += 3) for (let a = 0; a < 3; a++) { const p = idx[i + a], q = idx[i + (a + 1) % 3]; for (let c = 0; c < 3; c++) acc[p * 3 + c] += pos[q * 3 + c]; cnt[p]++; }
  for (let i = 0; i < n; i++) {
    let x = lerp(pos[i * 3], acc[i * 3] / cnt[i], 0.6), y = lerp(pos[i * 3 + 1], acc[i * 3 + 1] / cnt[i], 0.6), z = lerp(pos[i * 3 + 2], acc[i * 3 + 2] / cnt[i], 0.6);
    const d = clamp(field.at(x, y, z), -h, h); field.normal(x, y, z, nv);
    pos[i * 3] = x - nv.x * d; pos[i * 3 + 1] = y - nv.y * d; pos[i * 3 + 2] = z - nv.z * d;
  }
  return { pos, idx };
}

// ------------------------------------------------------------------------------------------------ geometry builder
class Geo {
  constructor() { this.p = []; this.c = []; this.si = []; this.sw = []; this.uv = []; this.i = []; }
  get n() { return this.p.length / 3; }
  v(p, c, w, u = 0, v = 0) {
    this.p.push(p.x, p.y, p.z); this.c.push(c.r, c.g, c.b); this.uv.push(u, v);
    for (let k = 0; k < 4; k++) { this.si.push(w && w[k] ? w[k][0] : 0); this.sw.push(w && w[k] ? w[k][1] : 0); }
    return this.n - 1;
  }
  /** Surface from a grid of points [rows][cols]. */
  grid(rows, col, wt, closed = false, uv = null) {
    const m = rows[0].length, b = this.n;
    rows.forEach((r, j) => r.forEach((p, i) => { const t = uv ? uv(i, j) : [0, 0]; this.v(p, col(p, i, j), wt(p, i, j), t[0], t[1]); }));
    for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < (closed ? m : m - 1); i++) {
      const a = b + j * m + i, c = b + j * m + (i + 1) % m, d = a + m, e = c + m; this.i.push(a, d, c, c, d, e);
    }
  }
  /** Tube along points; radius(t) may return [rx, ry]. */
  tube(pts, radius, sides, col, wt, ref = V(0.3, 0.2, 1), loop = false) {
    const rows = [], N = pts.length, d = V(), u = V(), w = V();
    for (let j = 0; j < N; j++) {
      const a = pts[loop ? (j - 1 + N) % N : Math.max(0, j - 1)], b = pts[loop ? (j + 1) % N : Math.min(N - 1, j + 1)];
      d.copy(b).sub(a).normalize(); u.copy(ref).addScaledVector(d, -ref.dot(d)); if (u.lengthSq() < 1e-4) u.set(d.y, -d.x, 0.01); u.normalize(); w.crossVectors(d, u);
      let r = radius(j / (N - 1), j); if (!Array.isArray(r)) r = [r, r];
      rows.push(Array.from({ length: sides }, (_, i) => { const a = i / sides * PI * 2; return pts[j].clone().addScaledVector(u, Math.cos(a) * r[0]).addScaledVector(w, Math.sin(a) * r[1]); }));
    }
    if (loop) rows.push(rows[0]);
    else { rows.unshift(rows[0].map(() => pts[0].clone())); rows.push(rows[N].map(() => pts[N - 1].clone())); }
    this.grid(rows, col, wt, true);
  }
  blob(c, r, detail, col, wt, jitter = 0, seed = 0) {
    const g = new THREE.IcosahedronGeometry(1, detail), a = g.attributes.position, b = this.n, p = V();
    for (let i = 0; i < a.count; i++) { p.fromBufferAttribute(a, i); const j = 1 + jitter * noise(p.x * 1.7 + seed, p.y * 1.7, p.z * 1.7 + seed * 2); p.multiplyScalar(j).multiply(r).add(c); this.v(p, col(p), wt(p)); this.i.push(b + i); }
    g.dispose();
  }
  surf(m, col, wt) { const b = this.n, p = V(); for (let i = 0; i < m.pos.length; i += 3) { p.fromArray(m.pos, i); this.v(p, col(p), wt(p)); } for (const k of m.idx) this.i.push(b + k); }
  build(skinned = true) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    if (skinned) { g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.si, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.sw, 4)); }
    g.setIndex(this.i); g.computeVertexNormals(); return g;
  }
}
const C = h => new THREE.Color(h);
const tone = (c, k) => c.clone().multiplyScalar(k);
const mix = (a, b, t) => a.clone().lerp(b, clamp(t, 0, 1));

// ------------------------------------------------------------------------------------------------ geometry of one build
const cache = new Map();
function buildParts(kind, variant) {
  const key = kind + variant; if (cache.has(key)) return cache.get(key);
  const R = rng(variant * 31 + kind.length * 7 + 5), B = { ...BUILDS[kind] };
  if (kind !== 'king' && variant) { const j = () => 1 + (R() - 0.5) * 0.13; B.sw *= j(); B.t *= j(); B.a *= j(); B.l *= j(); B.b *= 0.5 + R() * 0.7; }
  const sk = bindSkeleton(B), P = sk.p, U = sk.up, ix = sk.index, king = kind === 'king', brute = kind === 'brute', hurler = kind === 'hurler';
  const one = b => [[ix[b], 1]], T = B.t, A = B.a, L = B.l;
  const y = (x, yy, z) => V(x, yy + U, z);

  // body field
  const F = new Field(sk);
  F.ell('hips', y(0, 3.32, -0.05), V(0.8 * T, 0.5, 0.6 * T), 0.2)
    .ell('spine', y(0, 3.95, 0), V(0.72 * T, 0.75, 0.54 * T), 0.3)
    .ell('chest', y(0, 4.72, -0.04), V(0.92 * T, 0.85, 0.66 * T), 0.3)
    .ell('chest', y(0, 5.2, -0.32), V(0.82 * T, 0.55, 0.42 * T), 0.3);
  if (B.b > 0) F.ell('spine', y(0, 3.86, 0.28 * B.b + 0.08), V(0.72 * T, 0.62, 0.62 * B.b + 0.1), 0.25);
  else for (const s of [-1, 1]) for (let i = 0; i < 3; i++) F.ell('spine', y(0.15 * s, 3.62 + i * 0.27, 0.36), V(0.13, 0.12, 0.1), 0.07); // hungry stomach muscles
  F.cap('neck', y(0, 5.3, -0.05), P.head.clone().add(V(0, 0.12, -0.02)), 0.46 * Math.sqrt(T), 0.37 * Math.sqrt(T), 0.2);
  for (const [s, x] of SIDES) {
    const sh = P['arm' + s], el = P['fore' + s], wr = P['hand' + s], th = P['thigh' + s], kn = P['shin' + s], an = P['foot' + s];
    const on = (a, b, t, dx, dy, dz) => a.clone().lerp(b, t).add(V(dx, dy, dz));
    F.ell('chest', y(0.42 * x * T, 4.95, 0.42 * T), V(0.44 * T, 0.31, 0.25 * T), 0.1);
    F.ell('chest', y(0.7 * x * T, 4.6, -0.2), V(0.34 * T, 0.7, 0.4 * T), 0.16);
    F.cap('clav' + s, y(0.1 * x, 5.75, -0.12), sh.clone().add(V(-0.12 * x, 0.12, -0.06)), 0.34 * T, 0.32 * A, 0.24);
    F.ell('arm' + s, on(sh, el, 0.08, 0.02 * x, 0, 0.02), V(0.44 * A, 0.5 * A, 0.45 * A), 0.14);
    F.cap('arm' + s, sh, el, 0.35 * A, 0.26 * A, 0.12);
    F.cap('arm' + s, on(sh, el, 0.38, 0, 0, 0.13), on(sh, el, 0.72, 0, 0, 0.12), 0.26 * A, 0.21 * A, 0.08);
    F.cap('arm' + s, on(sh, el, 0.3, 0, 0, -0.14), on(sh, el, 0.7, 0, 0, -0.12), 0.27 * A, 0.2 * A, 0.08);
    F.cap('fore' + s, el, on(el, wr, 0.5, 0, 0, 0), 0.25 * A, 0.25 * A, 0.08);
    F.cap('fore' + s, on(el, wr, 0.1, 0.05 * x, 0.05, 0.07), on(el, wr, 0.42, 0.03 * x, 0.03, 0.06), 0.27 * A, 0.24 * A, 0.1);
    F.ell('fore' + s, on(el, wr, 0, 0, 0, -0.14), V(0.17, 0.17, 0.17), 0.12);
    F.cap('wrist' + s, on(el, wr, 0.45, 0, 0, 0), on(el, wr, 1, 0, 0, 0), 0.25 * A, 0.18 * Math.sqrt(A), 0.08);
    F.ell('hips', on(th, kn, 0, -0.06 * x, -0.02, -0.34), V(0.42 * L, 0.46, 0.38 * L), 0.14);
    F.cap('thigh' + s, on(th, kn, 0.05, 0, 0, 0), kn, 0.5 * L, 0.3 * L, 0.14);
    F.cap('thigh' + s, on(th, kn, 0.3, 0.1 * x, 0, 0.2), on(th, kn, 0.78, 0.06 * x, 0, 0.12), 0.3 * L, 0.2 * L, 0.1);
    F.cap('thigh' + s, on(th, kn, 0.25, 0, 0, -0.2), on(th, kn, 0.8, 0, 0, -0.1), 0.32 * L, 0.2 * L, 0.1);
    F.ell('shin' + s, on(kn, an, 0, 0, 0.03, 0.14), V(0.23 * L, 0.25, 0.2 * L), 0.1);
    F.cap('shin' + s, kn, on(kn, an, 1.02, 0, 0, 0), 0.27 * L, 0.19 * L, 0.1);
    F.cap('shin' + s, on(kn, an, 0.18, 0.06 * x, 0, -0.16), on(kn, an, 0.45, 0.05 * x, 0, -0.14), 0.27 * L, 0.2 * L, 0.12);
  }

  // skin colouring
  const skin = C(0xffffff), raw = C(0xc9917c), grime = C(0x8b7560), scar = C(0xffd9c4), hairC = C(B.hair[variant % 3]);
  const base = C(B.skin[variant % 3]);
  const scars = [];
  const addScar = (f, a, b, r = 0.045) => { const n = 7, l = []; for (let i = 0; i <= n; i++) { const p = a.clone().lerp(b, i / n); p.x += (R() - 0.5) * 0.06; p.y += (R() - 0.5) * 0.06; l.push(p); } scars.push([l, r]); };
  addScar(F, y(-0.75 * T, 5.25, 0.6 * T), y(0.25, 4.45, 0.75 * T)); addScar(F, y(0.5, 4.35, 0.6 * T), y(0.72 * T, 3.95, 0.5));
  addScar(F, y(0.3, 5.2, -0.75 * T), y(-0.5, 4.3, -0.68 * T), 0.05); addScar(F, y(-0.1, 5.0, -0.75 * T), y(0.6, 4.4, -0.6 * T), 0.05);
  for (const [s, x] of SIDES) { const a = P['arm' + s], b = P['fore' + s]; addScar(F, a.clone().lerp(b, 0.45).add(V(0.2 * x, 0.2, 0.25)), a.clone().lerp(b, 0.7).add(V(0, 0, 0.33))); addScar(F, P['shin' + s].clone().add(V(0.1 * x, 0.5, 0.35)), P['shin' + s].clone().add(V(-0.12 * x, 0.95, 0.42))); }
  const scarAt = p => { let m = 0; for (const [l, r] of scars) for (let i = 0; i < l.length - 1; i++) { const a = l[i], b = l[i + 1], dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z; const h = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy + (p.z - a.z) * dz) / (dx * dx + dy * dy + dz * dz), 0, 1); const d = Math.hypot(p.x - a.x - dx * h, p.y - a.y - dy * h, p.z - a.z - dz * h); if (d < r * 2.2) m = Math.max(m, 1 - d / (r * 2.2)); } return m; };
  const nv = V();
  const skinCol = (field, aoD, extra) => p => {
    field.normal(p.x, p.y, p.z, nv);
    const ao = clamp(field.at(p.x + nv.x * aoD, p.y + nv.y * aoD, p.z + nv.z * aoD) / aoD, 0, 1);
    let c = skin.clone(); const n = noise(p.x * 1.3 + 7, p.y * 1.3, p.z * 1.3) * 0.5 + noise(p.x * 4, p.y * 4 + 3, p.z * 4) * 0.35;
    c.lerp(raw, clamp(n * 0.5 + 0.12, 0, 0.4)); c.lerp(grime, clamp(-n * 0.7, 0, 0.5));
    c.lerp(grime, 0.5 * sstep(1.6, 0.2, p.y));
    c.multiplyScalar(lerp(0.42, 1.06, Math.pow(ao, 0.8)) * (0.94 + 0.1 * hash3(p.x * 9, p.y * 9, p.z * 9)));
    if (extra) c = extra(c, p, nv); const s = scarAt(p); if (s > 0) c.lerp(scar, Math.min(0.75, s * 1.4));
    return c;
  };
  const paint = C(hurler ? 0xe6e0d2 : 0x9c3a22);
  const bodyExtra = (c, p) => {
    if (!hurler && p.z > 0.3 && p.y > 4.5 + U && p.y < 5.5 + U && Math.abs(p.x) < 0.55) c.lerp(tone(hairC, 1.2), 0.42 * sstep(0.55, 0.1, Math.abs(p.x)) * (0.6 + 0.4 * noise(p.x * 9, p.y * 5, 0))); // chest hair
    for (const [s] of SIDES) { // paint bands and forearm hair
      const a = P['arm' + s], b = P['fore' + s], q = clamp((p.x - a.x) / (b.x - a.x), -1, 3);
      if (Math.sign(p.x) === Math.sign(a.x) && Math.abs(p.x) > B.sw * 0.95) {
        if (hurler && q > 1.15) c.lerp(paint, 0.55 + 0.25 * noise(p.x * 5, p.y * 5, p.z * 5));
        if (king && (Math.abs(q - 0.42) < 0.07 || Math.abs(q - 0.62) < 0.07)) c.lerp(paint, 0.75);
        if (brute && q > 1.2) c.lerp(hairC, 0.18);
      }
    }
    if (hurler && p.z > 0 && p.y > 4.3 + U && p.y < 5.3 + U && Math.abs(Math.abs(p.x) * 1.2 + p.y - 5.35 - U) % 0.42 < 0.12) c.lerp(paint, 0.5);
    return c;
  };
  const body = new Geo();
  const ext = Math.abs(P.handR.x) + 0.35;
  body.surf(mesh(F, V(-ext, 0.05, -1.35), V(ext, 6.55 + U, 1.45), 0.108), skinCol(F, 0.24, bodyExtra), p => F.weights(p.x, p.y, p.z, 0.1));

  // hands
  for (const [s, x] of SIDES) {
    const H = new Field(sk), hs = B.hand, wr = P['hand' + s], d = V(0.72 * x, -0.694, 0).normalize(), n = V(-0.694 * x, -0.72, 0).normalize();
    const at = (a, b, c) => wr.clone().addScaledVector(d, a * hs).addScaledVector(n, b * hs).add(V(0, 0, c * hs));
    H.cap('hand' + s, at(-0.22, 0, 0), at(0.05, 0, 0), 0.165 * Math.sqrt(A), 0.16, 0.08);
    for (let i = 0; i < 4; i++) {
      const c = -0.215 + i * 0.143, len = [0.8, 0.96, 1, 0.92][i], a0 = P[`f${i}a${s}`], a1 = P[`f${i}b${s}`];
      H.cap('hand' + s, at(0.06, 0, c * 0.6), a0, 0.13 * hs, 0.1 * hs, 0.09);
      H.ell('hand' + s, a0.clone().addScaledVector(n, -0.035 * hs), V(0.095, 0.095, 0.085).multiplyScalar(hs), 0.03);
      H.cap(`f${i}a${s}`, a0, a1, 0.08 * hs, 0.068 * hs, 0.02);
      H.cap(`f${i}b${s}`, a1, a1.clone().addScaledVector(d, 0.23 * len * hs).add(V(0, 0, c * 0.1)), 0.073 * hs, 0.055 * hs, 0.02);
    }
    H.ell('hand' + s, at(0.2, 0.09, 0.15), V(0.15, 0.13, 0.13).multiplyScalar(hs), 0.08);
    H.cap('t0' + s, P['t0' + s], P['t1' + s], 0.1 * hs, 0.08 * hs, 0.05);
    H.cap('t1' + s, P['t1' + s], at(0.54, 0.16, 0.47), 0.082 * hs, 0.06 * hs, 0.03);
    const bb = new THREE.Box3().setFromPoints([at(-0.42, 0, 0), at(1.12, 0, 0), at(0.4, 0.4, 0.6), at(0.4, -0.3, -0.45), at(1.1, 0.25, 0)]).expandByScalar(0.06);
    body.surf(mesh(H, bb.min, bb.max, 0.04), skinCol(H, 0.09, (c, p) => { c.lerp(grime, 0.3); if (hurler) c.lerp(paint, 0.3); return c; }), p => H.weights(p.x, p.y, p.z, 0.035));
  }
  // feet
  for (const [s, x] of SIDES) {
    const G = new Field(sk), a = P['foot' + s], f = 'foot' + s, t = 'toe' + s, at = (X, Y, Z) => V(a.x + X * x, Y, a.z + Z);
    G.cap(f, at(0, 0.62, 0), at(0, 0.3, 0.02), 0.185 * L, 0.21, 0.12).ell(f, at(0, 0.17, -0.2), V(0.23, 0.19, 0.24), 0.12)
      .cap(f, at(0, 0.28, 0.08), at(-0.02, 0.17, 0.55), 0.21, 0.16, 0.12).cap(f, at(0.1, 0.13, 0), at(0.15, 0.13, 0.55), 0.14, 0.15, 0.1).cap(f, at(-0.14, 0.17, 0.3), at(-0.15, 0.15, 0.62), 0.13, 0.15, 0.1)
      .ell(f, at(0.17, 0.3, 0), V(0.09, 0.1, 0.1), 0.06).ell(f, at(-0.17, 0.34, 0), V(0.09, 0.1, 0.1), 0.06);
    [[-0.2, 0.125, 1.02], [-0.045, 0.092, 1.03], [0.08, 0.085, 0.98], [0.195, 0.08, 0.91], [0.3, 0.076, 0.82]].forEach(([X, r, Z]) => G.cap(t, at(X * 0.85, r + 0.03, 0.66), at(X, r + 0.005, Z - 0.05), r * 1.05, r, 0.025));
    const nail = (c, p) => { if (p.z > a.z + 0.9 && p.y > 0.13) c.lerp(C(0x5a4a38), 0.6); return c.lerp(grime, 0.25); };
    body.surf(mesh(G, V(a.x - 0.52, -0.06, a.z - 0.55), V(a.x + 0.52, 0.86, a.z + 1.2), 0.052), skinCol(G, 0.1, nail), p => G.weights(p.x, p.y, p.z, 0.06));
  }
  // head
  const HD = new Field(sk), hp = P.head, hk = B.head, h = (X, Yy, Z) => V(hp.x + X * hk, hp.y + Yy * hk, hp.z + Z * hk), r3 = (a, b, c) => V(a * hk, b * hk, c * hk);
  const long = hurler ? 1.12 : 1; // the hurler's face is longer and gaunter
  HD.cap('neck', P.neck.clone().add(V(0, -0.1, 0)), h(0, 0.25, 0), 0.4 * Math.sqrt(T), 0.34 * Math.sqrt(T), 0.1)
    .ell('head', h(0, 0.56, -0.02), r3(0.39, 0.4, 0.47), 0.1).ell('head', h(0, 0.3, 0.2), r3(0.3, 0.34, 0.27), 0.12)
    .cap('head', h(-0.07, 0.455, 0.46), h(-0.3, 0.53, 0.33), 0.1 * hk, 0.115 * hk, 0.05).cap('head', h(0.07, 0.455, 0.46), h(0.3, 0.53, 0.33), 0.1 * hk, 0.115 * hk, 0.05)
    .cap('head', h(0, 0.46, 0.45), h(0.03, 0.25, 0.6), 0.065 * hk, 0.095 * hk, 0.06).ell('head', h(-0.09, 0.22, 0.51), r3(0.07, 0.06, 0.08), 0.04).ell('head', h(0.11, 0.22, 0.51), r3(0.07, 0.06, 0.08), 0.04)
    .ell('head', h(0, 0.15, 0.43), r3(0.21, 0.08, 0.13), 0.07);
  for (const [, x] of SIDES) HD.ell('head', h(0.27 * x, 0.3, 0.32), r3(0.12, 0.09, 0.13), hurler ? 0.05 : 0.09).ell('head', h(0.42 * x, 0.36, -0.04), r3(0.06, 0.15, 0.1), 0.05).cap('jaw', h(0.27 * x, 0.12, 0.08), h(0.17 * x, -0.06 * long, 0.36), 0.14 * hk, 0.13 * hk, 0.08);
  HD.ell('jaw', h(0, -0.08 * long, 0.42), r3(0.2, 0.14, 0.15), 0.1).cap('jaw', h(-0.13, 0.035, 0.44), h(0.13, 0.035, 0.44), 0.07 * hk, 0.07 * hk, 0.06);
  for (const [, x] of SIDES) HD.cut(h(0.165 * x, 0.36, 0.47), r3(0.105, 0.055, 0.14), 0.035);
  HD.cut(h(0, 0.085, 0.47), r3(0.19, 0.035, 0.24), 0.02);
  addScar(HD, h(-0.32, 0.62, 0.34), h(-0.12, 0.12, 0.5), 0.028); if (king) addScar(HD, h(0.05, 0.7, 0.42), h(0.3, 0.4, 0.42), 0.028);
  const headExtra = (c, p) => {
    const X = (p.x - hp.x) / hk, Y = (p.y - hp.y) / hk, Z = (p.z - hp.z) / hk;
    for (const x of [-1, 1]) c.lerp(C(0x2a1812), 0.85 * sstep(0.17, 0.09, Math.hypot(X - 0.165 * x, (Y - 0.36) * 1.3, (Z - 0.4) * 0.6)));
    if (Z > 0.3 && Math.abs(X) > 0.05 && Math.abs(X) < 0.34 && Math.abs(Y - (0.5 + (Math.abs(X) - 0.07) * 0.33)) < 0.05) c.lerp(tone(hairC, 0.6), 0.9);
    if (Math.abs(X) < 0.22 && Math.abs(Y - 0.085) < 0.075 && Z > 0.2) c.lerp(C(Z < 0.5 ? 0x240c0a : 0x7a3a30), 0.85);
    if (Y > 0.62 - Z * 0.0 - (Z < 0.05 ? 0.5 : 0) && Z < 0.33 && Y > 0.1) c.lerp(tone(hairC, 0.8), 0.85);
    if (Y < 0.16 && Y > -0.3 && Z > 0 && Math.abs(X) > 0.16) c.lerp(hairC, 0.55);
    if (hurler && Y > 0.1 && Y < 0.75 && Z > 0.2 && Math.abs(X) < 0.07) c.lerp(paint, 0.6);
    if (king && Y > 0.18 && Y < 0.32 && Z > 0.2 && Math.abs(X) > 0.14) c.lerp(paint, 0.6);
    return c;
  };
  const headW = p => { // the jaw takes everything under the mouth line
    const Y = (p.y - hp.y) / hk, Z = (p.z - hp.z) / hk, X = Math.abs(p.x) / hk; let w = HD.weights(p.x, p.y, p.z, 0.05);
    if (Y > -0.3 && Z > 0.05) { const j = sstep(0.0, 0.22, Z) * (X < 0.2 && Z > 0.25 ? (Y < 0.085 ? 1 : 0) : sstep(0.2, 0.0, Y)); if (Y > -0.2 || Z > 0.2) w = j > 0.98 ? one('jaw') : j < 0.02 ? w.filter(e => e[0] !== ix.jaw).length ? w.filter(e => e[0] !== ix.jaw) : one('head') : [[ix.jaw, j], [ix.head, 1 - j]]; }
    const t = w.reduce((a, b) => a + b[1], 0); return w.map(e => [e[0], e[1] / t]);
  };
  body.surf(mesh(HD, h(-0.62, -0.62, -0.62), h(0.62, 1.1, 0.85), 0.04), skinCol(HD, 0.1, headExtra), headW);
  // teeth
  const bone = C(0xd9c9a0);
  for (let i = 0; i < 7; i++) for (const lo of [0, 1]) {
    const a = (i - 3) * 0.05, z = 0.5 - Math.abs(i - 3) * 0.02, big = (i === 1 || i === 5) ? 1.6 : 1, y0 = lo ? 0.04 : 0.13;
    body.tube([h(a, y0, z), h(a, y0 + (lo ? 1 : -1) * 0.05 * big, z + 0.01), h(a, y0 + (lo ? 1 : -1) * 0.075 * big, z + 0.01)], t => (t < 0.6 ? 0.026 : 0.012) * hk, 4, () => tone(bone, 0.55 + R() * 0.25).multiply(C(0xffe9c0)), () => one(lo ? 'jaw' : 'head'));
  }

  // ---- cloth, hair, rope, bone
  const gear = new Geo(), net = new Geo(), metal = new Geo();
  const hide = C(B.hide), ropeC = C(0xa08658), dark = C(0x2c2018);
  const bw = (p, s = 0.14) => F.weights(p.x, p.y, p.z, s);
  /** Ring of points on the body surface around centre c, in the plane of u and v. */
  const ring = (c, u, v, n, off, far = 2, field = F) => Array.from({ length: n }, (_, i) => { const a = i / n * PI * 2, o = c.clone().addScaledVector(u, Math.cos(a) * far).addScaledVector(v, Math.sin(a) * far); return field.hit(o, c, off); });
  const ropeCol = (p, i, j) => tone(ropeC, 0.6 + 0.5 * ((i + j) % 3) / 2);
  const wrap = (c, u, v, turns, step, r, col = ropeCol, far = 0.9) => { const ax = u.clone().cross(v).normalize(); for (let k = 0; k < turns; k++) gear.tube(ring(c.clone().addScaledVector(ax, (k - (turns - 1) / 2) * step), u, v, 14, r * 0.3, far), () => r, 5, col, p => bw(p, 0.08), ax, true); };

  // kilt: two ragged layers of hide following hips and thighs
  const kiltW = p => { const k = sstep(3.35 + U, 2.55 + U, p.y) * 0.92, l = sstep(-0.42, 0.42, p.x); return [[ix.hips, 1 - k], [ix.thighL, k * l], [ix.thighR, k * (1 - l)]].filter(e => e[1] > 0.001); };
  const waistY = 3.62 + U, hem = (king ? 1.75 : hurler ? 2.25 : 1.95) + U, NK = 40;
  const layer = (y0, y1, off, seed, c0, c1) => {
    const rows = [], nr = 8;
    for (let j = 0; j <= nr; j++) rows.push(Array.from({ length: NK }, (_, i) => {
      const a = i / NK * PI * 2, t = j / nr, rag = 0.2 * noise(i * 0.9, seed, 3) + (i % 2 ? 0.14 : -0.05), yy = lerp(y0, y1 + rag, t), c = V(0, yy, B.b * 0.1);
      const far = V(Math.cos(a) * 2.4, 0, Math.sin(a) * 2.2).add(c), q = F.hit(far, c, off + 0.12 * t);
      const rx = (0.84 + 0.36 * t) * lerp(1, L, 0.7), rz = (0.62 + 0.26 * t) * lerp(1, T, 0.7), m = V(Math.cos(a) * rx, 0, Math.sin(a) * rz).add(c); // fill between the legs
      const p = q.distanceTo(c) > m.distanceTo(c) ? q : m, f = 1 + 0.05 * t * Math.sin(i * 2.4 + seed) + (i % 4 === 0 ? 0.03 * t : 0); return V(p.x * f, yy, c.z + (p.z - c.z) * f);
    }));
    gear.grid(rows, (p, i, j) => mix(c0, c1, j / nr * 0.7 + 0.35 * noise(i * 0.7, j * 0.9, seed)).multiplyScalar(0.8 + 0.3 * hash3(i, j, seed)), kiltW, true);
  };
  layer(waistY, hem, 0.06, 1, tone(hide, 0.75), tone(hide, 0.4)); layer(waistY + 0.03, lerp(waistY, hem, 0.52), 0.13, 5, tone(hide, 1.35), tone(hide, 0.8));
  const belt = ring(V(0, waistY, 0.05), V(1, 0, 0), V(0, 0, 1), 28, 0.12, 2.4);
  for (const k of king ? [0] : [-0.09, 0, 0.09]) gear.tube(belt.map(p => p.clone().add(V(0, k, 0))), () => king ? [0.16, 0.07] : 0.06, 6, king ? () => tone(dark, 1.1) : ropeCol, p => bw(p), V(0, 1, 0), true);
  // baldric of rope with teeth and vertebrae
  if (!king) {
    const s = hurler ? -1 : 1, c = y(0, 4.72, 0), u = V(0.62 * s, 0.86, 0).normalize(), pts = ring(c, u, V(0, 0, 1), 34, 0.05, 2.2);
    gear.tube(pts, () => 0.065, 5, ropeCol, p => bw(p), V(0.1, 0.1, 1), true); gear.tube(pts.map(p => p.clone().add(V(0.1 * s, -0.09, 0))), () => 0.05, 5, ropeCol, p => bw(p), V(0.1, 0.1, 1), true);
    pts.forEach((p, i) => { if (p.z > 0.25 && i % 2 === 0) { const w = bw(p); gear.tube([p.clone().add(V(0, 0, 0.05)), p.clone().add(V(0, -0.16, 0.1)), p.clone().add(V(0, -0.33, 0.06))], t => 0.055 * (1.05 - t), 5, () => tone(bone, 0.75 + R() * 0.25), () => w); } });
  }
  // trophies at the belt: skulls of men, and floats
  const skull = (c, r, w) => { gear.blob(c, V(r, r * 1.1, r * 1.12), 1, p => mix(bone, dark, sstep(0.3 * r, 0, Math.hypot(Math.abs(p.x - c.x) - r * 0.4, p.y - c.y + r * 0.08)) * (p.z > c.z ? 0.9 : 0)), w); gear.blob(c.clone().add(V(0, -r * 0.85, r * 0.3)), V(r * 0.55, r * 0.45, r * 0.6), 0, () => tone(bone, 0.7), w); };
  for (const [a, dy] of king ? [[1.2, 0.35], [1.57, 0.42], [1.94, 0.35]] : brute ? [[0.75, 0.35], [1.02, 0.5]] : [[2.3, 0.4]]) {
    const c = V(0, waistY, 0.05), q = F.hit(V(Math.cos(a) * 2.4, waistY, Math.sin(a) * 2.4), c, 0.32), w = kiltW(q.clone().add(V(0, -dy, 0)));
    gear.tube([q, q.clone().add(V(0, -dy, 0.03))], () => 0.025, 4, ropeCol, () => w); skull(q.clone().add(V(0, -dy - 0.12, 0.03)), king ? 0.15 : 0.16, () => w);
  }
  // wrist and ankle wrappings
  for (const [s] of SIDES) {
    const d = P['hand' + s].clone().sub(P['fore' + s]).normalize(), u = V(0, 0, 1), v = d.clone().cross(u).normalize();
    wrap(P['fore' + s].clone().lerp(P['hand' + s], 0.86), v, u, king ? 2 : 5, king ? 0.42 : 0.075, 0.05);
    if (!king) wrap(P['foot' + s].clone().add(V(0, 0.36, 0)), V(1, 0, 0), V(0, 0, 1), 4, 0.08, 0.045);
  }
  if (brute) wrap(P.armL.clone().lerp(P.foreL, 0.62), V(0, 0, 1), P.foreL.clone().sub(P.armL).normalize().cross(V(0, 0, 1)).normalize(), 3, 0.09, 0.05);

  // hair and beard: tapered locks rooted on the scalp and jaw
  const lock = (root, dir, len, r, bend, wt, k = 1) => {
    const n = 5, pts = [root], d = dir.clone().normalize(), side = V(R() - 0.5, 0, R() - 0.5).multiplyScalar(0.5);
    for (let i = 1; i <= n; i++) { d.add(bend).addScaledVector(side, Math.sin(i * 1.7) * 0.6).normalize(); pts.push(pts[i - 1].clone().addScaledVector(d, len / n)); }
    const c = tone(hairC, (0.75 + R() * 0.7) * k), tip = mix(c, C(0x9a7650), 0.25);
    gear.tube(pts, t => [r * (1 - t * 0.88) * 1.3, r * (1 - t * 0.9) * 0.75], 5, (p, i, j) => mix(c, tip, j / 6), (p, i, j) => wt(p, clamp((j - 1) / 5, 0, 1)));
  };
  const toMane = (p, t) => { const k = clamp(t * 1.2 - 0.15, 0, 0.9); return [[ix.head, 1 - k], [ix.mane, k]]; };
  const c0 = h(0, 0.52, -0.02), wild = brute ? 1 : hurler ? 0.55 : 0.8;
  for (let i = 0; i < 78; i++) {
    const a = i * 2.39996, e = 1 - (i + 0.5) / 78 * 1.35, rr = Math.sqrt(Math.max(0, 1 - e * e)), dir = V(Math.cos(a) * rr, e, Math.sin(a) * rr);
    if (dir.z > 0.42 - e * 0.1 && e < 0.86) continue; if (hurler && (e > 0.45 && Math.abs(dir.x) > 0.36)) continue; // hurler: a crest with bare sides
    if (dir.z > 0.1 && e < 0.12) continue;
    const root = HD.hit(c0.clone().addScaledVector(dir, 1.6), c0, -0.03), out = dir.clone().add(V(0, hurler && e > 0.3 ? 1.1 : 0.12, -0.5));
    const len = (hurler ? (e > 0.3 ? 0.42 : 1.0) : king ? 0.95 : 0.62) * (0.75 + R() * 0.6);
    lock(root, out, len, 0.1 * hk, V((R() - 0.5) * 0.7 * wild + dir.x * 0.12, hurler && e > 0.3 ? -0.1 : -0.42, -0.08), toMane);
  }
  for (const [, x] of SIDES) for (let i = 0; i < 5; i++) lock(h((0.075 + i * 0.052) * x, 0.5 + 0.02 * i, 0.53 - i * 0.032), V(0.75 * x, 0.25, 0.7), 0.13, 0.06 * hk, V(0.25 * x, -0.45, -0.1), () => one('head'), 0.65); // brows
  const toBeard = (p, t) => { const k = clamp(t * 1.3 - 0.1, 0, 0.95); return [[ix.jaw, 1 - k], [ix.beard, k]]; };
  const bl = hurler ? 0.45 : king ? 1.35 : 0.72;
  for (let row = 0; row < 4; row++) for (let i = 0; i < 11; i++) {
    const a = (i - 5) / 5 * 1.45 + (row % 2) * 0.1, from = h(Math.sin(a) * 1.2, 0.12 - row * 0.12 - (1 - Math.cos(a)) * -0.12, 0.1 + Math.cos(a) * 1.2), to = h(0, 0.0 - row * 0.09 + Math.abs(a) * 0.09, 0.1);
    if (row === 0 && Math.abs(a) < 0.62) continue;
    const root = HD.hit(from, to, -0.03), side = Math.abs(a) / 1.45, len = bl * (1.1 - 0.55 * side) * (0.75 + R() * 0.5) * (row === 0 ? 0.6 : 1);
    lock(root, V(Math.sin(a) * 0.7, -0.75, Math.cos(a) * 0.75), len, 0.095 * hk, V((R() - 0.5) * 0.3 - Math.sin(a) * 0.06, -0.3, -0.12), toBeard);
  }
  for (const [, x] of SIDES) for (let i = 0; i < 3; i++) lock(h((0.04 + i * 0.06) * x, 0.155 - i * 0.005, 0.56 - i * 0.02), V(0.9 * x, -0.35, 0.35), 0.32, 0.055 * hk, V(0.1 * x, -0.35, -0.05), () => one('head')); // moustache

  // fishing net
  const cord = C(0x9c8f70), netUV = (sx, sy) => (i, j) => [i * sx, j * sy];
  if (hurler) { // draped over the left shoulder and back, a bag of rocks at the right hip
    const FT = new Field(sk); FT.prims = F.prims.filter(q => /^(hips|spine|chest|neck|clav)/.test(q.bone)); // torso only, so the net does not stretch to the arm
    const rows = []; for (let j = 0; j <= 9; j++) { const e = lerp(5.75, 3.5, j / 9) + U; rows.push(Array.from({ length: 15 }, (_, i) => { const a = lerp(-2.5, 1.15, i / 14), c = V(0.35, e, -0.05); return FT.hit(V(0.35 + Math.cos(a) * 2.6, e + (j < 3 ? 0.7 : 0.15), Math.sin(a) * 2.2), c, 0.09 + 0.05 * noise(i * 0.8, j * 0.8, 2)); })); }
    net.grid(rows, () => cord, p => FT.weights(p.x, p.y, p.z, 0.14), false, netUV(0.5, 0.5)); // sash
    const bc = y(-0.95, 3.0, -0.95), rk = C(0x8d8478);
    for (const [ax, ay, az, r] of [[0, -0.12, 0, 0.42], [-0.36, 0.18, 0.12, 0.3], [0.3, 0.2, -0.05, 0.33], [-0.05, 0.42, -0.14, 0.31], [-0.1, 0.32, 0.25, 0.26]]) gear.blob(bc.clone().add(V(ax, ay, az)), V(r, r * 0.9, r), 1, p => tone(rk, 0.6 + 0.5 * hash3(p.x * 5, p.y * 5, p.z * 5)), () => one('hips'), 0.25, ax * 9 + 3);
    const bag = []; for (let j = 0; j <= 8; j++) { const a = j / 8 * PI, r = Math.sin(a) * 0.76 + 0.03; bag.push(Array.from({ length: 13 }, (_, i) => bc.clone().add(V(Math.cos(i / 12 * PI * 2) * r, 0.12 + Math.cos(a) * 0.78, Math.sin(i / 12 * PI * 2) * r)))); }
    net.grid(bag, () => cord, () => one('hips'), false, netUV(0.5, 0.5));
    gear.tube([bc.clone().add(V(0, 0.85, 0.05)), y(-0.75, 3.85, -0.55), F.hit(y(-0.3, 4.3, -3), y(-0.3, 4.3, 0), 0.07), F.hit(y(0.35, 5.0, -3), y(0.35, 5.0, 0), 0.07), F.hit(y(0.75, 7.5, -0.15), y(0.75, 5, -0.15), 0.07), F.hit(y(0.6, 5.1, 3), y(0.6, 5.1, 0), 0.07), F.hit(y(-0.1, 4.45, 3), y(-0.1, 4.45, 0), 0.07), F.hit(y(-2.4, 3.8, 0.35), y(0, 3.8, 0), 0.07), bc.clone().add(V(-0.1, 0.8, 0.2))], () => 0.075, 5, ropeCol, p => p.y < 3.6 + U ? one('hips') : bw(p));
  } else if (brute) { // a torn net hangs over the kilt with cork floats
    const rows = []; for (let j = 0; j <= 6; j++) rows.push(Array.from({ length: 12 }, (_, i) => { const a = lerp(1.7, 3.9, i / 11), yy = lerp(waistY, hem + 0.35 + 0.25 * Math.sin(i * 1.3), j / 6), t = j / 6; return V(Math.cos(a) * (1.02 + 0.34 * t) * lerp(1, T, 0.8), yy, 0.1 + Math.sin(a) * (0.86 + 0.28 * t) * lerp(1, T, 0.8)); }));
    net.grid(rows, () => cord, kiltW, false, netUV(0.5, 0.5)); rows[6].forEach((p, i) => { if (i % 2) gear.blob(p, V(0.09, 0.09, 0.09), 0, () => C(0xb08a55), () => kiltW(p)); });
  }
  if (brute) { // hide mantle over one shoulder
    const rows = []; for (let j = 0; j <= 6; j++) { const e = lerp(6.0, 4.75, j / 6) + U; rows.push(Array.from({ length: 13 }, (_, i) => { const a = lerp(-2.7, 1.35, i / 12), c = V(0.45, e - 0.35, -0.08), rag = j === 6 ? (i % 2 ? -0.22 : 0.05) : 0; return F.hit(V(0.45 + Math.cos(a) * 2.6, e + 0.5 + rag, Math.sin(a) * 2.3), c, 0.12 + 0.03 * noise(i, j, 1)); })); }
    gear.grid(rows, (p, i, j) => tone(hide, 0.55 + 0.7 * hash3(i, j, 3)), p => bw(p, 0.2));
  }
  if (king) { // cloak on a chain of four bones, fur collar, crown, arm rings, belt plate, chest chain
    const red = C(0x6b1f2c), rows = [], nr = 14, nc = 21;
    for (let j = 0; j <= nr; j++) rows.push(Array.from({ length: nc }, (_, i) => {
      const t = j / nr, u = i / (nc - 1) * 2 - 1, yy = lerp(5.72, 0.85 + (i % 2 ? 0.16 : 0) + 0.1 * noise(i, 0, 0), t) + U, w = 1.12 + 0.55 * t, fold = 0.09 * Math.sin(i * 1.55) * sstep(0.05, 0.5, t);
      const p = V(u * w, yy, -0.78 * T - 0.12 * t + fold + 0.55 * Math.pow(Math.abs(u), 3) * (1 - t * 0.6)); if (t < 0.22) { const q = F.hit(V(u * w, yy + 0.3, -3), V(u * w * 0.8, yy - 0.35, 0), 0.16); p.z = Math.min(p.z, q.z); if (t < 0.08) p.y = q.y + 0.1; } return p;
    }));
    const cw = p => { const t = clamp((P.cloak0.y - p.y) / 1.05, -1, 3.2); if (t <= -0.1) return bw(p, 0.2); const i = Math.floor(Math.max(0, t)), f = smooth(clamp((t - i) * 2 - 0.5, 0, 1)); const l = []; const pr = i === 0 ? 'chest' : 'cloak' + (i - 1), me = 'cloak' + Math.min(3, i); l.push([ix[pr], 0.5 * (1 - f)]); l.push([ix[me], 0.5 + 0.5 * f]); return l; };
    gear.grid(rows, (p, i, j) => j >= nr - 1 ? C(0xb88a3a).multiplyScalar(0.7) : tone(red, 0.6 + 0.45 * Math.sin(i * 1.55) ** 2 + 0.2 * hash3(i, j, 0)), cw);
    for (let k = 0; k < 46; k++) { const a = k / 46 * PI * 2, c = y(0, 5.45, -0.05), p = F.hit(V(Math.cos(a) * 3, c.y + 1.7, Math.sin(a) * 3), c, 0.03), w = bw(p, 0.2); const o = V(Math.cos(a), 0.25, Math.sin(a)); const pts = [p, p.clone().addScaledVector(o, 0.17), p.clone().addScaledVector(o, 0.24).add(V(0, -0.24, 0))]; const q = tone(C(0x4a3826), 0.7 + R() * 0.9); gear.tube(pts, t => 0.17 * (1.05 - t * 0.85), 5, () => q, () => w); }
    const gold = C(PALETTE.gold), brz = C(PALETTE.bronze), cc = h(0, 0.68, -0.02), n = 24, band = [0, 1].map(j => Array.from({ length: n }, (_, i) => { const a = i / n * PI * 2, q = HD.hit(cc.clone().add(V(Math.cos(a) * 1.5, 0, Math.sin(a) * 1.5)), cc, 0.06 + 0.03 * j); return V(q.x, cc.y - 0.08 + 0.22 * j + 0.03 * Math.sin(a), q.z); }));
    metal.grid(band, () => gold, () => one('head'), true); metal.grid(band.map(r => r.map(p => V(p.x * 0.96, p.y, hp.z + (p.z - hp.z) * 0.96))).reverse(), () => brz, () => one('head'), true);
    band[1].forEach((p, i) => { if (i % 2) return; const tall = i % 6 === 0 ? 0.72 : 0.42, o = V(p.x, 0, p.z - hp.z).normalize(), m = p.clone().add(V(0, -0.05, 0)); metal.tube([m, m.clone().addScaledVector(o, 0.05).add(V(0, tall * 0.5, 0)), m.clone().addScaledVector(o, 0.13).add(V(0, tall, 0))], t => [0.09 * (1.02 - t), 0.04 * (1.05 - t)], 5, () => i % 6 === 0 ? gold : brz, () => one('head'), V(-o.z, 0, o.x)); });
    for (const [s] of SIDES) {
      const a = P['arm' + s], e = P['fore' + s], w = P['hand' + s], d = e.clone().sub(a).normalize(), v = d.clone().cross(V(0, 0, 1)).normalize();
      const mring = (c, r, k) => metal.tube(ring(c, v, V(0, 0, 1), 16, 0.02, 0.9), () => [k, r], 6, (p, i, j) => (j % 2 ? gold : brz), p => bw(p, 0.07), d, true);
      mring(a.clone().lerp(e, 0.72), 0.06, 0.1); mring(e.clone().lerp(w, 0.62), 0.05, 0.14); mring(e.clone().lerp(w, 0.8), 0.05, 0.12);
      metal.tube(ring(P['shin' + s].clone().lerp(P['foot' + s], 0.74), V(1, 0, 0), V(0, 0, 1), 16, 0.02, 0.9), () => [0.1, 0.05], 6, () => brz, p => bw(p, 0.07), V(0, 1, 0), true);
    }
    const bp = F.hit(V(0, waistY, 3), V(0, waistY, 0), 0.2); metal.blob(bp, V(0.36, 0.3, 0.09), 1, p => p.distanceTo(bp) < 0.2 ? gold : brz, () => bw(bp));
    for (const [r, dy] of [[0.075, 0], [0.06, 0.2]]) { const pts = []; for (let i = 0; i <= 14; i++) { const u = i / 14 * 2 - 1, yy = 5.35 - (1 - u * u) * (0.62 - dy) + U; pts.push(F.hit(V(u * 0.95, yy + 0.25, 3), V(u * 0.95, yy, 0), 0.07)); } metal.tube(pts, () => r, 5, (p, i, j) => j % 2 ? gold : brz, p => bw(p)); }
  }

  // ---- weapon, along +y with the grip at the origin (attached to a hand bone)
  const wood = new Geo(), wm = new Geo(); let weapon;
  const w0 = () => null, bark = C(king ? 0x4a3322 : 0x6e5138), pale = C(0xb08d62);
  if (hurler) { // harpoon
    weapon = { hand: 'L', tip: 3.15, butt: 2.55, r: 0.09 };
    const pts = Array.from({ length: 9 }, (_, i) => V(0.03 * Math.sin(i * 1.9), lerp(-2.55, 2.5, i / 8), 0.03 * Math.cos(i * 2.3)));
    wood.tube(pts, t => 0.1 - 0.02 * t, 6, (p, i, j) => tone(bark, 0.9 + 0.3 * ((i + j) % 2)), w0);
    for (let k = 0; k < 5; k++) wood.tube(ring2(V(0, 2.2 + k * 0.08, 0), 0.1, 8), () => 0.04, 4, ropeCol, w0, V(0, 1, 0), true);
    for (let k = 0; k < 3; k++) { const x = (k - 1) * 0.26; wm.tube([V(x * 0.2, 2.35, 0), V(x, 2.6, 0), V(x * 1.05, 2.95, 0), V(x, 3.2 + (k === 1 ? 0.25 : 0), 0)], t => 0.055 * (1.1 - t), 5, () => C(PALETTE.bronze), w0); wm.tube([V(x, 3.05 + (k === 1 ? 0.2 : 0), 0), V(x + 0.11, 2.88 + (k === 1 ? 0.2 : 0), 0)], t => 0.04 * (1.1 - t), 4, () => C(PALETTE.bronze), w0); }
  } else {
    const len = king ? 3.0 : 2.85, rh = king ? 0.52 : 0.44; weapon = { hand: 'R', tip: len, butt: 0.72, r: rh };
    const rows = [], nr = 13, ns = 11;
    for (let j = 0; j <= nr; j++) { const t = j / nr, yy = lerp(-0.72, len, t), r = (0.125 + (rh - 0.125) * Math.pow(sstep(0.12, 0.92, t), 0.9)) * (j === nr ? 0.72 : j === 0 ? 0.8 : 1), bx = 0.09 * Math.sin(t * 5) * sstep(0.25, 0.6, t); rows.push(Array.from({ length: ns }, (_, i) => { const a = i / ns * PI * 2, k = 1 + 0.13 * noise(i * 1.3, j * 0.6, 4) * sstep(0.2, 0.5, t) + (i % 2 ? 0.05 : 0); return V(bx + Math.cos(a) * r * k, yy, Math.sin(a) * r * k); })); }
    const cap = (r, d) => r.map(() => V(r.reduce((s, p) => s + p.x, 0) / ns, r[0].y + d, 0)); rows.unshift(cap(rows[0], -0.05)); rows.push(cap(rows[rows.length - 1], 0.1));
    wood.grid(rows, (p, i, j) => j >= nr + 1 ? tone(pale, 0.8 + 0.2 * (i % 2)) : p.y < 0.45 ? tone(C(0x8a6a48), 0.8 + 0.2 * (j % 2)) : mix(tone(bark, 0.7 + 0.5 * (i % 2)), dark, 0.4 * hash3(i, j, 1)), w0, true);
    for (let k = 0; k < 4; k++) wood.tube(ring2(V(0, -0.35 + k * 0.24, 0), 0.135, 9), () => 0.035, 4, ropeCol, w0, V(0, 1, 0), true);
    if (brute) for (const [a, yy, l] of [[0.6, 1.35, 0.42], [2.7, 1.8, 0.5], [4.4, 2.15, 0.46], [1.6, 2.45, 0.42], [5.6, 1.55, 0.36], [3.4, 2.6, 0.36]]) { const o = V(Math.cos(a), 0.55, Math.sin(a)), b = V(o.x * 0.22, yy, o.z * 0.22); wood.tube([b, b.clone().addScaledVector(o, l * 0.7), b.clone().addScaledVector(o, l)], t => t < 0.9 ? 0.12 - 0.04 * t : 0.05, 6, (p, i, j) => j >= 3 ? pale : tone(bark, 0.8), w0); }
    if (king) for (const [yy, r] of [[0.95, 0.36], [1.65, 0.5], [2.35, 0.585], [2.88, 0.5]]) {
      wm.tube(ring2(V(0.09 * Math.sin((yy + 0.72) / 3.72 * 5), yy, 0), r, 12), () => [0.13, 0.05], 5, () => C(PALETTE.bronze), w0, V(0, 1, 0), true);
      for (let i = 0; i < 6; i++) { const a = i / 6 * PI * 2 + yy, o = V(Math.cos(a), 0, Math.sin(a)), b = o.clone().multiplyScalar(r + 0.02).add(V(0.09 * Math.sin((yy + 0.72) / 3.72 * 5), yy, 0)); wm.tube([b, b.clone().addScaledVector(o, 0.24)], t => 0.1 * (1.08 - t), 5, () => C(PALETTE.gold), w0); }
    }
  }
  weapon.wood = wood.build(false); weapon.metal = wm.n ? wm.build(false) : null;
  const eyes = new Geo(); // whites with a pale iris, set deep under the brow
  for (const [, x] of SIDES) { const c = h(0.158 * x, 0.36, 0.352); eyes.blob(c, r3(0.062, 0.06, 0.06), 2, p => { const d = Math.hypot(p.x - c.x + 0.008 * x, p.y - c.y); return p.z < c.z ? C(0x3a2a20) : d < 0.013 ? C(0x080503) : d < 0.034 ? C(0xd8922c) : C(0x6e5c48); }, w0); }
  eyes.p = eyes.p.map((v, i) => v - hp.getComponent(i % 3));
  const parts = { B, sk, base, weapon, body: body.build(), gear: gear.build(), net: net.n ? net.build() : null, metal: metal.n ? metal.build() : null, eyes: eyes.build(false) };
  cache.set(key, parts); return parts;
}
const ring2 = (c, r, n) => Array.from({ length: n }, (_, i) => V(c.x + Math.cos(i / n * PI * 2) * r, c.y, c.z + Math.sin(i / n * PI * 2) * r));
let netTex = null, rockGeo = null;
function netTexture() {
  if (netTex) return netTex; const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  g.strokeStyle = '#fff'; g.lineWidth = 9; g.beginPath(); for (const o of [-64, 0, 64]) { g.moveTo(o, 0); g.lineTo(o + 64, 64); g.moveTo(o + 64, 0); g.lineTo(o, 64); } g.stroke(); g.fillStyle = '#fff'; g.beginPath(); g.arc(32, 32, 9, 0, 7); g.arc(0, 0, 9, 0, 7); g.fill();
  netTex = new THREE.CanvasTexture(c); netTex.wrapS = netTex.wrapT = THREE.RepeatWrapping; netTex.repeat.set(2, 2); netTex.anisotropy = 4; return netTex;
}
function boulderGeometry() {
  if (rockGeo) return rockGeo; const g = new Geo(); g.blob(V(), V(1, 0.94, 1), 2, p => tone(C(0x9a8f80), 0.65 + 0.4 * hash3(p.x * 3, p.y * 3, p.z * 3)), () => null, 0.22, 3); return rockGeo = g.build(false);
}
/** Build all cached geometry now, so that spawning later causes no hitch. */
export function prewarmGiantModels() { for (const k in VARIANTS) for (let v = 0; v < VARIANTS[k]; v++) buildParts(k, v); boulderGeometry(); netTexture(); }

// ------------------------------------------------------------------------------------------------ poses
// Parameter vector layout. ARM: dir3 len pole3 fingers3 palm3 curl; FOOT: x y z yaw pitch knee3.
const HIP = 0, HR = 3, CR = 6, HD = 9, ARM = { R: 12, L: 26 }, FOOT = { R: 40, L: 48 }, WD = 56, G2 = 59, JAW = 60, LOOK = 61, SIZE = 62;
const NORM = [12, 16, 26, 30, 45, 53, 56];
const _e = new THREE.Euler(0, 0, 0, 'YXZ'), qe = (q, p, o) => q.setFromEuler(_e.set(p[o], p[o + 1], p[o + 2], 'YXZ'));

// Poses in units. R/L = wrist position in model space; hip = offset from bind; hr/cr/hd = absolute pitch, yaw, roll of
// pelvis, chest, head (positive pitch leans forward, positive yaw turns to the giant's left); fR/fL = [x, z, yaw, pitch, lift].
const STANCE = {
  hip: [0, -0.2, -0.12], hr: [0.14, 0, 0], cr: [0.42, 0, 0], hd: [0.06, 0, 0],
  R: [-1.7, 2.55, 0.65], Rp: [-0.7, 0.1, -1], RF: [0, 0, 0], RN: [0.8, 0, -0.5], cR: 0.35, L: [1.7, 2.55, 0.7], Lp: [0.7, 0.1, -1], LF: [0, 0, 0], LN: [-0.8, 0, -0.5], cL: 0.35,
  fR: [-0.72, -0.12, -0.3, 0, 0], fL: [0.72, 0.14, 0.3, 0, 0], kR: [-0.3, 0, 1], kL: [0.3, 0, 1], w: [0, 1, 0], g2: 0, jaw: 0.04, look: 1,
};
const CARRY = {
  brute: { R: [-1.5, 3.75, 1.35], Rp: [-1, -0.6, -0.3], cR: 1, w: [-0.12, 0.62, -0.78] },                      // club on the shoulder
  king: { R: [-2.05, 2.7, 0.35], Rp: [-0.9, 0.1, -0.7], cR: 1, w: [-0.42, -0.52, -0.62], hip: [0, -0.14, -0.1], cr: [0.32, 0, 0] }, // trails the club
  hurler: { L: [2.0, 2.78, 1.15], Lp: [0.8, -0.2, -0.8], cL: 1, w: [0.05, 1, 0.06], cr: [0.5, 0, 0], hip: [0, -0.26, -0.14] },      // leans on the harpoon
};
// On hands and knees. Shared by the end of `fall`, all of `downed` and the start of `rise`.
const FOURS = {
  hip: [0, -1.62, -1.15], hr: [1.15, 0, 0], cr: [1.38, 0, 0], hd: [0.75, 0, 0],
  R: [-1.35, 0.42, 1.55], Rp: [-1, 0.2, -0.5], RF: [-0.2, 0, 1], RN: [0, -1, 0], cR: 0.1, L: [1.35, 0.42, 1.5], Lp: [1, 0.2, -0.5], LF: [0.2, 0, 1], LN: [0, -1, 0], cL: 0.1,
  fR: [-0.8, -3.15, -0.1, 1.25, 0], fL: [0.8, -3.0, 0.1, 1.25, 0], kR: [-0.25, -0.5, 1], kL: [0.25, -0.5, 1], g2: 0, jaw: 0.3, look: 0.3,
};
const PRONE = {
  hip: [0, -2.62, 0.35], hr: [1.52, 0.05, 0.1], cr: [1.58, 0.12, 0.14], hd: [1.35, 0.95, 0.15],
  R: [-2.2, 0.3, 3.6], Rp: [-0.8, 0.5, -0.6], RF: [-0.8, 0.1, 2], RN: [0, -1, 0], cR: 0.12, L: [2.35, 0.3, 1.55], Lp: [1, 0.35, 0.6], LF: [0.9, 0.1, 1.8], LN: [0, -1, 0], cL: 0.12,
  fR: [-0.95, -3.4, -0.5, 2.5, 0.14], fL: [0.85, -3.1, 0.6, 2.5, 0.14], kR: [-0.9, 0.1, 0.4], kL: [1, 0.1, 0.4], g2: 0, jaw: 0.3, look: 0,
};

const swapPose = o => { // mirror left and right
  const r = {}, m = v => [-v[0], v[1], v[2]], rot = v => [v[0], -v[1], -v[2]];
  for (const k in o) { const v = o[k];
    if (k === 'hip' || k === 'w') r[k] = m(v); else if (k === 'hr' || k === 'cr' || k === 'hd') r[k] = rot(v);
    else if (k === 'fR' || k === 'fL') r[k === 'fR' ? 'fL' : 'fR'] = [-v[0], v[1], -v[2], v[3], v[4]];
    else if (/^(R|L)[pFN]?$/.test(k)) r[(k[0] === 'R' ? 'L' : 'R') + k.slice(1)] = m(v); else if (/^k[RL]$/.test(k)) r[k === 'kR' ? 'kL' : 'kR'] = m(v); else if (/^c[RL]$/.test(k)) r[k === 'cR' ? 'cL' : 'cR'] = v;
    else r[k] = v; }
  return r;
};

/** Key poses per action: [time fraction, pose or 'rest', easing of the segment that ends here]. */
function tracks(kind) {
  const club = kind !== 'hurler', I = a => GIANT_ACTIONS[a].impact, T = {};
  const wpnDown = club ? { R: [-1.45, 0.62, 1.5], Rp: [-1, 0.2, -0.5], RF: [0, 0, 0], cR: 1, w: [-0.45, 0.03, 0.9] } : { L: [1.45, 0.55, 1.45], Lp: [1, 0.2, -0.5], LF: [0, 0, 0], cL: 1, w: [0.25, 0.0, 1] };
  const fours = { ...FOURS, ...wpnDown, ...(kind === 'king' ? { hip: [0, -1.82, -1.4], hr: [1.3, 0, 0], cr: [1.62, 0, 0], hd: [1.05, 0, 0] } : {}) }, fh = fours.hip, fc = fours.cr[0];
  const prone = { ...PRONE, hip: [0, { brute: -2.24, hurler: -2.4, king: -2.16 }[kind], 0.35], ...(club ? { R: [-2.1, 0.42, 3.5], RF: [0, 0, 0], cR: 0.85, w: [-0.75, 0.02, 0.66] } : { L: [2.35, 0.62, 1.7], LF: [0, 0, 0], cL: 0.8, w: [0.35, 0.0, 0.95] }) };

  { // slam: both hands, club overhead, then the whole back folds behind it
    const i = I('slam');
    const up = { hip: [0.05, -0.05, -0.42], hr: [-0.12, -0.1, 0], cr: [-0.3, -0.12, 0], hd: [0.12, 0, 0], R: [-0.62, 6.25, -0.55], Rp: [-1, 0.35, 0.5], cR: 1, Lp: [1, 0.3, 0.6], cL: 1, w: [0.05, 0.25, -1], g2: 1, L: [0.4, 6.0, -0.2], fR: [-0.85, -0.75, -0.5, 0, 0], fL: [0.72, 0.5, 0.15, -0.25, 0.55], jaw: 0.35, look: 0.8 };
    const hit = { hip: [0, -1.05, 0.62], hr: [0.62, 0.05, 0], cr: [1.18, 0.02, 0], hd: [0.55, 0, 0], R: [-0.28, 1.62, 3.0], Rp: [-1, 0.25, -0.2], cR: 1, L: [0.35, 1.9, 2.6], Lp: [1, 0.25, -0.2], cL: 1, w: [0.1, -0.51, 0.86], g2: 1, fR: [-0.9, -0.95, -0.45, 0.55, 0], fL: [0.8, 1.35, 0.15, 0, 0], jaw: 0.6, look: 0.2 };
    T.slam = [[0, 'rest'], [i * 0.3, { hip: [-0.1, -0.5, -0.15], hr: [0.25, -0.25, 0], cr: [0.62, -0.35, 0], hd: [0.1, 0.1, 0], R: [-1.25, 3.1, 1.1], Rp: [-1, 0, -0.5], w: club && kind === 'king' ? [-0.6, 0.1, -0.7] : [-0.3, 0.75, -0.5], L: [0.2, 3.0, 1.5], cL: 0.7, g2: 0.6, fR: [-0.85, -0.75, -0.5, 0, 0], jaw: 0.1 }, 'io'],
      [i * 0.68, up, 'io'], [i * 0.86, { ...up, hip: [0.05, 0, -0.5], cr: [-0.4, -0.14, 0], hd: [0.05, 0, 0], R: [-0.62, 6.4, -0.75], w: [0.05, 0.05, -1], fL: [0.72, 0.65, 0.15, -0.3, 0.8] }, 'io'],
      [i - 0.032, { ...hit, hip: [0, -0.35, 0.25], hr: [0.2, 0, 0], cr: [0.45, 0, 0], hd: [0.35, 0, 0], R: [-0.4, 5.2, 2.5], w: [0.05, 0.75, 0.55], fL: [0.78, 1.2, 0.15, -0.1, 0.25] }, 'in'], [i, hit, 'lin'],
      [i + 0.035, { ...hit, hip: [0, -1.18, 0.66], cr: [1.27, 0.02, 0], hd: [0.7, 0, 0], fL: [0.8, 1.35, 0.15, 0, 0] }, 'out'], [i + 0.17, { ...hit, hip: [0, -1.12, 0.64], cr: [1.24, 0.02, 0], hd: [0.35, 0, 0] }, 'io'],
      [0.86, { hip: [0, -0.45, 0.1], hr: [0.25, 0, 0], cr: [0.62, -0.08, 0], hd: [0.1, 0, 0], R: [-1.0, 2.9, 1.7], w: kind === 'king' ? [-0.6, -0.35, 0.5] : [-0.3, 0.55, 0.75], g2: 0.25, L: [1.1, 2.6, 1.6], fR: [-0.85, -0.6, -0.45, 0.1, 0], fL: [0.75, 0.8, 0.2, 0, 0.25], jaw: 0.1 }, 'io'], [1, 'rest', 'io']];
  }
  { // sweep: from the giant's right (-x) to its left (+x)
    const i = I('sweep'); let a, m, c, e, r;
    const legs = { fR: [-1.05, -0.45, -0.7, 0, 0], fL: [0.95, 0.85, 0.35, 0, 0] };
    if (club) {
      a = { hip: [-0.35, -0.75, -0.2], hr: [0.3, -0.55, 0], cr: [0.62, -1.15, 0.05], hd: [0.2, -0.25, 0], R: [-2.35, 3.0, -1.25], Rp: [-0.5, 0.8, -0.6], w: [-0.55, 0.32, -0.75], cR: 1, L: [0.0, 3.3, 1.75], Lp: [0.6, -0.4, 0.6], cL: 0.7, ...legs, jaw: 0.25 };
      m = { hip: [0, -0.95, 0.2], hr: [0.4, -0.15, 0], cr: [0.85, -0.55, 0], hd: [0.35, -0.1, 0], R: [-2.0, 1.75, 1.75], Rp: [-0.8, 0.6, -0.4], w: [-0.8, -0.18, 0.6], cR: 1, L: [1.5, 2.6, 1.2], cL: 0.6, ...legs, jaw: 0.45 };
      c = { hip: [0.15, -1.0, 0.35], hr: [0.42, 0.15, 0], cr: [0.92, 0.12, 0], hd: [0.4, 0.05, 0], R: [-0.55, 1.62, 2.85], Rp: [-1, 0.5, 0], w: [0.02, kind === 'king' ? -0.24 : -0.17, 1], cR: 1, L: [2.1, 2.7, 0.2], cL: 0.6, ...legs, jaw: 0.5 };
      e = { hip: [0.35, -0.85, 0.25], hr: [0.35, 0.5, 0], cr: [0.75, 0.85, 0], hd: [0.3, 0.45, 0], R: [1.35, 1.7, 2.4], Rp: [-0.6, 0.8, 0.5], w: [0.95, kind === 'king' ? -0.22 : -0.14, 0.3], cR: 1, L: [2.0, 3.2, -0.95], cL: 0.6, ...legs, fR: [-1.05, -0.45, -0.35, 0.45, 0], jaw: 0.4 };
      r = { hip: [0.1, -0.5, 0], hr: [0.2, 0.2, 0], cr: [0.55, 0.3, 0], hd: [0.1, 0.1, 0], R: [-0.6, 2.9, 2.1], Rp: [-1, 0, 0], w: kind === 'king' ? [-0.1, 0.1, 1] : [0.2, 0.7, 0.65], cR: 1, L: [1.8, 2.6, 0.2], fR: [-0.95, -0.35, -0.5, 0, 0.12], fL: [0.85, 0.5, 0.3, 0, 0] };
    } else { // the hurler swings his harpoon backhanded in the left hand
      a = { hip: [-0.35, -0.85, -0.15], hr: [0.3, -0.6, 0], cr: [0.65, -1.2, 0], hd: [0.25, -0.2, 0], L: [-1.45, 2.75, 1.0], Lp: [0.6, 0.2, 1], w: [-0.75, 0.1, -0.65], cL: 1, R: [-2.0, 3.4, -1.3], cR: 0.6, ...legs, jaw: 0.25 };
      m = { hip: [0, -1.0, 0.2], hr: [0.4, -0.15, 0], cr: [0.85, -0.55, 0], hd: [0.35, -0.1, 0], L: [-0.5, 1.75, 2.35], Lp: [1, 0.6, 0.4], w: [-0.85, -0.12, 0.5], cL: 1, R: [-2.0, 2.6, 0.2], cR: 0.6, ...legs, jaw: 0.45 };
      c = { hip: [0.15, -1.05, 0.35], hr: [0.42, 0.1, 0], cr: [0.92, 0.1, 0], hd: [0.4, 0.05, 0], L: [0.75, 1.55, 2.95], Lp: [1, 0.5, 0], w: [-0.02, -0.14, 1], cL: 1, R: [-2.0, 2.8, -0.2], cR: 0.6, ...legs, jaw: 0.5 };
      e = { hip: [0.35, -0.85, 0.2], hr: [0.32, 0.45, 0], cr: [0.7, 0.8, 0], hd: [0.3, 0.45, 0], L: [2.65, 1.8, 1.25], Lp: [0.5, 0.7, -0.5], w: [0.95, -0.1, 0.05], cL: 1, R: [-1.6, 3.1, 0.9], cR: 0.6, ...legs, fR: [-1.05, -0.45, -0.35, 0.45, 0], jaw: 0.4 };
      r = { hip: [0.1, -0.5, 0], hr: [0.2, 0.2, 0], cr: [0.6, 0.25, 0], hd: [0.1, 0.1, 0], L: [2.0, 2.9, 1.5], w: [0.4, 0.75, 0.45], cL: 1, fR: [-0.95, -0.35, -0.5, 0, 0.12], fL: [0.85, 0.5, 0.3, 0, 0] };
    }
    T.sweep = [[0, 'rest'], [i * 0.3, { hip: [0.1, -0.45, 0], cr: [0.55, 0.1, 0], fL: [0.85, 0.5, 0.35, 0, 0.35], ...(club && kind === 'king' ? { R: [-2.1, 2.9, 0.1], w: [-0.7, -0.1, -0.7] } : {}), ...(club ? {} : { L: [1.3, 3.0, 1.9], w: [-0.3, 0.8, 0.3] }) }, 'io'], [i * 0.68, a, 'io'], [i * 0.86, { ...a, cr: [0.66, -1.3, 0.05], hip: [-0.42, -0.82, -0.25] }, 'io'],
      [i - 0.03, m, 'in'], [i, c, 'lin'], [i + 0.045, e, 'lin'], [i + 0.09, { ...e, cr: [0.72, 1.0, 0], hr: [0.35, 0.6, 0] }, 'out'], [i + 0.2, { ...e, cr: [0.72, 0.95, 0] }, 'io'], [0.86, r, 'io'], [1, 'rest', 'io']];
  }
  { // stomp: right knee to the chest, then straight down
    const i = I('stomp'), off = club ? { L: [2.35, 4.6, 0.1], Lp: [0.4, -0.8, -0.5], cL: 0.4 } : { R: [-2.3, 4.7, 0.1], Rp: [-0.4, -0.8, -0.5], cR: 0.4 }, off2 = club ? { L: [2.2, 2.6, -0.4], cL: 0.8 } : { R: [-2.2, 2.6, -0.4], cR: 0.8 };
    const hi = { hip: [0.5, -0.12, -0.25], hr: [-0.15, 0.1, 0.12], cr: [-0.02, -0.08, -0.16], hd: [0.35, 0, 0], ...off, fL: [0.68, 0.0, 0.35, 0, 0], fR: [-0.65, 1.15, -0.1, -0.15, 2.0], kR: [-0.35, 0.5, 1], jaw: 0.2 };
    const dn = { hip: [-0.05, -0.62, 0.75], hr: [0.25, 0.1, -0.05], cr: [0.72, 0.1, 0.06], hd: [0.45, 0, 0], ...off2, fL: [0.68, 0.0, 0.35, 0.35, 0], fR: [-0.62, 2.0, -0.1, 0, 0], jaw: 0.5 };
    T.stomp = [[0, 'rest'], [i * 0.28, { hip: [0.42, -0.32, -0.12], hr: [0.15, 0, 0.05], cr: [0.5, -0.1, 0], fL: [0.68, 0.0, 0.35, 0, 0], fR: [-0.72, -0.12, -0.3, 0.3, 0] }, 'io'], [i * 0.72, hi, 'io'], [i * 0.88, { ...hi, hip: [0.48, -0.06, -0.32], cr: [-0.12, -0.1, -0.18], fR: [-0.65, 1.2, -0.1, -0.2, 2.2] }, 'io'],
      [i, dn, 'in'], [i + 0.05, { ...dn, hip: [-0.05, -0.85, 0.78], cr: [0.85, 0.1, 0.06] }, 'out'], [i + 0.17, { ...dn, hip: [-0.05, -0.78, 0.78] }, 'io'], [0.87, { hip: [0.25, -0.4, 0.2], cr: [0.5, 0, 0], fL: [0.68, 0.0, 0.35, 0, 0], fR: [-0.7, 0.8, -0.2, 0, 0.45] }, 'io'], [1, 'rest', 'io']];
  }
  { // throw, authored for the right hand; the king mirrors it and throws left-handed
    const i = I('throw'), oth = club ? {} : { L: [2.1, 3.8, 1.3], Lp: [0.8, -0.5, -0.5], cL: 1, w: [0.15, 1, 0.2] };
    const cock = { hip: [-0.25, -0.35, -0.55], hr: [-0.05, -0.55, 0], cr: [-0.28, -0.85, -0.12], hd: [0.05, -0.1, 0], R: [-1.85, 5.35, -1.1], Rp: [-0.8, -0.5, 0.3], RF: [-0.3, 0.3, -0.9], RN: [0, 1, 0.1], cR: 0.3, ...oth, fR: [-0.85, -0.85, -0.8, 0, 0], fL: [0.7, 0.5, 0.1, -0.15, 0.6], jaw: 0.3 };
    const rel = { hip: [0.1, -0.6, 0.5], hr: [0.3, 0.2, 0], cr: [0.48, 0.35, 0.1], hd: [0.2, 0, 0], R: [-1.0, 6.05, 2.35], Rp: [-1, -0.2, 0.2], RF: [0, 0.75, 0.4], RN: [0, -0.1, 1], cR: 0.1, ...(club ? {} : { L: [2.15, 2.7, 0.5], w: [0.25, 1, 0.15], cL: 1 }), fR: [-0.85, -0.85, -0.5, 0.55, 0], fL: [0.78, 1.25, 0.1, 0, 0], jaw: 0.6, look: 0.5 };
    const fol = { ...rel, hip: [0.15, -0.95, 0.7], hr: [0.45, 0.35, 0], cr: [1.0, 0.65, 0.05], hd: [0.45, 0.1, 0], R: [0.15, 2.3, 2.9], Rp: [-1, 0.4, 0], RF: [0, 0, 0], RN: [0.3, 0, -1] };
    const t = [[0, 'rest'], [i * 0.28, { hip: [-0.2, -0.75, -0.35], hr: [0.3, -0.45, 0], cr: [0.6, -0.75, -0.25], hd: [0.2, -0.3, 0], R: [-2.45, 2.0, -1.35], Rp: [-0.5, 0.6, -0.7], RF: [-0.2, -1, -0.2], RN: [0.2, 0.2, -1], cR: 0.15, ...oth, fR: [-0.85, -0.85, -0.8, 0, 0], fL: [0.72, 0.14, 0.3, 0, 0], look: 0.4 }, 'io'],
      [i * 0.38, { hip: [-0.2, -0.8, -0.35], hr: [0.3, -0.45, 0], cr: [0.62, -0.78, -0.25], hd: [0.2, -0.3, 0], R: [-2.45, 1.95, -1.4], Rp: [-0.5, 0.6, -0.7], RF: [-0.5, -0.6, -0.4], RN: [-0.6, 0.8, -0.5], cR: 0.4, ...oth, fR: [-0.85, -0.85, -0.8, 0, 0], fL: [0.72, 0.14, 0.3, 0, 0], look: 0.4 }, 'io'],
      [i * 0.58, { ...cock, hip: [-0.25, -0.5, -0.45], cr: [0.1, -0.85, -0.12], R: [-2.75, 3.9, -0.9], RF: [-0.8, 0.2, -0.4], fL: [0.72, 0.3, 0.2, 0, 0.25] }, 'io'], [i * 0.78, cock, 'io'], [i * 0.9, { ...cock, hip: [-0.25, -0.3, -0.62], cr: [-0.36, -0.95, -0.12], R: [-1.8, 5.45, -1.3], fL: [0.7, 0.7, 0.1, -0.2, 0.75] }, 'io'],
      [i - 0.025, { ...rel, hip: [0, -0.45, 0.2], cr: [0.1, -0.1, 0], R: [-1.5, 6.5, 0.7], RF: [0, 0.9, -0.5], RN: [0, 0.6, 0.8], cR: 0.25 }, 'in'], [i, rel, 'lin'], [i + 0.06, fol, 'lin'], [i + 0.17, { ...fol, hip: [0.15, -0.9, 0.68] }, 'out'], [0.9, { hip: [0, -0.4, 0.1], cr: [0.55, 0.1, 0], fR: [-0.8, -0.5, -0.4, 0, 0.1], fL: [0.75, 0.6, 0.2, 0, 0.1] }, 'io'], [1, 'rest', 'io']];
    T.throw = club ? t.map(k => [k[0], k[1] === 'rest' ? k[1] : swapPose(k[1]), k[2]]) : t;
  }
  { // roar
    const arms = club ? { L: [2.75, 3.9, 1.0], Lp: [0.3, -0.6, -0.9], LF: [0.3, 0.5, 0.3], LN: [-0.4, 0.3, 1], cL: 0.45, R: [-2.6, 3.6, 0.8], Rp: [-0.3, -0.6, -0.9], cR: 1, w: [-0.75, 0.6, 0.1] } : { R: [-2.75, 3.9, 1.0], Rp: [-0.3, -0.6, -0.9], RF: [-0.3, 0.5, 0.3], RN: [0.4, 0.3, 1], cR: 0.45, L: [2.7, 4.2, 0.9], Lp: [0.3, -0.6, -0.9], cL: 1, w: [0.55, 0.8, 0.1] };
    const pk = { hip: [0, -0.35, 0.05], hr: [-0.12, 0, 0], cr: [-0.22, 0, 0], hd: [-0.55, 0, 0], ...arms, fR: [-0.95, -0.15, -0.45, 0, 0], fL: [0.95, 0.2, 0.45, 0, 0], jaw: 1, look: 0.35 };
    T.roar = [[0, 'rest'], [0.22, { hip: [0, -0.6, -0.1], hr: [0.35, 0, 0], cr: [0.85, 0, 0], hd: [0.6, 0, 0], L: [1.3, 2.4, 1.6], cL: 1, ...(club ? {} : { L: [1.8, 3.0, 1.5], w: [0.15, 1, 0.25], R: [-1.3, 2.4, 1.6], cR: 1 }), fL: [0.95, 0.2, 0.45, 0, 0.12] }, 'io'], [0.4, pk, 'io'], [0.58, { ...pk, cr: [-0.3, 0.08, 0], hd: [-0.45, 0.22, 0.05] }, 'io'], [0.74, { ...pk, cr: [-0.15, -0.08, 0], hd: [-0.4, -0.22, -0.05], jaw: 0.95 }, 'io'], [1, 'rest', 'io']];
  }
  T.flinch = [[0, 'rest'], [0.3, { hip: [0.08, -0.35, -0.42], hr: [-0.08, 0.15, 0], cr: [0.0, 0.38, 0.14], hd: [-0.25, 0.45, 0.2], ...(club ? { L: [1.9, 3.7, 1.4], cL: 0.6 } : { R: [-1.9, 3.7, 1.4], cR: 0.6 }), fR: [-0.72, -0.12, -0.3, 0, 0], fL: [0.72, 0.14, 0.3, -0.12, 0], jaw: 0.6, look: 0.4 }, 'out'], [0.5, { hip: [0.05, -0.4, -0.35], cr: [0.15, 0.3, 0.1], hd: [0, 0.3, 0.12], jaw: 0.4, look: 0.6 }, 'io'], [1, 'rest', 'io']];
  const kneel = { hip: [0, -1.45, -0.35], hr: [0.25, 0, 0], cr: [0.75, 0.05, 0], hd: [0.45, 0, 0], ...(club ? { R: [-1.75, 2.0, 1.55], cR: 1, Rp: [-1, 0.1, -0.5], w: [-0.35, -0.05, 0.9] } : { L: [1.8, 1.9, 1.5], cL: 1, Lp: [1, 0.1, -0.5], w: [0.3, 0.35, 0.9] }), ...(club ? { L: [1.6, 2.1, 1.6], LF: [0, 0.2, 1], LN: [0, -1, 0.3], cL: 0.1 } : { R: [-1.6, 2.1, 1.6], RF: [0, 0.2, 1], RN: [0, -1, 0.3], cR: 0.1 }), fR: [-0.78, -2.15, -0.1, 1.15, 0], fL: [0.78, -2.05, 0.1, 1.15, 0], kR: [-0.25, -0.2, 1], kL: [0.25, -0.2, 1], jaw: 0.6, look: 0.3 };
  const reel = { hip: [0.12, -0.45, -0.5], hr: [-0.1, 0.15, 0.05], cr: [-0.12, 0.25, 0.12], hd: [-0.4, 0.25, 0.15], ...(club ? { L: [2.4, 4.2, 0.9], cL: 0.2, R: [-2.3, 3.4, 0.9], cR: 1, w: [-0.7, 0.35, 0.5] } : { R: [-2.4, 4.2, 0.9], cR: 0.2, L: [2.3, 3.6, 0.9], cL: 1, w: [0.5, 0.85, 0.3] }), fR: [-0.78, -0.6, -0.3, 0.2, 0.12], fL: [0.78, -0.1, 0.3, -0.1, 0], jaw: 0.8, look: 0.2 };
  T.fall = [[0, 'rest'], [0.26, reel, 'out'], [0.52, { ...kneel, hip: [0, -1.38, -0.55] }, 'drop'], [0.7, { ...fours, hip: [0, fh[1] - 0.1, fh[2] + 0.1], cr: [fc + 0.1, 0, 0], hd: [1.15, 0, 0] }, 'drop'], [0.84, { ...fours, hip: [0, fh[1] + 0.04, fh[2]], cr: [fc - 0.05, 0, 0], hd: [0.7, 0.1, 0.05] }, 'io'], [1, fours, 'io']];
  T.downed = [[0, fours], [0.5, { ...fours, hip: [0, fh[1] + 0.05, fh[2]], cr: [fc - 0.08, 0, 0.02], hd: [fours.hd[0] - 0.15, 0, 0.04], jaw: 0.55 }, 'io'], [1, fours, 'io']]; // looped by elapsed time
  const oneKnee = { hip: [0.05, -1.3, -0.45], hr: [0.4, 0, 0], cr: [0.85, 0, 0], hd: [0.2, 0, 0], ...(club ? { R: [-1.65, 1.5, 1.4], cR: 1, w: [-0.35, -0.12, 0.9], Rp: [-1, 0.1, -0.5], L: [1.0, 2.35, 1.05], Lp: [1, 0.4, -0.2], cL: 0.4 } : { L: [1.6, 2.6, 1.6], cL: 1, w: [0.02, 1, 0.08], Lp: [1, -0.1, -0.4], R: [-1.5, 1.1, 1.3], RF: [0, 0, 1], RN: [0, -1, 0], cR: 0.1 }), fL: [0.78, 0.35, 0.2, 0, 0], fR: [-0.78, -2.3, -0.1, 1.1, 0], kR: [-0.25, -0.3, 1], kL: [0.4, 0, 1], jaw: 0.3 };
  T.rise = [[0, fours], [0.2, { ...fours, hip: [0, -1.55, -1.2], cr: [1.25, 0, 0], hd: [0.5, 0, 0], fL: [0.85, -1.4, 0.1, 0.6, 0.35] }, 'io'], [0.42, oneKnee, 'io'], [0.6, { ...oneKnee, hip: [0.08, -1.05, -0.2], cr: [0.95, 0, 0], fR: [-0.76, -1.5, -0.2, 0.9, 0.05] }, 'io'], [0.82, { hip: [0, -0.4, -0.1], cr: [0.62, 0, 0], fR: [-0.74, -0.35, -0.3, 0.1, 0.15], fL: [0.75, 0.3, 0.3, 0, 0] }, 'io'], [1, 'rest', 'io']];
  const end = [[0.75, { ...prone, hip: [0, prone.hip[1] - 0.1, 0.35], jaw: 0.6 }, 'drop'], [0.84, { ...prone, hip: [0, prone.hip[1] + 0.06, 0.35], cr: [1.52, 0.12, 0.14] }, 'out'], [0.92, prone, 'io'], [1, prone, 'io']];
  T.die = [[0, 'rest'], [0.16, { ...reel, cr: [-0.25, 0.3, 0.15], hd: [-0.7, 0.2, 0.15] }, 'out'], [0.3, { ...reel, hip: [-0.1, -0.5, -0.4], cr: [0.1, 0.1, -0.1], hd: [-0.3, -0.1, -0.1] }, 'io'], [0.46, { ...kneel, hd: [0.3, 0.1, 0.1] }, 'in'], [0.58, { ...kneel, hip: [0, -1.42, -0.2], cr: [0.6, 0.1, 0.1], hd: [0.8, 0.2, 0.2], jaw: 0.3 }, 'io'], ...end];
  T.dieDown = [[0, fours], [0.25, { ...fours, hip: [0, -1.5, -1.1], cr: [1.2, 0, 0], hd: [0.1, 0.1, 0.1], jaw: 0.9 }, 'io'], [0.5, { ...fours, hip: [0, -1.6, -0.9], cr: [1.3, 0.05, 0.05], hd: [0.9, 0.2, 0.1], jaw: 0.3 }, 'io'], ...end];
  return T;
}
const EASE = { lin: t => t, io: smooth, in: t => t * t * t, drop: t => t * t, out: t => 1 - (1 - t) ** 3 };

// ------------------------------------------------------------------------------------------------ model
const _a = V(), _b = V(), _c = V(), _d = V(), _n = V(), _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), Y = V(0, 1, 0), X = V(1, 0, 0);
function basis(out, dir, side) { // orientation whose x is dir and whose y leans toward side
  _a.copy(dir).normalize(); _b.copy(side).addScaledVector(_a, -side.dot(_a)); if (_b.lengthSq() < 1e-6) _b.set(_a.y, _a.z, -_a.x).addScaledVector(_a, -(_a.y * _a.x + _a.z * _a.y - _a.x * _a.z)); _b.normalize(); _c.crossVectors(_a, _b);
  return out.setFromRotationMatrix(_m4.makeBasis(_a, _b, _c));
}

export function createGiantModel({ kind = 'brute', seed = 1 } = {}) {
  const K = KINDS[kind], variant = Math.abs(Math.floor(seed)) % VARIANTS[kind], parts = buildParts(kind, variant), { sk, B, weapon } = parts, bind = sk.p, R = rng(seed + 11);
  const root = new THREE.Group(), rig = new THREE.Group(); root.name = 'giant-' + kind; root.add(rig);
  // skeleton
  const bones = [], bone = {};
  for (const n of sk.order) { const b = new THREE.Bone(), p = sk.parent[n]; b.name = n; b.position.copy(bind[n]); if (p) { b.position.sub(bind[p]); bone[p].add(b); } else rig.add(b); bone[n] = b; bones.push(b); }
  const inv = sk.order.map(n => new THREE.Matrix4().makeTranslation(-bind[n].x, -bind[n].y, -bind[n].z)), skeleton = new THREE.Skeleton(bones, inv);
  // materials (own copies, so that the flash and tint are per giant)
  const mats = [], mat = o => { const m = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.88, ...o }); m.emissive.set(0xff6a3c); m.emissiveIntensity = 0; mats.push(m); return m; };
  const tint = parts.base.clone().offsetHSL((R() - 0.5) * 0.025, (R() - 0.5) * 0.08, (R() - 0.5) * 0.05);
  const skinMat = mat({ color: tint, roughness: 0.8 }), gearMat = mat({ side: THREE.DoubleSide, roughness: 0.95 }), woodMat = mat({});
  const metalMat = parts.metal || weapon.metal ? mat({ side: THREE.DoubleSide, metalness: 0.55, roughness: 0.38 }) : null, big = new THREE.Sphere(V(0, 3, 1), 9);
  const skinned = (g, m) => { if (!g) return; const o = new THREE.SkinnedMesh(g, m); o.castShadow = o.receiveShadow = true; o.bind(skeleton, new THREE.Matrix4()); o.boundingSphere = big.clone(); rig.add(o); return o; };
  skinned(parts.body, skinMat); skinned(parts.gear, gearMat); skinned(parts.metal, metalMat);
  if (parts.net) skinned(parts.net, mat({ map: netTexture(), alphaTest: 0.35, side: THREE.DoubleSide }));
  const eyeMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, emissive: 0xffffff, emissiveIntensity: 0 }); mats.push(eyeMat);
  eyeMat.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vColor.rgb * 0.45;'); };
  bone.head.add(new THREE.Mesh(parts.eyes, eyeMat));
  const mesh2 = (g, m, par) => { const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; par.add(o); return o; };
  const WH = weapon.hand, OH = WH === 'R' ? 'L' : 'R', wpn = new THREE.Group(); bone['hand' + WH].add(wpn);
  mesh2(weapon.wood, woodMat, wpn); if (weapon.metal) mesh2(weapon.metal, metalMat, wpn);
  // bind directions of the limbs
  const D = {}, SGN = { R: -1, L: 1 }, bq = (d, s) => basis(new THREE.Quaternion(), d, s).invert();
  for (const [s, x] of SIDES) {
    const d = V(0.72 * x, -0.694, 0).normalize(), n = V(-0.694 * x, -0.72, 0).normalize(), g = V(0, 0, 1).addScaledVector(d, 0.4).normalize(); // grip slants across the palm
    const th = bind['shin' + s].clone().sub(bind['thigh' + s]), sh = bind['foot' + s].clone().sub(bind['shin' + s]);
    D[s] = { d, n, g, arm: bq(d, V(0, 0, -1)), free: bq(d, n), grip: bq(g, d), La: bind['arm' + s].distanceTo(bind['fore' + s]), Lf: bind['fore' + s].distanceTo(bind['hand' + s]),
      thigh: bq(th, V(0, 0, 1)), shin: bq(sh, V(0, 0, 1)), Lt: th.length(), Ls: sh.length(), palm: bind['palm' + s].clone().sub(bind['hand' + s]), curl: d.clone().cross(n).normalize(), thumb: V(0, 0, 1).cross(n).add(d.clone().multiplyScalar(-0.5)).normalize() };
  }
  wpn.position.copy(D[WH].palm); wpn.quaternion.setFromUnitVectors(Y, D[WH].g);
  const TH = kind === 'king' ? 'L' : 'R', boulder = new THREE.Mesh(boulderGeometry(), kind === 'brute' ? gearMat : woodMat); boulder.castShadow = true; boulder.visible = false; bone['hand' + TH].add(boulder);

  // ---- pose compilation
  const Q = {}, W = {}; for (const n of sk.order) { Q[n] = new THREE.Quaternion(); W[n] = V(); } // model-space rotation and position
  const S0 = { R: V(), L: V() }, off = {}; for (const n of sk.order) if (sk.parent[n]) off[n] = bind[n].clone().sub(bind[sk.parent[n]]);
  const place = n => W[n].copy(off[n]).applyQuaternion(Q[sk.parent[n]]).add(W[sk.parent[n]]);
  function torso(p) {
    W.hips.set(p[0], p[1], p[2]).add(bind.hips); qe(Q.hips, p, HR); qe(Q.chest, p, CR); Q.spine.copy(Q.hips).slerp(Q.chest, 0.5); place('spine'); place('chest');
    for (const s of ['R', 'L']) S0[s].copy(bind['arm' + s]).sub(bind.chest).applyQuaternion(Q.chest).add(W.chest);
  }
  function compile(o, rest, restQ) {
    const p = new Float32Array(SIZE), f = { ...STANCE, ...CARRY[kind], ...o };
    p.set(f.hip, HIP); p.set(f.hr, HR); p.set(f.cr, CR); p.set(f.hd, HD); torso(p);
    const turn = rest && _q2.copy(Q.chest).multiply(_q.copy(restQ).invert()).clone(), v = V();
    for (const s of ['R', 'L']) {
      const a = ARM[s], follow = rest && !(s in o); // hands not mentioned move with the chest
      if (follow) { p.set(rest.subarray(a, a + 14), a); for (const k of [0, 4]) { v.fromArray(rest, a + k).applyQuaternion(turn).toArray(p, a + k); } }
      else { v.fromArray(f[s]).sub(S0[s]); p[a + 3] = v.length(); v.normalize().toArray(p, a); v.fromArray(f[s + 'p']).normalize().toArray(p, a + 4); p.set(f[s + 'F'], a + 7); p.set(f[s + 'N'], a + 10); p[a + 13] = f['c' + s]; }
      const b = FOOT[s], q = f['f' + s]; p[b] = q[0]; p[b + 1] = q[4]; p[b + 2] = q[1]; p[b + 3] = q[2]; p[b + 4] = q[3]; v.fromArray(f['k' + s]).normalize().toArray(p, b + 5);
    }
    v.fromArray(f.w).normalize(); if (rest && !('w' in o)) v.fromArray(rest, WD).applyQuaternion(turn); v.toArray(p, WD); p[G2] = f.g2; p[JAW] = f.jaw; p[LOOK] = f.look; return p;
  }
  const REST = compile({}), restQ = Q.chest.clone(), TRK = {}, raw = tracks(kind);
  for (const k in raw) TRK[k] = raw[k].map(([t, o, e]) => ({ t, p: o === 'rest' ? REST : compile(o, REST, restQ), e: EASE[e || 'io'] }));
  const mixP = (out, a, b, t) => { for (let i = 0; i < SIZE; i++) out[i] = a[i] + (b[i] - a[i]) * t; for (const o of NORM) { const l = Math.hypot(out[o], out[o + 1], out[o + 2]) || 1; out[o] /= l; out[o + 1] /= l; out[o + 2] /= l; } return out; };
  function sample(trk, t, out) { let i = 1; while (i < trk.length - 1 && t > trk[i].t) i++; const a = trk[i - 1], b = trk[i]; return mixP(out, a.p, b.p, b.e(clamp((t - a.t) / (b.t - a.t), 0, 1))); }

  // ---- scale so that the crown of the head stands at the kind's height
  let scale = 1; const headTop = 1.0 * B.head; torso(REST); { qe(Q.head, REST, HD); Q.neck.copy(Q.chest).slerp(Q.head, 0.5); place('neck'); place('head'); scale = K.height / (W.head.y + headTop + (kind === 'king' ? 0 : 0.03)); }
  rig.scale.setScalar(scale); boulder.scale.setScalar(1 / scale); const palmUp = D[TH].palm.clone().addScaledVector(D[TH].n, 0.9 / scale).addScaledVector(D[TH].d, 0.05); boulder.position.copy(palmUp);

  // ---- runtime state
  const out = new Float32Array(SIZE), target = new Float32Array(SIZE), snap = new Float32Array(SIZE); out.set(REST);
  const st = { action: null, t: 0, blend: 1, dur: 0.2, phase: R(), run: 0, move: 0, lx: 0, ly: 0, first: true, seedT: R() * 20, dieKey: 'die', turn: 0, sp: 0 };
  const feet = { R: { x: REST[40], z: REST[42], yaw: REST[43], sw: -1, fx: 0, fz: 0, fy: 0, lift: 0, pitch: 0 }, L: { x: REST[48], z: REST[50], yaw: REST[51], sw: -1, fx: 0, fz: 0, fy: 0, lift: 0, pitch: 0 } };
  const sway = { beard: V(0, -1, 0.1), mane: V(0, -1, -0.2), c0: V(0, -1, 0), c1: V(0, -1, 0), c2: V(0, -1, 0), c3: V(0, -1, 0) };
  const api = { stepCount: 0, lastStep: V() };

  function locomotion(s, dt) {
    const u = s.speed / scale, turn = s.turn || 0, tk = Math.sqrt(scale); // bigger giants step more slowly
    st.run = damp(st.run, sstep(2.7, 4.3, u), 6, dt); st.move = damp(st.move, clamp(u / 1.2, 0, 1), 6, dt); st.sp = damp(st.sp, u, 8, dt); st.turn = damp(st.turn, clamp(turn, -2, 2), 6, dt);
    const duty = lerp(0.62, 0.5, st.run), period = lerp(lerp(1.35, 1.18, st.move), 0.86, st.run) * tk; let active = u > 0.06 || Math.abs(turn) > 0.06;
    for (const f of ['R', 'L']) { const b = FOOT[f], o = feet[f]; if (o.sw >= 0 || Math.hypot(o.x - REST[b], o.z - REST[b + 2]) > 0.07 || Math.abs(wrapAngle(o.yaw - REST[b + 3])) > 0.1) active = true; }
    const p0 = st.phase; if (active) st.phase = (st.phase + dt / period) % 1;
    const ct = Math.cos(-turn * dt), sn = Math.sin(-turn * dt), arc = duty * period * 0.5;
    for (const f of ['R', 'L']) {
      const o = feet[f], b = FOOT[f], ph = (st.phase + (f === 'L' ? 0.5 : 0)) % 1, was = (p0 + (f === 'L' ? 0.5 : 0)) % 1;
      if (o.sw < 0) { // planted: the ground moves under the giant
        const nx = o.x * ct + (o.z - u * dt) * sn, nz = -o.x * sn + (o.z - u * dt) * ct; o.x = nx; o.z = nz; o.yaw -= turn * dt; o.lift = damp(o.lift, 0, 14, dt);
        o.pitch = u > 0.3 ? sstep(0.62, 1, ph / duty) * lerp(0.42, 0.6, st.run) * st.move : damp(o.pitch, 0, 12, dt); if (u > 0.3 && ph < 0.09) o.pitch = -0.22 * (1 - ph / 0.09) * st.move;
        if (active && was < duty && ph >= duty) { o.sw = 0; o.fx = o.x; o.fz = o.z; o.fy = o.yaw; o.fp = o.pitch; }
      } else {
        const k = clamp((ph - duty) / (1 - duty), 0, 1), done = ph < duty; o.sw = k;
        const ty = turn * arc, tx0 = REST[b], tz0 = REST[b + 2] + u * arc, tx = tx0 * Math.cos(ty) + tz0 * Math.sin(ty), tz = -tx0 * Math.sin(ty) + tz0 * Math.cos(ty), e = done ? 1 : smooth(k) * 0.65 + k * 0.35;
        o.x = lerp(o.fx, tx, e); o.z = lerp(o.fz, tz, e); o.yaw = o.fy + wrapAngle(REST[b + 3] + ty - o.fy) * e;
        o.lift = done ? 0 : Math.sin(PI * Math.pow(k, 0.85)) * lerp(0.26, 0.52, Math.max(st.move * 0.5, st.run)); o.pitch = done ? 0 : lerp((o.fp || 0) * (1 + 0.6 * Math.sin(PI * Math.min(1, k * 2)) * (k < 0.5 ? 1 : 0)), -0.22 * st.move, sstep(0.25, 1, k));
        if (done) { o.sw = -1; api.stepCount++; api.lastStep.set(o.x, 0, o.z).multiplyScalar(scale).applyMatrix4(root.matrixWorld); }
      }
    }
    const p = target, m = st.move, r = st.run, ph = st.phase * PI * 2, mid = duty * PI, c = Math.cos(ph - mid), c2 = Math.cos(2 * (ph - mid)), sw = Math.cos(ph - 0.12), t = s.elapsed + st.seedT, br = Math.sin(t * 1.55), shift = Math.sin(t * 0.43) * (0.7 + 0.3 * Math.sin(t * 0.17)), idle = 1 - m, stepping = Math.max(m, active ? 0.55 : 0);
    p.set(REST); // c: +1 while the right foot carries the weight
    p[0] += -0.2 * c * stepping * (1 - 0.35 * r) + 0.2 * shift * idle; p[1] += m * (-0.1 + 0.075 * c2) - r * 0.2 + r * 0.06 * c2 + 0.012 * br * idle - 0.05 * Math.abs(shift) * idle; p[2] += 0.1 * m + 0.1 * r;
    p[HR] += 0.05 * m + 0.14 * r; p[HR + 1] += 0.2 * sw * m; p[HR + 2] += -0.07 * c * stepping + 0.06 * shift * idle;
    p[CR] += 0.07 * m + 0.2 * r - 0.028 * br * (1 - r * 0.5) + 0.025 * c2 * m; p[CR + 1] += -0.2 * sw * m + clamp(st.turn * 0.18, -0.3, 0.3) + 0.05 * shift * idle; p[CR + 2] += 0.075 * c * stepping - 0.05 * shift * idle;
    p[HD] += -0.02 * br + 0.05 * r - 0.03 * c2 * m; p[HD + 2] += 0.03 * c * m + 0.03 * shift * idle; p[JAW] += 0.05 * (br > 0 ? br : 0) + 0.22 * r;
    for (const h of ['R', 'L']) { // arm swing, opposite to the leg on the same side
      const a = ARM[h], sg = h === 'R' ? -1 : 1, amp = (h === WH ? 0.13 : 0.42 + 0.22 * r) * m, ang = -sg * -1 * sw * amp - (h === WH ? 0 : 0.12 * r); _d.fromArray(p, a).applyAxisAngle(X, -ang).toArray(p, a);
      p[a + 3] *= 1 - (h === WH ? 0 : 0.1 * r) + 0.006 * br; if (h === WH && kind === 'hurler') p[a + 3] *= 1 - 0.09 * m; if (h !== WH) p[a + 13] += 0.35 * r + 0.06 * br * idle;
      const o = feet[h], b = FOOT[h]; p[b] = o.x; p[b + 1] = o.lift; p[b + 2] = o.z; p[b + 3] = o.yaw; p[b + 4] = o.pitch;
    }
    if (!active && m < 0.02) st.phase = p0;
  }

  // two-bone chain: writes orientations of upper and lower and returns the end point in W[end]
  function chain(up, lo, end, tgt, pole, l1, l2, i1, i2) {
    const S = W[up]; _d.copy(tgt).sub(S); let d = _d.length(); const D0 = clamp(d, Math.abs(l1 - l2) + 0.05, (l1 + l2) * 0.9985); _d.divideScalar(d || 1);
    const x = (l1 * l1 - l2 * l2 + D0 * D0) / (2 * D0), hh = Math.sqrt(Math.max(0, l1 * l1 - x * x)); _n.copy(pole).addScaledVector(_d, -pole.dot(_d)); if (_n.lengthSq() < 1e-5) _n.set(0, 0, 1); _n.normalize();
    const E = W[lo].copy(S).addScaledVector(_d, x).addScaledVector(_n, hh), T1 = W[end].copy(S).addScaledVector(_d, D0);
    const a = tA.copy(E).sub(S), b = tB.copy(T1).sub(E), nn = tC.copy(_n); basis(Q[up], a, nn).multiply(i1); basis(Q[lo], b, nn).multiply(i2);
  }
  const tA = V(), tB = V(), tC = V(), tD = V(), tE = V(), tF = V(), wd = V(), pole = V(), tgt = V();
  function handQ(s, p, gripW, w) { // hand orientation from the forearm, the weapon and the authored hints
    const a = ARM[s], x = D[s]; tD.copy(W['hand' + s]).sub(W['fore' + s]).normalize(); tE.copy(tD);
    tF.set(p[a + 7], p[a + 8], p[a + 9]); if (tF.lengthSq() > 0.01) tE.addScaledVector(tF, 3).normalize();
    tF.set(p[a + 10], p[a + 11], p[a + 12]); basis(Q['hand' + s], tE, tF).multiply(x.free);
    if (gripW > 0) { basis(_q2, w, tD).multiply(x.grip); Q['hand' + s].slerp(_q2, gripW); }
    tF.set(0, 0, -1).applyQuaternion(Q['hand' + s]); basis(_q2, tD, tF).multiply(x.arm); Q['wrist' + s].copy(Q['fore' + s]).slerp(_q2, 0.65);
  }
  function solve(p, dt, s) {
    torso(p);
    // keep the feet on the ground: lower the pelvis if a leg cannot reach
    if (p[HR] < 1.4) for (let it = 0; it < 2; it++) for (const f of ['R', 'L']) { ankle(f, p, tgt); place('thigh' + f); const mx = (D[f].Lt + D[f].Ls) * 0.992, dx = tgt.x - W['thigh' + f].x, dz = tgt.z - W['thigh' + f].z, h2 = mx * mx - dx * dx - dz * dz, dy = W['thigh' + f].y - tgt.y; if (dy > 0 && h2 > 0 && dy * dy > h2) { p[1] -= dy - Math.sqrt(h2); torso(p); } }
    qe(Q.head, p, HD); const lk = p[LOOK]; _q.setFromAxisAngle(Y, st.lx * lk); Q.head.premultiply(_q); _q.setFromAxisAngle(X, -st.ly * lk * 0.8); Q.head.multiply(_q);
    Q.neck.copy(Q.chest).slerp(Q.head, 0.5); place('neck'); place('head');
    _q.setFromAxisAngle(X, 0.05 + p[JAW] * 0.52); Q.jaw.copy(Q.head).multiply(_q); place('jaw'); place('beard'); place('mane');
    for (const f of ['R', 'L']) {
      ankle(f, p, tgt); place('thigh' + f); pole.fromArray(p, FOOT[f] + 5); chain('thigh' + f, 'shin' + f, 'foot' + f, tgt, pole, D[f].Lt, D[f].Ls, D[f].thigh, D[f].shin);
      const b = FOOT[f], pt = p[b + 4]; Q['foot' + f].setFromEuler(_e.set(pt, p[b + 3], 0, 'YXZ')); _q.setFromAxisAngle(X, pt > 0 ? -Math.min(pt, 1.05) * sstep(2.3, 1.5, pt) : 0); Q['toe' + f].copy(Q['foot' + f]).multiply(_q); place('toe' + f);
    }
    wd.fromArray(p, WD);
    for (const h of [WH, OH]) {
      const a = ARM[h], x = SGN[h]; tA.fromArray(p, a); tgt.copy(S0[h]).addScaledVector(tA, p[a + 3]); pole.fromArray(p, a + 4);
      if (h === OH && p[G2] > 0.001) { // second hand takes the butt of the club
        tB.copy(D[WH].palm).applyQuaternion(Q['hand' + WH]).add(W['hand' + WH]).addScaledVector(wd, -0.48); tC.copy(tB).sub(S0[h]).normalize(); basis(_q2, wd, tC).multiply(D[h].grip); tC.copy(D[h].palm).applyQuaternion(_q2); tB.sub(tC); tgt.lerp(tB, p[G2]); tA.copy(tgt).sub(S0[h]).normalize();
      }
      tC.copy(tA).applyQuaternion(_q.copy(Q.chest).invert()); // shoulder blade follows the arm
      const raise = clamp(0.12 + 0.5 * tC.y, -0.06, 0.55), fwd = clamp(tC.z * 0.4 - 0.08, -0.3, 0.38); _q.setFromEuler(_e.set(0, -x * fwd, x * raise, 'YXZ')); Q['clav' + h].copy(Q.chest).multiply(_q); place('clav' + h); place('arm' + h);
      chain('arm' + h, 'fore' + h, 'hand' + h, tgt, pole, D[h].La, D[h].Lf, D[h].arm, D[h].arm);
      handQ(h, p, h === WH ? 1 : p[G2], wd);
      if (h === WH) for (let i = 0; i < 2; i++) { // neither end of the weapon goes under the ground
        const gy = tC.copy(D[h].palm).applyQuaternion(Q['hand' + h]).y + W['hand' + h].y, flat = Math.sqrt(Math.max(0, 1 - wd.y * wd.y)), lo = (weapon.r * flat - gy) / weapon.tip, hi = (gy - 0.12 * flat) / weapon.butt; let y1 = wd.y;
        if (y1 > hi) y1 = hi; if (y1 < lo) y1 = lo; y1 = clamp(y1, -1, 1); if (Math.abs(y1 - wd.y) < 1e-3) break;
        const k = Math.sqrt((1 - y1 * y1) / Math.max(1e-6, flat * flat)); wd.set(wd.x * k, y1, wd.z * k); if (wd.lengthSq() < 0.5) wd.set(0, y1, Math.sqrt(1 - y1 * y1)); handQ(h, p, 1, wd);
      }
      const cu = clamp(h === WH ? p[a + 13] : lerp(p[a + 13], 1, p[G2]), 0, 1), ax = D[h].curl;
      for (let i = 0; i < 4; i++) { bone[`f${i}a${h}`].quaternion.setFromAxisAngle(ax, 0.08 + cu * (1.25 - i * 0.03)); bone[`f${i}b${h}`].quaternion.setFromAxisAngle(ax, 0.12 + cu * 1.5); }
      bone['t0' + h].quaternion.setFromAxisAngle(D[h].thumb, -cu * 0.55); bone['t1' + h].quaternion.setFromAxisAngle(ax, cu * 0.8);
    }
    // hanging things: want to point down, trail when moving, and never enter the body
    const wind = Math.sin(s.elapsed * 1.3 + st.seedT), hang = (v, body, bx, by, bz, axis, sgn, k, back, min) => {
      _d.set(0.05 * wind + st.turn * -0.12, -1, back - 0.1 * st.sp * (sgn < 0 ? 1 : 0.4)).normalize(); _n.set(bx, by, bz).applyQuaternion(Q[body]); if (body === 'hips' && W.hips.y < 1.3) min = -0.22; else if (body === 'hips') { min += 0.22 * Math.max(0, _n.y); _n.y *= 0.08; _n.normalize(); } // _n: outward from the body
      _c.set(0, -0.35, 0).applyQuaternion(Q[body]); _d.add(_c); const e = _d.dot(_n); if (e < min) _d.addScaledVector(_n, min - e); v.lerp(_d.normalize(), 1 - Math.exp(-k * dt)).normalize(); return v;
    };
    const aim = (n, v, x0) => { basis(_q, v, x0); Q[n].copy(_q).multiply(DOWN); };
    aim('beard', hang(sway.beard, 'chest', 0, 0, 1, 0, 1, 9, 0.12, 0.12), tA.set(0, 0, 1).applyQuaternion(Q.head)); aim('mane', hang(sway.mane, 'chest', 0, 0, -1, 0, -1, 8, -0.1, 0.05), tA.set(0, 0, 1).applyQuaternion(Q.head));
    if (kind === 'king') { let i = 0; for (const c of ['c0', 'c1', 'c2', 'c3']) { const n = 'cloak' + i; place(n); const low = i > 1; aim(n, hang(sway[c], low ? 'hips' : 'chest', 0, 0, -1, 0, -1, 9 - i * 1.6, -0.03 * i, low ? 0.16 : 0.1), tA.set(0, 0, 1).applyQuaternion(Q.chest)); if (W[n].y < 0.6) { sway[c].y = Math.max(sway[c].y, (0.12 - W[n].y) / 1.05); sway[c].normalize(); aim(n, sway[c], tA); } i++; } }
    // model space -> local rotations
    for (const n of sk.order) { if (/^[ft]\d/.test(n)) continue; const pr = sk.parent[n]; if (pr) bone[n].quaternion.copy(_q.copy(Q[pr]).invert()).multiply(Q[n]); else { bone[n].quaternion.copy(Q[n]); bone[n].position.copy(W[n]); } }
  }
  const DOWN = bq(V(0, -1, 0), V(0, 0, 1));
  function ankle(f, p, o) { // the foot rolls over its ball (pitch > 0) or its heel (pitch < 0)
    const b = FOOT[f], pt = p[b + 4], yw = p[b + 3], py = pt > 0 ? -0.24 : -0.3, pz = pt > 0 ? 0.62 : -0.25; tE.set(0, -py, -pz).applyAxisAngle(X, pt); tE.y += py; tE.z += pz; tE.applyAxisAngle(Y, yw); return o.set(p[b], 0.32 + p[b + 1], p[b + 2]).add(tE);
  }

  // ---- hit spheres: [part, bone, offset from the bone in bind pose, radius] in units
  const seg = (a, b, t) => bind[b].clone().sub(bind[a]).multiplyScalar(t), T = B.t, HS = [['head', 'head', V(0, 0.42 * B.head, 0.1), 0.62 * B.head], ['torso', 'hips', V(0, 0.1, 0.05), 0.92 * T], ['torso', 'spine', V(0, 0.3, 0.12 * (1 + B.b)), 0.95 * T], ['torso', 'chest', V(0, 0.55, 0), 1.12 * T]];
  for (const [s, x] of SIDES) HS.push(['leg' + s, 'thigh' + s, seg('thigh' + s, 'shin' + s, 0.3), 0.62 * B.l], ['leg' + s, 'thigh' + s, seg('thigh' + s, 'shin' + s, 0.85), 0.5 * B.l], ['leg' + s, 'shin' + s, seg('shin' + s, 'foot' + s, 0.5), 0.5 * B.l], ['leg' + s, 'foot' + s, V(0, -0.02, 0.42), 0.64], ['arm' + s, 'arm' + s, seg('arm' + s, 'fore' + s, 0.18), 0.56 * B.a], ['arm' + s, 'arm' + s, seg('arm' + s, 'fore' + s, 0.75), 0.46 * B.a], ['arm' + s, 'fore' + s, seg('fore' + s, 'hand' + s, 0.35), 0.44 * B.a], ['arm' + s, 'hand' + s, D[s].d.clone().multiplyScalar(0.2), 0.48]);
  const hitSpheres = HS.map(h => ({ part: h[0], center: V(), r: h[3] * scale }));

  function animate(s, dt) {
    const act = s.action && TRK[s.action] ? s.action : null, t = clamp(s.t || 0, 0, 1);
    if (act !== st.action || (act && act !== 'downed' && t < st.t - 0.2)) {
      if (act === 'die') st.dieKey = ['fall', 'downed', 'rise', 'dieDown'].includes(st.action) ? 'dieDown' : 'die';
      const joined = (st.action === 'fall' && act === 'downed') || (st.action === 'downed' && act === 'rise');
      if (st.action && !act) for (const f of ['R', 'L']) { const b = FOOT[f], o = feet[f]; o.x = out[b]; o.z = out[b + 2]; o.yaw = out[b + 3]; o.lift = out[b + 1]; o.pitch = out[b + 4]; o.sw = -1; }
      snap.set(out); st.blend = st.first ? 1 : 0; st.dur = act === 'flinch' ? 0.08 : act === 'fall' || act === 'die' ? 0.14 : joined ? 0.12 : act ? 0.26 : 0.3; st.action = act; st.tail = !act;
    }
    st.t = t; st.first = false; st.blend = Math.min(1, st.blend + dt / st.dur);
    st.lx = damp(st.lx, clamp(s.lookX || 0, -1.15, 1.15), 6, dt); st.ly = damp(st.ly, clamp(s.lookY || 0, -0.85, 0.5), 6, dt);
    if (act) {
      if (act === 'downed') { const c = (s.elapsed * 0.62) % 1, k = st.pant = damp(st.pant || 0, 1, 3, dt); sample(TRK.downed, c, target); mixP(target, TRK.downed[0].p, target, k); }
      else { st.pant = 0; sample(TRK[act === 'die' ? st.dieKey : act], t, target); }
      if (act === 'roar') { const k = sstep(0.36, 0.42, t) * sstep(0.85, 0.7, t); target[HD + 1] += 0.035 * k * Math.sin(s.elapsed * 41); target[HD + 2] += 0.03 * k * Math.sin(s.elapsed * 53); target[CR] += 0.012 * k * Math.sin(s.elapsed * 47); target[JAW] += 0.05 * k * Math.sin(s.elapsed * 37); }
      st.run = damp(st.run, 0, 6, dt); st.move = damp(st.move, 0, 6, dt); st.sp = damp(st.sp, s.speed / scale, 8, dt); st.turn = damp(st.turn, 0, 6, dt);
    } else locomotion(s, dt);
    if (st.blend < 1) {
      const k = smooth(st.blend); mixP(out, snap, target, k);
      for (const f of ['R', 'L']) { const b = FOOT[f]; if (!act) for (let i = 0; i < 5; i++) { if (i !== 1 && i !== 4) out[b + i] = target[b + i]; } else out[b + 1] += Math.sin(PI * k) * Math.min(0.35, 0.5 * Math.hypot(target[b] - snap[b], target[b + 2] - snap[b + 2])); }
    } else out.set(target);
    const hurt = 1 - (s.hpFrac ?? 1); if (!act && hurt > 0.5) { out[CR] += (hurt - 0.5) * 0.3; out[HD] += (hurt - 0.5) * 0.12; out[JAW] += (hurt - 0.5) * 0.4; } // badly hurt: sags
    solve(out, dt, s);
  }
  function updateHitSpheres() { root.updateWorldMatrix(true, true); for (let i = 0; i < HS.length; i++) hitSpheres[i].center.copy(HS[i][2]).applyMatrix4(bone[HS[i][1]].matrixWorld); }
  const flashable = mats.filter(m => m !== eyeMat);
  animate({ speed: 0, turn: 0, action: null, t: 0, lookX: 0, lookY: 0, hpFrac: 1, elapsed: 0 }, 0.016); updateHitSpheres();
  return Object.assign(api, {
    root, kind, scale, bones: bone, animate, hitSpheres, updateHitSpheres,
    /** Centre of the held boulder (or the open palm for the brute), in world space. */
    getHand(o) { const b = bone['hand' + TH]; b.updateWorldMatrix(true, false); return o.copy(kind === 'brute' ? D[TH].palm : palmUp).applyMatrix4(b.matrixWorld); },
    /** Middle of the striking end of the weapon, in world space. */
    getStrike(o) { wpn.updateWorldMatrix(true, false); return o.set(0, weapon.tip - weapon.r, 0).applyMatrix4(wpn.matrixWorld); },
    getFoot(side, o) { const b = bone['toe' + side]; b.updateWorldMatrix(true, false); return o.setFromMatrixPosition(b.matrixWorld); },
    setBoulderInHand(v) { boulder.visible = !!v; },
    setFlash(v) { for (const m of flashable) m.emissiveIntensity = v * 0.75; },
    dispose() { root.removeFromParent(); for (const m of mats) m.dispose(); skeleton.dispose(); },
  });
}
