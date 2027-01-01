// The townspeople of Troy. Unarmed; blows and arrows kill them. They notice the danger, cry out and run for
// a safe house door. createVillagers({scene, world, events, nav, city}) ->
//   { list, spawn(n, {near, r}), flood({ahead:{x,z}, r, n}), setDensity(0..1), setCalm(bool), update(dt, ctx), clear() }
// flood: people pour out of doors and round corners ahead of the player. setDensity: keeps that going around him by itself.
// setCalm(true): the few who are still up before the alarm (they cry out if they see him); 'troy:alarm' ends it.
// clear() also sets density 0 and calm false. ctx = {hero, trojans, greeks, army?, frozen}; army is what createArmy returns, or an array (or {list}) of {position} or {x, z}.
import * as THREE from 'three';
import { castSegment, clamp, damp, moveOnGround, turnToward, wrapAngle } from '../core/physics.js';
import { createVillagerCrowd, prewarmVillagerModels, VARIANTS } from './villagers-model.js';
import { lightAt } from './layout.js';
import { createEscape, STREET_FIRES } from './villagers-path.js';

export { prewarmVillagerModels };
export const MAX_VILLAGERS = 40, MAX_BODIES = 80;
const LIE = 120; // seconds a body lies in the street
const SEE = 14, HEAR = 9, RADIUS = .34, IN = 1.12;             // IN: how far behind the front of the house they disappear
const ADULTS = VARIANTS.map((v, i) => v.kind === 'elder' || v.only ? -1 : i).filter(i => i >= 0), ELDERS = VARIANTS.map((v, i) => v.kind === 'elder' && !v.only ? i : -1).filter(i => i >= 0);
const BLOWS = new Set(['thrust', 'slash', 'heavy', 'bash', 'shoot']);
const { hypot, sin, cos, atan2, min, max, random, PI } = Math;
const range = (a, b) => a + random() * (b - a);

