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
Greeks fight on the player's side. Villagers are unarmed adults and old people who flee into houses. Since revision 3 the player
and the Greeks can kill them (never children, no gore, no glory for it); the player should be shocked and wonder whether this is the right side.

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

# Revision 2 (after the player's first playthrough). Overrides anything above that disagrees
What the player said: the crawl is too slow, without suspense, a bit annoying; fighting is far too easy ("you feel like a demigod cutting down 20 Trojans at once");
the human "waaah" sound is really grating, use war cries; few villagers were seen; the army behind the gate must be much bigger, "otherwise it's kind of pointless";
"you should get wrecked trying to win without getting the army out first, and have to do some sneaking to get to the gate and not alert the whole city".

## New flow
horse (about 40 s, real suspense) -> **sneak**: Odysseus goes ALONE through the sleeping city to the gate; his men hide in the shadow under the horse -> open the gate (hold E for 6 s) ->
**army**: hundreds of Greeks charge in -> streets -> market -> court. If he is discovered, `troy:alarm`: Trojans come without end from everywhere and he should die within about 30 s
unless he is very close to the gate. After a death in the sneaking part he starts again at the horse's feet with everyone unaware.
layout.js has new back alleys, SENTRIES, PATROLS and `lightAt(x,z)`.

## Sneaking
- Key C toggles `hero.sneaking` (crouched, 2.3 m/s). `hero.noise` = radius in metres at which he is heard now (0 still, 1.2 sneaking, 6 running, 12 sprinting, 9 fighting). Only in Troy.
- Soldiers have `aware` 0..1 and `mind: 'asleep'|'calm'|'suspicious'|'searching'|'alert'`. Until `game.alarm` is true (ctx.alarm) Trojans use perception instead of targeting:
  view cone about 110 degrees, range 6 + 16*light m standing, 60% of that crouched, needs a clear line (cover 1.4 m high hides a crouched man), awareness fills in
  0.5 s close up to 3 s at the edge; sound raises suspicion and makes them walk to the spot, look about, and go back to their round. A corpse in view, a villager's scream within 16 m and a comrade's shout raise suspicion too.
  aware = 1: mind 'alert', the man shouts for 1.6 s (action 'shout'); if he is not killed before it ends he emits `troy:alarm {soldier}`.
- `soldier.canTakedown(hero)`: living, not alert, hero within 1.9 m and behind him (or he is asleep). Hero plays action 'takedown' (0.95 s) and calls `takeHit({attack:'takedown', damage:9999, silent:true, ...})` at 45%.
  An arrow or any blow on an unaware man counts x3, and is silent when it kills.
- Greeks with order {type:'hide', x, z}: crouch still, do not fight, are not noticed, until the alarm or another order.
- `ctx` gains `alarm` (bool) and `war` (bool, after the gate is open).

