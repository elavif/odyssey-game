// The Greek army outside the gate: about 400 men, steered as a crowd. One who meets a Trojan or a townsman stops and fights;
// while he does, he stands in `fighters` as a simple soldier whom the Trojans can strike and kill.
// The real soldiers' figures are baked (army-bake.js) and drawn with a few instanced draws; here they are steered as a crowd.
import * as THREE from 'three';
import { clamp, damp, wrapAngle } from '../core/physics.js';
import { bakeArmy, CLIP, FALL, RUN, STRIKE } from './army-bake.js';
import { createTroyNav } from './nav.js';

const N = 420, SPEED = RUN.speed, FLOW = 12, NEAR = 17, KEEP = 1.5; // men; m/s; men per second through the gate; metres of the detailed figures; distance to the hero
const OFF = 0, WAIT = 1, CHEER = 2, RUNS = 3, FIGHT = 4, DEAD = 5;
const SPOT = 9, PER_FOE = 2, MAX_FIGHTS = 26, PER_VICTIM = 1, MAX_HUNTS = 20, BLOW = 1.1, LIE = 16; // metres at which he sees a foe; men on one foe; seconds
/** where the river runs to. w: share of the men */
const GOALS = [[-27, -81, 5], [27, -81, 5], [-33, -62, 2.5], [33, -62, 2.5], [-30, -40, 3], [30, -40, 3], [-33.5, 12, .8], [28, 14, .7]];
/** out-of-the-way places where later groups come from */
const STARTS = [[0, 92], [0, 92], [-33, -60], [33, -60], [-33.5, 40], [28.5, 36], [-33, -20], [33, -22], [-25, -81], [25, -81]];
const { sin, cos, min, max, abs, hypot, floor, random, PI } = Math;

