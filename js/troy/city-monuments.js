// The Scaean Gate and city wall, the palace of Deiphobus with its court, the temple on the height, and the Greek camp.
import * as THREE from 'three';
import { BASE, COURT_Y, GATE, heightAt } from './layout.js';
import { C } from './city-kit.js';
import * as P from './city-props.js';

const WALL = 0xc4b191, MUD = 0xb98d62;
const lathe = (K, pts, seg, color, o) => K.geo(new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(...p)), seg), color, o);
/** battlements along local x at height y; z is the outer face */
function merlons(K, x0, x1, y, z, t = 0.4, color = MUD) { const n = Math.max(1, Math.round((x1 - x0) / 1.7)), s = (x1 - x0) / n; for (let i = 0; i < n; i++) { const x = x0 + (i + 0.5) * s; K.box(x, y + 0.42, z - t / 2, s * 0.58, 0.84, t, color, { vary: 0.07 }); K.box(x, y + 0.88, z - t / 2, s * 0.64, 0.1, t + 0.08, C.stone3); } }
/** one face of the city wall: sloping ashlar below, mud-brick with timber courses above; base on z = 0 */
function wallFace(K, x0, x1, foot, stone, top, block = 1.15) {
  const n = Math.max(1, Math.round((x1 - x0) / 8.5)), s = (x1 - x0) / n, lean = 0.1;
  for (let i = 0; i < n; i++) { const a = x0 + i * s, off = i % 2 ? -0.02 : -0.2; K.at(0, foot, off, 0, () => K.masonry(s, 0, stone - foot, block, WALL, { x: a + s / 2, bulge: 0.12 }), -lean); }
  const zt = -0.2 - (stone - foot) * lean; K.quad([x0, stone, zt], [x1, stone, zt], [x1, top, zt], [x0, top, zt], MUD, { vary: 0.03 });
  K.box((x0 + x1) / 2, stone + 0.06, zt + 0.05, x1 - x0, 0.2, 0.3, C.stone3); for (let y = stone + 1.5; y < top - 0.3; y += 1.6) K.box((x0 + x1) / 2, y, zt + 0.02, x1 - x0, 0.16, 0.1, C.wood, { vary: 0.1 });
  merlons(K, x0, x1, top, zt); return zt;
}
/** square tower, w x d on the ground, base faces exactly w/2 and d/2 */
function tower(K, w, d, h, { stone = h * 0.62, block = 1.2, windows = [0, 1, 2, 3], lit = true } = {}) {
  const lean = 0.055; for (let i = 0; i < 4; i++) { const W = i % 2 ? d : w, D = i % 2 ? w : d; K.at(0, 0, 0, i * Math.PI / 2, () => {
    K.deform = p => { const k = lean * Math.max(0, p.y); p.x *= 1 - k * 2 / W; p.z -= k; };
    K.masonry(W, -0.6, stone + 0.6, block, WALL, { z: D / 2 - 0.12, bulge: 0.13 });
    K.deform = null; const q = lean * stone, a = W / 2 - q - 0.1, z = D / 2 - q - 0.1; K.quad([-a, stone, z], [a, stone, z], [a, h, z], [-a, h, z], MUD, { vary: 0.03 }); K.box(0, stone + 0.05, z, a * 2 + 0.3, 0.24, 0.3, C.stone3);
    for (let y = stone + 1.4; y < h - 0.6; y += 1.5) K.box(0, y, z + 0.02, a * 2 + 0.06, 0.16, 0.1, C.wood); for (let x = -a + 0.5; x < a; x += 1) K.box(x, h - 0.2, z + 0.12, 0.18, 0.18, 0.5, C.wood2);
    K.box(0, h, z + 0.12, a * 2 + 0.5, 0.2, 0.5, C.wood3); merlons(K, -a - 0.2, a + 0.2, h + 0.1, z + 0.36);
    if (windows.includes(i)) for (const s of W > 5 ? [-1, 1] : [0]) K.window({ x0: s * W * 0.2 - 0.3, x1: s * W * 0.2 + 0.3, y0: h - 2.2, y1: h - 1.1 }, z, { flat: true, lit: lit && K.rng() < 0.75 });
  }); }
  K.slab(-w / 2 + 0.7, w / 2 - 0.7, -d / 2 + 0.7, d / 2 - 0.7, h + 0.05, [], C.roof);
}
function brazierOn(K, y, s = 1) { K.geo(new THREE.CylinderGeometry(0.55 * s, 0.25 * s, 0.4 * s, 9).translate(0, y + 0.2 * s, 0), C.bronze); for (let i = 0; i < 5; i++) K.flame(Math.cos(i * 2.2) * 0.2 * s, y + 0.5 * s - i * 0.03, Math.sin(i * 2.2) * 0.2 * s, (5.5 - i * 0.6) * s); }

