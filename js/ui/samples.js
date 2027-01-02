// The recorded sounds (audio/, where they come from: audio/SOURCES.md): loading, and playing one of several takes at a time.
const ROOT = new URL('../../audio/', import.meta.url);
/** name -> number of takes: audio/sfx/NAME1.m4a, NAME2.m4a ... */
export const TAKES = { armour: 4, arrowhit: 4, bend: 3, bronze: 12, cry: 4, din: 1, door: 4, draw: 4, drink: 2, drum: 3, fall: 5, fallsoft: 3, flesh: 6, gear: 4, giantdie: 3, giantgrunt: 5, giantroar: 4, giantstep: 4, helmet: 3, hurt: 4, kill: 4, loose: 4, parry: 5, roar: 1, roll: 3, shield: 8, slam: 4, spearhit: 3, step: 9, swing: 5, swingbig: 3 };
export function createSamples(ctx, { onError = () => {} } = {}) {
  const ready = new Map(), lastTake = {}; let pending = 0;
  async function fetchBuffer(path) { const r = await fetch(new URL(path, ROOT)); if (!r.ok) throw new Error(`${path}: ${r.status}`); return ctx.decodeAudioData(await r.arrayBuffer()); }
  /** compressed files begin with a little silence: find where the sound starts */
  const startOf = b => { const x = b.getChannelData(0), y = b.numberOfChannels > 1 ? b.getChannelData(1) : x, n = Math.min(x.length, b.sampleRate * 0.12); let p = 0; for (let i = 0; i < n * 2 && i < x.length; i++) p = Math.max(p, Math.abs(x[i]), Math.abs(y[i])); let i = 0; while (i < n && Math.abs(x[i]) < p * 0.02 && Math.abs(y[i]) < p * 0.02) i++; return Math.max(0, i / b.sampleRate - 0.001); };
  async function load(names = Object.keys(TAKES)) {
    const jobs = names.flatMap(n => Array.from({ length: TAKES[n] }, (_, i) => [n, i])); pending += jobs.length;
    const work = async () => { for (let j; (j = jobs.shift());) { const [n, i] = j; try { const b = await fetchBuffer(`sfx/${n}${i + 1}.m4a`); if (!ready.has(n)) ready.set(n, []); ready.get(n).push({ b, start: startOf(b) }); } catch (e) { onError(e); } pending--; } };
    await Promise.all(Array.from({ length: 8 }, work));
  }
  return {
    load, fetchBuffer, has: n => ready.has(n), get pending() { return pending; },
    /** Plays a take into `to` at ctx time t; never the same take twice running. Returns the source, or null while it is not loaded. */
    play(name, to, t, { g = 1, rate = 1, low = 0, high = 0, loop = false, skip = 0 } = {}) {
      const list = ready.get(name); if (!list) return null; let k = Math.random() * list.length | 0; if (list.length > 1 && k === lastTake[name]) k = (k + 1) % list.length; lastTake[name] = k;
      const s = ctx.createBufferSource(), e = ctx.createGain(); s.buffer = list[k].b; s.playbackRate.value = rate; e.gain.value = g; let n = s;
      for (const [type, f] of [['lowpass', low], ['highpass', high]]) if (f) { const q = ctx.createBiquadFilter(); q.type = type; q.frequency.value = f; q.Q.value = 0.5; n.connect(q); n = q; }
      n.connect(e).connect(to); s.loop = loop; if (loop) { s.loopStart = list[k].start; s.loopEnd = Math.min(list[k].start + 20, list[k].b.duration); } s.start(t, list[k].start + skip); return s;
    },
  };
}
