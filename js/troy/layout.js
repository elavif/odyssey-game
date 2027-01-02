// The plan of Troy. Everything else (buildings, ground, AI, story) is built on this file.
// Walkable ground is a union of rectangles; what lies between them is solid blocks of buildings or city wall.
import { smooth } from '../core/physics.js';

export const BASE = 1;            // ground level of the lower town (kept above 0: the shared code treats y=0 as water)
export const COURT_Y = 4;         // level of the court of Deiphobus
const R = (name, x0, x1, z0, z1) => ({ name, x0, x1, z0, z1 });
export const STREETS = [
  R('agora', -22, 22, -20, 24),            // open square; the horse stands here
  R('gateStreet', -6, 6, 24, 56), R('gateCourt', -14, 14, 52, 66),
  R('gateway', -4, 4, 66, 72),             // under the Scaean Gate, closed by GATE until it is opened
  R('outside', -26, 26, 72, 120),           // where the Greek army waits
  R('mainStreet', -6, 6, -60, -20),
  R('westLane', -36, -22, 0, 6), R('westAlley', -36, -30, -84, 6),
  R('eastLane', 22, 36, -10, -4), R('eastAlley', 30, 36, -84, -4),
  R('crossStreet', -36, 36, -43, -37), R('bakersCut', -30, -6, -31, -27), R('smithsCut', 6, 30, -55, -51),
  R('market', -18, 18, -92, -60), R('marketWest', -36, -18, -84, -78), R('marketEast', 18, 36, -84, -78),
  // Back alleys: dark ways round the main street to the gate, for the part where Odysseus has to sneak.
  R('pottersLane', -36, -31, 6, 62), R('pottersEnd', -31, -14, 57, 62), R('pottersCut', -31, -6, 34, 38),
  R('dyersLane', 22, 31, 12, 16), R('dyersAlley', 26, 31, 16, 60), R('dyersEnd', 14, 26, 55, 60), R('dyersCut', 6, 26, 43, 47),
  R('ramp', -7, 7, -112, -92), R('court', -20, 20, -146, -112),
];
export const BOUNDS = { x0: -56, x1: 56, z0: -166, z1: 72 };
export const GATE = { x: 0, z: 69, hx: 4, hz: 0.6, winch: { x: 6.5, z: 63 } };
export const HORSE = {
  x: 0, z: 4, yaw: Math.PI,       // faces north (-z), toward the palace
  floorY: BASE + 6.2,             // floor inside the belly
  crawl: { z0: -1.2, z1: 8.4 },   // the men lie between these z; the hatch is at the tail end
  hatch: { x: 0, z: 9.2 },        // rope from here down to the ground
  legs: [[-1.7, 0], [1.7, 0], [-1.7, 8], [1.7, 8]],   // x, z of the four legs
};
export const PLACES = {
  heroLanding: { x: 0, z: 9.2, yaw: 0 },
  agora: { x: 0, z: 2 }, gate: { x: 0, z: 60 }, main: { x: 0, z: -40 }, market: { x: 0, z: -68 }, court: { x: 0, z: -130 },
  guardFire: { x: -11, z: 12 },   // the sleeping guards' fire in the agora
};
/** Fires: size in metres; stage 0 burns from the start, 1 after the gate opens, 2 after the market. roof: on top of a block. */
export const FIRES = [
  { x: -11, z: 12, size: 1.2, stage: 0 }, 
  { x: -17, z: -91, size: 1, stage: 0 }, { x: 17, z: -91, size: 1, stage: 0 }, { x: -9, z: -144, size: 1, stage: 0 }, { x: 9, z: -144, size: 1, stage: 0 },
  { x: -26, z: 20, size: 5, stage: 1, roof: true }, { x: 14, z: -31, size: 5, stage: 1, roof: true }, { x: 13, z: 36, size: 5, stage: 1, roof: true },
  { x: -14, z: -50, size: 6, stage: 2, roof: true }, { x: 27, z: -66, size: 6, stage: 2, roof: true }, { x: -27, z: -100, size: 6, stage: 2, roof: true },
  { x: -5, z: -28, size: 1.6, stage: 1 }, { x: 5.2, z: -47.8, size: 1.6, stage: 1 }, { x: -20, z: -18, size: 2, stage: 1 },
];
/** Things to hide behind or push past in the streets (carts, stalls, altars). The city agent draws them. */
export const COVER = [
  { kind: 'cart', x: -6.6, z: 60.4, hx: 1.7, hz: 1, h: 1.5, rot: 0.3 }, { kind: 'cart', x: 11, z: 60.6, hx: 1.7, hz: 1, h: 1.5, rot: -0.25 }, { kind: 'cart', x: -4.6, z: 33, hx: 1.6, hz: 1, h: 1.5, rot: 0.2 }, { kind: 'stall', x: -9, z: 56.2, hx: 2, hz: 1, h: 2.4 }, { kind: 'cart', x: 11, z: 18.5, hx: 1.9, hz: 1, h: 1.5, rot: -0.4 },
  { kind: 'cart', x: -33.8, z: 24, hx: 1, hz: 1.6, h: 1.5, rot: 0.1 }, { kind: 'stall', x: 29.6, z: 33, hx: 1.1, hz: 2, h: 2.4 },
  { kind: 'cart', x: -31.4, z: -8, hx: 1, hz: 1.6, h: 1.5, rot: 0.15 }, { kind: 'cart', x: -31.4, z: -48, hx: 1, hz: 1.6, h: 1.5, rot: -0.1 }, { kind: 'cart', x: 31.4, z: -20, hx: 1, hz: 1.6, h: 1.5, rot: 0.1 }, { kind: 'stall', x: 31.1, z: -34, hx: 1, hz: 2, h: 2.4 }, { kind: 'cart', x: 31.4, z: -64, hx: 1, hz: 1.6, h: 1.5, rot: -0.15 }, { kind: 'cart', x: -24, z: -79.2, hx: 1.6, hz: 1, h: 1.5, rot: 0.1 },
  { kind: 'altar', x: 14, z: -8, hx: 1.6, hz: 1.2, h: 1.3 }, { kind: 'cart', x: -16, z: -9, hx: 1.9, hz: 1, h: 1.5, rot: 0.5 }, { kind: 'well', x: 15, z: 16, r: 1.3, h: 1.1 },
  { kind: 'cart', x: 3.6, z: 38, hx: 1.8, hz: 1, h: 1.5, rot: 1.2 }, { kind: 'barricade', x: -3.4, z: -30, hx: 2.4, hz: 0.7, h: 1.4, rot: 0.1 }, { kind: 'barricade', x: 3.2, z: -46, hx: 2.6, hz: 0.7, h: 1.4, rot: -0.12 },
  { kind: 'stall', x: -11, z: -70, hx: 2.2, hz: 1.2, h: 2.6 }, { kind: 'stall', x: 11, z: -72, hx: 2.2, hz: 1.2, h: 2.6 }, { kind: 'stall', x: -10, z: -86, hx: 2.2, hz: 1.2, h: 2.6 }, { kind: 'well', x: 0, z: -77, r: 1.5, h: 1.1 },
  { kind: 'altar', x: 0, z: -124, hx: 1.6, hz: 1.2, h: 1.3 }, { kind: 'column', x: -13, z: -121, r: 0.6, h: 6 }, { kind: 'column', x: 13, z: -121, r: 0.6, h: 6 }, { kind: 'column', x: -13, z: -135, r: 0.6, h: 6 }, { kind: 'column', x: 13, z: -135, r: 0.6, h: 6 },
];

