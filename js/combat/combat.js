// Hit resolution, projectiles, boulders and shock waves. combat.update(dt) also updates vfx (once).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PALETTE, WEAPONS, GIANT_ACTIONS, KINDS } from '../core/config.js';
import { clamp, lerp } from '../core/physics.js';
import { createVfx } from './vfx.js';

export const GRAVITY = { arrow: 9.8, spear: 9.8, boulder: 18 };
export const BOULDER_RADIUS = 0.8;
export const SPLASH_RADIUS = 2.8;
const REACH_DOWN = 1.5;      // melee also reaches this far below its origin (slopes, feet)
const PICKUP = 2.6, WADE = -0.9;

/** Launch speed for a charge 0..1. */
export const projectileSpeed = (weapon, charge) => { const s = weapon === 'spear' ? WEAPONS.spear.throw.speed : WEAPONS.bow.speed; return lerp(s[0], s[1], clamp(charge, 0, 1)); };

/** Unit launch direction (flat arc) that passes through target. Out of range: the 45-degree shot toward it. */
export function ballisticDir(origin, target, speed, gravity, out) {
  const dx = target.x - origin.x, dy = target.y - origin.y, dz = target.z - origin.z, d = Math.hypot(dx, dz);
  if (d < 1e-4) return out.set(0, dy < 0 ? -1 : 1, 0);
  if (gravity <= 0) return out.set(dx, dy, dz).normalize();
  const v2 = speed * speed, disc = v2 * v2 - gravity * (gravity * d * d + 2 * dy * v2);
  // (v2 - sqrt(disc)) / (g d), rearranged so that it does not lose digits on flat shots
  const tan = disc < 0 ? 1 : (gravity * d * d + 2 * dy * v2) / (d * (v2 + Math.sqrt(disc)));
  const c = 1 / Math.sqrt(1 + tan * tan); return out.set(dx / d * c, tan * c, dz / d * c);
}

/** First t in [0,1] at which a->b enters the sphere, 0 if it starts inside, -1 if never. */
export function segSphere(ax, ay, az, bx, by, bz, cx, cy, cz, r) {
  const dx = bx - ax, dy = by - ay, dz = bz - az, mx = ax - cx, my = ay - cy, mz = az - cz, c = mx * mx + my * my + mz * mz - r * r;
  if (c <= 0) return 0;
  const a = dx * dx + dy * dy + dz * dz, b = mx * dx + my * dy + mz * dz; if (b >= 0 || a < 1e-12) return -1;
  const q = b * b - a * c; if (q < 0) return -1;
  const t = (-b - Math.sqrt(q)) / a; return t <= 1 ? t : -1;
}

/** Same for a collider (a prism with no lower end), grown by pad. */
export function segCollider(c, ax, ay, az, bx, by, bz, pad = 0) {
  const dx = bx - ax, dy = by - ay, dz = bz - az, ox = ax - c.x, oz = az - c.z; let t0 = 0, t1 = 1;
  if (c.type === 'circle') {
    const R = c.r + pad, k = ox * ox + oz * oz - R * R, a = dx * dx + dz * dz;
    if (a < 1e-12) { if (k > 0) return -1; }
    else { const b = ox * dx + oz * dz, q = b * b - a * k; if (q < 0) return -1; const s = Math.sqrt(q); t0 = Math.max(t0, (-b - s) / a); t1 = Math.min(t1, (-b + s) / a); }
  } else {
    const s = Math.sin(c.rot || 0), k = Math.cos(c.rot || 0);
    for (let i = 0; i < 2; i++) {
      const o = i ? ox * s + oz * k : ox * k - oz * s, d = i ? dx * s + dz * k : dx * k - dz * s, h = (i ? c.hz : c.hx) + pad;
      if (Math.abs(d) < 1e-9) { if (Math.abs(o) > h) return -1; continue; }
      const u = (-h - o) / d, v = (h - o) / d; t0 = Math.max(t0, Math.min(u, v)); t1 = Math.min(t1, Math.max(u, v));
    }
  }
  const top = c.top + pad; // y(t) must be at or below top
  if (Math.abs(dy) < 1e-9) { if (ay > top) return -1; } else { const t = (top - ay) / dy; if (dy > 0) t1 = Math.min(t1, t); else t0 = Math.max(t0, t); }
  return t0 <= t1 ? t0 : -1;
}

