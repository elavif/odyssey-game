// The city of Troy at night: houses, wall and gate, palace, everything standing in the streets. The ground is drawn by atmosphere.js.
import * as THREE from 'three';
import { BASE, STREETS, DOORS, COVER, GATE, inStreets, heightAt } from './layout.js';
import { smooth, clamp } from '../core/physics.js';
import { CityKit, C, cityMaterials, buildMeshes } from './city-kit.js';
import * as P from './city-props.js';
import { buildHouses, DOOR } from './city-houses.js';
import * as M from './city-monuments.js';

/** meshes are cut up by place so that only what is near the view is drawn */
const region = (x, z) => z > 100 ? 'camp' : z < -168 ? 'height' : z > 71.9 ? 'outside' : (z > 26 ? 's' : z > -20 ? 'agora' : z > -60 ? 'main' : z > -100 ? 'market' : 'court') + (Math.abs(x) > 37 ? '' : x < 0 ? 'W' : 'E');

export function createCity({ scene, world }) {
  const K = new CityKit(1194), R = K.rng, group = new THREE.Group(), mats = cityMaterials(); group.name = 'city'; scene.add(group);
  { // light, small and window geometry needs no fine subdivision by place
    const b = K.bucket.bind(K); K.bucket = m => { const r = K.region; if (m === 'win' || m === 'glow') K.region = /camp|height/.test(r) ? 'far' : /court|market/.test(r) ? 'north' : 'south'; else if (m === 'cloth' || m === 'fine') K.region = /camp|height/.test(r) ? 'far' : /court/.test(r) ? 'court' : /market/.test(r) ? 'market' : /main/.test(r) ? 'main' : 'south'; else if (r === 'outside' || r === 's') K.region = r; const o = b(m); K.region = r; return o; };
  }
  const lots = buildHouses(K, region);
  M.buildWalls(K, region); M.buildPalace(K, region); M.buildHeight(K, region); M.buildCamp(K, region);
  for (const c of COVER) { K.region = region(c.x, c.z); K.at(c.x, heightAt(c.x, c.z), c.z, c.rot || 0, () => P.cover[c.kind](K, c)); }
  across(K, lots);
  let triangles = buildMeshes(K, mats, group);

  // ---- doors: one instanced leaf each, hinged on its left side, swinging into the house
  const D = new CityKit(5), w = DOOR.w, h = DOOR.h; for (let i = 0; i < 5; i++) D.box((i + 0.5) * w / 5, h / 2, 0, w / 5 - 0.012, h - 0.02, 0.06, 0xb08a66, { vary: 0.14 });
  for (const s of [-1, 1]) { for (const y of [0.35, 1.05, 1.78]) D.box(w / 2, y, s * 0.045, w * 0.94, 0.1, 0.035, 0x7a5a40); D.geo(new THREE.TorusGeometry(0.07, 0.016, 4, 9).translate(w - 0.17, 1.0, s * 0.075), 0xffc070); }
  const leaves = new THREE.InstancedMesh(D.build([...D.buckets.values()][0]), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }), DOORS.length); leaves.name = 'city:doors'; leaves.castShadow = false; leaves.receiveShadow = true; leaves.frustumCulled = false; group.add(leaves);
  const open = new Float32Array(DOORS.length), mtx = new THREE.Matrix4(), rot = new THREE.Matrix4(), col = new THREE.Color();
  function openDoor(i, v) {
    if (i < 0 || i >= DOORS.length) return; const d = DOORS[i], a = clamp(v, 0, 1); open[i] = a; const c = Math.cos(d.yaw), s = Math.sin(d.yaw), lx = -w / 2, lz = -0.11;
    mtx.makeTranslation(d.x + lx * c + lz * s, heightAt(d.x, d.z) + 0.02, d.z - lx * s + lz * c); mtx.multiply(rot.makeRotationY(d.yaw + smooth(a) * 1.5)); leaves.setMatrixAt(i, mtx); leaves.instanceMatrix.needsUpdate = true;
  }
  DOORS.forEach((d, i) => { openDoor(i, 0); leaves.setColorAt(i, col.set(R.pick([0xffffff, 0xe0a080, 0x9fc4c8, 0xd8c890, 0xc89a7a, 0xb8c89a]))); }); triangles += leaves.geometry.attributes.position.count / 3 * DOORS.length;

  // ---- the Scaean Gate
  const part = fn => { const k = new CityKit(9); fn(k); const m = new THREE.Mesh(k.build([...k.buckets.values()][0]), mats.solid); m.castShadow = m.receiveShadow = true; group.add(m); triangles += m.geometry.attributes.position.count / 3; return m; };
  const LW = 3.7, LH = 5.4, right = part(k => M.gateLeaf(k, LW, LH)), left = new THREE.Mesh(right.geometry, right.material); left.castShadow = left.receiveShadow = true; group.add(left); triangles += right.geometry.attributes.position.count / 3;
  right.position.set(3.72, BASE + 0.05, 69.5); left.position.set(-3.72, BASE + 0.05, 69.5);
  const bar = part(k => M.gateBar(k)), drum = part(k => P.winchDrum(k)); drum.position.set(GATE.winch.x, BASE + 1.44, GATE.winch.z); drum.scale.setScalar(1.25);
  let gate = -1; function setGate(v) {
    v = clamp(v, 0, 1); if (v === gate) return; gate = v; const lift = smooth(v / 0.28), a = smooth((v - 0.22) / 0.78) * 1.65;
    right.rotation.y = -a; left.rotation.y = Math.PI + a; bar.position.set(0, BASE + 1.62 + lift * 4.12, 69.22 - lift * 0.2); drum.rotation.x = -v * 14;   // the bar rises first, then the leaves swing in
  }
  setGate(0);
  return {
    group, lots, stats: { triangles, meshes: group.children.length }, setGate, openDoor, doorOpen: i => open[i],
    update(dt, elapsed) { mats.t.value = elapsed !== undefined ? elapsed : mats.t.value + dt; },
  };
}

