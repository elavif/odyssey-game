// Plays the opening with the real modules where they exist. adv(seconds) steps it; play(untilFn, max) holds W whenever that helps.
import * as THREE from 'three';
import { createEvents } from '../js/core/events.js'; import { createInput } from '../js/core/input.js';
import { createHeroModel } from '../js/hero/heroModel.js'; import { createHero } from '../js/hero/hero.js'; import { createCombat } from '../js/combat/combat.js';
import { createTroyWorld } from '../js/troy/layout.js'; import { createIntro } from '../js/troy/intro.js'; import { createHorse } from '../js/troy/horse.js'; import { createAtmosphere } from '../js/troy/atmosphere.js'; import { createHud } from '../js/ui/hud.js';
const opt = async (f, n) => { try { return (await import(f))[n]; } catch (e) { console.warn('missing', f, e.message); return null; } };
const createSoldierModel = await opt('../js/troy/soldierModel.js', 'createSoldierModel'), createCity = new URLSearchParams(location.search).has('nocity') ? null : await opt('../js/troy/city.js', 'createCity');
const renderer = new THREE.WebGLRenderer({ canvas: document.getElementById('view'), antialias: true, preserveDrawingBuffer: true }); renderer.setSize(innerWidth, innerHeight, false); renderer.shadowMap.enabled = true;
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(58, innerWidth / innerHeight, 0.1, 1200); scene.add(camera);
const events = createEvents(), input = createInput(renderer.domElement), world = createTroyWorld(), atmosphere = createAtmosphere({ scene, renderer, world }), city = createCity?.({ scene, world }), horse = createHorse({ scene });
const combat = createCombat({ scene, world, camera, events }), model = createHeroModel(), hero = createHero({ scene, camera, world, input, combat, events, model }), hud = createHud({ root: document.getElementById('ui'), camera, events });
combat.setActors(hero, []); const log = [], said = []; for (const n of ['intro:creak', 'intro:hatch', 'intro:land', 'intro:helen', 'intro:jab', 'intro:caught']) events.on(n, () => log.push([n, +T.toFixed(1)]));
const sub = hud.subtitle; hud.subtitle = o => { if (o) said.push(`${T.toFixed(1)} ${o.who}: ${o.text}`); sub(o); };
const stub = () => { const m = createHeroModel(), st = { ...{ speed: 0, moveX: 0, moveZ: 0, weapon: 'sword', aiming: false, aimPitch: 0, draw: 0, dead: false } }; return { root: m.root, animate(s, dt) { st.action = s.action; st.t = s.t; st.speed = st.moveZ = s.speed; st.elapsed = s.elapsed; m.animate(st, dt); } }; };
const intro = createIntro({ scene, camera, input, events, world, hero, heroModel: model, horse, atmosphere, hud, makeSoldier: (role, seed) => createSoldierModel ? createSoldierModel({ faction: 'greek', role, seed }) : stub() });
let T = 0, doneAt = null, jump = null, before = new THREE.Vector3(), bq = new THREE.Quaternion(); const game = { mode: 'play', levelId: 'troy', level: 1, kleos: 0, kleosNext: 100, kills: 0, wave: 0, sandbox: {} };
const D = 1 / 60; let worst = { cam: 0 }, minGap = 9;
const inTunnel = p => p.z > -3.75 && p.z < 10.3 && Math.abs(p.x) < 0.8 && p.y - 7.2 > 0.3 && p.y - 7.2 < 1.6;
function step() {
  T += D; before.copy(camera.position); bq.copy(camera.quaternion); const was = intro.active, mode = intro.hero.mode;
  if (intro.active) intro.update(D); else { hero.update(D); if (jump === null) jump = [before.distanceTo(camera.position), bq.angleTo(camera.quaternion)]; }
  if (intro.active) { if (['belly', 'edge'].includes(intro.hero.mode)) { if (!inTunnel(camera.position)) worst.outOfTunnel = camera.position.toArray(); } else if (mode === intro.hero.mode) worst.cam = Math.max(worst.cam, before.distanceTo(camera.position) / D);
    const P = [intro.hero, ...intro.people.filter(m => m.model.root.visible)]; for (let i = 0; i < P.length; i++) for (let j = 0; j < i; j++) { const d = Math.hypot(P[i].x - P[j].x, P[i].z - P[j].z, (P[i].y - P[j].y) * 0.6); if (d < minGap) { minGap = d; worst.pair = [P[i].name || 'hero', P[j].name || 'hero', +T.toFixed(1), +d.toFixed(2)]; } } }
  atmosphere.update(D, T, hero.position); city?.update(D, T, hero.position); horse.update(D, T); hud.update(D, { hero, giants: [], greeks: [], game }); input.endFrame();
}
const draw = () => { renderer.render(scene, camera); };
window.adv = (s, w) => { w ? input.down('fwd') : input.up('fwd'); for (let t = 0; t < s; t += D) step(); draw(); return state(); };
// a careful player: reacts after `slow` seconds. bad: 'late' | 'release' | 'run' (never stops) | 'stay' (never moves on) | 'listen' (crawls while the guard listens)
let bad = null, lastText = '', since = 0, eT = 0; window.fail = b => { bad = b; };
const showPrompt = hud.showPrompt; let pr = null; hud.showPrompt = o => { pr = o; showPrompt(o); };
function bot() { const t = pr?.text || ''; if (t !== lastText) { lastText = t; since = 0; } since += D; const ok = since > (window.slow || 0.35);
  let w = true, e = false; if (/Let go|listening/.test(t)) w = (!ok && !/listening/.test(t)) || bad === 'run' || (bad === 'listen' && /listening/.test(t)); if (/Move on/.test(t)) w = ok && bad !== 'stay';
  if (/cover his|holding/.test(t)) { e = ok && bad !== 'late'; if (e) eT += D; else if (/cover/.test(t)) eT = 0; if (bad === 'release' && eT > 1.5) e = false; }
  w ? input.down('fwd') : input.up('fwd'); e || (/holding/.test(t) && bad !== 'release') ? input.down('interact') : input.up('interact'); }
