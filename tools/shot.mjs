// node tools/shot.mjs URL OUT.png [evalJs] [waitMs]  - headless Chrome screenshot, prints console errors and eval result
import { spawn } from 'node:child_process'; import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'; import os from 'node:os'; import path from 'node:path';
const [url, out, js, wait = '600'] = process.argv.slice(2);
const dir = mkdtempSync(path.join(os.tmpdir(), 'shot-'));
const ch = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', ['--headless=new', '--autoplay-policy=no-user-gesture-required', '--remote-debugging-port=0', `--user-data-dir=${dir}`, '--window-size=1280,800', '--use-angle=metal', '--enable-gpu', '--no-first-run', '--mute-audio', '--hide-scrollbars', '--disable-background-timer-throttling', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
const done = c => { ch.once('exit', () => { try { rmSync(dir, { recursive: true, force: true, maxRetries: 5 }); } catch {} process.exit(c); }); ch.kill(); setTimeout(() => process.exit(c), 3000); };
setTimeout(() => { console.log('TIMEOUT'); done(2); }, 90000);
const port = await new Promise(r => { let b = ''; ch.stderr.on('data', d => { b += d; const m = b.match(/127\.0\.0\.1:(\d+)/); if (m) r(m[1]); }); });
const t = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(x => x.type === 'page');
const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r);
let id = 0; const pend = new Map();
ws.onmessage = e => { const m = JSON.parse(e.data);
  if (m.id) { pend.get(m.id)?.(m.result || m.error); return; }
  if (m.method === 'Runtime.exceptionThrown') console.log('EXCEPTION', m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
  if (m.method === 'Runtime.consoleAPICalled' && ['error', 'warning', 'assert'].includes(m.params.type)) console.log(m.params.type.toUpperCase(), m.params.args.map(a => a.value ?? a.description).join(' ').slice(0, 800));
  if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') console.log('LOG', m.params.entry.text, m.params.entry.url || ''); };
const send = (method, params = {}) => new Promise(r => { pend.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
const ev = async x => { const r = await send('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true, replMode: true }); if (r.exceptionDetails) console.log('EVAL ERROR', r.exceptionDetails.exception?.description); return r.result?.value; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
await send('Runtime.enable'); await send('Log.enable'); await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url });
let ok = false; for (let i = 0; i < 150 && !(ok = await ev('window.__ready===true')); i++) await sleep(200);
if (!ok) console.log('window.__ready was never set');
await sleep(+wait);
// several shots in one run: separate the scripts with |||  -> OUT-0.png, OUT-1.png ...
const parts = js ? js.split('|||') : [null];
for (let i = 0; i < parts.length; i++) {
  if (parts[i]) { console.log('EVAL', JSON.stringify(await ev(parts[i]))); await sleep(250); }
  const f = parts.length > 1 ? out.replace(/\.png$/, `-${i}.png`) : out;
  const s = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(f, Buffer.from(s.data, 'base64')); console.log('wrote', f);
}
done(0);
