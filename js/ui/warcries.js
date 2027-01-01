// Crowds of men for Troy, drawn sample by sample into buffers: war cries, spears on shields, the charge, a far-off battle.
// Every cry is 10 to 16 men, each with his own pitch, throat, place and timing, and as much breath as voice, so that it is heard as a crowd.
const rnd = (a, b) => a + Math.random() * (b - a), TAU = Math.PI * 2;
const A = [620, 1080, 2300], E = [500, 1400, 2300], AI = [590, 1220, 2300], EU = [480, 1120, 2200], HA = [680, 1060, 2350];
// [start, length, loudness, vowel, hard beginning]
export const ALALAI = [[0, 0.12, 0.5, A, 0], [0.2, 0.12, 0.65, A, 1], [0.4, 0.12, 0.7, A, 1], [0.6, 0.26, 1, AI, 1]];
export const ELELEU = [[0, 0.12, 0.5, E, 0], [0.22, 0.13, 0.7, E, 1], [0.46, 0.25, 1, EU, 1]];
export const HAHA = [[0, 0.13, 1, HA, 2], [0.42, 0.13, 1, HA, 2]];

/** One man's syllables, added to the left and right channel. wrap: what runs over the end comes in again at the start. */
function man(L, R, sr, at, words, { g = 1, f = rnd(100, 172), throat = rnd(0.87, 1.14), pan = rnd(-0.8, 0.8), breath = rnd(0.55, 1), wrap = false }) {
  const l = g * Math.cos((pan + 1) * Math.PI / 4), r = g * Math.sin((pan + 1) * Math.PI / 4), n = L.length;
  for (const [t0, len0, loud, vowel, hard] of words) {
    const len = len0 * rnd(0.85, 1.15), m = len * 1.25 * sr | 0, start = (at + t0 + rnd(-0.035, 0.035)) * sr | 0, f0 = f * rnd(0.96, 1.05) * (0.94 + 0.12 * loud);
    const res = vowel.map((F, i) => { const fr = F * throat * rnd(0.95, 1.05), bw = [170, 230, 380][i], p = Math.exp(-Math.PI * bw / sr); return { a: 2 * p * Math.cos(TAU * fr / sr), b: -p * p, k: [1, 0.8, 0.35][i] * (1 - p), y1: 0, y2: 0 }; });
    let ph = Math.random(), step = f0 / sr, amp = 1, lp = 0, y0 = 0, dc = 0;
    for (let i = 0; i < m; i++) {
      const u = i / m, s = i / sr; ph += step; if (ph >= 1) { ph -= 1; step = f0 * rnd(0.93, 1.07) * (1 - 0.1 * u) / sr; amp = rnd(0.65, 1.2); } // no two beats of a throat are alike
      const w = Math.random() * 2 - 1, pulse = ph < 0.5 ? Math.sin(Math.PI * ph * 2) ** 2 : 0, flow = (pulse - y0) * 7 * amp; y0 = pulse; lp += 0.35 * (w - lp);
      let x = Math.tanh(flow * 1.6) * 0.75 + lp * breath * (0.45 + 0.75 * pulse), y = 0;
      for (const q of res) { const v = x + q.a * q.y1 + q.b * q.y2; q.y2 = q.y1; q.y1 = v; y += v * q.k; }
      const env = Math.min(1, s / (hard ? 0.012 : 0.03)) * (u < 0.55 ? 1 : ((1 - u) / 0.45) ** 1.6), puff = hard ? w * Math.exp(-s / (hard === 2 ? 0.022 : 0.009)) * (hard === 2 ? 0.5 : 0.3) : 0;
      dc += 0.02 * (y - dc); const o = ((y - dc) * 1.7 + puff * 0.35) * env * loud; let j = start + i; if (wrap) j = ((j % n) + n) % n; else if (j < 0 || j >= n) continue;
      L[j] += o * l; R[j] += o * r;
    }
  }
}
/** A spear shaft on a shield: wood and hide, and a very short edge of bronze. */
function beat(L, R, sr, at, g, pan, wrap = false) {
  const f = rnd(130, 200), b = rnd(900, 1700), m = 0.16 * sr | 0, n = L.length, st = at * sr | 0, l = g * Math.cos((pan + 1) * Math.PI / 4), r = g * Math.sin((pan + 1) * Math.PI / 4); let lp = 0;
  for (let i = 0; i < m; i++) { const s = i / sr; lp += 0.28 * (Math.random() * 2 - 1 - lp); const o = Math.sin(TAU * f * s * (1 + 0.25 * Math.exp(-s * 60))) * Math.exp(-s * 34) + lp * Math.exp(-s * 55) * 1.3 + 0.13 * (Math.sin(TAU * b * s) + Math.sin(TAU * b * 1.57 * s)) * Math.exp(-s * 48); let j = st + i; if (wrap) j = ((j % n) + n) % n; else if (j < 0 || j >= n) break; L[j] += o * l; R[j] += o * r; }
}
function foot(L, R, sr, at, g, pan, wrap) { const m = 0.07 * sr | 0, n = L.length, st = at * sr | 0, l = g * (1 - pan) / 2, r = g * (1 + pan) / 2, k = rnd(0.05, 0.2); let lp = 0; for (let i = 0; i < m; i++) { const s = i / sr; lp += k * (Math.random() * 2 - 1 - lp); const o = (lp * 3 + 0.5 * Math.sin(TAU * 78 * s)) * Math.exp(-s * 55) * Math.min(1, s * 400); let j = st + i; if (wrap) j %= n; else if (j >= n) break; L[j] += o * l; R[j] += o * r; } }
const level = (L, R, to = 0.8) => { let p = 1e-6; for (let i = 0; i < L.length; i++) p = Math.max(p, Math.abs(L[i]), Math.abs(R[i])); for (let i = 0; i < L.length; i++) { L[i] *= to / p; R[i] *= to / p; } };
const pair = (sr, sec) => [new Float32Array(sr * sec | 0), new Float32Array(sr * sec | 0)];

