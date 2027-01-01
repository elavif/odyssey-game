// Geometry of the warriors: one skinned mesh per look, vertex colours, alpha of the colour: 0 cloth, 1 metal, 1/2 flame.
// Body space: +z forward, +x = his left. Weapons and shield are modelled in their own bone's frame (bone bound at the origin).
import * as THREE from 'three';
import { clamp, lerp, smooth } from '../core/physics.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const { PI, sin, cos, abs, max, min, hypot } = Math;

export const B = { hips: 0, spine: 1, chest: 2, neck: 3, head: 4, armL: 5, foreL: 6, handL: 7, armR: 8, foreR: 9, handR: 10, thighL: 11, shinL: 12, footL: 13, thighR: 14, shinR: 15, footR: 16, wpn: 17, scab: 18, left: 19, ck: 20, bowU: 20, bowD: 21, str: 22, arrow: 23 };
export const DIM = { UA: 0.3, FA: 0.265, HA: 0.085, TH: 0.45, SN: 0.43, ANK: 0.075, SX: 0.21, SY: 0.17, SPEAR: 1.15, BRACE: 0.17, PULL: 0.5, ARROW: 0.74, CK: 0.34, CKN: 3 };
const SX = DIM.SX, CKY = 1.46, CKZ = -.135;
export const BIND = [
  [0, .98, 0], [0, 1.12, 0], [0, 1.28, 0], [0, 1.5, 0], [0, 1.6, .01],
  [SX, 1.45, 0], [SX, 1.15, 0], [SX, .885, 0], [-SX, 1.45, 0], [-SX, 1.15, 0], [-SX, .885, 0],
  [.1, .955, 0], [.1, .505, 0], [.1, .075, 0], [-.1, .955, 0], [-.1, .505, 0], [-.1, .075, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0],
];
export const BIND_CLOAK = [0, 1, 2].map(i => [0, CKY - i * DIM.CK, CKZ]);

const colCache = new Map();
const C3 = h => { let c = colCache.get(h); if (!c) { c = new THREE.Color(h & 0xffffff); c.a = h >= 0x2000000 ? .5 : h > 0xffffff ? 1 : 0; colCache.set(h, c); } return c; };
const M = h => (h & 0xffffff) + 0x1000000, GLOW = h => (h & 0xffffff) + 0x2000000; // metal; flame
let seedN = 7; const rnd = () => { seedN = (seedN * 16807) % 2147483647; return seedN / 2147483647; };

class Geo {
  /** lod 0: full; 1: about a third, for the crowd of the army; 2: a tenth, for the crowd far away */
  constructor(lod = 0) { this.lod = lod; this.p = []; this.c = []; this.si = []; this.sw = []; }
  tri(a, b, c, col, w) {
    const k = C3(col), j = .94 + rnd() * .12;
    for (const q of [a, b, c]) {
      this.p.push(q.x, q.y, q.z); this.c.push(min(1, k.r * j), min(1, k.g * j), min(1, k.b * j), k.a);
      const l = typeof w === 'number' ? [[w, 1]] : w(q); let s = 0; for (const e of l) s += e[1];
      for (let i = 0; i < 4; i++) { this.si.push(l[i] ? l[i][0] : 0); this.sw.push(l[i] ? l[i][1] / s : 0); }
    }
  }
  loft(rings, seg, col, w, { f, capA = true, capB = true, open = 0, phase = 0, inside = false } = {}) {
    if (this.lod) { // fewer sides, fewer rings; the colours stay where they were
      const s0 = seg, n = rings.length, far = this.lod > 1, step = far ? 3 : 2, base = typeof col === 'function' ? col : null; seg = seg <= 4 ? (far ? 3 : seg) : max(far ? 4 : 5, Math.round(seg * (far ? .45 : .6)));
      const keep = rings.map((_, i) => i).filter(i => i === 0 || i === n - 1 || (n > 3 && i % step === 0 && n - 1 - i > step / 2)), g = f; if (base) col = (i, s) => base(keep[i], Math.floor(s * s0 / seg)); if (g) f = (a, r, i) => g(a, r, keep[i]); rings = keep.map(i => rings[i]);
    }
    const R = rings.map((r, i) => {
      const c = V(...r.c), u = V(...r.u), v = V(...r.v), o = [];
      for (let s = 0; s <= seg; s++) { const a = open ? -open + 2 * open * s / seg : (s % seg) / seg * 2 * PI + phase, k = f ? f(a, r, i) : 1; o.push(c.clone().addScaledVector(u, cos(a) * k).addScaledVector(v, sin(a) * k)); }
      return { c, o, n: u.clone().cross(v) };
    });
    const cf = typeof col === 'function' ? col : () => col;
    for (let i = 0; i + 1 < R.length; i++) {
      const A = R[i], D = R[i + 1], d = D.c.clone().sub(A.c), flip = (A.n.clone().add(D.n).dot(d) < 0) !== inside;
      for (let s = 0; s < seg; s++) { const a = A.o[s], b = A.o[s + 1], c = D.o[s + 1], e = D.o[s], k = cf(i, s); if (flip) { this.tri(a, c, b, k, w); this.tri(a, e, c, k, w); } else { this.tri(a, b, c, k, w); this.tri(a, c, e, k, w); } }
    }
    const cap = (r, out, k) => { const fl = r.n.dot(out) < 0; for (let s = 0; s < seg; s++) fl ? this.tri(r.c, r.o[s + 1], r.o[s], k, w) : this.tri(r.c, r.o[s], r.o[s + 1], k, w); };
    if (!open && capA) cap(R[0], R[0].c.clone().sub(R[1].c), cf(0, 0));
    if (!open && capB) { const n = R.length - 1; cap(R[n], R[n].c.clone().sub(R[n - 1].c), cf(n - 1, 0)); }
    return this;
  }
  lathe(list, seg, col, w, o) { return this.loft(list.map(([y, rx, rz = rx, cx = 0, cz = 0]) => ({ c: [cx, y, cz], u: [0, 0, rz], v: [rx, 0, 0], y })), seg, col, w, o); }
  bar(a, b, ra, rb, col, w, n = 4, ref = [1, 0, 0], o) {
    const d = V(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(), v = d.clone().cross(V(...ref)).normalize(), u = v.clone().cross(d), k = n === 4 ? 1.25 : 1;
    const R = (c, r) => ({ c, u: u.clone().multiplyScalar(r[0] * k).toArray(), v: v.clone().multiplyScalar(r[1] * k).toArray() });
    return this.loft([R(a, ra), R(b, rb)], n, col, w, { phase: n === 4 ? PI / 4 : 0, ...o });
  }
  ball(c, r, col, w, seg = 7, rows = 4) { const L = []; for (let i = 0; i <= rows; i++) { const a = -PI / 2 + PI * i / rows; L.push([c[1] + r[1] * sin(a), max(.0005, r[0] * cos(a)), max(.0005, r[2] * cos(a)), c[0], c[2]]); } return this.lathe(L, seg, col, w); }
  /** tube through pts; ru = half width across side (default x), rv = half width in the plane of the curve */
  tube(pts, ru, rv, n, col, w, side = [1, 0, 0], o) {
    const P = pts.map(p => V(...p)), S = V(...side);
    return this.loft(P.map((p, i) => { const t = P[min(P.length - 1, i + 1)].clone().sub(P[max(0, i - 1)]).normalize(), v = t.clone().cross(S).normalize(), u = v.clone().cross(t), a = ru[i] ?? ru, b = rv[i] ?? rv; return { c: p.toArray(), u: u.multiplyScalar(a).toArray(), v: v.multiplyScalar(b).toArray() }; }), n, col, w, o);
  }
  /** flat silhouette (x,y) laid on the shield's dome */
  decal(pts, z, col, w) {
    const P = pts.map(([x, y]) => new THREE.Vector2(x, y)); if (THREE.ShapeUtils.area(P) < 0) P.reverse();
    const put = q => V(q.x, q.y, z(hypot(q.x, q.y)));
    const go = (a, b, c, d) => { const l = [a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)], m = max(...l); if (d > (this.lod ? 0 : 3) || m < .15) return this.tri(put(a), put(b), put(c), col, w); const i = l.indexOf(m), [p, q, r] = i === 0 ? [a, b, c] : i === 1 ? [b, c, a] : [c, a, b], h = p.clone().add(q).multiplyScalar(.5); go(p, h, r, d + 1); go(h, q, r, d + 1); };
    for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(P, [])) go(P[a], P[b], P[c], 0);
  }
  build() {
    const g = new THREE.BufferGeometry(), n = this.p.length / 3, P = this.p, N = new Int8Array(n * 4), a = V(), b = V();
    for (let i = 0; i < n; i += 3) { const k = i * 3; a.set(P[k + 3] - P[k], P[k + 4] - P[k + 1], P[k + 5] - P[k + 2]); b.set(P[k + 6] - P[k], P[k + 7] - P[k + 1], P[k + 8] - P[k + 2]); a.cross(b); if (a.lengthSq() < 1e-16) a.set(0, 1, 0); a.normalize(); for (let j = 0; j < 3; j++) { N[(i + j) * 4] = a.x * 127; N[(i + j) * 4 + 1] = a.y * 127; N[(i + j) * 4 + 2] = a.z * 127; } }
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 4, true));
    g.setAttribute('color', new THREE.BufferAttribute(Uint16Array.from(this.c, v => v * 65535), 4, true));
    g.setAttribute('skinIndex', new THREE.BufferAttribute(Uint8Array.from(this.si), 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(Uint16Array.from(this.sw, v => v * 65535), 4, true));
    return g;
  }
}

