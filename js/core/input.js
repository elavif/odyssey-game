// Actions: attack (LMB), alt (RMB), roll (Space), sprint (Shift), lock (Q / middle mouse), interact (E), drink (R),
// weapon1..3 (1 2 3), next / prev (wheel), sandbox (Tab), pause (Esc / P), help (H), mute (M), sneak (C), skip (K), stone (G), jar (T), fwd back left right.
const KEYS = {
  KeyW: 'fwd', ArrowUp: 'fwd', KeyS: 'back', ArrowDown: 'back', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right',
  Space: 'roll', ShiftLeft: 'sprint', ShiftRight: 'sprint', KeyQ: 'lock', KeyE: 'interact', KeyR: 'drink',
  Digit1: 'weapon1', Digit2: 'weapon2', Digit3: 'weapon3', Tab: 'sandbox', KeyP: 'pause', KeyH: 'help', KeyM: 'mute', KeyC: 'sneak', KeyK: 'skip', KeyG: 'stone', KeyT: 'jar',
};
export function createInput(el) {
  const held = new Set(), pressed = new Set(), released = new Set();
  const down = a => { if (!held.has(a)) pressed.add(a); held.add(a); };
  const up = a => { if (held.delete(a)) released.add(a); };
  const input = {
    enabled: false, lookX: 0, lookY: 0, sensitivity: 0.0023,
    held: a => input.enabled && held.has(a), pressed: a => pressed.has(a), released: a => released.has(a),
    /** x = right, y = forward, length <= 1 */
    move(out) {
      let x = 0, y = 0;
      if (input.enabled) { x = held.has('right') - held.has('left'); y = held.has('fwd') - held.has('back'); }
      const l = Math.hypot(x, y) || 1; out.x = x / l; out.y = y / l; return out;
    },
    /** call once at the end of each frame that was simulated */
    endFrame() { pressed.clear(); released.clear(); input.lookX = input.lookY = 0; },
    clear() { held.clear(); pressed.clear(); released.clear(); },
    down, up, // also used by automated tests
    lock() { try { const p = el.requestPointerLock?.(); p?.catch?.(() => {}); } catch { /* not available */ } },
    unlock() { if (document.pointerLockElement) document.exitPointerLock(); },
    get locked() { return document.pointerLockElement === el; },
  };
  addEventListener('keydown', e => { const a = KEYS[e.code]; if (!a || e.metaKey || e.ctrlKey) return; if (a !== 'pause' && (input.enabled || a === 'sandbox')) e.preventDefault(); if (!e.repeat) down(a); });
  addEventListener('keyup', e => { const a = KEYS[e.code]; if (a) up(a); });
  el.addEventListener('mousedown', e => { if (input.enabled) down(['attack', 'lock', 'alt'][e.button]); });
  addEventListener('mouseup', e => up(['attack', 'lock', 'alt'][e.button]));
  addEventListener('mousemove', e => { if (input.enabled && (input.locked || e.buttons)) { input.lookX += e.movementX; input.lookY += e.movementY; } });
  el.addEventListener('wheel', e => { if (input.enabled && Math.abs(e.deltaY) > 8) { pressed.add(e.deltaY > 0 ? 'next' : 'prev'); } e.preventDefault(); }, { passive: false });
  el.addEventListener('contextmenu', e => e.preventDefault());
  addEventListener('blur', () => { for (const a of [...held]) up(a); });
  return input;
}
