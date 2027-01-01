import * as THREE from 'three';
import { createTroyWorld, PLACES, STREETS, SENTRIES, PATROLS, lightAt } from '../js/troy/layout.js';
import { createEvents } from '../js/core/events.js';
import { createSoldier } from '../js/troy/soldier.js';
import { createMissiles } from '../js/troy/missiles.js';
import { createTroyNav } from '../js/troy/nav.js';
import { moveOnGround } from '../js/core/physics.js';
import { sees } from '../js/troy/soldier-watch.js';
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
        each?.(S); S.time += DT; const t = performance.now(), all = S.trojansFirst ? [...ctx.trojans, ...ctx.greeks] : [...ctx.greeks, ...ctx.trojans];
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
// ---- the real hero and combat, played by a bot that fights with sense: watches shields, rolls from about half of the blows, drinks when hurt
let mods;
async function load() { const m = await Promise.all([import('../js/combat/combat.js'), import('../js/hero/hero.js'), import('../js/hero/heroModel.js'), import('../js/core/input.js')]); mods = Object.assign({}, ...m); }
function arena(hx, hz, yaw = 0, wine = 5) {
  const { createCombat, createHero, createHeroModel, createInput } = mods, scene = new THREE.Scene(), world = createTroyWorld(), events = createEvents(), camera = new THREE.PerspectiveCamera(50, 1.6, .1, 500), input = createInput(document.createElement('div')); input.enabled = true;
  const combat = createCombat({ scene, world, camera, events }), hero = createHero({ scene, camera, world, input, combat, events, model: createHeroModel(), stealth: true, maxTargets: 2, wine }), missiles = createMissiles({ scene, world, events }), trojans = [], greeks = [], ctx = { hero, trojans, greeks, alarm: true, war: false };
  combat.setActors(hero, trojans); hero.respawn({ x: hx, z: hz, yaw });
  const A = { scene, world, events, input, combat, hero, missiles, trojans, greeks, ctx, t: 0, log: {}, nav: createTroyNav(world), ms: 0, n: 0,
    add(f, role, x, z, o = {}) { const s = createSoldier({ scene, world, combat, events, missiles, faction: f, role, x, z, ...o }); (f === 'greek' ? greeks : trojans).push(s); return s; },
    step() { A.t += DT; hero.update(DT); const q = performance.now(); for (const l of [trojans, greeks]) for (let i = 0; i < l.length; i++) l[i].update(DT, ctx); missiles.update(DT, ctx); A.ms += performance.now() - q; A.n++; combat.update(DT); input.endFrame(); for (const l of [trojans, greeks]) for (let i = l.length - 1; i >= 0; i--) if (l[i].removed) { l[i].dispose(); l.splice(i, 1); } } };
  const emit = events.emit; events.emit = (n, p) => { A.log[n] = (A.log[n] || 0) + 1; return emit(n, p); };
  return A;
}
function makeBot(A, skill = .5) {
  const { hero, input, trojans } = A; let press = 0, think = 0, rolled = new WeakMap(), rollT = 0, dir = 1, hold = 0, seen = new Set(), next = seen;
  const key = (k, on) => on ? input.down(k) : input.up(k);
  return () => {
    for (const k of ['attack', 'alt', 'roll', 'drink']) input.up(k); press -= DT; rollT -= DT; hold -= DT;
    const foes = trojans.filter(s => s.alive).map(s => ({ s, d: s.position.distanceTo(hero.position) })).sort((a, b) => a.d - b.d); if (!foes.length || !hero.alive) { key('fwd', false); key('back', false); return; }
    // whom: the nearest, or a near one who is open
    const isOpen = f => f.s.guard < .5 || f.s.downed || Math.abs(Math.atan2(Math.sin(Math.atan2(hero.position.x - f.s.position.x, hero.position.z - f.s.position.z) - f.s.yaw), Math.cos(Math.atan2(hero.position.x - f.s.position.x, hero.position.z - f.s.position.z) - f.s.yaw))) > 1.2;
    if ((think -= DT) <= 0) { think = .22; seen = next; next = new Set(foes.filter(isOpen).map(f => f.s)); } const open = f => seen.has(f.s) || f.s.downed; // he sees with a human delay
    const T = foes.find(f => f.d < 3.4 && open(f)) || foes[0]; hero.cameraYaw = Math.atan2(T.s.position.x - hero.position.x, T.s.position.z - hero.position.z);
    for (const f of foes) { const s = f.s; if (!ATTACKS.has(s.action) || s.target !== hero || s.action === 'shoot' || f.d > 4.2) continue;
      const k = s.t / .54; if (k > .72 && !rolled.has(s)) { rolled.set(s, 1); if (Math.random() < skill && hero.stamina > 20) { dir = Math.random() < .5 ? -1 : 1; key('left', dir < 0); key('right', dir > 0); key('fwd', false); key('back', false); input.down('roll'); rollT = .25; return; } } }
    for (const f of foes) if (!ATTACKS.has(f.s.action)) rolled.delete(f.s);
    if (rollT > 0) return; key('left', false); key('right', false);
    const want = hero.hp < 45 && hero.wine > 0; if (want && (foes[0].d > 3.5 || hero.hp < 25)) { input.down('drink'); key('back', true); key('fwd', false); return; }
    if (want || hero.stamina < 25) { key('back', true); key('fwd', false); return; }
    key('back', false); key('fwd', T.d > 2.3);
    if (T.d < 3 && press <= 0) { if (open(T)) { press = .3; input.down('attack'); } else if (Math.random() < .02) { press = .9; input.down('alt'); } else if (Math.random() < .006) { press = .4; input.down('attack'); } }
  };
}
/** rounds fights of the hero alone (or with Menelaus) against a set of men; share won, time, wine left */
async function trial(roles, { rounds = 12, secs = 60, menelaus = false, skill = .5, x = 0, z = -10, ctx = {}, wine = 5 } = {}) {
  await load(); const res = []; for (let r = 0; r < rounds; r++) {
    const A = arena(x, z, Math.PI, wine); Object.assign(A.ctx, ctx); if (menelaus) A.add('greek', 'menelaus', x + 2, z + 1); roles.forEach((k, i) => { const a = Math.PI + (i - (roles.length - 1) / 2) * .5; A.add('trojan', k, x + Math.sin(a) * 9, z + Math.cos(a) * 9).order({ type: 'attack' }); });
    A.events.on('troy:reinforce', e => { for (let i = 0; i < e.n; i++) A.add('trojan', i % 2 ? 'spearman' : 'swordsman', e.x + (i % 2 ? 10 : -10), e.z).order({ type: 'attack' }); });
    const bot = makeBot(A, skill), goal = roles.includes('deiphobus') ? A.trojans.find(s => s.boss) : null; while (A.t < secs && A.hero.alive && (goal ? goal.alive : A.trojans.some(s => s.alive))) { bot(); A.step(); }
    res.push({ win: A.hero.alive && A.t < secs, t: +A.t.toFixed(0), hp: Math.round(A.hero.hp), wine: A.hero.wine, left: goal ? +(goal.hp / goal.maxHp).toFixed(2) : A.trojans.filter(s => s.alive).length, hits: A.log['giant:hit'] || 0, shield: A.log.clash || 0, taken: A.log['hero:hit'] || 0, att: A.log['giant:attack'] || 0, men: menelaus ? +(A.greeks[0].hp / A.greeks[0].maxHp).toFixed(2) : undefined });
  }
  return { won: res.filter(r => r.win).length + '/' + rounds, meanT: +(res.reduce((a, r) => a + r.t, 0) / rounds).toFixed(0), runs: res.slice(0, 12).map(r => `${r.win ? 'W' : 'L'}${r.t}s left${r.left} wine${r.wine} hit${r.hits} sh${r.shield} tk${r.taken} at${r.att}${r.men !== undefined ? ' m' + r.men : ''}`) };
}
// ---- sneaking
const ROUTES = { east: [[.3, 5], [13, 20], [22.5, 14], [28.5, 14], [28.5, 30], [28.5, 44], [28.5, 57.5], [16, 57.5], [10, 62], [7.5, 61.5]], west: [[-.3, 5], [-20, 3], [-33.5, 4], [-33.5, 20], [-33.5, 40], [-33.5, 59.5], [-16, 59.5], [-5, 58], [4.9, 62]], street: [[0, 20], [0, 40], [2, 55], [5, 62]] };
function watchmen(A) { for (const s of SENTRIES) A.add('trojan', s.role, s.x, s.z, { yaw: s.yaw, asleep: !!s.asleep }).order({ type: 'sentry', x: s.x, z: s.z, yaw: s.yaw }); for (const p of PATROLS) A.add('trojan', p.role, p.points[0][0], p.points[0][1]).order({ type: 'patrol', ...p }); }
async function night(route = 'east', { rounds = 8, run = false, kill = true, secs = 240 } = {}) {
  await load(); const res = []; for (let r = 0; r < rounds; r++) {
    const A = arena(0, 9.6, 0), { hero, input, trojans } = A; A.ctx.alarm = false; let spot = null; A.events.on('troy:alarm', () => A.ctx.alarm = true); watchmen(A); A.events.on('soldier:spotted', e => spot ||= `${e.soldier.role}@${e.soldier.position.x.toFixed(0)},${e.soldier.position.z.toFixed(0)}`);
    for (let i = 0; i < r * 180; i++) { for (const s of trojans) s.update(DT, { ...A.ctx, hero: null }); } // the rounds are at a different point each time
    const path = ROUTES[route]; let k = 0, out = { x: 0, z: 0 }, kills = 0, wait = 0, peak = 0; A.events.on('hero:takedown', () => kills++);
    while (A.t < secs && hero.alive && k < path.length && !A.ctx.alarm) {
      input.up('sneak'); input.up('interact'); if (!run && !hero.sneaking && !hero.action) input.down('sneak');
      if (Math.hypot(path[k][0] - hero.position.x, path[k][1] - hero.position.z) < 1.1) { k++; continue; }
      A.nav.direction(hero.position.x, hero.position.z, path[k][0], path[k][1], out); let go = 1; const X = hero.position.x, Z = hero.position.z;
      if (!run) { // would somebody see me one or three steps ahead? then wait, or go back
        const walks = s => Math.hypot(s.vx || 0, s.vz || 0) > .5, face = (s, x, z) => Math.cos(Math.atan2(x - s.position.x, z - s.position.z) - s.yaw), awake = trojans.filter(s => s.alive && !s.asleep);
        const danger = (x, z) => awake.some(s => { const d = Math.hypot(s.position.x - x, s.position.z - z); return sees(A.world, s, { x, y: 1, z }, true, walks(s) ? 1.2 : 1) >= 0 && (walks(s) || s.aware > .12 || d < 4) || d < 9 && walks(s) && face(s, x, z) > .5; });
        const from = k ? path[k - 1] : path[0], legClear = () => { for (let u = 0; u <= 1; u += .1) { const x = X + (path[k][0] - X) * u, z = Z + (path[k][1] - Z) * u; if (awake.some(s => walks(s) && Math.hypot(s.position.x - x, s.position.z - z) < 12 && face(s, x, z) > 0)) return false; } return true; };
        const prey = trojans.find(s => s.alive && !s.asleep && s.position.distanceTo(hero.position) < (walks(s) ? 6 : 3.2) && face(s, X, Z) < -.25 && Math.abs(s.position.z - 62) > 3.5);
        if (danger(X, Z)) go = -1; else if (kill && prey) { const q = Math.hypot(prey.position.x - X, prey.position.z - Z); out.x = (prey.position.x - X) / q; out.z = (prey.position.z - Z) / q; if (prey.canTakedown(hero)) input.down('interact'); } else if (danger(X + out.x * 1.5, Z + out.z * 1.5) || danger(X + out.x * 3.5, Z + out.z * 3.5) || k && Math.hypot(from[0] - X, from[1] - Z) < 1.5 && !legClear()) go = 0;
        if (go < 0) { const q = trojans.filter(s => s.alive && !s.asleep).sort((a, b) => a.position.distanceTo(hero.position) - b.position.distanceTo(hero.position))[0].position, dq = Math.hypot(q.x - X, q.z - Z); let i = Math.min(k, path.length - 1); while (i > 0 && Math.hypot(path[i][0] - q.x, path[i][1] - q.z) < dq + 6) i--; const b = path[i]; k = Math.min(k, i + 1); A.nav.direction(X, Z, b[0], b[1], out); } if (!go) wait += DT;
      } else input.down('sprint');
      hero.cameraYaw = Math.atan2(out.x, out.z); if (go) input.down('fwd'); else input.up('fwd'); A.step(); if (T.trace && A.n % 20 === 0) { const q = trojans.filter(s => s.alive && !s.asleep).sort((a, b) => a.position.distanceTo(hero.position) - b.position.distanceTo(hero.position))[0]; if (q && q.position.distanceTo(hero.position) < 12) T.trace.push(`${A.t.toFixed(1)} h${hero.position.x.toFixed(0)},${hero.position.z.toFixed(1)} ${go} n${hero.noise} ${hero.sneaking ? 's' : 'u'} | ${q.mind} ${q.position.x.toFixed(0)},${q.position.z.toFixed(1)} y${q.yaw.toFixed(1)} a${q.aware.toFixed(2)}`); } for (const s of trojans) if (!s.asleep) peak = Math.max(peak, s.aware);
    }
    res.push(`${k >= path.length ? 'GATE' : A.ctx.alarm ? 'ALARM' : 'late'} ${A.t.toFixed(0)}s at ${hero.position.x.toFixed(0)},${hero.position.z.toFixed(0)} kills${kills} wait${wait.toFixed(0)} spot ${spot} susp${A.log['soldier:suspicious'] || 0} calm${A.log['soldier:calm'] || 0} peak${peak.toFixed(2)}`);
  }
  return res;
}
function senses() { // one guard looking north (-z); how long until he is sure, in many situations
  const r = {}, go = (x, z, o = {}, secs = 12, gy = Math.PI, gx = 0, gz = 20) => { const S = stage(false); S.ctx.alarm = false; const h = S.hero; h.position.set(x, 1, z); Object.assign(h, { noise: 0, sneaking: false }, o); const g = S.add('trojan', 'spearman', gx, gz, { yaw: gy, asleep: o.asleep }); g.order({ type: 'sentry', x: gx, z: gz, yaw: gy }); let a = 0, al = 0; S.events.on('soldier:spotted', () => a ||= S.time); S.events.on('troy:alarm', () => al ||= S.time); let sus = 0; S.events.on('soldier:suspicious', () => sus ||= S.time); S.step(60 * secs, o.move && (() => o.move(h, S.time, S))); return { susp: +sus.toFixed(1), spotted: +a.toFixed(1), alarm: +al.toFixed(1), aware: +g.aware.toFixed(2), mind: g.mind, at: [+g.position.x.toFixed(1), +g.position.z.toFixed(1)] }; };
  r.near = go(3, 16); r.mid = go(4, 12.5); r.edge = go(8, 10.5); r.far = go(8, -12); r.crouchMid = go(6, 13, { sneaking: true }); r.crouchNear = go(2.5, 16, { sneaking: true }); r.behind = go(0, 23.2); r.behindSneakMoving = go(0, 21.9, { sneaking: true, noise: 1.2 }); r.behindRun = go(1, 24.5, { noise: 6 }, 3); r.wall = go(-12, 34, {}, 8, -Math.PI / 2, 0, 30); r.runHeardThenGone = go(0, 24, { move: (h, t) => { h.noise = t < .6 ? 6 : 0; if (t > .7) h.position.set(-33, 1, 40); } }, 25);
  r.cartCrouched = go(-4.6, 30.9, { sneaking: true }, 10, Math.PI, -4.6, 39); r.cartStanding = go(-4.6, 30.9, {}, 10, Math.PI, -4.6, 39); r.sleepSneak = go(0, 21.5, { asleep: true, sneaking: true, noise: 1.2 }); r.sleepWalk = go(0, 21.4, { asleep: true, noise: 3 }); r.sleepSprint = go(0, 24, { asleep: true, noise: 12 });
  // a killed shouter, a corpse, a scream, the takedown
  let S = stage(false); S.ctx.alarm = false; S.hero.position.set(0, 1, 16); let g = S.add('trojan', 'spearman', 0, 20, { yaw: Math.PI }), b = S.add('trojan', 'swordsman', 0, 30, { yaw: Math.PI }); let when = 0; S.events.on('soldier:spotted', () => when = S.time); while (!when) S.step(1); S.step(50); g.takeHit({ damage: 9999, part: 'torso', point: g.position, dir: new THREE.Vector3(0, 0, 1), weapon: 'bow', attack: 'shot' }); S.hero.position.set(-33, 1, 40); S.step(300); r.shouter = { spottedAt: when, alarm: S.log['troy:alarm'] || 0, mate: b.mind, mateAt: b.position.z }; S.step(1800); r.mateLater = [b.mind, b.position.z];
  S = stage(false); S.ctx.alarm = false; S.hero.position.set(0, 1, 21.5); S.hero.sneaking = true; g = S.add('trojan', 'spearman', 0, 20, { yaw: Math.PI }); b = S.add('trojan', 'swordsman', 3, 31, { yaw: 0 }); S.step(5); const c = g.canTakedown(S.hero), no = (S.hero.position.z = 18.5, g.canTakedown(S.hero)); S.hero.position.z = 21.5; const R = g.takeHit({ damage: 9999, part: 'torso', point: g.position, dir: new THREE.Vector3(0, 0, -1), weapon: 'sword', attack: 'takedown', silent: true, by: S.hero }); S.hero.position.set(-33, 1, 40); S.step(60); const quiet = b.mind; b.order({ type: 'patrol', points: [[3, 31], [0, 26]], wait: 1 }); S.step(60 * 12); r.takedown = { behind: c, front: no, killed: R.killed, quiet, afterSeeingCorpse: b.mind, aware: b.aware, susp: S.log['soldier:suspicious'] };
  S = stage(false); S.ctx.alarm = false; S.hero.position.set(-33, 1, 40); g = S.add('trojan', 'spearman', 0, 30); S.step(5); S.events.emit('villager:scream', { villager: { position: { x: 0, z: 40 } } }); S.step(240); r.scream = [g.mind, g.position.z]; const gr = S.add('greek', 'spearman', 2, 6); gr.order({ type: 'hide', x: 1, z: 5 }); S.step(240); r.hide = [gr.state, gr.action, gr.t]; S.events.emit('troy:alarm', {}); S.step(200); r.hideAfter = [gr.orderType, gr.action, g.mind, g.target === S.hero];
  return r;
}
async function siege() { // the alarm was raised at the horse: men keep coming
  await load(); const out = []; for (let r = 0; r < 8; r++) { const A = arena(0, 14, 0), bot = makeBot(A); let next = 2, n = 0, mm = 0, mb = 0; for (const s of SENTRIES) A.add('trojan', s.role, s.x, s.z).order({ type: 'attack' }); while (A.t < 90 && A.hero.alive) { if (A.t > next && A.trojans.filter(s => s.alive).length < 16) { next += 3; for (const k of ['spearman', 'swordsman', 'archer']) { const q = [[0, -18], [-28, 3], [28, -7]][n++ % 3]; A.add('trojan', k, q[0], q[1]).order({ type: 'attack' }); } } bot(); A.step(); const at = A.trojans.filter(s => s.alive && s.target === A.hero && ATTACKS.has(s.action)), bw = at.filter(s => s.action === 'shoot').length; mm = Math.max(mm, at.length - bw); mb = Math.max(mb, bw); } out.push([+A.t.toFixed(0), A.log['giant:died'] || 0, mm, mb]); } return out;
}
function war(gap = 0) { // 36 against 28 in the streets, the hero looks on from far (gap) or stands near
  const S = stage(); S.ctx.alarm = true; S.ctx.war = true; const h = S.hero; h.position.set(0, 1, gap ? 60 : 0); h.god = true; for (let i = 0; i < 36; i++) S.add('greek', ROLES[i % 10], (i % 7 - 3) * 1.5, -8 + (i / 7 | 0) * 1.7).order({ type: 'attack', x: 0, z: -50 }); for (let i = 0; i < 28; i++) S.add('trojan', ROLES[i % 10], (i % 6 - 2.5) * 1.6, -40 - (i / 6 | 0) * 1.7).order({ type: 'attack', x: 0, z: 0 });
  const o = []; for (let i = 0; i < 10; i++) { S.step(600); o.push(alive(S.ctx.greeks) + ':' + alive(S.ctx.trojans)); } return { ...S.sum(), log: undefined, o: o.join(' ') };
}
function even(tFirst = false, flip = false) { const o = []; for (let r = 0; r < 10; r++) { const S = stage(); S.trojansFirst = tFirst; const gz = flip ? -88 : -64, tz = flip ? -64 : -88; S.ctx.alarm = S.ctx.war = true; S.hero.alive = false; S.hero.position.set(8, 1, -70); for (let i = 0; i < 10; i++) { S.add('greek', ROLES[i], (i % 5 - 2) * 1.8, gz + (i > 4 ? 2 : 0)).order({ type: 'attack' }); S.add('trojan', ROLES[i], (i % 5 - 2) * 1.8, tz - (i > 4 ? 2 : 0)).order({ type: 'attack' }); } let first = 0; while (S.time < 400 && alive(S.ctx.greeks) && alive(S.ctx.trojans)) { S.step(30); if (!first && alive(S.ctx.greeks) + alive(S.ctx.trojans) < 19) first = S.time; } o.push(`${alive(S.ctx.greeks)}:${alive(S.ctx.trojans)} ${S.time.toFixed(0)}s first death ${first.toFixed(0)} bad${S.bad.length}`); } return o; }
function menelaus() {
  const S = stage(); S.ctx.hero = null; const m = S.add('greek', 'menelaus', 0, -130); m.order({ type: 'attack' }); for (let i = 0; i < 6; i++) S.add('trojan', 'captain', i * 2 - 5, -138).order({ type: 'attack' }); let wd = 0, lo = 1; const spans = []; S.step(60 * 240, () => { lo = Math.min(lo, m.hp / m.maxHp); if (m.withdrawn) wd += DT; else if (wd) { spans.push(+wd.toFixed(1)); wd = 0; } }); return { ...S.sum(), lo, spans, wd, hp: m.hp, state: m.state, trojans: alive(S.ctx.trojans) };
}
window.T = { trial, night, senses, siege, war, even, menelaus, battle, mob, duel, follow, sleepers, archery, boss, lost, mixed, stage };
window.__ready = true;
