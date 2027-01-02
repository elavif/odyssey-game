// The music, written down as notes and performed by mix.mjs. node tools/sound/score.mjs RECORDINGS OUT [name ...]
// RECORDINGS holds lyre/, horsepulse/ and vsco/ (where they come from: audio/SOURCES.md). Writes WAV files; pack.sh makes them small.
import { Track, instrument, room, wrap, level, cutLow, m, seed, rand } from './mix.mjs';
import { writeWav } from './wav.mjs';
const [dir, out, ...only] = process.argv.slice(2), want = n => !only.length || only.includes(n);
const S = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }, flat = q => { const [, a, b, o] = q; return S[a.toUpperCase()] + (b === 's' || b === '#' ? 1 : b === 'b' && a !== a.toUpperCase() ? -1 : 0) + 12 * (+o + 1); };
const V = dir + '/vsco', up = q => flat(q) + 12;                     // the orchestra names its notes an octave too low
const lyre = instrument(dir + '/lyre', /__finger__cithara_([a-g])(b?)(\d)_/, flat, { tune: 2.6 }), damp = instrument(dir + '/lyre', /__muted_finger__cithara_([a-g])(b?)(\d)_/, flat);
const harp = instrument(dir + '/horsepulse', /__f__([a-g])(b?)(\d)_f/, q => flat(q) - 12, { tune: 1.1, body: 0.08 });  // the bass tagelharpa, plucked
const cello = instrument(V, /Cello_Section__susvib__susvib_([A-G])(s?)(\d)_v3/, up), celloSoft = instrument(V, /Cello_Section__susvib__susvib_([A-G])(s?)(\d)_v1/, up), trem = instrument(V, /Cello_Section__trem__trem_(?!B2)([A-G])(s?)(\d)_v2/, up);
const viola = instrument(V, /Viola_Section__susvib__ViolaEns_susvib_([A-G])(s?)(\d)_v2/, up), violaSoft = instrument(V, /Viola_Section__susvib__ViolaEns_susvib_([A-G])(s?)(\d)_v1/, up), bass = instrument(V, /Contrabass__SusVib__BKCtbss_SusVib_([A-G])(s?)(\d)_v[13]/, up), horn = instrument(V, /F_Horn__sus__MOHorn_sus_([A-G])(s?)(\d)_v3/, up), flute = instrument(V, /Flute__susNV__LDFlute_susNV_(?!A5|C6)([A-G])(s?)(\d)_v1/, up);
const drum = re => instrument(V, re), boom = drum(/bdrum_(ff|fff)_/), boomSoft = drum(/bdrum_(f|mp)_/), thud = drum(/bdrum_muted_(ff|fff|mf)_/), skin = drum(/giant__mallet.*_(f|ff)_/), stick = drum(/giant__sticks.*_(f|fff|mf)_/), hand = drum(/giant__hand.*_(f|ff)_/), handSoft = drum(/giant__hand.*_(mp|p)_/), tenor = drum(/tenor_lower__tenor_(ff|fff)_/), rim = drum(/rimshot/), swell = drum(/susp_hit_softmall_roll2/), roll = drum(/bdrum_roll_short/);
const again = ch => ch.map(c => { const n = 0.2 * 44100 | 0, y = new Float32Array(c.length + n); y.set(c); y.set(c.subarray(0, n), c.length); return y; });
const save = (n, ch) => { writeWav(`${out}/${n}.wav`, ch); console.log(n, (ch[0].length / 44100).toFixed(1) + ' s'); };

