// The townspeople of Troy: one skinned, vertex-coloured mesh each (plus a tiny flame for those who carry a lamp).
// Geometry is cached per VARIANT, materials are shared. All bones hang directly from the body, so a pose is solved in
// "body space" (+z forward, +x the person's LEFT) and written straight into them; limbs use two-bone IK.
import * as THREE from 'three';
import { clamp, damp, lerp, smooth } from '../core/physics.js';

const { PI, sin, cos, abs, max, min, sqrt, hypot } = Math;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const B = { hips: 0, chest: 1, head: 2, armL: 3, foreL: 4, armR: 5, foreR: 6, thighL: 7, shinL: 8, footL: 9, thighR: 10, shinR: 11, footR: 12, skF: 13, skF2: 14, skB: 15, skB2: 16, prop: 17 };
const TH = .44, SN = .43, UA = .28, FA = .3, SH = .17, HIPY = .95, KNEE = .51;
const HEAD = [0, .4, .01];                                   // neck joint, from the chest joint
const BIND = [
  [0, HIPY, 0], [0, 1.12, 0], [0, 1.52, .01], [SH, 1.4, 0], [SH, 1.12, 0], [-SH, 1.4, 0], [-SH, 1.12, 0],
  [.09, HIPY, 0], [.09, KNEE, 0], [.09, .08, 0], [-.09, HIPY, 0], [-.09, KNEE, 0], [-.09, .08, 0],
  [0, HIPY, 0], [0, KNEE, 0], [0, HIPY, 0], [0, KNEE, 0], [0, 0, 0],
];

// ---------------------------------------------------------------- the people
const C = { cream: 0xe6d6b4, linen: 0xd2bd94, rose: 0xc9857a, pink: 0xd9a596, rust: 0xa8573a, olive: 0x8a8a52, moss: 0x6c7046, clay: 0xb98660, plum: 0x8e5f5e, dun: 0x9c8260,
  skin: 0xc08a62, tan: 0xa8734c, pale: 0xcfa07a, hair: 0x33221a, brown: 0x573824, grey: 0xb9b2a6, white: 0xded8cc, sole: 0x5c3d28, wood: 0x7d5736, wicker: 0xb08a4e, eye: 0x241a16, pot: 0xb8643c };
export const VARIANTS = [
  { kind: 'woman', dress: C.rose, trim: C.cream, shawl: C.cream, hair: C.hair, skin: C.skin, flounce: 3 },
  { kind: 'woman', dress: C.cream, trim: C.rust, scarf: C.rust, hair: C.brown, skin: C.pale, flounce: 4, prop: 'basket' },
  { kind: 'woman', dress: C.olive, trim: C.cream, scarf: C.pink, hair: C.hair, skin: C.tan, prop: 'bundle' },
  { kind: 'woman', dress: C.clay, trim: C.plum, shawl: C.olive, hair: C.brown, skin: C.skin, flounce: 3, prop: 'lamp' },
  { kind: 'woman', dress: C.pink, trim: C.plum, scarf: C.cream, hair: C.hair, skin: C.skin },
  { kind: 'man', dress: C.cream, trim: C.rust, cap: C.rust, hair: C.hair, skin: C.tan, beard: true },
  { kind: 'man', dress: C.olive, trim: C.linen, hair: C.brown, skin: C.skin, prop: 'bundle' },
  { kind: 'man', dress: C.clay, trim: C.cream, hair: C.hair, skin: C.tan, beard: true, prop: 'lamp' },
  { kind: 'man', dress: C.pink, trim: C.moss, mantle: C.moss, hair: C.hair, skin: C.pale },
  { kind: 'elder', dress: C.cream, trim: C.olive, mantle: C.olive, hair: C.white, skin: C.tan, beard: true, bald: true, prop: 'stick' },
  { kind: 'elder', dress: C.linen, trim: C.rust, mantle: C.rust, hair: C.grey, skin: C.skin, beard: true, prop: 'stick' },
  { kind: 'elder', female: true, dress: C.plum, trim: C.cream, scarf: C.linen, hair: C.grey, skin: C.pale, prop: 'stick' },
  { kind: 'elder', female: true, dress: C.dun, trim: C.pink, shawl: C.pink, hair: C.white, skin: C.skin },
];