// ---------------------------------------------------------------- colours
const GOLD = M(0xe6b248), BRONZE = M(0xcf9450), BRONZE_D = M(0x94602f), IRON = M(0xc9c6bc), LEATHER = 0x6a4027, LEATHER_D = 0x3d261a, WOOD = 0x94673f, LINEN = 0xf0e8d6;
const BLUE = 0x2f78c4, BLUE_D = 0x163a78, BLUE_L = 0x5aa6e6, SAFF = 0xf0a41e, OCHRE = 0xc47a28, RED = 0xb02a1c, RED_D = 0x6c1814;
const SKINS = [0xb67b52, 0xc58c62, 0xa46a44, 0xb98259, 0x94603e], HAIRS = [0x2e1e17, 0x46291a, 0x1f1715, 0x5d3a20, 0x6a625a];
export const VARIANTS = { spearman: 6, swordsman: 6, archer: 4, captain: 3, deiphobus: 1, menelaus: 1 };

export function lookOf(faction, role, v) {
  const gk = faction === 'greek', boss = role === 'deiphobus', men = role === 'menelaus', cap = role === 'captain', bow = role === 'archer';
  const L = { faction, role, v, gk, boss, men, cap, bow, skin: SKINS[(v * 2 + (gk ? 0 : 3)) % 5], hair: HAIRS[(v * 3 + (gk ? 1 : 0)) % 5], beard: [2, 1, 2, 0, 3, 1][v % 6], weapon: role === 'spearman' || cap ? 'spear' : 'sword', shield: bow ? 0 : role === 'swordsman' ? .37 : cap || boss || men ? .44 : .43, cloak: cap || boss || men };
  if (gk) Object.assign(L, { tunic: [BLUE, 0x2a68b2, 0x3b8ad0][v % 3], hem: LINEN, strip: LINEN, stripTip: BLUE, torso: cap || men || v % 3 === 1 ? 'bronze' : bow ? 'tunic' : 'linen', crestA: men ? BLUE_L : BLUE, crestB: cap ? LINEN : men ? BLUE_D : BLUE_D, cloakA: men ? 0xd9a04e : BLUE, cloakB: BLUE_D, cloakE: LINEN, rim: BLUE_D, field: v % 2 ? LINEN : BRONZE, mark: v % 2 ? BLUE : BLUE_D, device: men ? 'whirl' : ['trident', 'dolphin', 'whirl', 'star', 'dolphin', 'trident'][v % 6], accent: BRONZE, sleeve: 0 });
  else Object.assign(L, { tunic: [SAFF, 0xe08f1c, 0xf2b440][v % 3], hem: RED, strip: boss ? RED : v % 2 ? RED_D : RED, stripTip: SAFF, torso: boss ? 'gold' : cap ? 'scale' : bow ? 'tunic' : v % 3 === 1 ? 'bronze' : 'scale', crestA: boss ? 0xd23420 : v % 2 ? RED : SAFF, crestB: boss ? LINEN : v % 2 ? SAFF : RED, cloakA: boss ? 0xb81f18 : RED, cloakB: RED_D, cloakE: boss ? GOLD : SAFF, rim: boss ? GOLD : v % 2 ? OCHRE : SAFF, field: boss ? RED : v % 2 ? 0x9a2418 : SAFF, mark: boss ? GOLD : v % 2 ? SAFF : RED_D, device: boss || cap || v % 2 ? 'sun' : 'horse', accent: boss ? GOLD : BRONZE, sleeve: bow });
  if (men) { L.hair = 0x9a4e22; L.beard = 3; L.skin = SKINS[1]; }
  if (boss) { L.beard = 2; L.hair = HAIRS[2]; }
  return L;
}