// ---- "The long way home": one lyre in the evening, and later a flute and low strings. Two beats of three, D dorian.
if (want('home')) {
  seed(3); const u = 0.37, bar = 6 * u, bars = 32, L = bars * bar, T = new Track(L + 7), t = b => b * bar;
  const roots = 'D3 D3 C3 D3 F3 C3 A2 D3 | D3 D3 C3 D3 F3 G3 A2 D3 | F3 C3 G3 D3 F3 C3 A2 A2 | D3 D3 C3 D3 F3 G3 A2 D3'.split(/[ |]+/);
  const fig = { D3: 'D4 A4 D5 F4', C3: 'C4 G4 C5 E4', F3: 'C4 A4 C5 F4', A2: 'A3 E4 A4 C4', G3: 'D4 G4 B4 D4' };
  const breathe = x => 0.86 + 0.14 * Math.sin(x / L * Math.PI * 8 - 1.2);
  roots.forEach((r, i) => { const f = fig[r].split(' '), g = (i % 4 === 3 ? 0.62 : 0.74) * breathe(t(i)); T.play(lyre, t(i), m(r) + 12, { g: 0.95 * g, pan: -0.2, send: 0.3, loose: 0.01 }); [[1, 0], [2, 1], [4, 3], [5, 1]].forEach(([k, n]) => (i + k) % 7 && T.play(lyre, t(i) + k * u, f[n], { g: 0.4 * g, pan: -0.1 + n * 0.1, send: 0.35, loose: 0.014 })); });
  const A = 'A4:3 D5:2 E5:1 | F5:3 E5:2 D5:1 | E5:2 C5:1 G4:3 | A4:6 | C5:3 D5:2 C5:1 | G4:2 A4:1 C5:3 | B4:1 A4:2 E4:3 | D4:6', A2 = 'A4:3 D5:2 E5:1 | F5:3 E5:2 D5:1 | E5:2 C5:1 G4:3 | A4:6 | C5:3 D5:2 F5:1 | G5:2 F5:1 D5:3 | E5:1 C5:2 A4:3 | D5:6', B = 'F5:3 G5:2 A5:1 | G5:3 E5:3 | D5:2 E5:1 G5:3 | F5:2 E5:1 D5:3 | C5:3 D5:2 C5:1 | G4:3 C5:3 | A4:2 B4:1 C5:3 | A4:6';
  const o = { g: 0.95, pan: 0.15, send: 0.35, hold: 3, loose: 0.012, shape: breathe }; T.line(lyre, 0, u, A, o); T.line(lyre, t(8), u, A2, o); T.line(lyre, t(24), u, A2, { ...o, g: 0.85 }); T.line(lyre, t(16), u, B, { ...o, g: 0.4 });
  T.line(flute, t(16), u, B, { g: 0.34, pan: 0.3, send: 0.6, a: 0.11, rel: 0.25, hold: 0.94, loose: 0.01 }); T.line(flute, t(28), u, 'F4:6 | G4:6 | E4:6 | D4:6', { g: 0.2, pan: 0.3, send: 0.7, a: 0.3, rel: 0.6 });
  roots.forEach((r, i) => { if (i < 8) return; const g = i < 16 ? 0.16 : 0.24; T.play(celloSoft, t(i), r, { len: bar, a: 0.5, rel: 0.9, g, pan: -0.3, send: 0.5 }); T.play(violaSoft, t(i), m(r) + (r === 'F3' ? 7 : r === 'G3' ? 5 : 12), { len: bar, a: 0.7, rel: 0.9, g: g * 0.7, pan: 0.35, send: 0.5 }); });
  const x = wrap(cutLow(T.hall(room(2.8, { bright: 0.45 }), 0.8)), L); level([x], -21); save('home', again(x));
}

