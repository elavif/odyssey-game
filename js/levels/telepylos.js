import { createTerrain } from '../world/terrain.js';
import { createProps } from '../world/props.js';
import { createHero } from '../hero/hero.js';
import { createCombat } from '../combat/combat.js';
import { prewarmGiantModels } from '../giants/giantModel.js';
import { createGame } from '../game.js';

export function createLevel({ scene, renderer, camera, events, input, model }) {
  const terrain = createTerrain({ scene, renderer });
  const props = createProps({ scene, heightAt: terrain.heightAt });
  const world = { heightAt: terrain.heightAt, isWalkable: terrain.isWalkable, setTime: terrain.setTime, colliders: [...terrain.colliders, ...props.colliders] };
  const combat = createCombat({ scene, world, camera, events });
  const hero = createHero({ scene, camera, world, input, combat, events, model });
  const game = createGame({ scene, world, spawns: props.spawns, combat, events, hero });
  combat.setActors(hero, game.giants);
  prewarmGiantModels(); // build every giant body now, so adding one later does not stutter
  game.restart();
  hero.update(0.016); game.update(0.016);
  return {
    id: 'telepylos', world, hero, combat, game, enemies: game.giants, greeks: [], heroFree: true, props, terrain,
    begin() {}, restart: () => game.restart(), deathText: undefined,
    update(dt) { hero.update(dt); game.update(dt); combat.update(dt); },
    ambient(real, elapsed) { terrain.update(real, elapsed, hero.position); props.update(real, elapsed); },
  };
}
