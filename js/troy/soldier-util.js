// Shared by all soldiers: tuning, names, lines of sight, and the pool in which men of one battle find each other.
import { segCollider } from '../combat/combat.js';

export const ATTACKS = new Set(['thrust', 'slash', 'heavy', 'bash', 'shoot']);
export const COMMIT = { thrust: .7, slash: .68, heavy: .72, bash: .6, shoot: .85 };  // fraction of the wind-up after which the blow no longer follows
export const POISE = { thrust: 9, slash: 8, heavy: 24, bash: 20, shoot: 5 };
export const HALF_ARC = { slash: 1.05, heavy: .7, bash: .75 };                          // a thrust is a narrow lane instead
export const BREAKERS = new Set(['hamstring', 'throw', 'thrust2']);                      // the hero's blows that go through a shield
export const CROWD = 3;
export const AI_DAMAGE = .25, FAR_DAMAGE = .4, GREEK_LOSS = 3.2;   // blows between soldiers; far from the hero they hurt even less, so that a battle waits for him. GREEK_LOSS: his companions must be seen to fall
const NAMES = ['Thoas', 'Meriones', 'Leonteus', 'Sthenelos', 'Thrasymedes', 'Eurypylos', 'Peneleos', 'Polypoites', 'Meges', 'Euryalos', 'Menestheus', 'Automedon', 'Alkimos', 'Eumelos', 'Idomeneus'];
let nextName = 0;
export const greekName = () => NAMES[nextName++ % NAMES.length];

const pools = new WeakMap();
/** One pool for each events bus: who is there, and when the hero was last attacked. */
export function poolFor(events) {
  let p = pools.get(events);
  if (!p) {
    pools.set(events, p = { all: new Set(), heroBeat: 0, shoutAt: 0, clock: 0, fan: { yaw: 0, set: false, x: 0, z: 0, clock: -1 } });
    events.on('troy:alarm', () => { for (const s of p.all) s.raise(Math.random() * 1.6); });
    events.on('villager:scream', e => { const q = e.villager?.position; if (q) hear(p, q.x, q.z, 16); });
    events.on('arrow:stuck', e => { if (e.point) hear(p, e.point.x, e.point.z, 7); });
    events.on('spear:stuck', e => { if (e.point) hear(p, e.point.x, e.point.z, 12); });
    events.on('giant:died', ({ giant: g, silent, byTakedown }) => { if (g?.human && !byTakedown && silent) hear(p, g.position.x, g.position.z, 10); }); // a man in bronze does not fall quietly unless he is held
  }
  return p;
}
/** Men of the night watch within r metres go and look. */
export function hear(pool, x, z, r, opts) { for (const s of pool.all) s.hear(x, z, r, opts); }
/** Fighting at a point wakes the sleepers within r. */
export function noise(pool, x, z, r = 6) { for (const s of pool.all) if (s.asleep && Math.hypot(s.position.x - x, s.position.z - z) < r) s.rouse(.4 + Math.random() * 1.2); }

/** Exact test against colliders and the ramp: nothing solid between the two points. */
export function lineClear(world, ax, ay, az, bx, by, bz) {
  for (const c of world.colliders) if (!c.thin && segCollider(c, ax, ay, az, bx, by, bz) >= 0) return false;
  if (Math.min(az, bz) < -90) for (let i = 1; i < 8; i++) { const t = i / 8; if (ay + (by - ay) * t < world.heightAt(ax + (bx - ax) * t, az + (bz - az) * t)) return false; }
  return true;
}
/** Would an arrow from a to b pass within r of p? */
export function inLane(ax, az, bx, bz, p, r) {
  const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz, t = ((p.x - ax) * dx + (p.z - az) * dz) / (l2 || 1);
  if (t < .02 || t > 1) return false;
  const ex = p.x - ax - dx * t, ez = p.z - az - dz * t; return ex * ex + ez * ez < r * r;
}
