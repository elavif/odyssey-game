// Every sound of a blow, a step or a crowd is made of two or more recordings laid over each other. node tools/sound/sfx.mjs RECORDINGS OUT [name ...]
// RECORDINGS: oga/x/*.wav (the small packs, unpacked), oga/w/*.wav (the weapons), vsco/. Writes NAME1.wav, NAME2.wav ...
import { readdirSync } from 'node:fs';
import { SR, readWav, writeWav, onset, peak, mono, rms } from './wav.mjs';
import { seed, rand, room, convolve } from './mix.mjs';
const [dir, out, ...only] = process.argv.slice(2), X = dir + '/oga/x/', cache = new Map();
const src = f => { let w = cache.get(f); if (!w) { const p = f.startsWith('w:') ? dir + '/oga/w/' + f.slice(2) : f.startsWith('v:') ? dir + '/vsco/VSCO_1_Percussion__drums__' + f.slice(2) + '.wav' : X + f + '.wav'; w = readWav(p); if (w.ch.length < 2) w.ch.push(w.ch[0]); const q = mono(w); w.on = onset(q, 0.04); w.pk = peak(q) || 1; cache.set(f, w); } return w; };
/** lay one recording into the mix: at s, gain (after evening out), rate, low/high cut in Hz, a fade in, len */
function lay(mix, f, { at = 0, g = 1, rate = 1, low = 0, high = 0, a = 0.001, len = 9, skip = 0, pan = 0 } = {}) {
  const w = src(f), step = rate * w.sr / SR, n = Math.min(len * SR, (w.ch[0].length - w.on - skip * w.sr - 2) / step) | 0, kl = low ? 1 - Math.exp(-6.283 * low / SR) : 1, kh = high ? 1 - Math.exp(-6.283 * high / SR) : 0;
  for (let c = 0; c < 2; c++) { let y = 0, y2 = 0, h = 0; const q = g / w.pk * (1 + (c ? pan : -pan)); for (let i = 0, p = w.on + skip * w.sr; i < n; i++, p += step) { const j = p | 0, v = w.ch[c][j] + (w.ch[c][j + 1] - w.ch[c][j]) * (p - j); y += kl * (v - y); y2 += kl * (y - y2); let z = low ? y2 : v; h += kh * (z - h); z -= kh ? h : 0; const o = (at * SR | 0) + i; if (o >= mix[0].length) break; mix[c][o] += z * q * Math.min(1, i / SR / a) * Math.min(1, (n - i) / (0.02 * SR)); } }
}
function save(name, mix, { db = -13, tail = 0.02, fade = 0.05 } = {}) { // loudness is measured over the loudest tenth of a second
  const x = mono({ ch: mix }), W = SR / 10 | 0; let m = 0; for (let i = 0; i + W <= x.length; i += W >> 1) m = Math.max(m, rms(x, i, i + W)); let e = x.length; const t = peak(x) * 0.003; while (e > W && Math.abs(x[e - 1]) < t) e--; e = Math.min(x.length, e + tail * SR | 0);
  const g = 10 ** (db / 20) / m, y = mix.map(c => c.slice(0, e).map((v, i) => { v *= g; const a = Math.abs(v); return (a < 0.7 ? v : Math.sign(v) * (0.7 + 0.28 * Math.tanh((a - 0.7) / 0.28))) * Math.min(1, (e - i) / (fade * SR)); })); writeWav(`${out}/${name}.wav`, y);
}
const R = (a, b) => a + rand() * (b - a), one = a => a[rand() * a.length | 0], counts = {};
function make(name, n, sec, fn, opt) { if (only.length && !only.includes(name)) return; counts[name] = n; seed([...name].reduce((s, c) => s * 31 + c.charCodeAt(0) | 0, 7) >>> 0); for (let i = 0; i < n; i++) { const mix = [new Float32Array(sec * SR | 0), new Float32Array(sec * SR | 0)]; fn((f, o) => lay(mix, f, o), i, mix); save(name + (i + 1), mix, opt); } }
const weapons = (() => { try { return readdirSync(dir + '/oga/w').filter(f => /\.wav$/.test(f)).sort(); } catch { return []; } })();
const metal = weapons.filter(f => /^metal/.test(f) && !/-(16|26)/.test(f)), haft = weapons.filter(f => /^haft/.test(f) && !/-(17|22)/.test(f)), clang = i => 'w:' + metal[(i * 7 + 3) % metal.length], wood = i => 'w:' + haft[(i * 5 + 1) % haft.length], foot = i => 'ken_footstep0' + i % 10, G = 'other__ethnic__giant__';