// ---- "In the streets": seven quick beats (3+2+2), as in dances still danced in Greece, with the old dark second step (D, E flat).
if (want('battle')) {
  seed(11); const u = 0.196, bar = 7 * u, bars = 48, L = bars * bar, t = (b, k = 0) => (b * 7 + k) * u, D = new Track(L + 5), R = new Track(L + 5), M = new Track(L + 5);
  const sec = b => b < 8 ? 'in' : b < 24 ? 'A' : b < 32 ? 'B' : b < 40 ? 'low' : 'end';
  const roots = ['D', 'D', 'C', 'D', 'D', 'F', 'Eb', 'D'], rootsB = ['Bb', 'F', 'Eb', 'D', 'Bb', 'C', 'Eb', 'D'], root = b => (sec(b) === 'B' ? rootsB : sec(b) === 'in' || sec(b) === 'low' ? ['D', 'D', 'D', 'Eb'] : roots)[b % (sec(b) === 'in' || sec(b) === 'low' ? 4 : 8)];
  for (let b = 0; b < bars; b++) {
    const s = sec(b), last = b % 8 === 7, big = s === 'B' || s === 'end', p = { send: 0.3, loose: 0.005 };
    // drums
    D.play(boom, t(b), 0, { ...p, g: b % 2 ? 0.75 : 1.1, send: 0.35 }); D.play(skin, t(b), -2, { ...p, g: 0.8, pan: -0.15 }); D.play(skin, t(b, 3), 0, { ...p, g: 0.72, pan: -0.15 }); D.play(tenor, t(b, 5), 0, { ...p, g: 0.66, pan: 0.2 }); D.play(thud, t(b, 5), 2, { ...p, g: 0.5 });
    for (const [k, g] of [[1, 0.2], [2, 0.34], [4, 0.3], [6, 0.38]]) D.play(s === 'low' ? stick : hand, t(b, k), 1, { ...p, g: g * (0.8 + rand() * 0.4), pan: 0.4 }); if (big || b % 4 === 3) for (const k of [2.5, 6.5]) D.play(hand, t(b, k), 3, { ...p, g: 0.24, pan: 0.5 });
    if (s === 'low') { D.play(tenor, t(b, 2), -3, { ...p, g: 0.5, pan: 0.3 }); D.play(rim, t(b, 4), 0, { ...p, g: 0.28, pan: -0.5 }); }
    if (last) for (let k = 3; k < 7; k += 0.5) D.play(k % 1 ? stick : tenor, t(b, k), -1 + k * 0.3, { ...p, g: 0.28 + 0.085 * k, pan: k % 1 ? 0.35 : -0.35 }); if (b % 16 === 15) D.play(swell, t(b) - 2.6, 0, { g: 0.055, send: 0.5 });
    // low strings: the plucked bass leads, bows underneath
    const r = m(root(b) + (['Bb', 'A'].includes(root(b)) ? 1 : 2)), fifth = root(b) === 'Eb' ? r + 7 : r + 7, pat = b % 2 ? [[0, r], [1, r + 12], [2, r], [3, r], [4, fifth], [5, r + 12], [6, r + (root(b) === 'D' ? 13 : 10)]] : [[0, r], [2, r + 12], [3, r], [4, r], [5, fifth], [6, r]];
    for (const [k, n] of pat) R.play(harp, t(b, k), n, { g: k === 0 ? 1.25 : [3, 5].includes(k) ? 1 : 0.68, pan: -0.25, send: 0.18 });
    for (const [k, d] of [[0, 2.5], [3, 1.6], [5, 1.6]]) { R.play(cello, t(b, k), r + (k === 5 && last ? 1 : 0), { len: d * u, a: 0.025, rel: 0.09, skip: 0.12, g: k ? 0.5 : 0.7, pan: -0.3, send: 0.25 }); if (big) R.play(viola, t(b, k), r + (k === 5 ? 19 : 24), { len: d * u, a: 0.03, rel: 0.09, skip: 0.12, g: 0.34, pan: 0.35, send: 0.3 }); }
    if (b % 2 === 0) R.play(bass, t(b), r < 38 ? r : r - 12, { len: bar * 2 - 0.1, a: 0.06, rel: 0.25, g: 0.55, send: 0.15, low: 900 });
    if (s === 'low') { const k = (b - 32) / 8; R.play(trem, t(b), [50, 50, 51, 51, 53, 53, 57, 58][b - 32], { len: bar, a: 0.08, rel: 0.25, g: 0.22 + 0.4 * k, pan: 0.2, send: 0.4 }); R.play(trem, t(b), 38, { len: bar, a: 0.08, rel: 0.25, g: 0.3, pan: -0.3, send: 0.3 }); }
    // the lyre strikes chords off the beat
    if (s !== 'low') { const c = { D: [62, 65, 69, 74], C: [60, 64, 67, 72], F: [60, 65, 69, 72], Eb: [63, 67, 70, 75], Bb: [62, 65, 70, 74] }[root(b)]; for (const k of big ? [0, 3, 5] : [3, 5]) c.forEach((n, i) => M.play(lyre, t(b, k) + i * 0.013, n, { len: 1.7 * u, rel: 0.3, g: 0.3 + (k ? 0 : 0.1), pan: 0.45, send: 0.3, loose: 0.003 })); }
  }
  const A = 'D4:3 A3:2 D4:2 | F4:3 Eb4:2 D4:2 | C4:3 E4:2 C4:2 | D4:6 -:1 | D4:3 F4:2 G4:2 | A4:3 G4:2 F4:2 | G4:3 F4:2 Eb4:2 | D4:6 -:1', B = 'Bb4:3 A4:2 G4:2 | A4:5 F4:2 | G4:3 F4:2 Eb4:2 | F4:3 D4:4 | Bb4:3 A4:2 Bb4:2 | C5:5 G4:2 | Bb4:3 G4:2 Eb4:2 | D4:3 -:4', C = 'A4:7 | A4:5 Bb4:2 | G4:7 | F4:3 A4:4 | A4:7 | C5:5 A4:2 | Bb4:3 A4:2 G4:2 | A4:7';
  const h = { a: 0.035, rel: 0.16, pan: -0.1, send: 0.5, hold: 0.9 }; M.line(horn, t(8), u, A, { ...h, g: 0.95 }); M.line(horn, t(16), u, A, { ...h, g: 1 }); M.line(viola, t(16), u, A.replace(/(\D)(\d):/g, (_, a, o) => a + (+o + 1) + ':'), { a: 0.06, rel: 0.2, pan: 0.4, send: 0.45, g: 0.42, hold: 0.96 });
  M.line(horn, t(24), u, B, { ...h, g: 0.95 }); M.line(viola, t(24), u, B, { a: 0.05, rel: 0.2, pan: 0.4, send: 0.45, g: 0.6, hold: 0.97 }); M.line(horn, t(40), u, A, { ...h, g: 1.1 }); M.line(viola, t(40), u, C.replace(/(\D)(\d):/g, (_, a, o) => a + (+o + 1) + ':'), { a: 0.06, rel: 0.2, pan: 0.4, send: 0.5, g: 0.5, hold: 0.98 }); M.line(cello, t(40), u, A, { a: 0.05, rel: 0.2, pan: -0.4, send: 0.4, g: 0.5 });
  const H = room(1.7, { bright: 0.6 }), st = [[D, 0.6], [R, 0.55], [M, 0.75]].map(([x, k]) => wrap(cutLow(x.hall(H, k)), L)); st.forEach((x, i) => level([x], [-20.5, -23, -21.5][i])); ['drums', 'strings', 'melody'].forEach((n, i) => save('battle-' + n, again(st[i])));
}

