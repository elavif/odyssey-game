import { HERO } from './core/config.js';
import { createGiant } from './giants/giant.js';

const WAVES = [
  ['brute'], ['brute', 'hurler'], ['brute', 'brute', 'hurler'], ['brute', 'brute', 'hurler', 'hurler'], ['king', 'hurler'],
];
const MAX_GIANTS = 8;

/** Progression, waves and the sandbox switches. Owns the list of giants. */
export function createGame({ scene, world, spawns, combat, events, hero }) {
  const giants = [];
  let seed = 1, waveOn = false, waveDelay = 0, spawnCursor = 0;

  const game = {
    level: 1, kleos: 0, kleosNext: 100, kills: 0, wave: 0, mode: 'title', slowmo: false, spear: null, giants,

    spawn(kind, at) {
      if (giants.filter(g => g.alive).length >= MAX_GIANTS) { events.emit('ui:toast', { text: `There is room for ${MAX_GIANTS} giants at a time.` }); return null; }
      const s = at || (kind === 'king' ? spawns.giants.at(-1) : pickSpawn()); // the last point is before the king's hall
      const g = createGiant({ scene, world, combat, events, kind, x: s.x, z: s.z, yaw: s.yaw, seed: seed++ });
      giants.push(g);
      return g;
    },
    clear() { for (const g of giants) g.dispose(); giants.length = 0; combat.clear(); waveOn = false; game.wave = 0; },
    restart() {
      game.clear();
      hero.respawn(spawns.hero);
      openingGiants();
    },
    update(dt) {
      const target = game.sandbox.aiFrozen ? null : hero;
      for (const g of giants) g.update(dt, target, giants);
      for (let i = giants.length - 1; i >= 0; i--) if (giants[i].removed) { giants[i].dispose(); giants.splice(i, 1); }
      game.spear = combat.spear && combat.spear.state === 'stuck' ? combat.spear : null;
      if (waveOn && hero.alive && !giants.some(g => g.alive)) {
        waveDelay -= dt;
        if (waveDelay <= 0) nextWave();
      }
    },
    sandbox: {
      aiFrozen: false,
      spawn: kind => game.spawn(kind),
      clearGiants: () => game.clear(),
      heal() { hero.heal(hero.maxHp); hero.wine = HERO.wine; hero.arrows = hero.maxArrows; },
      toggleGod() { hero.god = !hero.god; return hero.god; },
      toggleArrows() { hero.infiniteArrows = !hero.infiniteArrows; return hero.infiniteArrows; },
      setTime: name => world.setTime(name),
      toggleSlowmo() { game.slowmo = !game.slowmo; return game.slowmo; },
      toggleAI() { game.sandbox.aiFrozen = !game.sandbox.aiFrozen; return game.sandbox.aiFrozen; },
      startWave() { game.clear(); waveOn = true; waveDelay = 0.5; },
    },
  };

  /** The spawn point farthest from other giants that is not on top of the hero. */
  function pickSpawn() {
    let best = spawns.giants[0], score = -Infinity;
    for (let i = 0; i < spawns.giants.length; i++) {
      const s = spawns.giants[(i + spawnCursor) % spawns.giants.length];
      const dh = Math.hypot(s.x - hero.position.x, s.z - hero.position.z);
      let near = 60;
      for (const g of giants) near = Math.min(near, Math.hypot(s.x - g.position.x, s.z - g.position.z));
      const v = (dh < 14 ? -100 : 0) + Math.min(near, 14) * 3 - dh * 0.5;
      if (v > score) { score = v; best = s; }
    }
    spawnCursor++;
    return best;
  }
  function nextWave() {
    const kinds = WAVES[Math.min(game.wave, WAVES.length - 1)];
    game.wave++;
    waveDelay = 4;
    for (const k of kinds) game.spawn(k)?.hunt();
    if (game.wave > 1) { hero.heal(30); hero.arrows = Math.min(hero.maxArrows, hero.arrows + 15); hero.wine = Math.min(HERO.wine, hero.wine + 1); }
    events.emit('game:wave', { wave: game.wave });
  }
  function openingGiants() { game.spawn('brute'); game.spawn('hurler'); }

  function applyLevel() {
    hero.maxHp = HERO.maxHp + (game.level - 1) * 12;
    hero.maxStamina = HERO.maxStamina + (game.level - 1) * 6;
    hero.damageMul = 1 + (game.level - 1) * 0.1;
  }
  events.on('giant:died', ({ giant }) => {
    game.kills++;
    game.kleos += giant.kleos ?? { brute: 40, hurler: 45, king: 250 }[giant.kind];
    while (game.kleos >= game.kleosNext) {
      game.kleos -= game.kleosNext; game.kleosNext = Math.round(game.kleosNext * 1.35); game.level++;
      applyLevel(); hero.heal(hero.maxHp);
      events.emit('game:level', { level: game.level });
    }
  });
  return game;
}
