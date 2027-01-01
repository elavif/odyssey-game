// Procedural Odysseus. Two skinned meshes (cloth/skin and bronze) on one joint set, a simulated cloak, three weapons.
// Every pose is a flat array of targets (hands, feet, pelvis, chest, head) in "body space"; the joints are then solved
// from the pelvis outwards with two-bone IK for the limbs. Body space: +z forward, +x = his LEFT hand side.
import * as THREE from 'three';
import { PALETTE } from '../core/config.js';
import { clamp, damp, lerp, smooth, wrapAngle } from '../core/physics.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion();
const { PI, sin, cos, abs, max, min, sqrt, hypot, exp } = Math;

// ---------------------------------------------------------------- joints (bind pose: standing, arms hanging)
const B = { hips: 0, spine: 1, chest: 2, neck: 3, head: 4, armL: 5, foreL: 6, handL: 7, armR: 8, foreR: 9, handR: 10, thighL: 11, shinL: 12, footL: 13, thighR: 14, shinR: 15, footR: 16, scab: 17 };
const UA = 0.3, FA = 0.265, HA = 0.085, TH = 0.45, SN = 0.43, ANK = 0.075, SX = 0.21, SY = 0.17;
const BIND = [
  [0, .98, 0], [0, 1.12, 0], [0, 1.28, 0], [0, 1.5, 0], [0, 1.6, .01],
  [SX, 1.45, 0], [SX, 1.15, 0], [SX, .885, 0], [-SX, 1.45, 0], [-SX, 1.15, 0], [-SX, .885, 0],
  [.1, .955, 0], [.1, .505, 0], [.1, .075, 0], [-.1, .955, 0], [-.1, .505, 0], [-.1, .075, 0], [.205, .95, .05],
];

// ---------------------------------------------------------------- geometry kit
const COL = {
  skin: 0xb67b52, skinDark: 0x9c6442, hair: 0x35221a, beard: 0x43291c, linen: PALETTE.linen, hem: PALETTE.terracotta, leather: 0x6a4027, leatherDark: 0x40261a,
  bronze: 0xd2954c, bronzeDark: 0xa06a34, gold: PALETTE.gold, crest: 0xa3301f, crestDark: 0x5f1a16, ivory: 0xeadfbe, ivoryDark: 0xc4b284,
  blade: 0xd3cfc0, bladeEdge: 0xf4f0e2, bladeRib: 0xa3957c, wood: 0x95673f, woodDark: PALETTE.woodDark, horn: 0x4a372c, cloak: PALETTE.cloak, feather: 0xe9e3d4, wine: 0x7a4a2c,
};
const colCache = new Map();
const C3 = h => { let c = colCache.get(h); if (!c) colCache.set(h, c = new THREE.Color(h)); return c; };
let seedN = 7; const rnd = () => { seedN = (seedN * 16807) % 2147483647; return seedN / 2147483647; };

class Geo {
  constructor() { this.p = []; this.c = []; this.si = []; this.sw = []; this.m = null; }
  /** w: bone index or fn(vec)->[[bone,w],...]; col: hex or fn(ringIndex, segIndex)->hex */
  tri(a, b, c, col, w) {
    const k = C3(col), j = 0.94 + rnd() * 0.12;
    for (const v of [a, b, c]) {
      const q = this.m ? v.clone().applyMatrix4(this.m) : v;
      this.p.push(q.x, q.y, q.z); this.c.push(k.r * j, k.g * j, k.b * j);
      if (w === undefined) continue;
      const l = typeof w === 'number' ? [[w, 1]] : w(q); let s = 0; for (const e of l) s += e[1];
      for (let i = 0; i < 4; i++) { this.si.push(l[i] ? l[i][0] : 0); this.sw.push(l[i] ? l[i][1] / s : 0); }
    }
  }
  /** rings: {c:[x,y,z], u:[..], v:[..]} ellipse half axes; f(angle, ring) scales the radius */
  loft(rings, seg, col, w, { f, capA = true, capB = true, open = 0, phase = 0 } = {}) {
    const R = rings.map((r, i) => {
      const c = V(...r.c), u = V(...r.u), v = V(...r.v), o = [];
      for (let s = 0; s <= seg; s++) {
        const a = open ? -open + 2 * open * s / seg : (s % seg) / seg * 2 * PI + phase, k = f ? f(a, r, i) : 1;
        o.push(c.clone().addScaledVector(u, cos(a) * k).addScaledVector(v, sin(a) * k));
      }
      return { c, o, n: u.clone().cross(v) };
    });
    const cf = typeof col === 'function' ? col : () => col;
    for (let i = 0; i + 1 < R.length; i++) {
      const A = R[i], D = R[i + 1], d = D.c.clone().sub(A.c), flip = A.n.clone().add(D.n).dot(d) < 0;
      for (let s = 0; s < seg; s++) {
        const a = A.o[s], b = A.o[s + 1], c = D.o[s + 1], e = D.o[s], k = cf(i, s);
        if (flip) { this.tri(a, c, b, k, w); this.tri(a, e, c, k, w); } else { this.tri(a, b, c, k, w); this.tri(a, c, e, k, w); }
      }
    }
    const cap = (r, out, k) => { const fl = r.n.dot(out) < 0; for (let s = 0; s < seg; s++) fl ? this.tri(r.c, r.o[s + 1], r.o[s], k, w) : this.tri(r.c, r.o[s], r.o[s + 1], k, w); };
    if (!open && capA) cap(R[0], R[0].c.clone().sub(R[1].c), cf(0, 0));
    if (!open && capB) { const n = R.length - 1; cap(R[n], R[n].c.clone().sub(R[n - 1].c), cf(n - 1, 0)); }
    return this;
  }
  /** rings along y: [y, rx, rz, cx=0, cz=0] */
  lathe(list, seg, col, w, o) { return this.loft(list.map(([y, rx, rz = rx, cx = 0, cz = 0]) => ({ c: [cx, y, cz], u: [0, 0, rz], v: [rx, 0, 0], y })), seg, col, w, o); }
  /** tapered bar from a to b, half sizes ra=[u,v] rb=[u,v], n sides, ref = direction of u */
  bar(a, b, ra, rb, col, w, n = 4, ref = [1, 0, 0], o) {
    const d = V(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(), v = d.clone().cross(V(...ref)).normalize(), u = v.clone().cross(d), k = n === 4 ? 1.25 : 1;
    const R = (c, r) => ({ c, u: u.clone().multiplyScalar(r[0] * k).toArray(), v: v.clone().multiplyScalar(r[1] * k).toArray() });
    return this.loft([R(a, ra), R(b, rb)], n, col, w, { phase: n === 4 ? PI / 4 : 0, ...o });
  }
  ball(c, r, col, w, seg = 8, rows = 5) { const L = []; for (let i = 0; i <= rows; i++) { const a = -PI / 2 + PI * i / rows; L.push([c[1] + r[1] * sin(a), max(.0005, r[0] * cos(a)), max(.0005, r[2] * cos(a)), c[0], c[2]]); } return this.lathe(L, seg, col, w); }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    if (this.si.length) { g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.si, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.sw, 4)); }
    g.computeVertexNormals(); return g;
  }
}

const bump = (x, c, w) => { x = (x - c) / w; return x * x < 1 ? (1 - x * x) * (1 - x * x) : 0; };
const wTorso = q => { const y = q.y; if (y < 1.08) return [[B.hips, 1]]; if (y < 1.2) { const t = (y - 1.08) / .12; return [[B.hips, 1 - t], [B.spine, t]]; } if (y < 1.34) { const t = (y - 1.2) / .14; return [[B.spine, 1 - t], [B.chest, t]]; } return [[B.chest, 1]]; };
const wSkirt = k => q => { const d = clamp((.97 - q.y) / .36, 0, 1) * k, l = smooth(q.x / .16 + .5); return [[B.hips, 1 - d], [B.thighL, d * l], [B.thighR, d * (1 - l)]]; };
const wArm = (s) => { const a = s > 0 ? B.armL : B.armR, f = a + 1; return q => { const y = q.y, t = clamp((1.15 + .045 - y) / .09, 0, 1), c = clamp((y - 1.43) / .1, 0, .55); return [[a, (1 - t) * (1 - c)], [f, t], [B.chest, c]]; }; };
const wLeg = s => { const a = s > 0 ? B.thighL : B.thighR, k = a + 1; return q => { const y = q.y, t = clamp((.505 + .05 - y) / .1, 0, 1), h = clamp((y - .87) / .12, 0, .6); return [[a, (1 - t) * (1 - h)], [k, t], [B.hips, h]]; }; };

const SCAB = { p: V(.205, -.03, .05), y: V(.1, -.88, -.46).normalize(), x: V(1, .1, .05) }; // sheathed sword on the pelvis
function basisQ(out, y, xRef) { // Y = y, X = xRef made square
  _bx.copy(xRef).addScaledVector(y, -xRef.dot(y)); if (_bx.lengthSq() < 1e-5) _bx.set(y.y, -y.x, .01); _bx.normalize(); _bz.crossVectors(_bx, y);
  return out.setFromRotationMatrix(_bm.makeBasis(_bx, y, _bz));
}
const _bx = V(), _bz = V(), _bm = new THREE.Matrix4();