// ---------------------------------------------------------------- weights
const wTorso = q => { const y = q.y; if (y < 1.08) return [[0, 1]]; if (y < 1.2) { const t = (y - 1.08) / .12; return [[0, 1 - t], [1, t]]; } if (y < 1.34) { const t = (y - 1.2) / .14; return [[1, 1 - t], [2, t]]; } return [[2, 1]]; };
const wSkirt = k => q => { const d = clamp((.97 - q.y) / .34, 0, 1) * k, l = smooth(q.x / .16 + .5); return [[0, 1 - d], [B.thighL, d * l], [B.thighR, d * (1 - l)]]; };
const wArm = s => { const a = s > 0 ? B.armL : B.armR; return q => { const y = q.y, t = clamp((1.195 - y) / .09, 0, 1), c = clamp((y - 1.43) / .1, 0, .55); return [[a, (1 - t) * (1 - c)], [a + 1, t], [2, c]]; }; };
const wLeg = s => { const a = s > 0 ? B.thighL : B.thighR; return q => { const y = q.y, t = clamp((.555 - y) / .1, 0, 1), h = clamp((y - .87) / .12, 0, .6); return [[a, (1 - t) * (1 - h)], [a + 1, t], [0, h]]; }; };
const bump = (x, c, w) => { x = (x - c) / w; return x * x < 1 ? (1 - x * x) * (1 - x * x) : 0; };

