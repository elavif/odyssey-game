// Stub world and sphere giants for js/combat. window.runTests() asserts numerically, window.scene_(name) stages a picture.
import * as THREE from 'three';
import { createEvents } from '../js/core/events.js';
import { WEAPONS } from '../js/core/config.js';
import * as K from '../js/combat/combat.js';
const { createCombat, ballisticDir, GRAVITY, projectileSpeed, segSphere } = K;
const v = (x, y, z) => new THREE.Vector3(x, y, z);
const renderer = new THREE.WebGLRenderer({ antialias: true }); renderer.setSize(1280, 800); renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.shadowMap.enabled = true; document.body.append(renderer.domElement);
const scene = new THREE.Scene(); scene.background = new THREE.Color(0xd98a5a); scene.fog = new THREE.Fog(0xd98a5a, 60, 220);
const camera = new THREE.PerspectiveCamera(50, 1.6, .1, 400);
const sun = new THREE.DirectionalLight(0xffb066, 3.2); sun.position.set(-40, 25, 10); sun.castShadow = true; Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30 }); sun.shadow.mapSize.set(2048, 2048);
scene.add(sun, new THREE.HemisphereLight(0x8a86d0, 0x8a5a40, 1.4));
const heightAt = (x, z) => { let h = 2 + .25 * Math.sin(x * .12) * Math.cos(z * .1); if (z > 20) h -= (z - 20) * .25; if (x < -60) h += (-60 - x) * 4; return Math.max(h, -6); };
const world = { heightAt, isWalkable: (x, z) => x > -60 && heightAt(x, z) > -.9, colliders: [], sun };
{ const g = new THREE.PlaneGeometry(200, 160, 200, 160).rotateX(-Math.PI / 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, heightAt(p.getX(i), p.getZ(i))); g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0xd9b98a, flatShading: true })); m.receiveShadow = true; scene.add(m);
  const w = new THREE.Mesh(new THREE.PlaneGeometry(200, 160).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x17505a, roughness: .3 })); w.position.z = 60; scene.add(w); }
const events = createEvents(), log = []; for (const n of ['giant:hit', 'giant:died', 'arrow:stuck', 'spear:stuck', 'spear:picked', 'spear:returned', 'boulder:thrown', 'boulder:landed', 'time:hitstop', 'camera:shake']) events.on(n, e => log.push([n, e]));
const count = n => log.filter(l => l[0] === n).length;
const combat = createCombat({ scene, world, camera, events });
const hero = { position: v(0, heightAt(0, 0), 0), yaw: 0, radius: .45, height: 1.85, alive: true, invulnerable: false, hits: [], takeHit(h) { this.hits.push(h); return !this.invulnerable; } };
const heroMesh = new THREE.Mesh(new THREE.CapsuleGeometry(.4, 1, 3, 8).translate(0, .92, 0), new THREE.MeshStandardMaterial({ color: 0x2b5c8f, flatShading: true })); heroMesh.castShadow = true; scene.add(heroMesh);
const giants = []; let ids = 0; const skin = new THREE.MeshStandardMaterial({ color: 0xa9876a, flatShading: true });
function giant(x, z, yaw = 0, h = 7) {
  const L = [['legL', .8, .8, .1, .55], ['legL', .7, 2.1, 0, .65], ['legR', -.8, .8, .1, .55], ['legR', -.7, 2.1, 0, .65], ['torso', 0, 3.4, 0, 1.15], ['torso', 0, 4.8, 0, 1.25], ['head', 0, 6.4, .2, .65], ['armL', 1.7, 4.7, .3, .5], ['armL', 1.9, 3.3, .6, .5], ['armR', -1.7, 4.7, .3, .5], ['armR', -1.9, 3.3, .6, .5]];
  const g = { id: ++ids, kind: 'brute', position: v(x, heightAt(x, z), z), yaw, radius: 1.5, height: h, hp: 1e4, alive: true, removed: false, downed: false, hits: [], pitch: 0, group: new THREE.Group(),
    hitSpheres: L.map(l => ({ part: l[0], center: v(), r: l[4] })),
    pose() { L.forEach((l, i) => { const p = v(l[1], l[2], l[3]).applyAxisAngle(v(1, 0, 0), this.pitch).applyAxisAngle(v(0, 1, 0), this.yaw).add(this.position); this.hitSpheres[i].center.copy(p); this.group.children[i].position.copy(p); }); },
    takeHit(h) { this.hits.push(h); return { dealt: h.damage, killed: false, staggered: false, crit: h.part === 'head' }; } };
  for (const l of L) { const m = new THREE.Mesh(new THREE.IcosahedronGeometry(l[4], 2), skin); m.castShadow = true; g.group.add(m); } scene.add(g.group); g.pose(); giants.push(g); return g;
}
const step = (n, dt = 1 / 60) => { for (let i = 0; i < n; i++) { for (const g of giants) g.pose(); combat.update(dt); } };
function reset() { for (const g of giants) scene.remove(g.group); giants.length = 0; world.colliders.length = 0; combat.clear(); log.length = 0; hero.hits.length = 0; hero.invulnerable = false; hero.alive = true; put(0, 0); }
function put(x, z) { hero.position.set(x, heightAt(x, z), z); }
combat.setActors(hero, giants);

