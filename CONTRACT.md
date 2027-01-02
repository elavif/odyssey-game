# Odyssey - Telepylos sandbox: module contract

A 3D third-person action RPG. This first build is a sandbox of Telepylos (Odyssey, book 10): the
Laestrygonian harbour, ringed by sheer cliffs, with a narrow mouth between two headlands. Giants hurl
boulders at the trapped ships. Odysseus' own black ship is moored outside the mouth, tied to a rock.
In that land "the paths of night and day are close together", so the light is a permanent low, golden dusk.

## Ground rules
- Plain ES modules, no build step. `import * as THREE from 'three'` and `three/addons/...` resolve
  through the import map in every html page (copy it from index.html). No other dependencies, no
  downloads, no image/model files: geometry and textures (canvas) are procedural. Sound is made of CC0 recordings (audio/, see audio/SOURCES.md) since 2027-01.
- Edit ONLY the files you own. If the contract looks wrong, work around it and say so in your report.
- Metres, seconds, radians. y up. Water surface y=0. yaw 0 faces +z; forward = (sin yaw, 0, cos yaw).
  Every character model faces +z with its origin on the ground between the feet.
- All `update(dt)` get dt already clamped (<=0.05) and scaled by hitstop/slow motion. Never use
  setTimeout or performance.now for gameplay; accumulate dt. Avoid per-frame allocations.
- Target 60fps on a laptop with 6 giants: merge/instance static geometry, share materials, few lights.
- Player-facing text is plain, warm and literal. No quips, no sarcasm. Explain Greek names at first use.

## Look
Stylised low-poly, flatShading MeshStandardMaterial, strong silhouettes, rich colour. Dusk: warm amber
sun low in the west (-x), violet-blue shadows and sky, teal-dark water, pale limestone cliffs catching
orange light, terracotta and bronze accents. Palette in `config.js` PALETTE. The UI follows Greek
black-figure pottery: near-black, terracotta, cream, meander borders.

## Layout of Telepylos (x east, z south; roughly 200 m across)
- Fighting ground, "the shore": broad, almost flat, y about 2, centred (0,-15), clear within radius 34
  except for a few props that work as cover near the edge.
- Harbour basin: water south of z about 28, centre (0,75), radius about 48; beach slopes into it.
  Harbour mouth: 18 m gap in the cliffs at about (0,125). Odysseus' ship sits outside, at about (10,150).
- Cliffs 35-50 m high ring everything (shore, basin, town) except the harbour mouth and the northern road.
- Town of the giants: north, z -55 to -90, rising to y about 8, giant-scale stone houses and the hall of
  King Antiphates at (0,-88). A road leads from the shore to it. Playable (walkable).