export function createVillagers({ scene, world, events, city }) {
  const list = [], crowd = createVillagerCrowd({ scene, max: MAX_VILLAGERS + MAX_BODIES }), bodies = [], escape = createEscape(world), doors = escape.doors;
  const doorState = doors.map(() => ({ v: 0, sent: 0, want: 0, users: 0, out: 0 }));
  const threats = Array.from({ length: 9 }, () => ({ x: 0, z: 0, r: 0, w: 0 })), fights = []; let nThreats = 0;
  let ids = 1, screamT = 0, clock = 0, planned = false, ctx = {}, hero = null, heroSpeed = 0, calmMode = false, density = 0, flowT = 0, busyT = 0, nMovers = 0, inSight = 0, wokeAt = -99, turnOf = 0, lastVariant = -1, still = 0;
  const hx = () => hero ? hero.position.x : 1e6, hz = () => hero ? hero.position.z : 1e6;
  const heroDist = (x, z) => hero ? hypot(x - hero.position.x, z - hero.position.z) : 1e6;

  const movers = [];

  // ---- what frightens them
  function addFight(x, z) { for (const f of fights) if (hypot(f.x - x, f.z - z) < 4) { f.x += (x - f.x) * .3; f.z += (z - f.z) * .3; f.ttl = 1.6; return; } if (fights.length < 8) fights.push({ x, z, ttl: 1.6 }); }
  function alarm(x, z, r) { for (const v of list) if (v.calm && hypot(v.position.x - x, v.position.z - z) < (calmMode ? min(r, 7) : r) && (!calmMode || (v.deep < .5 && sees(v, x, z)))) startle(v, x, z, .1, .5); }
  events.on('clash', e => { addFight(e.x, e.z); alarm(e.x, e.z, 11); });
  events.on('giant:impact', e => { addFight(e.x, e.z); alarm(e.x, e.z, 11); });
  events.on('giant:hit', e => { if (e.point) alarm(e.point.x, e.point.z, 13); });
  events.on('hero:swing', () => { if (hero && !calmMode) alarm(hx(), hz(), 10); });
  events.on('hero:takedown', () => { if (hero) alarm(hx(), hz(), 7); });
  events.on('troy:alarm', () => wake());
  events.on('arrow:stuck', e => { if (e.point) alarm(e.point.x, e.point.z, 5); });
  function addMovers(L) { if (!L) return; for (let i = 0; i < L.length; i++) { const s = L[i], p = s.position || s; if (s.alive === false || Math.abs(p.x - hx()) > 48 || Math.abs(p.z - hz()) > 48) continue; movers[nMovers * 2] = p.x; movers[nMovers * 2 + 1] = p.z; nMovers++; } }
  function gather(dt) {
    nMovers = 0; addMovers(ctx.trojans); addMovers(ctx.greeks); addMovers(Array.isArray(ctx.army) ? ctx.army : ctx.army?.list);
    const A = ctx.army?.debug; if (A && ctx.army.active) for (let i = 0; i < A.N; i++) if ((A.st[i] === 3 || A.st[i] === 4) && Math.abs(A.X[i] - hx()) < 48 && Math.abs(A.Z[i] - hz()) < 48) { movers[nMovers * 2] = A.X[i]; movers[nMovers * 2 + 1] = A.Z[i]; nMovers++; }   // army.js: 3 = running
    if ((busyT -= dt) < 0) { busyT = .3; escape.setBusy(movers, nMovers); }
    for (let i = fights.length - 1; i >= 0; i--) if ((fights[i].ttl -= dt) <= 0) fights.splice(i, 1);
    for (const L of [ctx.trojans, ctx.greeks]) if (L) for (const s of L) if (s.alive && BLOWS.has(s.action)) addFight(s.position.x, s.position.z);
  }
  function setThreats(brave) {
    nThreats = 0;
    if (hero) { const t = threats[nThreats++]; t.x = hx(); t.z = hz(); t.r = brave ? 6 : 12; t.w = brave ? 14 : 40; }
    for (const f of fights) { const t = threats[nThreats++]; t.x = f.x; t.z = f.z; t.r = 7; t.w = brave ? 8 : 16; }
  }
  const sees = (v, x, z) => escape.los(v.position.x, v.position.z, x, z);

  // ---- one person
  function make(variant, x, z, yaw) {
    const model = crowd.add(variant); if (!model) return null; const o = VARIANTS[variant], elder = o.kind === 'elder';
    const v = {
      id: 'v' + ids++, human: true, villager: true, kind: o.kind, position: model.position, yaw, radius: RADIUS, height: model.height, alive: true, removed: false, model, elder,
      state: 'idle', calm: true, t: 0, wait: 0, speed: 0, far: elder ? range(10, 17) : range(22, 36), run: elder ? range(2.3, 2.8) : range(3.9, 4.9), nerve: random(), brave: 0, door: null, path: [], node: 0, plan: 0, stuck: 0, tries: 0, slip: 0, free: 0, sx: x, sz: z,
      mate: null, role: null, side: 1, look: 0, lookT: range(1, 3), screamT: 0, noticedAt: 0, away: 0, cornered: 0, noticeT: random() * .25, stroll: range(4, 14), fallen: false, fromX: 0, fromZ: 0, dirX: 0, dirZ: 0, home: null, delay: 0, crowd: false, through: null, route: null, leg: 0, deep: 0, seenT: 0, hidT: 0,
      s: { speed: 0, anim: 'idle', t: 0, elapsed: random() * 50, lookYaw: 0, side: 1 },
    };
    v.hp = elder ? 22 : 38; v.hitSpheres = [{ part: 'torso', center: new THREE.Vector3(), r: .34 }, { part: 'head', center: new THREE.Vector3(), r: .17 }];
    v.takeHit = hit => struck(v, hit);
    v.canTakedown = h => v.alive && v.calm && v.model.visible && hypot(h.position.x - v.position.x, h.position.z - v.position.z) < 1.9 && ((v.state === 'sit' && v.deep > .5) || Math.abs(wrapAngle(atan2(h.position.x - v.position.x, h.position.z - v.position.z) - v.yaw)) > 1.75);
    v.position.set(x, world.heightAt(x, z), z); model.yaw = yaw; model.animate(v.s, 0); list.push(v); return v;
  }
  function remove(v) { v.removed = true; v.alive = false; crowd.remove(v.model); if (v.mate) { v.mate.mate = null; v.mate = null; } }
  function struck(v, hit) {
    const res = { dealt: 0, killed: false, staggered: false, crit: false, blocked: false }; if (!v.alive || v.removed || !v.model.visible || v.state === 'inside') return res;
    res.dealt = min(v.hp, hit.damage || 0); v.hp -= hit.damage || 0;
    if (v.hp > 0) { if (v.calm) startle(v, v.position.x - (hit.dir?.x || 0), v.position.z - (hit.dir?.z || 0), 0, 0); else if (!v.elder && v.state === 'flee' && random() < .5) go(v, 'stumble'); return res; }
    res.killed = true; v.alive = false; const i = list.indexOf(v); if (i >= 0) list.splice(i, 1);
    const m = v.mate; if (m) { v.mate = m.mate = null; m.role = v.role = null; m.plan = 0; if (m.calm) startle(m, v.position.x, v.position.z, .1, .4); }
    const a = hit.dir ? atan2(hit.dir.x, hit.dir.z) : v.yaw, fwd = Math.abs(wrapAngle(a - v.yaw)) < PI / 2; v.yaw = a + (fwd ? 0 : PI) + range(-.35, .35); v.s.side = fwd ? 1 : -1; v.s.speed = 0; v.s.anim = 'die'; v.s.t = 0; v.t = 0; v.state = 'dead';
    while (bodies.length >= MAX_BODIES) { const [b] = bodies.splice(max(0, bodies.findIndex(b => !b.stay)), 1); b.removed = true; crowd.remove(b.model); } bodies.push(v);
    events.emit('villager:died', { villager: v, byHero: !hit.by || hit.by === hero }); return res;
  }
  function lie(dt) {
    for (let i = bodies.length - 1; i >= 0; i--) { const v = bodies[i]; v.t += dt; v.model.yaw = v.yaw; if (v.t < 1.6) { v.s.t = min(1, v.t / .95); v.model.animate(v.s, dt); }
      if (v.t > LIE && !v.stay) { v.position.y -= dt * .35; if (v.t > LIE + 1.2) { v.removed = true; crowd.remove(v.model); bodies.splice(i, 1); } } }
  }
  /** The army has been here already: n dead lie around each place, where the player does not see them appear. */
  function litter(places, dark = false, open = escape.isOpen) { // dark: the screen is black, so they may lie in plain view
    for (const [x, z, n, r] of places) for (let k = 0, tries = 0; k < n && tries < 60; tries++) {
      if (bodies.length >= MAX_BODIES - 24) return; const a = random() * PI * 2, d = r * Math.sqrt(random()), px = x + sin(a) * d, pz = z + cos(a) * d;
      if (!open(px, pz) || (!dark && heroDist(px, pz) < 32 && inView(px, pz)) || heroDist(px, pz) < 2.5 || bodies.some(b => hypot(b.position.x - px, b.position.z - pz) < 1.3)) continue;
      const v = make(pickVariant(random() < .25 ? ELDERS : ADULTS), px, pz, random() * PI * 2); if (!v) return;
      list.splice(list.indexOf(v), 1); v.alive = v.calm = false; v.stay = true; v.state = 'dead'; v.t = 1; v.s.anim = 'die'; v.s.side = random() < .6 ? 1 : -1; v.s.t = 1; for (let q = 0; q < 12; q++) v.model.animate(v.s, .1); v.model.yaw = v.yaw; bodies.push(v); k++;
    }
  }
  function aimSpheres(v) { const low = v.state === 'cower' || v.state === 'sit' || v.state === 'stumble', p = v.position; v.hitSpheres[0].center.set(p.x, p.y + (low ? .5 : 1.05), p.z); v.hitSpheres[1].center.set(p.x, p.y + (low ? .95 : 1.52) * v.model.scale, p.z); }
  function go(v, state) { v.state = state; v.t = 0; }
  function startle(v, x, z, a, b) { // sees or hears it; how long it takes to sink in differs from one to the next
    if (!v.calm) return; v.calm = false; v.fromX = x; v.fromZ = z; v.noticedAt = clock;
    if (v.state === 'emerge') { v.door = v.home; go(v, 'enter'); scream(v); return; }     // back inside at once
    if (calmMode) { v.far = 0; v.brave = 0; v.wait = range(.9, 1.15) + (v.state === 'sit' ? .5 : 0); go(v, 'freeze'); if (v.mate && v.mate.calm) startle(v.mate, x, z, 0, 0); return; }
    v.wait = range(a, b) * (v.elder ? 1.5 : 1) + (v.state === 'sit' ? .5 : 0); go(v, 'notice');
    if (v.mate && v.mate.calm) startle(v.mate, x, z, .15, .6);
  }
  function scream(v, always) { if (!always && (calmMode || screamT > 0 || v.screamT > 0)) return; screamT = range(1.4, 2.4); v.screamT = 6; events.emit('villager:scream', { villager: v, x: v.position.x, z: v.position.z });
    for (const o of list) if (o.calm && o !== v && hypot(o.position.x - v.position.x, o.position.z - v.position.z) < 9) startle(o, v.fromX, v.fromZ, .3, 1.1); }

  function plan(v) {
    planned = true; v.plan = range(1.2, 2); setThreats(v.brave > 0); const now = heroDist(v.position.x, v.position.z), keep = v.door, mateDoor = v.role === 'waiter' && v.mate ? v.mate.door : null;
    const d = escape.toDoor(v.position.x, v.position.z, threats, nThreats, o => {
      const near = heroDist(o.ox, o.oz), l = hypot(o.ox - v.position.x, o.oz - v.position.z); let p = (o.i * 7.3 + v.nerve * 50) % 6 + doorState[o.i].users * 5 + (doorState[o.i].out ? 30 : 0);
      if (now > 6 && !keep && l < v.far) p += (v.far - l) * 2.2;                  // a door close by is often shut: many have to run for it
      if (hero && near < now) p += min(12, now - near) * 1.2;
      if (near < 6) p += (6 - near) * (v.brave > 0 ? 6 : 25); if (o === keep) p -= 7; if (o === mateDoor) p -= 14; for (const f of fights) if (hypot(f.x - o.ox, f.z - o.oz) < 4) p += 25; return p;
    }, v.path);
    v.node = 0; v.door = d; if (!d) return false;
    if (v.brave > 0) return true;
    // would the way lead right past the hero? then this person is cornered
    let least = 1e9, len = 0;
    for (let i = 0; i + 1 < v.path.length && len < 30; i += 2, len++) least = min(least, heroDist(v.path[i], v.path[i + 1]));
    return !(least < 3.6 && least < now - .8 && now < 22);
  }
  function flee(v) {
    if (planned) { v.plan = 0; if (v.state !== 'flee') { go(v, 'flee'); v.path.length = 0; v.door = null; } return; }
    if (plan(v)) { if (v.state !== 'flee') go(v, 'flee'); return; }
    setThreats(false); escape.away(v.position.x, v.position.z, threats, nThreats, hx(), hz(), 9, v.path); v.node = 0; v.door = null; go(v, 'back'); v.cornered++; v.wait = range(1.6, 3.4);
  }

  // ---- walking: the body follows the path, gives way to soldiers and to the hero
  function push(v, x, z, r, k) { const dx = v.position.x - x, dz = v.position.z - z, d2 = dx * dx + dz * dz; if (d2 > r * r) return; const d = Math.sqrt(d2) || .01, u = k * (1 - d / r); sx += dx / d * u; sz += dz / d * u; }
  let sx = 0, sz = 0;
  function follow(v, dt, speed) { // returns true at the end of the path
    const P = v.path, p = v.position, n = P.length / 2; if (!n) { step(v, dt, 0, 0); return false; }
    while (v.node < n - 1 && hypot(P[v.node * 2] - p.x, P[v.node * 2 + 1] - p.z) < .8) v.node++;
    let a = v.node; for (let q = 1; q <= 5 && v.node + q < n; q++) if (escape.clear(p.x, p.z, P[(v.node + q) * 2], P[(v.node + q) * 2 + 1])) a = v.node + q; else break;
    if (a > v.node && hypot(P[a * 2] - p.x, P[a * 2 + 1] - p.z) < 3.5) v.node = max(v.node, a - 3);
    const dx = P[a * 2] - p.x, dz = P[a * 2 + 1] - p.z, d = hypot(dx, dz), end = a === n - 1; if (end && d < .3) { step(v, dt, 0, 0); return true; }
    const s = end ? min(speed, 1.2 + d * 3.2) : speed; step(v, dt, dx / d * s, dz / d * s); return false;
  }
  function step(v, dt, vx, vz, face = true) {
    const p = v.position, want = hypot(vx, vz); sx = sz = 0;
    let hop = 0; if (hero) { const D = heroDist(p.x, p.z); if ((v.slip -= dt) < 0) push(v, hx(), hz(), 1.9, 9); if (D < 1.7) hop = 6; }
    for (let i = 0; i < nMovers; i++) { const mx = movers[i * 2], mz = movers[i * 2 + 1]; if (Math.abs(mx - p.x) < 1.7 && Math.abs(mz - p.z) < 1.7) { push(v, mx, mz, 1.7, 6); hop = max(hop, 3.4); } }
    for (const f of STREET_FIRES) push(v, f.x, f.z, f.r + .1, 9);
    for (const o of list) if (o !== v && o !== v.mate && o.state !== 'inside') push(v, o.position.x, o.position.z, .85, want ? 2 : 1.2);
    if (want > .1) { // people in front: also slide sideways, so that nobody runs head-on into somebody
      const side = (sx * vz - sz * vx) >= 0 ? 1 : -1, head = -(sx * vx + sz * vz) / want; if (head > .2) { sx += vz / want * side * head; sz -= vx / want * side * head; }
    } else if (hypot(sx, sz) < .35) sx = sz = 0;
    v.dirX = damp(v.dirX, vx, 9, dt); v.dirZ = damp(v.dirZ, vz, 9, dt);
    const tx = v.dirX + sx, tz = v.dirZ + sz; let sp = hypot(tx, tz); const cap = max(want * 1.25, 2, hop), k = sp > cap ? cap / sp : 1;
    let moved = 0; if (sp > .05) moved = moveOnGround(world, p, tx * k, tz * k, RADIUS, dt); sp = dt > 0 ? moved / dt : 0;
    v.speed = damp(v.speed, sp, 10, dt); if (face && want > .3 && sp > .2) v.yaw = turnToward(v.yaw, atan2(tx, tz), 9 * dt);
  }
  const turn = (v, x, z, rate, dt) => { v.yaw = turnToward(v.yaw, atan2(x - v.position.x, z - v.position.z), rate * dt); };
  const lookAt = (v, x, z) => clamp(wrapAngle(atan2(x - v.position.x, z - v.position.z) - v.yaw), -1.7, 1.7);

  function openFor(d) { doorState[d.i].want = .5; }
  /** Slide along the door's axis; out = metres in front of the wall. */
  function throughDoor(v, dt, dirOut, speed) {
    const d = v.door, p = v.position, du = (p.x - d.x) * d.nx + (p.z - d.z) * d.nz, side = (p.x - d.x) * d.nz - (p.z - d.z) * d.nx, u = du + dirOut * speed * dt, w = damp(side, 0, 9, dt);
    p.x = d.x + d.nx * u + d.nz * w; p.z = d.z + d.nz * u - d.nx * w; p.y = world.heightAt(d.ox, d.oz); v.speed = damp(v.speed, speed, 10, dt); return u;
  }

  /** Before the alarm: does this person see or hear Odysseus creeping by? */
  function watch(v, D) {
    if (!hero || hero.alive === false || D > 10 || Math.abs(hero.position.y - v.position.y) > 3) return;
    const p = v.position, low = !!hero.sneaking, noise = hero.noise ?? (heroSpeed > 3.6 ? 6 : heroSpeed > .5 ? 3 : 0), heard = D < noise * (v.state === 'sit' ? .45 - .2 * v.deep : .6) && sees(v, hx(), hz());
    let seen = false; if (!(v.state === 'sit' && v.deep > .5)) { const a = Math.abs(wrapAngle(atan2(hx() - p.x, hz() - p.z) - v.yaw - v.s.lookYaw * .5)), R = low && lightAt(hx(), hz()) < .3 ? 5 : 9;
      if (D < R && a < .96) { const y = p.y + 1.5; seen = castSegment(world, p.x, y, p.z, hx(), hero.position.y + (low ? .9 : 1.5), hz(), 0, .5) === 1; } }
    v.seenT = seen || heard ? v.seenT + (D < 3.5 ? .4 : .15) : max(0, v.seenT - .1); if (v.seenT > .4) { v.seenT = 0; v.cried = false; startle(v, hx(), hz(), 0, 0); }
  }

  function updateOne(v, dt) {
    const p = v.position, s = v.s, D = heroDist(p.x, p.z); v.t += dt; v.screamT -= dt; v.brave -= dt; s.anim = null; s.t = 0; let lookYaw = 0;
    const partner = v.mate && !v.mate.removed ? v.mate : null;
    if (v.calm && calmMode) { if ((v.noticeT -= dt) <= 0) { v.noticeT = .15; watch(v, D); } }
    else if (v.calm && (v.noticeT -= dt) <= 0) { // does this person notice anything?
      v.noticeT = .2;
      if (hero && hero.alive !== false && D < SEE && Math.abs(hero.position.y - p.y) < 3) { const a = Math.abs(wrapAngle(atan2(hx() - p.x, hz() - p.z) - v.yaw - v.s.lookYaw * .5)); if ((D < (a < 1.75 ? SEE : HEAR)) && sees(v, hx(), hz())) startle(v, hx(), hz(), D < 6 ? .05 : .15, D < 6 ? .35 : .9); }
      if (v.calm) for (const f of fights) if (hypot(f.x - p.x, f.z - p.z) < SEE && sees(v, f.x, f.z)) { startle(v, f.x, f.z, .2, 1); break; }
    }
    if (v.crowd && density > 0 && D > 26) { v.hidT = inView(p.x, p.z) ? 0 : v.hidT + dt; if (v.hidT > 1.5) { remove(v); return; } }   // round a corner and away
    switch (v.state) {
      case 'freeze': step(v, dt, 0, 0); s.anim = 'gasp'; s.t = clamp(v.t / .5, 0, 1); turn(v, v.fromX, v.fromZ, 7, dt); if (v.t > v.wait) { if (!v.mate || !v.mate.cried) { v.cried = true; scream(v, true); } flee(v); } break;
      case 'sit': step(v, dt, 0, 0); v.speed = 0; s.anim = 'sit'; s.t = v.deep; break;
      case 'wander': { // up and down the street, unsteadily or with a lamp
        if (v.wait > 0) { v.wait -= dt; step(v, dt, 0, 0); s.anim = v.drunk ? 'sit' : 'idle'; if (v.drunk) s.anim = 'talk'; break; }
        if (!v.path.length) { if (planned) { step(v, dt, 0, 0); break; } planned = true; v.leg = (v.leg + 1) % v.route.length; escape.toPoint(p.x, p.z, threats, 0, v.route[v.leg][0], v.route[v.leg][1], v.path); v.node = 0; v.t = 0; }
        if (follow(v, dt, v.drunk ? .75 : .7) || v.t > 60) { v.path.length = 0; v.wait = range(2, 6); } if (v.drunk) s.anim = 'sway'; break;
      }
      case 'peek': { openFor(v.home); v.speed = 0; s.anim = v.t > v.wait - .6 ? 'gasp' : 'peek'; s.t = .7; if (v.t > v.wait || D < 6) { v.door = v.home; if (random() < .4) scream(v); go(v, 'enter'); } break; }
      case 'cross': { // running across the street, perhaps straight towards the hero without knowing it
        if (!v.path.length) { if (planned) { step(v, dt, 0, 0); break; } planned = true; setThreats(true); if (!escape.toPoint(p.x, p.z, threats, nThreats, v.through.x, v.through.z, v.path)) { flee(v); break; } v.node = 0; }
        const end = follow(v, dt, v.run * (partner && partner.role === 'led' ? .9 : 1)); v.stuck = v.speed < .8 ? v.stuck + dt : 0;
        if (D < 10.5 && sees(v, hx(), hz()) && (D < 7 || Math.abs(wrapAngle(atan2(hx() - p.x, hz() - p.z) - v.yaw)) < 1.1)) { v.fromX = hx(); v.fromZ = hz(); go(v, 'gasp'); v.wait = range(.35, .7); scream(v); v.stuck = 0; }
        else if (end || v.t > 9 || v.stuck > .8) { v.stuck = 0; flee(v); } break;
      }
      case 'emerge': { if (v.t < v.delay) { v.model.visible = false; break; } openFor(v.home); if (doorState[v.home.i].v < .6) { v.model.visible = false; v.speed = 0; break; } v.model.visible = true; v.yaw = v.home.yaw; const out = throughDoor(v, dt, 1, v.crowd ? 3 : v.peek ? 1 : 1.3); if (v.peek && out > .3) { go(v, 'peek'); v.wait = range(1.8, 4); } else if (out > 1.25) { if (v.crowd) { v.door = null; go(v, v.through ? 'cross' : 'flee'); v.path.length = 0; v.plan = 0; break; } v.sx = p.x; v.sz = p.z; go(v, v.role === 'talk' && partner ? 'talk' : 'idle'); v.door = null; } break; }
      case 'idle': case 'talk': {
        step(v, dt, 0, 0); if (partner && v.role === 'talk') { s.anim = 'talk'; turn(v, partner.position.x, partner.position.z, 3, dt); } else s.anim = 'idle';
        if (!partner && (v.stroll -= dt) < 0) { // a few steps, looking up the street
          v.stroll = range(6, 16); for (let i = 0; i < 6; i++) { const a = random() * PI * 2, r = calmMode ? range(1, 2) : range(2, 5), x = v.sx + sin(a) * r, z = v.sz + cos(a) * r; if (escape.isOpen(x, z) && escape.clear(p.x, p.z, x, z)) { v.path.length = 0; v.path.push(x, z); v.node = 0; go(v, 'stroll'); break; } }
        }
        v.away = D > 55 && !calmMode ? v.away + dt : 0; if (v.away > 10 && !planned) { v.calm = false; v.brave = 99; if (partner) { partner.calm = false; partner.brave = 99; go(partner, 'flee'); partner.plan = 0; partner.path.length = 0; } flee(v); }        // the fight has moved on: go home
        break;
      }
      case 'stroll': if (follow(v, dt, 1.15) || v.t > 7) go(v, 'idle'); break;
      case 'notice': { step(v, dt, 0, 0); s.anim = 'idle'; lookYaw = lookAt(v, v.fromX, v.fromZ); if (v.t > v.wait * .5) turn(v, v.fromX, v.fromZ, 5, dt); if (v.t > v.wait) { go(v, 'gasp'); v.wait = range(.35, .75); scream(v); } break; }
      case 'gasp': { step(v, dt, 0, 0); s.anim = 'gasp'; s.t = clamp(v.t / .8, 0, 1); turn(v, v.fromX, v.fromZ, 7, dt);
        if (v.t > v.wait) { if (v.nerve < (calmMode ? .16 : .34) && D > 3 && D < 14 && !partner) { go(v, 'cower'); v.wait = range(2, 4.5); } else flee(v); } break; }
      case 'flee': {
        if ((v.role === 'helper' || v.role === 'led') && partner) { helper(v, partner, dt); break; }
        if ((v.plan -= dt) <= 0 && !planned) { flee(v); if (v.state !== 'flee') break; }
        let speed = v.run * (D < 7 ? 1.08 : 1) * (partner && partner.role === 'helper' ? 1.06 : partner && partner.role === 'led' ? .92 : 1); if (v.brave > 90) speed = v.elder ? 1.2 : 1.7;
        const d = v.door, last = d ? hypot(d.ox - p.x, d.oz - p.z) : 99; if (last < 4.5) openFor(d);
        if ((v.free -= dt) > 0) { const c = escape.nearest(p.x, p.z, 2); if (c >= 0) { const gx = escape.cx(c) - p.x, gz = escape.cz(c) - p.z, l = hypot(gx, gz); if (l > .1) { const m = min(l, 1.6 * dt) / l; p.x += gx * m; p.z += gz * m; } else v.free = 0; } }   // wedged behind a cart: ease out into the open
        const there = follow(v, dt, speed); if (last < .42 || (there && last < .8)) { v.speed *= .5; if (v.role === 'waiter' && partner && partner.door === d && partner.state !== 'enter' && partner.state !== 'inside' && D > 6) { go(v, 'beckon'); } else if (doorState[d.i].v > .55) go(v, 'enter'); }
        if (v.state !== 'flee') break;
        if (!v.elder && !v.fallen && !partner && v.t > .8 && v.speed > 3.5 && last > 5 && D > 6) { v.fallen = true; if (random() < .16) { go(v, 'stumble'); break; } }
        // stuck? think again, and if need be shoulder past
        v.stuck = v.speed < speed * .22 && last > .8 ? v.stuck + dt : max(0, v.stuck - dt * 2); if (v.stuck > .7) { v.stuck = 0; v.tries++; if (v.tries > 1) v.slip = 1.6; if (v.tries > 2) v.free = 1.2; if (v.tries % 3 === 2 && nMovers > 12 && D > 3) { go(v, 'cower'); v.wait = range(1, 2); break; } v.plan = 0; v.nerve = random(); if (v.tries > 2) v.brave = max(v.brave, 5); }
        if ((v.lookT -= dt) < 0) { if (v.lookT < -range(.5, .9)) v.lookT = range(.9, 2.4); if (D < 40) lookYaw = lookAt(v, hx(), hz()); }           // over the shoulder
        if (D < 9 && v.t > 1) scream(v);
        break;
      }
      case 'stumble': { const slide = max(0, 1 - v.t * 2.2) * 3; step(v, dt, sin(v.yaw) * slide, cos(v.yaw) * slide, false); v.speed = 0; s.anim = 'stumble'; s.t = v.t / 1.55; if (v.t > 1.55) { flee(v); } break; }
      case 'back': { // backed into a corner by the hero
        if (follow(v, dt, v.run * .8) || v.t > 3.5 || !v.path.length) { go(v, 'cower'); break; } lookYaw = lookAt(v, hx(), hz());
        if ((v.plan -= dt) <= 0 && !planned) { if (plan(v)) go(v, 'flee'); else { setThreats(false); escape.away(p.x, p.z, threats, nThreats, hx(), hz(), 7, v.path); v.node = 0; } } break;
      }
      case 'cower': {
        step(v, dt, 0, 0); s.anim = 'cower'; if (D < 9 && v.t > .6 && !v.pled && sees(v, hx(), hz())) { v.pled = true; events.emit('villager:plead', { villager: v }); } turn(v, 2 * p.x - hx(), 2 * p.z - hz(), 2.5, dt); if (v.t > .5) scream(v);
        const receding = still > .6 || v.lastD < D - .002; v.lastD = D; if (receding && D > 4.5) v.wait -= dt * 1.2;
        if (v.t > v.wait && (D > 2.4 || v.t > v.wait + 3.5) && !planned) { v.brave = 6; flee(v); }                      // now or never: run past
        break;
      }
      case 'beckon': { // holds the door for the one who comes behind
        const d = v.door; openFor(d); s.anim = 'beckon'; const wx = d.x + d.nx * .8 + d.nz * .75, wz = d.z + d.nz * .8 - d.nx * .75; step(v, dt, (wx - p.x) * 2, (wz - p.z) * 2, false); v.speed = 0;
        if (partner) { turn(v, partner.position.x, partner.position.z, 6, dt); if (partner.door !== d && v.t > 1.5) { go(v, 'enter'); break; } } if (!partner || v.t > 14 || D < 5 || (partner.state === 'enter' && partner.t > .15) || partner.state === 'inside') go(v, 'enter'); break;
      }
      case 'enter': {
        const d = v.door; openFor(d); const du = (p.x - d.x) * d.nx + (p.z - d.z) * d.nz, side = Math.abs((p.x - d.x) * d.nz - (p.z - d.z) * d.nx);
        if (doorState[d.i].v < .5 && du > .3) { step(v, dt, 0, 0); s.anim = 'gasp'; s.t = .6; turn(v, d.x, d.z, 8, dt); break; }
        v.yaw = turnToward(v.yaw, d.yaw + PI, 10 * dt); if (side > .35 && du > .45) { step(v, dt, (d.ox - p.x) * 5, (d.oz - p.z) * 5, false); break; }
        if (throughDoor(v, dt, -1, v.elder ? 1.5 : 2.4) < -IN) { doorState[d.i].want = .15; events.emit('villager:safe', { villager: v }); go(v, 'inside'); } break;
      }
      case 'inside': v.speed = damp(v.speed, 0, 8, dt); s.anim = 'idle'; v.yaw = turnToward(v.yaw, v.door.yaw, 3 * dt); if (doorState[v.door.i].v < .06 || v.t > 4) remove(v); break;   // gone when the door has shut
    }
    if (v.removed) return;
    s.speed = v.speed; s.lookYaw = lookYaw; s.elapsed += dt;
    if (partner && v.role === 'helper' && v.state === 'flee' && v.speed > .3) { s.anim = 'help'; s.side = v.side; }
    if (partner && v.speed > 1 && (v.state === 'flee' || v.state === 'cross')) { if (v.role === 'led') { s.anim = 'led'; s.side = -v.side; } else if (partner.role === 'led') { s.anim = 'lead'; s.side = -partner.side; } }
  }
  /** Walks beside an old person and holds them up. */
  function helper(v, m, dt) {
    if (m.calm) startle(m, v.fromX, v.fromZ, .1, .3);
    if (m.state === 'emerge') { step(v, dt, 0, 0); return; }
    const p = v.position; if (m.state === 'enter' || m.state === 'inside') { v.door = m.door; const d = v.door; openFor(d); const l = hypot(d.ox - p.x, d.oz - p.z); if ((m.t > .5 || m.state === 'inside') && l < 1.2) { go(v, 'enter'); return; } if (l > .9) step(v, dt, (d.ox - p.x) / l * 1.6, (d.oz - p.z) / l * 1.6); else step(v, dt, 0, 0); return; }
    const rx = cos(m.yaw) * -v.side, rz = -sin(m.yaw) * -v.side, back = v.role === 'led' ? .72 : 0, tx = m.position.x + rx * .5 - sin(m.yaw) * back, tz = m.position.z + rz * .5 - cos(m.yaw) * back, dx = tx - p.x, dz = tz - p.z, l = hypot(dx, dz), far = hypot(m.position.x - p.x, m.position.z - p.z) > 3.5;
    if (far) { if ((v.plan -= dt) <= 0) { v.plan = .4; } }
    const c = l > 1.2 ? min(v.run, l * 3) / l : 0; if (c) step(v, dt, dx * c, dz * c); else { step(v, dt, m.dirX + dx * 5, m.dirZ + dz * 5, false); v.yaw = turnToward(v.yaw, m.yaw, 7 * dt); }
    if (far && v.t > 4) { v.role = null; m.role = null; m.mate = null; v.mate = null; v.plan = 0; }                          // lost each other
  }

  // ---- arrivals
  const viewYaw = () => hero ? hero.cameraYaw ?? hero.yaw ?? 0 : 0;
  function inView(x, z) { if (!hero) return false; const dx = x - hx(), dz = z - hz(), d = hypot(dx, dz); if (d < 7) return true; if (d > 60) return false; const y = viewYaw(); if ((dx * sin(y) + dz * cos(y)) / d < .5) return false; return escape.los(hx(), hz(), x, z) || escape.los(hx() - sin(y) * 4, hz() - cos(y) * 4, x, z); }
  function pickVariant(L) { let i = L[Math.floor(random() * L.length)]; for (let q = 0; q < 8 && (i === lastVariant || list.some(v => v.model.index === i)); q++) i = L[Math.floor(random() * L.length)]; return lastVariant = i; }
  /** Bring n people into the streets around `near`; returns those who came (fewer when there is no good place). */
  function spawn(n, { near, r = 20 } = {}) {
    near = near || (hero ? hero.position : { x: 0, z: 0 }); n = min(n, MAX_VILLAGERS - list.length); const out = [], cand = [];
    for (const d of doors) {
      if (d.cell < 0 || doorState[d.i].users || doorState[d.i].want > 0) continue; const e = hypot(d.ox - near.x, d.oz - near.z); if (e > r * 1.6) continue; const h = heroDist(d.ox, d.oz); if (h < 7) continue;
      if (list.some(v => hypot(v.position.x - d.ox, v.position.z - d.oz) < 3)) continue;
      const seen = inView(d.ox, d.oz); cand.push({ d, seen, k: e * .25 + max(0, e - r) * 3 + (seen ? 14 : 0) + (h < 12 ? 10 : 0) + random() * 12 });
    }
    cand.sort((a, b) => a.k - b.k);
    for (const { d, seen } of cand) {
      if (out.length >= n) break; if (out.some(v => hypot(v.position.x - d.ox, v.position.z - d.oz) < 4)) continue;
      const two = n - out.length > 1 && random() < .5, kind = two ? ['helper', 'waiter', 'talk'][Math.floor(random() * 3)] : null, withElder = kind === 'helper' || kind === 'waiter';
      const place = (variant, off) => { let v;
        if (seen) { v = make(variant, d.x - d.nx * (1.1 - off * .4), d.z - d.nz * (1.1 - off * .4), d.yaw); v.home = d; v.door = d; v.state = 'emerge'; v.t = 0; v.model.visible = false; }
        else { const o = 1.1 + random() * 1.9, l = off ? .95 : range(-.3, .3); let x = d.x + d.nx * o + d.nz * l, z = d.z + d.nz * o - d.nx * l; if (!escape.isOpen(x, z)) { x = d.ox; z = d.oz; } v = make(variant, x, z, d.yaw + range(-.8, .8)); v.home = d; }
        out.push(v); return v; };
      const a = place(withElder ? pickVariant(ELDERS) : pickVariant(random() < .22 ? ELDERS : ADULTS), 0);
      if (two) { const b = place(pickVariant(ADULTS), 1); a.mate = b; b.mate = a; if (kind === 'talk') { a.role = b.role = 'talk'; b.s.side = 1; a.s.side = 0; } else { b.role = kind; b.side = random() < .5 ? 1 : -1; } }
    }
    return out;
  }

  // ---- the flight through the burning city
  /** Point in the open that the hero can see, about d0..d1 metres in front of him. */
  function openPoint(d0, d1, spread) { const y = viewYaw(); for (let i = 0; i < 14; i++) { const a = y + range(-spread, spread), d = range(d0, d1), x = hx() + sin(a) * d, z = hz() + cos(a) * d; if (escape.isOpen(x, z) && escape.los(hx(), hz(), x, z)) return { x, z }; } return null; }
  /** Open place out of sight near (x, z), not far from where they will come into view. */
  function hiddenPoint(x, z, r) { for (let i = 0; i < 40; i++) { const a = random() * PI * 2, d = r * Math.sqrt(random()), px = x + sin(a) * d, pz = z + cos(a) * d; if (heroDist(px, pz) < 11 || !escape.isOpen(px, pz) || inView(px, pz)) continue; return { x: px, z: pz }; } return null; }
  function family(left) { // variant and role of each member of a group; the second of a pair holds on to the first
    const t = random(), A = () => pickVariant(ADULTS); if (left < 2 || t < .25) return [[random() < .15 ? pickVariant(ELDERS) : A()]];
    if (t < .6) return left > 2 && random() < .6 ? [[A()], [A(), 'led'], [A()]] : [[A()], [A(), 'led']];
    if (t < .8) return left > 2 && random() < .5 ? [[pickVariant(ELDERS)], [A(), 'helper'], [A()]] : [[pickVariant(ELDERS)], [A(), 'helper']];
    return left > 2 ? [[A()], [A()], [A()]] : [[A()], [A()]];
  }
  function flood({ ahead, r = 16, n = 6 } = {}) {
    if (!hero) return []; const y = viewYaw(); ahead = ahead || { x: hx() + sin(y) * 24, z: hz() + cos(y) * 24 }; n = min(n, MAX_VILLAGERS - list.length); const out = [], cand = [];
    for (const d of doors) { const S = doorState[d.i]; if (d.cell < 0 || S.out || S.users || S.v > 0) continue; const e = hypot(d.ox - ahead.x, d.oz - ahead.z), h = heroDist(d.ox, d.oz); if (e > r || h < 11) continue; cand.push({ d, k: e * .4 + (inView(d.ox, d.oz) ? 0 : 12) + random() * 12 }); }
    cand.sort((a, b) => a.k - b.k);
    let guard = 0; while (out.length < n && guard++ < 12) {
      const F = family(n - out.length), mid = random() < .75 ? openPoint(9, 22, .5) : null, corner = !cand.length || random() < .4 ? hiddenPoint(mid ? mid.x : ahead.x, mid ? mid.z : ahead.z, 20) : null, door = corner ? null : cand.shift()?.d; if (!corner && !door) continue;
      let first = null; F.forEach(([variant, role], i) => {
        let v; if (door) { v = make(variant, door.x - door.nx * 1.1, door.z - door.nz * 1.1, door.yaw); if (!v) return; v.home = v.door = door; v.state = 'emerge'; v.delay = i * .55 + guard * .25; v.model.visible = false; doorState[door.i].out = .5; }
        else { let x = corner.x + (i ? range(-1, 1) : 0), z = corner.z + (i ? range(-1, 1) : 0); if (!escape.isOpen(x, z) || inView(x, z)) { x = corner.x; z = corner.z; } v = make(variant, x, z, mid ? atan2(mid.x - x, mid.z - z) : random() * 6); if (!v) return; v.state = mid ? 'cross' : 'flee'; }
        v.calm = false; v.crowd = true; v.fromX = hx(); v.fromZ = hz(); v.through = mid && !role ? { x: mid.x + range(-1.5, 1.5), z: mid.z + range(-1.5, 1.5) } : null;
        if (role && first) { v.role = role; v.side = random() < .5 ? 1 : -1; v.mate = first; first.mate = v; if (!door) v.state = 'flee'; } first = first || v; out.push(v);
      });
    }
    return out;
  }
  /** Keeps 6 to 15 frightened people in the player's sight while he moves through the streets. */
  function flow(dt) {
    if (density <= 0 || !hero || hero.alive === false || (flowT -= dt) > 0) return; flowT = .4; inSight = 0;
    const sy = sin(viewYaw()), cy = cos(viewYaw());
    for (const v of list) { if (v.calm || v.state === 'inside') continue; const o = v.state === 'emerge', x = o ? v.door.ox : v.position.x, q = o ? v.door.oz : v.position.z, d = heroDist(x, q); if (d < 45 && ((x - hx()) * sy + (q - hz()) * cy) / d > .74 && escape.los(hx(), hz(), x, q)) inSight++; }
    const z = hz(), want = density * (z < -98 ? 4 : z > 66 ? 0 : 15); if (inSight >= want || list.length > MAX_VILLAGERS - 3) return;
    const y = viewYaw(), ax = hx() + sin(y) * 22, az = hz() + cos(y) * 22; flood({ ahead: { x: ax, z: az }, r: 20, n: min(5, Math.ceil(want - inSight)) });
  }
  const setDensity = d => { density = clamp(d || 0, 0, 1); };

  // ---- before the alarm
  const LATE = [ // who is still up after the feast
    { talk: [22, 4] }, { v: 'cup', route: [[2, 33.5], [-3, 50]], drunk: true }, { v: 'lamp', route: [[-33.5, 10], [-33.5, 31]] }, { sit: [-21.45, 15.6, PI / 2], deep: 1 }, { sit: [26.45, 34.5, PI / 2], deep: .2 }, { stand: [-18, 36.9, -PI / 2] }, { stand: [16.5, 44, -PI / 2] },
  ];
  function setCalm(on) {
    if (!on) { calmMode = false; return; } for (const v of list) if (!v.removed) remove(v); list.length = 0; calmMode = true; wokeAt = -99;
    for (const w of LATE) {
      if (w.talk) { const d = doors.filter(o => o.cell >= 0).sort((a, b) => hypot(a.ox - w.talk[0], a.oz - w.talk[1]) - hypot(b.ox - w.talk[0], b.oz - w.talk[1]))[0], a = make(pickVariant(ADULTS), d.ox + d.nx * .2, d.oz + d.nz * .2, d.yaw + PI), b = make(pickVariant(ADULTS), d.ox + d.nx * 1.15 + d.nz * .3, d.oz + d.nz * 1.15 - d.nx * .3, d.yaw + PI); a.mate = b; b.mate = a; a.role = b.role = 'talk'; b.s.side = 1; a.s.side = 0; continue; }
      const i = w.v ? VARIANTS.findIndex(o => o.prop === w.v && o.only) : pickVariant(ADULTS.filter(k => !w.sit || (VARIANTS[k].kind === 'man' && !VARIANTS[k].prop))), at = w.route ? w.route[0] : w.sit || w.stand, v = make(i, at[0], at[1], at[2] ?? 0);
      if (w.route) { v.route = w.route; v.drunk = !!w.drunk; v.state = 'wander'; v.wait = range(0, 3); } else if (w.sit) { v.state = 'sit'; v.deep = w.deep; } v.stroll = range(8, 20);
    }
  }
  /** The alarm: people look out of their doors, and whoever is still outside hurries in. */
  function wake() {
    if (clock < wokeAt + 20) return; wokeAt = clock; calmMode = false;
    for (const v of list) if (v.calm) startle(v, hero ? hx() : v.position.x, hero ? hz() : v.position.z, .3, 2);
    const near = doors.filter(d => d.cell >= 0 && !doorState[d.i].users && heroDist(d.ox, d.oz) < 42 && heroDist(d.ox, d.oz) > 6).sort((a, b) => heroDist(a.ox, a.oz) + (inView(a.ox, a.oz) ? 0 : 15) - heroDist(b.ox, b.oz) - (inView(b.ox, b.oz) ? 0 : 15)).slice(0, 14);
    for (const d of near) { const v = make(random() < .25 ? pickVariant(ELDERS) : pickVariant(ADULTS), d.x - d.nx * 1.1, d.z - d.nz * 1.1, d.yaw); if (!v) break; v.home = v.door = d; v.state = 'emerge'; v.peek = true; v.calm = false; v.delay = range(.2, 5); v.model.visible = false; }
  }

  function update(dt, c) {
    ctx = c || ctx; hero = ctx.hero || null; clock += dt; screamT -= dt; planned = false;
    if (hero) { heroSpeed = hero.velocity ? hypot(hero.velocity.x, hero.velocity.z) : 0; still = heroSpeed < .6 ? still + dt : 0; }
    if (!dt) return;
    if (ctx.frozen) { for (const v of list) { v.s.elapsed += dt; v.s.speed = 0; v.s.lookYaw = 0; v.model.animate(v.s, dt); } crowd.commit(hero?.position); return; }
    gather(dt); flow(dt); for (const d of doorState) { d.users = 0; d.out = 0; } for (const v of list) { if (v.door) doorState[v.door.i].users++; if (v.state === 'emerge') doorState[v.home.i].out = 1; }
    turnOf++; const n = list.length; for (let i = 0; i < n; i++) { const v = list[(i + turnOf) % n]; if (!v.removed) updateOne(v, dt); }       // take turns at planning: one way per frame
    for (let i = list.length - 1; i >= 0; i--) if (list[i].removed) list.splice(i, 1);
    for (const v of list) { v.model.yaw = v.yaw; if (v.model.visible) v.model.animate(v.s, dt); }
    lie(dt); for (const v of list) aimSpheres(v);
    crowd.commit(hero?.position);
    for (let i = 0; i < doorState.length; i++) { const d = doorState[i]; if (d.want > 0) { d.want -= dt; d.v = min(1, d.v + dt * 3.6); } else if (d.v > 0) d.v = max(0, d.v - dt * 1.8); if (d.v !== d.sent) { d.sent = d.v; city?.openDoor?.(i, d.v); } }
  }
  function clear() { calmMode = false; density = 0; inSight = 0; wokeAt = -99; for (const v of list) if (!v.removed) remove(v); list.length = 0; for (const b of bodies) { b.removed = true; crowd.remove(b.model); } bodies.length = 0; fights.length = 0; doorState.forEach((d, i) => { if (d.v || d.sent) city?.openDoor?.(i, 0); d.v = d.sent = d.want = 0; d.users = 0; }); crowd.commit(null); }

  return { list, bodies, litter, spawn, flood, setDensity, setCalm, update, clear, /** can the player see this place past the houses? */ sight: (x, z) => escape.los(hx(), hz(), x, z), get inSight() { return inSight; } };
}
