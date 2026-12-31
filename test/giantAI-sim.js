import * as THREE from 'three';
import { createEvents } from '../js/core/events.js';
import { moveOnGround, insideCollider } from '../js/core/physics.js';
import { KINDS } from '../js/core/config.js';
import { createGiant, attackTokens } from '../js/giants/giant.js';

const DT = 1 / 60, REAL = window.REAL;
const scene = new THREE.Scene();
let world, spawns = null;
if (REAL.has('world')) {
  const canvas = document.createElement('canvas'), renderer = new THREE.WebGLRenderer({ canvas });
  const t = (await import('../js/world/terrain.js')).createTerrain({ scene, renderer });
  const p = (await import('../js/world/props.js')).createProps({ scene, heightAt: t.heightAt });
  world = { heightAt: t.heightAt, isWalkable: t.isWalkable, colliders: [...t.colliders, ...p.colliders] }; spawns = p.spawns;
} else {
  world = { heightAt: (x, z) => 2 + Math.sin(x * 0.05) * 0.4, isWalkable: (x, z) => Math.hypot(x, z) < 62, colliders: [
    { type: 'circle', x: 14, z: 5, r: 2, top: 9 }, { type: 'box', x: -16, z: -8, hx: 7, hz: 2, rot: 0.5, top: 12 }, { type: 'box', x: 0, z: -30, hx: 10, hz: 3, rot: 0, top: 12 },
    { type: 'box', x: -9, z: -36, hx: 2, hz: 8, rot: 0, top: 12 }, { type: 'circle', x: -5, z: 22, r: 3, top: 3 }] };
}
const makeCombat = REAL.has('combat') ? (await import('../js/combat/combat.js')).createCombat : null;

