import { HERO } from './core/config.js';
/** Kleos (glory) and levels, shared by all chapters. Adds its numbers to `game`. */
export function addProgress(game, hero, events, { heal = 1, damage = 0.1 } = {}) {
  Object.assign(game, { level: 1, kleos: 0, kleosNext: 100, kills: 0 });
  game.gainKleos = amount => {
    game.kleos += amount;
    while (game.kleos >= game.kleosNext) {
      game.kleos -= game.kleosNext; game.kleosNext = Math.round(game.kleosNext * 1.35); game.level++;
      hero.maxHp = HERO.maxHp + (game.level - 1) * 12;
      hero.maxStamina = HERO.maxStamina + (game.level - 1) * 6;
      hero.damageMul = 1 + (game.level - 1) * damage;
      hero.heal(hero.maxHp * heal);
      events.emit('game:level', { level: game.level });
    }
  };
}
