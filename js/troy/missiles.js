// Arrows of the archers on both sides: instanced, with gravity and swept hits. They pass through the archer's own side.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PALETTE, HUMAN_ACTIONS } from '../core/config.js';
import { GRAVITY, ballisticDir, segCollider, segSphere } from '../combat/combat.js';

const MAX = 48, STICK = 6, STICK_BODY = 3, POISE = 5, LIFE = 5;
const FWD = new THREE.Vector3(0, 0, 1), ONE = new THREE.Vector3(1, 1, 1), UP = new THREE.Vector3(0, 1, 0);
const V = () => new THREE.Vector3();

function arrowGeometry() { // tip at the origin, pointing along +z
  const paint = (g, hex) => {
    g = g.index ? g.toNonIndexed() : g; const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) c.toArray(a, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.deleteAttribute('uv'); return g;
  };
  const parts = [paint(new THREE.CylinderGeometry(.016, .016, .85, 5).rotateX(Math.PI / 2).translate(0, 0, -.48), PALETTE.linen),
    paint(new THREE.CylinderGeometry(.002, .04, .14, 4).rotateX(Math.PI / 2).translate(0, 0, -.06), PALETTE.bronze)];
  for (let i = 0; i < 3; i++) parts.push(paint(new THREE.PlaneGeometry(.08, .2).rotateX(Math.PI / 2).translate(.045, 0, -.8).rotateZ(i * Math.PI * 2 / 3), PALETTE.linen));
  return mergeGeometries(parts);
}

/** First t in 0..1 at which a->b comes within r of the upright axis at (x, z) between y0 and y1; -1 if never. */
function segUpright(a, b, x, z, r, y0, y1) {
  const dx = b.x - a.x, dz = b.z - a.z, mx = a.x - x, mz = a.z - z, A = dx * dx + dz * dz, C = mx * mx + mz * mz - r * r;
  let t = 0;
  if (C > 0) { if (A < 1e-9) return -1; const B = mx * dx + mz * dz, q = B * B - A * C; if (q < 0 || B >= 0) return -1; t = (-B - Math.sqrt(q)) / A; if (t > 1) return -1; }
  const y = a.y + (b.y - a.y) * t; return y >= y0 && y <= y1 ? t : -1;
}

