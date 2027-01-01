// Key poses of the warriors, as flat arrays of targets in body space (+z forward, +x = his left), solved by the rig in soldierModel.js.
import { clamp, lerp, smooth } from '../core/physics.js';
const { PI, sin, cos, hypot } = Math;
// bp br: whole body offset / rotation; hp hr: pelvis offset from standing / rotation; cr hd: chest / head rotation (absolute)
// fl fr: foot x, lift, z, yaw, pitch (+ = heel up), knee-out
// rp ro rd ru: right fist (from the shoulder line; from the ground when abs=1), elbow direction, weapon axis, flat of the blade
// lp lo ld lu: left fist, elbow direction, then shield: ld = where its face looks; bow: ld = upper limb, lu = sideways
// grip: where the shaft is held; plant: slide the shaft so its butt stands on the ground; str: right hand on the string; pull
// gnd: rest the lowest joint on the ground; wd sd: weapon / left-hand item lies on the ground (see DROP); abs
export const F = { bp: [0, 3], br: [3, 3], hp: [6, 3], hr: [9, 3], cr: [12, 3], hd: [15, 3], fl: [18, 6], fr: [24, 6], rp: [30, 3], ro: [33, 3], rd: [36, 3], ru: [39, 3], lp: [42, 3], lo: [45, 3], ld: [48, 3], lu: [51, 3], grip: [54, 1], plant: [55, 1], str: [56, 1], pull: [57, 1], gnd: [58, 1], wd: [59, 1], sd: [60, 1], abs: [61, 1] };
export const NP = 62;
export function pose(base, o) { const p = new Float32Array(NP); if (base) p.set(base); for (const k in o) { const [i, n] = F[k]; if (n === 1) p[i] = o[k]; else for (let j = 0; j < o[k].length; j++) p[i + j] = o[k][j]; } return p; }
export const mix = (p, q, w, a = 0, b = NP) => { for (let i = a; i < b; i++) p[i] += (q[i] - p[i]) * w; };
export const put = (p, i, a, b, c) => { p[i] = a; p[i + 1] = b; p[i + 2] = c; };
export function sample(keys, t, out) { // smooth curve through all keys: [time, pose, time, pose, ...]
  const n = keys.length / 2; t = clamp(t, 0, 1); let i = 0; while (i < n - 2 && t > keys[(i + 1) * 2]) i++;
  const t1 = keys[i * 2], t2 = keys[i * 2 + 2], h = t2 - t1, u = clamp((t - t1) / h, 0, 1), P1 = keys[i * 2 + 1], P2 = keys[i * 2 + 3], P0 = i ? keys[i * 2 - 1] : P1, P3 = i < n - 2 ? keys[i * 2 + 5] : P2, a0 = i ? t2 - keys[i * 2 - 2] : 1, a3 = i < n - 2 ? keys[i * 2 + 4] - t1 : 1;
  const u2 = u * u, u3 = u2 * u, h1 = 2 * u3 - 3 * u2 + 1, h2 = 1 - h1, g1 = i ? (u3 - 2 * u2 + u) * h / a0 : 0, g2 = i < n - 2 ? (u3 - u2) * h / a3 : 0;
  for (let k = 0; k < NP; k++) out[k] = P1[k] * h1 + P2[k] * h2 + (P2[k] - P0[k]) * g1 + (P3[k] - P1[k]) * g2;
  return out;
}

export const STAND = pose(null, { fl: [.13, 0, .06, .25, 0, .1], fr: [-.13, 0, -.05, -.4, 0, .1], hp: [0, -.012, 0], ro: [-.45, -.3, -1], lo: [.7, -.3, -.7], ru: [1, 0, 0], lu: [1, 0, 0], rp: [-.3, -.56, .06], rd: [0, .2, 1], lp: [.33, -.52, .1], ld: [1, .05, .25] });
const WIDE = pose(STAND, { fl: [.16, 0, .26, .1, 0, .15], fr: [-.17, 0, -.24, -.65, .12, .15], hp: [0, -.075, 0], hr: [.04, -.35, 0], cr: [.1, -.4, 0], lp: [.24, -.25, .33], ld: [.35, .08, .92], lo: [.6, -1, -.3] });
const SHIELD_UP = { lp: [.13, -.1, .4], ld: [.12, .03, 1], lo: [.7, -1, -.1] };