function buildBody() {
  const S = new Geo(), M = new Geo(); // S: cloth, skin, leather; M: bronze
  // --- cuirass: muscled, with a groove down the spine and shoulder blades
  const muscle = (a, r) => {
    const x = sin(a), front = cos(a) > 0, y = r.y; let k = 1;
    if (front) { k += .10 * bump(abs(x), .5, .42) * bump(y, 1.365, .075); k -= .05 * bump(x, 0, .16) * bump(y, 1.3, .2); k += .045 * bump(abs(x), .28, .24) * (bump(y, 1.25, .035) + bump(y, 1.185, .035) + bump(y, 1.12, .035)); }
    else { k -= .09 * bump(x, 0, .22) * bump(y, 1.24, .25); k += .07 * bump(abs(x), .5, .35) * bump(y, 1.38, .09); }
    return k;
  };
  const cu = [[.965, .172, .134], [.985, .168, .13], [1.03, .157, .12], [1.075, .152, .114], [1.12, .154, .115], [1.155, .158, .117], [1.185, .164, .12], [1.22, .172, .124], [1.25, .18, .128], [1.29, .19, .133], [1.33, .198, .138], [1.365, .203, .14], [1.4, .2, .136], [1.435, .185, .125], [1.465, .155, .108], [1.485, .115, .092], [1.5, .1, .084]];
  M.lathe(cu, 24, i => i === 0 || i >= 15 ? COL.gold : (i === 1 || i === 14 ? COL.bronzeDark : COL.bronze), wTorso, { f: muscle, capB: false });
  for (const s of [-1, 1]) { // shoulder guards (yokes)
    M.bar([s * .115, 1.495, -.1], [s * .135, 1.515, 0], [.034, .011], [.036, .012], COL.bronzeDark, B.chest); M.bar([s * .135, 1.515, 0], [s * .11, 1.43, .13], [.036, .012], [.028, .011], COL.bronzeDark, B.chest);
    M.ball([s * .108, 1.415, .142], [.017, .017, .01], COL.gold, B.chest, 6, 4);
  }
  // --- belt, tunic skirt, leather strips
  S.lathe([[.945, .178, .14], [.99, .176, .138]], 18, COL.leatherDark, B.hips); M.ball([0, .968, .142], [.034, .03, .014], COL.gold, B.hips, 8, 4);
  const wave = (a, r) => 1 + .045 * sin(a * 9) * clamp((.95 - r.y) / .3, 0, 1);
  S.lathe([[.955, .168, .13], [.88, .19, .158], [.8, .206, .178], [.7, .222, .196], [.63, .232, .206], [.6, .235, .21]], 26, i => i === 4 ? COL.hem : i === 3 ? COL.linen : 0xdccba8, wSkirt(.86), { f: wave, capA: false, capB: false });
  S.lathe([[.6, .228, .203], [.7, .214, .188], [.85, .18, .148]], 14, 0x8a7352, wSkirt(.86), { capA: true, capB: false }); // dark lining
  for (let layer = 0; layer < 2; layer++) for (let i = 0; i < 16; i++) {
    const a = (i + layer * .5) / 16 * 2 * PI, x = sin(a), z = cos(a), top = .955, len = layer ? .17 : .255, o = .012 + layer * .012, rx = .178 + o, rz = .14 + o, fl = layer ? .024 : .045;
    const A = [x * rx, top, z * rz], E = [x * (rx + fl), top - len, z * (rz + fl)], t = [z, 0, -x], w = wSkirt(.8), mid = V(...E), W = () => w(mid);
    S.bar(A, E, [.026, .006], [.027, .006], layer ? 0x8a3a24 : COL.leather, W, 4, t); // stiff strips: one weight each
    M.bar([E[0], E[1] + .03, E[2]], [E[0], E[1] - .012, E[2]], [.029, .0085], [.024, .0085], COL.gold, W, 4, t);
  }
  // --- neck, head
  S.lathe([[1.46, .075, .072], [1.52, .06, .062, 0, .004], [1.58, .057, .06, 0, .006], [1.64, .058, .062, 0, .006]], 10, COL.skin, q => { const t = clamp((q.y - 1.5) / .1, 0, 1); return t < .5 ? [[B.chest, 1 - 2 * t], [B.neck, 2 * t]] : [[B.neck, 2 - 2 * t], [B.head, 2 * t - 1]]; });
  const H = B.head;
  S.lathe([[1.59, .034, .04, 0, .045], [1.61, .054, .066, 0, .03], [1.645, .068, .086, 0, .016], [1.69, .075, .094, 0, .012], [1.735, .078, .098, 0, .01], [1.78, .072, .09, 0, .006]], 12, COL.skin, H);
  S.loft([{ c: [0, 1.655, .11], u: [.016, 0, 0], v: [0, .004, .014] }, { c: [0, 1.668, .115], u: [.017, 0, 0], v: [0, .006, .02] }, { c: [0, 1.715, .103], u: [.009, 0, 0], v: [0, .003, .01] }], 5, COL.skinDark, H); // nose
  for (const s of [-1, 1]) {
    S.bar([s * .012, 1.708, .108], [s * .054, 1.71, .086], [.007, .01], [.006, .008], COL.hair, H, 4, [0, 1, 0]);
    S.ball([s * .03, 1.692, .097], [.013, .007, .008], 0xf2ead8, H, 6, 4); S.ball([s * .03, 1.692, .104], [.006, .006, .004], 0x2b1c14, H, 5, 3);
    S.bar([0, 1.645, .116], [s * .042, 1.63, .092], [.009, .009], [.005, .007], COL.beard, H, 4, [0, 1, 0]);
    S.bar([s * .066, 1.7, .04], [s * .05, 1.6, .055], [.012, .024], [.014, .024], COL.beard, H, 5);
  }
  S.bar([-.024, 1.632, .106], [.024, 1.632, .106], [.004, .004], [.004, .004], 0x8a4a3a, H, 4, [0, 1, 0]);
  S.lathe([[1.535, .008, .008, 0, .085], [1.56, .034, .026, 0, .078], [1.59, .053, .042, 0, .062], [1.622, .06, .054, 0, .048]], 9, COL.beard, H, { f: (a, r, i) => 1 + (i % 2 ? .1 : -.06) * cos(a * 5) });
  S.lathe([[1.535, .045, .02, 0, -.075], [1.57, .068, .034, 0, -.066], [1.62, .078, .05, 0, -.05], [1.7, .08, .06, 0, -.04]], 9, COL.hair, H, { f: (a, r, i) => 1 + (i % 2 ? .07 : -.07) * cos(a * 6) });
  // helmet: felt cap, rows of boar's tusk, bronze rim, cheek and neck guards, horsehair crest
  const bowl = [[1.715, .098, .119], [1.735, .099, .12], [1.77, .094, .114], [1.805, .079, .096], [1.835, .054, .066], [1.852, .02, .026], [1.856, .001, .001]].map(([y, a, b]) => [y, a, b, 0, .003]);
  S.lathe(bowl, 14, COL.leatherDark, H, { capA: false });
  for (let r = 0; r < 3; r++) {
    const y = 1.735 + r * .032, rr = [[.099, .12], [.0935, .1135], [.0785, .0955]][r], n = 18 - r * 3, dir = r % 2 ? 1 : -1;
    for (let i = 0; i < n; i++) {
      const a = i / n * 2 * PI, a2 = a + dir * .13, k = r === 2 ? .8 : .93, P = (an, yy, kk) => [sin(an) * (rr[0] * kk + .004), yy, cos(an) * (rr[1] * kk + .004) + .003];
      S.bar(P(a, y, 1), P(a2, y + .033, k), [.0145 - r * .001, .007], [.008, .005], i % 2 ? COL.ivory : COL.ivoryDark, H, 5, [cos(a), 0, -sin(a)]);
    }
  }
  M.lathe([[1.708, .103, .125, 0, .003], [1.715, .106, .128, 0, .003], [1.732, .105, .127, 0, .003], [1.738, .099, .121, 0, .003]], 16, i => i === 1 ? COL.gold : COL.bronze, H, { capA: false, capB: false });
  M.loft([[1.72, .105, .122, .003], [1.67, .099, .108, 0], [1.625, .1, .115, -.006], [1.6, .112, .135, -.012]].map(([y, a, b, z]) => ({ c: [0, y, z], u: [0, 0, -b], v: [a, 0, 0] })), 8, COL.bronze, H, { open: 1.35 });
  M.loft([[1.6, .11, .133, -.012], [1.625, .098, .113, -.006], [1.67, .097, .106, 0], [1.72, .103, .12, .003]].map(([y, a, b, z]) => ({ c: [0, y, z], u: [0, 0, -b], v: [-a, 0, 0] })), 8, COL.bronzeDark, H, { open: 1.35 });
  for (const s of [-1, 1]) {
    M.loft([{ c: [s * .092, 1.715, .045], u: [0, 0, .036], v: [.007, 0, 0] }, { c: [s * .086, 1.67, .054], u: [0, 0, .032], v: [.007, 0, 0] }, { c: [s * .073, 1.625, .068], u: [0, 0, .03], v: [.007, 0, 0] }, { c: [s * .06, 1.59, .078], u: [0, 0, .012], v: [.006, 0, 0] }], 6, COL.bronze, H);
  }
  M.bar([0, 1.8, .11], [0, 1.862, .02], [.013, .01], [.015, .012], COL.gold, H, 5); M.bar([0, 1.862, .02], [0, 1.82, -.085], [.015, .012], [.014, .012], COL.gold, H, 5); M.bar([0, 1.82, -.085], [0, 1.735, -.122], [.014, .01], [.011, .01], COL.gold, H, 5);
  const arc = []; const N = 15;
  for (let i = 0; i <= N; i++) { // crest: fan over the skull ending in a tail
    const t = i / N, a = lerp(1.05, -2.0, min(1, t / .72)), tail = max(0, t - .72) / .28;
    const ix = sin(a) * .112, iy = 1.735 + cos(a) * .128, h = .035 + .062 * sin(PI * min(1, t * .8 + .12)) - tail * .02;
    const o = [sin(a), cos(a)], c = tail > 0 ? [-.112 * sin(2.0) - .045 - tail * .025, 1.735 + cos(2.0) * .128 - tail * .2] : [ix + o[0] * h * .75, iy + o[1] * h * .75];
    const rad = tail > 0 ? [-lerp(.6, .98, tail), lerp(-.8, .1, tail)] : o, hh = tail > 0 ? lerp(.05, .012, tail) : h;
    arc.push({ c: [0, c[1], c[0]], u: [.018 + .009 * sin(PI * t), 0, 0], v: [0, rad[1] * hh, rad[0] * hh] });
  }
  S.loft(arc, 8, (i, s) => (i % 3 === 0 ? COL.crestDark : COL.crest), H, { f: (a, r, i) => sin(a) > 0 && i % 2 ? 1.07 : 1 });
  // --- limbs
  for (const s of [-1, 1]) {
    const X = s * SX, wa = wArm(s), A = s > 0 ? B.armL : B.armR, F = A + 1, Hn = A + 2;
    S.lathe([[1.512, .02, .025, X - s * .03], [1.5, .05, .05, X - s * .022], [1.47, .066, .068, X - s * .006], [1.42, .064, .068, X + s * .003], [1.36, .054, .06, X], [1.3, .051, .062, X, .006], [1.25, .049, .059, X, .008], [1.2, .043, .048, X, .002], [1.15, .042, .046, X, -.002], [1.11, .045, .048, X + s * .004, .003], [1.06, .044, .047, X + s * .003, .002], [.98, .035, .036, X], [.9, .028, .031, X], [.875, .029, .032, X]], 10, COL.skin, wa);
    S.lathe([[1.518, .03, .034, X - s * .03], [1.502, .06, .06, X - s * .02], [1.465, .075, .077, X - s * .003], [1.4, .075, .08, X + s * .003], [1.355, .074, .079, X]], 11, i => i === 3 ? COL.hem : COL.linen, wa, { capB: false });
    for (let i = 0; i < 7; i++) { // leather strips over the shoulder
      const a = (i - 3) / 6 * 2.7, px = X + s * cos(a) * .076, pz = sin(a) * .082, t = [-s * sin(a), 0, cos(a)], ex = X + s * cos(a) * .092, ez = sin(a) * .1;
      S.bar([X + s * (cos(a) * .05 - .01), 1.505, pz * .7], [px, 1.465, pz], [.016, .006], [.019, .006], COL.leather, A, 4, t); S.bar([px, 1.465, pz], [ex, 1.375, ez], [.019, .006], [.019, .006], COL.leather, A, 4, t);
      M.bar([ex, 1.39, ez], [ex, 1.364, ez], [.0205, .008], [.018, .008], COL.gold, A, 4, t);
    }
    S.lathe([[1.075, .05, .053, X + s * .003], [1.05, .05, .053, X + s * .003], [.97, .04, .043, X], [.905, .035, .038, X]], 9, COL.leather, F);
    M.lathe([[1.082, .052, .055, X + s * .003], [1.066, .053, .056, X + s * .003]], 9, COL.gold, F); M.lathe([[.915, .037, .04, X], [.9, .037, .04, X]], 9, COL.gold, F);
    M.bar([X + s * .045, 1.05, 0], [X + s * .034, .93, 0], [.026, .009], [.018, .008], COL.bronze, F, 6, [0, 0, 1]);
    // fist: palm block, finger roll, thumb; the grip runs along z through (X, .80, 0)
    const g = .8;
    S.loft([{ c: [X, .892, 0], u: [0, 0, .03], v: [.024, 0, 0] }, { c: [X, .865, 0], u: [0, 0, .037], v: [.026, 0, 0] }, { c: [X + s * .012, .825, 0], u: [0, 0, .044], v: [.022, 0, 0] }, { c: [X + s * .02, .79, 0], u: [0, 0, .044], v: [.018, 0, 0] }], 8, COL.skin, Hn);
    for (let i = 0; i < 4; i++) { const z = .033 - i * .0215, l = i === 3 ? .004 : 0; S.loft([[.022, .792 + l], [.016, .77 + l], [-.008, .765 + l], [-.026, .783 + l], [-.02, .806 + l]].map(([x, y], j, L) => { const p = L[max(0, j - 1)], n = L[min(4, j + 1)], dx = n[0] - p[0], dy = n[1] - p[1], q = 1 / hypot(dx, dy); return { c: [X + s * x, y, z], u: [0, 0, .0112], v: [-s * dy * q * .0115, dx * q * .0115, 0] }; }), 5, i % 2 ? COL.skin : COL.skinDark, Hn); }
    S.bar([X - s * .008, .86, .03], [X - s * .024, .822, .044], [.013, .013], [.011, .011], COL.skin, Hn, 5); S.bar([X - s * .024, .822, .044], [X - s * .012, .79, .046], [.011, .011], [.009, .009], COL.skin, Hn, 5);

    const L = s * .1, wl = wLeg(s), K = s > 0 ? B.shinL : B.shinR, Ft = K + 1;
    S.lathe([[.97, .07, .085, L * .9], [.9, .086, .1, L * 1.02], [.82, .085, .1, L * 1.04, .004], [.72, .076, .09, L * 1.03, .008], [.62, .064, .074, L, .006], [.55, .056, .062, L, .006], [.505, .055, .06, L, .006], [.46, .052, .056, L, 0], [.4, .056, .064, L * 1.02, -.012], [.33, .054, .063, L * 1.02, -.014], [.24, .042, .047, L, -.006], [.15, .033, .038, L, 0], [.08, .035, .042, L, .002]], 11, COL.skin, wl);
    // greave: bronze shell round the front, calf left bare behind
    const gr = [[.535, .05, .058, .012], [.505, .06, .066, .012], [.465, .058, .062, .008], [.4, .064, .066, .001], [.33, .062, .064, -.002], [.24, .05, .053, .002], [.15, .041, .046, .004], [.105, .046, .055, .006]];
    const ring = k => ([y, a, b, z]) => ({ c: [L * 1.01, y, z], u: [0, 0, b * k], v: [a * k, 0, 0], y }), ridge = (a, r) => 1 + .1 * bump(a, 0, .5) * (r.y < .47 ? 1 : 0) + .13 * bump(r.y, .505, .03) * bump(a, 0, .9);
    M.loft(gr.map(ring(1)), 10, i => i === 0 || i === 6 ? COL.gold : COL.bronze, K, { open: 2.1, f: ridge }); M.loft(gr.map(ring(.965)).reverse().map(r => ({ ...r, v: r.v.map(e => e) })), 10, COL.bronzeDark, K, { open: 2.1 });
    for (const y of [.38, .2]) S.lathe([[y - .009, y > .3 ? .062 : .044, y > .3 ? .078 : .052, L, y > .3 ? -.012 : -.004], [y + .009, y > .3 ? .062 : .045, y > .3 ? .078 : .053, L, y > .3 ? -.012 : -.004]], 9, COL.leatherDark, K);
    // foot and sandal
    const zR = (z, y, rx, ry, dx = 0) => ({ c: [L + s * dx, y, z], u: [rx, 0, 0], v: [0, ry, 0] });
    S.loft([zR(-.068, .045, .02, .02), zR(-.055, .05, .032, .034), zR(-.01, .06, .036, .046), zR(.05, .047, .039, .033, .002), zR(.11, .034, .045, .02, .004), zR(.15, .028, .043, .014, .002), zR(.178, .024, .028, .008, -.004)], 9, COL.skin, Ft);
    S.loft([zR(-.08, .009, .022, .009), zR(-.055, .009, .041, .009), zR(.02, .009, .04, .009), zR(.11, .009, .053, .009, .004), zR(.165, .009, .046, .009, .002), zR(.195, .009, .02, .009, -.004)], 8, COL.leatherDark, Ft);
    for (const [z, y, rx, ry] of [[.1, .035, .049, .025], [.045, .046, .043, .038], [-.015, .06, .04, .05]]) S.loft([zR(z - .011, y, rx, ry), zR(z + .011, y - .003, rx, ry)], 9, COL.leather, Ft);
    S.lathe([[.115, .042, .048, L, 0], [.098, .044, .05, L, 0]], 9, COL.leather, Ft);
  }
  // --- cloak roll round the neck and its brooches
  const roll = []; for (let i = 0; i <= 14; i++) { const a = lerp(-2.35, 2.35, i / 14), c = cos(a), w = i % 2 ? .034 : .028, y = 1.505 + .028 * c - .04 * max(0, -c), r = .128 + .02 * abs(sin(a)); roll.push({ c: [sin(a) * r, y, -c * .108], u: [sin(a) * w, 0, -c * w], v: [0, w * .8, 0] }); }
  S.loft(roll, 7, (i, s) => (s % 3 ? COL.cloak : 0x234c78), B.chest);
  for (const s of [-1, 1]) { M.ball([s * .105, 1.468, .1], [.026, .026, .016], COL.gold, B.chest, 9, 4); M.ball([s * .105, 1.468, .114], [.012, .012, .008], COL.crest, B.chest, 6, 3); }
  // --- baldric and scabbard
  const bal = []; for (let i = 0; i <= 18; i++) { const a = i / 18 * 2 * PI, x = sin(a), z = cos(a), y = 1.23 - x * .245; const k = y > 1.4 ? 1 - (y - 1.4) * 1.9 : 1; bal.push({ c: [x * .203 * k * (y < 1.1 ? .9 : 1), y, z * .152 * k], u: [.004 * x, .0, .004 * z], v: [.016, .018, 0] }); }
  S.loft(bal, 4, COL.leather, wTorso, { capA: false, capB: false });
  const q = basisQ(Q(), SCAB.y, SCAB.x), m = new THREE.Matrix4().compose(V(0, .98, 0).add(SCAB.p), q, V(1, 1, 1)); S.m = M.m = m;
  S.loft([[.07, .0135, .04], [.3, .014, .036], [.5, .0145, .043], [.66, .012, .036], [.76, .009, .018]].map(([y, a, b]) => ({ c: [0, y, 0], u: [a, 0, 0], v: [0, 0, b] })), 8, COL.leatherDark, B.scab);
  for (const [y, h, a, b] of [[.075, .035, .017, .045], [.2, .015, .0165, .041], [.745, .05, .0125, .022]]) M.loft([{ c: [0, y, 0], u: [a, 0, 0], v: [0, 0, b] }, { c: [0, y + h, 0], u: [a, 0, 0], v: [0, 0, b * (y > .7 ? .4 : 1)] }], 8, COL.gold, B.scab);
  S.m = M.m = null;
  // --- quiver over the cloak at the right shoulder
  const qm = new THREE.Matrix4().compose(V(-.085, 1.23, -.235), Q().setFromEuler(new THREE.Euler(.07, 0, .3)), V(1, 1, 1)); S.m = M.m = qm;
  S.lathe([[-.3, .04, .036], [-.28, .05, .044], [0, .058, .05], [.24, .066, .056], [.25, .058, .05]], 10, (i) => i === 2 ? COL.leather : 0x5a3522, B.chest, { capB: true });
  for (const [y, r] of [[-.29, 1.04], [-.02, 1.05], [.225, 1.05]]) { const a = lerp(.05, .066, (y + .28) / .52) * r, b = a * .86; M.lathe([[y, a, b], [y + .028, a * 1.02, b * 1.02]], 10, COL.gold, B.chest); }
  for (let i = 0; i < 9; i++) { const a = i * 2.4, r = .012 + .004 * i, x = cos(a) * r, z = sin(a) * r * .8, h = .355 + .02 * (i % 3), fc = i % 3 ? COL.feather : COL.crest; S.bar([x * .7, .2, z * .7], [x, h, z], [.004, .004], [.004, .004], COL.wood, B.chest); for (let k = 0; k < 3; k++) { const b = a + k * 2.094; S.bar([x + cos(b) * .009, h - .085, z + sin(b) * .009], [x + cos(b) * .013, h - .008, z + sin(b) * .013], [.011, .0015], [.013, .0015], fc, B.chest, 4, [cos(b), 0, sin(b)]); } }
  S.m = M.m = null;
  return [S.build(), M.build()];
}

