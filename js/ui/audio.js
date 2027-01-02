// What is heard, and when. Blows, steps, voices of giants and crowds are recordings (samples.js), the music too (music.js); wind, surf and a few small sounds are made here.
// Nothing is created until unlock(), unless a context is passed in (used for offline tests). One man alone never has a voice.
import { FIRES, HORSE } from '../troy/layout.js';
import { createSamples } from './samples.js';
import { createMusic } from './music.js';
const GIANT = { brute: { rate: 1, size: 1 }, hurler: { rate: 1.18, size: 0.8 }, king: { rate: 0.76, size: 1.45 } };
const MAX_VOICES = 30;
const rnd = (a, b) => a + Math.random() * (b - a);

export function createAudio({ events, camera, context = null, lookahead = 0.18 }) {
  let ctx = null, bus, wet, master, final, white, brown, sounds = null, music = null, score = null, muted = false, volume = 0.8, beds = null;
  const voices = [], last = {}, aggro = new Set();
  let level = 'telepylos', inside = false, stage = 0, alarm = false, troy = null, timberT = 3, bedT = 0, cryT = 14, quiet = false, sneaking = false, tension = 0, beatRate = 0, beatUntil = 0, nextHeart = 0, spotted = null, hush = null; const strides = new WeakMap();
  let begun = false, fight = 0, calmT = 0, heldT = 0, sting = 0, whistle = null;

  function init(c) {
    ctx = c; const sr = ctx.sampleRate;
    white = ctx.createBuffer(1, sr * 2, sr); brown = ctx.createBuffer(1, sr * 6, sr);
    const w = white.getChannelData(0), b = brown.getChannelData(0); for (let i = 0; i < w.length; i++) w[i] = Math.random() * 2 - 1;
    let y = 0; for (let i = 0; i < b.length; i++) { y = (y + 0.02 * (Math.random() * 2 - 1)) / 1.02; b[i] = y * 3.4; }
    const N = sr >> 1; for (let i = 0; i < N; i++) { const k = i / N, j = b.length - N + i; b[j] = b[j] * Math.cos(k * Math.PI / 2) + b[i] * Math.sin(k * Math.PI / 2); } // seamless from N onward
    brown.loopFrom = N / sr;

    bus = ctx.createGain(); bus.gain.value = 0.85;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 5; comp.knee.value = 12; comp.attack.value = 0.004; comp.release.value = 0.22;
    const pre = ctx.createGain(); pre.gain.value = 0.5; // the shaper reads -1..1, so this leaves headroom of 2 before it flattens
    const clip = ctx.createWaveShaper(), cc = new Float32Array(2049); for (let i = 0; i < 2049; i++) cc[i] = Math.tanh((i / 1024 - 1) * 2) * 0.98; clip.curve = cc;
    master = ctx.createGain(); master.gain.value = muted ? 0 : volume;
    // the last step: where music and blows together would be too loud, the peaks are rounded off instead of crackling
    final = ctx.createWaveShaper(); const room = ctx.createGain(), lc = new Float32Array(4097); room.gain.value = 0.4; for (let i = 0; i < 4097; i++) { const x = (i / 2048 - 1) * 2.5, a = Math.abs(x); lc[i] = a < 0.65 ? x : Math.sign(x) * (0.65 + 0.33 * Math.tanh((a - 0.65) / 0.33)); } final.curve = lc; master.connect(room).connect(final).connect(ctx.destination);
    bus.connect(comp).connect(pre).connect(clip).connect(master);
    // echo from the cliffs
    const ir = ctx.createBuffer(2, sr * 1.9 | 0, sr);
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); let lp = 0; for (let i = 0; i < d.length; i++) { const t = i / sr, k = 0.55 - 0.42 * Math.min(1, t); lp += k * ((Math.random() * 2 - 1) - lp); d[i] = t < 0.035 ? 0 : lp * Math.exp(-t * 3.1); } }
    const conv = ctx.createConvolver(); conv.buffer = ir; wet = ctx.createGain(); wet.gain.value = level === 'troy' ? 0.6 : 1; wet.connect(conv).connect(bus);
    sounds = createSamples(ctx, { onError: e => console.warn('No sound:', e) }); score = ctx.createGain(); score.gain.value = 0.9; score.connect(master); music = createMusic(ctx, score, sounds);
    sounds.load(); learn();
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
  function voice(name, { pos, ref = 9, gain = 1, dur = 1, prio = 1, gap = 0.03, echo = 0.12, group = null, max = 4 } = {}) {
    if (!ctx || (muted && !context)) return null;
    const t = ctx.currentTime + 0.004; if (last[name] !== undefined && t - last[name] < gap) return null;
    const { pan, d } = locate(pos, ref); let g = place.g; const muffled = inside && pos && d > 5; if (muffled) g *= 0.5; if (g * gain < 0.012) return null;
    reap();
    if (group) { // people: each kind of sound has its own small limit, and the nearest win
      prio += 0.9 * (1 - Math.min(d, 45) / 45); let n = 0, k = -1; for (let i = 0; i < voices.length; i++) if (voices[i].group === group) { n++; if (k < 0 || voices[i].prio < voices[k].prio) k = i; }
      if (n >= max) { const o = voices[k]; if (o.prio >= prio || t - o.t < 0.05) return null; o.out.disconnect(); o.in.disconnect(); o.send?.disconnect(); voices.splice(k, 1); }
    }
    if (voices.length >= MAX_VOICES) {
      let k = -1; for (let i = 0; i < voices.length; i++) if (voices[i].prio <= prio && (k < 0 || voices[i].prio < voices[k].prio || (voices[i].prio === voices[k].prio && voices[i].end < voices[k].end))) k = i;
      if (k < 0) return null; const o = voices[k]; o.out.disconnect(); o.send?.disconnect(); voices.splice(k, 1);
    }
    last[name] = t;
    const input = ctx.createGain(), out = ctx.createStereoPanner(); input.gain.value = g * gain; out.pan.value = pan;
    if (muffled || d > 14) { const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = muffled ? 480 : Math.max(700, 15000 * 14 / d - 1500); input.connect(lp).connect(out); } else input.connect(out);
    out.connect(bus); let send = null; if (echo) { send = ctx.createGain(); send.gain.value = echo * Math.min(2.2, 1 + d / 30); out.connect(send).connect(wet); }
    const v = { in: input, out, send, t, end: t + dur + 0.1, prio, group }; voices.push(v); return v;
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
  /** a recorded sound in a voice; a little different each time */
  const hit = (v, name, g = 1, { at = 0, rate = 1, vary = 0.06, ...o } = {}) => sounds.play(name, v.in, v.t + at, { g, rate: rate * rnd(1 - vary, 1 + vary), ...o });
  /** a short piece of music that stands in front of everything else, once it is loaded */
  const pieces = new Map();
  function phrase(name, g = 1, keep = 3) { const go = b => { const s = ctx.createBufferSource(), e = ctx.createGain(); s.buffer = b; e.gain.value = g; s.connect(e).connect(master); s.start(); sting = keep; }; if (muted && !context) return; const b = pieces.get(name); if (b) go(b); }
  const learn = () => { for (const n of ['level', 'fall', 'wave', 'helen']) sounds.fetchBuffer(`music/${n}.m4a`).then(b => pieces.set(n, b), () => {}); };
  const thump = (v, w = 1, at = 0) => { tone(v, { at, f0: 105 / Math.sqrt(w), f1: 30 / Math.sqrt(w), a: 0.004, d: 0.32 * Math.sqrt(w), g: 0.95 }); noise(v, { at, type: 'lowpass', f0: 620, f1: 120, d: 0.2 * w, g: 0.8 }); };
  const ring = (v, f, g, d = 0.7) => { [1, 2.76, 5.4, 8.93].forEach((k, i) => tone(v, { f0: f * k, d: d / (1 + i * 0.6), g: g / (1 + i) })); };
  const kind = g => GIANT[g?.kind] || GIANT.brute;
  const mouth = { x: 0, y: 0, z: 0 }; const head = g => { mouth.x = g.position.x; mouth.z = g.position.z; mouth.y = g.position.y + (g.height || 7) * 0.85; return mouth; };

  // ---- game events
  const on = (n, f) => events.on(n, p => { if (ctx) f(p); });
  on('hero:swing', ({ weapon, attack }) => {
    const big = attack === 'slash3' || attack === 'hamstring' || attack === 'thrust2', v = voice('swing', { gain: 1, dur: 0.8, prio: 2, echo: 0.05 }); if (!v) return;
    if (weapon === 'spear') hit(v, 'swing', 0.9, { at: 0.07, rate: 1.12 }); else hit(v, big ? 'swingbig' : 'swing', big ? 1 : 0.9, { at: big ? 0.05 : 0.06 });
  });
  on('giant:hit', ({ giant, part, point, crit, killed, weapon, attack, dealt }) => {
    if (giant?.human) return hitPerson(giant, part, point, crit, killed, weapon, attack, dealt);
    const arrow = weapon === 'bow', heavy = attack === 'slash3' || attack === 'hamstring' || attack === 'thrust2' || attack === 'throw' || killed;
    const v = voice('hit', { pos: point, ref: 10, dur: 1.3, prio: 3, gain: 1, echo: 0.1 }); if (!v) return;
    hit(v, heavy ? 'kill' : 'flesh', arrow ? 0.8 : 1.1, { rate: arrow ? 1.1 : 0.86 }); if (arrow) hit(v, 'arrowhit', 0.7); if (part === 'head') hit(v, 'parry', 0.5, { rate: 0.8 }); if (crit) hit(v, 'helmet', 0.6, { rate: 0.7 });
  });
  on('giant:attack', ({ giant, action }) => { if (action === 'roar' || giant.human) return; const k = kind(giant), v = voice('grunt' + giant.id, { pos: head(giant), ref: 14, dur: 1.5, prio: 3, gap: 0.3, gain: 0.75, echo: 0.22 }); if (v) hit(v, 'giantgrunt', 1, { rate: k.rate }); });
  on('giant:roar', ({ giant }) => { if (giant.human) return shout(giant); const k = kind(giant), v = voice('roar' + giant.id, { pos: head(giant), ref: 20, dur: 3.6, prio: 5, gap: 0.8, gain: 0.95, echo: 0.4 }); if (v) hit(v, 'giantroar', 1, { rate: k.rate }); });
  on('giant:step', ({ giant, x, z }) => { if (giant.human) return tread({ x, y: giant.position.y, z }, 4); const k = kind(giant), v = voice('step' + giant.id, { pos: { x, y: 2, z }, ref: 10, dur: 1.3, prio: 1, gap: 0.12, gain: 0.85 * k.size }); if (v) hit(v, 'giantstep', 1, { rate: 1 / Math.sqrt(k.size) }); });
  on('giant:impact', ({ giant, action, x, z, power = 0.7 }) => {
    if (action === 'throw' || action === 'roar') return; if (giant.human) return blow(giant, action, x, z); const k = kind(giant), pos = { x, y: 2, z };
    if (action === 'sweep') { const v = voice('sweep', { pos, gain: 1.3, ref: 11, dur: 1.2, prio: 3 }); if (v) hit(v, 'swingbig', 1.2, { rate: 0.6 }); return; }
    const v = voice('impact', { pos, ref: 14, dur: 2.6, prio: 4, gain: 0.7 + 0.5 * power, echo: 0.3 }); if (v) { hit(v, 'slam', 1, { rate: 1 / Math.sqrt(k.size) }); tone(v, { f0: 60, f1: 24, a: 0.01, d: 0.8, g: 0.5 }); }
  });
  on('giant:downed', ({ giant }) => { if (giant.human) return fallen(giant, false); const k = kind(giant), v = voice('downed', { pos: head(giant), ref: 16, dur: 2, prio: 4, gain: 0.8, echo: 0.3 }); if (v) { hit(v, 'giantgrunt', 1, { rate: k.rate * 0.85 }); hit(v, 'slam', 0.6, { at: 0.5 }); } });
  on('giant:died', ({ giant }) => { aggro.delete(giant); if (giant.human) return fallen(giant, true); const k = kind(giant), v = voice('gdie' + giant.id, { pos: head(giant), ref: 20, dur: 4.6, prio: 5, gain: 0.9, echo: 0.4 }); if (v) hit(v, 'giantdie', 1, { rate: k.rate }); });
  on('giant:aggro', ({ giant }) => aggro.add(giant));
  on('boulder:thrown', ({ giant }) => {
    const v = voice('whistle', { pos: head(giant), ref: 26, dur: 1.9, prio: 3, gain: 0.7, gap: 0.1 }); if (!v) return; whistle = v;
    noise(v, { type: 'lowpass', f0: 260, f1: 700, a: 0.05, d: 0.3, g: 0.7 }); noise(v, { at: 0.12, f0: 950, f1: 420, q: 9, a: 0.75, hold: 0.3, d: 0.5, g: 1.5 }); noise(v, { at: 0.12, type: 'lowpass', f0: 420, f1: 200, a: 0.8, hold: 0.2, d: 0.5, g: 0.6 });
  });
  on('boulder:landed', ({ point }) => {
    if (whistle && whistle.end > ctx.currentTime) whistle.in.gain.setTargetAtTime(0, ctx.currentTime, 0.03); whistle = null;
    const v = voice('crash', { pos: point, ref: 14, dur: 3, prio: 4, gain: 1.2, echo: 0.35 }); if (!v) return; hit(v, 'slam', 1, { rate: 0.85 }); hit(v, 'slam', 0.5, { at: 0.12, rate: 1.2 });
  });
  // ---- people (Troy). A mouth at human height, a voice of one's own, and small limits, for dozens fight at once.
  const lips = g => { mouth.x = g.position.x; mouth.z = g.position.z; mouth.y = g.position.y + (g.height || 1.85) * 0.88; return mouth; };
  /** A group of men: a recorded crowd, at most once in six seconds. */
  function warCry(side, { pos = null, gain = 0.5, at = 0, far = 0, echo = 0.5, force = false } = {}) {
    if (muted && !context) return false; const t = ctx.currentTime; if (!force && last.cry !== undefined && t - last.cry < 6) return false;
    const v = voice('cry', { pos, ref: 16, gain, dur: at + 4.8, prio: 7, gap: 0, echo }); if (!v || !hit(v, 'cry', 1, { at, rate: side === 'greek' ? 1.03 : 0.93, low: far })) return false; last.cry = t + at; return true;
  }
  function hitPerson(g, part, point, crit, killed, weapon, attack, dealt) {
    if (attack === 'takedown') { hush = g; const v = voice('takedown', { pos: point, ref: 5, dur: 0.8, prio: 4, gain: 0.5, echo: 0.02 }); if (v) { hit(v, 'flesh', 0.7, { rate: 0.9, low: 2500 }); hit(v, 'gear', 0.4, { at: 0.05 }); } return; }
    const arrow = weapon === 'bow', heavy = crit || killed || attack === 'slash3' || attack === 'hamstring' || attack === 'throw', v = voice('hit', { pos: point, ref: 9, dur: 1.1, prio: 4, gain: 1, echo: 0.09 }); if (!v) return;
    if (dealt === 0) { hit(v, 'shield', 1.2); return; }
    hit(v, heavy ? 'kill' : 'flesh', arrow ? 0.85 : 1.1); if (arrow) hit(v, 'arrowhit', 0.6); else if (!heavy) hit(v, 'armour', 0.45, { at: 0.02 }); if (part === 'head') hit(v, 'helmet', 0.7); else if (crit) hit(v, 'bronze', 0.6, { rate: 0.85 });
  }
  function blow(g, action, x, z) {
    if (action === 'shoot') return; const big = action === 'heavy', v = voice('blow', { pos: { x, y: g.position.y + 1.2, z }, ref: 6, dur: 0.8, prio: 2, gain: 0.6, echo: 0.04, group: 'clash', max: 6 }); if (v) hit(v, big ? 'swingbig' : 'swing', action === 'bash' ? 0.6 : 0.9, { vary: 0.12 });
  }
  function fallen(g, dead) {
    if (dead && spotted && spotted.soldier === g) { spotted.v.in.gain.setTargetAtTime(0, ctx.currentTime, 0.03); spotted = null; }
    const soft = hush === g || g.hushed; if (hush === g) hush = null;
    const v = voice('fallen' + g.id, { pos: g.position, ref: soft ? 4 : 7, dur: 2, prio: dead ? 3 : 2, gain: soft ? 0.3 : 0.7, echo: soft ? 0.03 : 0.12, group: 'falls', max: 3 }); if (v) hit(v, soft ? 'fallsoft' : 'fall', 1, { at: dead ? 0.55 : 0.28, vary: 0.1 });
  }
  // A single man never calls out; in the war his shout is taken up by the men around him.
  function shout(g) { if (!quiet && (stage > 0 || alarm) && Math.random() < 0.4) warCry(g.faction === 'greek' ? 'greek' : 'trojan', { pos: lips(g), gain: 0.5 }); }
  function tread(pos, sp) { const v = voice('tread', { pos, ref: 4, dur: 0.5, prio: 0, gap: 0.05, gain: (0.2 + Math.min(0.2, sp * 0.03)) * (quiet ? 1.4 : 1), echo: 0.05, group: 'steps', max: 5 }); if (v) { hit(v, 'step', 1, { vary: 0.1 }); if (Math.random() < 0.3) hit(v, 'armour', 0.35, { vary: 0.12 }); } }
  on('clash', ({ x, y, z, kind: what }) => {
    const v = voice('clash', { pos: { x, y, z }, ref: 6, dur: 1, prio: 1, gap: 0.05, gain: what === 'miss' ? 0.45 : 0.75, echo: 0.14, group: 'clash', max: 6 }); if (!v) return;
    hit(v, what === 'shield' ? (Math.random() < 0.7 ? 'shield' : 'bronze') : what === 'flesh' ? 'flesh' : Math.random() < 0.6 ? 'parry' : 'swing', 1, { vary: 0.1 });
  });
  on('soldier:shout', ({ soldier }) => shout(soldier));
  on('soldier:arrow', ({ soldier }) => { const v = voice('bowman', { pos: lips(soldier), ref: 7, dur: 0.7, prio: 2, gap: 0.06, gain: 0.7, echo: 0.08, group: 'clash', max: 6 }); if (v) hit(v, 'loose', 1, { vary: 0.1 }); });
  on('greek:died', ({ soldier }) => fallen(soldier, true));
  on('villager:died', ({ villager }) => { const v = voice('townfall', { pos: villager.position, ref: 6, dur: 1.6, prio: 2, gap: 0.1, gain: 0.55, echo: 0.1, group: 'falls', max: 3 }); if (v) { hit(v, 'flesh', 0.6, { rate: 0.9 }); hit(v, 'fallsoft', 1, { at: 0.45 }); } });
  on('villager:safe', ({ villager }) => { const v = voice('door', { pos: villager.position, ref: 6, dur: 1.2, prio: 1, gap: 0.1, gain: 0.8, echo: 0.14, group: 'doors', max: 2 }); if (v) hit(v, 'door', 1); });
  // Wood under strain: slow slips of a saw wave ringing in the grain
  function creak(v, { at = 0, len = 0.6, f = 38, g = 0.3 }) {
    const t = v.t + at, o = ctx.createOscillator(), e = ctx.createGain(); o.type = 'sawtooth'; o.frequency.setValueAtTime(f * 0.8, t); for (let i = 1; i <= 5; i++) o.frequency.linearRampToValueAtTime(f * rnd(0.75, 1.5), t + len * i / 5);
    env(e.gain, t, len * 0.25, len * 0.35, len * 0.4, g); for (const [F, q, k] of [[430, 9, 1], [910, 11, 0.8], [1720, 10, 0.4]]) { const b = ctx.createBiquadFilter(), bg = ctx.createGain(); b.type = 'bandpass'; b.frequency.value = F * rnd(0.88, 1.12); b.Q.value = q; bg.gain.value = k * 3; o.connect(b).connect(bg).connect(e); }
    e.connect(v.in); o.start(t); o.stop(t + len + 0.03);
  }
  on('troy:alarm', () => {
    alarm = true; const v = voice('gong', { dur: 7.5, prio: 8, gap: 1, gain: 0.55, echo: 0.35 });
    if (v) for (let i = 0; i < 4; i++) { const at = i * 1.15; [1, 1.48, 2.09, 2.74, 3.43, 4.21].forEach((k, j) => tone(v, { at, f0: 118 * k * (1 + i * 0.002), a: j < 2 ? 0.006 : 0.03 + j * 0.02, d: 3 / (1 + j * 0.35), g: 0.3 / (1 + j * 0.45) })); noise(v, { at, f0: 1300, q: 0.9, d: 0.05, g: 0.3 }); }
    spotted = null; warCry('trojan', { gain: 0.5, at: 1.5, far: 1500, echo: 0.9, force: true }); cryT = 12;
  });
  on('troy:army', () => { // hundreds of men: a roar that swells for three seconds and rolls away through the streets
    const v = voice('army', { dur: 11.2, prio: 9, gap: 5, gain: 0.95, echo: 0.3 }); if (v) { hit(v, 'roar', 1, { vary: 0 }); noise(v, { at: 0.5, type: 'lowpass', f0: 90, f1: 130, a: 3, hold: 3, d: 3.5, g: 0.5, buf: brown }); } last.cry = ctx.currentTime + 9; cryT = 16;
  });
  // ---- hiding
  const strike = (v, g = 1, at = 0) => { const f = rnd(560, 600); [1, 1.41, 2.24, 2.93, 4.15].forEach((k, i) => tone(v, { at, f0: f * k, d: 0.5 / (1 + i * 0.7), g: g * 0.34 / (1 + i * 0.5) })); noise(v, { at, f0: 3400, q: 1, d: 0.03, g: g * 0.9 }); noise(v, { at, type: 'lowpass', f0: 500, f1: 150, d: 0.09, g: g * 0.8 }); };
  function heart(k = 1) { const v = voice('heart', { dur: 0.6, prio: 6, gap: 0.24, gain: 0.28 + 0.3 * k, echo: 0 }); if (v) { tone(v, { f0: 66, f1: 41, a: 0.012, d: 0.13, g: 0.95 }); tone(v, { at: 0.17, f0: 58, f1: 38, a: 0.012, d: 0.11, g: 0.65 }); noise(v, { type: 'lowpass', f0: 170, f1: 90, a: 0.01, d: 0.08, g: 0.5 }); } }
  on('intro:heart', ({ rate = 80 }) => { const bpm = rate > 0 && rate < 6 ? rate * 60 : rate; beatRate = Math.min(170, bpm); beatUntil = bpm > 0 ? ctx.currentTime + 5 : 0; }); // keeps beating for five seconds after the last call
  on('soldier:suspicious', ({ soldier }) => { const v = voice('wary', { dur: 0.8, prio: 5, gap: 0.9, gain: 0.5, echo: 0.2 }); if (v) drumHit(v, 0, 0.9, true); });
  on('soldier:spotted', ({ soldier }) => { // one sharp blow on bronze, and then the man beats his shield to wake the others
    const v = voice('spotted', { dur: 1, prio: 8, gap: 0.5, gain: 0.8, echo: 0.3 }); if (v) strike(v);
    const w = voice('beating', { pos: lips(soldier), ref: 12, dur: 1.9, prio: 7, gap: 0.2, gain: 1.1, echo: 0.3 }); if (w) { for (let i = 0; i < 5; i++) { const at = 0.35 + i * 0.25; tone(w, { at, type: 'triangle', f0: 210, f1: 165, d: 0.1, g: 0.8 }); noise(w, { at, f0: 800, q: 1.5, d: 0.05, g: 0.8 }); [1, 1.52, 2.31].forEach((k, j) => tone(w, { at, f0: 930 * k, d: 0.15, g: 0.16 / (1 + j) })); } spotted = { soldier, v: w }; }
  });
  on('lamp:out', ({ x, y, z }) => { const v = voice('hiss', { pos: { x, y, z }, ref: 6, dur: 0.8, prio: 2, gain: 0.5, echo: 0.05 }); if (v) noise(v, { type: 'highpass', f0: 3800, f1: 6500, a: 0.01, d: 0.5, g: 0.5 }); });
  on('lamp:lit', ({ x, y, z }) => { const v = voice('hiss', { pos: { x, y, z }, ref: 6, dur: 0.6, prio: 1, gain: 0.5, echo: 0.05 }); if (v) noise(v, { type: 'lowpass', f0: 300, f1: 900, a: 0.05, d: 0.3, g: 0.8 }); });
  on('wine:left', ({ x, y, z }) => { const v = voice('jar', { pos: { x, y, z }, ref: 5, dur: 0.5, prio: 2, gain: 0.5, echo: 0.05 }); if (v) { tone(v, { f0: 420, f1: 300, d: 0.09, g: 0.5 }); noise(v, { f0: 900, q: 2, d: 0.05, g: 0.5 }); } });
  on('troy:handle', () => { const v = voice('handle', { dur: 1.4, prio: 6, gain: 0.5, echo: 0.2 }); if (v) { ring(v, 622, 0.35, 0.8); noise(v, { f0: 3000, q: 4, d: 0.05, g: 0.5 }); } });
  on('hero:takedown', ({ soldier }) => { hush = soldier; const v = voice('cloth', { dur: 0.5, prio: 2, gain: 0.3, echo: 0 }); if (v) noise(v, { f0: 700, f1: 1300, q: 0.7, a: 0.12, d: 0.16, g: 0.5 }); });
  on('hero:sneak', ({ on: low }) => { sneaking = !!low; const v = voice('cloth', { dur: 0.4, prio: 1, gain: 0.22, echo: 0 }); if (v) noise(v, { f0: low ? 1200 : 700, f1: low ? 600 : 1300, q: 0.7, a: 0.07, d: 0.12, g: 0.5 }); });
  on('intro:jab', () => { // a spear driven through the planks, close by
    const v = voice('jab', { dur: 1.4, prio: 8, gap: 0.15, gain: 1, echo: 0.08 }); if (!v) return; noise(v, { f0: 900, f1: 2600, q: 1.6, a: 0.05, d: 0.04, g: 0.35 });
    const at = 0.075; tone(v, { at, f0: 170, f1: 62, a: 0.001, d: 0.14, g: 1 }); noise(v, { at, f0: 1250, q: 0.8, a: 0.001, d: 0.06, g: 1 }); noise(v, { at, type: 'highpass', f0: 2600, q: 0.6, a: 0.001, d: 0.03, g: 0.5 }); for (let i = 0; i < 6; i++) noise(v, { at: at + rnd(0.02, 0.2), f0: rnd(900, 2800), q: 5, a: 0.001, d: rnd(0.01, 0.03), g: rnd(0.3, 0.7) });
    for (let i = 0; i < 7; i++) tone(v, { at: at + 0.05 + i * 0.045, type: 'triangle', f0: 142, d: 0.035, g: 0.26 * (1 - i / 7) }); creak(v, { at: 0.5, len: 0.45, f: 42, g: 0.3 }); // the shaft shivers, and is pulled out
  });
  on('intro:helen', () => { // soft steps round the horse, and a lyre
    const v = voice('helen', { dur: 7.5, prio: 5, gap: 3, gain: 0.5, echo: 0.5 }); if (!v) return; for (let i = 0; i < 9; i++) { const at = i * 0.62 + rnd(0, 0.05), g = 0.35 + 0.35 * Math.sin(Math.PI * i / 8); noise(v, { at, type: 'lowpass', f0: 800, f1: 400, a: 0.02, d: 0.07, g }); tone(v, { at, f0: 105, f1: 75, a: 0.01, d: 0.05, g: g * 0.5 }); }
    phrase('helen', 0.8);
  });
  on('intro:caught', () => { const v = voice('caught', { dur: 2.4, prio: 8, gap: 0.6, gain: 0.9, echo: 0.35 }); if (v) { strike(v, 1.1); drumHit(v, 0.03, 0.9, true); drumHit(v, 0.42, 0.7, true); drumHit(v, 0.72, 0.9, true); } });
  on('troy:gate', () => {
    const v = voice('gate', { dur: 6.4, prio: 8, gap: 1, gain: 0.95, echo: 0.3 }); if (!v) return;
    noise(v, { type: 'lowpass', f0: 130, f1: 190, a: 0.5, hold: 3.2, d: 1, g: 0.95, buf: brown }); for (let i = 0; i < 4; i++) creak(v, { at: 0.25 + i * 0.95, len: rnd(0.8, 1.2), f: rnd(24, 34), g: 0.32 });
    for (let i = 0; i < 26; i++) { const at = 0.1 + i * 0.15 + rnd(0, 0.05), f = rnd(1500, 2600); tone(v, { at, f0: f, d: 0.06, g: 0.07 }); noise(v, { at, f0: f * 1.2, q: 3, d: 0.03, g: 0.24 }); }
    for (const at of [0.05, 4.7]) { tone(v, { at, f0: 92, f1: 36, a: 0.004, d: 0.5, g: 0.95 }); noise(v, { at, type: 'lowpass', f0: 700, f1: 140, d: 0.25, g: 0.9 }); }
  });
  on('intro:creak', ({ power = 0.5 }) => { const v = voice('creak', { dur: 1.5, prio: 3, gap: 0.15, gain: 0.35 + 0.65 * power, echo: 0.05 }); if (v) { creak(v, { len: 0.35 + 0.8 * power, f: rnd(26, 44), g: 0.5 }); if (power > 0.6) noise(v, { at: 0.05, type: 'lowpass', f0: 300, f1: 120, d: 0.2, g: 0.5 }); } });
  on('intro:hatch', () => { const v = voice('hatch', { dur: 2, prio: 5, gap: 0.5, gain: 0.8, echo: 0.1 }); if (!v) return; noise(v, { f0: 1500, q: 3, d: 0.03, g: 0.6 }); tone(v, { type: 'triangle', f0: 300, f1: 210, d: 0.07, g: 0.5 }); noise(v, { at: 0.15, f0: 500, f1: 900, q: 1.4, a: 0.2, hold: 0.2, d: 0.3, g: 0.3 }); creak(v, { at: 0.25, len: 0.9, f: 34, g: 0.45 }); tone(v, { at: 1.15, f0: 140, f1: 70, d: 0.2, g: 0.7 }); noise(v, { at: 1.15, type: 'lowpass', f0: 800, f1: 200, d: 0.1, g: 0.5 }); });
  on('intro:land', () => { const v = voice('land', { dur: 1, prio: 5, gap: 0.2, gain: 0.6, echo: 0.08 }); if (v) { hit(v, 'step', 1, { rate: 0.8 }); hit(v, 'fallsoft', 0.6, { at: 0.03 }); } });
  events.on('troy:stage', ({ stage: n, name }) => {
    stage = n | 0; if (!stage && name !== 'gate') alarm = false; bedT = 0; beatUntil = 0; spotted = null;
    if (ctx && (name === 'back' || name === 'gate')) music.prepare('sack');
    if (ctx && stage > 0 && (name === 'streets' || name === 'market' || name === 'court')) { if (warCry('greek', { gain: 0.5, at: 1, far: 2600, echo: 0.6 })) cryT = rnd(14, 22); }
  });
  events.on('ui:inside', ({ on: v }) => { setInside(!!v); });

  function setInside(v) { if (v === inside) return; inside = v; bedT = 0; if (v) { stage = 0; alarm = false; } }

  on('hero:draw', () => { const v = voice('draw', { gain: 0.9, dur: 1.6, prio: 2, gap: 0.2, echo: 0 }); if (v) hit(v, 'bend', 1); });
  on('hero:shoot', ({ weapon, charge = 1 }) => { const v = voice('shoot', { dur: 1, prio: 3, echo: 0.1 }); if (!v) return; if (weapon === 'spear') hit(v, 'swingbig', 1, { rate: 1.1 }); else hit(v, 'loose', 0.7 + 0.5 * charge, { rate: 0.9 + 0.1 * charge }); });
  on('arrow:stuck', ({ point }) => { const v = voice('astuck', { pos: point, ref: 12, dur: 0.6, prio: 1, gain: 0.7 }); if (v) hit(v, 'arrowhit', 1, { vary: 0.1 }); });
  on('spear:stuck', ({ point }) => { const v = voice('sstuck', { pos: point, ref: 14, dur: 0.9, prio: 3 }); if (v) hit(v, 'spearhit', 1); });
  const take = () => { const v = voice('take', { dur: 0.8, prio: 2, echo: 0.05 }); if (v) hit(v, 'gear', 1.1); };
  on('spear:picked', take); on('spear:returned', take);
  on('hero:weapon', ({ weapon }) => { const v = voice('weapon', { dur: 0.8, prio: 1, echo: 0 }); if (v) hit(v, weapon === 'sword' ? 'draw' : 'gear', 1); });
  on('hero:roll', () => { const v = voice('roll', { dur: 1, prio: 2, echo: 0.04 }); if (v) hit(v, 'roll', 0.8); });
  on('hero:step', ({ speed = 5 }) => { const v = voice('foot', { dur: 0.5, prio: 0, gap: 0.12, gain: (0.28 + Math.min(0.3, speed * 0.035)) * (sneaking ? 0.35 : 1), echo: 0.03 }); if (v) { hit(v, 'step', 1, { low: sneaking ? 1800 : 0 }); if (!sneaking && Math.random() < 0.35) hit(v, 'armour', 0.3); } });
  on('hero:drink', () => { const v = voice('drink', { dur: 1.3, prio: 2, echo: 0 }); if (v) hit(v, 'drink', 1); });
  on('hero:hit', () => { const v = voice('hurt', { dur: 0.9, prio: 5, gap: 0.15 }); if (v) { hit(v, 'hurt', 1.1); tone(v, { f0: 130, f1: 42, d: 0.25, g: 0.5 }); } });
  on('hero:dodged', () => { const v = voice('dodge', { dur: 0.5, prio: 2 }); if (v) noise(v, { f0: 1600, f1: 500, q: 1.4, a: 0.03, d: 0.28, g: 0.5 }); });
  on('hero:noStamina', () => { const v = voice('tired', { dur: 0.4, prio: 1, gap: 0.5, echo: 0 }); if (v) noise(v, { f0: 1100, f1: 700, q: 2, a: 0.07, d: 0.2, g: 0.32 }); });
  on('hero:lock', ({ giant }) => { const v = voice('lock', { dur: 0.3, prio: 0, echo: 0 }); if (v) tone(v, { type: 'triangle', f0: giant ? 587 : 440, d: 0.07, g: 0.16 }); });
  on('hero:died', () => { phrase('fall', 1, 7); });
  on('game:level', () => { phrase('level', 0.9, 3.5); });
  on('game:wave', () => { phrase('wave', 1, 3); });
  events.on('ui:volume', ({ value }) => { volume = Math.max(0, Math.min(1, value)); applyGain(); });
  events.on('ui:mute', ({ muted: m }) => { if (m !== muted) setMuted(m); });

  const drumHit = (v, at, g) => hit(v, 'drum', g, { at });
  /** How near the fighting is decides how much of the battle music is heard. When it has been quiet for a while the lyre begins. */
  function direct(dt, hero, giants, game) {
    for (const g of aggro) if (g.removed || !g.alive || !giants.includes(g)) aggro.delete(g);
    const live = hero?.alive !== false, war = level === 'troy' && !!game?.war && game.stage !== 'free'; let want = war ? 0.38 : alarm && level === 'troy' && game?.stage !== 'free' ? 0.8 : 0;
    if (live && hero && !quiet) for (const g of giants) { // soldiers count when they are near, giants once they have seen him
      if (!g.alive || g.removed || g.asleep || !g.human && !aggro.has(g)) continue; const d = Math.hypot(g.position.x - hero.position.x, g.position.z - hero.position.z);
      want += (g.boss || g.kind === 'king' ? 0.7 : g.human ? 0.15 : 0.42) * Math.max(0, Math.min(1, g.human ? 1.6 - d / 12 : 1.5 - d / 60));
    }
    want = live ? Math.min(1, want) : 0;
    fight += (want - fight) * (1 - Math.exp(-dt * (want > fight ? 0.9 : 0.16))); if (!want && fight < 0.02) fight = 0; sting -= dt; heldT -= dt;
    score.gain.setTargetAtTime(live ? (sting > 0 ? 0.35 : 0.9) : 0.25, ctx.currentTime, sting > 0 ? 0.15 : 0.9); // it steps back while a short piece plays
    if (war && live) { calmT = 0; if (heldT <= 0) { heldT = 0.4; const near = Math.round(Math.max(0, Math.min(1, (fight - 0.36) / 0.24)) * 20) / 20; music.set('sack', [1, 0.8 + 0.2 * near, 0.45 + 0.55 * near], music.playing === 'sack' ? 2 : 0.15); } } // the gates are open
    else if (war) { /* he is dead: it goes on, softly, until he rises */ }
    else if (fight > 0.06) { calmT = 0; if (heldT <= 0) { heldT = 0.4; const part = (a, b) => Math.round(Math.max(0, Math.min(1, (fight - a) / (b - a))) * 20) / 20; music.set('battle', [0.35 + 0.65 * part(0, 0.3), part(0.12, 0.4), part(0.3, 0.68)], 2); } }
    else { calmT += dt; const at = level === 'telepylos' || game?.stage === 'free'; if (at && calmT > 5) music.set('home', [0.5], 4); else if (music.playing !== 'home' || !at) music.set(null, [], 3); }
    music.update(dt);
  }

  function startBeds() {
    if (beds) return; const loop = (buf, rate = 1) => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; if (buf.loopFrom) { s.loopStart = buf.loopFrom; s.loopEnd = buf.duration; } s.playbackRate.value = rate; s.start(0, buf.loopFrom || 0); return s; };
    const lfo = (f, depth, target) => { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = f; g.gain.value = depth; o.connect(g).connect(target); o.start(); };
    const filt = (type, f, q) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; };
    const surf = ctx.createGain(), wind = ctx.createGain(); surf.gain.value = level === 'troy' ? 0 : 0.3; wind.gain.value = level === 'troy' ? 0 : 0.1; surf.connect(bus); wind.connect(bus);
    // two sets of waves, out of step, on either side
    [[0.083, -0.45, 1], [0.061, 0.45, 0.83]].forEach(([f, pan, r]) => { const g = ctx.createGain(), hiss = ctx.createGain(), p = ctx.createStereoPanner(); p.pan.value = pan; g.gain.value = 0.55; hiss.gain.value = 0.035; lfo(f, 0.36, g.gain); lfo(f, 0.03, hiss.gain); loop(brown, r).connect(filt('lowpass', 620, 0.4)).connect(g).connect(p); loop(white, r).connect(filt('bandpass', 2300, 0.5)).connect(hiss).connect(p); p.connect(surf); });
    const w = filt('bandpass', 420, 1.6); lfo(0.047, 190, w.frequency); lfo(0.113, 80, w.frequency); const wg = ctx.createGain(); wg.gain.value = 0.7; lfo(0.071, 0.35, wg.gain); loop(brown, 1.9).connect(w).connect(wg).connect(wind); beds = { surf, wind };
  }
  function applyGain() { if (ctx) master.gain.setTargetAtTime(muted ? 0 : volume, ctx.currentTime, 0.03); }
  function setMuted(m) { muted = !!m; applyGain(); events.emit('ui:muted', { muted }); }

  // Beds of Troy: breath and timber in the horse; night wind and crickets; fire; a far-off battle.
  function startTroy() {
    const sr = ctx.sampleRate, make = (sec, fn) => { // a buffer that loops without a seam: every sound in it wraps round the end
      const n = sr * sec | 0, b = ctx.createBuffer(1, n, sr), o = b.getChannelData(0); fn((at, len, f) => { let i = at * sr | 0; for (let k = 0, m = len * sr | 0; k < m; k++, i++) o[i % n] += f(k / sr, k / m); }, sec); return b; };
    const TAU = Math.PI * 2, crickets = make(5, (put, T) => { for (const [f, gap, g] of [[4150, 0.5, 0.5], [4480, 0.625, 0.34], [3890, 1, 0.4]]) for (let t = 0.05; t < T - 0.01; t += gap) for (let k = 0; k < 3; k++) put(t + k * 0.042, 0.03, (s, u) => g * Math.sin(TAU * f * s) * Math.sin(Math.PI * u)); });
    const crackle = make(6, (put, T) => { for (let i = 0; i < 150; i++) { const big = Math.random() < 0.12, g = big ? rnd(0.5, 0.9) : rnd(0.06, 0.35), d = big ? 0.03 : rnd(0.004, 0.014), f = rnd(900, 3800); put(Math.random() * T, d * 4, s => g * Math.exp(-s / d) * (0.6 * (Math.random() * 2 - 1) + 0.5 * Math.sin(TAU * f * s))); } });
    const src = (buf, rate = 1) => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; if (buf.loopFrom) { s.loopStart = buf.loopFrom; s.loopEnd = buf.duration; } s.playbackRate.value = rate; s.start(0, buf.loopFrom || 0); return s; };
    const filt = (type, f, q = 0.7) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; }, gain = (v, to) => { const g = ctx.createGain(); g.gain.value = v; g.connect(to); return g; };
    const lfo = (f, depth, target) => { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = f; g.gain.value = depth; o.connect(g).connect(target); o.start(); };
    const shell = filt('lowpass', 18000, 0.4); shell.connect(bus); // the planks of the horse, when one is inside
    const wind = gain(0, shell), cric = gain(0, shell), roar = gain(0, shell), crack = gain(0, shell), far = gain(0, shell), breath = gain(0, bus);
    const w = filt('bandpass', 360, 1.4); lfo(0.043, 150, w.frequency); lfo(0.101, 60, w.frequency); src(brown, 1.7).connect(w).connect(wind);
    src(crickets).connect(cric);
    const rg = gain(0.8, roar); lfo(0.37, 0.16, rg.gain); lfo(1.3, 0.09, rg.gain); src(brown, 0.8).connect(filt('lowpass', 330)).connect(rg); const hiss = gain(0.05, roar); src(white).connect(filt('bandpass', 900, 0.5)).connect(hiss);
    src(crackle).connect(filt('highpass', 500)).connect(crack); const fl = filt('lowpass', 1500); fl.connect(far); const crowd = () => { if (!sounds.play('din', fl, ctx.currentTime, { loop: true })) setTimeout(crowd, 700); }; crowd(); const fg = gain(0.55, wet); far.connect(fg);
    for (const [f, F, g] of [[0.29, 480, 0.5], [0.235, 640, 0.36]]) { const b = gain(0, breath), r = ctx.createOscillator(), sh = ctx.createWaveShaper(), c = new Float32Array(257); for (let i = 0; i < 257; i++) { const x = i / 128 - 1; c[i] = g * (x > 0 ? x * x : 0.45 * x * x); } sh.curve = c; r.frequency.value = f; r.connect(sh).connect(b.gain); r.start(); src(white, 0.9).connect(filt('bandpass', F, 1.1)).connect(filt('lowpass', 1400)).connect(b); }
    // a low bowed note, with a second string rubbing against it, for when someone has noticed something
    const tense = gain(0, bus), tl = filt('lowpass', 220, 0.8); tl.connect(tense); for (const [f, g] of [[73.4, 0.5], [74.3, 0.4], [110.1, 0.22], [36.7, 0.35]]) { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.connect(gain(g, tl)); o.start(); } lfo(5.1, 0.06, tl.detune); const tr = gain(0.16, tl); src(brown, 1.3).connect(tr);
    troy = { shell, wind, cric, roar, crack, far, breath, tense, tl };
  }
  function troyBeds(dt, hero, giants, greeks, game) {
    if (!troy) startTroy(); const now = ctx.currentTime;
    if (camera) { const m = camera.matrixWorld.elements, y = m[13] - HORSE.floorY; setInside(m[12] > HORSE.x - 1.7 && m[12] < HORSE.x + 1.7 && y > -0.2 && y < 2.3 && m[14] > HORSE.z - 6.5 && m[14] < HORSE.hatch.z + 1.2); }
    quiet = !!game?.stealth && !game.alarm; if (typeof game?.alarm === 'boolean') alarm = game.alarm; sneaking = !!hero?.sneaking;
    let aware = 0; if (quiet && hero?.alive !== false) for (const g of giants) if (g.alive && !g.removed && g.aware > aware) aware = Math.min(1, g.aware);
    tension += (aware - tension) * (1 - Math.exp(-dt * (aware > tension ? 5 : 0.9))); if (tension < 0.004) tension = 0;
    troy.tense.gain.setTargetAtTime(0.15 * tension ** 1.1, now, 0.08); troy.tl.frequency.setTargetAtTime(190 + 520 * tension, now, 0.1);
    const pulse = now < beatUntil ? beatRate : tension > 0.12 ? 62 + 75 * tension : 0; // the heart
    if (!pulse) nextHeart = 0; else if (now >= nextHeart) { heart(now < beatUntil ? Math.min(1, beatRate / 130) : tension); nextHeart = now + 60 / pulse; }
    if ((stage > 0 || alarm) && !inside && (cryT -= dt) < 0) { // now and then, from wherever a group of men is fighting
      const side = alarm && !stage ? 'trojan' : Math.random() < 0.55 ? 'greek' : 'trojan', list = side === 'greek' ? greeks : giants; let who = null, n = 0; for (const g of list) if (g.alive && !g.removed && !g.boss && hero && Math.hypot(g.position.x - hero.position.x, g.position.z - hero.position.z) > 7 && Math.random() < 1 / ++n) who = g;
      cryT = warCry(side, who ? { pos: lips(who), gain: 0.55 } : { gain: 0.22, far: 1300, echo: 0.9 }) ? rnd(11, 22) : 3;
    }
    if (inside && (timberT -= dt) < 0) { timberT = rnd(3.5, 8); const v = voice('timber', { dur: 1.2, prio: 1, gain: rnd(0.12, 0.3), echo: 0.04 }); if (v) creak(v, { len: rnd(0.4, 0.9), f: rnd(22, 38), g: 0.5 }); }
    if ((bedT -= dt) >= 0) return; bedT = 0.3; const t = ctx.currentTime, set = (g, x, k = 0.6) => g.gain.setTargetAtTime(x, t, k), m = camera ? camera.matrixWorld.elements : null;
    let near = 0; if (m) for (const f of FIRES) if (f.stage <= stage) near = Math.max(near, Math.sqrt(f.size) / (3 + Math.max(0, Math.hypot(f.x - m[12], f.z - m[14]) - 3))); near = Math.min(0.75, near);
    const city = [0, 0.4, 0.75][Math.min(2, stage)];
    troy.shell.frequency.setTargetAtTime(inside ? 420 : 18000, t, 0.35); set(troy.breath, inside ? 0.3 : 0, 0.3); if (beds) { set(beds.surf, 0, 0.15); set(beds.wind, 0, 0.15); }
    set(troy.wind, quiet ? 0.07 : 0.17); set(troy.cric, [0.034, 0.012, 0][Math.min(2, stage)] * (alarm && !stage ? 0.5 : 1)); set(troy.roar, 0.22 * city + 0.3 * near * (stage ? 1 : 0.35), 1.2); set(troy.crack, 0.1 * city + 0.34 * near, 1); set(troy.far, [alarm ? 0.05 : 0, 0.13, 0.22][Math.min(2, stage)], 2);
  }
  function footsteps(dt, list, m) { // light steps of the people nearby, from how far they have moved
    for (const g of list) {
      if (!g.human || !g.alive || g.removed) continue; const p = g.position, dx = p.x - m[12], dz = p.z - m[14]; if (dx * dx + dz * dz > 260) continue;
      let s = strides.get(g); if (!s) strides.set(g, s = { x: p.x, z: p.z, d: Math.random() }); const d = Math.hypot(p.x - s.x, p.z - s.z); s.x = p.x; s.z = p.z; if (d > 2) continue;
      s.d += d; if (s.d > 1.25) { s.d = 0; tread(p, dt > 0 ? d / dt : 3); }
    }
  }

  function enter(id) {
    if (id === level) return; level = id; bedT = 0; aggro.clear(); quiet = sneaking = false; tension = 0; beatUntil = 0; if (id !== 'troy') { alarm = false; stage = 0; inside = false; }
    if (!ctx) return; wet.gain.value = id === 'troy' ? 0.6 : 1; // the echo of streets is weaker than that of cliffs
    if (troy && id !== 'troy') for (const k of ['wind', 'cric', 'roar', 'crack', 'far', 'breath', 'tense']) troy[k].gain.setTargetAtTime(0, ctx.currentTime, 0.2);
  }
  events.on('ui:level', ({ id }) => enter(id));
  function update(dt, { hero, giants = [], greeks = [], game } = {}) {
    enter(game?.levelId || 'telepylos'); begun = true;
    if (!ctx) return; reap(); direct(dt, hero, giants, game);
    if (level === 'troy') { troyBeds(dt, hero, giants, greeks, game); if (camera && dt > 0) { footsteps(dt, giants, camera.matrixWorld.elements); footsteps(dt, greeks, camera.matrixWorld.elements); } return; }
    if (beds && (bedT -= dt) < 0) { // nearer the harbour the surf is louder; higher up, the wind
      bedT = 0.3; const z = camera ? camera.matrixWorld.elements[14] : 0, y = camera ? camera.matrixWorld.elements[13] : 4, k = Math.max(0, Math.min(1, (z + 70) / 100));
      beds.surf.gain.setTargetAtTime(0.1 + 0.34 * k * k, ctx.currentTime, 0.5); beds.wind.gain.setTargetAtTime(0.1 + 0.008 * Math.max(0, Math.min(20, y - 4)) + 0.05 * (1 - k), ctx.currentTime, 0.5);
    }
  }
  /** The title screen has no level yet, so the music looks after itself until one begins. */
  function title() { unlock(); if (!ctx || begun) return; const tick = setInterval(() => { if (begun) return clearInterval(tick); music.update(0.1); }, 100); music.set('home', [0.85], 1.5); }
  function unlock() {
    if (!ctx) { const C = globalThis.AudioContext || globalThis.webkitAudioContext; if (!C) return; try { init(new C({ latencyHint: 'interactive' })); startBeds(); if (level === 'troy') startTroy(); } catch (e) { console.warn('No sound:', e); ctx = null; return; } }
    if (ctx.state === 'suspended') ctx.resume?.()?.catch?.(() => {});
  }
  if (context) init(context);
  return { unlock, title, get music() { return music; }, get sounds() { return sounds; }, get fight() { return fight; }, get out() { return final; }, setMuted, get muted() { return muted; }, update, startBeds, soloVoices() { if (troy) { troy.shell.disconnect(); troy.breath.disconnect(); troy.far.disconnect(); } }, get voiceCount() { return voices.length; }, count: group => voices.reduce((n, v) => n + (v.group === group), 0) };
}