function clsSet(cls) {
  const sp = cls === 'spear', bw = cls === 'bow', P = {};
  P.relax = sp ? pose(STAND, { cr: [0, -.06, .02], hr: [0, .05, -.04], rp: [-.41, -.17, .22], rd: [-.02, 1, -.02], ro: [-.7, -1, -.2], plant: 1 })
    : bw ? pose(STAND, { cr: [.02, .06, -.02], hr: [0, -.05, .03], lp: [.37, -.5, .16], ld: [.1, .8, .6], lu: [1, -.05, -.1], rp: [-.3, -.55, .06] })
      : pose(STAND, { cr: [.02, -.06, .02], hr: [0, .05, -.03], rp: [-.34, -.52, .12], rd: [-.25, -.5, .82], ru: [1, 0, .2] });
  P.ready = sp ? pose(WIDE, { rp: [-.36, -.26, .02], rd: [.09, .14, 1], ro: [-.8, -.2, -.9], grip: -.12 })
    : bw ? pose(WIDE, { lp: [.27, -.34, .38], ld: [.12, .85, .35], lu: [1, 0, 0], lo: [.7, -1, 0], rp: [-.18, -.36, .24], rd: [.2, .4, .9], hr: [.03, -.35, 0], cr: [.06, -.45, 0] })
      : pose(WIDE, { rp: [-.34, -.2, .24], rd: [-.05, .8, .5], ro: [-.7, -.8, -.4], ru: [1, 0, 0] });
  P.guard = bw ? P.ready : pose(P.ready, { ...SHIELD_UP, hp: [0, -.12, 0], cr: [.16, -.45, 0], hd: [.08, 0, 0], ...(sp ? { rp: [-.36, .06, -.02], rd: [.09, -.07, 1], ro: [-1, -.35, -.5] } : {}) });
  return P;
}
export const CLS = { spear: clsSet('spear'), sword: clsSet('sword'), bow: clsSet('bow') };