// ---- "The gates are open": the same theme and the same seven beats, a third faster. Low strings gallop, played so hard that they growl; blades are struck in time.
if (want('sack')) {
  seed(23); const u = 0.15, bar = 7 * u, bars = 64, L = bars * bar, t = (b, k = 0) => (b * 7 + k) * u, D = new Track(L + 5), R = new Track(L + 5), G = new Track(L + 5), M = new Track(L + 5);
  const high = drum(/tenor_higher__tenorH_(ff|fff)_/), crash = drum(/susp_hit_(hardmall_fff|metal_2_fff)/), blade = instrument(dir + '/oga/w', /^metal-(1[0-5]|1[89]|2[1-3]|29|31)/), shaft = instrument(dir + '/oga/w', /^haft-(0[0-3]|1[56]|2[01])/), violin = instrument(V, /VlnEns_susVib_([A-G])(s?)(\d)_v\d/, up);
  const sec = b => b < 8 ? 'in' : b < 24 ? 'A' : b < 32 ? 'B' : b < 40 ? 'break' : b < 56 ? 'slow' : 'end', from = { in: 0, A: 8, B: 24, break: 32, slow: 40, end: 56 };
  const rootsA = ['D', 'D', 'C', 'D', 'D', 'F', 'Eb', 'D'], rootsB = ['Bb', 'F', 'Eb', 'D', 'Bb', 'C', 'Eb', 'D'], root = b => sec(b) === 'B' ? rootsB[b % 8] : sec(b) === 'slow' ? rootsA[(b - 40) >> 1] : sec(b) === 'in' || sec(b) === 'break' ? ['D', 'D', 'D', 'Eb'][b % 4] : rootsA[b % 8];
  for (let b = 0; b < bars; b++) {
    const s = sec(b), first = from[s] === b, last = b % 8 === 7, big = s === 'B' || s === 'slow' || s === 'end' || b >= 16 && s === 'A', p = { send: 0.24, loose: 0.004 };
    // drums: three great strokes in every bar, and running hands between them
    for (const [k, g] of [[0, 1.25], [3, 0.85], [5, 0.95]]) { D.play(k ? thud : boom, t(b, k), k ? 0 : -1, { ...p, g, len: 0.5, rel: 0.3 }); D.play(skin, t(b, k), -3, { ...p, g: 0.85 * g, pan: -0.2 }); D.play(tenor, t(b, k), -2, { ...p, g: 0.6 * g, pan: 0.25 }); }
    if (big || s === 'break') D.play(thud, t(b, 2), 2, { ...p, g: 0.5 });
    for (let k = 0; k < 7; k += 0.5) { if ([0, 3, 5].includes(k)) continue; const off = k % 1 > 0; if (off && !big && s !== 'break' && ![1.5, 4.5, 6.5].includes(k)) continue; D.play(off ? high : k % 2 ? stick : high, t(b, k), off ? 1 : -1, { ...p, g: (off ? 0.24 : 0.4) * (0.8 + rand() * 0.4), pan: off ? 0.5 : -0.45 }); }
    // blades on the second and third stroke, spear shafts on shields
    if (s !== 'in' || b >= 4) { D.play(blade, t(b, 5), -5, { ...p, g: big ? 0.3 : 0.22, pan: 0.35, low: 8000, send: 0.4 }); if (b % 2) D.play(blade, t(b, 3), -7, { ...p, g: 0.2, pan: -0.4, low: 7000, send: 0.4 }); } D.play(shaft, t(b, 3), -5, { ...p, g: 0.34, pan: -0.5 });
    if (s === 'break') for (const k of [1, 2.5, 4, 6]) D.play(shaft, t(b, k), -3, { ...p, g: 0.3, pan: k % 2 ? 0.6 : -0.6 });
    if (last) for (let k = 3; k < 7; k += 0.5) { D.play(k % 1 ? high : tenor, t(b, k), -3 + k * 0.5, { ...p, g: 0.3 + 0.1 * k, pan: k % 1 ? 0.4 : -0.4 }); if (k >= 5) D.play(skin, t(b, k), 0, { ...p, g: 0.6 }); }
    if (first) { D.play(crash, t(b), -2, { g: 0.3, send: 0.5, len: 2.4, rel: 1.2, pan: 0.15 }); D.play(boom, t(b), -5, { ...p, g: 1.1 }); }
    // the gallop: long, short-short, long
    const q = root(b), r = m(q + (q === 'Bb' ? 1 : 2)), half = q === 'D' ? r + 1 : r + 2;
    const run = [[0, r, 1], [1, r, 0.55], [1.5, r, 0.55], [2, b % 2 ? r + 12 : r, 0.75], [3, r, 0.95], [4, r, 0.55], [4.5, r, 0.55], [5, b % 4 === 3 ? r + 6 : half, 1], [6, r, 0.6], [6.5, r, 0.6]];
    for (const [k, n, g] of run) { const d = { len: (k % 1 || [1, 4, 6].includes(k) ? 0.36 : 0.8) * u, rel: 0.05, loose: 0.003 }; G.play(cello, t(b, k), n, { ...d, a: 0.008, skip: 0.14, g, pan: -0.25, send: 0 }); G.play(harp, t(b, k), n, { ...d, len: 0.9 * u, g: 1.1 * g, pan: 0.2, send: 0 }); R.play(harp, t(b, k), n, { ...d, len: 1.4 * u, g: 0.8 * g, pan: -0.2, send: 0.15 }); }
    R.play(bass, t(b), r < 38 ? r : r - 12, { len: bar - 0.06, a: 0.02, rel: 0.1, g: 0.6, low: 900, send: 0.1 });
    // violas saw away above; in the break everything creeps upward by half steps
    if (s === 'break') { const n = 62 + (b - 32), g = 0.3 + 0.06 * (b - 32); for (const [x, w] of [[n - 12, 1], [n - 11, 0.5]]) R.play(trem, t(b), x, { len: bar, a: 0.03, rel: 0.12, g: g * w, pan: 0.3, send: 0.3 }); for (let k = 0; k < 7; k += 0.5) R.play(viola, t(b, k), n, { len: 0.34 * u, a: 0.008, rel: 0.05, skip: 0.16, g: g * ([0, 3, 5].includes(k) ? 1.3 : 0.7), pan: 0.4, send: 0.3 }); }
    else if (big) { const c = { D: [62, 69], C: [60, 67], F: [60, 65], Eb: [63, 70], Bb: [62, 65] }[q]; for (let k = 0; k < 7; k += 0.5) R.play(viola, t(b, k), c[[0, 3, 5].includes(k) ? 1 : 0] + (k === 2.5 || k === 6.5 ? 1 : 0), { len: 0.34 * u, a: 0.008, rel: 0.05, skip: 0.16, g: [0, 3, 5].includes(k) ? 0.5 : 0.27, pan: 0.45, send: 0.25 }); }
    // the lyre, struck like a weapon
    if (s !== 'break') { const c = { D: [62, 69, 74], C: [60, 67, 72], F: [65, 69, 72], Eb: [63, 70, 75], Bb: [62, 65, 70] }[q]; for (const k of big ? [0, 3, 5] : [3, 5]) c.forEach((n, i) => M.play(lyre, t(b, k) + i * 0.008, n, { len: 1.5 * u, rel: 0.2, g: 0.36, pan: 0.4, send: 0.25, loose: 0.003 })); }
  }
  const A = 'D4:3 A3:2 D4:2 | F4:3 Eb4:2 D4:2 | C4:3 E4:2 C4:2 | D4:6 -:1 | D4:3 F4:2 G4:2 | A4:3 G4:2 F4:2 | G4:3 F4:2 Eb4:2 | D4:6 -:1', B = 'Bb4:3 A4:2 G4:2 | A4:5 F4:2 | G4:3 F4:2 Eb4:2 | F4:3 D4:4 | Bb4:3 A4:2 Bb4:2 | C5:5 G4:2 | Bb4:3 G4:2 Eb4:2 | D4:5 -:2', oct = (x, n = 1) => x.replace(/(\D)(\d):/g, (_, a, o) => a + (+o + n) + ':');
  const h = { a: 0.018, rel: 0.1, pan: -0.1, send: 0.45, hold: 0.86 }, v = { a: 0.02, rel: 0.1, send: 0.4, hold: 0.94, skip: 0.06 }, low = { a: 0.015, rel: 0.08, pan: -0.4, send: 0.3, hold: 0.9, skip: 0.1 };
  const sing = (b, x, unit, k) => { M.line(horn, t(b), unit, x, { ...h, g: 1.05 * k }); M.line(horn, t(b), unit, oct(x, -1), { ...h, pan: -0.35, g: 0.8 * k }); M.line(cello, t(b), unit, oct(x, -1), { ...low, g: 0.5 * k }); };
  for (const b of [2, 6]) for (const n of ['D3', 'D4', 'Eb4']) M.play(horn, t(b + 1, 3), n, { len: 3.4 * u, a: 0.02, rel: 0.12, g: n === 'Eb4' ? 0.6 : 0.85, send: 0.5 }); // the signal
  sing(8, A, u, 0.95); sing(16, A, u, 1); M.line(violin, t(16), u, oct(A), { ...v, pan: 0.35, g: 0.6 }); M.line(viola, t(16), u, oct(A), { ...v, pan: 0.5, g: 0.35 });
  sing(24, B, u, 0.95); M.line(violin, t(24), u, oct(B), { ...v, pan: 0.35, g: 0.6 });
  for (let b = 34; b < 40; b += 2) for (const n of [50, 56 + (b - 34) / 2, 62 + (b - 34) / 2]) M.play(horn, t(b, 0), n, { len: 2.6 * u, a: 0.015, rel: 0.12, g: 0.7 + (b - 34) * 0.06, send: 0.5 }); // stabs, nearer each time
  sing(40, A, 2 * u, 1.1); M.line(violin, t(40), 2 * u, oct(A), { ...v, pan: 0.35, g: 0.62 }); M.line(viola, t(40), 2 * u, oct(A).replace(/D5/g, 'A4').replace(/F5/g, 'D5').replace(/C5/g, 'G4'), { ...v, pan: 0.5, g: 0.35 });
  sing(56, A, u, 1.1); M.line(violin, t(56), u, oct(A), { ...v, pan: 0.35, g: 0.7 }); M.line(viola, t(56), u, oct(A), { ...v, pan: 0.5, g: 0.45 });
  // the growl: overdriven, without the lowest and the sharpest part
  let top = 0, n = 0; for (const c of G.dry) for (let i = 0; i < c.length; i += 5) { top += c[i] * c[i]; n++; } const k = 3.2 / Math.sqrt(top / n); for (const c of G.dry) { let y = 0, y2 = 0, lo = 0; for (let i = 0; i < c.length; i++) { lo += 0.011 * (c[i] - lo); const d = Math.tanh((c[i] - lo) * k + 0.25) - 0.245; y += 0.36 * (d - y); y2 += 0.36 * (y - y2); c[i] = y2; } } cutLow(G.dry, 70);
  const H = room(1.3, { bright: 0.6 }), rr = x => { let s = 0; for (const c of x) for (let i = 0; i < c.length; i += 5) s += c[i] * c[i]; return Math.sqrt(s); }, rh = R.hall(H, 0.5), kg = 0.75 * rr(rh) / rr(G.dry); rh.forEach((c, ci) => { for (let i = 0; i < c.length; i++) c[i] += G.dry[ci][i] * kg; });
  const st = [D.hall(H, 0.5), rh, M.hall(H, 0.7)].map(x => wrap(cutLow(x), L)); st.forEach((x, i) => level([x], [-19.5, -21.5, -20][i])); ['drums', 'strings', 'melody'].forEach((n, i) => save('sack-' + n, again(st[i])));
}

