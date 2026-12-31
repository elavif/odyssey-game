import * as THREE from 'three';
import { HERO, WEAPONS, GIANT_ACTIONS, KINDS } from '../core/config.js';
import { ICONS, FRIEZE } from './art.js';

export const CONTROLS = [
  ['W A S D', 'Walk and run'], ['Mouse', 'Look around'], ['Shift', 'Sprint'], ['Space', 'Roll out of the way'],
  ['Left mouse', 'Sword and spear: strike. Bow: hold to draw, let go to shoot'],
  ['Right mouse', 'Sword: low cut at the legs. Spear: hold to aim, let go to throw. Bow: aim'],
  ['1  2  3', 'Sword, spear, bow (or the mouse wheel)'],
  ['Q', 'Keep your eyes on one giant'], ['E', 'Take back your spear'], ['R', 'Drink wine to heal'],
  ['Tab', 'Sandbox: add giants, change the light'], ['P', 'Pause'], ['M', 'Sound on or off'], ['H', 'Show or hide this list'],
];
const WNAMES = ['sword', 'spear', 'bow'];
const NBARS = 10, NNUM = 24, NARR = 6;
const DOWN_TEXT = 'Down: strike the head';

const h = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const controlsHtml = () => `<dl class="controls">${CONTROLS.map(([k, t]) => `<div><dt>${k}</dt><dd>${t}</dd></div>`).join('')}</dl>`;
const store = { get(k, d) { try { const v = JSON.parse(localStorage.getItem('odyssey.' + k)); return v ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('odyssey.' + k, JSON.stringify(v)); } catch { /* private window */ } } };