window.play = (until, max = 90) => { const t0 = T; while (T - t0 < max && !until()) { bot(); step(); } draw(); return state(); };
window.each = (sec, n) => { for (let i = 0; i < n; i++) { const t0 = T; play(() => T - t0 >= sec); snap(intro.stage); } };
window.state = () => ({ T: +T.toFixed(1), stage: intro.stage, mode: intro.hero.mode, z: +intro.hero.z.toFixed(2), y: +intro.hero.y.toFixed(2), men: intro.people.map(m => `${m.mode}:${m.z.toFixed(1)},${m.y.toFixed(1)}`).join(' '), active: intro.active, cam: camera.position.toArray().map(e => +e.toFixed(2)), worst, jump, minGap: +minGap.toFixed(2) });
Object.assign(window, { THREE, scene, camera, renderer, intro, hero, model, input, horse, atmosphere, hud, log, said, draw, look: (x, y) => { input.lookX = x; input.lookY = y; } });
input.enabled = true; document.querySelector('.title')?.remove(); hud.fade(0, 0);
atmosphere.setStage(0, true); intro.start(() => { doneAt = T; log.push(['done', +T.toFixed(1)]); }); document.head.insertAdjacentHTML('beforeend', '<style>*{transition:none!important}</style>'); hud.fade(0, 0); step(); draw(); window.__ready = true;
// contact sheet: snap(columns, index) copies the view into a tile, sheet() shows it
const sh = document.createElement('canvas'); sh.width = 1280; sh.height = 800; sh.style.cssText = 'position:fixed;inset:0;z-index:99;display:none'; document.body.append(sh); const cx = sh.getContext('2d'); let n = 0, cols = 3;
window.cols = c => { cols = c; }; window.snap = label => { draw(); const w = 1280 / cols, h = w * 0.625, x = n % cols * w, y = Math.floor(n / cols) * h; cx.drawImage(renderer.domElement, x, y, w, h); cx.fillStyle = '#fff'; cx.font = '12px sans-serif'; cx.fillText(`${label ?? ''} ${T.toFixed(1)}`, x + 6, y + 14); n++; }; window.sheet = () => { sh.style.display = 'block'; n = 0; };
