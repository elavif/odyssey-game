// Everything man-made or small-scale in Telepylos. The town is built for giants, the ships for men.
import * as THREE from 'three';
import { Kit, makeRng } from './props-kit.js';
import * as S from './props-ships.js';
import * as T from './props-town.js';
import { makeFires, makeSmoke, makeWater, makeGrass, makeGulls } from './props-fx.js';

const ROCK = 0xb59c7e, ROCK_WET = 0x5f5a58;
export const LAYOUT = {
  hall: { x: 0, z: -90 },
  // x, z, yaw of the door, width, depth, height
  houses: [
    { x: -25, z: -68, ry: Math.PI / 2, w: 14, d: 11, h: 12, roof: 'gable', ridge: 'z' },
    { x: 25, z: -70, ry: -Math.PI / 2, w: 14, d: 11, h: 11.6, roof: 'flat', color: T.STONE3 },
    { x: 31, z: -88, ry: -Math.PI / 2, w: 13, d: 10, h: 12.4, roof: 'gable', ridge: 'x' },
    { x: -21.5, z: -55, ry: 0.12, w: 10.5, d: 8.5, h: 10.8, roof: 'flat', color: T.STONE3, dw: 4, door: 7.8 },
  ],
  gate: { x: 0, z: -51, half: 6.5, tw: 5, td: 5, h: 13.5 },
  boulders: [[-29, -4, 2.3], [-24, -36, 2.1], [25, -39, 2.4], [30, -8, 2.0], [-20, 12, 1.7], [23, 9, 2.2], [-31.5, -20, 1.5], [9, 16, 1.4]],
  ships: [[-31, 63, 0.4, 0], [-13, 51, -0.2, 1], [5, 61, 0.3, 2], [23, 52, -0.6, 0], [33, 76, 0.9, 1], [-20, 86, 2.7, 2], [11, 92, -0.8, 1]],
  hero: { x: 0, z: 17, yaw: Math.PI },
  giants: [[-13, -33], [13, -36], [0, -44], [-24, -25], [24, -22], [-9, -62], [9, -64], [0, -68]],
};