/** Squared distance from (lx, lz) (z = forward) to a circular sector of radius R and half angle h. */
function sectorDist2(lx, lz, R, h) {
  lx = Math.abs(lx); const rho = Math.hypot(lx, lz);
  if (h >= Math.PI || Math.atan2(lx, lz) <= h) { const d = Math.max(0, rho - R); return d * d; }
  const ex = Math.sin(h), ez = Math.cos(h), t = clamp(lx * ex + lz * ez, 0, R), qx = lx - ex * t, qz = lz - ez * t; return qx * qx + qz * qz;
}
/** True when any part of the ball is inside the strike volume (sector x height interval, so the squared distances to the two add up exactly). */
export function ballInStrike(c, r, o, fx, fz, range, arc, maxHeight) {
  const lo = o.y - REACH_DOWN, hi = o.y + maxHeight, dy = c.y < lo ? lo - c.y : c.y > hi ? c.y - hi : 0; if (dy > r) return false;
  const dx = c.x - o.x, dz = c.z - o.z; return sectorDist2(dx * fz - dz * fx, dx * fx + dz * fz, range, arc / 2) + dy * dy <= r * r;
}

const V = () => new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), FWD = new THREE.Vector3(0, 0, 1), NONE = Object.freeze([]);
const paint = (g, hex) => { g = g.index ? g.toNonIndexed() : g; const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) c.toArray(a, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.deleteAttribute('uv'); return g; };
const rod = (r0, r1, len, seg, z) => new THREE.CylinderGeometry(r1, r0, len, seg).rotateX(Math.PI / 2).translate(0, 0, z); // along +z, r1 at the far end
function arrowGeometry() { // tip at the origin, pointing along +z
  const parts = [paint(rod(.016, .016, .95, 5, -.5), PALETTE.linen), paint(rod(.045, .002, .15, 4, -.06), PALETTE.bronze)];
  for (let i = 0; i < 3; i++) { const f = new THREE.PlaneGeometry(.085, .22).rotateX(Math.PI / 2).translate(.05, 0, -.86).rotateZ(i * Math.PI * 2 / 3); parts.push(paint(f, PALETTE.terracotta)); }
  return mergeGeometries(parts);
}
function spearGeometry() {
  return mergeGeometries([paint(rod(.026, .024, 2.2, 6, -1.4), PALETTE.wood), paint(rod(.03, .045, .1, 6, -.36), PALETTE.gold), paint(rod(.02, .075, .1, 4, -.28).scale(1, .45, 1), PALETTE.bronze),
    paint(rod(.075, .003, .24, 4, -.12).scale(1, .45, 1), PALETTE.bronze), paint(rod(.004, .034, .14, 5, -2.53), PALETTE.bronze), paint(rod(.032, .032, .28, 6, -1.35), PALETTE.terracotta)]);
}
function rockGeometry() {
  const g = new THREE.IcosahedronGeometry(1, 1), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), h = .93 + .13 * Math.sin(Math.round(x * 40) * 1.7 + Math.round(y * 40) * 2.9 + Math.round(z * 40) * .7); p.setXYZ(i, x * h, y * h, z * h * .92); }
  g.computeVertexNormals(); return g;
}

