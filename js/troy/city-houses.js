// Fills the BLOCKS of layout.js with individual houses.
import * as THREE from 'three';
import { BLOCKS, DOORS, FIRES, inStreets, heightAt } from './layout.js';
import { C } from './city-kit.js';
import * as P from './city-props.js';
import { cypress } from '../world/props-town.js';

const DIRS = [{ n: [0, 1], yaw: 0 }, { n: [1, 0], yaw: Math.PI / 2 }, { n: [0, -1], yaw: Math.PI }, { n: [-1, 0], yaw: -Math.PI / 2 }];
const DW = 1.12, DH = 2.12; export const DOOR = { w: DW, h: DH };

/** cut a rectangle into plots without cutting through a door */
function split(r, R, out) {
  const w = r.x1 - r.x0, d = r.z1 - r.z0, limW = r.lim || (r.lim = R.range(6.2, 9.8));
  if (Math.max(w, d) <= limW || (w < 7.6 && d < 7.6)) { out.push(r); return; }
  const alongX = w > d, lo = alongX ? r.x0 : r.z0, hi = alongX ? r.x1 : r.z1, L = hi - lo, min = 3.8;
  for (let k = 0; k < 40; k++) {
    let c = L > 22 ? lo + L * R.range(0.4, 0.6) : lo + R.range(Math.max(min, L * 0.34), Math.min(L - min, L * 0.66)); c = Math.round(c * 20) / 20;
    const hit = DOORS.some(o => alongX ? (Math.abs(o.z - r.z0) < 0.01 || Math.abs(o.z - r.z1) < 0.01) && Math.abs(o.x - c) < 1.05 : (Math.abs(o.x - r.x0) < 0.01 || Math.abs(o.x - r.x1) < 0.01) && Math.abs(o.z - c) < 1.05);
    if (hit) continue;
    split({ ...r, lim: 0, [alongX ? 'x1' : 'z1']: c }, R, out); split({ ...r, lim: 0, [alongX ? 'x0' : 'z0']: c }, R, out); return;
  }
  out.push(r);
}

/** @returns lots with front heights, for whoever hangs things between houses */
export function buildHouses(K, region) {
  const R = K.rng, lots = [];
  for (const b of BLOCKS) {
    if (b.kind !== 'house') continue;
    let r = { x0: b.x - b.hx, x1: b.x + b.hx, z0: b.z - b.hz, z1: b.z + b.hz }; const plots = [];
    if (r.x0 === -36 && r.z0 === -146) { split({ ...r, z0: -112 }, R, plots); split({ ...r, z1: -112, x1: -28 }, R, plots); }          // the wings of the court are built by city-monuments.js
    else if (r.x1 === 56 && r.z0 === -146) { split({ ...r, z0: -112 }, R, plots); split({ ...r, z1: -112, x0: 28 }, R, plots); }
    else split(r, R, plots);
    for (const p of plots) { p.top = b.top; lots.push(house(K, p, region)); }
  }
  return lots;
}

