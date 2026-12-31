// Fixed-step tests of the controller and camera. run() in the console returns a list of failed and passed checks.
import * as THREE from 'three';
import { createEvents } from '../js/core/events.js';
import { createInput } from '../js/core/input.js';
import { HERO, WEAPONS } from '../js/core/config.js';
import { insideCollider } from '../js/core/physics.js';
import { GRAVITY } from '../js/combat/combat.js';
import { createHero } from '../js/hero/hero.js';

const renderer = new THREE.WebGLRenderer({ antialias: true }); renderer.setSize(1280, 800); document.body.append(renderer.domElement);
const scene = new THREE.Scene(); scene.background = new THREE.Color(0xc98a6a);
const camera = new THREE.PerspectiveCamera(58, 1.6, 0.1, 900);
scene.add(new THREE.HemisphereLight(0xffffff, 0x665544, 2)); const sun = new THREE.DirectionalLight(0xffc080, 2); sun.position.set(-3, 4, 2); scene.add(sun);
const heightAt = (x, z) => 2 + 0.3 * Math.sin(x * 0.2) * Math.cos(z * 0.17) + (z < -40 ? (-40 - z) * 1.5 : 0) - (z > 28 ? (z - 28) * 0.25 : 0);
const world = { heightAt, isWalkable: (x, z) => heightAt(x, z) > -0.9 && z > -44 && Math.abs(x) < 80,
  colliders: [{ type: 'box', x: 14, z: 0, hx: 1, hz: 6, rot: 0.3, top: 9 }, { type: 'circle', x: -14, z: 0, r: 2, top: 8 }] };
{ const g = new THREE.PlaneGeometry(200, 200, 150, 150).rotateX(-Math.PI / 2), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, heightAt(p.getX(i), p.getZ(i))); g.computeVertexNormals();
  scene.add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0xd9b98a, flatShading: true })));
  const w = new THREE.Mesh(new THREE.PlaneGeometry(300, 300).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x17505a })); scene.add(w);
  const b = new THREE.Mesh(new THREE.BoxGeometry(2, 14, 12), new THREE.MeshStandardMaterial({ color: 0x9a8570 })); b.position.set(14, 2, 0); b.rotation.y = 0.3; scene.add(b); }

const events = createEvents(), input = createInput(renderer.domElement), log = [];
for (const n of ['hero:hit', 'hero:dodged', 'hero:died', 'hero:swing', 'hero:step', 'hero:roll', 'hero:draw', 'hero:shoot', 'hero:weapon', 'hero:drink', 'hero:lock', 'hero:noStamina', 'ui:toast'])
  events.on(n, p => log.push([n, p.attack || p.weapon || p.text || '']));
const root = new THREE.Group(); { const m = new THREE.Mesh(new THREE.CapsuleGeometry(0.3, 1.2), new THREE.MeshStandardMaterial({ color: 0x2b5c8f })); m.position.y = 0.92; root.add(m);
  const a = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 1), m.material); a.position.set(-0.35, 1.4, 0.5); root.add(a); }
const model = { root, setWeapon() {}, setSpearInHand() {}, setFlash() {}, animate(s) { model.s = s; }, getMuzzle: v => root.localToWorld(v.set(-0.35, 1.5, 0.5)) };
const shots = [], strikes = [];
const combat = { spear: null, setActors() {}, strikeGiants(o) { strikes.push([o.attack, o.dir.clone()]); return []; }, pick: false, tryPickupSpear() { return combat.pick; },
  fireArrow(o) { shots.push({ ...o, v: THREE.MathUtils.lerp(...WEAPONS.bow.speed, o.charge) }); }, throwSpear(o) { shots.push({ ...o, spear: true, v: THREE.MathUtils.lerp(...WEAPONS.spear.throw.speed, o.charge) }); } };
