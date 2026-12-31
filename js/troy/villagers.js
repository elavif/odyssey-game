// The townspeople of Troy. Unarmed, in nobody's target list and never hurt: they notice the danger, cry out and run for
// the nearest safe house door. createVillagers({scene, world, events, nav, city}) -> { list, spawn, update, clear }.
import { castSegment, clamp, damp, moveOnGround, turnToward, wrapAngle } from '../core/physics.js';
import { createVillagerModel, prewarmVillagerModels, VARIANTS } from './villagers-model.js';
import { createEscape, STREET_FIRES } from './villagers-path.js';

export { prewarmVillagerModels };
export const MAX_VILLAGERS = 14;
const SEE = 14, HEAR = 9, RADIUS = .34, IN = 1.12;             // IN: how far behind the front of the house they disappear
const ADULTS = VARIANTS.map((v, i) => v.kind === 'elder' ? -1 : i).filter(i => i >= 0), ELDERS = VARIANTS.map((v, i) => v.kind === 'elder' ? i : -1).filter(i => i >= 0);
const BLOWS = new Set(['thrust', 'slash', 'heavy', 'bash', 'shoot']);
const { hypot, sin, cos, atan2, min, max, random, PI } = Math;
const range = (a, b) => a + random() * (b - a);

export function createVillagers({ scene, world, events, city }) {
  const list = [], pool = new Map(), escape = createEscape(world), doors = escape.doors;
  const doorState = doors.map(() => ({ v: 0, sent: 0, want: 0, users: 0 }));
  const threats = Array.from({ length: 9 }, () => ({ x: 0, z: 0, r: 0, w: 0 })), fights = []; let nThreats = 0;
  let ids = 1, screamT = 0, clock = 0, planned = false, ctx = {}, hero = null, heroSpeed = 0, turnOf = 0, lastVariant = -1, still = 0;
  const hx = () => hero ? hero.position.x : 1e6, hz = () => hero ? hero.position.z : 1e6;
  const heroDist = (x, z) => hero ? hypot(x - hero.position.x, z - hero.position.z) : 1e6;

  // ---- what frightens them
  function addFight(x, z) { for (const f of fights) if (hypot(f.x - x, f.z - z) < 4) { f.x += (x - f.x) * .3; f.z += (z - f.z) * .3; f.ttl = 1.6; return; } if (fights.length < 8) fights.push({ x, z, ttl: 1.6 }); }
  function alarm(x, z, r) { for (const v of list) if (v.calm && hypot(v.position.x - x, v.position.z - z) < r) startle(v, x, z, .1, .5); }
  events.on('clash', e => { addFight(e.x, e.z); alarm(e.x, e.z, 11); });
  events.on('giant:impact', e => { addFight(e.x, e.z); alarm(e.x, e.z, 11); });
  events.on('giant:hit', e => { if (e.point) alarm(e.point.x, e.point.z, 13); });
  events.on('hero:swing', () => { if (hero) alarm(hx(), hz(), 10); });
  events.on('arrow:stuck', e => { if (e.point) alarm(e.point.x, e.point.z, 5); });
  function gather(dt) {
    for (let i = fights.length - 1; i >= 0; i--) if ((fights[i].ttl -= dt) <= 0) fights.splice(i, 1);
    for (const L of [ctx.trojans, ctx.greeks]) if (L) for (const s of L) if (s.alive && BLOWS.has(s.action)) addFight(s.position.x, s.position.z);
  }
  function setThreats(brave) {
    nThreats = 0;
    if (hero) { const t = threats[nThreats++]; t.x = hx(); t.z = hz(); t.r = brave ? 6 : 12; t.w = brave ? 14 : 40; }
    for (const f of fights) { const t = threats[nThreats++]; t.x = f.x; t.z = f.z; t.r = 7; t.w = brave ? 8 : 16; }
  }
  const sees = (v, x, z) => { const y = v.position.y + 1.5; return castSegment(world, v.position.x, y, v.position.z, x, y, z, 0, .7) === 1; };

  // ---- one person
  function make(variant, x, z, yaw) {
    const model = pool.get(variant)?.pop() || createVillagerModel(variant), o = VARIANTS[variant], elder = o.kind === 'elder'; model.reset();
    const v = {
      id: 'v' + ids++, human: true, villager: true, kind: o.kind, position: model.root.position, yaw, radius: RADIUS, height: model.height, alive: true, removed: false, model, elder,
      state: 'idle', calm: true, t: 0, wait: 0, speed: 0, far: elder ? range(2, 8) : range(5, 17), run: elder ? range(2.3, 2.8) : range(4.3, 5.2), nerve: random(), brave: 0, door: null, path: [], node: 0, plan: 0, stuck: 0, tries: 0, slip: 0, sx: x, sz: z,
      mate: null, role: null, side: 1, look: 0, lookT: range(1, 3), screamT: 0, noticedAt: 0, away: 0, cornered: 0, noticeT: random() * .25, stroll: range(4, 14), fallen: false, fromX: 0, fromZ: 0, dirX: 0, dirZ: 0, home: null, depth: 0,
      s: { speed: 0, anim: 'idle', t: 0, elapsed: random() * 50, lookYaw: 0, side: 1 },
    };
    v.position.set(x, world.heightAt(x, z), z); model.root.rotation.y = yaw; model.root.visible = true; model.animate(v.s, 0); scene.add(model.root); list.push(v); return v;
  }
  function remove(v) { v.removed = true; v.alive = false; scene.remove(v.model.root); const k = v.model.index; if (!pool.has(k)) pool.set(k, []); pool.get(k).push(v.model); if (v.mate) { v.mate.mate = null; v.mate = null; } }
  function go(v, state) { v.state = state; v.t = 0; }
  function startle(v, x, z, a, b) { // sees or hears it; how long it takes to sink in differs from one to the next
    if (!v.calm) return; v.calm = false; v.fromX = x; v.fromZ = z; v.noticedAt = clock;
    if (v.state === 'emerge') { v.door = v.home; go(v, 'enter'); scream(v); return; }     // back inside at once
    v.wait = range(a, b) * (v.elder ? 1.5 : 1); go(v, 'notice');
    if (v.mate && v.mate.calm) startle(v.mate, x, z, .15, .6);
  }
  function scream(v) { if (screamT > 0 || v.screamT > 0) return; screamT = range(1.4, 2.4); v.screamT = 6; events.emit('villager:scream', { villager: v });
    for (const o of list) if (o.calm && o !== v && hypot(o.position.x - v.position.x, o.position.z - v.position.z) < 9) startle(o, v.fromX, v.fromZ, .3, 1.1); }

  function plan(v) {
    planned = true; v.plan = range(.9, 1.4); setThreats(v.brave > 0); const now = heroDist(v.position.x, v.position.z), keep = v.door, mateDoor = v.role === 'waiter' && v.mate ? v.mate.door : null;
    const d = escape.toDoor(v.position.x, v.position.z, threats, nThreats, o => {
      const near = heroDist(o.ox, o.oz), l = hypot(o.ox - v.position.x, o.oz - v.position.z); let p = (o.i * 7.3 + v.nerve * 50) % 6 + doorState[o.i].users * 5;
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
    for (const L of [ctx.trojans, ctx.greeks]) if (L) for (const s of L) if (s.alive) push(v, s.position.x, s.position.z, 1.25, 4.5);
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

  function updateOne(v, dt) {
    const p = v.position, s = v.s, D = heroDist(p.x, p.z); v.t += dt; v.screamT -= dt; v.brave -= dt; s.anim = null; s.t = 0; let lookYaw = 0;
    const partner = v.mate && !v.mate.removed ? v.mate : null;
    if (v.calm && (v.noticeT -= dt) <= 0) { // does this person notice anything?
      v.noticeT = .2;
      if (hero && hero.alive !== false && D < SEE && Math.abs(hero.position.y - p.y) < 3) { const a = Math.abs(wrapAngle(atan2(hx() - p.x, hz() - p.z) - v.yaw - v.s.lookYaw * .5)); if ((D < (a < 1.75 ? SEE : HEAR)) && sees(v, hx(), hz())) startle(v, hx(), hz(), D < 6 ? .05 : .15, D < 6 ? .35 : .9); }
      if (v.calm) for (const f of fights) if (hypot(f.x - p.x, f.z - p.z) < SEE && sees(v, f.x, f.z)) { startle(v, f.x, f.z, .2, 1); break; }
    }
    switch (v.state) {
      case 'emerge': { openFor(v.home); if (doorState[v.home.i].v < .6) { v.model.root.visible = false; v.speed = 0; break; } v.model.root.visible = true; v.yaw = v.home.yaw; if (throughDoor(v, dt, 1, 1.3) > 1.25) { v.sx = p.x; v.sz = p.z; go(v, v.role === 'talk' && partner ? 'talk' : 'idle'); v.door = null; } break; }
      case 'idle': case 'talk': {
        step(v, dt, 0, 0); if (partner && v.role === 'talk') { s.anim = 'talk'; turn(v, partner.position.x, partner.position.z, 3, dt); } else s.anim = 'idle';
        if (!partner && (v.stroll -= dt) < 0) { // a few steps, looking up the street
          v.stroll = range(6, 16); for (let i = 0; i < 6; i++) { const a = random() * PI * 2, r = range(2, 5), x = v.sx + sin(a) * r, z = v.sz + cos(a) * r; if (escape.isOpen(x, z) && escape.clear(p.x, p.z, x, z)) { v.path.length = 0; v.path.push(x, z); v.node = 0; go(v, 'stroll'); break; } }
        }
        v.away = D > 55 ? v.away + dt : 0; if (v.away > 10 && !planned) { v.calm = false; v.brave = 99; if (partner) { partner.calm = false; partner.brave = 99; go(partner, 'flee'); partner.plan = 0; partner.path.length = 0; } flee(v); }        // the fight has moved on: go home
        break;
      }
      case 'stroll': if (follow(v, dt, 1.15) || v.t > 7) go(v, 'idle'); break;
      case 'notice': { step(v, dt, 0, 0); s.anim = 'idle'; lookYaw = lookAt(v, v.fromX, v.fromZ); if (v.t > v.wait * .5) turn(v, v.fromX, v.fromZ, 5, dt); if (v.t > v.wait) { go(v, 'gasp'); v.wait = range(.35, .75); scream(v); } break; }
      case 'gasp': { step(v, dt, 0, 0); s.anim = 'gasp'; s.t = clamp(v.t / .8, 0, 1); turn(v, v.fromX, v.fromZ, 7, dt);
        if (v.t > v.wait) { if (v.nerve < .16 && D > 3 && D < 8 && !partner) { go(v, 'cower'); v.wait = range(1.2, 2.4); } else flee(v); } break; }
      case 'flee': {
        if (v.role === 'helper' && partner) { helper(v, partner, dt); break; }
        if ((v.plan -= dt) <= 0 && !planned) { flee(v); if (v.state !== 'flee') break; }
        let speed = v.run * (D < 7 ? 1.08 : 1) * (partner && partner.role === 'helper' ? 1.06 : 1); if (v.brave > 90) speed = v.elder ? 1.2 : 1.7;
        const d = v.door, last = d ? hypot(d.ox - p.x, d.oz - p.z) : 99; if (last < 4.5) openFor(d);
        const there = follow(v, dt, speed); if (last < .42 || (there && last < .8)) { v.speed *= .5; if (v.role === 'waiter' && partner && partner.door === d && partner.state !== 'enter' && partner.state !== 'inside' && D > 6) { go(v, 'beckon'); } else if (doorState[d.i].v > .55) go(v, 'enter'); }
        if (v.state !== 'flee') break;
        if (!v.elder && !v.fallen && !partner && v.t > .8 && v.speed > 3.5 && last > 5 && D > 6) { v.fallen = true; if (random() < .16) { go(v, 'stumble'); break; } }
        // stuck? think again, and if need be shoulder past
        v.stuck = v.speed < speed * .22 && last > .8 ? v.stuck + dt : max(0, v.stuck - dt * 2); if (v.stuck > .7) { v.stuck = 0; v.tries++; if (v.tries > 1) v.slip = 1.6; v.plan = 0; v.nerve = random(); if (v.tries > 2) v.brave = max(v.brave, 5); }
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
        step(v, dt, 0, 0); s.anim = 'cower'; turn(v, 2 * p.x - hx(), 2 * p.z - hz(), 2.5, dt); if (v.t > .5) scream(v);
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
  }
  /** Walks beside an old person and holds them up. */
  function helper(v, m, dt) {
    if (m.calm) startle(m, v.fromX, v.fromZ, .1, .3);
    const p = v.position; if (m.state === 'enter' || m.state === 'inside') { v.door = m.door; const d = v.door; openFor(d); const l = hypot(d.ox - p.x, d.oz - p.z); if ((m.t > .5 || m.state === 'inside') && l < 1.2) { go(v, 'enter'); return; } if (l > .9) step(v, dt, (d.ox - p.x) / l * 1.6, (d.oz - p.z) / l * 1.6); else step(v, dt, 0, 0); return; }
    const rx = cos(m.yaw) * -v.side, rz = -sin(m.yaw) * -v.side, tx = m.position.x + rx * .5, tz = m.position.z + rz * .5, dx = tx - p.x, dz = tz - p.z, l = hypot(dx, dz), far = hypot(m.position.x - p.x, m.position.z - p.z) > 3.5;
    if (far) { if ((v.plan -= dt) <= 0) { v.plan = .4; } }
    const c = l > 1.2 ? min(v.run, l * 3) / l : 0; if (c) step(v, dt, dx * c, dz * c); else { step(v, dt, m.dirX + dx * 5, m.dirZ + dz * 5, false); v.yaw = turnToward(v.yaw, m.yaw, 7 * dt); }
    if (far && v.t > 4) { v.role = null; m.role = null; m.mate = null; v.mate = null; v.plan = 0; }                          // lost each other
  }

  // ---- arrivals
  const viewYaw = () => hero ? hero.cameraYaw ?? hero.yaw ?? 0 : 0;
  function inView(x, z) { if (!hero) return false; const dx = x - hx(), dz = z - hz(), d = hypot(dx, dz); if (d < 7) return true; if (d > 60) return false; const y = viewYaw(); if ((dx * sin(y) + dz * cos(y)) / d < .5) return false; return castSegment(world, hx(), hero.position.y + 2, hz(), x, world.heightAt(x, z) + 1.4, z, 0, .7) === 1; }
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
        if (seen) { v = make(variant, d.x - d.nx * (1.1 - off * .4), d.z - d.nz * (1.1 - off * .4), d.yaw); v.home = d; v.door = d; v.state = 'emerge'; v.t = 0; v.model.root.visible = false; }
        else { const o = 1.1 + random() * 1.9, l = off ? .95 : range(-.3, .3); let x = d.x + d.nx * o + d.nz * l, z = d.z + d.nz * o - d.nx * l; if (!escape.isOpen(x, z)) { x = d.ox; z = d.oz; } v = make(variant, x, z, d.yaw + range(-.8, .8)); v.home = d; }
        out.push(v); return v; };
      const a = place(withElder ? pickVariant(ELDERS) : pickVariant(random() < .22 ? ELDERS : ADULTS), 0);
      if (two) { const b = place(pickVariant(ADULTS), 1); a.mate = b; b.mate = a; if (kind === 'talk') { a.role = b.role = 'talk'; b.s.side = 1; a.s.side = 0; } else { b.role = kind; b.side = random() < .5 ? 1 : -1; } }
    }
    return out;
  }

  function update(dt, c) {
    ctx = c || ctx; hero = ctx.hero || null; clock += dt; screamT -= dt; planned = false;
    if (hero) { heroSpeed = hero.velocity ? hypot(hero.velocity.x, hero.velocity.z) : 0; still = heroSpeed < .6 ? still + dt : 0; }
    if (!dt) return;
    if (ctx.frozen) { for (const v of list) { v.s.elapsed += dt; v.s.speed = 0; v.s.lookYaw = 0; v.model.animate(v.s, dt); } return; }
    gather(dt); for (const d of doorState) { d.users = 0; } for (const v of list) if (v.door) doorState[v.door.i].users++;
    turnOf++; const n = list.length; for (let i = 0; i < n; i++) { const v = list[(i + turnOf) % n]; if (!v.removed) updateOne(v, dt); }       // take turns at planning: one way per frame
    for (let i = list.length - 1; i >= 0; i--) if (list[i].removed) list.splice(i, 1);
    for (const v of list) { v.model.root.rotation.y = v.yaw; v.model.animate(v.s, dt); }
    for (let i = 0; i < doorState.length; i++) { const d = doorState[i]; if (d.want > 0) { d.want -= dt; d.v = min(1, d.v + dt * 3.6); } else if (d.v > 0) d.v = max(0, d.v - dt * 1.8); if (d.v !== d.sent) { d.sent = d.v; city?.openDoor?.(i, d.v); } }
  }
  function clear() { for (const v of list) if (!v.removed) remove(v); list.length = 0; fights.length = 0; doorState.forEach((d, i) => { if (d.v || d.sent) city?.openDoor?.(i, 0); d.v = d.sent = d.want = 0; d.users = 0; }); }

  return { list, spawn, update, clear };
}