// blades and points through the air
make('swing', 5, 0.5, (l, i) => { l('rpg_swing', { rate: R(0.62, 0.8), g: 0.9, a: 0.02 }); l(one(['rpg_swing2', 'rpg_swing3']), { rate: R(0.5, 0.65), at: 0.03, g: 0.6, a: 0.02 }); l('sw_sword.' + (i + 3), { g: 0.16, low: 5000, a: 0.03, len: 0.3, rate: 0.85 }); }, { db: -17 });
make('swingbig', 3, 0.7, (l, i) => { l('rpg_swing', { rate: R(0.42, 0.52), g: 1, a: 0.04 }); l('rpg_swing3', { rate: 0.36, at: 0.07, g: 0.7, a: 0.04 }); l('ken_cloth2', { rate: 0.8, g: 0.3 }); }, { db: -16 });
// into a body: leather, cloth and weight
make('flesh', 6, 0.6, (l, i) => { l('ken_chop', { rate: R(0.66, 0.86), g: 0.75, low: 5000 }); l('ken_bookPlace' + (i % 3 + 1), { rate: R(0.6, 0.78), g: 0.9 }); l('rpg_cloth-heavy', { rate: R(0.8, 1), g: 0.5, at: 0.008 }); l('v:' + G + 'hand__EthnicLargeHand_hit_ff_' + (i % 2 + 1), { rate: R(0.75, 0.95), g: 0.7, low: 900 }); if (i % 2) l('ken_knifeSlice', { g: 0.2, at: 0.01, rate: 0.9, len: 0.25 }); });
make('kill', 4, 0.9, (l, i) => { l('ken_chop', { rate: R(0.5, 0.62), g: 0.9, low: 4500 }); l('ken_bookPlace2', { rate: 0.5, g: 1 }); l('v:bass__bdrum_muted_mf_1', { rate: R(1, 1.25), g: 0.8, len: 0.4 }); l('ken_knifeSlice2', { g: 0.3, rate: 0.8, at: 0.01, len: 0.4 }); l('rpg_chainmail' + (i % 2 + 1), { g: 0.4, at: 0.05 }); }, { db: -11 });
// bronze on bronze; bronze on a shield of wood and hide
make('bronze', 12, 1, (l, i) => { l(clang(i), { g: 0.9, rate: R(0.72, 0.9), low: 9000 }); l(clang(i + 5), { g: 0.3, rate: R(0.55, 0.65), low: 4000 }); l(wood(i), { g: 0.35, rate: 0.85 }); if (i % 3 === 0) l('cl_sword_clash.' + (i % 10 + 1), { g: 0.14, rate: 0.8, low: 5000 }); }, { db: -18 }); // the recordings are of steel; played slower they come nearer to bronze
make('shield', 8, 0.8, (l, i) => { l(wood(i), { g: 0.8, rate: R(0.6, 0.78) }); l('v:' + G + 'mallet__EthnicLargeMallet_hit_' + one(['f_1', 'ff_1', 'ff_2']), { rate: R(1.05, 1.3), g: 0.75, len: 0.35 }); l('ken_doorClose_' + (i % 4 + 1), { rate: R(1.1, 1.4), g: 0.35, len: 0.25 }); l(clang(i + 4), { g: 0.2, rate: R(0.6, 0.7), low: 5000 }); }, { db: -15 });
make('parry', 5, 0.7, (l, i) => { l(wood(i + 9), { g: 0.9, rate: R(0.8, 0.95) }); l(wood(i + 2), { g: 0.4, rate: 0.6, low: 2500 }); }, { db: -18 });
make('helmet', 3, 0.8, (l, i) => { l('ken_metalPot' + (i + 1), { rate: R(1.1, 1.3), g: 0.8 }); l(clang(i + 2), { g: 0.5, rate: 0.9, low: 6000 }); l('ken_bookPlace1', { g: 0.5, rate: 0.7 }); }, { db: -13 });
// falling, moving, walking
make('fall', 5, 1.2, (l, i) => { l('ken_dropLeather', { rate: R(0.6, 0.75), g: 0.9 }); l('v:bass__bdrum_muted_mp_' + (i % 2 + 1), { rate: R(1.1, 1.4), g: 0.7, len: 0.35 }); l('rpg_armor-light', { g: 0.6, at: 0.02, rate: R(0.75, 0.9) }); l('rpg_chainmail' + (i % 2 + 1), { g: 0.5, at: 0.06, rate: 0.85 }); l('ken_metalPot3', { g: i % 2 ? 0.25 : 0.12, at: 0.13 + 0.05 * rand(), rate: R(1.2, 1.5) }); }, { db: -14 });
make('fallsoft', 3, 0.8, (l, i) => { l('ken_dropLeather', { rate: 0.7, g: 0.9 }); l('ken_cloth1', { g: 0.5, rate: 0.9 }); l('ken_bookPlace3', { g: 0.5, rate: 0.55, at: 0.02 }); }, { db: -16 });
make('step', 9, 0.35, (l, i) => { l(foot(i), { g: 0.8, rate: R(0.9, 1.05) }); l('st_stone01', { g: 0.45, rate: R(0.85, 1.2) }); }, { db: -19 });
make('armour', 4, 0.6, (l, i) => { l(['rpg_chainmail1', 'rpg_chainmail2', 'rpg_armor-light', 'ken_beltHandle2'][i], { g: 0.8, rate: R(0.9, 1.1), low: 6000 }); }, { db: -18 });
make('roll', 3, 0.8, (l, i) => { l('ken_cloth' + (i + 1), { g: 0.9, rate: 0.8 }); l('ken_dropLeather', { at: 0.16, rate: 0.9, g: 0.7 }); l('rpg_chainmail' + (i % 2 + 1), { at: 0.1, g: 0.35 }); }, { db: -15 });
make('hurt', 4, 0.6, (l, i) => { l('ken_bookPlace' + (i % 3 + 1), { rate: R(0.45, 0.55), g: 1 }); l('v:bass__bdrum_muted_mf_1', { rate: 1.1, g: 0.8, len: 0.3 }); l('rpg_armor-light', { g: 0.6, rate: R(0.8, 1) }); l('ken_chop', { g: 0.4, rate: 0.6, low: 3000 }); }, { db: -11 });
make('drum', 3, 1.4, (l, i) => { l('v:bass__bdrum_' + ['ff_1', 'fff_1', 'fff_2'][i], { rate: R(0.95, 1.05), g: 1, len: 1.3 }); l('v:' + G + 'mallet__EthnicLargeMallet_hit_f_1', { rate: 0.7, g: 0.6 }); }, { db: -13, fade: 0.4 });
// bow, arrow, spear
make('loose', 4, 0.45, (l, i) => { l('v:' + G + 'EthnicLargeStick_rimshot_' + (i % 3 + 1), { rate: R(0.5, 0.6), g: 0.7, low: 2200 }); l('ken_handleSmallLeather2', { g: 0.5, rate: 1.5 }); l('rpg_swing2', { rate: R(0.9, 1.1), g: 0.8, at: 0.01 }); }, { db: -16 });
make('bend', 3, 1, (l, i) => { l('ken_creak' + (i + 1), { rate: R(0.6, 0.72), g: 0.7, a: 0.05 }); l('ken_clothBelt', { g: 0.3, rate: 0.7, low: 3500 }); }, { db: -21 });
make('arrowhit', 4, 0.4, (l, i) => { l('ken_chop', { rate: R(1.15, 1.4), g: 0.9 }); l('rpg_wood-small', { rate: R(0.7, 0.9), g: 0.5 }); l('ken_bookPlace1', { g: 0.4 }); }, { db: -16 });
make('spearhit', 3, 0.6, (l, i) => { l('ken_chop', { rate: R(0.6, 0.72), g: 0.9 }); l('ken_doorClose_4', { rate: 1.2, g: 0.6, len: 0.3 }); l(wood(i + 3), { rate: 0.7, g: 0.5, at: 0.01 }); }, { db: -13 });
make('draw', 4, 0.6, (l, i) => { l('rpg_sword-unsheathe' + (i ? i + 1 : ''), { rate: R(0.75, 0.88), g: 0.8, low: 6500 }); l('ken_handleSmallLeather', { g: 0.3 }); }, { db: -20 });
make('gear', 4, 0.5, (l, i) => { l(['ken_handleSmallLeather', 'ken_beltHandle1', 'ken_handleSmallLeather2', 'ken_clothBelt2'][i], { g: 0.9, low: 5500 }); l('rpg_wood-small', { rate: 0.6, g: 0.25, at: 0.03 }); }, { db: -20 });
make('drink', 2, 1.1, (l, i) => { l('rpg_bottle', { g: 0.8, rate: 0.85 + i * 0.1 }); l('rpg_bottle', { g: 0.5, rate: 1.1, at: 0.35 }); l('rpg_bottle', { g: 0.4, rate: 1 - i * 0.1, at: 0.66 }); }, { db: -18 });
make('door', 4, 0.9, (l, i) => { l('ken_doorClose_' + (i + 1), { rate: R(0.75, 0.88), g: 1 }); l('ken_metalLatch', { at: 0.28, g: 0.3, rate: 0.7 }); }, { db: -15 });
// the giants: deep voices, slowed down, two at once; and their weight
const V = ['rpg_giant1', 'rpg_giant2', 'rpg_giant3', 'rpg_giant4', 'rpg_giant5'], B = ['rpg_mnstr5', 'rpg_mnstr11', 'rpg_mnstr14', 'rpg_mnstr9'];
make('giantgrunt', 5, 1.3, (l, i) => { l(V[i], { rate: R(0.58, 0.68), g: 0.9 }); l(V[(i + 2) % 5], { rate: 0.42, g: 0.5, low: 1200 }); }, { db: -14 });
make('giantroar', 4, 3.2, (l, i) => { l(B[i], { rate: 0.4, g: 0.8, low: 4000 }); l(V[1], { rate: 0.34, g: 0.8, at: 0.05 }); l(B[(i + 1) % 4], { rate: 0.33, g: 0.6, at: 0.2, low: 2500 }); l(V[4], { rate: 0.27, g: 0.6, at: 0.3, low: 1500 }); }, { db: -11, fade: 0.3 });
make('giantdie', 3, 4, (l, i) => { l(B[i + 1], { rate: 0.34, g: 0.8, low: 3000 }); l(V[i], { rate: 0.25, g: 0.9, at: 0.15, low: 1800 }); l(V[4 - i], { rate: 0.19, g: 0.7, at: 0.8, low: 900 }); }, { db: -12, fade: 0.5 });
make('giantstep', 4, 1.1, (l, i) => { l('v:bass__bdrum_' + one(['f_1', 'f_2', 'ff_1']), { rate: R(0.7, 0.85), g: 1, low: 700, len: 0.9 }); l('st_gravel', { rate: R(0.5, 0.65), g: 0.35 }); l('ken_bookPlace2', { rate: 0.4, g: 0.5 }); }, { db: -13, fade: 0.3 });
make('slam', 4, 2.2, (l, i) => { l('v:bass__bdrum3_fff_1', { rate: R(0.6, 0.75), g: 1, len: 1.8 }); l('ken_doorClose_' + (i + 1), { rate: 0.45, g: 0.8 }); for (let k = 0; k < 6; k++) l(k % 2 ? 'st_gravel' : 'ken_footstep0' + k, { rate: R(0.5, 1.1), g: R(0.15, 0.4), at: 0.06 + R(0, 0.7), pan: R(-0.5, 0.5) }); }, { db: -9, fade: 0.5 });
// many men: one crowd laid over itself again and again, lower and slower, until it is an army
const hall = rand && (() => { seed(5); return room(1.6, { bright: 0.35 }); })();
const far = (mix, k) => { for (let c = 0; c < 2; c++) { const y = convolve(mix[c], hall[c]); for (let i = 0; i < mix[c].length; i++) mix[c][i] += y[i] * k; } };
const shape = (mix, f) => { for (const c of mix) for (let i = 0; i < c.length; i++) c[i] *= f(i / SR); };
make('cry', 4, 4.2, (l, i, mix) => { for (let k = 0; k < 9; k++) l('crowd', { skip: R(0, 22), rate: R(0.66, 0.86), g: 0.5, len: 3.9, a: 0.05, at: R(0, 0.12), pan: R(-0.5, 0.5) }); shape(mix, t => Math.min(1, t / 0.25) ** 1.5 * (t < 1.7 ? 1 : Math.exp(-(t - 1.7) * 1.9))); far(mix, 0.5); }, { db: -14, fade: 0.5 });
make('roar', 1, 11, (l, i, mix) => { for (let k = 0; k < 26; k++) l('crowd', { skip: R(0, 14), rate: R(0.55, 0.82), g: 0.4, len: 10.8, a: 0.4, pan: R(-0.7, 0.7) }); shape(mix, t => Math.min(1, t / 3) ** 1.4 * (t < 6 ? 1 : Math.exp(-(t - 6) * 0.55))); far(mix, 0.6); }, { db: -11, fade: 2 });
make('din', 1, 22, (l, i, mix) => { // goes round: 20 s, and the last two are laid over the first
  for (let k = 0; k < 14; k++) l('crowd', { skip: R(0, 2), rate: R(0.6, 0.85), g: 0.16, len: 21.8, a: 0.8, pan: R(-0.7, 0.7), low: 2600 }); for (let t = 0.1; t < 20; t += R(0.1, 0.42)) l(clang(rand() * 99 | 0), { at: t, g: R(0.05, 0.3), rate: R(0.75, 1), low: 3800, pan: R(-0.8, 0.8) }); far(mix, 0.9);
  const n = 2 * SR, L = 20 * SR; for (const c of mix) { for (let j = 0; j < n; j++) { const u = j / n; c[j] = c[j] * Math.sqrt(u) + c[L + j] * Math.sqrt(1 - u); } for (let j = 0; j < n; j++) c[L + j] = j < 0.1 * SR ? c[j] : 0; }
}, { db: -16, fade: 0.01 });
console.log(JSON.stringify(counts));
