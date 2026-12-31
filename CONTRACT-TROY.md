# Level 2: the fall of Troy. Contract

Read CONTRACT.md first (ground rules, coordinates, `dt`, events, look); everything there still holds unless changed here.
Read js/troy/layout.js: it is the plan of the city, and all modules build on it. `HUMAN_ACTIONS` and `SOLDIERS` are at the end of js/core/config.js.
Telepylos must keep working exactly as before: shared files may only change in ways that leave its behaviour alone.

## Story (Odyssey books 4 and 8)
Night. The Trojans have pulled the wooden horse into their city and feasted. Odysseus lies inside with Menelaus and other picked men.
1. **The horse**: slow, tense and dark. The player crawls through the belly behind the others, to the hatch, and climbs down a rope into the silent agora.
2. **The agora**: a few guards sleep by a fire. The Greeks strike; the alarm is raised.
3. **The gate**: fight down to the Scaean Gate (south) and open it (hold E at the winch). The Greek army comes in.
4. **The streets**: fight back north up the main street and through the market. Trojan soldiers resist, houses burn, villagers run away.
5. **The house of Deiphobus**: with Menelaus beside him, Odysseus fights Prince Deiphobus in the court at the north end.
Greeks fight on the player's side. Villagers are unarmed adults and old people who flee into houses; they cannot be hurt by anyone
(they are in no target list), and there are no children, no corpses of villagers and no cruelty toward them.

## Look
Night: deep blue moonlight from the south-west, readable (not black), against warm firelight that grows as the city burns. Lower-town houses:
mud-brick and plaster in ochre, cream and terracotta on stone footings, flat roofs, wooden doors and balconies, awnings. Trojans: ochre, saffron and
dark red, tall horsehair crests, round shields with a sun or horse device. Greeks: sea blue and white, bronze, blue crests, shields with a dark blue rim.
**The two sides must be told apart at a glance at 25 m, at night.** Same flat-shaded low-poly style as Telepylos.
Budget: 60 fps with 26 soldiers + 14 villagers. Static city under 40 draw calls, at most 6 point lights in all (fires.js moves them to the nearest fires).