const STEP = { fl: [.16, 0, .56, 0, 0, .1], fr: [-.16, 0, -.36, -.6, .6, .1] }, STEP2 = { fr: [-.15, 0, .56, 0, 0, .15], fl: [.15, 0, -.34, .3, .8, .1] };
function attacks(cls) {
  const R = CLS[cls].ready, G = CLS[cls].guard, A = {}, side = cls === 'bow' ? { lp: [.34, -.3, .2] } : { lp: [.3, -.24, .24], ld: [.7, .1, .75] };
  if (cls === 'spear') {
    const O = { ro: [-1, -.3, -.3] };
    A.thrust = [0, R, .3, pose(G, { ...O, hp: [-.02, -.1, -.12], hr: [0, -.7, 0], cr: [-.06, -.95, .04], rp: [-.32, .24, -.3], rd: [.1, -.05, 1], grip: -.05, lp: [.15, -.08, .42] }),
      .43, pose(G, { ...O, hp: [-.02, -.11, -.13], hr: [0, -.75, 0], cr: [-.1, -1, .05], rp: [-.31, .27, -.33], rd: [.1, -.07, 1], grip: -.08, lp: [.15, -.06, .42], fl: [.16, .07, .3, 0, -.2, .1] }),
      .55, pose(G, { ...O, ...STEP, hp: [.02, -.2, .2], hr: [.15, -.05, 0], cr: [.27, .25, 0], hd: [.05, 0, 0], rp: [-.15, .14, .57], rd: [.02, -.12, 1], grip: -.32, lp: [.3, -.16, .26], ld: [.5, .05, .85] }),
      .64, pose(G, { ...O, ...STEP, hp: [.02, -.21, .21], hr: [.16, 0, 0], cr: [.3, .3, 0], hd: [.05, 0, 0], rp: [-.14, .12, .58], rd: [.02, -.13, 1], grip: -.33, lp: [.31, -.18, .24], ld: [.5, .05, .85] }),
      .82, pose(G, { rp: [-.34, .02, .1], fl: [.16, .02, .36, 0, 0, .1] }), 1, R];
    A.heavy = [0, R, .24, pose(R, { ...O, hp: [0, -.14, -.12], hr: [0, -.6, 0], cr: [-.12, -.85, .05], rp: [-.34, .22, -.24], rd: [.12, -.05, 1], ...side }),
      .42, pose(R, { ...O, hp: [0, -.02, .02], hr: [-.05, -.4, 0], cr: [-.25, -.6, .05], hd: [.05, 0, 0], rp: [-.3, .42, -.16], rd: [.1, -.2, 1], grip: .02, ...side, fr: [-.15, .14, .2, 0, -.1, .1], fl: [.16, 0, .0, .2, .4, .1] }),
      .6, pose(R, { ...O, ...STEP2, hp: [0, -.24, .22], hr: [.25, .3, 0], cr: [.5, .45, 0], hd: [.15, 0, 0], rp: [-.14, .04, .58], rd: [.02, -.3, 1], grip: -.3, lp: [.36, -.24, .02], ld: [.9, .1, .4] }),
      .7, pose(R, { ...O, ...STEP2, hp: [0, -.26, .22], hr: [.27, .32, 0], cr: [.56, .5, 0], hd: [.18, 0, 0], rp: [-.13, 0, .58], rd: [.02, -.32, 1], grip: -.3, lp: [.36, -.24, 0], ld: [.9, .1, .4] }),
      .86, pose(R, { hp: [0, -.16, .1], rp: [-.32, -.14, .16], fr: [-.16, 0, .4, 0, 0, .1], fl: [.16, 0, -.28, .3, .4, .1], hr: [.1, 0, 0], cr: [.2, 0, 0] }), 1, pose(R, { fr: [-.16, 0, .22, 0, 0, .1], fl: [.16, 0, -.2, .4, .1, .1] })];
    A.slash = A.thrust;
  } else {
    const bow = cls === 'bow';
    A.thrust = [0, R, .3, pose(R, { hp: [-.02, -.12, -.12], hr: [0, -.7, 0], cr: [0, -.95, .03], rp: [-.33, -.06, -.26], rd: [.12, .06, 1], ro: [-1, -.1, -.6], ru: [.3, 1, 0], ...(bow ? {} : SHIELD_UP) }),
      .42, pose(R, { hp: [-.02, -.13, -.13], hr: [0, -.75, 0], cr: [-.02, -1, .03], rp: [-.33, -.04, -.3], rd: [.12, .05, 1], ro: [-1, -.1, -.6], ru: [.3, 1, 0], fl: [.16, .06, .3, 0, -.2, .1], ...(bow ? {} : SHIELD_UP) }),
      .55, pose(R, { ...STEP, hp: [.02, -.22, .22], hr: [.18, .05, 0], cr: [.28, .35, 0], rp: [-.1, .02, .61], rd: [0, -.02, 1], ro: [-1, -.6, 0], ru: [.2, 1, 0], ...side }),
      .65, pose(R, { ...STEP, hp: [.02, -.23, .23], hr: [.18, .1, 0], cr: [.3, .4, 0], rp: [-.09, .01, .62], rd: [0, -.02, 1], ro: [-1, -.6, 0], ru: [.2, 1, 0], ...side }), .83, pose(R, { fl: [.16, .02, .36, 0, 0, .1] }), 1, R];
    A.slash = [0, R, .28, pose(R, { hp: [-.04, -.08, -.08], hr: [0, -.7, 0], cr: [-.05, -1, -.08], rp: [-.48, .24, -.16], rd: [-.4, .8, -.5], ru: [.3, .8, .2], ro: [-.8, -.7, -.3], ...side, lp: [.2, -.14, .4], fl: [.13, .05, .2, 0, -.2, .1] }),
      .41, pose(R, { hp: [0, -.1, .02], hr: [.05, -.35, 0], cr: [.05, -.65, 0], rp: [-.55, .14, .18], rd: [-.95, .4, .02], ru: [.15, 1, 0], ro: [-.5, -1, -.4], ...side, fl: [.14, .03, .36, 0, -.1, .1] }),
      .52, pose(R, { hp: [.02, -.14, .1], hr: [.1, .05, 0], cr: [.2, .1, .05], rp: [-.14, -.05, .6], rd: [-.12, 0, 1], ru: [.2, 1, 0], ro: [-.6, -1, 0], ...side, fl: [.15, 0, .46, 0, 0, .1], fr: [-.15, 0, -.32, -.6, .45, .1] }),
      .63, pose(R, { hp: [.04, -.15, .12], hr: [.12, .4, 0], cr: [.25, .7, .05], rp: [.24, -.24, .46], rd: [.95, -.25, .32], ru: [.2, 1, 0], ro: [-.5, -.8, .5], ...side, lp: [.42, -.3, -.02], fl: [.15, 0, .46, 0, 0, .1], fr: [-.15, 0, -.32, -.6, .7, .1] }),
      .8, pose(R, { hp: [.03, -.13, .08], hr: [.1, .25, 0], cr: [.18, .5, .02], rp: [.12, -.25, .42], rd: [.8, .3, .2], ru: [.1, 1, 0], ro: [-.5, -.8, .4], ...side, lp: [.4, -.3, .05], fl: [.15, 0, .42, 0, 0, .1], fr: [-.15, 0, -.3, -.6, .5, .1] }), 1, R];
    A.heavy = [0, R, .24, pose(R, { hp: [0, -.13, -.1], hr: [-.03, -.5, 0], cr: [-.18, -.7, 0], hd: [-.05, 0, 0], rp: [-.32, .36, -.06], rd: [-.1, .75, -.7], ro: [-1, -.1, .2], ...side, fr: [-.15, .03, -.1, -.3, .2, .1], fl: [.16, 0, .16, .1, 0, .1] }),
      .44, pose(R, { hp: [0, .0, .04], hr: [-.05, -.3, 0], cr: [-.22, -.45, 0], hd: [0, 0, 0], rp: [-.28, .47, -.02], rd: [-.05, .5, -.88], ro: [-1, -.1, .4], ...side, fr: [-.14, .15, .3, 0, -.1, .1], fl: [.15, 0, -.14, .2, .7, .1] }),
      .54, pose(R, { hp: [0, -.1, .16], hr: [.12, .1, 0], cr: [.2, .15, 0], hd: [.1, 0, 0], rp: [-.17, .26, .5], rd: [0, .7, .7], ro: [-1, -.4, .1], ...side, fr: [-.14, .03, .52, 0, -.15, .1], fl: [.15, 0, -.28, .3, .8, .1] }),
      .61, pose(R, { ...STEP2, hp: [0, -.24, .22], hr: [.3, .3, 0], cr: [.55, .4, 0], hd: [.2, 0, 0], rp: [-.08, -.18, .6], rd: [.02, -.15, 1], ro: [-1, -.4, -.2], ...side, lp: [.4, -.26, 0] }),
      .71, pose(R, { ...STEP2, hp: [0, -.29, .22], hr: [.35, .3, 0], cr: [.68, .45, 0], hd: [.25, 0, 0], rp: [-.05, -.36, .5], rd: [.04, -.5, .85], ro: [-1, -.3, -.3], ...side, lp: [.42, -.28, 0] }),
      .86, pose(R, { hp: [0, -.2, .12], hr: [.2, .1, 0], cr: [.35, .1, 0], hd: [.1, 0, 0], rp: [-.18, -.32, .42], rd: [.04, .1, .95], ro: [-1, -.4, -.3], fr: [-.16, 0, .42, 0, 0, .1], fl: [.16, 0, -.28, .3, .5, .1] }), 1, pose(R, { fr: [-.16, 0, .22, 0, 0, .1], fl: [.16, 0, -.2, .4, .1, .1] })];
  }
  const back = cls === 'spear' ? { rp: [-.36, -.24, -.12], rd: [.1, .2, 1] } : { rp: [-.38, -.24, .08], rd: [-.2, .85, .4] };
  A.bash = cls === 'bow' ? A.slash : [0, R, .28, pose(G, { ...back, hp: [0, -.16, -.12], hr: [.05, .15, 0], cr: [.12, .45, .05], lp: [.3, -.14, .16], ld: [.45, 0, .9], lo: [.9, -.8, -.5] }),
    .38, pose(G, { ...back, hp: [0, -.16, -.08], hr: [.08, .1, 0], cr: [.15, .4, .05], lp: [.29, -.14, .16], ld: [.4, 0, .9], lo: [.9, -.8, -.5], fl: [.16, .08, .36, 0, -.2, .1] }),
    .5, pose(G, { ...back, ...STEP, hp: [0, -.2, .24], hr: [.18, -.4, 0], cr: [.3, -.75, 0], lp: [.1, -.04, .58], ld: [0, .14, 1], lo: [.7, -1, 0] }),
    .62, pose(G, { ...back, ...STEP, hp: [0, -.2, .23], hr: [.18, -.4, 0], cr: [.28, -.75, 0], lp: [.11, -.05, .56], ld: [0, .1, 1], lo: [.7, -1, 0] }), 1, R];
  const up = cls === 'spear' ? { rp: [-.34, .44, .06], rd: [-.05, 1, .1], ro: [-1, .1, .1], grip: -.1 } : { rp: [-.36, .46, .08], rd: [-.12, 1, .12], ro: [-1, .1, .1] }, open = cls === 'bow' ? { lp: [.48, -.2, .2], ld: [.1, .9, .3] } : { lp: [.44, -.14, .22], ld: [.55, .1, .8] };
  const S = CLS[cls].ready; // shout
  A.shout = [0, S, .16, pose(S, { hp: [0, -.12, -.04], cr: [.2, -.2, 0], hd: [.15, 0, 0], ...open }), .3, pose(S, { ...up, ...open, hp: [0, -.03, .02], hr: [0, -.1, 0], cr: [-.16, -.05, 0], hd: [-.3, 0, 0] }), .45, pose(S, { ...up, ...open, hp: [0, -.06, .02], hr: [0, -.1, 0], cr: [-.08, -.05, 0], hd: [-.25, 0, 0], rp: [-.35, .36, .1] }), .6, pose(S, { ...up, ...open, hp: [0, -.03, .02], hr: [0, -.1, 0], cr: [-.16, -.05, 0], hd: [-.32, 0, 0] }), .78, pose(S, { ...up, ...open, hr: [0, -.1, 0], cr: [-.1, -.05, 0], hd: [-.22, 0, 0] }), 1, S];
  return A;
}