export function buildWalls(K, region) {
  const at = (x, z) => { K.region = region(x, z); K.grime = BASE - 2; };
  for (const s of [-1, 1]) {
    at(s * 8, 69); const X = s * 7.6; // gate towers: base x 4..11.2
    K.at(X, BASE, 69, 0, () => { tower(K, 7.2, 6, 15.5, { stone: 8.6 }); K.at(-s * 1, 15.6, 0, 0, () => brazierOn(K, 0.9, 1.3)); K.box(-s * 1, 16.05, 0, 0.9, 0.9, 0.9, C.stone2); });
    // sides of the passage, upright, so that the gate leaves lie flat against them
    K.at(s * 4, BASE, 69, -s * Math.PI / 2, () => K.masonry(6, -0.4, 6.4, 1.1, WALL, { z: -0.06, bulge: 0.1 }));
    // curtain wall, city side and field side
    for (const [a, b, bl] of [[11.2, 26, 1.15], [26, 56, 1.7]]) { const x0 = s < 0 ? -b : a, x1 = s < 0 ? -a : b, cx = (x0 + x1) / 2, h = (x1 - x0) / 2; at(cx, 60); K.at(cx, 0, 66, Math.PI, () => wallFace(K, -h, h, BASE - 0.3, 7, 10.9, bl)); at(cx, 75); K.at(cx, 0, 72, 0, () => wallFace(K, -h, h, BASE - 0.3, 7.6, 10.9, bl)); K.slab(x0, x1, 66.6, 71.4, 10.4, [], C.stone2); }
    at(s * 14, 75); K.at(s * 14.55, BASE, 76, 0, () => tower(K, 8.6, 8, 12.6, { stone: 7.6, windows: [0, 1, 3] }));   // bastions either side of the road outside
    at(s * 33, 60); K.at(s * 33, BASE, 69.4, 0, () => tower(K, 7.5, 8, 14, { block: 1.8 })); at(s * 56, 60); K.at(s * 57, BASE, 69, 0, () => tower(K, 9, 9, 15, { block: 2 }));
    for (const z of [30, -12, -54, -96, -138]) { at(s * 50, z); K.at(s * 60, BASE, z, 0, () => tower(K, 8, 8, 13.5, { block: 2.4, windows: [1, 3] })); } // far towers over the roofs
  }
  // gatehouse over the road
  at(0, 69); const y = BASE + 5.7;
  for (let i = 0; i < 8; i++) K.box(0, y + 0.2, 66.35 + i * 0.76, 8.2, 0.42, 0.5, i % 2 ? C.wood : C.wood2, { vary: 0.08 });
  for (const f of [0, Math.PI]) K.at(0, y, 69 + (f ? -2.9 : 2.9), f, () => {
    K.box(0, 0.25, 0.02, 8.6, 0.75, 0.3, C.stone3, { jit: 0.06 }); const h = 4.9, wins = [-2.5, 0, 2.5].map((x, i) => ({ x0: x - 0.4, x1: x + 0.4, y0: 2.3, y1: 3.5, lit: true })); K.panel(-4.3, 4.3, 0.6, h, 0, wins, MUD); for (const w of wins) K.window(w, 0, { lit: true });
    for (const v of [1.5, 4.1]) K.box(0, v, 0.03, 8.6, 0.16, 0.1, C.wood); K.box(0, h + 0.1, 0.05, 8.6, 0.24, 0.5, C.wood3); merlons(K, -3.9, 3.9, h + 0.2, 0.25);
    for (const x of [-1.25, 1.25]) K.at(x, 1.95 + 0.95, 0.06, 0, () => { K.geo(new THREE.CylinderGeometry(0.62, 0.66, 0.1, 18).rotateX(Math.PI / 2), 0xc9822f); K.geo(new THREE.CircleGeometry(0.5, 18).translate(0, 0, 0.055), C.red, { vary: 0 }); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; K.tris([Math.cos(a - 0.25) * 0.2, Math.sin(a - 0.25) * 0.2, 0.07, Math.cos(a + 0.25) * 0.2, Math.sin(a + 0.25) * 0.2, 0.07, Math.cos(a) * 0.46, Math.sin(a) * 0.46, 0.07], C.gold); } K.geo(new THREE.CircleGeometry(0.17, 12).translate(0, 0, 0.075), C.gold); }); // the sun of Troy
    for (const x of [-3.6, 3.6]) { K.cloth(x - 0.45, x + 0.45, 4.0, 2.7, 0.12, C.red, { n: 3, m: 4, stripe: { row: true, c: 0xc9822f } }); } // banners beside the arch
  });
  K.slab(-4.3, 4.3, 66.2, 71.8, y + 4.9, [], C.roof); K.grime = null;
  // jambs that carry the pivots
  for (const s of [-1, 1]) { K.box(s * 3.87, BASE + 2.8, 69.5, 0.26, 5.7, 0.5, C.wood2); K.box(s * 3.87, BASE + 0.12, 69.5, 0.3, 0.3, 0.6, C.stone3); }
  at(6, 63); const g = GATE.winch; K.at(g.x, BASE, g.z, 0, () => P.winch(K), 0, 0, 1.25); // and the rope that lifts the bar
  K.pole(g.x, BASE + 1.6, g.z + 0.15, 4.6, BASE + 6.2, 65.75, 0.03, 0.03, 0xc4a970, { sides: 5 }); K.pole(4.6, BASE + 6.2, 65.75, 2, BASE + 6.05, 65.75, 0.03, 0.03, 0xc4a970, { sides: 5 });
  for (const x of [2, 4.6]) K.geo(new THREE.CylinderGeometry(0.2, 0.2, 0.12, 10).rotateX(Math.PI / 2).translate(x, BASE + 6.25, 65.75), C.bronze); K.box(3.3, BASE + 6.5, 65.85, 3.4, 0.18, 0.26, C.wood2);
  K.grime = null;
}
/** right-hand leaf: pivot at x = 0, reaches to -x (mirrored for the other side) */
export function gateLeaf(K, w, h) {
  const n = 7; for (let i = 0; i < n; i++) K.box(-(i + 0.5) * w / n, h / 2, 0, w / n - 0.025, h - (i % 2 ? 0.05 : 0), 0.15, K.rng.pick([C.wood, 0x7a5334, 0x65432a]), { vary: 0.12 });
  for (const s of [-1, 1]) { for (const y of [0.45, 1.75, 3.1, h - 0.5]) { K.box(-w / 2, y, s * 0.1, w - 0.05, 0.3, 0.06, C.bronze, { vary: 0.08 }); for (let i = 0; i < 9; i++) K.geo(new THREE.OctahedronGeometry(0.075, 0).translate(-(i + 0.5) * w / 9, y, s * 0.14), C.gold); }
    K.at(-w * 0.5, 2.43, s * 0.1, 0, () => { K.geo(new THREE.CylinderGeometry(0.42, 0.46, 0.08, 16).rotateX(Math.PI / 2), C.bronze); K.geo(new THREE.SphereGeometry(0.18, 8, 5), C.gold); }); K.box(-w / 2, 3.95, s * 0.09, w * 1.02, 0.14, 0.05, C.wood2, { rz: 0.42 }); }
  K.pole(0, 0, 0, 0, h + 0.1, 0, 0.13, 0.13, C.wood2, { sides: 8 });
}
export function gateBar(K) { K.box(0, 0, 0, 6.9, 0.34, 0.26, 0x7d5836, { vary: 0.06 }); for (const x of [-3, -1, 1, 3]) K.box(x, 0, 0, 0.16, 0.42, 0.34, C.bronze); }

