// Behaviour of the warriors in the streets of Troy; one class for both sides. The object has the same shape as a giant,
// so combat, hero, camera and HUD can deal with it. Hits that carry `by` come from other soldiers, all others from the hero.
import * as THREE from 'three';
import { HUMAN_ACTIONS, SOLDIERS } from '../core/config.js';
import { clamp, damp, moveOnGround, turnToward, wrapAngle } from '../core/physics.js';
import { createSoldierModel } from './soldierModel.js';
import { createTroyNav } from './nav.js';
import { AI_DAMAGE, ATTACKS, BREAKERS, COMMIT, CROWD, HALF_ARC, HERO_ARCHERS, HERO_MELEE, POISE, greekName, inLane, lineClear, noise, poolFor } from './soldier-util.js';

const SIGHT = 26, CORPSE = 7, SINK = 1.6, RADIUS = 0.42, EYE = 1.6;
const FAN = [1.0, -1.0, 1.75, -1.75, 2.4, -2.4, 0.45, -0.45];
const rnd = (a, b) => a + Math.random() * (b - a);
const melee = s => ATTACKS.has(s.action) && s.action !== 'shoot';
let nextId = 100000;   // far from the ids of giants
const way = { x: 0, z: 0 }, muzzle = new THREE.Vector3(), aim = new THREE.Vector3();

