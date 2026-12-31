// Geometry collector for the wooden horse: coloured, wood-grained triangles with one extra vec4 per vertex.
import * as THREE from 'three';
import { makeRng } from '../world/props-kit.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), _c = new THREE.Color(), _n = V(), _a = V(), _b = V();
export { V };

/** Greyscale wood grain; u runs along the plank (2.4 m per repeat), v across it. */
let grain = null;
export function grainTexture() {
  if (grain) return grain;
  const S = 256, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d'), r = makeRng(77);
  g.fillStyle = '#f0f0f0'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 90; i++) {
    const y = r() * S, k = r.range(0.4, 2.4), a = r.range(0.06, 0.34), n = 1 + Math.floor(r() * 3), ph = r() * 7;
    g.strokeStyle = `rgba(40,30,26,${a})`; g.lineWidth = k;
    for (const o of [-S, 0, S]) { g.beginPath(); for (let x = 0; x <= S; x += 8) g.lineTo(x, y + o + Math.sin(x / S * Math.PI * 2 * n + ph) * k * 1.6); g.stroke(); }
  }
  for (let i = 0; i < 5; i++) { const x = r.range(20, 236), y = r.range(12, 244); for (let k = 5; k > 0; k--) { g.fillStyle = k % 2 ? 'rgba(40,28,22,.32)' : 'rgba(230,225,220,.35)'; g.beginPath(); g.ellipse(x, y, k * 3.2, k * 1.4, 0, 0, 7); g.fill(); } }
  grain = new THREE.CanvasTexture(c); grain.wrapS = grain.wrapT = THREE.RepeatWrapping; grain.colorSpace = THREE.NoColorSpace; grain.anisotropy = 8;
  return grain;
}

