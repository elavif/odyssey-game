// Behaviour of the warriors in the streets of Troy; one class for both sides. The object has the same shape as a giant,
// so combat, hero, camera and HUD can deal with it. Hits that carry `by` come from other soldiers, all others from the hero.
import * as THREE from 'three';
import { HUMAN_ACTIONS, SOLDIERS } from '../core/config.js';
import { clamp, damp, moveOnGround, turnToward, wrapAngle } from '../core/physics.js';
import { createSoldierModel } from './soldierModel.js';
import { createTroyNav } from './nav.js';
import { AI_DAMAGE, ATTACKS, BREAKERS, COMMIT, CROWD, FAR_DAMAGE, GREEK_LOSS, HALF_ARC, POISE, greekName, hear, inLane, lineClear, noise, poolFor } from './soldier-util.js';
import { createWatch } from './soldier-watch.js';

const SHOUT = 1.6;      // seconds a man needs to wake the city
const SIGHT = 26, CORPSE = 7, SINK = 1.6, RADIUS = 0.42, EYE = 1.6;
const FAN = [1.0, -1.0, 1.75, -1.75, 2.4, -2.4, 0.45, -0.45];
const rnd = (a, b) => a + Math.random() * (b - a);
const melee = s => ATTACKS.has(s.action) && s.action !== 'shoot';
let nextId = 100000;   // far from the ids of giants
const way = { x: 0, z: 0 }, muzzle = new THREE.Vector3(), aim = new THREE.Vector3();