/** Lamps on posts, and two braziers by the gate. Odysseus can put them out; a guard who notices comes to light them again. */
export const LAMPS = [
  [-33, -21], [-4.8, -35], [4.8, -57], [33, -47], [-17, -64], [5.5, -78], [16.6, -81], [-28, -40], [26, -40],
  [-20.5, 3], [20.5, -7], [4.9, 28], [-33.5, 46], [28.5, 45], [-5.6, 65.2, 1], [13, 64, 1],
].map(([x, z, big]) => ({ x, z, big: !!big, lit: true }));

/** Trojans on the night watch, before the gate opens. asleep: sits and sleeps. back: where he looks once the watch has been warned. */
/** `talk` [x, z, yaw]: where the two men at the gate stand until Odysseus has overheard them. */
export const SENTRIES = [
  { role: 'spearman', x: -12.5, z: 14.6, yaw: 2.6, asleep: true }, { role: 'swordsman', x: -9.2, z: 14.4, yaw: -2.6, asleep: true }, { role: 'spearman', x: -13.6, z: 10.6, yaw: 1, asleep: true },
  { role: 'spearman', x: 3.4, z: 26, yaw: Math.PI },                                                                  // watches the square from the mouth of the gate street
  { role: 'spearman', x: -34.6, z: -24, yaw: 0.35, back: 2.8 }, { role: 'swordsman', x: -31.4, z: -20.5, yaw: -0.5, back: -2.7 },   // two men under a lamp in the western alley
  { role: 'spearman', x: -2.6, z: -38, yaw: 0, back: Math.PI },                                                       // behind the barricades of the main street
  { role: 'archer', x: 34.4, z: -50, yaw: -0.2, back: Math.PI },                                                      // at the end of the long eastern alley
  { role: 'swordsman', x: -3, z: -81, yaw: Math.PI / 2 }, { role: 'spearman', x: 4.2, z: -83, yaw: -0.9 },            // drinking with the captain by the well
  { role: 'swordsman', x: 3.4, z: 60, yaw: 0.25, talk: [3.4, 60, -1.3] }, { role: 'spearman', x: -7.4, z: 63.6, yaw: Math.PI / 2, talk: [0.6, 60.8, 1.85] },          // one beside the winch, one at the fire across the court, who looks that way
  { role: 'archer', x: 9.5, z: 57, yaw: -2.2, asleep: true },
];
/** Men who walk these points in a loop (or back and forth) with a torch, stopping `wait` seconds at each. */
export const PATROLS = [
  { role: 'captain', loop: true, wait: 7, keeper: true, points: [[0.6, -80.2], [-14, -79], [-14.5, -67], [-5, -65], [8, -66.5], [14, -76]] },   // the captain, with the handle on his belt
  { role: 'spearman', loop: false, wait: 2, points: [[1, -62.5], [15, -63], [15.5, -88], [-4, -89]] },
  { role: 'spearman', loop: true, wait: 2.5, points: [[-17, -13], [17, -12], [18, 8], [7, 20], [-6, 20], [-18, 6]] },
  { role: 'swordsman', loop: false, wait: 3, points: [[0, -24], [1.5, -56]] },
  { role: 'swordsman', loop: false, wait: 3, points: [[34.3, -11], [34.3, -42]] },
  { role: 'swordsman', loop: false, wait: 3, points: [[-2, 30], [-2, 52]] },
  { role: 'spearman', loop: false, wait: 3.5, points: [[27.3, 20], [27.3, 57], [17, 57.5]] },
  { role: 'swordsman', loop: false, wait: 3, points: [[-34.7, 30], [-34.7, 59], [-18, 60.6]] },
];
/** They go out when the captain misses the handle. */
export const SEARCHERS = [
  { role: 'spearman', loop: false, wait: 2, points: [[-34.4, -74], [-34.4, -41.3], [0, -41.5]] },
  { role: 'swordsman', loop: false, wait: 2, points: [[34.4, -74], [34.4, -41.3], [3, -41.5]] },
];
/** How well a man standing here can be seen, 0 (deep shadow) .. 1 (firelight). Alleys are dark; open squares have moonlight. */
export function lightAt(x, z) {
  let l = 0.12; for (const r of STREETS) if (x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1 && r.x1 - r.x0 > 9 && r.z1 - r.z0 > 9) { l = 0.4; break; }
  if (Math.abs(x) < 3.2 && z > -3 && z < 10.5) l = 0.12;         // under the horse
  for (const f of FIRES) if (!f.stage) { const d = Math.hypot(x - f.x, z - f.z); if (d < 9) l = Math.max(l, 1 - Math.max(0, d - 3) / 6 * 0.6); }
  for (const f of LAMPS) if (f.lit) { const d = Math.hypot(x - f.x, z - f.z), R = f.big ? 9 : 7; if (d < R) l = Math.max(l, (f.big ? 1 : 0.9) - Math.max(0, d - 2) / (R - 2) * 0.6); }
  return l;
}

