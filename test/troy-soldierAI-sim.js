import * as THREE from 'three';
import { createTroyWorld, PLACES, STREETS } from '../js/troy/layout.js';
import { createEvents } from '../js/core/events.js';
import { createSoldier } from '../js/troy/soldier.js';
import { createMissiles } from '../js/troy/missiles.js';
import { createTroyNav } from '../js/troy/nav.js';
import { moveOnGround } from '../js/core/physics.js';
import { ATTACKS } from '../js/troy/soldier-util.js';
const DT = 1 / 60, ROLES = ['spearman', 'swordsman', 'spearman', 'archer', 'swordsman', 'spearman', 'captain', 'archer', 'swordsman', 'spearman'];

function stage(gate = true) {
  const scene = new THREE.Scene(), world = createTroyWorld(), events = createEvents(), log = {}; if (gate) world.openGate();
  const emit = events.emit; events.emit = (n, p) => { log[n] = (log[n] || 0) + 1; return emit(n, p); };
  const hero = { position: new THREE.Vector3(0, 1, 0), velocity: new THREE.Vector3(), yaw: 0, cameraYaw: 0, radius: .45, height: 1.85, hp: 1e6, alive: true, invulnerable: false, action: null, hits: 0, dodges: 0, by: {},
    takeHit(h) { if (this.invulnerable) { this.dodges++; return false; } this.hits++; this.by[h.attack] = (this.by[h.attack] || 0) + 1; this.hp -= h.damage; return true; } };
  const combat = { strikeHero({ x, z, radius, damage, knockback, attack, giant }) { if (Math.hypot(hero.position.x - x, hero.position.z - z) > radius + .45) return false; return hero.takeHit({ damage, knockback, from: giant.position, attack }); } };
  const missiles = createMissiles({ scene, world, events }), ctx = { hero, trojans: [], greeks: [], frozen: false };
  const S = { scene, world, events, log, hero, combat, missiles, ctx, time: 0, ms: 0, frames: 0, worst: 0, maxMelee: 0, maxBow: 0, bad: [], still: new Map(), nav: createTroyNav(world),
    add(faction, role, x, z, o = {}) { const s = createSoldier({ scene, world, combat, events, missiles, faction, role, x, z, ...o }); ctx[faction + 's'].push(s); return s; },
    step(n = 1, each) {
      for (let i = 0; i < n; i++) {
        each?.(S); S.time += DT; const t = performance.now(), all = [...ctx.greeks, ...ctx.trojans];
        for (const s of all) s.update(DT, ctx); missiles.update(DT, ctx);
        const e = performance.now() - t; S.ms += e; S.frames++; if (e > S.worst && S.frames > 60) S.worst = e;
        const m = ctx.trojans.filter(s => s.alive && s.target === hero && ATTACKS.has(s.action)), bows = m.filter(s => s.action === 'shoot').length;
        S.maxMelee = Math.max(S.maxMelee, m.length - bows); S.maxBow = Math.max(S.maxBow, bows);
        for (const s of all) {
          const p = s.position; if (!Number.isFinite(p.x + p.y + p.z + s.yaw + s.hp)) S.bad.push('NaN ' + s.id); if (!world.isWalkable(p.x, p.z)) S.bad.push(`outside ${p.x.toFixed(1)},${p.z.toFixed(1)}`);
          if (!s.alive || s.asleep || s.action) { S.still.delete(s); continue; }
          const q = S.still.get(s); if (!q || Math.hypot(q.x - p.x, q.z - p.z) > .5 || !['chase', 'search', 'move'].includes(s.state)) S.still.set(s, { x: p.x, z: p.z, t: S.time }); else if (S.time - q.t > 4) { S.bad.push(`stuck ${s.faction} ${s.role} ${s.state} at ${p.x.toFixed(1)},${p.z.toFixed(1)} order ${s.orderType} target ${s.target?.role || (s.target ? 'hero' : 'none')}`); q.t = S.time; }
        }
        for (const k of ['greeks', 'trojans']) for (let j = ctx[k].length - 1; j >= 0; j--) if (ctx[k][j].removed) { ctx[k][j].dispose(); ctx[k].splice(j, 1); }
      }
    },
    sum() { return { t: +S.time.toFixed(1), msAvg: +(S.ms / S.frames).toFixed(3), msWorst: +S.worst.toFixed(2), bad: S.bad.slice(0, 6), nBad: S.bad.length, log }; } };
  return S;
}
const alive = l => l.filter(s => s.alive).length;
function battle(place) {
  const out = [];
  const A = { agora: [[-10, 16], [8, -14]], main: [[0, -26], [0, -54]], market: [[0, -64], [0, -88]] }[place];
  for (let round = 0; round < 4; round++) {
    const S = stage(); S.ctx.hero = null; const face = Math.atan2(A[1][0] - A[0][0], A[1][1] - A[0][1]);
    for (let i = 0; i < 10; i++) { const u = (i % 5 - 2) * 1.8, v = (i > 4 ? 2 : 0); S.add('greek', ROLES[i], A[0][0] + u, A[0][1] + v, { yaw: face }).order({ type: 'attack', x: A[1][0], z: A[1][1] }); S.add('trojan', ROLES[i], A[1][0] + u, A[1][1] - v, { yaw: face + Math.PI }).order({ type: 'attack', x: A[0][0], z: A[0][1] }); }
    let first = 0, blows = 0; const samples = []; S.events.on('clash', () => { blows++; first ||= S.time; });
    while (S.time < 400 && alive(S.ctx.greeks) && alive(S.ctx.trojans)) { S.step(60); if (S.frames % 1200 === 0) samples.push(alive(S.ctx.greeks) + ':' + alive(S.ctx.trojans)); }
    out.push({ ...S.sum(), first: +first.toFixed(1), samples: samples.join(' '), end: alive(S.ctx.greeks) + ':' + alive(S.ctx.trojans) });
  }
  return out;
}
function mob(rolling) { // eight Trojans and three archers around a hero who stands, or rolls away from each blow
  const S = stage(); const h = S.hero; h.position.set(0, 1, -10);
  for (let i = 0; i < 11; i++) S.add('trojan', i > 7 ? 'archer' : ROLES[i % 3], Math.sin(i) * 9, -10 + Math.cos(i) * 9).order({ type: 'attack' });
  let roll = 0, dx = 0, dz = 0; const hits = []; let last = 0;
  S.step(60 * 40, () => {
    if (h.hits !== last) { last = h.hits; hits.push(S.time); }
    if (!rolling) return;
    roll -= DT; const sinceRoll = .62 - roll; h.invulnerable = roll > 0 && sinceRoll > .04 && sinceRoll < .42; h.action = roll > 0 ? 'roll' : null;
    if (roll > 0) { h.velocity.set(dx * 11.5, 0, dz * 11.5); moveOnGround(S.world, h.position, dx * 11.5, dz * 11.5, .45, DT); return; }
    h.velocity.set(0, 0, 0);
    const a = S.ctx.trojans.find(s => ATTACKS.has(s.action) && s.action !== 'shoot' && s.t > .3 && s.t < .5 && s.target === h); if (a) { roll = .62; dx = -(h.position.x - a.position.x); dz = h.position.z - a.position.z; const l = Math.hypot(dx, dz) || 1; const t = dx / l; dx = dz / l; dz = t; }
  });
  const near = S.ctx.trojans.map(s => +Math.hypot(s.position.x - h.position.x, s.position.z - h.position.z).toFixed(1)); let gap = 9; for (let i = 1; i < hits.length; i++) gap = Math.min(gap, hits[i] - hits[i - 1]);
  return { ...S.sum(), hits: h.hits, by: h.by, lost: 1e6 - h.hp, dodges: h.dodges, maxMelee: S.maxMelee, maxBow: S.maxBow, minGap: gap, near };
}
function duel(kind) { // one Trojan against a hero: standing, or stepping aside after the wind-up is half over
  const out = {};
  for (const mode of ['stand', 'side', 'back']) { const S = stage(), h = S.hero; h.position.set(0, 1, -10); S.add('trojan', kind, 0, -15).order({ type: 'attack' }); let n = 0, on = null;
    S.events.on('giant:attack', () => n++);
    S.step(60 * 60, () => { const s = S.ctx.trojans[0]; h.velocity.set(0, 0, 0); h.cameraYaw = Math.atan2(s.position.x - h.position.x, s.position.z - h.position.z); if (mode === 'stand' || !ATTACKS.has(s.action) || s.t < .28 || s.t > .62) return;
      const a = h.cameraYaw + (mode === 'side' ? Math.PI / 2 : Math.PI); h.velocity.set(Math.sin(a) * 5, 0, Math.cos(a) * 5); moveOnGround(S.world, h.position, h.velocity.x, h.velocity.z, .45, DT); });
    out[mode] = { attacks: n, hits: h.hits, by: h.by, bad: S.bad.length }; }
  return out;
}
function follow() { // through the alleys, a hostile man in every street
  const S = stage(), h = S.hero, o = { x: 0, z: 0 }; h.position.set(0, 1, 60); for (let i = 0; i < 9; i++) S.add('greek', ROLES[i], (i - 4) * 1.4, 56 + i % 2);
  const stops = [[0, 10], [-26, 3], [-33, -20], [-33, -80], [0, -80], [33, -80], [33, -8], [0, -40], [0, -88], [0, -115]]; let k = 0, wait = 0, far = 0, sum = 0, n = 0, blocked = 0; const arrive = [];
  while (k < stops.length && S.time < 260) S.step(1, () => {
    const [x, z] = stops[k]; h.velocity.set(0, 0, 0);
    if (Math.hypot(h.position.x - x, h.position.z - z) < 1) { if ((wait += DT) > 5) { wait = 0; k++; arrive.push(S.ctx.greeks.map(g => +Math.hypot(g.position.x - h.position.x, g.position.z - h.position.z).toFixed(1)).join(' ')); } return; }
    S.nav.direction(h.position.x, h.position.z, x, z, o); h.velocity.set(o.x * 5, 0, o.z * 5); const m = moveOnGround(S.world, h.position, o.x * 5, o.z * 5, .45, DT); h.yaw = Math.atan2(o.x, o.z); if (m < .03) blocked++;
    for (const g of S.ctx.greeks) { const d = Math.hypot(g.position.x - h.position.x, g.position.z - h.position.z); far = Math.max(far, d); sum += d; n++; }
  });
  return { ...S.sum(), stops: k, far, mean: sum / n, arrive, fields: S.nav.fieldCount };
}
function sleepers() {
  const r = {}, V = (x, y, z) => new THREE.Vector3(x, y, z), hit = (s, d, o = {}) => s.takeHit({ damage: d, poise: 12, part: 'head', point: s.position.clone(), dir: V(0, 0, 1), weapon: 'sword', attack: 'slash1', ...o });
  let S = stage(false), h = S.hero; h.position.set(0, 1, -16); let a = S.add('trojan', 'spearman', -9, 13, { asleep: true }), b = S.add('trojan', 'swordsman', -12, 14, { asleep: true }), c = S.add('trojan', 'spearman', 14, 12, { asleep: true });
  S.step(600); r.stillAsleep = [a, b, c].every(s => s.asleep && s.action === 'sleep'); r.moved = Math.hypot(a.position.x + 9, a.position.z - 13);
  r.hit = hit(a, 16); S.step(150); r.after = [a.action, b.asleep, c.asleep]; S.events.emit('troy:alarm'); S.step(200); r.alarm = [c.asleep, c.state]; r.log = S.log;
  S = stage(false); a = S.add('trojan', 'archer', -9, 13, { asleep: true }); r.archerKill = hit(a, 16);
  // damage model
  const T = (role, seq, guard) => { const S = stage(); const s = S.add('trojan', role, 0, -10, { yaw: Math.PI }); let n = 0; const out = []; while (s.alive && n < 60) { if (guard) s.guard = 1; if (!s.action || s.action === 'flinch') { if (guard) { while (s.action) S.step(1); s.yaw = Math.PI; s.guard = 1; } } const q = seq[n % seq.length], R = s.takeHit({ damage: q[1], poise: q[2], part: q[3] || 'torso', point: s.position.clone(), dir: V(0, 0, 1), weapon: q[4] || 'sword', attack: q[0] }); out.push(Math.round(R.dealt) + (R.blocked ? 'b' : '') + (R.staggered ? 's' : '') + (R.killed ? 'K' : '')); n++; S.ctx.hero = null; S.step(24); } return out.slice(0, 40).join(' '); };
  const combo = [['slash1', 16, 12], ['slash2', 18, 12], ['slash3', 32, 26]];
  for (const k of ['spearman', 'swordsman', 'archer', 'captain', 'deiphobus']) r[k] = T(k, combo); r.guarded = T('spearman', combo, true); r.hamstring = T('spearman', [['hamstring', 24, 48]], true); r.headArrow = T('spearman', [['shot', 42, 14, 'head', 'bow']], true); r.halfHeadArrow = T('spearman', [['shot', 25, 8, 'head', 'bow']]); r.bodyArrow = T('spearman', [['shot', 42, 14, 'torso', 'bow']]); r.captainHead = T('captain', [['shot', 42, 14, 'head', 'bow']]); r.spear = T('swordsman', [['throw', 78, 50, 'torso', 'spear']], true);
  return r;
}
function archery() {
  const r = {}; let S = stage(), h = S.hero; // friend in the lane, and a wall between
  h.position.set(0, 1, -25); const a = S.add('trojan', 'archer', 0, -44); a.order({ type: 'attack' }); let hitF = 0; const f = S.add('trojan', 'captain', 0, -40); f.order({ type: 'hold', r: 1 }); let shots = 0, min = 9; S.events.on('soldier:arrow', () => { shots++; const q = f.position, p = a.position, dx = h.position.x - p.x, dz = h.position.z - p.z, t = ((q.x - p.x) * dx + (q.z - p.z) * dz) / (dx * dx + dz * dz); if (t > 0 && t < 1) min = Math.min(min, Math.hypot(q.x - p.x - dx * t, q.z - p.z - dz * t)); });
  S.step(1800); r.lane = { shots, hits: h.hits, friendMinDist: min, d: Math.hypot(a.position.x, a.position.z - h.position.z), friendHp: f.hp / f.maxHp };
  S = stage(); h = S.hero; h.position.set(0, 1, -30); const w = S.add('trojan', 'archer', -33, -30); w.order({ type: 'hold', r: 2 }); S.step(1200); r.wall = { arrows: S.log['soldier:arrow'] || 0, target: !!w.target };
  S = stage(); h = S.hero; h.position.set(0, 1, 0); const m = S.missiles; let hits = 0; for (let i = 0; i < 40; i++) { const an = i * .3, q = new THREE.Vector3(Math.sin(an) * 18, 2.4, Math.cos(an) * 14); m.shoot({ origin: q, target: new THREE.Vector3(0, 2.1, 0), speed: 30, faction: 'trojan' }); } S.step(120); r.direct = h.hits + '/40 (horse legs in the way of some)';
  for (const x of [0, 8]) { S = stage(); h = S.hero; h.position.set(x, 1, -14); for (let i = 0; i < 3; i++) S.add('trojan', 'archer', -10 + i * 2, 4).order({ type: 'attack' }); let v = 5; S.step(3600, () => { if (x) { if (h.position.x > 14) v = -5; if (h.position.x < -8) v = 5; h.velocity.set(v, 0, 0); moveOnGround(S.world, h.position, v, 0, .45, DT); } }); r[x ? 'running' : 'standing'] = { arrows: S.log['soldier:arrow'], hits: h.hits, maxBow: S.maxBow, d: S.ctx.trojans.map(s => +s.position.distanceTo(h.position).toFixed(1)), bad: S.bad }; }
  return r;
}
function boss() {
  const S = stage(), h = S.hero; h.position.set(0, 4, -128); const m = S.add('greek', 'menelaus', 3, -122); const d = S.add('trojan', 'deiphobus', 0, -138); let reinforce = [], wd = 0, minHp = 1, floor = [];
  S.events.on('troy:reinforce', e => { reinforce.push({ hp: +(d.hp / d.maxHp).toFixed(2), n: e.n, t: +S.time.toFixed(0) }); for (let i = 0; i < e.n; i++) S.add('trojan', 'spearman', e.x + 6 * (i ? 1 : -1), e.z).order({ type: 'attack' }); });
  let swing = 0; S.step(60 * 150, () => { minHp = Math.min(minHp, m.hp / m.maxHp); if (m.withdrawn) wd++; h.cameraYaw = h.yaw = Math.atan2(d.position.x - h.position.x, d.position.z - h.position.z); if (d.alive && (swing += DT) > 1.1 && d.position.distanceTo(h.position) < 2.9) { swing = 0; d.takeHit({ damage: 18, poise: 12, part: 'head', point: d.position.clone(), dir: d.position.clone().sub(h.position).normalize(), weapon: 'sword', attack: 'slash2' }); } });
  return { ...S.sum(), reinforce, bossHp: d.hp / d.maxHp, alive: d.alive, hits: h.hits, by: h.by, menelaus: { hp: m.hp / m.maxHp, minHp, withdrawnSec: wd / 60, alive: m.alive }, maxMelee: S.maxMelee };
}
function lost() { // the hero slips out of sight; the pursuer looks where he was last seen, then goes back
  const S = stage(), h = S.hero; h.position.set(-26, 1, 3); const s = S.add('trojan', 'spearman', -14, 3, { yaw: -Math.PI / 2 }), o = { x: 0, z: 0 }; const tr = [];
  S.step(60 * 30, () => { if (S.time > 1 && S.time < 9) { S.nav.direction(h.position.x, h.position.z, -33, -30, o); h.velocity.set(o.x * 6.5, 0, o.z * 6.5); moveOnGround(S.world, h.position, o.x * 6.5, o.z * 6.5, .45, DT); } else h.velocity.set(0, 0, 0); if (S.frames % 90 === 0) tr.push(`${s.state}@${s.position.x.toFixed(0)},${s.position.z.toFixed(0)}`); });
  const c = stage(false); c.ctx.hero = null; for (let i = 0; i < 5; i++) { c.add('greek', 'spearman', i * 2 - 4, 85).order({ type: 'attack' }); c.add('trojan', 'spearman', i * 2 - 4, 55).order({ type: 'attack' }); } c.step(600); const before = c.sum(); before.log = { ...before.log }; c.world.openGate(); c.step(1800);
  const F = stage(); F.add('trojan', 'spearman', 2, -5).order({ type: 'attack' }); F.ctx.frozen = true; F.step(300);
  return { tr, gateClosed: { bad: before.bad, clash: before.log.clash || 0 }, gateOpen: c.sum(), frozen: { hits: F.hero.hits, state: F.ctx.trojans[0].state } };
}
function mixed() { // hero idle among seven allies against thirteen, more joining: 26 men in the market
  const S = stage(), h = S.hero; h.position.set(0, 1, -66); for (let i = 0; i < 12; i++) S.add('greek', ROLES[i % 10], (i % 6 - 3) * 1.5, -63 + (i > 5 ? 1.6 : 0)); for (let i = 0; i < 14; i++) S.add('trojan', ROLES[i % 10], (i % 7 - 3) * 2, -88 - (i > 6 ? 1.6 : 0)).order({ type: 'attack' });
  const onHero = []; S.step(60 * 40, () => { if (S.frames % 120 === 0) onHero.push(S.ctx.trojans.filter(s => s.target === h).length); });
  return { ...S.sum(), left: alive(S.ctx.greeks) + ':' + alive(S.ctx.trojans), hits: h.hits, onHero: onHero.join(' '), maxMelee: S.maxMelee, maxBow: S.maxBow };
}
async function real(role = 'swordsman', n = 5, allies = 0, secs = 60) { // the real hero and combat, played by a simple bot that rolls when a blow is due
  const [{ createCombat }, { createHero }, { createHeroModel }, { createInput }] = await Promise.all([import('../js/combat/combat.js'), import('../js/hero/hero.js'), import('../js/hero/heroModel.js'), import('../js/core/input.js')]);
  const out = {}; for (const bot of ['stand', 'fight']) {
    const scene = new THREE.Scene(), world = createTroyWorld(), events = createEvents(), camera = new THREE.PerspectiveCamera(50, 1.6, .1, 500), input = createInput(document.createElement('div')); input.enabled = true;
    const combat = createCombat({ scene, world, camera, events }), hero = createHero({ scene, camera, world, input, combat, events, model: createHeroModel() }), missiles = createMissiles({ scene, world, events }), trojans = [], greeks = [], log = {};
    for (const k of ['hero:hit', 'hero:dodged', 'giant:hit', 'giant:died', 'giant:attack', 'clash', 'greek:hit', 'giant:downed']) events.on(k, () => log[k] = (log[k] || 0) + 1); let taken = 0; events.on('hero:hit', e => { taken += e.amount; hero.hp = 100; });
    let byHero = 0; events.on('giant:died', e => { if (e.byHero) byHero++; });
    combat.setActors(hero, trojans); hero.respawn({ x: 0, z: -14, yaw: 0 });
    for (let i = 0; i < n; i++) trojans.push(createSoldier({ scene, world, combat, events, missiles, faction: 'trojan', role: role === 'mix' ? ROLES[i % 10] : role, x: -6 + i * 3 % 13, z: 6 + i % 3 * 2, yaw: Math.PI })); for (let i = 0; i < allies; i++) greeks.push(createSoldier({ scene, world, combat, events, missiles, faction: 'greek', role: ROLES[i], x: i * 2 - 3, z: -17 }));
    for (const t of trojans) t.order({ type: 'attack' }); const ctx = { hero, trojans, greeks }; let t = 0, press = 0, doneAt = 0, nan = 0;
    while (t < secs) { t += DT; const near = trojans.filter(s => s.alive).sort((a, b) => a.position.distanceTo(hero.position) - b.position.distanceTo(hero.position))[0];
      if (!near) { doneAt = t; break; }
      if (bot === 'fight') { hero.cameraYaw = Math.atan2(near.position.x - hero.position.x, near.position.z - hero.position.z); const d = near.position.distanceTo(hero.position); if (d > 2.4) input.down('fwd'); else input.up('fwd');
        const threat = trojans.some(s => s.target === hero && ATTACKS.has(s.action) && s.action !== 'shoot' && s.t > .42 && s.t < .55 && s.position.distanceTo(hero.position) < 3.2); input.up('roll'); input.up('attack'); if (threat && hero.stamina > 40) input.down('roll'); else if ((press += DT) > .3 && d < 3) { press = 0; input.down('attack'); } }
      hero.update(DT); for (const s of [...trojans, ...greeks]) s.update(DT, ctx); missiles.update(DT, ctx); combat.update(DT); input.endFrame(); if (!Number.isFinite(hero.position.x + hero.hp)) nan++; }
    out[bot] = { doneAt: +doneAt.toFixed(1), byHero, taken, left: trojans.filter(s => s.alive).length, allies: greeks.filter(s => s.alive).length, nan, log };
  } return out;
}
function menelaus() {
  const S = stage(); S.ctx.hero = null; const m = S.add('greek', 'menelaus', 0, -130); m.order({ type: 'attack' }); for (let i = 0; i < 6; i++) S.add('trojan', 'captain', i * 2 - 5, -138).order({ type: 'attack' }); let wd = 0, lo = 1; const spans = []; S.step(60 * 240, () => { lo = Math.min(lo, m.hp / m.maxHp); if (m.withdrawn) wd += DT; else if (wd) { spans.push(+wd.toFixed(1)); wd = 0; } }); return { ...S.sum(), lo, spans, wd, hp: m.hp, state: m.state, trojans: alive(S.ctx.trojans) };
}
window.T = { real, menelaus, battle, mob, duel, follow, sleepers, archery, boss, lost, mixed, stage };
window.__ready = true;
