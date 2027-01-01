export const PALETTE = {
  limestone: 0xd8c3a0, limestoneDark: 0x9a8570, sand: 0xd9b98a, grass: 0x7d8a4a, earth: 0x8a6a4c,
  sea: 0x17505a, seaDeep: 0x0c2b3c, foam: 0xe8efe6,
  sun: 0xffb066, skyTop: 0x35427a, skyHorizon: 0xffa25e, shadow: 0x4a4a86,
  bronze: 0xb87a3a, gold: 0xe0b04a, terracotta: 0xb8552f, cloak: 0x2b5c8f, linen: 0xe9dcc0,
  wood: 0x6b4a30, woodDark: 0x3a281c, blood: 0x8c1f1a, giantSkin: 0xa9876a, fire: 0xff8a2a,
};
export const HERO = {
  radius: 0.45, height: 1.85, maxHp: 100, maxStamina: 100, walk: 3.2, run: 6.2, sprint: 8.8, aimSpeed: 2.6,
  staminaRegen: 32, staminaDelay: 0.6, sprintCost: 11, roll: { time: 0.62, speed: 11.5, cost: 20, iFrames: [0.04, 0.42] },
  wine: 5, wineHeal: 45, drinkTime: 1.1, hurtTime: 0.4, gravity: 26,
};
// time = seconds; active = [from,to] as fractions of time; chain = fraction after which the next attack may start.
export const WEAPONS = {
  sword: {
    label: 'Sword', attacks: {
      slash1: { time: 0.46, active: [0.30, 0.55], chain: 0.62, damage: 16, poise: 12, range: 2.7, arc: 2.3, maxHeight: 2.6, cost: 9, lunge: 2.2 },
      slash2: { time: 0.44, active: [0.28, 0.55], chain: 0.62, damage: 18, poise: 12, range: 2.7, arc: 2.3, maxHeight: 2.6, cost: 9, lunge: 2.2 },
      slash3: { time: 0.74, active: [0.38, 0.60], chain: 0.88, damage: 32, poise: 26, range: 3.0, arc: 1.8, maxHeight: 3.2, cost: 14, lunge: 3.6 },
      hamstring: { time: 0.86, active: [0.36, 0.62], chain: 0.90, damage: 24, poise: 48, range: 3.2, arc: 3.4, maxHeight: 1.8, cost: 26, lunge: 6.0 }, // right mouse
    },
  },
  spear: {
    label: 'Spear', returnTime: 12, throw: { time: 0.5, release: 0.4, damage: [30, 78], poise: [15, 50], speed: [24, 44], cost: 18, drawTime: 0.7 },
    attacks: {
      thrust1: { time: 0.56, active: [0.34, 0.56], chain: 0.66, damage: 25, poise: 11, range: 4.7, arc: 0.75, maxHeight: 4.2, cost: 12, lunge: 2.0 },
      thrust2: { time: 0.70, active: [0.38, 0.60], chain: 0.84, damage: 35, poise: 19, range: 5.1, arc: 0.7, maxHeight: 5.0, cost: 15, lunge: 3.0 },
    },
  },
  bow: { label: 'Bow', drawTime: 0.85, shootTime: 0.32, arrows: 40, damage: [9, 42], poise: [2, 14], speed: [28, 66], cost: 6 },
};
// Giant action names double as model animation names. impact = fraction of `time` when the blow lands.
export const GIANT_ACTIONS = {
  slam:   { time: 2.1, impact: 0.55, damage: 38, range: 6.0, radius: 2.7, knockback: 9 },   // club straight down in front
  sweep:  { time: 2.0, impact: 0.52, damage: 28, range: 6.0, arc: 2.6, knockback: 11 },     // low horizontal club/arm
  stomp:  { time: 1.6, impact: 0.55, damage: 22, range: 3.6, radius: 2.4, wave: 11, knockback: 7 }, // foot, then shock wave
  throw:  { time: 2.4, impact: 0.62, damage: 34, range: 60, knockback: 8 },                 // release of the boulder at impact
  roar:   { time: 1.8, impact: 0.4 },
  flinch: { time: 0.55, impact: 0.3 },
  fall:   { time: 1.2, impact: 0.7 },   // poise broken: topples to hands and knees, head within sword reach
  downed: { time: 4.0, impact: 1 },     // loops while on hands and knees
  rise:   { time: 1.3, impact: 0.5 },
  die:    { time: 2.4, impact: 0.75 },  // falls; stay in the final pose at t=1
};
export const KINDS = {
  brute:  { name: 'Laestrygonian', height: 7, radius: 1.5, hp: 300, poise: 100, walk: 2.6, run: 5.4, damageMul: 1, speedMul: 1, kleos: 40, actions: ['slam', 'sweep', 'stomp'] },
  hurler: { name: 'Laestrygonian rock-thrower', height: 6.5, radius: 1.35, hp: 210, poise: 75, walk: 2.4, run: 5.0, damageMul: 0.85, speedMul: 1.05, kleos: 45, actions: ['throw', 'stomp', 'sweep'] },
  king:   { name: 'Antiphates, king of the Laestrygonians', height: 10, radius: 2.1, hp: 1100, poise: 220, walk: 2.9, run: 6.2, damageMul: 1.35, speedMul: 1, kleos: 250, actions: ['slam', 'sweep', 'stomp', 'throw'] },
};
export const PART_MUL = { head: 2.0, torso: 1.0, legL: 0.85, legR: 0.85, armL: 0.75, armR: 0.75 }; // downed: a further x1.4