// ---- short pieces
const H2 = want('level') || want('fall') || want('wave') || want('helen') ? room(2.6, { bright: 0.5 }) : null;
function short(n, sec, db, fn) { if (!want(n)) return; seed(n.length * 7); const T = new Track(sec); fn(T); const x = cutLow(T.hall(H2, 0.9)); const N = x[0].length; for (const c of x) for (let i = 0; i < 44100; i++) c[N - 1 - i] *= i / 44100; level([x], db); save(n, x); }
short('level', 5.5, -20, T => { // a hymn in little: the lyre climbs, horns and strings open behind it
  ['D4', 'A4', 'D5', 'E5', 'F#5', 'A5'].forEach((n, i) => T.play(lyre, 0.02 + i * 0.115, n, { g: 0.7 + i * 0.07, pan: -0.3 + i * 0.12, send: 0.4 })); ['D4', 'F#4', 'A4', 'D5'].forEach((n, i) => T.play(lyre, 0.9 + i * 0.022, n, { g: 0.9, pan: -0.2 + i * 0.13, send: 0.4 }));
  for (const [n, g, p] of [['D3', 0.5, -0.3], ['A3', 0.4, -0.1]]) T.play(horn, 0.86, n, { len: 1.9, a: 0.12, rel: 1.3, g, pan: p, send: 0.6 }); for (const [n, g, p] of [['D3', 0.5, -0.4], ['F#4', 0.3, 0.3], ['A4', 0.3, 0.45]]) T.play(n === 'D3' ? cello : viola, 0.8, n, { len: 2, a: 0.25, rel: 1.5, g, pan: p, send: 0.6 }); T.play(boomSoft, 0.88, 0, { g: 0.55, send: 0.5 });
});
short('fall', 8, -21, T => { // for the dead: a slow step down, over one low drum
  T.play(boom, 0.02, -3, { g: 1, send: 0.6 }); T.play(boomSoft, 2.9, -3, { g: 0.6, send: 0.6 }); for (const [n, p] of [['D2', -0.3], ['D3', 0], ['A3', 0.3]]) T.play(celloSoft, 0.25, n, { len: 4.6, a: 0.7, rel: 1.9, g: 0.5, pan: p, send: 0.6 }); T.line(viola, 0.7, 0.55, 'A4:1.5 G4:1.5 F4:1.5 Eb4:1.5 D4:3', { a: 0.16, rel: 0.5, g: 0.5, pan: 0.3, send: 0.7 }); [['A4', 0.7], ['F4', 2.35], ['D4', 4.0], ['D5', 4.06]].forEach(([n, t]) => T.play(lyre, t, n, { g: 0.6, send: 0.6 }));
});
short('wave', 4.5, -18, T => { // they are coming
  for (let i = 0; i < 6; i++) T.play(i % 2 ? tenor : skin, 0.02 + i * 0.16 - i * i * 0.004, -2, { g: 0.35 + i * 0.12, pan: i % 2 ? 0.3 : -0.3, send: 0.4 }); T.play(boom, 0.88, 0, { g: 1.1, send: 0.5 }); for (const [n, g] of [['D3', 0.9], ['A3', 0.7], ['D4', 0.5]]) T.play(horn, 0.87, n, { len: 1.6, a: 0.04, rel: 0.9, g, send: 0.6 }); for (const n of ['D2', 'D3']) T.play(trem, 0.85, n, { len: 1.7, a: 0.05, rel: 1, g: 0.5, send: 0.5 });
});
short('helen', 8, -24, T => { // Helen walks round the horse: a few notes on a lyre, and a breath of strings
  T.line(lyre, 0.3, 0.52, 'A4:1.5 Bb4:1 A4:1.5 F4:1 G4:1.5 Eb4:1.5 D4:3', { g: 0.7, hold: 4, send: 0.8, pan: 0.2 }); for (const n of ['D4', 'A4', 'Eb5']) T.play(violaSoft, 0.6, n, { len: 4.6, a: 1.6, rel: 1.6, g: n === 'Eb5' ? 0.12 : 0.25, send: 0.9 });
});