// ---------------------------------------------------------------- geometry kit
let seed = 1; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const colours = new Map(), col3 = h => { let c = colours.get(h); if (!c) colours.set(h, c = new THREE.Color(h)); return c; };
class Geo {
  p = []; c = []; si = []; sw = [];
  tri(a, b, c, col, w) {
    const k = col3(col), j = .93 + rnd() * .14;
    for (const v of [a, b, c]) {
      this.p.push(v.x, v.y, v.z); this.c.push(k.r * j, k.g * j, k.b * j);
      const l = typeof w === 'number' ? [[w, 1]] : w(v).filter(e => e[1] > .001).sort((x, y) => y[1] - x[1]).slice(0, 4); let s = 0; for (const e of l) s += e[1];
      for (let i = 0; i < 4; i++) { this.si.push(l[i] ? l[i][0] : 0); this.sw.push(l[i] ? l[i][1] / s : 0); }
    }
  }
  /** rings {c:Vector3, u, v}: ellipses joined into a tube. open: half angle of an open strip around +u. */
  loft(rings, seg, col, w, { f, capA = true, capB = true, open = 0, phase = 0 } = {}) {
    const R = rings.map((r, i) => { const o = []; for (let s = 0; s <= seg; s++) { const a = open ? -open + 2 * open * s / seg : (s % seg) / seg * 2 * PI + phase, k = f ? f(a, i) : 1; o.push(r.c.clone().addScaledVector(r.u, cos(a) * k).addScaledVector(r.v, sin(a) * k)); } return { c: r.c, o, n: r.u.clone().cross(r.v) }; });
    const cf = typeof col === 'function' ? col : () => col;
    for (let i = 0; i + 1 < R.length; i++) {
      const A = R[i], D = R[i + 1], flip = A.n.clone().add(D.n).dot(D.c.clone().sub(A.c)) < 0;
      for (let s = 0; s < seg; s++) { const a = A.o[s], b = A.o[s + 1], c = D.o[s + 1], e = D.o[s], k = cf(i, s); if (flip) { this.tri(a, c, b, k, w); this.tri(a, e, c, k, w); } else { this.tri(a, b, c, k, w); this.tri(a, c, e, k, w); } }
    }
    const cap = (r, out, k) => { const fl = r.n.dot(out) < 0; for (let s = 0; s < seg; s++) fl ? this.tri(r.c, r.o[s + 1], r.o[s], k, w) : this.tri(r.c, r.o[s], r.o[s + 1], k, w); };
    const n = R.length - 1;
    if (!open && capA) cap(R[0], R[0].c.clone().sub(R[1].c), cf(0, 0));
    if (!open && capB) cap(R[n], R[n].c.clone().sub(R[n - 1].c), cf(n - 1, 0));
  }
  /** rings along y: [y, rx, rz, cx, cz]; angle 0 = front (+z) */
  lathe(list, seg, col, w, o) { this.loft(list.map(([y, rx, rz = rx, cx = 0, cz = 0]) => ({ c: V(cx, y, cz), u: V(0, 0, rz), v: V(rx, 0, 0) })), seg, col, w, o); }
  bar(a, b, ra, rb, col, w, n = 5) {
    const A = V(...a), D = V(...b), d = D.clone().sub(A).normalize(), v = d.clone().cross(abs(d.x) > .8 ? V(0, 0, 1) : V(1, 0, 0)).normalize(), u = v.clone().cross(d);
    this.loft([[A, ra], [D, rb]].map(([c, r]) => ({ c, u: u.clone().multiplyScalar(r), v: v.clone().multiplyScalar(r) })), n, col, w);
  }
  ball(c, r, col, w, seg = 8, rows = 5, o) { const L = []; for (let i = 0; i <= rows; i++) { const a = -PI / 2 + PI * i / rows; L.push([c[1] + r[1] * sin(a), max(.001, r[0] * cos(a)), max(.001, r[2] * cos(a)), c[0], c[2]]); } this.lathe(L, seg, col, w, { capA: false, capB: false, ...o }); }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.si, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.sw, 4));
    g.computeVertexNormals(); return g;
  }
}
const wTorso = q => { const t = smooth((q.y - .98) / .2), n = smooth((q.y - 1.47) / .07) * (abs(q.x) < .09 ? 1 : 0); return [[B.hips, 1 - t], [B.chest, t * (1 - n)], [B.head, t * n]]; };
const wSkirt = q => { const s = smooth((HIPY - q.y) / .16), lo = smooth((KNEE + .09 - q.y) / .18), f = smooth(q.z / .2 + .5); return [[B.hips, 1 - s], [B.skF, s * f * (1 - lo)], [B.skF2, s * f * lo], [B.skB, s * (1 - f) * (1 - lo)], [B.skB2, s * (1 - f) * lo]]; };
const wLeg = l => q => { const t = smooth((KNEE + .05 - q.y) / .1); return [[l ? B.thighL : B.thighR, 1 - t], [l ? B.shinL : B.shinR, t]]; };
const wArm = l => q => { const t = smooth((1.12 + .045 - q.y) / .09), c = clamp((q.y - 1.36) / .1, 0, .6); return [[l ? B.armL : B.armR, (1 - t) * (1 - c)], [l ? B.foreL : B.foreR, t], [B.chest, c]]; };
const wScarf = q => { const t = smooth((q.y - 1.42) / .1); return [[B.chest, 1 - t], [B.head, t]]; };

