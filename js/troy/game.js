// The story of the night Troy fell: stages, objectives, who appears where. Owns the lists of soldiers.
import * as THREE from 'three';
import { SOLDIERS } from '../core/config.js';
import { damp } from '../core/physics.js';
import { addProgress } from '../progress.js';
import { GATE, PATROLS, PLACES, SEARCHERS, SENTRIES, heightAt, lightAt } from './layout.js';
import { createSoldier } from './soldier.js';
import { mood } from './soldier-watch.js';
import { createTricks } from './tricks.js';

const MAX_TROJANS = 28, MAX_GREEKS = 36;
const WINCH_TIME = 6, WAVE_EVERY = 4, WAVE_MAX = 24;
const STAGES = ['horse', 'scout', 'sneak', 'back', 'gate', 'streets', 'market', 'court', 'free'], atWar = name => STAGES.indexOf(name) >= STAGES.indexOf('streets');
const NIGHT = ['scout', 'sneak', 'back', 'gate'], ARROWS = 4;   // scout: to the gate, where the guards talk about the handle; sneak: to the market for it; back: to the gate with it
// What the two men at the gate say. Once the second line is spoken Odysseus knows enough.
const TALK = [
  ['A guard at the gate', 'The captain has taken the handle off the winch. Nobody can open this gate tonight, not even us.', 5.5],
  ['The other guard', 'I know. He wears it on his belt. He is up in the market, in the north of the city, drinking with his friends.', 6],
  ['A guard at the gate', 'The whole city is drinking tonight, and we stand here with dry mouths.', 5],
  ['The other guard', 'If somebody put a jar of wine in front of me now, I would not ask who brought it.', 5.5],
];
const START = { // where the player stands when a stage is entered directly (after a death or from the sandbox)
  scout: { x: 0, z: 9, yaw: 0 }, sneak: { x: 20, z: 57.5, yaw: -Math.PI / 2 }, back: { x: -28.5, z: -81.5, yaw: -Math.PI / 2 }, gate: { x: 20, z: 57.5, yaw: -Math.PI / 2 }, streets: { x: 0, z: 30, yaw: Math.PI },
  market: { x: 0, z: -54, yaw: Math.PI }, court: { x: 0, z: -94, yaw: Math.PI }, free: { x: 0, z: -64, yaw: Math.PI },
};
const FIRE = { horse: 0, scout: 0, sneak: 0, back: 0, gate: 0, streets: 1, market: 2, court: 2, free: 2 };
// The men who came in the horse with him. The old stories know what became of most of them, so those draw back before they are killed.
// The other three may fall, each in his own part of the battle; whoever has fallen does not come back after a retry.
const HORSE_MEN = [
  { name: 'Menelaus', role: 'menelaus', seed: 18 }, { name: 'Anticlus', role: 'swordsman', seed: 25, fate: 'falls', stage: 'market', after: 22, words: 'It was her voice, Odysseus. I only wanted to go home to her.' },
  { name: 'Epeius', role: 'spearman', seed: 11, fate: 'lives' }, { name: 'Diomedes', role: 'spearman', seed: 32, fate: 'lives' }, { name: 'Neoptolemus', role: 'swordsman', seed: 39, fate: 'lives' }, { name: 'Teucer', role: 'archer', seed: 46, fate: 'lives' },
];
const LATER_MEN = [ // they lay further back in the horse, and join him when the gate is open
  { name: 'Eurydamas', role: 'spearman', seed: 53, fate: 'falls', stage: 'streets', after: 35, words: 'Tell my father that I was in the horse.' },
  { name: 'Cyanippus', role: 'swordsman', seed: 60, fate: 'falls', stage: 'court', after: 12, words: 'Is it over? Did we win?' },
];
const KNOWN = HORSE_MEN.concat(LATER_MEN);

/** where the townspeople lie whom the army has met before the player comes: x, z, how many, radius */
const DEAD = [[0, -26, 4, 5], [-20, -40, 5, 6], [20, -40, 5, 6], [0, -50, 4, 4], [-10, -70, 7, 8], [10, -76, 7, 8], [0, -88, 5, 6], [0, -104, 7, 7], [0, -117, 6, 7]];
const ROLES = ['spearman', 'swordsman', 'spearman', 'archer', 'swordsman'];
const SPOTS = [[0, 76], [0, 50], [0, 30], [-14, 8], [14, 8], [0, -24], [-33, -8], [33, -8], [-33, -30], [33, -30], [0, -40], [-33, 20], [28, 20], [-33, 48], [28, 48], [-20, 59], [18, 57], [-20, 36], [16, 45], [-33, -80], [33, -80], [0, -96]];

