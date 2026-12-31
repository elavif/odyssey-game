# Odyssey

The start of a 3D action RPG based on the story of Odysseus, with a sword, a spear and a bow. Two chapters so far:

- **Troy**: crawl out of the wooden horse with your men, open the city gate for the Greek army, and fight through the
  streets to the house of Prince Deiphobus.
- **Telepylos**: a sandbox in the harbour of the Laestrygonians, where you fight giants.

## Play

Play it in your browser: https://elavif.github.io/odyssey-game/ (a computer with a keyboard and mouse is needed).

To run it on your own computer you need [Node.js](https://nodejs.org) and an internet connection (three.js loads from a CDN). There is nothing to install.

```bash
node tools/serve.mjs
```

Then open http://localhost:8137/.

| Key | Action |
|---|---|
| W A S D, mouse, Shift | Move, look, sprint |
| Space | Roll |
| Left mouse | Sword and spear: strike. Bow: hold to draw, let go to shoot |
| Right mouse | Sword: low cut at the legs. Spear: hold to aim, let go to throw. Bow: aim |
| 1 2 3 | Sword, spear, bow |
| Q / E / R | Lock on / take back your spear, turn the winch / drink wine to heal |
| Tab | Sandbox: add giants, start waves, change the light |

## Code

`CONTRACT.md` and `CONTRACT-TROY.md` describe how the modules fit together. All combat numbers are in `js/core/config.js`.
The pages in `test/` check single modules; `tools/shot.mjs` takes screenshots with headless Chrome (macOS path).