export function heightAt(x, z) { return BASE + (COURT_Y - BASE) * smooth((-93 - z) / 18); }
export const inStreets = (x, z) => { for (const r of STREETS) if (x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1) return true; return false; };

/** Solid boxes that fill everything that is not a street: {x,z,hx,hz,top,kind:'house'|'wall'|'palace'} */
export const BLOCKS = (() => {
  const xs = [...new Set([BOUNDS.x0, BOUNDS.x1, ...STREETS.flatMap(r => [r.x0, r.x1])])].sort((a, b) => a - b);
  const zs = [...new Set([BOUNDS.z0, BOUNDS.z1, 66, ...STREETS.flatMap(r => [r.z0, r.z1])])].filter(z => z <= BOUNDS.z1).sort((a, b) => a - b);
  const nx = xs.length - 1, nz = zs.length - 1, used = Array.from({ length: nz }, () => Array(nx).fill(false)), out = [];
  const zoneOf = j => zs[j] >= 66 ? 'wall' : zs[j + 1] <= -146 ? 'palace' : 'house';
  const solid = (i, j) => !used[j][i] && !inStreets((xs[i] + xs[i + 1]) / 2, (zs[j] + zs[j + 1]) / 2);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    if (!solid(i, j)) continue;
    const kind = zoneOf(j); let j2 = j; while (j2 + 1 < nz && solid(i, j2 + 1) && zoneOf(j2 + 1) === kind) j2++;
    let i2 = i; grow: while (i2 + 1 < nx) { for (let q = j; q <= j2; q++) if (!solid(i2 + 1, q)) break grow; i2++; }
    for (let q = j; q <= j2; q++) for (let p = i; p <= i2; p++) used[q][p] = true;
    const x0 = xs[i], x1 = xs[i2 + 1], z0 = zs[j], z1 = zs[j2 + 1], n = out.length;
    out.push({ x: (x0 + x1) / 2, z: (z0 + z1) / 2, hx: (x1 - x0) / 2, hz: (z1 - z0) / 2, kind,
      top: kind === 'wall' ? BASE + 11 : kind === 'palace' ? COURT_Y + 11 : heightAt(0, (z0 + z1) / 2) + 5.5 + (n * 37 % 5) * 0.6 });
  }
  return out;
})();