## Difficulty (Trojans against the hero)
A lone hero against 3 awake Trojans must be in real trouble; against 6 he dies. Raised shields really stop light sword blows from the front (a clang, no damage, hero's combo recoils);
answers are the hamstring cut, spear, flanking, waiting for their swing, or bow from afar. Up to 5 melee and 3 archers may attack him at a time during the alarm, 4 and 2 in the war, with overlapping but readable timing.
A sword swing can hurt at most 2 men (combat.strikeGiants gets `maxTargets`). Ordinary men take about 4-6 clean sword hits.

## New events
hero:sneak {on} | hero:takedown {soldier} | soldier:suspicious {soldier} | soldier:spotted {soldier} (starts the shout) | soldier:calm {soldier} | troy:alarm {soldier?} | troy:army {} (the charge begins)
intro:helen {} | intro:jab {} | intro:heart {rate} | intro:caught {}

## Revision 3 (the sack)
- army.js: runners who see a Trojan (9 m) or a townsman stop and fight; `army.fighters` are the foes Trojans get on top of `greeks`. Caps: MAX_FIGHTS, MAX_HUNTS, PER_FOE.
- villagers.js: `takeHit`, `bodies`, `litter(places, dark, open)` (the dead the army left before the player came). Emits `villager:died {villager, byHero}`, `villager:plead {villager}`.
- combat.setBystanders(() => list): can be hit, never locked on to. game.js counts the dead for the ending.
- soldier.js: a Greek turns on townspeople only when no Trojan is after the player nearby; without that rule the player dies twice as often.

## Revision 4 (the cost to the Greeks)
- game.js `HORSE_MEN` / `LATER_MEN`: the known men. fate 'lives' = draws back before he is killed (Menelaus, Diomedes, Neoptolemus, Epeius, Teucer); fate 'falls' = so too until `g.due` is set (Eurydamas in the streets, Anticlus in the market, Cyanippus at the palace), then Trojans prefer him and he can be killed near the hero. `fallen` keeps the dead across retries.
- soldier-util.js GREEK_LOSS sets how fast companions die. Their bodies stay (14 at most besides the known men). Emits `army:died`; the ending counts all Greek dead and names the men from the horse.

## Revision 5 (a longer night, and guards who have to be tricked)
- Stages: horse -> **sneak** (steal the handle of the winch from the captain of the watch in the market) -> **back** (bring it to the gate) -> **gate** -> streets ... Each is a checkpoint. `atWar(name)` replaces index comparisons.
- tricks.js (only while game.stealth): G stone (`lure`: the nearest man goes, a man within 8 m of him only turns his head, the third stone within 75 s leads to the thrower), T jar of wine (from the hero's own jars; the captain refuses), lamps (E or an arrow; a guard comes to light them again), dragging bodies, the handle.
- layout.js: LAMPS (`lit` feeds `lightAt`), SENTRIES (`back` = where he looks after the warning), PATROLS (`keeper` = the captain), SEARCHERS, bakersCut and smithsCut. Patrols walk on one side of an alley, so that a man at the other wall is 2.5 m away or more: keep carts and stalls off their line.
- Seeing: crouched and still in the dark = range x0.3 (`STILL`). Bodies: `bodyRange`. Three bodies found = alarm. `mood.wary` widens all sight.
- Arrows: 4 during the night. Bronze stops one from the front; from behind it kills, but the fall is heard at 10 m.
- New events: lamp:out, lamp:lit, wine:left, wine:drunk, body:drag, troy:handle, soldier:body, soldier:missing, soldier:bronze.

## Revision 6 (after the first play: no stones, and the handle is a discovery)
- Stages: horse -> **scout** (to the gate; the two men there talk, `TALK` in game.js) -> **sneak** (steal the handle) -> back -> gate. Nobody tells the player about the handle before that. Lines only go on while he is within 19 m and both men are calm. If either is dead, E at the winch lets Odysseus work it out.
- `sneak` starts again beside the gate, or under the horse once he has passed z < 12 (`half`).
- Stones are gone (no G key, no `lure`, no `fooled`). Revision 5's text about them no longer applies.
- Wine: two sentries within 8 m share a jar. A man who goes to a jar or has just drunk sees less (x0.45). Prompt `T Leave wine for the guard` shows where a jar would work, until two have been left.

## Revision 7 (recorded sound and music)
- audio/sfx/NAMEn.m4a are played by js/ui/samples.js (`TAKES` is written by tools/sound/pack.sh); in audio.js `hit(voice, name, gain, {at, rate, low})`. audio/music/*.m4a are played by js/ui/music.js in layers; `direct()` in audio.js decides which, from the living enemies near the hero.
- Make them again: tools/sound/cut.mjs, sfx.mjs, score.mjs (the notes), pack.sh. tools/sound/listen.html plays everything.
- No single human voice, no breathing, no whispers, no synthetic plucked strings: the user found them grating.
- Music: `battle` is the game's ordinary fighting music (Telepylos, the alarm in Troy). `sack` (same theme, faster, overdriven strings) plays from the moment the gates are open (`game.war`) until the stage `free`; its three layers never fall silent, and grow when enemies are near.
