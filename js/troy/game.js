// The story of the night Troy fell: stages, objectives, who appears where. Owns the lists of soldiers.
import * as THREE from 'three';
import { HERO, SOLDIERS } from '../core/config.js';
import { damp } from '../core/physics.js';
import { addProgress } from '../progress.js';
import { GATE, PLACES, heightAt } from './layout.js';
import { createSoldier } from './soldier.js';

const MAX_TROJANS = 15, MAX_GREEKS = 9;
const STAGES = ['horse', 'agora', 'gate', 'streets', 'market', 'court', 'free'];
const START = { // where the player stands when a stage is entered directly (after a death or from the sandbox)
  agora: { x: 0, z: 11.5, yaw: 0 }, gate: { x: 0, z: 17, yaw: 0 }, streets: { x: 0, z: 14, yaw: Math.PI },
  market: { x: 0, z: -54, yaw: Math.PI }, court: { x: 0, z: -94, yaw: Math.PI }, free: { x: 0, z: -64, yaw: Math.PI },
};
const FIRE = { horse: 0, agora: 0, gate: 0, streets: 1, market: 2, court: 2, free: 2 };
const HORSE_MEN = ['menelaus', 'swordsman', 'spearman', 'spearman', 'swordsman', 'archer'];

export function createTroyGame({ scene, world, city, atmosphere, horse, nav, combat, missiles, villagers, intro, events, input, hero, hud }) {
  const trojans = [], greeks = [], marker = new THREE.Vector3(), ctx = { hero, trojans, greeks, frozen: false };
  let seed = 1, stage = 'horse', time = 0, groups = [], gateOpen = 0, gateWant = 0, winch = 0, alarm = false, helpT = 0, boss = null, won = false, villagerT = 0, total = 0;

  const game = {
    levelId: 'troy', wave: 0, mode: 'title', slowmo: false, spear: null, trojans, greeks,
    get stage() { return stage; },
    begin() { enter('horse', true); },
    restart() { enter(stage === 'horse' ? 'agora' : stage, true); },
    update,
    sandbox: {
      aiFrozen: false,
      spawn(role) { const p = around(9, 16); return addTrojan(role, p.x, p.z, {}, true)?.order({ type: 'attack' }); },
      spawnGreek() { const p = around(4, 8); return addGreek(['spearman', 'swordsman', 'archer'][seed % 3], p.x, p.z, true); },
      spawnVillagers() { villagers.spawn(5, { near: hero.position, r: 20 }); },
      clearEnemies() { for (const s of trojans) s.dispose(); trojans.length = 0; missiles.clear(); },
      heal() { hero.heal(hero.maxHp); hero.wine = HERO.wine; hero.arrows = hero.maxArrows; },
      toggleGod() { hero.god = !hero.god; return hero.god; },
      toggleArrows() { hero.infiniteArrows = !hero.infiniteArrows; return hero.infiniteArrows; },
      toggleSlowmo() { game.slowmo = !game.slowmo; return game.slowmo; },
      toggleAI() { game.sandbox.aiFrozen = !game.sandbox.aiFrozen; return game.sandbox.aiFrozen; },
      gotoStage(name) { if (STAGES.includes(name)) enter(name, true); },
    },
  };
  addProgress(game, hero, events);

  // ---- people
  function add(list, faction, role, x, z, opts) {
    const s = createSoldier({ scene, world, combat, events, missiles, nav, faction, role, x, z, yaw: opts.yaw ?? 0, seed: seed++, asleep: !!opts.asleep, name: opts.name });
    list.push(s); return s;
  }
  function addTrojan(role, x, z, opts = {}, tell = false) {
    if (trojans.filter(s => s.alive).length >= MAX_TROJANS) { if (tell) events.emit('ui:toast', { text: `There is room for ${MAX_TROJANS} Trojans at a time.` }); return null; }
    const s = add(trojans, 'trojan', role, x, z, opts); if (opts.order) s.order(opts.order); return s;
  }
  function addGreek(role, x, z, tell = false, yaw = 0, name = undefined) {
    if (greeks.filter(s => s.alive).length >= MAX_GREEKS) { if (tell) events.emit('ui:toast', { text: `There is room for ${MAX_GREEKS} Greeks beside you.` }); return null; }
    const s = add(greeks, 'greek', role, x, z, { yaw, name }); s.order({ type: 'follow' }); return s;
  }
  const open = (x, z) => world.isWalkable(x, z) && world.isWalkable(x + 0.6, z) && world.isWalkable(x - 0.6, z) && world.isWalkable(x, z + 0.6) && world.isWalkable(x, z - 0.6)
    && !world.colliders.some(c => c.top > heightAt(x, z) + 0.5 && Math.abs(c.x - x) < (c.r ?? Math.max(c.hx, c.hz)) + 0.6 && Math.abs(c.z - z) < (c.r ?? Math.max(c.hx, c.hz)) + 0.6 && (c.r || c.hx < 5 && c.hz < 5));
  function near(x, z, r) { for (let i = 0; i < 40; i++) { const a = Math.random() * 6.283, d = Math.sqrt(Math.random()) * r, px = x + Math.sin(a) * d, pz = z + Math.cos(a) * d; if (open(px, pz)) return { x: px, z: pz }; } return { x, z }; }
  function around(r0, r1) { // in front of the hero if there is room
    for (let i = 0; i < 40; i++) { const a = hero.yaw + (Math.random() - 0.5) * (i < 20 ? 1.4 : 6.3), d = r0 + Math.random() * (r1 - r0), x = hero.position.x + Math.sin(a) * d, z = hero.position.z + Math.cos(a) * d; if (open(x, z)) return { x, z }; }
    return { x: hero.position.x, z: hero.position.z };
  }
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
    for (const l of [trojans, greeks]) { for (const s of l) s.dispose(); l.length = 0; }
    villagers.clear(); missiles.clear(); combat.clear(); groups = []; boss = null;
  }

  // ---- stages
  function enter(name, fresh = false) {
    if (fresh && intro.active) intro.skip();   // first: this runs the end of the crawl, which enters the agora
    const before = stage; stage = name; time = 0; groups = []; total = 0; winch = 0; helpT = 6; villagerT = 0;
    hud.showPrompt?.(null);
    if (fresh) {
      clear(); alarm = name !== 'horse' && name !== 'agora'; won = name === 'free' && won;
      gateWant = gateOpen = STAGES.indexOf(name) >= 3 ? 1 : 0; if (gateWant) world.openGate(); else world.closeGate(); nav.refresh?.(); city.setGate(gateOpen);
      if (name === 'horse') {
        atmosphere.setStage(0, true); setObjective(null); hud.setMode?.('intro');
        intro.start(() => { for (const [i, m] of (intro.men || []).entries()) if (i < HORSE_MEN.length) addGreek(m.role || HORSE_MEN[i], m.x, m.z, false, m.yaw, m.name); if (!greeks.length) menAtHorse(); enter('agora'); });
        return;
      }
      const s = START[name]; hero.respawn(s); horse.setInteriorVisible(false); horse.setExteriorVisible(true); horse.setHatch(1); atmosphere.setInside(false, true); hud.setMode?.('play');
      HORSE_MEN.forEach((role, i) => { const p = near(s.x + (name === 'agora' ? 0 : 0), s.z + (s.yaw ? 3 : -3), 3.5); addGreek(role, p.x, p.z, false, s.yaw); });
      if (gateWant) for (const role of ['spearman', 'swordsman']) { const p = near(s.x, s.z + 5, 4); addGreek(role, p.x, p.z, false, s.yaw); }
    } else hud.setMode?.('play');
    atmosphere.setStage(FIRE[name], fresh); events.emit('troy:stage', { stage: FIRE[name], name });
    const Z = () => hero.position.z;

    if (name === 'agora') {
      group(['spearman', 'swordsman'], -11, 14.6, 1.6, { asleep: true }); group(['spearman'], -14.5, 10.5, 1, { asleep: true }); group(['swordsman'], 12, -5.5, 1, { asleep: true });
      group(['spearman', 'spearman', 'swordsman', 'swordsman'], 0, -34, 3, { when: () => alarm && time > 3, charge: true });
      group(['swordsman', 'archer', 'spearman'], 32, -12, 2, { when: () => alarm && time > 9 && standing() < 4, charge: true });
      group(['captain', 'swordsman', 'archer'], -33, -8, 2, { when: () => alarm && time > 16 && standing() < 3, charge: true });
    } else if (name === 'gate') {
      group(['spearman', 'swordsman', 'spearman', 'swordsman'], 0, 42, 4, { yaw: Math.PI });
      group(['captain', 'spearman', 'archer', 'archer', 'swordsman', 'spearman'], 0, 58, 5, { yaw: Math.PI });
      group(['swordsman', 'swordsman', 'spearman', 'archer'], 0, -26, 3, { when: () => Z() > 44 && standing() < 5, charge: true }); // from behind, up the street
    } else if (name === 'streets') {
      group(['spearman', 'spearman', 'archer', 'swordsman', 'spearman'], 0, -33, 3.5);
      group(['swordsman', 'swordsman', 'spearman'], -28, -40, 2, { when: () => Z() < -26, charge: true });
      group(['spearman', 'archer', 'swordsman'], 28, -40, 2, { when: () => Z() < -28 && standing() < 9, charge: true });
      group(['captain', 'spearman', 'archer', 'swordsman', 'spearman'], 0, -53, 3);
      if (!fresh) villagers.spawn(5, { near: { x: 0, z: -10 }, r: 16 });
    } else if (name === 'market') {
      group(['spearman', 'swordsman', 'archer', 'spearman', 'swordsman', 'archer'], 0, -82, 8);
      group(['captain', 'swordsman', 'swordsman', 'spearman', 'spearman'], -31, -78, 2.5, { when: () => time > 6 && standing() < 4, charge: true });
      group(['captain', 'spearman', 'archer', 'spearman', 'swordsman'], 33, -78, 2.5, { when: () => time > 18 && standing() < 4, charge: true });
      villagers.spawn(7, { near: PLACES.market, r: 18 });
    } else if (name === 'court') {
      group(['spearman', 'spearman', 'archer', 'swordsman'], 0, -118, 5, { when: () => Z() < -88 || fresh });
      const p = { x: 0, z: -138 }; boss = addTrojan('deiphobus', p.x, p.z, { order: { type: 'hold', x: p.x, z: p.z, r: 16 } });
    }
    runGroups();
    if (fresh && before !== name && name !== 'free') hero.lockTarget = null;
  }
  function menAtHorse() { for (const role of HORSE_MEN) { const p = near(0, 12, 4); addGreek(role, p.x, p.z); } }

  let shown = '';
  function setObjective(title, detail = '', at = null, progress = null) {
    const key = `${title}|${detail}|${progress === null ? '' : Math.round(progress * 40)}`;
    if (key !== shown) { shown = key; hud.setObjective?.(title ? { title, detail, progress } : null); }
    if (at) { marker.set(at.x, heightAt(at.x, at.z) + 2.4, at.z); hud.setMarker?.(marker); } else hud.setMarker?.(null);
  }
  const men = n => `${n} ${n === 1 ? 'man' : 'men'} left`;

  function direct(dt) {
    const p = hero.position, n = left(), done = total ? 1 - n / total : null;
    if (stage === 'agora') {
      if (!alarm && (time > 40 || trojans.some(s => s.hp < s.maxHp && time > 2) || trojans.some(s => !s.alive))) { alarm = true; events.emit('troy:alarm', {}); time = 0; }
      setObjective(alarm ? 'Hold the square' : 'Kill the sleeping guards', alarm ? `The city is waking. ${men(n)}.` : 'Some are by the fire, one is by the altar. Go quietly.', alarm ? null : trojans.find(s => s.alive)?.position, alarm ? done : null);
      if (alarm && n === 0) enter('gate');
    } else if (stage === 'gate') {
      const w = GATE.winch, d = Math.hypot(p.x - w.x, p.z - w.z), foes = trojans.filter(s => s.alive && s.position.z > 46).length;
      if (n > 2) setObjective('Fight your way to the Scaean Gate', `This is the great south gate of Troy. ${men(n)}.`, PLACES.gate, done);
      else setObjective('Open the Scaean Gate', 'Turn the winch beside the gate. The Greek army is waiting outside.', w);
      if (d < 3 && hero.alive) {
        const turning = input.held('interact') && !hero.action; if (turning) winch += dt / 3; else winch = Math.max(0, winch - dt / 4);
        hud.showPrompt?.({ key: 'E', text: foes > 2 ? 'Hold to turn the winch (the guards will try to stop you)' : 'Hold to turn the winch', progress: winch });
        if (winch >= 1) openGate();
      } else { winch = Math.max(0, winch - dt); hud.showPrompt?.(null); }
    } else if (stage === 'streets') {
      setObjective('Fight your way up the main street', `The market is at the far end. ${men(n)}.`, p.z < -40 && n ? trojans.find(s => s.alive)?.position : p.z > -20 ? { x: 0, z: -30 } : PLACES.market, done);
      if (n < 5 && p.z < -56 || n === 0) enter('market');
    } else if (stage === 'market') {
      setObjective('Take the market', `${men(n)}.`, n < 4 ? trojans.find(s => s.alive)?.position : PLACES.market, done);
      if (n === 0) { hero.wine = Math.min(HERO.wine, hero.wine + 2); hero.arrows = Math.min(hero.maxArrows, hero.arrows + 20); enter('court'); }
    } else if (stage === 'court') {
      const met = boss && (boss.hp < boss.maxHp || p.z < -108);
      setObjective(met ? 'Defeat Deiphobus' : 'Go up to the house of Deiphobus', met ? 'He is a prince of Troy, a brother of Hector and Paris. Menelaus is with you.' : 'He is a prince of Troy, and he now leads its defence.', met ? null : { x: 0, z: -114 });
      if (boss && !boss.alive && !won) win();
    } else if (stage === 'free') setObjective('Troy has fallen', 'Walk the city, or press Tab to add more people to the fight.');
  }
  function openGate() {
    hud.showPrompt?.(null); world.openGate(); nav.refresh?.(); gateWant = 1; events.emit('troy:gate', {}); atmosphere.flash?.();
    hud.subtitle?.({ who: 'Menelaus', text: 'The gate is open. Here comes the army! Now, up through the city, to the house of Deiphobus.', time: 6 });
    for (const [i, role] of ['spearman', 'swordsman', 'spearman', 'archer', 'swordsman', 'spearman'].entries()) addGreek(role, (i % 3 - 1) * 2.2, 80 + (i / 3 | 0) * 3, false, Math.PI);
    enter('streets');
  }
  let winT = -1;
  function win() { won = true; winT = 3.5; villagers.spawn(3, { near: PLACES.market, r: 14 }); for (const s of trojans) if (s.alive && s !== boss) s.takeHit?.({ damage: 9999, poise: 0, part: 'torso', point: s.position.clone(), dir: new THREE.Vector3(0, 0, 1), weapon: 'ai', attack: 'yield', by: null }); }

  function helpArrives(dt) { // the army keeps coming through the open gate
    if (!gateWant || stage === 'horse' || (helpT -= dt) > 0) return; helpT = 9;
    if (greeks.filter(s => s.alive).length >= 7) return;
    let best = null, bd = 1e9; // behind the player, out of sight
    for (const q of [{ x: 0, z: 76 }, { x: 0, z: 30 }, { x: 0, z: -8 }, { x: -33, z: -30 }, { x: 33, z: -30 }, { x: -33, z: -80 }, { x: 33, z: -80 }]) {
      const dx = q.x - hero.position.x, dz = q.z - hero.position.z, d = Math.hypot(dx, dz); if (d < 24 || d > bd) continue;
      if (d < 45 && (dx * Math.sin(hero.cameraYaw) + dz * Math.cos(hero.cameraYaw)) / d > 0.3) continue; bd = d; best = q;
    }
    if (best) for (const role of ['spearman', 'swordsman']) { const p = near(best.x, best.z, 2); addGreek(role, p.x, p.z); }
  }

  function update(dt) {
    time += dt; ctx.frozen = game.sandbox.aiFrozen;
    if (gateOpen !== gateWant) { gateOpen = Math.abs(gateWant - gateOpen) < 0.003 ? gateWant : damp(gateOpen, gateWant, 1.3, dt); city.setGate(gateOpen); }
    if (stage !== 'horse') {
      if (hero.alive) { runGroups(); direct(dt); helpArrives(dt); }
      if (['streets', 'market', 'free'].includes(stage) && (villagerT += dt) > 16 && villagers.list.length < 5) { villagerT = 0; villagers.spawn(3, { near: { x: hero.position.x, z: hero.position.z - (stage === 'free' ? 0 : 10) }, r: 20 }); }
      if (winT > 0 && (winT -= dt) <= 0) {
        hud.showVictory?.({ title: 'Troy has fallen', text: 'After ten years the war is over. Menelaus goes to find his wife, Helen. Odysseus can turn his ships toward Ithaca, his home. The way back will be longer than he thinks.',
          stats: [['Trojans you defeated', game.kills], ['Level', game.level]], onContinue: () => { enter('free'); events.emit('game:resume', {}); }, onLeave: () => location.reload() });
        events.emit('game:victory', {});
      }
    }
    for (const s of trojans) s.update(dt, ctx);
    for (const s of greeks) s.update(dt, ctx);
    for (const l of [trojans, greeks]) for (let i = l.length - 1; i >= 0; i--) if (l[i].removed) { l[i].dispose(); l.splice(i, 1); }
    missiles.update(dt, ctx); villagers.update(dt, ctx);
    game.spear = combat.spear && combat.spear.state === 'stuck' ? combat.spear : null;
  }

  events.on('giant:died', ({ giant, byHero }) => { if (byHero === false) return; game.kills++; game.gainKleos(SOLDIERS[giant.role]?.kleos ?? 8); });
  events.on('troy:reinforce', ({ x, z, n }) => { for (let i = 0; i < n; i++) { const p = near(x + (i % 2 ? 12 : -12), z, 3); addTrojan(i % 2 ? 'spearman' : 'swordsman', p.x, p.z, { order: { type: 'attack' } }); } });
  return game;
}