// ---------------------------------------------------------------- body
function torso(g, L) {
  const metal = L.torso === 'bronze' || L.torso === 'gold', base = L.torso === 'gold' ? GOLD : BRONZE, cloth = L.torso === 'tunic';
  const f = (a, r) => { const x = sin(a), y = r.y, k = metal ? 1 : .4; return cos(a) > 0 ? 1 + k * (.1 * bump(abs(x), .5, .42) * bump(y, 1.365, .09) - .05 * bump(x, 0, .16) * bump(y, 1.3, .2) + .04 * bump(abs(x), .28, .24) * bump(y, 1.18, .05)) : 1 - .08 * bump(x, 0, .22) * bump(y, 1.24, .25); };
  const rows = [[.955, .172, .134], [.985, .168, .13], [1.05, .155, .117], [1.12, .154, .115], [1.185, .164, .12], [1.25, .18, .128], [1.31, .194, .135], [1.365, .203, .14], [1.42, .194, .132], [1.465, .155, .108], [1.5, .1, .084]];
  const col = (i, s) => {
    if (cloth) return i < 1 ? L.hem : i > 7 ? L.hem : L.gk ? (i === 5 ? LINEN : L.tunic) : (i % 3 === 1 ? RED : L.tunic);
    if (metal) return i === 0 || i > 8 ? (L.torso === 'gold' ? M(0xfff0b8) : GOLD) : (L.boss && (i + s) % 4 === 0 ? M(0xb5802c) : i === 1 ? BRONZE_D : base);
    if (L.torso === 'linen') return i === 0 || i > 8 ? BLUE : i === 3 ? (s % 2 ? BLUE : BRONZE) : i === 1 ? 0xd9cfb8 : LINEN;
    return i === 0 || i > 8 ? SAFF : (i + s) % 2 ? OCHRE : BRONZE_D; // scales
  };
  g.lathe(rows, 16, col, wTorso, { f });
  if (!cloth && g.lod < 2) for (const s of [-1, 1]) { const c = L.torso === 'linen' ? LINEN : L.boss ? GOLD : BRONZE_D; g.bar([s * .115, 1.495, -.1], [s * .135, 1.52, 0], [.036, .012], [.038, .013], c, 2); g.bar([s * .135, 1.52, 0], [s * .11, 1.42, .137], [.038, .013], [.028, .012], c, 2); if (!g.lod) g.ball([s * .108, 1.415, .148], [.016, .016, .01], GOLD, 2, 5, 3); }
  // sleeveless edges, belt, skirt, strips
  g.lathe([[.945, .18, .142], [.99, .178, .14]], 14, L.boss ? GOLD : LEATHER_D, 0); if (!g.lod) g.ball([0, .968, .144], [.032, .028, .013], GOLD, 0, 6, 3);
  const wave = (a, r) => 1 + .045 * sin(a * 8) * clamp((.95 - r.y) / .3, 0, 1), hemY = L.cap || L.boss ? .56 : .6;
  g.lathe([[.955, .168, .13], [.86, .194, .162], [.74, .216, .19], [.65, .23, .204], [hemY, .237, .212]], 18, i => i === 3 ? L.hem : L.tunic, wSkirt(.86), { f: wave, capA: false, capB: false });
  if (g.lod < 2) g.lathe([[hemY, .234, .209], [.7, .216, .189], [.86, .185, .152]], 12, L.gk ? 0x1d3252 : 0x5a3310, wSkirt(.86), { capA: false, capB: false, inside: true });
  const strips = g.lod ? 9 : 14; if (!cloth && g.lod < 2) for (let i = 0; i < strips; i++) {
    const a = (i + .5) / strips * 2 * PI, x = sin(a), z = cos(a), A = [x * .192, .955, z * .154], E = [x * .232, .74, z * .195], w = wSkirt(.84), mid = V(...E), W = () => w(mid), t = [z, 0, -x];
    g.bar(A, E, [.027, .006], [.03, .006], L.strip, W, 4, t); if (!g.lod) g.bar([E[0], E[1] + .02, E[2]], [E[0], E[1] - .02, E[2]], [.032, .009], [.026, .009], L.boss || L.cap ? GOLD : L.stripTip, W, 4, t);
  }
}
function head(g, L) {
  const H = 4, S = L.skin, sd = C3(S).clone().multiplyScalar(.8).getHex();
  g.lathe([[1.46, .075, .072], [1.52, .06, .062, 0, .004], [1.63, .058, .062, 0, .006]], 8, S, q => { const t = clamp((q.y - 1.5) / .1, 0, 1); return t < .5 ? [[2, 1 - 2 * t], [3, 2 * t]] : [[3, 2 - 2 * t], [4, 2 * t - 1]]; });
  g.lathe([[1.59, .034, .04, 0, .045], [1.61, .054, .066, 0, .03], [1.645, .068, .086, 0, .016], [1.69, .075, .094, 0, .012], [1.735, .078, .098, 0, .01], [1.79, .066, .084, 0, .006]], 10, S, H);
  if (!g.lod) g.loft([{ c: [0, 1.655, .11], u: [.015, 0, 0], v: [0, .004, .014] }, { c: [0, 1.668, .116], u: [.016, 0, 0], v: [0, .006, .02] }, { c: [0, 1.715, .103], u: [.009, 0, 0], v: [0, .003, .01] }], 4, sd, H, { phase: PI / 4 });
  if (!g.lod) for (const s of [-1, 1]) {
    g.bar([s * .012, 1.709, .108], [s * .054, 1.711, .086], [.007, .01], [.006, .008], L.hair, H, 4, [0, 1, 0]);
    g.ball([s * .03, 1.692, .099], [.013, .007, .007], 0xf2ead8, H, 5, 2); g.ball([s * .03, 1.692, .1055], [.006, .0065, .004], 0x2b1c14, H, 4, 2);
  }
  if (!g.lod) g.bar([-.022, 1.632, .106], [.022, 1.632, .106], [.004, .004], [.004, .004], 0x8a4a3a, H, 4, [0, 1, 0]);
  const b = L.beard; // 0 stubble, 1 short, 2 full, 3 long
  if (b) {
    const len = [0, 1.585, 1.55, 1.515][b], w = b === 3 ? 1.15 : 1;
    g.lathe([[len, .012, .01, 0, .08], [lerp(len, 1.62, .4), .038 * w, .03, 0, .074], [lerp(len, 1.62, .75), .053 * w, .044, 0, .06], [1.624, .061, .056, 0, .046]], 8, L.hair, H, { f: (a, r, i) => 1 + (i % 2 ? .1 : -.06) * cos(a * 4) });
    if (!g.lod) for (const s of [-1, 1]) { g.bar([0, 1.645, .116], [s * .042, 1.63, .092], [.009, .009], [.005, .007], L.hair, H, 4, [0, 1, 0]); g.bar([s * .066, 1.7, .04], [s * .05, 1.6, .055], [.012, .024], [.014, .024], L.hair, H, 4); }
  }
  g.lathe([[1.54, .045, .02, 0, -.075], [1.57, .068, .034, 0, -.066], [1.62, .078, .05, 0, -.05], [1.71, .08, .06, 0, -.04]], 8, L.hair, H, { f: (a, r, i) => 1 + (i % 2 ? .07 : -.07) * cos(a * 5) });
  L.bow ? cap(g, L) : helmet(g, L);
}
function cap(g, L) {
  if (L.gk) { // felt cap with a blue band
    g.lathe([[1.712, .1, .122, 0, .004], [1.74, .1, .121, 0, .004], [1.80, .086, .102, 0, .0], [1.85, .056, .066, 0, -.004], [1.885, .012, .014, 0, -.006]], 11, i => i === 0 ? BLUE : i === 2 && L.v % 2 ? BLUE_L : LINEN, 4, { capA: false }); return;
  }
  const c = L.v % 2 ? RED : 0x9a2418; // soft Phrygian cap: tip curls forward, long flaps
  g.tube([[0, 1.708, .004], [0, 1.745, .002], [0, 1.82, -.012], [0, 1.895, -.014], [0, 1.955, .018], [0, 1.972, .072], [0, 1.945, .118], [0, 1.915, .13]], [.103, .106, .098, .078, .06, .047, .036, .012], [.125, .127, .112, .084, .06, .046, .034, .012], 10, i => i === 0 ? SAFF : i === 4 ? SAFF : c, 4, [1, 0, 0], { capA: false });
  for (const s of [-1, 1]) g.bar([s * .092, 1.73, -.0], [s * .098, 1.53, .015], [.012, .05], [.01, .028], c, 4, 4, [1, 0, 0]);
  g.bar([0, 1.73, -.105], [0, 1.5, -.12], [.075, .012], [.06, .01], c, 4);
}
function helmet(g, L) {
  const H = 4, c = L.boss ? GOLD : L.gk ? BRONZE : M(0xb87f42), d = L.boss ? M(0xb5802c) : BRONZE_D, cone = L.gk && !L.cap && !L.men && L.v % 3 === 2;
  g.lathe(cone ? [[1.706, .108, .13], [1.725, .104, .126], [1.79, .088, .106], [1.86, .054, .066], [1.92, .014, .018]].map(r => [...r, 0, .003]) : [[1.706, .107, .129], [1.725, .104, .126], [1.77, .098, .118], [1.812, .08, .097], [1.845, .05, .062], [1.862, .006, .008]].map(r => [...r, 0, .003]), 12, (i, s) => i === 0 ? GOLD : L.boss && (s + i) % 3 === 0 ? d : c, H, { capA: false });
  const back = [[1.72, .105, .122, .003], [1.66, .1, .11, 0], [1.595, .114, .138, -.012]].map(([y, a, b, z]) => ({ c: [0, y, z], u: [0, 0, -b], v: [a, 0, 0] }));
  g.loft(back, 7, c, H, { open: 1.35 }); if (g.lod < 2) g.loft(back, 7, d, H, { open: 1.35, inside: true });
  for (const s of [-1, 1]) g.loft([{ c: [s * .093, 1.715, .045], u: [0, 0, .038], v: [.008, 0, 0] }, { c: [s * .086, 1.66, .057], u: [0, 0, .034], v: [.008, 0, 0] }, { c: [s * .064, 1.59, .078], u: [0, 0, .014], v: [.007, 0, 0] }], 5, c, H);
  if (L.gk && !cone) g.bar([0, 1.735, .128], [0, 1.668, .134], [.009, .006], [.011, .005], c, H); // nose guard
  const two = (i, s) => (i % 3 === 0 ? L.crestB : L.crestA);
  if (L.cap) { // transverse fan from ear to ear
    const P = [], n = 12; for (let i = 0; i <= n; i++) { const a = lerp(-1.75, 1.75, i / n); P.push({ c: [sin(a) * .19, 1.745 + cos(a) * .2, -.005], u: [0, 0, .024], v: [sin(a) * .1, cos(a) * .1, 0] }); }
    g.loft(P, 6, (i, s) => (i % 2 ? L.crestA : L.crestB), H); g.bar([0, 1.84, .06], [0, 1.88, -.06], [.02, .02], [.02, .02], GOLD, H, 5); return;
  }
  if (L.gk) {
    if (cone) { g.tube([[0, 1.9, 0], [0, 1.96, -.03], [0, 1.97, -.1], [0, 1.88, -.17], [0, 1.74, -.2], [0, 1.6, -.2]], [.014, .024, .032, .036, .032, .01], [.014, .026, .036, .038, .03, .01], 6, two, H); return; }
    const P = [], n = 12, big = L.men ? 1.4 : 1.15; // arched crest over the skull ending in a tail
    for (let i = 0; i <= n; i++) { const t = i / n, a = lerp(1.15, -2, min(1, t / .7)), tail = max(0, t - .7) / .3, h = (.045 + .06 * sin(PI * min(1, t * .8 + .12))) * big, q = tail > 0 ? [-.15 - tail * .02, 1.7 - tail * .26] : [sin(a) * (.112 + h * .8), 1.735 + cos(a) * (.126 + h * .8)], r = tail > 0 ? [-1, 0] : [sin(a), cos(a)], hh = tail > 0 ? lerp(.06, .015, tail) : h; P.push({ c: [0, q[1], q[0]], u: [.02 + .01 * sin(PI * t), 0, 0], v: [0, r[1] * hh, r[0] * hh] }); }
    g.loft(P, 6, two, H); return;
  }
  const curl = (x, k, l) => { // Trojan plume: tall, on a stem, curling forward
    const p = [[x * .5, 1.83, -.02], [x * .8, 1.875, -.06], [x, 1.86 + .1 * k, -.1], [x * 1.1, 1.87 + .2 * k, -.075], [x * 1.15, 1.89 + .25 * k, .01], [x * 1.2, 1.87 + .235 * k, .11], [x * 1.2, 1.855 + .15 * k, .185], [x * 1.2, 1.84 + .06 * k, .205]];
    g.tube(p, [.022, .024, .03, .034, .034, .032, .027, .01].map(e => e * l), [.022, .036, .066, .076, .076, .068, .05, .012], 6, (i, s) => i === 0 ? GOLD : i % 2 ? L.crestA : L.crestB, H);
  };
  if (L.boss) { curl(.055, 1.35, 1.1); curl(-.055, 1.35, 1.1); for (const s of [-1, 1]) g.tube([[s * .1, 1.75, .03], [s * .15, 1.8, .04], [s * .16, 1.87, .02]], [.014, .012, .004], [.018, .014, .004], 5, GOLD, H, [0, 0, 1]); }
  else if (L.v % 3 === 2) { curl(.05, .85, .85); curl(-.05, .85, .85); } else curl(0, 1.12, 1.25);
}
function limbs(g, L) {
  const S = L.skin;
  for (const s of [-1, 1]) {
    const X = s * SX, wa = wArm(s), F = s > 0 ? B.foreL : B.foreR, Hn = F + 1, armC = L.sleeve ? (i => i % 2 ? RED : SAFF) : S;
    g.lathe([[1.5, .045, .045, X - s * .022], [1.46, .064, .066, X - s * .004], [1.38, .057, .063, X], [1.28, .051, .06, X, .006], [1.19, .043, .047, X], [1.11, .045, .048, X + s * .004, .003], [1.03, .041, .044, X + s * .002], [.93, .03, .033, X], [.88, .029, .032, X]], 8, armC, wa);
    g.lathe([[1.518, .03, .034, X - s * .03], [1.5, .06, .06, X - s * .02], [1.46, .076, .078, X - s * .003], [1.38, .078, .083, X + s * .003], [1.34, .077, .082, X]], 9, i => i === 3 ? L.hem : L.tunic, wa, { capB: false });
    if (L.cap || L.boss || L.men) g.lathe([[1.53, .02, .02, X - s * .02], [1.512, .07, .075, X - s * .012], [1.46, .092, .095, X + s * .004], [1.42, .096, .1, X + s * .008]], 9, (i, q) => i ? L.accent : GOLD, s > 0 ? B.armL : B.armR, { capB: true });
    if (!L.sleeve) g.lathe([[1.075, .052, .055, X + s * .003], [1.05, .052, .055, X + s * .003], [.92, .037, .04, X], [.9, .038, .041, X]], 8, i => i !== 1 ? L.accent : L.boss || L.men ? GOLD : LEATHER, F);
    // fist closed round a grip that runs along z through (X, .80, 0)
    g.loft([{ c: [X, .892, 0], u: [0, 0, .03], v: [.024, 0, 0] }, { c: [X, .862, 0], u: [0, 0, .038], v: [.027, 0, 0] }, { c: [X + s * .012, .82, 0], u: [0, 0, .045], v: [.023, 0, 0] }, { c: [X + s * .02, .785, 0], u: [0, 0, .045], v: [.018, 0, 0] }], 6, S, Hn);
    if (!g.lod) g.tube([[X + s * .022, .795, 0], [X + s * .014, .768, 0], [X - s * .012, .765, 0], [X - s * .026, .785, 0], [X - s * .02, .808, 0]], [.043, .043, .042, .041, .038], .012, 4, S, Hn, [0, 0, 1], { phase: PI / 4 });
    if (!g.lod) g.bar([X - s * .008, .86, .03], [X - s * .022, .805, .046], [.013, .013], [.01, .01], S, Hn, 4);
    const x = s * .1, wl = wLeg(s), K = s > 0 ? B.shinL : B.shinR, Ft = K + 1;
    g.lathe([[.95, .076, .09, x * .95], [.82, .085, .1, x * 1.04, .004], [.7, .074, .086, x * 1.02, .008], [.58, .058, .066, x, .006], [.505, .055, .06, x, .006], [.44, .053, .058, x, -.004], [.35, .055, .064, x * 1.02, -.014], [.24, .042, .047, x, -.006], [.15, .034, .039, x, 0], [.08, .036, .043, x, .002]], 9, L.sleeve ? (i, q) => ((i + (q >> 1)) % 2 ? RED : SAFF) : S, wl);
    if (!L.bow) { // greaves
      const gr = [[.545, .052, .06, .012], [.5, .063, .07, .012], [.4, .065, .068, .001], [.31, .062, .064, -.002], [.18, .045, .049, .004], [.105, .048, .057, .006]], ring = ([y, a, b, z]) => ({ c: [x * 1.01, y, z], u: [0, 0, b], v: [a, 0, 0], y }), f = (a, r) => 1 + .1 * bump(a, 0, .7);
      g.loft(gr.map(ring), 8, i => i === 0 || i === 4 ? (L.gk ? GOLD : L.boss ? RED : GOLD) : L.accent, K, { open: 2, f }); if (!g.lod) g.lathe([[.4, .064, .08, x, -.01], [.38, .064, .08, x, -.01]], 8, LEATHER_D, K, { capA: false, capB: false });
    } else g.lathe([[.29, .056, .064, x, -.01], [.26, .056, .062, x, -.008], [.1, .042, .05, x]], 8, LEATHER, K);
    const zR = (z, y, rx, ry, dx = 0) => ({ c: [x + s * dx, y, z], u: [rx, 0, 0], v: [0, ry, 0] });
    g.loft([zR(-.066, .045, .022, .024), zR(-.045, .055, .035, .038), zR(.03, .05, .038, .036), zR(.11, .034, .045, .02, .004), zR(.175, .024, .03, .009, -.004)], 7, L.bow ? LEATHER : S, Ft);
    if (g.lod < 2) g.loft([zR(-.08, .009, .024, .009), zR(-.05, .009, .042, .009), zR(.11, .009, .053, .009, .004), zR(.192, .009, .022, .009, -.004)], 6, LEATHER_D, Ft);
    if (!g.lod) for (const [z, y, rx, ry] of [[.09, .037, .049, .027], [.0, .057, .041, .044]]) g.loft([zR(z - .012, y, rx, ry), zR(z + .012, y - .003, rx, ry)], 7, LEATHER, Ft);
  }
}
// ---------------------------------------------------------------- cloak: hangs from the shoulders on three bones
function cloak(g, L) {
  const W = L.men ? 12 : 10, H = L.men ? 11 : 9, len = L.men ? .82 : 1.0, front = [], back = [];
  for (let j = 0; j <= H; j++) for (let i = 0; i <= W; i++) {
    const u = i / W * 2 - 1, v = j / H, a = u * lerp(1.75, 1.15, v), r = lerp(.19, .33, v ** .8), rag = L.men ? .07 * cos(u * 9) * v : 0, wv = (i % 2 ? 1 : -1) * .022 * v;
    const p = V(sin(a) * r * 1.06, CKY + .035 * cos(a) - v * len + rag - (v < .01 ? .02 * abs(u) : 0), CKZ + .115 - cos(a) * lerp(.145, .17, v) - .05 * v + wv - (L.men ? 0 : .02 * v)); front.push(p); const n = V(sin(a), 0, -cos(a) * .9).normalize(); back.push(p.clone().addScaledVector(n, -.012));
  }
  const w = q => { const f = clamp((CKY - q.y) / DIM.CK - .5, -1, 2), up = clamp((q.y - 1.3) / .14, 0, 1), i = clamp(Math.floor(f), 0, 1), t = clamp(f - i, 0, 1); return up >= 1 ? [[2, 1]] : [[2, up], [B.ck + i, (1 - t) * (1 - up)], [B.ck + i + 1, t * (1 - up)]]; };
  const id = (i, j) => j * (W + 1) + i;
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const edge = j === H - 1 || i === 0 || i === W - 1; let c = edge ? L.cloakE : (i % 4 === 1 ? L.cloakB : L.cloakA); if (L.boss && j === H - 2) c = RED_D; if (L.men) c = (i + j) % 3 ? 0xdca552 : 0xcf9642;
    const q = P => [P[id(i, j)], P[id(i + 1, j)], P[id(i + 1, j + 1)], P[id(i, j + 1)]]; let [a, b, d, e] = q(front); g.tri(a, b, d, c, w); g.tri(a, d, e, c, w); [a, b, d, e] = q(back); const k = L.men ? 0x7d5a30 : L.cloakB; g.tri(a, d, b, k, w); g.tri(a, e, d, k, w);
  }
  if (L.men) for (let j = 0; j < 8; j++) for (let i = 0; i < 7; i++) { // dark rosettes of the leopard skin
    const u = clamp((i + .5 + (j % 2) * .45 + rnd() * .2) / 7.4, .04, .95) * W, v = clamp((j + .5 + rnd() * .3) / 8.2, .03, .95) * H, r = .32 + rnd() * .16, at = (x, y) => { const a = clamp(Math.floor(x), 0, W - 1), b = clamp(Math.floor(y), 0, H - 1), fx = x - a, fy = y - b, o = front[id(a, b)].clone().lerp(front[id(a + 1, b)], fx).lerp(front[id(a, b + 1)].clone().lerp(front[id(a + 1, b + 1)], fx), fy), n = clamp(x / W * 2 - 1, -1, 1); return o.add(V(sin(n * 1.4) * .009, 0, -cos(n * 1.4) * .009)); };
    const q = []; for (let k = 0; k < 5; k++) { const a = -k / 5 * 2 * PI + i; q.push(at(clamp(u + cos(a) * r, 0, W), clamp(v + sin(a) * r, 0, H))); } for (let k = 1; k < 4; k++) { const f = V().crossVectors(q[k].clone().sub(q[0]), q[k + 1].clone().sub(q[0])).z > 0; f ? g.tri(q[0], q[k + 1], q[k], 0x4a2c16, w) : g.tri(q[0], q[k], q[k + 1], 0x4a2c16, w); }
  }
  const P = []; for (let i = 0; i <= 10; i++) { const a = lerp(-2.5, 2.5, i / 10); P.push([sin(a) * .15, 1.505 + .025 * cos(a) - .045 * max(0, -cos(a)), -cos(a) * .115]); }
  g.tube(P, .034, .028, 6, L.men ? (i, s) => (i + s) % 3 ? 0xdca552 : 0x4a2c16 : L.cloakA, 2, [0, 1, 0]);
  if (L.men) for (const s of [-1, 1]) g.tube([[s * .1, 1.47, .1], [s * .06, 1.4, .16], [s * .035, 1.3, .165], [s * .05, 1.24, .16]], [.03, .026, .022, .03], [.014, .013, .012, .01], 5, i => i === 2 ? 0x4a2c16 : 0xdca552, 2); // paws knotted on the chest
  else for (const s of [-1, 1]) g.ball([s * .095, 1.462, .112], [.028, .028, .016], GOLD, 2, 7, 3);
}

