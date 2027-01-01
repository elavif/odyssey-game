// The opening of the Troy level, about 40 seconds: the men lie in the dark belly of the horse. Helen walks round it and calls them in
// the voices of their wives (Odyssey, book 4); a guard stabs up through the floor; then the hatch opens and they slide down a rope.
// W crawls, E covers Anticlus' mouth, K (held) skips. Whoever makes a mistake is caught, and the same beat starts again at once.
import * as THREE from 'three';
import { clamp, damp, lerp, smooth, wrapAngle } from '../core/physics.js';
import { CRAWL_STRIDE, CLIMB_STEP, ROPE_AHEAD, HUSH_MOUTH } from '../hero/heroModel.js';
import { BASE, HORSE, PLACES } from './layout.js';

const CRAWL_SPEED = 1.3, ROPE_SPEED = 2.1, MEN_ROPE = 3, MEN_CRAWL = 1.2, MAN_CRAWL = 0.6, MAN_CLIMB = 0.6 /* metres per cycle, as in soldierModel-poses.js; their rope runs through the root */, SKIP_TIME = 0.8;
const EDGE = 7.9;                        // where a crawling man stops: his hands are at the edge of the hatch (it begins at z 8.35)
const START_Z = 0.3, HELEN_Z = 2.7, LAST_Z = 5.5;
// The men lie along the walls and leave the middle free. spot: where they hide afterwards, in the shadow under the horse. `first`: down the rope before Odysseus.
const MEN = [
  { name: 'Epeius', role: 'spearman', seed: 11, z: 7.7, x: -0.84, first: true, spot: [1.75, 9.75], yaw: 0.5 }, { name: 'Menelaus', role: 'menelaus', seed: 18, z: 6.3, x: -0.84, first: true, spot: [-1.7, 9.9], yaw: -0.4 },
  { name: 'Anticlus', role: 'swordsman', seed: 25, z: 2.5, x: -0.5, spot: [1.3, 4.7], yaw: 0.4 }, { name: 'Diomedes', role: 'spearman', seed: 32, z: 1.5, x: 0.86, spot: [-2.2, 3.5], yaw: -1 },
  { name: 'Neoptolemus', role: 'swordsman', seed: 39, z: -2.3, x: -0.84, spot: [1.2, 2.2], yaw: 1.2 }, { name: 'Teucer', role: 'archer', seed: 46, z: -1.2, x: 0.8, spot: [-1.1, 1.6], yaw: -1.6 },
];
// Lines: [who, words, seconds, pause before]
const DARK = [['Odysseus', 'We are inside Troy, hidden in the wooden horse they took for a gift. Until we reach the hatch, not a sound.', 4.4, 0.9]];
const HELEN = [['A woman outside', 'Who is in there? Diomedes? It is your wife. Come out to me.', 2.7, 0.4], ['Odysseus', 'It is Helen. She copies the voices of our wives. Do not answer.', 2.6, 0.2], ['Helen', 'Anticlus, my love. I have waited ten years. Say one word to me.', 2.6, 0.2], ['Anticlus', 'It is her voice. I must...', 1.6, 0]];
const ANSWER_AT = 8.9, ANSWER_TIME = 1.6, HOLD = 4, GRACE = 0.3, SURGES = [1.1, 2.7];
const GUARD = [['Trojan guard', 'I still say there is someone in there. Give me a spear.', 2.2, 0.3]];
const JABS = [ // seconds from the start of the beat to the blow; ahead: the point comes up before his face, under: below him
  { at: 3.0, warn: 1.35, kind: 'ahead' }, { at: 5.85, warn: 1.55, kind: 'under' }, { at: 8.3, warn: 1.35, kind: 'ahead' },
];
const LISTEN = [8.8, 10.5];              // he holds his breath and listens
const AWAY = [['Trojan guard', 'Nothing. Only wood.', 1.5, 0.2]];
const LANDED = [['Odysseus', 'Stay here in the shadow. I will go alone, open the gate, and let our army in.', 3.6, 0.3]];
const CAUGHT = { voice: 'Anticlus answered, and the Trojans heard him.', spear: 'The spear found Odysseus.', noise: 'The guard was listening, and he heard Odysseus move.' };

