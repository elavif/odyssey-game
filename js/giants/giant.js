import * as THREE from 'three';
import { GIANT_ACTIONS, KINDS, PART_MUL, WEAPONS } from '../core/config.js';
import { clamp, castSegment, damp, moveOnGround, turnToward, wrapAngle } from '../core/physics.js';
import { createGiantModel } from './giantModel.js';
import { getNav, isOpen } from './ai-nav.js';

const SIGHT = 40, ALERT_RADIUS = 18, LOSE_SIGHT = 95, CORPSE_TIME = 6, SINK_TIME = 3;
const MAX_MELEE = 2, MAX_THROW = 1;
const ATTACKS = new Set(['slam', 'sweep', 'stomp', 'throw']);
const DOWN = new Set(['fall', 'downed']);
// Fraction of the wind-up during which the giant still follows the hero. Afterwards the blow is committed.
const COMMIT = { slam: 0.38, sweep: 0.6, stomp: 0.45, throw: 0.85 };
const TRACK = { slam: 2.3, sweep: 2.0, stomp: 1.2, throw: 2.6 }; // rad/s while following
const LEAD = { slam: [0, 0.26], sweep: [0, 0.2] }; // seconds of the hero's movement foreseen, drawn afresh for each blow
// Where the club points during a sweep, as measured on the model: [t / impact, angle from straight ahead].
const SWEEP_PATH = [[0.93, -1.38], [0.95, -0.77], [1, 0], [1.04, 0.45], [1.09, 0.97]];
const SWEEP_REACH = 6.5, SLAM_NEAR = 4.3, SLAM_FAR = 6, FOOT = 2.8, FOOT_ANGLE = -0.26; // metres for a giant of 7 m
function sweepAngle(k) {
  const P = SWEEP_PATH;
  for (let i = 1; i < P.length; i++) if (k <= P[i][0]) return P[i - 1][1] + (P[i][1] - P[i - 1][1]) * Math.max(0, (k - P[i - 1][0]) / (P[i][0] - P[i - 1][0]));
  return P[P.length - 1][1];
}
const STEER = [0, 0.45, -0.45, 0.9, -0.9, 1.4, -1.4, 1.95, -1.95, 2.6, -2.6];

// ---------- turns: shared by all giants that fight through the same combat object ----------
const pools = new WeakMap();
function poolFor(combat) {
  let p = pools.get(combat);
  if (!p) pools.set(combat, p = { melee: new Set(), throw: new Set() });
  return p;
}
const holding = g => g.alive && !g.removed && !g.disposed && ATTACKS.has(g.action);
/** Who holds a turn now (stale holders are dropped). For tests and debugging. */
export function attackTokens(combat) {
  const p = poolFor(combat);
  for (const set of [p.melee, p.throw]) for (const g of set) if (!holding(g)) set.delete(g);
  return { melee: p.melee.size, throw: p.throw.size };
}

let nextId = 1;
const hand = new THREE.Vector3(), target = new THREE.Vector3(), way = { x: 0, z: 0 };