// ---------------------------------------------------------------- down, up, dying, sleeping
function floor(cls) {
  const R = CLS[cls].ready, A = {}, sp = cls === 'spear', bw = cls === 'bow', L0 = { grip: 0, plant: 0 };
  const lean = sp ? { rp: [-.34, .86, .34], rd: [-.02, 1, -.06], plant: 1 } : bw ? { rp: [-.2, .56, .3], rd: [0, .2, 1] } : { rp: [-.3, .8, .4], rd: [.03, -1, .12], ru: [1, 0, 0] };
  const shieldLow = bw ? { lp: [.32, .5, .28], ld: [.6, .5, .6] } : { lp: [.33, .56, .3], ld: [.55, .1, .85] };
  const kneel = pose(STAND, { ...L0, ...lean, ...shieldLow, ro: [-1, -.2, -.3], lo: [.9, .1, -.4], abs: 1, hp: [0, -.44, -.04], hr: [.18, 0, 0], cr: [.55, -.05, .06], hd: [.8, .1, .12], fl: [.17, 0, .3, .15, 0, .25], fr: [-.13, 0, -.62, 0, 1.3, .12] });
  const stag = pose(R, { ...L0, hp: [0, -.12, -.16], hr: [-.12, .2, .05], cr: [-.3, .4, .14], hd: [.2, .3, .15], rp: [-.44, -.16, .26], lp: [.42, -.16, .28], fr: [-.18, 0, -.38, -.6, 0, .1], fl: [.14, .03, .1, .2, -.2, .1], ...(sp ? { rd: [.1, .5, .9] } : {}) });
  A.fallK = [0, stag, .25, stag, .7, pose(kneel, { cr: [.75, -.05, .06], hd: [1, .1, .12], hp: [0, -.45, -.02] }), 1, kneel];
  A.downK = kneel; A.riseK = [0, kneel, .45, pose(kneel, { cr: [.4, -.1, 0], hd: [.2, 0, 0], hp: [0, -.36, .04], fr: [-.15, 0, -.5, -.2, 1, .15] }), 1, R];
  const lie = { ...L0, gnd: 1, fl: [.17, .0, .62, .2, -1.05, .3], fr: [-.17, 0, .7, -.25, -1.15, .3] };
  const flat = pose(STAND, { ...lie, hp: [0, -.84, -.2], hr: [-1.42, 0, 0], cr: [-1.3, .05, 0], hd: [-.95, .2, .1], abs: 1, rp: [-.46, .12, -.3], rd: [-.75, .02, .55], ru: [0, 1, 0], ro: [-1, .3, 0], lp: [.3, .34, -.3], lo: [1, .2, .1], ld: bw ? [.5, .1, .8] : [.35, 1, .1], lu: [0, 1, 0], fl: [.17, 0, .42, .1, 0, .2], ...(sp ? { grip: .1 } : {}) });
  const sit = pose(STAND, { ...lie, hp: [0, -.8, -.16], hr: [-.55, 0, 0], cr: [-.2, .1, 0], hd: [.25, .1, 0], abs: 1, rp: [-.42, .1, -.36], rd: [-.75, .04, .6], ru: [0, 1, 0], ro: [-1, .3, -.3], lp: [.38, .5, .1], lo: [1, .2, -.2], ld: bw ? [.3, .7, .5] : [.8, .3, .5], lu: [1, 0, 0], fl: [.17, 0, .4, .1, 0, .2] });
  A.fallB = [0, stag, .2, stag, .62, pose(sit, { cr: [-.5, .1, 0], hd: [-.1, 0, 0] }), .85, flat, 1, flat]; A.downB = flat;
  A.riseB = [0, flat, .35, sit, .7, pose(R, { hp: [0, -.42, -.02], hr: [.3, 0, 0], cr: [.6, 0, 0], hd: [.2, 0, 0], rp: [-.38, -.4, .2], fl: [.17, 0, .3, .1, 0, .2], fr: [-.17, 0, -.2, -.3, .7, .2] }), 1, R];
  // dying: 0 to his knees and forward, 1 thrown on his back, 2 turns round and falls on his back
  const D = { ...L0, sd: 1, wd: 1, abs: 0 };
  A.die0 = [0, pose(R, L0), .16, pose(stag, {}), .4, pose(STAND, { ...L0, hp: [0, -.47, .02], hr: [.05, .05, .03], cr: [.3, .05, .08], hd: [.5, .1, .1], rp: [-.36, -.48, .14], lp: [.34, -.46, .16], rd: [-.5, -.2, .8], fl: [.13, 0, -.58, .1, 1.3, .1], fr: [-.13, 0, -.6, -.1, 1.3, .1], gnd: 1, wd: .55, sd: .5 }),
    .54, pose(STAND, { ...D, hp: [.01, -.49, .06], hr: [.14, .05, .04], cr: [.45, .05, .1], hd: [.7, .1, .1], rp: [-.34, -.46, .16], lp: [.3, -.46, .18], fl: [.13, 0, -.58, .1, 1.35, .1], fr: [-.13, 0, -.6, -.1, 1.35, .1], gnd: 1 }),
    .78, pose(STAND, { ...D, hp: [.02, -.82, .24], hr: [1.45, .04, 0], cr: [1.5, .05, 0], hd: [1.3, .8, 0], rp: [-.48, -.1, .34], lp: [.38, -.1, .42], ro: [-1, .3, -.3], lo: [1, .3, -.3], fl: [.16, .05, -.96, 0, 2.6, .1], fr: [-.15, .05, -.98, 0, 2.6, .1], gnd: 1 }),
    1, pose(STAND, { ...D, hp: [.02, -.84, .24], hr: [1.55, .04, 0], cr: [1.57, .05, 0], hd: [1.5, 1.05, 0], rp: [-.5, -.1, .32], lp: [.34, -.1, .46], ro: [-1, .3, -.3], lo: [1, .3, -.3], fl: [.17, .05, -.98, 0, 2.7, .1], fr: [-.16, .05, -1.0, 0, 2.7, .1], gnd: 1 })];
  const supine = { ...D, gnd: 1, hr: [-1.52, 0, 0], cr: [-1.55, .05, 0], hd: [-1.5, .5, 0], fl: [.2, 0, .5, .4, -1.1, .4], fr: [-.16, 0, .56, -.5, -1.15, .3], ro: [-1, 0, -.3], lo: [1, 0, -.3], hp: [0, -.85, -.28] };
  const onBack = (o, br, hands) => [0, pose(R, L0), .14, pose(stag, { hp: [0, -.1, -.22], cr: [-.45, .3, .1], hd: [-.35, .2, .1], br: [0, br * .15, 0] }), .36, pose(STAND, { ...L0, wd: .35, sd: .35, gnd: 1, br: [0, br * .7, 0], hp: [0, -.45, -.32], hr: [-.5, 0, 0], cr: [-.65, .1, .05], hd: [-.4, .2, 0], rp: [-.5, -.05, .22], lp: [.5, -.02, .24], fl: [.17, 0, .16, .2, -.2, .2], fr: [-.17, 0, .2, -.3, -.3, .2] }),
    .56, pose(STAND, { ...supine, ...hands, wd: .85, sd: .85, br: [0, br, 0], hp: [0, -.82, -.34], hr: [-1.15, 0, 0], cr: [-1.2, .05, 0], hd: [-.8, .3, 0], fl: [.2, .1, .5, .3, -.8, .3], fr: [-.17, .14, .52, -.4, -.8, .3] }), .72, pose(STAND, { ...supine, ...hands, ...o, br: [0, br, 0], hd: [-1.65, .45, 0] }), 1, pose(STAND, { ...supine, ...hands, ...o, br: [0, br, 0] })];
  A.die1 = onBack({}, 0, { rp: [-.55, -.1, -.14], lp: [.52, -.1, .02] });
  A.die2 = onBack({ fr: [-.2, 0, .3, -.3, 0, .4], hd: [-1.5, -.6, 0] }, 2.5, { rp: [-.18, -.2, .24], lp: [.5, .2, -.12], lo: [1, .3, -.2] });
  // taken from behind: stiffens, arms half open, then sinks down quietly and rolls on his side
  const grab = { ...L0, hr: [-.1, .05, 0], hd: [-.45, .15, .1], ro: [-1, -.4, -.3], lo: [1, -.4, -.3] };
  A.takedown = [0, pose(R, L0), .1, pose(STAND, { ...grab, hp: [0, .0, -.06], cr: [-.24, .05, .03], rp: [-.36, -.2, .3], lp: [.34, -.14, .34], rd: [-.3, .5, .8], ld: bw ? [.2, .9, .3] : [.7, .1, .7] }), .3, pose(STAND, { ...grab, hp: [0, -.06, -.08], cr: [-.2, .05, .06], hd: [-.3, .1, .2], rp: [-.34, -.34, .24], lp: [.33, -.3, .24], rd: [-.3, -.1, .9], wd: .15, sd: .1 }),
    .55, pose(STAND, { ...D, hp: [0, -.45, -.02], hr: [.06, 0, .04], cr: [.12, .05, .16], hd: [.5, .1, .25], rp: [-.33, -.52, .12], lp: [.32, -.5, .12], fl: [.13, 0, -.58, .1, 1.3, .1], fr: [-.13, 0, -.6, -.1, 1.3, .1], gnd: 1, wd: .7, sd: .7 }),
    .8, pose(STAND, { ...D, hp: [-.08, -.74, .06], hr: [.5, .1, .95], cr: [.55, .1, 1.1], hd: [.7, .1, 1.1], rp: [-.3, -.5, .3], lp: [.1, -.3, .42], fl: [.1, .03, -.62, .1, 1.9, .1], fr: [-.06, 0, -.62, -.1, 1.9, .1], gnd: 1 }),
    1, pose(STAND, { ...D, hp: [-.1, -.84, .1], hr: [.62, .1, 1.4], cr: [.5, .1, 1.5], hd: [.75, .1, 1.5], rp: [-.12, -.45, .46], lp: [-.1, -.2, .48], fl: [.3, .06, -.7, .1, 2.4, .1], fr: [.18, 0, -.62, -.1, 2.4, .1], gnd: 1 })];
  // asleep, sitting on the ground, the head on the chest
  const sleep = pose(STAND, { ...L0, gnd: 1, abs: 1, sd: 1, wd: sp ? 0 : 1, hp: [0, -.84, -.16], hr: [-.2, 0, 0], cr: [.2, .05, .05], hd: [.85, .1, .2], fl: [.15, 0, .3, .15, 0, .25], fr: [-.16, 0, .68, -.3, -1.1, .2], lp: [.16, .5, .16], lo: [1, .2, -.1], ...(sp ? { rp: [-.29, .34, .16], rd: [.02, 1, -.12], plant: 1, ro: [-.8, -.4, -.4] } : { rp: [-.16, .26, .2], ro: [-1, .1, -.4] }) });
  A.sleep = sleep;
  A.wake = [0, sleep, .16, pose(sleep, { cr: [.0, -.2, 0], hd: [-.1, -.4, 0] }), .3, pose(sleep, { cr: [.05, .2, 0], hd: [-.05, .5, 0], ...(sp ? {} : { rp: [-.4, .12, .2] }), lp: [.44, .12, .2] }),
    .58, pose(R, { ...L0, abs: 1, hp: [0, -.46, .0], hr: [.4, 0, 0], cr: [.75, .1, 0], hd: [.1, .1, 0], fl: [.17, 0, .22, .2, 0, .3], fr: [-.17, 0, -.24, -.3, .8, .2], lp: [.44, .3, .32], rp: [-.42, .5, .3], ...(sp ? { rd: [.05, .8, .5], plant: 1 } : { rd: [-.1, .3, .9] }) }), .8, pose(R, { abs: 0, hp: [0, -.2, 0], cr: [.3, -.2, 0] }), 1, R];
  A.block = R; return A;
}
for (const c in CLS) Object.assign(CLS[c], attacks(c), floor(c));
export const HURT = pose(null, { hp: [0, -.07, -.1], hr: [-.12, .2, .05], cr: [-.32, .45, .16], hd: [.2, .3, .15], rp: [-.06, .1, .0], lp: [.08, .06, -.08] }); // differences
export const JOLT = pose(null, { hp: [0, -.05, -.09], hr: [-.05, -.05, 0], cr: [-.2, -.18, .06], hd: [.12, .1, 0], lp: [-.01, .03, -.17], ld: [.05, .35, 0], rp: [-.04, .03, -.08] });

