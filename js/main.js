import * as THREE from 'three';
import { createEvents } from './core/events.js';
import { createInput } from './core/input.js';
import { createHeroModel } from './hero/heroModel.js';
import { createHud } from './ui/hud.js';
import { createAudio } from './ui/audio.js';

const LEVELS = [
  { id: 'troy', name: 'Troy', place: 'The wooden horse', ready: true, text: 'The war has lasted ten years. Tonight you are hiding inside a great wooden horse with your best men, and the Trojans have pulled it into their city.' },
  { id: 'telepylos', name: 'Telepylos', place: 'The harbour of the giants', ready: true, text: 'On the way home your ships put in at a quiet harbour. The people who live there are the Laestrygonians, and they are giants.' },
];
const canvas = document.getElementById('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
renderer.shadowMap.enabled = true;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(58, 1, 0.1, 1200);
scene.add(camera);

const events = createEvents();
const input = createInput(canvas);
const hud = createHud({ root: document.getElementById('ui'), camera, events });
const audio = createAudio({ events, camera });

let level = null, model = null, mode = 'title', elapsed = 0, hitstop = 0, hadLock = false, deadFor = 0, deathShown = false;
events.on('time:hitstop', ({ duration }) => { hitstop = Math.max(hitstop, duration); });
events.on('ui:sensitivity', ({ value }) => { input.sensitivity = 0.0023 * value; });
events.on('hero:died', () => { deadFor = 0; deathShown = false; });
events.on('game:victory', () => { setMode('victory'); input.enabled = false; input.clear(); input.unlock(); });
events.on('game:resume', () => play());

function setMode(m) { mode = m; if (level) level.game.mode = m; }
const leave = () => location.reload(); // a clean start is the simplest way back to the title
function play() { setMode('play'); input.clear(); input.enabled = true; input.lock(); audio.unlock(); }
function pause(on) {
  if (on) { setMode('pause'); input.enabled = false; input.clear(); input.unlock(); hud.showPause(true, () => pause(false), leave); }
  else { hud.showPause(false); play(); }
}
function sandboxPanel() {
  if (mode !== 'play' || !level.heroFree) return;
  hud.toggleSandbox(level.game);
  if (hud.sandboxOpen) { input.enabled = false; input.clear(); input.unlock(); } else play();
}
document.addEventListener('pointerlockchange', () => {
  if (input.locked) hadLock = true;
  else if (hadLock) { hadLock = false; if (mode === 'play' && !hud.sandboxOpen && level.hero.alive) pause(true); }
});
canvas.addEventListener('mousedown', () => { if (mode === 'play' && !hud.sandboxOpen && !input.locked) input.lock(); });

function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
}
addEventListener('resize', resize); resize();

const frame = () => new Promise(r => setTimeout(r, 40));
/** Build a chapter. Its files are only fetched when it is chosen. */
async function load(id) {
  setMode('loading'); audio.unlock(); hud.showLoading?.(true); await frame();
  const mod = await import(`./levels/${id}.js`); await frame();
  model = createHeroModel(); scene.add(model.root);
  level = await mod.createLevel({ scene, renderer, camera, events, input, model, hud, audio });
  Object.assign(window.odyssey, { level, model, world: level.world, hero: level.hero, game: level.game, combat: level.combat, props: level.props, terrain: level.terrain });
  level.begin(); level.ambient(0.016, 0);
  renderer.compile(scene, camera); renderer.render(scene, camera);
  hud.showLoading?.(false);
}

const blade0 = new THREE.Vector3(), blade1 = new THREE.Vector3();
/** One simulated frame. real = wall-clock seconds. */
function step(real) {
  if (!level || mode === 'loading') { input.endFrame(); return; }
  const { hero, game, combat } = level;
  real = Math.min(real, 0.05);
  if (input.pressed('sandbox')) sandboxPanel();
  if (input.pressed('pause')) { if (mode === 'play' && !hud.sandboxOpen) pause(true); else if (mode === 'pause') pause(false); }
  if (input.pressed('mute')) audio.setMuted(!audio.muted);

  if ((mode === 'play' && !hud.sandboxOpen) || mode === 'dead') {
    let dt = real * (game.slowmo ? 0.35 : 1);
    if (hitstop > 0) { hitstop -= real; dt *= 0.06; }
    elapsed += dt;
    level.update(dt);
    model.getBlade(blade0, blade1);
    combat.vfx.updateTrail?.(blade0, blade1, level.heroFree && !!hero.attackActive);
    if (!hero.alive) {
      deadFor += real;
      if (deadFor > 2.2 && !deathShown) {
        deathShown = true; setMode('dead'); input.enabled = false; input.unlock();
        hud.showDeath(() => { level.restart(); play(); }, leave, level.deathText);
      }
    }
  } else elapsed += real;
  level.ambient(real, elapsed);
  const data = { hero, giants: level.enemies, greeks: level.greeks, game };
  hud.update(real, data);
  audio.update(real, data);
  input.endFrame();
}

const params = new URLSearchParams(location.search);
const manual = params.has('manual'); // automated tests drive step() themselves
for (const k of ['pointerdown', 'keydown']) addEventListener(k, () => { if (mode === 'title') audio.title(); }, { once: true }); // browsers allow sound only after a click or a key
window.odyssey = { THREE, scene, camera, renderer, input, events, hud, audio, step, load,
  get mode() { return mode; }, run(seconds, each) { for (let t = 0; t < seconds; t += 1 / 60) { each?.(t); step(1 / 60); } } };

let last = performance.now();
renderer.setAnimationLoop(now => {
  const real = Math.max(0, (now - last) / 1000); last = now;
  if (!manual) step(real);
  if (level && mode !== 'loading') renderer.render(scene, camera);
});

if (params.has('test')) { await load(params.get('level') || 'telepylos'); setMode('play'); input.enabled = true; window.__ready = true; }
else { hud.showTitle(async id => { input.lock(); await load(typeof id === 'string' ? id : 'telepylos'); play(); }, LEVELS); window.__ready = true; }