function house(K, p, region) {
  const R = K.rng, w = p.x1 - p.x0, d = p.z1 - p.z0, cx = (p.x0 + p.x1) / 2, cz = (p.z0 + p.z1) / 2;
  let g1 = -9, g0 = 99; for (const x of [p.x0, p.x1]) for (const z of [p.z0, p.z1]) { const g = heightAt(x, z); g1 = Math.max(g1, g); g0 = Math.min(g0, g); }
  K.region = region(cx, cz); K.grime = g1 - 1.6;
  const faces = DIRS.map((D, i) => {
    const len = i % 2 ? d : w, hold = i % 2 ? w : d, fx = cx + D.n[0] * w / 2, fz = cz + D.n[1] * d / 2, k = Math.cos(D.yaw), s = Math.sin(D.yaw); let a = 99, b = -99;
    for (let u = -len / 2 + 0.25; u <= len / 2 - 0.2; u += 0.25) if (inStreets(fx + k * u + D.n[0] * 0.5, fz - s * u + D.n[1] * 0.5)) { a = Math.min(a, u - 0.25); b = Math.max(b, u + 0.25); }
    const doors = DOORS.filter(o => Math.abs(o.yaw - D.yaw) < 0.01 || Math.abs(Math.abs(o.yaw - D.yaw) - Math.PI * 2) < 0.01).filter(o => Math.abs((o.x - fx) * D.n[0] + (o.z - fz) * D.n[1]) < 0.02).map(o => (o.x - fx) * k - (o.z - fz) * s).filter(u => Math.abs(u) < len / 2);
    return { ...D, i, len, hold, fx, fz, open: b > a, a, b, doors, market: Math.abs(cx) < 36 && cz < -57 && cz > -96, court: D.n[1] < 0 && cz < -100 && fz < -111 };
  });
  const seen = faces.some(f => f.open), color = R.pick(C.plaster), room = p.top - g1 + (seen ? 0 : R.range(0.4, 3.4)), onFire = FIRES.some(f => f.roof && f.x > p.x0 - 0.1 && f.x < p.x1 + 0.1 && f.z > p.z0 - 0.1 && f.z < p.z1 + 0.1);
  const h1 = R.range(2.85, 3.15), pp = R.range(0.35, 0.65), can2 = room > 5.3, can3 = room > 8.4, big = Math.min(w, d) > 5.4;
  let kind = onFire ? 'fire' : !can2 ? 'one' : R() < 0.5 ? 'two' : big && R() < 0.72 ? 'set' : can3 && R() < 0.6 ? 'three' : R() < 0.55 ? 'one' : 'two';
  if (!seen && kind === 'one' && can2) kind = 'two';
  const H = kind === 'fire' ? room - 0.45 : kind === 'one' || kind === 'set' ? Math.min(h1, room - pp) : kind === 'three' ? Math.min(h1 + 5.3, room - pp) : Math.min(h1 + R.range(2.45, 2.8), room - pp), P0 = kind === 'fire' ? 0.45 : pp;
  if (!seen && w > 5 && d > 5 && !onFire && R() < 0.16 && Math.abs(cx) < 50) { for (let i = 0; i < 3; i++) K.at(R.range(p.x0 + 1.5, p.x1 - 1.5), g1, R.range(p.z0 + 1.5, p.z1 - 1.5), 0, () => cypress(K, R.range(8, 12))); K.grime = null; return { ...p, g: g1, front: 0, h1, seen, H: 0 }; }
  const lot = { ...p, g: g1, front: H + P0, h1, seen, H };
  const holes = faces.map(() => []), roofHoles = [], y = g1;
  // ---- plan the openings of each street front
  for (const f of faces) {
    if (!f.open) continue;
    const q = holes[f.i], m = 0.45, L = f.len / 2, lo = Math.max(-L, f.a), hi = Math.min(L, f.b); f.items = [];
    const cornerL = faces[(f.i + 3) % 4].open, cornerR = faces[(f.i + 1) % 4].open; // neighbours at -x and +x of the local frame
    for (const u of f.doors) q.push({ x0: u - DW / 2, x1: u + DW / 2, y0: 0, y1: DH, kind: 'door' });
    const clash = (x0, x1, y0, y1, pad = 0.3) => x0 < lo + 0.2 || x1 > hi - 0.2 || q.some(h => h.x0 < x1 + pad && h.x1 > x0 - pad && h.y0 < y1 + 0.3 && h.y1 > y0 - 0.3);
    f.clash = clash;
    const place = (wid, y0, y1, ma, mb, pad, tries = 14) => { for (let k = 0; k < tries; k++) { const a = R.range(lo + ma, hi - mb - wid); if (hi - mb - wid < lo + ma) return null; if (!clash(a, a + wid, y0, y1, pad)) return a; } return null; };
    const deep = Math.min(1.25, f.hold - 0.45), flat = g1 - g0 < 0.05;
    // stairs up to the roof terrace
    if (flat && deep > 0.9 && (kind === 'one' || kind === 'set') && !p.stair && f.len > 5.5 && R() < 0.6) { const wid = 3.3, a = place(wid, 0, H + P0, cornerL ? 1.5 : 0.4, cornerR ? 1.5 : 0.4, 0.35); if (a !== null) { p.stair = true; const h = { x0: a, x1: a + wid, y0: 0, y1: H + P0 + 1, kind: 'stair', d: 0.95, flip: R() < 0.5 }; q.push(h); f.stair = h; } }
    if (flat && deep > 0.9 && !f.court) for (let k = 0; k < (f.len > 8 ? 2 : 1); k++) if (R() < (f.market ? 0.95 : 0.62)) { const wid = R.range(2.2, 3.5), a = place(wid, 0, 2.5, cornerL ? 1.6 : 0.4, cornerR ? 1.6 : 0.4, 0.35); if (a !== null) q.push({ x0: a, x1: a + wid, y0: 0.0, y1: Math.min(H - 0.45, R.range(2.25, 2.45)), kind: 'loggia', d: deep }); }
    for (let k = 0; k < f.len / 3; k++) { const wid = R.range(0.45, 0.75), y0 = R.range(1.35, 1.6), a = place(wid, y0, y0 + 0.75, m, m, 0.45); if (a !== null && H > 2.5) q.push({ x0: a, x1: a + wid, y0, y1: Math.min(H - 0.35, y0 + R.range(0.55, 0.8)), kind: 'win', lit: R() < 0.24 }); }
    for (let s = 1; h1 + (s - 1) * 2.7 + 2.2 < H; s++) {
      const yb = h1 + (s - 1) * 2.7;
      if (R() < 0.42 && f.len > 4.6 && !f.balcony) { const a = place(0.95, yb + 0.12, yb + 2.1, 1.3, 1.3, 0.4); if (a !== null) { q.push({ x0: a, x1: a + 0.95, y0: yb + 0.12, y1: yb + 2.08, kind: 'win', lit: R() < 0.45, tall: true }); f.balcony = { x: a + 0.47, y: yb, w: R.range(1.9, 2.5) }; } }
      for (let k = 0; k < f.len / 1.9; k++) { const wid = R.range(0.55, 0.95), y0 = yb + R.range(0.75, 1.0), a = place(wid, y0, y0 + 1.1, m, m, 0.55); if (a !== null) q.push({ x0: a, x1: a + wid, y0, y1: Math.min(H - 0.3, y0 + R.range(0.85, 1.15)), kind: 'win', lit: R() < 0.36, shut: R() < 0.55 }); }
    }
  }
  // ---- walls, parapet, roof
  shell(K, p, y, g0 - 0.4 - y, H, P0, color, faces, holes, seen);
  // ---- details of the fronts
  for (const f of faces) K.at(f.fx, y, f.fz, f.yaw, () => {
    if (f.open) front(K, f, holes[f.i], { H, P0, h1, color, g: y, kind, w, d });
    else if (H > 4 && R() < 0.75) { const u = R.range(-f.len / 4, f.len / 4), yy = H - R.range(1.5, 1.8); K.window({ x0: u - 0.35, x1: u + 0.35, y0: yy, y1: yy + 0.85 }, 0, { flat: true, lit: R() < 0.4 }); }
  });
  // ---- upper floor set back behind a terrace
  if (kind === 'set') {
    const q = f => f.open ? R.range(1.3, Math.min(2.2, f.hold * 0.32)) : 0.02, s = faces.map(q), u = { x0: p.x0 + s[3], x1: p.x1 - s[1], z0: p.z0 + s[2], z1: p.z1 - s[0] };
    const uh = Math.min(R.range(2.4, 2.7), room - H - 0.45), c2 = R() < 0.5 ? color : R.pick(C.plaster), uw = u.x1 - u.x0, ud = u.z1 - u.z0; lot.upper = u;
    const uf = DIRS.map((D, i) => ({ ...D, i, len: i % 2 ? ud : uw, fx: (u.x0 + u.x1) / 2 + D.n[0] * uw / 2, fz: (u.z0 + u.z1) / 2 + D.n[1] * ud / 2, open: faces[i].open })), uholes = uf.map(f => { if (!f.open) return []; const o = [], L = f.len / 2; const x = R.range(-L + 0.6, 0); o.push({ x0: x, x1: x + 0.9, y0: 0.02, y1: 2, kind: 'win', lit: R() < 0.5, tall: true }); if (L > 1.9) o.push({ x0: L - 1.3, x1: L - 0.6, y0: 0.95, y1: 1.8, kind: 'win', lit: R() < 0.45, shut: true }); return o; });
    shell(K, u, y + H, 0, uh, 0.4, c2, uf, uholes, true);
    for (const f of uf) if (f.open) K.at(f.fx, y + H, f.fz, f.yaw, () => { for (const h of uholes[f.i]) K.window(h, 0, { lit: h.lit, shutter: h.shut ? R.pick(C.paint) : null, bars: h.tall ? 0 : 1 }); beams(K, f.len, uh - 0.1, 0.2);
      if (R() < 0.6) { const W = Math.min(f.len - 0.4, 3), pj = s[f.i] - 0.35; reedRoof(K, 0, W, 2.2, pj); } });
    terrace(K, p, u, y + H, s, faces);
  } else if (seen && kind === 'one') { const s = [1, 1, 1, 1].map(() => Math.min(w, d) * 0.45); terrace(K, p, null, y + H, s, faces); if (R() < 0.7 && Math.min(w, d) > 3.8) K.at(cx, y + H, cz, R() < 0.5 ? 0 : Math.PI / 2, () => { const W = 2.6; for (const a of [-1, 1]) for (const b of [-1, 1]) K.pole(a * W / 2, 0, b * 1.1, a * W / 2, 2.1, b * 1.1, 0.05, 0.045, C.wood3, { sides: 5 }); reedRoof(K, 0, W + 0.3, 2.12, 2.5, -1.25, false); }); }
  else if (H < 6) roofBits(K, p, y + H, seen ? 1 : 0);
  K.grime = null; return lot;
}