// ---------------------------------------------------------------- arms and shield
const ring2 = (y, a, b) => ({ c: [0, y, 0], u: [a, 0, 0], v: [0, 0, b] });
function sword(g, L) {
  const w = B.wpn, k = L.boss ? 1.12 : 1; g.loft([[.08, .008, .028], [.3, .0075, .024], [.5, .007, .033], [.62, .006, .031], [.72, .004, .016], [.78, .0008, .001]].map(([y, a, b]) => ring2(y * k, a, b * k)), 6, IRON, w);
  g.loft([ring2(.052, .015, .03), ring2(.068, .021, .058), ring2(.09, .016, .04)], 6, L.accent === GOLD || L.men ? GOLD : BRONZE, w); g.lathe([[-.1, .017, .02], [.055, .016, .019]], 6, LEATHER_D, w); g.ball([0, -.115, 0], [.02, .018, .027], GOLD, w, 6, 3);
}
function scabbard(g, L) { g.loft([[.075, .016, .042], [.3, .015, .037], [.52, .0155, .043], [.76, .01, .018], [.8, .008, .012]].map(r => ring2(...r)), 6, i => i === 3 ? GOLD : L.gk ? BLUE_D : RED_D, B.scab); g.loft([ring2(.07, .0185, .047), ring2(.11, .0185, .046)], 6, GOLD, B.scab); }
function spear(g, L) {
  const w = B.wpn, P = DIM.SPEAR; g.lathe([[-P + .12, .0165], [-.2, .0165], [.12, .0165], [P - .22, .0135]], 6, i => i === 1 ? LEATHER_D : WOOD, w, { capA: false, capB: false }); g.lathe([[-P, .001], [-P + .12, .013], [-P + .17, .02]], 6, BRONZE_D, w);
  g.lathe([[P - .42, .02], [P - .34, .02]], 6, L.gk ? BLUE : RED, w); g.lathe([[P - .32, .02], [P - .28, .019], [P - .22, .013]], 6, L.cap ? GOLD : BRONZE, w);
  g.loft([[P - .26, .013, .013], [P - .19, .012, .04], [P - .12, .01, .036], [P - .05, .006, .017], [P, .0008, .001]].map(r => ring2(...r)), 6, L.cap ? GOLD : M(0xdcae68), w);
}
function shield(g, L) { // faces +z, rim in the plane z = 0
  const R = L.shield, w = B.left, dome = r => .085 * (1 - (r / R) ** 2.6) + .012, n = 20, face = L.field, circ = (r, z) => ({ c: [0, 0, z], u: [0, r, 0], v: [r, 0, 0] });
  g.loft([circ(R * .9, dome(R * .9)), circ(R * .62, dome(R * .62)), circ(R * .3, dome(R * .3)), circ(.004, dome(0))], n, face, w, { capA: false, capB: false });
  g.loft([circ(R * .885, .048), circ(R * .94, .044), circ(R, .03), circ(R, -.004), circ(R * .9, -.006)], n, L.rim, w, { capA: false, capB: false });
  g.loft([circ(R * .9, -.006), circ(R * .5, .045), circ(.004, .055)].reverse(), n, (i) => LEATHER, w, { capA: false, capB: false, inside: true });
  if (!g.lod) for (const s of [-1, 1]) g.bar([s * .05 - .0, -.09, .02], [s * .05, .09, .02], [.012, .006], [.012, .006], BRONZE_D, w); // arm band
  const z = r => dome(min(r, R * .99)) + .007, c = L.mark, k = R / .43, D = P => g.decal(P.map(([x, y]) => [x * k, y * k]), z, c, w), poly = (cx, cy, r, m, ph = 0) => Array.from({ length: m }, (_, i) => [cx + r * cos(i / m * 2 * PI + ph), cy + r * sin(i / m * 2 * PI + ph)]);
  if (L.device === 'sun') { const m = L.boss ? 16 : 12; D(poly(0, 0, .13, 12)); for (let i = 0; i < m; i++) { const a = i / m * 2 * PI, r = i % 2 ? .27 : .34, d = 1.9 / m; D([[cos(a - d) * .15, sin(a - d) * .15], [cos(a) * r, sin(a) * r], [cos(a + d) * .15, sin(a + d) * .15]]); } }
  else if (L.device === 'horse') D([[-.3, .0], [-.24, .09], [-.12, .1], [.02, .09], [.09, .16], [.13, .27], [.17, .33], [.18, .27], [.27, .19], [.26, .14], [.18, .16], [.16, .06], [.13, -.02], [.26, -.02], [.3, -.12], [.25, -.12], [.22, -.06], [.1, -.09], [.07, -.24], [.02, -.24], [.03, -.08], [-.12, -.07], [-.1, -.16], [-.17, -.26], [-.22, -.24], [-.17, -.15], [-.21, -.05], [-.27, -.03], [-.3, -.18], [-.35, -.16]]);
  else if (L.device === 'dolphin') { D([[-.3, -.1], [-.24, .06], [-.1, .16], [.0, .18], [.03, .26], [.08, .17], [.2, .1], [.31, -.02], [.2, -.01], [.08, .05], [-.02, .06], [-.05, -.03], [-.09, .04], [-.17, -.02], [-.2, -.12], [-.12, -.2], [-.24, -.17], [-.36, -.2]]); }
  else if (L.device === 'trident') { D([[-.022, -.32], [.022, -.32], [.022, .02], [-.022, .02]]); D([[-.17, .02], [.17, .02], [.17, .07], [-.17, .07]]); for (const x of [-.15, 0, .15]) { D([[x - .02, .07], [x + .02, .07], [x + .018, .22], [x - .018, .22]]); D([[x - .045, .21], [x + .045, .21], [x, .32]]); } }
  else if (L.device === 'star') { const P = []; for (let i = 0; i < 16; i++) { const a = i / 16 * 2 * PI + PI / 2, r = i % 2 ? .1 : .32; P.push([cos(a) * r, sin(a) * r]); } D(P); }
  else for (let i = 0; i < 6; i++) { const a = i / 6 * 2 * PI, q = (r, b) => [cos(a + b) * r, sin(a + b) * r]; D([q(.03, 0), q(.16, -.1), q(.33, .35), q(.33, .75), q(.18, .5)]); } // whirl
}
function bow(g, L) { // grip along y, string behind (-z); limbs bend on their own bones about the grip
  g.lathe([[-.075, .017, .019], [.075, .017, .019]], 6, LEATHER_D, B.left);
  for (const s of [-1, 1]) { const w = s > 0 ? B.bowU : B.bowD, y = [.07, .18, .32, .46, .56, .63], z = [0, .035, .02, -.06, -.13, -.13]; g.tube(y.map((e, i) => [0, s * e, z[i]]), [.018, .021, .02, .016, .012, .008], [.014, .013, .012, .01, .009, .008], 6, i => i === 0 || i === 4 ? GOLD : i === 2 ? 0x4a372c : 0xa8683a, w);
    const sw = q => (abs(q.y) < .05 ? [[B.str, 1]] : [[w, 1]]); g.bar([0, s * .6, -.15], [0, s * .004, -DIM.BRACE], [.0035, .0035], [.0035, .0035], 0xe8dcc0, sw, 3, [1, 0, 0]); }
  const A = B.arrow; g.lathe([[0, .0055], [DIM.ARROW - .05, .0055]], 4, 0xc09a66, A); g.loft([ring2(DIM.ARROW - .07, .007, .007), ring2(DIM.ARROW - .05, .006, .017), ring2(DIM.ARROW, .0006, .0006)], 4, IRON, A); for (let k = 0; k < 3; k++) { const a = k * 2.094, c = cos(a), s = sin(a); g.bar([c * .014, .03, s * .014], [c * .01, .14, s * .01], [.014, .0015], [.005, .0015], L.gk ? BLUE_L : SAFF, A, 4, [c, 0, s]); }
  // quiver on the back, worn slanting to the right shoulder
  const at = (y, x = 0, z = 0) => [-.05 - .3 * y + x, 1.26 + .95 * y, -.185 + z]; g.tube([at(-.3), at(-.28), at(.2), at(.22)], [.034, .046, .06, .06], [.034, .044, .056, .056], 8, i => i === 1 ? (L.gk ? BLUE_D : RED_D) : GOLD, 2, [1, 0, 0]);
  for (let i = 0; i < 6; i++) { const a = i * 1.05, x = cos(a) * .03, z = sin(a) * .028; g.bar(at(.2, x, z), at(.36 + (i % 3) * .015, x * 1.3, z * 1.3), [.005, .005], [.016, .007], i % 2 ? LINEN : L.gk ? BLUE_L : SAFF, 2, 4, [cos(a), 0, sin(a)]); }
  g.tube([[-.13, 1.49, -.08], [-.135, 1.515, .0], [-.06, 1.4, .145], [.08, 1.22, .137], [.165, 1.1, .03], [.1, 1.08, -.12]], .018, .006, 4, LEATHER, wTorso, [1, 0, 0], { phase: PI / 4 });
}

