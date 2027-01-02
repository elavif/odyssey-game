import * as THREE from 'three';
import { HERO, WEAPONS, GIANT_ACTIONS, HUMAN_ACTIONS, KINDS } from '../core/config.js';
import { ICONS, FRIEZE, TROY, HARBOUR } from './art.js';
import { BLOCKS } from '../troy/layout.js';

export const CONTROLS = [
  ['W A S D', 'Walk and run'], ['Mouse', 'Look around'], ['Shift', 'Sprint'], ['Space', 'Roll out of the way'],
  ['Left mouse', 'Sword and spear: strike. Bow: hold to draw, let go to shoot'],
  ['Right mouse', 'Sword: low cut at the legs. Spear: hold to aim, let go to throw. Bow: aim'],
  ['1  2  3', 'Sword, spear, bow (or the mouse wheel)'],
  ['Q', 'Keep your eyes on one giant'], ['E', 'Take back your spear'], ['R', 'Drink wine to heal'],
  ['Tab', 'Sandbox: add giants, change the light'], ['P', 'Pause'], ['M', 'Sound on or off'], ['H', 'Show or hide this list'],
];
const TROY_KEYS = { Q: 'Keep your eyes on one enemy', E: 'Take a guard down from behind, take back your spear, or do what the screen says', Tab: 'Sandbox: add soldiers, go to another part of the story' };
const TITLE_KEYS = { Q: 'Keep your eyes on one enemy', E: 'Take back your spear, or do what the screen says', Tab: 'Sandbox: add enemies and try things out' };
const SNEAK = ['C', 'Sneak: slow, quiet and harder to see'], TRICKS = [['G', 'Hold to aim a stone, let go to throw it: a guard will go and look'], ['T', 'Leave a jar of wine for a guard']];
/** The list of controls, worded for one level ('troy', 'title', anything else: Telepylos). */
export const controlsFor = level => { const w = level === 'troy' ? TROY_KEYS : level === 'title' ? TITLE_KEYS : null; if (!w) return CONTROLS; const l = CONTROLS.map(([k, t]) => [k, w[k] || t]); l.splice(4, 0, level === 'title' ? [SNEAK[0], 'Sneak, in Troy: slow, quiet and harder to see'] : SNEAK, ...(level === 'troy' ? TRICKS : [])); return l; };
const CARDS = { // used where the level list gives no words of its own
  troy: { art: TROY, name: 'Troy', place: 'The wooden horse', text: 'The Greeks have besieged the city of Troy for ten years, and tonight Odysseus and his men are hidden inside a great wooden horse that the Trojans have pulled through their gate. Climb out, open the gate for the Greek army, and fight through the streets beside your friends.' },
  telepylos: { art: HARBOUR, name: 'Telepylos', place: 'The harbour of the giants', text: 'On the way home from Troy, Odysseus brings his ships to rest in the harbour of the Laestrygonians, a people of giants, who throw rocks down on them. Stand on the shore with your sword, your spear and your bow, and hold the giants back from your men.' },
};
const LEAVE = '<button class="leave">Leave to the title screen</button>';
const NGREEK = 30, HUMAN_BARS = 8, NEYES = 12;
const WNAMES = ['sword', 'spear', 'bow'];
const NBARS = 10, NNUM = 24, NARR = 6;
const DOWN_TEXT = 'Down: strike the head';

