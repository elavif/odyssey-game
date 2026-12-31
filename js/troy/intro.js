// The opening of the Troy level: the men wait in the dark belly of the horse, crawl to the hatch one after another and
// climb down a rope into the sleeping square. The player crawls and climbs with W; everything else happens around him.
import * as THREE from 'three';
import { clamp, damp, lerp, smooth, wrapAngle } from '../core/physics.js';
import { CRAWL_STRIDE, CLIMB_STEP, ROPE_AHEAD } from '../hero/heroModel.js';
import { BASE, HORSE, PLACES } from './layout.js';

const CRAWL_SPEED = 0.55, ROPE_SPEED = 0.85, MEN_CRAWL = 0.6, MEN_ROPE = 1.05, MAN_CRAWL = 0.6, MAN_CLIMB = 0.6 /* metres per cycle, as in soldierModel-poses.js; their rope runs through the root */, GAP = 1.6, SKIP_TIME = 0.9, WIDE = 0.5;
const EDGE = 7.9;                        // where a crawling man stops: his hands are at the edge of the hatch (it begins at z 8.35)
const START_Z = 0.2, CREAK_Z = 2.5, SETTLE = 5.5;
// Everyone in the horse with Odysseus. The first three are ahead of him. spot: where they gather, seen from behind the hero.
const MEN = [
  { name: 'Epeius', role: 'spearman', z: 6.5, x: -0.45, spot: [1.9, 12.4], yaw: 0.3 }, { name: 'Menelaus', role: 'menelaus', z: 4.6, x: 0.5, spot: [-1.3, 11.9], yaw: 0.4 }, { name: 'Anticlus', role: 'swordsman', z: 2.6, x: -0.5, spot: [-3.4, 10.4], yaw: -0.5 },
  { name: 'Diomedes', role: 'spearman', z: 1.55, x: 0.8, behind: true, spot: [3.2, 10.6], yaw: 0.5, from: [3.3, 3.2] }, { name: 'Neoptolemus', role: 'swordsman', z: 0.5, x: -0.82, behind: true, spot: [-3.7, 7.6], yaw: -0.6, from: [-3.4, 1.8] },
  { name: 'Teucer', role: 'archer', z: -0.9, x: 0.8, behind: true, spot: [3.9, 7.9], yaw: 0.8, from: [3.7, 0.6] },
];
const SEEDS = [11, 18, 25, 32, 39, 46]; // of these looks, all go down on one knee when they crouch
const OPENING = [
  ['Menelaus', 'Odysseus. Are you awake? The singing has stopped.', 3],
  ['Odysseus', 'I am awake. The whole city is asleep now.', 2.8],
  ['Menelaus', 'Ten years we Greeks have fought outside the walls of Troy. And tonight we are inside them, hidden in a wooden horse.', 5],
  ['Odysseus', 'They think it is a gift, and that our ships have gone home. They pulled it through the gate themselves, and then they feasted.', 5],
  ['Odysseus', 'Then let us go quietly. Down the rope, then to the city gate, to let our army in. Crawl, one behind the other.', 4.4],
];
const CREAK = [
  ['Trojan guard', 'Wait. Did you hear that? Something creaked, up in the horse.', 2.9],
  ['Anticlus', 'They have heard us. Odysseus, I am afraid.', 2.3],
  ['Odysseus', 'So am I, Anticlus. Breathe slowly. I am right here behind you.', 3],
  ['Another guard', 'It is only the wood. It creaks when the night gets cold. Come back to the fire.', 3.3],
];
const HATCH = [
  ['Odysseus', 'He is gone. Epeius, you built this horse. Open the hatch, gently.', 3.6],
  ['Epeius', 'It is open. Take the rope and go down hand under hand.', 3.4],
];
const EDGE_TALK = [['Anticlus', 'It is a long way down.', 2], ['Odysseus', 'Look at the rope and not at the ground. You are doing well.', 3]];
const ON_ROPE = [['Menelaus', 'My wife Helen is somewhere in this city. Tonight I can bring her home.', 4]];
const LANDED = [['Odysseus', 'Is everyone down? Good. First the guards, while they sleep. Then the gate.', 4.4]];
const LOUDER = ['Stop. Keep still.', 'Do not move, Odysseus. He is looking up at us.', 'Still. Please. Let him walk away.'];