- Spring of Artacia (where the king's daughter draws water): about (38,-30), at the foot of the east cliff.
- 11 Greek ships moored in the basin, several wrecked; 1 beached and broken at about (-22,30).
- Walkable area is decided by `world.isWalkable`. Hero may wade to ground y > -0.9.

## Core (done, owned by the lead; read them): js/core/
config.js (all tuning numbers, action timings), events.js, physics.js, input.js.

## Modules
### js/world/terrain.js  -> `createTerrain({scene, renderer})`  [agent: terrain]
returns `{ heightAt(x,z), isWalkable(x,z), colliders:[], update(dt, elapsed, focus:Vector3), setTime(name), sun }`
Terrain mesh, cliffs, headlands, sea stacks, animated water, sky dome, sun disc, clouds, fog, all lights,
shadows (sun shadow frustum follows focus, about 45 m half extent, 2048 map). setTime: 'dusk' (default),
'noon', 'night' (moon, stars). heightAt must be cheap, analytic, smooth on walkable ground, valid everywhere,
and match the rendered mesh within 5 cm in the walkable area.
### js/world/props.js -> `createProps({scene, heightAt})`  [agent: props]
returns `{ colliders:[...], update(dt, elapsed), spawns }`
Town houses, the hall, road stones, spring of Artacia, ships and wrecks, piers, fishing gear at giant scale
(fish racks, nets, huge amphorae), torches and braziers with fire (emissive + at most 4 point lights), trees,
rocks, grass, distant gulls.
`spawns = { hero:{x,z,yaw}, giants:[>=8 {x,z,yaw}], ledges:[>=3 {x,y,z,yaw}] }`; ledges are for show only.
Colliders (both files): `{type:'circle',x,z,r,top}` or `{type:'box',x,z,hx,hz,rot,top}` where rot is a yaw and
top the absolute world y of its upper face. Few, simple and generous rather than many.

### js/hero/heroModel.js -> `createHeroModel()`  [agent: heroModel]
returns `{ root:Object3D, setWeapon(name), setSpearInHand(bool), animate(s, dt), getMuzzle(outVec3), getBlade(outBase, outTip), setFlash(v0to1) }`
Odysseus, 1.85 m: bronze cuirass, crested or boar's-tusk helmet, beard, short tunic, sea-blue cloak that
sways, greaves; xiphos, long spear (2.6 m) and great recurved bow with quiver. Unused weapons are worn on the body.
`s = { speed (m/s), moveX, moveZ (velocity in local axes, m/s), action (string|null), t (0..1 action progress),
 weapon, aiming(bool), aimPitch (radians, + is up), draw (0..1), dead(bool), elapsed }`.
It only poses; the controller sets root.position/rotation.y. Blend between poses smoothly.
### js/hero/hero.js -> `createHero({scene, camera, world, input, combat, events, model})`  [agent: heroControl]
Controller, stamina, weapon logic; and js/hero/camera.js, the third-person camera (created inside hero.js).
returns `{ position:Vector3, velocity:Vector3, yaw, radius:0.45, height:1.85, hp, maxHp, stamina, maxStamina,
 weapon, arrows, maxArrows, wine, spearInHand, action, aiming, draw, alive, invulnerable, god:false,
 infiniteArrows:false, damageMul:1, lockTarget:giant|null, takeHit(hit), heal(n), setWeapon(name), giveSpear(),
 respawn({x,z,yaw}), cameraYaw, cameraPitch, update(dt) }`
### js/giants/giantModel.js -> `createGiantModel({kind, seed})`  [agent: giantModel]
returns `{ root, animate(s, dt), hitSpheres:[{part,center:Vector3,r}], updateHitSpheres(), getHand(outVec3), setBoulderInHand(bool), setFlash(v), dispose() }`
kinds 'brute' (7 m, tree-trunk club), 'hurler' (6.5 m, leaner, satchel of rocks, throws boulders),
'king' (Antiphates, 10 m, bronze-and-gold crown, cloak, huge bronze-bound club). Height = KINDS[kind].height.
Parts: 'head','torso','legL','legR','armL','armR' (several spheres may share a part). World space, following bones.
`s = { speed, turn (rad/s), action, t, lookX, lookY (radians toward hero), hpFrac, elapsed }`. seed varies build, hair, skin.
### js/giants/giant.js -> `createGiant({scene, world, combat, events, kind, x, z, yaw, seed})`  [agent: giantAI]
returns `{ id, kind, name, position, yaw, radius, height, hp, maxHp, poise, maxPoise, state, action, alive, downed,
 removed (true once the corpse has gone), hitSpheres, model, takeHit(hit), update(dt, hero, giants), dispose() }`.
It creates its own model through createGiantModel. `giants` is the array of all giants (keep apart, take turns attacking).
### js/combat/combat.js -> `createCombat({scene, world, camera, events})`  [agent: combat]
Hit resolution, projectiles, shock waves; and js/combat/vfx.js for particles, trails, decals, telegraph rings.
returns `{ setActors(hero, giants), strikeGiants(o), strikeHero(o), fireArrow(o), throwSpear(o), spear, tryPickupSpear(pos),
 throwBoulder(o), shockwave(o), telegraph(o), vfx, update(dt), clear() }`
- strikeGiants `{origin:Vector3, dir:Vector3 (unit), range, arc (full angle, rad), maxHeight, damage, poise, weapon, attack, hitSet:Set}`
  returns the hits. One hit per giant per hitSet (key giant.id); chooses the best reachable sphere (head first when
  reachable, otherwise nearest); calls giant.takeHit, emits giant:hit. Uses horizontal reach plus maxHeight above origin.
- strikeHero `{giant, x, z, radius, damage, knockback, attack}` calls hero.takeHit when the hero is in the circle; returns bool.
- fireArrow `{origin, dir, charge 0..1, damageMul}`, throwSpear same. Gravity, swept collision against hitSpheres, ground,
  colliders. Arrows stick for a while. The spear stays: `combat.spear = null | {state:'flying'|'stuck', position}`; tryPickupSpear
  returns true if within 2.6 m. It comes back by itself after WEAPONS.spear.returnTime (emit spear:returned).
- throwBoulder `{giant, origin, target:Vector3, damage}` lobs a boulder with a ground marker; splash damage, breaks into chunks.
- shockwave `{x,z,maxRadius,speed,damage}` expanding ground ring; hits the hero once when it passes, unless invulnerable.
- telegraph `{x,z,radius,duration}` ground warning decal.
`hit` for giant.takeHit: `{damage, poise, part, point:Vector3, dir:Vector3, weapon, attack}`; returns
 `{dealt, killed, staggered, crit}`. The GIANT applies part multipliers; combat emits giant:hit from the result.
`hit` for hero.takeHit: `{damage, knockback, from:Vector3, attack}`; returns bool. The HERO emits hero:hit or hero:dodged.

### js/ui/hud.js -> `createHud({root:HTMLElement, camera, events})` and css/style.css  [agent: ui]
returns `{ update(dt, {hero, giants, game}), toast(text), showTitle(cb), showDeath(cb), showPause(bool, cb), toggleSandbox(game) , sandboxOpen}`
Health, stamina, three weapon slots, arrow count/spear state, wine, level + kleos bar, enemy health/poise bars over giants
(king: large bar at the bottom), lock-on marker, crosshair with draw feedback, damage numbers, off-screen attacker arrows,
control help, sandbox panel, title and death screens.
### js/ui/audio.js -> `createAudio({events, camera})`  [agent: ui]
returns `{ unlock(), setMuted(bool), muted, update(dt,{hero,giants}) }`; synthesised effects, surf, wind, low drums while fighting.

### js/main.js, js/game.js, index.html  [lead]
`game = { level, kleos, kleosNext, kills, wave, mode:'title'|'play'|'pause'|'dead', slowmo,
 sandbox:{ spawn(kind), clearGiants(), heal(), toggleGod(), toggleArrows(), setTime(name), toggleSlowmo(), startWave(), toggleAI() , aiFrozen } }`

## Events (events.on(name, fn), events.emit(name, payload); payload vectors are valid only during the call, so clone)
giant:hit {giant, part, point, dealt, crit, killed, staggered, weapon, attack} | giant:attack {giant, action} (wind-up starts)
giant:impact {giant, action, x, z, power 0..1} | giant:step {giant, x, z} | giant:roar {giant} | giant:downed {giant}
giant:aggro {giant} | giant:died {giant} | giant:spawned {giant}
hero:hit {amount, from, attack} | hero:dodged {attack} | hero:died {} | hero:swing {weapon, attack} | hero:step {speed}
hero:roll {} | hero:draw {} | hero:shoot {weapon, charge} | hero:weapon {weapon} | hero:drink {} | hero:lock {giant|null} | hero:noStamina {}
arrow:stuck {point, surface} | spear:stuck {point} | spear:picked {} | spear:returned {} | boulder:thrown {giant} | boulder:landed {point}
camera:shake {amount 0..1} (camera adds it) | time:hitstop {duration} (main applies) | game:level {level} | game:wave {wave} | ui:toast {text}
Combat emits camera:shake and time:hitstop for its hits (sword .05 s, spear .07 s, crit .1 s). Giants emit shake for steps/impacts,
scaled by distance to the hero.

## Verifying your work
Server already running at http://localhost:8137/ (no caching). Do not use the shared browser pane. Make `test/<yourname>.html`
(you own test/<yourname>*) with stubs for modules you lack, and set `window.__ready = true` when it can be captured. Then:
`node tools/shot.mjs "http://localhost:8137/test/x.html" OUT.png ["js to eval before the shot"] [waitMs]`
prints console errors and the eval result, and writes a 1280x800 screenshot, which you can open with Read. Write screenshots to
the scratchpad directory. Look at your work from several angles and fix what looks wrong; for logic, assert numerically in the eval.
Kill nothing you did not start.