export function createMissiles({ scene, world, events }) {
  const steel = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: .6, side: THREE.DoubleSide, emissive: 0x6b5a48, emissiveIntensity: .35 });
  const tail = new THREE.MeshBasicMaterial({ color: 0xffe2b8, transparent: true, opacity: .32, depthWrite: false, blending: THREE.AdditiveBlending });
  const mesh = new THREE.InstancedMesh(arrowGeometry(), steel, MAX);
  const trail = new THREE.InstancedMesh(new THREE.CylinderGeometry(.018, .001, 1, 4).rotateX(Math.PI / 2).translate(0, 0, -.5), tail, MAX);
  for (const m of [mesh, trail]) { m.frustumCulled = false; m.count = 0; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(m); }
  const pool = Array.from({ length: MAX }, () => ({ on: false, flying: false, pos: V(), prev: V(), vel: V(), dir: V(), from: V(), off: V(), dl: V(), t: 0, damage: 0, faction: '', by: null, body: null, sphere: null, dodged: false }));
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = V(); let cursor = 0;

  function shoot({ origin, target, speed = 30, damage = HUMAN_ACTIONS.shoot.damage, faction, by = null }) {
    let p = pool.find(a => !a.on); if (!p) { p = pool[cursor]; cursor = (cursor + 1) % MAX; }
    p.on = p.flying = true; p.pos.copy(origin); p.from.copy(origin); ballisticDir(origin, target, speed, GRAVITY.arrow, p.dir); p.vel.copy(p.dir).multiplyScalar(speed);
    p.t = 0; p.damage = damage; p.faction = faction; p.by = by; p.body = p.sphere = null; p.dodged = false;
    if (by) events.emit('soldier:arrow', { soldier: by });
    return p;
  }
  function fly(p, dt, hero, foes) {
    const a = p.prev.copy(p.pos), b = p.pos; p.t += dt;
    b.addScaledVector(p.vel, dt); b.y -= .5 * GRAVITY.arrow * dt * dt; p.vel.y -= GRAVITY.arrow * dt; p.dir.copy(p.vel).normalize();
    let t = 2, who = null, sphere = null;
    for (const c of world.colliders) { const u = segCollider(c, a.x, a.y, a.z, b.x, b.y, b.z); if (u >= 0 && u < t) t = u; }
    for (let i = 1; i <= 2; i++) { const u = i / 2, y = a.y + (b.y - a.y) * u, g = world.heightAt(a.x + (b.x - a.x) * u, a.z + (b.z - a.z) * u); if (y <= g) { const y0 = a.y - g; t = Math.min(t, y0 <= 0 ? 0 : u * y0 / (y0 - (y - g) + 1e-9)); break; } }
    const inHero = p.faction === 'trojan' && hero && hero.alive && !p.dodged ? segUpright(a, b, hero.position.x, hero.position.z, .36, hero.position.y, hero.position.y + (hero.height || 1.85)) : -1;
    if (inHero >= 0 && inHero < t) { t = inHero; who = hero; }
    for (const g of foes) {
      if (!g.alive || g.removed || Math.abs(g.position.x - b.x) > 3 || Math.abs(g.position.z - b.z) > 3) continue;
      for (const s of g.hitSpheres) { const u = segSphere(a.x, a.y, a.z, b.x, b.y, b.z, s.center.x, s.center.y, s.center.z, s.r); if (u >= 0 && u < t) { t = u; who = g; sphere = s; } }
    }
    if (t > 1) { if (p.t > LIFE) p.on = false; return; }
    if (who === hero && who) {
      const hit = hero.takeHit({ damage: p.damage, knockback: HUMAN_ACTIONS.shoot.knockback, from: p.from.clone(), attack: 'shoot' });
      if (hit) { p.on = false; events.emit('clash', { x: b.x, y: b.y, z: b.z, kind: 'flesh' }); } else p.dodged = true;   // it flies on
      return;
    }
    b.lerpVectors(a, b, t); p.t = 0; p.flying = false;
    if (who) {
      who.takeHit({ damage: p.damage, poise: POISE, part: sphere.part, point: b.clone(), dir: p.dir.clone(), weapon: 'bow', attack: 'shoot', by: p.by || p });
      b.addScaledVector(p.dir, .12); p.body = who; p.sphere = sphere;
      p.off.subVectors(b, sphere.center).applyAxisAngle(UP, -who.yaw); p.dl.copy(p.dir).applyAxisAngle(UP, -who.yaw);
    } else { events.emit('arrow:stuck', { point: b.clone(), surface: 'ground' }); b.addScaledVector(p.dir, .12); }
  }
  function update(dt, ctx = {}) {
    let n = 0, f = 0;
    for (const p of pool) {
      if (!p.on) continue;
      if (p.flying) fly(p, dt, ctx.hero, (p.faction === 'trojan' ? ctx.foes || ctx.greeks : ctx.trojans) || []);
      else {
        p.t += dt;
        if (p.body) { if (p.body.removed || p.t > STICK_BODY) p.on = false; else { p.pos.copy(p.off).applyAxisAngle(UP, p.body.yaw).add(p.sphere.center); p.dir.copy(p.dl).applyAxisAngle(UP, p.body.yaw); } }
        else if (p.t > STICK) p.on = false;
      }
      if (!p.on) continue;
      Q.setFromUnitVectors(FWD, p.dir); mesh.setMatrixAt(n++, M.compose(p.pos, Q, ONE));
      if (p.flying) trail.setMatrixAt(f++, M.compose(p.pos, Q, S.set(1, 1, Math.max(.01, Math.min(2.6, p.pos.distanceTo(p.from))))));
    }
    mesh.count = n; trail.count = f; if (n) mesh.instanceMatrix.needsUpdate = true; if (f) trail.instanceMatrix.needsUpdate = true;
  }
  return { shoot, update, clear() { for (const p of pool) p.on = false; mesh.count = trail.count = 0; }, get inFlight() { return pool.reduce((n, p) => n + (p.on && p.flying ? 1 : 0), 0); }, list: pool };
}