export function createGiant({ scene, world, combat, events, kind = 'brute', x = 0, z = 0, yaw = 0, seed = Math.floor(Math.random() * 1e6) }) {
  const K = KINDS[kind], S = K.height / 7, isKing = kind === 'king', isHurler = kind === 'hurler';
  const model = createGiantModel({ kind, seed });
  const pool = poolFor(combat);
  const bodyRadius = Math.min(K.radius * 0.8, 1.5); // against walls; the full radius counts between giants
  const rnd = (a, b) => a + Math.random() * (b - a);
  const pose = { speed: 0, turn: 0, action: null, t: 0, lookX: 0, lookY: 0, hpFrac: 1, elapsed: Math.random() * 10 };

  const position = new THREE.Vector3(x, 0, z);
  if (!isOpen(world, x, z, bodyRadius)) { // a blocked spawn: take the nearest free spot
    search: for (let r = 1; r < 30; r += 1) for (let k = 0; k < 16; k++) {
      const a = k * Math.PI / 8, px = x + Math.sin(a) * r, pz = z + Math.cos(a) * r;
      if (isOpen(world, px, pz, bodyRadius)) { position.set(px, 0, pz); break search; }
    }
  }
  position.y = world.heightAt(position.x, position.z);
  const home = { x: position.x, z: position.z };

  let vx = 0, vz = 0;                         // actual velocity
  let wantX = 0, wantZ = 0, faceYaw = yaw, turnRate = 1.6; // filled by the behaviour each frame
  let dur = 1, committed = false, fired = false, aimX = 0, aimZ = 0, sweepDone = false, lead = 0, lastK = 0;
  let aggroed = false, hunting = false, roarNext = false, noticeT = 0, lostT = 0, sightT = Math.random() * 0.3;
  let attackCd = rnd(0.3, 1), lastAttack = '', farT = 0, recoverT = 0, flinchCd = 0;
  let sinceHit = 99, flash = 0, enraged = false, ragePending = false, taunted = false;
  let wanderT = rnd(1, 4), wanderX = position.x, wanderZ = position.z;
  let side = Math.random() < 0.5 ? 1 : -1, sideT = rnd(2, 5), navT = 0, navOk = false, navX = 0, navZ = 0;
  let steerT = 0, steerA = 0, steerSide = 1, stuckT = 0, detourT = 0, detourA = 0, steps = model.stepCount, corpseT = 0;
  let front = false, heroD = Infinity, lastYaw = yaw;

  const g = {
    id: nextId++, kind, name: K.name, position, yaw, radius: K.radius, height: K.height,
    hp: K.hp, maxHp: K.hp, poise: K.poise, maxPoise: K.poise, state: 'idle', action: null, t: 0,
    alive: true, downed: false, removed: false, disposed: false, enraged: false, hitSpheres: model.hitSpheres, model,
    get aggroed() { return aggroed; },
    /** 0..: smaller goes first when giants sort out who presses the attack. */
    get priority() { return aggroed && g.alive && !g.downed && g.state !== 'hurt' ? heroD + Math.max(0, attackCd) * 3 * S - (front ? 1.5 : 0) - (isKing ? 4 : 0) : Infinity; },
    /** Another giant has just begun to strike: wait a beat so that blows do not land together. */
    holdOff(time) { attackCd = Math.max(attackCd, time); },
    /** Make this giant hunt the hero from any distance (waves). */
    hunt() { hunting = true; notice(false, 0.4); },
    alert(delay) { if (!aggroed) notice(false, delay); },
    takeHit, update, dispose,
  };

  // ---------- actions ----------
  function setAction(name) {
    if (pool.melee.delete(g) | pool.throw.delete(g)) model.setBoulderInHand(false);
    g.action = name; g.t = 0; committed = fired = sweepDone = false; lastK = 0;
    g.downed = DOWN.has(name);
    if (name) {
      const quick = ATTACKS.has(name) || name === 'roar' ? K.speedMul * (enraged ? 1.15 : 1) : 1;
      dur = GIANT_ACTIONS[name].time / quick;
    }
    g.state = !name ? (aggroed ? 'chase' : 'idle') : ATTACKS.has(name) ? 'attack' : name === 'roar' ? 'notice' : name === 'flinch' ? 'hurt' : name === 'die' ? 'dead' : 'downed';
  }
  function hasTurn(name) {
    const tk = attackTokens(combat);
    return name === 'throw' ? tk.throw < MAX_THROW : tk.melee < MAX_MELEE;
  }
  function startAttack(name, giants) {
    setAction(name);
    pool[name === 'throw' ? 'throw' : 'melee'].add(g);
    lastAttack = name; lead = LEAD[name] ? rnd(...LEAD[name]) : 0;
    for (const o of giants) if (o !== g) o.holdOff?.(0.45);
    events.emit('giant:attack', { giant: g, action: name });
  }
  function notice(roar, delay) {
    if (aggroed || !g.alive) return;
    aggroed = true; roarNext = roar; noticeT = delay; lostT = 0; attackCd = Math.max(attackCd, rnd(0.4, 1));
    if (!g.action) g.state = 'notice';
    events.emit('giant:aggro', { giant: g });
  }
  function shake(amount, reach) {
    const a = amount * clamp(1 - heroD / reach, 0, 1);
    if (a > 0.01) events.emit('camera:shake', { amount: a });
  }
  function impact(px, pz, power, reach = 34) {
    events.emit('giant:impact', { giant: g, action: g.action, x: px, z: pz, power });
    shake(power * 0.75, reach);
  }

  // ---------- being hit ----------
  function takeHit(hit) {
    const res = { dealt: 0, killed: false, staggered: false, crit: false };
    if (!g.alive) return res;
    const down = g.downed, head = hit.part === 'head';
    const dealt = Math.max(0, (hit.damage || 0) * (PART_MUL[hit.part] ?? 1) * (down ? 1.4 : 1));
    res.dealt = dealt; res.crit = head || down;
    g.hp = Math.max(0, g.hp - dealt); sinceHit = 0;
    flash = Math.max(flash, clamp(0.45 + dealt / 80, 0, 1));
    if (g.hp <= 0) {
      setAction('die'); g.alive = false; g.poise = 0; aggroed = false;
      res.killed = true; events.emit('giant:died', { giant: g });
      return res;
    }
    if (!aggroed) { g.wasHit = true; notice(false, 0.35); }
    const floored = down || g.action === 'rise';
    if (!floored) {
      const leg = hit.part === 'legL' || hit.part === 'legR';
      g.poise -= (hit.poise || 0) * (leg ? 1.5 : head ? 1.3 : 1);
      if (g.poise <= 0) {
        g.poise = 0; setAction('fall'); res.staggered = true;
        events.emit('giant:downed', { giant: g });
      } else if (flinchCd <= 0 && ATTACKS.has(g.action) && !fired && g.t < GIANT_ACTIONS[g.action].impact) {
        const fullArrow = head && hit.weapon === 'bow' && (hit.charge !== undefined ? hit.charge > 0.95 : hit.damage >= WEAPONS.bow.damage[1] * 0.95);
        if (dealt >= g.maxHp * 0.12 || fullArrow) { flinchCd = 5; setAction('flinch'); attackCd = Math.max(attackCd, 0.6); }
      }
    }
    if (isKing && !enraged && g.hp <= g.maxHp * 0.5) ragePending = true;
    return res;
  }

  // ---------- blows ----------
  function strike(hero, px, pz, r, name, damage = 1) {
    // The test is made here once, so that a dodge through the blow counts as a dodge and nothing hits twice.
    if (!hero || !hero.alive || Math.hypot(hero.position.x - px, hero.position.z - pz) > r + hero.radius * 0.5) return false;
    const A = GIANT_ACTIONS[name];
    combat.strikeHero({ giant: g, x: px, z: pz, radius: r + hero.radius, damage: A.damage * K.damageMul * damage, knockback: A.knockback, attack: name });
    return true;
  }
  function commit(name, hero) {
    committed = true;
    const left = (GIANT_ACTIONS[name].impact - g.t) * dur, A = GIANT_ACTIONS[name], fx = Math.sin(g.yaw), fz = Math.cos(g.yaw);
    if (name === 'stomp') { aimX = position.x + Math.sin(g.yaw + FOOT_ANGLE) * FOOT * S; aimZ = position.z + Math.cos(g.yaw + FOOT_ANGLE) * FOOT * S; }
    if (name === 'slam') {
      const lx = hero.position.x + hero.velocity.x * lead - position.x, lz = hero.position.z + hero.velocity.z * lead - position.z;
      const d = clamp(lx * fx + lz * fz, SLAM_NEAR * S, SLAM_FAR * S);
      aimX = position.x + fx * d; aimZ = position.z + fz * d;
    }
    if (name === 'slam' || name === 'stomp') combat.telegraph({ x: aimX, z: aimZ, radius: A.radius * S, duration: left });
  }
  function runAttack(hero, d, giants) {
    const name = g.action, A = GIANT_ACTIONS[name], k = g.t / A.impact, last = lastK; lastK = k;
    if (!committed && !fired) {
      if (hero) {
                faceYaw = Math.atan2(hero.position.x + hero.velocity.x * lead - position.x, hero.position.z + hero.velocity.z * lead - position.z);
        turnRate = TRACK[name];
        const stepIn = name === 'slam' ? 5.2 * S : 4.4 * S; // one heavy step into the blow
        if ((name === 'slam' || name === 'sweep') && d > stepIn) { wantX = Math.sin(g.yaw) * 1.8 * S; wantZ = Math.cos(g.yaw) * 1.8 * S; }
      }
      if (k >= COMMIT[name]) commit(name, hero);
    }
    if (name === 'throw') {
      if (!fired) model.setBoulderInHand(k > 0.25 && k < 1);
      if (!fired && k >= 1) {
        fired = true; model.getHand(hand);
        if (hero) {
          const flight = clamp(1.05 + d / 55, 1.1, 1.8) * rnd(0.15, 0.85); // sometimes ahead of the hero, sometimes behind
          target.set(hero.position.x + hero.velocity.x * flight, 0, hero.position.z + hero.velocity.z * flight);
          target.y = world.heightAt(target.x, target.z);
          combat.throwBoulder({ giant: g, origin: hand, target, damage: A.damage * K.damageMul, knockback: A.knockback });
        }
      }
      return;
    }
    if (name === 'sweep') {
      // The sector the club crossed since the last frame, a little widened by its thickness.
      if (hero && !sweepDone && k >= SWEEP_PATH[0][0] && last <= SWEEP_PATH[SWEEP_PATH.length - 1][0] && d < SWEEP_REACH * S && d > 0.8 * S) {
        const toHero = Math.atan2(hero.position.x - position.x, hero.position.z - position.z), a = wrapAngle(toHero - g.yaw), wide = 0.8 * S / d;
        if (a > sweepAngle(last) - wide && a < sweepAngle(k) + wide) { sweepDone = true; strike(hero, position.x + Math.sin(toHero) * d, position.z + Math.cos(toHero) * d, S, name); }
      }
      if (!fired && k >= 1) { fired = true; impact(position.x + Math.sin(g.yaw) * 4.5 * S, position.z + Math.cos(g.yaw) * 4.5 * S, isKing ? 0.6 : 0.4); }
      return;
    }
    if (!fired && k >= 1) {
      fired = true;
      const hit = strike(hero, aimX, aimZ, A.radius * S, name);
      if (name === 'stomp') {
        // A hero under the foot has been dealt with already; the ring is then only for show.
        combat.shockwave({ giant: g, x: aimX, z: aimZ, maxRadius: A.wave * S, speed: 12, damage: hit ? 0 : A.damage * K.damageMul * 0.65, attack: name });
      }
      impact(aimX, aimZ, name === 'slam' ? (isKing ? 1 : 0.85) : (isKing ? 0.85 : 0.65));
    }
  }

  function chooseAttack(d, ang) {
    const a = Math.abs(ang), r = d / S;
    let best = null, total = 0;
    for (const name of K.actions) {
      let w = 0;
      if (name === 'slam' && r < 7.8 && r > 2.4 && a < 0.6) w = r > 3.6 ? 1.5 : 0.8;
      else if (name === 'sweep' && r < 6.6 && a < 1.7) w = a > 0.6 || r < 3.8 ? 1.5 : 0.8;
      else if (name === 'stomp' && r < 3.6) w = a > 1.7 ? 3 : 2;
      else if (name === 'throw' && a < 1) {
        if (isHurler) w = d > 9 && d < 55 ? 3 : 0;
        else w = d > 14 && d < 55 && farT > 2.5 ? 2 : 0;
      }
      if (!w || !hasTurn(name)) continue;
      if (name === lastAttack && name !== 'throw') w *= 0.4;
      total += w;
      if (Math.random() * total < w) best = name;
    }
    return best;
  }

  // ---------- walking ----------
  /** Head for a direction at a speed, bending round whatever stands in the way. */
  function go(dx, dz, speed, giants, dt) {
    const l = Math.hypot(dx, dz);
    if (l < 1e-4 || speed <= 0) return;
    const base = Math.atan2(dx, dz);
    if (detourT > 0) { detourT -= dt; steerA = detourA; }
    else if ((steerT -= dt) <= 0) {
      steerT = 0.15 + Math.random() * 0.08; steerA = 0;
      for (const o of STEER) {
        const a = base + o * steerSide;
        if (free(a, 1.6, giants) && free(a, 3.6, giants)) { steerA = o * steerSide; if (o) steerSide = Math.sign(steerA); break; }
      }
    }
    wantX = Math.sin(base + steerA) * speed; wantZ = Math.cos(base + steerA) * speed;
  }
  function free(a, ahead, giants) {
    const px = position.x + Math.sin(a) * ahead, pz = position.z + Math.cos(a) * ahead;
    if (!isOpen(world, px, pz, bodyRadius * 0.95)) return false;
    for (const o of giants) {
      if (o === g || !o.alive) continue;
      const R = (o.radius + K.radius) * 0.95, now = Math.hypot(o.position.x - position.x, o.position.z - position.z), then = Math.hypot(o.position.x - px, o.position.z - pz);
      if (then < R && then < now) return false;
    }
    return true;
  }
  function chaseTo(hero, d, speed, giants, dt) {
    if ((navT -= dt) <= 0) {
      navT = 0.25 + Math.random() * 0.1;
      const nav = getNav(world);
      nav.setGoal(hero.position.x, hero.position.z);
      navOk = nav.next(position.x, position.z, way);
      if (navOk) { navX = way.x; navZ = way.z; }
    }
    const tx = navOk ? navX : hero.position.x, tz = navOk ? navZ : hero.position.z;
    go(tx - position.x, tz - position.z, speed, giants, dt);
    faceYaw = d < 11 * S ? Math.atan2(hero.position.x - position.x, hero.position.z - position.z) : Math.atan2(wantX, wantZ);
    turnRate = 2.1;
  }
  function wander(dt, giants) {
    if ((wanderT -= dt) <= 0) {
      wanderT = rnd(4, 9);
      const a = rnd(0, Math.PI * 2), r = rnd(2, 9);
      wanderX = home.x + Math.sin(a) * r; wanderZ = home.z + Math.cos(a) * r;
      if (!isOpen(world, wanderX, wanderZ, K.radius)) { wanderX = position.x; wanderZ = position.z; }
    }
    const dx = wanderX - position.x, dz = wanderZ - position.z;
    if (dx * dx + dz * dz > 2.5) { go(dx, dz, K.walk * 0.7, giants, dt); faceYaw = Math.atan2(wantX, wantZ); turnRate = 1.2; g.state = 'wander'; }
    else g.state = 'idle';
  }

  // ---------- behaviour when no action is playing ----------
  function look(d, ang, hero, giants) {
    if (hunting) { notice(!giants.some(o => o !== g && o.aggroed && o.alive), 0.4); return; }
    if (d > SIGHT || (d > 14 && Math.abs(ang) > 1.9)) return;
    const eye = position.y + K.height * 0.9;
    if (d > 8 && castSegment(world, position.x, eye, position.z, hero.position.x, hero.position.y + 1.6, hero.position.z, 0, 0.8) < 0.97) return;
    notice(!giants.some(o => o !== g && o.aggroed && o.alive), rnd(0.35, 0.7));
    alertOthers(giants);
  }
  function alertOthers(giants) {
    for (const o of giants) if (o !== g && o.alive && Math.hypot(o.position.x - position.x, o.position.z - position.z) < ALERT_RADIUS) o.alert?.(rnd(0.5, 1.2));
  }
  function think(dt, hero, d, ang, giants) {
    if (!hero.alive) {
      if (aggroed) {
        aggroed = false; wanderT = rnd(1, 3); wanderX = position.x; wanderZ = position.z;
        if (d < 25 && !taunted && !giants.some(o => o !== g && o.action === 'roar')) { taunted = true; setAction('roar'); return; }
      }
      wander(dt, giants);
      return;
    }
    taunted = false;
    if (!aggroed) {
      if ((sightT -= dt) <= 0) { sightT = 0.3; look(d, ang, hero, giants); }
      if (!aggroed) { wander(dt, giants); return; }
    }
    const toHero = Math.atan2(hero.position.x - position.x, hero.position.z - position.z);
    if (noticeT > 0 || roarNext) {
      noticeT -= dt; g.state = 'notice'; faceYaw = toHero; turnRate = 2.6;
      if (noticeT <= 0) { if (roarNext && Math.abs(ang) < 0.5) { roarNext = false; setAction('roar'); } else if (noticeT < -2) roarNext = false; }
      return;
    }
    if (ragePending) { ragePending = false; enraged = g.enraged = true; setAction('roar'); return; }
    lostT = d > LOSE_SIGHT && !hunting ? lostT + dt : 0;
    if (lostT > 6) { aggroed = false; g.state = 'idle'; return; }
    farT = d > 13 ? farT + dt : 0;

    if (recoverT > 0) { recoverT -= dt; g.state = 'recover'; faceYaw = toHero; turnRate = 1.1; return; }
    if (attackCd <= 0) {
      const pick = chooseAttack(d, ang);
      if (pick) { startAttack(pick, giants); return; }
    }
    if ((sideT -= dt) <= 0) { sideT = rnd(2.5, 6); if (Math.random() < 0.6) side = -side; }

    if (isHurler) {
      if (d > 38) { g.state = 'chase'; chaseTo(hero, d, K.run, giants, dt); }
      else if (d < 15) { // give ground, still watching the hero
        g.state = 'circle'; go(-Math.sin(toHero + side * 0.35), -Math.cos(toHero + side * 0.35), K.walk * 1.35, giants, dt); faceYaw = toHero; turnRate = 2.2;
      } else {
        g.state = 'circle'; const a = toHero + side * 1.5; go(Math.sin(a), Math.cos(a), K.walk * 0.7, giants, dt); faceYaw = toHero + side * (attackCd > 0.6 ? 0.9 : 0); turnRate = 2;
      }
      return;
    }
    // The two best placed press the attack; the others keep a ring and wait for their turn.
    let before = 0; const mine = g.priority;
    for (const o of giants) if (o !== g && o.alive && o.kind !== 'hurler' && o.priority < mine) before++;
    front = before < MAX_MELEE;
    const ring = (front ? 7.5 : 12.5) * S, waiting = !front || attackCd > 0.5;
    const near = 5 * S;
    if (waiting && d < ring + 3) {
      g.state = 'circle';
      const err = clamp((d - ring) / 3, -1, 1), a = toHero + side * (Math.PI / 2 - err * 1.1);
      go(Math.sin(a), Math.cos(a), K.walk * (0.75 + 0.35 * Math.abs(err)), giants, dt);
      faceYaw = toHero + side * (attackCd > 0.3 ? 0.9 : 0.3); turnRate = 1.9; // walks along the ring, the head turned to the hero
    } else if (d > near) {
      g.state = 'chase';
      chaseTo(hero, d, d < near + 2.5 * S ? K.walk * 1.2 : K.run * (enraged ? 1.08 : 1), giants, dt);
    } else { g.state = 'chase'; faceYaw = toHero; turnRate = 2.1; }
  }

  // ---------- frame ----------
  function update(dt, hero, giants = []) {
    if (g.removed || g.disposed) return;
    pose.elapsed += dt; sinceHit += dt; flinchCd -= dt; attackCd -= dt;
    wantX = wantZ = 0; faceYaw = g.yaw; turnRate = 1.6;
    let d = Infinity, ang = 0;
    if (hero) {
      const dx = hero.position.x - position.x, dz = hero.position.z - position.z;
      d = Math.hypot(dx, dz); ang = d > 0.01 ? wrapAngle(Math.atan2(dx, dz) - g.yaw) : 0;
    }
    heroD = d;
    if (g.wasHit) { g.wasHit = false; alertOthers(giants); }
    if (g.alive && !g.downed && g.action !== 'rise' && sinceHit > 4) g.poise = Math.min(g.maxPoise, g.poise + g.maxPoise * 0.3 * dt);

    // The blow in progress is dropped if there is nobody left to strike.
    if (ATTACKS.has(g.action) && !fired && !(hero && hero.alive)) setAction(null);
    if (!hero && g.action === 'roar') setAction(null);

    if (g.action) {
      const A = GIANT_ACTIONS[g.action], before = g.t;
      g.t = Math.min(1, g.t + dt / dur);
      if (ATTACKS.has(g.action)) runAttack(hero, d, giants);
      else if (g.action === 'roar') {
        if (hero && hero.alive) { faceYaw = g.yaw + ang; turnRate = 1.2; }
        if (before < 0.2 && g.t >= 0.2) { events.emit('giant:roar', { giant: g }); shake(isKing ? 0.45 : 0.25, 45); }
      } else if ((g.action === 'fall' || g.action === 'die') && before < A.impact && g.t >= A.impact) impact(position.x + Math.sin(g.yaw) * 2 * S, position.z + Math.cos(g.yaw) * 2 * S, isKing ? 1 : 0.75);
      if (g.action === 'rise') g.poise = g.maxPoise * g.t;
      if (g.t >= 1 && g.action !== 'die') finish(giants);
    } else if (hero) think(dt, hero, d, ang, giants);
    else g.state = 'idle';

    if (g.action === 'die' && g.t >= 1) {
      corpseT += dt;
      if (corpseT > CORPSE_TIME + SINK_TIME) { g.removed = true; model.root.visible = false; return; }
    }
    move(dt, giants);
    sync(dt, hero, d, ang);
  }
  function finish(giants) {
    const done = g.action;
    if (done === 'fall') { setAction('downed'); return; }
    if (done === 'downed') { setAction('rise'); return; }
    setAction(null);
    if (ATTACKS.has(done)) {
      let pals = 0;
      for (const o of giants) if (o !== g && o.alive && o.aggroed) pals++;
      recoverT = rnd(0.25, 0.6);
      attackCd = done === 'throw' && isHurler ? rnd(2.6, 4.6) : rnd(0.7, 1.5) + Math.min(pals, 3) * 0.35;
      if (isKing) attackCd *= enraged ? 0.55 : 0.8;
      farT = 0;
    } else if (done === 'rise') { g.poise = g.maxPoise; attackCd = Math.max(attackCd, 0.5); sinceHit = 99; }
  }
  function move(dt, giants) {
    const still = g.action && !(ATTACKS.has(g.action) && !committed);
    const solid = g.alive && !g.downed && g.action !== 'rise';
    // Walking away from where the body points is slow; it has to turn first.
    const wl = Math.hypot(wantX, wantZ);
    if (wl > K.walk * 1.4) { const f = clamp(Math.cos(Math.atan2(wantX, wantZ) - g.yaw), 0.3, 1); wantX *= f; wantZ *= f; }
    const dvx = wantX - vx, dvz = wantZ - vz, dv = Math.hypot(dvx, dvz), most = (still ? 14 : wl > 0.1 ? 5 : 8) * S * dt;
    const f = dv > most ? most / dv : 1; vx += dvx * f; vz += dvz * f;

    let px = 0, pz = 0;
    if (solid) for (const o of giants) { // keep bodies apart
      if (o === g || !o.alive) continue;
      const dx = position.x - o.position.x, dz = position.z - o.position.z, R = (K.radius + o.radius) * 1.1, dd = Math.hypot(dx, dz);
      if (dd >= R) continue;
      const push = (1 - dd / R) * 14 * (ATTACKS.has(g.action) ? 0.4 : 1), a = dd > 0.01 ? Math.atan2(dx, dz) : g.id * 2.4;
      px += Math.sin(a) * push; pz += Math.cos(a) * push;
    }
    const pl = Math.hypot(px, pz); if (pl > 5) { px *= 5 / pl; pz *= 5 / pl; }
    const ox = position.x, oz = position.z;
    if (vx || vz || px || pz) moveOnGround(world, position, vx + px, vz + pz, bodyRadius, dt);
    const real = Math.hypot(position.x - ox, position.z - oz) / dt;
    if (!g.action && wl > 0.5) { // hardly moving although it wants to: try the way round for a moment
      stuckT = real < wl * 0.3 ? stuckT + dt : Math.max(0, stuckT - dt * 2);
      if (stuckT > 0.8) { stuckT = 0; steerSide = -steerSide; detourA = steerSide * rnd(0.9, 2.2); detourT = rnd(0.7, 1.4); side = -side; navT = 0; }
    } else stuckT = 0;

    g.yaw = turnToward(g.yaw, faceYaw, turnRate * dt);
    // Walking backwards is told to the model as a negative speed.
    const along = (position.x - ox) * Math.sin(g.yaw) + (position.z - oz) * Math.cos(g.yaw);
    pose.speed = damp(pose.speed, still ? 0 : Math.min(real, K.run * 1.3) * (along < -0.4 * real * dt ? -1 : 1), 10, dt);
  }
  function step() { // the model says when a foot comes down
    if (model.stepCount === steps) return;
    steps = model.stepCount;
    if (!g.alive || g.action) return;
    const at = model.lastStep || position;
    events.emit('giant:step', { giant: g, x: at.x, z: at.z });
    shake((isKing ? 0.2 : 0.11) * clamp(0.5 + Math.abs(pose.speed) / K.run, 0.5, 1.2), 24 * S);
  }
  function sync(dt, hero, d, ang) {
    const root = model.root;
    root.position.copy(position);
    if (corpseT > CORPSE_TIME) root.position.y -= K.height * 0.45 * (corpseT - CORPSE_TIME) / SINK_TIME;
    root.rotation.y = g.yaw;
    pose.turn = damp(pose.turn, wrapAngle(g.yaw - lastYaw) / dt, 10, dt); lastYaw = g.yaw;
    pose.action = g.action; pose.t = g.t; pose.hpFrac = g.hp / g.maxHp;
    const watching = hero && g.alive && (aggroed || d < 14) && Math.abs(ang) < 2.2;
    pose.lookX = damp(pose.lookX, watching ? clamp(ang, -1.1, 1.1) : 0, 6, dt);
    pose.lookY = damp(pose.lookY, watching ? clamp(Math.atan2(hero.position.y + 1.5 - position.y - K.height * 0.9, Math.max(d, 1)), -0.9, 0.5) : 0, 6, dt);
    model.animate(pose, dt);
    model.updateHitSpheres();
    step();
    if (flash > 0) { flash = Math.max(0, flash - dt * 6); model.setFlash(flash); }
  }
  function dispose() {
    if (g.disposed) return;
    g.disposed = true; pool.melee.delete(g); pool.throw.delete(g);
    scene.remove(model.root); model.dispose();
  }

  scene.add(model.root);
  sync(1 / 60, null, Infinity, 0);
  events.emit('giant:spawned', { giant: g });
  return g;
}