export function createProps({ scene, heightAt }) {
  const K = new Kit(7), rng = makeRng(99), H = heightAt, L = LAYOUT, group = new THREE.Group(); group.name = 'props'; scene.add(group);
  const colliders = [], fires = [], smokes = [], uniforms = { t: { value: 0 } };
  const circle = (x, z, r, top) => colliders.push({ type: 'circle', x, z, r, top });
  const box = (x, z, hx, hz, rot, top) => colliders.push({ type: 'box', x, z, hx, hz, rot, top });
  const toWorld = (o, lx, lz) => { const s = Math.sin(o.ry || 0), c = Math.cos(o.ry || 0); return [o.x + lx * c + lz * s, o.z - lx * s + lz * c]; };
  const footing = (x, z, hx, hz, ry) => { let m = -1e9; for (const a of [-1, 0, 1]) for (const b of [-1, 0, 1]) { const p = toWorld({ x, z, ry }, a * hx, b * hz); m = Math.max(m, Math.min(H(...p), H(x, z) + 1.2)); } return m; };
  const onGround = (x, z, ry, fn, dy = 0, rx = 0, rz = 0, s = 1) => K.at(x, H(x, z) + dy, z, ry, fn, rx, rz, s);
  const fire = (x, y, z, w, h) => fires.push({ x, y, z, w, h });
  const lights = [];
  const light = (x, y, z, power, dist) => { const l = new THREE.PointLight(0xff8a3a, power, dist, 1.8); l.position.set(x, y, z); l.userData = { p: power, x, y, z, k: lights.length * 3.7 }; lights.push(l); group.add(l); };
  // ---------------------------------------------------------------- town
  K.region = 'town';
  {
    const o = { ...L.hall, ry: 0 }, y = H(o.x, o.z + 12); K.grime = y - 1;
    K.at(o.x, y, o.z, 0, () => T.hall(K)); K.grime = null;
    box(o.x, o.z + 5.2, 19, 12.2, 0, y + 14);
    for (const s of [-1, 1]) { const x = o.x + s * 12, z = o.z + 20.5; onGround(x, z, 0, () => T.brazier(K, 3.6, 1.5)); fire(x, H(x, z) + 3.35, z, 2.9, 4.4); circle(x, z, 1.7, H(x, z) + 3.6); light(x, H(x, z) + 6, z, 260, 34); }
    fire(o.x, y + 2, o.z + 3.2, 3.6, 4.6); smokes.push({ x: o.x + 5, y: y + 19, z: o.z, w: 13, h: 44 });
    L.houses.forEach((h, i) => {
      const y = footing(h.x, h.z, h.w / 2, h.d / 2, h.ry) - 0.2; K.grime = y - 0.5;
      K.at(h.x, y, h.z, h.ry, () => T.house(K, h.w, h.d, h.h, h)); K.grime = null;
      const c = toWorld(h, 0, 0.9); box(c[0], c[1], h.w / 2 + 0.8, h.d / 2 + 1.4, h.ry, y + h.h);
      if (i % 2 === 0) { const p = toWorld(h, 0.3, h.d / 2 - 2.6); fire(p[0], y + 0.7, p[1], 2, 2.8); }
      smokes.push({ x: h.x, y: y + h.h + 2, z: h.z, w: 6, h: 26 });
      const j = toWorld(h, h.w / 2 - 1.4, h.d / 2 + 2.6); onGround(j[0], j[1], 1, () => T.amphora(K, 3.6)); circle(j[0], j[1], 1.1, H(...j) + 3.6);
    });
    const g = L.gate, gy = H(g.x, g.z); K.grime = gy - 1; K.at(g.x, gy, g.z, 0, () => T.gate(K, g.half, g.tw, g.td, g.h)); K.grime = null;
    for (const s of [-1, 1]) box(g.x + s * (g.half + g.tw / 2), g.z, g.tw / 2, g.td / 2, 0, gy + g.h);
    // a table as high as a roof beam, with a cup a man could hide in
    const tx = 24.5, tz = -57; onGround(tx, tz, -0.35, () => {
      for (const s of [-1, 1]) K.box(s * 1.7, 1.45, 0, 0.8, 2.9, 1.9, T.STONE2, { jit: 0.2 }); K.box(0, 3.1, 0, 5.2, 0.5, 2.7, 0xd2bc98, { jit: 0.2 });
      K.lathe([[0.4, 3.35], [0.15, 3.5], [0.2, 3.7], [0.62, 4.1], [0.7, 4.7], [0.6, 4.7], [0.5, 4.1]].map(p => p), 12, 0xcf8a40, { mat: 'metal' });
      K.at(-1.4, 3.35, 0.2, 0.6, () => S.shield(K, 0.5, 1)); for (let i = 0; i < 4; i++) K.at(1.1 + (i % 2) * 0.35, 3.36, 0.3 + (i >> 1) * 0.35, i, () => T.skull(K, 1.25));
    }); circle(tx, tz, 2.4, H(tx, tz) + 3.3);
  }
  // road slabs: wide irregular flags that follow the ground
  const roadX = z => Math.sin((z + 48) * 0.16) * 0.7 * Math.min(1, Math.max(0, (-z - 40) / 8));
  for (let z = -30; z > -72; z -= 2.15) for (let i = -1; i <= 1; i++) {
    const fade = z > -42 ? (z + 42) / 12 : 0; if (rng() < 0.06 + fade * 0.75) continue;
    const cx = roadX(z) + i * 2.75 + rng.range(-0.3, 0.3), cz = z + (i ? 0 : 1.05) + rng.range(-0.2, 0.2), n = 7, r = [], out = [], a0 = rng() * 6; for (let k = 0; k < n; k++) { const a = a0 + k / n * 6.283, q = rng.range(1.0, 1.4); r.push([cx + Math.cos(a) * q * 1.18, cz + Math.sin(a) * q * 0.95]); }
    const up = 0.09, C = [cx, H(cx, cz) + up + 0.02, cz];
    for (let k = 0; k < n; k++) { const A = r[k], B = r[(k + 1) % n], a = [A[0], H(...A) + up, A[1]], b = [B[0], H(...B) + up, B[1]]; out.push(...C, ...b, ...a, ...a, ...b, b[0], b[1] - 0.4, b[2], ...a, b[0], b[1] - 0.4, b[2], a[0], a[1] - 0.4, a[2]); }
    K.tris(out, rng.pick([0xc2ab89, 0xb39a7c, 0xcdb592]), { mat: 'ground', facet: 0.02, vary: 0.12 });
  }
  // ---------------------------------------------------------------- shore
  K.region = 'shore';
  for (const [x, z, r] of L.boulders) { K.rock(x, H(x, z) + r * 0.42, z, r, ROCK, { squash: 0.85 }); circle(x, z, r * 0.95, H(x, z) + r * 1.15); for (let i = 0; i < 4; i++) { const a = rng() * 6.3, q = r * rng.range(1.1, 1.7), px = x + Math.cos(a) * q, pz = z + Math.sin(a) * q; K.rock(px, H(px, pz) + 0.08, pz, r * rng.range(0.12, 0.26), ROCK, { detail: 1 }); } }
  const rack = (x, z, ry, len, h, n) => { onGround(x, z, ry, () => T.fishRack(K, len, h, n)); for (const s of [-1, 1]) { const p = toWorld({ x, z, ry }, s * len / 2, 0); circle(p[0], p[1], 1.3, H(...p) + h); } };
  rack(-33, 8, 0.75, 9, 8, 7); rack(-36, -12, 1.45, 8, 7.4, 6);
  { // net hung to dry between two trunks, with floats as big as heads
    const x = 32, z = 16, ry = -0.75, w = 11, h = 7.6; onGround(x, z, ry, () => {
      for (const s of [-1, 1]) K.pole(s * w / 2, -1, 0, s * (w / 2 + 0.3), h + 0.8, -0.2, 0.36, 0.26, T.TIMBER, { sides: 7 });
      const nx = 12, ny = 8, p = [], uv = [], P = (i, j) => { const u = i / nx * 2 - 1, v = j / ny; return [u * w / 2 * (1 - 0.1 * v), h - (1 - u * u) * 1.3 - v * (h - 1.2 - (1 - u * u) * 0.9), Math.sin(v * 2.6) * 0.9 + Math.sin(u * 5 + v * 3) * 0.2 + v * v * 0.8]; }, U = (i, j) => [i / nx * w * 1.15, j / ny * h * 1.15];
      for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) { p.push(...P(i, j), ...P(i, j + 1), ...P(i + 1, j + 1), ...P(i, j), ...P(i + 1, j + 1), ...P(i + 1, j)); uv.push(...U(i, j), ...U(i, j + 1), ...U(i + 1, j + 1), ...U(i, j), ...U(i + 1, j + 1), ...U(i + 1, j)); }
      K.tris(p, 0xb79b68, { mat: 'net', uv, vary: 0, facet: 0 }); const top = []; for (let i = 0; i <= nx; i++) { const q = P(i, 0); top.push([...q, 0.1]); if (i % 2) K.geo(new THREE.IcosahedronGeometry(0.3, 1).translate(...P(i, 0)), 0xb8552f); if (i % 3 === 1) { const b = P(i, ny); K.rock(b[0], b[1] - 0.1, b[2], 0.3, 0x8f8274, { detail: 1 }); } } K.tube(top, 5, 0xa08a62);
    }); for (const s of [-1, 1]) { const p = toWorld({ x, z, ry }, s * w / 2, 0); circle(p[0], p[1], 0.8, H(...p) + h); }
  }
  // spears for fish, or for men, planted in the ground
  for (const [x, z, len, rx, rz, n] of [[-26, 5, 9.5, 0.1, 0.12, 3], [-27.6, 3.4, 8.6, -0.09, 0.05, 3], [-24.9, 3.1, 9, 0.02, -0.15, 1], [27, -33, 10, 0.08, 0.14, 1], [34, 5, 9.2, -0.1, -0.12, 3], [35.5, 3.5, 8.4, 0.16, 0.02, 3], [-8.6, -47.5, 11, 0, 0.04, 1], [8.6, -47.5, 11, 0, -0.04, 1]]) { onGround(x, z, len, () => T.fishingSpear(K, len, n), 0, rx, rz); circle(x, z, 0.35, H(x, z) + 6); }
  // jars and baskets by the net
  for (const [x, z, h, f] of [[36, -10, 4.4, 0], [33.4, -13, 3.8, 0], [35.2, -6.6, 4, 1], [-30, -33, 4.2, 0], [-33, -30.5, 3.6, 1]]) { onGround(x, z, h * 2, () => T.amphora(K, h, 0xb8552f, !!f)); circle(x, z, f ? 1.5 : 1.15, H(x, z) + (f ? 2 : h)); }
  { // camp fire of driftwood, with a spit
    const x = -29, z = -11.5, y = H(x, z); for (let i = 0; i < 9; i++) { const a = i * 0.7; K.pole(x + Math.cos(a) * 1.9, y - 0.05, z + Math.sin(a) * 1.9, x + Math.cos(a + 2.7) * 0.4, y + 1.15, z + Math.sin(a + 2.7) * 0.4, 0.24, 0.17, 0x3f2a1f); K.rock(x + Math.cos(a) * 2.5, y + 0.12, z + Math.sin(a) * 2.5, 0.45, 0x7d7068, { detail: 1 }); }
    for (const s of [-1, 1]) { K.pole(x, y - 0.5, z + s * 3.1, x, y + 4, z + s * 3, 0.2, 0.16, T.TIMBER); K.pole(x, y + 3.7, z + s * 3, x, y + 4.5, z + s * 3.45, 0.13, 0.08, T.TIMBER); } K.pole(x, y + 4, z - 3.8, x, y + 4, z + 3.8, 0.1, 0.1, 0x8f5a2b, { mat: 'metal' });
    for (const k of [-1.1, 0.9]) K.at(x, y + 4, z + k, 0, () => T.fish(K, 2.2, 0x8a5a3c), Math.PI / 2);
    fire(x, y + 0.1, z, 3.4, 3.6); light(x, y + 2.6, z, 170, 26); circle(x, z, 2.6, y + 1.4); smokes.push({ x, y: y + 2.5, z, w: 4.5, h: 26 });
  }
  // what is left of the men who came ashore
  const S0 = (x, z, fn, ry = 0, rx = 0, dy = 0) => onGround(x, z, ry, fn, dy, rx);
  for (const [x, z, a] of [[-26.4, -15.5, 0.4], [-30.7, -16.4, 2], [-12, 13, 1.1], [18, -31, 2.4], [-7, 20, 0.2]]) S0(x, z, () => T.bones(K, 0.75), a);
  for (const [x, z] of [[-25.7, -14.6], [-26.9, -14.4], [-30, -15.4], [-11, 13.7], [17.1, -31.6], [-25.3, -9], [-26, -8.2], [9.8, 14], [-32.3, 4.6]]) S0(x, z, () => T.skull(K, 1.2), rng() * 6);
  for (let i = 0; i < 16; i++) { const a = rng() * 6.3, q = i < 10 ? rng.range(3, 5.5) : rng.range(12, 30), x = i < 10 ? -28.5 + Math.cos(a) * q : Math.cos(a) * q, z = i < 10 ? -11.5 + Math.sin(a) * q : -12 + Math.sin(a) * q; S0(x, z, () => T.longBone(K, rng.range(0.35, 0.55)), rng() * 6); }
  for (const [x, z, i, lean] of [[-10.5, 14.2, 0, 0], [-14, 18.6, 3, 0], [16, -29.6, 1, 0], [7.4, 17.4, 4, 1], [-25.4, -6.6, 2, 0], [5, 9, 1, 0], [-5.4, 17.8, 0, 0], [20.6, 8.9, 3, 1]]) S0(x, z, () => S.shield(K, 0.46, i), i * 1.3, lean ? -0.35 : -1.45, lean ? 0.42 : 0.1);
  for (const [x, z, a] of [[-11.4, 15.3, 0.5], [6, 10.3, 2.1], [15, -30.4, 1.2]]) S0(x, z, () => { K.pole(0, 0.05, -1.2, 0, 0.09, 1.0, 0.02, 0.02, 0xb98a55, { sides: 4 }); K.box(0, 0.09, 1.2, 0.06, 0.02, 0.3, 0xcf8a40, { mat: 'metal' }); }, a);
  // ---------------------------------------------------------------- spring of Artacia
  {
    K.region = 'spring'; const o = { x: 38, z: -30, ry: -Math.PI / 2 }, y = H(...toWorld(o, 0, 4)); K.grime = y - 2;
    K.at(o.x, y, o.z, o.ry, () => {
      for (const [x, Y, z, r, q] of [[-7.6, 1.4, -3, 3.4, 1.25], [7.9, 1.2, -3.2, 3.4, 1.1], [0, 5.5, -8.4, 6, 1.1], [-3.8, 8.2, -5.2, 3.2, 0.9], [4, 8.6, -5.4, 3.1, 1]]) K.rock(x, Y, z, r, 0xbfa584, { squash: q, detail: 2 });
      K.masonry(8.6, -1, 8.2, 1.7, 0xc9b190, { z: -0.6 }); K.box(0, 3.1, -1.4, 8.6, 8.2, 1.6, 0x9a8570); K.box(0, 7.55, -0.7, 10, 0.9, 2, 0xe0cba8, { jit: 0.2 });
      for (const s of [-1, 1]) { K.box(s * 4.3, 3.2, -0.5, 1.2, 8, 1.4, 0xd9c4a2, { jit: 0.15 }); }
      // lion head spout
      K.at(0, 4.7, -0.2, 0, () => { K.lathe([[0.001, 0.35], [0.8, 0.3], [1.35, 0.1], [1.5, -0.2]], 11, 0xd0b48c, { facet: 0.14 }); }, Math.PI / 2); K.rock(0, 4.75, 0.25, 0.78, 0xdcc39b, { lump: 0.05, squash: 1, detail: 1 }); K.box(0, 4.45, 0.95, 0.75, 0.45, 0.75, 0xdcc39b, { jit: 0.08 }); K.box(0, 4.05, 0.85, 0.62, 0.2, 0.7, 0xc9ae86);
      for (const s of [-1, 1]) { K.box(s * 0.33, 4.95, 0.88, 0.22, 0.16, 0.2, 0x3a2a22); K.geo(new THREE.IcosahedronGeometry(0.27, 0).translate(s * 0.75, 5.4, 0.25), 0xc9ae86); K.box(s * 0.33, 5.12, 0.86, 0.4, 0.14, 0.32, 0xc9ae86, { rz: s * 0.25 }); }
      // the basin: carved blocks in a half ring, a low step for giants
      const N = 11; for (let i = 0; i < N; i++) { const a = (i + 0.5) / N * Math.PI, w = 4.5 * Math.PI / N; K.at(Math.cos(a) * 4.3, 0, Math.sin(a) * 4 - 0.1, Math.PI / 2 - a, () => { K.box(0, 0.35, 0, w * 1.0, 2.3, 0.95, 0xcdb592, { jit: 0.09, vary: 0.12 }); K.box(0, 1.55, 0.02, w * 1.04, 0.32, 1.2, 0xe0cba8, { jit: 0.05 }); }); }
      K.box(0, 0.25, 4.7, 4, 0.7, 1.7, 0xc2ab89, { jit: 0.15 });
      const p = [], uv = [], pool = (x, z) => { p.push(x, 1.38, z); uv.push(6 + x / 4, 6 + (z - 1.6) / 4); }; for (let i = 0; i < 20; i++) { const a = i / 20 * Math.PI, b = (i + 1) / 20 * Math.PI; pool(0, 0); pool(Math.cos(a) * 4.1, Math.sin(a) * 3.8 - 0.1); pool(Math.cos(b) * 4.1, Math.sin(b) * 3.8 - 0.1); }
      for (let i = 0; i < 8; i++) { const f = t => [0.95 + 0.4 * t - 0.4 * t * t * 0.4, 4.18 - 2.85 * t * t, 0.34 + t * 0.16], A = f(i / 8), B = f((i + 1) / 8), P = (s, q) => p.push(s * q[2], q[1], q[0]); P(-1, A); P(1, A); P(1, B); P(-1, A); P(1, B); P(-1, B); uv.push(0, i / 8, 1, i / 8, 1, (i + 1) / 8, 0, i / 8, 1, (i + 1) / 8, 0, (i + 1) / 8); }
      K.tris(p, 0xffffff, { mat: 'water', uv, vary: 0, facet: 0 });
    }); K.grime = null;
    const c = toWorld(o, 0, 0.6); box(c[0], c[1], 5.3, 4.0, o.ry, y + 7); { const b = toWorld(o, 0.2, -3.4); box(b[0], b[1], 10.6, 3.2, o.ry, y + 7); }
    let j = toWorld(o, 6.4, 5); onGround(j[0], j[1], 0.8, () => T.bronzeJar(K, 3.9)); circle(j[0], j[1], 1.7, H(...j) + 3.9);
    j = toWorld(o, -6.3, 4); onGround(j[0], j[1], 0.8, () => { K.pole(0, -0.6, 0, 0, 5.4, 0, 0.22, 0.17, T.TIMBER); T.brazier(K, 6.1, 0.75); }); fire(j[0], H(...j) + 5.95, j[1], 1.5, 2.3); circle(j[0], j[1], 0.8, H(...j) + 6); light(j[0], H(...j) + 6.6, j[1], 150, 26);
  }
  // ---------------------------------------------------------------- basin: pier, wrecks, beached ship
  K.region = 'basin';
  {
    const x = 26, z = 38, ry = 0.12; K.at(x, 0, z, ry, () => { for (const s of [-1, 1]) K.at(s * 2.6, 0, 0, s * Math.PI / 2, () => K.masonry(20, -6, 8.2, 2.3, STONE_WET, { bulge: 0.25 })); K.at(0, 0, 10, 0, () => K.masonry(5.2, -6, 8.2, 2.3, STONE_WET)); K.at(0, 0, -10, Math.PI, () => K.masonry(5.2, -6, 8.2, 2.3, STONE_WET));
      for (let i = 0; i < 8; i++) K.box((i % 2 - 0.5) * 0.2, 2.35, (i - 3.5) * 2.5, 5.7, 0.6, 2.42, 0xc2ab89, { jit: 0.16, vary: 0.14 });
      for (const q of [-1, 8]) { K.lathe([[0.75, 2.5], [0.6, 3.6], [0.95, 4], [0.9, 4.5], [0.001, 4.7]], 9, 0xb39a7c); K.at(0, 0, q, 0, () => { K.lathe([[0.75, 2.5], [0.6, 3.6], [0.95, 4], [0.9, 4.5], [0.001, 4.7]], 9, 0xb39a7c); K.geo(new THREE.TorusGeometry(0.72, 0.15, 5, 12).rotateX(Math.PI / 2).translate(0, 3.2, 0), 0xa08a62); }); } });
    box(x, z, 3, 10.2, ry, 2.7);
    const e = toWorld({ x, z, ry }, 0, 8); K.rope(e[0], 3.2, e[1], 23 + Math.sin(-0.6) * 9.4, 2.7, 52 + Math.cos(-0.6) * 9.4, 1.2, 0.05);
  }
  const wreck = (x, z, ry, y, rx, rz, fn) => K.at(x, y, z, ry, fn, rx, rz);
  wreck(-35, 84, 1.1, -0.9, 0.24, 0.35, () => { S.hull(K, 0, 0.62); S.rig(K, 'torn'); });
  wreck(-37.2, 90.5, 0.5, -0.6, -0.5, -0.3, () => S.hull(K, 0.6, 1));
  wreck(-5, 75, -0.7, -1.5, 0.05, -0.5, () => { S.hull(K); S.rig(K, 'torn'); S.oars(K, 'some'); });
  wreck(19, 104, 2.2, -1.7, -0.32, 0.18, () => { S.hull(K); S.rig(K, 'none'); });
  wreck(-9, 106, 0.3, -4.7, 0.1, 0.3, () => { S.hull(K); S.rig(K, 'torn'); }); // only the mast shows
  K.rock(-4.2, 0.1, 73, 2, ROCK_WET); K.rock(-34, -0.2, 88, 1.9, ROCK_WET); K.rock(12, -0.5, 76, 1.8, ROCK_WET); K.rock(-22, -0.6, 70, 1.6, ROCK_WET);
  { // the ship on the beach, its back broken by a boulder
    const x = -22, z = 30, ry = -2.35, dir = [Math.sin(ry), Math.cos(ry)], at = (d, off = 0) => [x + dir[0] * d + dir[1] * off, z + dir[1] * d - dir[0] * off];
    let p = at(1.6, 0.4), y = Math.max(H(...p), 0.1); K.at(p[0], y + 0.42, p[1], ry + 0.16, () => { S.hull(K, 0.56, 1); }, 0.13, 0.3);
    p = at(-1.5, -0.4); y = Math.max(H(...at(-5)), -0.5); K.at(p[0], y + 0.3, p[1], ry - 0.14, () => { S.hull(K, 0, 0.46); S.oars(K, 'some'); }, -0.05, -0.34);
    p = at(0.2); y = H(...p); K.rock(p[0], y + 1.2, p[1], 2.5, ROCK, { squash: 0.92 });
    p = at(1.5, 3.4); K.at(p[0], H(...p) + 0.3, p[1], ry + 1.1, () => { K.pole(0, 0, -4, 0, 0.5, 4.4, 0.17, 0.09, 0x8a6242, { mat: 'ship' }); K.pole(-3, 0.5, 3.6, 3.2, 0.3, 2.7, 0.08, 0.06, 0x8a6242, { mat: 'ship' }); K.at(0, 0.5, 3.1, 0.1, () => S.cloth(K, 5.6, 4, true, { belly: 0.25 }), -1.5); });
    for (let i = 0; i < 22; i++) { const q = at(rng.range(-6, 6), rng.range(2.4, 6) * (rng() < 0.5 ? -1 : 1)), h = Math.max(H(...q), -0.02); K.box(q[0], h + 0.09, q[1], rng.range(0.18, 0.3), 0.07, rng.range(1, 2.8), rng.pick([0x1d1a1c, 0x8a6242, 0x6d4a31]), { ry: rng() * 6, rx: rng.range(-0.08, 0.08), rz: rng.range(-0.15, 0.15), mat: 'ship' }); }
    for (let i = 0; i < 5; i++) { const q = at(-5 + i * 2.2, 3.2 + (i % 2)); onGround(...q, i, () => T.amphora(K, 0.85, 0xc4683c, i % 2 === 0)); }
    const c = at(0.2); box(c[0], c[1], 2.3, 9.6, ry, Math.max(H(...c), 0) + 3.2);
  }
  for (let i = 0; i < 46; i++) { const a = rng() * 6.3, q = 8 + rng() * 32, x = Math.cos(a) * q, z = 74 + Math.sin(a) * q; if (H(x, z) > -0.4) continue; K.box(x, 0.0, z, rng.range(0.16, 0.3), 0.07, rng.range(0.8, 2.6), rng.pick([0x2a2422, 0x7a5638, 0x6d4a31]), { ry: rng() * 6, rx: rng.range(-0.04, 0.04), mat: 'ship' }); }
  // ---------------------------------------------------------------- the hero's ship, outside the mouth
  K.region = 'outside';
  const HS = { x: 10, z: 150, ry: 2.75 }, rock = { x: 21, z: 137 };
  { const ry = Math.max(H(rock.x, rock.z), 0); K.rock(rock.x, ry - 0.4, rock.z, 3.6, ROCK, { squash: 1.15 }); const e = toWorld(HS, 0, 9.7); K.geo(new THREE.TorusGeometry(2.55, 0.1, 5, 16).rotateX(1.45).translate(rock.x, ry + 1.35, rock.z), 0xa08a62); K.rope(rock.x - 1.7, ry + 1.35, rock.z + 1.8, e[0], 2.75, e[1], 0.9, 0.06); }
  // ---------------------------------------------------------------- trees
  const solidAt = (x, z, r) => colliders.some(c => Math.hypot(x - c.x, z - c.z) < r + (c.r || Math.max(c.hx, c.hz) * 1.2));
  const tree = (x, z, kind, h) => { K.region = z < -47 ? 'town' : 'shore'; onGround(x, z, 0, () => kind ? T.olive(K, h) : T.cypress(K, h)); circle(x, z, kind ? 0.6 : 0.8, H(x, z) + (kind ? h * 0.4 : h)); };
  for (const t of L.trees || [[-13, -57, 0, 9], [13.4, -57.5, 0, 10], [13, -61, 0, 7.6], [29.5, -60.5, 0, 9], [-32, -38, 1, 5.4], [-27.5, -41.5, 0, 9.5], [31, -43, 0, 8.4], [33.5, -40.6, 1, 5], [37, -16.5, 1, 5.6], [-37.5, -24, 1, 5.2], [-37, 1.5, 0, 8]]) tree(...t);
  // ---------------------------------------------------------------- small instanced things
  const spots = [], peb = []; let guard = 0;
  while (spots.length < 2000 && guard++ < 20000) {
    const x = rng.range(-42, 42), z = rng.range(-84, 22), y = H(x, z), n = Math.sin(x * 0.21 + 1) * Math.cos(z * 0.19) + 0.5 * Math.sin(x * 0.5 + z * 0.37), d = Math.hypot(x, z + 15) / 34;
    if (y < 1.5 || Math.abs(H(x + 0.6, z) - y) > 0.45 || Math.abs(H(x, z + 0.6) - y) > 0.45 || (Math.abs(x) < 5 && z < -34) || rng() > 0.12 + d * d * 0.55 + n * 0.45 || solidAt(x, z, -0.1)) continue;
    const m = 1 + Math.floor(rng() * 4); for (let i = 0; i < m; i++) { const X = x + rng.range(-0.8, 0.8), Z = z + rng.range(-0.8, 0.8); spots.push({ x: X, y: H(X, Z), z: Z, s: 0.42 + 0.35 * Math.min(1, d) }); }
  }
  for (let i = 0; i < 420; i++) { const x = rng.range(-40, 40), z = rng.range(-70, 31), y = H(x, z); if (y < -0.6 || Math.abs(H(x + 0.5, z) - y) > 0.5) continue; peb.push([x, y, z, (rng() < 0.12 ? 0.34 : 0.13) * rng.range(0.5, 1.1)]); }
  if (spots.length) group.add(makeGrass(spots, uniforms, rng));
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, 'YXZ'), V = new THREE.Vector3(), Sc = new THREE.Vector3();
  const pebbles = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ color: 0xb09a80, roughness: 1, flatShading: true }), peb.length);
  peb.forEach((p, i) => pebbles.setMatrixAt(i, M.compose(V.set(p[0], p[1] + p[3] * 0.2, p[2]), Q.setFromEuler(E.set(i, i * 2, i * 3)), Sc.set(p[3] * 1.3, p[3] * 0.8, p[3])))); pebbles.receiveShadow = true; pebbles.computeBoundingSphere(); group.add(pebbles);

  // ---------------------------------------------------------------- materials and meshes
  const netTex = () => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); g.strokeStyle = '#fff'; g.lineWidth = 7; g.beginPath(); g.moveTo(0, 0); g.lineTo(64, 64); g.moveTo(64, 0); g.lineTo(0, 64); g.stroke(); g.fillStyle = '#fff'; for (const [x, y] of [[32, 32], [0, 0], [64, 0], [0, 64], [64, 64]]) { g.beginPath(); g.arc(x, y, 8, 0, 7); g.fill(); } const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
  const std = o => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, side: THREE.DoubleSide, shadowSide: THREE.DoubleSide, ...o });
  const mats = { solid: std(), ground: std(), ship: std({ roughness: 0.78 }), metal: std({ roughness: 0.42, metalness: 0.55, emissive: 0x2a1204, emissiveIntensity: 0.5 }), net: std({ map: netTex(), alphaTest: 0.35 }), water: makeWater(uniforms) };
  let triangles = 0;
  const finish = (mesh, mat) => { const n = mesh.geometry.attributes.position.count / 3; triangles += n * (mesh.isInstancedMesh ? mesh.count : 1); mesh.castShadow = mat !== 'ground' && mat !== 'water'; mesh.receiveShadow = mat !== 'water'; group.add(mesh); return mesh; };
  for (const b of K.buckets.values()) { const m = finish(K.build(b, mats[b.mat]), b.mat); m.name = `props-${b.region}-${b.mat}`; m.matrixAutoUpdate = false; }
  // floating ships: three variants, instanced, moved together by their matrices
  const kinds = [[k => { S.rig(k, 'furled'); S.oars(k, 'stowed'); }, 3], [k => { S.rig(k, 'torn'); S.oars(k, 'some'); }, 5], [k => { S.rig(k, 'none', { broken: true }); S.oars(k, 'some'); }, 8], [k => { S.rig(k, 'furled'); S.oars(k, 'out'); S.shields(k); }, 21]];
  const floats = kinds.map(([fn, seed], v) => {
    const k = new Kit(seed); S.hull(k); k.bucket('ship'); fn(k); const all = k.bucket('ship'); const extra = k.buckets.get('a|solid'); if (extra) { for (const a of ['pos', 'col']) for (const q of extra[a]) all[a].push(q); }
    const list = v === 3 ? [[HS.x, HS.z, HS.ry]] : L.ships.filter(s => s[3] === v), mesh = new THREE.InstancedMesh(k.build(all), mats.ship, list.length); mesh.name = 'props-ships-' + v; finish(mesh, 'ship');
    const f = { mesh, list, tilt: v === 2 ? 0.09 : 0 }; pose(f, 0); mesh.computeBoundingSphere(); mesh.boundingSphere.radius += 2; return f;
  });
  function pose(f, e) {
    for (let i = 0; i < f.list.length; i++) { const s = f.list[i], p = s[0] * 0.7 + s[1] * 0.3; E.set(Math.sin(e * 0.62 + p) * 0.014, s[2] + Math.sin(e * 0.13 + p) * 0.02, f.tilt + Math.sin(e * 0.85 + p * 1.7) * 0.03); M.compose(V.set(s[0], Math.sin(e * 0.74 + p) * 0.09 - f.tilt, s[1]), Q.setFromEuler(E), Sc.set(1, 1, 1)); f.mesh.setMatrixAt(i, M); }
    f.mesh.instanceMatrix.needsUpdate = true;
  }
  group.add(makeSmoke(smokes, uniforms), makeFires(fires, uniforms)); const gulls = makeGulls(11); gulls.userData.update(0); group.add(gulls);

  // ---------------------------------------------------------------- where people stand
  const face = (x, z, tx, tz) => Math.atan2(tx - x, tz - z), ledges = [];
  for (let a = -0.3; a < 3.5; a += 0.22) { // walk outward from the basin until the cliff top flattens
    for (let r = 40; r < 95; r += 0.5) { const x = Math.sin(a + Math.PI / 2) * r, z = 75 - Math.cos(a + Math.PI / 2) * r * 0.9, y = H(x, z); if (y > 24 && Math.abs(H(x * 1.03, 75 + (z - 75) * 1.03) - y) < 1.8) { if (!ledges.some(l => Math.hypot(l.x - x, l.z - z) < 22)) ledges.push({ x, y, z, yaw: face(x, z, 0, 72) }); break; } }
  }
  const spawns = { hero: { ...L.hero }, giants: L.giants.map(([x, z]) => ({ x, z, yaw: face(x, z, L.hero.x, L.hero.z) })), ledges };
  let clock = 0;
  return {
    colliders, spawns, group, stats: { triangles: Math.round(triangles + spots.length * 6 + peb.length * 20) },
    update(dt) {
      clock += dt; uniforms.t.value = clock;
      for (const f of floats) pose(f, clock);
      for (const l of lights) { const u = l.userData, q = Math.sin(clock * 9.1 + u.k) * 0.5 + Math.sin(clock * 15.7 + u.k * 2) * 0.3 + Math.sin(clock * 27 + u.k) * 0.2; l.intensity = u.p * (0.88 + 0.16 * q); l.position.x = u.x + q * 0.1; }
      gulls.userData.update(clock);
    },
  };
}
const STONE_WET = 0x8f7d69;
