// The night watch: what a Trojan sees and hears before the alarm, and what he does about it.
// calm -> suspicious (stops, turns, weapon up) -> searching (walks to the spot, looks about) -> calm again, or
// alert as soon as `aware` reaches 1. Then he shouts; only a man who finishes his shout wakes the city (soldier.js).
import { clamp, wrapAngle } from '../core/physics.js';
import { lightAt } from './layout.js';
import { lineClear } from './soldier-util.js';

const EYE = 1.6, CONE = 0.96;                       // half of 110 degrees
const STILL = 0.3;                                  // who crouches in the dark and does not move: a torch bearer can walk past him, if he keeps 2.5 m away
const NOTICE = 0.3, WALK_OVER = 0.55;               // levels of aware
const rnd = (a, b) => a + Math.random() * (b - a);

/** wary 0..2: the watch knows that something is wrong. */
export const mood = { wary: 0 };
/** How far a man standing at (x, z) can be made out. */
export const sightRange = (x, z, crouched, still = false) => { const l = lightAt(x, z); return (6 + 16 * l) * (crouched ? (still && l < 0.25 ? STILL : 0.52) : 1) * (1 + 0.1 * mood.wary); };
/** A man lying on the ground: plain to see by a lamp, but in a dark corner one has to stumble over him. */
export const bodyRange = (x, z) => 0.6 + 14 * lightAt(x, z);
/** 0..1 = nearness (0 at his feet, 1 at the edge of sight) when guard g sees a man at p; -1 when he does not. */
export function sees(world, g, p, crouched, widen = 1, still = false) {
  const dx = p.x - g.position.x, dz = p.z - g.position.z, d = Math.hypot(dx, dz), range = sightRange(p.x, p.z, crouched, still) * widen;
  if (d > range || Math.abs(p.y - g.position.y) > 3) return -1;
  if (d > 0.3 && Math.abs(wrapAngle(Math.atan2(dx, dz) - g.yaw)) > CONE * (widen > 1 ? 1.25 : 1)) return -1;
  return lineClear(world, g.position.x, g.position.y + EYE, g.position.z, p.x, p.y + (crouched ? 0.95 : 1.5), p.z) ? d / range : -1;
}