export function createSoldier({ scene, world, combat, events, missiles, faction = 'trojan', role = 'spearman', x = 0, z = 0, yaw = 0, seed = Math.floor(Math.random() * 1e6), asleep = false, name }) {
  const K = SOLDIERS[role], greek = faction === 'greek', boss = !!K.boss, noble = role === 'menelaus', sturdy = boss || noble || role === 'captain', archer = role === 'archer';
  const model = createSoldierModel({ faction, role, seed }), nav = createTroyNav(world), pool = poolFor(events);
  const pose = { speed: 0, moveX: 0, moveZ: 0, turn: 0, action: null, t: 0, guard: 0, aimPitch: 0, draw: 0, alert: 0, elapsed: Math.random() * 10 };
  const position = new THREE.Vector3(x, 0, z);
  if (!nav.isOpen(x, z)) search: for (let r = 0.5; r < 12; r += 0.5) for (let k = 0; k < 12; k++) {
    const px = x + Math.sin(k * Math.PI / 6) * r, pz = z + Math.cos(k * Math.PI / 6) * r;
    if (nav.isOpen(px, pz)) { position.x = px; position.z = pz; break search; }
  }
  position.y = world.heightAt(position.x, position.z);

  let order = { type: greek ? 'follow' : 'hold', x: position.x, z: position.z, r: greek ? 8 : 14 }, arrived = false;
  let time = pool.clock, tick = Math.random() * 0.2, hero = null, friends = [], foes = [];
  let vx = 0, vz = 0, kx = 0, kz = 0, wantX = 0, wantZ = 0, faceYaw = yaw, turnRate = 7, lastYaw = yaw;
  let dur = 1, committed = false, fired = false, slow = 1, stepIn = 0;
  let next = pickAttack(), cd = rnd(0.1, 0.9), chain = 0, backT = 0, side = Math.random() < 0.5 ? 1 : -1, sideT = rnd(1, 3), nearT = 0, laneT = 0, closeT = 0;
  const lane = rnd(-1, 1);
  let guardOn = false, guardT = rnd(0, 1), guardOff = 0, reactedTo = null, flinchCd = 0, sinceHit = 99, flash = 0;
  let alert = greek, sees = false, unseenT = 0, lastX = 0, lastZ = 0, forgetT = 0, provoked = 0, wakeT = -1, phase = 0, phaseDue = false;
  let navT = 0, navX = position.x, navZ = position.z, navOk = false, steerA = 0, stuckT = 0, detourT = 0, corpseT = 0;
  let goalX = position.x, goalZ = position.z, goalR = 0.8, goalRun = false, moving = false, lookT = rnd(1, 4), lookYaw = yaw;

  const g = {
    id: nextId++, kind: role, human: true, faction, role, boss, name: name || (greek && !noble ? greekName() : K.name), position, yaw, radius: RADIUS, height: 1.85,
    hp: K.hp, maxHp: K.hp, poise: K.poise, maxPoise: K.poise, state: 'idle', action: null, t: 0, alive: true, downed: false, removed: false, disposed: false,
    hitSpheres: model.hitSpheres, model, target: null, engaged: false, asleep: false, withdrawn: false, guard: 0, kleos: K.kleos,
    get aggroed() { return alert && g.alive; }, get phase() { return phase; },
    takeHit, update, dispose,
    wake() { if (g.asleep && g.alive) { g.asleep = false; wakeT = -1; setAction('wake'); } },
    /** Wake after a moment (alarm, noise of fighting). Awake Trojans become watchful. */
    rouse(delay) { if (g.asleep) { if (wakeT < 0 || delay < wakeT) wakeT = delay; } else notice(false); },
    /** {type:'attack'|'follow'|'goto'|'hold', x, z, r} */
    order(o) {
      order = { type: o.type, x: o.x ?? position.x, z: o.z ?? position.z, r: o.r ?? (o.type === 'goto' ? 3 : 10) }; arrived = false; moving = false; navT = 0; forgetT = 0; tick = 0;
      if (o.type === 'attack' && !g.asleep) alert = true;
    },
    get orderType() { return order.type; }, get arrived() { return arrived; },
  };

  // ---------- actions ----------
  function setAction(a) {
    g.action = a; g.t = 0; committed = fired = false; slow = 1; stepIn = 0; g.downed = a === 'fall' || a === 'downed';
    if (a) dur = HUMAN_ACTIONS[a].time / (boss && ATTACKS.has(a) ? 1 + phase * 0.11 : 1);
    if (a && !ATTACKS.has(a) && a !== 'shout' && a !== 'block') chain = 0;
    g.state = !a ? 'idle' : ATTACKS.has(a) ? 'attack' : a === 'die' ? 'dead' : a === 'flinch' || a === 'block' ? 'hurt' : g.downed || a === 'rise' ? 'downed' : a;
  }
  function pickAttack() {
    const list = archer ? ['slash'] : K.actions, a = list[Math.floor(Math.random() * list.length)];
    return a === 'bash' && Math.random() < 0.4 ? list[0] : a;
  }
  function notice(call = true) {
    if (alert || !g.alive) return; alert = true; tick = Math.min(tick, 0.15);
    if (!greek) events.emit('giant:aggro', { giant: g });
    if (call) for (const o of friends) if (o !== g && o.alive && !o.asleep && Math.hypot(o.position.x - position.x, o.position.z - position.z) < 12) o.rouse?.(0);
  }
  function shout(chance) {
    if (g.action || time < pool.shoutAt || Math.random() > chance) return false;
    pool.shoutAt = time + rnd(3.5, 6); setAction('shout'); return true;
  }
  const offscreen = () => hero && Math.abs(wrapAngle(Math.atan2(position.x - hero.position.x, position.z - hero.position.z) - (hero.cameraYaw ?? hero.yaw))) > 0.95;
  /** At most three blades and two bows against the hero at one time, and never two beginning together. */
  function mayStrike(T, a) {
    if (T !== hero) return true;
    const bow = a === 'shoot'; let n = 0;
    for (const o of friends) if (o !== g && o.alive && o.target === hero && (bow ? o.action === 'shoot' : melee(o))) n++;
    return n < (bow ? HERO_ARCHERS : HERO_MELEE) && time - pool.heroBeat > (bow ? 0.3 : 0.45);
  }
  function startAttack(a, T) {
    setAction(a); g.guard = Math.min(g.guard, 0.5);
    if (T === hero) { pool.heroBeat = time; slow = offscreen() ? 1.6 : 1; if (!greek) events.emit('giant:attack', { giant: g, action: a }); }
  }

  // ---------- being hit ----------
  function takeHit(hit) {
    const res = { dealt: 0, killed: false, staggered: false, crit: false, blocked: false };
    if (!g.alive) return res;
    const ai = !!hit.by, ranged = hit.weapon === 'bow' || hit.attack === 'throw', head = hit.part === 'head', leg = hit.part === 'legL' || hit.part === 'legR';
    const down = g.downed, asleepNow = g.asleep || g.action === 'wake' && g.t < 0.35, p = hit.point || position;
    let mul = ranged ? (head ? (ai ? 1.3 : boss ? 1.6 : sturdy ? 2 : 2.7) : leg ? 0.85 : 1) : !ai && !sturdy ? 1.25 : 1, poise = (hit.poise || 0) * (ai ? 0.6 : 1);
    if (ai) mul *= AI_DAMAGE;
    if (down) mul *= 1.5; if (asleepNow) mul *= 3;
    const facing = hit.dir ? Math.abs(wrapAngle(Math.atan2(-hit.dir.x, -hit.dir.z) - g.yaw)) : 0;
    let blocked = K.shield && g.guard > 0.55 && facing < 1.15 && !down && !asleepNow && (!g.action || g.action === 'block' || g.action === 'shout') && !(ranged && (head || leg)), broken = false;
    if (blocked && !ai && BREAKERS.has(hit.attack)) { blocked = false; broken = true; guardOff = 1.6; g.guard = 0; poise *= 1.4; }
    if (blocked) { mul *= 0.25; poise *= 1.9; }
    const dealt = Math.max(0, (hit.damage || 0) * mul), floor = noble ? g.maxHp * 0.25 : 0;
    res.dealt = dealt; res.blocked = blocked; res.crit = !blocked && ((ranged && head) || down || asleepNow);
    g.hp = Math.max(floor, g.hp - dealt); sinceHit = 0; flash = Math.max(flash, blocked ? 0.2 : ai ? 0.35 : 0.8);
    if (ai || blocked || broken) events.emit('clash', { x: p.x, y: p.y ?? position.y + 1.2, z: p.z, kind: blocked || broken ? 'shield' : 'flesh' });
    if (greek) events.emit('greek:hit', { soldier: g, amount: dealt });
    noise(pool, position.x, position.z);
    const push = (blocked ? 1.6 : ai ? 2 : sturdy ? 2.4 : 4.6) * (hit.knockback ? hit.knockback / 3 : 1);
    if (hit.dir && !down) { const l = Math.hypot(hit.dir.x, hit.dir.z) || 1; kx = hit.dir.x / l * push; kz = hit.dir.z / l * push; }
    if (g.hp <= 0) {
      g.asleep = false; setAction('die'); g.alive = false; g.poise = 0; g.target = null; g.engaged = false; res.killed = true;
      if (greek) events.emit('greek:died', { soldier: g }); else events.emit('giant:died', { giant: g, byHero: !ai });
      return res;
    }
    if (!ai && hero) { provoked = 14; unseenT = 0; forgetT = 0; lastX = hero.position.x; lastZ = hero.position.z; if (g.target !== hero && !g.asleep) { g.target = null; tick = 0; } }
    notice();
    if (noble && g.hp <= g.maxHp * 0.27 && !g.withdrawn) { g.withdrawn = true; g.target = null; g.engaged = false; }
    if (boss) { const due = g.hp <= g.maxHp * 0.3 ? 2 : g.hp <= g.maxHp * 0.6 ? 1 : 0; if (due > phase) phaseDue = true; }
    if (down || g.action === 'rise') return res;
    g.poise -= poise * (head && ranged ? 1.5 : 1) * (asleepNow ? 2 : 1);
    if (g.poise <= 0) {
      g.poise = 0; g.asleep = false; setAction('fall'); res.staggered = true;
      if (!greek) events.emit('giant:downed', { giant: g });
    } else if (asleepNow) { if (g.asleep) g.wake(); }
    else if (blocked) { setAction('block'); if (Math.random() < 0.4) cd = Math.min(cd, 0.35); }      // sometimes he answers at once
    else if (flinchCd <= 0 && !(committed && !fired && !broken && (sturdy || !ranged && !BREAKERS.has(hit.attack))) && !(ai && Math.random() < 0.55)) {
      flinchCd = sturdy ? 2.5 : ai ? 1.6 : 0; setAction('flinch'); cd = Math.max(cd, ai ? 0.3 : 0.5); guardOff = Math.max(guardOff, sturdy ? 0.25 : 0.4); if (Math.random() < 0.55) { guardOn = true; guardT = 1; }
    }
    return res;
  }

  // ---------- blows ----------
  function runAttack(T, d, dt) {
    const a = g.action, A = HUMAN_ACTIONS[a], k = g.t / A.impact, shot = a === 'shoot';
    if (!committed) {
      faceYaw = T ? Math.atan2(T.position.x - position.x, T.position.z - position.z) : g.yaw; turnRate = shot ? 5 : 4;
      if (T && !shot && d > A.range * 0.72) { const v = a === 'heavy' ? 3.4 : 2.6; wantX = Math.sin(g.yaw) * v; wantZ = Math.cos(g.yaw) * v; }
      if (k >= COMMIT[a]) {
        committed = true; stepIn = T && !shot && d > 1.5 ? (a === 'heavy' ? 2.4 : 1.2) : 0;
        if (shot && T) { // from here the arrow no longer follows him
          const time2 = 0.2 + d / 30, L = T === hero ? rnd(0.3, 1.05) * time2 : 0.6 * time2, v = T.velocity;
          aim.set(T.position.x + (v ? v.x * L : 0), T.position.y + 1.15, T.position.z + (v ? v.z * L : 0)); g.aimX = aim.x; g.aimY = aim.y; g.aimZ = aim.z;
        }
      }
    } else { faceYaw = g.yaw; if (stepIn && !fired) { wantX = Math.sin(g.yaw) * stepIn; wantZ = Math.cos(g.yaw) * stepIn; } }
    if (fired || k < 1) return;
    fired = true;
    if (shot) {
      model.getMuzzle(muzzle); aim.set(g.aimX, g.aimY, g.aimZ);
      if (!shotClear(aim.x, aim.y, aim.z)) { setAction(null); cd = 0.5; laneT = 1; return; }
      const wide = (T === hero ? 0.012 : 0.03) * d; aim.x += rnd(-wide, wide); aim.z += rnd(-wide, wide); aim.y += rnd(-wide, wide) * 0.6;
      missiles?.shoot({ origin: muzzle, target: aim, speed: 30, damage: A.damage * K.damageMul, faction, by: g }); return;
    }
    let hit = false;
    if (T && T.alive && !T.removed) {
      const dx = T.position.x - position.x, dz = T.position.z - position.z, fx = Math.sin(g.yaw), fz = Math.cos(g.yaw), ahead = dx * fx + dz * fz, off = Math.abs(dx * fz - dz * fx);
      const reach = d <= A.range + 0.3 && Math.abs(T.position.y - position.y) < 1.8;
      hit = reach && (HALF_ARC[a] ? Math.abs(wrapAngle(Math.atan2(dx, dz) - g.yaw)) < HALF_ARC[a] : ahead > 0 && off < 0.62);
      if (hit && T === hero) combat.strikeHero({ giant: g, x: hero.position.x, z: hero.position.z, radius: 0.5, damage: A.damage * K.damageMul, knockback: A.knockback, attack: a });
      else if (hit) T.takeHit({ damage: A.damage * K.damageMul, poise: POISE[a], part: 'torso', point: new THREE.Vector3(T.position.x - dx / d * 0.35, T.position.y + 1.2, T.position.z - dz / d * 0.35), dir: new THREE.Vector3(dx / d, 0, dz / d), weapon: a === 'thrust' ? 'spear' : 'sword', attack: a, knockback: A.knockback, by: g });
    }
    const px = position.x + Math.sin(g.yaw) * 1.6, pz = position.z + Math.cos(g.yaw) * 1.6;
    if (!hit && T !== hero) events.emit('clash', { x: px, y: position.y + 1.3, z: pz, kind: 'miss' });
    if (!greek && T === hero) events.emit('giant:impact', { giant: g, action: a, x: px, z: pz, power: a === 'heavy' ? 0.25 : 0.1 });
    noise(pool, position.x, position.z);
  }
  /** Nothing solid and no friend between the bow and the point. */
  function shotClear(tx, ty, tz) {
    const mx = position.x + Math.sin(g.yaw) * 0.4, mz = position.z + Math.cos(g.yaw) * 0.4;
    if (!lineClear(world, mx, position.y + 1.45, mz, tx, ty, tz)) return false;
    for (const o of friends) if (o !== g && o.alive && inLane(mx, mz, tx, tz, o.position, 0.75)) return false;
    return !(greek && hero && hero.alive && inLane(mx, mz, tx, tz, hero.position, 1));
  }

  // ---------- choosing (4-5 times a second) ----------
  function wanted(e, isHero, d) {
    if (isHero) { if (!sees && unseenT > 1.2 && !(order.type === 'attack' && forgetT <= 0)) return g.target === hero && forgetT <= 0; }
    else if (e.asleep) return order.type === 'attack' && d < 20;
    if (e.withdrawn) return false;
    if (order.type === 'attack' || (isHero && provoked > 0)) return true;
    if (order.type === 'follow') { const h = hero ? Math.hypot(e.position.x - hero.position.x, e.position.z - hero.position.z) : 0; return h < (e === g.target ? 20 : 16) && d < 24; }
    if (order.type === 'goto' && !arrived) return d < 9;
    return d < SIGHT && Math.hypot(e.position.x - order.x, e.position.z - order.z) < order.r + (greek ? 6 : 16);
  }
  function crowd(e, isHero) { let n = 0; for (const o of friends) if (o !== g && o.alive && o.target === e && (!isHero || (o.role === 'archer') === archer)) n++; return n; }
  function score(e, isHero) {
    if (!e || !e.alive || e.removed) return Infinity;
    const d = Math.hypot(e.position.x - position.x, e.position.z - position.z);
    if (!wanted(e, isHero, d)) return Infinity;
    let s = d;
    if (!nav.clear(position.x, position.z, e.position.x, e.position.z)) { s = nav.distance(position.x, position.z, e.position.x, e.position.z); if (s === Infinity || (order.type !== 'attack' && s > 38)) return Infinity; }
    const n = crowd(e, isHero), most = isHero ? (archer ? HERO_ARCHERS : HERO_MELEE + 1) : CROWD;
    return s + n * (isHero ? 1.2 : 3) + (n >= most ? (isHero ? 14 : 40) : 0) - (e === g.target ? 3 : 0) - (isHero ? 5 + clamp(provoked, 0, 6) : 0) + (e.downed && !isHero ? -1.5 : 0);
  }
  function look() {
    if (greek || !hero || !hero.alive) { sees = false; return; }
    const dx = hero.position.x - position.x, dz = hero.position.z - position.z, d = Math.hypot(dx, dz), ang = Math.abs(wrapAngle(Math.atan2(dx, dz) - g.yaw));
    const was = sees;
    sees = d < (alert ? 45 : SIGHT) && (alert || ang < 1.5 || d < 5) && lineClear(world, position.x, position.y + EYE, position.z, hero.position.x, hero.position.y + 1.4, hero.position.z);
    if (sees) { lastX = hero.position.x; lastZ = hero.position.z; unseenT = 0; forgetT = 0; if (!was && !alert) { notice(); cd = Math.max(cd, 0.7); } }
    else if (alert && unseenT < 0.9 && d < 25) { lastX = hero.position.x; lastZ = hero.position.z; }   // he saw which way the hero turned
  }
  function choose() {
    look();
    if (!alert) { // he notices enemies he can see
      for (const e of foes) if (e.alive && !e.removed) {
        const dx = e.position.x - position.x, dz = e.position.z - position.z, d = Math.hypot(dx, dz);
        if (d < SIGHT * 0.8 && (d < 5 || Math.abs(wrapAngle(Math.atan2(dx, dz) - g.yaw)) < 1.5) && lineClear(world, position.x, position.y + EYE, position.z, e.position.x, e.position.y + 1.4, e.position.z)) { notice(); break; }
      }
      if (!alert) return;
    }
    let best = greek ? null : hero, bs = greek || !hero ? Infinity : score(hero, true);
    if (bs === Infinity) best = null;
    for (const e of foes) { const s = score(e, false); if (s < bs) { bs = s; best = e; } }
    if (best !== g.target) {
      const had = !!g.target; g.target = best; g.engaged = false; navT = 0; nearT = 0;
      if (best && !had) shout(greek ? 0.12 : 0.3);
    }
    const T = g.target; if (!T) { g.engaged = false; return; }
    const d = Math.hypot(T.position.x - position.x, T.position.z - position.z), cap = T === hero ? (archer ? HERO_ARCHERS : HERO_MELEE) : CROWD;
    let n = 0, far = null, fd = d + 1.5;
    for (const o of friends) if (o !== g && o.alive && o.target === T && o.engaged && (T !== hero || (o.role === 'archer') === archer)) {
      n++; const od = Math.hypot(o.position.x - T.position.x, o.position.z - T.position.z); if (od > fd && !ATTACKS.has(o.action)) { fd = od; far = o; }
      // men on the same foe spread around him
      const a = wrapAngle(Math.atan2(position.x - T.position.x, position.z - T.position.z) - Math.atan2(o.position.x - T.position.x, o.position.z - T.position.z)); if (Math.abs(a) < 0.75) { side = a >= 0 ? 1 : -1; sideT = 1; }
    }
    if (g.engaged && (n >= cap || d > 9 && !archer)) g.engaged = false;
    else if (!g.engaged && (d < 9 || archer)) { if (n < cap) g.engaged = true; else if (far) { far.engaged = false; g.engaged = true; } }
  }
  /** Where to be when there is nobody to fight. */
  function station(ctx) {
    goalRun = false; goalR = 0.8;
    if (order.type === 'follow' && hero) {
      const list = ctx.greeks || []; let i = 0; for (const o of list) { if (o === g) break; if (o.alive && o.orderType === 'follow') i++; }
      const hx = hero.position.x, hz = hero.position.z, dh = Math.hypot(hx - position.x, hz - position.z), a = pool.fan.yaw + FAN[i % 8] + (i > 7 ? 0.25 : 0);
      let r = 3.5 + (i % 4 >> 1) * 1.4 + (i > 7 ? 1.6 : 0), found = false;
      for (const s of [1, 0.85]) { const px = hx + Math.sin(a) * r * s, pz = hz + Math.cos(a) * r * s; if (nav.isOpen(px, pz) && nav.clear(hx, hz, px, pz)) { goalX = px; goalZ = pz; found = true; break; } }
      if (!found) { goalX = hx; goalZ = hz; goalR = Math.min(3 + i * 0.6, 6.8); }           // a narrow lane: one behind the other
      const off = Math.hypot(goalX - position.x, goalZ - position.z); goalRun = off > 3.2 || dh > 7.5 || Math.hypot(hero.velocity?.x || 0, hero.velocity?.z || 0) > 4;
      if (!moving && off < goalR + 1.2) { goalX = position.x; goalZ = position.z; }
      return;
    }
    goalX = order.x; goalZ = order.z; const off = Math.hypot(goalX - position.x, goalZ - position.z);
    if (order.type === 'goto') { if (off < order.r) arrived = true; goalR = Math.min(order.r, 1 + Math.abs(lane) * order.r * 0.7); goalRun = off > order.r + 2; }
    else if (order.type === 'attack') { goalR = 3; goalRun = off > 6; }
    else { goalR = moving ? 1 : 3; goalRun = off > 8; }
    if (!moving && off < goalR + 1) { goalX = position.x; goalZ = position.z; }
  }

  // ---------- walking ----------
  function goTo(tx, tz, speed, dt) {
    if ((navT -= dt) <= 0) {
      navT = 0.2 + Math.random() * 0.06; navOk = nav.next(position.x, position.z, tx, tz, way); if (navOk) { navX = way.x; navZ = way.z; }
      steerA = 0;
      if (navOk && detourT <= 0) { // pass round a man who stands in the way
        const b = Math.atan2(navX - position.x, navZ - position.z);
        for (const list of [friends, foes]) for (const o of list) if (o !== g && o.alive && o !== g.target) {
          const dx = o.position.x - position.x, dz = o.position.z - position.z, dd = Math.hypot(dx, dz); if (dd > 1.7 || dd < 0.01) continue;
          const a = wrapAngle(Math.atan2(dx, dz) - b); if (Math.abs(a) < 0.6 && Math.hypot(o.vx || 0, o.vz || 0) < speed * 0.6) steerA = a >= 0 ? -0.75 : 0.75;
        }
      }
    }
    if (!navOk) return false;
    const dx = navX - position.x, dz = navZ - position.z, l = Math.hypot(dx, dz); if (l < 0.1) { navT = 0; return true; }
    let a = Math.atan2(dx, dz) + steerA; if (detourT > 0) { detourT -= dt; a += side * 1.1; }
    wantX = Math.sin(a) * speed; wantZ = Math.cos(a) * speed; return true;
  }
  /** Free movement in a direction (circling, giving ground); bends at walls. */
  function step(a, speed) {
    for (const o of [0, 0.6, -0.6, 1.2, -1.2]) { const b = a + o; if (nav.isOpen(position.x + Math.sin(b) * 0.9, position.z + Math.cos(b) * 0.9)) { wantX = Math.sin(b) * speed; wantZ = Math.cos(b) * speed; return true; } }
    side = -side; return false;
  }

  // ---------- fighting ----------
  function fight(T, d, dt) {
    const isHero = T === hero, to = Math.atan2(T.position.x - position.x, T.position.z - position.z);
    if (isHero && !sees && unseenT > 1.2 && order.type !== 'attack') { // go and look where he was last seen
      g.state = 'search'; goTo(lastX, lastZ, K.run * 0.75, dt); faceYaw = wantX || wantZ ? Math.atan2(wantX, wantZ) : lookYaw;
      if (Math.hypot(lastX - position.x, lastZ - position.z) < 1.5 || unseenT > 9 || !navOk) { wantX = wantZ = 0; if ((lookT -= dt) < 0) { lookT = rnd(0.8, 1.5); lookYaw = g.yaw + rnd(-1.6, 1.6); } if (unseenT > 5) { forgetT = 5; g.target = null; g.engaged = false; } }
      return;
    }
    faceYaw = to; turnRate = 7;
    if ((sideT -= dt) <= 0) { sideT = rnd(1.5, 4); if (Math.random() < 0.5) side = -side; }
    if (archer) { closeT = d < 2.8 ? closeT + dt : Math.max(0, closeT - dt * 0.5); if (closeT < 0.9 && bowman(T, d, to, dt)) return; }
    const reach = HUMAN_ACTIONS[next].range, ring = g.engaged ? Math.max(reach, 2.3) + 0.75 : 5.2 + (g.id % 3) * 0.6, ready = g.engaged && cd <= 0 && (!isHero || sees || d < 4);
    if (d > ring + 2 || !nav.clear(position.x, position.z, T.position.x, T.position.z)) {
      g.state = 'chase';
      const off = Math.min(d, 14) / 14 * lane * 2.2, straight = d < 25 && nav.isOpen(T.position.x + Math.cos(to) * off, T.position.z - Math.sin(to) * off); // come up in a loose line
      goTo(T.position.x + (straight ? Math.cos(to) * off : 0), T.position.z - (straight ? Math.sin(to) * off : 0), d > ring + 4 ? K.run : K.run * 0.75, dt);
      if (d > 8 && (wantX || wantZ)) faceYaw = Math.atan2(wantX, wantZ);
      return;
    }
    if (backT > 0) { backT -= dt; g.state = 'circle'; if (d < ring + 0.6) step(to + Math.PI + side * 0.5, K.walk * 1.25); return; }
    if (ready) {
      if (next === 'bash' && d > 3.2 || (nearT += dt) > 2.2) { next = pickAttack(); nearT = 0; }
      if (d <= HUMAN_ACTIONS[next].range + (next === 'thrust' ? -0.1 : 0.3)) { if (Math.abs(wrapAngle(to - g.yaw)) < 0.5 && mayStrike(T, next)) { nearT = 0; startAttack(next, T); return; } }
      else { g.state = 'chase'; wantX = Math.sin(to) * K.walk * 1.7; wantZ = Math.cos(to) * K.walk * 1.7; return; }
    }
    g.state = 'circle';
    if (!g.engaged && isHero && shout(dt * 0.12)) return;
    const err = clamp((d - ring) / 1.2, -1, 1), a = to + side * (Math.PI / 2 - err * 1.25);
    if (Math.abs(err) > 0.15 || !g.engaged || sideT > 0.9) step(a, K.walk * (0.55 + 0.6 * Math.abs(err)));
  }
  /** True when the bow (and not the sword) is what he deals with now. */
  function bowman(T, d, to, dt) {
    if (d < 9) { // give ground if there is any
      g.state = 'circle'; const moved = d < 7.5 && step(to + Math.PI + side * 0.3, K.run * 0.7);
      if (moved && d < 5 && cd < 1.5) return true;
      if (d < 3 && !moved) { closeT = 2; return false; }
    }
    if ((laneT -= dt) > 0 && step(to + side * Math.PI / 2, K.walk * 1.3)) { g.state = 'circle'; return true; }
    if (d > 23) { g.state = 'chase'; goTo(T.position.x, T.position.z, K.run, dt); if (wantX || wantZ) faceYaw = Math.atan2(wantX, wantZ); return true; }
    if (cd <= 0) {
      g.state = 'circle';
      if (shotClear(T.position.x, T.position.y + 1.15, T.position.z)) {
        wantX = wantZ = 0; if (Math.abs(wrapAngle(to - g.yaw)) < 0.35 && g.engaged && mayStrike(T, 'shoot')) startAttack('shoot', T);
      } else { cd = 0.25; if (nav.clear(position.x, position.z, T.position.x, T.position.z)) laneT = rnd(0.5, 1.1); else laneT = -1; }
      return true;
    }
    if (laneT < 0 && laneT > -2 && !nav.clear(position.x, position.z, T.position.x, T.position.z)) { g.state = 'chase'; goTo(T.position.x, T.position.z, K.run * 0.8, dt); return true; }
    g.state = 'circle'; if (d > 9 && sideT > 1) step(to + side * Math.PI / 2, K.walk * 0.5);
    return true;
  }
  function withdraw(dt) {
    g.state = 'withdraw'; g.hp = Math.min(g.maxHp, g.hp + g.maxHp * 0.05 * dt);
    let ax = 0, az = 0, near = 99;
    for (const e of foes) if (e.alive && !e.asleep) { const dx = position.x - e.position.x, dz = position.z - e.position.z, d = Math.hypot(dx, dz) || 1; near = Math.min(near, d); if (d < 12) { ax += dx / d / d; az += dz / d / d; } }
    if (near < 9) { const a = Math.atan2(ax, az); step(a, K.run * 0.7); faceYaw = a + Math.PI; }
    if (g.hp >= g.maxHp * 0.6) g.withdrawn = false;
  }
  function idle(d, dt) {
    const off = Math.hypot(goalX - position.x, goalZ - position.z);
    if (off > goalR) {
      moving = true; g.state = 'move';
      const catchUp = order.type === 'follow' && d > 9 ? 1.3 : 1;
      goTo(goalX, goalZ, goalRun ? K.run * catchUp : K.walk * 1.4, dt); if (wantX || wantZ) faceYaw = Math.atan2(wantX, wantZ); lookYaw = faceYaw; return;
    }
    moving = false; g.state = 'idle';
    if ((lookT -= dt) < 0) { lookT = rnd(2.5, 6); lookYaw = (order.type === 'follow' ? pool.fan.yaw : yaw) + rnd(-0.8, 0.8); }
    faceYaw = lookYaw; turnRate = 2; if (sinceHit > 6) g.hp = Math.min(g.maxHp, g.hp + 2 * dt);
  }
  function guarding(T, d, dt) {
    guardOff -= dt; if ((guardT -= dt) <= 0) { guardOn = !guardOn; guardT = guardOn ? rnd(0.9, 2.2) : rnd(0.6, sturdy ? 0.9 : 1.5); }
    if (T && d < 3.8 && T.action !== reactedTo) { // the foe begins to strike: a quick man gets the shield up
      reactedTo = T.action; if ((T === hero ? !!T.action && /slash|thrust/.test(T.action) : melee(T)) && Math.random() < (sturdy ? 0.5 : 0.4)) { guardOn = true; guardT = 0.7; }
    }
    const free = !g.action || g.action === 'block' || g.action === 'shout';
    const up = K.shield && g.alive && free && guardOff <= 0 && (g.withdrawn || (T && (d < 7 ? guardOn || !g.engaged : d < 16 && T.role === 'archer')));
    g.guard = damp(g.guard, up ? 1 : 0, up ? 9 : 12, dt);
  }

  // ---------- frame ----------
  function update(dt, ctx) {
    if (g.removed || g.disposed || dt <= 0) return;
    hero = ctx.hero || null; friends = (greek ? ctx.greeks : ctx.trojans) || []; foes = (greek ? ctx.trojans : ctx.greeks) || [];
    time += dt; if (time > pool.clock) { pool.clock = time; if (hero) turnFan(dt); }
    pose.elapsed += dt; sinceHit += dt; flinchCd -= dt; cd -= dt; provoked -= dt; forgetT -= dt; unseenT += dt;
    wantX = wantZ = 0; faceYaw = g.yaw; turnRate = 7;
    if (g.target && (!g.target.alive || g.target.removed || g.target.withdrawn)) { const won = !g.target.alive; g.target = null; g.engaged = false; tick = Math.min(tick, rnd(0.1, 0.4)); if (won) cd = Math.max(cd, 0.5); }
    const frozen = !!ctx.frozen; let T = frozen ? null : g.target, d = T ? Math.hypot(T.position.x - position.x, T.position.z - position.z) : Infinity;
    if (g.alive && !g.downed && sinceHit > 3.5) g.poise = Math.min(g.maxPoise, g.poise + g.maxPoise * 0.35 * dt);
    if (T === hero && T && g.engaged && d < 6 && /^(slash|thrust|hamstring)/.test(T.action || '') && Math.abs(wrapAngle(Math.atan2(position.x - T.position.x, position.z - T.position.z) - T.yaw)) > 0.6) cd -= dt; // his blade is busy elsewhere: press him
    if (g.asleep && !frozen) { if (wakeT >= 0 && (wakeT -= dt) < 0) g.wake(); }
    if (g.alive && !g.asleep && !frozen && (tick -= dt) <= 0) { tick = 0.18 + Math.random() * 0.07; if (!g.withdrawn && !ATTACKS.has(g.action)) { choose(); T = g.target; d = T ? Math.hypot(T.position.x - position.x, T.position.z - position.z) : Infinity; } if (!T) station(ctx); }
    if (ATTACKS.has(g.action) && !committed && !T) setAction(null);
    if (frozen && g.action === 'shout') setAction(null);

    if (g.action) {
      const A = HUMAN_ACTIONS[g.action], before = g.t, winding = ATTACKS.has(g.action) && !committed;
      g.t = g.t + dt / dur / (winding ? slow : 1);
      if (g.action === 'sleep') g.t %= 1; else g.t = Math.min(1, g.t);
      if (ATTACKS.has(g.action)) runAttack(T, d, dt);
      else if (g.action === 'shout') {
        if (T) faceYaw = Math.atan2(T.position.x - position.x, T.position.z - position.z);
        if (before < A.impact && g.t >= A.impact) { events.emit('soldier:shout', { soldier: g }); if (g.calling) { g.calling = false; events.emit('troy:reinforce', { x: position.x, z: position.z, n: 2, soldier: g }); } }
      }
      if (g.action === 'rise') g.poise = g.maxPoise * g.t;
      if (g.action && g.t >= 1 && g.action !== 'die') finish(T, d);
    } else if (g.alive && !frozen) {
      if (phaseDue) { phaseDue = false; phase++; if (phase < 2 && g.hp <= g.maxHp * 0.3) phaseDue = true; g.calling = true; setAction('shout'); cd = 0.4; }
      else if (g.withdrawn) withdraw(dt);
      else if (T) fight(T, d, dt);
      else idle(hero ? Math.hypot(hero.position.x - position.x, hero.position.z - position.z) : 0, dt);
    } else if (g.alive) g.state = 'idle';
    guarding(T, d, dt);
    if (g.action === 'die' && g.t >= 1 && (corpseT += dt) > CORPSE + SINK) { g.removed = true; g.model.root.visible = false; return; }
    move(dt); sync(dt, T, d);
  }
  function turnFan(dt) {
    const f = pool.fan, v = hero.velocity; if (!f.set) { f.set = true; f.yaw = hero.yaw || 0; }
    if (v && Math.hypot(v.x, v.z) > 1.5 && !hero.action) f.yaw = turnToward(f.yaw, Math.atan2(v.x, v.z), 1.6 * dt);
  }
  function finish(T, d) {
    const a = g.action;
    if (a === 'fall') return setAction('downed'); if (a === 'downed') return setAction('rise');
    setAction(null);
    if (a === 'rise') { g.poise = g.maxPoise; cd = Math.max(cd, 0.6); sinceHit = 99; guardOn = true; guardT = 1.2; }
    if (!ATTACKS.has(a)) return;
    if (a === 'shoot') { cd = T === hero ? rnd(1.6, 3) : rnd(1.2, 2.6); return; }
    next = pickAttack();
    if (boss && chain < 1 + phase && T && d < 3.6 && Math.random() < 0.3 + phase * 0.22) { chain++; if (next === 'heavy' && chain > 1) next = 'slash'; cd = 0; backT = 0; return; }
    chain = 0; backT = rnd(0.45, 0.95); cd = T === hero ? (boss ? rnd(0.9, 1.7) - phase * 0.2 : rnd(1, 2.1)) : rnd(1, 2.3); guardOn = Math.random() < 0.7; guardT = rnd(0.8, 1.6);
  }
  function move(dt) {
    const solid = g.alive && !g.downed && !g.asleep, wl = Math.hypot(wantX, wantZ);
    const dvx = wantX - vx, dvz = wantZ - vz, dv = Math.hypot(dvx, dvz), most = (wl > 0.1 ? 16 : 22) * dt, f = dv > most ? most / dv : 1; vx += dvx * f; vz += dvz * f;
    let px = 0, pz = 0;
    if (solid) {
      const lunging = ATTACKS.has(g.action) ? 0.35 : 1;
      for (let l = 0; l < 2; l++) for (const o of l ? foes : friends) {
        if (o === g || !o.alive) continue;
        const dx = position.x - o.position.x, dz = position.z - o.position.z, R = l ? 1 : 1.3, d2 = dx * dx + dz * dz; if (d2 >= R * R) continue;
        const d = Math.sqrt(d2), p = (1 - d / R) * (d < 0.8 ? 9 : 4) * (d < 0.8 ? 1 : lunging), a = d > 0.01 ? Math.atan2(dx, dz) : g.id * 2.4; px += Math.sin(a) * p; pz += Math.cos(a) * p;
      }
      if (hero && hero.alive) { const dx = position.x - hero.position.x, dz = position.z - hero.position.z, d = Math.hypot(dx, dz), R = greek ? 1.3 : 1; if (d < R && d > 0.01) { const p = (1 - d / R) * (greek ? 9 : 5); px += dx / d * p; pz += dz / d * p; } }
      const pl = Math.hypot(px, pz); if (pl > 4) { px *= 4 / pl; pz *= 4 / pl; }
    }
    kx *= Math.exp(-8 * dt); kz *= Math.exp(-8 * dt); if (Math.abs(kx) + Math.abs(kz) < 0.05) kx = kz = 0;
    const ox = position.x, oz = position.z, mx = vx + px + kx, mz = vz + pz + kz;
    if (mx * mx + mz * mz > 1e-4) moveOnGround(world, position, mx, mz, RADIUS, dt);
    const rx = (position.x - ox) / dt, rz = (position.z - oz) / dt, real = Math.hypot(rx, rz); g.vx = rx; g.vz = rz;
    if (!g.action && wl > 1) { stuckT = real < wl * 0.25 ? stuckT + dt : Math.max(0, stuckT - dt * 2); if (stuckT > 0.6) { stuckT = 0; side = -side; detourT = rnd(0.4, 0.9); navT = 0; } } else stuckT = 0;
    if (g.alive && !g.downed && !g.asleep && g.action !== 'flinch') g.yaw = turnToward(g.yaw, faceYaw, turnRate * dt);
    const s = Math.sin(g.yaw), c = Math.cos(g.yaw), k = g.action && !ATTACKS.has(g.action) && g.action !== 'shout' ? 0 : 1;
    pose.moveX = damp(pose.moveX, (rx * c - rz * s) * k, 14, dt); pose.moveZ = damp(pose.moveZ, (rx * s + rz * c) * k, 14, dt); pose.speed = Math.hypot(pose.moveX, pose.moveZ);
  }
  function sync(dt, T, d) {
    const root = model.root; root.position.copy(position); if (corpseT > CORPSE) root.position.y -= 0.9 * (corpseT - CORPSE) / SINK; root.rotation.y = g.yaw;
    pose.turn = damp(pose.turn, wrapAngle(g.yaw - lastYaw) / dt, 10, dt); lastYaw = g.yaw;
    pose.action = g.action; pose.t = g.t; pose.guard = g.guard; pose.alert = damp(pose.alert, T || g.withdrawn ? 1 : alert && !greek ? 0.5 : 0.15, 4, dt);
    const shot = g.action === 'shoot', k = shot ? g.t / HUMAN_ACTIONS.shoot.impact : 0;
    pose.draw = shot && k < 1 ? clamp((k - 0.2) / 0.6, 0, 1) : 0;
    pose.aimPitch = damp(pose.aimPitch, T && archer ? clamp(Math.atan2(T.position.y - position.y, Math.max(d, 1)) + d * 0.0055, -0.6, 0.6) : 0, 8, dt);
    model.animate(pose, dt); model.updateHitSpheres();
    if (flash > 0) { flash = Math.max(0, flash - dt * 6); model.setFlash(flash); }
  }
  function dispose() {
    if (g.disposed) return; g.disposed = true; g.alive = false; g.target = null; pool.all.delete(g); scene.remove(model.root); model.dispose();
  }

  pool.all.add(g); scene.add(model.root);
  if (asleep) { g.asleep = true; setAction('sleep'); g.t = Math.random(); }
  sync(1 / 60, null, Infinity);
  if (!greek) events.emit('giant:spawned', { giant: g });
  return g;
}