export class Geo {
  /** extra(p, n, out[4]) fills the vec4 of a vertex; it may be replaced at any time while building */
  constructor(seed, extra = null) { this.rng = makeRng(seed); this.p = []; this.c = []; this.uv = []; this.x = []; this.extra = extra; this.m = null; this.vary = 0.1; }
  tri(a, b, c, col, out = null, uv = null) {
    _n.crossVectors(_a.subVectors(b, a), _b.subVectors(c, a));
    let u = uv;
    if (out && _n.dot(out) < 0) { const t = b; b = c; c = t; _n.negate(); if (u) u = [u[0], u[1], u[4], u[5], u[2], u[3]]; }
    _n.normalize(); _c.set(col);
    const n = _n.clone(), e = [0, 0, 0, 0]; let i = 0;
    for (const q of [a, b, c]) {
      let w = q; if (this.m) w = q.clone().applyMatrix4(this.m);
      this.p.push(w.x, w.y, w.z); this.c.push(_c.r, _c.g, _c.b); this.uv.push(u ? u[i * 2] : 0, u ? u[i * 2 + 1] : 0); i++;
      if (this.extra) { this.extra(w, n, e); this.x.push(e[0], e[1], e[2], e[3]); }
    }
  }
  quad(a, b, c, d, col, out = null, uv = null) {
    this.tri(a, b, c, col, out, uv && [uv[0], uv[1], uv[2], uv[3], uv[4], uv[5]]); this.tri(a, c, d, col, out, uv && [uv[0], uv[1], uv[4], uv[5], uv[6], uv[7]]);
  }
  tone(col, k = this.vary) { const f = 1 + (this.rng() - 0.5) * 2 * k; return new THREE.Color(col).multiplyScalar(f); }
  /** beam from a to b, w wide (along side), h high; side is a direction roughly across the beam */
  beam(a, b, w, h, col, side = V(1, 0, 0), vary) {
    const t = V().subVectors(b, a), L = t.length(); t.normalize();
    const up = V().crossVectors(t, side).normalize(), s = V().crossVectors(up, t).normalize(), k = this.tone(col, vary), o = this.rng() * 3, P = [];
    for (const e of [a, b]) for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) P.push(e.clone().addScaledVector(s, i * w / 2).addScaledVector(up, j * h / 2));
    const N = [up.clone().negate(), s, up, s.clone().negate()], U = L / 2.4;
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4, q = o + i * 0.23; this.quad(P[i], P[j], P[j + 4], P[i + 4], k, N[i], [q, q, q, q + 0.2, q + U, q + 0.2, q + U, q]); }
    this.quad(P[0], P[1], P[2], P[3], k, t.clone().negate()); this.quad(P[4], P[5], P[6], P[7], k, t);
  }
  box(x, y, z, w, h, d, col, vary) { this.beam(V(x, y, z - d / 2), V(x, y, z + d / 2), w, h, col, V(1, 0, 0), vary); }
  /** tube through points [x,y,z,r] */
  tube(pts, sides, col, vary = 0.05) {
    const k = this.tone(col, vary), up = V(), t = V(), rings = [], n = pts.length, C = pts.map(p => V(p[0], p[1], p[2]));
    for (let i = 0; i < n; i++) {
      t.subVectors(C[Math.min(i + 1, n - 1)], C[Math.max(i - 1, 0)]).normalize();
      if (!i) up.set(Math.abs(t.y) > 0.9 ? 1 : 0, Math.abs(t.y) > 0.9 ? 0 : 1, 0);
      const a = V().crossVectors(up, t).normalize(), b = V().crossVectors(t, a).normalize(); up.copy(b);
      rings.push(Array.from({ length: sides }, (_, s) => { const w = (s + 0.5) / sides * Math.PI * 2; return C[i].clone().addScaledVector(a, Math.cos(w) * pts[i][3]).addScaledVector(b, Math.sin(w) * pts[i][3]); }));
    }
    const o = V();
    for (let i = 0; i < n - 1; i++) for (let s = 0; s < sides; s++) { const l = (s + 1) % sides; o.addVectors(rings[i][s], rings[i][l]).add(rings[i + 1][s]).add(rings[i + 1][l]).multiplyScalar(0.25).sub(C[i].clone().lerp(C[i + 1], 0.5)); this.quad(rings[i][s], rings[i][l], rings[i + 1][l], rings[i + 1][s], k, o); }
    for (const [r, c, d] of [[rings[0], C[0], C[1]], [rings[n - 1], C[n - 1], C[n - 2]]]) for (let s = 1; s < sides - 1; s++) this.tri(r[0], r[s], r[s + 1], k, V().subVectors(c, d));
  }
  rope(a, b, sag, r, col = 0xa58c62, seg = 8, sides = 5) { const p = []; for (let i = 0; i <= seg; i++) { const t = i / seg, q = a.clone().lerp(b, t); p.push([q.x, q.y - sag * 4 * t * (1 - t), q.z, r]); } this.tube(p, sides, col); }
  /** disc or dome: centre, axis, radius, bulge along the axis */
  disc(c, ax, r, bulge, col, seg = 14, thick = 0, rim = null) {
    ax = ax.clone().normalize(); const s = V().crossVectors(ax, Math.abs(ax.y) > 0.9 ? V(1, 0, 0) : V(0, 1, 0)).normalize(), t = V().crossVectors(ax, s);
    const P = (k, a, h) => c.clone().addScaledVector(s, Math.cos(a) * r * k).addScaledVector(t, Math.sin(a) * r * k).addScaledVector(ax, h);
    for (let i = 0; i < seg; i++) {
      const a = i / seg * Math.PI * 2, b = (i + 1) / seg * Math.PI * 2, r1 = rim ? 0.8 : 1;
      if (rim) this.quad(P(1, a, 0), P(1, b, 0), P(r1, b, bulge * 0.3), P(r1, a, bulge * 0.3), rim, ax);
      const h1 = rim ? bulge * 0.3 : 0;
      this.quad(P(r1, a, h1), P(r1, b, h1), P(r1 * 0.55, b, bulge * 0.8), P(r1 * 0.55, a, bulge * 0.8), col, ax);
      this.tri(P(r1 * 0.55, a, bulge * 0.8), P(r1 * 0.55, b, bulge * 0.8), P(0, 0, bulge), col, ax);
      if (thick) { this.quad(P(1, a, 0), P(1, b, 0), P(1, b, -thick), P(1, a, -thick), rim || col, P(1, (a + b) / 2, 0).sub(c)); this.tri(P(1, a, -thick), P(1, b, -thick), P(0, 0, -thick), rim || col, ax.clone().negate()); }
    }
  }
  /**
   * A surface built of planks. P(u, v) gives the point; us and vs are the plank edges and cell limits.
   * Each strip between two us is cut into planks of random length; the edge towards larger u lies prouder (clinker).
   * o: { cols:[hex], lift:[lo, hi], len:[min, max cells], skip(center), out(center) -> outward direction, shade(center, normal) -> factor, pegs, inward, gap }
   */
  boards(P, us, vs, o) {
    const R = this.rng, [lo, hi] = o.lift || [0.02, 0.08], len = o.len || [3, 6], nv = vs.length - 1;
    for (let i = 0; i < us.length - 1; i++) {
      const gap = o.gap ? o.gap * (us[i + 1] - us[i]) : 0, u0 = us[i] + gap, u1 = us[i + 1] - gap;
      let j = 0, next = 1 + Math.floor(R() * len[1]);
      while (j < nv) {
        const e = Math.min(nv, next), k = this.tone(R.pick(o.cols), o.vary ?? 0.13), wob = R.range(-0.012, 0.012), uo = R() * 5, vo = Math.floor(R() * 5) / 5, rows = [], cells = [];
        for (let q = j; q <= e; q++) rows.push([P(u0, vs[q]), P(u1, vs[q])]);
        const nor = q => { const [a, b] = rows[q], q2 = q < rows.length - 1 ? q + 1 : q - 1, t = V().subVectors(rows[q2][0], a).add(V().subVectors(rows[q2][1], b)), n = V().crossVectors(V().subVectors(b, a), t).normalize(), c = a.clone().lerp(b, 0.5); if (n.dot(o.out(c, u0, vs[j + q])) < 0) n.negate(); return n; };
        const T = rows.map((r, q) => { const n = nor(q); return [r[0].clone().addScaledVector(n, lo + wob), r[1].clone().addScaledVector(n, hi + wob), n]; });
        let along = 0;
        for (let q = 0; q < rows.length - 1; q++) {
          const c = T[q][0].clone().add(T[q + 1][1]).multiplyScalar(0.5), L = T[q][0].distanceTo(T[q + 1][0]) / 2.4;
          const skip = o.skip && o.skip(c); cells.push(!skip);
          if (!skip) {
            const col = o.shade ? k.clone().multiplyScalar(o.shade(c, T[q][2])) : k, a0 = uo + along, a1 = a0 + L;
            this.quad(T[q][0], T[q][1], T[q + 1][1], T[q + 1][0], col, T[q][2], [a0, vo, a0, vo + 0.18, a1, vo + 0.18, a1, vo]);
            if (!o.inward) this.quad(T[q][1], T[q + 1][1], rows[q + 1][1], rows[q][1], col.clone().multiplyScalar(0.45), V().subVectors(rows[q][1], rows[q][0]));
          }
          along += L;
        }
        if (!o.inward) for (const [q, s] of [[0, 1], [rows.length - 1, -1]]) {
          if (!cells[s > 0 ? 0 : cells.length - 1]) continue;
          const dir = V().subVectors(rows[q][0], rows[q + s][0]); this.quad(T[q][0], T[q][1], rows[q][1], rows[q][0], k.clone().multiplyScalar(0.4), dir);
          if (o.pegs) for (const f of [0.22, 0.78]) { const c = T[q][0].clone().lerp(T[q][1], f).addScaledVector(V().subVectors(T[q + s][0], T[q][0]).normalize(), 0.13); if (!(o.skip && o.skip(c))) this.peg(c, T[q][2], o.pegs); }
        }
        j = e; next = e + len[0] + Math.floor(R() * (len[1] - len[0] + 1));
      }
    }
  }
  peg(c, n, r, col = 0x2e2017) {
    const s = V().crossVectors(n, Math.abs(n.x) > 0.9 ? V(0, 0, 1) : V(1, 0, 0)).normalize(), t = V().crossVectors(n, s), top = c.clone().addScaledVector(n, r * 0.7), P = [0, 1, 2, 3].map(i => c.clone().addScaledVector(s, Math.cos(i * Math.PI / 2) * r).addScaledVector(t, Math.sin(i * Math.PI / 2) * r));
    for (let i = 0; i < 4; i++) this.tri(P[i], P[(i + 1) % 4], top, col, n);
  }
  build(material, extraName = 'aL') {
    const g = new THREE.BufferGeometry(), f = (n, a, k) => g.setAttribute(n, new THREE.Float32BufferAttribute(a, k));
    f('position', this.p, 3); f('color', this.c, 3); f('uv', this.uv, 2); if (this.extra) f(extraName, this.x, 4);
    g.computeVertexNormals(); g.computeBoundingSphere(); this.p = this.c = this.uv = this.x = null;
    return new THREE.Mesh(g, material);
  }
}
