import * as THREE from 'three';
import { HERO, WEAPONS } from '../core/config.js';
import { clamp, damp, lerp, smooth, wrapAngle, turnToward, moveOnGround, insideCollider } from '../core/physics.js';
import { GRAVITY, ballisticDir, projectileSpeed } from '../combat/combat.js';
import { createThirdPersonCamera } from './camera.js';

const BUFFER = 0.25, COMBO_GRACE = 0.28, LOCK_RANGE = 45, HURT_GRACE = 0.55, DIE_TIME = 1.6, PICKUP_TIME = 0.5;
const SNEAK_SPEED = 2.3, TAKEDOWN_TIME = 0.95, RECOIL_TIME = 0.36;
const MIN_DRAW = 0.22, LUNGE = 0.6;             // a lunge covers LUNGE * attack.lunge metres at most
const ORDER = ['sword', 'spear', 'bow'];
const COMBO = { sword: ['slash1', 'slash2', 'slash3'], spear: ['thrust1', 'thrust2'] };

/** stealth: C crouches and E takes unaware men down from behind. maxTargets: men one swing can hurt. */
export function createHero({ scene, camera, world, input, combat, events, model, stealth = false, maxTargets = Infinity, wine = HERO.wine }) {
  const cam = createThirdPersonCamera({ camera, world, input, events });
  if (scene && !model.root.parent) scene.add(model.root);

  const move = { x: 0, y: 0 }, want = new THREE.Vector3(), dirv = new THREE.Vector3(), muzzle = new THREE.Vector3();
  const rayO = new THREE.Vector3(), rayD = new THREE.Vector3(), aimPoint = new THREE.Vector3(), tmp = new THREE.Vector3(), rollDir = new THREE.Vector3();
  const pose = { speed: 0, moveX: 0, moveZ: 0, action: null, t: 0, weapon: 'sword', aiming: false, aimPitch: 0, draw: 0, dead: false, elapsed: 0, sneak: 0 };
  const strike = { origin: new THREE.Vector3(), dir: new THREE.Vector3(), range: 0, arc: 0, maxHeight: 0, damage: 0, poise: 0, weapon: '', attack: '', hitSet: null };
  const view = { position: null, alive: true, aiming: false, zoom: 0, fovAim: 48, sprint: 0, target: null, giants: null };
  let giants = [], time = 0, actionTime = 0, actionDur = 1, attack = null, attackYaw = 0, swung = false, hitSet = null, target = null, lungeLeft = 0;
  let buffered = null, bufferT = 0, combo = 0, comboT = 0, regenT = 0, exhausted = false, sprinting = false, sprintAmt = 0, noStamT = 0;
  let victim = null, stabbed = false, fightT = 0;
  let graceT = 0, flash = 0, stride = 0, flick = 0;
  let throwCharge = 0, thrown = false, healed = false, drawing = false, wantShot = false;

  const hero = {
    position: new THREE.Vector3(), velocity: new THREE.Vector3(), yaw: 0, radius: HERO.radius, height: HERO.height,
    hp: HERO.maxHp, maxHp: HERO.maxHp, stamina: HERO.maxStamina, maxStamina: HERO.maxStamina,
    weapon: 'sword', arrows: WEAPONS.bow.arrows, maxArrows: WEAPONS.bow.arrows, wine, maxWine: wine, spearInHand: true, sneaking: false, dragging: false, noise: 0,
    action: null, attackActive: false, aiming: false, draw: 0, alive: true, invulnerable: false,
    god: false, infiniteArrows: false, damageMul: 1, lockTarget: null,
    get cameraYaw() { return cam.yaw; }, set cameraYaw(v) { cam.yaw = v; },
    get cameraPitch() { return cam.pitch; }, set cameraPitch(v) { cam.pitch = v; },
    setGiants(list) { giants = list; },

    setSneak,
    /** a short bend of the body: picking up, putting down, throwing a pebble */
    gesture(time = PICKUP_TIME) { if (hero.action || !hero.alive) return false; stopAim(); begin('pickup', time); return true; },
    takedownTarget: () => (stealth && !hero.action ? findVictim() : null),
    takeHit(hit) {
      if (!hero.alive || hero.god) return false;
      if (hero.invulnerable) { if (hero.action === 'roll') events.emit('hero:dodged', { attack: hit.attack }); return false; }
      const amount = Math.max(0, hit.damage || 0);
      hero.hp = Math.max(0, hero.hp - amount);
      if (hit.from) dirv.set(hero.position.x - hit.from.x, 0, hero.position.z - hit.from.z); else dirv.set(0, 0, 0);
      if (dirv.lengthSq() < 1e-4) dirv.set(-Math.sin(hero.yaw), 0, -Math.cos(hero.yaw));
      hero.velocity.copy(dirv.normalize()).multiplyScalar(hit.knockback || 0);
      stopAim(); buffered = null; attack = null; hero.attackActive = false; combo = 0; flash = 1; victim = null; setSneak(false); fightT = 1; regenT = Math.max(regenT, 0.3);
      if (hero.hp <= 0) { hero.alive = false; hero.invulnerable = false; begin('die', DIE_TIME); setLock(null); }
      else { begin('hurt', HERO.hurtTime); graceT = HURT_GRACE; hero.invulnerable = true; }
      events.emit('hero:hit', { amount, from: hit.from, attack: hit.attack });
      events.emit('camera:shake', { amount: clamp(0.25 + amount / 90, 0, 0.8) });
      if (!hero.alive) events.emit('hero:died', {});
      return true;
    },
    heal(n) { if (hero.alive) hero.hp = Math.min(hero.maxHp, hero.hp + n); },
    setWeapon(name) {
      if (!WEAPONS[name] || name === hero.weapon) return;
      stopAim(); hero.weapon = name; combo = 0; model.setWeapon(name); events.emit('hero:weapon', { weapon: name });
    },
    giveSpear() { setSpear(true); },
    respawn({ x, z, yaw = 0 }) {
      hero.position.set(x, world.heightAt(x, z), z); hero.velocity.set(0, 0, 0); hero.yaw = yaw;
      hero.hp = hero.maxHp; hero.stamina = hero.maxStamina; hero.arrows = hero.maxArrows; hero.wine = hero.maxWine; hero.alive = true; setSneak(false); victim = null; fightT = 0;
      hero.action = null; attack = null; hero.attackActive = false; hero.invulnerable = false;
      buffered = null; graceT = regenT = comboT = flash = combo = sprintAmt = 0; exhausted = false;
      stopAim(); setLock(null); setSpear(true); cam.snap(yaw); model.setFlash(0);
    },
    update,
  };
  view.position = hero.position;
  events.on('spear:returned', () => setSpear(true));
  model.setWeapon(hero.weapon); model.setSpearInHand(true);
  hero.position.y = world.heightAt(0, 0);
  // The contract hands the list of giants to combat only, so listen in on that call.
  const setActors = combat.setActors;
  combat.setActors = function (h, list) { giants = list; return setActors?.call(combat, h, list); };

  function setSneak(on) { on = on && stealth; if (on === hero.sneaking) return; hero.sneaking = on; events.emit('hero:sneak', { on }); }
  function findVictim() { let best = null, bd = 9; for (const g of combat.bystanders?.length ? giants.concat(combat.bystanders) : giants) if (g.alive && g.canTakedown?.(hero)) { const d = reach(g); if (d < bd) { bd = d; best = g; } } return best; }
  function setSpear(v) { hero.spearInHand = v; model.setSpearInHand(v); }
  function stopAim() { hero.aiming = drawing = wantShot = false; hero.draw = 0; }
  function setLock(g) { if (g === hero.lockTarget) return; hero.lockTarget = g; flick = 0; events.emit('hero:lock', { giant: g }); }
  function begin(name, dur) { hero.action = name; actionTime = 0; actionDur = dur; }
  function end() { if (attack) comboT = COMBO_GRACE; hero.action = null; attack = null; }
  function progress() { return hero.action ? clamp(actionTime / actionDur, 0, 1) : 0; }
  function reach(g) { return Math.hypot(g.position.x - hero.position.x, g.position.z - hero.position.z); }
  /** An action may start with half its cost; the bar never goes below zero. */
  function spend(cost) {
    if (hero.god) return true;
    if (hero.stamina < cost * 0.5) { if (noStamT <= 0) { events.emit('hero:noStamina', {}); noStamT = 0.4; } return false; }
    hero.stamina = Math.max(0, hero.stamina - cost); regenT = HERO.staminaDelay; return true;
  }

  /** Can the current action be left for a new one? */
  function freeFor(kind) {
    const a = hero.action, t = progress(), roll = kind === 'roll';
    if (!a) return true;
    if (a === 'die' || a === 'takedown') return false;
    if (a === 'hurt') return roll && t > 0.5;
    if (a === 'roll') return !!WEAPONS[kind] || t > (roll ? 0.9 : 0.8);
    if (attack) return t >= (roll ? attack.active[1] : attack.chain);
    if (a === 'throw') return thrown && t > (roll ? 0.45 : 0.85);
    if (a === 'shoot') return roll || t > 0.8;
    if (a === 'drink') return roll || healed;
    return roll || t > 0.7;                     // pickup
  }

  function pickLock(sideSign = 0) {
    cam.ray(rayO, rayD); let best = null, bs = Infinity;
    for (const g of giants) {
      if (!g.alive || g.removed || g === hero.lockTarget || reach(g) > LOCK_RANGE) continue;
      cam.chest(g, tmp).sub(rayO); const d = Math.max(tmp.length(), 1e-3); tmp.divideScalar(d);
      if (sideSign && Math.sign(wrapAngle(Math.atan2(tmp.x, tmp.z) - cam.yaw)) !== sideSign) continue;
      const ang = Math.acos(clamp(tmp.dot(rayD), -1, 1)); if (ang > (sideSign ? 1.5 : 0.95)) continue;
      const s = ang + d * 0.004; if (s < bs) { bs = s; best = g; }
    }
    return best;
  }

  /** The locked giant, or the nearest one roughly in front of where the player is steering. */
  function findTarget(range) {
    const l = hero.lockTarget; if (l && reach(l) - l.radius < range + 5) return l;
    const f = move.x || move.y ? Math.atan2(want.x, want.z) : cam.yaw; let best = null, bs = Infinity;
    for (const g of giants) {
      if (!g.alive || g.removed) continue;
      const gap = reach(g) - g.radius; if (gap > range + 2.5) continue;
      const a = Math.abs(wrapAngle(Math.atan2(g.position.x - hero.position.x, g.position.z - hero.position.z) - f));
      if (a > (gap > 1 ? 1.15 : 2)) continue;
      const s = Math.max(gap, 0) + a * 2; if (s < bs) { bs = s; best = g; }
    }
    return best;
  }

  function startAttack(name) {
    const def = WEAPONS[hero.weapon].attacks[name]; if (!spend(def.cost)) return false;
    begin(name, def.time); attack = def; swung = false; hitSet = new Set(); target = findTarget(def.range); lungeLeft = def.lunge * LUNGE;
    if (!target) attackYaw = move.x || move.y ? Math.atan2(want.x, want.z) : cam.yaw;
    return true;
  }
  function startMelee(alt) {
    if (hero.weapon === 'spear' && !hero.spearInHand) hero.setWeapon('sword');
    if (hero.weapon === 'sword' && alt) { if (startAttack('hamstring')) combo = 0; return; }
    const list = COMBO[hero.weapon]; if (!list) return;
    const i = attack || comboT > 0 ? combo % list.length : 0;
    if (startAttack(list[i])) combo = i + 1;
  }
  function startRoll() {
    if (!spend(HERO.roll.cost)) return;
    const l = hero.lockTarget;
    if (move.x || move.y) rollDir.copy(want);
    else if (l) rollDir.set(hero.position.x - l.position.x, 0, hero.position.z - l.position.z);
    else rollDir.set(Math.sin(hero.yaw), 0, Math.cos(hero.yaw));
    if (rollDir.lengthSq() < 1e-6) rollDir.set(0, 0, 1);
    rollDir.normalize(); stopAim(); attack = null; combo = 0; comboT = 0;
    begin('roll', HERO.roll.time); events.emit('hero:roll', {});
  }
  function startDraw() {
    if (drawing) return;
    if (hero.arrows <= 0 && !hero.infiniteArrows) { if (input.pressed('attack')) events.emit('ui:toast', { text: 'You have no arrows left.' }); return; }
    end(); drawing = true; wantShot = false; hero.draw = 0; events.emit('hero:draw', {});
  }

  /** First thing under the crosshair, past the hero: a giant, the ground, a collider, or else a far point. */
  function crosshair(out) {
    cam.ray(rayO, rayD);
    const start = Math.max(0.5, tmp.copy(muzzle).sub(rayO).dot(rayD) + 0.6); let best = 130, hit = false;
    for (const g of giants) {
      if (!g.alive || g.removed || !g.hitSpheres) continue;
      for (const s of g.hitSpheres) {
        tmp.copy(s.center).sub(rayO); const b = tmp.dot(rayD), d2 = tmp.lengthSq() - b * b, r2 = s.r * s.r;
        if (d2 > r2) continue;
        const t = b - Math.sqrt(r2 - d2); if (t > start && t < best) { best = t; hit = true; }
      }
    }
    const solid = t => {
      const x = rayO.x + rayD.x * t, y = rayO.y + rayD.y * t, z = rayO.z + rayD.z * t;
      return y < Math.max(world.heightAt(x, z), 0) || !!insideCollider(world.colliders, x, y, z);
    };
    for (let t = start, prev = start, step = 0.4; t < best; prev = t, step = Math.min(1.5, step * 1.03), t += step) {
      if (!solid(t)) continue;
      let lo = prev, hi = t; for (let i = 0; i < 9; i++) { const m = (lo + hi) / 2; if (solid(m)) hi = m; else lo = m; }
      best = hi; hit = true; break;
    }
    out.copy(rayO).addScaledVector(rayD, best); return hit;
  }

  function launch(weapon, charge) {
    model.root.updateMatrixWorld(true); model.getMuzzle(muzzle);
    const v = projectileSpeed(weapon, charge), g = GRAVITY[weapon === 'bow' ? 'arrow' : 'spear'];
    if (!crosshair(aimPoint)) {                 // open sky: a mild tilt, as if aiming at something 35 m away
      dirv.copy(aimPoint).sub(muzzle); const d = Math.hypot(dirv.x, dirv.z);
      aimPoint.copy(muzzle).addScaledVector(dirv, d > 35 ? 35 / d : 1);
    }
    ballisticDir(muzzle, aimPoint, v, g, dirv);
    const o = { origin: muzzle.clone(), dir: dirv.clone(), charge, damageMul: hero.damageMul };
    if (weapon === 'bow') combat.fireArrow(o); else combat.throwSpear(o);
    events.emit('hero:shoot', { weapon, charge });
  }

  function readInput(dt) {
    if (bufferT > 0 && (bufferT -= dt) <= 0) buffered = null;
    move.x = move.y = 0; want.set(0, 0, 0);
    if (!input.enabled || !hero.alive) { buffered = null; return; }
    input.move(move);
    const s = Math.sin(cam.yaw), c = Math.cos(cam.yaw), pr = input.pressed;
    want.set(s * move.y - c * move.x, 0, c * move.y + s * move.x);
    const put = a => { buffered = a; bufferT = BUFFER; }, throwing = hero.weapon === 'spear' && hero.spearInHand;
    if (pr('attack') && !(throwing && hero.aiming)) put('attack');
    if (pr('alt') && hero.weapon !== 'bow' && !throwing) put('alt');
    if (pr('drink')) put('drink');
    if (pr('interact')) put('interact');
    for (let i = 0; i < 3; i++) if (pr('weapon' + (i + 1))) put(ORDER[i]);
    if (pr('next') || pr('prev')) put(ORDER[(ORDER.indexOf(WEAPONS[buffered] ? buffered : hero.weapon) + (pr('next') ? 1 : 2)) % 3]);
    if (pr('roll')) put('roll');

    if (stealth && pr('sneak') && hero.action !== 'takedown') setSneak(!hero.sneaking);
    if (pr('lock')) {
      if (hero.lockTarget) setLock(null);
      else { const g = pickLock(); if (g) setLock(g); else cam.yaw = hero.yaw; }    // nobody there: look ahead
    }
    if (hero.lockTarget && !hero.aiming) {      // a quick flick of the mouse moves the lock to the next giant that way
      flick = damp(flick, 0, 5, dt) - input.lookX * input.sensitivity;
      if (Math.abs(flick) > 0.55) { const g = pickLock(Math.sign(flick)); flick = 0; if (g) setLock(g); }
    }
  }

  function consume() {
    const b = buffered; if (!b || !freeFor(b)) return;
    buffered = null;
    if (b === 'roll') startRoll();
    else if (b === 'attack') { if (hero.weapon === 'bow') startDraw(); else startMelee(false); }
    else if (b === 'alt') startMelee(true);
    else if (b === 'drink') {
      if (hero.wine <= 0) events.emit('ui:toast', { text: 'You have no wine left.' });
      else if (hero.hp >= hero.maxHp) events.emit('ui:toast', { text: 'You are not hurt.' });
      else { end(); stopAim(); healed = false; begin('drink', HERO.drinkTime); events.emit('hero:drink', {}); }
    } else if (b === 'interact') {
      const v = stealth && findVictim();
      if (v) { victim = v; stabbed = false; end(); stopAim(); begin('takedown', TAKEDOWN_TIME); events.emit('hero:takedown', { soldier: v }); return; }
      if (!hero.spearInHand && combat.tryPickupSpear(hero.position)) {
        end(); stopAim(); setSpear(true); hero.setWeapon('spear'); begin('pickup', PICKUP_TIME);
      }
    } else { if (attack) end(); hero.setWeapon(b); }
  }

  function updateAim(dt) {
    const w = hero.weapon, alt = input.held('alt'), lmb = input.held('attack');
    if (w === 'bow') {
      if (hero.action === 'shoot' && !freeFor('attack')) { hero.aiming = true; return; }
      if (!freeFor('attack')) { stopAim(); return; }
      if (lmb) startDraw();
      if (drawing) {
        hero.draw = Math.min(1, hero.draw + dt / WEAPONS.bow.drawTime);
        if (!lmb) wantShot = true;              // a quick tap still looses a short shot, at MIN_DRAW
      }
      hero.aiming = alt || drawing;
    } else if (hero.action === 'throw') hero.aiming = true;
    else if (w === 'spear' && hero.spearInHand && freeFor('attack')) {
      if (alt) {
        if (!hero.aiming) { end(); hero.aiming = true; hero.draw = 0; events.emit('hero:draw', {}); }
        hero.draw = Math.min(1, hero.draw + dt / WEAPONS.spear.throw.drawTime);
      }
      if (hero.aiming && (!alt || input.pressed('attack'))) {
        // A very short press of the right button only raises and lowers the spear.
        if ((!alt && hero.draw < 0.15) || !input.enabled || !spend(WEAPONS.spear.throw.cost)) { stopAim(); return; }
        throwCharge = hero.draw; thrown = false; begin('throw', WEAPONS.spear.throw.time);
      }
    } else stopAim();
  }

  const sneakBroken = () => hero.sneaking && (hero.action === 'roll' || !!attack || hero.action === 'throw' || input.pressed('sprint'));
  /** How far away he can be heard (metres). */
  function loudness(speed, dt) {
    fightT = attack || hero.action === 'throw' ? 0.6 : Math.max(0, fightT - dt);
    return fightT > 0 ? 9 : hero.action === 'roll' ? 7 : speed < 0.4 ? 0 : hero.sneaking ? 1.2 : speed > 7 ? 12 : speed > 3.6 ? 6 : 3;
  }

  function pushFromGiants(dt) {
    if (hero.action === 'roll' || hero.action === 'takedown' || !hero.alive || dt <= 0) return;
    for (const g of giants) {
      if (!g.alive || g.removed) continue;
      const dx = hero.position.x - g.position.x, dz = hero.position.z - g.position.z, R = g.radius * 0.75 + hero.radius, d = Math.hypot(dx, dz);
      if (d >= R) continue;
      const s = Math.min(R - d, 11 * dt) / dt, nx = d > 1e-3 ? dx / d : 1, nz = d > 1e-3 ? dz / d : 0;
      moveOnGround(world, hero.position, nx * s, nz * s, hero.radius, dt);
    }
  }

  function update(dt) {
    time += dt; actionTime += dt; noStamT -= dt; comboT -= dt; graceT -= dt;
    const l = hero.lockTarget;
    if (l && (!l.alive || l.removed || reach(l) > LOCK_RANGE || !giants.includes(l))) setLock(null);

    readInput(dt);
    if (hero.action && hero.action !== 'die' && actionTime >= actionDur) { if (hero.action === 'throw') stopAim(); end(); }
    if (hero.alive) { consume(); updateAim(dt); }

    const v = hero.velocity, pos = hero.position, t = progress(), moving = move.x !== 0 || move.y !== 0, oy = pos.y;
    let face = null, turn = 15;
    sprinting = false;

    if (sneakBroken()) setSneak(false);
    if (hero.action === 'takedown') {
      v.x = v.z = 0;
      if (victim) {
        const g = victim, a = Math.atan2(g.position.x - pos.x, g.position.z - pos.z), gap = reach(g) - 0.55;
        face = a; turn = 25; if (gap > 0 && t < 0.4) { const s = Math.min(gap / Math.max(dt, 1e-3), 6); v.x = Math.sin(a) * s; v.z = Math.cos(a) * s; }
        if (!stabbed && t >= 0.45) {
          stabbed = true; tmp.copy(g.position); tmp.y += 1.2;
          if (g.alive) g.takeHit({ damage: 9999, poise: 0, part: 'torso', point: tmp.clone(), dir: new THREE.Vector3(Math.sin(a), 0, Math.cos(a)), weapon: 'sword', attack: 'takedown', silent: true, by: hero });
          victim = null;
        }
      }
    } else if (hero.action === 'die' || hero.action === 'hurt') { v.x = damp(v.x, 0, 5, dt); v.z = damp(v.z, 0, 5, dt); }
    else if (hero.action === 'roll') {
      const s = HERO.roll.speed * (1 - 0.62 * smooth((t - 0.5) / 0.5)); v.x = rollDir.x * s; v.z = rollDir.z * s;
      face = Math.atan2(rollDir.x, rollDir.z); turn = 30;
    } else if (attack) {
      const [a0, a1] = attack.active;
      if (target && target.alive) attackYaw = Math.atan2(target.position.x - pos.x, target.position.z - pos.z);
      if (t < a1) { face = attackYaw; turn = t < a0 ? 18 : 5; }
      else if (moving && !hero.lockTarget) { face = Math.atan2(want.x, want.z); turn = 3; }
      if (t >= 0.1 && t < a1 && lungeLeft > 0 && dt > 0) {
        let s = Math.min(attack.lunge * LUNGE / ((a1 - 0.1) * attack.time), lungeLeft / dt);
        if (target && target.alive) s = Math.min(s, Math.max(0, reach(target) - target.radius - hero.radius - 0.35) / dt);
        lungeLeft -= s * dt; v.x = Math.sin(attackYaw) * s; v.z = Math.cos(attackYaw) * s;
      } else { const s = t >= a1 ? 2.6 : 1; v.x = damp(v.x, want.x * s, 14, dt); v.z = damp(v.z, want.z * s, 14, dt); }
      if (t >= a0 && !swung) { swung = true; events.emit('hero:swing', { weapon: hero.weapon, attack: hero.action }); }
    } else {
      let speed = HERO.run;
      if (hero.aiming) speed = hero.weapon === 'bow' && !input.held('alt') ? HERO.walk : HERO.aimSpeed;
      else if (hero.action === 'drink') speed = HERO.aimSpeed;
      else if (hero.action === 'pickup') speed = 1.2;
      else if (input.held('sprint') && moving && !exhausted && !hero.sneaking) { sprinting = true; speed = HERO.sprint; }
      else if (hero.lockTarget) speed *= 0.86;
      if (hero.sneaking) speed = Math.min(speed, SNEAK_SPEED); if (hero.dragging) speed = Math.min(speed, 1.35);
      speed *= 1 - 0.45 * clamp(-pos.y / 0.9, 0, 1);          // wading
      const k = moving ? 13 : 17; v.x = damp(v.x, want.x * speed, k, dt); v.z = damp(v.z, want.z * speed, k, dt);
      if (!moving && v.x * v.x + v.z * v.z < 0.0025) v.x = v.z = 0;
      if (hero.aiming) { face = cam.yaw; turn = 22; }
      else if (hero.lockTarget && !sprinting) face = Math.atan2(hero.lockTarget.position.x - pos.x, hero.lockTarget.position.z - pos.z);
      else if (moving) face = Math.atan2(want.x, want.z);
    }
    if (face !== null) hero.yaw = turnToward(hero.yaw, face, Math.abs(wrapAngle(face - hero.yaw)) * (1 - Math.exp(-turn * dt)) + 1.2 * dt);

    // Stamina
    if (sprinting && !hero.god) {
      hero.stamina -= HERO.sprintCost * dt; regenT = Math.max(regenT, 0.25);
      if (hero.stamina <= 0) { hero.stamina = 0; exhausted = true; regenT = HERO.staminaDelay; events.emit('hero:noStamina', {}); }
    }
    if (exhausted && (hero.stamina > hero.maxStamina * 0.2 || hero.god)) exhausted = false;
    if ((regenT -= dt) <= 0 && hero.alive) hero.stamina = Math.min(hero.maxStamina, hero.stamina + HERO.staminaRegen * dt);
    sprintAmt = damp(sprintAmt, sprinting ? 1 : 0, 6, dt);

    // Move
    const planned = Math.hypot(v.x, v.z), moved = dt > 0 ? moveOnGround(world, pos, v.x, v.z, hero.radius, dt) : 0;
    pushFromGiants(dt);
    v.y = dt > 0 ? (pos.y - oy) / dt : 0;
    const real = dt > 0 ? Math.min(moved / dt, planned) : planned;
    hero.noise = hero.alive ? loudness(real, dt) : 0;
    if (hero.alive && hero.action !== 'roll') {
      stride += moved;
      if (stride > 1.0 + real * 0.12 && real > 0.8) { stride = 0; events.emit('hero:step', { speed: real }); }
    }

    // Timed effects of actions
    if (hero.action === 'drink' && !healed && t >= 0.55) { healed = true; hero.wine--; hero.heal(HERO.wineHeal); }
    hero.invulnerable = hero.alive && (graceT > 0 || (hero.action === 'roll' && actionTime >= HERO.roll.iFrames[0] && actionTime <= HERO.roll.iFrames[1]));
    hero.attackActive = !!attack && t >= attack.active[0] && t <= attack.active[1];
    if (hero.attackActive) {
      strike.origin.copy(pos); strike.dir.set(Math.sin(hero.yaw), 0, Math.cos(hero.yaw));
      strike.range = attack.range; strike.arc = attack.arc; strike.maxHeight = attack.maxHeight; strike.damage = attack.damage * hero.damageMul;
      strike.poise = attack.poise; strike.weapon = hero.weapon; strike.attack = hero.action; strike.hitSet = hitSet;
      strike.maxTargets = maxTargets;
      for (const h of combat.strikeGiants(strike)) if (h.blocked && attack && (hero.action.startsWith('slash') || hero.action === 'thrust1')) {
        attack = null; hero.attackActive = false; combo = 0; begin('hurt', RECOIL_TIME); hero.velocity.set(-Math.sin(hero.yaw) * 3, 0, -Math.cos(hero.yaw) * 3); break; // his shield throws the blade back
      }
    }

    // Pose
    if (flash > 0) { flash = Math.max(0, flash - dt * 5); model.setFlash(flash); }
    const s = Math.sin(hero.yaw), c = Math.cos(hero.yaw), scale = real / Math.max(planned, 1e-3);
    pose.speed = real; pose.moveX = (v.x * c - v.z * s) * scale; pose.moveZ = (v.x * s + v.z * c) * scale;
    pose.action = hero.action; pose.t = progress(); pose.weapon = hero.weapon; pose.aiming = hero.aiming; pose.draw = hero.draw;
    pose.aimPitch = damp(pose.aimPitch, hero.aiming ? cam.pitch : 0, 18, dt); pose.dead = !hero.alive; pose.sneak = damp(pose.sneak, hero.sneaking ? 1 : 0, 9, dt); pose.elapsed = time;
    model.root.position.copy(pos); model.root.rotation.y = hero.yaw;
    model.animate(pose, dt);

    // Camera, and then launches, so that a shot uses the view the player sees
    const bow = hero.weapon === 'bow';
    view.alive = hero.alive; view.aiming = hero.aiming; view.zoom = !hero.aiming ? 0 : bow && !input.held('alt') ? 0.6 : 1;
    view.fovAim = bow ? 44 : 50; view.sprint = sprintAmt; view.target = hero.lockTarget; view.giants = giants; view.low = pose.sneak;
    cam.update(dt, view);
    if (drawing && wantShot && hero.draw >= MIN_DRAW) {
      const charge = (hero.draw - MIN_DRAW) / (1 - MIN_DRAW);
      drawing = wantShot = false; hero.draw = 0;
      if (spend(WEAPONS.bow.cost)) { if (!hero.infiniteArrows) hero.arrows--; launch('bow', charge); begin('shoot', WEAPONS.bow.shootTime); }
    }
    if (hero.action === 'throw' && !thrown && progress() >= WEAPONS.spear.throw.release) {
      thrown = true; launch('spear', throwCharge); setSpear(false); hero.draw = 0;
    }
  }
  return hero;
}