/** washing, garlands of the feast and beams between the houses, well above everybody's head */
function across(K, lots) {
  const R = K.rng, wallAt = (x, z) => { const l = lots.find(l => x >= l.x0 && x <= l.x1 && z >= l.z0 && z <= l.z1); return l ? l.g + l.front : 0; };
  for (const s of STREETS) {
    if (!/Street|Lane|Alley|market(West|East)/.test(s.name)) continue; const alongZ = s.z1 - s.z0 > s.x1 - s.x0, a0 = alongZ ? s.z0 : s.x0, a1 = alongZ ? s.z1 : s.x1, p0 = alongZ ? s.x0 : s.z0, p1 = alongZ ? s.x1 : s.z1, wide = p1 - p0 > 7;
    let k = 0; for (let a = a0 + R.range(1.5, 3); a < a1 - 1; a += wide ? R.range(4.2, 6) : R.range(3.6, 6.5), k++) {
      const at = (p, da = 0) => alongZ ? [p, a + da] : [a + da, p], A = at(p0 - 0.3), B = at(p1 + 0.3); if (inStreets(...A) || inStreets(...B)) continue;
      const hA = wallAt(...A), hB = wallAt(...B), y = Math.min(hA, hB) - 0.35, clear = y - BASE; if (clear < 2.4) continue; const [ax, az] = at(p0), [bx, bz] = at(p1); K.region = region((ax + bx) / 2 || (k % 2 ? 1 : -1), (az + bz) / 2);
      const yy = Math.min(y, BASE + 5.6), kind = wide ? (k % 3 === 1 && clear > 4.7 ? 'wash' : 'garland') : R.pick(['wash', 'wash', 'beam', 'garland']), len = p1 - p0;
      if (kind === 'wash' && clear > 4.6) K.at((ax + bx) / 2, yy, (az + bz) / 2, alongZ ? 0 : Math.PI / 2, () => P.laundry(K, len, 0.25, yy - BASE - 3.45));
      else if (kind === 'beam' && clear > 3.4) { const q = Math.min(yy, BASE + 4.4); for (const o of [0, R.range(0.7, 1.1)]) { const u = at(p0 - 0.15, o), v = at(p1 + 0.15, o); K.pole(u[0], q, u[1], v[0], q, v[1], 0.11, 0.1, C.wood, { sides: 6 }); } const m = at(R.range(p0 + 1, p1 - 1), 0.4); K.at(m[0], q, m[1], 0, () => { K.pole(0, 0, 0, 0, -0.3, 0, 0.012, 0.012, C.black, { sides: 3 }); P.lamp(K, 0, -0.42, 0, 1.5, false); }); }
      else { const sag = wide ? 0.9 : 0.4, top = Math.max(yy, BASE + 3.35 + sag); if (top > Math.min(hA, hB) + 0.05) continue; P.garland(K, [ax, top, az], [bx, top, bz], sag, { step: 0.28 }); if (wide) for (const t of [0.25, 0.5, 0.75]) if (R() < 0.6) { const X = ax + (bx - ax) * t, Z = az + (bz - az) * t; if (top - sag > BASE + 3.75) P.lamp(K, X, top - sag * 4 * t * (1 - t) - 0.22, Z, 1.2, false); } }
    }
  }
}