function buildGeometry(o) {
  seed = 77 + VARIANTS.indexOf(o) * 131;
  const g = new Geo(), female = o.female || o.kind === 'woman', long = female || o.kind === 'elder', sk = o.skin, tr = o.trim;
  // legs and feet
  for (const l of [1, 0]) {
    const x = l ? .09 : -.09, foot = l ? B.footL : B.footR;
    g.lathe([[.84, .05, .055, x], [.7, .058, .064, x], [.53, .052, .057, x, .005], [.47, .048, .055, x], [.36, .05, .058, x, -.012], [.2, .036, .04, x, -.006], [.09, .034, .038, x]], 6, sk, wLeg(l), { capA: false });
    g.loft([{ c: V(x, .05, -.055), u: V(0, .045, 0), v: V(.034, 0, 0) }, { c: V(x, .055, .02), u: V(0, .05, 0), v: V(.04, 0, 0) }, { c: V(x, .035, .1), u: V(0, .03, 0), v: V(.045, 0, 0) }, { c: V(x, .025, .165), u: V(0, .018, 0), v: V(.034, 0, 0) }], 6, (i) => i === 1 ? o.sandal || C.sole : sk, foot);
    g.loft([{ c: V(x, .012, -.07), u: V(0, .012, 0), v: V(.04, 0, 0) }, { c: V(x, .012, .175), u: V(0, .01, 0), v: V(.044, 0, 0) }], 5, C.sole, foot);
  }
  // the garment: bodice and skirt
  const w0 = female ? .125 : .15, bust = female ? .15 : .165, fz = female ? .118 : .12;
  g.lathe([[.93, w0 + .025, .125], [1.0, w0 + .008, .108], [1.06, w0, .1], [1.14, w0 + .008, .104], [1.24, bust, fz, 0, female ? .012 : .004], [1.33, bust + .012, fz - .004, 0, .004], [1.41, bust - .005, .09], [1.455, .1, .066], [1.475, .062, .054]], 12,
    i => i === 1 ? tr : i === 7 && female ? tr : o.dress, wTorso, { capA: false });
  g.lathe([[1.45, .055, .052], [1.56, .046, .046, 0, .008]], 7, sk, wTorso, { capA: false, capB: false });
  if (long) {
    const N = o.flounce, L = [[1.0, w0 + .012, .112]], cs = [];
    if (N) { const y0 = .86, y1 = .1; L.push([y0, .185, .165]); cs.push(o.dress);
      for (let i = 0; i < N; i++) { const a = y0 - (y0 - y1) * i / N, b = y0 - (y0 - y1) * (i + 1) / N, r = .2 + .11 * i / N, r2 = .235 + .13 * (i + 1) / N; L.push([a - .005, r, r * .92], [b + .03, r2, r2 * .92], [b, r2 + .006, (r2 + .006) * .92]); cs.push(i % 2 ? o.dress : o.dress, i % 2 ? tr : o.dress, tr); }
    } else { L.push([.86, .19, .165], [.7, .205, .185], [.5, .228, .21], [.3, .255, .238], [.17, .275, .26], [.1, .285, .27]); cs.push(o.dress, o.dress, o.dress, o.dress, o.dress, tr); }
    g.lathe(L, 14, i => cs[i], wSkirt, { capA: false, capB: false, f: (a, i) => i < 2 ? 1 : 1 + .035 * cos(a * 7) });
  } else g.lathe([[1.0, w0 + .01, .112], [.86, .19, .16], [.7, .21, .185], [.56, .228, .205], [.5, .235, .212]], 12, i => i === 3 ? tr : o.dress, wSkirt, { capA: false, capB: false, f: (a, i) => i < 1 ? 1 : 1 + .035 * cos(a * 6) });
  // arms, sleeves
  for (const l of [1, 0]) {
    const x = l ? SH : -SH, k = l ? 1 : -1, w = wArm(l), s = long && !female ? 1.0 : 1.2;
    g.lathe([[1.3, .044, .046, x + k * .012], [1.17, .04, .042, x + k * .004], [1.12, .037, .04, x], [1.04, .036, .038, x], [.9, .026, .028, x]], 6, sk, w, { capA: false });
    g.lathe([[1.425, .05, .055, x - k * .02], [1.4, .064, .068, x], [1.3, .06, .064, x + k * .012], [s + .02, .063, .068, x + k * .006], [s, .068, .074, x + k * .006]], 7, i => i === 3 ? tr : o.dress, w, { capB: false });
    g.loft([{ c: V(x, .905, 0), u: V(0, 0, .026), v: V(.02, 0, 0) }, { c: V(x, .86, .006), u: V(0, 0, .04), v: V(.02, 0, 0) }, { c: V(x, .8, .01), u: V(0, 0, .034), v: V(.014, 0, 0) }], 6, sk, l ? B.foreL : B.foreR);
    g.bar([x, .87, .03], [x - k * .005, .82, .062], .012, .009, sk, l ? B.foreL : B.foreR, 4);
  }
  // head
  const H = B.head, hy = 1.655;
  g.lathe([[1.535, .03, .03, 0, .05], [1.555, .055, .062, 0, .03], [1.6, .07, .085, 0, .015], [1.655, .077, .093, 0, .008], [1.71, .076, .092, 0, .002], [1.755, .056, .068], [1.775, .02, .025]], 10, sk, H);
  g.loft([{ c: V(0, 1.685, .098), u: V(0, .012, 0), v: V(.01, 0, 0) }, { c: V(0, 1.64, .114), u: V(0, .014, 0), v: V(.016, 0, 0) }], 4, sk, H);
  for (const k of [-1, 1]) {
    g.ball([k * .031, 1.672, .093], [.013, .0095, .008], 0xefe6d4, H, 5, 3); g.ball([k * .031, 1.672, .1], [.0065, .008, .004], C.eye, H, 4, 3);
    g.bar([k * .012, 1.695, .101], [k * .05, 1.69, .088], .006, .005, o.hair === C.white ? C.grey : o.hair, H, 4);
    g.ball([k * .078, 1.655, 0], [.012, .024, .017], sk, H, 4, 3);
  }
  g.bar([-.02, 1.603, .098], [.02, 1.603, .098], .0065, .0065, 0x8c4a3c, H, 4);
  // hair, beard, headgear
  if (!o.bald) g.lathe([[1.6, .072, .05, 0, -.045], [1.66, .088, .085, 0, -.022], [1.71, .09, .1, 0, -.01], [1.76, .072, .085, 0, -.006], [1.79, .035, .04, 0, -.006]], 10, o.hair, H, { capA: false, f: (a, i) => i < 2 && cos(a) > .45 ? .55 : 1 });
  else g.lathe([[1.59, .07, .045, 0, -.05], [1.65, .087, .07, 0, -.035], [1.69, .084, .066, 0, -.034]], 9, o.hair, H, { f: a => cos(a) > .3 ? .6 : 1 });
  if (o.beard) { const e = o.kind === 'elder'; g.lathe([[e ? 1.41 : 1.5, .016, .012, 0, .085], [e ? 1.48 : 1.53, .045, .03, 0, .075], [1.575, .065, .055, 0, .05], [1.63, .076, .07, 0, .026]], 8, o.hair, H, { f: a => cos(a) < -.2 ? .4 : 1 }); g.bar([-.03, 1.614, .097], [.03, 1.614, .097], .011, .011, o.hair, H, 4); }
  if (female && !o.scarf) { if (o.kind === 'elder' || o.shawl === C.cream) g.ball([0, 1.7, -.115], [.05, .05, .045], o.hair, H, 7, 4); else g.lathe([[1.24, .012, .012, 0, -.12], [1.3, .03, .026, 0, -.125], [1.45, .036, .03, 0, -.112], [1.62, .045, .035, 0, -.09]], 6, i => i === 1 ? o.hair : i ? o.hair : tr, wScarf); g.lathe([[1.722, .092, .1, 0, -.006], [1.74, .086, .096, 0, -.006]], 10, tr, H, { capA: false, capB: false }); }
  if (o.cap) { g.lathe([[1.685, .094, .108, 0, -.004], [1.72, .097, .11, 0, -.004], [1.79, .078, .09, 0, 0], [1.84, .05, .055, 0, .02], [1.85, .026, .03, 0, .06], [1.825, .01, .012, 0, .085]], 9, i => i ? o.cap : tr, H, { capA: false }); }
  if (o.scarf) {
    const f = (a, i) => i < 4 && cos(a) > .5 ? .8 : 1;
    g.lathe([[1.36, .185, .13, 0, -.03], [1.44, .14, .11, 0, -.02], [1.52, .092, .09, 0, -.02], [1.6, .096, .095, 0, -.03]], 12, (i, s) => i ? o.scarf : tr, wScarf, { capA: false, capB: false, f });
    g.lathe([[1.58, .098, .11, 0, -.03], [1.66, .102, .118, 0, -.022], [1.73, .1, .114, 0, -.012], [1.785, .07, .08, 0, -.012], [1.808, .02, .025, 0, -.015]], 12, o.scarf, H, { capA: false, f: (a, i) => i < 2 && cos(a) > .62 ? .62 : 1 });
  }
  if (o.shawl) {
    g.lathe([[1.17, .245, .165, 0, -.012], [1.26, .236, .162, 0, -.008], [1.36, .222, .142], [1.43, .165, .108], [1.475, .098, .08, 0, -.012]], 13, i => i ? o.shawl : tr, q => { const c = clamp((abs(q.x) - .13) / .16, 0, .6) * smooth((1.44 - q.y) / .1); return [[B.chest, 1 - c], [q.x > 0 ? B.armL : B.armR, c]]; }, { capA: false, capB: false, f: (a, i) => i < 2 && cos(a) > .8 ? 1.06 : 1 });
    for (const k of [-1, 1]) g.bar([k * .03, 1.36, .14], [k * .065, 1.0, .17], .03, .045, o.shawl, wTorso, 4);
  }
  if (o.mantle) { // a cloth over the left shoulder, wrapped round to the right hip
    const N = 9, rows = [];
    for (let i = 0; i <= N; i++) { const a = PI * 2 * i / N, y = 1.2 + .21 * sin(a), r = lerp(.19, .155, smooth((y - 1) / .4)); rows.push({ c: V(sin(a) * r * 1.02, y, cos(a) * (r * .72 + .03)), u: V(0, .085, 0), v: V(sin(a) * .022, 0, cos(a) * .022) }); }
    g.loft(rows, 5, o.mantle, wTorso, { capA: false, capB: false });
    g.loft([{ c: V(.12, 1.43, -.06), u: V(.075, 0, 0), v: V(0, 0, .03) }, { c: V(.11, 1.2, -.135), u: V(.09, 0, 0), v: V(0, 0, .02) }, { c: V(.09, .95, -.165), u: V(.1, 0, 0), v: V(0, 0, .02) }, { c: V(.08, long ? .62 : .75, -.21), u: V(.115, 0, 0), v: V(0, 0, .02) }], 6, i => i === 2 ? o.mantle : o.mantle, q => q.y > .97 ? wTorso(q) : wSkirt(q));
  }
  // what they carry; prop bone: origin in the hand (bundle: chest frame, at the breast)
  const P = B.prop;
  if (o.prop === 'stick') { g.bar([0, -.9, .02], [0, .22, 0], .014, .018, C.wood, P, 5); g.bar([0, .2, 0], [0, .25, .09], .02, .015, C.wood, P, 5); }
  if (o.prop === 'bundle') { g.ball([0, .1, .23], [.19, .13, .13], C.linen, P, 9, 5, { f: a => 1 + .06 * cos(a * 5) }); g.ball([.03, .23, .23], [.05, .05, .045], o.trim, P, 6, 4); g.lathe([[.09, .196, .137, 0, .23], [.12, .194, .135, 0, .23]], 9, o.trim === C.linen ? C.rust : o.trim, P, { capA: false, capB: false }); }
  if (o.prop === 'basket') { g.lathe([[-.27, .1, .1], [-.2, .135, .13], [-.12, .15, .145], [-.09, .155, .15], [-.1, .13, .125]], 10, i => i % 2 ? C.wicker : 0x94703c, P); for (const [x, z, c] of [[.05, .03, 0xb5502e], [-.05, .05, 0xc98a3a], [0, -.06, C.linen]]) g.ball([x, -.075, z], [.055, .045, .055], c, P, 6, 4);
    const pt = i => [.14 * cos(PI * i / 6), -.1 + .115 * sin(PI * i / 6), 0]; for (let i = 0; i < 6; i++) g.bar(pt(i), pt(i + 1), .011, .011, 0x94703c, P, 4); }
  if (o.prop === 'lamp') { g.lathe([[-.03, .03, .03], [0, .062, .062], [.03, .055, .055], [.04, .02, .02]], 8, C.pot, P); g.bar([0, .01, .05], [0, .03, .11], .022, .014, C.pot, P, 5); g.bar([0, .01, -.05], [0, .02, -.09], .01, .014, C.pot, P, 4); }
  return g.build();
}