const column = (K, h, r = 0.42, red = 0xa8402c) => { K.box(0, 0.11, 0, r * 2.7, 0.22, r * 2.7, C.stone3); lathe(K, [[r * 1.15, 0.2], [r * 1.15, 0.34], [r * 0.82, 0.38], [r * 1.05, h - 0.75]], 14, red, { vary: 0.03, facet: 0.03 }); lathe(K, [[r * 1.05, h - 0.75], [r * 1.6, h - 0.42], [r * 1.55, h - 0.24], [r, h - 0.2]], 14, 0x26384c); K.box(0, h - 0.12, 0, r * 3.3, 0.24, r * 3.3, 0x2a2226); };
const horns = (K, s = 1) => { K.box(0, 0.14 * s, 0, 1.5 * s, 0.28 * s, 0.4 * s, C.cream); for (const k of [-1, 1]) K.tube([[k * 0.55 * s, 0.2 * s, 0, 0.2 * s], [k * 0.72 * s, 0.7 * s, 0, 0.17 * s], [k * 0.66 * s, 1.25 * s, 0, 0.03 * s]], 5, C.cream); };
const frieze = (K, x0, x1, y, z, h = 0.5) => { K.box((x0 + x1) / 2, y, z, x1 - x0, h, 0.1, 0x2f5f86, { vary: 0.03 }); const n = Math.round((x1 - x0) / (h * 1.7)); for (let i = 0; i < n; i++) K.geo(new THREE.CircleGeometry(h * 0.33, 10).translate(x0 + (i + 0.5) / n * (x1 - x0), y, z + 0.06), i % 2 ? C.gold : 0xd4583a); for (const s of [-1, 1]) K.box((x0 + x1) / 2, y + s * h * 0.62, z + 0.03, x1 - x0, h * 0.24, 0.16, C.cream); };