window.runTests = () => {
  const fails = [], info = {}; let n = 0; const ok = (c, m) => { n++; if (!c) fails.push(m); };
  const F = (dir, o = {}) => ({ origin: v(0, heightAt(0, 0) + 1.2, 0), dir, range: 2.7, arc: 2.3, maxHeight: 2.6, damage: 16, poise: 1, weapon: 'sword', attack: 'slash1', ...o });
  // -- swept sphere against a brute-force march
  let worst = 0; for (let i = 0; i < 4000; i++) { const r = () => Math.random() * 6 - 3, a = [r(), r(), r()], b = [r(), r(), r()], c = [r(), r(), r()], R = .1 + Math.random(); const t = segSphere(...a, ...b, ...c, R); let u = -1; for (let k = 0; k <= 2000; k++) { const q = k / 2000; if (Math.hypot(a[0] + (b[0] - a[0]) * q - c[0], a[1] + (b[1] - a[1]) * q - c[1], a[2] + (b[2] - a[2]) * q - c[2]) <= R) { u = q; break; } } if ((u >= 0) !== (t >= 0)) { if (u >= 0) worst = 9; } else if (u >= 0) worst = Math.max(worst, Math.abs(u - t)); } ok(worst < 1e-3, 'segSphere ' + worst);
  // -- strike volume against sampled points
  let bad = 0; for (let i = 0; i < 300; i++) { const arc = .6 + Math.random() * 5.6, o = v(0, 0, 0), c = v(Math.random() * 8 - 4, Math.random() * 6 - 2, Math.random() * 8 - 4), r = .2 + Math.random(), yes = K.ballInStrike(c, r, o, 0, 1, 2.7, arc, 2.6); let any = false;
    for (let k = 0; k < 4000 && !any; k++) { const p = v(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1); if (p.lengthSq() > 1) continue; p.multiplyScalar(r).add(c); any = Math.hypot(p.x, p.z) <= 2.7 && Math.abs(Math.atan2(p.x, p.z)) <= arc / 2 && p.y >= -1.5 && p.y <= 2.6; } if (any && !yes) bad += 100; if (yes && !any) bad++; } info.strikeEdgeCases = bad; ok(bad < 12, 'strike volume ' + bad);
  // -- tunnelling: full charge, 20 fps, small far spheres and thin poles
  let miss = 0; for (let i = 0; i < 60; i++) { reset(); const g = giant(0, -12 - i * .37); const s = g.hitSpheres[0]; const o = v(s.center.x, s.center.y, 0), d = ballisticDir(o, s.center, 66, GRAVITY.arrow, v()); combat.fireArrow({ origin: o, dir: d, charge: 1 }); step(25, .05); if (g.hits.length !== 1 || g.hits[0].part !== 'legL') miss++; } ok(!miss, 'arrow tunnelling ' + miss);
  miss = 0; for (let i = 0; i < 60; i++) { reset(); const c = i % 2 ? { type: 'circle', x: 0, z: 10 + i * .31, r: .05, top: 9 } : { type: 'box', x: 0, z: 10 + i * .31, hx: 1, hz: .03, rot: .4, top: 9 }; world.colliders.push(c); const p = combat.fireArrow({ origin: v(0, 3.5, 0), dir: v(0, 0, 1), charge: 1 }); step(12, .05); const e = log.find(l => l[0] === 'arrow:stuck'); if (!e || e[1].surface !== 'prop' || Math.abs(e[1].point.z - c.z) > .15) miss++; } ok(!miss, 'pole tunnelling ' + miss);
  reset(); world.colliders.push({ type: 'box', x: 0, z: 10, hx: 2, hz: 1, rot: 0, top: 3 }); combat.fireArrow({ origin: v(0, 4, 0), dir: v(0, 0, 1), charge: 1 }); step(8); ok(!count('arrow:stuck'), 'arrow flies over a low wall');
  // -- ballistic accuracy on ground targets and in the air
  let err = 0; for (const [w, ch] of [['bow', 1], ['bow', .5], ['spear', 1]]) for (let i = 0; i < 24; i++) for (const dt of [1 / 60, .05]) { reset(); const a = -1.2 + i * .1, d = 40, tx = Math.sin(a) * d, tz = -Math.cos(a) * d, tg = v(tx, heightAt(tx, tz), tz), o = v(0, 3.6, 0), sp = projectileSpeed(w, ch), dir = ballisticDir(o, tg, sp, GRAVITY.arrow, v()); w === 'bow' ? combat.fireArrow({ origin: o, dir, charge: ch }) : combat.throwSpear({ origin: o, dir, charge: ch }); step(Math.ceil(3 / dt), dt); const e = log.find(l => l[0] === (w === 'bow' ? 'arrow:stuck' : 'spear:stuck')); err = Math.max(err, e ? e[1].point.distanceTo(tg) : 99); } info.groundErrorAt40m = +err.toFixed(3); 
  let e2 = 0; for (let i = 0; i < 20; i++) { const o = v(0, 3, 0), tg = v(12 + i, 2 + i * .7, 35), d = ballisticDir(o, tg, 66, GRAVITY.arrow, v()); let p = o.clone(), vel = d.multiplyScalar(66), m = 99; for (let k = 0; k < 20000; k++) { p.addScaledVector(vel, 1e-4); vel.y -= GRAVITY.arrow * 1e-4; m = Math.min(m, p.distanceTo(tg)); } e2 = Math.max(e2, m); } info.airError = +e2.toFixed(4); ok(err < .3 && e2 < .02, 'ballistic ' + err + ' ' + e2);
  // -- melee: one hit per set, arc, reach, height, head first, point blank
  reset(); let g = giant(0, 3.2); const hs = new Set(); for (let i = 0; i < 9; i++) combat.strikeGiants(F(v(0, 0, 1), { hitSet: hs })); ok(g.hits.length === 1 && count('giant:hit') === 1 && count('time:hitstop') === 1, 'one hit per set'); combat.strikeGiants(F(v(0, 0, 1), { hitSet: new Set() })); ok(g.hits.length === 2, 'new set hits again');
  info.standingPart = g.hits[0].part; ok(g.hits[0].point.distanceTo(hero.position) < 4.5, 'contact point near the hero');
  ok(!combat.strikeGiants(F(v(0, 0, -1), { hitSet: new Set() })).length, 'behind the back misses'); ok(!combat.strikeGiants(F(v(1, 0, 0), { arc: .75, hitSet: new Set() })).length, 'outside a narrow arc misses');
  reset(); g = giant(0, 9); ok(!combat.strikeGiants(F(v(0, 0, 1), { hitSet: new Set() })).length, 'too far'); reset(); g = giant(0, -.35); ok(combat.strikeGiants(F(v(0, 0, 1), { arc: .8, hitSet: new Set() })).length === 1, 'giant right over the hero');
  reset(); g = giant(0, 8, Math.PI); g.pitch = 1.35; g.pose(); const top = combat.strikeGiants(F(v(0, 0, 1), { range: 3.2, hitSet: new Set() })); ok(top[0]?.part === 'head' && top[0].crit, 'downed head first: ' + top[0]?.part); ok(log.filter(l => l[0] === 'time:hitstop').at(-1)[1].duration === .1, 'crit hitstop');
  reset(); giant(0, 3); giant(2.2, 3); ok(combat.strikeGiants(F(v(0, 0, 1), { hitSet: new Set() })).length === 2, 'two giants in one sweep'); giants[0].alive = false; ok(combat.strikeGiants(F(v(0, 0, 1), { hitSet: new Set() })).length === 1, 'the dead are left alone');
  // -- strikeHero
  reset(); put(3, 0); ok(!combat.strikeHero({ x: 0, z: 0, radius: 2, damage: 5 }) && combat.strikeHero({ x: 0, z: 0, radius: 2.7, damage: 5, attack: 'slam' }) && hero.hits.length === 1, 'strikeHero');
  // -- boulders
  let be = 0, tMin = 9, tMax = 0; for (const dt of [1 / 60, .05]) for (let i = 0; i < 30; i++) { reset(); put(30, 5); const tg = v(-20 + i * 1.5, 0, 14 - i * 1.6); tg.y = heightAt(tg.x, tg.z); const o = v(-15, 9, -40 + i * .5), b = combat.throwBoulder({ origin: o, target: tg, damage: 30 }); let k = 0; while (b.on && k++ < 400) step(1, dt); tMin = Math.min(tMin, k * dt); tMax = Math.max(tMax, k * dt); const e = log.find(l => l[0] === 'boulder:landed')?.[1]; be = Math.max(be, e ? Math.hypot(e.point.x - tg.x, e.point.z - tg.z) : 99); } info.boulder = { err: +be.toFixed(3), tMin: +tMin.toFixed(2), tMax: +tMax.toFixed(2) }; ok(be < .35 && tMin > .95 && tMax < 1.9, 'boulder landing');
  const lob = (hx, hz, tx, tz, inv) => { reset(); put(hx, hz); hero.invulnerable = inv; const b = combat.throwBoulder({ origin: v(0, 8, -25), target: v(tx, heightAt(tx, tz), tz), damage: 30 }); step(130); return hero.hits; };
  let h = lob(0, 0, 0, 0); ok(h.length === 1 && h[0].damage > 27, 'boulder on the hero ' + h.length); h = lob(2.8, 0, 0, 0); ok(h.length === 1 && h[0].damage < 25, 'edge of the splash'); ok(!lob(4, 0, 0, 0).length, 'outside the splash'); ok(lob(0, 0, 0, 0, true).length === 1, 'invulnerable hero is still asked, once');
  reset(); put(0, 0); world.colliders.push({ type: 'box', x: 0, z: -2, hx: 3, hz: .6, rot: 0, top: heightAt(0, -2) + 4 }); combat.throwBoulder({ origin: v(0, 8, -25), target: hero.position.clone(), damage: 30 }); step(130); ok(!hero.hits.length && log.find(l => l[0] === 'boulder:landed')[1].surface === 'prop', 'cover shelters the hero');
  reset(); put(0, 25); combat.throwBoulder({ origin: v(0, 8, 0), target: v(0, heightAt(0, 40), 40), damage: 30 }); step(130); { const e = log.find(l => l[0] === 'boulder:landed')?.[1]; ok(e?.surface === 'water' && Math.abs(e.point.z - 40) < .35 && e.point.y > 0, 'boulder in water'); }
  // -- shock wave
  for (const dt of [1 / 60, .05]) { reset(); put(6, 0); combat.shockwave({ x: 0, z: 0, maxRadius: 11, speed: 11, damage: 20 }); let at = -1; for (let i = 0; i * dt < 1.5; i++) { step(1, dt); if (at < 0 && hero.hits.length) at = (i + 1) * dt; } ok(hero.hits.length === 1 && Math.abs(at - 6 / 11) < dt + .01, 'wave hits once at ' + at); }
  reset(); put(6, 0); hero.invulnerable = true; combat.shockwave({ x: 0, z: 0, maxRadius: 11, speed: 11, damage: 20 }); step(35); hero.invulnerable = false; step(60); ok(hero.hits.length === 1, 'dodged wave does not hit later');
  reset(); put(12, 0); combat.shockwave({ x: 0, z: 0, maxRadius: 11, speed: 11, damage: 20 }); step(80); ok(!hero.hits.length, 'beyond the wave'); reset(); put(9, 0); combat.shockwave({ x: 0, z: 0, maxRadius: 11, speed: 11, damage: 20 }); for (let i = 0; i < 70; i++) { put(9 - i * .15, 0); step(1); } ok(hero.hits.length === 1, 'running through the front: once'); reset(); put(3, 0); combat.shockwave({ x: 0, z: 0, maxRadius: 11, speed: 11, damage: 0 }); step(70); ok(!hero.hits.length, 'show-only wave');
  // -- spear lifecycle
  const thr = (o, d, c = 1) => combat.throwSpear({ origin: o, dir: d.normalize(), charge: c });
  reset(); ok(combat.spear === null, 'no spear out'); thr(v(0, 3.5, 0), v(0, 0, -1)); ok(combat.spear.state === 'flying' && !combat.tryPickupSpear(hero.position), 'flying'); step(120); ok(combat.spear.state === 'stuck', 'stuck in ground'); { const p = combat.spear.position.clone(); ok(!combat.tryPickupSpear(hero.position), 'far away'); ok(combat.tryPickupSpear(v(p.x + 2, heightAt(p.x, p.z), p.z)) && combat.spear === null && count('spear:picked') === 1, 'pick up from ground'); } step(900); ok(!count('spear:returned'), 'no return after pick-up');
  reset(); thr(v(0, 3.5, 0), v(0, 0, -1)); step(120); let tt = 0; while (combat.spear && tt < 20) { step(1); tt += 1 / 60; } info.returnAfterStick = +tt.toFixed(1); ok(count('spear:returned') === 1 && tt > 10 && tt <= 12.1, 'returns by itself');
  reset(); thr(v(0, 3, 24), v(0, .3, 1)); step(200); ok(combat.spear?.state === 'stuck' && log.find(l => l[0] === 'spear:stuck')[1].surface === 'water', 'deep water'); step(740); ok(!combat.spear && count('spear:returned') === 1, 'returns from water');
  reset(); thr(v(-50, 5, 0), v(-1, .5, 0)); step(200); ok(log.find(l => l[0] === 'spear:stuck')[1].surface === 'cliff', 'cliff'); step(740); ok(!combat.spear, 'returns from cliff');
  reset(); thr(v(0, 40, 0), v(0, 1, .01)); step(900, .05); ok(!combat.spear, 'thrown at the sky comes back');
  reset(); g = giant(0, 14); thr(v(0, 4.6, 0), v(0, .03, 1)); step(60); ok(g.hits.length === 1 && g.hits[0].weapon === 'spear' && g.hits[0].damage > 77 && combat.spear.giant === g, 'spear in giant'); const rel = () => combat.spear.position.distanceTo(g.hitSpheres[5].center); const r0 = rel(); g.position.set(8, heightAt(8, 10), 10); g.yaw = 2; g.pitch = 1; step(2); ok(Math.abs(rel() - r0) < .01, 'follows its sphere');
  const local = combat.spear.position.clone().sub(g.position).applyAxisAngle(v(0, 1, 0), -g.yaw).applyAxisAngle(v(1, 0, 0), -g.pitch); info.stuckLocal = local.toArray().map(q => +q.toFixed(2));
  ok(!combat.tryPickupSpear(v(8 + 4.6, 2, 10)), 'too far from the feet'); ok(combat.tryPickupSpear(v(8 + 4, 2, 10)), 'pulled out from the feet');
  reset(); g = giant(0, 14); thr(v(0, 4.6, 0), v(0, .03, 1)); step(60); g.alive = false; g.pitch = 1.5; step(60); ok(combat.spear.giant === g, 'stays in the corpse'); g.removed = true; step(90); ok(combat.spear.state === 'stuck' && !combat.spear.giant && Math.abs(combat.spear.position.y - heightAt(combat.spear.position.x, combat.spear.position.z)) < .6, 'drops to the ground'); ok(combat.tryPickupSpear(combat.spear.position.clone()), 'then can be fetched');
  reset(); g = giant(0, 14); combat.fireArrow({ origin: v(0, 6.5, 0), dir: v(0, 0, 1), charge: 0 }); step(60); ok(g.hits.length === 1 && Math.abs(g.hits[0].damage - WEAPONS.bow.damage[0]) < 1e-6 && combat.arrows.some(a => a.on && a.giant === g), 'arrow sticks in giant'); giants.length = 0; scene.remove(g.group); step(2); ok(!combat.arrows.some(a => a.on), 'arrows go with the giant');
  // -- clear, and load
  reset(); thr(v(0, 3.5, 0), v(0, 0, -1)); combat.throwBoulder({ origin: v(0, 8, -25), target: v(0, 2, 0), damage: 3 }); combat.shockwave({ x: 0, z: 0, maxRadius: 11, speed: 11, damage: 2 }); combat.telegraph({ x: 0, z: 0, radius: 2, duration: 3 }); step(5); combat.clear(); ok(!combat.spear && !combat.boulders.some(b => b.on) && !combat.waves.some(w => w.on) && !combat.vfx.decals.pool.some(d => d.on) && !combat.vfx.chunks.count && !combat.vfx.sprites.alive() && count('spear:returned') === 1, 'clear'); log.length = hero.hits.length = 0; step(120); ok(!log.length && !hero.hits.length, 'nothing left after clear');
  reset(); for (let i = 0; i < 6; i++) giant(i * 5 - 12, -14); const t0 = performance.now(); for (let i = 0; i < 600; i++) { if (i % 6 === 0) combat.fireArrow({ origin: v(0, 3.5, 0), dir: v(Math.sin(i) * .3, .1, -1), charge: .8 }); if (i % 60 === 0) { combat.throwBoulder({ origin: v(0, 8, -25), target: v(i % 7, 2, 0), damage: 3 }); combat.shockwave({ x: i % 5, z: -5, maxRadius: 11, speed: 11, damage: 2 }); } step(1); } info.msPerUpdateUnderLoad = +((performance.now() - t0) / 600).toFixed(3); reset();
  return { checks: n, fails, info };
};

