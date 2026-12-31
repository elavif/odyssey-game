import * as THREE from 'three';
import { createEvents } from './core/events.js';
import { createInput } from './core/input.js';
import { createTerrain } from './world/terrain.js';
import { createProps } from './world/props.js';
import { createHeroModel } from './hero/heroModel.js';
import { createHero } from './hero/hero.js';
import { createCombat } from './combat/combat.js';
import { createHud } from './ui/hud.js';
import { createAudio } from './ui/audio.js';
import { prewarmGiantModels } from './giants/giantModel.js';
import { createGame } from './game.js';

const canvas = document.getElementById('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
renderer.shadowMap.enabled = true;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(58, 1, 0.1, 1200);
scene.add(camera);

const events = createEvents();
const input = createInput(canvas);
const terrain = createTerrain({ scene, renderer });
const props = createProps({ scene, heightAt: terrain.heightAt });
const world = {
  heightAt: terrain.heightAt, isWalkable: terrain.isWalkable, setTime: terrain.setTime,
  colliders: [...terrain.colliders, ...props.colliders],
};
const combat = createCombat({ scene, world, camera, events });
const model = createHeroModel();
scene.add(model.root);
const hero = createHero({ scene, camera, world, input, combat, events, model });
const game = createGame({ scene, world, spawns: props.spawns, combat, events, hero });
combat.setActors(hero, game.giants);
const hud = createHud({ root: document.getElementById('ui'), camera, events });
const audio = createAudio({ events, camera });

let elapsed = 0, hitstop = 0, hadLock = false, deadFor = 0, deathShown = false;
events.on('time:hitstop', ({ duration }) => { hitstop = Math.max(hitstop, duration); });
events.on('ui:sensitivity', ({ value }) => { input.sensitivity = 0.0023 * value; });
events.on('hero:died', () => { deadFor = 0; deathShown = false; });

function play() { game.mode = 'play'; input.clear(); input.enabled = true; input.lock(); audio.unlock(); }
function pause(on) {
  if (on) { game.mode = 'pause'; input.enabled = false; input.clear(); input.unlock(); hud.showPause(true, () => pause(false)); }
  else { hud.showPause(false); play(); }
}
function sandboxPanel() {
  if (game.mode !== 'play') return;
  hud.toggleSandbox(game);
  if (hud.sandboxOpen) { input.enabled = false; input.clear(); input.unlock(); } else play();
}
document.addEventListener('pointerlockchange', () => {
  if (input.locked) hadLock = true;
  else if (hadLock) { hadLock = false; if (game.mode === 'play' && !hud.sandboxOpen && hero.alive) pause(true); }
});
canvas.addEventListener('mousedown', () => { if (game.mode === 'play' && !hud.sandboxOpen && !input.locked) input.lock(); });

function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
}
addEventListener('resize', resize); resize();

const blade0 = new THREE.Vector3(), blade1 = new THREE.Vector3();
/** One simulated frame. real = wall-clock seconds. */
function step(real) {
  real = Math.min(real, 0.05);
  if (input.pressed('sandbox')) sandboxPanel();
  if (input.pressed('pause')) { if (game.mode === 'play' && !hud.sandboxOpen) pause(true); else if (game.mode === 'pause') pause(false); }
  if (input.pressed('mute')) audio.setMuted(!audio.muted);

  const running = (game.mode === 'play' && !hud.sandboxOpen) || game.mode === 'dead';
  if (running) {
    let dt = real * (game.slowmo ? 0.35 : 1);
    if (hitstop > 0) { hitstop -= real; dt *= 0.06; }
    elapsed += dt;
    hero.update(dt);
    game.update(dt);
    combat.update(dt);
    model.getBlade(blade0, blade1);
    combat.vfx.updateTrail?.(blade0, blade1, !!hero.attackActive);
    if (!hero.alive) {
      deadFor += real;
      if (deadFor > 2.2 && !deathShown) {
        deathShown = true; game.mode = 'dead'; input.enabled = false; input.unlock();
        hud.showDeath(() => { game.restart(); play(); });
      }
    }
  } else {
    elapsed += real;
    if (game.mode === 'title') titleCamera(elapsed);
  }
  terrain.update(real, elapsed, hero.position);
  props.update(real, elapsed);
  hud.update(real, { hero, giants: game.giants, game });
  audio.update(real, { hero, giants: game.giants, game });
  input.endFrame();
}
function titleCamera(t) {
  const a = Math.sin(t * 0.05) * 0.35;
  camera.position.set(Math.sin(a) * 30 + 6, 11, 42 + Math.cos(a) * 8);
  camera.lookAt(0, 9, -40);
}

const params = new URLSearchParams(location.search);
prewarmGiantModels(); // build every giant body now, so adding one later does not stutter
game.restart();
hero.update(0.016); game.update(0.016);
if (params.has('test')) { game.mode = 'play'; input.enabled = true; }
else hud.showTitle(() => play());

let last = performance.now();
const manual = params.has('manual'); // automated tests drive step() themselves
renderer.setAnimationLoop(now => {
  const real = Math.max(0, (now - last) / 1000); last = now;
  if (!manual) step(real);
  renderer.render(scene, camera);
  window.__ready = true;
});
window.odyssey = { THREE, scene, camera, renderer, world, hero, game, combat, input, events, hud, audio, step, props, terrain, model,
  run(seconds, each) { for (let t = 0; t < seconds; t += 1 / 60) { each?.(t); step(1 / 60); } } };
