import { createTroyWorld } from '../troy/layout.js';
import { createCity } from '../troy/city.js';
import { createAtmosphere } from '../troy/atmosphere.js';
import { createHorse } from '../troy/horse.js';
import { createIntro } from '../troy/intro.js';
import { createSoldierModel, prewarmSoldierModels } from '../troy/soldierModel.js';
import { createTroyNav } from '../troy/nav.js';
import { createArmy } from '../troy/army.js';
import { createMissiles } from '../troy/missiles.js';
import { createVillagers, prewarmVillagerModels } from '../troy/villagers.js';
import { createHero } from '../hero/hero.js';
import { createCombat } from '../combat/combat.js';
import { createTroyGame } from '../troy/game.js';

export function createLevel({ scene, renderer, camera, events, input, model, hud }) {
  const world = createTroyWorld();
  const atmosphere = createAtmosphere({ scene, renderer, world });
  const city = createCity({ scene, world });
  const horse = createHorse({ scene });
  const nav = createTroyNav(world);
  const combat = createCombat({ scene, world, camera, events });
  const hero = createHero({ scene, camera, world, input, combat, events, model, stealth: true, maxTargets: 2, wine: 3 });
  prewarmSoldierModels(); prewarmVillagerModels();
  const missiles = createMissiles({ scene, world, events });
  const villagers = createVillagers({ scene, world, events, nav, city });
  const army = createArmy({ scene, world, events, camera, foes: () => game.trojans, victims: () => villagers.list, avoid: () => [...game.trojans, ...game.greeks, ...villagers.list] });
  const intro = createIntro({ scene, camera, input, events, world, hero, heroModel: model, horse, atmosphere, hud,
    makeSoldier: (role, seed) => createSoldierModel({ faction: 'greek', role, seed }) });
  const game = createTroyGame({ army, scene, world, city, atmosphere, horse, nav, combat, missiles, villagers, intro, events, input, hero, hud, camera });
  combat.setActors(hero, game.trojans); combat.setBystanders(() => villagers.list);
  return {
    id: 'troy', world, hero, combat, game, enemies: game.trojans, greeks: game.greeks, intro, city, atmosphere, horse, villagers, nav, missiles, army,
    get heroFree() { return !intro.active; },
    begin: () => game.begin(), restart: () => game.restart(),
    get deathText() { return game.war ? 'Troy still stands, and your men are fighting without you.' : 'The gate is still shut, and the army is still waiting outside.'; },
    update(dt) {
      if (intro.active) intro.update(dt); else hero.update(dt);
      game.update(dt); combat.update(dt);
      const c = camera.position, h = hero.position, away = c.distanceTo(h);
      for (const g of game.greeks) { // a friend right in front of the lens would hide the fight
        const p = g.position, dx = p.x - c.x, dz = p.z - c.z, along = (dx * (h.x - c.x) + dz * (h.z - c.z)) / Math.max(away, 1), d = Math.hypot(dx, dz);
        g.model.root.visible = !(d < 1.5 || (along > 0 && along < away - 0.8 && Math.abs(dx * (h.z - c.z) - dz * (h.x - c.x)) / Math.max(away, 1) < 0.55));
      }
    },
    ambient(real, elapsed) { atmosphere.update(real, elapsed, hero.position); city.update(real, elapsed, hero.position); horse.update(real, elapsed); },
  };
}