/** House doors on the street sides: villagers run into them. yaw points out into the street; (x, z) lies on the wall. */
export const DOORS = (() => {
  const out = [];
  for (const b of BLOCKS) {
    if (b.kind !== 'house') continue;
    for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const len = nx ? b.hz : b.hx, n = Math.floor(len * 2 / 9);
      for (let i = 0; i < n; i++) {
        const u = -len + (i + 0.5) * len * 2 / n, x = b.x + (nx ? nx * b.hx : u), z = b.z + (nz ? nz * b.hz : u);
        if ([-1.4, 0, 1.4].every(s => inStreets(x + nx * 0.8 + nz * s, z + nz * 0.8 + nx * s)) && !(z < -92)) out.push({ x, z, yaw: Math.atan2(nx, nz) });
      }
    }
  }
  return out;
})();

/** {heightAt, isWalkable, colliders, openGate(), gateOpen}. Same shape as the Telepylos world. */
export function createTroyWorld() {
  const colliders = BLOCKS.map(b => ({ type: 'box', x: b.x, z: b.z, hx: b.hx, hz: b.hz, rot: 0, top: b.top }));
  for (const c of COVER) {
    const top = heightAt(c.x, c.z) + c.h;
    colliders.push(c.r ? { type: 'circle', x: c.x, z: c.z, r: c.r, top } : { type: 'box', x: c.x, z: c.z, hx: c.hx, hz: c.hz, rot: c.rot || 0, top });
  }
  for (const [x, z] of HORSE.legs) colliders.push({ type: 'circle', x, z, r: 0.55, top: BASE + 5.5 });
  const gate = { type: 'box', x: GATE.x, z: GATE.z, hx: GATE.hx, hz: GATE.hz, rot: 0, top: BASE + 7 };
  colliders.push(gate, { type: 'circle', x: GATE.winch.x, z: GATE.winch.z, r: 0.9, top: BASE + 2 }, { type: 'circle', x: PLACES.guardFire.x, z: PLACES.guardFire.z, r: 0.8, top: BASE + 0.8 });
  for (const f of LAMPS) colliders.push({ type: 'circle', x: f.x, z: f.z, r: f.big ? 0.45 : 0.16, top: heightAt(f.x, f.z) + 1.95, thin: true });   // nobody hides behind a lamp post
  const world = {
    heightAt, isWalkable: inStreets, colliders, gateOpen: false, setTime() {},
    openGate() { world.gateOpen = true; gate.top = -99; },
    closeGate() { world.gateOpen = false; gate.top = BASE + 7; },
  };
  return world;
}
