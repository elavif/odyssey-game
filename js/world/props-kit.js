// Geometry kit for props: collects coloured triangles into a few buckets (region + material) that become one mesh each.
import * as THREE from 'three';

export function makeRng(seed) {
  let a = seed >>> 0;
  const r = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  r.range = (a, b) => a + (b - a) * r();
  r.pick = l => l[Math.floor(r() * l.length)];
  return r;
}
const hash = (x, y, z) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };
const _c = new THREE.Color(), _v = new THREE.Vector3(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3();

export class Kit {
  constructor(seed = 1) { this.rng = makeRng(seed); this.buckets = new Map(); this.m = new THREE.Matrix4(); this.stack = []; this.region = 'a'; this.deform = null; this.grime = null; this.tint = 1; }
  bucket(mat) { const k = this.region + '|' + mat; let b = this.buckets.get(k); if (!b) this.buckets.set(k, b = { region: this.region, mat, pos: [], col: [], uv: [] }); return b; }
  /** run fn with a local transform */
  at(x, y, z, ry, fn, rx = 0, rz = 0, s = 1) {
    this.stack.push(this.m.clone());
    _m.compose(_v.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz, 'YXZ')), typeof s === 'number' ? _s.set(s, s, s) : _s.set(...s));
    this.m.multiply(_m); fn(); this.m.copy(this.stack.pop());
  }
  /** flat triangle list; color is a hex or (x,y,z,triIndex)=>hex in local space */
  tris(p, color, { mat = 'solid', vary = 0.08, facet = 0.05, uv = null, quad = false } = {}) {
    const b = this.bucket(mat), tone = (1 + (this.rng() - 0.5) * 2 * vary) * this.tint, fn = typeof color === 'function';
    if (!fn) _c.set(color);
    for (let i = 0; i < p.length; i += 9) {
      const f = tone * (1 + (hash(p[i], p[i + 1], p[i + 2]) - 0.5) * 2 * facet);
      if (fn && quad) { const q = i - i % 18, a = k => { let v = 0; for (let j = 0; j < 18; j += 3) v += p[Math.min(q + j, p.length - 9 + j % 9) + k]; return v / 6; }; _c.set(color(a(0), a(1), a(2), i / 9)); }
      else if (fn) _c.set(color((p[i] + p[i + 3] + p[i + 6]) / 3, (p[i + 1] + p[i + 4] + p[i + 7]) / 3, (p[i + 2] + p[i + 5] + p[i + 8]) / 3, i / 9));
      for (let j = 0; j < 9; j += 3) {
        _v.set(p[i + j], p[i + j + 1], p[i + j + 2]);
        if (this.deform) this.deform(_v);
        _v.applyMatrix4(this.m); b.pos.push(_v.x, _v.y, _v.z);
        let g = f; if (this.grime !== null) g *= 0.62 + 0.38 * Math.min(1, Math.max(0, (_v.y - this.grime) / 4));
        b.col.push(_c.r * g, _c.g * g, _c.b * g);
      }
    }
    if (uv) for (const u of uv) b.uv.push(u);
  }
  geo(g, color, o = {}) {
    const n = g.index ? g.toNonIndexed() : g;
    this.tris(n.attributes.position.array, color, o.uv === true ? { ...o, uv: n.attributes.uv.array } : o);
    g.dispose(); if (n !== g) n.dispose();
  }
  box(x, y, z, w, h, d, color, o = {}) {
    const g = new THREE.BoxGeometry(w, h, d), a = g.attributes.position, j = o.jit || 0;
    if (j) for (let i = 0; i < a.count; i++) { const X = a.getX(i), Y = a.getY(i), Z = a.getZ(i); a.setXYZ(i, X + (hash(X + x, Y, Z + z) - 0.5) * j, Y + (hash(X, Y + y, Z + x) - 0.5) * j, Z + (hash(X + z, Y, Z) - 0.5) * j); }
    if (o.ry || o.rx || o.rz) g.applyMatrix4(_m.makeRotationFromEuler(_e.set(o.rx || 0, o.ry || 0, o.rz || 0, 'YXZ')));
    g.translate(x, y, z); this.geo(g, color, o);
  }
  /** tube through points [x,y,z,r]; r may be [rx,ry] ignored for simplicity */
  tube(pts, sides, color, o = {}) {
    const out = [], rings = [], up = new THREE.Vector3(), t = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3();
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i], n = pts[Math.min(i + 1, pts.length - 1)], q = pts[Math.max(i - 1, 0)];
      t.set(n[0] - q[0], n[1] - q[1], n[2] - q[2]).normalize();
      if (i === 0) up.set(Math.abs(t.y) > 0.9 ? 1 : 0, Math.abs(t.y) > 0.9 ? 0 : 1, 0);
      a.crossVectors(up, t).normalize(); b.crossVectors(t, a).normalize(); up.copy(b);
      const ring = [];
      for (let k = 0; k < sides; k++) { const w = (k + 0.5) / sides * Math.PI * 2, c = Math.cos(w) * p[3], s = Math.sin(w) * p[3] * (o.flat || 1); ring.push([p[0] + a.x * c + b.x * s, p[1] + a.y * c + b.y * s, p[2] + a.z * c + b.z * s]); }
      rings.push(ring);
    }
    for (let i = 0; i < rings.length - 1; i++) for (let k = 0; k < sides; k++) { const l = (k + 1) % sides, A = rings[i][k], B = rings[i][l], C = rings[i + 1][l], D = rings[i + 1][k]; out.push(...A, ...B, ...C, ...A, ...C, ...D); }
    const R = rings[0], S = rings[rings.length - 1];
    for (let k = 1; k < sides - 1; k++) out.push(...R[0], ...R[k + 1], ...R[k], ...S[0], ...S[k], ...S[k + 1]);
    this.tris(out, color, o);
  }
  pole(x0, y0, z0, x1, y1, z1, r0, r1, color, o = {}) { this.tube([[x0, y0, z0, r0], [x1, y1, z1, r1]], o.sides || 6, color, o); }
  /** hanging rope */
  rope(x0, y0, z0, x1, y1, z1, sag, r, color = 0xa08a62) {
    const p = []; for (let i = 0; i <= 8; i++) { const t = i / 8; p.push([x0 + (x1 - x0) * t, y0 + (y1 - y0) * t - sag * 4 * t * (1 - t), z0 + (z1 - z0) * t, r]); }
    this.tube(p, 4, color, { vary: 0.02 });
  }
  lathe(profile, seg, color, o = {}) { this.geo(new THREE.LatheGeometry(profile.map(p => new THREE.Vector2(p[0], p[1])), seg), color, o); }
  rock(x, y, z, r, color, { squash = 0.8, detail = 2, seed = this.rng() * 99, lump = 0.32, mat, stretch = 1, ry = seed } = {}) {
    const g = new THREE.IcosahedronGeometry(1, detail), a = g.attributes.position;
    for (let i = 0; i < a.count; i++) {
      _v.fromBufferAttribute(a, i);
      const n = Math.sin(_v.x * 2.3 + seed) * Math.cos(_v.y * 2.7 + seed * 1.7) + 0.6 * Math.sin(_v.z * 4.1 + seed * 2.3 + _v.x * 3) + 0.35 * Math.sin(_v.y * 7 + seed * 3 + _v.z * 5);
      let k = 1 + n * lump * 0.5;
      const fx = Math.abs(_v.x * 0.8 + _v.y * 0.6); if (fx > 0.72) k *= 0.72 / fx + 0.06; // a broken, planar face or two
      a.setXYZ(i, _v.x * k * stretch, Math.max(-0.75, _v.y * k) * squash, _v.z * k);
    }
    g.rotateY(ry); g.scale(r, r, r); g.translate(x, y, z); this.geo(g, color, { vary: 0.07, facet: 0.09, mat });
  }
  /** Cyclopean wall in the local xy plane, facing +z: fitted irregular polygons, bevelled. x is centred, y from y0. */
  masonry(w, y0, h, block, color, { x = 0, z = 0, bulge = 0.22, mat } = {}) {
    const R = this.rng, rows = [0]; while (rows[rows.length - 1] < h - block * 0.45) rows.push(rows[rows.length - 1] + block * R.range(0.55, 0.95)); rows[rows.length - 1] = h;
    const n = rows.length - 1, joints = [], lo = -w / 2, hi = w / 2;
    for (let r = 0; r < n; r++) {
      const j = [[lo, lo]]; let p = lo + block * R.range(0.35, 1.3);
      while (p < hi - block * 0.4) { j.push([p + R.range(-0.16, 0.16) * block, p + R.range(-0.16, 0.16) * block]); p += block * R.range(0.75, 1.7); }
      j.push([hi, hi]); joints.push(j);
    }
    const lines = rows.map((y, i) => {
      const xs = new Set(); if (i > 0) joints[i - 1].forEach(j => xs.add(j[1])); if (i < n) joints[i].forEach(j => xs.add(j[0]));
      return [...xs].sort((a, b) => a - b).map(X => [X, y + (i === 0 || i === n ? 0 : R.range(-0.15, 0.15) * block)]);
    });
    const base = new THREE.Color(color), tones = [1, 1.08, 0.9, 0.97, 1.13, 0.82];
    for (let r = 0; r < n; r++) for (let k = 0; k < joints[r].length - 1; k++) {
      const [b0, t0] = joints[r][k], [b1, t1] = joints[r][k + 1], poly = [];
      for (const p of lines[r]) if (p[0] >= b0 && p[0] <= b1) poly.push(p);
      for (let i = lines[r + 1].length - 1; i >= 0; i--) { const p = lines[r + 1][i]; if (p[0] >= t0 && p[0] <= t1) poly.push(p); }
      let cx = 0, cy = 0; for (const p of poly) { cx += p[0]; cy += p[1]; } cx /= poly.length; cy /= poly.length;
      const zf = z + bulge * R.range(0.55, 1.35), g = Math.min(0.16, block * 0.075), inn = poly.map(p => { const dx = p[0] - cx, dy = p[1] - cy, l = Math.hypot(dx, dy) || 1, f = Math.max(0.6, 1 - g * 1.6 / l); return [cx + dx * f, cy + dy * f]; });
      const out = [], c = base.clone().multiplyScalar(R.pick(tones)); c.r *= R.range(0.97, 1.05); c.b *= R.range(0.93, 1.05);
      const zc = zf + bulge * 0.22;
      for (let i = 0; i < poly.length; i++) {
        const l = (i + 1) % poly.length, A = poly[i], B = poly[l], C = inn[l], D = inn[i];
        out.push(x + A[0], y0 + A[1], z, x + B[0], y0 + B[1], z, x + C[0], y0 + C[1], zf, x + A[0], y0 + A[1], z, x + C[0], y0 + C[1], zf, x + D[0], y0 + D[1], zf);
        out.push(x + D[0], y0 + D[1], zf, x + C[0], y0 + C[1], zf, x + cx, y0 + cy, zc);
      }
      const hexes = c.getHex(), dark = c.clone().multiplyScalar(0.72).getHex();
      this.tris(out, (a, b, d, i) => i % 3 === 2 ? hexes : dark, { vary: 0, facet: 0.025, mat });
    }
  }
  /** four masonry walls around a rectangle */
  ringWall(w, d, y0, h, block, color, o = {}) {
    for (let i = 0; i < 4; i++) { if (o.skip === i) continue; this.at(0, 0, 0, i * Math.PI / 2, () => this.masonry(i % 2 ? d : w, y0, h, block, color, { ...o, z: (i % 2 ? w : d) / 2 })); }
  }
  build(b, material) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3));
    if (b.uv.length === b.pos.length / 3 * 2) g.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
    g.computeVertexNormals(); g.computeBoundingSphere();
    return material ? new THREE.Mesh(g, material) : g;
  }
}
