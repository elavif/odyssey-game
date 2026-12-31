// The controller and camera with the real terrain, props, combat and models (whatever exists yet).
import * as THREE from 'three';
import { createEvents } from '../js/core/events.js';
import { createInput } from '../js/core/input.js';
import { insideCollider } from '../js/core/physics.js';
import { createTerrain } from '../js/world/terrain.js';
import { createCombat } from '../js/combat/combat.js';
import { createHero } from '../js/hero/hero.js';
const opt = (p, n) => import(p).then(m => m[n], () => null);
const createProps = await opt('../js/world/props.js', 'createProps'), createHeroModel = await opt('../js/hero/heroModel.js', 'createHeroModel'), createGiant = await opt('../js/giants/giant.js', 'createGiant');
const renderer = new THREE.WebGLRenderer({ antialias: true }); renderer.setSize(1280, 800); renderer.shadowMap.enabled = true; document.body.append(renderer.domElement);
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(58, 1.6, 0.1, 900), events = createEvents(), input = createInput(renderer.domElement);
const terrain = createTerrain({ scene, renderer }), props = createProps?.({ scene, heightAt: terrain.heightAt });
const world = { heightAt: terrain.heightAt, isWalkable: terrain.isWalkable, colliders: [...terrain.colliders, ...(props?.colliders || [])] };
const combat = createCombat({ scene, world, camera, events });
const root = new THREE.Group(); { const m = new THREE.Mesh(new THREE.CapsuleGeometry(0.3, 1.2), new THREE.MeshStandardMaterial({ color: 0x2b5c8f })); m.position.y = 0.92; root.add(m); }
const model = createHeroModel?.() || { root, setWeapon() {}, setSpearInHand() {}, setFlash() {}, animate() {}, getMuzzle: v => root.localToWorld(v.set(-0.35, 1.5, 0.5)) };
scene.add(model.root);
const hero = createHero({ scene, camera, world, input, combat, events, model }), giants = []; combat.setActors(hero, giants);
const log = []; for (const n of ['giant:hit', 'spear:stuck', 'spear:picked', 'spear:returned', 'arrow:stuck', 'hero:hit', 'hero:dodged', 'giant:died']) events.on(n, p => log.push(n + ':' + (p.part || p.surface || p.attack || '')));
let el = 0, camBad = 0, worst = [], maxJump = 0, ai = false; const prev = new THREE.Vector3(), ph = new THREE.Vector3();
function step(dt = 1 / 60) {
  hero.update(dt); if (ai) for (const g of giants) g.update(dt, hero, giants); combat.update(dt); input.endFrame(); el += dt; const p = camera.position;
  if (p.y < Math.max(terrain.heightAt(p.x, p.z), 0) + 0.05 || insideCollider(world.colliders, p.x, p.y, p.z)) { camBad++; if (worst.length < 20) worst.push([...p.toArray(), ...hero.position.toArray(), insideCollider(world.colliders, hero.position.x, hero.position.y + 1.3, hero.position.z, 0.28) ? 1 : 0].map(v => +v.toFixed(1)).join()); }
}
const run = (s, each) => { for (let i = 0; i < Math.round(s * 60); i++) { each?.(i / 60); step(); } }, tap = a => { input.down(a); step(); input.up(a); };
function reset(x = 0, z = 0, yaw = Math.PI) { input.clear(); input.enabled = true; hero.respawn({ x, z, yaw }); run(0.1); }
function giant(kind, x, z) { const g = createGiant({ scene, world, combat, events, kind, x, z, yaw: 0, seed: 3 }); giants.push(g); return g; }
/** wander everywhere, camera checks */
function soak(n = 12000) {
  let seed = 11; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647, acts = ['fwd', 'fwd', 'left', 'right', 'back', 'sprint', 'roll', 'attack', 'alt', 'weapon1', 'weapon2', 'weapon3', 'lock', 'interact']; camBad = 0; worst.length = 0;
  hero.infiniteArrows = true;
  for (let i = 0; i < n; i++) { if (i % 1000 === 0) { let x, z; do { x = (rnd() - 0.5) * 100; z = rnd() * 130 - 90; } while (!world.isWalkable(x, z)); reset(x, z, rnd() * 6); }
    if (rnd() < 0.12) { const a = acts[Math.floor(rnd() * acts.length)]; rnd() < 0.6 ? input.down(a) : input.up(a); } if (rnd() < 0.25) { input.lookX = (rnd() - 0.5) * 220; input.lookY = (rnd() - 0.5) * 120; } step(); }
  return { camBad, worst, pos: hero.position.toArray(), log: log.length };
}
Object.assign(window, { THREE, hero, input, giants, giant, reset, run, step, tap, soak, camera, combat, world, log, setAI: v => ai = v, have: [!!createProps, !!createHeroModel, !!createGiant] });
reset(); renderer.setAnimationLoop(() => { terrain.update(1 / 60, el, hero.position); props?.update(1 / 60, el); renderer.render(scene, camera); }); window.__ready = true;