export function buildPalace(K, region) {
  const Y = COURT_Y, R = K.rng; K.region = region(0, -148); K.grime = Y - 2;
  K.at(0, Y, -146, 0, () => { // front line z = 0; nothing in front of it but thin mouldings
    for (let i = 0; i < 3; i++) K.box(0, (i + 1) * 0.165, -3.4 - i * 0.36, 27, (i + 1) * 0.33, 6.8, i % 2 ? 0xc9b48e : 0xd8c6a2, { vary: 0.03 });
    const f = 0.99, zb = -6.2, H = 5.6; // porch floor, back wall, column height
    for (let i = 0; i < 8; i++) K.at(-11.55 + i * 3.3, f, -1.75, 0, () => column(K, H, 0.44));
    // back wall of the porch with the great door
    const door = { x0: -1.5, x1: 1.5, y0: 0, y1: 4.3 }, side = [-7.6, 7.6].map(x => ({ x0: x - 0.7, x1: x + 0.7, y0: 0, y1: 2.6 })), wins = [-10.6, -4.4, 4.4, 10.6].map(x => ({ x0: x - 0.45, x1: x + 0.45, y0: 1.6, y1: 3 }));
    K.at(0, f, zb, 0, () => {
      K.panel(-13.5, 13.5, 0, H, 0, [door, ...side, ...wins], 0xd9b98c); K.recess(door, 0, 1, C.wood2, null); K.lit(() => K.quad([-1.5, 0, -1], [1.5, 0, -1], [1.5, 4.3, -1], [-1.5, 4.3, -1], K.lampColor(0.55)));
      for (const s of [-1, 1]) { K.at(s * 1.5, 0, -0.1, s * 0.75, () => { K.box(-s * 0.72, 2.12, 0, 1.44, 4.2, 0.12, 0x7a4b2c); for (const y of [0.5, 1.6, 2.7, 3.8]) K.box(-s * 0.72, y, 0, 1.46, 0.22, 0.18, C.bronze); }); K.box(s * 1.72, 2.2, 0.08, 0.42, 4.4, 0.3, C.cream); } K.box(0, 4.55, 0.1, 4.3, 0.5, 0.4, C.cream);
      for (const h of side) { K.recess(h, 0, 1, C.wood2, C.dark); K.box((h.x0 + h.x1) / 2, 2.72, 0.05, 1.9, 0.24, 0.2, C.cream); for (const s of [-1, 1]) K.box((h.x0 + h.x1) / 2 + s * 0.82, 1.3, 0.05, 0.22, 2.6, 0.18, C.cream); }
      for (const w of wins) K.window(w, 0, { lit: true, bars: 2 }); K.box(0, 0.5, 0.03, 0, 0, 0, 0); for (const [a, b] of [[-13.5, -8.5], [-6.7, -2], [2, 6.7], [8.5, 13.5]]) { K.box((a + b) / 2, 0.5, 0.04, b - a, 1, 0.08, 0x8e2c20, { vary: 0.03 }); K.box((a + b) / 2, 1.06, 0.06, b - a, 0.12, 0.14, C.cream); frieze(K, a, b, 4.6, 0.05, 0.36); }
      for (const x of [-9, -3, 3, 9]) K.at(x, 0, 0.0, 0, () => { K.box(0, 2.5, 0.06, 0.22, 0.5, 0.1, C.bronze); P.torch(K, 0, 2.95, 0.05); }); for (const x of [-12.4, -5.9, 5.9, 12.4]) P.jar(K, x, 0.8, 1.35, { r: 0.42, color: C.clay }); });
    for (const s of [-1, 1]) K.quad([s * 13.5, f, s > 0 ? -0.6 : zb], [s * 13.5, f, s > 0 ? zb : -0.6], [s * 13.5, f + H, s > 0 ? zb : -0.6], [s * 13.5, f + H, s > 0 ? -0.6 : zb].map(v => v), 0xd9b98c);
    K.quad([-13.5, f + H, zb], [13.5, f + H, zb], [13.5, f + H, -0.7], [-13.5, f + H, -0.7], C.wood); for (let i = 0; i < 16; i++) K.box(-12.4 + i * 1.65, f + H - 0.12, -3.5, 0.24, 0.24, 5.4, C.wood2);
    // beam over the columns and the upper storey with its row of lamplit windows
    K.box(0, f + H + 0.2, -1.7, 27.4, 0.5, 1.5, C.wood3); frieze(K, -13.6, 13.6, f + H + 0.75, -0.95, 0.6); K.box(0, f + H + 1.2, -1.6, 27.8, 0.24, 1.9, C.cream);
    const y2 = f + H + 1.3, up = 10.15, W2 = []; for (let i = 0; i < 9; i++) W2.push({ x0: -11.9 + i * 2.8, x1: -10.7 + i * 2.8, y0: y2 + 0.45, y1: y2 + 1.65 }); K.at(0, 0, -2.4, 0, () => { K.panel(-13.6, 13.6, y2 - 0.1, up, 0, W2, 0xc87c50); W2.forEach((w, i) => { K.window(w, 0, { lit: i % 3 !== 1, bars: 2 }); K.at(w.x0 - 0.8, y2, 0.05, 0, () => lathe(K, [[0.13, 0], [0.18, 1.9]], 8, C.cream)); }); K.box(0, up, 0.1, 27.6, 0.26, 0.7, C.cream); for (let i = -3; i <= 3; i++) if (i) K.at(i * 3.7, up + 0.12, 0, 0, () => horns(K, 0.55)); });
    K.at(0, 0, -2.6, 0, () => { K.box(0, up + 0.45, 0, 4.4, 0.7, 0.5, C.cream); K.at(0, up + 0.8, 0, 0, () => horns(K, 1.15)); }); K.slab(-13.6, 13.6, -20, -2.4, up, [], C.roof); K.slab(-13.6, 13.6, -2.5, -0.6, y2, [], C.roof);
    // corner towers flush with the edge
    for (const s of [-1, 1]) K.at(s * 16.75, 0, 0, 0, () => {
      const w = 6.5, h = 10.9, hs = [{ x0: -0.55, x1: 0.55, y0: 6.6, y1: 8.2 }, { x0: -1.95, x1: -1.05, y0: 6.6, y1: 8 }, { x0: 1.05, x1: 1.95, y0: 6.6, y1: 8 }, { x0: -0.5, x1: 0.5, y0: 2.6, y1: 4 }]; K.panel(-w / 2, w / 2, -0.4, h, 0, hs, 0xe0c090); hs.forEach((q, i) => K.window(q, 0, { lit: i !== 1, bars: 2, shutter: i === 3 ? C.paint[1] : null }));
      K.box(0, 0.6, 0.03, w, 1.3, 0.12, C.stone3, { vary: 0.03 }); K.box(0, 1.3, 0.06, w + 0.06, 0.16, 0.2, C.cream); for (const k of [-1, 1]) K.box(k * (w / 2 - 0.35), 5.5, 0.03, 0.66, 8.6, 0.14, C.cream); frieze(K, -w / 2, w / 2, 5.3, 0.05, 0.5); frieze(K, -w / 2, w / 2, 9.6, 0.05, 0.55); K.box(0, h, -0.3, w + 0.3, 0.3, 1, C.cream);
      for (const x of [-2, 2]) K.at(x, h + 0.1, -0.35, 0, () => horns(K, 0.6)); P.torch(K, -1.7, 2.9, 0.05); P.torch(K, 1.7, 2.9, 0.05); K.cloth(-2.3, -1.2, 5, 1, 0.12, C.red, {}); K.cloth(1.2, 2.3, 5, 1, 0.12, C.red, {});
      K.quad([s * -w / 2, 0, s > 0 ? -8 : 0], [s * -w / 2, 0, s > 0 ? 0 : -8], [s * -w / 2, h, s > 0 ? 0 : -8], [s * -w / 2, h, s > 0 ? -8 : 0], 0xe0c090); K.slab(-w / 2, w / 2, -8, 0, h - 0.4, [], C.roof); });
    // the great hall behind rises a little higher
    K.at(0, 0, -12, 0, () => { K.box(0, 7, -3, 15, 11.8, 8, 0xd9b98c, { vary: 0.03 }); frieze(K, -7.5, 7.5, 12, 1.06, 0.5); K.box(0, 12.9, -3, 16, 0.3, 9, C.cream); for (let i = -2; i <= 2; i++) K.window({ x0: i * 2.6 - 0.4, x1: i * 2.6 + 0.4, y0: 10.6, y1: 11.5 }, 1.0, { flat: true, lit: true }); });
  });
  // the two wings of the court: long galleries over a dressed wall
  for (const s of [-1, 1]) { K.region = region(s * 24, -130); K.at(s * 20, Y, -129, -s * Math.PI / 2, () => {
    const L = 17, T = s < 0 ? 6.9 : 5.9, hs = []; for (let i = 0; i < 9; i++) if (i !== 4) hs.push({ x0: -15.4 + i * 3.4, x1: -13.6 + i * 3.4, y0: T - 2.75, y1: T - 1.15 }); const d = { x0: -0.9, x1: 0.9, y0: 0, y1: 2.8 };
    K.panel(-L, L, -0.4, T, 0, [...hs, d], 0xdcb98a); K.recess(d, 0, 0.6, C.wood2, 0x6b4128); for (const y of [0.5, 1.4, 2.3]) K.box(0, y, -0.55, 1.8, 0.16, 0.08, C.bronze); for (const k of [-1, 1]) K.box(k * 1.05, 1.4, 0.05, 0.3, 2.8, 0.2, C.cream); K.box(0, 2.95, 0.06, 2.7, 0.3, 0.24, C.cream);
    for (const h of hs) { const lit = R() < 0.6; K.recess(h, 0, 1.4, 0xa87a50, lit ? null : 0x3a281c, { floor: C.stone2 }); if (lit) { K.lit(() => K.quad([h.x0, h.y0, -1.4], [h.x1, h.y0, -1.4], [h.x1, h.y1, -1.4], [h.x0, h.y1, -1.4], K.lampColor(0.4))); K.halo((h.x0 + h.x1) / 2, h.y0 + 0.8, 0.05, 2.2, 2, 0.6); } const c = (h.x0 + h.x1) / 2; K.at(c, h.y0, -0.12, 0, () => lathe(K, [[0.1, 0], [0.15, 1.35], [0.22, 1.5], [0.22, 1.6]], 9, 0xa8402c)); K.box(c, h.y0 - 0.06, 0.02, 2.1, 0.12, 0.26, C.cream); }
    K.box(0, 0.45, 0.03, 2 * L, 0.9, 0.1, C.stone3, { vary: 0.03 }); K.box(0, 0.96, 0.05, 2 * L, 0.12, 0.16, C.cream); K.panel(-L, -1.2, 1.02, T - 3.1, 0.015, [], 0xb8553a); K.panel(1.2, L, 1.02, T - 3.1, 0.015, [], 0xb8553a); // dark red field
    K.box(0, 0.45, 0.02, 0, 0, 0, 0); for (let i = 0; i <= 10; i++) K.box(Math.max(-L + 0.23, Math.min(L - 0.23, -L + i * 3.4)), T / 2 + 0.3, 0.05, 0.46, T - 1.1, 0.14, C.cream, { vary: 0.03 }); frieze(K, -L, L, T - 0.55, 0.05, 0.42); K.box(0, T + 0.1, -0.1, 2 * L, 0.24, 0.6, C.cream);
    for (const x of [-11.9, -5.1, 5.1, 11.9]) P.torch(K, x - 1.7 + 1.7, 2.3, 0.1); for (let i = 0; i < 4; i++) K.at(-12 + i * 8, T + 0.2, -0.1, 0, () => horns(K, 0.55));
    for (let i = 0; i < 9; i++) if (i !== 4) P.garland(K, [-L + i * 3.4 + 0.3, T - 3.05, 0.1], [-L + (i + 1) * 3.4 - 0.3, T - 3.05, 0.1], 0.28, { step: 0.3 });
    K.slab(-L, L, -8, 0, T - 0.05, [], C.roof); K.box(0, T * 0.5, -8.2, 2 * L, T, 0.4, C.plaster[1]); });
  }
  // pillars where the ramp enters the court, on the corners of the blocks
  for (const s of [-1, 1]) { K.region = region(s * 7, -111); K.at(s * 8, Y, -111, 0, () => { K.box(0, 1.9, 0, 2.14, 6.8, 2.14, 0xd9c49c, { vary: 0.03 }); K.box(0, 0.35, 0, 2.26, 0.9, 2.26, C.stone3); K.box(0, 5.4, 0, 2.4, 0.3, 2.4, C.cream); K.box(0, 4.6, 0, 2.2, 0.4, 2.2, C.red); K.at(0, 5.5, 0, 0, () => brazierOn(K, 0, 1.25)); K.cloth(-0.65, 0.65, 4.2, 2.6, 1.18, C.red, { n: 3, m: 4, stripe: { row: true, c: C.gold } }); }); }
  K.grime = null;
}

