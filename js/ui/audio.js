// All sound is synthesised. Nothing is created until unlock(), unless a context is passed in (used for offline tests).
const DORIAN = [0, 2, 3, 5, 7, 9, 10, 12, 14, 15, 17]; // semitones above D
const note = i => 146.83 * 2 ** (DORIAN[i] / 12);
const GIANT = { brute: { f: 62, size: 1 }, hurler: { f: 84, size: 0.8 }, king: { f: 43, size: 1.45 } };
const MAX_VOICES = 26;
const rnd = (a, b) => a + Math.random() * (b - a);

export function createAudio({ events, camera, context = null, lookahead = 0.18 }) {
  let ctx = null, bus, wet, master, duck, white, brown, grit, muted = false, volume = 0.8, beds = null;
  const voices = [], last = {}, plucks = new Map(), aggro = new Set();
  let drumLevel = 0, nextBeat = 0, beat = 0, whistle = null;

  function init(c) {
    ctx = c; const sr = ctx.sampleRate;
    white = ctx.createBuffer(1, sr * 2, sr); brown = ctx.createBuffer(1, sr * 6, sr);
    const w = white.getChannelData(0), b = brown.getChannelData(0); for (let i = 0; i < w.length; i++) w[i] = Math.random() * 2 - 1;
    let y = 0; for (let i = 0; i < b.length; i++) { y = (y + 0.02 * (Math.random() * 2 - 1)) / 1.02; b[i] = y * 3.4; }
    const N = sr >> 1; for (let i = 0; i < N; i++) { const k = i / N, j = b.length - N + i; b[j] = b[j] * Math.cos(k * Math.PI / 2) + b[i] * Math.sin(k * Math.PI / 2); } // seamless from N onward
    brown.loopFrom = N / sr;
    const gc = new Float32Array(1025); for (let i = 0; i < 1025; i++) gc[i] = Math.tanh((i / 512 - 1) * 3.2); grit = gc;

    bus = ctx.createGain(); bus.gain.value = 0.85;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 5; comp.knee.value = 12; comp.attack.value = 0.004; comp.release.value = 0.22;
    const pre = ctx.createGain(); pre.gain.value = 0.5; // the shaper reads -1..1, so this leaves headroom of 2 before it flattens
    const clip = ctx.createWaveShaper(), cc = new Float32Array(2049); for (let i = 0; i < 2049; i++) cc[i] = Math.tanh((i / 1024 - 1) * 2) * 0.98; clip.curve = cc;
    master = ctx.createGain(); master.gain.value = muted ? 0 : volume;
    bus.connect(comp).connect(pre).connect(clip).connect(master).connect(ctx.destination);
    // echo from the cliffs
    const ir = ctx.createBuffer(2, sr * 1.9 | 0, sr);
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); let lp = 0; for (let i = 0; i < d.length; i++) { const t = i / sr, k = 0.55 - 0.42 * Math.min(1, t); lp += k * ((Math.random() * 2 - 1) - lp); d[i] = t < 0.035 ? 0 : lp * Math.exp(-t * 3.1); } }
    const conv = ctx.createConvolver(); conv.buffer = ir; wet = ctx.createGain(); wet.gain.value = 1; wet.connect(conv).connect(bus);
  }

  // ---- placing a sound: gain, pan and dullness from the camera
  const place = { g: 1, pan: 0, d: 0 };
  function locate(p, ref) {
    place.g = 1; place.pan = 0; place.d = 0; if (!p || !camera) return place;
    const m = camera.matrixWorld.elements, dx = p.x - m[12], dy = (p.y || 0) - m[13], dz = p.z - m[14], d = Math.hypot(dx, dy, dz);
    place.d = d; place.g = d <= ref ? 1 : ref / (ref + 1.15 * (d - ref));
    place.pan = d > 0.5 ? Math.max(-0.85, Math.min(0.85, (dx * m[0] + dy * m[1] + dz * m[2]) / d * Math.min(1, d / 4))) : 0; return place;
  }
  function reap() { const t = ctx.currentTime; for (let i = voices.length - 1; i >= 0; i--) if (voices[i].end < t) { voices[i].out.disconnect(); voices[i].in.disconnect(); voices[i].send?.disconnect(); voices.splice(i, 1); } }
  /** Opens a voice; returns {in, t} or null when it would be inaudible or there is no room. */
  function voice(name, { pos, ref = 9, gain = 1, dur = 1, prio = 1, gap = 0.03, echo = 0.12 } = {}) {
    if (!ctx || (muted && !context)) return null;
    const t = ctx.currentTime + 0.004; if (last[name] !== undefined && t - last[name] < gap) return null;
    const { g, pan, d } = locate(pos, ref); if (g * gain < 0.012) return null;
    reap();
    if (voices.length >= MAX_VOICES) {
      let k = -1; for (let i = 0; i < voices.length; i++) if (voices[i].prio <= prio && (k < 0 || voices[i].prio < voices[k].prio || (voices[i].prio === voices[k].prio && voices[i].end < voices[k].end))) k = i;
      if (k < 0) return null; const o = voices[k]; o.out.disconnect(); o.send?.disconnect(); voices.splice(k, 1);
    }
    last[name] = t;
    const input = ctx.createGain(), out = ctx.createStereoPanner(); input.gain.value = g * gain; out.pan.value = pan;
    if (d > 14) { const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = Math.max(700, 15000 * 14 / d - 1500); input.connect(lp).connect(out); } else input.connect(out);
    out.connect(bus); let send = null; if (echo) { send = ctx.createGain(); send.gain.value = echo * Math.min(2.2, 1 + d / 30); out.connect(send).connect(wet); }
    const v = { in: input, out, send, t, end: t + dur + 0.1, prio }; voices.push(v); return v;
  }
  // ---- building blocks
  const env = (p, t, a, hold, d, g) => { p.setValueAtTime(0, t); p.linearRampToValueAtTime(g, t + a); if (hold) p.setValueAtTime(g, t + a + hold); p.exponentialRampToValueAtTime(g * 0.001, t + a + hold + d); p.setValueAtTime(0, t + a + hold + d + 0.001); };
  function noise(v, { at = 0, type = 'bandpass', f0 = 1000, f1 = f0, q = 1, a = 0.002, hold = 0, d = 0.1, g = 1, buf = white }) {
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), e = ctx.createGain(), t = v.t + at, T = a + hold + d; s.buffer = buf; s.loop = true; f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t); if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(f1, t + T);
    env(e.gain, t, a, hold, d, g); s.connect(f).connect(e).connect(v.in); s.start(t, Math.random() * 1.9); s.stop(t + T + 0.02); return f;
  }
  function tone(v, { at = 0, type = 'sine', f0 = 200, f1 = f0, a = 0.002, hold = 0, d = 0.2, g = 1 }) {
    const o = ctx.createOscillator(), e = ctx.createGain(), t = v.t + at, T = a + hold + d; o.type = type; o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + T);
    env(e.gain, t, a, hold, d, g); o.connect(e).connect(v.in); o.start(t); o.stop(t + T + 0.02); return o;
  }
  function pluck(v, freq, at = 0, g = 1, bright = 0.5) { // Karplus-Strong string, rendered once per pitch
    const key = Math.round(freq * 10) + ':' + bright; let b = plucks.get(key);
    if (!b) {
      const sr = ctx.sampleRate, n = sr * 1.8 | 0, P = Math.max(2, Math.round(sr / freq - 0.5)), line = new Float32Array(P); let lp = 0;
      for (let i = 0; i < P; i++) { lp += bright * ((Math.random() * 2 - 1) - lp); line[i] = lp; } let mean = 0, pk = 0; for (const x of line) mean += x / P; for (let i = 0; i < P; i++) { line[i] -= mean; pk = Math.max(pk, Math.abs(line[i])); }
      b = ctx.createBuffer(1, n, sr); const o = b.getChannelData(0), loss = 0.001 ** (1 / (freq * 2.4)); // about 2.4 s to die away
      for (let i = 0, j = 0; i < n; i++) { const k = (j + 1) % P, y = line[j]; line[j] = loss * 0.5 * (y + line[k]); j = k; o[i] = y / pk * 0.8 * Math.min(1, (n - i) / (sr * 0.2)); }
      plucks.set(key, b);
    }
    const s = ctx.createBufferSource(), e = ctx.createGain(); s.buffer = b; e.gain.value = g; s.connect(e).connect(v.in); s.start(v.t + at);
  }
  /** Growling voice: detuned saws and noise through vowel formants, with a rough tremor. */
  function throat(v, { f, at = 0, len = 1, g = 1, size = 1, bend = [1, 1.25, 0.7], vowel = [420, 860, 2100], rough = 26 }) {
    const t = v.t + at, sum = ctx.createGain(), sh = ctx.createWaveShaper(), am = ctx.createGain(), e = ctx.createGain(); sh.curve = grit; sum.gain.value = 0.5;
    for (const k of [1, 1.013, 0.502]) { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(f * k * bend[0], t); o.frequency.linearRampToValueAtTime(f * k * bend[1], t + len * 0.3); o.frequency.exponentialRampToValueAtTime(f * k * bend[2], t + len); o.connect(sum); o.start(t); o.stop(t + len + 0.05); }
    const n = ctx.createBufferSource(), ng = ctx.createGain(); n.buffer = white; n.loop = true; ng.gain.value = 0.55; n.connect(ng).connect(sum); n.start(t, Math.random()); n.stop(t + len + 0.05);
    const l = ctx.createOscillator(), lg = ctx.createGain(); l.type = 'triangle'; l.frequency.setValueAtTime(rough, t); l.frequency.linearRampToValueAtTime(rough * 0.6, t + len); lg.gain.value = 0.38; am.gain.value = 0.62; l.connect(lg).connect(am.gain); l.start(t); l.stop(t + len + 0.05);
    sum.connect(sh).connect(am);
    vowel.forEach((F, i) => { const b = ctx.createBiquadFilter(), bg = ctx.createGain(); b.type = 'bandpass'; b.Q.value = 3.5; const c = F / Math.sqrt(size); b.frequency.setValueAtTime(c * 0.75, t); b.frequency.linearRampToValueAtTime(c * 1.15, t + len * 0.35); b.frequency.linearRampToValueAtTime(c * 0.7, t + len); bg.gain.value = [1.5, 1, 0.4][i]; am.connect(b).connect(bg).connect(e); });
    const low = ctx.createBiquadFilter(); low.type = 'lowpass'; low.frequency.value = 190; am.connect(low).connect(e);
    e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(g, t + Math.min(0.14, len * 0.2)); e.gain.setValueAtTime(g, t + len * 0.55); e.gain.exponentialRampToValueAtTime(g * 0.002, t + len); e.gain.setValueAtTime(0, t + len + 0.01); e.connect(v.in);
  }
  const thump = (v, w = 1, at = 0) => { tone(v, { at, f0: 105 / Math.sqrt(w), f1: 30 / Math.sqrt(w), a: 0.004, d: 0.32 * Math.sqrt(w), g: 0.95 }); noise(v, { at, type: 'lowpass', f0: 620, f1: 120, d: 0.2 * w, g: 0.8 }); };
  const rubble = (v, len, g = 0.3) => { for (let i = 0; i < 7; i++) noise(v, { at: 0.06 + Math.random() * len, f0: rnd(350, 1700), q: 4, d: rnd(0.03, 0.09), g: g * rnd(0.4, 1) }); };
  const ring = (v, f, g, d = 0.7) => { [1, 2.76, 5.4, 8.93].forEach((k, i) => tone(v, { f0: f * k, d: d / (1 + i * 0.6), g: g / (1 + i) })); };
  const kind = g => GIANT[g?.kind] || GIANT.brute;
  const mouth = { x: 0, y: 0, z: 0 }; const head = g => { mouth.x = g.position.x; mouth.z = g.position.z; mouth.y = g.position.y + (g.height || 7) * 0.85; return mouth; };

  // ---- game events
  const on = (n, f) => events.on(n, p => { if (ctx) f(p); });
  on('hero:swing', ({ weapon, attack }) => {
    const big = attack === 'slash3' || attack === 'hamstring' || attack === 'thrust2', v = voice('swing', { gain: 1.4, dur: 0.6, prio: 2, echo: 0.05 }); if (!v) return;
    if (weapon === 'spear') { noise(v, { at: 0.08, f0: 700, f1: 2400, q: 2.2, a: 0.07, d: 0.13, g: big ? 0.6 : 0.45 }); noise(v, { at: 0.05, type: 'lowpass', f0: 300, f1: 700, a: 0.06, d: 0.12, g: 0.25 }); }
    else { noise(v, { at: 0.06, f0: big ? 500 : 800, f1: big ? 1900 : 2900, q: 1.5, a: big ? 0.13 : 0.08, d: big ? 0.24 : 0.15, g: big ? 0.65 : 0.45 }); noise(v, { at: 0.1, f0: 5200, f1: 3200, q: 6, a: 0.05, d: 0.12, g: 0.12 }); }
  });
  on('giant:hit', ({ giant, part, point, crit, killed, weapon, attack }) => {
    const arrow = weapon === 'bow', heavy = attack === 'slash3' || attack === 'hamstring' || attack === 'thrust2' || attack === 'throw' || killed;
    const v = voice('hit', { pos: point, ref: 10, dur: 1.3, prio: 3, gain: arrow ? 1.3 : 1.9, echo: 0.1 }); if (!v) return; const w = arrow ? 0.45 : heavy ? 1.3 : 0.9;
    tone(v, { f0: 190 / w, f1: 48, d: 0.12 + 0.14 * w, g: 0.8 * w }); noise(v, { type: 'lowpass', f0: 1500, f1: 220, d: 0.13 * w + 0.03, g: 0.75 }); noise(v, { f0: rnd(1500, 2100), q: 1.2, d: 0.045, g: 0.8 }); noise(v, { f0: 520, f1: 300, q: 1.1, d: 0.1 * w + 0.03, g: 0.8 });
    if (part === 'head') { noise(v, { f0: 2700, q: 5, d: 0.05, g: 0.9 }); tone(v, { type: 'triangle', f0: 620, f1: 260, d: 0.07, g: 0.45 }); }
    if (weapon === 'sword') noise(v, { at: 0.012, f0: 4300, f1: 2400, q: 2, a: 0.01, d: 0.1, g: 0.22 });
    if (crit) { ring(v, 523, 0.2, 0.9); noise(v, { at: 0.01, f0: 3400, q: 3, d: 0.09, g: 0.6 }); }
  });
  on('giant:attack', ({ giant, action }) => { if (action === 'roar') return; const k = kind(giant), v = voice('grunt' + giant.id, { pos: head(giant), ref: 14, dur: 0.8, prio: 3, gap: 0.3, gain: 0.4, echo: 0.22 }); if (v) throat(v, { f: k.f * 1.25 * rnd(0.94, 1.06), len: action === 'throw' ? 0.75 : 0.5, size: k.size, bend: [0.85, 1.15, 0.95], vowel: [350, 720, 1700] }); });
  on('giant:roar', ({ giant }) => { const k = kind(giant), v = voice('roar' + giant.id, { pos: head(giant), ref: 20, dur: 2.4, prio: 5, gap: 0.8, gain: 0.62, echo: 0.4 }); if (v) throat(v, { f: k.f * rnd(0.95, 1.05), len: 1.5 + 0.5 * k.size, size: k.size, bend: [0.8, 1.45, 0.65], vowel: [560, 1050, 2400], rough: 22 / k.size + 6 }); });
  on('giant:step', ({ giant, x, z }) => { const k = kind(giant), v = voice('step' + giant.id, { pos: { x, y: 2, z }, ref: 10, dur: 0.8, prio: 1, gap: 0.12, gain: 0.85 * k.size }); if (v) { thump(v, k.size * 1.1); noise(v, { f0: 900, q: 0.8, a: 0.01, d: 0.09, g: 0.12 }); } });
  on('giant:impact', ({ giant, action, x, z, power = 0.7 }) => {
    if (action === 'throw' || action === 'roar') return; const k = kind(giant), pos = { x, y: 2, z };
    if (action === 'sweep') { const v = voice('sweep', { pos, gain: 1.5, ref: 11, dur: 0.8, prio: 3 }); if (v) { noise(v, { f0: 170, f1: 620, q: 1, a: 0.14, d: 0.35, g: 1 }); noise(v, { type: 'lowpass', f0: 140, f1: 260, a: 0.12, d: 0.3, g: 0.9 }); } return; }
    const v = voice('impact', { pos, ref: 14, dur: 1.7, prio: 4, gain: 0.9 + 0.7 * power, echo: 0.3 }); if (!v) return;
    thump(v, 1.8 * k.size); tone(v, { f0: 60, f1: 24, a: 0.01, d: 0.8, g: 0.8 }); noise(v, { f0: 700, f1: 200, q: 0.7, d: 0.3, g: 0.6 }); rubble(v, action === 'stomp' ? 0.7 : 0.45);
  });
  on('giant:downed', ({ giant }) => { const k = kind(giant), v = voice('downed', { pos: head(giant), ref: 16, dur: 1.5, prio: 4, gain: 0.6, echo: 0.3 }); if (v) { throat(v, { f: k.f * 1.5, len: 0.9, size: k.size, bend: [1.2, 1, 0.55], vowel: [480, 900, 2000], g: 0.8 }); noise(v, { f0: 2200, q: 2, d: 0.08, g: 0.5 }); } });
  on('giant:died', ({ giant }) => { aggro.delete(giant); const k = kind(giant), v = voice('gdie' + giant.id, { pos: head(giant), ref: 20, dur: 2.8, prio: 5, gain: 0.6, echo: 0.4 }); if (v) throat(v, { f: k.f * 1.5, len: 2.3, size: k.size, bend: [1.1, 0.95, 0.38], vowel: [520, 900, 2000], rough: 17 }); });
  on('giant:aggro', ({ giant }) => aggro.add(giant));
  on('boulder:thrown', ({ giant }) => {
    const v = voice('whistle', { pos: head(giant), ref: 26, dur: 1.9, prio: 3, gain: 0.7, gap: 0.1 }); if (!v) return; whistle = v;
    noise(v, { type: 'lowpass', f0: 260, f1: 700, a: 0.05, d: 0.3, g: 0.7 }); noise(v, { at: 0.12, f0: 950, f1: 420, q: 9, a: 0.75, hold: 0.3, d: 0.5, g: 1.5 }); noise(v, { at: 0.12, type: 'lowpass', f0: 420, f1: 200, a: 0.8, hold: 0.2, d: 0.5, g: 0.6 });
  });
  on('boulder:landed', ({ point }) => {
    if (whistle && whistle.end > ctx.currentTime) whistle.in.gain.setTargetAtTime(0, ctx.currentTime, 0.03); whistle = null;
    const v = voice('crash', { pos: point, ref: 14, dur: 1.9, prio: 4, gain: 1.8, echo: 0.35 }); if (!v) return; thump(v, 2.1); noise(v, { f0: 1500, f1: 260, q: 0.6, d: 0.38, g: 0.95 }); noise(v, { f0: 2600, q: 1, d: 0.05, g: 0.8 }); rubble(v, 1.0, 0.45);
  });
  on('hero:draw', () => { const v = voice('draw', { gain: 2.2, dur: 1, prio: 2, gap: 0.2, echo: 0 }); if (!v) return; let t = 0; for (let i = 0; i < 17; i++) { t += rnd(0.03, 0.065); noise(v, { at: t, f0: 480 + i * 32 + rnd(-40, 40), q: 13, d: 0.03, g: 0.55 + i * 0.025 }); } noise(v, { type: 'bandpass', f0: 300, f1: 620, q: 5, a: 0.4, d: 0.4, g: 0.14 }); });
  on('hero:shoot', ({ weapon, charge = 1 }) => {
    const v = voice('shoot', { dur: 1, prio: 3, echo: 0.1 }); if (!v) return;
    if (weapon === 'spear') { noise(v, { f0: 420, f1: 1700, q: 1.3, a: 0.06, d: 0.34, g: 0.75 }); tone(v, { f0: 150, f1: 70, d: 0.12, g: 0.4 }); return; }
    pluck(v, 98 + 30 * charge, 0, 0.75, 0.35); tone(v, { f0: 240, f1: 90, d: 0.09, g: 0.6 }); noise(v, { f0: 1300, q: 1, d: 0.03, g: 0.6 }); noise(v, { at: 0.02, f0: 3600, f1: 1500, q: 3, a: 0.02, d: 0.24, g: 0.35 * (0.4 + charge) });
  });
  on('arrow:stuck', ({ point }) => { const v = voice('astuck', { pos: point, ref: 12, dur: 0.4, prio: 1, gain: 1 }); if (v) { tone(v, { f0: 300, f1: 130, d: 0.07, g: 0.8 }); noise(v, { f0: 1200, q: 2, d: 0.035, g: 0.8 }); tone(v, { type: 'triangle', f0: 410, f1: 380, d: 0.16, g: 0.18 }); } });
  on('spear:stuck', ({ point }) => { const v = voice('sstuck', { pos: point, ref: 14, dur: 0.9, prio: 3 }); if (!v) return; tone(v, { f0: 190, f1: 70, d: 0.14, g: 0.9 }); noise(v, { type: 'lowpass', f0: 1400, f1: 300, d: 0.08, g: 0.7 }); for (let i = 0; i < 9; i++) tone(v, { at: 0.04 + i * 0.042, type: 'triangle', f0: 176, d: 0.035, g: 0.3 * (1 - i / 9) }); });
  const take = () => { const v = voice('take', { dur: 0.8, prio: 2, echo: 0.05 }); if (v) { tone(v, { type: 'triangle', f0: 330, f1: 250, d: 0.07, g: 0.5 }); noise(v, { f0: 900, q: 2, d: 0.05, g: 0.5 }); ring(v, 880, 0.07, 0.4); } };
  on('spear:picked', take); on('spear:returned', take);
  on('hero:weapon', ({ weapon }) => { const v = voice('weapon', { dur: 0.5, prio: 1, echo: 0 }); if (!v) return; if (weapon === 'sword') { noise(v, { f0: 2600, f1: 4800, q: 5, a: 0.05, d: 0.12, g: 0.4 }); ring(v, 1250, 0.04, 0.35); } else { noise(v, { f0: 700, f1: 1100, q: 3, a: 0.03, d: 0.09, g: 0.5 }); tone(v, { type: 'triangle', f0: 260, f1: 190, d: 0.07, g: 0.35, at: 0.05 }); } });
  on('hero:roll', () => { const v = voice('roll', { dur: 0.7, prio: 2, echo: 0.04 }); if (v) { noise(v, { f0: 500, f1: 1200, q: 0.8, a: 0.09, d: 0.2, g: 0.4 }); tone(v, { at: 0.2, f0: 110, f1: 55, d: 0.13, g: 0.5 }); noise(v, { at: 0.2, f0: 1500, f1: 800, q: 0.8, a: 0.04, d: 0.22, g: 0.3 }); } });
  on('hero:step', ({ speed = 5 }) => { const v = voice('foot', { dur: 0.25, prio: 0, gap: 0.12, gain: 0.22 + Math.min(0.25, speed * 0.028), echo: 0 }); if (v) { noise(v, { f0: rnd(1100, 1700), q: 0.8, a: 0.008, d: 0.07, g: 0.7 }); tone(v, { f0: rnd(95, 120), f1: 60, d: 0.06, g: 0.8 }); } });
  on('hero:drink', () => { const v = voice('drink', { dur: 1.2, prio: 2, echo: 0 }); if (!v) return; for (let i = 0; i < 3; i++) { tone(v, { at: 0.18 + i * 0.27, f0: 210 + i * 25, f1: 480 + i * 40, a: 0.02, d: 0.09, g: 0.42 }); noise(v, { at: 0.16 + i * 0.27, type: 'lowpass', f0: 600, d: 0.06, g: 0.3 }); } });
  on('hero:hit', () => { const v = voice('hurt', { dur: 0.7, prio: 5, gap: 0.15 }); if (v) { tone(v, { f0: 130, f1: 42, d: 0.25, g: 0.9 }); noise(v, { f0: 900, f1: 300, q: 0.8, d: 0.11, g: 0.8 }); ring(v, 390, 0.08, 0.35); throat(v, { at: 0.03, f: 138, len: 0.3, g: 0.5, size: 0.75, bend: [1.2, 1.05, 0.75], vowel: [620, 1150, 2500], rough: 40 }); } });
  on('hero:dodged', () => { const v = voice('dodge', { dur: 0.5, prio: 2 }); if (v) noise(v, { f0: 1600, f1: 500, q: 1.4, a: 0.03, d: 0.28, g: 0.5 }); });
  on('hero:noStamina', () => { const v = voice('tired', { dur: 0.4, prio: 1, gap: 0.5, echo: 0 }); if (v) noise(v, { f0: 1100, f1: 700, q: 2, a: 0.07, d: 0.2, g: 0.32 }); });
  on('hero:lock', ({ giant }) => { const v = voice('lock', { dur: 0.3, prio: 0, echo: 0 }); if (v) tone(v, { type: 'triangle', f0: giant ? 587 : 440, d: 0.07, g: 0.16 }); });
  on('hero:died', () => { const v = voice('died', { dur: 4, prio: 9, echo: 0.4 }); if (!v) return; thump(v, 2.4, 0.05); [7, 5, 4, 2, 0].forEach((n, i) => pluck(v, note(n) / 1, 0.45 + i * 0.36, 0.42, 0.3)); pluck(v, note(0) / 2, 2.25, 0.5, 0.3); });
  on('game:level', () => { const v = voice('level', { dur: 4, prio: 9, gap: 1, echo: 0.35 }); if (!v) return; [0, 2, 4, 5, 4, 7, 9, 10].forEach((n, i) => pluck(v, note(n), i * 0.13, 0.4, 0.55)); [0, 4, 7].forEach((n, i) => pluck(v, note(n), 1.22 + i * 0.03, 0.4, 0.5)); });
  on('game:wave', () => { const v = voice('wave', { dur: 2.6, prio: 8, gap: 1, echo: 0.4 }); if (!v) return; for (let i = 0; i < 4; i++) drumHit(v, i * 0.19, 0.4 + i * 0.13, true); pluck(v, note(0) / 2, 0.78, 0.5, 0.4); pluck(v, note(4) / 2, 0.8, 0.4, 0.4); });
  events.on('ui:volume', ({ value }) => { volume = Math.max(0, Math.min(1, value)); applyGain(); });
  events.on('ui:mute', ({ muted: m }) => { if (m !== muted) setMuted(m); });

  function drumHit(v, at, g, low) { // frame drum: skin with a falling pitch, and the slap of the hand
    if (low) { tone(v, { at, f0: 104, f1: 68, a: 0.003, d: 0.42, g }); tone(v, { at, f0: 168, f1: 128, a: 0.003, d: 0.2, g: g * 0.45 }); tone(v, { at, f0: 262, f1: 228, a: 0.002, d: 0.12, g: g * 0.2 }); noise(v, { at, type: 'lowpass', f0: 700, f1: 200, d: 0.05, g: g * 0.35 }); }
    else { tone(v, { at, f0: 250, f1: 205, a: 0.002, d: 0.1, g: g * 0.4 }); noise(v, { at, f0: 1500, q: 1.2, d: 0.05, g: g * 0.35 }); }
  }
  // a slow 7/8 (3+2+2), as in dances still played in Greece
  const PATTERN = [1, 0, 0.35, 0.8, 0, 0.7, 0.3];
  function drums(dt, hero, giants) {
    for (const g of aggro) if (g.removed || !g.alive || (giants.length && !giants.includes(g))) aggro.delete(g);
    let want = 0; if (hero?.alive !== false) for (const g of aggro) want += g.kind === 'king' ? 0.7 : 0.38; want = Math.min(1, want);
    drumLevel += (want - drumLevel) * (1 - Math.exp(-dt * (want > drumLevel ? 0.9 : 0.35)));
    const now = ctx.currentTime; if (drumLevel < 0.03) { nextBeat = 0; beat = 0; return; }
    if (nextBeat < now) nextBeat = now + 0.02;
    while (nextBeat < now + lookahead) {
      const s = beat % 7, p = PATTERN[s]; const soft = p < 0.5;
      if (p && !(soft && drumLevel < 0.45)) { const v = voice('drum', { dur: 0.6 + nextBeat - now, prio: 6, gap: 0, echo: 0.12, gain: 0.16 + 0.36 * drumLevel }); if (v) drumHit(v, nextBeat - now, p, !soft); }
      nextBeat += 0.235 - 0.03 * drumLevel; beat++;
    }
  }

  function startBeds() {
    if (beds) return; const loop = (buf, rate = 1) => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; if (buf.loopFrom) { s.loopStart = buf.loopFrom; s.loopEnd = buf.duration; } s.playbackRate.value = rate; s.start(0, buf.loopFrom || 0); return s; };
    const lfo = (f, depth, target) => { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = f; g.gain.value = depth; o.connect(g).connect(target); o.start(); };
    const filt = (type, f, q) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; };
    const surf = ctx.createGain(), wind = ctx.createGain(); surf.gain.value = 0.3; wind.gain.value = 0.1; surf.connect(bus); wind.connect(bus);
    // two sets of waves, out of step, on either side
    [[0.083, -0.45, 1], [0.061, 0.45, 0.83]].forEach(([f, pan, r]) => { const g = ctx.createGain(), hiss = ctx.createGain(), p = ctx.createStereoPanner(); p.pan.value = pan; g.gain.value = 0.55; hiss.gain.value = 0.035; lfo(f, 0.36, g.gain); lfo(f, 0.03, hiss.gain); loop(brown, r).connect(filt('lowpass', 620, 0.4)).connect(g).connect(p); loop(white, r).connect(filt('bandpass', 2300, 0.5)).connect(hiss).connect(p); p.connect(surf); });
    const w = filt('bandpass', 420, 1.6); lfo(0.047, 190, w.frequency); lfo(0.113, 80, w.frequency); const wg = ctx.createGain(); wg.gain.value = 0.7; lfo(0.071, 0.35, wg.gain); loop(brown, 1.9).connect(w).connect(wg).connect(wind); beds = { surf, wind };
  }
  function applyGain() { if (ctx) master.gain.setTargetAtTime(muted ? 0 : volume, ctx.currentTime, 0.03); }
  function setMuted(m) { muted = !!m; applyGain(); events.emit('ui:muted', { muted }); }

  let bedT = 0;
  function update(dt, { hero, giants = [] } = {}) {
    if (!ctx) return; reap(); drums(dt, hero, giants);
    if (beds && (bedT -= dt) < 0) { // nearer the harbour the surf is louder; higher up, the wind
      bedT = 0.3; const z = camera ? camera.matrixWorld.elements[14] : 0, y = camera ? camera.matrixWorld.elements[13] : 4, k = Math.max(0, Math.min(1, (z + 70) / 100));
      beds.surf.gain.setTargetAtTime(0.1 + 0.34 * k * k, ctx.currentTime, 0.5); beds.wind.gain.setTargetAtTime(0.1 + 0.008 * Math.max(0, Math.min(20, y - 4)) + 0.05 * (1 - k), ctx.currentTime, 0.5);
    }
  }
  function unlock() {
    if (!ctx) { const C = globalThis.AudioContext || globalThis.webkitAudioContext; if (!C) return; try { init(new C({ latencyHint: 'interactive' })); startBeds(); } catch (e) { console.warn('No sound:', e); ctx = null; return; } }
    if (ctx.state === 'suspended') ctx.resume?.()?.catch?.(() => {});
  }
  if (context) init(context);
  return { unlock, setMuted, get muted() { return muted; }, update, startBeds, get voiceCount() { return voices.length; } };
}