/** a burning torch, held like a weapon: +Y up, origin at the fist */
function torch(g, w) {
  g.lathe([[-.24, .015], [.3, .02]], 6, WOOD, w); g.lathe([[.27, .03], [.34, .042], [.4, .034]], 7, 0x2a1a12, w);
  g.lathe([[.34, .036], [.41, .062], [.5, .05, .05, .008], [.6, .028, .028, -.01, .008], [.72, .002, .002, .012]], 6, (i, s) => GLOW(i > 1 ? 0xff7a1a : s % 2 ? 0xffb038 : 0xffd877), w, { f: (a, r, i) => 1 + (i % 2 ? .16 : -.12) * cos(a * 3) });
}
let torchGeo = null;
/** torch for a real soldier, as a plain mesh */
export function torchGeometry() { if (!torchGeo) { const g = new Geo(); torch(g, 0); torchGeo = g.build(); torchGeo.deleteAttribute('skinIndex'); torchGeo.deleteAttribute('skinWeight'); } return torchGeo; }

const cache = new Map();
/** geometry of a look, built once. lod: see Geo; torch: carries a torch on the left instead of the shield */
export function soldierGeometry(faction, role, v, lod = 0, withTorch = false) {
  const key = [faction, role, v, lod, withTorch].join(); let e = cache.get(key);
  if (!e) { const L = lookOf(faction, role, v), g = new Geo(lod); seedN = 7 + v * 131; torso(g, L); head(g, L); limbs(g, L); if (L.cloak) cloak(g, L); if (withTorch) torch(g, B.left); else if (L.shield) shield(g, L); if (L.weapon === 'spear') spear(g, L); else { sword(g, L); if (lod < 2) scabbard(g, L); } if (L.bow) bow(g, L); const geometry = g.build(); cache.set(key, e = { geometry, look: L, triangles: g.p.length / 9 }); }
  return e;
}
