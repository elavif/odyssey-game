// Cuts long recordings of weapons into single blows. node tools/sound/cut.mjs FOLDER OUT
import { readdirSync } from 'node:fs'; import { readWav, writeWav, mono, rms, peak } from './wav.mjs';
const [dir, out] = process.argv.slice(2), files = readdirSync(dir, { recursive: true }).filter(f => /\.wav$/i.test(f)).sort();
const KINDS = { metal: /(Dagger Norse|Seax Norse|Sabre Norse Sword Blade|Spear Norse Sword Blade|Seax Dagger|Dagger Spear Blade on Blade|Seax Spear Blade on Blade|Spear Spear Blade on Blade)/, haft: /(Spear Spear (Haft|Blade on Haft)|Spear Norse Sword Haft|Seax Spear Blade on Haft|Dagger Spear Blade on Haft|Axe Spear Haft)/ };
for (const [kind, re] of Object.entries(KINDS)) {
  const all = []; for (const f of files.filter(f => re.test(f))) {
    const w = readWav(dir + '/' + f), x = mono(w), W = w.sr / 200 | 0, e = []; for (let i = 0; i + W < x.length; i += W) e.push(rms(x, i, i + W)); const top = Math.max(...e), hits = []; let last = -99;
    for (let i = 4; i < e.length; i++) { const before = Math.max(e[i - 4], e[i - 3], e[i - 2]); if (e[i] > top * 0.12 && e[i] > before * 3.2 && i - last > 24) { hits.push(i); last = i; } }
    hits.forEach((h, n) => { const gap = ((hits[n + 1] ?? e.length) - h) * 5; if (gap < 260) return; const a = Math.max(0, h * W - w.sr * 0.004 | 0), b = Math.min(x.length, a + Math.min(gap - 15, 1100) / 1000 * w.sr | 0), q = x.subarray(a, b), pk = peak(q); if (pk > 0.985) return; all.push({ f, pk: pk / peak(x), ch: w.ch.map(c => c.slice(a, b)), sr: w.sr }); });
    console.log(kind, f, hits.length);
  }
  all.sort((a, b) => b.pk - a.pk); const by = {}, keep = all.filter(h => (by[h.f] = (by[h.f] || 0) + 1) <= 5).slice(0, 32); keep.sort((a, b) => a.f < b.f ? -1 : 1).forEach((h, i) => { for (const c of h.ch) for (let j = 0, n = h.sr * 0.03 | 0; j < n; j++) c[c.length - 1 - j] *= j / n; writeWav(`${out}/${kind}-${String(i).padStart(2, '0')}.wav`, h.ch, h.sr); }); console.log(kind, 'kept', keep.length);
}
