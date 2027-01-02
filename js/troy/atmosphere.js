// Night over Troy: ground, sky, moonlight, and the fires that spread as the city falls.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { FIRES, LAMPS, heightAt } from './layout.js';
import { createGround } from './atmosphere-ground.js';
import { makeNoise, makeSky, makeFlames, makeSmoke, makeEmbers, blockAt } from './atmosphere-fx.js';

const AZ = 36 * Math.PI / 180, EL = 47 * Math.PI / 180;       // moon: from the south, 36 degrees round to the west
const HALF = 40, MAP = 2048, LIGHTS = 6;
// one look per stage; everything in between is blended
const LOOKS = [
  { moon: 0xa3c0ff, moonI: 2.7, sky: 0x4f70d0, ground: 0x3a4470, hemiI: 1.25, fill: 0x5272d0, fillI: 0.45, fog: 0x101a38, near: 26, far: 330, glow: 0, env: 0.85, exposure: 1.1 },
  { moon: 0xa3bcf8, moonI: 2.4, sky: 0x5a66bc, ground: 0x5a4148, hemiI: 1.2, fill: 0xd06a3c, fillI: 0.45, fog: 0x1d1a30, near: 24, far: 310, glow: 0.4, env: 0.85, exposure: 1.08 },
  { moon: 0xa8b4dc, moonI: 1.6, sky: 0x705468, ground: 0x8c4a26, hemiI: 1.25, fill: 0xff7a2c, fillI: 1.05, fog: 0x32170f, near: 22, far: 270, glow: 1, env: 0.85, exposure: 1.05 },
].map(l => ({ ...l, moon: new THREE.Color(l.moon), sky: new THREE.Color(l.sky), ground: new THREE.Color(l.ground), fill: new THREE.Color(l.fill), fog: new THREE.Color(l.fog) }));