// ---------------------------------------------------------------- weapons. Local frame: +Y = blade / tip / upper limb, origin at the grip (spear: middle)
const ring2 = (y, a, b) => ({ c: [0, y, 0], u: [a, 0, 0], v: [0, 0, b] }); // a = thickness (x), b = width (z)
const SWORD_BASE = .1, SWORD_TIP = .8, SPEAR_TIP = 1.33, ARROW = .8, BRACE = .2, PULL = .5;
function buildSword() {
  const g = new Geo();
  const bl = [[.09, .0075, .03], [.16, .0075, .026], [.3, .007, .024], [.44, .007, .031], [.54, .0068, .036], [.62, .006, .034], [.7, .005, .023], [.76, .0035, .011], [.8, .0008, .001]];
  g.loft(bl.map(r => ring2(...r)), 8, (i, s) => s === 0 || s === 3 || s === 4 || s === 7 ? COL.bladeRib : COL.blade, undefined, { f: a => { const c = abs(cos(a)); return c > .9 ? 1 : c > .5 ? .62 : 1; } });
  for (const s of [-1, 1]) g.loft(bl.slice(0, 8).map(([y, a, b]) => ({ c: [0, y, s * b * .93], u: [a * .35, 0, 0], v: [0, 0, b * .1] })), 4, COL.bladeEdge);
  g.loft([ring2(.052, .015, .03), ring2(.066, .02, .056), ring2(.084, .017, .05), ring2(.1, .01, .034)], 8, COL.gold);
  for (const s of [-1, 1]) g.ball([0, .07, s * .054], [.013, .013, .013], COL.gold, undefined, 6, 4);
  const gr = []; for (let i = 0; i <= 10; i++) gr.push(ring2(-.115 + i * .017, i % 2 ? .0165 : .0145, i % 2 ? .02 : .018)); g.loft(gr, 7, i => (i % 2 ? COL.leather : COL.leatherDark));
  g.ball([0, -.132, 0], [.022, .018, .028], COL.gold, undefined, 8, 5); g.ball([0, -.147, 0], [.01, .01, .012], COL.crest, undefined, 6, 4);
  return g.build();
}
function buildSpear() {
  const g = new Geo(), sh = []; for (let i = 0; i <= 12; i++) { const y = lerp(-1.06, .95, i / 12); sh.push([y, lerp(.0165, .0135, i / 12)]); }
  g.lathe(sh, 7, i => i % 4 === 2 ? 0x8d6440 : COL.wood);
  const wrap = (a, b, c1, c2) => { const L = [], n = Math.round((b - a) / .018); for (let i = 0; i <= n; i++) L.push([lerp(a, b, i / n), i % 2 ? .0205 : .0185]); g.lathe(L, 7, i => i % 2 ? c1 : c2); };
  wrap(-.18, .1, COL.leather, COL.leatherDark); wrap(-.72, -.5, COL.leather, COL.leatherDark);
  g.lathe([[-1.3, .001], [-1.27, .008], [-1.14, .012], [-1.11, .019], [-1.04, .02], [-1.03, .0225], [-1.015, .02]], 7, i => i > 3 ? COL.gold : COL.bronzeDark);
  wrap(.8, .9, COL.crest, COL.crestDark);
  g.lathe([[.89, .02], [.905, .0225], [.92, .018], [1.0, .014]], 7, COL.gold);
  g.loft([[.97, .013, .013], [1.0, .012, .02], [1.05, .011, .043], [1.1, .01, .046], [1.18, .008, .036], [1.27, .006, .018], [1.33, .0008, .001]].map(r => ring2(...r)), 8, (i, s) => s === 0 || s === 3 || s === 4 || s === 7 ? COL.bronzeDark : 0xdba45a, undefined, { f: a => { const c = abs(cos(a)); return c > .9 ? 1.25 : c > .5 ? .6 : 1; } });
  for (const s of [-1, 1]) g.bar([0, .87, s * .018], [0, .74, s * .034], [.002, .014], [.002, .009], COL.crest, undefined, 4); // two short ribbons
  return g.build();
}
function buildArrow() { // tail at 0, tip at ARROW
  const g = new Geo(); g.lathe([[0, .0045], [.74, .0045]], 5, 0xc09a66);
  for (let k = 0; k < 3; k++) { const a = k * 2.094, c = cos(a), s = sin(a); g.bar([c * .012, .03, s * .012], [c * .01, .15, s * .01], [.013, .001], [.004, .001], k ? COL.feather : COL.crest, undefined, 4, [c, 0, s]); }
  g.loft([ring2(.72, .007, .007), ring2(.74, .006, .016), ring2(.8, .0006, .0006)], 6, COL.blade); return g.build();
}
function createBow(mat) { // limbs and string share one geometry that is reshaped by the pull
  const N = 24, SG = 6, str = 4, idx = [], pos = new Float32Array(((N + 1) * SG + 3 * str) * 3), col = [], c = new THREE.Color();
  for (let i = 0; i <= N; i++) { const u = i / N * 2 - 1, a = abs(u); for (let s = 0; s < SG; s++) { c.copy(C3(a < .1 ? COL.leather : a < .15 || (a > .62 && a < .66) || a > .955 ? COL.gold : a > .66 ? COL.horn : s < 1 || s > 4 ? 0x9a6236 : 0x5d3522)); col.push(c.r, c.g, c.b); } }
  for (let i = 0; i < N; i++) for (let s = 0; s < SG; s++) { const a = i * SG + s, b = i * SG + (s + 1) % SG; idx.push(a, a + SG, b + SG, a, b + SG, b); }
  const o0 = (N + 1) * SG; c.copy(C3(0xe8dcc0)); for (let i = 0; i < 3 * str; i++) col.push(c.r, c.g, c.b);
  for (let i = 0; i < 2; i++) for (let s = 0; s < str; s++) { const a = o0 + i * str + s, b = o0 + i * str + (s + 1) % str; idx.push(a, a + str, b + str, a, b + str, b); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx);
  const curve = (u, d, out) => { const a = abs(u), s = u < 0 ? -1 : 1, k = smooth((a - .5) / .55); let y = .78 * a, z = .05 * sin(PI * min(1, a / .45)) * (a < .45 ? 1 : 0) - .3 * a ** 1.9 + .2 * k * k; const th = -.42 * d * a, r = cos(th), q = sin(th); out[0] = s * (y * r + z * q * .2) * (1 - .05 * d * a); out[1] = z * r + y * q; };
  const p = [0, 0], n = [0, 0]; let last = -9;
  function shape(pull) {
    if (abs(pull - last) < .002) return; last = pull;
    for (let i = 0; i <= N; i++) {
      const u = i / N * 2 - 1, a = abs(u); curve(u, pull, p); curve(min(1, u + .02), pull, n); let ty = n[0] - p[0], tz = n[1] - p[1]; if (i === N) { curve(u - .02, pull, n); ty = p[0] - n[0]; tz = p[1] - n[1]; }
      const l = hypot(ty, tz) || 1; ty /= l; tz /= l; const w = a < .1 ? .017 : lerp(.024, .009, a), t = a < .1 ? .019 : lerp(.016, .007, a);
      for (let s = 0; s < SG; s++) { const b = s / SG * 2 * PI, k = (i * SG + s) * 3, cz = cos(b) * t; pos[k] = sin(b) * w; pos[k + 1] = p[0] - tz * cz; pos[k + 2] = p[1] + ty * cz; }
    }
    for (let j = 0; j < 3; j++) { if (j === 1) { p[0] = 0; p[1] = -BRACE - PULL * pull; } else curve(j ? 1 : -1, pull, p); for (let s = 0; s < str; s++) { const k = (o0 + j * str + s) * 3, b = s / str * 2 * PI; pos[k] = cos(b) * .0035; pos[k + 1] = p[0] + (j - 1) * -.01; pos[k + 2] = p[1] + sin(b) * .0035; } }
    g.attributes.position.needsUpdate = true;
  }
  shape(0); g.computeVertexNormals(); const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; return { mesh, shape };
}
function buildSkin() { // wineskin, spout along +Y, held at the neck
  const g = new Geo(); g.lathe([[-.24, .02, .015], [-.22, .06, .035], [-.15, .085, .05], [-.07, .07, .042], [-.01, .03, .022], [.02, .02, .018]], 9, i => i === 2 ? 0x8a5735 : COL.wine);
  g.lathe([[.0, .024, .02], [.02, .024, .02]], 8, COL.crest); g.lathe([[.02, .013], [.075, .011], [.08, .014], [.09, .013]], 7, COL.ivory); return g.build();
}

// ---------------------------------------------------------------- cloak
function cloakTexture() {
  const S = 1024, c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d'), hex = h => '#' + h.toString(16).padStart(6, '0');
  const g = x.createLinearGradient(0, 0, 0, S); g.addColorStop(0, '#3a74ad'); g.addColorStop(.5, hex(PALETTE.cloak)); g.addColorStop(1, '#214a78'); x.fillStyle = g; x.fillRect(0, 0, S, S);
  for (let i = 0; i < 46; i++) { const u = rnd() * S, w = 10 + rnd() * 46; x.fillStyle = i % 2 ? 'rgba(12,28,60,.10)' : 'rgba(150,200,240,.07)'; x.beginPath(); x.moveTo(u, 0); x.lineTo(u + w, 0); x.lineTo(u + w * 1.5 + (u - S / 2) * .1, S); x.lineTo(u + (u - S / 2) * .1, S); x.fill(); }
  const gold = '#e2b352', navy = '#13294a', y0 = 838, h = 118; // woven border with a meander
  x.fillStyle = navy; x.fillRect(0, y0, S, h); x.fillStyle = gold; x.fillRect(0, y0 - 16, S, 12); x.fillRect(0, y0 + h + 4, S, 12); x.fillRect(0, S - 14, S, 14);
  x.strokeStyle = '#ecd9a6'; x.lineWidth = 11; const n = 11, u = S / n, q = u / 6;
  for (let i = 0; i < n; i++) { const a = i * u, t = y0 + 20, b = y0 + h - 20, m = (b - t) / 4; x.beginPath(); x.moveTo(a, b); x.lineTo(a, t); x.lineTo(a + q * 4.4, t); x.lineTo(a + q * 4.4, t + m * 2.8); x.lineTo(a + q * 2.1, t + m * 2.8); x.lineTo(a + q * 2.1, t + m * 1.5); x.stroke(); x.beginPath(); x.moveTo(a - 5, b); x.lineTo(a + u + 5, b); x.stroke(); }
  x.fillStyle = gold; for (const e of [0, S - 20]) x.fillRect(e, 0, 20, S); x.fillStyle = navy; x.fillRect(20, 0, 14, y0 - 16); x.fillRect(S - 34, 0, 14, y0 - 16);
  x.fillStyle = gold; for (let j = 0; j < 7; j++) for (let i = 0; i < 6; i++) { const cx = (i + .5 + (j % 2) * .5) * S / 6.5, cy = 110 + j * 104; x.beginPath(); for (let k = 0; k < 16; k++) { const r = k % 2 ? 4 : 13, a = k / 16 * 2 * PI; x.lineTo(cx + cos(a) * r, cy + sin(a) * r); } x.fill(); } // small eight-pointed stars
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
function createCloak() {
  const W = 11, H = 13, n = W * H, P = new Float32Array(n * 3), O = new Float32Array(n * 3), pins = [], cons = [], uv = [], idx = [], rest = [];
  const id = (i, j) => j * W + i;
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const u = i / (W - 1) * 2 - 1, v = j / (H - 1), a = u * 1.7, w = lerp(.27, .52, v ** .8), fold = .02 * v * (i % 2 ? 1 : -1);
    rest.push([u * w, -v * 1.13, fold]); uv.push(i / (W - 1), 1 - v);
    if (!j) pins.push(V(sin(a) * (.2 - .02 * abs(u)), .218 + .02 * cos(a), -.03 - .115 * max(-.3, cos(a))));
  }
  const con = (a, b, k) => cons.push(a, b, hypot(rest[a][0] - rest[b][0], rest[a][1] - rest[b][1], rest[a][2] - rest[b][2]), k);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { if (i + 1 < W && j) con(id(i, j), id(i + 1, j), .9); if (j + 1 < H) con(id(i, j), id(i, j + 1), 1); if (i + 1 < W && j + 1 < H) { con(id(i, j), id(i + 1, j + 1), .35); con(id(i + 1, j), id(i, j + 1), .35); } if (j + 2 < H) con(id(i, j), id(i, j + 2), .25); if (i + 2 < W && j) con(id(i, j), id(i + 2, j), .12); }
  for (let j = 0; j + 1 < H; j++) for (let i = 0; i + 1 < W; i++) { const a = id(i, j), b = a + 1, c = a + W, d = c + 1; (i + j) % 2 ? idx.push(a, c, b, b, c, d) : idx.push(a, d, b, a, c, d); }
  const CN = cons.length / 4, CA = new Uint16Array(CN), CB = new Uint16Array(CN), CL = new Float32Array(CN), CK = new Float32Array(CN);
  for (let k = 0; k < CN; k++) { CA[k] = cons[k * 4]; CB[k] = cons[k * 4 + 1]; CL[k] = cons[k * 4 + 2]; CK[k] = cons[k * 4 + 3]; }
  const g = new THREE.BufferGeometry(), at = new THREE.BufferAttribute(new Float32Array(n * 3), 3); g.setAttribute('position', at); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3).fill(.57), 3));
  const mat = new THREE.MeshStandardMaterial({ map: cloakTexture(), side: THREE.DoubleSide, flatShading: true, roughness: .9 }), mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false;
  const caps = new Float32Array(16 * 7); let nc = 0, ready = false, time = 0; const pw = new Float32Array(W * 3), pp = new Float32Array(W * 3), v = V(), last = V(), inv = new THREE.Matrix4(), chestM = new THREE.Matrix4();
  function reset() { for (let i = 0; i < n; i++) { const r = rest[i], j = (i / W) | 0, a = i % W; v.copy(pins[a]); v.y += r[1]; v.x = lerp(v.x, r[0], min(1, j / 3)); v.z -= .05 + .12 * j / H; v.applyMatrix4(chestM); P[i * 3] = O[i * 3] = v.x; P[i * 3 + 1] = O[i * 3 + 1] = v.y; P[i * 3 + 2] = O[i * 3 + 2] = v.z; } for (let a = 0; a < W * 3; a++) pp[a] = P[a]; }
  return {
    mesh,
    begin(m) { chestM.copy(m); nc = 0; }, cap(a, b, r) { const k = nc++ * 7; caps[k] = a.x; caps[k + 1] = a.y; caps[k + 2] = a.z; caps[k + 3] = b.x - a.x; caps[k + 4] = b.y - a.y; caps[k + 5] = b.z - a.z; caps[k + 6] = r; },
    step(dt, ground, bodyInv) {
      v.setFromMatrixPosition(chestM); if (!ready || v.distanceToSquared(last) > 4) { reset(); ready = true; } last.copy(v);
      for (let i = 0; i < W; i++) { v.copy(pins[i]).applyMatrix4(chestM); pw[i * 3] = v.x; pw[i * 3 + 1] = v.y; pw[i * 3 + 2] = v.z; }
      const N = dt > 0 ? max(1, Math.ceil(dt / .0125)) : 0, h = dt / (N || 1), e = inv.copy(chestM).invert().elements, m = chestM.elements;
      for (let s = 1; s <= N; s++) {
        time += h; const f = s / N, wx = .5 * sin(time * 1.1) + .3 * sin(time * 2.7), wz = .4 * sin(time * .8 + 1), drag = 1 - exp(-1.9 * h);
        for (let i = 0; i < W * 3; i++) { P[i] = pp[i] + (pw[i] - pp[i]) * f; }
        for (let i = W; i < n; i++) {
          const k = i * 3, fl = 1 + .5 * sin(time * 9 + i * 1.7); let vx = clamp((P[k] - O[k]) / h, -16, 16), vy = clamp((P[k + 1] - O[k + 1]) / h, -16, 16), vz = clamp((P[k + 2] - O[k + 2]) / h, -16, 16);
          O[k] = P[k]; O[k + 1] = P[k + 1]; O[k + 2] = P[k + 2]; vx += (wx * fl - vx) * drag; vy += -vy * drag * .8 - 15 * h; vz += (wz * fl - vz) * drag;
          P[k] += vx * h; P[k + 1] += vy * h; P[k + 2] += vz * h;
        }
        for (let it = 0; it < 5; it++) {
          for (let c = 0; c < CN; c++) { const a = CA[c] * 3, b = CB[c] * 3, dx = P[b] - P[a], dy = P[b + 1] - P[a + 1], dz = P[b + 2] - P[a + 2], l = sqrt(dx * dx + dy * dy + dz * dz) || 1e-4; let q = (l - CL[c]) / l * CK[c]; if (CK[c] < .5 && l > CL[c]) q *= .5; const pa = CA[c] < W, pb = CB[c] < W; if (pa && pb) continue; const wa = pa ? 0 : pb ? 1 : .5, wb = pb ? 0 : pa ? 1 : .5; P[a] += dx * q * wa; P[a + 1] += dy * q * wa; P[a + 2] += dz * q * wa; P[b] -= dx * q * wb; P[b + 1] -= dy * q * wb; P[b + 2] -= dz * q * wb; }
          if (it < 2) continue;
          for (let i = W; i < n; i++) {
            const k = i * 3;
            for (let c = 0; c < nc; c++) { const j = c * 7, bx = caps[j + 3], by = caps[j + 4], bz = caps[j + 5], R = caps[j + 6], px = P[k] - caps[j], py = P[k + 1] - caps[j + 1], pz = P[k + 2] - caps[j + 2], t = clamp((px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz + 1e-6), 0, 1), dx = px - bx * t, dy = py - by * t, dz = pz - bz * t, d2 = dx * dx + dy * dy + dz * dz; if (d2 < R * R) { const d = sqrt(d2) || 1e-4, q = (R - d) / d * .8; P[k] += dx * q; P[k + 1] += dy * q; P[k + 2] += dz * q; } }
            if (i < W * 6) { // the quiver strap holds the upper part to the back
              const x = P[k], y = P[k + 1], z = P[k + 2], ly = e[1] * x + e[5] * y + e[9] * z + e[13]; if (ly > -.3) { const lz = e[2] * x + e[6] * y + e[10] * z + e[14], back = -.178 - .03 * clamp(-ly / .3, 0, 1), q = lz < back ? back - lz : lz > -.05 && i % W > 1 && i % W < W - 2 ? -.05 - lz : 0; if (q) { P[k] += m[8] * q; P[k + 1] += m[9] * q; P[k + 2] += m[10] * q; } }
            }
            if (P[k + 1] < ground + .02) { P[k + 1] = ground + .02; O[k] = lerp(O[k], P[k], .3); O[k + 2] = lerp(O[k + 2], P[k + 2], .3); }
          }
        }
      }
      pp.set(pw); const b = bodyInv.elements, A = at.array;
      for (let k = 0; k < n * 3; k += 3) { const x = P[k], y = P[k + 1], z = P[k + 2]; A[k] = b[0] * x + b[4] * y + b[8] * z + b[12]; A[k + 1] = b[1] * x + b[5] * y + b[9] * z + b[13]; A[k + 2] = b[2] * x + b[6] * y + b[10] * z + b[14]; }
      at.needsUpdate = true;
    }, P, n,
  };
}

