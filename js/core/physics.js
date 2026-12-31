// World passed here is {heightAt, isWalkable, colliders}. All movement is on a heightfield.
export const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
export const wrapAngle = a => { a = (a + Math.PI) % (Math.PI * 2); return (a < 0 ? a + Math.PI * 2 : a) - Math.PI; };
export const turnToward = (a, b, max) => { const d = wrapAngle(b - a); return wrapAngle(a + Math.max(-max, Math.min(max, d))); };
export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };

/** Push a circle out of colliders whose top is above feetY + step. Mutates pos.x/z; returns true if touched. */
export function pushOut(colliders, pos, radius, feetY = pos.y, step = 0.5) {
  let touched = false;
  for (const c of colliders) {
    if (c.top <= feetY + step) continue;
    if (c.type === 'circle') {
      const dx = pos.x - c.x, dz = pos.z - c.z, R = c.r + radius, d2 = dx * dx + dz * dz;
      if (d2 >= R * R) continue;
      const d = Math.sqrt(d2);
      if (d < 1e-5) pos.x += R; else { pos.x = c.x + dx / d * R; pos.z = c.z + dz / d * R; }
      touched = true;
    } else {
      const s = Math.sin(c.rot || 0), k = Math.cos(c.rot || 0), dx = pos.x - c.x, dz = pos.z - c.z;
      let lx = dx * k - dz * s, lz = dx * s + dz * k;                    // world -> local (inverse yaw)
      const qx = clamp(lx, -c.hx, c.hx), qz = clamp(lz, -c.hz, c.hz);
      let ex = lx - qx, ez = lz - qz; const d2 = ex * ex + ez * ez;
      if (d2 >= radius * radius) continue;
      if (d2 > 1e-8) { const d = Math.sqrt(d2); lx = qx + ex / d * radius; lz = qz + ez / d * radius; }
      else if (c.hx - Math.abs(lx) < c.hz - Math.abs(lz)) lx = (lx < 0 ? -1 : 1) * (c.hx + radius);
      else lz = (lz < 0 ? -1 : 1) * (c.hz + radius);
      pos.x = c.x + lx * k + lz * s; pos.z = c.z - lx * s + lz * k;      // local -> world
      touched = true;
    }
  }
  return touched;
}

/** Move horizontally by velocity with collision and sliding at the walkable edge; sets pos.y to the ground. */
export function moveOnGround(world, pos, vx, vz, radius, dt) {
  const ox = pos.x, oz = pos.z, feet = pos.y;
  const steps = Math.max(1, Math.ceil(Math.hypot(vx, vz) * dt / (radius * 0.6)));
  for (let i = 0; i < steps; i++) {
    const px = pos.x, pz = pos.z;
    pos.x += vx * dt / steps; pos.z += vz * dt / steps;
    pushOut(world.colliders, pos, radius, feet); pushOut(world.colliders, pos, radius, feet);
    if (!world.isWalkable(pos.x, pos.z)) {
      if (world.isWalkable(pos.x, pz)) pos.z = pz;
      else if (world.isWalkable(px, pos.z)) pos.x = px;
      else { pos.x = px; pos.z = pz; }
    }
  }
  pos.y = world.heightAt(pos.x, pos.z);
  return Math.hypot(pos.x - ox, pos.z - oz);
}

/** March from a to b; returns fraction 0..1 of the free path against ground and colliders (1 = clear). */
export function castSegment(world, ax, ay, az, bx, by, bz, radius = 0, stepLen = 0.35) {
  const len = Math.hypot(bx - ax, by - ay, bz - az), n = Math.max(1, Math.ceil(len / stepLen));
  for (let i = 1; i <= n; i++) {
    const t = i / n, x = lerp(ax, bx, t), y = lerp(ay, by, t), z = lerp(az, bz, t);
    if (y - radius < world.heightAt(x, z) || insideCollider(world.colliders, x, y - radius, z, radius)) return (i - 1) / n;
  }
  return 1;
}
export function insideCollider(colliders, x, y, z, radius = 0) {
  for (const c of colliders) {
    if (y > c.top) continue;
    const dx = x - c.x, dz = z - c.z;
    if (c.type === 'circle') { const R = c.r + radius; if (dx * dx + dz * dz < R * R) return c; }
    else {
      const s = Math.sin(c.rot || 0), k = Math.cos(c.rot || 0);
      if (Math.abs(dx * k - dz * s) < c.hx + radius && Math.abs(dx * s + dz * k) < c.hz + radius) return c;
    }
  }
  return null;
}
