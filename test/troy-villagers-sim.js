// Soak: 300 s of fixed steps, a hero who walks, runs, stands still and turns, a few mock fights, villagers all the time.
// node cannot resolve 'three' here, so this runs in the page: soak(seconds, seed)
import * as T from 'three';
import { createEvents } from '../js/core/events.js'; import { moveOnGround } from '../js/core/physics.js';
import { createTroyWorld, STREETS, inStreets } from '../js/troy/layout.js'; import { createTroyNav } from '../js/troy/nav.js'; import { STREET_FIRES } from '../js/troy/villagers-path.js'; import { createVillagers } from '../js/troy/villagers.js';
export function soak(seconds = 300, seed = 1, hunt = false) {
  const old = Math.random; let q = seed * 7919 + 13; Math.random = () => (q = (q * 16807) % 2147483647) / 2147483647;
  try {
    const scene = new T.Scene(), world = createTroyWorld(), events = createEvents(), nav = createTroyNav(world), doorCalls = new Set(), city = { openDoor(i, v) { if (!(v >= 0 && v <= 1)) throw Error('door ' + v); doorCalls.add(i); } };
    const V = createVillagers({ scene, world, events, nav, city }), hero = { position: new T.Vector3(0, 1, 0), velocity: new T.Vector3(), yaw: 0, alive: true }, goal = { x: 0, z: -20 }, dir = { x: 0, z: 0 };
    const mk = f => ({ alive: true, faction: f, action: null, position: new T.Vector3(), goal: { x: 0, z: 0 } }), trojans = [mk('t'), mk('t'), mk('t')], greeks = [mk('g'), mk('g'), mk('g')], men = [...trojans, ...greeks]; for (const m of men) nav.randomPoint('mainStreet', m.position);
    let screams = 0, lastScream = -9, minGap = 9, t = 0, mode = 0, modeT = 0, nan = 0, burnt = 0, off = 0, spawned = 0, tmax = 0, tsum = 0, ups = 0, planMs = 0, minHero = 9; const rec = new Map(), times = [], states = {}, bad = [], close = {}, f = x => +x.toFixed(2), grow = []; const safe = new Set();
    events.on('villager:scream', () => { screams++; minGap = Math.min(minGap, t - lastScream); lastScream = t; }); events.on('villager:safe', ({ villager: v }) => { const r = rec.get(v.id); safe.add(v.id); if (r.f && !r.g) { r.g = 1; grow.push([r.d, Math.hypot(v.position.x - hero.position.x, v.position.z - hero.position.z)]); } times.push(v.calm ? 0 : t - r.n); });
    const dt = 1 / 60, N = seconds * 60;
    for (let i = 0; i < N; i++) {
      t += dt; if ((modeT -= dt) < 0) { modeT = 3 + Math.random() * 9; mode = hunt ? 1 : Math.floor(Math.random() * 4); const st = STREETS[Math.floor(Math.random() * STREETS.length)]; if (st.z0 > -100 && st.z1 < 66) nav.randomPoint(st, goal); }
      let sp = [0, 1.8, 3.2, 6.2][mode]; if (mode === 1 && V.list.length) { const v = V.list[0]; goal.x = v.position.x; goal.z = v.position.z; sp = hunt ? 6 : 3.2; } // follows somebody
      nav.direction(hero.position.x, hero.position.z, goal.x, goal.z, dir); hero.velocity.set(dir.x * sp, 0, dir.z * sp); if (sp) { moveOnGround(world, hero.position, dir.x * sp, dir.z * sp, .45, dt); if (dir.x || dir.z) hero.yaw = Math.atan2(dir.x, dir.z); }
      for (const m of men) { if (Math.hypot(m.position.x - m.goal.x, m.position.z - m.goal.z) < 1 || !m.goal.x) nav.randomPoint(['mainStreet', 'market', 'crossStreet', 'agora'][Math.floor(Math.random() * 4)], m.goal); nav.direction(m.position.x, m.position.z, m.goal.x, m.goal.z, dir); moveOnGround(world, m.position, dir.x * 3, dir.z * 3, .42, dt); m.action = Math.sin(t * .7 + men.indexOf(m)) > .8 ? 'slash' : null; }
      if (i % 240 === 0 && V.list.length < 11) for (const v of V.spawn(4, { near: hero.position, r: 22 })) { spawned++; rec.set(v.id, { n: 0, d: 0, x: 0, z: 0, s: 0 }); }
      const a = performance.now(); V.update(dt, { hero, trojans, greeks, frozen: false }); const ms = performance.now() - a; tmax = Math.max(tmax, ms); tsum += ms; ups++;
      for (const v of V.list) {
        const p = v.position, r = rec.get(v.id); if (!(p.x + p.y + p.z + v.yaw + v.speed === p.x + p.y + p.z + v.yaw + v.speed)) nan++; for (const f of STREET_FIRES) if (Math.hypot(p.x - f.x, p.z - f.z) < f.r - .4) burnt++; states[v.state] = (states[v.state] || 0) + 1;
        if (v.state !== 'enter' && v.state !== 'inside' && v.state !== 'emerge' && !inStreets(p.x, p.z)) off++; const d = Math.hypot(p.x - hero.position.x, p.z - hero.position.z); if (v.state !== 'inside') minHero = Math.min(minHero, d); if (d < .8) close[v.state] = Math.min(close[v.state] ?? 9, f(d));
        if (!v.calm && !r.n) r.n = t; if (v.state === 'flee' && !r.f && d < 16) { r.f = t; r.d = d; } if (r.f && !r.g && t - r.f > 4) { r.g = 1; grow.push([r.d, d]); }
        if (r.f) { r.len = (r.len || 0) + (r.px === undefined ? 0 : Math.hypot(p.x - r.px, p.z - r.pz)); r.px = p.x; r.pz = p.z; }
        if (r.n && t - r.n > 25 && v.state !== 'inside' && !r.b) { r.b = 1; bad.push([v.id, v.state, v.kind, v.role, +p.x.toFixed(1), +p.z.toFixed(1), +d.toFixed(1), v.cornered, v.tries]); }
      }
    }
    times.sort((a, b) => a - b);
    return { spawned, safe: safe.size, left: V.list.map(v => [v.state, v.calm, rec.get(v.id).n ? f(t - rec.get(v.id).n) : 0]), median: f(times[times.length >> 1] || 0), p95: f(times[Math.floor(times.length * .95)] || 0), slowest: f(times.at(-1) || 0), bad, nan, burnt, off, close, screams, minGap: f(minGap), minHero: f(minHero),
      grew: f(grow.filter(([a, b]) => b > a).length / grow.length), d0: f(grow.reduce((s, g) => s + g[0], 0) / grow.length), d3: f(grow.reduce((s, g) => s + g[1], 0) / grow.length), msAvg: +(tsum / ups).toFixed(3), msMax: f(tmax), doors: doorCalls.size, runLen: f([...rec.values()].filter(r => r.len).reduce((s, r, i, a) => s + r.len / a.length, 0)), states };
  } finally { Math.random = old; }
}