const hero = createHero({ scene, camera, world, input, combat, events, model });
const giants = []; combat.setActors(hero, giants);
function giant(x, z, height = 7, radius = 1.5) {
  const y = heightAt(x, z), g = { id: giants.length + 1, position: new THREE.Vector3(x, y, z), height, radius, alive: true, removed: false,
    hitSpheres: [{ part: 'torso', center: new THREE.Vector3(x, y + height * 0.55, z), r: height * 0.17 }, { part: 'head', center: new THREE.Vector3(x, y + height * 0.9, z), r: height * 0.09 }] };
  g.meshes = g.hitSpheres.map(s => { const m = new THREE.Mesh(new THREE.IcosahedronGeometry(s.r, 2), new THREE.MeshStandardMaterial({ color: 0xa9876a })); m.position.copy(s.center); scene.add(m); return m; });
  const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, height * 0.45), new THREE.MeshStandardMaterial({ color: 0xa9876a })); leg.position.set(x, y + height * 0.22, z); scene.add(leg); g.meshes.push(leg);
  giants.push(g); return g;
}
const DT = 1 / 60; let camBad = 0, minClear = 9;
function step(dt = DT) {
  hero.update(dt); input.endFrame(); const p = camera.position;
  minClear = Math.min(minClear, p.y - Math.max(heightAt(p.x, p.z), 0));
  if (p.y < heightAt(p.x, p.z) + 0.05 || p.y < 0.05 || insideCollider(world.colliders, p.x, p.y, p.z) || !isFinite(p.x + p.y + p.z)) camBad++;
}
const run = (s, each) => { for (let i = 0; i < Math.round(s * 60); i++) { each?.(i * DT); step(); } };
const tap = a => { input.down(a); step(); input.up(a); };
function reset(x = 0, z = -10, yaw = 0) {
  for (const a of ['attack', 'alt', 'roll', 'sprint', 'fwd', 'back', 'left', 'right']) input.up(a); input.clear(); input.enabled = true;
  for (const g of giants) g.meshes.forEach(m => scene.remove(m)); giants.length = 0;
  hero.god = false; hero.infiniteArrows = false; hero.respawn({ x, z, yaw }); hero.setWeapon('sword'); run(0.1); log.length = shots.length = strikes.length = 0;
}
const names = n => log.filter(l => l[0] === n).map(l => l[1]).join();
/** closest approach of the flown path to a point */
function miss(s, p) { const g = GRAVITY[s.v === undefined || s.spear ? 'spear' : 'arrow']; const q = s.origin.clone(), v = s.dir.clone().multiplyScalar(s.v); let b = 1e9; for (let i = 0; i < 4000; i++) { v.y -= g * 0.001; q.addScaledVector(v, 0.001); b = Math.min(b, q.distanceTo(p)); } return b; }
function crossPoint() { const o = new THREE.Vector3(), d = new THREE.Vector3();const f = hero.cameraYaw, p = hero.cameraPitch; o.copy(camera.position); d.set(Math.sin(f) * Math.cos(p), Math.sin(p), Math.cos(f) * Math.cos(p)); return { o, d }; }
function lookAtPoint(p) { for (let i = 0; i < 90; i++) { const { o } = crossPoint(), w = p.clone().sub(o); hero.cameraYaw = Math.atan2(w.x, w.z); hero.cameraPitch = Math.atan2(w.y, Math.hypot(w.x, w.z)); step(); } }