const cache = [], shared = {};
function materials() {
  if (!shared.mat) {
    shared.mat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: .88, side: THREE.DoubleSide, emissive: 0x100c12 });
    shared.flameMat = new THREE.MeshBasicMaterial({ color: 0xffb552, fog: false });
    shared.flame = new THREE.ConeGeometry(.018, .07, 6).translate(0, .035, 0);
    shared.inverses = BIND.map(b => new THREE.Matrix4().makeTranslation(-b[0], -b[1], -b[2]));
  }
  return shared;
}
const geometryOf = i => cache[i] || (cache[i] = buildGeometry(VARIANTS[i]));
/** Build all shapes ahead of time (about 0.1 s) so that the first spawn does not hitch. */
export function prewarmVillagerModels() { materials(); VARIANTS.forEach((_, i) => geometryOf(i)); }

// ---------------------------------------------------------------- poses
// Pose vector: hips xyz, hips rot xyz | chest rot | head rot | hand L, hand R (from the chest joint, in its frame) | feet (ankle xyz + pitch) | elbow out L, R | hands in body space 0..1 | prop tilt x, z | elbow forward
const HX = 0, HR = 3, CR = 6, HD = 9, HL = 12, HRT = 15, FL = 18, FR = 22, EL = 26, ER = 27, GROUND = 28, PX = 29, PZ = 30, EF = 31, NP = 32;
const set = (p, i, x, y, z) => { p[i] = x; p[i + 1] = y; p[i + 2] = z; };
const bell = (t, c, w) => { t = (t - c) / w; return t * t < 1 ? (1 - t * t) ** 2 : 0; };
const ramp = (t, a, b) => smooth((t - a) / (b - a));