export function createCombat({ scene, world, camera, events }) {
  const group = new THREE.Group(); group.name = 'combat'; scene.add(group);
  const vfx = createVfx({ scene, world, camera, events });
  let bystanders = null; // () => unarmed people: blows and arrows hurt them, but nobody locks on to them
  const everyone = () => { const b = bystanders?.(); return b && b.length ? giants.concat(b) : giants; };
  let hero = null, giants = NONE, clock = 0, heroStruckAt = -9;
  const v1 = V(), v2 = V(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), M = new THREE.Matrix4(), ONE = new THREE.Vector3(1, 1, 1);
  const cols = () => world.colliders || NONE, floorAt = (x, z) => Math.max(0, world.heightAt(x, z));
  const steel = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: .55, metalness: .15, side: THREE.DoubleSide });

  /* ---- sweeps against the world ---- */
  const hitW = { t: 1, kind: '' };
  /** Earliest contact of a->b with the ground given by height(x, z) or with colliders, into hitW; false when clear. */
  function sweepWorld(a, b, pad, height, skip) {
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z; hitW.t = 2; hitW.kind = '';
    for (const c of cols()) { const t = segCollider(c, a.x, a.y, a.z, b.x, b.y, b.z, pad); if (t >= 0 && t < hitW.t && !(skip && skip.includes(c))) { hitW.t = t; hitW.kind = 'prop'; } }
    const n = Math.max(1, Math.ceil(Math.hypot(dx, dy, dz) / .4)); let prev = 0;
    for (let i = 0; i <= n; i++) {
      const t = i / n; if (prev >= hitW.t) break;
      if (a.y + dy * t - pad * .5 <= height(a.x + dx * t, a.z + dz * t)) {
        let lo = prev, hi = t; if (i) for (let k = 0; k < 12; k++) { const m = (lo + hi) / 2; if (a.y + dy * m - pad * .5 <= height(a.x + dx * m, a.z + dz * m)) hi = m; else lo = m; }
        if (hi < hitW.t) { hitW.t = hi; hitW.kind = 'ground'; } break;
      }
      prev = t;
    }
    return hitW.t <= 1;
  }
  const ground = (x, z) => world.heightAt(x, z);

  /* ---- melee ---- */
  function giantHit(g, sphere, point, dir, damage, poise, weapon, attack) {
    const r = g.takeHit({ damage, poise, part: sphere.part, point, dir, weapon, attack }) || {};
    const e = { giant: g, part: sphere.part, point, dealt: r.dealt ?? 0, crit: !!r.crit, killed: !!r.killed, staggered: !!r.staggered, weapon, attack }; if (r.blocked) e.blocked = true;
    events.emit('giant:hit', e); return e;
  }
  function feel(weapon, crit, killed) {
    events.emit('camera:shake', { amount: (weapon === 'bow' ? .06 : weapon === 'spear' ? .2 : .15) + (crit ? .15 : 0) + (killed ? .15 : 0) });
    if (weapon !== 'bow') events.emit('time:hitstop', { duration: crit ? .1 : weapon === 'spear' ? .07 : .05 }); else if (crit) events.emit('time:hitstop', { duration: .05 });
  }
  function strikeGiants({ origin, dir, range, arc, maxHeight, damage, poise = 0, weapon = 'sword', attack = '', hitSet, maxTargets = Infinity }) {
    const l = Math.hypot(dir.x, dir.z); if (l < 1e-6) return NONE;
    const fx = dir.x / l, fz = dir.z / l; let out = NONE, crit = false, killed = false, struck = 0, list = giants;
    if (maxTargets < Infinity) { // the nearest men first (the loop runs backwards); a swing counts all whom it has met so far
      struck = (hitSet?.size || 0) - (hitSet?.soft || 0); const far = g => (g.position.x - origin.x) ** 2 + (g.position.z - origin.z) ** 2; list = giants.filter(g => g && g.alive && Math.hypot(g.position.x - origin.x, g.position.z - origin.z) < range + 3).sort((a, b) => far(b) - far(a));
    }
    for (let gi = list.length - 1; gi >= 0 && struck < maxTargets; gi--) {
      const g = list[gi]; if (!g || !g.alive || g.removed || hitSet?.has(g.id)) continue;
      let best = null, bd = Infinity;
      for (const s of g.hitSpheres) {
        if (!ballInStrike(s.center, s.r, origin, fx, fz, range, arc, maxHeight)) continue;
        const d = s.center.distanceTo(origin) - s.r - (s.part === 'head' ? 1e6 : 0); if (d < bd) { bd = d; best = s; }
      }
      if (!best) continue;
      hitSet?.add(g.id); struck++;
      // Contact: on the sphere's near side, at blade height, never past the sphere's surface.
      const c = best.center, point = V().set(origin.x, clamp(c.y, origin.y, origin.y + maxHeight), origin.z).sub(c), d = point.length();
      point.multiplyScalar(d > best.r ? best.r / d : 1).add(c);
      const e = giantHit(g, best, point, V().set(fx, 0, fz), damage, poise, weapon, attack);
      crit ||= e.crit; killed ||= e.killed; if (out === NONE) out = []; out.push(e);
    }
    for (const g of bystanders?.() || NONE) { // whoever else stands in the way of the blade
      if (!g.alive || hitSet?.has(g.id)) continue; const s = g.hitSpheres.find(s => ballInStrike(s.center, s.r, origin, fx, fz, range, arc, maxHeight)); if (!s) continue;
      if (hitSet) { hitSet.add(g.id); hitSet.soft = (hitSet.soft || 0) + 1; }
      const e = giantHit(g, s, s.center.clone(), V().set(fx, 0, fz), damage, poise, weapon, attack); killed ||= e.killed; if (out === NONE) out = []; out.push(e);
    }
    if (out.length) feel(weapon, crit, killed);
    return out;
  }
  function strikeHero({ giant, x, z, radius, damage, knockback = 6, attack = '' }) {
    if (!hero || hero.alive === false) return false;
    if (Math.hypot(hero.position.x - x, hero.position.z - z) > radius + (hero.radius ?? .45)) return false;
    const from = giant ? giant.position.clone() : V().set(x, hero.position.y, z);
    const ok = !!hero.takeHit({ damage, knockback, from, attack }); if (ok) heroStruckAt = clock; return ok;
  }

  /* ---- things stuck in giants follow the nearest sphere, turning with the limb ---- */
  function limb(g, i, out) { // direction toward the neighbouring sphere, in the giant's yaw frame
    const S = g.hitSpheres, c = S[i].center; let j = -1, b = Infinity;
    if (out.ref >= 0) j = out.ref; else for (let k = 0; k < S.length; k++) { const d = S[k].center.distanceTo(c) + (S[k].part === S[i].part ? 0 : 5); if (k !== i && d > .1 && d < b) { b = d; j = k; } }
    out.ref = j; if (j < 0) return v1.set(0, 1, 0);
    v1.subVectors(S[j].center, c).applyAxisAngle(UP, -(g.yaw || 0)); return v1.lengthSq() > 1e-8 ? v1.normalize() : v1.set(0, 1, 0);
  }
  function attach(p, g, i) {
    p.giant = g; p.si = i; p.ref = -1; p.lim.copy(limb(g, i, p));
    p.off.subVectors(p.pos, g.hitSpheres[i].center).applyAxisAngle(UP, -(g.yaw || 0)); p.dl.copy(p.dir).applyAxisAngle(UP, -(g.yaw || 0));
  }
  function follow(p) {
    const g = p.giant, c = g.hitSpheres[p.si].center; q1.setFromUnitVectors(p.lim, limb(g, p.si, p)); q2.setFromAxisAngle(UP, g.yaw || 0).multiply(q1);
    p.pos.copy(p.off).applyQuaternion(q2).add(c); p.dir.copy(p.dl).applyQuaternion(q2);
  }
  const gone = g => g.removed || !giants.includes(g) && !g.villager;

  /* ---- arrows and the spear ---- */
  const MAXA = 72, arrows = Array.from({ length: MAXA }, () => shaft('bow')); let arrowNext = 0;
  const arrowMesh = new THREE.InstancedMesh(arrowGeometry(), steel, MAXA); arrowMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); arrowMesh.frustumCulled = false; arrowMesh.count = 0; group.add(arrowMesh);
  const spearMesh = new THREE.Mesh(spearGeometry(), steel); spearMesh.castShadow = true; spearMesh.frustumCulled = false; spearMesh.visible = false; group.add(spearMesh);
  const sp = shaft('spear'), spear = { state: 'flying', position: sp.pos, giant: null, timeLeft: 0 }; let glint = 0;
  function shaft(weapon) { return { weapon, on: false, state: '', pos: V(), prev: V(), vel: V(), dir: V(), start: V(), off: V(), dl: V(), lim: V(), giant: null, si: 0, ref: -1, t: 0, stuckT: 0, charge: 0, mul: 1, harmless: false, wet: false, floating: false }; }
  function launch(p, { origin, dir, charge = 1, damageMul = 1 }) {
    charge = clamp(charge, 0, 1); p.on = true; p.state = 'flying'; p.pos.copy(origin); p.start.copy(origin); p.dir.copy(dir).normalize(); p.vel.copy(p.dir).multiplyScalar(projectileSpeed(p.weapon, charge));
    p.giant = null; p.t = p.stuckT = 0; p.charge = charge; p.mul = damageMul; p.harmless = p.wet = p.floating = false;
  }
  function fireArrow(o) { let p = null; for (const a of arrows) if (!a.on) { p = a; break; } if (!p) { p = arrows[arrowNext]; arrowNext = (arrowNext + 1) % MAXA; } launch(p, o); return p; }
  function throwSpear(o) { launch(sp, o); spear.giant = null; spear.state = 'flying'; spear.timeLeft = WEAPONS.spear.returnTime; combat.spear = spear; return spear; }
  function returnSpear() { sp.on = false; combat.spear = null; spear.giant = null; events.emit('spear:returned', {}); }

  /** One step of flight: exact parabola between frames, swept as its chord. */
  function flyShaft(p, dt) {
    const g = GRAVITY[p.weapon === 'bow' ? 'arrow' : 'spear'], a = p.prev.copy(p.pos), b = p.pos; p.t += dt;
    b.addScaledVector(p.vel, dt); b.y -= .5 * g * dt * dt; p.vel.y -= g * dt; if (!p.harmless) p.dir.copy(p.vel).normalize();
    let best = null, bi = 0, bt = sweepWorld(a, b, 0, ground) ? hitW.t : 2; const kind = hitW.kind;
    if (!p.harmless) for (const G of everyone()) { if (!G.alive || G.removed) continue; const S = G.hitSpheres; for (let i = 0; i < S.length; i++) { const c = S[i].center, t = segSphere(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z, S[i].r); if (t >= 0 && t < bt) { bt = t; best = G; bi = i; } } }
    if (!p.wet && a.y > 0 && b.y <= 0) { // the surface comes before whatever is below it
      const t = a.y / (a.y - b.y);
      if (t < bt) { const x = lerp(a.x, b.x, t), z = lerp(a.z, b.z, t); p.wet = true; vfx.splash(x, z, p.weapon === 'bow' ? .12 : .25);
        if (world.heightAt(x, z) < WADE) { p.pos.set(x, p.weapon === 'bow' ? -.2 : .35, z); if (p.weapon === 'bow') { events.emit('arrow:stuck', { point: p.pos.clone(), surface: 'water' }); p.on = false; } else { p.floating = true; land(p, 'water'); } return; } }
    }
    if (bt > 1) { if (p.t > 8 || b.y < -30) { if (p.weapon === 'bow') p.on = false; else returnSpear(); } return; }
    b.lerpVectors(a, b, bt);
    if (best) {
      const w = p.weapon === 'bow' ? WEAPONS.bow : WEAPONS.spear.throw, s = best.hitSpheres[bi], point = b.clone(), into = p.dir;
      p.state = 'stuck'; p.stuckT = 0; b.addScaledVector(into, p.weapon === 'bow' ? .22 : .45); attach(p, best, bi);
      const e = giantHit(best, s, point, into.clone(), lerp(w.damage[0], w.damage[1], p.charge) * p.mul, lerp(w.poise[0], w.poise[1], p.charge), p.weapon, p.weapon === 'bow' ? 'shot' : 'throw');
      feel(p.weapon, e.crit, e.killed); stuck(p, point, 'giant');
    } else {
      vfx.dust(b.x, b.z, p.weapon === 'bow' ? .06 : .16, b.y); if (kind === 'prop') vfx.sparks(b, .2);
      const point = b.clone(); b.addScaledVector(p.dir, p.weapon === 'bow' ? .14 : .32); land(p, kind === 'prop' ? 'prop' : world.isWalkable(point.x, point.z) ? 'ground' : 'cliff', point);
    }
  }
  function land(p, surface, point = p.pos.clone()) { p.state = 'stuck'; p.stuckT = 0; p.giant = null; stuck(p, point, surface); }
  function stuck(p, point, surface) {
    if (p.weapon === 'bow') events.emit('arrow:stuck', { point, surface }); else { spear.state = 'stuck'; spear.giant = p.giant; events.emit('spear:stuck', { point, surface }); }
  }
  function updateArrows(dt) {
    let n = 0; const F = vfx.streaks;
    for (const p of arrows) {
      if (!p.on) continue;
      if (p.state === 'flying') flyShaft(p, dt);
      else { p.stuckT += dt; if (p.giant) { if (gone(p.giant)) p.on = false; else follow(p); } if (p.stuckT > (p.giant ? 25 : 14)) p.on = false; }
      if (!p.on) continue;
      if (p.state === 'flying') { const L = Math.min(lerp(2.5, 6, p.charge), p.pos.distanceTo(p.start)), d = p.dir; F.add(p.pos.x - d.x * L, p.pos.y - d.y * L, p.pos.z - d.z * L, p.pos.x, p.pos.y, p.pos.z, .75, .035); }
      const k = p.state === 'stuck' ? Math.max(0, 1 - p.stuckT * 5) : 0; v2.copy(p.dir); if (k) v2.y += Math.sin(p.stuckT * 70) * k * .09; // quiver on landing
      arrowMesh.setMatrixAt(n++, M.compose(p.pos, q1.setFromUnitVectors(FWD, v2.normalize()), ONE));
    }
    arrowMesh.count = n; arrowMesh.visible = n > 0; if (n) arrowMesh.instanceMatrix.needsUpdate = true;
  }
  function updateSpear(dt) {
    spearMesh.visible = false; if (!combat.spear) return; const p = sp, F = vfx.streaks;
    if (p.state === 'flying') { flyShaft(p, dt); if (!combat.spear) return; if (!p.harmless) { const L = Math.min(5, p.pos.distanceTo(p.start)), d = p.dir; F.add(p.pos.x - d.x * L, p.pos.y - d.y * L, p.pos.z - d.z * L, p.pos.x, p.pos.y, p.pos.z, .7, .055); } }
    else {
      p.stuckT += dt;
      if (p.giant) {
        if (gone(p.giant)) { p.giant = spear.giant = null; p.state = spear.state = 'flying'; p.harmless = true; p.t = 0; p.vel.set(0, 0, 0); p.dir.set(p.dir.x * .3, -1, p.dir.z * .3).normalize(); }
        else follow(p);
      } else if (p.floating) { p.pos.y = .3 + Math.sin(clock * 1.7) * .08; p.dir.set(Math.sin(clock * .3), .12, Math.cos(clock * .3)).normalize(); }
    }
    if ((spear.timeLeft -= p.state === 'stuck' || p.harmless ? dt : 0) <= 0) return returnSpear();
    spearMesh.visible = true; spearMesh.position.copy(p.pos); v2.copy(p.dir); if (p.state === 'stuck' && p.stuckT < .4) v2.y += Math.sin(p.stuckT * 55) * (.4 - p.stuckT) * .12;
    spearMesh.quaternion.setFromUnitVectors(FWD, v2.normalize());
    if (p.state === 'stuck') { glint += dt; const x = p.pos.x - p.dir.x * 1.2, y = p.pos.y - p.dir.y * 1.2, z = p.pos.z - p.dir.z * 1.2; F.add(x, y, z, x, y + 5.5, z, .46 + .2 * Math.sin(glint * 3.2), -.1); }
  }
  function tryPickupSpear(pos) {
    if (!combat.spear || spear.state !== 'stuck') return false;
    // In a giant: from below it, or from the giant's feet. High on a cliff: out of reach, it comes back by itself.
    const g = sp.giant; let ok = Math.hypot(pos.x - sp.pos.x, pos.z - sp.pos.z) <= PICKUP && (g || Math.abs(sp.pos.y - pos.y) < 3.5);
    if (g && !ok) ok = Math.hypot(pos.x - g.position.x, pos.z - g.position.z) - (g.radius || 0) <= PICKUP;
    if (!ok) return false;
    sp.on = false; combat.spear = null; spear.giant = null; events.emit('spear:picked', {}); return true;
  }

  /* ---- boulders ---- */
  const rockMat = new THREE.MeshStandardMaterial({ color: PALETTE.limestoneDark, flatShading: true, roughness: .95 }), rockGeo = rockGeometry();
  const boulders = Array.from({ length: 10 }, () => { const mesh = new THREE.Mesh(rockGeo, rockMat); mesh.castShadow = true; mesh.visible = false; group.add(mesh); return { on: false, mesh, pos: V(), prev: V(), vel: V(), axis: V(), t: 0, T: 0, r: BOULDER_RADIUS, damage: 0, attack: 'throw', giant: null, mark: null, skip: [], dust: 0 }; });
  function throwBoulder({ giant = null, origin, target, damage, knockback = GIANT_ACTIONS.throw.knockback, attack = 'throw' }) {
    let b = null; for (const q of boulders) if (!q.on) { b = q; break; } if (!b) { b = boulders[0]; for (const q of boulders) if (q.t > b.t) b = q; b.mark.cancel(); }
    const big = giant?.kind === 'king' ? 1.3 : 1; b.r = BOULDER_RADIUS * big; b.splash = SPLASH_RADIUS * (big > 1 ? 1.15 : 1);
    const ty = floorAt(target.x, target.z) + b.r * .5, d = Math.hypot(target.x - origin.x, target.z - origin.z), T = clamp(1.05 + d / 55, 1.1, 1.8), g = GRAVITY.boulder;
    b.on = true; b.t = 0; b.T = T; b.pos.copy(origin); b.vel.set((target.x - origin.x) / T, (ty - origin.y) / T + .5 * g * T, (target.z - origin.z) / T);
    b.axis.set(b.vel.z, (Math.random() - .5) * 8, -b.vel.x).normalize(); b.giant = giant; b.damage = damage ?? GIANT_ACTIONS.throw.damage * (KINDS[giant?.kind]?.damageMul ?? 1); b.dust = 0; b.knockback = knockback; b.attack = attack;
    b.skip.length = 0; for (const c of cols()) if (segCollider(c, origin.x, origin.y, origin.z, origin.x, origin.y, origin.z, b.r * .8) >= 0) b.skip.push(c); // the thrower may lean over a house
    b.mesh.scale.setScalar(b.r); b.mesh.visible = true; b.mesh.position.copy(b.pos); b.mark = vfx.marker(target.x, target.z, b.splash, T); events.emit('boulder:thrown', { giant }); return b;
  }
  function burst(b, onProp) {
    const p = b.pos, wet = !onProp && world.heightAt(p.x, p.z) < -.05, d = hero ? p.distanceTo(hero.position) : 99; b.on = b.mesh.visible = false; b.mark.cancel();
    if (wet) vfx.splash(p.x, p.z, 1); else { vfx.stone(p, b.r); if (onProp) vfx.dust(p.x, p.z, .6, p.y); else { vfx.dust(p.x, p.z, .8); vfx.dustRing(p.x, p.z, b.splash, 1); vfx.crack(p.x, p.z, b.splash * .95); } }
    events.emit('boulder:landed', { point: p.clone(), surface: wet ? 'water' : onProp ? 'prop' : 'ground' }); events.emit('camera:shake', { amount: clamp(.75 - d / 45, 0, .6) });
    if (!hero || hero.alive === false) return;
    const h = Math.hypot(hero.position.x - p.x, hero.position.z - p.z) - (hero.radius ?? .45); if (h > b.splash || Math.abs(hero.position.y - (p.y - b.r * .5)) > 3) return;
    v1.set(p.x, p.y + .15, p.z); v2.copy(hero.position); v2.y += 1.2;
    for (const c of cols()) if (!b.skip.includes(c) && segCollider(c, v1.x, v1.y, v1.z, v2.x, v2.y, v2.z) >= 0) return; // sheltered by cover
    const fall = clamp((h - b.splash * .45) / (b.splash * .55), 0, 1); // full force in the inner part, 55% at the edge
    if (hero.takeHit({ damage: b.damage * lerp(1, .55, fall), knockback: b.knockback * lerp(1, .6, fall), from: p.clone(), attack: b.attack })) heroStruckAt = clock;
  }
  function updateBoulders(dt) {
    for (const b of boulders) {
      if (!b.on) continue; const a = b.prev.copy(b.pos), p = b.pos, g = GRAVITY.boulder; b.t += dt;
      p.addScaledVector(b.vel, dt); p.y -= .5 * g * dt * dt; b.vel.y -= g * dt;
      let t = sweepWorld(a, p, b.r, floorAt, b.skip) ? hitW.t : 2, prop = hitW.kind === 'prop';
      // A direct hit on the hero, unless he is rolling through; then it flies on and lands behind him
      if (hero && hero.alive !== false && !hero.invulnerable) for (let i = 0; i < 2; i++) { const u = segSphere(a.x, a.y, a.z, p.x, p.y, p.z, hero.position.x, hero.position.y + .5 + i * .85, hero.position.z, b.r * .85 + .45); if (u >= 0 && u < t) { t = u; prop = true; } }
      if (t <= 1) { p.lerpVectors(a, p, t); burst(b, prop); continue; }
      if (b.t > 6) { b.on = b.mesh.visible = false; b.mark.cancel(); continue; }
      b.mesh.position.copy(p); b.mesh.rotateOnWorldAxis(b.axis, dt * 6.5);
      if ((b.dust += dt) > .05) { b.dust = 0; vfx.trailDust(p, b.vel); }
    }
  }

  /* ---- shock waves ---- */
  const waves = Array.from({ length: 6 }, () => ({ on: false, x: 0, z: 0, R: 0, max: 0, speed: 0, damage: 0, knockback: 0, attack: '', done: false, ahead: false, giant: null }));
  function shockwave({ x, z, maxRadius, speed, damage, knockback = GIANT_ACTIONS.stomp.knockback, attack = 'shockwave', giant = null }) {
    let w = waves.find(q => !q.on); if (!w) { w = waves[0]; for (const q of waves) if (q.R / q.max > w.R / w.max) w = q; }
    w.on = true; w.x = x; w.z = z; w.R = 0; w.max = maxRadius; w.speed = speed; w.damage = damage; w.knockback = knockback; w.attack = attack; w.giant = giant; w.done = !(damage > 0); // no damage: only for show
    vfx.waveCrack(x, z, maxRadius, maxRadius / speed); return w;
  }
  function updateWaves(dt) {
    for (let i = 0; i < waves.length; i++) {
      const w = waves[i]; if (!w.on) continue; w.R += w.speed * dt;
      if (hero && !w.done && hero.alive !== false) {
        const d = Math.hypot(hero.position.x - w.x, hero.position.z - w.z); // the front sweeps the whole disc, so being inside it means it has passed
        if (d <= Math.min(w.R, w.max)) {
          w.done = true; // one chance only, whether it lands or is dodged; the blow that made the wave does not count twice
          if (clock - heroStruckAt > .4) { if (hero.takeHit({ damage: w.damage, knockback: w.knockback, from: V().set(w.x, hero.position.y, w.z), attack: w.attack })) { heroStruckAt = clock; events.emit('camera:shake', { amount: .3 }); } }
        }
      }
      if (w.R >= w.max) { w.on = false; vfx.waveEnd(i); } else vfx.wave(i, w.x, w.z, w.R, w.R / w.max, dt);
    }
  }

  const combat = {
    vfx, spear: null, group, arrows, boulders, waves,
    setActors(h, g) { hero = h; giants = g || NONE; vfx.setHero(h); },
    setBystanders(f) { bystanders = f; }, get bystanders() { return bystanders?.() || NONE; },
    strikeGiants, strikeHero, fireArrow, throwSpear, tryPickupSpear, throwBoulder, shockwave,
    telegraph: o => vfx.telegraph(o),
    update(dt) { clock += dt; vfx.streaks.begin(); updateArrows(dt); updateSpear(dt); vfx.streaks.end(); updateBoulders(dt); updateWaves(dt); vfx.update(dt); },
    clear() {
      for (const a of arrows) { a.on = false; a.giant = null; } arrowMesh.count = 0;
      for (const b of boulders) { b.on = b.mesh.visible = false; b.giant = null; } for (const w of waves) { w.on = false; w.giant = null; }
      spearMesh.visible = false; vfx.clear(); heroStruckAt = -9; if (combat.spear) returnSpear(); // never leave the hero without it
    },
  };
  return combat;
}