function test() {
  const out = [], ok = (n, c, v) => out.push(`${c ? 'ok  ' : 'FAIL'} ${n}: ${typeof v === 'number' ? v.toFixed(3) : v}`);
  // movement
  reset(); input.down('fwd'); let t90 = 0; run(0.6, t => { if (!t90 && Math.hypot(hero.velocity.x, hero.velocity.z) > 0.9 * HERO.run) t90 = t; });
  ok('run speed', Math.abs(model.s.speed - HERO.run) < 0.1, model.s.speed); ok('time to 90%', t90 < 0.25, t90); ok('forward is +z', hero.velocity.z > 6, hero.velocity.z);
  input.up('fwd'); input.down('right'); run(0.5); ok('right is -x at yaw 0', hero.velocity.x < -6, hero.velocity.x); ok('yaw follows', Math.abs(hero.yaw + Math.PI / 2) < 0.1, hero.yaw);
  input.up('right'); run(0.4); ok('stops', model.s.speed === 0, model.s.speed);
  { const r = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion); ok('screen right agrees', r.x < -0.9, r.x); }
  // mouse
  reset(); input.lookX = 100; input.lookY = -100; step(); ok('mouse right turns right', hero.cameraYaw < -0.2, hero.cameraYaw); ok('mouse up looks up', hero.cameraPitch > 0.05, hero.cameraPitch);
  // sprint and stamina
  reset(); input.down('fwd'); input.down('sprint'); run(1); ok('sprint', Math.abs(model.s.speed - HERO.sprint) < 0.2, model.s.speed); ok('sprint cost', hero.stamina < 91, hero.stamina);
  input.clear(); const s0 = hero.stamina; run(0.2); ok('regen waits', hero.stamina === s0, hero.stamina); run(1); ok('regen', hero.stamina > s0 + 5, hero.stamina);
  // combo
  reset(); run(1.9, t => { const f = Math.round(t * 60); if ([0, 12, 26].includes(f)) input.down('attack'); else input.up('attack'); }); ok('combo with buffering', names('hero:swing') === 'slash1,slash2,slash3', names('hero:swing'));
  ok('stamina spent then back', hero.stamina < 100, hero.stamina);
  reset(); tap('attack'); run(0.05); tap('roll'); run(0.1); const early = hero.action; run(0.1); ok('roll waits for the active part', early === 'slash1' && hero.action === 'roll', early + '>' + hero.action);
  reset(); tap('alt'); run(0.45); ok('hamstring', names('hero:swing') === 'hamstring', names('hero:swing')); ok('attackActive', hero.attackActive, hero.attackActive); run(0.5); ok('attackActive ends', !hero.attackActive, hero.attackActive);
  // lunge
  { reset(); const g = giant(0.6, -5.5); tap('attack'); run(0.5); const d = Math.hypot(hero.position.x - g.position.x, hero.position.z - g.position.z); ok('lunge stops short', d > g.radius + 0.75 && d < 4, d);
    const dir = strikes.at(-1)[1]; ok('steers at the giant', dir.dot(g.position.clone().sub(hero.position).setY(0).normalize()) > 0.98, strikes.length);
    input.down('fwd'); run(1.5); ok('blocked by the body', Math.hypot(hero.position.x - g.position.x, hero.position.z - g.position.z) > g.radius * 0.75 + 0.4, hero.position.z); }
  // roll
  reset(); hero.infiniteArrows = false; let x0 = hero.position.z, inv = 0, tt = 0; input.down('fwd'); tap('roll'); input.up('fwd'); while (hero.action === 'roll') { step(); tt++; if (hero.invulnerable) inv++; }
  ok('roll distance', hero.position.z - x0 > 4 && hero.position.z - x0 < 7, hero.position.z - x0); ok('i-frames', Math.abs(inv / 60 - 0.38) < 0.04, inv / 60);
  const hit = { damage: 20, knockback: 9, from: new THREE.Vector3(0, 2, 5), attack: 'slam' };
  reset(); tap('roll'); run(0.1); ok('dodge', hero.takeHit(hit) === false && names('hero:dodged') === 'slam', names('hero:dodged')); run(0.4); ok('vulnerable late in roll', hero.takeHit(hit), hero.hp);
  // hit during attack
  reset(); tap('attack'); run(0.08); x0 = hero.position.z; hero.takeHit(hit); strikes.length = 0; run(0.35); ok('hit stops the attack', strikes.length === 0 && hero.hp === 80, hero.hp); ok('knocked away', hero.position.z < x0 - 1, hero.position.z - x0); run(0.4); ok('recovers', hero.action === null, hero.action);
  // wine
  reset(); hero.takeHit({ ...hit, damage: 60 }); run(1); tap('drink'); run(0.4); const h0 = hero.hp; run(0.4); ok('wine heals midway', h0 === 40 && hero.hp === 85 && hero.wine === 4, hero.hp); run(1);
  hero.hp = 30; tap('drink'); run(0.3); hero.takeHit({ ...hit, damage: 5 }); run(1); ok('hit interrupts wine', hero.hp === 25 && hero.wine === 4, hero.hp);
  // bow at a giant's head
  { reset(); const g = giant(4, 22); tap('weapon3'); input.down('alt'); run(0.3); lookAtPoint(g.hitSpheres[1].center); input.down('attack'); run(1); ok('full draw', hero.draw === 1 && hero.aiming, hero.draw); ok('faces the view', Math.abs(hero.yaw - hero.cameraYaw) < 0.03, hero.yaw);
    input.up('attack'); step(); step(); const s = shots[0]; ok('arrow through the crosshair', s && s.charge === 1 && miss(s, g.hitSpheres[1].center) < g.hitSpheres[1].r, s ? miss(s, g.hitSpheres[1].center) : 'none'); ok('arrow used', hero.arrows === 39, hero.arrows);
    run(0.5); tap('attack'); run(0.5); ok('tap shoots weakly', shots.length === 2 && shots[1].charge < 0.1, shots[1]?.charge); ok('weak shot also hits', miss(shots[1], g.hitSpheres[1].center) < 1.2, miss(shots[1], g.hitSpheres[1].center)); input.up('alt'); }
  // spear at the ground
  { reset(); tap('weapon2'); input.down('alt'); run(0.3); const p = new THREE.Vector3(3, 0, 14); p.y = heightAt(p.x, p.z); lookAtPoint(p); input.up('alt'); run(0.4); const s = shots[0];
    ok('spear lands on the crosshair', s && miss(s, p) < 0.5, s ? miss(s, p) : 'none'); ok('spear gone', !hero.spearInHand && hero.weapon === 'spear', hero.weapon); run(0.4); tap('attack'); run(0.3); ok('falls back to the sword', hero.weapon === 'sword' && names('hero:swing') === 'slash1', hero.weapon);
    run(0.5); combat.pick = true; tap('interact'); step(); ok('pickup', hero.spearInHand && hero.weapon === 'spear' && hero.action === 'pickup', hero.action); combat.pick = false; run(0.6); tap('attack'); run(0.3); tap('attack'); run(0.6); ok('thrusts', names('hero:swing') === 'slash1,thrust1,thrust2', names('hero:swing'));
    hero.spearInHand = false; events.emit('spear:returned', {}); ok('returns', hero.spearInHand, hero.spearInHand); }
  // lock
  { reset(); const g = giant(6, 6, 10, 2.1), far = giant(-20, 20); tap('lock'); ok('locks the centre-most', hero.lockTarget === g, hero.lockTarget?.id); run(1.2);
    const n = p => p.clone().project(camera), a = n(hero.position.clone().setY(hero.position.y + 1)), b = n(g.hitSpheres[1].center); ok('both in frame', Math.abs(a.x) < 0.8 && Math.abs(a.y) < 1 && Math.abs(b.x) < 0.8 && Math.abs(b.y) < 1 && b.z < 1, `${a.y.toFixed(2)} ${b.y.toFixed(2)}`);
    input.down('left'); run(0.6); ok('strafes facing it', Math.abs(model.s.moveX) > 4 && Math.abs(model.s.moveZ) < 2.5, model.s.moveX); input.up('left'); g.alive = false; step(); ok('lock drops on death', hero.lockTarget === null, hero.lockTarget); }
  // switching
  reset(); tap('next'); step(); ok('wheel next', hero.weapon === 'spear', hero.weapon); tap('prev'); step(); ok('wheel prev', hero.weapon === 'sword', hero.weapon);
  // stamina floor
  reset(); hero.stamina = 5; tap('roll'); step(); ok('too tired', hero.action === null && log.some(l => l[0] === 'hero:noStamina'), log.length);
  // god
  hero.god = true; ok('god', !hero.takeHit(hit) && hero.hp === 100, hero.hp); hero.god = false;
  // death
  reset(); hero.takeHit({ ...hit, damage: 999 }); const y0 = hero.cameraYaw; tap('attack'); input.down('fwd'); run(3); ok('dead', !hero.alive && hero.action === 'die' && strikes.length === 0 && names('hero:died') === '' && log.some(l => l[0] === 'hero:died'), hero.action); ok('slow orbit', Math.abs(hero.cameraYaw - y0) > 0.2, hero.cameraYaw); ok('no second hit', !hero.takeHit(hit), 0);
  // camera everywhere, with random play
  reset(); camBad = 0; minClear = 9; giant(5, 0); giant(-3, 12, 10, 2.1); let seed = 7, jump = 0; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647, prev = new THREE.Vector3();
  const acts = ['fwd', 'back', 'left', 'right', 'sprint', 'roll', 'attack', 'alt', 'lock', 'weapon1', 'weapon2', 'weapon3', 'interact', 'drink'];
  hero.infiniteArrows = true;
  for (let i = 0; i < 9000; i++) { if (rnd() < 0.15) { const a = acts[Math.floor(rnd() * acts.length)]; rnd() < 0.55 ? input.down(a) : input.up(a); } if (rnd() < 0.3) { input.lookX = (rnd() - 0.5) * 200; input.lookY = (rnd() - 0.5) * 120; }
    if (rnd() < 0.004) hero.takeHit(hit); if (!hero.alive || i % 1500 === 0) hero.respawn({ x: (rnd() - 0.5) * 60, z: [-42, -10, 36, 8][i / 1500 & 3], yaw: rnd() * 6 }); if (rnd() < 0.002) hero.giveSpear(); step(0.004 + rnd() * 0.046); }
  ok('camera stays clear', camBad === 0, camBad); ok('lowest camera', minClear > 0.1, minClear); ok('random play finite', isFinite(hero.position.x + hero.yaw + hero.stamina), hero.stamina);
  return out;
}
Object.assign(window, { hero, input, giants, giant, reset, run, step, tap, test, camera, model, lookAtPoint, shots, THREE });
renderer.setAnimationLoop(() => renderer.render(scene, camera)); reset(); window.__ready = true;