/** What the fires on the ground burn: braziers on tripods (size 1), a camp fire, heaps of beams from fallen balconies. */
function fuel() {
  const parts = [], M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3(), C = new THREE.Color();
  const add = (g, x, y, z, rx, ry, rz, color, stage) => { if (g.index) g = g.toNonIndexed(); g.applyMatrix4(M.compose(p.set(x, y, z), q.setFromEuler(e.set(rx, ry, rz, 'YXZ')), one)); C.set(color); const n = g.attributes.position.count, c = new Float32Array(n * 3), s = new Float32Array(n).fill(stage); for (let i = 0; i < n; i++) c.set([C.r, C.g, C.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.setAttribute('aStage', new THREE.BufferAttribute(s, 1)); g.deleteAttribute('uv'); parts.push(g); };
  FIRES.forEach((f, k) => {
    if (f.roof) return; const y = heightAt(f.x, f.z), S = f.size;
    if (S <= 1) { // the fire itself starts at the rim of the bowl
      add(new THREE.CylinderGeometry(0.46, 0.2, 0.3, 10), f.x, y + 1.0, f.z, 0, 0, 0, 0x6e4a26, 0); add(new THREE.CylinderGeometry(0.5, 0.47, 0.07, 10), f.x, y + 1.17, f.z, 0, 0, 0, 0x9a6a34, 0); add(new THREE.IcosahedronGeometry(0.36, 0), f.x, y + 1.08, f.z, 0.4, 0, 0, 0x2a1008, 0);
      for (let i = 0; i < 3; i++) { const a = i * 2.094 + k; add(new THREE.CylinderGeometry(0.035, 0.05, 1.12, 5), f.x + Math.sin(a) * 0.34, y + 0.52, f.z + Math.cos(a) * 0.34, -0.22, a, 0, 0x5a3c20, 0); }
    } else {
      const camp = f.stage === 0, n = camp ? 7 : 11;
      for (let i = 0; i < n; i++) { const a = i * 2.4 + k, l = S * (0.8 + 0.45 * ((i * 7) % 5) / 5); add(new THREE.BoxGeometry(0.13, 0.13, l), f.x + Math.sin(a) * S * 0.22, y + 0.1 + (i % 4) * 0.09, f.z + Math.cos(a) * S * 0.22, 0.28, a, i, i % 3 ? 0x2a1a12 : 0x4a2c1a, f.stage); }
      if (camp) for (let i = 0; i < 9; i++) { const a = i * 0.698; add(new THREE.DodecahedronGeometry(0.17 + (i % 3) * 0.03, 0), f.x + Math.sin(a) * 0.82, y + 0.08, f.z + Math.cos(a) * 0.82, i, a, 0, 0x7a7268, 0); }
      else for (let i = 0; i < 6; i++) { const a = i * 1.05 + k; add(new THREE.BoxGeometry(0.4, 0.22, 0.3), f.x + Math.sin(a) * S * 0.55, y + 0.08, f.z + Math.cos(a) * S * 0.55, i * 0.2, a, 0.2, i % 2 ? 0x8a5a3e : 0x6a5a4a, f.stage); }
    }
  });
  return mergeGeometries(parts);
}

export function createAtmosphere({ scene, renderer, world }) { // eslint-disable-line no-unused-vars
  renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const noise = makeNoise(), dir = new THREE.Vector3(-Math.sin(AZ) * Math.cos(EL), Math.sin(EL), Math.cos(AZ) * Math.cos(EL));
  const U = { t: { value: 0 }, uS: { value: new THREE.Vector3(1, 0, 0) }, uHide: { value: 1 }, uPx: { value: 800 }, uFocus: { value: new THREE.Vector3() }, uNoise: { value: noise }, uMoon: { value: dir }, uFog: { value: new THREE.Color() }, uGlow: { value: 0 }, uFlash: { value: 0 } };
  for (const f of FIRES) if (!f.roof && f.size <= 1) f.lift = 1.1; // flames of the braziers
  const root = new THREE.Group(); root.name = 'atmosphere'; scene.add(root);
  const ground = createGround(noise), sky = makeSky(U), flames = makeFlames(U), smoke = makeSmoke(U), embers = makeEmbers(U);
  const fuelMat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.85 });
  const grow = s => { s.uniforms.uS = U.uS; s.vertexShader = 'attribute float aStage; uniform vec3 uS;\n' + s.vertexShader.replace('#include <begin_vertex>', 'vec3 transformed=position; if((aStage<.5?1.:aStage<1.5?uS.y:uS.z)<.02) transformed.y=-50.;'); };
  fuelMat.onBeforeCompile = grow; const fuelMesh = new THREE.Mesh(fuel(), fuelMat); fuelMesh.receiveShadow = true; fuelMesh.name = 'troyFuel'; fuelMesh.frustumCulled = false;
  root.add(ground, sky, flames, smoke, embers, fuelMesh);

  const moon = new THREE.DirectionalLight(0xffffff, 1), hemi = new THREE.HemisphereLight(), fill = new THREE.DirectionalLight(0xffffff, 1);
  moon.castShadow = true; moon.shadow.mapSize.set(MAP, MAP); moon.shadow.bias = -0.0004; moon.shadow.normalBias = 0.05; moon.shadow.radius = 2;
  Object.assign(moon.shadow.camera, { left: -HALF, right: HALF, top: HALF, bottom: -HALF, near: 1, far: 170 }); moon.shadow.camera.updateProjectionMatrix();
  fill.position.set(0.55, 0.5, -0.75); root.add(moon, moon.target, hemi, fill, fill.target);
  scene.fog = new THREE.Fog(0, 1, 2); scene.background = new THREE.Color();

  // the lights of the fires: where each one shines from
  const hearths = FIRES.map((f, i) => {
    let { x, z } = f; const b = f.roof && blockAt(x, z); let y = heightAt(x, z) + (f.lift || 0.12) + f.size * 0.75;
    if (b) { // over the edge of the roof on the side of the nearest street, so that the street gets the light
      y = b.top + 1.6; let best = 1e9, bx = x, bz = z;
      for (const [px, pz] of [[b.x - b.hx - 1, z], [b.x + b.hx + 1, z], [x, b.z - b.hz - 1], [x, b.z + b.hz + 1]]) { const d = Math.hypot(px - x, pz - z); if (d < best && world.isWalkable(px, pz)) { best = d; bx = px; bz = pz; } }
      x = bx; z = bz;
    } else { // a little out into the street and up, so that the nearest wall is not burnt out
      y += 0.35; for (const [px, pz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (!world.isWalkable(x + px * 2, z + pz * 2)) { x -= px * 0.9; z -= pz * 0.9; }
    }
    return { x, y, z, stage: f.stage, power: b ? 80 + f.size * 18 : f.size <= 1 ? 30 : 11 * f.size * f.size, reach: b ? 46 : 18 + f.size * 7, seed: i * 1.73, score: 0, slot: null };
  });
  for (const [i, f] of LAMPS.entries()) hearths.push({ x: f.x, y: heightAt(f.x, f.z) + (f.big ? 2.2 : 2.1), z: f.z, stage: 0, lamp: f, power: f.big ? 30 : 16, reach: f.big ? 25 : 15, seed: i * 2.31, score: 0, slot: null });
  const lamps = Array.from({ length: LIGHTS }, () => { const l = new THREE.PointLight(0xff8a3c, 0, 30, 2); root.add(l); return { l, fire: null, level: 0, leaving: false }; });
  const order = [...hearths], byScore = (a, b) => b.score - a.score, grown = h => h.lamp ? (h.lamp.lit ? 1 : 0) : h.stage === 0 ? 1 : h.stage === 1 ? U.uS.value.y : U.uS.value.z;

  const f = new THREE.Vector3(), rx = new THREE.Vector3(0, 1, 0).cross(dir).normalize(), ry = new THREE.Vector3().crossVectors(dir, rx), col = new THREE.Color();
  let s = 0, target = 0, rate = 0.2, inside = 0, wantInside = false, flare = 0, think = 0;
  function placeMoon() { // whole texels only, so that shadow edges stand still
    const px = 2 * HALF / MAP, a = Math.round(f.dot(rx) / px) * px, b = Math.round(f.dot(ry) / px) * px, d = Math.round(f.dot(dir));
    moon.target.position.set(0, 0, 0).addScaledVector(rx, a).addScaledVector(ry, b).addScaledVector(dir, d); moon.position.copy(moon.target.position).addScaledVector(dir, 85); moon.target.updateMatrixWorld();
  }
  function look(elapsed) {
    const i = Math.min(1, Math.floor(s)), k = s - i, a = LOOKS[i], b = LOOKS[i + 1], mix = n => a[n] + (b[n] - a[n]) * k, open = 1 - inside, wave = Math.sin(elapsed * 6.1) * 0.5 + Math.sin(elapsed * 9.7 + 1) * 0.3 + Math.sin(elapsed * 2.3) * 0.4;
    U.uS.value.set(1, Math.min(1, s), Math.max(0, s - 1)); U.uGlow.value = mix('glow') * (1 + wave * 0.05);
    moon.color.lerpColors(a.moon, b.moon, k); moon.intensity = mix('moonI') * (1 - 0.88 * inside);
    hemi.color.lerpColors(a.sky, b.sky, k); hemi.groundColor.lerpColors(a.ground, b.ground, k); hemi.intensity = mix('hemiI') * (1 - 0.62 * inside) + flare * 0.7 * open;
    fill.color.lerpColors(a.fill, b.fill, k); if (flare > 0) fill.color.lerp(col.set(0xffa050), flare); fill.intensity = (mix('fillI') * (1 + wave * 0.12 * s * 0.5) + flare * 3.2) * (1 - 0.8 * inside);
    scene.fog.color.lerpColors(a.fog, b.fog, k); scene.fog.near = mix('near'); scene.fog.far = mix('far'); scene.background.copy(scene.fog.color); U.uFog.value.copy(scene.fog.color);
    scene.environmentIntensity = mix('env') * (1 - 0.6 * inside); renderer.toneMappingExposure = mix('exposure') * (1 + flare * 0.18); U.uFlash.value = flare * open;
  }
  function lampsUpdate(dt, elapsed) {
    if ((think -= dt) <= 0) {
      think = 0.25; for (const h of hearths) { const dx = h.x - f.x, dz = h.z - f.z; h.score = grown(h) < 0.02 ? 0 : h.power / (120 + dx * dx + dz * dz) * (h.slot ? 1.25 : 1); }
      order.sort(byScore);
      for (const p of lamps) if (p.fire) p.leaving = order.indexOf(p.fire) >= LIGHTS || p.fire.score === 0;
      for (const p of lamps) if (!p.fire) { const h = order.find(o => !o.slot && o.score > 0); if (h && order.indexOf(h) < LIGHTS) { p.fire = h; h.slot = p; p.level = 0; p.leaving = false; } }
    }
    for (const p of lamps) {
      const h = p.fire; if (!h) { p.l.intensity = 0; continue; }
      p.level += ((p.leaving ? 0 : 1) - p.level) * (1 - Math.exp(-dt * 5)); if (p.leaving && p.level < 0.02) { h.slot = null; p.fire = null; p.l.intensity = 0; think = 0; continue; }
      const e = elapsed, q = h.seed, w = Math.sin(e * 8.3 + q) * 0.09 + Math.sin(e * 13.7 + q * 3) * 0.07 + Math.sin(e * 3.1 + q * 5) * 0.09, big = h.power > 100 ? 0.5 : 0.09;
      p.l.position.set(h.x + Math.sin(e * 5.2 + q) * big, h.y + Math.sin(e * 6.7 + q * 2) * big, h.z + Math.sin(e * 4.3 + q * 4) * big); p.l.distance = h.reach;
      p.l.intensity = h.power * grown(h) * p.level * (0.92 + w) * (1 - inside); 
    }
  }
  // soft light and reflections for bronze: the sky itself, once, half way through its change
  { const pm = new THREE.PMREMGenerator(renderer), es = new THREE.Scene(); s = 0.5; look(0); renderer.toneMappingExposure = 1; root.remove(sky); es.add(sky); scene.environment = pm.fromScene(es, 0.03).texture; root.add(sky); pm.dispose(); s = 0; look(0); placeMoon(); }

  return {
    root, moon,
    update(dt, elapsed, focus) {
      if (focus) f.copy(focus);
      if (s !== target) s = s < target ? Math.min(target, s + dt * rate) : Math.max(target, s - dt * rate);
      inside += ((wantInside ? 1 : 0) - inside) * (1 - Math.exp(-dt * 4)); if (Math.abs(inside - (wantInside ? 1 : 0)) < 0.002) inside = wantInside ? 1 : 0;
      flare = flare < 0.01 ? 0 : flare * Math.exp(-dt * 3.2);
      U.t.value = elapsed; U.uFocus.value.copy(f); U.uPx.value = renderer.domElement.height * 0.5; U.uHide.value = 1;
      look(elapsed); placeMoon(); lampsUpdate(dt, elapsed);
    },
    /** instant = true jumps there (start of a level, checkpoints); otherwise the fires grow over about 5 seconds */
    setStage(n, instant = false) { target = Math.max(0, Math.min(2, n)); rate = Math.max(1, Math.abs(target - s)) / (target > s ? 5 : 1); if (instant) { s = target; think = 0; } },
    setInside(on, instant = false) { wantInside = !!on; if (instant) inside = on ? 1 : 0; },
    flash() { flare = 1; },
  };
}