// Write to the DOM only when the value differs from the last one written.
const text = (e, v) => { if (e._t !== v) { e._t = v; e.textContent = v; } };
const cls = (e, c, on) => { const k = '_c_' + c; on = !!on; if (e[k] !== on) { e[k] = on; e.classList.toggle(c, on); } };
const fill = (e, f) => { f = Math.round(Math.max(0, Math.min(1, f || 0)) * 500) / 500; if (e._f !== f) { e._f = f; e.style.transform = `scaleX(${f})`; } };
const move = (e, x, y, extra = '') => { const s = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0)${extra}`; if (e._m !== s) { e._m = s; e.style.transform = s; } };

export function createHud({ root, camera, events }) {
  let W = innerWidth, H = innerHeight;
  addEventListener('resize', () => { W = innerWidth; H = innerHeight; });

  const bar = (c, label) => `<div class="bar ${c}" ${label ? `aria-label="${label}"` : ''}><i class="ghost"></i><i class="fill"></i></div>`;
  const hud = h('div', 'hud hidden', `
    <div class="vignette"></div>
    <div class="world"></div>
    <div class="cross"><svg viewBox="-50 -50 100 100"><circle class="c-back" r="22"/><circle class="c-draw" r="22" pathLength="100" transform="rotate(-90)"/><circle class="c-dot" r="2.2"/></svg><b></b><b></b><b></b><b></b></div>
    <div class="glory plate"><div class="g-top"><span class="lvl"></span><span class="klabel">Kleos (glory) <span class="knum"></span></span></div>${bar('kleos', 'Kleos')}</div>
    <div class="topright"><span class="wave"></span><span class="hkey"><kbd>H</kbd> controls</span></div>
    <div class="helpbox plate">${controlsHtml()}</div>
    <div class="toasts" role="status"></div>
    <div class="vitals plate"><div class="row"><label>Health</label>${bar('hp')}<span class="num hpn"></span></div>
      <div class="row"><label>Stamina</label>${bar('st')}<span class="num"></span></div>
      <div class="row wine"><label>Wine</label><span class="jars"></span><span class="num"><kbd>R</kbd></span></div></div>
    <div class="weapons">${WNAMES.map((w, i) => `<div class="slot" data-w="${w}"><div class="pic">${ICONS[w]}<em>${i + 1}</em></div><span class="wname">${WEAPONS[w].label}</span></div>`).join('')}<div class="wnote"></div></div>
    <div class="boss"><div class="bname"></div>${bar('bhp')}${bar('poise')}<div class="blabel"></div></div>`);
  const screens = h('div', 'screens');
  root.append(hud, screens);
  const $ = s => hud.querySelector(s);
  const world = $('.world'), el = {
    cross: $('.cross'), draw: $('.c-draw'), ticks: [...hud.querySelectorAll('.cross b')], lvl: $('.lvl'), knum: $('.knum'), kfill: $('.kleos .fill'),
    wave: $('.wave'), help: $('.helpbox'), toasts: $('.toasts'), hp: $('.hp .fill'), hpg: $('.hp .ghost'), hpn: $('.hpn'), st: $('.st .fill'), stb: $('.st'), vit: $('.vitals'),
    jars: $('.jars'), note: $('.wnote'), slots: [...hud.querySelectorAll('.slot')], boss: $('.boss'), bname: $('.bname'), bhp: $('.bhp .fill'), bhpg: $('.bhp .ghost'),
    bpo: $('.boss .poise .fill'), blabel: $('.blabel'), vig: $('.vignette'),
  };

  // ---- pools
  const bars = Array.from({ length: NBARS }, () => { const e = h('div', 'ebar off', `${bar('ehp')}${bar('poise')}<span class="elabel"></span>`); world.append(e); return { e, f: e.querySelector('.ehp .fill'), g: e.querySelector('.ehp .ghost'), p: e.querySelector('.poise .fill'), l: e.querySelector('.elabel'), giant: null, seen: 0 }; });
  const nums = Array.from({ length: NNUM }, () => { const e = h('div', 'dnum off'); world.append(e); return { e, t: 9, life: 1, p: new THREE.Vector3(), dx: 0 }; });
  const arrows = Array.from({ length: NARR }, () => { const e = h('div', 'warn off', `<svg viewBox="-20 -20 40 40"><path d="M0-17 14 11 0 4-14 11Z"/></svg>`); world.append(e); return { e, giant: null, action: null, t: 0, max: 0 }; });
  const lockEl = h('div', 'lock off', `<svg viewBox="-30 -30 60 60"><path d="M0-26 8-14 0-9-8-14ZM0 26 8 14 0 9-8 14ZM-26 0-14-8-9 0-14 8ZM26 0 14-8 9 0 14 8Z"/></svg>`);
  const hint = h('div', 'hint plate off', '<kbd>E</kbd> take back your spear');
  world.append(lockEl, hint);

  // ---- state per giant, kept outside the giant object
  const info = new WeakMap();
  const of = g => { let i = info.get(g); if (!i) info.set(g, i = { hurt: 99, aggro: false, head: null, torso: null }); return i; };
  const sphere = (g, part) => { const i = of(g), k = part === 'head' ? 'head' : 'torso'; if (!i[k]) i[k] = g.hitSpheres?.find(s => s.part === part) || null; return i[k]; };
  const v = new THREE.Vector3(), cam = new THREE.Vector3(), scr = { x: 0, y: 0, vis: false };
  function project(x, y, z) { // -> screen pixels; cam holds the point in camera space
    cam.set(x, y, z).applyMatrix4(camera.matrixWorldInverse); const cz = cam.z;
    v.copy(cam).applyMatrix4(camera.projectionMatrix);
    scr.x = (v.x + 1) * W / 2; scr.y = (1 - v.y) * H / 2;
    scr.vis = cz < -0.1 && Math.abs(v.x) < 1.02 && Math.abs(v.y) < 1.05; return scr;
  }

  let poiseShown = 0, poiseSeen = false, spearAway = 0, lastHero = null, lastGame = null, hurtT = 0, lastHp = null, tired = 0, numI = 0, jarN = -1, jarMax = -1, helpOpen = false, playing = false;

  events.on('giant:aggro', ({ giant }) => { of(giant).aggro = true; });
  events.on('giant:attack', ({ giant, action }) => {
    const a = GIANT_ACTIONS[action]; if (!a || action === 'roar') return;
    const s = arrows.find(q => q.giant === giant) || arrows.find(q => !q.giant); if (!s) return;
    s.giant = giant; s.action = action; s.t = 0; s.max = a.time * a.impact / (KINDS[giant.kind]?.speedMul || 1);
  });
  events.on('giant:hit', ({ giant, point, dealt, crit }) => {
    of(giant).hurt = 0; if (!point || !(dealt > 0)) return;
    const n = nums[numI++ % NNUM]; n.t = 0; n.life = crit ? 1.25 : 0.9; n.p.copy(point); n.dx = (numI % 2 ? 1 : -1) * (34 + numI % 3 * 14) * H / 800;
    text(n.e, String(Math.round(dealt))); cls(n.e, 'crit', crit); cls(n.e, 'off', false);
  });
  events.on('hero:hit', () => { hurtT = 0.5; });
  events.on('hero:noStamina', () => { tired = 0.5; });
  events.on('hero:shoot', ({ weapon }) => { if (weapon === 'spear') spearAway = 0; });
  events.on('spear:stuck', () => { spearAway = 0; });
  events.on('ui:toast', ({ text: t }) => toast(t));
  events.on('game:level', ({ level }) => toast(`Level ${level}`, true));
  events.on('game:wave', ({ wave }) => toast(`Wave ${wave}`, true));
  events.on('ui:muted', ({ muted }) => { if (settings.muted !== muted && playing) toast(muted ? 'Sound off' : 'Sound on'); settings.muted = muted; syncMute(); });
  addEventListener('keydown', e => { if (e.code === 'KeyH' && !e.repeat && playing) { helpOpen = !helpOpen; cls(el.help, 'open', helpOpen); } });

  const toasts = []; // {e, t}
  function toast(t, big = false) {
    if (!t) return; t = String(t);
    const old = toasts.find(x => x.text === t); if (old) { old.t = 0; return; }
    if (toasts.length >= 3) toasts.shift().e.remove();
    const e = h('div', 'toast plate' + (big ? ' big' : '')); e.textContent = t; el.toasts.append(e); toasts.push({ e, t: 0, text: t });
  }

  function updateGiants(dt, hero, giants, game) {
    let king = null, used = 0, showLabel = null;
    for (const b of bars) b.seen = 0;
    for (const g of giants) {
      const i = of(g); i.hurt += dt;
      if (g.removed) continue;
      const d = Math.hypot(g.position.x - hero.position.x, g.position.z - hero.position.z), locked = hero.lockTarget === g;
      if (g.kind === 'king') { if (g.alive && (i.aggro || i.hurt < 90 || locked || d < 34)) king = g; continue; }
      if (!((g.alive || i.hurt < 0.8) && (i.hurt < 6 || (i.aggro && d < 22) || locked))) continue;
      const s = sphere(g, 'head'), y = s && s.center.y > g.position.y ? s.center.y + s.r + 0.5 : g.position.y + g.height + 0.5;
      const p = s ? project(s.center.x, y, s.center.z) : project(g.position.x, y, g.position.z);
      if (!p.vis && !(cam.z < -0.1 && Math.abs(v.x) < 1)) continue;
      let b = bars.find(q => q.giant === g); if (!b) b = bars.find(q => !q.giant || !giants.includes(q.giant) || q.e._c_off !== false); if (!b || used >= NBARS) continue;
      if (b.giant !== g) { b.giant = g; b.g.style.transition = 'none'; } else if (b.g.style.transition) b.g.style.transition = '';
      b.seen = 1; used++;
      const sy = Math.max(H * 0.1, Math.min(H * 0.86, p.y)); // close up the head is off the top of the screen
      move(b.e, p.x, sy); fill(b.f, g.hp / g.maxHp); fill(b.g, g.hp / g.maxHp); fill(b.p, g.poise / g.maxPoise);
      cls(b.e, 'off', false); cls(b.e, 'locked', locked); cls(b.e, 'down', g.downed && g.alive);
      if (g.downed && g.alive) text(b.l, DOWN_TEXT);
      else if (poiseShown < 9 && !showLabel && (locked || i.hurt < 6)) { showLabel = b; poiseSeen = true; text(b.l, 'Balance: break it and the giant falls'); }
      else text(b.l, '');
    }
    for (const b of bars) if (!b.seen) { cls(b.e, 'off', true); if (b.giant?.removed) b.giant = null; }
    cls(el.boss, 'on', king);
    if (king) {
      text(el.bname, king.name || KINDS.king.name); fill(el.bhp, king.hp / king.maxHp); fill(el.bhpg, king.hp / king.maxHp); fill(el.bpo, king.poise / king.maxPoise);
      cls(el.boss, 'down', king.downed);
      const lab = !showLabel && poiseShown < 9 && of(king).hurt < 6; if (lab) poiseSeen = true;
      text(el.blabel, king.downed ? DOWN_TEXT : lab ? 'Balance: break it and the king falls' : '');
      if (lab) showLabel = king;
    }
    if (showLabel) poiseShown += dt;

    // giants winding up a blow outside the view
    for (const a of arrows) {
      if (!a.giant) continue; a.t += dt; const g = a.giant;
      if (a.t > a.max || !g.alive || g.downed || g.removed || (typeof g.action === 'string' && g.action !== a.action)) { a.giant = null; cls(a.e, 'off', true); continue; }
      const s = sphere(g, 'torso'); const p = project(g.position.x, s ? s.center.y : g.position.y + g.height * 0.6, g.position.z);
      const d = Math.hypot(g.position.x - hero.position.x, g.position.z - hero.position.z);
      if (p.vis || (a.action !== 'throw' && d > 24)) { cls(a.e, 'off', true); continue; }
      const ang = Math.atan2(cam.x, -cam.z); // 0 = ahead, clockwise
      move(a.e, W / 2 + Math.sin(ang) * Math.min(W * 0.40, H * 0.62), H / 2 - Math.cos(ang) * H * 0.33, ` rotate(${ang.toFixed(2)}rad) scale(${(0.8 + 0.5 * a.t / a.max).toFixed(2)})`);
      cls(a.e, 'off', false); cls(a.e, 'soon', a.t > a.max * 0.6);
    }
    const L = hero.lockTarget;
    if (L && L.alive) {
      const s = sphere(L, L.downed ? 'head' : 'torso'), p = s ? project(s.center.x, s.center.y, s.center.z) : project(L.position.x, L.position.y + L.height * 0.6, L.position.z);
      if (p.vis) move(lockEl, p.x, p.y); cls(lockEl, 'off', !p.vis);
    } else cls(lockEl, 'off', true);
  }

  function update(dt, { hero, giants = [], game = {} }) {
    lastHero = hero; lastGame = game;
    const show = !game.mode || game.mode === 'play' || game.mode === 'pause'; playing = game.mode === 'play' || (!game.mode && !screens.firstChild);
    cls(hud, 'hidden', !show || screens.dataset.kind === 'title');
    for (let i = toasts.length - 1; i >= 0; i--) { const t = toasts[i]; t.t += dt; if (t.t > 3.4) { t.e.remove(); toasts.splice(i, 1); } else cls(t.e, 'leave', t.t > 3); }
    if (panelOpen) syncPanel();
    if (!show || !hero) return;
    camera.updateMatrixWorld(); // the shake and follow of this frame, so that labels do not lag

    const hf = hero.hp / hero.maxHp; fill(el.hp, hf); fill(el.hpg, hf); text(el.hpn, String(Math.max(0, Math.ceil(hero.hp))));
    cls(el.vit, 'low', hf < 0.3); if (lastHp !== null && hero.hp < lastHp - 0.5) hurtT = 0.5; lastHp = hero.hp;
    hurtT -= dt; tired -= dt; cls(el.vig, 'hurt', hurtT > 0); cls(el.vig, 'low', hf < 0.3); cls(el.stb, 'tired', tired > 0);
    fill(el.st, hero.stamina / hero.maxStamina);
    const maxJ = Math.max(HERO.wine, hero.wine | 0);
    if (jarMax !== maxJ) { jarMax = maxJ; jarN = -1; el.jars.innerHTML = Array(maxJ).fill(ICONS.jar).join(''); }
    if (jarN !== hero.wine) { jarN = hero.wine; [...el.jars.children].forEach((c, i) => c.classList.toggle('empty', i >= jarN)); }

    text(el.lvl, `Level ${game.level ?? 1}`); text(el.knum, `${Math.floor(game.kleos ?? 0)} / ${game.kleosNext ?? 100}`); fill(el.kfill, (game.kleos ?? 0) / (game.kleosNext || 100));
    text(el.wave, game.wave > 0 ? `Wave ${game.wave}` : '');

    // weapons
    const away = hero.spearInHand === false; spearAway = away ? spearAway + dt : 0;
    for (const s of el.slots) { const w = s.dataset.w; cls(s, 'on', hero.weapon === w); cls(s, 'away', w === 'spear' && away); cls(s, 'out', w === 'bow' && hero.arrows <= 0 && !hero.infiniteArrows); }
    const sp = game.spear;
    if (hero.weapon === 'bow') text(el.note, hero.infiniteArrows ? 'Arrows: endless' : hero.arrows > 0 ? `Arrows: ${hero.arrows} of ${hero.maxArrows}` : 'No arrows left');
    else if (away) { const left = Math.max(1, Math.ceil(sp?.timeLeft ?? WEAPONS.spear.returnTime - spearAway)); text(el.note, sp?.state !== 'stuck' ? 'Spear thrown' : `Spear thrown: fetch it (E), or it returns in ${left} s`); }
    else text(el.note, '');
    cls(el.note, 'show', !!el.note._t);

    // crosshair
    const aim = !!hero.aiming || hero.weapon === 'bow'; cls(el.cross, 'on', aim && hero.alive !== false);
    if (aim) {
      const dr = Math.max(0, Math.min(1, hero.draw || 0)), q = Math.round(dr * 50) / 50;
      if (el.cross._d !== q) { el.cross._d = q; el.cross.style.setProperty('--gap', (1.45 - 0.85 * q).toFixed(3) + 'rem'); el.draw.style.strokeDashoffset = 100 - q * 100; }
      cls(el.cross, 'full', dr > 0.98); cls(el.cross, 'drawing', dr > 0.02);
    }

    if (away && sp && sp.state === 'stuck' && Math.hypot(sp.position.x - hero.position.x, sp.position.z - hero.position.z) < 2.6) {
      const p = project(sp.position.x, sp.position.y + 1.9, sp.position.z), on = cam.z < -0.1;
      if (on) move(hint, Math.max(W * .15, Math.min(W * .85, p.x)), Math.max(H * .15, Math.min(H * .75, p.y))); cls(hint, 'off', !on);
    } else cls(hint, 'off', true);

    updateGiants(dt, hero, giants, game);

    for (const n of nums) {
      if (n.t >= n.life) continue; n.t += dt; const f = n.t / n.life;
      if (f >= 1) { cls(n.e, 'off', true); continue; }
      const p = project(n.p.x, n.p.y, n.p.z); if (!p.vis) { cls(n.e, 'off', true); continue; }
      const rise = 1 - (1 - f) * (1 - f), pop = f < 0.12 ? 0.7 + f * 4.2 : 1.2 - Math.min(0.2, (f - 0.12) * 1.2);
      cls(n.e, 'off', false); move(n.e, p.x + n.dx * (0.4 + rise), p.y - rise * H * 0.07, ` scale(${pop.toFixed(2)})`);
      const o = f < 0.6 ? 1 : Math.round((1 - (f - 0.6) / 0.4) * 20) / 20; if (n.e._o !== o) { n.e._o = o; n.e.style.opacity = o; }
    }
  }

  // ---- screens
  const settings = { sens: store.get('sens', 1), vol: store.get('vol', 0.8), muted: store.get('muted', false) };
  let muteBtn = null; const muteText = () => `Sound: ${settings.muted ? 'off' : 'on'}`;
  function syncMute() { store.set('muted', settings.muted); if (muteBtn) muteBtn.textContent = muteText(); }
  function sendSettings() { events.emit('ui:sensitivity', { value: settings.sens }); events.emit('ui:volume', { value: settings.vol }); events.emit('ui:mute', { muted: settings.muted }); }
  function closeScreen() { screens.replaceChildren(); delete screens.dataset.kind; muteBtn = null; }
  function open(kind, html, go, wait = 0) {
    closeScreen(); screens.dataset.kind = kind;
    const s = h('section', 'screen ' + kind, html), b = s.querySelector('.go'), t0 = performance.now();
    b.onclick = () => { if (performance.now() - t0 < wait) return; closeScreen(); go?.(); }; // wait: a click meant for the fight does not press the button
    screens.append(s); b.focus({ preventScroll: true }); return s;
  }
  function showTitle(cb) {
    cls(hud, 'hidden', true);
    open('title', `<div class="band">${FRIEZE}</div><div class="cols"><div class="intro"><h1>Odyssey</h1><h2>Telepylos</h2>
      <p>This is Telepylos, the harbour of the Laestrygonians, a people of giants. Odysseus brought his ships here to rest, and now the giants are throwing rocks down on them.</p>
      <p>You are Odysseus. You stand on the shore with your sword, your spear and your bow. Hold the giants back from your men.</p>
      <button class="go">Begin</button></div><div class="howto"><h3>Controls</h3>${controlsHtml()}</div></div>`, () => { sendSettings(); cb?.(); });
  }
  function showDeath(cb) {
    const g = lastGame || {}, k = g.kills | 0;
    open('death', `<div class="card plate"><div class="meander"></div><h1>You have fallen</h1><p>${k ? `You brought down ${k} giant${k === 1 ? '' : 's'}. ` : ''}The ships are still in the harbour, and your men need you.</p><button class="go">Try again</button><div class="meander"></div></div>`, cb, 700);
  }
  function showPause(on, cb) {
    if (!on) { if (screens.dataset.kind === 'pause') closeScreen(); return; }
    const s = open('pause', `<div class="card plate wide"><div class="meander"></div><h1>Paused</h1><div class="cols"><div class="opts"><button class="go">Resume</button>
      <label>Mouse sensitivity <output class="o-s"></output><input class="i-s" type="range" min="0.3" max="3" step="0.05"></label>
      <label>Volume <output class="o-v"></output><input class="i-v" type="range" min="0" max="1" step="0.01"></label>
      <button class="mute"></button></div>${controlsHtml()}</div><div class="meander"></div></div>`, cb);
    const q = c => s.querySelector(c), a = q('.i-s'), b = q('.i-v'); muteBtn = q('.mute');
    const paint = () => { q('.o-s').textContent = settings.sens.toFixed(2) + 'x'; q('.o-v').textContent = Math.round(settings.vol * 100) + '%'; };
    a.value = settings.sens; b.value = settings.vol; muteBtn.textContent = muteText(); paint();
    a.oninput = () => { settings.sens = +a.value; store.set('sens', settings.sens); paint(); events.emit('ui:sensitivity', { value: settings.sens }); };
    b.oninput = () => { settings.vol = +b.value; store.set('vol', settings.vol); paint(); events.emit('ui:volume', { value: settings.vol }); };
    muteBtn.onclick = () => { settings.muted = !settings.muted; syncMute(); events.emit('ui:mute', { muted: settings.muted }); };
  }

  // ---- sandbox panel
  let panelOpen = false, panel = null, time = 'dusk'; const toggles = [];
  function buildPanel() {
    panel = h('aside', 'sandbox plate'); panel.innerHTML = '<div class="meander"></div><h3>Sandbox</h3>';
    const call = (name, ...a) => { try { lastGame?.sandbox?.[name]?.(...a); } catch (e) { console.error(e); } syncPanel(); };
    const btn = (parent, label, fn, note) => { const b = h('button', '', `<span>${esc(label)}</span>${note ? `<small>${esc(note)}</small>` : ''}`); b.onclick = e => { fn(); if (e.detail) b.blur(); }; parent.append(b); return b; };
    const group = c => { const g = h('div', 'grp ' + (c || '')); panel.append(g); return g; };
    let g = group();
    btn(g, 'Add a brute', () => call('spawn', 'brute'), 'Seven metres tall, with a tree trunk for a club. Fights up close.');
    btn(g, 'Add a rock-thrower', () => call('spawn', 'hurler'), 'Leaner, with a satchel of rocks. Throws boulders from far away.');
    btn(g, 'Add King Antiphates', () => call('spawn', 'king'), 'King of the Laestrygonians. Ten metres tall, and much harder to bring down.');
    g = group('two'); btn(g, 'Start waves', () => call('startWave')); btn(g, 'Remove all giants', () => call('clearGiants')); btn(g, 'Heal', () => call('heal'));
    g = group('two');
    const tog = (label, fn, get) => { const b = btn(g, label, () => call(fn)); toggles.push({ b, s: b.firstChild, label, get }); };
    tog('No damage', 'toggleGod', () => lastHero?.god); tog('Endless arrows', 'toggleArrows', () => lastHero?.infiniteArrows);
    tog('Freeze giants', 'toggleAI', () => lastGame?.sandbox?.aiFrozen);
    tog('Slow motion', 'toggleSlowmo', () => { const s = lastGame?.slowmo; return typeof s === 'number' ? s > 0 && s < 1 : !!s; });
    g = group('three');
    for (const n of ['Dusk', 'Noon', 'Night']) { const b = btn(g, n, () => { time = n.toLowerCase(); call('setTime', time); }); toggles.push({ b, get: () => time === n.toLowerCase() }); }
    g = group(); btn(g, 'Close (Tab)', () => { // the same path as the key, so that main.js gives the mouse and keyboard back to the hero
      for (const t of ['keydown', 'keyup']) dispatchEvent(new KeyboardEvent(t, { code: 'Tab', cancelable: true })); });
    root.append(panel);
  }
  function syncPanel() { for (const t of toggles) { const on = !!t.get(); cls(t.b, 'on', on); if (t.label) text(t.s, `${t.label}: ${on ? 'on' : 'off'}`); } }
  function toggleSandbox(game) {
    if (game) lastGame = game; if (!panel) buildPanel();
    panelOpen = !panelOpen; cls(panel, 'open', panelOpen); if (panelOpen) syncPanel(); else panel.contains(document.activeElement) && document.activeElement.blur();
    events.emit('ui:sandbox', { open: panelOpen }); return panelOpen;
  }

  return { update, toast, showTitle, showDeath, showPause, toggleSandbox, get sandboxOpen() { return panelOpen; } };
}