export function createIntro({ scene, camera, input, events, world, hero, heroModel, horse, atmosphere, hud, makeSoldier }) {
  const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), landing = PLACES.heroLanding;
  const FL = horse?.floorHeight?.(0) ?? HORSE.floorY, rope = () => horse?.rope || { x: HORSE.hatch.x, z: HORSE.hatch.z };
  const call = (o, f, ...a) => o?.[f]?.(...a);
  const torch = new THREE.PointLight(0xff8c3c, 0, 9, 1.6); torch.position.set(0, -50, 0); scene.add(torch); // always in the scene, so that switching it on never recompiles materials
  const blades = torchBlades(), spears = stabbingSpears(FL); scene.add(blades.mesh, spears.root);

  const H = { mode: 'belly', z: START_Z, y: 0, x: 0, yaw: 0, v: 0, ph: 0, k: 0 };
  const pose = { speed: 0, moveX: 0, moveZ: 0, action: 'crawl', t: 0, weapon: 'sword', aiming: false, aimPitch: 0, draw: 0, dead: false, elapsed: 0, sneak: 0 };
  let men = [], active = false, done = null, time = 0, talk = [], line = 0, stage = 'dark', stageT = 0, hatch = 0, skipHold = 0, shown = '', ropeUser = null, landT = 0, idle = 0;
  let heartT = 0, heartRate = 1, beat = 0, shake = 0, held = 0, loose = 0, answer = '', jab = 0, jabZ = 0, struck = false, noise = 0, reason = '', retry = '', fails = 0;
  const cam = { pos: V(), look: V(), yaw: 0, pitch: 0, k: 0, mode: '' }, end = { pos: V(), quat: new THREE.Quaternion(), fov: 62 }, wantP = V(), wantL = V(), q0 = new THREE.Quaternion(), m4 = new THREE.Matrix4(), UP = V(0, 1, 0);
  // Outside: one shot. From the east, the moon over the roofs beside the horse; then round the hind leg to the usual place behind the hero.
  const path = new THREE.CatmullRomCurve3([V(6.6, 1.5, 11.4), V(5.6, 1.7, 10), V(5.1, 2, 7.8), V(3.6, 2.5, 5.2), V(-0.55, 3.17, 4.23)], false, 'centripetal');
  let note = null, plain = null; // the small reminder of the key that skips, and the line on black after being caught
  if (typeof document !== 'undefined') { note = document.createElement('div'); note.className = 'intro-skip'; note.style.cssText = 'position:absolute;right:1.6rem;bottom:3.6vh;color:#e9dcc0;opacity:.6;font-size:.95rem;pointer-events:none;display:none'; (document.getElementById('ui') || document.body).append(note);
    plain = document.createElement('div'); plain.style.cssText = 'position:absolute;left:0;right:0;top:46%;text-align:center;color:#e9dcc0;font-size:1.5rem;pointer-events:none;display:none'; note.parentNode.append(plain); }

  const intro = { get active() { return active; }, men: [], start, skip, update, get stage() { return stage; }, get hero() { return H; }, get people() { return men; }, get fails() { return fails; }, get jabs() { return { n: jab, z: jabZ, struck }; } };

  function start(onDone) {
    if (active) cleanUp();
    done = onDone; active = true; time = skipHold = idle = fails = heartT = shake = 0; shown = ''; intro.men = []; probeEndPose();
    pose.weapon = hero.weapon || 'sword'; heroModel.setSpearInHand(false); // it would stand in the way in here; he has it again outside
    men = MEN.map((m, i) => { const model = makeSoldier(m.role, m.seed); scene.add(model.root); return { ...m, i, model, home: [m.x, m.z], yawEnd: m.yaw, s: { speed: 0, moveX: 0, moveZ: 0, turn: 0, action: 'crawl', t: 0, guard: 0, aimPitch: 0, draw: 0, alert: 0.6, elapsed: i * 3.1 } }; });
    call(horse, 'setInteriorVisible', true); call(horse, 'setExteriorVisible', false); call(atmosphere, 'setInside', true, true); call(hud, 'setMode', 'intro');
    begin('dark'); call(hud, 'fade', 1, 0); call(hud, 'fade', 0, 3.5); if (note) { note.style.display = 'block'; note.textContent = 'K: hold to skip'; }
    // put Anticlus where the hand of Odysseus will find his mouth
    const a = men[2], head = a.model.hitSpheres?.find(h => h.part === 'head'); if (head) { a.model.root.updateMatrixWorld(true); a.model.updateHitSpheres(); a.home[1] = HELEN_Z + HUSH_MOUTH[2] - (head.center.z + 0.1 - a.z); a.home[0] = HUSH_MOUTH[0] - 0.02; a.z = a.home[1]; a.x = a.home[0]; }
  }

  /** Where hero.js will put its camera after respawn(): ask it once, unseen, so that the hand-over does not jump. */
  function probeEndPose() {
    const on = input.enabled; input.enabled = false; hero.respawn(landing); hero.update(1e-4); input.enabled = on;
    camera.updateMatrixWorld(); end.pos.copy(camera.position); end.quat.copy(camera.quaternion); end.fov = camera.fov; path.points[path.points.length - 1].copy(end.pos); path.updateArcLengths();
  }

  /** Every beat can be started on its own: this is what happens after being caught. */
  function begin(name) {
    go(name); held = loose = noise = jab = 0; answer = ''; struck = false; hatch = 0; ropeUser = null; landT = 0; reason = ''; spears.hide(); torch.intensity = 0; blades.set(torch.position, 0); drift(0);
    Object.assign(H, { mode: 'belly', x: 0, z: name === 'dark' ? START_Z : HELEN_Z, y: FL, yaw: 0, v: 0, ph: 0.25, k: 0 }); pose.action = 'crawl'; pose.sneak = 0;
    for (const m of men) Object.assign(m, { x: m.home[0], z: m.home[1], y: FL, yaw: -m.home[0] * 0.15, act: 'crawl', ph: (m.i * 0.37) % 1, v: 0, speed: 0, mode: 'belly', k: 0, jolt: 0 });
    if (name === 'guard') men[2].x = -0.8;
    call(horse, 'setHatch', 0); say(name === 'dark' ? DARK : name === 'helen' ? HELEN : GUARD); cam.yaw = cam.pitch = 0; cam.mode = ''; placeHero(0); for (const m of men) placeMan(m, 0);
  }

  function tell(text) { if (plain) { plain.style.display = text ? 'block' : 'none'; plain.textContent = text || ''; } }
  // ---- talking
  function say(lines) { talk = lines.map(l => ({ who: l[0], text: l[1], time: l[2], wait: l[3] })); line = 0; }
  function runTalk(dt) {
    const l = talk[line]; if (!l) return;
    if (!l.said) { if ((l.wait -= dt) > 0) return; l.said = true; call(hud, 'subtitle', { who: l.who, text: l.text, time: l.time }); if (stage === 'helen' && line !== 1 && line !== 3) { drift(line ? 1 : -1); events.emit('intro:helen', { side: line ? 1 : -1 }); } else { drift(0); events.emit('intro:whisper', { who: l.who }); } }
    l.time -= dt; if (l.time <= 0) line++;
  }
  /** her words stand on the side where she is walking */
  function drift(side) { const e = typeof document !== 'undefined' && document.querySelector('.story .subtitle'); if (e) { e.style.transition = ''; e.style.translate = side ? `${side * 15}vw` : ''; } }
  function prompt(key, text, progress) {
    const id = key ? `${key}|${text}|${progress === undefined ? '' : Math.round(progress * 60)}` : ''; if (id === shown) return; shown = id;
    call(hud, 'showPrompt', key ? { key, text, progress } : null);
  }
  function go(name) { stage = name; stageT = 0; }

  // ---- the way over the edge of the hatch: feet first out of the crawl, then down until the floor is above his head
  function overEdge(o, k, ahead) { const r = rope(); o.z = lerp(EDGE, r.z - ahead, smooth(k / 0.72)); o.x = lerp(o.x, r.x, smooth(k * 2)); o.y = FL - smooth((k - 0.26) / 0.74); }

  // ---- the other men
  function updateMan(m, dt) {
    m.s.elapsed += dt; m.speed = 0;
    if (m.mode === 'belly') {
      if (m.first && stage === 'leaving' && hatch > 0.55 && !men.some(o => o.first && o.i < m.i && o.mode === 'belly')) {
        const d = Math.min(MEN_CRAWL * dt, EDGE - m.z); m.z += d; m.ph += d / MAN_CRAWL; m.x -= clamp(m.x, -0.9 * dt, 0.9 * dt);
        if (d < 1e-4 && !ropeUser) { m.mode = 'edge'; m.k = 0; m.act = 'climb'; ropeUser = m; }
      }
      if (m.name === 'Anticlus') {
        const fight = pose.action === 'hush' ? struggle() : 0; m.jolt = fight * 0.03; m.yaw = damp(m.yaw, pose.action === 'hush' ? 0.12 * Math.sin(time * 9) * fight : stage === 'helen' && stageT > 6 ? -0.25 : 0.05, 8, dt);
        if (stage === 'guard') m.x = damp(m.x, -0.8, 2, dt);
      }
    } else if (m.mode === 'edge') { m.k = Math.min(1, m.k + dt / 0.75); overEdge(m, m.k, 0); m.ph += dt * 0.6; if (m.k === 1) m.mode = 'rope'; }
    else if (m.mode === 'rope') {
      m.y -= MEN_ROPE * dt; m.ph += MEN_ROPE * dt / MAN_CLIMB; if (m.y < FL - 2.6 && ropeUser === m) ropeUser = null;
      const g = world.heightAt(m.x, m.z); if (m.y <= g) { m.y = g; m.mode = 'walk'; m.act = null; }
    } else if (m.mode === 'walk') {
      const dx = m.spot[0] - m.x, dz = m.spot[1] - m.z, d = Math.hypot(dx, dz), sp = 2 * smooth(d / 0.7 + 0.1);
      if (d < 0.06) { m.mode = 'ground'; m.act = 'downed'; } else { m.x += dx / d * Math.min(d, sp * dt); m.z += dz / d * Math.min(d, sp * dt); m.speed = sp; m.yaw += clamp(wrapAngle(Math.atan2(dx, dz) - m.yaw), -7 * dt, 7 * dt); }
      m.y = world.heightAt(m.x, m.z);
    } else { m.ph += dt / 5; m.yaw += clamp(wrapAngle(m.yawEnd - m.yaw), -3 * dt, 3 * dt); } // on one knee in the shadow
    placeMan(m, dt);
  }
  function placeMan(m, dt) {
    const s = m.s, j = m.jolt || 0; s.action = m.act; s.t = m.act ? m.ph - Math.floor(m.ph) : 0; s.speed = s.moveZ = m.speed;
    m.model.root.position.set(m.x + j * Math.sin(time * 19), m.y + j * 0.4 * Math.abs(Math.sin(time * 13)), m.z + j * Math.sin(time * 15 + 1)); m.model.root.rotation.y = m.yaw; m.model.animate(s, dt);
  }

  // ---- the hero
  const struggle = () => { let k = 0.35; for (const a of SURGES) k = Math.max(k, smooth((held - a + 0.25) / 0.25) * smooth((a + 0.9 - held) / 0.3)); return k; };
  function mayCrawl() {
    if (stage === 'dark') return stageT > 3.2 ? HELEN_Z : 0;
    if (stage === 'guard') return stageT > 1.4 ? LAST_Z : 0;
    return stage === 'leaving' && hatch > 0.5 ? (ropeUser || men.some(m => m.first && m.mode === 'belly') ? (men[1].mode === 'belly' ? LAST_Z : EDGE - 1.15) : EDGE) : 0;
  }
  function updateHero(dt) {
    const w = input.held('fwd');
    if (H.mode === 'belly') {
      const limit = mayCrawl(), want = w && H.z < limit - 0.01 ? CRAWL_SPEED : 0;
      H.v = damp(H.v, want, want ? 7 : 12, dt); const d = Math.min(H.v * dt, Math.max(0, limit - H.z)); H.z += d; H.ph += d / CRAWL_STRIDE; idle = want ? 0 : idle + dt;
      if (pose.action !== 'hush' && H.z >= EDGE - 0.04 && limit === EDGE && w) { H.mode = 'edge'; H.k = 0; ropeUser = H; pose.action = 'climb'; }
    } else if (H.mode === 'edge') { H.k = Math.min(1, H.k + dt / 0.9); H.ph += dt * 0.6; overEdge(H, H.k, ROPE_AHEAD); if (H.k === 1) goOutside(); }
    else if (H.mode === 'rope') {
      H.v = damp(H.v, w ? ROPE_SPEED : 0, 7, dt); H.y -= H.v * dt; H.ph += H.v * dt / CLIMB_STEP; idle = w ? 0 : idle + dt;
      const g = world.heightAt(H.x, H.z); if (H.y <= g) { H.y = g; H.mode = 'landed'; landT = 0; pose.action = 'pickup'; pose.sneak = 1; shake = 0.25; events.emit('intro:land', {}); say(LANDED); go('landed'); }
    } else { // lands in a crouch and stays low until the player takes over
      landT += dt; const k = 0.3 + landT / 1.6; pose.t = Math.min(1, k); if (k >= 1) pose.action = null; pose.sneak = 1 - smooth((landT - 3.1) / 0.6);
      const u = smooth((landT - 0.3) / 1), z0 = rope().z - ROPE_AHEAD; H.z = lerp(z0, landing.z, u); H.x = lerp(rope().x, landing.x, u); H.yaw = landing.yaw; H.y = world.heightAt(H.x, H.z);
    }
    if (H.mode !== 'landed') pose.t = pose.action === 'hush' ? struggle() : H.ph - Math.floor(H.ph);
    placeHero(dt);
  }
  function placeHero(dt) { pose.elapsed = time; hero.position.set(H.x, H.y, H.z); hero.yaw = H.yaw; heroModel.root.position.copy(hero.position); heroModel.root.rotation.y = H.yaw; heroModel.animate(pose, dt); }
  function goOutside() {
    H.mode = 'rope'; H.v = ROPE_SPEED * 0.8; go('rope'); call(horse, 'setInteriorVisible', false); call(horse, 'setExteriorVisible', true); call(atmosphere, 'setInside', false, true); torch.intensity = 0; blades.mesh.visible = false; cam.k = cam.yaw = cam.pitch = 0;
    heroModel.setSpearInHand(true); for (const m of men) if (!m.first) m.model.root.visible = false;
  }

  // ---- what happens when
  function direct(dt) {
    stageT += dt; const t = stageT;
    if (stage === 'dark') {
      heartRate = 1; light(lerp(-2.4, 2.2, smooth((t - 1.5) / 4.5)), lerp(-0.6, 5.5, smooth((t - 1.5) / 5)), 24 * smooth((t - 1.5) / 0.8) * smooth((6.8 - t) / 1));
      prompt(t > 3.2 && idle > 0.15 && H.z < HELEN_Z - 0.3 ? 'W' : null, 'Hold to crawl'); if (H.z > HELEN_Z - 0.03 && t > 5.4) { begin('helen'); }
    } else if (stage === 'helen') helen(dt, t);
    else if (stage === 'guard') guard(dt, t);
    else if (stage === 'leaving') {
      heartRate = 1.15; if (t > 1.5) { if (hatch === 0) events.emit('intro:hatch', {}); hatch = Math.min(1, hatch + dt / 1.1); call(horse, 'setHatch', smooth(hatch)); }
      if (t < 1.5) light(lerp(0.6, 3, t / 1.5), lerp(jabZ, 3, t / 1.5), 16 * (1 - t / 1.5)); else { blades.set(torch.position, 0); torch.position.set(0.3, FL - 1, 9.3); torch.intensity = 9 * smooth(hatch) * flicker(); }
      prompt(H.mode === 'belly' && idle > 0.5 && mayCrawl() > H.z + 0.05 ? 'W' : null, 'Hold to crawl');
    } else if (stage === 'rope') { heartRate = 1; prompt(idle > 0.4 ? 'W' : null, 'Hold to slide down'); }
    else if (stage === 'landed') { heartRate = 0.9; prompt(null); if (landT > 3.9) finish(); }
    else if (stage === 'caught') {
      light(0.2, H.z + 0.4, 46); spears.burst(t, H.z); prompt(null);
      if (!noise && t > 0.5) { noise = 1; call(hud, 'fade', 1, 0.12); call(hud, 'subtitle', null); tell(reason); }
      if (t > 1.95) { const r = retry; tell(null); begin(r); call(hud, 'fade', 0, 0.5); }
    }
  }

  function helen(dt, t) { // her lamp goes with her: from his left, round the front of the horse, to the side where Anticlus lies
    const u = smooth((t - 3) / 3); light(lerp(2.5, -2.1, u), lerp(1.6, 3.4, u) + 0.3 * Math.sin(t * 0.9), 22 * smooth(t / 1.2) * (answer === 'done' ? smooth((0.9 - loose) / 0.9) : 1)); torch.color.setHex(0xffb468);
    heartRate = t < 6 ? 1.15 : pose.action === 'hush' ? 1.9 : 1.55;
    if (answer === 'done') { prompt(null); if ((loose += dt) > 1.1) begin('guard'); return; }
    if (t < ANSWER_AT) return prompt(null);
    if (pose.action !== 'hush') {
      if (input.pressed('interact')) { pose.action = 'hush'; held = loose = 0; call(hud, 'subtitle', null); line = talk.length; return; }
      if (t > ANSWER_AT + ANSWER_TIME) return cryOut(); return prompt('E', 'Hold to cover his mouth', 1 - (t - ANSWER_AT) / ANSWER_TIME);
    }
    if (input.held('interact')) { loose = 0; const before = held; held += dt; for (const a of SURGES) if (before < a && held >= a) { shake = 0.3; events.emit('intro:creak', { power: 0.3 }); } } else if ((loose += dt) > GRACE) return cryOut();
    if (held >= HOLD) { answer = 'done'; loose = 0; pose.action = 'crawl'; H.ph = 0.25; return; }
    prompt('E', struggle() > 0.6 ? 'He is struggling. Keep holding.' : 'Keep holding', held / HOLD);
  }
  function cryOut() { call(hud, 'subtitle', { who: 'Anticlus', text: 'I am here! I am here, my love!', time: 1 }); pose.action = 'crawl'; caught('voice'); }

  function guard(dt, t) {
    heartRate = 1.6; const j = JABS[jab];
    if (j) {
      const t0 = j.at - j.warn, w = t - t0;
      if (w < 0) { if (t > 1.2) light(lerp(1.6, 0.1, t / t0), damp(torch.position.z, H.z + 0.6, 2, dt), 14); prompt(t > 1.4 && idle > 0.3 && H.z < LAST_Z - 0.1 ? 'W' : null, 'Hold to crawl'); }
      else {
        if (w - dt < 0) { jabZ = H.z + (j.kind === 'ahead' ? 1.7 : 0.05); events.emit('intro:creak', { power: 0.35 }); }
        // once he has stopped, the scraping point comes toward him, so that the blow falls right before his face
        if (j.kind === 'ahead' && H.v < 0.25 && w < j.warn - 0.1) jabZ = Math.max(jabZ - 1.4 * dt, Math.min(jabZ, H.z + 0.88));
        light(0.05, jabZ, 10 + 22 * clamp(w / j.warn, 0, 1)); spears.scrape(jabZ, w, j.warn);
        prompt('W', j.kind === 'ahead' ? 'Let go! Keep still' : 'Move on, quickly!');
        if (w >= j.warn) {
          if (!struck) { struck = true; shake = 0.55; events.emit('intro:jab', { z: jabZ }); }
          spears.stab(jabZ, w - j.warn); const rel = jabZ - H.z; if (w < j.warn + 0.4 && rel > -0.5 && rel < 0.66) return caught('spear');
          if (w > j.warn + 0.55) { jab++; struck = false; }
        }
      }
      return;
    }
    light(0.05, jabZ, 20); spears.hide();                                               // he listens, with the torch held up to the hole
    if (t > LISTEN[0] + 0.25) { noise = H.v > 0.25 || input.held('fwd') ? noise + dt : 0; if (noise > 0.3) return caught('noise'); }
    prompt('W', 'He is listening. Do not move');
    if (t > LISTEN[1]) { noise = 0; go('leaving'); say(AWAY); prompt(null); }
  }

  function caught(why) {
    retry = stage; reason = CAUGHT[why]; fails++; noise = 0; if (why !== 'voice') call(hud, 'subtitle', { who: 'Trojan guard', text: 'They are in the horse! Bring fire!', time: 1 });
    line = talk.length; drift(0); shake = 1; go('caught'); events.emit('intro:caught', { why }); events.emit('intro:jab', { z: H.z });
  }

  const flicker = () => 0.92 + 0.06 * Math.sin(time * 9.7) + 0.04 * Math.sin(time * 15.1);
  /** a torch or lamp below the floor boards */
  function light(x, z, power) { torch.color.setHex(0xff8c3c); torch.distance = 7.5; torch.position.set(x, FL - 1.5, z); torch.intensity = Math.max(0, power) * flicker(); blades.set(torch.position, torch.intensity / 24); }
  function heart(dt) { beat = Math.max(0, beat - dt * 4); if (stage !== 'caught' && (heartT -= dt) <= 0) { heartT = 1 / heartRate; beat = 1; events.emit('intro:heart', { rate: heartRate }); } } // one event for each beat; rate in beats per second

  // ---- camera
  function look(dt, yawMax, down, up, back) {
    if (input.enabled) { cam.yaw = clamp(cam.yaw - input.lookX * input.sensitivity * 0.8, -yawMax, yawMax); cam.pitch = clamp(cam.pitch - input.lookY * input.sensitivity * 0.8, -down, up); }
    if (back) { cam.yaw = damp(cam.yaw, 0, back, dt); cam.pitch = damp(cam.pitch, 0, back, dt); }
  }
  function bellyCamera(dt) {
    const faces = stage === 'helen' || (stage === 'caught' && retry === 'helen'), side = stage === 'guard' || (stage === 'caught' && retry === 'guard') || (stage === 'leaving' && stageT < 1.5), mode = faces ? 'faces' : side ? 'side' : 'behind', snap = cam.mode !== mode; cam.mode = mode; let fov = 60;
    if (faces) { // before the two of them, closing in
      const u = smooth(stageT / 8.5), near = pose.action === 'hush' || stage === 'caught' ? 1 : 0; cam.k = snap ? 0 : damp(cam.k, near, 3, dt); look(dt, 0.12, 0.1, 0.1, 2);
      wantP.set(lerp(0.62, 0.3, u), FL + lerp(0.95, 0.78, u), HELEN_Z + lerp(2.5, 2.0, u) - 0.15 * cam.k); wantL.set(-0.26, FL + 0.74, HELEN_Z + 0.5); fov = lerp(48, 38, u) - 5 * cam.k;
    } else if (side) { // ahead of him and a little to the side: his face, and the floor in front of it
      const u = clamp(jab / 3 + stageT / 30, 0, 1); look(dt, 0.25, 0.15, 0.2, 1.5); wantP.set(0.66, FL + lerp(1.15, 1, u), H.z + lerp(2.9, 2.6, u)); wantL.set(-0.12, FL + 0.5, H.z + 0.45); fov = lerp(58, 53, u);
    } else {
      const e = H.mode === 'edge' ? smooth(H.k * 1.3) : 0, z = Math.min(H.z, EDGE); look(dt, 1.2, 0.4, 0.35, H.v > 0.2 ? 1.2 : 0.3);
      wantP.set(-0.34 + 0.03 * Math.sin(H.ph * Math.PI * 2), FL + lerp(1.2, 1.4, e), lerp(z - 1.55, 6.75, e)); wantL.set(lerp(0.1, 0, e), lerp(FL + 0.5, H.y + 1.1, e), lerp(z + 1.7, H.z, e));
    }
    const k = snap ? 1 : 1 - Math.exp(-9 * dt); cam.pos.lerp(wantP, k); cam.look.lerp(wantL, k); aim(cam.pos, cam.look, cam.yaw, cam.pitch, fov);
  }
  function outsideCamera(dt) {
    const top = FL - 1, d = clamp((top - H.y) / (top - BASE), 0, 1), want = H.mode === 'landed' ? 1 : 0.42 * d; look(dt, 0.35, 0.2, 0.25, 1.2);
    cam.k += (want - cam.k) * (1 - Math.exp(-(H.mode === 'landed' ? 1 + landT : 2.2) * dt)); const k = cam.k, near = smooth(k * 1.6), blend = smooth((landT - 1.5) / 2); path.getPoint(clamp(k, 0, 1), wantP);
    wantL.set(lerp(-2.6, H.x, near), lerp(7, H.y + 1.25, near), lerp(12.9, H.z, near)); aim(wantP, wantL, cam.yaw * (1 - blend), cam.pitch * (1 - blend), lerp(62, end.fov, smooth(k)));
    if (blend > 0) { camera.position.lerp(end.pos, blend); camera.quaternion.slerp(end.quat, blend); camera.fov = lerp(camera.fov, end.fov, blend); camera.updateProjectionMatrix(); }
  }
  function aim(p, l, yaw, pitch, fov) {
    camera.position.copy(p); camera.up.copy(UP); q0.setFromRotationMatrix(m4.lookAt(p, l, UP)); camera.quaternion.copy(q0); if (yaw || pitch) { camera.rotateOnWorldAxis(UP, yaw); camera.rotateX(pitch); }
    if (shake > 0.01) { const q = shake * shake; camera.rotateX(0.05 * q * Math.sin(time * 47)); camera.rotateY(0.04 * q * Math.sin(time * 39 + 1)); camera.rotateZ(0.05 * q * Math.sin(time * 43 + 2)); }
    fov -= H.mode === 'belly' ? 0.5 * beat : 0; if (Math.abs(camera.fov - fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }
  }

  function update(dt) {
    if (!active) return; time += dt; shake = Math.max(0, shake - dt * 1.6);
    skipHold = input.held('skip') ? skipHold + dt : 0; if (note) note.style.opacity = 0.6 + 0.4 * Math.min(1, skipHold / SKIP_TIME); if (skipHold >= SKIP_TIME) return skip();
    runTalk(dt); heart(dt); direct(dt); if (!active) return;
    for (const m of men) if (m.model.root.visible) updateMan(m, dt);
    updateHero(dt); if (H.mode === 'belly' || H.mode === 'edge') bellyCamera(dt); else outsideCamera(dt); camera.updateMatrixWorld();
  }

  function cleanUp() { for (const m of men) { scene.remove(m.model.root); m.model.dispose?.(); } men = []; blades.mesh.visible = false; spears.hide(); torch.intensity = 0; torch.position.y = -50; drift(0); tell(null); if (note) note.style.display = 'none'; }
  function finish() {
    if (!active) return; active = false;
    intro.men = men.map(m => ({ x: m.spot[0], z: m.spot[1], yaw: m.yawEnd, role: m.role, name: m.name, seed: m.seed })); cleanUp();
    call(horse, 'setInteriorVisible', false); call(horse, 'setExteriorVisible', true); call(horse, 'setHatch', 1); call(atmosphere, 'setInside', false, true);
    call(hud, 'showPrompt', null); shown = ''; call(hud, 'setMode', 'play');
    hero.respawn(landing); pose.action = null; pose.t = pose.sneak = 0; heroModel.root.position.copy(hero.position); heroModel.root.rotation.y = landing.yaw;
    const f = done; done = null; f?.();
  }
  function skip() { if (!active) return; call(hud, 'subtitle', null); call(hud, 'fade', 1, 0); finish(); call(hud, 'fade', 0, 0.8); }
  return intro;
}