function sim({ kinds, hero: mode, seconds, spots, start = [0, 0], tick, dodge }) {
  const events = createEvents(), log = {}, hits = [], out = { maxMelee: 0, maxThrow: 0, overlap: 0, bad: 0, wall: 0 };
  for (const n of ['attack', 'impact', 'step', 'roar', 'aggro', 'downed', 'died', 'spawned']) events.on('giant:' + n, p => { const k = n + (n === 'attack' ? ':' + p.action : ''); log[k] = (log[k] || 0) + 1; });
  const hero = { position: new THREE.Vector3(start[0], world.heightAt(...start), start[1]), velocity: new THREE.Vector3(), radius: 0.45, height: 1.85, alive: true, invulnerable: false, hp: 1e9, roll: 0,
    takeHit(h) { if (hero.invulnerable) { log.dodged = (log.dodged || 0) + 1; return false; } hits.push({ t: time, attack: h.attack, damage: h.damage }); return true; } };
  let time = 0; const shells = [];
  let warned = -9;
  const camera = new THREE.PerspectiveCamera();
  const combat = makeCombat ? makeCombat({ scene, world, camera, events }) : {
    telegraph() {}, strikeHero(o) { return Math.hypot(hero.position.x - o.x, hero.position.z - o.z) < o.radius + hero.radius && hero.takeHit(o); },
    throwBoulder(o) { log.thrown = (log.thrown || 0) + 1; shells.push({ x: o.target.x, z: o.target.z, t: time + o.origin.distanceTo(o.target) / 24, o }); },
    shockwave(o) { shells.push({ wave: true, x: o.x, z: o.z, r: 0, o }); } };
  const giants = kinds.map((kind, i) => { const [x, z, yaw] = spots?.[i] ?? [Math.sin(i * 2.4) * (12 + i * 3), Math.cos(i * 2.4) * (12 + i * 3), 0]; return createGiant({ scene, world, combat, events, kind, x, z, yaw: yaw ?? Math.atan2(-x, -z), seed: i }); });
  const tel = combat.telegraph; combat.telegraph = o => { warned = time; tel.call(combat, o); };
  combat.setActors?.(hero, giants);
  const ctx = { hero, giants, events, log, hits, out, combat, get time() { return time; } };
  for (let f = 0; f < seconds * 60; f++) {
    time += DT; ctx.f = f; tick?.(ctx);
    let mx = 0, mz = 0; const near = giants.filter(g => g.alive).sort((a, b) => a.position.distanceTo(hero.position) - b.position.distanceTo(hero.position))[0];
    if (hero.roll > 0) { hero.roll -= DT; const el = 0.62 - hero.roll; hero.invulnerable = el > 0.04 && el < 0.42; mx = hero.rx * 11.5; mz = hero.rz * 11.5; }
    else {
      hero.invulnerable = false;
      if (near && mode !== 'stand') {
        const dx = hero.position.x - near.position.x, dz = hero.position.z - near.position.z, d = Math.hypot(dx, dz) || 1;
        if (mode === 'circle') { const e = (6 - d) * 0.3; mx = (-dz / d + dx / d * e); mz = (dx / d + dz / d * e); const l = Math.hypot(mx, mz) / 5; mx /= l; mz /= l; }
        if (mode === 'flee') { const a = Math.atan2(dx, dz) + (Math.hypot(hero.position.x, hero.position.z) > 45 ? 1.6 : 0); mx = Math.sin(a) * 6.2; mz = Math.cos(a) * 6.2; }
        if (mode === 'sidestep' && time - warned > 0.2 && time - warned < 0.75) { mx = -dz / d * 6.2; mz = dx / d * 6.2; }
        if (mode === 'hug' && d > 2.4) { mx = -dx / d * 6; mz = -dz / d * 6; }
        if (mode === 'roam') { const a = f * DT * 0.35; const tx = Math.sin(a) * 34 - hero.position.x, tz = Math.cos(a * 1.7) * 34 - hero.position.z, l = Math.hypot(tx, tz) || 1; mx = tx / l * 6; mz = tz / l * 6; }
      }
      if (dodge) for (const g of giants) if (g.action && g.state === 'attack' && !g.rolled) {
        const imp = { slam: .55, sweep: .52, stomp: .55, throw: .62 }[g.action], time = { slam: 2.1, sweep: 2, stomp: 1.6, throw: 2.4 }[g.action], left = (imp - g.t) * time;
        if (left < 0.25 && left > 0) { g.rolled = true; const dx = hero.position.x - g.position.x, dz = hero.position.z - g.position.z, d = Math.hypot(dx, dz) || 1; hero.rx = -dz / d; hero.rz = dx / d; hero.roll = 0.62; }
      }
      for (const g of giants) if (!g.action) g.rolled = false;
    }
    hero.velocity.set(mx, 0, mz); moveOnGround(world, hero.position, mx, mz, 0.45, DT);
    const live = giants.filter(g => !g.removed);
    for (const g of live) g.update(DT, ctx.noHero ? null : hero, live);
    if (makeCombat) combat.update(DT);
    for (let i = shells.length - 1; i >= 0; i--) { const s = shells[i];
      const d = Math.hypot(hero.position.x - s.x, hero.position.z - s.z);
      if (s.wave) { const b = s.r; s.r += s.o.speed * DT; if (d >= b && d < s.r && s.o.damage) hero.takeHit({ damage: s.o.damage, attack: 'wave' }); if (s.r > s.o.maxRadius) shells.splice(i, 1); }
      else if (time >= s.t) { if (d < 2.6) hero.takeHit({ damage: s.o.damage, attack: 'boulder' }); shells.splice(i, 1); } }
    const tk = attackTokens(combat); out.maxMelee = Math.max(out.maxMelee, tk.melee); out.maxThrow = Math.max(out.maxThrow, tk.throw);
    const swinging = live.filter(g => g.state === 'attack').length; if (swinging !== tk.melee + tk.throw) out.leak = (out.leak || 0) + 1;
    for (const g of live) {
      if (![g.position.x, g.position.y, g.position.z, g.yaw, g.hp, g.poise].every(Number.isFinite)) out.bad++;
      if (!world.isWalkable(g.position.x, g.position.z)) out.bad++;
      if (g.alive && insideCollider(world.colliders, g.position.x, g.position.y + 0.6, g.position.z, 0.6)) out.wall++;
      for (const o of live) if (o.id > g.id && o.alive && g.alive) { const R = g.radius + o.radius, d = g.position.distanceTo(o.position); if (d < R * 0.75) { out.overlap++; out.deepest = Math.min(out.deepest ?? 1, d / R); } }
    }
  }
  out.states = giants.map(g => `${g.kind}:${g.state}@${g.position.x.toFixed(0)},${g.position.z.toFixed(0)}`).join(' ');
  for (const g of giants) g.dispose();
  out.tokensAfter = attackTokens(combat); combat.clear?.();
  const by = {}; for (const h of hits) by[h.attack] = (by[h.attack] || 0) + 1;
  return { ...ctx, log, out, by, hits: hits.length, hitList: hits };
}
const show = r => ({ log: r.log, hits: r.by, out: r.out });
const fails = [], res = {};
const ok = (c, m) => { if (!c) fails.push(m); };
const common = (n, r) => { const o = r.out; ok(o.maxMelee <= 2 && o.maxThrow <= 1, n + ': turns'); ok(!o.leak, n + ': leak ' + o.leak); ok(!o.bad, n + ': bad ' + o.bad); ok(!o.wall, n + ': in wall ' + o.wall); ok(o.overlap < 60, n + ': overlap ' + o.overlap + ' ' + o.deepest); ok(!o.tokensAfter.melee && !o.tokensAfter.throw, n + ': tokens after'); res[n] = show(r); return r; };
const T = +(new URLSearchParams(location.search).get('t') || 300);
const mix = ['brute', 'brute', 'hurler', 'brute', 'hurler', 'king'];
const attacks = r => Object.entries(r.log).filter(([k]) => k.startsWith('attack')).reduce((a, [, v]) => a + v, 0);
let r;
r = common('stand1', sim({ kinds: ['brute'], hero: 'stand', seconds: T })); ok(r.hits > 0.75 * attacks(r), 'standing hero is hit ' + r.hits + '/' + attacks(r));
r = common('king', sim({ kinds: ['king'], hero: 'stand', seconds: T })); ok(r.hits > 0.75 * attacks(r), 'king hits');
r = common('roll', sim({ kinds: ['brute'], hero: 'stand', seconds: T, dodge: true })); ok(r.hits < 0.12 * attacks(r), 'roll avoids ' + r.hits + '/' + attacks(r));
r = common('rollKing', sim({ kinds: ['king'], hero: 'stand', seconds: T, dodge: true })); ok(r.hits < 0.15 * attacks(r), 'roll avoids king ' + r.hits + '/' + attacks(r));
r = common('circle1', sim({ kinds: ['brute'], hero: 'circle', seconds: T })); ok(attacks(r) > T / 12, 'attacks a circling hero');
r = common('sidestep', sim({ kinds: ['brute'], hero: 'sidestep', seconds: T })); ok(!(r.by.slam > 0.1 * r.log['attack:slam']), 'sidestep avoids slam ' + r.by.slam);
r = common('hug', sim({ kinds: ['brute'], hero: 'hug', seconds: T })); ok(r.log['attack:stomp'] > 5, 'stomps a hero at its feet'); ok(attacks(r) > T / 10, 'fights a hugging hero');
r = common('hugHurler', sim({ kinds: ['hurler'], hero: 'hug', seconds: T })); ok(attacks(r) > T / 14, 'hurler defends itself');
r = common('hurler', sim({ kinds: ['hurler'], hero: 'stand', seconds: T, spots: [[0, 25]] })); ok(r.log['attack:throw'] > T / 10, 'hurler throws');
r = common('mixStand', sim({ kinds: mix, hero: 'stand', seconds: T }));
r = common('mixFlee', sim({ kinds: mix, hero: 'flee', seconds: T })); ok(r.log['attack:throw'] > 5, 'throws at one who flees');
r = common('mixRoam', sim({ kinds: mix, hero: 'roam', seconds: T }));
r = common('mixCircle', sim({ kinds: mix, hero: 'circle', seconds: T }));
r = common('dies', sim({ kinds: mix, hero: 'stand', seconds: 80, tick: c => { c.hero.alive = c.time < 25 || c.time > 55; if (c.f === 25 * 60 + 5) c.out.stop = c.giants.every(g => g.state !== 'attack' || g.t > 0.5); if (c.f === 30 * 60) c.a = JSON.stringify(c.log); if (c.f === 54 * 60) c.out.quiet = c.giants.every(g => !g.aggroed && g.state !== 'attack'); } })); ok(r.out.stop && r.out.quiet, 'calm after the hero dies');
r = common('frozen', sim({ kinds: mix, hero: 'stand', seconds: 30, tick: c => { c.noHero = c.time > 10; if (c.f === 12 * 60) c.p = c.giants.map(g => g.position.clone()); if (c.f === 29 * 60) c.out.still = c.giants.every((g, i) => g.position.distanceTo(c.p[i]) < 0.2 && !g.action); } })); ok(r.out.still, 'frozen giants idle');
// getting hurt: legs until it falls, downed bonus, rise, flinch limit, death, corpse, king's rage
r = common('hurt', sim({ kinds: ['brute'], hero: 'stand', seconds: 60, tick: c => { const g = c.giants[0], v = new THREE.Vector3(), hit = o => g.takeHit({ damage: 1, poise: 0, part: 'torso', point: v, dir: v, weapon: 'sword', attack: 'x', ...o }), o = c.out;
  if (c.f === 300) { hit({ part: 'legL', poise: 50 }); o.poise = g.poise; const q = hit({ part: 'legL', poise: 50 }); o.fall = q.staggered && g.downed && g.action === 'fall'; o.mul = hit({ damage: 10, poise: 90 }).dealt; }
  if (c.f === 300 + 72 + 120) o.downed = g.action === 'downed' && g.downed;
  if (c.f === 300 + 72 + 240 + 40) o.rise = g.action === 'rise' && !g.downed;
  if (c.f === 300 + 72 + 240 + 85) o.full = g.poise === g.maxPoise && !g.downed;
  if (c.f > 800 && c.f < 1800 && g.state === 'attack' && g.t > 0.2 && g.t < 0.3) { g.hp = 300; hit({ damage: 40 }); if (g.action === 'flinch') { o.flinch = (o.flinch || 0) + 1; o.gap = Math.min(o.gap ?? 99, c.time - (o.last ?? -99)); o.last = c.time; } }
  if (c.f === 1900) { o.killed = hit({ damage: 999 }).killed; o.again = hit({ damage: 9 }).dealt; }
  if (c.f === 1900 + 500) o.corpse = !g.removed; if (c.f === 1900 + 60 * 12) o.removed = g.removed; } }));
{ const o = r.out; ok(o.poise === 25, 'leg poise'); ok(o.fall && Math.abs(o.mul - 14) < 1e-6 && o.downed && o.rise && o.full, 'downed cycle'); ok(o.flinch >= 1 && o.gap >= 5, 'flinch'); ok(o.killed && o.again === 0 && o.corpse && o.removed, 'death'); }
r = common('rage', sim({ kinds: ['king'], hero: 'stand', seconds: 30, tick: c => { const g = c.giants[0], v = new THREE.Vector3(); if (c.f === 400) g.takeHit({ damage: 600, poise: 0, part: 'torso', point: v, dir: v }); if (c.f === 1200) c.out.enraged = g.enraged; } })); ok(r.out.enraged && r.log.roar === 2, 'rage once');
// killed and disposed in the middle of a blow, many times
r = common('churn', sim({ kinds: mix, hero: 'stand', seconds: 120, tick: c => { if (c.f % 90 === 0) { const g = c.giants.find(g => g.state === 'attack'); if (g) { const i = c.giants.indexOf(g); if (c.f % 180) g.dispose(); else { g.takeHit({ damage: 1e5, poise: 0, part: 'torso' }); } c.giants[i] = createGiant({ scene, world, combat: c.combat, events: c.events, kind: g.kind, x: Math.sin(c.f) * 30, z: Math.cos(c.f) * 30, yaw: 0, seed: 1 }); c.combat.setActors?.(c.hero, c.giants); } } } })); ok(attacks(r) > 40, 'churn keeps attacking');
if (spawns) { // every spawn point can reach the shore
  const g8 = spawns.giants; for (let i = 0; i < g8.length; i++) { const s = g8[i]; const q = sim({ kinds: ['brute'], hero: 'stand', seconds: 60, start: [spawns.hero.x, spawns.hero.z], spots: [[s.x, s.z, s.yaw]], tick: c => { if (!c.f) c.giants[0].hunt(); const d = c.giants[0].position.distanceTo(c.hero.position); if (d < 9 && !c.out.at) c.out.at = +c.time.toFixed(1); } }); common('spawn' + i, q); ok(q.out.at, 'spawn ' + i + ' arrives'); } }
window.__result = { fails, res };
document.getElementById('out').textContent = JSON.stringify(window.__result, null, 1);
window.__ready = true;