const aim = (x, y, z, tx, ty, tz) => { camera.position.set(x, y, z); camera.lookAt(tx, ty, tz); };
const swing = (n, on = true) => { const b = v(), t = v(); for (let i = 0; i < n; i++) { const a = 1.3 - i * .3; b.set(Math.sin(a) * .6, 3.4 - i * .05, Math.cos(a) * .6); t.set(Math.sin(a) * 2.2, 3.7 - i * .12, Math.cos(a) * 2.2); combat.vfx.updateTrail(b, t, on); step(1); } };
window.scene_ = name => {
  reset(); put(0, 0); const g = giant(0, -5, 0); step(1); aim(3, 5, 9, 0, 3.5, -3); const hit = (p, crit) => events.emit('giant:hit', { giant: g, part: 'legL', point: p, dealt: 32, crit, weapon: 'sword' });
  ({
    telegraph() { combat.telegraph({ x: 0, z: 0, radius: 2.7, duration: 1 }); step(35); combat.telegraph({ x: 5, z: -3, radius: 2.4, duration: 1 }); step(17); },
    crack() { put(4, 3); events.emit('giant:impact', { giant: g, action: 'slam', x: 0, z: 0, power: .85 }); step(9); },
    crackLate() { put(4, 3); events.emit('giant:impact', { giant: g, action: 'slam', x: 0, z: 0, power: .85 }); step(90); },
    blood() { hit(v(.8, 3.4, -4.4), false); step(5); }, crit() { hit(v(0, 5.5, -4), true); step(6); }, trail() { swing(8); },
    boulder() { put(0, 3); g.position.z = -22; aim(6, 6, 14, 0, 4, -8); combat.throwBoulder({ giant: g, origin: v(0, 9, -21), target: v(0, 2, 0), damage: 3 }); step(56); },
    burst() { put(3.5, 3); combat.throwBoulder({ origin: v(0, 8, -21), target: v(0, 2, 0), damage: 3 }); step(95); },
    water() { aim(5, 5, 22, 0, 1, 36); combat.throwBoulder({ origin: v(0, 8, 0), target: v(0, -1, 36), damage: 3 }); step(108); },
    wave() { put(4, 6); aim(5, 7, 14, 0, 2, -1); combat.shockwave({ x: 0, z: -2, maxRadius: 11, speed: 11, damage: 3 }); step(32); },
    arrows() { g.position.z = -14; step(1); for (let i = 0; i < 4; i++) combat.fireArrow({ origin: v(0, 3.4, 0), dir: v(i * .05 - .07, .1 + i * .03, -1), charge: 1 }); step(40); combat.fireArrow({ origin: v(0, 3.4, 0), dir: v(.12, .1, -1), charge: 1 }); step(7); aim(1.5, 4, 3, 0, 4, -10); },
    spear() { put(3, 0); combat.throwSpear({ origin: v(0, 3.5, 4), dir: v(-.45, -.1, -1).normalize(), charge: .2 }); step(110); },
    downed() { put(3, 3); events.emit('giant:downed', { giant: g }); step(14); }, wisp() { g.group.visible = false; events.emit('giant:died', { giant: g }); step(75); },
    dust() { for (let i = 0; i < 60; i++) { put(-4 + i * .13, 0); hero.yaw = Math.PI / 2; if (i % 14 === 0) events.emit('hero:step', { speed: 8.8 }); step(1); } events.emit('hero:roll', {}); step(5); },
  })[name](); heroMesh.position.copy(hero.position); renderer.render(scene, camera); return renderer.info.render.calls;
};
window.look = (n, ...a) => { step(n); aim(...a); renderer.render(scene, camera); };
window.combat_ = combat;
step(1); renderer.render(scene, camera); window.__ready = true;
