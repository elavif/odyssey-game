// Path finding through the streets of Troy, shared by soldiers and villagers. One grid per world (createTroyNav returns the
// same object for the same world). For every goal area that is asked for, a distance field over the whole city is computed
// once (about a third of a millisecond) and kept, so any number of people can walk to any number of goals.
// The opening of the gate is noticed by itself; refresh() is only needed after other changes to world.colliders.
import { insideCollider } from '../core/physics.js';
import { STREETS } from './layout.js';

const X0 = -38, Z0 = -150, NX = 76, NZ = 272, N = NX * NZ;      // cells of 1 m
const CLEAR = 0.45, GOAL = 3, FAR = 65535, UNIT = 10;            // goals are rounded to squares of GOAL metres; costs in tenths
const DX = [1, -1, 0, 0, 1, 1, -1, -1], DZ = [0, 0, 1, -1, 1, -1, 1, -1];
const cache = new WeakMap();

export function createTroyNav(world) {
  let nav = cache.get(world);
  if (!nav) cache.set(world, nav = build(world));
  return nav;
}

function build(world) {
  const open = new Uint8Array(N), extra = new Uint8Array(N), queued = new Uint8Array(N), queue = new Int32Array(N + 1);
  const fields = new Map(), way = { x: 0, z: 0 };
  let gate = world.gateOpen, count = world.colliders.length;
  const ix = x => Math.floor(x) - X0, iz = z => Math.floor(z) - Z0;
  const isOpen = (x, z) => { const i = ix(x), j = iz(z); return i >= 0 && j >= 0 && i < NX && j < NZ && open[j * NX + i] === 1; };
  const cx = c => X0 + c % NX + 0.5, cz = c => Z0 + Math.floor(c / NX) + 0.5;

  function refresh() {
    gate = world.gateOpen; count = world.colliders.length; fields.clear();
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
      const x = X0 + i + 0.5, z = Z0 + j + 0.5;
      open[j * NX + i] = world.isWalkable(x, z) && !insideCollider(world.colliders, x, world.heightAt(x, z) + 0.5, z, CLEAR) ? 1 : 0;
    }
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {   // the middle of the street is preferred to the walls
      let n = 0; for (let k = 0; k < 8; k++) { const a = i + DX[k], b = j + DZ[k]; if (a < 0 || b < 0 || a >= NX || b >= NZ || !open[b * NX + a]) n++; }
      extra[j * NX + i] = n ? 5 : 0;
    }
  }
  const check = () => { if (gate !== world.gateOpen || count !== world.colliders.length) refresh(); };

  function nearest(x, z, reach, field) {
    const ci = ix(x), cj = iz(z); let best = -1, bd = Infinity;
    if (ci >= 0 && cj >= 0 && ci < NX && cj < NZ) { const c = cj * NX + ci; if (open[c] && (!field || field[c] < FAR)) return c; }
    for (let j = Math.max(0, cj - reach); j <= Math.min(NZ - 1, cj + reach); j++) for (let i = Math.max(0, ci - reach); i <= Math.min(NX - 1, ci + reach); i++) {
      const c = j * NX + i; if (!open[c] || (field && field[c] === FAR)) continue;
      const dx = X0 + i + 0.5 - x, dz = Z0 + j + 0.5 - z, d = dx * dx + dz * dz; if (d < bd) { bd = d; best = c; }
    }
    return best;
  }
  function fieldFor(x, z) {
    let goal = nearest((Math.floor(x / GOAL) + 0.5) * GOAL, (Math.floor(z / GOAL) + 0.5) * GOAL, 1, null);
    const own = nearest(x, z, 4, null);
    if (own < 0) return null;
    if (goal < 0 || !clear(cx(goal), cz(goal), cx(own), cz(own))) goal = own;   // the rounded point lies behind a corner
    let f = fields.get(goal); if (f) return f;
    f = new Uint16Array(N).fill(FAR); f[goal] = 0;
    let head = 0, tail = 0, n = 1; queue[tail++] = goal; queued[goal] = 1;
    while (n) {
      const c = queue[head]; head = head === N ? 0 : head + 1; n--; queued[c] = 0;
      const i0 = c % NX, j0 = (c - i0) / NX;
      for (let k = 0; k < 8; k++) {
        const i = i0 + DX[k], j = j0 + DZ[k]; if (i < 0 || j < 0 || i >= NX || j >= NZ) continue;
        const m = j * NX + i; if (!open[m] || (k > 3 && !(open[j0 * NX + i] && open[j * NX + i0]))) continue;
        const d = f[c] + (k > 3 ? 14 : UNIT) + extra[m];
        if (d < f[m]) { f[m] = d; if (!queued[m]) { queued[m] = 1; queue[tail] = m; tail = tail === N ? 0 : tail + 1; n++; } }
      }
    }
    fields.set(goal, f); return f;
  }

  /** Can a man walk straight from a to b? */
  function clear(ax, az, bx, bz) {
    const dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz), n = Math.ceil(l / 0.6); if (l < 0.05) return true;
    const sx = -dz / l * 0.3, sz = dx / l * 0.3;
    for (let s = 1; s < n; s++) { const x = ax + dx * s / n, z = az + dz * s / n; if (!isOpen(x + sx, z + sz) || !isOpen(x - sx, z - sz)) return false; }
    return true;
  }
  /** Next point to walk to on the way; writes out.x, out.z. False when there is no way. */
  function next(x, z, tx, tz, out) {
    check();
    if (clear(x, z, tx, tz)) { out.x = tx; out.z = tz; return true; }
    const f = fieldFor(tx, tz); if (!f) return false;
    let c = nearest(x, z, 2, f); if (c < 0) return false;
    out.x = cx(c); out.z = cz(c);
    for (let s = 0; s < 9; s++) {
      const i0 = c % NX, j0 = (c - i0) / NX; let b = c, bd = f[c];
      for (let k = 0; k < 8; k++) {
        const i = i0 + DX[k], j = j0 + DZ[k]; if (i < 0 || j < 0 || i >= NX || j >= NZ) continue;
        const m = j * NX + i; if (!open[m] || f[m] >= bd || (k > 3 && !(open[j0 * NX + i] && open[j * NX + i0]))) continue;
        bd = f[m]; b = m;
      }
      if (b === c) break; c = b;
      if (s > 0 && !clear(x, z, cx(c), cz(c))) break;
      out.x = cx(c); out.z = cz(c);
    }
    return true;
  }
  /** Length of the way in metres (Infinity when there is none). */
  function distance(x, z, tx, tz) {
    check();
    if (clear(x, z, tx, tz)) return Math.hypot(tx - x, tz - z);
    const f = fieldFor(tx, tz); if (!f) return Infinity;
    const c = nearest(x, z, 2, f); return c < 0 ? Infinity : f[c] / UNIT + 0.5;
  }

  refresh();
  return {
    /** Writes the unit direction to walk in into out.x and out.z (0, 0 when there is no way or the goal is reached). Returns true when there is a way. */
    direction(x, z, tx, tz, out) {
      const ok = next(x, z, tx, tz, way), dx = ok ? way.x - x : 0, dz = ok ? way.z - z : 0, l = Math.hypot(dx, dz);
      out.x = l > 0.05 ? dx / l : 0; out.z = l > 0.05 ? dz / l : 0; return ok;
    },
    next, distance, clear, refresh,
    /** Is there room for a man at this point? */
    isOpen: (x, z) => { check(); return isOpen(x, z); },
    /** Random free point in {x0, x1, z0, z1} (a STREETS entry or its name); returns out, or null when nothing is free. */
    randomPoint(rect, out) {
      check(); const r = typeof rect === 'string' ? STREETS.find(s => s.name === rect) : rect;
      for (let i = 0; i < 40; i++) {
        const x = r.x0 + Math.random() * (r.x1 - r.x0), z = r.z0 + Math.random() * (r.z1 - r.z0);
        if (isOpen(x, z)) { out.x = x; out.z = z; return out; }
      }
      return null;
    },
    get fieldCount() { return fields.size; },
  };
}
