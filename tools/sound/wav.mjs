// Reading, writing and measuring sound files (WAV), for the tools in this folder. No packages needed.
import { readFileSync, writeFileSync } from 'node:fs';
export const SR = 44100;
/** -> {sr, ch: [Float32Array, ...]} */
export function readWav(path) {
  const b = readFileSync(path); let p = 12, f = null, data = null; if (b.toString('latin1', 0, 4) !== 'RIFF') throw new Error('not a WAV: ' + path);
  while (p + 8 <= b.length) { const id = b.toString('latin1', p, p + 4), n = b.readUInt32LE(p + 4); if (id === 'fmt ') f = { tag: b.readUInt16LE(p + 8), ch: b.readUInt16LE(p + 10), sr: b.readUInt32LE(p + 12), bits: b.readUInt16LE(p + 22), sub: n >= 26 ? b.readUInt16LE(p + 32) : 0 }; else if (id === 'data') data = b.subarray(p + 8, Math.min(b.length, p + 8 + n)); p += 8 + n + (n & 1); }
  const by = f.bits >> 3, n = data.length / (by * f.ch) | 0, ch = Array.from({ length: f.ch }, () => new Float32Array(n)), fl = f.tag === 3 || f.sub === 3;
  for (let i = 0, o = 0; i < n; i++) for (let c = 0; c < f.ch; c++, o += by) ch[c][i] = fl ? data.readFloatLE(o) : by === 1 ? (data[o] - 128) / 128 : data.readIntLE(o, by) / 2 ** (f.bits - 1);
  return { sr: f.sr, ch };
}
export function writeWav(path, ch, sr = SR) {
  const n = ch[0].length, C = ch.length, b = Buffer.alloc(44 + n * C * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + n * C * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(C, 22); b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * C * 2, 28); b.writeUInt16LE(C * 2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * C * 2, 40);
  for (let i = 0, o = 44; i < n; i++) for (let c = 0; c < C; c++, o += 2) b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, ch[c][i] + (Math.random() - Math.random()) / 65536)) * 32767), o); writeFileSync(path, b);
}
export const mono = ({ ch }) => ch.length === 1 ? ch[0] : ch[0].map((v, i) => (v + ch[1][i]) / 2);
export const peak = x => { let m = 0; for (const v of x) m = Math.max(m, Math.abs(v)); return m; };
export const rms = (x, a = 0, b = x.length) => { let s = 0; for (let i = a; i < b; i++) s += x[i] * x[i]; return Math.sqrt(s / Math.max(1, b - a)); };
/** where the sound starts, in samples */
export const onset = (x, k = 0.03) => { const t = peak(x) * k; let i = 0; while (i < x.length && Math.abs(x[i]) < t) i++; return i; };
/** seconds until it has fallen 30 dB below its loudest 50 ms */
export function length30(x, sr) { const w = sr / 20 | 0; let m = 0, last = 0; for (let i = 0; i + w < x.length; i += w) { const r = rms(x, i, i + w); if (r > m) m = r; if (r > m * 0.0316) last = i + w; } return last / sr; }
/** fundamental in Hz (YIN), measured a little after the onset */
export function pitch(x, sr, lo = 30, hi = 1500, at = 0.15) {
  const s = onset(x) + at * sr | 0, W = Math.min(4096, (x.length - s) / 2 | 0), T = Math.min(W, sr / lo | 0); if (W < 500) return 0; const d = new Float64Array(T + 1); let run = 0, best = 0;
  for (let t = 1; t <= T; t++) { let q = 0; for (let i = 0; i < W; i++) { const v = x[s + i] - x[s + i + t]; q += v * v; } run += q; d[t] = q * t / (run || 1); }
  for (let t = Math.max(2, sr / hi | 0); t < T; t++) if (d[t] < 0.15 && d[t] <= d[t + 1]) { best = t; break; } if (!best) { let m = 9; for (let t = sr / hi | 0; t < T; t++) if (d[t] < m) { m = d[t]; best = t; } }
  const a = d[best - 1], b = d[best], c = d[best + 1] ?? b, k = (a - c) / (2 * (a - 2 * b + c) || 1); return sr / (best + Math.max(-0.5, Math.min(0.5, k)));
}
const N = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
export const midi = f => 69 + 12 * Math.log2(f / 440), name = f => { const m = Math.round(midi(f)); return N[m % 12] + (m / 12 - 1 | 0) + (midi(f) - m >= 0 ? '+' : '') + Math.round((midi(f) - m) * 100); };
