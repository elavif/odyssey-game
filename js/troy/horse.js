// The wooden horse of Troy. Outside: horse-body.js. Inside: horse-belly.js.
//
// INNER CLEARANCE for the crawling camera (floor = HORSE.floorY = 7.2, free space between the ribs, h = height above the floor):
//   h 0-0.3: |x| < 0.92 (spears, cloaks)   h 0.3-1.15: |x| < 1.22 (shields)   h 1.4: |x| < 1.15   h 1.6: |x| < 0.90   middle: h < 1.80
//   z from -3.85 to 10.5. Safe camera box: |x| <= 0.8, h 0.3 .. 1.6, z -3.75 .. 10.3.
// The lamp hangs at x 0.98, h 1.0-1.7, z 3.65 (halo only at |x| < 0.85). A beam across the hatch (z 9.2, h 1.65-1.78) carries the rope.
// The outer shell hides itself while the camera is in the tunnel, so both setXVisible(true) can stay on.
import * as THREE from 'three';
import { BASE, HORSE } from './layout.js';
import { Geo, V, grainTexture } from './horse-kit.js';
import { buildWood, buildBronze, buildSoft, HOLE } from './horse-body.js';
import { FLOOR, INSIDE, LAMP, bellyMaterial, bellyUniforms, buildBelly, buildDust, buildFx, makeSlits } from './horse-belly.js';

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), ease = t => t * t * (3 - 2 * t);