export function createIntro({ scene, camera, input, events, world, hero, heroModel, horse, atmosphere, hud, makeSoldier }) {
  const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), landing = PLACES.heroLanding;
  const floorAt = z => horse?.floorHeight?.(z) ?? HORSE.floorY, rope = () => horse?.rope || { x: HORSE.hatch.x, z: HORSE.hatch.z };
  const call = (o, f, ...a) => o?.[f]?.(...a);
  const torch = new THREE.PointLight(0xff8c3c, 0, 9, 1.6); torch.position.set(0, -50, 0); scene.add(torch); // always in the scene, so that switching it on never recompiles materials

  const blades = torchBlades(); scene.add(blades.mesh);

  // the hero, as driven here
  const H = { mode: 'belly', z: START_Z, y: 0, x: 0, yaw: 0, v: 0, ph: 0, k: 0, t: 0 };
  const pose = { speed: 0, moveX: 0, moveZ: 0, action: 'crawl', t: 0, weapon: 'sword', aiming: false, aimPitch: 0, draw: 0, dead: false, elapsed: 0 };
  let men = [], active = false, done = null, time = 0, talk = [], line = 0, stage = 'opening', stageT = 0, hatch = 0, skipHold = 0, shown = '', idle = 0, noisy = 0, warned = 0, warnN = 0, ropeUser = null, moved = 0, crept = 0, landT = 0;
  const cam = { pos: V(), look: V(), yaw: 0, pitch: 0, k: 0, fov: 62 }, end = { pos: V(), quat: new THREE.Quaternion(), fov: 62 }, wantP = V(), wantL = V(), q0 = new THREE.Quaternion(), m4 = new THREE.Matrix4(), UP = V(0, 1, 0);
  // Outside there are two shots. First the whole horse from the south-east, with the city behind it. Then from the ground
  // beside him, the moon over the roofs; from there the camera goes round the hind leg to its usual place behind the hero.
  const path = new THREE.CatmullRomCurve3([V(4.9, 1.75, 10), V(5.2, 1.95, 8), V(4.5, 2.3, 5.6), V(2.4, 2.8, 4.1), V(-0.55, 3.17, 4.23)], false, 'centripetal');

  const intro = { get active() { return active; }, men: [], start, skip, update, get stage() { return stage; }, get hero() { return H; }, get people() { return men; } };

  function start(onDone) {
    if (active) cleanUp();
    done = onDone; active = true; time = stageT = hatch = skipHold = idle = noisy = warned = moved = crept = landT = warnN = 0; talk = []; line = 0; shown = ''; ropeUser = null; stage = 'opening'; intro.men = [];
    probeEndPose();
    Object.assign(H, { mode: 'belly', x: 0, z: START_Z, y: floorAt(START_Z), yaw: 0, v: 0, ph: 0.2, k: 0, t: 0 }); pose.weapon = hero.weapon || 'sword'; pose.action = 'crawl'; pose.t = H.ph;
    men = MEN.map((m, i) => {
      const seed = SEEDS[i], model = makeSoldier(m.role, seed); scene.add(model.root);
      return { ...m, i, seed, model, yawEnd: m.yaw, x: m.x || 0, y: floorAt(m.z), yaw: -(m.x || 0) * 0.25, act: 'crawl', ph: (i * 0.37) % 1, v: 0, speed: 0, mode: 'belly', k: 0, wait: 0, s: { speed: 0, moveX: 0, moveZ: 0, turn: 0, action: 'crawl', t: 0, guard: 0, aimPitch: 0, draw: 0, alert: 0.6, elapsed: i * 3.1 } };
    });
        call(horse, 'setInteriorVisible', true); call(horse, 'setExteriorVisible', false); call(horse, 'setHatch', 0);
    call(atmosphere, 'setInside', true, true); call(hud, 'setMode', 'intro'); call(hud, 'fade', 1, 0); call(hud, 'fade', 0, 4);
    cam.yaw = cam.pitch = cam.k = 0; bellyCamera(1, true); say(OPENING, 1.6); placeHero(0); for (const m of men) placeMan(m, 0);
  }

  /** Where hero.js will put its camera after respawn(): ask it once, unseen, so that the hand-over does not jump. */
  function probeEndPose() {
    const on = input.enabled; input.enabled = false; hero.respawn(landing); hero.update(1e-4); input.enabled = on;
    camera.updateMatrixWorld(); end.pos.copy(camera.position); end.quat.copy(camera.quaternion); end.fov = camera.fov; path.points[path.points.length - 1].copy(end.pos); path.updateArcLengths();
  }

  // ---- talking
  function say(lines, delay = 0) { talk = lines.map((l, i) => ({ who: l[0], text: l[1], time: l[2], wait: i ? 0.35 : delay })); line = 0; }
  function runTalk(dt) {
    const l = talk[line]; if (!l) return;
    if (!l.said) { if ((l.wait -= dt) > 0) return; l.said = true; call(hud, 'subtitle', { who: l.who, text: l.text, time: l.time }); events.emit('intro:whisper', { who: l.who }); }
    l.time -= dt; if (l.time <= 0) line++;
  }
  const quiet = () => line >= talk.length;
  function prompt(key, text, progress) {
    const id = key ? `${key}|${text}|${progress === undefined ? '' : Math.round(progress * 30)}` : ''; if (id === shown) return; shown = id;
    call(hud, 'showPrompt', key ? { key, text, progress } : null);
  }
  function go(name) { stage = name; stageT = 0; }

  // ---- the way over the edge of the hatch: feet first out of the crawl, then down until the floor is above his head
  function overEdge(o, k, floor, ahead) { const r = rope(); o.z = lerp(EDGE, r.z - ahead, smooth(k / 0.72)); o.x = lerp(o.x, r.x, smooth(k * 2)); o.y = floor - 1.0 * smooth((k - 0.26) / 0.74); }

  // ---- the other men
  function updateMan(m, dt) {
    m.s.elapsed += dt; m.speed = 0;
    if (m.mode === 'belly') {
      let want = 0, limit = m.z;
      if (!m.behind && stage !== 'creak' && moved) { const ahead = men[m.i - 1]; limit = stage === 'opening' ? EDGE - 0.35 - m.i * GAP : ahead && ahead.mode === 'belly' ? ahead.z - GAP : EDGE; if (m.z < limit - 0.02) want = MEN_CRAWL * smooth((limit - m.z) / 0.25 + 0.25); }
      if (m.behind && H.mode !== 'belly' && m.z < 5) { limit = 6; want = MEN_CRAWL; }
      if (want) { const side = m.z > 6 || m.behind ? 0 : Math.sign(m.x) * 0.34, dx = side - m.x; m.x += clamp(dx, -0.2 * dt, 0.2 * dt); m.yaw = damp(m.yaw, clamp(dx * 0.6, -0.3, 0.3), 2.5, dt); }
      m.v = stage === 'creak' ? 0 : damp(m.v, want, 5, dt); const d = Math.min(m.v * dt, Math.max(0, limit - m.z)); m.z += d; m.ph += d / MAN_CRAWL; m.y = floorAt(m.z);
      if (!m.behind && stage === 'leaving' && hatch > 0.95 && m.z > EDGE - 0.06 && !ropeUser) {
        if (m.name === 'Anticlus' && !m.wait) { m.wait = 0.01; say(EDGE_TALK); }
        if (!m.wait || (m.wait += dt) > 3.2) { m.mode = 'edge'; m.k = 0; m.act = 'climb'; ropeUser = m; }
      }
    } else if (m.mode === 'edge') { m.k = Math.min(1, m.k + dt / 1.5); overEdge(m, m.k, floorAt(EDGE), 0); m.ph += dt * 0.4; if (m.k === 1) m.mode = 'rope'; }
    else if (m.mode === 'rope') {
      m.y -= MEN_ROPE * dt; m.ph += MEN_ROPE * dt / MAN_CLIMB; if (m.y < HORSE.floorY - 3.4 && ropeUser === m) ropeUser = null;
      const g = world.heightAt(m.x, m.z); if (m.y <= g) { m.y = g; m.mode = 'walk'; m.act = null; }
    } else if (m.mode === 'walk') {
      const dx = m.spot[0] - m.x, dz = m.spot[1] - m.z, d = Math.hypot(dx, dz), sp = 1.7 * smooth(d / 0.9 + 0.1);
      if (d < 0.06) { m.mode = 'ground'; m.act = 'downed'; m.k = 0; } else { m.x += dx / d * Math.min(d, sp * dt); m.z += dz / d * Math.min(d, sp * dt); m.speed = sp; m.yaw += clamp(wrapAngle(Math.atan2(dx, dz) - m.yaw), -5 * dt, 5 * dt); }
      m.y = world.heightAt(m.x, m.z);
    } else if (m.mode === 'ground') { // down on one knee until Odysseus has spoken
      m.ph += dt / 5; if (m.act === 'downed' && landT > 3.4 + m.i * 0.13) m.act = 'rise'; if (m.act === 'rise' && (m.k += dt / 0.9) >= 1) m.act = null; m.yaw += clamp(wrapAngle(m.yawEnd - m.yaw), -2.5 * dt, 2.5 * dt); }
    placeMan(m, dt);
  }
  function placeMan(m, dt) {
    const s = m.s; s.action = m.act; s.t = m.act === 'rise' ? Math.min(1, m.k) : m.act ? m.ph - Math.floor(m.ph) : 0; s.speed = s.moveZ = m.speed; s.guard = m.mode === 'ground' ? 0.8 : 0;
    m.model.root.position.set(m.x, m.y, m.z); m.model.root.rotation.y = m.yaw; m.model.animate(s, dt);
  }

  // ---- the hero
  function updateHero(dt) {
    const w = input.held('fwd'); let blocked = false;
    if (H.mode === 'belly') {
      let ahead = 99; for (const m of men) if (!m.behind && m.mode === 'belly') ahead = Math.min(ahead, m.z);
      let limit = Math.min(EDGE, ahead - GAP); if (ropeUser || stage !== 'leaving') limit = Math.min(limit, EDGE - 0.5);
      if (stage === 'opening' && !quiet()) limit = Math.min(limit, CREAK_Z); if (time < SETTLE) limit = H.z;
      const want = w && H.z < limit - 0.01 ? (stage === 'creak' ? 0.24 : CRAWL_SPEED) : 0; blocked = H.z >= limit - 0.03;
      H.v = damp(H.v, want, want ? 5 : 9, dt); const d = Math.min(H.v * dt, Math.max(0, limit - H.z)); H.z += d; moved += d; if (stage === 'creak') crept += d; H.ph += d / CRAWL_STRIDE; H.y = floorAt(H.z);
      if (d > 0.1 * dt) idle = 0; else idle += dt;
      if (H.z >= EDGE - 0.04 && stage === 'leaving' && !ropeUser && w) { H.mode = 'edge'; H.k = 0; ropeUser = H; pose.action = 'climb'; }
    } else if (H.mode === 'edge') {
      H.v = damp(H.v, w ? 1 : 0, 7, dt); H.k = Math.min(1, H.k + H.v * dt / 1.9); idle = w ? 0 : idle + dt; H.ph += H.v * dt * 0.4; overEdge(H, H.k, floorAt(EDGE), ROPE_AHEAD); if (H.k === 1) goOutside();
    } else if (H.mode === 'rope') {
      H.v = damp(H.v, w ? ROPE_SPEED : 0, 6, dt); H.y -= H.v * dt; H.ph += H.v * dt / CLIMB_STEP; idle = w ? 0 : idle + dt;
      const g = world.heightAt(H.x, H.z); if (H.y <= g) { H.y = g; H.mode = 'landed'; H.v = 0; landT = 0; pose.action = 'pickup'; events.emit('intro:land', {}); say(LANDED, 0.9); go('landed'); }
    } else { // a soft landing in a crouch, then he rises
      landT += dt; const k = clamp(0.3 + landT / 2.6, 0, 1); pose.t = k; if (k >= 1) pose.action = null;
      const u = smooth((landT - 0.5) / 1.4), z0 = rope().z - ROPE_AHEAD; H.z = lerp(z0, landing.z, u); H.x = lerp(rope().x, landing.x, u); H.yaw = landing.yaw; H.y = world.heightAt(H.x, H.z);
    }
    if (H.mode !== 'landed') pose.t = H.ph - Math.floor(H.ph);
    placeHero(dt); return blocked;
  }
  function placeHero(dt) {
    pose.elapsed = time; hero.position.set(H.x, H.y, H.z); hero.yaw = H.yaw; heroModel.root.position.copy(hero.position); heroModel.root.rotation.y = H.yaw; heroModel.animate(pose, dt);
  }
  function goOutside() {
    H.mode = 'rope'; H.v = ROPE_SPEED * 0.6; go('rope'); say(ON_ROPE, 1.2); call(horse, 'setInteriorVisible', false); call(horse, 'setExteriorVisible', true); call(atmosphere, 'setInside', false, true); torch.intensity = 0; cam.k = 0; cam.yaw = cam.pitch = 0; cam.cut = true; blades.mesh.visible = false;
    for (const m of men) if (m.behind) m.model.root.visible = false;
  }

  // ---- what happens when
  function direct(dt, blocked) {
    stageT += dt;
    if (stage === 'opening') {
      if (!moved && time > SETTLE + 1) moved = 1e-6;                                          // the others go when Odysseus has told them to
      if (quiet() && H.z >= CREAK_Z - 0.3) { go('creak'); noisy = 0; events.emit('intro:creak', { power: 0.6 }); events.emit('camera:shake', { amount: 0.12 }); say(CREAK, 1.1); }
    } else if (stage === 'creak') {
      const t = stageT, len = 13.5; torchlight(t / len);
      if (input.held('fwd')) { noisy += dt; if (warnN < 3 && t > 1.6 && noisy > 0.7 && t - warned > 2.6) { warned = t; noisy = 0; events.emit('intro:creak', { power: 1 }); events.emit('camera:shake', { amount: 0.22 }); call(hud, 'subtitle', { who: 'Menelaus', text: LOUDER[warnN++], time: 2 }); events.emit('intro:whisper', { who: 'Menelaus' }); if (talk[line]?.said) talk[line].time += 0.6; } } else noisy = 0;
      if (quiet() && t > 9) { go('leaving'); torch.intensity = 0; blades.set(torch.position, 0); say(HATCH, 0.5); }
    } else if (stage === 'leaving') {
      if (stageT > 3.2 && men[0].z > EDGE - 0.4) { if (hatch === 0) events.emit('intro:hatch', {}); hatch = Math.min(1, hatch + dt / 2.2); call(horse, 'setHatch', smooth(hatch)); }
      hatchLight();
    } else if (stage === 'landed') {
      if (landT > 0.4) for (const m of men) if (m.behind && m.mode === 'belly') { m.mode = 'walk'; m.act = null; m.x = m.from[0]; m.z = m.from[1]; m.yaw = 0; m.y = world.heightAt(m.x, m.z); m.model.root.visible = true; }
      if (landT > 5.4) finish();
    }
    prompts(blocked);
  }

  function prompts(blocked) {
    if (skipHold > 0) return prompt('E', 'Hold to skip', skipHold / SKIP_TIME);
    if (stage === 'creak') return prompt(stageT < 9 || input.held('fwd') ? 'W' : null, 'Let go and keep still');
    if (H.mode === 'landed') return prompt(null);
    if (time < SETTLE) return prompt(time > 2 ? 'E' : null, 'Hold to skip');
    if (H.mode === 'belly') return prompt(!blocked && (idle > 1.2 || crawledLittle()) ? 'W' : null, 'Hold to crawl');
    prompt(idle > 0.8 || (H.mode === 'rope' && stageT < 2.5) ? 'W' : null, 'Hold to climb down');
  }
  const crawledLittle = () => moved < 0.5;

  /** a guard walks past below: his torch shines up between the floor boards */
  function torchlight(u) {
    u = clamp(u, 0, 1); torch.color.setHex(0xff8c3c); torch.distance = 7.5;
    torch.position.set(lerp(-2.6, 2.4, smooth(u * 1.15)), HORSE.floorY - 1.5, lerp(-0.5, 6.5, smooth(u * 1.1)));
    torch.intensity = 26 * smooth(u * 6) * smooth((1 - u) * 5) * (0.9 + 0.07 * Math.sin(time * 9.7) + 0.05 * Math.sin(time * 15.1)); blades.set(torch.position, torch.intensity / 26);
  }
  function hatchLight() { torch.color.setHex(0xffa860); torch.distance = 8; torch.position.set(0.3, HORSE.floorY - 1.0, 9.3); torch.intensity = 9 * smooth(hatch) * (0.94 + 0.04 * Math.sin(time * 7.3) + 0.03 * Math.sin(time * 12.9)); }

  // ---- camera
  function look(dt, yawMax, down, up, back) {
    if (input.enabled) { cam.yaw = clamp(cam.yaw - input.lookX * input.sensitivity * 0.8, -yawMax, yawMax); cam.pitch = clamp(cam.pitch - input.lookY * input.sensitivity * 0.8, -down, up); }
    if (back) { cam.yaw = damp(cam.yaw, 0, back, dt); cam.pitch = damp(cam.pitch, 0, back, dt); }
  }
  function bellyCamera(dt, snap) {
    const e = H.mode === 'edge' ? smooth(H.k * 1.3) : 0, floor = floorAt(H.z), breath = Math.sin(time * 1.5) * 0.008;
    look(dt, 1.25, 0.45, 0.4, H.v > 0.2 ? 0.7 : 0);
    const z = Math.min(H.z, EDGE), sway = 0.02 * Math.sin(H.ph * Math.PI * 2);
    wantP.set(-0.42 + sway, floor + lerp(1.34, 1.4, e) + breath, lerp(z - 1.75, 6.75, e)); wantL.set(lerp(0.12, 0, e), lerp(floor + 0.6, H.y + 1.1, e), lerp(z + 1.7, H.z, e));
    const k = snap ? 1 : 1 - Math.exp(-6 * dt); cam.pos.lerp(wantP, k); cam.look.lerp(wantL, k); if (snap) { cam.pos.copy(wantP); cam.look.copy(wantL); }
    aim(cam.pos, cam.look, cam.yaw * (1 - e), cam.pitch * (1 - e), 62);
  }
  function outsideCamera(dt) {
    const top = HORSE.floorY - 1.0, d = clamp((top - H.y) / (top - BASE), 0, 1); look(dt, 0.35, 0.2, 0.25, 1.2);
    if (cam.cut) { cam.k = 0; cam.cut = false; }
    if (d < WIDE && H.mode === 'rope') { // the drift follows the clock, so that the picture lives even while he hangs still
      const u = 1 - Math.exp(-stageT * 0.22); wantP.set(lerp(12.6, 11.4, u), lerp(2.3, 2.7, u), lerp(17.6, 16.2, u)); wantL.set(-0.4, 5.9, 5.4); aim(wantP, wantL, cam.yaw, cam.pitch, 52); return;
    }
    const want = H.mode === 'landed' ? 1 : 0.3 * (d - WIDE) / (1 - WIDE); cam.k += (want - cam.k) * (1 - Math.exp(-(H.mode === 'landed' ? 0.5 + landT * 1.1 : 1.3) * dt));
    const k = cam.k, near = smooth(k * 1.7), blend = smooth((landT - 2.2) / 2.6); path.getPoint(clamp(k, 0, 1), wantP);
    wantL.set(lerp(-2.6, H.x, near), lerp(5.9, H.y + 1.35, near), lerp(12.7, H.z, near)); aim(wantP, wantL, cam.yaw * (1 - blend), cam.pitch * (1 - blend), lerp(60, end.fov, smooth(k)));
    if (blend > 0) { camera.position.lerp(end.pos, blend); camera.quaternion.slerp(end.quat, blend); camera.fov = lerp(camera.fov, end.fov, blend); camera.updateProjectionMatrix(); }
  }
  function aim(p, l, yaw, pitch, fov) {
    camera.position.copy(p); camera.up.copy(UP); q0.setFromRotationMatrix(m4.lookAt(p, l, UP)); camera.quaternion.copy(q0); if (yaw || pitch) { camera.rotateOnWorldAxis(UP, yaw); camera.rotateX(pitch); }
    if (Math.abs(camera.fov - fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }
  }

  function update(dt) {
    if (!active) return; time += dt;
    skipHold = input.held('interact') ? skipHold + dt : 0; if (skipHold >= SKIP_TIME) return skip();
    runTalk(dt); for (const m of men) if (m.model.root.visible || m.behind) updateMan(m, dt);
    const blocked = updateHero(dt); if (H.mode === 'belly' || H.mode === 'edge') bellyCamera(dt); else outsideCamera(dt);
    direct(dt, blocked); if (active) camera.updateMatrixWorld();
  }

  function cleanUp() { for (const m of men) { scene.remove(m.model.root); m.model.dispose?.(); } men = []; blades.mesh.visible = false; torch.intensity = 0; torch.position.y = -50; }
  function finish() {
    if (!active) return; active = false;
    intro.men = men.map(m => ({ ...(m.mode === 'walk' || m.mode === 'ground' ? { x: m.x, z: m.z } : { x: m.spot[0], z: m.spot[1] }), yaw: m.yawEnd, role: m.role, name: m.name, seed: m.seed })); cleanUp();
    call(horse, 'setInteriorVisible', false); call(horse, 'setExteriorVisible', true); call(horse, 'setHatch', 1); call(atmosphere, 'setInside', false, true);
    call(hud, 'showPrompt', null); shown = ''; call(hud, 'setMode', 'play');
    hero.respawn(landing); pose.action = null; pose.t = 0; heroModel.root.position.copy(hero.position); heroModel.root.rotation.y = landing.yaw;
    const f = done; done = null; f?.();
  }
  function skip() { if (!active) return; call(hud, 'subtitle', null); call(hud, 'fade', 1, 0); finish(); call(hud, 'fade', 0, 0.8); }
  return intro;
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