// ---------------------------------------------------------------- poses
// bp br: whole body offset / rotation; hp hr: pelvis offset / rotation; cr hd: chest / head rotation (absolute, order XYZ)
// fl fr: foot x, lift, z, yaw, pitch (+ = heel up), knee-out; rp ro rd ru: right fist position (from the shoulder line), elbow
// direction, weapon axis, flat-of-blade normal; lp.. likewise; hold/sh: left hand on the right-hand weapon at distance sh;
// grip: where the spear is held; str: right hand on the bow string; pull: string pull; gnd: rest the lowest joint on the ground
const F = { bp: [0, 3], br: [3, 3], hp: [6, 3], hr: [9, 3], cr: [12, 3], hd: [15, 3], fl: [18, 6], fr: [24, 6], rp: [30, 3], ro: [33, 3], rd: [36, 3], ru: [39, 3], lp: [42, 3], lo: [45, 3], ld: [48, 3], lu: [51, 3], hold: [54, 1], sh: [55, 1], grip: [56, 1], str: [57, 1], pull: [58, 1], gnd: [59, 1] };
const NP = 60, LOW = [0, 12], LEG = [18, 30];
function pose(base, o = {}) { const p = new Float32Array(NP); if (base) p.set(base); for (const k in o) { const [i, n] = F[k]; if (n === 1) p[i] = o[k]; else for (let j = 0; j < o[k].length; j++) p[i + j] = o[k][j]; } return p; }
const put = (p, k, a, b, c, d, e, f) => { const i = F[k][0]; p[i] = a; if (b !== undefined) { p[i + 1] = b; p[i + 2] = c; } if (d !== undefined) { p[i + 3] = d; p[i + 4] = e; p[i + 5] = f; } };
const mixTo = (p, q, w, a = 0, b = NP) => { for (let i = a; i < b; i++) p[i] += (q[i] - p[i]) * w; };
/** keys: [time, pose, ...]; smooth curve through all of them */
function sample(keys, t, out) {
  const n = keys.length / 2; t = clamp(t, 0, 1); let i = 0; while (i < n - 2 && t > keys[(i + 1) * 2]) i++;
  const t1 = keys[i * 2], t2 = keys[i * 2 + 2], h = t2 - t1, u = clamp((t - t1) / h, 0, 1), P1 = keys[i * 2 + 1], P2 = keys[i * 2 + 3], P0 = i ? keys[i * 2 - 1] : P1, P3 = i < n - 2 ? keys[i * 2 + 5] : P2, a0 = i ? t2 - keys[i * 2 - 2] : 1, a3 = i < n - 2 ? keys[i * 2 + 4] - t1 : 1;
  const u2 = u * u, u3 = u2 * u, h1 = 2 * u3 - 3 * u2 + 1, h2 = 1 - h1, g1 = (u3 - 2 * u2 + u) * h, g2 = (u3 - u2) * h;
  for (let k = 0; k < NP; k++) out[k] = P1[k] * h1 + P2[k] * h2 + (i ? (P2[k] - P0[k]) / a0 : 0) * g1 + (i < n - 2 ? (P3[k] - P1[k]) / a3 : 0) * g2;
  return out;
}
const STAND = pose(null, { fl: [.13, 0, .06, .25, 0, .1], fr: [-.13, 0, -.05, -.4, 0, .1], hp: [0, -.012, 0], ro: [-.45, -.3, -1], lo: [.45, -.3, -1], rd: [0, .2, 1], ru: [1, 0, 0], ld: [0, .1, 1], lu: [1, 0, 0], rp: [-.3, -.56, .06], lp: [.31, -.56, .06] });
const RELAX = {
  sword: pose(STAND, { cr: [.02, -.06, .02], hr: [0, .05, -.03], rp: [-.33, -.52, .12], rd: [-.22, -.5, .82], ru: [1, 0, .2], lp: [.27, -.47, .13], ld: [-.2, .2, 1] }),
  spear: pose(STAND, { cr: [0, -.08, .02], hr: [0, .05, -.04], rp: [-.42, -.17, .24], rd: [-.02, 1, -.02], ro: [-.7, -1, -.2], grip: .02, lp: [.3, -.55, .05] }),
  bow: pose(STAND, { cr: [.02, .06, -.02], hr: [0, -.05, .03], lp: [.36, -.5, .16], ld: [.1, .86, .5], lu: [1, -.05, -.1], rp: [-.3, -.55, .06] }),
};
const WIDE = pose(STAND, { fl: [.16, 0, .26, .1, 0, .15], fr: [-.17, 0, -.24, -.65, .12, .15], hp: [0, -.085, 0] });
const GUARD = {
  sword: pose(WIDE, { hr: [.04, -.35, 0], cr: [.1, -.35, 0], rp: [-.29, -.27, .33], rd: [.16, .72, .62], ro: [-.7, -.8, -.4], lp: [.2, -.24, .36], ld: [-.5, .8, .3], lo: [.6, -1, -.3] }),
  spear: pose(WIDE, { hr: [.05, -.55, 0], cr: [.12, -.75, 0], rp: [-.26, -.4, -.1], rd: [.16, .1, 1], ro: [-.8, -.1, -.9], lo: [.6, -1, 0], hold: 1, sh: .56, grip: -.62, lp: [-.1, -.33, .45] }),
  bow: pose(WIDE, { hr: [.03, -.35, 0], cr: [.05, -.45, 0], lp: [.25, -.36, .4], ld: [.12, .85, .3], lo: [.7, -1, 0], rp: [-.16, -.34, .26], rd: [.2, .4, .9] }),
};
const FENCE = GUARD.sword, SG = GUARD.spear;
// slashes: the flat of the blade faces up, so the edge leads along the arc
const A_ = {};
A_.slash1 = [0, pose(FENCE, { cr: [.05, -.6, -.05], rp: [-.42, -.02, .16], rd: [-.45, .75, .1], ru: [.4, 1, 0] }),
  .19, pose(FENCE, { hp: [-.04, -.07, -.06], hr: [0, -.7, 0], cr: [-.03, -1.0, -.1], rp: [-.5, .16, -.14], rd: [-.5, .62, -.6], ru: [.3, .8, .2], ro: [-.8, -.7, -.3], lp: [.16, -.1, .45], fl: [.13, .05, .2, 0, -.2, .1] }),
  .3, pose(FENCE, { hp: [0, -.1, .02], hr: [.05, -.35, 0], cr: [.08, -.6, 0], rp: [-.56, .03, .22], rd: [-1, .22, .02], ru: [.15, 1, 0], ro: [-.5, -1, -.4], lp: [.26, -.2, .3], fl: [.14, .03, .36, 0, -.1, .1] }),
  .425, pose(FENCE, { hp: [.02, -.14, .1], hr: [.1, .05, 0], cr: [.2, .1, .05], rp: [-.12, -.12, .6], rd: [-.12, -.02, 1], ru: [.2, 1, 0], ro: [-.6, -1, 0], lp: [.36, -.28, .02], fl: [.15, 0, .46, 0, 0, .1], fr: [-.15, 0, -.32, -.6, .45, .1] }),
  .55, pose(FENCE, { hp: [.04, -.15, .12], hr: [.12, .4, 0], cr: [.25, .7, .05], rp: [.3, -.27, .42], rd: [.95, -.2, .32], ru: [.2, 1, 0], ro: [-.5, -.8, .5], lp: [.4, -.3, -.12], fl: [.15, 0, .46, 0, 0, .1], fr: [-.15, 0, -.32, -.6, .7, .1] }),
  .74, pose(FENCE, { hp: [.03, -.13, .1], hr: [.1, .4, 0], cr: [.2, .8, .02], rp: [.3, -.25, .28], rd: [.85, .1, -.4], ru: [.1, 1, 0], ro: [-.4, -.8, .6], lp: [.38, -.32, -.1], fl: [.15, 0, .44, 0, 0, .1], fr: [-.15, 0, -.3, -.6, .6, .1] }),
  1, pose(FENCE, { cr: [.12, .1, 0], rp: [-.05, -.26, .42], rd: [.4, .6, .5], ru: [.6, .5, 0] })];
A_.slash2 = [0, pose(FENCE, { cr: [.15, .7, 0], hr: [.08, .35, 0], rp: [.22, -.18, .36], rd: [.85, .25, -.3], ru: [.1, 1, 0], ro: [-.4, -.8, .5] }),
  .17, pose(FENCE, { hp: [.03, -.12, -.02], hr: [.06, .5, 0], cr: [.12, .95, -.05], rp: [.26, -.1, .26], rd: [.68, .3, -.65], ru: [-.1, 1, 0], ro: [-.3, -.8, .6], lp: [.4, -.3, -.1], fr: [-.15, .05, .1, -.2, .1, .1], fl: [.15, 0, .1, .3, .1, .1] }),
  .28, pose(FENCE, { hp: [.02, -.13, .05], hr: [.08, .3, 0], cr: [.18, .7, 0], rp: [.3, -.12, .42], rd: [.98, .08, .16], ru: [-.1, 1, 0], ro: [-.3, -1, .4], lp: [.4, -.3, -.1], fr: [-.15, .04, .32, -.1, -.15, .1], fl: [.16, 0, -.16, .5, .3, .1] }),
  .415, pose(FENCE, { hp: [0, -.15, .1], hr: [.1, -.1, 0], cr: [.18, .1, 0], rp: [-.1, -.08, .62], rd: [.05, .04, 1], ru: [-.15, 1, 0], ro: [-.7, -1, 0], lp: [.36, -.3, .02], fr: [-.15, 0, .44, -.1, 0, .1], fl: [.16, 0, -.28, .6, .5, .1] }),
  .55, pose(FENCE, { hp: [-.03, -.14, .1], hr: [.08, -.4, 0], cr: [.12, -.55, -.05], rp: [-.55, .0, .28], rd: [-.95, .14, .22], ru: [-.15, 1, 0], ro: [-.5, -1, -.3], lp: [.32, -.2, .22], fr: [-.15, 0, .44, -.1, 0, .1], fl: [.16, 0, -.28, .6, .6, .1] }),
  .74, pose(FENCE, { hp: [-.03, -.12, .08], hr: [.05, -.45, 0], cr: [.08, -.75, -.05], rp: [-.56, .02, .02], rd: [-.78, .3, -.5], ru: [-.1, 1, 0], ro: [-.5, -1, -.3], lp: [.28, -.2, .28], fr: [-.15, 0, .42, -.1, 0, .1], fl: [.16, 0, -.26, .6, .5, .1] }),
  1, pose(FENCE, { cr: [.08, -.45, 0], rp: [-.42, -.15, .2], rd: [-.2, .8, .3], ru: [.7, .5, 0], fr: [-.16, 0, .22, -.1, 0, .1], fl: [.16, 0, -.2, .5, .1, .1] })];
A_.slash3 = [0, pose(FENCE, { rp: [-.3, -.02, .3], rd: [-.1, .9, .1], hold: .5, sh: -.1 }),
  .22, pose(FENCE, { hp: [0, -.13, -.1], hr: [-.05, -.3, 0], cr: [-.22, -.3, 0], hd: [-.1, 0, 0], rp: [-.12, .4, .0], rd: [-.05, .35, -.9], ro: [-1, .1, .5], lo: [1, .1, .6], hold: 1, sh: -.1, fr: [-.15, .03, .0, -.3, .2, .1], fl: [.16, 0, .12, .1, 0, .1] }),
  .36, pose(FENCE, { hp: [0, .02, .06], hr: [-.05, -.1, 0], cr: [-.2, -.15, 0], hd: [0, 0, 0], rp: [-.1, .47, .1], rd: [-.02, .5, -.85], ro: [-1, .1, .5], lo: [1, .1, .6], hold: 1, sh: -.1, fr: [-.14, .16, .32, 0, -.1, .1], fl: [.15, 0, -.18, .2, .8, .1] }),
  .47, pose(FENCE, { hp: [0, -.06, .16], hr: [.12, .1, 0], cr: [.2, .1, 0], hd: [.1, 0, 0], rp: [-.07, .22, .54], rd: [0, .62, .78], ro: [-1, -.4, .1], lo: [1, -.4, .1], hold: 1, sh: -.1, fr: [-.14, .05, .52, 0, -.2, .1], fl: [.15, 0, -.28, .3, .8, .1] }),
  .58, pose(FENCE, { hp: [0, -.24, .22], hr: [.3, .15, 0], cr: [.6, .15, 0], hd: [.25, 0, 0], rp: [-.03, -.3, .56], rd: [.02, -.3, .95], ro: [-1, -.4, -.2], lo: [1, -.4, -.2], hold: 1, sh: -.1, fr: [-.15, 0, .6, 0, 0, .2], fl: [.15, 0, -.36, .3, .9, .1] }),
  .68, pose(FENCE, { hp: [0, -.29, .22], hr: [.35, .15, 0], cr: [.72, .15, 0], hd: [.3, 0, 0], rp: [-.02, -.42, .44], rd: [.04, -.58, .8], ro: [-1, -.3, -.3], lo: [1, -.3, -.3], hold: 1, sh: -.1, fr: [-.15, 0, .6, 0, 0, .2], fl: [.15, 0, -.36, .3, .95, .1] }),
  .84, pose(FENCE, { hp: [0, -.26, .2], hr: [.3, .1, 0], cr: [.6, .1, 0], hd: [.2, 0, 0], rp: [-.04, -.42, .42], rd: [.04, -.42, .9], ro: [-1, -.3, -.3], lo: [1, -.3, -.3], hold: 1, sh: -.1, fr: [-.15, 0, .58, 0, 0, .2], fl: [.15, 0, -.34, .3, .9, .1] }),
  1, pose(FENCE, { hp: [0, -.12, .04], fr: [-.16, 0, .24, -.1, 0, .1], fl: [.16, 0, -.2, .4, .15, .1], cr: [.15, 0, 0], hr: [.05, 0, 0] })];