/** outer walls with parapet, its inner side, and the roof */
function shell(K, p, y, bottom, H, P0, color, faces, holes, inner) {
  const w = p.x1 - p.x0, d = p.z1 - p.z0, t = 0.22, T = H + P0, R = K.rng; let cut = null;
  faces.forEach(f => K.at(f.fx, y, f.fz, f.yaw, () => {
    const st = holes[f.i].find(h => h.kind === 'stair');
    K.panel(-f.len / 2, f.len / 2, bottom, T, 0, holes[f.i], color, { vary: 0.02 });
    // top of the parapet and its inner side
    for (const [a, b] of st ? [[-f.len / 2, st.x0], [st.x1, f.len / 2]] : [[-f.len / 2, f.len / 2]]) { K.quad([a, T, 0], [b, T, 0], [b, T, -t], [a, T, -t], color, { vary: 0.02 }); if (inner || P0 > 0.3) K.quad([b, H, -t], [a, H, -t], [a, T, -t], [b, T, -t], color, { vary: 0.03 });
      if (st) { const e = a === st.x1 ? a : b, s = a === st.x1 ? -1 : 1; if (s > 0) K.quad([e, H, 0], [e, H, -t], [e, T, -t], [e, T, 0], color); else K.quad([e, H, -t], [e, H, 0], [e, T, 0], [e, T, -t], color); } }
    if (f.open) for (let x = -f.len / 2; x < f.len / 2 - 0.4;) { const q = Math.min(R.range(0.7, 1.8), f.len / 2 - x), h = R.range(0.03, 0.1); if (!st || x + q < st.x0 || x > st.x1) K.fbox(x + q / 2, T + h / 2, -t / 2 + 0.001, q, h, t, color, { vary: 0.07, skip: [3] }); x += q; } // worn edge
    if (st) { const u0 = f.fx + Math.cos(f.yaw) * st.x0, u1 = f.fx + Math.cos(f.yaw) * st.x1, v0 = f.fz - Math.sin(f.yaw) * st.x0, v1 = f.fz - Math.sin(f.yaw) * st.x1, e = -st.d; const A = u0 + f.n[0] * e, B = u1 + f.n[0] * e, D = v0 + f.n[1] * e, E = v1 + f.n[1] * e; cut = { x0: Math.min(u0, u1, A, B), x1: Math.max(u0, u1, A, B), y0: Math.min(v0, v1, D, E), y1: Math.max(v0, v1, D, E) }; }
  }));
  K.slab(p.x0 + 0.01, p.x1 - 0.01, p.z0 + 0.01, p.z1 - 0.01, y + H, cut ? [cut] : [], C.roof, { vary: 0.08 });
}
const beams = (K, len, y, out = 0.2) => { const n = Math.floor(len / 0.95); for (let i = 0; i < n; i++) K.fbox((i + 0.5) / n * len - len / 2, y, out / 2 - 0.02, 0.14, 0.14, out + 0.04, K.rng() < 0.5 ? C.wood : C.wood2); };
function reedRoof(K, x, w, y, proj, z0 = 0, posts = true) {
  const n = Math.round(w / 0.22); for (let i = 0; i < n; i++) K.box(x + (i + 0.5) / n * w - w / 2, y + 0.06 + K.rng() * 0.03, z0 + proj / 2, w / n * 0.86, 0.03, proj * K.rng.range(0.95, 1.08), K.rng() < 0.5 ? 0xb79a5c : 0xa5864a, { vary: 0.12, rx: posts ? 0.05 : 0 });
  for (const u of [0.15, 0.9]) K.box(x, y, z0 + proj * u, w, 0.08, 0.08, C.wood); if (posts) for (const s of [-1, 1]) K.pole(x + s * (w / 2 - 0.1), 0, z0 + proj * 0.9, x + s * (w / 2 - 0.1), y, z0 + proj * 0.9, 0.045, 0.04, C.wood3, { sides: 5 });
}
function roofBits(K, p, y, n) { const R = K.rng; for (let i = 0; i < n; i++) { const x = R.range(p.x0 + 0.7, p.x1 - 0.7), z = R.range(p.z0 + 0.6, p.z1 - 0.6); if (p.x1 - p.x0 < 2.5) return; if (R() < 0.6) K.at(x, y, z, 0, () => P.jar(K, 0, 0, R.range(0.5, 0.95), { handles: false })); else K.box(x, y + 0.2, z, 0.9, 0.4, 0.8, C.wood3, { ry: R() * 3 }); } }
function terrace(K, p, u, y, s, faces) { // jars and drying cloth behind the parapet, seen from the street
  const R = K.rng; for (const f of faces) { if (!f.open) continue; K.at(f.fx, y, f.fz, f.yaw, () => {
    const a = p.x1 - p.x0 < 2.5; if (a) return; for (let k = 0; k < 3; k++) { const x = R.range(-f.len / 2 + 0.6, f.len / 2 - 0.6); if (f.stair && x > f.stair.x0 - 0.4 && x < f.stair.x1 + 0.4) continue; P.jar(K, x, -0.62, R.range(0.45, 0.8)); }
    if (R() < 0.4 && f.len > 4.5 && !f.stair) { const x = R.range(-f.len / 2 + 1.4, f.len / 2 - 1.4), c = R.pick(C.cloth); K.cloth(x - 0.55, x + 0.55, 0.55, 1.0, 0.24, c, { stripe: { row: true, c: R.pick([C.red, C.cream]) }, n: 3, m: 4 }); } }); }
}