## Modules (js/troy/, each file belongs to one agent)
### city.js -> `createCity({scene, world})` [city]
returns `{ update(dt, elapsed, focus), setGate(open 0..1), openDoor(index, 0..1) }`. Draws all BLOCKS as believable rows of houses (many houses per block,
varying height up to the block's top, set-back upper floors, faces exactly on the block's edge so collisions match), a door at every DOORS entry,
the city wall with towers and the Scaean Gate at GATE (two leaves that swing, winch at GATE.winch), COVER objects, the palace of Deiphobus behind the court
with columns and steps, temple front in the skyline, street furniture against walls (jars, benches, steps, vines, laundry, garlands from the feast), Greek tents
and ships' masts far outside the gate.
### atmosphere.js -> `createAtmosphere({scene, renderer, world})` [atmosphere]
returns `{ update(dt, elapsed, focus), setStage(0|1|2), setInside(bool), flash() }`. Night sky with moon, stars, drifting smoke lit orange from below; ground mesh for all
streets (paving in the squares and main street, packed earth in alleys, ramp steps, matches heightAt within 3 cm; also the field outside the gate); moon light with shadows following focus;
all FIRES with flames, embers, smoke columns, glow (stage as in layout, growing over about 5 s), at most 6 point lights shared among the fires nearest to focus;
the red glow of the sky grows with the stage. setInside(true): the player is in the horse (darker, no ground fires' light leaking, moon slats handled by horse.js).
Sets scene.background, fog, tone mapping and exposure, shadow map.
### horse.js -> `createHorse({scene})` [horse]
returns `{ root, update(dt, elapsed), setHatch(open 0..1), setInteriorVisible(bool), setExteriorVisible(bool), floorHeight(z), rope:{x,z,top,bottom}, slotFor(i) -> {x,z} }`.
The wooden horse at HORSE: about 13 m tall, planked, standing on a wheeled platform low enough to step off (or no collision), garlanded; magnificent and
slightly ominous. Interior: a low ribbed timber tunnel 1.5-1.7 m high inside the belly between HORSE.crawl z, moonlight falling in blades between the planks with dust, spare
shields and spears tied up, one dim oil lamp; correct from a camera inside. Faces of the shell nearest a camera inside must not hide the hero.
slotFor(i): places of the men in the belly, 0 nearest the hatch. The rope hangs from the hatch to the ground.
### intro.js -> `createIntro({scene, camera, input, events, world, hero, heroModel, horse, atmosphere, hud, makeSoldier})` [intro]
returns `{ active, start(onDone), skip(), update(dt) }`. Also owns js/hero/heroModel.js for this level: adds actions 'crawl' and 'climb' (s.t = cycle phase 0..1, s.speed), without
changing anything else there. The sequence is described in the agent's brief.
`makeSoldier(role, seed)` returns a Greek soldier model from soldierModel.js for the men in the horse.
### soldierModel.js -> `createSoldierModel({faction:'greek'|'trojan', role, seed})` [soldierModel]
returns `{ root, height, animate(s, dt), hitSpheres:[{part,center,r}], updateHitSpheres(), getMuzzle(out), setFlash(v), setHeld(bool), dispose() }`; parts 'head','torso','legL','legR'.
`s = { speed, moveX, moveZ, turn, action, t, guard 0..1 (shield up), aimPitch, draw, alert 0..1, elapsed }`. Roles: keys of SOLDIERS. Actions: keys of HUMAN_ACTIONS.
At most 3 meshes and about 7k triangles each; geometry and materials cached and shared; one animate under 0.08 ms. Export `prewarmSoldierModels()`.
### soldier.js, nav.js, missiles.js [soldierAI]
`createSoldier({scene, world, combat, events, missiles, faction, role, x, z, yaw, seed, asleep, name})` returns the giant-like target interface so that combat.js, hero.js, camera and HUD work unchanged:
`{ id, kind:role, human:true, faction, role, name, position, yaw, radius:0.42, height:1.85, hp, maxHp, poise, maxPoise, state, action, t, alive, downed, removed, hitSpheres, model, boss,
 takeHit(hit) -> {dealt,killed,staggered,crit}, wake(), order({type:'attack'|'follow'|'goto'|'hold', x, z, r}), update(dt, ctx), dispose() }`, `ctx = {hero, trojans, greeks, frozen}`.
`missiles = createMissiles({scene, world, events})` : `{ shoot({origin, target:Vector3, speed, damage, faction, by}), update(dt, ctx), clear() }` arrows of AI archers.
`nav.js`: shared path finding for Troy, `createTroyNav(world)` -> `{ direction(fromX, fromZ, toX, toZ, out), randomPoint(rect, out), refresh() }`, cheap for 40 users per frame (used by villagers too).
### villagers.js -> `createVillagers({scene, world, events, nav, city})` [villagers]
returns `{ list, spawn(n, {near:{x,z}, r}), update(dt, {hero, trojans, greeks}), clear() }`; model and behaviour.
### Shared UI, audio [ui]
hud.js / style.css / art.js / audio.js gain, without changing Telepylos: `showTitle(cb, levels)` with `levels=[{id,name,place,text,ready}]`, cb(levelId); `showLoading(bool, text)`;
`setObjective({title, detail, progress 0..1|null}|null)`; `setMarker(Vector3|null)` objective marker with distance, on the screen edge when out of view; `subtitle({who, text, time})`;
`showPrompt({key, text, progress}|null)`; `setMode('play'|'intro')` (intro: hide weapons, vitals, crosshair; black bars); `showVictory({title, text, stats:[[label,value]], onContinue, onLeave})`;
`showPause(on, cb, onLeave)`, `showDeath(cb, onLeave, text)`; `fade(0..1 opacity, seconds)`. update's data gains `greeks` and `game.levelId` ('telepylos'|'troy').
### Lead: js/main.js, js/levels/*.js, js/troy/game.js (director, objectives, sandbox), layout.js, config.js, combat/, hero.js, camera.js

## Events in Troy
Trojans use the existing giant:* events with `giant` = the soldier (`giant.human === true`): giant:hit only for the hero's hits (combat emits it), giant:attack (only when the target is the hero),
giant:impact, giant:aggro, giant:downed, giant:died {giant, byHero}, giant:spawned. No giant:step or giant:roar for people. New events:
clash {x,y,z, kind:'flesh'|'shield'|'miss'} blows between soldiers | soldier:shout {soldier} | soldier:arrow {soldier} | greek:hit {soldier, amount} | greek:died {soldier} | villager:scream {villager} | villager:safe {villager}
troy:stage {stage} | troy:alarm {} | troy:gate {} | intro:whisper {} | intro:creak {power 0..1} | intro:hatch {} | intro:land {}
AI blows against the hero go through combat.strikeHero({giant: soldier, ...}); the hero's roll and god mode are handled there. Hits on the hero by AI must be fair: at most 3 melee attackers and 2 archers at a time.

## Verifying
As in CONTRACT.md: server on http://localhost:8137/, `node tools/shot.mjs URL OUT.png "js ||| js ||| js" waitMs` (several shots in one run), own test page `test/troy-<name>.html`, screenshots into the scratchpad directory.
Do not use the shared browser pane, do not start or stop servers, do not commit, do not spawn agents. Run independent checks in parallel and keep any single check to about a minute.
Expect files of other agents to appear while you work; stub what is missing, and test with the real ones when they are there.