// ---- Troy (people, not giants) ----
// Actions of soldiers. time in seconds, impact = fraction at which the blow lands or the arrow leaves.
export const HUMAN_ACTIONS = {
  thrust: { time: 1.15, impact: 0.55, damage: 13, range: 2.9, knockback: 3 },   // spear, over the shield
  slash:  { time: 1.0,  impact: 0.52, damage: 11, range: 2.1, knockback: 3 },   // sword
  heavy:  { time: 1.5,  impact: 0.60, damage: 24, range: 2.7, knockback: 7 },   // big two-step blow, captains and princes
  bash:   { time: 0.9,  impact: 0.50, damage: 7,  range: 1.8, knockback: 8 },   // shield
  shoot:  { time: 1.9,  impact: 0.70, damage: 12, range: 32, knockback: 2 },    // bow
  flinch: { time: 0.4 }, block: { time: 0.4 }, fall: { time: 0.7 }, downed: { time: 2.2 }, rise: { time: 0.8 }, die: { time: 1.5 },
  shout:  { time: 1.4, impact: 0.3 }, sleep: { time: 4 }, wake: { time: 1.2 }, // sleep loops, sitting against something
  crawl:  { time: 1.8 }, climb: { time: 1.5 },                                 // loops: t is the cycle phase
};
export const SOLDIERS = { // damageMul applies to HUMAN_ACTIONS damage
  spearman:  { name: 'Trojan spearman', hp: 125, poise: 78, walk: 1.7, run: 4.6, damageMul: 2.1, kleos: 9, actions: ['thrust', 'bash'], shield: true },
  swordsman: { name: 'Trojan swordsman', hp: 115, poise: 76, walk: 1.9, run: 5.2, damageMul: 2.1, kleos: 8, actions: ['slash', 'slash', 'heavy'], shield: true },
  archer:    { name: 'Trojan archer', hp: 72, poise: 34, walk: 1.8, run: 4.8, damageMul: 2.1, kleos: 9, actions: ['shoot', 'slash'], shield: false },
  captain:   { name: 'Trojan captain', hp: 260, poise: 105, walk: 1.8, run: 4.9, damageMul: 2.1, kleos: 30, actions: ['thrust', 'heavy', 'bash'], shield: true },
  deiphobus: { name: 'Deiphobus, prince of Troy', hp: 1000, poise: 170, walk: 2.0, run: 5.6, damageMul: 1.45, kleos: 200, actions: ['slash', 'heavy', 'thrust', 'bash'], shield: true, boss: true },
  menelaus:  { name: 'Menelaus', hp: 600, poise: 150, walk: 2.0, run: 5.6, damageMul: 1.3, kleos: 0, actions: ['thrust', 'slash', 'heavy'], shield: true },
};