function stand(p, o, e, stoop) {
  const b = sin(e * 1.9), sway = sin(e * .7);
  set(p, HX, .012 * sway, .925 - stoop * .05 + .004 * b, -.02 * stoop); set(p, HR, .03 + stoop * .12, 0, .012 * sway);
  set(p, CR, .02 + stoop * .3 + .012 * b, 0, -.012 * sway); set(p, HD, -.02 - stoop * .3, 0, 0);
  set(p, HL, .2, -.17, .1); set(p, HRT, -.2, -.17, .1);
  set(p, FL, .1, .08, .03); p[FL + 3] = 0; set(p, FR, -.1, .08, -.04); p[FR + 3] = 0;
  p[EL] = p[ER] = .45; p[GROUND] = 0; p[PX] = p[PZ] = 0; p[EF] = -1;
}
/** Step cycle. ph 0..1; travel = metres a foot moves on the ground during its stance. */
function legs(p, i, ph, duty, travel, lift, kick, x) {
  ph -= Math.floor(ph);
  if (ph < duty) { const u = ph / duty; p[i + 2] = travel * (.5 - u); p[i + 1] = .08 + .07 * ramp(u, .72, 1) * min(1, travel); p[i + 3] = -.25 * (1 - ramp(u, 0, .16)) * min(1, travel * 1.6) + .7 * ramp(u, .7, 1) * min(1, travel); }
  else { const u = (ph - duty) / (1 - duty); p[i + 2] = travel * (-.5 + smooth(u)) - kick * .22 * bell(u, .25, .4); p[i + 1] = .08 + lift * sin(PI * min(1, u * 1.06)) + kick * .16 * bell(u, .32, .4) + .07 * (1 - ramp(u, 0, .3)) * min(1, travel); p[i + 3] = lerp(.7 + kick * .5, -.25, ramp(u, .1, .85)) * min(1, travel * 1.6); }
  p[i] = x;
}

const _v = V(), _w = V(), _x = V(), _y = V(), _z = V(), _k = V(), _p = V(), _t = V(), _m = new THREE.Matrix4(), _e = new THREE.Euler(0, 0, 0, 'YXZ'), _q = new THREE.Quaternion();
const hipsP = V(), hipsQ = new THREE.Quaternion(), chestP = V(), chestQ = new THREE.Quaternion(), headP = V(), headQ = new THREE.Quaternion(), kneeL = V(), kneeR = V(), ankL = V(), ankR = V();
/** Turn a bone so that its -Y runs along dir and its +Z leans to zref. */
function aim(bone, at, dir, zref) {
  _y.copy(dir).negate(); _x.crossVectors(_y, zref); if (_x.lengthSq() < 1e-6) _x.set(1, 0, 0); _x.normalize(); _z.crossVectors(_x, _y);
  bone.position.copy(at); bone.quaternion.setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
}
/** Two-bone IK from root to target with the joint bending towards pole; end point stays in target, joint in out. */
function limb(b1, b2, root, target, l1, l2, pole, zs, out) {
  _v.copy(target).sub(root); let d = _v.length(); if (d < 1e-4) { _v.set(0, -1, 0); d = 1e-4; } else _v.divideScalar(d);
  const D = clamp(d, abs(l1 - l2) + .02, (l1 + l2) * .998), a = (l1 * l1 - l2 * l2 + D * D) / (2 * D), h = sqrt(max(0, l1 * l1 - a * a));
  _k.copy(pole).addScaledVector(_v, -pole.dot(_v)); if (_k.lengthSq() < 1e-6) _k.set(0, 0, 1); _k.normalize();
  out.copy(root).addScaledVector(_v, a).addScaledVector(_k, h); target.copy(root).addScaledVector(_v, D);
  _k.multiplyScalar(zs); _w.copy(out).sub(root).normalize(); aim(b1, root, _w, _k); _w.copy(target).sub(out).normalize(); aim(b2, out, _w, _k);
}