const LOWCUT = { ru: [0, 1, .05], ro: [-.3, 1, -.8], lo: [.8, -.3, -.6], lp: [.44, -.1, -.1], ld: [.5, .3, .5] };
A_.hamstring = [0, pose(FENCE, { hp: [0, -.14, 0], rp: [-.45, -.3, .05], rd: [-.8, .1, -.1], ru: [0, 1, 0] }),
  .2, pose(FENCE, { ...LOWCUT, br: [0, -.55, 0], hp: [0, -.34, -.06], hr: [.25, -.2, 0], cr: [.45, -.55, .05], hd: [.0, .45, 0], rp: [-.46, -.36, -.22], rd: [-.45, -.02, -.9], fl: [.2, 0, .28, .1, 0, .3], fr: [-.2, 0, -.26, -.6, .4, .3] }),
  .36, pose(FENCE, { ...LOWCUT, br: [0, .35, 0], hp: [0, -.42, .06], hr: [.35, -.1, 0], cr: [.62, -.35, .1], hd: [.15, .1, 0], rp: [-.54, -.36, -.06], rd: [-.89, -.1, -.45], fl: [.2, 0, .46, .1, 0, .3], fr: [-.2, 0, -.36, -.6, .8, .3] }),
  .49, pose(FENCE, { ...LOWCUT, br: [0, 1.57, 0], hp: [-.03, -.44, .04], hr: [.35, -.1, 0], cr: [.62, -.25, .15], hd: [.15, -.5, 0], rp: [-.6, -.33, .08], rd: [-1, -.12, .02], fl: [.26, 0, .3, .1, .2, .3], fr: [-.28, 0, -.24, -.3, .6, .3] }),
  .62, pose(FENCE, { ...LOWCUT, br: [0, 2.95, 0], hp: [-.02, -.42, .02], hr: [.3, -.1, 0], cr: [.55, -.1, .12], hd: [.1, .7, 0], rp: [-.58, -.3, .16], rd: [-.95, -.08, .3], fl: [.24, 0, .16, .2, .4, .3], fr: [-.27, .02, .02, -.2, .2, .3] }),
  .78, pose(FENCE, { ...LOWCUT, br: [0, 5.1, 0], hp: [0, -.36, 0], hr: [.22, 0, 0], cr: [.4, 0, .05], hd: [.05, .6, 0], rp: [-.55, -.22, .22], rd: [-.85, .05, .5], fl: [.2, 0, .2, .2, .3, .3], fr: [-.24, .03, -.14, -.3, .3, .3] }),
  .9, pose(FENCE, { ...LOWCUT, br: [0, 6.2, 0], hp: [0, -.28, 0], hr: [.15, -.1, 0], cr: [.3, -.1, 0], hd: [.05, 0, 0], rp: [-.48, -.2, .3], rd: [-.6, .15, .7], ru: [.2, .8, 0], fl: [.18, 0, .3, .1, 0, .2], fr: [-.2, 0, -.26, -.5, .4, .2] }),
  1, pose(FENCE, { br: [0, 2 * PI, 0], hp: [0, -.14, 0] })];
A_.thrust1 = [0, pose(SG),
  .2, pose(SG, { hp: [-.02, -.13, -.13], hr: [.02, -.75, 0], cr: [.02, -1.05, 0], rp: [-.22, -.32, -.34], rd: [.1, .1, 1], sh: .6, grip: -.6, fl: [.15, .05, .2, 0, -.2, .1] }),
  .33, pose(SG, { hp: [0, -.13, .02], hr: [.08, -.6, 0], cr: [.12, -.85, 0], rp: [-.25, -.26, -.16], rd: [.08, .1, 1], sh: .56, grip: -.62, fl: [.15, .06, .44, 0, -.25, .1] }),
  .47, pose(SG, { hp: [.02, -.2, .2], hr: [.2, .0, 0], cr: [.25, .2, 0], rp: [-.1, -.12, .52], rd: [0, .07, 1], ro: [-.8, -.6, -.2], lo: [.8, -1, 0], sh: .13, grip: -.72, fl: [.15, 0, .62, 0, 0, .1], fr: [-.16, 0, -.4, -.6, .7, .1] }),
  .56, pose(SG, { hp: [.02, -.22, .22], hr: [.22, .05, 0], cr: [.28, .32, 0], rp: [-.08, -.1, .57], rd: [0, .06, 1], ro: [-.8, -.6, -.2], lo: [.8, -1, 0], sh: .12, grip: -.74, fl: [.15, 0, .62, 0, 0, .1], fr: [-.16, 0, -.4, -.6, .75, .1] }),
  .74, pose(SG, { hp: [0, -.16, .1], hr: [.12, -.3, 0], cr: [.18, -.4, 0], rp: [-.24, -.32, .12], rd: [.08, .1, 1], sh: .42, grip: -.66, fl: [.15, 0, .5, 0, 0, .1], fr: [-.16, 0, -.34, -.6, .5, .1] }),
  1, pose(SG)];
A_.thrust2 = [0, pose(SG),
  .22, pose(SG, { hp: [-.03, -.24, -.12], hr: [.12, -.75, 0], cr: [.22, -1.05, .05], hd: [-.15, 0, 0], rp: [-.24, -.46, -.26], rd: [.1, .32, .95], sh: .58, fr: [-.17, 0, -.24, -.65, .2, .2], fl: [.16, 0, .24, .1, 0, .2] }),
  .37, pose(SG, { hp: [0, -.18, .04], hr: [.1, -.45, 0], cr: [.1, -.7, 0], hd: [-.2, 0, 0], rp: [-.26, -.32, .02], rd: [.06, .36, .93], sh: .54, fr: [-.15, .1, .16, -.2, .1, .1], fl: [.16, 0, .1, .2, .1, .2] }),
  .5, pose(SG, { hp: [0, -.12, .24], hr: [.1, .15, 0], cr: [.02, .3, 0], hd: [-.28, 0, 0], rp: [-.1, .14, .54], rd: [0, .4, .92], ro: [-1, -.6, 0], lo: [1, -.8, .1], sh: .14, grip: -.76, fr: [-.15, 0, .6, 0, 0, .1], fl: [.15, 0, -.26, .4, .7, .1] }),
  .6, pose(SG, { hp: [0, -.12, .27], hr: [.12, .2, 0], cr: [.02, .42, 0], hd: [-.28, 0, 0], rp: [-.08, .18, .57], rd: [0, .4, .92], ro: [-1, -.6, 0], lo: [1, -.8, .1], sh: .13, grip: -.78, fr: [-.15, 0, .6, 0, 0, .1], fl: [.15, 0, -.26, .4, .85, .1] }),
  .8, pose(SG, { hp: [0, -.14, .12], hr: [.08, -.2, 0], cr: [.1, -.3, 0], hd: [-.1, 0, 0], rp: [-.24, -.25, .16], rd: [.08, .2, .97], sh: .42, grip: -.66, fr: [-.15, 0, .4, -.1, 0, .1], fl: [.16, 0, -.24, .4, .4, .1] }),
  1, pose(SG, { fr: [-.16, 0, .22, -.1, 0, .1], fl: [.16, 0, -.2, .4, .15, .1] })];
// spear drawn back over the shoulder (level aim); the aim pitch is applied afterwards
const HURL0 = pose(WIDE, { hr: [0, -.5, 0], cr: [0, -.75, .05], rp: [-.27, .16, .02], rd: [.05, .0, 1], ro: [-1, -.55, -.35], lp: [.16, -.02, .56], lo: [.6, -1, 0], ld: [-.6, .8, .2], grip: -.05 });
const HURL1 = pose(HURL0, { hp: [0, -.12, -.1], hr: [-.04, -.75, 0], cr: [-.1, -1.15, .08], rp: [-.3, .2, -.32], rd: [.06, .03, 1], ro: [-1, -.7, -.1], lp: [.08, .03, .62], fl: [.14, 0, .34, 0, -.1, .1], fr: [-.16, 0, -.3, -.8, .1, .2] });
A_.throw = [0, HURL1, .22, pose(HURL1, { hp: [0, -.12, .08], hr: [.08, -.2, 0], cr: [.05, -.45, 0], rp: [-.34, .24, .0], ro: [-1, -.2, .3], lp: [.26, -.1, .42], fl: [.14, .03, .46, 0, -.15, .1] }),
  .4, pose(HURL1, { hp: [.02, -.15, .18], hr: [.18, .2, 0], cr: [.25, .3, 0], rp: [-.17, .24, .52], rd: [0, 0, 1], ro: [-1, -.5, 0], lp: [.38, -.25, .1], fl: [.15, 0, .52, 0, 0, .1], fr: [-.15, 0, -.28, -.5, .7, .1] }),
  .58, pose(HURL1, { hp: [.03, -.2, .22], hr: [.28, .4, 0], cr: [.5, .7, 0], rp: [.08, -.22, .52], rd: [.2, -.5, .8], ro: [-1, -.6, 0], lp: [.4, -.3, -.12], fl: [.15, 0, .52, 0, 0, .1], fr: [-.15, .04, -.2, -.4, .9, .1] }),
  .76, pose(HURL1, { hp: [.02, -.18, .18], hr: [.2, .4, 0], cr: [.4, .7, 0], rp: [.1, -.42, .36], rd: [.3, -.6, .6], ro: [-1, -.6, 0], lp: [.4, -.35, -.1], fl: [.15, 0, .48, 0, 0, .1], fr: [-.15, 0, .02, -.2, .3, .1] }), 1, pose(FENCE, { fr: [-.16, 0, .02, -.3, 0, .1], hp: [0, -.06, .04], cr: [.1, .1, 0], hr: [.05, 0, 0] })];
const HURT = [0, STAND, .22, pose(STAND, { hp: [0, -.1, -.14], hr: [-.15, .2, .05], cr: [-.3, .45, .14], hd: [.25, .3, .15], rp: [-.42, -.18, .3], lp: [.42, -.12, .3], rd: [-.4, .6, .6], ld: [.3, .7, .3], lo: [1, -.4, -.4], ro: [-1, -.4, -.4], fr: [-.17, 0, -.36, -.6, 0, .1], fl: [.14, .02, .1, .2, -.2, .1] }),
  .55, pose(STAND, { hp: [0, -.12, -.08], hr: [.1, .1, 0], cr: [.25, .15, .05], hd: [.3, .1, 0], rp: [-.34, -.32, .3], lp: [.3, -.3, .32], rd: [-.1, .5, .8], ld: [0, .7, .5], fr: [-.17, 0, -.3, -.6, 0, .1] }), 1, STAND];
const DRINK = [0, STAND, .3, pose(STAND, { cr: [-.05, .1, 0], hd: [-.12, .05, 0], lp: [.12, -.02, .26], lo: [1, -.7, .1], ld: [-.38, .5, -.25], lu: [.6, 0, 1] }), .5, pose(STAND, { cr: [-.16, .1, 0], hd: [-.5, .05, 0], lp: [.07, .17, .2], lo: [1, -.4, .1], ld: [-.42, -.35, -.6], lu: [.8, 0, -.4] }), .76, pose(STAND, { cr: [-.18, .1, 0], hd: [-.55, .05, 0], lp: [.06, .19, .19], lo: [1, -.35, .1], ld: [-.42, -.45, -.55], lu: [.8, 0, -.4] }), .9, pose(STAND, { cr: [.02, .05, 0], hd: [.02, 0, 0], lp: [.26, -.22, .28], ld: [-.2, .8, .2] }), 1, STAND];
const PICKUP = [0, STAND, .42, pose(STAND, { hp: [0, -.42, -.02], hr: [.55, -.1, 0], cr: [1.0, .2, -.1], hd: [.7, 0, 0], rp: [-.22, -.52, .22], rd: [-.3, .1, 1], ro: [-.8, .2, -.8], lp: [.3, -.42, .16], lo: [.8, .2, -.6], fl: [.15, 0, .26, .1, 0, .3], fr: [-.16, 0, -.2, -.3, .5, .2] }), .6, pose(STAND, { hp: [0, -.36, 0], hr: [.45, -.05, 0], cr: [.8, .1, -.05], hd: [.5, 0, 0], rp: [-.28, -.45, .24], rd: [-.1, .15, 1], ro: [-.8, .1, -.8], lp: [.3, -.42, .16], fl: [.15, 0, .26, .1, 0, .3], fr: [-.16, 0, -.2, -.3, .4, .2] }), 1, STAND];
const LIMP = { hold: 0, str: 0, pull: 0 };
const DIE = [0, pose(STAND, LIMP), .14, pose(STAND, { ...LIMP, hp: [0, -.08, -.1], hr: [-.12, .15, 0], cr: [-.3, .3, .1], hd: [-.25, .2, .1], rp: [-.44, -.2, .22], lp: [.42, -.2, .24], rd: [-.4, .2, .8], fr: [-.16, 0, -.24, -.4, 0, .1] }),
  .38, pose(STAND, { ...LIMP, hp: [0, -.47, .06], hr: [.05, .05, .03], cr: [.28, .05, .08], hd: [.5, .1, .1], rp: [-.33, -.5, .14], lp: [.3, -.5, .16], rd: [-.5, -.1, .8], fl: [.13, .02, -.36, .1, 1.25, .1], fr: [-.13, .02, -.38, -.1, 1.25, .1], gnd: 1 }),
  .52, pose(STAND, { ...LIMP, hp: [.01, -.49, .1], hr: [.12, .05, .04], cr: [.42, .05, .1], hd: [.7, .1, .1], rp: [-.34, -.5, .16], lp: [.3, -.5, .18], rd: [-.6, -.05, .8], fl: [.13, .02, -.36, .1, 1.3, .1], fr: [-.13, .02, -.38, -.1, 1.3, .1], gnd: 1 }),
  .74, pose(STAND, { ...LIMP, hp: [.02, -.74, .3], hr: [1.25, .05, .02], cr: [1.36, .05, .05], hd: [1.0, .4, 0], rp: [-.42, -.08, .3], lp: [.4, -.1, .3], ro: [-1, .4, -.3], lo: [1, .4, -.3], rd: [-.8, 0, .7], ld: [.6, 0, .8], ru: [0, 1, 0], fl: [.15, 0, -.58, .2, 1.4, .1], fr: [-.14, 0, -.62, -.2, 1.4, .1], gnd: 1 }),
  .82, pose(STAND, { ...LIMP, hp: [.02, -.83, .34], hr: [1.52, .04, 0], cr: [1.57, .05, 0], hd: [1.45, 1.0, 0], rp: [-.5, -.1, .3], lp: [.36, -.1, .44], ro: [-1, .3, -.3], lo: [1, .3, -.3], rd: [-.9, .02, .5], ld: [.4, 0, .9], ru: [0, 1, 0], fl: [.17, -.08, -.7, .3, 1.45, .1], fr: [-.16, -.08, -.76, -.3, 1.45, .1], gnd: 1 }),
  1, pose(STAND, { ...LIMP, hp: [.02, -.835, .34], hr: [1.54, .04, 0], cr: [1.57, .05, 0], hd: [1.5, 1.05, 0], rp: [-.5, -.1, .32], lp: [.34, -.1, .46], ro: [-1, .3, -.3], lo: [1, .3, -.3], rd: [-.9, .02, .5], ld: [.4, 0, .9], ru: [0, 1, 0], fl: [.17, -.08, -.7, .3, 1.45, .1], fr: [-.16, -.08, -.76, -.3, 1.45, .1], gnd: 1 })];