/** avoid: list (or function giving one) of real people {position, alive} to run round; camera: nobody is drawn right in front of its lens */
/** foes, victims: functions giving the living Trojans and townspeople */
export function createArmy({ scene, world, events = null, foes = () => [], victims = () => [], avoid = null, camera = null }) {
  const nav = createTroyNav(world), looks = bakeArmy(), group = new THREE.Group(); group.name = 'army'; group.visible = false; scene.add(group);
  for (const l of looks) for (const d of l.lods) group.add(d.mesh);
  const X = new Float32Array(N), Z = new Float32Array(N), Y = new Float32Array(N), VX = new Float32Array(N), VZ = new Float32Array(N), yaw = new Float32Array(N), ph = new Float32Array(N), rate = new Float32Array(N), t0 = new Float32Array(N), cheer = new Float32Array(N), wish = new Float32Array(N), size = new Float32Array(N), tone = new Float32Array(N), lane = new Float32Array(N), DX = new Float32Array(N), DZ = new Float32Array(N), still = new Float32Array(N);
  const st = new Uint8Array(N), look = new Uint8Array(N), goal = new Uint8Array(N), order = Array.from({ length: N }, (_, i) => i), dir = { x: 0, z: 0 };
  // neighbours: cells of 1.5 m, linked lists
  const CX = 80, CZ = 180, head = new Int16Array(CX * CZ), link = new Int16Array(N), cell = i => clamp(floor((X[i] + 60) / 1.5), 0, CX - 1) + CX * clamp(floor((Z[i] + 120) / 1.5), 0, CZ - 1);
  let amount = 1, phase = 'off', T = 0, frame = 0, groupT = 0, fx = 0, fz = 0, glow = .3, drawn = 0;

  const total = looks.reduce((a, l) => a + l.share, 0);
  for (let i = 0; i < N; i++) {
    let r = ((i * 0.618034) % 1) * total, k = 0; while (k < looks.length - 1 && (r -= looks[k].share) > 0) k++; look[i] = k;
    size[i] = .95 + random() * .1; tone[i] = .82 + random() * .3; ph[i] = random(); rate[i] = .92 + random() * .18; wish[i] = random();
  }
  function pickGoal(i, far) {
    let best = 0, bs = -1;
    for (let g = 0; g < GOALS.length; g++) { const [x, z, w] = GOALS[g], s = w * random() * (far && hypot(x - X[i], z - Z[i]) < 22 ? .01 : 1) * (hypot(x - fx, z - fz) < 15 ? .3 : 1); if (s > bs) { bs = s; best = g; } }
    goal[i] = best;
  }
  /** ranks in the dark: wide at the back, so that it fills the whole opening */
  function place() {
    let i = 0;
    for (let row = 0; i < N; row++) {
      const half = 12 + row * 2.4, z = 78 + row * 1.95, n = floor(half * 2 / 1.45);
      for (let k = 0; k < n && i < N; k++, i++) { const x = -half + (k + .5 + (row % 2) * .5) * 1.45; X[i] = clamp(x + (random() - .5) * .4, -45, 45); Z[i] = z + (random() - .5) * .5; Y[i] = world.heightAt(X[i], Z[i]); yaw[i] = PI + clamp(X[i] * .012, -.4, .4) + (random() - .5) * .3; st[i] = WAIT; VX[i] = VZ[i] = 0; cheer[i] = 0; still[i] = 0; lane[i] = (random() - .5) * 5.4; }
    }
  }
  const free = (x, z) => z > 72.4 ? true : z > 65.6 && z < 72.5 && abs(x) > 3.6 ? false : nav.isOpen(x, z);

  function charge() {
    if (phase === 'charge' && T < 6) return;
    if (phase !== 'gather') place();
    phase = 'charge'; T = 0; group.visible = true; groupT = 4;
    order.sort((a, b) => hypot(X[a], Z[a] - 72) - hypot(X[b], Z[b] - 72));
    order.forEach((i, k) => { const way = hypot(X[i] - lane[i] * .5, Z[i] - 72); t0[i] = max(1 + random() * .5, 2.6 + k / FLOW - way / SPEED); st[i] = CHEER; still[i] = random() * .5; pickGoal(i, false); });
  }
  function laterGroup() {
    for (let tries = 0; tries < 8; tries++) {
      const [x, z] = STARTS[floor(random() * STARTS.length)], d = hypot(x - fx, z - fz); if (d < 16 || (d > 58 && tries < 7) || (z < 72 && !hidden(x, z))) continue;
      let n = 4 + floor(random() * 5 * (.4 + amount)), first = -1;
      for (let i = 0; i < N && n > 0; i++) if (st[i] === OFF) {
        const a = random() * 6.28, r = .6 + random() * 1.6, px = x + cos(a) * r, pz = z + sin(a) * r; if (!free(px, pz)) continue;
        X[i] = px; Z[i] = pz; Y[i] = world.heightAt(px, pz); VX[i] = VZ[i] = DX[i] = DZ[i] = 0; cheer[i] = 0; still[i] = 0; t0[i] = -1; st[i] = RUNS; lane[i] = (random() - .5) * 5;
        if (first < 0) { first = i; pickGoal(i, true); } goal[i] = goal[first]; const g = GOALS[goal[i]]; yaw[i] = Math.atan2(g[0] - px, g[1] - pz); n--;
      }
      return;
    }
  }

  /** do houses stand between this point and the hero (and the camera, which may look round the corner)? */
  const line = (ax, az, bx, bz) => { const n = Math.ceil(hypot(bx - ax, bz - az) / 1.2); for (let k = 1; k < n; k++) if (!world.isWalkable(ax + (bx - ax) * k / n, az + (bz - az) * k / n)) return false; return true; };
  const hidden = (x, z) => { if (line(x, z, fx, fz)) return false; const l = hypot(x - fx, z - fz) || 1, ex = (z - fz) / l * 4, ez = -(x - fx) / l * 4; return !(world.isWalkable(fx + ex, fz + ez) && line(x, z, fx + ex, fz + ez)) && !(world.isWalkable(fx - ex, fz - ez) && line(x, z, fx - ex, fz - ez)); };
  // ---- fighting
  const foe = Array(N).fill(null), man = Array(N).fill(null), blow = new Float32Array(N).fill(-1), rest = new Float32Array(N), bored = new Float32Array(N), fell = new Float32Array(N), onFoe = new Map(), fighters = [];
  let fights = 0, hunts = 0;
  const reach = i => foe[i].villager ? 1.3 : looks[look[i]].role === 'spearman' ? 2.3 : 1.8;
  const open = o => o.alive && !o.removed && !(o.villager && (o.state === 'inside' || o.state === 'enter' || !o.model.visible));
  function soldier(i) { // what the Trojans see of him
    const center = new THREE.Vector3(), head = new THREE.Vector3();
    return man[i] = { id: 'army' + i, army: true, human: true, faction: 'greek', role: looks[look[i]].role, position: new THREE.Vector3(), radius: .4, height: 1.8, alive: false, removed: false, hp: 0, yaw: 0, action: null, t: 0, target: null, hitSpheres: [{ part: 'torso', center, r: .36 }, { part: 'head', center: head, r: .17 }],
      takeHit(hit) {
        const m = man[i], res = { dealt: 0, killed: false, staggered: false, crit: false, blocked: false }; if (!m.alive) return res;
        res.blocked = random() < .35; res.dealt = (hit.damage || 0) * (res.blocked ? .2 : 1); m.hp -= res.dealt;
        events?.emit('clash', { x: X[i], y: Y[i] + 1.2, z: Z[i], kind: res.blocked ? 'shield' : 'flesh' });
        if (m.hp <= 0) { res.killed = true; m.alive = false; events?.emit('army:died', {}); st[i] = DEAD; fell[i] = T; foe[i] = null; VX[i] = VZ[i] = 0; } return res;
      } };
  }
  function seek(i) {
    const x = X[i], z = Z[i]; let best = null, bd = SPOT;
    if (fights < MAX_FIGHTS) for (const o of foes()) { if (!open(o)) continue; const d = hypot(o.position.x - x, o.position.z - z) + (onFoe.get(o) || 0) * 1.5; if (d < bd && (onFoe.get(o) || 0) < PER_FOE && nav.clear(x, z, o.position.x, o.position.z)) { bd = d; best = o; } }
    if (!best && hunts < MAX_HUNTS && wish[i] > .25) { bd = 11; for (const o of victims()) { if (!open(o) || (onFoe.get(o) || 0) >= PER_VICTIM) continue; const d = hypot(o.position.x - x, o.position.z - z) + (hypot(o.position.x - fx, o.position.z - fz) > 28 ? 6 : 0); if (d < bd && nav.clear(x, z, o.position.x, o.position.z)) { bd = d; best = o; } } }
    if (!best) return false;
    foe[i] = best; onFoe.set(best, (onFoe.get(best) || 0) + 1); if (best.villager) hunts++; else fights++;
    if (st[i] !== FIGHT) { const m = man[i] || soldier(i); if (!m.alive) m.hp = 55 + random() * 30; m.alive = true; m.removed = false; rest[i] = random() * .4; blow[i] = -1; }
    st[i] = FIGHT; bored[i] = 0; return true;
  }
  function leave(i) { foe[i] = null; blow[i] = -1; if (man[i]) man[i].alive = false; st[i] = RUNS; DX[i] = DZ[i] = 0; }
  function fight(i, dt) { // returns how fast he wants to close in; DX, DZ point at the foe
    const o = foe[i], m = man[i], dx = o.position.x - X[i], dz = o.position.z - Z[i], d = hypot(dx, dz) || .01, R = reach(i); DX[i] = dx / d; DZ[i] = dz / d;
    bored[i] += dt; if (bored[i] > 7 || d > 13) { leave(i); return 0; }
    yaw[i] += wrapAngle(Math.atan2(dx, dz) - yaw[i]) * (1 - Math.exp(-dt * 10));
    m.action = null; rest[i] -= dt;
    if (blow[i] < 0 && rest[i] <= 0 && d < R + .25) blow[i] = 0;
    if (blow[i] >= 0) {
      const b = blow[i], n = blow[i] = b + dt / BLOW; m.action = m.role === 'spearman' ? 'thrust' : 'slash'; m.t = min(n, 1);
      if (b < .5 && n >= .5) {
        if (d < R + .7 && open(o)) { bored[i] = 0; o.takeHit({ damage: o.villager ? 26 : 11, poise: 5, part: 'torso', point: new THREE.Vector3(o.position.x - DX[i] * .3, o.position.y + 1.15, o.position.z - DZ[i] * .3), dir: new THREE.Vector3(DX[i], 0, DZ[i]), weapon: 'ai', attack: m.action, by: m }); }
        else events?.emit('clash', { x: X[i] + DX[i], y: Y[i] + 1.3, z: Z[i] + DZ[i], kind: 'miss' });
      }
      if (n >= 1) { blow[i] = -1; rest[i] = o.villager ? .1 : .5 + random() * 1.1; }
    }
    return d > R ? min(SPEED * rate[i], 1.5 + (d - R) * 4) * (blow[i] >= 0 ? .4 : 1) : 0;
  }

  function steer(i, dt, others) {
    const x = X[i], z = Z[i]; let g = GOALS[goal[i]], close = -1;
    if (st[i] === FIGHT && !open(foe[i]) && !seek(i)) leave(i);
    if (st[i] === FIGHT) { close = fight(i, dt); if (st[i] !== FIGHT) close = -1; }
    else if (z <= 64 && (i + frame) % 10 === 4 && seek(i)) close = 0;
    if (close >= 0) { /* DX, DZ are set */ }
    else if (z > 73.5) { const gx = lane[i] * .55, l = hypot(gx - x, 71 - z); DX[i] = (gx - x) / l; DZ[i] = (71 - z) / l; if (z < 77 && abs(x) > 4) { DX[i] = x > 0 ? -1 : 1; DZ[i] = z < 74.5 ? .2 : -.3; } }
    else if (z > 64) { DX[i] = clamp((lane[i] * .55 - x) * .4, -.5, .5); DZ[i] = -1; }
    else if ((i + frame) % 16 === 0 || (!DX[i] && !DZ[i])) { 
      // down the gate street and the main street in their full width; elsewhere the shortest way
      const wide = (z > 21 && g[1] < 0 || z < -18 && z > -56 && g[1] < -45) && abs(x) < 6 ? lane[i] * 1.55 : null;
      if (wide !== null && nav.clear(x, z, clamp(x + (wide - x) * .5, -5, 5), z - 4)) { const ax = clamp((wide - x) * .5, -2, 2), l = hypot(ax, 4); DX[i] = ax / l; DZ[i] = -4 / l; }
      else { nav.direction(x, z, g[0], g[1], dir); DX[i] = dir.x; DZ[i] = dir.z; }
    }
    if (close < 0 && z <= 64 && (i + frame) % 16 === 8) { // arrived, or far away: gone as soon as the hero cannot see it
      const d = hypot(x - fx, z - fz), there = hypot(x - g[0], z - g[1]) < 4.5;
      if (d > 14 && (there || d > (t0[i] < 0 ? 62 : 36)) && hidden(x, z)) { st[i] = OFF; return; }
      if (there) { pickGoal(i, true); DX[i] = DZ[i] = 0; }
    }
    const v = close >= 0 ? close : SPEED * rate[i]; let wx = DX[i] * v, wz = DZ[i] * v;
    const c = cell(i), cx = c % CX, cz = (c - cx) / CX; // room for the neighbours
    for (let b = max(0, cz - 1); b <= min(CZ - 1, cz + 1); b++) for (let a = max(0, cx - 1); a <= min(CX - 1, cx + 1); a++) for (let j = head[b * CX + a]; j >= 0; j = link[j]) {
      if (j === i) continue; const ex = x - X[j], ez = z - Z[j], q = ex * ex + ez * ez; if (q > 1.7 || q < 1e-5) continue; const d = Math.sqrt(q), f = (1.3 - d) * 4.5 / d; wx += ex * f; wz += ez * f;
    }
    // part around the hero in good time
    const hx = x - fx, hz = z - fz, hd = hypot(hx, hz);
    if (hd < 7) { const l = hypot(wx, wz) || 1, ahead = -(hx * wx + hz * wz) / l, side = (hx * wz - hz * wx) / l; if (ahead > 0 && abs(side) < 2.4) { const s = (side >= 0 ? 1 : -1) * (2.4 - abs(side)) * 2.6 * (1 - hd / 9); wx += wz / l * s; wz -= wx / l * s; } }
    if (others) for (const o of others) { if (o === foe[i]) continue; const p = o.position, ex = x - p.x, ez = z - p.z, q = ex * ex + ez * ez; if (q < 2.6 && q > 1e-4 && o.alive !== false) { const d = Math.sqrt(q), f = (1.6 - d) * 7 / d; wx += ex * f; wz += ez * f; } }
    const wl = hypot(wx, wz), cap = close >= 0 ? max(v * 1.25, 1.6) : v * 1.25; if (wl > cap) { wx *= cap / wl; wz *= cap / wl; }
    const k = 1 - Math.exp(-dt * 7); VX[i] += (wx - VX[i]) * k; VZ[i] += (wz - VZ[i]) * k;
    let nx = x + VX[i] * dt, nz = z + VZ[i] * dt;
    if (!free(nx, nz) && free(x, z)) { if (free(nx, z)) { nz = z; VZ[i] *= .5; } else if (free(x, nz)) { nx = x; VX[i] *= .5; } else { nx = x; nz = z; DX[i] = DZ[i] = 0; } }
    const ax = nx - fx, az = nz - fz, ad = hypot(ax, az);
    if (ad < KEEP) { // the smallest turn round the hero that ends on open ground
      const a0 = Math.atan2(ax, az); for (let s = 0; s < 13; s++) { const a = a0 + (s % 2 ? 1 : -1) * ((s + 1) >> 1) * .5, qx = fx + sin(a) * KEEP, qz = fz + cos(a) * KEEP; if (free(qx, qz)) { nx = qx; nz = qz; break; } }
    }
    const moved = hypot(nx - x, nz - z) / max(dt, 1e-4); X[i] = nx; Z[i] = nz; Y[i] = world.heightAt(nx, nz);
    ph[i] = (ph[i] + min(moved, 7) * dt / (RUN.stride * size[i])) % 1;
    if (close < 0 && moved > .6) yaw[i] += wrapAngle(Math.atan2(VX[i], VZ[i]) - yaw[i]) * (1 - Math.exp(-dt * 9));
    if (close >= 0) { const m = man[i]; m.position.set(nx, Y[i], nz); m.yaw = yaw[i]; m.hitSpheres[0].center.set(nx, Y[i] + 1.1, nz); m.hitSpheres[1].center.set(nx, Y[i] + 1.62, nz); still[i] = moved; cheer[i] = 0; return; }
    cheer[i] = damp(cheer[i], Z[i] > 50 || sin(T * .55 + wish[i] * 40) > .55 ? 1 : 0, 4, dt);
  }

  function draw(elapsed) {
    for (const l of looks) for (const d of l.lods) d.count = 0; drawn = 0;
    for (let i = 0; i < N; i++) {
      const s = st[i]; if (s === OFF || (s === WAIT || s === CHEER) && wish[i] > amount || (camera && hypot(X[i] - camera.position.x, Z[i] - camera.position.z) < 1.6)) continue;
      const near = hypot(X[i] - fx, Z[i] - fz) < NEAR, d = looks[look[i]].lods[near ? 0 : 1], k = d.count++, a = k * 4, A = d.a.array, C = d.b.array; drawn++;
      A[a] = X[i]; A[a + 1] = Y[i]; A[a + 2] = Z[i]; A[a + 3] = yaw[i];
      let f0, f1, m, t = tone[i];
      if (s === WAIT) { f0 = CLIP.idle; f1 = CLIP.idle + 1; m = .5 + .5 * sin(elapsed * (.35 + wish[i] * .3) + i); }
      else if (s === CHEER) { const e = clamp((T - still[i]) / .45, 0, 1); if (e < 1) { f0 = CLIP.idle; f1 = CLIP.cheer; m = e * e * (3 - 2 * e); } else { f0 = CLIP.cheer; f1 = CLIP.cheer + 1; m = .5 - .5 * cos((T - still[i]) * 7); } }
      else if (s === DEAD) { const p = min((T - fell[i]) / 1.5, 1) * (FALL - 1), q = min(floor(p), FALL - 2); f0 = CLIP.die + q; f1 = f0 + 1; m = p - q; A[a + 1] -= max(0, T - fell[i] - LIE) * .5; }
      else if (s === FIGHT && blow[i] >= 0) { const p = min(blow[i], 1) * (STRIKE - 1), q = min(floor(p), STRIKE - 2); f0 = CLIP.strike + q; f1 = f0 + 1; m = p - q; }
      else if (s === FIGHT && still[i] < .9) { f0 = f1 = CLIP.guard; m = 0; }
      else { const p = ph[i] * RUN.frames, q = floor(p); const base = cheer[i] > .5 ? CLIP.rally : CLIP.run; f0 = base + q % RUN.frames; f1 = base + (q + 1) % RUN.frames; m = p - q; if (cheer[i] > .06 && cheer[i] < .94) { f0 = CLIP.run + (floor(p + .5)) % RUN.frames; f1 = f0 - CLIP.run + CLIP.rally; m = cheer[i]; } }
      C[a] = f0 * 64 + f1; C[a + 1] = m; C[a + 2] = size[i]; C[a + 3] = t;
    }
    for (const l of looks) for (const d of l.lods) { const on = d.count > 0; d.mesh.visible = on; d.mesh.geometry.instanceCount = d.count; if (!on) continue; for (const b of [d.a, d.b]) { b.clearUpdateRanges(); b.addUpdateRange(0, d.count * 4); b.needsUpdate = true; } }
  }

  const api = {
    /** the silent ranks outside the gate */
    gather(on = true) { if (on) { place(); phase = 'gather'; T = 0; } else api.clear(); },
    /** lift the spears, roar, and in. Without gather() before, the ranks are placed first. */
    charge,
    /** how many there are, 0..1; also how often later groups come */
    setAmount(k) { amount = clamp(k, 0, 1); },
    clear() { st.fill(OFF); foe.fill(null); fighters.length = 0; for (const m of man) if (m) m.alive = false; phase = 'off'; group.visible = false; },
    /** those who are fighting now, for the Trojans to strike at */
    fighters,
    get active() { return phase !== 'off'; }, get phase() { return phase; }, get count() { return drawn; },
    update(dt, elapsed, focus) {
      if (phase === 'off') return; if (focus) { fx = focus.x; fz = focus.z; }
      frame++; T += dt; glow = damp(glow, phase === 'gather' ? .3 : 1, 3, dt); RUN.glow.value = glow; RUN.dark.value = .28 + .72 * clamp((glow - .3) / .7, 0, 1);
      if (phase === 'gather') { group.visible = fz > 44; if (group.visible) draw(elapsed); return; } // the shut gate hides them from anywhere else
      const h = min(dt, .05); head.fill(-1); onFoe.clear(); fights = hunts = 0; fighters.length = 0;
      for (let i = 0; i < N; i++) if (st[i] === FIGHT) { const o = foe[i]; fighters.push(man[i]); onFoe.set(o, (onFoe.get(o) || 0) + 1); if (o.villager) hunts++; else fights++; }
      for (let i = 0; i < N; i++) if (st[i] === RUNS || st[i] === FIGHT) { const c = cell(i); link[i] = head[c]; head[c] = i; }
      const others = typeof avoid === 'function' ? avoid() : avoid; let waiting = 0;
      for (let i = 0; i < N; i++) {
        if (st[i] === CHEER) { if (wish[i] > amount) { if (T > t0[i]) st[i] = OFF; continue; } waiting++; if (T > t0[i]) { st[i] = RUNS; cheer[i] = 1; } }
        else if (st[i] === RUNS || st[i] === FIGHT) steer(i, h, others);
        else if (st[i] === DEAD && T - fell[i] > LIE + 1.2) { st[i] = OFF; man[i].removed = true; }
      }
      if (!waiting && amount > 0 && (groupT -= dt) <= 0) { groupT = (4 + random() * 5) / (.35 + .65 * amount); laterGroup(); }
      draw(elapsed);
    },
    /** for tests */
    debug: { X, Z, st, looks, group, free, N, get waiting() { return st.reduce((n, s) => n + (s === CHEER), 0); }, get running() { return st.reduce((n, s) => n + (s === RUNS), 0); } },
  };
  return api;
}
