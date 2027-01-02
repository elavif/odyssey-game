// What Odysseus can do besides killing: leave wine for the guards, put out a lamp, drag a body
// into the dark, and take the handle of the winch from the captain's belt. Only before the alarm.
// createTricks({scene, world, camera, events, input, hero, trojans, nav}) ->
//   reset({handle}) | update(dt, on, quarry) | prompt: {key, text}|null (what E or T does here) | handle: 'belt'|'ground'|'mine'|'winch' | giveTo(captain) | give(state)
// Emits: lamp:out {x,y,z} | lamp:lit {x,y,z} | wine:left {x,y,z} | wine:drunk {soldier, friend|null} | body:drag {on} | troy:handle {}
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { wrapAngle } from '../core/physics.js';
import { LAMPS, heightAt, lightAt } from './layout.js';
import { lineClear } from './soldier-util.js';

const WINE_SEEN = 11, PAIR = 8,                          // two men who stand together share a jar
   JARS = [[-12.9, 12.6], [8.3, -73.4], [-12.8, -87.2]];   // where a full jar can be found
const { hypot, sin, cos, atan2, abs, min, max, PI } = Math;

const tint = (g, c) => { if (g.index) g = g.toNonIndexed(); const n = g.attributes.position.count, a = new Float32Array(n * 3), k = new THREE.Color(c); for (let i = 0; i < n; i++) a.set([k.r, k.g, k.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.deleteAttribute('uv'); return g; };
function postGeometry(big) {
  const p = []; if (big) {
    for (let i = 0; i < 3; i++) { const a = i * 2.094; p.push(tint(new THREE.CylinderGeometry(0.035, 0.05, 1.12, 5).rotateX(-0.22).rotateY(a).translate(sin(a) * 0.34, 0.52, cos(a) * 0.34), 0x5a3c20)); }
    p.push(tint(new THREE.CylinderGeometry(0.46, 0.2, 0.3, 10).translate(0, 1, 0), 0x6e4a26), tint(new THREE.CylinderGeometry(0.5, 0.47, 0.07, 10).translate(0, 1.17, 0), 0x9a6a34));
  } else p.push(tint(new THREE.CylinderGeometry(0.2, 0.26, 0.1, 8).translate(0, 0.05, 0), 0x7a7268), tint(new THREE.CylinderGeometry(0.045, 0.06, 1.6, 6).translate(0, 0.85, 0), 0x5a3c20), tint(new THREE.CylinderGeometry(0.2, 0.09, 0.16, 8).translate(0, 1.7, 0), 0xa8702e));
  return mergeGeometries(p);
}
const jarGeometry = () => mergeGeometries([tint(new THREE.LatheGeometry([[0, 0], [0.09, 0], [0.19, 0.17], [0.2, 0.28], [0.1, 0.42], [0.07, 0.5], [0.11, 0.55]].map(v => new THREE.Vector2(...v)), 10), 0xb4562e), tint(new THREE.TorusGeometry(0.19, 0.022, 4, 10).rotateX(PI / 2).translate(0, 0.27, 0), 0x2a1610)]);
const handleGeometry = () => mergeGeometries([tint(new THREE.CylinderGeometry(0.028, 0.028, 0.42, 7), 0xe0a040), tint(new THREE.CylinderGeometry(0.03, 0.03, 0.26, 7).rotateZ(PI / 2).translate(0.13, 0.21, 0), 0xe0a040), tint(new THREE.CylinderGeometry(0.045, 0.045, 0.16, 7).translate(0.26, 0.28, 0), 0x6a4020), tint(new THREE.TorusGeometry(0.06, 0.02, 5, 10).translate(0, -0.25, 0), 0xe0a040)]);

export function createTricks({ scene, world, camera, events, input, hero, trojans, nav }) {
  const root = new THREE.Group(); root.name = 'tricks'; scene.add(root);
  const solid = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.7 }), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3();
  const small = LAMPS.filter(l => !l.big), big = LAMPS.filter(l => l.big);
  for (const [list, b] of [[small, false], [big, true]]) { const m = new THREE.InstancedMesh(postGeometry(b), solid, list.length); list.forEach((l, i) => m.setMatrixAt(i, M.makeTranslation(l.x, heightAt(l.x, l.z), l.z))); m.frustumCulled = false; m.castShadow = true; root.add(m); }
  const flame = new THREE.InstancedMesh(new THREE.ConeGeometry(0.13, 0.42, 6).translate(0, 0.2, 0), new THREE.MeshBasicMaterial({ color: 0xffb040, toneMapped: false }), LAMPS.length);
  const c = document.createElement('canvas'); c.width = c.height = 64; { const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(255,170,80,.85)'); r.addColorStop(0.3, 'rgba(255,120,40,.3)'); r.addColorStop(1, 'rgba(255,90,20,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); }
  const glow = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false }), LAMPS.length);
  flame.frustumCulled = glow.frustumCulled = false; glow.renderOrder = 5; root.add(flame, glow);
  const jarGeo = jarGeometry(), jars = [], handle = new THREE.Mesh(handleGeometry(), solid); handle.visible = false; root.add(handle);

  let on = false, clock = 0, thinkT = 0, leftWine = 0, body = null, handleAt = 'belt', captain = null, offer = null; const drinkers = [];

  const api = {
    get prompt() { return offer ? { key: offer.key || 'E', text: offer.text } : null; }, get handle() { return handleAt; }, get dragging() { return body; }, jars, lamps: LAMPS,
    giveTo(g) { captain = g; g.holds = true; handleAt = 'belt'; }, give(state) { handleAt = state; if (captain) captain.holds = false; },
    reset() {
      for (const l of LAMPS) Object.assign(l, { lit: true, outT: 0, outs: 0, by: null }); for (const j of jars) root.remove(j.mesh); jars.length = 0; drinkers.length = 0; drop(); captain = null; offer = null; handleAt = 'belt';
      for (const [x, z] of JARS) addJar(x, z, true);
    },
    update, douse,
  };
  const ground = (x, z, v) => v.set(x, heightAt(x, z), z), dist = (a, b) => hypot(a.x - b.x, a.z - b.z);
  function addJar(x, z, full = false) { const mesh = new THREE.Mesh(jarGeo, solid); mesh.castShadow = true; ground(x, z, mesh.position); root.add(mesh); const j = { x, z, mesh, full, by: null }; jars.push(j); return j; } // full: nobody's yet; Odysseus may take it
  function takeJar(j) { root.remove(j.mesh); const i = jars.indexOf(j); if (i >= 0) jars.splice(i, 1); }

  // ---- lamps
  const lampHead = l => heightAt(l.x, l.z) + (l.big ? 1.3 : 1.85);
  function douse(l) { if (!l.lit) return; l.lit = false; l.outT = 0; l.outs++; events.emit('lamp:out', { x: l.x, y: lampHead(l), z: l.z }); }
  events.on('arrow:stuck', ({ point: p }) => { if (on && p) for (const l of LAMPS) if (l.lit && hypot(p.x - l.x, p.z - l.z) < 0.9 && p.y > heightAt(l.x, l.z) + 0.7) douse(l); });
  function lampsThink(dt) {
    for (const l of LAMPS) {
      if (l.lit) continue; l.outT += dt; if (l.by && (!l.by.alive || !l.by.busy)) l.by = null; if (l.by || l.outT < 2.5) continue;
      let best = null, bd = 17; for (const g of trojans) if (g.watching && !g.asleep && !g.busy && g.mind === 'calm') { const d = dist(g.position, l); if (d < bd && lineClear(world, g.position.x, g.position.y + 1.6, g.position.z, l.x, lampHead(l) + 0.4, l.z)) { bd = d; best = g; } }
      if (!best) continue;
      if (l.outs > 2) { best.suspect(l.x, l.z, 0.6, { long: 2 }); l.outT = -12; l.outs = 2; continue; } // no wind is that stubborn
      if (best.errand({ x: l.x, z: l.z, r: 1.25, time: 2.2, done: () => { l.lit = true; l.by = null; events.emit('lamp:lit', { x: l.x, y: lampHead(l), z: l.z }); } })) l.by = best;
    }
  }
  // ---- wine: whoever has seen a jar looks at the jar, and sees less of everything else (soldier-watch.js)
  const wouldSee = (g, x, z) => dist(g.position, { x, z }) < WINE_SEEN && abs(wrapAngle(atan2(x - g.position.x, z - g.position.z) - g.yaw)) < 1.1 && lineClear(world, g.position.x, g.position.y + 1.6, g.position.z, x, heightAt(x, z) + 0.4, z);
  function wineThink(dt) {
    for (const j of jars) {
      if (j.full) continue; if (j.by && (!j.by.alive || !j.by.busy)) j.by = null; if (j.by) continue;
      let best = null, bd = WINE_SEEN; for (const g of trojans) if (g.watching && !g.asleep && !g.busy && !g.holds && g.mind !== 'alert' && !drinkers.some(o => o.g === g)) {
        const d = dist(g.position, j); if (d < bd && wouldSee(g, j.x, j.z)) { bd = d; best = g; } }
      if (!best) continue; const mate = trojans.find(g => g !== best && g.watching && !g.asleep && !g.busy && !g.holds && g.post && g.mind === 'calm' && dist(g.position, best.position) < PAIR && !drinkers.some(o => o.g === g)) || null;
      const go = (g, r, time, friend) => g.errand({ x: j.x, z: j.z, r, time, wine: true, done: g => { takeJar(j); g.tipsy = true; drinkers.push({ g, t: 5 }); if (friend !== undefined) events.emit('wine:drunk', { soldier: g, friend }); } });
      if (go(best, 0.9, 3.5, mate)) { j.by = best; if (mate) go(mate, 1.5, 4.5); }
    }
    for (let i = drinkers.length - 1; i >= 0; i--) { const o = drinkers[i]; if (!o.g.alive || o.g.mind === 'alert') drinkers.splice(i, 1); else if ((o.t -= dt) <= 0 && !o.g.action) { o.g.doze(); drinkers.splice(i, 1); } }
  }
  // ---- bodies
  function drop() { if (!body) return; body = null; hero.dragging = false; events.emit('body:drag', { on: false }); }
  function drag(dt) {
    if (hero.action && hero.action !== 'pickup' || !hero.alive || body.removed) return drop();
    const p = hero.position, q = body.position, dx = q.x - p.x, dz = q.z - p.z, d = hypot(dx, dz) || 1; if (d > 1.15) { const x = p.x + dx / d * 1.15, z = p.z + dz / d * 1.15; if (world.isWalkable(x, z)) { q.x = x; q.z = z; q.y = heightAt(x, z); } }
    hero.noise = max(hero.noise, hypot(hero.velocity.x, hero.velocity.z) > 0.3 ? 2.5 : 0);
  }

  // ---- what E does here
  function findOffer() {
    const p = hero.position, rob = trojans.find(g => g.canRob(hero)); if (rob) return { text: 'Take the handle from his belt', go: () => { rob.holds = false; gain(); } };
    if (handleAt === 'ground' && dist(p, handle.position) < 1.9) return { text: 'Take the handle', go: gain };
    if (body) return { text: 'Let go of the body', go: () => { const l = lightAt(body.position.x, body.position.z); drop(); events.emit('ui:toast', { text: l < 0.2 ? 'It is dark here. Nobody will find him unless he walks into him.' : 'There is light here. They will see him.' }); } };
    const j = jars.find(j => j.full && dist(p, j) < 1.7); if (j && hero.wine < hero.maxWine) return { text: 'Take the jar of wine', go: () => { takeJar(j); hero.wine++; hero.gesture(); } };
    let b = null, bd = 1.7; for (const g of trojans) if (!g.alive && !g.removed && g.t >= 1) { const d = dist(p, g.position); if (d < bd) { bd = d; b = g; } } if (b) return { text: 'Drag the body away', go: () => { body = b; hero.dragging = true; hero.setSneak(true); events.emit('body:drag', { on: true }); } };
    const l = LAMPS.find(l => l.lit && dist(p, l) < (l.big ? 1.9 : 1.6)); if (l) return { text: l.big ? 'Put out the fire' : 'Put out the lamp', go: () => { hero.gesture(); douse(l); } };
    if (leftWine < 2 && hero.wine > 0 && hero.sneaking && trojans.some(g => g.watching && g.post && !g.asleep && !g.busy && g.mind === 'calm' && wouldSee(g, p.x + sin(hero.yaw) * 0.7, p.z + cos(hero.yaw) * 0.7))) return { key: 'T', text: 'Leave wine for the guard', go: null };
    return null;
  }
  function gain() { handleAt = 'mine'; hero.gesture(); events.emit('troy:handle', {}); }

  function update(dt, active, quarry) {
    clock += dt; if (on && !active) { drop(); for (const l of LAMPS) l.lit = true; } on = active; offer = null;
    if (captain && handleAt === 'belt' && !captain.alive) { handleAt = 'ground'; captain.holds = false; ground(captain.position.x + 0.5, captain.position.z + 0.3, handle.position); handle.position.y += 0.05; }
    if (on && hero.alive) {
      if (body) drag(dt);
      if (input.pressed('jar') && !hero.action && !body) {
        if (hero.wine <= 0) events.emit('ui:toast', { text: 'You have no wine left.' });
        else { const x = hero.position.x + sin(hero.yaw) * 0.7, z = hero.position.z + cos(hero.yaw) * 0.7, ok = world.isWalkable(x, z); hero.wine--; leftWine++; hero.gesture(); const j = addJar(ok ? x : hero.position.x, ok ? z : hero.position.z); events.emit('wine:left', { x: j.x, y: j.mesh.position.y, z: j.z }); }
      }
      if (!quarry) { offer = findOffer(); if (offer?.go && input.pressed('interact') && !hero.action) { const o = offer; offer = null; o.go(); } }
      if ((thinkT += dt) > 0.25) { lampsThink(thinkT); wineThink(thinkT); thinkT = 0; }
    }
    // pictures
    camera.getWorldQuaternion(Q); LAMPS.forEach((l, i) => {
      const y = lampHead(l), w = l.lit ? (1 + sin(clock * 9 + i * 2) * 0.1 + sin(clock * 15.3 + i) * 0.07) * (l.big ? 1.9 : 1) : 0.0001; M.makeScale(w * (l.big ? 1.15 : 1), w * (1 + sin(clock * 12 + i * 3) * 0.12), w * (l.big ? 1.15 : 1)); M.setPosition(l.x, y - 0.06, l.z); flame.setMatrixAt(i, M);
      glow.setMatrixAt(i, M.compose(P.set(l.x, y + 0.2, l.z), Q, S.setScalar(w * 2.1)));
    }); flame.instanceMatrix.needsUpdate = glow.instanceMatrix.needsUpdate = true;
    handle.visible = handleAt === 'belt' ? !!captain : handleAt === 'ground';
    if (handleAt === 'belt' && captain) { const a = captain.yaw, p = captain.position; handle.position.set(p.x - sin(a) * 0.24 + cos(a) * 0.16, p.y + (captain.asleep ? 0.5 : 0.98), p.z - cos(a) * 0.24 - sin(a) * 0.16); handle.rotation.set(0, a, PI); }
  }
  api.reset(); return api;
}