/** where dropped things lie: [x, z, direction x, z] in the body's own ground frame */
export const DROP = { sleepW: [-.42, .3, .25, 1], sleepL: [.72, .12, .1, 1], die0W: [-.78, .35, -.25, 1], die0L: [.72, -.2, .3, 1], die1W: [-.95, .1, -.35, 1], die1L: [.98, .1, .3, 1], takedownW: [-.5, .55, -.5, 1], takedownL: [.75, .2, .2, 1], die2W: [.9, .5, .7, .7], die2L: [-.95, .35, .2, 1] };

// ---------------------------------------------------------------- hands and knees, and the rope
export const CRAWL_TRAVEL = .6, CLIMB_TRAVEL = .6; // metres per cycle of the phase
const cyc = (u, h, duty) => { u -= Math.floor(u); if (u < duty) return lerp(h, -h, u / duty); const s = (u - duty) / (1 - duty); return lerp(-h, h, s * s * (3 - 2 * s)); };
const lift = (u, duty) => { u -= Math.floor(u); return u < duty ? 0 : sin(PI * (u - duty) / (1 - duty)); };
export function crawl(p, t) {
  p.set(STAND); const d = .62, h = CRAWL_TRAVEL * d / 2, a = 2 * PI * t; p[F.abs[0]] = 1;
  put(p, 6, .025 * sin(a), -.485 - .008 * cos(2 * a), -.27); put(p, 9, 1.3, 0, .06 * sin(a)); put(p, 12, 1.4, .0, -.07 * sin(a)); put(p, 15, .42, .1 * sin(a), .04 * sin(a));
  const hand = (i, s, u) => { put(p, i, s * (.21 + .03 * lift(u, d)), .058 + .09 * lift(u, d), .29 + cyc(u, h, d)); put(p, i + 3, s, .15, -.35); put(p, i + 6, -s * .25, .1, 1); }, foot = (i, s, u) => { put(p, i, s * .12, .035 * lift(u, d), -.27 - .42 - .2 + cyc(u, h, d)); put(p, i + 3, 0, 1.4, .06); };
  hand(42, 1, t); hand(30, -1, t + .5); foot(24, -1, t + .06); foot(18, 1, t + .56);
}
export function climb(p, t) { // rope through x = 0, z = 0 of the root; body hangs behind it
  p.set(STAND); const d = .64, h = CLIMB_TRAVEL * d / 2, a = 2 * PI * t; p[F.abs[0]] = 1;
  put(p, 6, .03 * sin(a), -.06 + .02 * cos(2 * a), -.3); put(p, 9, -.12, .06 * sin(a), .05 * sin(a)); put(p, 12, .05, .1 * sin(a), .07 * sin(a)); put(p, 15, .3, .25, 0);
  const hand = (i, s, u) => { const f = lift(u, d); put(p, i, s * (.012 + .07 * f), 1.63 - cyc(u, h, d), -.012 - .07 * f); put(p, i + 3, s, -.7, -.35); put(p, i + 6, -s * .12, 1, .1); }, foot = (i, s, u) => { const f = lift(u, d); put(p, i, s * (.05 + .05 * f), .1 - .5 * cyc(u, h, d), -.12 - .05 * f); put(p, i + 3, s * .35, .35, .9); };
  hand(42, 1, t); hand(30, -1, t + .5); foot(24, -1, t + .1); foot(18, 1, t + .6);
}

