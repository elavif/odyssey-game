// Shared navigation for giants: a coarse grid with a distance field around the hero, so that a chase finds its
// way round houses and ships. One grid per world, built the first time it is needed.
import { insideCollider } from '../core/physics.js';

const X0 = -110, Z0 = -114, CELL = 2, NX = 110, NZ = 110, N = NX * NZ, CLEAR = 1.6;
const DX = [1, -1, 0, 0, 1, 1, -1, -1], DZ = [0, 0, 1, -1, 1, -1, 1, -1];
const cache = new WeakMap();

export function getNav(world) {
  let nav = cache.get(world);
  if (!nav || nav.colliderCount !== world.colliders.length) cache.set(world, nav = buildNav(world));
  return nav;
}

/** Is a giant's body free to stand here? */
export function isOpen(world, x, z, clear) {
  return world.isWalkable(x, z) && !insideCollider(world.colliders, x, world.heightAt(x, z) + 0.5, z, clear);
}

function buildNav(world) {
  const open = new Uint8Array(N), dist = new Float32Array(N).fill(Infinity);
  const queue = new Int32Array(N + 1), queued = new Uint8Array(N);
  let goal = -1, goalX = 0, goalZ = 0;
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) open[j * NX + i] = isOpen(world, X0 + (i + 0.5) * CELL, Z0 + (j + 0.5) * CELL, CLEAR) ? 1 : 0;
  const ix = x => Math.floor((x - X0) / CELL), iz = z => Math.floor((z - Z0) / CELL);
  const inside = (i, j) => i >= 0 && j >= 0 && i < NX && j < NZ;

  function nearestOpen(x, z, reach, needPath) {
    const ci = ix(x), cj = iz(z);
    let best = -1, bd = Infinity;
    for (let j = cj - reach; j <= cj + reach; j++) for (let i = ci - reach; i <= ci + reach; i++) {
      if (!inside(i, j)) continue;
      const c = j * NX + i;
      if (!open[c] || (needPath && dist[c] === Infinity)) continue;
      const d = Math.hypot(X0 + (i + 0.5) * CELL - x, Z0 + (j + 0.5) * CELL - z);
      if (d < bd) { bd = d; best = c; }
    }
    return best;
  }

  return {
    colliderCount: world.colliders.length,
    /** Refresh the field when the hero has moved to another cell. */
    setGoal(x, z) {
      const cell = nearestOpen(x, z, 4, false);
      goalX = x; goalZ = z;
      if (cell < 0 || cell === goal) return;
      goal = cell; dist.fill(Infinity); dist[cell] = 0;
      let head = 0, tail = 0, count = 1; queue[tail++] = cell; queued[cell] = 1;
      while (count) {
        const c = queue[head]; head = head === N ? 0 : head + 1; count--; queued[c] = 0;
        const ci = c % NX, cj = (c - ci) / NX;
        for (let k = 0; k < 8; k++) {
          const i = ci + DX[k], j = cj + DZ[k];
          if (!inside(i, j)) continue;
          const n = j * NX + i;
          if (!open[n] || (k > 3 && !(open[cj * NX + i] && open[j * NX + ci]))) continue;
          const d = dist[c] + (k > 3 ? 1.4142 : 1);
          if (d < dist[n] - 1e-4) { dist[n] = d; if (!queued[n]) { queued[n] = 1; queue[tail] = n; tail = tail === N ? 0 : tail + 1; count++; } }
        }
      }
    },
    /** Straight walk between two points without touching a blocked cell? */
    clear(ax, az, bx, bz) {
      const n = Math.ceil(Math.hypot(bx - ax, bz - az));
      for (let s = 1; s < n; s++) {
        const i = ix(ax + (bx - ax) * s / n), j = iz(az + (bz - az) * s / n);
        if (!inside(i, j) || !open[j * NX + i]) return false;
      }
      return true;
    },
    /** Writes the next point to walk to on the way to the goal; false when no way is known. */
    next(x, z, out) {
      if (this.clear(x, z, goalX, goalZ)) { out.x = goalX; out.z = goalZ; return true; }
      let c = nearestOpen(x, z, 2, true);
      if (c < 0) return false;
      out.x = X0 + (c % NX + 0.5) * CELL; out.z = Z0 + (Math.floor(c / NX) + 0.5) * CELL;
      for (let s = 0; s < 7; s++) {
        const ci = c % NX, cj = (c - ci) / NX;
        let b = c, bd = dist[c];
        for (let k = 0; k < 8; k++) {
          const i = ci + DX[k], j = cj + DZ[k];
          if (!inside(i, j)) continue;
          const n = j * NX + i;
          if (k > 3 && !(open[cj * NX + i] && open[j * NX + ci])) continue;
          if (open[n] && dist[n] < bd) { bd = dist[n]; b = n; }
        }
        if (b === c) break;
        c = b;
        const wx = X0 + (c % NX + 0.5) * CELL, wz = Z0 + (Math.floor(c / NX) + 0.5) * CELL;
        if (s > 0 && !this.clear(x, z, wx, wz)) break;
        out.x = wx; out.z = wz;
      }
      return true;
    },
  };
}