/** The Greeks: the cry twice, the second time answered by more men. */
export function greekCry(sr, words, men = 13) {
  const [L, R] = pair(sr, 2.6); for (let i = 0; i < men; i++) { const o = { f: rnd(100, 172), throat: rnd(0.87, 1.14), pan: rnd(-0.85, 0.85), g: rnd(0.5, 1) }, late = rnd(0, 0.07); if (i < men * 0.6) man(L, R, sr, 0.05 + late, words, o); man(L, R, sr, 1.25 + late * 1.3, words, { ...o, g: o.g * 1.2 }); }
  level(L, R); return [L, R];
}
/** The Trojans: two barks and three blows on the shields, twice. */
export function trojanCry(sr, men = 12) {
  const [L, R] = pair(sr, 3.2); for (let i = 0; i < men; i++) { const o = { f: rnd(100, 160), throat: rnd(0.84, 1.1), pan: rnd(-0.85, 0.85), g: rnd(0.5, 1) }; for (const at of [0.05, 1.6]) { man(L, R, sr, at + rnd(0, 0.05), HAHA, o); for (const b of [0.78, 1.0, 1.22]) beat(L, R, sr, at + b + rnd(-0.02, 0.03), rnd(0.25, 0.5), o.pan); } }
  level(L, R); return [L, R];
}
/** The army coming in: 3 s of swelling roar, then the cry over running feet and rattling armour, rolling away. */
export function armyRoar(sr) {
  const T = 11, [L, R] = pair(sr, T), swell = t => t < 3 ? 0.12 + 0.88 * (t / 3) ** 1.6 : t < 6.5 ? 1 : Math.max(0, 1 - (t - 6.5) / 4.2);
  for (let i = 0; i < 150; i++) { const t = Math.random() ** 0.85 * 8.8, k = swell(t); if (Math.random() > 0.25 + k) continue; man(L, R, sr, t, [[0, rnd(0.14, 0.3), 1, [A, E, HA, AI][Math.random() * 4 | 0], 1]], { g: 0.34 * k }); }
  for (const [t, w] of [[2.9, ALALAI], [4.3, ALALAI], [5.7, ELELEU], [7, ALALAI]]) for (let i = 0; i < 15; i++) man(L, R, sr, t + rnd(0, 0.1), w, { g: rnd(0.4, 0.8) * swell(t) });
  for (let i = 0; i < 700; i++) { const t = 0.8 + Math.random() * 10; foot(L, R, sr, t, 0.55 * swell(t) * rnd(0.3, 1), rnd(-1, 1)); }
  for (let i = 0; i < 170; i++) { const t = 0.6 + Math.random() * 9.8; beat(L, R, sr, t, 0.16 * swell(t) * rnd(0.3, 1), rnd(-0.9, 0.9)); }
  level(L, R, 0.85); return [L, R];
}
/** A battle streets away; loops without a seam. */
export function battleDin(sr) {
  const T = 12, [L, R] = pair(sr, T); for (let i = 0; i < 90; i++) beat(L, R, sr, Math.random() * T, rnd(0.08, 0.3), rnd(-0.9, 0.9), true);
  for (let i = 0; i < 70; i++) man(L, R, sr, Math.random() * T, [[0, rnd(0.09, 0.17), 1, [A, HA, EU][i % 3], 2]], { g: rnd(0.1, 0.24), wrap: true });
  for (const [t, w, n] of [[1.5, HAHA, 9], [6.2, ELELEU, 9]]) for (let i = 0; i < n; i++) man(L, R, sr, t + rnd(0, 0.12), w, { g: rnd(0.12, 0.25), wrap: true });
  for (let i = 0; i < 260; i++) foot(L, R, sr, Math.random() * T, rnd(0.05, 0.18), rnd(-1, 1), true);
  level(L, R, 0.7); return [L, R];
}