const TUCK = { hold: 0, str: 0, pull: 0, gnd: 1, hp: [0, -.3, -.16], hr: [.5, 0, 0], cr: [1.25, 0, 0], hd: [1.75, 0, 0], fl: [.12, .27, .14, 0, .3, .25], fr: [-.12, .25, .07, 0, .3, .25], lp: [.24, -.42, .26], lo: [1, .2, .2], ld: [-.3, .2, .8], rp: [-.26, -.4, .24], ro: [-1, .2, .2], rd: [-.75, .15, .6], ru: [0, 1, 0], grip: 0 };
const ROLL = [0, pose(WIDE, { ...LIMP, br: [.1, 0, 0], cr: [.5, 0, 0], hr: [.3, 0, 0], hp: [0, -.2, .05], gnd: 1 }), .15, pose(STAND, { ...TUCK, br: [.85, 0, 0], lp: [.22, -.5, .42], rp: [-.26, -.46, .4], lo: [1, -.2, .2], ro: [-1, -.2, .2] }), .4, pose(STAND, { ...TUCK, br: [3.0, 0, 0] }), .68, pose(STAND, { ...TUCK, br: [5.35, 0, 0] }),
  .84, pose(WIDE, { ...LIMP, br: [6.2, 0, 0], hp: [0, -.36, -.02], hr: [.35, 0, 0], cr: [.6, 0, 0], hd: [.1, 0, 0], gnd: 1 }), 1, pose(WIDE, { ...LIMP, br: [2 * PI, 0, 0], hp: [0, -.14, 0], hr: [.12, 0, 0], cr: [.25, 0, 0] })];
const UPPER = new Set(['drink', 'hurt', 'shoot', 'pickup', 'throw']); // legs may keep walking

// Troy: loops driven by distance. s.t is the phase; advance it by metres / CRAWL_STRIDE or metres / CLIMB_STEP and hands and knees do not slip.
export const CRAWL_STRIDE = .66, CLIMB_STEP = .5, ROPE_AHEAD = .3; // the rope hangs ROPE_AHEAD in front of the root while climbing
const LOOPS = new Set(['crawl', 'climb', 'hush']), LOOP_DUTY = .62;
/** one hand or knee: place along the travel (-.5 .. .5) and lift (0 .. 1) at phase u */
function gait(u, out) { u -= Math.floor(u); if (u < LOOP_DUTY) { out[0] = .5 - u / LOOP_DUTY; out[1] = 0; } else { const k = (u - LOOP_DUTY) / (1 - LOOP_DUTY); out[0] = smooth(k) - .5; out[1] = sin(PI * k) ** 1.3; } return out; }

export const HUSH_MOUTH = [-.5, .7, .42]; // where the hand is in the action 'hush', from the root
const SNEAK_DROP = .27;
// From behind: step in, left hand over the mouth, one short thrust (t .45), and let him down without a sound. The man stands about .6 m ahead.
const TAKEDOWN = [0, pose(FENCE, { hp: [0, -.3, -.06], hr: [.25, 0, 0], cr: [.5, 0, 0], hd: [.1, 0, 0], rp: [-.34, -.36, .05], rd: [.1, .1, 1], lp: [.25, -.25, .3] }),
  .22, pose(FENCE, { hp: [0, -.1, .1], hr: [.1, -.2, 0], cr: [.12, -.25, 0], hd: [.05, 0, 0], lp: [.1, .1, .5], lo: [1, -.3, -.1], ld: [-.9, .3, .1], lu: [0, 0, 1], rp: [-.36, -.32, -.16], rd: [.12, .2, 1], ro: [-.6, -.3, -1], fl: [.15, .04, .32, 0, -.1, .1] }),
  .36, pose(FENCE, { hp: [0, -.08, .18], hr: [.05, -.3, 0], cr: [.02, -.4, 0], hd: [.1, .1, 0], lp: [.03, .13, .43], lo: [1, -.3, -.1], ld: [-1, .25, 0], lu: [0, 0, 1], rp: [-.34, -.3, -.2], rd: [.16, .25, 1], ro: [-.6, -.3, -1], fl: [.15, 0, .42, 0, 0, .1] }),
  .45, pose(FENCE, { hp: [0, -.1, .22], hr: [.08, .15, 0], cr: [.06, .2, 0], hd: [.15, -.1, .1], lp: [.0, .12, .37], lo: [1, -.3, -.1], ld: [-1, .25, 0], lu: [0, 0, 1], rp: [-.16, -.26, .22], rd: [.14, .3, 1], ro: [-.8, -.5, -.6], fl: [.15, 0, .42, 0, 0, .1], fr: [-.16, 0, -.24, -.5, .5, .1] }),
  .6, pose(FENCE, { hp: [0, -.16, .18], hr: [.1, .1, 0], cr: [.12, .15, 0], hd: [.25, -.1, .1], lp: [.02, .06, .38], lo: [1, -.4, -.1], ld: [-1, .2, 0], lu: [0, 0, 1], rp: [-.17, -.28, .2], rd: [.14, .25, 1], ro: [-.8, -.5, -.6], fl: [.15, 0, .42, 0, 0, .1], fr: [-.16, 0, -.24, -.5, .5, .1] }),
  .82, pose(FENCE, { hp: [0, -.42, .06], hr: [.4, 0, 0], cr: [.75, .05, 0], hd: [.5, 0, 0], lp: [.12, -.34, .44], lo: [1, -.3, -.4], ld: [-.8, .2, .5], rp: [-.34, -.34, .1], rd: [-.1, .0, 1], ro: [-.8, -.3, -.8], fl: [.16, 0, .36, 0, 0, .2], fr: [-.16, 0, -.28, -.4, .7, .2] }),
  1, pose(FENCE, { hp: [0, -.33, -.04], hr: [.28, 0, 0], cr: [.52, 0, 0], hd: [.1, 0, 0], rp: [-.34, -.36, .1], rd: [.12, .12, 1], lp: [.3, -.34, .3] })];