// ---------------------------------------------------------------- one foot of the gait; the planted foot moves back exactly as fast as the body goes forward
export function foot(p, i, u, duty, travel, side, yaw, up, run, mx, mz, w) {
  u -= Math.floor(u); const f0 = lerp(.36, .3, run) * travel / .85 * (mz < -.3 ? 1.35 : 1), back = f0 - travel, hi = lerp(.75, 1, run), lo = -.3 * (1 - run * .6); let along, y = 0, pt;
  if (u < duty) { const s = u / duty; along = lerp(f0, back, s); pt = lo * Math.max(0, 1 - s / .16) + hi * smooth((s - .5) / .5); }
  else { const s = (u - duty) / (1 - duty); along = lerp(back, f0, s * s * (3 - 2 * s)); y = up * sin(PI * s ** .8); pt = lerp(hi, lo, smooth(s * 1.05)) + run * .35 * sin(PI * Math.min(1, s * 1.6)); }
  if (mz < -.3) pt = Math.max(0, pt) * .35; else pt *= .35 + .65 * Math.abs(mz);
  const st = lerp(.12, .065, run); p[i] = lerp(p[i], side * st + mx * along, w); p[i + 1] = lerp(p[i + 1], y, w); p[i + 2] = lerp(p[i + 2], mz * along - .02, w); p[i + 3] = lerp(p[i + 3], yaw + side * .1, w); p[i + 4] = lerp(p[i + 4], pt, w); p[i + 5] = lerp(p[i + 5], .08, w);
}