/** everything on a street front; local frame of the wall */
function front(K, f, holes, o) {
  const R = K.rng, { H, P0, h1, color } = o, L = f.len / 2, ground = u => heightAt(f.fx + Math.cos(f.yaw) * u + f.n[0] * 0.05, f.fz - Math.sin(f.yaw) * u + f.n[1] * 0.05) - o.g;
  const low = holes.filter(h => h.y0 < 0.3), gaps = []; let x = -L; for (const h of [...low].sort((a, b) => a.x0 - b.x0)) { gaps.push([x, h.x0]); x = h.x1; } gaps.push([x, L]);
  if (o.color === undefined) return;
  for (const h of holes) {
    const w = h.x1 - h.x0, c = (h.x0 + h.x1) / 2;
    if (h.kind === 'door') {
      const d = Math.min(1.45, f.hold - 0.35); K.recess(h, 0, d, (a, b, z) => z < -0.4 ? 0x231711 : 0x4a3524, 0x0d0807, { floor: 0x4a3828 });
      for (const s of [-1, 1]) K.box(c + s * (w / 2 + 0.09), DH / 2, 0.03, 0.18, DH, 0.16, C.wood); K.box(c, DH + 0.11, 0.05, w + 0.56, 0.22, 0.22, C.wood2); K.box(c, 0.04, 0.08, w + 0.3, 0.1, 0.26, C.stone3);
      const t = R(); if (t < 0.3) P.torch(K, c + w / 2 + 0.55, 2.05); else if (t < 0.55) P.garland(K, [c - w / 2 - 0.25, DH + 0.2, 0.17], [c + w / 2 + 0.25, DH + 0.2, 0.17], 0.13, { step: 0.17 }); // left from the feast
    } else if (h.kind === 'win') K.window(h, 0, { lit: h.lit, shutter: h.shut ? R.pick(C.paint) : null, bars: h.tall ? 0 : w > 0.7 ? 2 : 1 });
    else if (h.kind === 'loggia') {
      K.recess(h, 0, h.d, 0x9a7552, 0xa98058, { floor: 0x7a6047 });
      const sill = f.market ? 0.78 : R.pick([0.45, 0.6, 0.78]); K.box(c, sill / 2, -0.14, w, sill, 0.26, color, { vary: 0.04 }); K.box(c, sill + 0.03, -0.13, w, 0.07, 0.3, C.wood3);
      const n = w > 2.8 ? 2 : 1; for (let i = 1; i <= n; i++) { const X = h.x0 + w * i / (n + 1); K.pole(X, sill, -0.13, X, h.y1, -0.13, 0.075, 0.09, C.wood, { sides: 7 }); K.box(X, h.y1 - 0.06, -0.13, 0.42, 0.12, 0.2, C.wood2); } K.box(c, h.y1 + 0.08, 0.03, w + 0.4, 0.17, 0.2, C.wood2);
      P.loggiaFill(K, h.x0, h.x1, h.d, h.y1, f.market); if (R() < (f.market ? 0.8 : 0.35) && H + P0 > 3.1) { const a = R.pick([C.red, 0xc9822f, 0x7d6b3a, 0x3f6d78]); P.awning(K, c, w + 0.3, Math.max(h.y1 + 0.5, 3.0), 1, 0.28, a, R.pick([C.cream, 0xd9b56a])); }
    } else if (h.kind === 'stair') {
      const n = Math.round(H / 0.24), sw = w / n; K.recess({ ...h, y0: 0, y1: H }, 0, h.d, color, color, { open: true });
      for (let i = 0; i < n; i++) { const q = (i + 1) / n * H, X = h.flip ? h.x1 - (i + 0.5) * sw : h.x0 + (i + 0.5) * sw; K.box(X, q / 2, -h.d / 2 - 0.01, sw, q, h.d - 0.02, i % 2 ? C.stone3 : color, { vary: 0.06 }); if (i % 4 === 1 && i < n - 2) P.jar(K, X, -0.2, 0.36, { y: q }); }
      const X = h.flip ? h.x1 - 0.22 : h.x0 + 0.22; P.jar(K, X, -0.24, 0.8, { r: 0.21 });
    }
  }
  // stone footing, following the ground
  if (!f.court) for (const [a, b] of gaps) for (let row = 0, y0 = 0; row < 2; row++) { const hh = row ? 0.26 : 0.34; for (let x = a + 0.01; x < b - 0.05;) { const q = Math.min(R.range(0.45, 0.95), b - x), g = ground(x + q / 2), k = hh * R.range(0.85, 1.12), deep = Math.max(0, -g) + 0.1; if (!row || (g > -0.05 && R() < 0.62)) K.fbox(x + q / 2, (row ? y0 : g - 0.1 + k / 2 + deep * 0) + (row ? g * 0 + k / 2 : 0), 0.0, q - 0.03, k + (row ? 0 : 0.1), row ? 0.1 : 0.16, R.pick([C.stone, C.stone2, 0x857660]), { vary: 0.12, jit: 0.05, skip: [3, 5] }); if (!row && g < -0.3) for (let y = g + 0.4; y < 0; y += 0.36) K.fbox(x + q / 2, y, 0, q - 0.03, 0.34, 0.13, R.pick([C.stone, C.stone2, C.stone3]), { vary: 0.14, jit: 0.04 }); x += q; } y0 = 0.33; }
  if (H > 2.6) { for (const b of [H, ...(H > 5 ? [h1] : []), ...(H > 7.6 ? [h1 + 2.7] : [])]) if (R() < 0.85) for (let i = 0, n = Math.floor(f.len / 0.95); i < n; i++) { const u = (i + 0.5) / n * f.len - L; if (!holes.some(h => h.x0 < u + 0.2 && h.x1 > u - 0.2 && h.y0 < b && h.y1 > b - 0.25)) K.fbox(u, b - 0.12, 0.09, 0.12, 0.13, 0.2, R() < 0.5 ? C.wood : C.wood2); } }
  if (f.court) { courtTrim(K, f, H + P0); return; }
  // painted band, or bricks showing where the plaster has come off
  if (R() < 0.38 && H > 5) { const c = R.pick([0x9e4430, 0x3f6d78, 0xe9dcc0]); for (const [a, b] of [[-L, L]]) K.box((a + b) / 2, h1 + 0.12, 0.0, b - a, 0.16, 0.03, c, { vary: 0.03 }); }
  const all = [...holes]; for (let k = 0; k < f.len / 1.7; k++) { const pw = R.range(0.7, 1.7), ph = R.range(0.4, 0.95), a = R.range(-L + 0.1, L - pw - 0.1), y0 = R.range(0.5, H - ph - 0.3); if (all.some(h => h.x0 < a + pw + 0.12 && h.x1 > a - 0.12 && h.y0 < y0 + ph + 0.1 && h.y1 > y0 - 0.1)) continue; all.push({ x0: a, x1: a + pw, y0, y1: y0 + ph }); brickPatch(K, a, y0, pw, ph); }
  if (f.balcony) balcony(K, f.balcony);
  // against the wall: benches, jars, vines, torches, small awnings
  const busy = [...low]; const spot = w => { for (let k = 0; k < 8; k++) { const a = R.range(Math.max(-L, f.a) + 0.15, Math.min(L, f.b) - 0.15 - w); if (a > Math.max(-L, f.a) && !busy.some(h => h.x0 < a + w + 0.1 && h.x1 > a - 0.1)) { busy.push({ x0: a, x1: a + w }); return a + w / 2; } } return null; };
  if (Math.abs(ground(-L + 0.3) - ground(L - 0.3)) < 0.12) for (let k = 0; k < f.len / 2.2; k++) {
    const t = R(); let s; if (t < 0.15) { if ((s = spot(1.3)) !== null) { P.bench(K, s, 1.2); if (R() < 0.5) P.jar(K, s + 0.35, 0.17, 0.22, { y: 0.46 }); } }
    else if (t < 0.58) { const n = 1 + Math.floor(R() * 3); if ((s = spot(n * 0.36)) !== null) for (let i = 0; i < n; i++) P.jar(K, s + (i - (n - 1) / 2) * 0.36, 0.18, R.range(0.42, 0.74), { r: R.range(0.12, 0.155) }); }
    else if (t < 0.74) { const u = R.range(-L + 0.8, L - 0.8); if (!holes.some(h => h.x0 < u + 0.75 && h.x1 > u - 0.75) && u > f.a && u < f.b) { busy.push({ x0: u - 0.3, x1: u + 0.3 }); P.vine(K, u, 1.5, Math.min(H, R.range(2.6, 4.6))); } }
    else if (t < 0.86) { if ((s = spot(0.5)) !== null) { K.pole(s, 0, 0.26, s + 0.1, 2.3, 0.05, 0.02, 0.015, C.wood3, { sides: 4 }); K.pole(s + 0.18, 0, 0.24, s + 0.05, 1.7, 0.05, 0.025, 0.02, C.wood, { sides: 4 }); K.box(s + 0.02, 1.6, 0.07, 0.3, 0.3, 0.03, C.wood3); } }
    else { s = spot(0.7); if (s !== null) P.basket(K, s, 0, 0.19, 0.18, R.pick([0xc9ab78, 0x7a8a3a, null])); }
  }
}
function brickPatch(K, x, y, w, h) {
  const R = K.rng, rows = Math.max(2, Math.round(h / 0.13)); for (let j = 0; j < rows; j++) { const v = (j + 0.5) / rows * 2 - 1, half = Math.sqrt(1 - v * v * 0.8) * w / 2, cx = x + w / 2 + (R() - 0.5) * 0.16; let a = cx - half * R.range(0.75, 1); while (a < cx + half) { const q = R.range(0.24, 0.36); K.quad([a, y + j * 0.13, 0.012], [a + q, y + j * 0.13, 0.012], [a + q, y + j * 0.13 + 0.112, 0.012], [a, y + j * 0.13 + 0.112, 0.012], R.pick([0x9a6a42, 0x8a5c3a, 0xa87850]), { vary: 0.12, mat: 'fine' }); a += q + 0.02; } }
}
function balcony(K, b) {
  const R = K.rng, w = b.w, p = 0.85, y = b.y + 0.03; K.box(b.x, y, p / 2, w, 0.1, p, C.wood3, { vary: 0.08 }); for (const s of [-1, 0, 1]) { K.box(b.x + s * (w / 2 - 0.12), y - 0.1, p / 2, 0.11, 0.13, p + 0.1, C.wood2); if (s) K.pole(b.x + s * (w / 2 - 0.12), y - 0.75, 0, b.x + s * (w / 2 - 0.12), y - 0.1, p * 0.75, 0.05, 0.05, C.wood, { sides: 5 }); }
  const rail = (x0, z0, x1, z1) => { const L = Math.hypot(x1 - x0, z1 - z0), n = Math.round(L / 0.2); K.pole(x0, y + 0.95, z0, x1, y + 0.95, z1, 0.035, 0.035, C.wood3, { sides: 5 }); for (let i = 0; i <= n; i++) { const t = i / n; K.box(x0 + (x1 - x0) * t, y + 0.5, z0 + (z1 - z0) * t, 0.04, 0.92, 0.04, C.wood); } };
  const l = b.x - w / 2 + 0.05, r = b.x + w / 2 - 0.05, z = p - 0.05; rail(l, z, r, z); rail(l, 0, l, z); rail(r, 0, r, z);
  if (R() < 0.6) K.cloth(l + 0.15, l + w * R.range(0.4, 0.75), y + 0.99, 0.85, z + 0.06, R.pick(C.cloth), { stripe: { row: true, c: R.pick([C.red, C.cream, C.blue]) }, n: 4, m: 4 }); if (R() < 0.7) K.at(0, y + 0.05, 0, 0, () => P.jar(K, r - 0.25, z - 0.25, 0.42)); 
}
/** dressed walls towards the court */
export function courtTrim(K, f, T) {
  const L = f.len / 2, n = Math.max(1, Math.round(f.len / 3.4)); K.box(0, 0.45, 0.04, f.len, 0.9, 0.1, C.stone3, { vary: 0.03 }); K.box(0, 0.96, 0.06, f.len, 0.12, 0.16, C.cream);
  if (T > 3.4) { K.box(0, T - 0.75, 0.04, f.len, 0.42, 0.08, 0x9e2f22); for (let i = 0, m = Math.round(f.len / 0.8); i < m; i++) K.geo(new THREE.CircleGeometry(0.14, 8).translate((i + 0.5) / m * f.len - L, T - 0.75, 0.09), i % 2 ? C.cream : C.gold); K.box(0, T - 0.48, 0.05, f.len, 0.1, 0.14, C.cream); }
  for (let i = 0; i <= n; i++) { const x = Math.min(L - 0.24, Math.max(-L + 0.24, i / n * f.len - L)); K.box(x, T / 2 + 0.2, 0.06, 0.46, T - 1.6 > 1 ? T - 1.5 : 1.5, 0.14, C.cream, { vary: 0.03 }); }
}
