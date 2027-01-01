# Troy revision 2: where the work stopped (31 Dec 2026, usage limit)
The goal and the rules are in CONTRACT-TROY.md, "Revision 2". Commit 2280107 is the last complete, playable version.
Done: back alleys, SENTRIES, PATROLS, lightAt (layout.js); hero.js sneaking (C), takedown (E), shield recoil, maxTargets, noise; keys C and K. None of it has been run yet.
Not written yet (the agents were stopped before saving anything, files are as in 2280107): intro + heroModel poses, soldier perception and difficulty, army.js, war cries and stealth HUD, villager crowds.
Not started: js/troy/game.js new flow (sneak and gate stages, endless alarm waves, army.gather/charge, bigger battles, villagers.flood/setDensity/setCalm, ctx.alarm/war,
game.stealth/exposure/takedownTarget, no kill credit after victory); js/levels/troy.js (createHero with stealth:true, maxTargets:2, wine:3; createArmy; addProgress with heal .3, damage .06);
playtests: sneaking works, alarm is deadly, army runs, Telepylos unchanged.