/** the height behind the palace, with the temple of Athena */
export function buildHeight(K, region) {
  const R = K.rng; K.region = region(0, -190); K.grime = 0;
  for (const [z, y, h, w] of [[-172, 4, 8, 78], [-180, 11, 6.5, 58]]) K.at(0, y - 1, z, 0, () => { K.masonry(w, 0, h + 1, 2.4, WALL, { bulge: 0.3 }); K.slab(-w / 2, w / 2, -30, 0, h + 1, [], C.stone2); for (const s of [-1, 1]) K.at(s * w / 2, 0, -15, s * Math.PI / 2, () => K.masonry(30, 0, h + 1, 2.8, WALL, { bulge: 0.3 })); });
  for (let i = 0; i < 26; i++) { const s = i % 2 ? 1 : -1, tier = i % 4 < 2, x = s * (tier ? R.range(20, 36) : R.range(15, 27)), z = tier ? R.range(-178, -174.5) : R.range(-192, -184), y = tier ? 12 : 17.5, w = R.range(4, 7), h = R.range(3, 6); K.box(x, y + h / 2, z, w, h, 4.5, R.pick(C.plaster)); K.box(x, y + h + 0.1, z, w + 0.2, 0.3, 4.7, C.roof); K.at(x, y, z + 2.25, 0, () => { for (let k = -1; k < 2; k++) if (R() < 0.6) K.window({ x0: k * w * 0.28 - 0.35, x1: k * w * 0.28 + 0.35, y0: h - 1.6, y1: h - 0.6 }, 0, { flat: true, lit: R() < 0.55, bars: 0 }); }); }
  K.grime = null; K.at(0, 17.4, -190, 0, () => {
    const w = 17, H = 7.2; for (let i = 0; i < 4; i++) K.box(0, 0.25 + i * 0.45, 0, w + 5 - i, 0.5, 19 - i, C.stone3); K.at(0, 1.8, 0, 0, () => {
      K.box(0, H / 2, -3, w - 3, H, 11, 0xd9b98c); K.lit(() => K.quad([-1.7, 0, 2.55], [1.7, 0, 2.55], [1.7, 5, 2.55], [-1.7, 5, 2.55], K.lampColor(0.8))); K.at(0, 2.5, 2.6, 0, () => K.halo(0, 0, 0, 7, 6, 2.4));
      for (let i = 0; i < 6; i++) K.at(-7.5 + i * 3, 0, 6.2, 0, () => column(K, H, 0.6)); K.box(0, H + 0.45, -0.5, w + 1, 0.9, 15.4, C.cream); frieze(K, -w / 2 - 0.4, w / 2 + 0.4, H + 0.45, 7.25, 0.62);
      const a = w / 2 + 0.9, r = 3.4, y = H + 0.9, zf = 7.6, zr = -8.4; K.tris([-a, y, zf - 0.5, a, y, zf - 0.5, 0, y + r, zf - 0.5], C.red); for (const s of [-1, 1]) { const q = s > 0 ? [[a, y, zf], [a, y, zr], [0, y + r, zr], [0, y + r, zf]] : [[-a, y, zr], [-a, y, zf], [0, y + r, zf], [0, y + r, zr]]; K.quad(...q, C.clay); K.pole(s * a, y + 0.05, zf, 0, y + r + 0.1, zf, 0.28, 0.28, C.cream, { sides: 4 }); }
      K.geo(new THREE.CylinderGeometry(1.05, 1.1, 0.2, 18).rotateX(Math.PI / 2).translate(0, y + 1.25, zf - 0.4), C.gold); K.at(0, y + r, zf - 0.2, 0, () => horns(K, 1.6)); }); for (const s of [-1, 1]) K.at(s * 11, 0, 9, 0, () => brazierOn(K, 1.4, 2)); });
}

