// A small orchestra: plays notes with recorded strings, horns and drums, and puts them in a hall.
import { readdirSync } from 'node:fs';
import { SR, readWav, onset, pitch, midi, peak, mono, rms } from './wav.mjs';
let s0 = 7; export const seed = n => { s0 = n; }, rand = () => { s0 = (s0 * 1664525 + 1013904223) >>> 0; return s0 / 4294967296; };
const cache = new Map(), load = p => { let w = cache.get(p); if (!w) { w = readWav(p); if (w.ch.length === 1) w.ch.push(w.ch[0]); w.on = onset(mono(w), 0.02); w.pk = peak(mono(w)); cache.set(p, w); } return w; };
const NOTE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
export const m = n => typeof n === 'number' ? n : NOTE[n[0]] + (n[1] === '#' ? 1 : n[1] === 'b' ? -1 : 0) + 12 * (+n.at(-1) + 1);
/** Instrument from the files that match `re`. key(name) -> expected midi note (null: a drum). Loudness is evened out between notes. */
export function instrument(dir, re, key = null, { tune = 0, body = 0.25, level = 0.1 } = {}) {
  const list = readdirSync(dir).filter(f => re.test(f)).map(f => {
    const w = load(dir + '/' + f), x = mono(w); let k = null; if (key) { k = key(f.match(re)); if (tune) { const q = midi(pitch(x, w.sr, 440 * 2 ** ((k - 70.5) / 12), 440 * 2 ** ((k - 67.5) / 12), body)); if (Math.abs(q - k) < tune) k = q; } }
    const a = w.on, r = rms(x, a, Math.min(x.length, a + w.sr * (key ? 0.8 : 0.15) | 0)); return { w, k, g: level / (r || 1), f };
  }); if (!list.length) throw new Error('no recordings for ' + re); let turn = 0;
  return { list, pick(n) { if (!key) return list[turn++ % list.length]; let d = 1e9; for (const s of list) d = Math.min(d, Math.abs(s.k - n)); const c = list.filter(s => Math.abs(s.k - n) < d + 0.6); return c[turn++ % c.length]; } };
}
export class Track {
  constructor(sec) { this.n = sec * SR | 0; this.dry = [new Float32Array(this.n), new Float32Array(this.n)]; this.wet = [new Float32Array(this.n), new Float32Array(this.n)]; }
  /** t seconds, note (midi or name; semitone shift for drums), len seconds (null: let it ring) */
  play(ins, t, note, { len = null, g = 1, pan = 0, send = 0.25, a = 0.002, rel = 0.15, skip = 0, loose = 0.006, width = 0.6, low = 0, take = null } = {}) {
    const s = take || ins.pick(note === null ? 0 : m(note)), semis = s.k === null ? (note || 0) : m(note) - s.k, step = s.w.sr / SR * 2 ** (semis / 12), [L, R] = s.w.ch; t = Math.max(0.001, t + (rand() - 0.5) * 2 * loose); g *= s.g * (0.94 + rand() * 0.12);
    const i0 = Math.round(t * SR), N = Math.min(len === null ? 1e9 : (len + rel) * SR | 0, (L.length - s.w.on - skip * s.w.sr - 3) / step | 0), A = a * SR, E = len === null ? N - 0.02 * SR : len * SR, Z = N - E, gl = Math.cos((pan + 1) * Math.PI / 4) * 1.41 * g, gr = Math.sin((pan + 1) * Math.PI / 4) * 1.41 * g, k = low ? 1 - Math.exp(-6.283 * low / SR) : 1; let p = s.w.on + skip * s.w.sr, yl = 0, yr = 0;
    for (let i = 0; i < N; i++, p += step) {
      const j = p | 0, f = p - j; let l = cub(L, j, f), r = cub(R, j, f); const md = (l + r) / 2; l = md + (l - md) * width; r = md + (r - md) * width; if (low) { yl += k * (l - yl); yr += k * (r - yr); l = yl; r = yr; }
      let e = i < A ? i / A : 1; if (i > E) { const u = Math.min(1, (i - E) / Z); e *= (1 - u) * (1 - u); } const q = i0 + i; if (q < 0 || q >= this.n) continue; l *= e * gl; r *= e * gr; this.dry[0][q] += l; this.dry[1][q] += r; this.wet[0][q] += l * send; this.wet[1][q] += r * send;
    } return this;
  }
  /** a line: "D4:3 A3:2 -:2 | ..."; unit = seconds per 1 */
  line(ins, t, unit, text, o = {}) { for (const w of text.split(/[\s|]+/)) { if (!w) continue; const [n, d = '1'] = w.split(':'), L = +d * unit; if (n !== '-') this.play(ins, t, n, { len: L * (o.hold ?? 0.95), ...o, g: (o.g ?? 1) * (o.shape ? o.shape(t) : 1) }); t += L; } return t; }
  hall(room, amount = 1) { for (let c = 0; c < 2; c++) { const y = convolve(this.wet[c], room[c]); for (let i = 0; i < this.n; i++) this.dry[c][i] += y[i] * amount; } return this.dry; }
}
function cub(x, i, f) { const a = x[i - 1] || 0, b = x[i], c = x[i + 1] || 0, d = x[i + 2] || 0; return b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a))); }
/** A hall of stone: a few first echoes, then a tail in which the high tones die first. */
export function room(sec = 2.6, { pre = 0.018, bright = 0.5 } = {}) {
  const n = sec * 1.15 * SR | 0, out = []; for (let c = 0; c < 2; c++) { const x = new Float32Array(n); let y1 = 0, y2 = 0; const P = pre * SR | 0; for (let i = P; i < n; i++) { const t = (i - P) / SR, w = rand() * 2 - 1, k = Math.max(0.05, bright * Math.exp(-t * 1.9 / sec * 2)); y1 += k * (w - y1); y2 += 0.02 * (y1 - y2); x[i] = (y1 - y2) * 10 ** (-3 * t / sec) * Math.min(1, t / 0.03 + 0.15) / Math.sqrt(k); } for (let e = 0; e < 7; e++) x[(0.011 + e * 0.0085 + rand() * 0.006) * SR | 0] += (rand() < 0.5 ? -1 : 1) * 5 * 0.8 ** e; let q = 0; for (const v of x) q += v * v; q = 1 / Math.sqrt(q); for (let i = 0; i < n; i++) x[i] *= q; out.push(x); } return out;
}
function fft(re, im, inv) { const n = re.length; for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } } for (let L = 2; L <= n; L <<= 1) { const H = L >> 1, cs = new Float64Array(H), sn = new Float64Array(H); for (let k = 0; k < H; k++) { const a = (inv ? 1 : -1) * 2 * Math.PI * k / L; cs[k] = Math.cos(a); sn[k] = Math.sin(a); } for (let i = 0; i < n; i += L) for (let k = 0; k < H; k++) { const a = i + k, b = a + H, xr = re[b] * cs[k] - im[b] * sn[k], xi = re[b] * sn[k] + im[b] * cs[k]; re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi; } } }
export function convolve(x, h) { const B = 1 << 18, M = B - h.length, hr = new Float64Array(B), hi = new Float64Array(B), y = new Float32Array(x.length + h.length); hr.set(h); fft(hr, hi); for (let o = 0; o < x.length; o += M) { const r = new Float64Array(B), q = new Float64Array(B); r.set(x.subarray(o, Math.min(x.length, o + M))); fft(r, q); for (let i = 0; i < B; i++) { const a = r[i] * hr[i] - q[i] * hi[i]; q[i] = r[i] * hi[i] + q[i] * hr[i]; r[i] = a; } fft(r, q, true); for (let i = 0; i < B && o + i < y.length; i++) y[o + i] += r[i] / B; } return y; }
/** everything that rings past the end is laid over the beginning, so that the piece can go round without a seam */
export const wrap = (ch, sec) => { const n = Math.round(sec * SR); return ch.map(x => { const y = x.slice(0, n); for (let i = n; i < x.length; i++) y[(i - n) % n] += x[i]; return y; }); };
export const cutLow = (ch, f = 32) => { const k = Math.exp(-6.283 * f / SR); for (const x of ch) for (let s = 0; s < 2; s++) { let p = 0, y = 0; for (let i = 0; i < x.length; i++) { const v = x[i]; y = k * (y + v - p); p = v; x[i] = y; } } return ch; };
/** the same gain for all layers; loud peaks are rounded off */
export function level(stems, db) { let s = 0, n = stems[0][0].length; for (let i = 0; i < n; i += 3) for (let c = 0; c < 2; c++) { let v = 0; for (const x of stems) v += x[c][i]; s += v * v; } const g = 10 ** (db / 20) / Math.sqrt(s / (n / 3 * 2)); for (const x of stems) for (const c of x) for (let i = 0; i < n; i++) { const v = c[i] * g, a = Math.abs(v); c[i] = a < 0.6 ? v : Math.sign(v) * (0.6 + 0.38 * Math.tanh((a - 0.6) / 0.38)); } return g; }