/** m: {walkTo(x, z, speed, dt) -> bool, face(yaw, rate), arrived(x, z, r), getOrder()} */
export function createWatch({ g, world, nav, events, K, yaw, m }) {
  let senseT = Math.random() * 0.1, sinceSeen = 9, ix = g.position.x, iz = g.position.z, pauseT = 0, lookN = 0, lookT = 0, lookYaw = yaw, strong = false, more = 0;
  let leg = 0, legDir = 1, started = null, waitT = 0, sway = Math.random() * 9, soundT = 0;
  const found = new Set(), missed = new Set(); let job = null, jobT = 0;

  function suspect(x, z, level, { walk = true, long = 0, look = 0 } = {}) {
    if (g.mind === 'alert' || g.asleep || !g.alive) return; job = null;
    ix = x; iz = z; g.aware = Math.max(g.aware, level); strong ||= walk; more = Math.max(more, long);
    if (g.mind === 'calm') { g.mind = 'suspicious'; pauseT = look || rnd(0.9, 1.4); events.emit('soldier:suspicious', { soldier: g }); }
    else if (g.mind === 'searching' && walk) { lookN = 0; }
  }
  function sense(dt, hero, friends) {
    g.lookAt = g.mind === 'calm' || g.mind === 'searching' && sinceSeen > 1 && lookN ? null : Math.atan2(ix - g.position.x, iz - g.position.z);
    sinceSeen += dt;
    if (hero && hero.alive !== false && Math.abs(hero.position.y - g.position.y) < 3) {
      const q = sees(world, g, hero.position, !!hero.sneaking, job?.wine || g.tipsy ? 0.45 : 1, Math.hypot(hero.velocity.x, hero.velocity.z) < 0.3 && !hero.action);
      if (q >= 0) {
        sinceSeen = 0; g.aware = Math.min(1, g.aware + dt / (0.5 + 2.5 * q)); ix = hero.position.x; iz = hero.position.z;
        if (g.aware >= 1) return true;
        if (g.aware > NOTICE) suspect(ix, iz, 0, { walk: g.aware > WALK_OVER });
      }
      const d = Math.hypot(hero.position.x - g.position.x, hero.position.z - g.position.z), loud = hero.action === 'takedown' ? 0 : hero.noise || 0;
      if (d < loud && (nav.clear(g.position.x, g.position.z, hero.position.x, hero.position.z) || nav.distance(g.position.x, g.position.z, hero.position.x, hero.position.z) < loud * 1.4)) {
        soundT += dt; if (g.aware < 0.7) g.aware = Math.min(0.7, g.aware + dt * (0.5 + 0.9 * (1 - d / loud)));   // footsteps alone never give him away
        if (soundT > 0.3) suspect(hero.position.x, hero.position.z, NOTICE);
      } else soundT = 0;
    }
    for (const o of friends) if (!o.alive && !o.removed && !found.has(o) && o !== g) {
      const p = o.position, d = Math.hypot(p.x - g.position.x, p.z - g.position.z); if (d > bodyRange(p.x, p.z)) continue;
      if (Math.abs(wrapAngle(Math.atan2(p.x - g.position.x, p.z - g.position.z) - g.yaw)) > CONE || !lineClear(world, g.position.x, g.position.y + EYE, g.position.z, p.x, p.y + 0.4, p.z)) continue;
      found.add(o); suspect(p.x, p.z, 0.6, { long: 2 }); events.emit('soldier:body', { soldier: g, body: o });
    }
    for (const o of friends) if (!o.alive && o.post && !missed.has(o) && !found.has(o) && g.mind === 'calm') { // his comrade is not where he should be
      const p = o.post, d = Math.hypot(p.x - g.position.x, p.z - g.position.z); if (d > 9 || Math.hypot(o.position.x - p.x, o.position.z - p.z) < 3) continue;
      if (Math.abs(wrapAngle(Math.atan2(p.x - g.position.x, p.z - g.position.z) - g.yaw)) > CONE || !lineClear(world, g.position.x, g.position.y + EYE, g.position.z, p.x, g.position.y + 1, p.z)) continue;
      missed.add(o); suspect(p.x, p.z, 0.5, { long: 1 }); events.emit('soldier:missing', { soldier: g, comrade: o });
    }
    if (sinceSeen > 1 && !soundT) g.aware = Math.max(g.mind === 'calm' ? 0 : NOTICE, g.aware - dt * (g.mind === 'calm' ? 0.25 : 0.06));
    return false;
  }
  function calmDown() { g.mind = 'calm'; strong = false; more = 0; started = null; events.emit('soldier:calm', { soldier: g }); }

  function sway1(dt, base, width) { sway += dt; m.face(base + Math.sin(sway * 0.75) * Math.min(1, Math.abs(Math.sin(sway * 0.37)) + 0.5) * width, 0.9); }
  function work(dt) { // an errand: walk there, take a moment, done
    if (!m.arrived(job.x, job.z, job.r || 1.2)) { if (m.walkTo(job.x, job.z, K.walk * 0.9, dt)) return; }
    m.face(Math.atan2(job.x - g.position.x, job.z - g.position.z), 4); if ((jobT += dt) < job.time) return;
    const j = job; job = null; started = null; j.done(g);
  }
  function round(dt) {
    const o = m.getOrder(), P = o.points;
    if (o.type === 'patrol' && P?.length) {
      const at = i => Array.isArray(P[i]) ? { x: P[i][0], z: P[i][1] } : P[i];
      if (started !== P) { started = P; waitT = 0; let b = 1e9; for (let i = 0; i < P.length; i++) { const q = at(i), d = Math.hypot(q.x - g.position.x, q.z - g.position.z); if (d < b) { b = d; leg = i; } } }
      const p = at(leg);
      if (!m.arrived(p.x, p.z, 0.7)) { waitT = 0; m.walkTo(p.x, p.z, K.walk * 0.8, dt); return; }
      if (waitT === 0) lookYaw = g.yaw;
      sway1(dt, lookYaw, 0.8);
      if ((waitT += dt) >= (o.wait ?? 2)) {
        waitT = 0;
        if (o.loop) leg = (leg + 1) % P.length; else { if (leg + legDir < 0 || leg + legDir >= P.length) legDir = -legDir; leg = clamp(leg + legDir, 0, P.length - 1); }
      }
      return;
    }
    if (!m.arrived(o.x, o.z, started === o ? 1.2 : 0.5)) { started = null; m.walkTo(o.x, o.z, K.walk * 0.85, dt); return; }
    started = o; sway1(dt, o.yaw ?? yaw, 0.65);
  }

  return {
    suspect, get busy() { return !!job; },
    errand(e) { if (g.mind === 'alert' || g.asleep || !g.alive || job || sinceSeen < 1.5) return false; if (g.mind !== 'calm') calmDown(); job = e; jobT = 0; return true; },
    /** A sound at (x, z) that carries r metres. */
    hear(x, z, r, opts) { const d = Math.hypot(x - g.position.x, z - g.position.z); if (d < r && (d < r * 0.6 || nav.distance(g.position.x, g.position.z, x, z) < r * 1.5)) suspect(x, z, 0.45, opts); },
    /** True at the moment he is sure of what he sees. Moves him otherwise. act: false while an action plays. */
    update(dt, hero, friends, act) {
      if ((senseT -= dt) <= 0) { const step = 0.1 - senseT; senseT = 0.09 + Math.random() * 0.02; if (sense(step, hero, friends)) return true; }
      if (!act) return false;
      if (g.mind === 'calm') { g.state = 'watch'; if (job) work(dt); else round(dt); }
      else if (g.mind === 'suspicious') {
        g.state = 'suspicious'; m.face(Math.atan2(ix - g.position.x, iz - g.position.z), 3.2);
        if ((pauseT -= dt) <= 0) { if (strong) { g.mind = 'searching'; lookN = 0; lookT = 0; } else if (sinceSeen > 1.2) calmDown(); }
      } else {
        g.state = 'searching'; const reached = m.arrived(ix, iz, lookN ? 2.2 : 1.3);
        if (!lookN && sinceSeen < 0.3 && m.arrived(ix, iz, 3)) m.face(Math.atan2(ix - g.position.x, iz - g.position.z), 3.5);
        else if (!reached && !lookN && m.walkTo(ix, iz, K.walk * 1.05, dt)) { /* on his way */ }
        else {
          if ((lookT -= dt) <= 0) { lookT = rnd(1.1, 1.7); lookYaw = lookN ? g.yaw + (lookN % 2 ? 1 : -1) * rnd(1, 2) : g.yaw; lookN++; }
          m.face(lookYaw, 1.9);
          if (lookN > 4) { // nothing here; after finding a body he tries the ground nearby as well
            lookN = 0; if (more > 0) { more--; for (let i = 0; i < 12; i++) { const a = rnd(0, 6.283), r = rnd(4, 9), x = ix + Math.sin(a) * r, z = iz + Math.cos(a) * r; if (nav.isOpen(x, z)) { ix = x; iz = z; break; } } } else calmDown();
          }
        }
      }
      return false;
    },
  };
}