/** The guard's spear coming up through the floor; more of them when the men are caught. */
function stabbingSpears(floor) {
  const root = new THREE.Group(), wood = new THREE.MeshStandardMaterial({ color: 0x8a6240, flatShading: true, roughness: 0.8 }), bronze = new THREE.MeshStandardMaterial({ color: 0xe0a050, flatShading: true, roughness: 0.35, metalness: 0.4, emissive: 0x6a2c08, emissiveIntensity: 0.7 });
  const shaft = new THREE.CylinderGeometry(0.02, 0.02, 2.4, 7).translate(0, -1.5, 0), tip = new THREE.ConeGeometry(0.06, 0.42, 4).scale(1, 1, 0.4).translate(0, -0.21, 0), AT = [[0.05, 0], [0.5, 0.7], [-0.45, 0.9], [0.55, -0.4], [-0.5, -0.5], [0.15, 1.5]];
  const all = AT.map(() => { const g = new THREE.Group(); g.add(new THREE.Mesh(shaft, wood), new THREE.Mesh(tip, bronze)); root.add(g); return g; });
  const spot = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.9).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ uniforms: { uI: { value: 0 } }, transparent: true, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec2 vP; void main() { vP = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'uniform float uI; varying vec2 vP; void main() { float r = length(vP); gl_FragColor = vec4(vec3(1., .62, .25) * uI * (pow(max(0., 1. - r), 3.) + 1.5 * smoothstep(.16, .04, r)), 1.); }' })); spot.renderOrder = 10; root.add(spot);
  const chips = new THREE.InstancedMesh(new THREE.BoxGeometry(0.02, 0.012, 0.09), wood, 14), m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1); chips.frustumCulled = false; root.add(chips);
  const out = t => smooth(t / 0.07) * (1 - smooth((t - 0.36) / 0.18)), put = (i, x, z, h) => { const g = all[i]; g.visible = h > -0.3; g.position.set(x, floor + h, z); g.rotation.set(0.05 * (i % 3 - 1), i, 0.05 * (i % 2 ? 1 : -1)); };
  function fly(z, t) { chips.visible = t < 0.9; for (let i = 0; i < 14; i++) { const a = i * 2.4, v = 0.5 + (i % 4) * 0.25; p.set(0.05 + Math.sin(a) * v * t, floor + Math.max(0.02, (1.6 + (i % 5) * 0.35) * t - 4.9 * t * t), z + Math.cos(a) * v * t); m.compose(p, q.setFromEuler(e.set(t * 9 + i, a, t * 7)), one); chips.setMatrixAt(i, m); } chips.instanceMatrix.needsUpdate = true; }
  const api = {
    root, hide() { root.visible = false; },
    scrape(z, t, warn) { root.visible = spot.visible = true; chips.visible = false; for (let i = 1; i < all.length; i++) all[i].visible = false; put(0, 0.05 + 0.02 * Math.sin(t * 31), z + 0.02 * Math.sin(t * 23), 0.03 + 0.05 * t / warn); spot.position.set(0.05, floor + 0.02, z); spot.material.uniforms.uI.value = (0.5 + 0.9 * t / warn) * (0.75 + 0.25 * Math.sin(t * 20)); },
    stab(z, t) { root.visible = true; spot.visible = t < 0.5; put(0, 0.05, z, -0.35 + 1.6 * out(t)); fly(z, t); },
    burst(t, z) { root.visible = true; spot.visible = false; all.forEach((_, i) => put(i, AT[i][0], z + AT[i][1], -0.35 + (1.2 + (i % 3) * 0.2) * smooth((t - i * 0.06) / 0.07))); fly(z + 0.5, t); },
  };
  api.hide(); return api;
}