// ---------------------------------------------------------------- model
/** s = { speed, anim, t, elapsed, lookYaw, side }. Without anim the speed picks idle, walk or the frightened run. */
export function createVillagerModel(index) {
  const o = VARIANTS[index], M = materials(), root = new THREE.Group(), body = new THREE.Group(), bones = BIND.map(b => { const n = new THREE.Bone(); n.position.set(...b); body.add(n); return n; });
  const mesh = new THREE.SkinnedMesh(geometryOf(index), M.mat); mesh.castShadow = true; mesh.receiveShadow = true; mesh.boundingSphere = new THREE.Sphere(V(0, .9, 0), 1.4);
  body.add(mesh); mesh.bind(new THREE.Skeleton(bones, M.inverses), new THREE.Matrix4()); root.add(body);
  let flame = null; if (o.prop === 'lamp') { flame = new THREE.Mesh(M.flame, M.flameMat); flame.position.set(0, .03, .115); bones[B.prop].add(flame); }
  const female = o.female || o.kind === 'woman', elder = o.kind === 'elder', stoop = elder ? 1 : 0, scale = (elder ? .95 : female ? .955 : 1.02) + (index * 7 % 5 - 2) * .008; body.scale.setScalar(scale);
  const p = new Float32Array(NP), from = new Float32Array(NP), cur = new Float32Array(NP);
  let mode = '', blend = 1, blendTime = .25, phase = index * .37 % 1, look = 0, gait = 0;

  const holdProp = (busy) => { // hands that carry something keep it
    if (o.prop === 'bundle') { if (busy < 2) { set(p, HL, .1, .03, .33); p[EL] = .8; } set(p, HRT, -.1, .0, .33); p[ER] = .8; }
    else if (o.prop === 'basket') { if (busy) set(p, HL, .27, .02, .2); else set(p, HL, .26, -.06, .2); p[EL] = .7; }
    else if (o.prop === 'lamp') { set(p, HRT, -.2, busy ? .1 : .08, .36); p[ER] = .5; }
    else if (o.prop === 'stick') { set(p, HRT, -.25, -.03, .3); p[ER] = .4; }
  };
  const POSES = {
    idle(s, e) { // weight on one leg, wringing hands, looking up and down the street
      stand(p, o, e, stoop); const l = sin(e * .55) + .6 * sin(e * 1.27 + 1); p[HD + 1] = l * .55; p[CR + 1] = l * .15; const wr = .012 * sin(e * 5);
      set(p, HL, .05, -.05 + wr, .24); set(p, HRT, -.04, -.06 - wr, .25); p[EL] = p[ER] = .7; if (index % 3 === 2) { set(p, HL, .07, .2, .16); p[HD + 2] = .08; } holdProp(0);
    },
    talk(s, e) {
      stand(p, o, e, stoop); const on = smooth(sin(e * .9 + (s.side || 0) * PI) * 2 + .5), g1 = sin(e * 3.3), g2 = sin(e * 2.3 + 1);
      set(p, HL, .17 + .05 * g2 * on, lerp(-.1, .1 + .06 * g1, on), .3); set(p, HRT, -.15, lerp(-.1, .06 + .07 * g2, on), .3); p[EL] = p[ER] = .5;
      p[HD] += .06 * sin(e * 2.1) * (1 - on) + .05 * g1 * on; p[HD + 1] = .5 * bell(((e * .13 + index * .3) % 1), .5, .12); p[CR] += .05 * on; p[HD + 2] = .05 * g2; holdProp(0);
    },
    gasp(s, e, t) { // start back, hands to the face
      stand(p, o, e, stoop); const k = ramp(t, 0, .22), sh = .008 * sin(e * 34) * k;
      p[HX + 1] -= .06 * k; p[HX + 2] -= .1 * k; p[HR] -= .12 * k; p[CR] -= .16 * k; p[HD] += .1 * k; p[FR + 2] -= .2 * k; p[FR + 1] += .09 * bell(t, .12, .14);
      set(p, HL, .055 + sh, .4, .17); set(p, HRT, -.055 + sh, .4, .17); p[EL] = p[ER] = .75; if (index % 2) set(p, HL, .2, .2, .36); holdProp(1);
    },
    cower(s, e) { // down on the haunches, arms over the head, shaking
      const sh = .006 * sin(e * 31) + .005 * sin(e * 23.7), b = .012 * sin(e * 4.6);
      set(p, HX, sh, .4 + b, -.1); set(p, HR, .5, 0, sh); set(p, CR, .52 + b, 0, sh * 2); set(p, HD, .42, 0, 0);
      set(p, HL, .055 + sh, .56, .1); set(p, HRT, -.055 + sh, .53, .13); p[EL] = p[ER] = .75; p[EF] = 1; p[GROUND] = 0; p[PX] = p[PZ] = 0;
      set(p, FL, .12, .08, .1); p[FL + 3] = 0; set(p, FR, -.12, .1, -.12); p[FR + 3] = .5;
      if (o.prop === 'stick' || o.prop === 'lamp') { set(p, HRT, -.26, o.prop === 'lamp' ? -.1 : .12, .34); } else if (o.prop === 'basket') set(p, HL, .3, -.02, .24); else if (o.prop === 'bundle') { set(p, HRT, -.12, .02, .32); p[ER] = .8; }
    },
    move(s, e) {
      const v = s.speed, run = elder ? 0 : smooth((v - 2) / 1.6), hurry = elder ? smooth((v - 1) / 1.2) : run;
      const f = elder ? .95 + v * .42 : lerp(.62 + v * .3, (female ? 1.32 : 1.1) + v * .13, run), duty = lerp(.62, elder ? .56 : .38, hurry), T = v / f * duty; gait = f;
      const a = phase * 2 * PI; stand(p, o, e, stoop);
      legs(p, FL, phase, duty, T, lerp(.07, .13, run), run, .075); legs(p, FR, phase + .5, duty, elder ? T * .82 : T, lerp(.07, .13, run), run, -.075);
      p[HX + 1] = lerp(.915, .87, run) - stoop * .06 - .035 * v / 4 * cos(a * 2 - .5) * (run ? -1 : 1); p[HX] = -.02 * sin(a) * (elder ? 1.8 : 1);
      set(p, HR, .05 + .14 * run + stoop * .16, -.1 * cos(a) * (.4 + run), (elder ? .07 : .02) * sin(a)); set(p, CR, .03 + .1 * run + stoop * .34, .16 * cos(a) * (.5 + run), -(elder ? .06 : .02) * sin(a)); set(p, HD, -.1 * run - stoop * .34, -.06 * cos(a) * (.5 + run), 0);
      const sw = cos(a) * lerp(.16, .27, run), up = lerp(-.2, -.02, run);
      set(p, HL, .21, up + .06 * run * -cos(a), lerp(.05, .14, run) - sw); set(p, HRT, -.21, up + .06 * run * cos(a), lerp(.05, .14, run) + sw); p[EL] = p[ER] = .3;
      const flap = .05 * run * sin(a * 2);
      if (run > 0 && !o.prop) {
        if (index % 4 === 0) { // both arms up in fright
          set(p, HL, lerp(p[HL], .3, run), lerp(p[HL + 1], .52 + flap, run), lerp(p[HL + 2], .16, run)); set(p, HRT, lerp(p[HRT], -.3, run), lerp(p[HRT + 1], .5 - flap, run), lerp(p[HRT + 2], .2, run)); p[EL] = p[ER] = lerp(.3, .9, run);
        } else if (female) { set(p, HL, .23, lerp(p[HL + 1], -.2 + flap * .4, run), lerp(p[HL + 2], .2, run)); set(p, HRT, -.23, lerp(p[HRT + 1], -.2 - flap * .4, run), lerp(p[HRT + 2], .2, run)); p[EL] = p[ER] = .6; } // skirts gathered up
      }
      holdProp(run > .5 ? 1 : 0); if (o.prop === 'bundle' && run) { p[HL + 1] += flap * .2; p[HRT + 1] += flap * .2; }
      if (o.prop === 'basket' && run) { p[HRT] = lerp(p[HRT], -.3, run); p[HRT + 1] = lerp(p[HRT + 1], .4 + flap, run); p[HRT + 2] = lerp(p[HRT + 2], .18, run); }
      if (o.prop === 'stick') { p[HRT + 2] = .28 + .2 * cos(a); p[HRT + 1] += .05 * max(0, sin(a)); p[PX] = .3 * cos(a); }
    },
    stumble(s, e, t) { // trips, down on hands and knees, scrambles up
      const d = ramp(t, .04, .26) * (1 - ramp(t, .55, .95)), up = ramp(t, .5, .8) * (1 - ramp(t, .82, 1)); stand(p, o, e, stoop);
      p[HX + 1] = lerp(p[HX + 1], .5, d); p[HX + 2] = .06 * d; p[HR] = lerp(p[HR], .95, d); p[CR] = lerp(p[CR], .38, d); p[HD] = lerp(p[HD], -.55, d);
      set(p, HL, lerp(.25, .2, d), lerp(.1, .1, d), lerp(.4, .66, d)); set(p, HRT, lerp(-.25, -.2, d), lerp(.05, .1, d), lerp(.4, .6, d)); p[GROUND] = d;
      set(p, FL, .1, .08 + .03 * d, lerp(.05, -.34, d) + .5 * up); p[FL + 3] = 1.25 * d * (1 - up); set(p, FR, -.1, .08 + .03 * d, lerp(-.1, -.4, d)); p[FR + 3] = 1.25 * d; p[EL] = p[ER] = .7; p[PX] = -1.2 * d;
      if (o.prop === 'bundle') { p[HRT + 1] = lerp(0, .1, d); }
    },
    beckon(s, e) { // at the open door: come, quickly
      stand(p, o, e, stoop); const w = sin(e * 7.5), c = sin(e * 3.7); p[HR] += .08; p[CR] += .1 + .03 * w; p[HD + 1] = .25 * sin(e * 1.3); set(p, FL, .1, .08, .16); p[HX + 1] -= .03;
      const n = o.prop === 'basket' ? HRT : HL, k = n === HL ? 1 : -1; set(p, HL, .2, -.17, .1); holdProp(0);
      set(p, n, k * (.24 - .06 * w), .36 + .07 * w, .32 - .12 * w); p[n === HL ? EL : ER] = .7; p[HX + 1] += .012 * c;
    },
    help(s, e) { // an arm round someone's back, the other hand on their arm; s.side = where the other one is (+1 left)
      POSES.move(s, e); const k = s.side >= 0 ? 1 : -1, a = k > 0 ? HL : HRT, b = k > 0 ? HRT : HL;
      if (!(o.prop && (o.prop === 'basket') === (k > 0) && o.prop !== 'bundle')) set(p, a, k * .42, .16, -.1); if (!o.prop) set(p, b, k * .1, .02, .36); p[CR + 1] += k * .12; p[CR + 2] += -k * .05; p[HR + 2] += -k * .04; p[EL] = p[ER] = .4;
    },
  };

  function solve(s) {
    hipsP.set(cur[HX], cur[HX + 1], cur[HX + 2]); hipsQ.setFromEuler(_e.set(cur[HR], cur[HR + 1], cur[HR + 2]));
    chestP.set(0, .17, 0).applyQuaternion(hipsQ).add(hipsP); chestQ.setFromEuler(_e.set(cur[CR], cur[CR + 1] + look * .3, cur[CR + 2])).premultiply(hipsQ);
    headP.set(...HEAD).applyQuaternion(chestQ).add(chestP); headQ.setFromEuler(_e.set(cur[HD], clamp(cur[HD + 1] + look * .7, -1.25, 1.25), cur[HD + 2])).premultiply(chestQ);
    bones[B.hips].position.copy(hipsP); bones[B.hips].quaternion.copy(hipsQ); bones[B.chest].position.copy(chestP); bones[B.chest].quaternion.copy(chestQ); bones[B.head].position.copy(headP); bones[B.head].quaternion.copy(headQ);
    for (let l = 0; l < 2; l++) { // 0 left, 1 right
      const k = l ? -1 : 1, i = l ? HRT : HL, f = l ? FR : FL, knee = l ? kneeR : kneeL, ank = l ? ankR : ankL;
      _t.set(cur[i], cur[i + 1], cur[i + 2]); const G = cur[GROUND]; _p.copy(_t); _t.applyQuaternion(chestQ).add(chestP).lerp(_p, G);
      _p.set(k * SH, .28, 0).applyQuaternion(chestQ).add(chestP); const out = l ? cur[ER] : cur[EL];
      _w.set(k * out, -1 + out * .6, cur[EF] * (1 - out * .5)).applyQuaternion(chestQ); const pole = arm.copy(_w); // elbow: down, out and back
      limb(bones[l ? B.armR : B.armL], bones[l ? B.foreR : B.foreL], _p, _t, UA, FA - .05, pole, -1, elbow); hand[l].copy(_t).addScaledVector(_w.copy(_t).sub(elbow).normalize(), .06);
      ank.set(cur[f], cur[f + 1], cur[f + 2]); _p.set(k * .09, 0, 0).applyQuaternion(hipsQ).add(hipsP); arm.set(k * .12, 0, 1);
      limb(bones[l ? B.thighR : B.thighL], bones[l ? B.shinR : B.shinL], _p, ank, TH, SN, arm, 1, knee);
      const b = bones[l ? B.footR : B.footL]; b.position.copy(ank); b.quaternion.setFromEuler(_e.set(cur[f + 3], k * .12, 0));
    }
    // skirt: the front follows the leading leg, the back the trailing one
    for (let n = 0; n < 2; n++) {
      const lead = (kneeL.z > kneeR.z) === (n === 0), kn = lead ? kneeL : kneeR, up = bones[n ? B.skB : B.skF], lo = bones[n ? B.skB2 : B.skF2], az = n ? min(ankL.z, ankR.z) : max(ankL.z, ankR.z), ay = n ? (ankL.z < ankR.z ? ankL.y : ankR.y) : (ankL.z > ankR.z ? ankL.y : ankR.y);
      _w.set((kneeL.x + kneeR.x) / 2 - hipsP.x, kn.y - hipsP.y, kn.z - hipsP.z).normalize(); arm.set(0, .3, 1); aim(up, hipsP, _w, arm); _p.copy(hipsP).addScaledVector(_w, TH);
      _w.set(0, min(-.16, ay - kn.y - .06), (az - kn.z) * .8); if (n && _w.z < 0) _w.y = min(_w.y, _w.z * .8); _w.normalize(); aim(lo, _p, _w, arm);
    }
    const pr = bones[B.prop];
    if (o.prop === 'bundle') { pr.position.copy(chestP); pr.quaternion.copy(chestQ); }
    else if (o.prop) { pr.position.copy(hand[o.prop === 'basket' ? 0 : 1]); pr.quaternion.setFromEuler(_e.set(cur[PX], 0, cur[PZ])); if (o.prop === 'stick') { const L = (pr.position.y - .01) / .9; pr.scale.set(1, clamp(L, .5, 1.25), 1); } if (o.prop === 'basket' && pr.position.y < .29) pr.position.y = .29; }
    if (flame) { const w = 1 + .25 * sin(s.elapsed * 23) + .15 * sin(s.elapsed * 37); flame.scale.set(1, w, 1); }
  }
  const arm = V(), elbow = V(), hand = [V(), V()];

  return {
    root, variant: o, index, height: 1.7 * scale, mesh,
    animate(s, dt) {
      const name = POSES[s.anim] ? s.anim : s.speed > .15 ? 'move' : 'idle';
      if (name !== mode) { from.set(cur); blend = mode ? 0 : 1; blendTime = name === 'gasp' || name === 'stumble' ? .12 : mode === 'cower' ? .4 : .24; mode = name; }
      phase += gait * dt; phase -= Math.floor(phase); if (name !== 'move' && name !== 'help') gait = 0;
      POSES[name](s, s.elapsed + index * 1.7, clamp(s.t || 0, 0, 1));
      blend = min(1, blend + dt / blendTime); const k = smooth(blend); for (let i = 0; i < NP; i++) cur[i] = blend < 1 ? lerp(from[i], p[i], k) : p[i];
      look = damp(look, clamp(s.lookYaw || 0, -1.9, 1.9), 7, dt); solve(s);
    },
    reset() { mode = ''; look = 0; },
  };
}