/** seen through the open gate: tents of the army and the ships drawn up behind them */
export function buildCamp(K, region) {
  const R = K.rng; for (let i = 0; i < 30; i++) {
    const row = i % 3, x = (i / 29 - 0.5) * 92 + R.range(-2, 2), z = 116 + row * 13 + R.range(-3, 3); if (Math.abs(x) < 7 && row < 2) continue; K.region = region(0, 200); const c = R.pick([0xd8d2c0, 0xc4c9cc, 0x8fa4b8, 0xe2d8c0]), w = R.range(4, 6.4), d = w * 1.25, h = R.range(2.6, 3.6);
    K.at(x, BASE - 0.1, z, R.range(-0.5, 0.5) + Math.PI, () => { K.deform = null; const a = w / 2, b = d / 2; for (const s of [-1, 1]) K.quad(...(s > 0 ? [[a, 0, b], [a, 0, -b], [0, h, -b], [0, h, b]] : [[-a, 0, -b], [-a, 0, b], [0, h, b], [0, h, -b]]), c, { vary: 0.06 }); for (const s of [-1, 1]) K.tris(s > 0 ? [-a, 0, b, a, 0, b, 0, h, b] : [a, 0, -b, -a, 0, -b, 0, h, -b], 0x2f5f86, { vary: 0.05 });
      if (R() < 0.5) K.lit(() => K.tris([-a * 0.3, 0, b + 0.03, a * 0.3, 0, b + 0.03, 0, h * 0.62, b + 0.03], K.lampColor(0.7))); K.pole(0, h - 0.1, b, 0, h + 1.2, b, 0.06, 0.03, C.wood3, { sides: 4 }); }); }
  for (let i = 0; i < 13; i++) { const x = (i - 6) * 13 + R.range(-2, 2), z = 178 + R.range(-6, 6); K.at(x, BASE, z, R.range(-0.15, 0.15), () => { const k = [[-8, 2.4, 0.2], [-5, 1.1, 1.5], [0, 0.8, 2], [5, 1.1, 1.6], [8.5, 3.4, 0.2]]; for (let j = 0; j < 4; j++) for (const s of [-1, 1]) { const [z0, y0, w0] = k[j], [z1, y1, w1] = k[j + 1], q = [[s * w0, y0 + 1, z0], [s * w1, y1 + 1, z1], [0, 0, z1 * 0.8], [0, 0, z0 * 0.8]]; K.quad(...(s > 0 ? q.reverse() : q), 0x2a2430); K.quad(...(s > 0 ? q : [...q].reverse()), 0x2a2430); }
    K.pole(0, 0.5, 0, 0, 11, 0, 0.18, 0.1, C.wood); K.pole(-4, 9.6, 0, 4, 9.6, 0, 0.12, 0.12, C.wood3); K.tube([[-3.6, 9.4, 0.1, 0.15], [0, 9.3, 0.1, 0.32], [3.6, 9.4, 0.1, 0.15]], 6, 0xd8d2c0); }); }
}