const h = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const controlsHtml = level => `<dl class="controls">${controlsFor(level).map(([k, t]) => `<div><dt>${k}</dt><dd>${t}</dd></div>`).join('')}</dl>`;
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
  // the story layer: objective, marker, prompt, spoken lines. It stays visible while the rest of the HUD is hidden in the intro.
  const story = h('div', 'story hidden', `<div class="lbar top"></div><div class="lbar bottom"></div>
    <div class="objective plate off" role="status"><div class="o-title"></div><div class="o-detail"></div>${bar('oprog')}</div>
    <div class="marker off"><svg viewBox="-20 -20 40 40"><path class="m-far" d="M0-17 14 11 0 4-14 11Z"/><path class="m-here" d="M0 16 11-2 0-12-11-2Z"/></svg><span></span></div>
    <div class="eye off"><svg viewBox="-50 -30 100 60"><path class="e-white" d="M-46 0C-26-27 26-27 46 0 26 27-26 27-46 0Z"/><circle class="e-iris" r="17"/><circle class="e-pupil" r="7.5"/><path class="e-lid" d="M-46 0C-26-27 26-27 46 0"/></svg><div class="e-see"></div><div class="e-how"></div></div>
    <div class="prompt off"><span class="ring"><b></b></span><span class="p-text"></span></div>
    <div class="subtitle off"><span class="s-who"></span><span class="s-text"></span></div>`);
  const veil = h('div', 'veil'), screens = h('div', 'screens');
  root.append(hud, story, veil, screens);
  const S = q => story.querySelector(q), st = { obj: S('.objective'), ot: S('.o-title'), od: S('.o-detail'), ob: S('.oprog'), of: S('.oprog .fill'), mark: S('.marker'), mt: S('.marker span'),
    pr: S('.prompt'), ring: S('.ring'), key: S('.ring b'), pt: S('.p-text'), sub: S('.subtitle'), who: S('.s-who'), line: S('.s-text'), eye: S('.eye'), esvg: S('.eye svg'), see: S('.e-see'), how: S('.e-how') };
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
  const marks = Array.from({ length: NGREEK }, () => { const e = h('div', 'greek off', '<svg viewBox="-10 -10 20 20"><path d="M-8-6H8L0 8Z"/></svg><span></span>'); world.prepend(e); return { e, l: e.lastChild, soldier: null, seen: 0 }; });
  const notices = Array.from({ length: NEYES }, () => { const e = h('div', 'notice off', '<svg viewBox="-20 -20 40 40"><path d="M0-18 9-8H-9Z"/></svg><b></b>'); world.append(e); return { e, b: e.lastChild, soldier: null, seen: 0 }; });
  const lockEl = h('div', 'lock off', `<svg viewBox="-30 -30 60 60"><path d="M0-26 8-14 0-9-8-14ZM0 26 8 14 0 9-8 14ZM-26 0-14-8-9 0-14 8ZM26 0 14-8 9 0 14 8Z"/></svg>`);
  const hint = h('div', 'hint plate off', '<kbd>E</kbd> take back your spear');
  world.append(lockEl, hint);

  // ---- state per giant, kept outside the giant object
  const info = new WeakMap();
  const of = g => { let i = info.get(g); if (!i) info.set(g, i = { hurt: 99, aggro: false, head: null, torso: null, d: 0, wallT: 0, wall: false, named: 0 }); return i; };
  const sphere = (g, part) => { const i = of(g), k = part === 'head' ? 'head' : 'torso'; if (!i[k]) i[k] = g.hitSpheres?.find(s => s.part === part) || null; return i[k]; };
  const v = new THREE.Vector3(), cam = new THREE.Vector3(), scr = { x: 0, y: 0, vis: false };
  function project(x, y, z) { // -> screen pixels; cam holds the point in camera space
    cam.set(x, y, z).applyMatrix4(camera.matrixWorldInverse); const cz = cam.z;
    v.copy(cam).applyMatrix4(camera.projectionMatrix);
    scr.x = (v.x + 1) * W / 2; scr.y = (1 - v.y) * H / 2;
    scr.vis = cz < -0.1 && Math.abs(v.x) < 1.02 && Math.abs(v.y) < 1.05; return scr;
  }

  // Is a house or the city wall between the camera and this person? Looked at five times a second each.
  function behindWall(g, i, dt) {
    if ((i.wallT -= dt) > 0) return i.wall; i.wallT = 0.2;
    const m = camera.matrixWorld.elements, ax = m[12], az = m[14], dx = g.position.x - ax, dz = g.position.z - az, y = g.position.y + 1.6; i.wall = false;
    for (const b of BLOCKS) {
      if (b.top < y) continue; let t0 = 0, t1 = 1;
      if (Math.abs(dx) < 1e-6) { if (Math.abs(ax - b.x) > b.hx) continue; } else { const p = (b.x - b.hx - ax) / dx, q = (b.x + b.hx - ax) / dx; t0 = Math.max(t0, Math.min(p, q)); t1 = Math.min(t1, Math.max(p, q)); }
      if (Math.abs(dz) < 1e-6) { if (Math.abs(az - b.z) > b.hz) continue; } else { const p = (b.z - b.hz - az) / dz, q = (b.z + b.hz - az) / dz; t0 = Math.max(t0, Math.min(p, q)); t1 = Math.min(t1, Math.max(p, q)); }
      if (t1 - t0 > 0.002) { i.wall = true; break; }
    }
    return i.wall;
  }

  let levelId = 'telepylos', mode = 'play', markerOn = false, subT = 0, promptKey = null; const markerAt = new THREE.Vector3();
  let poiseShown = 0, poiseSeen = false, spearAway = 0, lastHero = null, lastGame = null, hurtT = 0, lastHp = null, tired = 0, numI = 0, jarN = -1, jarMax = -1, helpOpen = false, playing = false;

  events.on('giant:aggro', ({ giant }) => { of(giant).aggro = true; });
  events.on('giant:attack', ({ giant, action }) => {
    const a = (giant.human ? HUMAN_ACTIONS : GIANT_ACTIONS)[action]; if (!a || !a.damage) return;
    const s = arrows.find(q => q.giant === giant) || arrows.find(q => !q.giant); if (!s) return;
    s.giant = giant; s.action = action; s.t = 0; s.max = a.time * a.impact / (KINDS[giant.kind]?.speedMul || 1);
  });
  events.on('giant:hit', ({ giant, point, dealt, crit }) => {
    of(giant).hurt = 0; if (!point || !(dealt > 0)) return;
    const n = nums[numI++ % NNUM]; n.t = 0; n.life = crit ? 1.25 : 0.9; n.p.copy(point); n.dx = (numI % 2 ? 1 : -1) * (34 + numI % 3 * 14) * H / 800 * (giant.human ? 0.6 : 1); cls(n.e, 'small', giant.human);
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

  events.on('troy:alarm', () => { if (levelId === 'troy' || lastGame?.levelId === 'troy') toast('The city is awake', true); });

  const toasts = []; // {e, t}
  function toast(t, big = false) {
    if (!t) return; t = String(t);
    const old = toasts.find(x => x.text === t); if (old) { old.t = 0; return; }
    if (toasts.length >= 3) toasts.shift().e.remove();
    const e = h('div', 'toast plate' + (big ? ' big' : '')); e.textContent = t; el.toasts.append(e); toasts.push({ e, t: 0, text: t });
  }

  const crowd = [], nearer = (a, b) => of(a).d - of(b).d;
  /** People: small bars, only for those who are hurt, locked or close; the nearest first. Returns the boss, if one is fighting. */
  function pickPeople(dt, hero, giants) {
    let boss = null; crowd.length = 0;
    for (const g of giants) {
      if (!g.human) continue; const i = of(g); i.hurt += dt; if (g.removed) continue;
      const locked = hero.lockTarget === g, d = i.d = Math.hypot(g.position.x - hero.position.x, g.position.z - hero.position.z), asleep = g.action === 'sleep' || g.state === 'sleep' || g.state === 'asleep';
      if (g.boss) { if (g.alive && (i.aggro || i.hurt < 90 || locked || (d < 30 && !asleep))) boss = g; continue; }
      if (!((g.alive || i.hurt < 0.8) && (locked || i.hurt < 5 || (!asleep && (d < 6 || (g.hp < g.maxHp && d < 14)))))) continue;
      if (!locked && behindWall(g, i, dt)) continue;
      if (locked) i.d = -1; crowd.push(g);
    }
    crowd.sort(nearer); if (crowd.length > HUMAN_BARS) crowd.length = HUMAN_BARS; return boss;
  }
  function updateGiants(dt, hero, giants, game) {
    let king = pickPeople(dt, hero, giants), used = 0, showLabel = null;
    for (const b of bars) b.seen = 0;
    if (hiding(game)) { crowd.length = 0; king = null; }
    for (const g of crowd) placeBar(g, of(g), hero.lockTarget === g);
    for (const g of giants) {
      if (g.human) continue;
      const i = of(g); i.hurt += dt;
      if (g.removed) continue;
      const d = Math.hypot(g.position.x - hero.position.x, g.position.z - hero.position.z), locked = hero.lockTarget === g;
      if (g.kind === 'king') { if (g.alive && (i.aggro || i.hurt < 90 || locked || d < 34)) king = g; continue; }
      if (!((g.alive || i.hurt < 0.8) && (i.hurt < 6 || (i.aggro && d < 22) || locked))) continue;
      placeBar(g, i, locked);
    }
    function placeBar(g, i, locked) {
      const human = !!g.human, s = human ? null : sphere(g, 'head'), y = s && s.center.y > g.position.y ? s.center.y + s.r + 0.5 : g.position.y + g.height + (human ? 0.32 : 0.5);
      const p = s ? project(s.center.x, y, s.center.z) : project(g.position.x, y, g.position.z);
      if (!p.vis && !(cam.z < -0.1 && Math.abs(v.x) < 1)) return;
      let b = bars.find(q => q.giant === g); if (!b) b = bars.find(q => !q.giant || !giants.includes(q.giant) || q.e._c_off !== false); if (!b || used >= NBARS) return;
      if (b.giant !== g) { b.giant = g; b.g.style.transition = 'none'; } else if (b.g.style.transition) b.g.style.transition = '';
      b.seen = 1; used++;
      const sy = Math.max(H * 0.1, Math.min(H * 0.86, p.y)); // close up the head is off the top of the screen
      move(b.e, p.x, sy); fill(b.f, g.hp / g.maxHp); fill(b.g, g.hp / g.maxHp); fill(b.p, g.poise / g.maxPoise);
      cls(b.e, 'off', false); cls(b.e, 'locked', locked); cls(b.e, 'human', human); cls(b.e, 'down', g.downed && g.alive);
      if (g.downed && g.alive) text(b.l, human ? 'Down: strike now' : DOWN_TEXT);
      else if (poiseShown < 9 && !showLabel && (locked || i.hurt < 6)) { showLabel = b; poiseSeen = true; text(b.l, human ? 'Balance: break it and he falls' : 'Balance: break it and the giant falls'); }
      else text(b.l, '');
    }
    for (const b of bars) if (!b.seen) { cls(b.e, 'off', true); if (b.giant?.removed) b.giant = null; }
    cls(el.boss, 'on', king);
    if (king) {
      text(el.bname, king.name || KINDS.king.name); fill(el.bhp, king.hp / king.maxHp); fill(el.bhpg, king.hp / king.maxHp); fill(el.bpo, king.poise / king.maxPoise);
      cls(el.boss, 'down', king.downed);
      const lab = !showLabel && poiseShown < 9 && of(king).hurt < 6; if (lab) poiseSeen = true;
      text(el.blabel, king.downed ? (king.human ? 'Down: strike now' : DOWN_TEXT) : lab ? (king.human ? 'Balance: break it and he falls' : 'Balance: break it and the king falls') : '');
      if (lab) showLabel = king;
    }
    if (showLabel) poiseShown += dt;

    // giants winding up a blow outside the view
    for (const a of arrows) {
      if (!a.giant) continue; a.t += dt; const g = a.giant;
      if (a.t > a.max || !g.alive || g.downed || g.removed || (typeof g.action === 'string' && g.action !== a.action)) { a.giant = null; cls(a.e, 'off', true); continue; }
      const s = sphere(g, 'torso'); const p = project(g.position.x, s ? s.center.y : g.position.y + g.height * 0.6, g.position.z);
      const d = Math.hypot(g.position.x - hero.position.x, g.position.z - hero.position.z);
      if (p.vis || (a.action !== 'throw' && a.action !== 'shoot' && d > (g.human ? 7 : 24))) { cls(a.e, 'off', true); continue; }
      const ang = Math.atan2(cam.x, -cam.z); // 0 = ahead, clockwise
      move(a.e, W / 2 + Math.sin(ang) * Math.min(W * 0.40, H * 0.62), H / 2 - Math.cos(ang) * H * 0.33, ` rotate(${ang.toFixed(2)}rad) scale(${(0.8 + 0.5 * a.t / a.max).toFixed(2)})`);
      cls(a.e, 'off', false); cls(a.e, 'soon', a.t > a.max * 0.6);
    }
    const L = hero.lockTarget;
    if (L && L.alive) {
      const s = sphere(L, L.downed ? 'head' : 'torso'), p = s ? project(s.center.x, s.center.y, s.center.z) : project(L.position.x, L.position.y + L.height * 0.6, L.position.z);
      if (p.vis) move(lockEl, p.x, p.y); cls(lockEl, 'human', L.human); cls(lockEl, 'off', !p.vis);
    } else cls(lockEl, 'off', true);
  }

  function updateGreeks(dt, hero, greeks) {
    for (const m of marks) m.seen = 0;
    for (const g of greeks) {
      if (!g.alive || g.removed) continue; const i = of(g), chief = g.known, d = Math.hypot(g.position.x - hero.position.x, g.position.z - hero.position.z);
      if (d > 70 || !(d > 6 || (chief && i.named < 10) || behindWall(g, i, dt))) continue;
      const p = project(g.position.x, g.position.y + (g.height || 1.85) + 0.38, g.position.z); if (!p.vis) continue;
      let m = marks.find(q => q.soldier === g); if (!m) m = marks.find(q => !q.soldier || !q.soldier.alive || !greeks.includes(q.soldier)); if (!m) continue;
      m.soldier = g; m.seen = 1; if (chief) i.named += dt;
      move(m.e, p.x, Math.max(H * 0.05, p.y), ` scale(${(d < 15 ? 1 : Math.max(0.62, 1 - (d - 15) * 0.012)).toFixed(2)})`);
      cls(m.e, 'off', false); text(m.l, !chief ? '' : g.role === 'menelaus' && i.named < 10 ? 'Menelaus, king of Sparta' : g.fate === 'falls' || i.named < 10 || g.role === 'menelaus' ? g.name : '');
    }
    for (const m of marks) if (!m.seen) { cls(m.e, 'off', true); if (m.soldier?.removed) m.soldier = null; }
  }

  // ---- objective, marker, prompt, spoken lines
  function setObjective(o) {
    cls(st.obj, 'off', !o); if (!o) { st.obj._key = null; return; }
    text(st.ot, o.title || ''); text(st.od, o.detail || ''); const has = o.progress != null; cls(st.ob, 'none', !has); if (has) fill(st.of, o.progress);
    if (st.obj._key !== o.title) { st.obj._key = o.title; st.obj.animate?.([{ backgroundColor: 'rgba(207,111,62,.95)' }, { backgroundColor: 'rgba(23,17,13,.8)' }], { duration: 900, easing: 'ease-out' }); }
  }
  /** The mark is drawn at this very point, which is copied: call again to move it. */
  function setMarker(p) { markerOn = !!p; if (p) markerAt.set(p.x, p.y || 0, p.z); else cls(st.mark, 'off', true); }
  function subtitle(o) {
    if (!o || !o.text) { subT = 0; cls(st.sub, 'off', true); return; }
    text(st.who, o.who ? o.who + ':' : ''); text(st.line, o.text); subT = o.time > 0 ? o.time : 1.6 + o.text.length * 0.06; cls(st.sub, 'off', false);
  }
  function showPrompt(o) { asked = o || null; paintPrompt(asked); }
  function setMode(m) { mode = m === 'intro' ? 'intro' : 'play'; cls(hud, 'intro', mode === 'intro'); cls(story, 'intro', mode === 'intro'); }
  // The prompt on screen: a guard within reach comes before whatever the story asks for.
  const TAKE = { key: 'E', text: 'Take him down silently' }; let asked = null;
  function paintPrompt(o) {
    promptKey = o ? String(o.key ?? '') : null; cls(st.pr, 'off', !o); if (!o) return;
    text(st.key, promptKey); text(st.pt, o.text || ''); const q = Math.round(Math.max(0, Math.min(1, o.progress || 0)) * 200) / 200;
    cls(st.ring, 'hold', o.progress != null); if (st.ring._p !== q) { st.ring._p = q; st.ring.style.setProperty('--p', q); }
  }
  const hiding = game => levelId === 'troy' && !!game?.stealth && !game.alarm;
  const noticed = [], keener = (a, b) => b.aware - a.aware;
  function updateStealth(hero, giants, game) {
    const on = hiding(game) && mode !== 'intro' && hero?.alive !== false; cls(st.eye, 'off', !on); cls(story, 'hiding', on); paintPrompt(on && game.takedownTarget ? TAKE : asked);
    noticed.length = 0; for (const m of notices) m.seen = 0;
    if (on) {
      const e = Math.round(Math.max(0, Math.min(1, game.exposure || 0)) * 50) / 50; if (st.eye._x !== e) { st.eye._x = e; st.eye.style.setProperty('--x', e); }
      text(st.see, e < 0.05 ? 'Hidden' : e < 0.3 ? 'Hard to see' : e < 0.65 ? 'Partly hidden' : 'Easy to see'); text(st.how, `${hero.sneaking ? 'C: stand up' : 'C: sneak'} · G: stone · T: wine`); cls(st.eye, 'seen', e >= 0.65); cls(st.eye, 'low', hero.sneaking);
      for (const g of giants) if (g.human && g.alive && !g.removed && g.aware > 0.05) noticed.push(g); noticed.sort(keener); if (noticed.length > NEYES) noticed.length = NEYES;
    }
    for (const g of noticed) {
      let m = notices.find(q => q.soldier === g); if (!m) m = notices.find(q => !q.soldier || !noticed.includes(q.soldier)); if (!m) continue;
      m.soldier = g; m.seen = 1; const alert = g.mind === 'alert' || g.aware >= 1, p = project(g.position.x, g.position.y + (g.height || 1.85) + 0.5, g.position.z);
      let x = p.x, y = p.y, rot = 0; const inside = p.vis && x > W * 0.05 && x < W * 0.95 && y > H * 0.06 && y < H * 0.84;
      if (!inside) { const ang = Math.atan2(cam.x, -cam.z); rot = ang; x = W / 2 + Math.sin(ang) * Math.min(W * 0.43, H * 0.72); y = H * 0.46 - Math.cos(ang) * H * 0.36; } // round the edge: up is ahead, down is behind
      move(m.e, x, y); cls(m.e, 'edge', !inside); cls(m.e, 'alert', alert); cls(m.e, 'off', false); text(m.b, alert ? '!' : '?');
      const a = Math.round((alert ? 1 : g.aware) * 40) / 40; if (m.e._a !== a) { m.e._a = a; m.e.style.setProperty('--a', a); } const q = Math.round(rot * 50) / 50; if (m.e._r !== q) { m.e._r = q; m.e.style.setProperty('--r', q + 'rad'); }
    }
    for (const m of notices) if (!m.seen) { cls(m.e, 'off', true); m.soldier = null; }
  }
  let veilOn = 0;
  function fade(opacity = 0, seconds = 0) { veilOn = Math.max(0, Math.min(1, opacity)); veil.style.transition = seconds > 0 ? `opacity ${seconds}s linear` : 'none'; void veil.offsetWidth; veil.style.opacity = veilOn; }
  function updateStory(dt, hero, game) {
    if (subT > 0 && game.mode !== 'pause' && !panelOpen) { subT -= dt; if (subT <= 0) cls(st.sub, 'off', true); }
    if (!markerOn || mode === 'intro' || !hero) { cls(st.mark, 'off', true); return; }
    const d = Math.hypot(markerAt.x - hero.position.x, markerAt.z - hero.position.z); if (d < 3) { cls(st.mark, 'off', true); return; }
    const p = project(markerAt.x, markerAt.y, markerAt.z), ix = W * 0.44, top = H * 0.17, bot = H * 0.74, inside = p.vis && p.x > W / 2 - ix && p.x < W / 2 + ix && p.y > top && p.y < bot;
    let rot = 0, x = p.x, y = p.y;
    if (!inside) { // slide it to the edge, in the direction one has to turn or look
      const behind = cam.z > -0.1, rx = W * 0.4, ry = (bot - top) / 2, cy = (bot + top) / 2; let dx = behind ? cam.x : p.x - W / 2, dy = behind ? Math.abs(cam.z) * 0.8 : p.y - cy;
      if (Math.abs(dx) + Math.abs(dy) < 1e-3) dy = 1;
      const k = 1 / Math.max(Math.abs(dx) / rx, Math.abs(dy) / ry); x = W / 2 + dx * k; y = cy + dy * k; rot = Math.atan2(dx, -dy);
    }
    move(st.mark, x, y); cls(st.mark, 'edge', !inside); cls(st.mark, 'off', false); text(st.mt, `${Math.round(d)} m`);
    const q = Math.round(rot * 50) / 50; if (st.mark._r !== q) { st.mark._r = q; st.mark.style.setProperty('--r', q + 'rad'); }
  }

  function setLevel(id) {
    if (id === levelId) return; levelId = id; el.help.innerHTML = controlsHtml(id);
    const was = panelOpen; if (panel) { panel.remove(); panel = null; toggles.length = 0; if (was) { buildPanel(); panel.classList.add('open'); } }
    if (id !== 'troy') { setObjective(null); setMarker(null); subtitle(null); showPrompt(null); setMode('play'); for (const m of marks) { m.soldier = null; cls(m.e, 'off', true); } }
  }

  function update(dt, { hero, giants = [], greeks = [], game = {} }) {
    lastHero = hero; lastGame = game; setLevel(game.levelId || 'telepylos');
    const show = !game.mode || game.mode === 'play' || game.mode === 'pause' || game.mode === 'intro'; playing = game.mode === 'play' || game.mode === 'intro' || (!game.mode && !screens.firstChild);
    const cover = screens.dataset.kind === 'title' || screens.dataset.kind === 'loading'; cls(hud, 'hidden', !show || cover); cls(story, 'hidden', !show || cover);
    for (let i = toasts.length - 1; i >= 0; i--) { const t = toasts[i]; t.t += dt; if (t.t > 3.4) { t.e.remove(); toasts.splice(i, 1); } else cls(t.e, 'leave', t.t > 3); }
    if (panelOpen) syncPanel();
    if (!show || !hero) return;
    camera.updateMatrixWorld(); // the shake and follow of this frame, so that labels do not lag
    updateStory(dt, hero, game);

    const hf = hero.hp / hero.maxHp; fill(el.hp, hf); fill(el.hpg, hf); text(el.hpn, String(Math.max(0, Math.ceil(hero.hp))));
    cls(el.vit, 'low', hf < 0.3); if (lastHp !== null && hero.hp < lastHp - 0.5) hurtT = 0.5; lastHp = hero.hp;
    hurtT -= dt; tired -= dt; cls(el.vig, 'hurt', hurtT > 0); cls(el.vig, 'low', hf < 0.3); cls(el.stb, 'tired', tired > 0);
    fill(el.st, hero.stamina / hero.maxStamina);
    const maxJ = Math.max(hero.maxWine ?? HERO.wine, hero.wine | 0);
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

    if (away && sp && sp.state === 'stuck' && promptKey !== 'E' && Math.hypot(sp.position.x - hero.position.x, sp.position.z - hero.position.z) < 2.6) {
      const p = project(sp.position.x, sp.position.y + 1.9, sp.position.z), on = cam.z < -0.1;
      if (on) move(hint, Math.max(W * .15, Math.min(W * .85, p.x)), Math.max(H * .15, Math.min(H * .75, p.y))); cls(hint, 'off', !on);
    } else cls(hint, 'off', true);

    updateGiants(dt, hero, giants, game); updateGreeks(dt, hero, greeks); updateStealth(hero, giants, game);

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
  function open(kind, html, go, wait = 0, leave = null) {
    closeScreen(); screens.dataset.kind = kind;
    const s = h('section', 'screen ' + kind, html), b = s.querySelector('.go'), t0 = performance.now();
    b.onclick = () => { if (performance.now() - t0 < wait) return; closeScreen(); go?.(); };
    const l = s.querySelector('.leave'); if (l) l.onclick = () => { if (performance.now() - t0 < wait) return; closeScreen(); leave?.(); }; // wait: a click meant for the fight does not press the button
    screens.append(s); b.focus({ preventScroll: true }); return s;
  }
  /** levels = [{id, name, place, text, ready}] in story order; cb(level id). Without levels: the title of Telepylos alone. */
  function showTitle(cb, levels) {
    cls(hud, 'hidden', true); cls(story, 'hidden', true);
    if (levels?.length) {
      const card = (l, i) => { const c = CARDS[l.id] || CARDS.telepylos, no = l.ready === false; return `<article class="chapter"><div class="cart">${c.art}</div><div class="ctext"><h2>${esc(l.name || c.name)}</h2><h3>${esc(l.place || c.place)}</h3>
        <p>${esc(l.text || c.text)}</p><button class="${i ? '' : 'go'} pick" data-i="${i}" ${no ? 'disabled' : ''}>${no ? 'Not ready yet' : `Play ${esc(l.name || c.name)}`}</button></div></article>`; };
      const s = open('title', `<header><h1>Odyssey</h1><p>Choose where to begin. The story goes from left to right.</p></header><div class="chapters">${levels.map(card).join('')}</div>
        <div class="howto"><h3>Controls</h3>${controlsHtml('title')}</div>`);
      s.classList.add('choice');
      s.querySelectorAll('.pick').forEach(b => { b.onclick = () => { const { id } = levels[+b.dataset.i]; closeScreen(); events.emit('ui:level', { id }); sendSettings(); cb?.(id); }; });
      return;
    }
    open('title', `<div class="band">${FRIEZE}</div><div class="cols"><div class="intro"><h1>Odyssey</h1><h2>Telepylos</h2>
      <p>This is Telepylos, the harbour of the Laestrygonians, a people of giants. Odysseus brought his ships here to rest, and now the giants are throwing rocks down on them.</p>
      <p>You are Odysseus. You stand on the shore with your sword, your spear and your bow. Hold the giants back from your men.</p>
      <button class="go">Begin</button></div><div class="howto"><h3>Controls</h3>${controlsHtml()}</div></div>`, () => { sendSettings(); cb?.(); });
  }
  function showLoading(on, message = 'Loading') {
    if (!on) { if (screens.dataset.kind === 'loading') closeScreen(); return; }
    if (screens.dataset.kind === 'loading') { text(screens.querySelector('.l-text'), String(message)); return; }
    closeScreen(); screens.dataset.kind = 'loading'; const s = h('section', 'screen loading', '<div class="meander"></div><p class="l-text" role="status"></p><div class="meander run"></div>'); text(s.querySelector('.l-text'), String(message)); screens.append(s);
  }
  function showVictory({ title = 'Victory', text: t = '', stats = [], onContinue, onLeave, continueLabel = 'Keep playing' } = {}) {
    open('victory', `<div class="card plate"><div class="meander"></div><h1>${esc(title)}</h1><p>${esc(t)}</p>${stats.length ? `<dl class="stats">${stats.map(([a, b]) => `<div><dt>${esc(a)}</dt><dd>${esc(b)}</dd></div>`).join('')}</dl>` : ''}
      ${onContinue ? `<button class="go">${esc(continueLabel)}</button>${onLeave ? LEAVE : ''}` : '<button class="go">Leave to the title screen</button>'}<div class="meander"></div></div>`, onContinue || onLeave, 700, onLeave);
  }
  function showDeath(cb, onLeave, message) {
    const g = lastGame || {}, k = g.kills | 0;
    if (message || levelId === 'troy') {
      const own = `${k ? `You brought down ${k} Trojan soldier${k === 1 ? '' : 's'}. ` : ''}Menelaus and your men are still in the city, and they need you.`;
      open('death', `<div class="card plate"><div class="meander"></div><h1>You have fallen</h1><p>${esc(message || own)}</p><button class="go">Try again</button>${onLeave ? LEAVE : ''}<div class="meander"></div></div>`, cb, 700, onLeave); return;
    }
    open('death', `<div class="card plate"><div class="meander"></div><h1>You have fallen</h1><p>${k ? `You brought down ${k} giant${k === 1 ? '' : 's'}. ` : ''}The ships are still in the harbour, and your men need you.</p><button class="go">Try again</button>${onLeave ? LEAVE : ''}<div class="meander"></div></div>`, cb, 700, onLeave);
  }
  function showPause(on, cb, onLeave) {
    if (!on) { if (screens.dataset.kind === 'pause') closeScreen(); return; }
    const s = open('pause', `<div class="card plate wide"><div class="meander"></div><h1>Paused</h1><div class="cols"><div class="opts"><button class="go">Resume</button>
      <label>Mouse sensitivity <output class="o-s"></output><input class="i-s" type="range" min="0.3" max="3" step="0.05"></label>
      <label>Volume <output class="o-v"></output><input class="i-v" type="range" min="0" max="1" step="0.01"></label>
      <button class="mute"></button>${onLeave ? LEAVE : ''}</div>${controlsHtml(levelId)}</div><div class="meander"></div></div>`, cb, 0, onLeave);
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
    panel = h('aside', 'sandbox plate' + (levelId === 'troy' ? ' people' : '')); panel.innerHTML = '<div class="meander"></div><h3>Sandbox</h3>';
    const call = (name, ...a) => { try { lastGame?.sandbox?.[name]?.(...a); } catch (e) { console.error(e); } syncPanel(); };
    const btn = (parent, label, fn, note) => { const b = h('button', '', `<span>${esc(label)}</span>${note ? `<small>${esc(note)}</small>` : ''}`); b.onclick = e => { fn(); if (e.detail) b.blur(); }; parent.append(b); return b; };
    const group = c => { const g = h('div', 'grp ' + (c || '')); panel.append(g); return g; };
    const tog = (label, fn, get) => { const b = btn(g, label, () => call(fn)); toggles.push({ b, s: b.firstChild, label, get }); };
    const slow = () => { const s = lastGame?.slowmo; return typeof s === 'number' ? s > 0 && s < 1 : !!s; };
    let g = group();
    if (levelId === 'troy') { troyPanel(); closeButton(); root.append(panel); return; }
    btn(g, 'Add a brute', () => call('spawn', 'brute'), 'Seven metres tall, with a tree trunk for a club. Fights up close.');
    btn(g, 'Add a rock-thrower', () => call('spawn', 'hurler'), 'Leaner, with a satchel of rocks. Throws boulders from far away.');
    btn(g, 'Add King Antiphates', () => call('spawn', 'king'), 'King of the Laestrygonians. Ten metres tall, and much harder to bring down.');
    g = group('two'); btn(g, 'Start waves', () => call('startWave')); btn(g, 'Remove all giants', () => call('clearGiants')); btn(g, 'Heal', () => call('heal'));
    g = group('two');
    tog('No damage', 'toggleGod', () => lastHero?.god); tog('Endless arrows', 'toggleArrows', () => lastHero?.infiniteArrows);
    tog('Freeze giants', 'toggleAI', () => lastGame?.sandbox?.aiFrozen);
    tog('Slow motion', 'toggleSlowmo', slow);
    g = group('three');
    for (const n of ['Dusk', 'Noon', 'Night']) { const b = btn(g, n, () => { time = n.toLowerCase(); call('setTime', time); }); toggles.push({ b, get: () => time === n.toLowerCase() }); }
    closeButton(); root.append(panel);
    function troyPanel() {
      const head = t => panel.insertBefore(h('h4', '', t), g); g.className = 'grp two'; head('Add people');
      btn(g, 'Trojan spearman', () => call('spawn', 'spearman'), 'Fights behind a shield');
      btn(g, 'Trojan swordsman', () => call('spawn', 'swordsman'), 'Quick, with a heavy blow');
      btn(g, 'Trojan archer', () => call('spawn', 'archer'), 'Shoots from a distance');
      btn(g, 'Trojan captain', () => call('spawn', 'captain'), 'Stronger, hard to push over');
      btn(g, 'Prince Deiphobus', () => call('spawn', 'deiphobus'), 'A son of King Priam, and the hardest to beat').className = 'span';
      btn(g, 'Greek warrior', () => call('spawnGreek'), 'Fights on your side'); btn(g, 'Villagers', () => call('spawnVillagers'), 'They run to the nearest door');
      g = group('two'); btn(g, 'Remove all enemies', () => call('clearEnemies')); btn(g, 'Heal', () => call('heal'));
      tog('No damage', 'toggleGod', () => lastHero?.god); tog('Endless arrows', 'toggleArrows', () => lastHero?.infiniteArrows);
      tog('Freeze soldiers', 'toggleAI', () => lastGame?.sandbox?.aiFrozen); tog('Slow motion', 'toggleSlowmo', slow);
      g = group('two'); head('Go to a part of the story');
      for (const [id, t] of [['horse', 'The horse'], ['sneak', 'Steal the handle'], ['back', 'Back with the handle'], ['gate', 'At the gate'], ['streets', 'The main street'], ['market', 'The market'], ['court', 'The court of Deiphobus']]) btn(g, t, () => call('gotoStage', id));
    }
    function closeButton() { g = group(); btn(g, 'Close (Tab)', () => { // the same path as the key, so that main.js gives the mouse and keyboard back to the hero
      for (const t of ['keydown', 'keyup']) dispatchEvent(new KeyboardEvent(t, { code: 'Tab', cancelable: true })); }); }
  }
  function syncPanel() { for (const t of toggles) { const on = !!t.get(); cls(t.b, 'on', on); if (t.label) text(t.s, `${t.label}: ${on ? 'on' : 'off'}`); } }
  function toggleSandbox(game) {
    if (game) lastGame = game; if (!panel) buildPanel();
    panelOpen = !panelOpen; cls(panel, 'open', panelOpen); if (panelOpen) syncPanel(); else panel.contains(document.activeElement) && document.activeElement.blur();
    events.emit('ui:sandbox', { open: panelOpen }); return panelOpen;
  }

  return { update, toast, showTitle, showDeath, showPause, showLoading, showVictory, setObjective, setMarker, subtitle, showPrompt, setMode, fade, toggleSandbox, get sandboxOpen() { return panelOpen; } };
}
