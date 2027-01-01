// Ways of escape for the townspeople: the cheapest way to any house door when every metre near danger costs extra.
// (nav.js finds the shortest way to one goal; frightened people want the safest way to any of about a hundred doors.)
import { insideCollider } from '../core/physics.js';
import { DOORS, FIRES } from './layout.js';

const X0 = -37, Z0 = -94, NX = 74, NZ = 160, N = NX * NZ, CLEAR = 0.45;   // cells of 1 m; nobody flees through the Scaean Gate
const DX = [1, -1, 0, 0, 1, 1, -1, -1], DZ = [0, 0, 1, -1, 1, -1, 1, -1];

/** Fires in the streets (not all of them are colliders): nobody walks into one, or uses a door behind one. */
export const STREET_FIRES = FIRES.filter(f => !f.roof).map(f => ({ x: f.x, z: f.z, r: 0.75 + f.size * 0.6 }));
const inFire = (x, z, m = 0) => STREET_FIRES.some(f => Math.hypot(x - f.x, z - f.z) < f.r + m);

export function createEscape(world) {
  const open = new Uint8Array(N), wall = new Uint8Array(N), doorAt = new Int16Array(N).fill(-1);
  const cost = new Float32Array(N), prev = new Int32Array(N), dang = new Float32Array(N), stamp = new Int32Array(N), done = new Int32Array(N); let run = 0;
  const VZ = -150, VN = 222, tall = new Uint8Array(NX * VN);          // what one cannot see over, for quick lines of sight
  for (let c = 0; c < tall.length; c++) { const x = X0 + c % NX + .5, z = VZ + Math.floor(c / NX) + .5; for (const k of world.colliders) if (k.type === 'box' && k.hx > 1.5 && k.top > world.heightAt(x, z) + 2.6 && Math.abs(x - k.x) < k.hx && Math.abs(z - k.z) < k.hz) { tall[c] = 1; break; } }
  const busy = new Uint8Array(N);                                       // how many soldiers are on the move near a cell
  const heap = new Int32Array(N * 8), key = new Float32Array(N * 8); let hn = 0;
  const cx = c => X0 + c % NX + .5, cz = c => Z0 + Math.floor(c / NX) + .5;
  const cell = (x, z) => { const i = Math.floor(x - X0), j = Math.floor(z - Z0); return i < 0 || j < 0 || i >= NX || j >= NZ ? -1 : j * NX + i; };
  for (let c = 0; c < N; c++) { const x = cx(c), z = cz(c); open[c] = z < 65 && !inFire(x, z) && world.isWalkable(x, z) && !insideCollider(world.colliders, x, world.heightAt(x, z) + .5, z, CLEAR) ? 1 : 0; }
  { // corners cut off by a fire do not count as open
    const seen = new Uint8Array(N), stack = [cell(0.5, 20.5)]; seen[stack[0]] = 1;
    while (stack.length) { const c = stack.pop(); for (const m of [c + 1, c - 1, c + NX, c - NX]) if (m >= 0 && m < N && open[m] && !seen[m]) { seen[m] = 1; stack.push(m); } }
    for (let c = 0; c < N; c++) open[c] &= seen[c];
  }
  for (let j = 1; j < NZ - 1; j++) for (let i = 1; i < NX - 1; i++) { const c = j * NX + i; for (let k = 0; k < 8; k++) if (!open[c + DX[k] + DZ[k] * NX]) wall[c] = 1; }
  const doors = DOORS.map((d, i) => { const nx = Math.sin(d.yaw), nz = Math.cos(d.yaw), o = { i, x: d.x, z: d.z, nx, nz, yaw: d.yaw, ox: d.x + nx * .95, oz: d.z + nz * .95, cell: -1 }; o.cell = inFire(o.ox, o.oz, .3) || insideCollider(world.colliders, o.ox, world.heightAt(o.ox, o.oz) + .5, o.oz, .3) ? -1 : nearest(o.ox, o.oz, 2); return o; });
  for (const d of doors) if (d.cell >= 0) doorAt[d.cell] = d.i;

  function nearest(x, z, reach) {
    const c0 = cell(x, z); if (c0 >= 0 && open[c0]) return c0;
    let best = -1, bd = 1e9;
    for (let j = -reach; j <= reach; j++) for (let i = -reach; i <= reach; i++) { const c = cell(x + i, z + j); if (c < 0 || !open[c]) continue; const d = (cx(c) - x) ** 2 + (cz(c) - z) ** 2; if (d < bd) { bd = d; best = c; } }
    return best;
  }
  function push(c, k) { let i = hn++; while (i) { const p = (i - 1) >> 1; if (key[p] <= k) break; key[i] = key[p]; heap[i] = heap[p]; i = p; } key[i] = k; heap[i] = c; }
  function pop() { const r = heap[0], k = key[--hn], c = heap[hn]; let i = 0; for (;;) { let q = i * 2 + 1; if (q >= hn) break; if (q + 1 < hn && key[q + 1] < key[q]) q++; if (key[q] >= k) break; key[i] = key[q]; heap[i] = heap[q]; i = q; } key[i] = k; heap[i] = c; return r; }
  function danger(x, z, threats, n) { let s = 0; for (let i = 0; i < n; i++) { const t = threats[i], dx = x - t.x, dz = z - t.z, d2 = dx * dx + dz * dz; if (d2 < t.r * t.r) { const u = 1 - Math.sqrt(d2) / t.r; s += t.w * u * u; } } return s; }
  function search(x, z, threats, n, maxCost, visit) {
    const c0 = nearest(x, z, 4); if (c0 < 0) return false;
    run++; hn = 0; cost[c0] = 0; prev[c0] = -1; stamp[c0] = run; push(c0, 0);
    while (hn) {
      const c = pop(); if (done[c] === run) continue; done[c] = run;
      if (cost[c] > maxCost || visit(c, cost[c])) break;
      const i0 = c % NX, j0 = (c - i0) / NX;
      for (let k = 0; k < 8; k++) {
        const i = i0 + DX[k], j = j0 + DZ[k]; if (i < 0 || j < 0 || i >= NX || j >= NZ) continue;
        const m = j * NX + i; if (!open[m] || done[m] === run || (k > 3 && !(open[j0 * NX + i] && open[j * NX + i0]))) continue;
        if (stamp[m] !== run) { stamp[m] = run; cost[m] = 1e9; dang[m] = 1 + wall[m] * .35 + busy[m] * .9 + danger(cx(m), cz(m), threats, n); }
        const d = cost[c] + (k > 3 ? 1.414 : 1) * dang[m]; if (d < cost[m]) { cost[m] = d; prev[m] = c; push(m, d); }
      }
    }
    return true;
  }
  /** Write the way to cell c into path (a flat array x, z, x, z ...). */
  function trace(c, path) { path.length = 0; for (let q = c; q >= 0; q = prev[q]) path.push(cz(q), cx(q)); path.reverse(); return path; }

  return {
    doors, cell, nearest, cx, cz, isOpen: (x, z) => { const c = cell(x, z); return c >= 0 && open[c] === 1; },
    /** Best door by cost + penalty(door); fills path and returns the door, or null. */
    toDoor(x, z, threats, n, penalty, path) {
      let best = -1, bc = 1e9;
      search(x, z, threats, n, 1e8, (c, k) => { if (k >= bc) return true; if (doorAt[c] >= 0) { const v = k + penalty(doors[doorAt[c]]); if (v < bc) { bc = v; best = c; } } return false; });
      if (best < 0) return null; trace(best, path); const d = doors[doorAt[best]]; path.push(d.ox, d.oz); return d;
    },
    /** The spot within `reach` that is farthest from (hx, hz), without going past the danger. */
    away(x, z, threats, n, hx, hz, reach, path) {
      let best = -1, bs = -1e9;
      search(x, z, threats, n, reach * 3, (c, k) => { const s = Math.min(16, Math.hypot(cx(c) - hx, cz(c) - hz)) - k * .3 + wall[c] * 1.2; if (s > bs) { bs = s; best = c; } return false; });
      if (best < 0) { path.length = 0; return false; } trace(best, path); return true;
    },
    /** Way to one point; false when there is none. */
    toPoint(x, z, threats, n, tx, tz, path) { const goal = nearest(tx, tz, 2); if (goal < 0) return false; let ok = false; search(x, z, threats, n, 1e8, c => ok = c === goal); if (!ok) { path.length = 0; return false; } trace(goal, path); return true; },
    /** No house between the two points? */
    los(ax, az, bx, bz) { const l = Math.hypot(bx - ax, bz - az), n = Math.ceil(l / .6); for (let s = 1; s < n; s++) { const i = Math.floor(ax + (bx - ax) * s / n - X0), j = Math.floor(az + (bz - az) * s / n - VZ); if (i < 0 || i >= NX || j < 0 || j >= VN) continue; if (tall[j * NX + i]) return false; } return true; },
    setBusy(movers, n) { busy.fill(0); for (let q = 0; q < n; q++) { const c = cell(movers[q * 2], movers[q * 2 + 1]); if (c < 0) continue; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const m = c + a + b * NX; if (m >= 0 && m < N && busy[m] < 9) busy[m]++; } } },
    /** Free straight line, wide enough for a person? */
    clear(ax, az, bx, bz) { const l = Math.hypot(bx - ax, bz - az), n = Math.ceil(l / .5); for (let s = 1; s <= n; s++) { const c = cell(ax + (bx - ax) * s / n, az + (bz - az) * s / n); if (c < 0 || !open[c]) return false; } return true; },
  };
}