// ---------------------------------------------------------------- the model
export function createHeroModel() {
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body); root.name = 'Odysseus';
  const soft = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: .82 }), metal = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: .36, metalness: .42 });
  const cloak = createCloak(), mats = [soft, metal, cloak.mesh.material];
  const bones = BIND.map(p => { const b = new THREE.Bone(); b.position.set(...p); body.add(b); return b; });
  Object.keys(B).forEach(k => { bones[B[k]].name = k; });
  body.updateMatrixWorld(true); const skel = new THREE.Skeleton(bones), skinned = buildBody().map((g, i) => { const m = new THREE.SkinnedMesh(g, i ? metal : soft); m.bind(skel, new THREE.Matrix4()); m.frustumCulled = false; body.add(m); return m; });
  const mk = (g, m) => { const o = new THREE.Mesh(g, m); body.add(o); return o; };
  const sword = mk(buildSword(), metal), spear = mk(buildSpear(), metal), arrow = mk(buildArrow(), soft), skin = mk(buildSkin(), soft), bow = createBow(soft); body.add(bow.mesh, cloak.mesh); skin.visible = arrow.visible = false;
  body.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  const nodes = { sword, spear, bow: bow.mesh };
  const W = { sword: 1, spear: 0, bow: 0 }; // 1 = in the hand, 0 = worn
  const STOW = { // on the back, in chest space
    spear: { p: V(-.02, .13, -.338), y: V(-.5, .86, -.05).normalize(), x: V(.86, .5, 0) }, bow: { p: V(.03, .0, -.348), y: V(.6, .8, .03).normalize(), x: V(0, 0, -1) },
  };
  for (const k in STOW) STOW[k].q = basisQ(Q(), STOW[k].y, STOW[k].x); const STOW_LOW = { // crawling and climbing: long things lie flat along the spine
    crawl: { spear: { p: V(.165, -.03, -.21), y: V(-.02, .949, .315).normalize(), x: V(1, 0, 0) }, bow: { p: V(.0, -.12, -.235), y: V(.22, .97, -.03).normalize(), x: V(0, 0, -1) } },
    climb: { spear: { p: V(.12, .1, -.235), y: V(-.1, .99, .0).normalize(), x: V(1, 0, 0) }, bow: { p: V(.0, .02, -.26), y: V(.35, .93, .0).normalize(), x: V(0, 0, -1) } },
  };
  for (const a in STOW_LOW) for (const k in STOW_LOW[a]) STOW_LOW[a][k].q = basisQ(Q(), STOW_LOW[a][k].y, STOW_LOW[a][k].x);
  let lowW = 0, lowKind = 'crawl'; const lowMix = { p: V(), q: Q() };
  const stow = k => { if (lowW <= 0) return STOW[k]; const b = STOW_LOW[lowKind][k], w = smooth(lowW); lowMix.p.lerpVectors(STOW[k].p, b.p, w); lowMix.q.slerpQuaternions(STOW[k].q, b.q, w); return lowMix; };
  const SHEATH = { p: V(), q: basisQ(Q(), SCAB.y, SCAB.x) };

  let weapon = 'sword', spearIn = true, first = true, prevKey = '', prevT = 0, invT = 1, invLen = .15, phase = 0, sp = 0, mvx = 0, mvz = 1, aimW = 0, drawS = 0, pitchS = 0, alert = 0, yawPrev = 0, yawRate = 0, breath = 0;
  const cur = pose(STAND), off = new Float32Array(NP), base = pose(STAND), act = pose(STAND), tmp = pose(STAND);
  // solver scratch
  const E = new THREE.Euler(0, 0, 0, 'XYZ'), qH = Q(), qS = Q(), qC = Q(), qN = Q(), qHd = Q(), q1 = Q(), v1 = V(), v2 = V(), v3 = V(), hipP = V(), spP = V(), chP = V(), nkP = V(), hdP = V(), CC = V();
  const J = { sL: V(), sR: V(), eL: V(), eR: V(), wL: V(), wR: V(), gL: V(), gR: V(), hL: V(), hR: V(), kL: V(), kR: V(), aL: V(), aR: V() };
  const wd = V(), wx = V(), dir = V(), pp = V(), fd = V(), mid = V(), end = V(), bx = V(), by = V(), bz = V(), M4 = new THREE.Matrix4(), M5 = new THREE.Matrix4(), nock = V(), bz2 = V(), wpQ = { L: Q(), R: Q() }, tmpP = V(), tmpQ = Q(), ONE = V(1, 1, 1), ca = V(), cb = V();
  const muzzle = V(), blade0 = V(), blade1 = V();
  const vec = (o, p, k) => { const i = F[k][0]; return o.set(p[i], p[i + 1], p[i + 2]); };

  function segQ(out, from, to, pole, sgn) { by.subVectors(from, to).normalize(); bz.copy(pole).addScaledVector(by, -pole.dot(by)).multiplyScalar(sgn).normalize(); bx.crossVectors(by, bz); return out.setFromRotationMatrix(M4.makeBasis(bx, by, bz)); }
  function limb(S, T, pole, l1, l2, outMid, outEnd) { // two-bone IK, the middle joint bends toward pole
    dir.subVectors(T, S); const L = clamp(dir.length(), .1, l1 + l2 - .0015); dir.normalize(); pp.copy(pole).addScaledVector(dir, -pole.dot(dir)); if (pp.lengthSq() < 1e-4) pp.set(0, -.3, -1).addScaledVector(dir, dir.z + .3 * dir.y); pp.normalize();
    const a = (l1 * l1 - l2 * l2 + L * L) / (2 * L), h = sqrt(max(0, l1 * l1 - a * a)); outMid.copy(S).addScaledVector(dir, a).addScaledVector(pp, h); outEnd.copy(S).addScaledVector(dir, L); return pp;
  }
  function arm(s, target, pole, axis, normal) { // s: 'L' | 'R'; puts the fist on target with the grip along axis
    const S = J['s' + s], el = J['e' + s], wr = J['w' + s], gp = J['g' + s], i = s === 'L' ? B.armL : B.armR;
    limb(S, target, pole, UA, FA + HA, el, end); fd.subVectors(end, el).normalize();
    for (let k = 0; k < 2; k++) { // hand follows the forearm, eased toward square with the grip
      v3.copy(fd).addScaledVector(axis, -fd.dot(axis) * .62); if (v3.lengthSq() < .02) v3.copy(fd); v3.normalize(); tmpP.copy(target).addScaledVector(v3, -HA); limb(S, tmpP, pole, UA, FA, el, wr); fd.subVectors(wr, el).normalize();
    }
    const p2 = pp; segQ(bones[i].quaternion, S, el, p2, -1); segQ(bones[i + 1].quaternion, el, wr, p2, -1);
    bones[i].position.copy(S); bones[i + 1].position.copy(el); bones[i + 2].position.copy(wr); gp.copy(wr).addScaledVector(v3, HA);
    by.copy(v3).negate(); bz.copy(axis).addScaledVector(by, -axis.dot(by)); if (bz.lengthSq() < 1e-4) bz.set(0, 0, 1).addScaledVector(by, -by.z); bz.normalize(); bx.crossVectors(by, bz); bones[i + 2].quaternion.setFromRotationMatrix(M4.makeBasis(bx, by, bz));
    basisQ(wpQ[s], axis, normal);
  }
  function leg(s, p, k) {
    const i = F[k][0], x = p[i], lift = p[i + 1], z = p[i + 2], yaw = p[i + 3], pt = p[i + 4], out = p[i + 5], sx = s === 'L' ? 1 : -1, b = s === 'L' ? B.thighL : B.thighR, S = J['h' + s], kn = J['k' + s], an = J['a' + s];
    S.set(sx * .1, -.025, 0).applyQuaternion(qH).add(hipP);
    const piv = pt > 0 ? .155 : -.06, c = cos(pt), sn = sin(pt), ay = ANK * c + piv * sn, az = ANK * sn - piv * c + piv; v1.set(x + sin(yaw) * az, lift + ay, z + cos(yaw) * az);
    v2.set(sin(yaw), 0, cos(yaw)).multiplyScalar(.7).add(v3.set(sx * out, 0, 1).applyQuaternion(qH)); limb(S, v1, v2, TH, SN, kn, an);
    segQ(bones[b].quaternion, S, kn, pp, 1); segQ(bones[b + 1].quaternion, kn, an, pp, 1); bones[b].position.copy(S); bones[b + 1].position.copy(kn); bones[b + 2].position.copy(an); bones[b + 2].quaternion.setFromEuler(E.set(pt, yaw, 0, 'YXZ')); E.order = 'XYZ';
  }
  const eul = (q, p, k) => { const i = F[k][0]; E.order = 'XYZ'; return q.setFromEuler(E.set(p[i], p[i + 1], p[i + 2])); };
  function weaponAt(k, node, handP, handQ, stP, stQ) { // blend between worn and held
    const w = smooth(W[k]); node.position.lerpVectors(stP, handP, w); if (w > 0 && w < 1) node.position.y += sin(PI * w) * .12; node.quaternion.slerpQuaternions(stQ, handQ, w);
  }

  function solve(p, dt) {
    eul(qH, p, 'hr'); eul(qC, p, 'cr'); eul(qHd, p, 'hd'); qS.slerpQuaternions(qH, qC, .5);
    vec(hipP, p, 'hp'); hipP.y += .98; spP.set(0, .14, 0).applyQuaternion(qH).add(hipP); chP.set(0, .16, 0).applyQuaternion(qS).add(spP); nkP.set(0, .22, 0).applyQuaternion(qC).add(chP); qN.slerpQuaternions(qC, qHd, .5); hdP.set(0, .1, .01).applyQuaternion(qN).add(nkP); CC.set(0, SY, 0).applyQuaternion(qC).add(chP);
    const set = (i, P, q) => { bones[i].position.copy(P); bones[i].quaternion.copy(q); }; set(0, hipP, qH); set(1, spP, qS); set(2, chP, qC); set(3, nkP, qN); set(4, hdP, qHd);
    for (const s of ['L', 'R']) { const sx = s === 'L' ? 1 : -1, i = F[s === 'L' ? 'lp' : 'rp'][0], rise = clamp((p[i + 1] + .1) * .11, 0, .05), fwd = clamp(p[i + 2] * .06, -.02, .04); J['s' + s].set(sx * (SX - rise * .4), SY + rise, 0).applyQuaternion(qC).add(chP); J['s' + s].z += fwd; }
    const R = () => { arm('R', v1, vec(v2, p, 'ro'), vec(wd, p, 'rd').normalize(), vec(wx, p, 'ru')); }, L = () => { arm('L', v1, vec(v2, p, 'lo'), vec(wd, p, 'ld').normalize(), vec(wx, p, 'lu')); };
    if (weapon === 'bow') {
      vec(v1, p, 'lp').add(CC); L(); bz2.set(0, 0, 1).applyQuaternion(wpQ.L); const pull = clamp(p[F.pull[0]], 0, 1.05); bow.shape(W.bow > .5 ? max(0, pull) : 0);
      nock.copy(J.gL).addScaledVector(bz2, -BRACE - PULL * max(0, pull)); const w = clamp(p[F.str[0]], 0, 1); vec(v1, p, 'rp').add(CC); if (w > 0) { v3.copy(nock).addScaledVector(bz2, -.012); v1.lerp(v3, w); } R();
    } else { bow.shape(0); vec(v1, p, 'rp').add(CC); R(); const w = clamp(p[F.hold[0]], 0, 1); vec(v1, p, 'lp').add(CC); if (w > 0 && (weapon !== 'spear' || spearIn)) { vec(wd, p, 'rd').normalize(); v3.copy(J.gR).addScaledVector(wd, p[F.sh[0]]); v1.lerp(v3, w); const h = w; vec(v2, p, 'lo'); vec(v3, p, 'ld').normalize().lerp(wd, h).normalize(); arm('L', v1, v2, wd.copy(v3), vec(wx, p, 'lu')); } else L(); }
    leg('L', p, 'fl'); leg('R', p, 'fr');
    // whole body
    vec(body.position, p, 'bp'); eul(body.quaternion, p, 'br'); const tumble = p[F.br[0]]; if (abs(tumble) > .001) { v1.set(0, .5, 0).applyQuaternion(body.quaternion); body.position.sub(v1); body.position.y += .5; }
    const g = clamp(p[F.gnd[0]], 0, 1);
    if (g > 0) { let lo = 9; const t = (P, r) => { v1.copy(P).applyQuaternion(body.quaternion); lo = min(lo, v1.y + body.position.y - r); }; t(hipP, .135); t(chP, .15); t(nkP, .1); v2.set(0, .13, 0).applyQuaternion(qHd).add(hdP); t(v2, .13); for (const s of ['L', 'R']) { t(J['e' + s], .05); t(J['g' + s], .045); t(J['k' + s], .06); const b = bones[s === 'L' ? B.footL : B.footR]; v2.set(0, -ANK, .16).applyQuaternion(b.quaternion).add(b.position); t(v2, .0); v2.set(0, -ANK, -.06).applyQuaternion(b.quaternion).add(b.position); t(v2, .0); } body.position.y -= lo * g; }
    // the scabbard swings back when he crouches and sways a little as he moves
    const sb = bones[B.scab]; q1.setFromAxisAngle(v1.set(1, 0, 0), clamp((.92 - hipP.y) * 2.1, 0, .95) * max(0, cos(p[9])) - (lowKind === 'crawl' ? .24 * lowW : 0) + .07 * smooth(sp / 3) * sin(phase * 2 * PI)); sb.quaternion.multiplyQuaternions(qH, q1); sb.position.copy(SCAB.p).applyQuaternion(qH).add(hipP);
    // weapons
    const place = (k, st, bp, bq) => { tmpP.copy(st.p).applyQuaternion(bq).add(bp); tmpQ.multiplyQuaternions(bq, st.q); if (W[k] <= 0) { nodes[k].position.copy(tmpP); nodes[k].quaternion.copy(tmpQ); } else { if (k === 'spear') { v1.set(0, -p[F.grip[0]], 0).applyQuaternion(wpQ.R).add(J.gR); } else v1.copy(k === 'bow' ? J.gL : J.gR); weaponAt(k, nodes[k], v1, k === 'bow' ? wpQ.L : wpQ.R, tmpP, tmpQ); } };
    place('sword', SHEATH, sb.position, sb.quaternion); place('spear', stow('spear'), chP, qC); place('bow', stow('bow'), chP, qC); spear.visible = spearIn;
    if (arrow.visible) { arrow.position.copy(nock); arrow.quaternion.setFromUnitVectors(v1.set(0, 1, 0), bz2); }
    if (skin.visible) { const s = weapon === 'bow' ? 'R' : 'L'; skin.position.copy(J['g' + s]); skin.quaternion.copy(wpQ[s]); }
    if (weapon === 'sword') { blade0.set(0, SWORD_BASE, 0); blade1.set(0, SWORD_TIP, 0); muzzle.copy(blade1); } else if (weapon === 'spear') { blade0.set(0, .85, 0); blade1.set(0, SPEAR_TIP, 0); muzzle.copy(blade1); } else { blade0.set(0, -.75, 0); blade1.set(0, .75, 0); }
    if (weapon === 'bow') muzzle.copy(nock).addScaledVector(bz2, ARROW); else { v1.copy(weapon === 'spear' ? v2.set(0, -p[F.grip[0]], 0).applyQuaternion(wpQ.R).add(J.gR) : J.gR); muzzle.applyQuaternion(wpQ.R).add(v1); }
    { const nd = nodes[weapon]; blade0.applyQuaternion(nd.quaternion).add(nd.position); blade1.applyQuaternion(nd.quaternion).add(nd.position); }
    // cloak
    body.updateWorldMatrix(true, true); const bw = body.matrixWorld, sc = 1; cloak.begin(bones[B.chest].matrixWorld);
    const cap = (a, b, r) => cloak.cap(ca.copy(a).applyMatrix4(bw), cb.copy(b).applyMatrix4(bw), r * sc);
    for (const sx of [-1, 1]) { v1.set(sx * .075, -.02, .0).applyQuaternion(qC).add(chP); v2.set(sx * .075, .1, .0).applyQuaternion(qC).add(chP); cap(v1, v2, .155); v1.set(sx * .055, .03, 0).applyQuaternion(qH).add(hipP); v2.set(sx * .075, -.02, 0).applyQuaternion(qC).add(chP); cap(v1, v2, .15); v1.set(sx * .06, -.02, 0).applyQuaternion(qH).add(hipP); v2.copy(J[sx > 0 ? 'hL' : 'hR']).lerp(J[sx > 0 ? 'kL' : 'kR'], .32); cap(v1, v2, .2); v1.copy(J[sx > 0 ? 'hL' : 'hR']).lerp(J[sx > 0 ? 'kL' : 'kR'], .75); cap(v2, v1, .205); }
    v1.set(0, -.02, -.01).applyQuaternion(qH).add(hipP); v2.set(0, -.36, -.035).applyQuaternion(qH).add(hipP); cap(v1, v2, .215);
    for (const s of ['L', 'R']) { cap(J['h' + s], J['k' + s], .125); cap(J['k' + s], J['a' + s], .09); }
    v1.copy(SCAB.y).multiplyScalar(.1).applyQuaternion(sb.quaternion).add(sb.position); v2.copy(SCAB.y).multiplyScalar(.8).applyQuaternion(sb.quaternion).add(sb.position); cap(v1, v2, .055);
    M5.copy(bw).invert(); cloak.step(dt, root.position.y, M5);
  }

  // one foot of the gait; u = its phase, mx/mz = unit direction of travel
  function foot(p, k, u, duty, travel, side, yaw, lift, run, mx, mz, w) {
    const i = F[k][0], f0 = lerp(.36, .3, run) * travel / .85, back = f0 - travel; let along, y = 0, pt, back1 = mz < -.3 ? 1 : 0;
    if (u < duty) { const s = u / duty; along = lerp(f0, back, s); pt = -.3 * (1 - run * .6) * max(0, 1 - s / .16) + lerp(.75, 1.0, run) * smooth((s - .5) / .5); }
    else { const s = (u - duty) / (1 - duty), e = s * s * (3 - 2 * s); along = lerp(back, f0, e); y = lift * sin(PI * s ** .8); pt = lerp(lerp(.75, 1.0, run), -.3 * (1 - run * .6), smooth(s * 1.05)) + run * .35 * sin(PI * min(1, s * 1.6)); }
    if (back1) pt = max(0, pt) * .35;
    const st = lerp(.1, .065, run); p[i] = lerp(p[i], side * st + mx * along, w); p[i + 1] = lerp(p[i + 1], y, w); p[i + 2] = lerp(p[i + 2], mz * along - .02, w); p[i + 3] = lerp(p[i + 3], yaw + side * .08, w); p[i + 4] = lerp(p[i + 4], pt, w); p[i + 5] = lerp(p[i + 5], .06, w);
  }

  function animate(s, dt) {
    dt = max(0, dt || 0); if (s.weapon && s.weapon !== weapon) setWeapon(s.weapon);
    const el = s.elapsed || 0, action = s.dead ? 'die' : s.action || null, t = s.dead && s.action !== 'die' ? 1 : clamp(s.t || 0, 0, 1);
    const loop = LOOPS.has(action); if (loop) { lowKind = action === 'climb' ? 'climb' : 'crawl'; lowW = first ? 1 : min(1, lowW + dt / .35); } else if (lowW > 0) lowW = max(0, lowW - dt / .35);
    for (const k in W) { const to = action === 'takedown' ? (k === 'sword' ? 1 : 0) : k === weapon && !loop ? 1 : 0; W[k] = first ? to : clamp(W[k] + Math.sign(to - W[k]) * dt / .2, 0, 1); }
    // speeds
    let mx = s.moveX || 0, mz = s.moveZ || 0, m = hypot(mx, mz); const speed = s.speed ?? m; if (m > .05) { mx /= m; mz /= m; mvx = damp(mvx, mx, 14, dt); mvz = damp(mvz, mz, 14, dt); } else if (speed > .05) { mvx = damp(mvx, 0, 14, dt); mvz = damp(mvz, 1, 14, dt); }
    const ml = hypot(mvx, mvz) || 1; mx = mvx / ml; mz = mvz / ml; sp = first ? speed : damp(sp, speed, 14, dt); const moving = smooth(sp / 1.1), run = smooth((sp - 2.6) / 2.6), spr = smooth((sp - 6.4) / 2.2);
    const yw = root.rotation.y; if (dt > 0) yawRate = damp(yawRate, first ? 0 : clamp(wrapAngle(yw - yawPrev) / dt, -8, 8), 8, dt); yawPrev = yw;
    const aim = (s.aiming || s.draw > 0) && !action && weapon !== 'sword' && (weapon !== 'spear' || spearIn); aimW = damp(aimW, aim ? 1 : 0, aim ? 16 : 9, dt); if (first) aimW = aim ? 1 : 0;
    drawS = aim ? damp(drawS, s.draw || 0, 30, dt) : drawS; pitchS = damp(pitchS, s.aimPitch || 0, 20, dt); breath += dt * (1.5 + run * 2);
    const fight = aim || (action && !loop && !['drink', 'pickup', 'die', 'roll'].includes(action)); alert = fight ? 5 : max(0, alert - dt); const al = smooth(alert / .7), armed = weapon !== 'spear' || spearIn, gw = weapon === 'spear' && !spearIn ? 'sword' : weapon;
    // standing
    const br = sin(breath), br2 = sin(breath - .6), p = base; p.set(RELAX[gw]); mixTo(p, GUARD[gw], al); if (!armed) { p[F.rd[0]] = .1; p[F.rd[0] + 1] = .5; p[F.rd[0] + 2] = .9; }
    p[12] += .018 * br; p[31] += .009 * br; p[43] += .008 * br2; p[7] += .004 * br - al * .008 * sin(breath * 1.7); p[15] += .02 * sin(el * .5) - .01 * br; p[16] += .13 * sin(el * .37) * (1 - al) * (1 - aimW);
    // walking and running
    if (moving > .001) {
      const duty = sp < 3.2 ? lerp(.64, .5, clamp((sp - 1) / 2.2, 0, 1)) : sp < 6.2 ? lerp(.5, .33, (sp - 3.2) / 3) : lerp(.33, .26, clamp((sp - 6.2) / 2.6, 0, 1));
      const travel = lerp(.85, mz < 0 ? .66 : .85 + .17 * spr, abs(mz)) * lerp(1, .78, abs(mx)) * clamp(.45 + sp * .25, .4, 1), stride = travel / duty; phase = (phase + sp * dt / stride) % 1;
      let hy = Math.atan2(mx, mz); if (hy > PI / 2 + .2) hy -= PI; else if (hy < -PI / 2 - .2) hy += PI; hy = clamp(hy, -.95, .95); const c1 = cos(2 * PI * phase), aimLess = 1 - aimW * .8;
      const bob = lerp(.016, -.042, smooth((sp - 2.5) / 2)) * cos(4 * PI * (phase - duty / 2)), lift = lerp(.09, .33, run) + .1 * spr, w = moving, w2 = w;
      const fw = .5 + .5 * mz;
      foot(p, 'fr', phase, duty, travel, -1, hy, lift * lerp(.6, 1, abs(mz)), run * fw, mx, mz, w); foot(p, 'fl', (phase + .5) % 1, duty, travel, 1, hy, lift * lerp(.6, 1, abs(mz)), run * fw, mx, mz, w);
      const lean = (.03 + .15 * run + .15 * spr), turn = clamp(-yawRate * sp * .011, -.3, .3), acc = 0;
      put(tmp, 'hp', 0, -lerp(.038, .06, run) - .025 * spr + bob, 0); mixTo(p, tmp, w, 6, 9);
      put(tmp, 'hr', lean * .7 * mz + .03, hy * .85 + .16 * c1 * lerp(.7, 1, run), turn * .6 + .035 * sin(2 * PI * phase) - lean * .3 * mx); put(tmp, 'cr', lean * mz + .03 + .03 * run * cos(4 * PI * phase), hy * .35 - .24 * c1 * lerp(.6, 1, run) * aimLess, turn - lean * .4 * mx); put(tmp, 'hd', .03 + lean * .25, clamp(yawRate * .08, -.4, .4), turn * .35);
      mixTo(p, tmp, w, 9, 18);
      // arms: opposite to the legs; c1 > 0 = right foot in front = right arm back
      const sR = -c1, sL = c1, hand = (o, sd, k, sw, carry) => { const a = sw * carry; put(tmp, o + 'p', sd * lerp(.3, .27 - .05 * max(0, a), run), lerp(-.53 + .04 * abs(a), -.36 + .13 * a, run), lerp(.06 + .2 * a, .1 + .27 * a, run)); put(tmp, o + 'o', sd * .5, -.3 - .3 * run, -1); };
      hand('r', -1, 0, sR, weapon === 'spear' && armed ? .3 : weapon === 'sword' ? .8 : 1); hand('l', 1, 0, sL, weapon === 'bow' ? .4 : 1);
      put(tmp, 'rd', -.1, .3, 1); put(tmp, 'ru', 1, 0, 0); put(tmp, 'ld', -.1, .35, 1); put(tmp, 'lu', 1, 0, 0); tmp[54] = 0; tmp[55] = .5; tmp[56] = 0; tmp[57] = tmp[58] = tmp[59] = 0;
      if (weapon === 'sword') put(tmp, 'rd', -.3, lerp(-.6, .42 + .25 * sR, run), .85);
      if (weapon === 'spear' && armed) { tmp[30] = -.34; put(tmp, 'rd', .04, lerp(.24, .1, run) + .05 * sR, 1); tmp[56] = -.02; if (al > .5 && run < .5) { const k = (1 - run * 2) * al * .999; mixTo(tmp, SG, k, 30, 57); tmp[31] += .015 * c1; } }
      if (weapon === 'bow') { tmp[42] = .34; put(tmp, 'ld', .12, lerp(.86, .55, run), lerp(.5, .85, run)); put(tmp, 'lu', 1, -.1, -.1); }
      mixTo(p, tmp, w2, 30, 59);
    }
    // aiming: upper body only
    if (aimW > .002) {
      const d = clamp(drawS, 0, 1), P = clamp(pitchS, -1, 1.2), cp = cos(P), spn = sin(P), q = act; q.set(p);
      if (weapon === 'bow') {
        const e = smooth(d * 1.8), len = lerp(.5, .74, e), ax = lerp(-.02, -.075, e), ay = .12, az = .08 - P * .05;
        put(q, 'cr', .06 - P * .42, lerp(-.75, -1.12, e), 0); put(q, 'hd', -P * .65, .05, lerp(.02, .1, e)); put(q, 'lp', ax, ay + spn * len + max(0, P) * .02, az + cp * len); put(q, 'lo', .8, -.55, .1); put(q, 'ld', -.1, cp, -spn); put(q, 'lu', 1, .1 * cp, 0);
        put(q, 'rp', ax, ay, az); put(q, 'ro', -1, .12 - P * .3, -.35); put(q, 'rd', .1, cp, -spn + .15); q[57] = 1; q[58] = d;
      } else if (weapon === 'spear') { mixTo(q, HURL0, 1, 12, 59); mixTo(q, HURL1, smooth(d), 12, 59); pitchHands(q, P); q[12] -= P * .35; q[15] = -P * .7; q[16] = 0; }
      mixTo(p, q, aimW, 12, 18); mixTo(p, q, aimW, 30, 59); p[10] = lerp(p[10], lerp(p[10], q[13] * .5, 1 - moving * .6), aimW);
      if (moving < 1) { mixTo(p, weapon === 'spear' ? HURL1 : WIDE, aimW * (1 - moving), LEG[0], LEG[1]); p[7] = lerp(p[7], -.085, aimW * (1 - moving)); }
    }
    const sn = clamp(s.sneak || 0, 0, 1); if (sn > 0) sneakLow(p, smooth(sn), moving, gw, al);
    skin.visible = false;
    // actions
    if (action) {
      const a = act, legs = UPPER.has(action) ? moving : 0; let lowKeep = legs;
      if (A_[action]) { sample(A_[action], t, a); if (action === 'throw') { const k = 1 - smooth((t - .3) / .4); pitchHands(a, pitchS * k); a[12] -= pitchS * .35 * k; a[15] = -pitchS * .6 * k; } }
      else if (action === 'roll') sample(ROLL, t, a);
      else if (action === 'crawl') crawlPose(t, a, el); else if (action === 'climb') climbPose(t, a, el); else if (action === 'hush') hushPose(t, a, el);
      else if (action === 'takedown') sample(TAKEDOWN, t, a);
      else if (action === 'die') { sample(DIE, t, a); alert = 0; }
      else if (action === 'shoot') { // string snaps forward, bow arm holds, hand springs back
        a.set(p); if (weapon === 'bow') {
          const P = clamp(pitchS, -1, 1.2), cp = cos(P), spn = sin(P), k = smooth(t * 5), e = smooth((t - .45) / .55), kick = sin(PI * min(1, t * 2.2)) * .05, len = .72;
          put(a, 'cr', .06 - P * .42, lerp(-1.12, -.95, e) - kick, 0); put(a, 'hd', -P * .65, .05, .06); put(a, 'lp', -.075 + kick, .12 + spn * len - kick * .4, .08 - P * .05 + cp * len); put(a, 'lo', .8, -.55, .1); const tip = -spn + .35 * sin(PI * min(1, t * 1.3)); put(a, 'ld', -.1, cp, tip); put(a, 'lu', 1, .1, 0);
          put(a, 'rp', lerp(-.08, -.2, k), lerp(.12, .16, k) + e * .1, lerp(.02, -.13, k)); put(a, 'ro', -1, .1 + .5 * e, -.3); put(a, 'rd', .2, 1, .3); a[57] = 0; a[58] = max(0, 1 - t * 9) - (t > .11 ? .06 * sin(t * 60) * exp(-t * 7) : 0); a[58] = max(0, a[58]); mixTo(a, WIDE, 1 - moving, LEG[0], LEG[1]); a[7] = lerp(a[7], -.085 - SNEAK_DROP * smooth(sn), 1 - moving);
        }
      } else { // upper-body actions are written as differences from STAND, on top of the current stance
        const K = action === 'drink' ? DRINK : action === 'hurt' ? HURT : action === 'pickup' ? PICKUP : null;
        if (!K) a.set(p); else {
          sample(K, t, a); const env = action === 'pickup' ? smooth(t / .3) * smooth((1 - t) / .3) : smooth(t / .16) * smooth((1 - t) / .22);
          if (action === 'drink') { skin.visible = t > .1 && t < .94; if (weapon === 'bow') mirrorArm(a); for (let i = 0; i < NP; i++) if ((i < 12 || i >= 18) && i < 54) { const own = weapon === 'bow' ? i >= 30 && i < 42 : i >= 42 && i < 54; if (!own) a[i] = p[i]; } a[54] = a[57] = 0; for (let i = 55; i < 57; i++) a[i] = p[i]; }
          else { a[56] = p[56]; if (action === 'hurt') { a[54] = p[54] * (1 - env); } if (weapon === 'bow') for (let i = 48; i < 54; i++) a[i] = p[i]; if (weapon === 'spear' && armed) for (let i = 36; i < 42; i++) a[i] = lerp(a[i], p[i], .7); }
          for (let i = 0; i < NP; i++) a[i] = lerp(p[i], a[i], env);
        }
      }
      if (weapon === 'spear' && armed && action === 'die') a[56] = 0;
      if (lowKeep > 0) { mixTo(a, p, lowKeep, LOW[0], LOW[1]); mixTo(a, p, lowKeep, LEG[0], LEG[1]); }
      p.set(a);
    }
    // blend: keep the difference at a change of action and let it die away
    const key = (action || (aim ? 'aim' : 'free')) + weapon + (armed ? '' : '-'), again = action && !loop && t < prevT - .2;
    if (first) { off.fill(0); invT = 1; } else if (key !== prevKey || again) { for (let i = 0; i < NP; i++) off[i] = cur[i] - p[i]; for (let i = 3; i < 6; i++) off[i] = wrapAngle(off[i]); invT = 0; invLen = !action ? .24 : loop ? .4 : action === 'die' ? .16 : action === 'hurt' || action === 'shoot' || action === 'roll' ? .07 : action === 'drink' || action === 'pickup' ? .16 : .1; if (aim) invLen = .16; }
    prevKey = key; prevT = action ? t : 0; if (invT < 1) invT = min(1, invT + dt / invLen); const k = 1 - smooth(invT);
    for (let i = 0; i < NP; i++) cur[i] = p[i] + off[i] * k;
    arrow.visible = weapon === 'bow' && aim && aimW > .35 && W.bow > .6;
    solve(cur, dt); first = false;
  }
  const gt = [0, 0];
  /** hands and knees. Hands and knees are placed on the floor first; the pelvis then rides on the thighs. */
  function crawlPose(u, a, el) {
    a.set(STAND); a[54] = a[57] = a[58] = a[59] = 0; const travel = CRAWL_STRIDE * LOOP_DUTY, z0 = -.2, br = sin(breath), k = [0, 0, 0, 0, 0, 0];
    for (let i = 0; i < 2; i++) { gait(u + i * .5, gt); k[i * 3] = gt[0] * travel; k[i * 3 + 1] = .08 + gt[1] * .035; k[i * 3 + 2] = k[i * 3 + 1] + sqrt(TH * TH - k[i * 3] ** 2); }
    const ph = 1.3, roll = Math.asin(clamp((k[2] - k[5]) / .2 / sin(ph), -.4, .4)), sway = .012 * sin(2 * PI * u);
    put(a, 'hp', sway, (k[2] + k[5]) / 2 + .007 - .98, z0 + .024); put(a, 'hr', ph, roll, 0); put(a, 'cr', 1.25 + .022 * br, -roll * .7, .05 * sin(2 * PI * u)); put(a, 'hd', .3 + .02 * br, .1 * sin(el * .45) - .06 * sin(2 * PI * u), 0);
    for (let i = 0; i < 2; i++) { const sx = i ? -1 : 1, ky = k[i * 3 + 1], ay = .182 + (ky - .08) * .5; put(a, i ? 'fr' : 'fl', sx * .115, ay - .139, z0 + k[i * 3] - sqrt(SN * SN - (ay - ky) ** 2) - .256, 0, 1.75, .02); }
    eul(qH, a, 'hr'); eul(qC, a, 'cr'); qS.slerpQuaternions(qH, qC, .5); vec(hipP, a, 'hp'); hipP.y += .98; CC.set(0, .14, 0).applyQuaternion(qH).add(hipP); CC.add(v1.set(0, .16, 0).applyQuaternion(qS)); CC.add(v1.set(0, SY, 0).applyQuaternion(qC));
    for (let i = 0; i < 2; i++) { const sx = i ? -1 : 1; gait(u + .54 + i * .5, gt); put(a, i ? 'rp' : 'lp', sx * .2 - CC.x, .05 + gt[1] * .07 - CC.y, .04 + gt[0] * travel); put(a, i ? 'ro' : 'lo', sx * .7, .1, -1); put(a, i ? 'rd' : 'ld', -sx * .25, 0, 1); put(a, i ? 'ru' : 'lu', 1, 0, 0); }
  }
  /** kneeling beside a man on his left knee side, right hand over his mouth (at HUSH_MOUTH from the root); t = how hard the man struggles */
  function hushPose(t, a, el) {
    crawlPose(.25, a, el); const j = .012 + .03 * t, jx = j * sin(el * 17), jy = j * sin(el * 23 + 1), jz = j * sin(el * 13 + 2);
    a[7] += .03; a[12] -= .2; a[13] -= .16; a[14] += .1; a[15] = .32; a[16] = -.75; a[17] = .06;
    eul(qH, a, 'hr'); eul(qC, a, 'cr'); qS.slerpQuaternions(qH, qC, .5); vec(hipP, a, 'hp'); hipP.y += .98; CC.set(0, .14, 0).applyQuaternion(qH).add(hipP); CC.add(v1.set(0, .16, 0).applyQuaternion(qS)); CC.add(v1.set(0, SY, 0).applyQuaternion(qC));
    put(a, 'rp', HUSH_MOUTH[0] + jx - CC.x, HUSH_MOUTH[1] + jy - CC.y, HUSH_MOUTH[2] + jz - CC.z); put(a, 'ro', -.3, -1, -.3); put(a, 'rd', -.35, 1, .1); put(a, 'ru', 0, 0, 1);
    put(a, 'lp', .2 - CC.x, .05 - CC.y, .2 - CC.z);
  }
  /** crouched and quiet: hips low, back bent, weapons level and close to the body */
  function sneakLow(p, w, moving, gw, al) {
    const aw = w * (1 - aimW), c = cos(2 * PI * phase) * moving; p[7] -= SNEAK_DROP * w; p[8] -= .07 * w; p[9] += .22 * w; p[12] += lerp(.5, .1, aimW) * w; p[15] += lerp(.06, 0, aimW) * w;
    for (const i of [18, 24]) { p[i] *= 1 + .25 * w; p[i + 1] *= 1 - .45 * w; p[i + 4] *= 1 - .25 * w; p[i + 5] += .22 * w; }
    if (moving < 1) { const k = w * (1 - moving); p[20] = lerp(p[20], .24, k); p[26] = lerp(p[26], -.2, k); p[27] = lerp(p[27], -.5, k); p[28] = lerp(p[28], .45, k); }
    const q = tmp; q.set(p); put(q, 'lp', .3, -.34, .3 - .05 * c); put(q, 'lo', .7, -.5, -.7); put(q, 'ld', -.5, .3, .8); put(q, 'rp', -.34, -.36, .1 + .05 * c); put(q, 'ro', -.7, -.3, -.9); q[54] = 0;
    if (gw === 'sword') { put(q, 'rd', .12, .12, 1); put(q, 'ru', 1, 0, 0); } else if (gw === 'spear') { put(q, 'rd', .05, .1, 1); q[56] = .05; } else { put(q, 'lp', .3, -.3, .3); put(q, 'ld', .35, .35, .85); put(q, 'lu', 1, -.1, -.1); put(q, 'rp', -.28, -.34, .24 + .05 * c); }
    mixTo(p, q, aw * .92, 30, 57);
  }
  /** down a rope hand under hand; the feet hold the rope between them */
  function climbPose(u, a, el) {
    a.set(STAND); a[54] = a[57] = a[58] = a[59] = 0; const travel = CLIMB_STEP * LOOP_DUTY, c = cos(2 * PI * (u - .1)), br = sin(breath), slip = .5 - .5 * cos(4 * PI * u);
    put(a, 'hp', .012 * c, .76 - .98 + .012 * slip, -.03); put(a, 'hr', .12, .06 * c, .03 * c); put(a, 'cr', .1 + .012 * br, -.12 * c, -.05 * c); put(a, 'hd', .22, .35 * sin(el * .4), 0);
    for (let i = 0; i < 2; i++) { const sx = i ? -1 : 1; put(a, i ? 'fr' : 'fl', sx * .062, .02 + .02 * slip, ROPE_AHEAD - .1 - i * .02, sx * .1, .45, .5); }
    eul(qH, a, 'hr'); eul(qC, a, 'cr'); qS.slerpQuaternions(qH, qC, .5); vec(hipP, a, 'hp'); hipP.y += .98; CC.set(0, .14, 0).applyQuaternion(qH).add(hipP); CC.add(v1.set(0, .16, 0).applyQuaternion(qS)); CC.add(v1.set(0, SY, 0).applyQuaternion(qC));
    for (let i = 0; i < 2; i++) { const sx = i ? -1 : 1; gait(u + i * .5, gt); put(a, i ? 'rp' : 'lp', sx * (.012 + .05 * gt[1]) - CC.x, 1.6 - gt[0] * travel - CC.y, ROPE_AHEAD - .05 * gt[1] - CC.z); put(a, i ? 'ro' : 'lo', sx * .8, -1, -.1); put(a, i ? 'rd' : 'ld', 0, 1, .05); put(a, i ? 'ru' : 'lu', 0, 0, 1); }
  }
  function pitchHands(q, P) { const c = cos(P), s = sin(P); for (const i of [30, 36, 42]) { const y = q[i + 1] - (i === 36 ? 0 : .1), z = q[i + 2]; q[i + 1] = y * c + z * s + (i === 36 ? 0 : .1); q[i + 2] = z * c - y * s; } }
  function mirrorArm(q) { for (let i = 0; i < 12; i++) q[30 + i] = q[42 + i] * (i % 3 || i === 9 ? 1 : -1); q[39] = q[51]; q[40] = -q[52]; q[41] = -q[53]; for (const i of [13, 14, 16, 17]) q[i] = -q[i]; }

  function setWeapon(name) { if (!nodes[name] || name === weapon) return; weapon = name; }
  const toWorld = v => { body.updateWorldMatrix(true, false); return v.applyMatrix4(body.matrixWorld); };
  const api = {
    root, setWeapon, setSpearInHand(b) { b = !!b; if (b !== spearIn) { spearIn = b; } spear.visible = b; }, animate,
    getMuzzle(o) { return toWorld(o.copy(muzzle)); }, getBlade(a, b) { toWorld(a.copy(blade0)); toWorld(b.copy(blade1)); },
    setFlash(v) { for (const m of mats) { m.emissive.setRGB(1, .55, .4); m.emissiveIntensity = clamp(v, 0, 1) * .8; } },
    joints: J, bones, skinned, cloak, nodes, body, // for tests
  };
  api.setFlash(0); animate({ speed: 0, moveX: 0, moveZ: 0, action: null, t: 0, weapon, aiming: false, aimPitch: 0, draw: 0, dead: false, elapsed: 0 }, 0);
  return api;
}