export function createHorse({ scene }) {
  const root = new THREE.Group(), body = new THREE.Group(), belly = new THREE.Group(); root.name = 'horse'; root.add(body, belly); scene.add(root);
  const U = bellyUniforms, map = grainTexture();
  // materials of the outside: the part above the hatch frame disappears for a camera in the tunnel
  const outer = (o, sway) => {
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, ...o });
    m.customProgramCacheKey = () => 'horse' + !!sway;
    m.onBeforeCompile = s => {
      s.uniforms.uTime = U.uTime;
      s.vertexShader = 'varying float vHy;\n' + (sway ? 'attribute vec4 aL; uniform float uTime;\n' : '') + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        vHy = position.y; ${sway ? 'float w = uTime * 1.3 + aL.y; transformed.x += aL.x * sin(w); transformed.z += aL.x * (.35 + .8 * sin(w * .73 + 1.));' : ''}`);
      s.fragmentShader = 'varying float vHy;\n' + s.fragmentShader.replace('void main() {', `void main() { if (vHy > 6.64 && ${INSIDE}) discard;`).replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * vec3(.075, .055, .05);'); // keeps the shaded side readable at night
    };
    return m;
  };
  const add = (g, fn, mat, parent, shadow = true) => { fn(g); const m = g.build(mat); m.castShadow = m.receiveShadow = shadow; m.matrixAutoUpdate = false; parent.add(m); return m; };
  const wood = outer({ map, roughness: 0.82 });
  add(new Geo(11), buildWood, wood, body);
  add(new Geo(12), buildBronze, outer({ roughness: 0.36, metalness: 0.45, emissive: 0x2a1605, emissiveIntensity: 0.6 }), body);
  add(new Geo(13, () => {}), buildSoft, outer({ roughness: 0.9, side: THREE.DoubleSide }, true), body);

  // hatch leaves, hinged along the long sides; they belong to both views
  const leafMat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, map, roughness: 0.85, emissive: 0x2a1c12, emissiveIntensity: 0.5 });
  const leaves = [-1, 1].map(s => {
    const g = new Geo(20 + s); const L = HOLE.z1 - HOLE.z0 - 0.06;
    for (let i = 0; i < 2; i++) g.box(-s * (0.15 + i * 0.295), 0, 0, 0.285, 0.07, L, i ? 0x94704a : 0x7f5f40);
    for (const z of [-0.6, 0.6]) { g.box(-s * 0.3, 0.06, z, 0.54, 0.06, 0.14, 0x4f3827); g.box(-s * 0.3, -0.055, z, 0.54, 0.05, 0.12, 0x4f3827); for (const x of [0.1, 0.27, 0.46]) for (const f of [-1, 1]) g.peg(V(-s * x, f * 0.085, z), V(0, f, 0), 0.024, 0xc88a42); g.box(-s * 0.02, -0.05, z, 0.1, 0.09, 0.2, 0xb07a3c); }
    const m = g.build(leafMat); m.position.set(s * 0.595, 6.78, (HOLE.z0 + HOLE.z1) / 2); m.castShadow = m.receiveShadow = true; root.add(m); return m;
  });

  // rope: a tube whose lower part is still a coil until it has unrolled
  const tie = FLOOR + 1.62, full = tie - BASE - 0.05 + 0.9, SEG = 120, SID = 6, ropeG = new THREE.CylinderGeometry(1, 1, 1, SID, SEG, true), rp = ropeG.attributes.position;
  const cols = new Float32Array(rp.count * 3), rc = new THREE.Color(); for (let i = 0; i < rp.count; i++) { rc.set(0xb79c6c).multiplyScalar((((i % (SID + 1)) + Math.floor(i / (SID + 1))) % 3 ? 1 : 0.72)); rc.toArray(cols, i * 3); } ropeG.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  const ropeM = new THREE.Mesh(ropeG, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95, emissive: 0x4a3420, emissiveIntensity: 0.8 })); ropeM.castShadow = true; ropeM.frustumCulled = false; root.add(ropeM);
  const RX = HORSE.hatch.x, RZ = HORSE.hatch.z, c = V(), t = V(), n = V(), b = V(), pt = (s, len, out) => { // s: metres from the tie
    const floorY = BASE + 0.05; if (s <= len) return out.set(RX, tie - s, RZ);
    const rest = full - len, k = s - len, onGround = tie - len <= floorY + 0.01, a = k / (onGround ? 0.22 : 0.17), r = onGround ? 0.12 + 0.16 * clamp(k / 0.9) : 0.17 + 0.05 * Math.sin(k * 1.7);
    return onGround ? out.set(RX + r - 0.12 + Math.cos(a) * r - r, floorY + 0.012 * a, RZ + Math.sin(a) * r) : out.set(RX + Math.sin(a) * r, tie - len - 0.02 - 0.05 * clamp(k) - r + Math.cos(a) * r, RZ + 0.12 * Math.sin(k * 2.9) * clamp(rest));
  };
  function layRope(len) {
    for (let i = 0; i <= SEG; i++) {
      const s = i / SEG * full, kn = Math.abs(((s + 0.1) % 0.55) - 0.275) < 0.045 ? 1.75 : 1, r = 0.036 * kn; pt(s, len, c); pt(Math.min(full + .05, s + 0.02), len, t).sub(c).normalize(); n.set(0, 0, 1).cross(t); if (n.lengthSq() < 0.01) n.set(1, 0, 0); n.normalize(); b.crossVectors(t, n);
      for (let k = 0; k <= SID; k++) { const a = k / SID * Math.PI * 2; rp.setXYZ(i * (SID + 1) + k, c.x + (n.x * Math.cos(a) + b.x * Math.sin(a)) * r, c.y + (n.y * Math.cos(a) + b.y * Math.sin(a)) * r, c.z + (n.z * Math.cos(a) + b.z * Math.sin(a)) * r); }
    }
    rp.needsUpdate = true;
  }

  // inside
  const gi = new Geo(31, () => {}), slits = makeSlits(gi.rng);
  add(gi, g => buildBelly(g, slits), bellyMaterial(), belly, false);
  const fx = new THREE.Group(); fx.add(buildFx(slits), buildDust(slits, gi.rng)); belly.add(fx); fx.children.forEach((m, i) => { m.renderOrder = 5 + i; });
  // one light that is always there (so that shaders never recompile); it lights the men, the wood has its light baked in
  const lamp = new THREE.PointLight(0xffa35c, 0, 9, 1.4); lamp.position.set(LAMP.x - 0.25, LAMP.y + 0.1, LAMP.z); root.add(lamp);

  let open = -1, inside = false, outside = true;
  const show = () => { body.visible = outside; fx.visible = inside; belly.visible = inside || (outside && open > 0.01); };
  function setHatch(v) {
    v = clamp(v); if (v === open) return; open = v;
    const a = ease(clamp(v / 0.75)), swing = a * 1.68 + Math.sin(clamp((v - 0.6) / 0.4) * Math.PI * 2) * 0.07 * (v > 0.6 ? 1 : 0);
    leaves.forEach((m, i) => { m.rotation.z = (i ? 1 : -1) * swing; });
    U.uHatch.value = ease(clamp(v * 1.3)); layRope(1.0 + (tie - BASE - 0.05 - 1.0) * ease(clamp((v - 0.35) / 0.65))); show();
  }
  setHatch(0);
  const slots = []; for (let i = 0; i < 11; i++) slots.push({ x: i % 2 ? 0.72 : -0.72, z: 7.7 - i * 0.95 });

  return {
    root, lamp,
    /** the hatch leaves and rope follow setHatch(0..1); the rope starts to fall at 0.35 */
    setHatch,
    setInteriorVisible(v) { inside = !!v; show(); },
    setExteriorVisible(v) { outside = !!v; show(); },
    /** flat floor, for any z in the tunnel */
    floorHeight: () => FLOOR,
    rope: { x: RX, z: RZ, top: tie, floor: FLOOR, bottom: BASE },
    /** 0 nearest the hatch; men lie with their heads towards it (yaw 0); odd numbers on the +x side; 11 places */
    slotFor(i) { return slots[Math.min(slots.length - 1, Math.max(0, i | 0))]; },
    update(dt, elapsed) {
      U.uTime.value = elapsed; const f = 0.9 + 0.07 * Math.sin(elapsed * 9.1) * Math.sin(elapsed * 3.7) + 0.05 * Math.sin(elapsed * 17.3 + 1); U.uLamp.value = f;
      lamp.intensity = inside ? 4 * f : 0;
    },
  };
}