/** Torchlight from below, standing in the gaps between the floor boards: one fan of light for each gap. */
function torchBlades() {
  const GAPS = [-0.9, -0.6, -0.3, 0, 0.3, 0.6, 0.9], NZ = 10, NH = 5, p = [], idx = [];
  for (const x of GAPS) { const b = p.length / 3; for (let i = 0; i <= NZ; i++) for (let j = 0; j <= NH; j++) p.push(x, i / NZ * 2 - 1, j / NH); for (let i = 0; i < NZ; i++) for (let j = 0; j < NH; j++) { const a = b + i * (NH + 1) + j, c = a + NH + 1; idx.push(a, a + 1, c + 1, a, c + 1, c); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(idx);
  const m = new THREE.ShaderMaterial({ uniforms: { uT: { value: new THREE.Vector3() }, uI: { value: 0 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false,
    vertexShader: `uniform vec3 uT; varying vec2 vA; varying float vX; void main() { vec3 b = vec3(position.x, ${(HORSE.floorY + 0.012).toFixed(3)}, uT.z + position.y * 2.2), d = normalize(b - uT); float h = min(1.35 / max(d.y, .2), (1.3 - position.x * sign(d.x)) / max(abs(d.x), .01)); vA = position.yz; vX = b.x - uT.x; gl_Position = projectionMatrix * viewMatrix * vec4(b + d * h * position.z, 1.); }`,
    fragmentShader: `uniform float uI; varying vec2 vA; varying float vX; void main() { float z = 1. - vA.x * vA.x, h = 1. - vA.y; gl_FragColor = vec4(vec3(1., .5, .17) * uI * z * z * (h * h * .3 + .9 * pow(h, 24.)) / (1. + vX * vX * .5), 1.); }` });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.visible = false; mesh.renderOrder = 9;
  return { mesh, set(at, k) { mesh.visible = k > 0.002; m.uniforms.uT.value.copy(at); m.uniforms.uI.value = k; } };
}
