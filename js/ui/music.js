// Music in layers. All layers of a piece run together; the game only opens and closes them.
// Every file holds its piece once, and then a little of its beginning again, so that it can go round without a seam.
const PIECES = { home: { len: 71.04, layers: ['home'] }, battle: { len: 65.856, layers: ['battle-drums', 'battle-strings', 'battle-melody'] }, sack: { len: 67.2, layers: ['sack-drums', 'sack-strings', 'sack-melody'] } };
export function createMusic(ctx, out, samples) {
  const made = new Map(); let now = null, level = 1;
  function piece(name) {
    let p = made.get(name); if (p) return p; const gains = PIECES[name].layers.map(() => { const g = ctx.createGain(); g.gain.value = 0; g.connect(out); return g; });
    p = { name, gains, want: gains.map(() => 0), src: null, buffers: null, silent: 0, heard: false }; made.set(name, p);
    Promise.all(PIECES[name].layers.map(l => samples.fetchBuffer(`music/${l}.m4a`))).then(b => { p.buffers = b; }, e => console.warn('No music:', e)); return p;
  }
  function start(p) { const t = ctx.currentTime + 0.06, L = PIECES[p.name].len; p.src = p.buffers.map((b, i) => { const s = ctx.createBufferSource(); s.buffer = b; s.loop = true; s.loopStart = 0.05; s.loopEnd = 0.05 + L; s.connect(p.gains[i]); s.start(t, 0.05 * (p.name === 'home')); return s; }); }
  function stop(p) { for (const s of p.src) { s.stop(); s.disconnect(); } p.src = null; }
  return {
    /** load a piece before it is needed */
    prepare: name => { piece(name); }, get playing() { return now && made.get(now)?.src ? now : null; }, get layers() { const p = made.get(now); return p ? p.want.slice() : []; },
    /** Which piece, and how loud each of its layers (0..1). fade: seconds. null: silence. */
    set(name, levels = [1], fade = 1.5) {
      const t = ctx.currentTime; now = name; if (name) piece(name);
      for (const p of made.values()) { const on = p.name === name; p.gains.forEach((g, i) => { const w = on ? (levels[i] ?? 0) * level : 0; if (Math.abs(w - p.want[i]) > 0.01 || (w === 0 && p.want[i])) { p.want[i] = w; g.gain.cancelScheduledValues(t); g.gain.setTargetAtTime(w, t, Math.max(0.05, (on ? fade : Math.min(fade, 1.5)) / 3)); } }); }
    },
    // A minute of music takes much memory, so a piece that is over is let go after a while.
    update(dt) { for (const p of made.values()) { const any = p.want.some(w => w > 0); p.silent = any ? 0 : p.silent + dt; if (any && !p.src && p.buffers) { start(p); p.heard = true; } else if (!any && p.src && p.silent > 6) stop(p); else if (!any && p.heard && p.silent > 40) { for (const g of p.gains) g.disconnect(); made.delete(p.name); } } },
  };
}