export function createSoldier({ scene, world, combat, events, missiles, faction = 'trojan', role = 'spearman', x = 0, z = 0, yaw = 0, seed = Math.floor(Math.random() * 1e6), asleep = false, name, fate = null }) { // fate 'lives': he draws back before he is killed; 'falls': so too, until g.due is set
  const startYaw = yaw;
  const spared = () => noble || fate === 'lives' || fate === 'falls' && !(g.due && heroD < 20); // a known man does not die out of sight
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
  let watching = false, raised = false, raiseT = -1, hiding = false, feint = false, maxMelee = 4, maxBows = 2, beat = 0.38, heroD = 0, slept = 0, animT = 0;
  let time = pool.clock, tick = Math.random() * 0.2, hero = null, friends = [], foes = [], victims = null;
  const bloody = Math.random() < 0.75; // not every man turns on the townspeople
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
    hitSpheres: model.hitSpheres, model, target: null, engaged: false, fate, known: !!fate || noble, due: false, rest: greek ? 150 : CORPSE, asleep: false, hiding: false, withdrawn: false, mind: asleep ? 'asleep' : 'alert', aware: 0, guard: 0, kleos: K.kleos,
    get aggroed() { return alert && g.alive; }, get phase() { return phase; },
    takeHit, update, dispose,
    wake() { if (g.asleep && g.alive) { g.asleep = false; wakeT = -1; setAction('wake'); if (g.mind === 'asleep') g.mind = watching ? 'calm' : 'alert'; } },
    /** Wake after a moment (alarm, noise of fighting). Awake Trojans become watchful. */
    rouse(delay) { if (g.asleep) { if (wakeT < 0 || delay < wakeT) wakeT = delay; } else notice(false); },
    /** The alarm: he wakes, leaves his round and hunts. */
    raise(delay = 0) { if (raiseT < 0 && !raised) raiseT = delay; },
    /** A sound that carries r metres from (x, z); matters only to the night watch. */
    hear(x, z, r, opts) { if (!watching) return; if (g.asleep) { if (Math.hypot(x - position.x, z - position.z) < r * (g.drunk ? 0.2 : 0.4)) g.rouse(rnd(0.3, 1)); } else watch.hear(x, z, r, opts); },
    suspect(x, z, level, opts) { if (watching) watch.suspect(x, z, level, opts); },
    /** Send a man of the watch to do something: {x, z, r, time, done(g)}. Whatever makes him suspicious comes first. */
    errand(e) { return watching && watch.errand(e); }, get busy() { return watching && watch.busy; },
    /** Too much wine. */
    doze() { if (!g.alive || g.mind === 'alert') return; g.asleep = g.drunk = true; g.mind = 'asleep'; g.aware = 0; wakeT = -1; model.setTorch?.(false); setAction('sleep'); },
    get watching() { return watching && g.alive; }, get post() { return order.type === 'sentry' ? order : null; }, holds: false, drunk: false, tipsy: false,
    /** May the hero h kill him silently now? */
    canTakedown(h) {
      if (greek || !g.alive || g.downed || g.mind === 'alert' || g.holds || !h) return false;
      const dx = h.position.x - position.x, dz = h.position.z - position.z; if (dx * dx + dz * dz > 1.9 * 1.9) return false;
      return g.asleep || Math.abs(wrapAngle(Math.atan2(dx, dz) - g.yaw)) > 1.75;
    },
    /** ... or take what hangs on his belt? */
    canRob(h) { if (!g.holds || !g.alive || g.mind === 'alert') return false; const dx = h.position.x - position.x, dz = h.position.z - position.z; return dx * dx + dz * dz < 1.9 * 1.9 && (g.asleep || Math.abs(wrapAngle(Math.atan2(dx, dz) - g.yaw)) > 1.6); },
    /** {type:'attack'|'follow'|'goto'|'hold'|'hide', x, z, r}, {type:'patrol', points, loop, wait}, {type:'sentry', x, z, yaw} */
    order(o) {
      if (hiding) { hiding = g.hiding = false; }
      order = { type: o.type, points: o.points, loop: !!o.loop, wait: o.wait, yaw: o.yaw, x: o.x ?? position.x, z: o.z ?? position.z, r: o.r ?? (o.type === 'goto' ? 3 : 10) }; arrived = false; moving = false; model.setTorch?.(o.type === 'patrol' && o.torch !== false); navT = 0; forgetT = 0; tick = 0;
      if (o.type === 'attack' && !g.asleep) alert = true;
    },
    shouting: () => g.action === 'shout' && g.calls,
    get orderType() { return order.type; }, get arrived() { return arrived; },
  };

  const watch = createWatch({ g, world, nav, events, K, yaw: startYaw, m: {
    walkTo: (tx, tz, v, dt) => { const ok = goTo(tx, tz, v, dt); if (wantX || wantZ) { faceYaw = Math.atan2(wantX, wantZ); turnRate = 4; } return ok; },
    face: (a, rate) => { faceYaw = a; turnRate = rate; }, arrived: (ax, az, r) => Math.hypot(ax - position.x, az - position.z) < r, getOrder: () => order } });

  // ---------- actions ----------
  function setAction(a) {
    g.action = a; g.t = 0; committed = fired = false; slow = 1; stepIn = 0; feint = false; g.calls = false; g.downed = a === 'fall' || a === 'downed';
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
    return n < (bow ? maxBows : maxMelee) && time - pool.heroBeat > (bow ? 0.3 : beat);
  }
  function startAttack(a, T) {
    setAction(a);
    if (T === hero) { pool.heroBeat = time; slow = offscreen() ? 1.35 : 1; if (!greek) events.emit('giant:attack', { giant: g, action: a }); }
  }

  // ---------- being hit ----------
  function takeHit(hit) {
    const res = { dealt: 0, killed: false, staggered: false, crit: false, blocked: false };
    if (!g.alive) return res;
    const ai = !!hit.by && !hit.by.cameraYaw && hit.attack !== 'takedown' && hit.by !== hero, ranged = hit.weapon === 'bow' || hit.attack === 'throw', head = hit.part === 'head', leg = hit.part === 'legL' || hit.part === 'legR';
    const down = g.downed, asleepNow = g.asleep || watching && g.mind !== 'alert' || g.action === 'wake' && g.t < 0.35, p = hit.point || position;
    let mul = ranged ? (head ? (ai ? 1.3 : boss ? 1.6 : sturdy ? 2 : 3.2) : hit.attack === 'throw' ? 1.5 : leg ? 0.85 : 1) : 1, poise = (hit.poise || 0) * (ai ? 0.6 : 1);
    if (ai) mul *= AI_DAMAGE * (heroD > 28 ? FAR_DAMAGE : 1) * (greek && !noble ? (g.due ? GREEK_LOSS * 2.5 : GREEK_LOSS) : 1);
    const facing = hit.dir ? Math.abs(wrapAngle(Math.atan2(-hit.dir.x, -hit.dir.z) - g.yaw)) : 0;
    const bronze = hit.weapon === 'bow' && watching && !g.asleep && g.mind !== 'alert' && facing < 1.9; // helmet, shield and breastplate: an unaware guard can only be shot from behind
    if (down) mul *= 1.5; if (bronze) { mul = 0.35; events.emit('soldier:bronze', { soldier: g }); } else if (asleepNow) mul *= ranged ? 4.5 : 3;
    let blocked = K.shield && g.guard > 0.55 && facing < 1.15 && !down && !asleepNow && (!g.action || g.action === 'block' || g.action === 'shout' || covered()) && !(ranged && (head || leg)), broken = false;
    if (blocked && !ai && BREAKERS.has(hit.attack)) { blocked = false; broken = true; guardOff = 1.6; g.guard = 0; poise *= 1.6; }
    const poke = blocked && !ai && hit.attack === 'thrust1'; // a spear finds its way past the rim
    if (blocked) { mul *= ai ? 0.25 : poke ? 0.5 : ranged ? 0.1 : 0; poise *= ai ? 1.9 : hit.attack === 'slash3' ? 1.2 : 0.6; }
    const dealt = Math.max(0, (hit.damage || 0) * mul), floor = spared() ? g.maxHp * 0.25 : 0;
    res.dealt = dealt; res.blocked = blocked && !poke; res.crit = !blocked && ((ranged && head) || down || asleepNow);
    g.hp = Math.max(floor, g.hp - dealt); sinceHit = 0; flash = Math.max(flash, blocked ? 0.2 : ai ? 0.35 : 0.8);
    if (ai || blocked || broken) events.emit('clash', { x: p.x, y: p.y ?? position.y + 1.2, z: p.z, kind: blocked || broken ? 'shield' : 'flesh' });
    if (greek) events.emit('greek:hit', { soldier: g, amount: dealt });
    if (!(hit.silent || asleepNow && g.hp <= 0)) { noise(pool, position.x, position.z); if (watching) hear(pool, position.x, position.z, 10); }
    const push = (blocked ? 1.6 : ai ? 2 : sturdy ? 2.4 : 4.6) * (hit.knockback ? hit.knockback / 3 : 1);
    if (hit.dir && !down) { const l = Math.hypot(hit.dir.x, hit.dir.z) || 1; kx = hit.dir.x / l * push; kz = hit.dir.z / l * push; }
    if (g.hp <= 0) {
      if (hit.attack === 'takedown' && !g.asleep) g.dieKind = 'takedown'; g.asleep = false; model.setTorch?.(false); setAction('die'); g.alive = false; g.poise = 0; g.target = null; g.engaged = false; res.killed = true;
      if (greek) events.emit('greek:died', { soldier: g }); else events.emit('giant:died', { giant: g, byHero: !ai && hit.by !== null, silent: !!(hit.silent || asleepNow), byTakedown: hit.attack === 'takedown' });
      return res;
    }
    if (!ai && hero) { provoked = 14; unseenT = 0; forgetT = 0; lastX = hero.position.x; lastZ = hero.position.z; guardOn = true; guardT = 1.5; if (g.target !== hero && !g.asleep) { g.target = null; tick = 0; } }
    if (watching) spotted(true); else notice();
    if (spared() && g.hp <= g.maxHp * 0.27 && !g.withdrawn) { g.withdrawn = true; g.target = null; g.engaged = false; }
    if (boss) { const due = g.hp <= g.maxHp * 0.3 ? 2 : g.hp <= g.maxHp * 0.6 ? 1 : 0; if (due > phase) phaseDue = true; }
    if (down || g.action === 'rise') return res;
    g.poise -= poise * (head && ranged ? 1.5 : 1) * (asleepNow ? 2 : 1);
    if (g.poise <= 0) {
      g.poise = 0; g.asleep = false; setAction('fall'); res.staggered = true;
      if (!greek) events.emit('giant:downed', { giant: g });
    } else if (g.asleep) g.wake();
    else if (blocked) {
      if (ATTACKS.has(g.action)) return res;
      setAction('block'); if (ai) { if (Math.random() < 0.4) cd = Math.min(cd, 0.35); }
      else { // the blade bounced off: he answers, and so does the man beside him
        if (Math.random() < 0.75) { cd = -1; next = K.actions.includes('bash') && Math.random() < 0.4 ? 'bash' : K.actions[0]; }
        for (const o of friends) if (o !== g && o.target === hero && o.engaged) o.press?.(0.6);
      }
    }
    else if (flinchCd <= 0 && !(ATTACKS.has(g.action) && !fired && !broken && !ranged && !BREAKERS.has(hit.attack) && (committed || !ai && g.t > 0.2)) && !(ai && Math.random() < 0.55)) {
      flinchCd = sturdy ? 2.5 : ai ? 1.6 : 0.85; setAction('flinch'); cd = Math.max(cd, 0.3); guardOff = Math.max(guardOff, sturdy ? 0.2 : rnd(0.05, 0.3)); guardOn = true; guardT = 1.5;
    }
    return res;
  }

  // ---------- blows ----------
  function runAttack(T, d, dt) {
    const a = g.action, A = HUMAN_ACTIONS[a], k = g.t / A.impact, shot = a === 'shoot';
    if (!committed) {
      faceYaw = T ? Math.atan2(T.position.x - position.x, T.position.z - position.z) : g.yaw; turnRate = shot ? 5 : 6;
      if (T && !shot && d > A.range * 0.72) { const v = a === 'heavy' ? 3.4 : 2.6; wantX = Math.sin(g.yaw) * v; wantZ = Math.cos(g.yaw) * v; }
      if (k >= COMMIT[a]) {
        committed = true; stepIn = T && !shot && d > 1.5 ? (a === 'heavy' ? 2.4 : 1.2) : 0;
        if (shot && T) { // from here the arrow no longer follows him
          const time2 = 0.2 + d / 30, L = T === hero ? rnd(0.3, 1.05) * time2 : 0.6 * time2, v = T.velocity;
          aim.set(T.position.x + (v ? v.x * L : 0), T.position.y + 1.15, T.position.z + (v ? v.z * L : 0)); g.aimX = aim.x; g.aimY = aim.y; g.aimZ = aim.z;
        }
      }
      if (feint && k >= 0.5) { setAction(null); cd = rnd(0.25, 0.7); return; }   // it was only meant to draw the eye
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
    if (e.hiding) return false;
    if (isHero) { if (!sees && unseenT > 1.2 && !(order.type === 'attack' && forgetT <= 0)) return g.target === hero && forgetT <= 0; }
    else if (e.asleep) return order.type === 'attack' && d < 20;
    if (e.withdrawn) return false;
    if (order.type === 'attack' || (isHero && provoked > 0)) return true;
    if (d < (g.due ? 16 : 8) || e.due && d < 16) return true;                                     // never past an enemy who is right beside him
    if (order.type === 'follow') { const h = hero ? Math.hypot(e.position.x - hero.position.x, e.position.z - hero.position.z) : 0; return h < (e === g.target ? 20 : 16) && d < 24; }
    if (order.type === 'goto' && !arrived) return d < 9;
    return d < SIGHT && Math.hypot(e.position.x - order.x, e.position.z - order.z) < order.r + (greek ? 6 : 16);
  }
  let inWar = false; // in the open battle the Greeks around him draw their share of the Trojans
  function crowd(e, isHero) { let n = 0; for (const o of friends) if (o !== g && o.alive && o.target === e && (!isHero || (o.role === 'archer') === archer)) n++; return n; }
  function score(e, isHero) {
    if (!e || !e.alive || e.removed) return Infinity;
    const d = Math.hypot(e.position.x - position.x, e.position.z - position.z);
    if (!wanted(e, isHero, d)) return Infinity;
    let s = d;
    if (!nav.clear(position.x, position.z, e.position.x, e.position.z)) { s = nav.distance(position.x, position.z, e.position.x, e.position.z); if (s === Infinity || (order.type !== 'attack' && s > 38)) return Infinity; }
    const n = crowd(e, isHero), most = isHero ? (archer ? maxBows : maxMelee + (inWar ? 0 : 1)) : CROWD;
    return s + n * (isHero ? 1.2 : 3) + (n >= most ? (isHero ? 14 : 40) : 0) - (e === g.target ? 3 : 0) - (isHero ? (!inWar ? 5 : hero.weapon === 'bow' ? 9 : 0) + clamp(provoked, 0, 6) : 0) + (e.downed && !isHero ? -1.5 : 0) - (e.due ? 9 : 0);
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
    if (victims && bs > 16 && bloody && !foes.some(e => e.alive && e.target === hero && Math.hypot(e.position.x - hero.position.x, e.position.z - hero.position.z) < 20)) { /* his comrade comes first */ let vd = 9; for (const e of victims) if (e.alive && e.model.visible && !(e.state === 'inside' || e.state === 'enter')) { const d = Math.hypot(e.position.x - position.x, e.position.z - position.z) - (e === g.target ? 2 : 0); if (d < vd && crowd(e, false) < 1 && nav.clear(position.x, position.z, e.position.x, e.position.z)) { vd = d; best = e; } } }
    if (best !== g.target) {
      const had = !!g.target; g.target = best; if (best && best === hero) { guardOn = true; guardT = rnd(1.5, 3); } g.engaged = false; navT = 0; nearT = 0;
      if (best && !had && Math.hypot(best.position.x - position.x, best.position.z - position.z) > 9) shout(0.15);
    }
    const T = g.target; if (!T) { g.engaged = false; return; }
    const d = Math.hypot(T.position.x - position.x, T.position.z - position.z), cap = T === hero ? (archer ? maxBows : maxMelee) : CROWD;
    let n = 0, far = null, fd = d + 1.5;
    for (const o of friends) if (o !== g && o.alive && o.target === T && o.engaged && (T !== hero || (o.role === 'archer') === archer)) {
      n++; const od = Math.hypot(o.position.x - T.position.x, o.position.z - T.position.z); if (od > fd && !ATTACKS.has(o.action)) { fd = od; far = o; }
      // men on the same foe spread around him
      const a = wrapAngle(Math.atan2(position.x - T.position.x, position.z - T.position.z) - Math.atan2(o.position.x - T.position.x, o.position.z - T.position.z)); if (Math.abs(a) < (T === hero ? 1.25 : 0.75)) { side = a >= 0 ? 1 : -1; sideT = 1; }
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
    const reach = HUMAN_ACTIONS[next].range, ring = g.engaged ? Math.max(reach, 2.3) + 0.75 : 4.7 + (g.id % 3) * 0.6, ready = g.engaged && cd <= 0 && (!isHero || sees || d < 4);
    if (d > ring + 2 || !nav.clear(position.x, position.z, T.position.x, T.position.z)) {
      g.state = 'chase';
      const off = Math.min(d, 14) / 14 * lane * 2.2, straight = d < 25 && nav.isOpen(T.position.x + Math.cos(to) * off, T.position.z - Math.sin(to) * off); // come up in a loose line
      goTo(T.position.x + (straight ? Math.cos(to) * off : 0), T.position.z - (straight ? Math.sin(to) * off : 0), d > ring + 4 ? K.run * (isHero && drawing() ? 1.15 : 1) : K.run * 0.8, dt);
      if (d > 8 && (wantX || wantZ)) faceYaw = Math.atan2(wantX, wantZ);
      return;
    }
    if (backT > 0 && !(isHero && hero.action === 'drink')) { backT -= dt; g.state = 'circle'; if (d < ring + 0.6) step(to + Math.PI + side * 0.5, K.walk * 1.25); return; }
    if (ready) {
      if (next === 'bash' && d > 3.2 || (nearT += dt) > 2.2) { next = pickAttack(); nearT = 0; }
      if (d <= HUMAN_ACTIONS[next].range + (next === 'thrust' ? -0.1 : 0.3)) { if (Math.abs(wrapAngle(to - g.yaw)) < 0.5 && mayStrike(T, next)) { nearT = 0; startAttack(next, T); if (isHero && Math.random() < 0.2 && !boss) { let n = 0; for (const o of friends) if (o !== g && o.target === hero && o.engaged) n++; feint = n > 0; } return; } }
      else { g.state = 'chase'; const v = isHero && (hero.action === 'drink' || drawing()) ? K.run : K.walk * (isHero ? 2 : 1.7); wantX = Math.sin(to) * v; wantZ = Math.cos(to) * v; return; }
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
    if (g.hp >= g.maxHp * 0.6 || g.due) g.withdrawn = false;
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
    faceYaw = lookYaw; turnRate = 2; if (sinceHit > 6 && !g.due) g.hp = Math.min(g.maxHp, g.hp + 2 * dt);
  }
  /** He strikes from behind his shield: until the blow is on its way he is still covered (not in the big two-step blow). */
  const covered = () => ATTACKS.has(g.action) && g.action !== 'heavy' && g.action !== 'shoot' && !committed;
  function guarding(T, d, dt) {
    guardOff -= dt; const careful = T === hero && T;
    if ((guardT -= dt) <= 0) { guardOn = !guardOn; guardT = careful ? (guardOn ? rnd(2.5, 5) : rnd(0.25, boss ? 0.8 : 0.45)) : guardOn ? rnd(0.9, 2.2) : rnd(0.6, sturdy ? 0.9 : 1.5); }
    if (T && d < 3.8 && T.action !== reactedTo) { // the foe begins to strike: a quick man gets the shield up
      reactedTo = T.action; if ((T === hero ? !!T.action && /slash|thrust/.test(T.action) : melee(T)) && Math.random() < (sturdy ? 0.5 : 0.4)) { guardOn = true; guardT = 0.7; }
    }
    const free = !g.action || g.action === 'block' || g.action === 'shout' || covered();
    const up = K.shield && g.alive && free && guardOff <= 0 && (g.withdrawn || (T && (d < 7 ? guardOn || !g.engaged : d < 18 && (T.role === 'archer' || careful && drawing()))));
    g.guard = damp(g.guard, up ? 1 : 0, up ? 9 : 12, dt);
  }

  // ---------- frame ----------
  function update(dt, ctx) {
    if (g.removed || g.disposed || dt <= 0) return;
    hero = ctx.hero || null; friends = (greek ? ctx.greeks : ctx.trojans) || []; foes = (greek ? ctx.trojans : ctx.foes || ctx.greeks) || []; victims = greek && ctx.war && !noble ? ctx.victims : null;
    time += dt; if (time > pool.clock) { pool.clock = time; if (hero) turnFan(dt); }
    pose.elapsed += dt; sinceHit += dt; flinchCd -= dt; cd -= dt; provoked -= dt; forgetT -= dt; unseenT += dt;
    wantX = wantZ = 0; faceYaw = g.yaw; turnRate = 7;
    heroD = hero ? Math.hypot(hero.position.x - position.x, hero.position.z - position.z) : 0;
    const siege = ctx.alarm && !ctx.war; inWar = !!ctx.war; maxMelee = siege ? 5 : inWar ? 3 : 4; maxBows = siege ? 3 : inWar ? (ctx.hero?.weapon === 'bow' ? 2 : 1) : 2; beat = siege ? 0.28 : 0.34;
    const was = watching; watching = !greek && ctx.alarm === false && !raised;
    if (watching && !was) { alert = false; g.target = null; g.engaged = false; if (g.mind === 'alert') g.mind = g.asleep ? 'asleep' : 'calm'; }
    else if (was && !watching && raiseT < 0) raiseT = 0;
    if (raiseT >= 0 && (raiseT -= dt) < 0 && !raised) {
      raised = true; const post = was || !greek && ['patrol', 'sentry'].includes(order.type);
      if (order.type === 'hide') g.order({ type: 'follow' }); else if (post) g.order({ type: 'attack', x: hero ? hero.position.x : position.x, z: hero ? hero.position.z : position.z });
      watching = false; if (g.asleep) g.wake(); if (g.alive) { g.mind = 'alert'; g.aware = greek ? 0 : 1; notice(false); }
    }
    if (T_urge(hero)) cd = Math.min(cd, 0);
    if (g.target && (!g.target.alive || g.target.removed || g.target.withdrawn)) { const won = !g.target.alive; g.target = null; g.engaged = false; tick = Math.min(tick, rnd(0.1, 0.4)); if (won) cd = Math.max(cd, 0.5); }
    const frozen = !!ctx.frozen; let T = frozen ? null : g.target, d = T ? Math.hypot(T.position.x - position.x, T.position.z - position.z) : Infinity;
    if (g.alive && !g.downed && sinceHit > 3.5) g.poise = Math.min(g.maxPoise, g.poise + g.maxPoise * 0.35 * dt);
    if (T === hero && T && g.engaged && d < 6 && /^(slash|thrust|hamstring)/.test(T.action || '') && Math.abs(wrapAngle(Math.atan2(position.x - T.position.x, position.z - T.position.z) - T.yaw)) > 0.6) cd -= dt * 1.5; // his blade is busy elsewhere: press him
    if (g.asleep && !frozen) { if (wakeT >= 0 && (wakeT -= dt) < 0) g.wake(); }
    if (!watching && g.alive && !g.asleep && !frozen && (tick -= dt) <= 0) { tick = (heroD > 45 ? 0.4 : 0.18) + Math.random() * 0.07; if (!g.withdrawn && !ATTACKS.has(g.action)) { choose(); T = g.target; d = T ? Math.hypot(T.position.x - position.x, T.position.z - position.z) : Infinity; } if (!T) station(ctx); }
    if (ATTACKS.has(g.action) && !committed && !T) setAction(null);
    if (frozen && g.action === 'shout') setAction(null);

    if (g.action) {
      const A = HUMAN_ACTIONS[g.action], before = g.t, winding = ATTACKS.has(g.action) && !committed;
      g.t = g.t + dt / dur / (winding ? slow : 1);
      if (g.action === 'sleep') g.t %= 1; else g.t = Math.min(1, g.t);
      if (ATTACKS.has(g.action)) runAttack(T, d, dt);
      else if (g.action === 'shout') {
        const F = T || (g.calls && hero); if (F) { faceYaw = Math.atan2(F.position.x - position.x, F.position.z - position.z); turnRate = 5; }
        if (before < A.impact && g.t >= A.impact) { events.emit('soldier:shout', { soldier: g }); if (g.calling) { g.calling = false; events.emit('troy:reinforce', { x: position.x, z: position.z, n: 2, soldier: g }); } }
      }
      if (g.action === 'rise') g.poise = g.maxPoise * g.t;
      if (g.action && g.t >= 1 && g.action !== 'die') finish(T, d);
    } else if (g.alive && !frozen && watching) {
      if (g.mind === 'alert') call();
    } else if (g.alive && !frozen && order.type === 'hide') {
      if (Math.hypot(order.x - position.x, order.z - position.z) > 0.6) { goTo(order.x, order.z, K.walk, dt); if (wantX || wantZ) faceYaw = Math.atan2(wantX, wantZ); } else { hiding = g.hiding = true; g.state = 'hide'; if ((lookT -= dt) < 0) { lookT = rnd(3, 7); lookYaw = startYaw + rnd(-0.7, 0.7); } faceYaw = lookYaw; turnRate = 1; }
    } else if (g.alive && !frozen) {
      if (phaseDue) { phaseDue = false; phase++; if (phase < 2 && g.hp <= g.maxHp * 0.3) phaseDue = true; g.calling = true; setAction('shout'); cd = 0.4; }
      else if (g.withdrawn) withdraw(dt);
      else if (T) fight(T, d, dt);
      else idle(hero ? Math.hypot(hero.position.x - position.x, hero.position.z - position.z) : 0, dt);
    } else if (g.alive) g.state = 'idle';
    if (watching && !frozen && g.alive) night(dt);
    guarding(T, d, dt);
    if (g.action === 'die' && g.t >= 1 && (corpseT += ctx.alarm === false && corpseT < g.rest ? dt * 0.008 : dt) > g.rest + SINK) { g.removed = true; g.model.root.visible = false; return; }
    move(dt); sync(dt, T, d);
  }
  const drawing = () => !!hero && (hero.aiming || hero.action === 'throw' || hero.draw > 0);
  /** He is drinking, or busy with his bow, right in front of us. */
  const T_urge = h => h && g.target === h && g.engaged && heroD < 8 && (h.action === 'drink' || drawing());
  /** Sure of what he sees: he takes a breath and shouts. */
  function call() { setAction('shout'); g.calls = true; dur = SHOUT; }
  function spotted(quiet) {
    if (g.mind === 'alert' || !g.alive) return; g.asleep = false; g.mind = 'alert'; g.aware = 1;
    events.emit('soldier:spotted', { soldier: g }); events.emit('giant:aggro', { giant: g });
    if (!quiet || !g.action) call();
    for (const o of pool.all) if (o !== g) o.hear(position.x, position.z, 14);
  }
  function night(dt) {
    if (g.asleep) { // only real noise close by wakes him
      const loud = hero && hero.alive !== false && hero.action !== 'takedown' ? (hero.noise || 0) * 0.5 : 0;
      slept = heroD < loud ? slept + dt : 0; if (slept > 0.6) { slept = 0; g.wake(); g.mind = 'calm'; watch.suspect(hero.position.x, hero.position.z, 0.45); } return;
    }
    if (g.mind === 'alert' || g.downed || g.action === 'wake' && g.t < 0.6) return;
    if (watch.update(dt, hero, friends, !g.action)) spotted();
  }
  g.press = s => { cd -= s; };
  function turnFan(dt) {
    const f = pool.fan, v = hero.velocity; if (!f.set) { f.set = true; f.yaw = hero.yaw || 0; }
    if (v && Math.hypot(v.x, v.z) > 1.5 && !hero.action) f.yaw = turnToward(f.yaw, Math.atan2(v.x, v.z), 1.6 * dt);
  }
  function finish(T, d) {
    const a = g.action;
    if (a === 'fall') return setAction('downed'); if (a === 'downed') return setAction('rise');
    const called = g.calls; setAction(null);
    if (a === 'shout' && called && g.alive) { events.emit('troy:alarm', { soldier: g }); return; }
    if (a === 'rise') { g.poise = g.maxPoise; cd = Math.max(cd, 0.6); sinceHit = 99; guardOn = true; guardT = 1.2; }
    if (!ATTACKS.has(a)) return;
    if (a === 'shoot') { cd = T === hero ? rnd(1.6, 3) : rnd(1.2, 2.6); return; }
    next = pickAttack();
    if (boss && chain < 1 + phase && T && d < 3.6 && Math.random() < 0.3 + phase * 0.22) { chain++; if (next === 'heavy' && chain > 1) next = 'slash'; cd = 0; backT = 0; return; }
    chain = 0; backT = T === hero ? rnd(0.1, 0.45) : rnd(0.45, 0.95); cd = T === hero ? (boss ? rnd(0.9, 1.7) - phase * 0.2 : rnd(0.1, 0.9)) : rnd(1, 2.3); guardOn = T === hero || Math.random() < 0.7; guardT = rnd(1, 2); if (T === hero) guardOff = boss ? rnd(0.45, 0.7) : rnd(0.2, 0.45);   // the moment after his blow is the moment to strike him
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
    const root = model.root; root.position.copy(position); if (corpseT > g.rest) root.position.y -= 0.9 * (corpseT - g.rest) / SINK; root.rotation.y = g.yaw;
    pose.turn = damp(pose.turn, wrapAngle(g.yaw - lastYaw) / dt, 10, dt); lastYaw = g.yaw;
    pose.action = g.action; pose.t = g.t; pose.guard = g.guard; pose.alert = damp(pose.alert, watching ? (g.mind === 'calm' ? 0.1 : 1) : T || g.withdrawn ? 1 : alert && !greek ? 0.5 : 0.15, 4, dt);
    const shot = g.action === 'shoot', k = shot ? g.t / HUMAN_ACTIONS.shoot.impact : 0;
    pose.draw = shot && k < 1 ? clamp((k - 0.2) / 0.6, 0, 1) : 0;
    pose.aimPitch = damp(pose.aimPitch, T && archer ? clamp(Math.atan2(T.position.y - position.y, Math.max(d, 1)) + d * 0.0055, -0.6, 0.6) : 0, 8, dt);
    pose.sneak = hiding || (order.type === 'hide' && g.alive) ? 1 : 0; pose.search = watching && g.state === 'searching' && pose.speed < 0.4 ? 1 : 0; pose.lookX = watching && g.mind !== 'calm' && g.lookAt != null ? clamp(wrapAngle(g.lookAt - g.yaw), -1.2, 1.2) : 0;
    pose.rally = greek && g.alive && !g.action && goalRun && order.type === 'attack' && !T ? 1 : 0; pose.dieKind = g.dieKind;
    pose.lod = heroD > 30 ? 1 : 0; animT += dt;
    if (heroD < 45 || (g.id + Math.round(time * 60)) % 3 === 0 || animT > 0.07) { model.animate(pose, animT); animT = 0; } model.updateHitSpheres();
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