export function createTroyGame({ army = null, scene, world, city, atmosphere, horse, nav, combat, missiles, villagers, intro, events, input, hero, hud, camera }) {
  const trojans = [], greeks = [], marker = new THREE.Vector3(), ctx = { hero, trojans, greeks, frozen: false, alarm: false, war: false, army }, queue = [];
  const tricks = createTricks({ scene, world, camera, events, input, hero, trojans, nav });
  let captain = null, missT = -1, warned = false, found = 0, hintT = 6, talkers = [], line = 0, lineT = 0, half = false; const told = new Set();
  const fallen = new Set(); let greekDead = 0;
  let clock = 0, litterT = 0, litterDark = false, townDead = 0, townByHero = 0, pleas = 0, pleaAt = 0, bossHp = 1e9, slain = 0, slainStage = '', seed = 1, stage = 'horse', time = 0, groups = [], gateOpen = 0, gateWant = 0, winch = 0, waveT = 0, floodT = 0, turning = false, quarry = null, helpT = 0, boss = null, won = false, total = 0;

  const game = {
    levelId: 'troy', wave: 0, mode: 'title', slowmo: false, spear: null, trojans, greeks,
    get stage() { return stage; },
    get alarm() { return ctx.alarm; }, get war() { return ctx.war; },
    get stealth() { return !ctx.alarm && NIGHT.includes(stage); }, tricks,
    /** How easily he is seen right now, 0..1. */
    get exposure() { if (hero.sneaking && lightAt(hero.position.x, hero.position.z) < 0.25 && Math.hypot(hero.velocity.x, hero.velocity.z) < 0.3) return 0.02; return Math.min(1, lightAt(hero.position.x, hero.position.z) * (hero.sneaking ? 0.6 : 1) + (hero.sneaking ? 0 : 0.15) + Math.min(0.25, hero.noise / 48)); },
    get takedownTarget() { return quarry; },
    begin() { enter('horse', true); },
    restart() { enter(stage === 'horse' ? 'scout' : stage, true); },
    update,
    sandbox: {
      aiFrozen: false,
      spawn(role) { const p = around(9, 16); return addTrojan(role, p.x, p.z, {}, true)?.order({ type: 'attack' }); },
      spawnGreek() { const p = around(4, 8); return addGreek(['spearman', 'swordsman', 'archer'][seed % 3], p.x, p.z, true); },
      spawnVillagers() { villagers.spawn(5, { near: hero.position, r: 20 }); },
      clearEnemies() { for (const s of trojans) s.dispose(); trojans.length = 0; missiles.clear(); },
      heal() { hero.heal(hero.maxHp); hero.wine = hero.maxWine; hero.arrows = hero.maxArrows; },
      toggleGod() { hero.god = !hero.god; return hero.god; },
      toggleArrows() { hero.infiniteArrows = !hero.infiniteArrows; return hero.infiniteArrows; },
      toggleSlowmo() { game.slowmo = !game.slowmo; return game.slowmo; },
      toggleAI() { game.sandbox.aiFrozen = !game.sandbox.aiFrozen; return game.sandbox.aiFrozen; },
      gotoStage(name) { if (STAGES.includes(name)) enter(name, true); },
    },
  };
  addProgress(game, hero, events, { heal: 0.3, damage: 0.06 });

  // ---- people
  function add(list, faction, role, x, z, opts) {
    const s = createSoldier({ scene, world, combat, events, missiles, nav, faction, role, x, z, yaw: opts.yaw ?? 0, seed: opts.seed ?? seed++, asleep: !!opts.asleep, name: opts.name, fate: opts.fate });
    list.push(s); return s;
  }
  function addTrojan(role, x, z, opts = {}, tell = false) {
    if (trojans.filter(s => s.alive).length >= MAX_TROJANS) { if (tell) events.emit('ui:toast', { text: `There is room for ${MAX_TROJANS} Trojans at a time.` }); return null; }
    const s = add(trojans, 'trojan', role, x, z, opts); if (opts.order) s.order(opts.order); return s;
  }
  function addGreek(role, x, z, tell = false, yaw = 0, name = undefined) {
    if (greeks.filter(s => s.alive).length >= MAX_GREEKS) { if (tell) events.emit('ui:toast', { text: `There is room for ${MAX_GREEKS} Greeks beside you.` }); return null; }
    const s = add(greeks, 'greek', role, x, z, { yaw, name }); s.order({ type: !ctx.war || name || seed % 3 === 0 ? 'follow' : 'attack' }); return s;
  }
  function addKnown(name, x, z, yaw = 0) {
    const k = KNOWN.find(k => k.name === name); if (!k || fallen.has(name) || greeks.some(g => g.alive && g.name === name)) return null;
    const s = add(greeks, 'greek', k.role, x, z, { yaw, name, seed: k.seed, fate: k.fate }); s.order({ type: 'follow' }); return s;
  }
  const open = (x, z) => world.isWalkable(x, z) && world.isWalkable(x + 0.6, z) && world.isWalkable(x - 0.6, z) && world.isWalkable(x, z + 0.6) && world.isWalkable(x, z - 0.6)
    && !world.colliders.some(c => c.top > heightAt(x, z) + 0.5 && Math.abs(c.x - x) < (c.r ?? Math.max(c.hx, c.hz)) + 0.6 && Math.abs(c.z - z) < (c.r ?? Math.max(c.hx, c.hz)) + 0.6 && (c.r || c.hx < 5 && c.hz < 5));
  function near(x, z, r) { for (let i = 0; i < 40; i++) { const a = Math.random() * 6.283, d = Math.sqrt(Math.random()) * r, px = x + Math.sin(a) * d, pz = z + Math.cos(a) * d; if (open(px, pz)) return { x: px, z: pz }; } return { x, z }; }
  function around(r0, r1) { // in front of the hero if there is room
    for (let i = 0; i < 40; i++) { const a = hero.yaw + (Math.random() - 0.5) * (i < 20 ? 1.4 : 6.3), d = r0 + Math.random() * (r1 - r0), x = hero.position.x + Math.sin(a) * d, z = hero.position.z + Math.cos(a) * d; if (open(x, z)) return { x, z }; }
    return { x: hero.position.x, z: hero.position.z };
  }
  /** A place to enter the fight from: near the player, but not before his eyes. */
  function unseenSpot(min, max, ok = () => true) {
    const c = [];
    for (const [x, z] of SPOTS) {
      if (!world.isWalkable(x, z) || !ok(x, z)) continue;
      const dx = x - hero.position.x, dz = z - hero.position.z, d = Math.hypot(dx, dz);
      if (d < min || d > max || (d < 45 && (dx * Math.sin(hero.cameraYaw) + dz * Math.cos(hero.cameraYaw)) / d > 0.45)) continue;
      c.push({ x, z, d });
    }
    c.sort((a, b) => a.d - b.d); return c.length ? c[Math.random() * Math.min(3, c.length) | 0] : null;
  }
  /** Men enter two per frame, so that a crowd does not make the picture stop. */
  function runQueue() { for (let i = 0; i < 2 && queue.length; i++) queue.shift()(); }

  /** A group appears when `when` says so; its men hold their ground until they see someone, unless `charge`. */
  function group(roles, x, z, r, { when = null, charge = false, asleep = false, yaw = 0, must = true } = {}) { groups.push({ roles, x, z, r, when, charge, asleep, yaw, must, men: null }); if (must) total += roles.length; }
  function runGroups() {
    for (const g of groups) {
      if (g.men || (g.when && !g.when())) continue;
      if (trojans.filter(s => s.alive).length + g.roles.length > MAX_TROJANS) continue;
      g.men = g.roles.map(role => { const p = near(g.x, g.z, g.r); return addTrojan(role, p.x, p.z, { yaw: g.yaw, asleep: g.asleep, order: g.asleep ? null : g.charge ? { type: 'attack' } : { type: 'hold', x: p.x, z: p.z, r: 14 } }); }).filter(Boolean);
    }
  }
  const standing = () => trojans.filter(s => s.alive).length;
  const left = () => { let n = 0; for (const g of groups) if (g.must) n += g.men ? g.men.filter(s => s.alive).length : g.roles.length; return n; };

  function clear() {
    bossHp = boss ? boss.hp : 1e9;
    for (const l of [trojans, greeks]) { for (const s of l) s.dispose(); l.length = 0; }
    villagers.clear(); missiles.clear(); combat.clear(); groups = []; queue.length = 0; boss = null; quarry = null;
  }

  // ---- stages
  function enter(name, fresh = false) {
    if (fresh && intro.active) intro.skip();   // first: this runs the end of the crawl, which enters the sneaking stage
    if (fresh) hud.subtitle?.(null);           // nobody's last words carry over into another scene
    const before = stage; stage = name; time = 0; groups = []; total = 0; winch = 0; helpT = 6; floodT = 2;
    hud.showPrompt?.(null);
    if (fresh) {
      clear(); ctx.alarm = ctx.war = atWar(name); waveT = 0; won = name === 'free' && won;
      gateWant = gateOpen = atWar(name) ? 1 : 0; if (gateWant) world.openGate(); else world.closeGate(); nav.refresh?.(); city.setGate(gateOpen);
      if (name === 'horse') {
        townDead = townByHero = greekDead = 0; fallen.clear(); told.clear();
        atmosphere.setStage(0, true); setObjective(null); hud.setMode?.('intro');
        intro.start(() => { for (const m of intro.men || []) addKnown(m.name, m.x, m.z, m.yaw); if (!greeks.length) menAtHorse(); enter('scout'); });
        return;
      }
      if (before !== name) half = false; const s = name === 'sneak' && half ? START.scout : START[name]; hero.respawn(s); horse.setInteriorVisible(false); horse.setExteriorVisible(true); horse.setHatch(1); atmosphere.setInside(false, true); hud.setMode?.('play');
      if (!gateWant) menAtHorse(); else for (const k of KNOWN) { const p = near(s.x, s.z - 5, 4); addKnown(k.name, p.x, p.z, s.yaw); }
      if (gateWant) for (let i = 0; i < 16; i++) queue.push(() => { const p = near(s.x, s.z + (i % 2 ? -7 : 4), 4); addGreek(ROLES[i % 5], p.x, p.z, false, s.yaw); });
    } else hud.setMode?.('play');
    atmosphere.setStage(FIRE[name], fresh); events.emit('troy:stage', { stage: FIRE[name], name });
    const Z = () => hero.position.z;

    if (NIGHT.includes(name)) {
      if (fresh || name === 'scout') {
        tricks.reset(); hero.arrows = Math.min(hero.arrows, ARROWS); captain = null; missT = -1; warned = false; found = 0; mood.wary = 0; hintT = 7; talkers = []; line = 0; lineT = 1.5; half = half && fresh;
        for (const g of greeks) g.order({ type: 'hide', x: g.position.x, z: g.position.z });
        for (const q of SENTRIES) { const t = name === 'scout' && q.talk, [x, z, yaw] = t || [q.x, q.z, q.yaw], s = addTrojan(q.role, x, z, { yaw, asleep: q.asleep, order: q.asleep ? null : { type: 'sentry', x, z, yaw } }); if (s) { s.back = q.back; if (t) talkers.push({ s, q }); } }
        for (const q of PATROLS) { const s = patrol(q); if (q.keeper && s) { captain = s; tricks.giveTo(s); } }
        if (name === 'back' || name === 'gate') { tricks.give('mine'); warn(true); }
        villagers.setCalm?.(true); army?.gather(true);
      }
      if (name === 'scout') hud.subtitle?.({ who: 'Menelaus', text: 'The army is waiting outside the walls. Go to the great gate and open it for them, Odysseus. One man alone may get there unseen.', time: 8 });
    } else {
      villagers.setCalm?.(false); villagers.setDensity?.(name === 'court' ? 0.35 : name === 'free' ? 0.6 : 1);
      if (fresh) { army?.charge(); army?.setAmount(name === 'streets' ? 1 : 0.4); }
    }
    if (name === 'streets') {
      group(['spearman', 'swordsman', 'spearman', 'archer', 'swordsman', 'captain', 'spearman', 'archer'], 0, -6, 6, { when: () => time > 3, charge: true });
      group(['spearman', 'spearman', 'archer', 'swordsman', 'spearman', 'captain', 'swordsman', 'archer'], 0, -33, 4, { when: () => Z() < 18 });
      group(['swordsman', 'swordsman', 'spearman', 'spearman'], -28, -40, 2, { when: () => Z() < -24, charge: true });
      group(['spearman', 'archer', 'swordsman', 'swordsman'], 28, -40, 2, { when: () => Z() < -26, charge: true });
      group(['captain', 'spearman', 'archer', 'swordsman', 'spearman', 'spearman'], 0, -53, 3, { when: () => Z() < -18 });
    } else if (name === 'market') {
      group(['spearman', 'swordsman', 'archer', 'spearman', 'swordsman', 'archer', 'captain', 'spearman', 'swordsman', 'spearman', 'swordsman', 'archer'], 0, -82, 9);
      group(['captain', 'swordsman', 'swordsman', 'spearman', 'spearman', 'archer', 'spearman', 'swordsman'], -31, -78, 2.5, { when: () => time > 10 && standing() < 9, charge: true });
      group(['captain', 'spearman', 'archer', 'spearman', 'swordsman', 'swordsman', 'spearman', 'archer'], 33, -78, 2.5, { when: () => time > 25 && standing() < 9, charge: true });
    } else if (name === 'court') {
      if (!greeks.some(g => g.alive && g.role === 'menelaus')) { const p = near(hero.position.x, hero.position.z + 5, 3); addKnown('Menelaus', p.x, p.z, Math.PI); }
      group(['spearman', 'spearman', 'archer', 'swordsman', 'captain', 'swordsman', 'spearman', 'archer'], 0, -118, 6, { when: () => Z() < -84 || fresh });
      const p = { x: 0, z: -138 }; boss = addTrojan('deiphobus', p.x, p.z, { order: { type: 'hold', x: p.x, z: p.z, r: 16 } });
      if (boss && slainStage === name) boss.hp = Math.min(boss.maxHp, bossHp + boss.maxHp * 0.15); // he keeps most of his wounds from the last try
    }
    if (slainStage !== name) { slainStage = name; slain = 0; }
    else { // the army has fought on while he lay there: those already beaten stay beaten
      let gone = slain;
      for (const q of groups) { const k = Math.min(gone, q.roles.length - 1); if (k > 0) { q.roles = q.roles.slice(k); gone -= k; } }
    }
    litterDark = fresh; litterT = ctx.war ? (fresh ? 0.01 : name === 'streets' ? 14 : 0) : 0;
    runGroups();
    if (fresh && before !== name && name !== 'free') hero.lockTarget = null;
  }
  function patrol(q) { const s = addTrojan(q.role, q.points[0][0], q.points[0][1], { order: { type: 'patrol', points: q.points, loop: q.loop, wait: q.wait, torch: !q.keeper } }); return s; }
  /** The watch learns that the handle is gone: men look the other way now, and more of them walk about. */
  function warn(quiet = false) {
    warned = true; missT = -1; mood.wary = Math.max(mood.wary, 1);
    for (const s of trojans) if (s.alive && s.post && s.back !== undefined) s.order({ type: 'sentry', x: s.post.x, z: s.post.z, yaw: s.back });
    for (const q of SEARCHERS) { const far = [...q.points].sort((a, b) => Math.hypot(b[0] - hero.position.x, b[1] - hero.position.z) - Math.hypot(a[0] - hero.position.x, a[1] - hero.position.z))[0]; const s = addTrojan(q.role, far[0], far[1], { order: { type: 'patrol', points: q.points, loop: q.loop, wait: q.wait } }); }
    const up = captain && captain.alive && !captain.asleep; if (up) captain.order({ type: 'patrol', points: [[0, -66], [-4, -45], [0, -24]], loop: false, wait: 4 });
    if (!quiet) hud.subtitle?.({ who: up ? 'The captain of the watch' : 'A Trojan guard', text: up ? 'The handle is gone! Somebody took it from my belt. Search the streets!' : 'Where is the captain? And where is the handle of the gate? Search the streets!', time: 6 });
  }
  /** Odysseus thinks: each trick is explained once, where it is of use. */
  function think(dt) {
    if ((hintT -= dt) > 0) return; hintT = 0.5; const p = hero.position, say = (key, text, time = 7) => { told.add(key); hintT = time + 4; hud.subtitle?.({ who: 'Odysseus', text, time }); return true; };
    const awake = trojans.filter(s => s.alive && !s.asleep && s.mind === 'calm').map(s => ({ s, d: Math.hypot(s.position.x - p.x, s.position.z - p.z) })).filter(o => o.d < 20 && villagers.sight(o.s.position.x, o.s.position.z));
    if (!told.has('still') && awake.some(o => o.s.orderType === 'patrol' && o.d < 15)) return say('still', 'A torch. If I crouch against a dark wall and do not move, he will walk past me.');
    if (!told.has('pair') && awake.some(a => a.s.post && awake.some(b => b.s !== a.s && b.s.post && Math.hypot(a.s.position.x - b.s.position.x, a.s.position.z - b.s.position.z) < 7))) return say('pair', 'Two together. If I take one, the other will see it. But I have wine. T puts a jar down where they can see it, and two men will share it.', 9);
    if (!told.has('lamp') && tricks.lamps.some(l => l.lit && Math.hypot(l.x - p.x, l.z - p.z) < 9) && awake.length) return say('lamp', 'In the dark they see almost nothing. I can put a lamp out with my hand, or with an arrow. Someone will come to light it again.');
    if (!told.has('body') && trojans.some(s => !s.alive && !s.removed && Math.hypot(s.position.x - p.x, s.position.z - p.z) < 4)) return say('body', 'If they find him, they will search. I should drag him into the dark.', 5);
    if (!told.has('captain') && captain?.alive && captain.holds && awake.some(o => o.s === captain)) return say('captain', stage === 'scout' ? 'That is the captain of the watch. He wears the handle of a winch on his belt. I could take it from behind without killing him.' : 'That is the captain, and there is the handle. He does not sit still: he walks round the market. I could take it from behind without killing him.', 8);
  }
  /** The two men at the gate talk while Odysseus is near enough to hear them. */
  function overhear(dt) {
    const p = hero.position, [a, b] = talkers; if (!a || !b) return;
    const fine = ({ s }) => s.alive && !s.asleep && s.mind === 'calm' && !s.busy, gone = ({ s }) => !s.alive || s.asleep;
    if (gone(a) || gone(b)) { if (line >= 2) learn(); return; }
    if (Math.hypot(p.x - 2, p.z - 60.4) > 19 || !fine(a) || !fine(b)) { if (line && lineT < 1) lineT = 1; return; }
    hintT = Math.max(hintT, 2); if ((lineT -= dt) > 0) return;
    if (line === TALK.length) return learn();
    const [who, text, time] = TALK[line++]; lineT = time + 0.4; hud.subtitle?.({ who, text, time });
  }
  /** Now he knows where the handle is. */
  function learn() {
    for (const { s, q } of talkers) if (s.alive && !s.asleep && s.post) s.order({ type: 'sentry', x: q.x, z: q.z, yaw: q.yaw }); const heard = line === TALK.length; talkers = []; enter('sneak');
    if (heard) { told.add('pair'); hintT = 12; hud.subtitle?.({ who: 'Odysseus', text: 'The captain has the handle. And these men want wine. I have some with me: T puts a jar down where a guard can see it.', time: 8 }); }
  }
  function menAtHorse() { for (const k of HORSE_MEN) { const p = near(0, 4, 3); addKnown(k.name, p.x, p.z); } }

  let shown = '';
  function setObjective(title, detail = '', at = null, progress = null) {
    const key = `${title}|${detail}|${progress === null ? '' : Math.round(progress * 40)}`;
    if (key !== shown) { shown = key; hud.setObjective?.(title ? { title, detail, progress } : null); }
    if (at) { marker.set(at.x, heightAt(at.x, at.z) + 2.4, at.z); hud.setMarker?.(marker); } else hud.setMarker?.(null);
  }
  const rest = jars => { hero.wine = Math.min(hero.maxWine, hero.wine + jars); hero.arrows = Math.min(hero.maxArrows, hero.arrows + 15); };
  const men = n => `${n} ${n === 1 ? 'man' : 'men'} left`;

  function direct(dt) {
    const p = hero.position, n = left(), done = total ? 1 - n / total : null;
    if (NIGHT.includes(stage)) {
      const w = GATE.winch, d = Math.hypot(p.x - w.x, p.z - w.z), mine = tricks.handle === 'mine'; turning = false;
      if (!ctx.alarm) { if (stage === 'scout') overhear(dt); if (stage === 'sneak' && p.z < 12) half = true; think(dt); if (missT > 0 && (missT -= dt) <= 0 && !warned) warn(); }
      if (stage === 'back' && d < 15 && !ctx.alarm) { stage = 'gate'; events.emit('troy:stage', { stage: 0, name: 'gate' }); }
      if (ctx.alarm && stage === 'scout') setObjective('The city is awake', 'There are far too many of them for one man.', null);
      else if (ctx.alarm && !mine) setObjective('The city is awake', 'The gate cannot be opened without the handle of the winch, and the captain still has it.', null);
      else if (ctx.alarm) setObjective('The city is awake. Open the gate!', 'They will not stop coming. Only the army outside can save you.', w);
      else if (stage === 'gate') setObjective('Open the Scaean Gate', 'Deal with the guards first. The winch beside the gate is slow and loud.', w);
      else if (stage === 'back') setObjective('Bring the handle to the Scaean Gate', warned ? 'They know that the handle is gone, and they are searching the streets.' : 'It is the great south gate of Troy, behind the square where the horse stands.', PLACES.gate);
      else if (tricks.handle === 'ground') setObjective('Take the handle of the winch', 'It lies beside the captain.', captain?.position || PLACES.market);
      else if (stage === 'scout') {
        const talk = talkers.length === 2 && talkers.every(t => t.s.alive && !t.s.asleep), close = Math.hypot(p.x - 2, p.z - 60.4) < 34;
        setObjective(close && talk ? 'Listen to the guards' : 'Go to the Scaean Gate', close && talk ? 'Two men are talking in front of the gate. Stay hidden and get close enough to hear them.' : close ? 'The winch beside the gate lifts the bar.' : 'It is the great south gate of Troy, at the end of the street in front of you. Press C to crouch, and keep to the dark.', close ? w : PLACES.gate);
      }
      else setObjective('Steal the handle of the winch', 'The captain of the watch wears it on his belt. He is in the market, in the north of the city.', captain && Math.hypot(captain.position.x - p.x, captain.position.z - p.z) < 26 ? captain.position : PLACES.market);
      if (d < 3 && stage === 'scout' && !ctx.alarm && !quarry) { // nobody left who could tell him: he works it out
        hud.showPrompt?.({ key: 'E', text: 'Look at the winch' });
        if (input.pressed('interact') && hero.alive) { learn(); hud.subtitle?.({ who: 'Odysseus', text: 'The handle has been taken away. The captain of the watch will have it with him, and the captains are feasting in the market, in the north of the city.', time: 8 }); hintT = 12; }
      } else if (d < 3 && !mine && !ctx.alarm && !quarry) hud.showPrompt?.({ key: 'E', text: 'The winch has no handle' });
      else if (d < 3 && mine && hero.alive && !quarry) {
        turning = input.held('interact') && !hero.action; winch = Math.max(0, winch + (turning ? dt / WINCH_TIME : -dt / 6));
        hud.showPrompt?.({ key: 'E', text: 'Hold to turn the winch', progress: winch });
        if (turning) hero.noise = Math.max(hero.noise, 7);
        if (winch >= 1) return openGate();
      } else { winch = Math.max(0, winch - dt / 2); hud.showPrompt?.(quarry ? { key: 'E', text: quarry.villager ? 'Kill silently' : quarry.mind === 'asleep' ? 'Kill him in his sleep' : 'Take him down silently' } : tricks.prompt); }
      if (ctx.alarm && (waveT -= dt) <= 0) wave();
    } else if (stage === 'streets') {
      setObjective('Fight your way up the main street', `The market is at the far end. ${men(n)}.`, p.z < -40 && n ? trojans.find(s => s.alive)?.position : p.z > -20 ? { x: 0, z: -30 } : PLACES.market, done);
      if (n < 5 && p.z < -56 || n === 0) { rest(1); enter('market'); }
    } else if (stage === 'market') {
      setObjective('Take the market', `${men(n)}.`, n < 4 ? trojans.find(s => s.alive)?.position : PLACES.market, done);
      if (n === 0) { rest(2); enter('court'); }
    } else if (stage === 'court') {
      const met = boss && (boss.hp < boss.maxHp || p.z < -108);
      setObjective(met ? 'Defeat Deiphobus' : 'Go up to the house of Deiphobus', met ? 'He is a prince of Troy, a brother of Hector and Paris. Menelaus is with you.' : 'He is a prince of Troy, and he now leads its defence.', met ? null : { x: 0, z: -114 });
      if (boss && !boss.alive && !won) win();
    } else if (stage === 'free') setObjective('Troy has fallen', 'Walk the city, or press Tab to add more people to the fight.');
  }
  function wave() { // the whole city comes: without end, from every side
    waveT = WAVE_EVERY; const n = Math.min(4, WAVE_MAX - standing());
    for (let i = 0; i < n; i++) queue.push(() => { const q = unseenSpot(15, 60, (x, z) => z < 70); if (!q) return; const p = near(q.x, q.z, 2); addTrojan(ROLES[seed % 5], p.x, p.z, { order: { type: 'attack' } }); });
  }
  function raiseAlarm() {
    if (ctx.alarm || stage === 'horse') return;
    hud.subtitle?.(null); ctx.alarm = true; waveT = 1.5; hero.setSneak(false); villagers.setCalm?.(false); villagers.setDensity?.(0.5);
    for (const s of trojans) if (s.alive) s.order({ type: 'attack' });
    for (const g of greeks) if (g.alive) g.order({ type: 'hold', x: g.position.x, z: g.position.z, r: 14 });
  }
  function openGate() {
    tricks.give('winch'); hero.arrows = hero.maxArrows; hud.showPrompt?.(null); world.openGate(); nav.refresh?.(); gateWant = 1; events.emit('troy:gate', {}); atmosphere.flash?.();
    hud.subtitle?.({ who: 'Menelaus', text: 'The gate is open. Here comes the army! Now, up through the city, to the house of Deiphobus.', time: 6 });
    ctx.alarm = ctx.war = true; events.emit('troy:army', {}); army?.setAmount(1); army?.charge(); queue.length = 0;
    for (const k of LATER_MEN) { const p = near(0, 4, 3); addKnown(k.name, p.x, p.z, 0); }
    for (const g of greeks) if (g.alive) g.order({ type: 'follow' });
    for (const s of trojans) if (s.alive) s.order({ type: 'attack' });
    for (let i = 0; i < 24; i++) queue.push(() => addGreek(ROLES[i % 5], (i % 4 - 1.5) * 1.7, 75 + (i / 4 | 0) * 2.4, false, Math.PI));
    enter('streets');
  }
  let winT = -1;
  function win() { won = true; winT = 3.5; for (const s of trojans) if (s.alive && s !== boss) s.takeHit?.({ damage: 9999, poise: 0, part: 'torso', point: s.position.clone(), dir: new THREE.Vector3(0, 0, 1), weapon: 'ai', attack: 'yield', by: null }); }

  function helpArrives(dt) { // the army keeps coming through the open gate
    if (!ctx.war || (helpT -= dt) > 0) return; helpT = 5;
    if (greeks.filter(s => s.alive).length + queue.length >= (stage === 'court' ? 12 : 22)) return;
    const q = unseenSpot(20, 400, (x, z) => z > hero.position.z - 12);
    if (q) for (let i = 0; i < 4; i++) queue.push(() => { const p = near(q.x, q.z, 2.5); addGreek(ROLES[seed % 5], p.x, p.z); });
  }
  function crowd(dt) { // families run out of their houses in front of the player
    if (!ctx.war || stage === 'court' || (floodT -= dt) > 0) return; floodT = 14;
    const a = stage === 'free' ? hero.yaw : Math.PI; villagers.flood?.({ ahead: { x: hero.position.x + Math.sin(a) * 24, z: hero.position.z + Math.cos(a) * 24 }, r: 14, n: 12 });
  }

  function update(dt) {
    time += dt; ctx.frozen = game.sandbox.aiFrozen;
    if (gateOpen !== gateWant) { gateOpen = Math.abs(gateWant - gateOpen) < 0.003 ? gateWant : damp(gateOpen, gateWant, 1.3, dt); city.setGate(gateOpen); }
    if (stage !== 'horse') {
      if (litterT > 0 && (litterT -= dt) <= 0) villagers.litter(DEAD.filter(([, z]) => stage === 'court' ? z < -84 : stage === 'market' ? z < -60 : true), litterDark, nav.isOpen);
      runQueue(); quarry = ctx.war ? null : hero.takedownTarget(); tricks.update(dt, game.stealth, quarry);
      if (hero.alive) { runGroups(); direct(dt); losses(); helpArrives(dt); crowd(dt); }
      if (winT > 0 && (winT -= dt) <= 0) {
        hud.showVictory?.({ title: 'Troy has fallen', text: 'After ten years the war is over, and the city is burning. Most of those who died tonight never held a weapon. ' + (fallen.has('Anticlus') ? 'Anticlus, whose voice you held back in the horse, will not go home to his wife. ' : '') + 'Years from now a singer will sing of this night, and Odysseus will weep like a woman whose husband was killed in front of his own city.',
          stats: [['Trojan soldiers you defeated', game.kills], ['Greeks who were killed', greekDead], ...(fallen.size ? [['Men from the horse who were killed', [...fallen].join(', ')]] : []), ['Townspeople killed by the Greeks', townDead], ['Townspeople killed by you', townByHero], ['Level', game.level]], onContinue: () => { enter('free'); events.emit('game:resume', {}); }, onLeave: () => location.reload() });
        events.emit('game:victory', {});
      }
    }
    ctx.foes = army?.fighters.length ? greeks.concat(army.fighters) : greeks; ctx.victims = villagers.list;
    for (const s of trojans) s.update(dt, ctx);
    for (const s of greeks) s.update(dt, ctx);
    for (const l of [trojans, greeks]) for (let i = l.length - 1; i >= 0; i--) if (l[i].removed) { l[i].dispose(); l.splice(i, 1); }
    army?.update(dt, clock += dt, hero.position);
    missiles.update(dt, ctx); villagers.update(dt, ctx);
    game.spear = combat.spear && combat.spear.state === 'stuck' ? combat.spear : null;
  }

  events.on('giant:died', ({ giant, byHero }) => { if (ctx.war && hero.alive) slain++; if (byHero === false || won) return; game.kills++; game.gainKleos(SOLDIERS[giant.role]?.kleos ?? 8); });
  events.on('troy:reinforce', ({ x, z, n }) => { for (let i = 0; i < n; i++) { const p = near(x + (i % 2 ? 12 : -12), z, 3); addTrojan(i % 2 ? 'spearman' : 'swordsman', p.x, p.z, { order: { type: 'attack' } }); } });
  events.on('troy:alarm', raiseAlarm);
  events.on('troy:handle', () => { if (!['scout', 'sneak'].includes(stage) || ctx.alarm) return; talkers = []; enter('back'); missT = captain?.alive && !captain.asleep ? 28 : 75; events.emit('ui:toast', { text: 'You have the handle of the winch.' }); });
  events.on('soldier:body', ({ soldier }) => {
    if (ctx.alarm || !game.stealth) return; found++; mood.wary = Math.min(2, mood.wary + 0.5);
    if (found >= 3) { events.emit('ui:toast', { text: 'They have found three dead men.' }); events.emit('troy:alarm', { soldier }); return; }
    events.emit('ui:toast', { text: found === 1 ? 'They have found a dead man. They are searching for you.' : 'They have found a second dead man. One more will wake the city.' });
    for (const s of trojans) if (s !== soldier && s.orderType === 'patrol' && Math.hypot(s.position.x - soldier.position.x, s.position.z - soldier.position.z) < 26) s.suspect(soldier.position.x, soldier.position.z, 0.45, { long: 1 });
  });
  events.on('soldier:bronze', () => { if (game.stealth && !told.has('bronze')) { told.add('bronze'); events.emit('ui:toast', { text: 'His armour stopped the arrow. Only a shot from behind can kill him.' }); } });
  events.on('wine:drunk', ({ soldier: s, friend }) => { if (ctx.alarm || Math.hypot(s.position.x - hero.position.x, s.position.z - hero.position.z) > 25) return; hintT = Math.max(hintT, 6); hud.subtitle?.({ who: 'A Trojan guard', text: friend ? 'Look, somebody has left us wine! Come and have some. Nobody will know.' : 'Wine! Somebody has forgotten a whole jar. It would be a pity to waste it.', time: 5 }); });
  // what is done to the people of the city is counted, and told at the end
  events.on('villager:died', ({ byHero }) => { townDead++; if (byHero) townByHero++; });
  events.on('army:died', () => greekDead++);
  events.on('greek:died', ({ soldier: g }) => {
    greekDead++; const k = KNOWN.find(k => k.name === g.name); if (!k) return;
    fallen.add(k.name); pleaAt = Math.max(pleaAt, clock + 14); hud.subtitle?.({ who: k.name, text: k.words, time: 6 }); events.emit('ui:toast', { text: `${k.name} has been killed.` });
  });
  /** Whose hour has come, and how many dead companions may lie in the streets. */
  function losses() {
    for (const g of greeks) if (g.fate === 'falls' && g.alive && !g.due && ctx.war) { const k = KNOWN.find(k => k.name === g.name), a = STAGES.indexOf(stage), b = STAGES.indexOf(k.stage); g.due = !won && (a > b && time > 4 || a === b && time > k.after); }
    let n = 0; for (let i = greeks.length - 1; i >= 0; i--) { const g = greeks[i]; if (!g.alive && !g.known && g.rest > 10 && ++n > 14) g.rest = 0; }
  }
  const PLEAS = ['Please. We have done nothing to you.', 'My sons are already dead. What more do you want?', 'We gave thanks tonight. We thought the war was over.', 'Is this what you waited ten years for?', 'I have a daughter at home. Let me go to her.', 'You have taken the city. Why are they still killing us?'];
  const WHO = { woman: 'A woman of Troy', man: 'A man of Troy', elder: 'An old Trojan' };
  events.on('villager:plead', ({ villager }) => { if (!ctx.war || clock < pleaAt || stage === 'court') return; pleaAt = clock + 22; hud.subtitle?.({ who: WHO[villager.kind] || WHO.man, text: PLEAS[pleas++ % PLEAS.length], time: 4.5 }); });
  return game;
}
