import * as THREE from 'three';
import { clamp, damp, lerp, smooth, wrapAngle, castSegment, insideCollider } from '../core/physics.js';

const PITCH_MIN = -1.15, PITCH_MAX = 1.25, SKIN = 0.28, UP = new THREE.Vector3(0, 1, 0);

/** Over-the-shoulder camera. yaw/pitch are the view direction: forward = (sin yaw cos pitch, sin pitch, cos yaw cos pitch). */
export function createThirdPersonCamera({ camera, world, input, events }) {
  const pivot = new THREE.Vector3(), eye = new THREE.Vector3(), fwd = new THREE.Vector3(), side = new THREE.Vector3();
  const from = new THREE.Vector3(), to = new THREE.Vector3(), focus = new THREE.Vector3(), look = new THREE.Vector3();
  let dist = 5.2, blocked = 5.2, shoulder = 0.55, lift = 0, aim = 0, trauma = 0, time = 0, fov = 62, offYaw = 0, offPitch = 0, fresh = true;

  const free = (x, y, z) => y - SKIN >= Math.max(world.heightAt(x, z), 0) && !insideCollider(world.colliders, x, y - SKIN, z, SKIN);
  /** clear distance from a to b, refined so that it changes continuously from frame to frame */
  function clear(a, b) {
    const len = a.distanceTo(b); if (len < 1e-3) return 0;
    let lo = castSegment(world, a.x, a.y, a.z, b.x, b.y, b.z, SKIN), hi;
    if (lo === 1) { if (free(b.x, b.y, b.z)) return len; lo = 0; hi = 1; }   // only the water is in the way: search the whole path
    else hi = Math.min(1, lo + 1 / Math.max(1, Math.ceil(len / 0.35)));
    for (let i = 0; i < 7; i++) {
      const m = (lo + hi) / 2;
      if (free(lerp(a.x, b.x, m), lerp(a.y, b.y, m), lerp(a.z, b.z, m))) lo = m; else hi = m;
    }
    return lo * len;
  }
  /** middle of a giant's body, wherever its pose has put it */
  function chest(g, out) {
    const s = g.hitSpheres && g.hitSpheres.find(h => h.part === 'torso');
    if (s && s.center.lengthSq() > 0) return out.copy(s.center);
    return out.set(g.position.x, g.position.y + g.height * 0.55, g.position.z);
  }
  events.on('camera:shake', e => cam.shake(e.amount || 0));

  const cam = {
    yaw: 0, pitch: -0.12, eye, chest,
    shake(a) { trauma = Math.min(1, trauma + a); },
    snap(yaw) { cam.yaw = yaw; cam.pitch = -0.12; offYaw = offPitch = trauma = 0; fresh = true; },
    /** the ray through the crosshair, without shake */
    ray(o, d) { o.copy(eye); return cam.forward(d); },
    forward(d) { const c = Math.cos(cam.pitch); return d.set(Math.sin(cam.yaw) * c, Math.sin(cam.pitch), Math.cos(cam.yaw) * c); },

    /** v = {position, alive, aiming, zoom 0..1 (how far the aim view closes in), fovAim, sprint 0..1, target, giants} */
    update(dt, v) {
      time += dt;
      const live = input.enabled && v.alive, gain = input.sensitivity * lerp(1, 0.7, aim);
      const lx = live ? -input.lookX * gain : 0, ly = live ? -input.lookY * gain : 0;
      aim = damp(aim, v.zoom, 13, dt);

      let near = 0, tall = 7;                                       // how much a giant looms over the hero
      for (const g of v.giants) {
        if (!g.alive || g.removed) continue;
        const gap = Math.hypot(g.position.x - v.position.x, g.position.z - v.position.z) - g.radius;
        const n = smooth((15 - gap) / 11) * g.height / 7;
        if (n > near) { near = n; tall = g.height; }
      }
      if (v.target) near = Math.max(near, 0.45);

      if (!v.alive) {
        cam.yaw = wrapAngle(cam.yaw + 0.14 * dt); cam.pitch = damp(cam.pitch, -0.38, 1.5, dt);
      } else if (v.target) {
        // Aiming keeps the player's own offset so the crosshair can be placed on the head or a leg.
        chest(v.target, focus);
        offYaw = clamp(offYaw + lx, -0.7, 0.7); offPitch = clamp(offPitch + ly, -0.5, 0.6);
        if (!v.aiming) { offYaw = damp(offYaw, 0, 2.2, dt); offPitch = damp(offPitch, 0, 2.2, dt); }
        const o = aim > 0.4 ? eye : pivot, dx = focus.x - o.x, dz = focus.z - o.z, h = Math.hypot(dx, dz);
        const wantYaw = h > 0.6 ? Math.atan2(dx, dz) : cam.yaw;
        const full = Math.atan2(focus.y - o.y, Math.max(h, 1.5));
        const wantPitch = lerp(clamp(full * 0.6 - 0.1, -0.3, 0.42), clamp(full, -0.6, 0.95), smooth(aim));
        const k = 1 - Math.exp(-(v.aiming ? 14 : 8) * dt);
        cam.yaw = wrapAngle(cam.yaw + lx + wrapAngle(wantYaw + offYaw - cam.yaw - lx) * k);
        cam.pitch += ly + (wantPitch + offPitch - cam.pitch - ly) * k;
      } else {
        offYaw = offPitch = 0;
        cam.yaw = wrapAngle(cam.yaw + lx); cam.pitch += ly;
      }
      cam.pitch = clamp(cam.pitch, PITCH_MIN, PITCH_MAX);

      // Follow point
      const p = v.position, k = lerp(17, 45, aim);
      lift = damp(lift, v.alive ? near * lerp(1.0, 0.25, aim) : -0.6, 4, dt);
      const py = Math.max(p.y, -0.5) + 1.62 - 0.45 * (v.low || 0);
      if (fresh) { pivot.set(p.x, py, p.z); lift = 0; }
      pivot.x = damp(pivot.x, p.x, k, dt); pivot.z = damp(pivot.z, p.z, k, dt); pivot.y = damp(pivot.y, py, 12, dt);
      let back = lerp(5.0 + near * 2.6 * tall / 7, 2.75, aim) + v.sprint * 0.5 + (v.alive ? 0 : 1.8) - 0.9 * (v.low || 0) * (1 - aim);
      // A giant standing between the camera and the hero: come in front of it.
      const bx = -Math.sin(cam.yaw), bz = -Math.cos(cam.yaw); let crowded = false;
      for (const g of v.giants) {
        if (!g.alive || g.removed || g.human) continue;         // people are small enough to look past
        const gx = g.position.x - pivot.x, gz = g.position.z - pivot.z, along = gx * bx + gz * bz, R = g.radius * 0.95;
        const off2 = gx * gx + gz * gz - along * along; if (along < R || off2 > R * R) continue;
        const enter = Math.max(1.7, along - Math.sqrt(R * R - off2) - 0.2); if (enter < back) { back = enter; crowded = true; }
      }
      dist = fresh ? back : damp(dist, back, back < dist && (crowded || aim > 0.02) ? 12 : 4, dt);
      shoulder = damp(shoulder, v.alive ? lerp(0.55, 0.8, aim) : 0, 8, dt);

      // The boom dips less than the view, so looking up at a giant does not put the camera in the sand.
      cam.forward(fwd); side.set(-Math.cos(cam.yaw), 0, Math.sin(cam.yaw));
      const bp = cam.pitch > 0 ? cam.pitch * 0.35 : cam.pitch * 0.92, cp = Math.cos(bp);
      from.copy(pivot);
      if (insideCollider(world.colliders, from.x, from.y - SKIN, from.z, SKIN)) { from.x = p.x; from.z = p.z; }   // the lagging point cut a corner
      from.y = Math.max(from.y, Math.max(world.heightAt(from.x, from.z), 0) + SKIN + 0.05);
      to.copy(from).addScaledVector(side, shoulder); to.y += lift;
      const s = clear(from, to), sl = from.distanceTo(to);
      if (sl > 1e-3) from.lerp(to, s / sl);
      to.set(from.x - Math.sin(cam.yaw) * cp * dist, from.y - Math.sin(bp) * dist, from.z - Math.cos(cam.yaw) * cp * dist);
      const c = clear(from, to);
      blocked = fresh || c < blocked ? c : Math.min(c, damp(blocked, c, 5, dt));  // in at once, out gently
      eye.copy(from).lerp(to, dist > 1e-3 ? blocked / dist : 1);
      eye.y = Math.max(eye.y, world.heightAt(eye.x, eye.z) + SKIN, 0.25);
      fresh = false;

      // Lens and shake
      fov = damp(fov, lerp(62 + v.sprint * 9, v.fovAim, aim), 9, dt);
      if (Math.abs(camera.fov - fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }
      trauma = Math.max(0, trauma - 1.7 * dt);
      const q = trauma * trauma;
      camera.position.copy(eye);
      if (q > 1e-4) {
        camera.position.addScaledVector(side, noise(37, 1) * 0.16 * q); camera.position.y += noise(41, 4) * 0.16 * q;
        camera.position.y = Math.max(camera.position.y, world.heightAt(camera.position.x, camera.position.z) + 0.2, 0.2);
      }
      camera.up.copy(UP);
      look.copy(camera.position).add(fwd); camera.lookAt(look);
      if (q > 1e-4) { camera.rotateX(noise(33, 2) * 0.035 * q); camera.rotateY(noise(29, 5) * 0.035 * q); camera.rotateZ(noise(31, 8) * 0.045 * q); }
      camera.updateMatrixWorld();
    },
  };
  function noise(a, b) { return Math.sin(time * a + b) * 0.6 + Math.sin(time * a * 1.73 + b * 2.1) * 0.4; }
  return cam;
}
