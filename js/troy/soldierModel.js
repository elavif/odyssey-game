// Greek and Trojan warriors: one skinned mesh each, posed procedurally. Geometry: soldierModel-geo.js, poses: soldierModel-poses.js.
import * as THREE from 'three';
import { clamp, damp, lerp, smooth, wrapAngle } from '../core/physics.js';
import { B, BIND, BIND_CLOAK, DIM, VARIANTS, soldierGeometry, torchGeometry } from './soldierModel-geo.js';
import { CLS, CRAWL_TRAVEL, CLIMB_TRAVEL, DROP, F, HURT, JOLT, NP, STAND, climb, crawl, foot, mix, pose, put, sample } from './soldierModel-poses.js';

export { CRAWL_TRAVEL, CLIMB_TRAVEL }; // metres of travel per cycle of 'crawl' and 'climb'
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion();
const { PI, sin, cos, abs, max, min, sqrt, hypot, exp } = Math;
const { UA, FA, HA, TH, SN, ANK, SX, SY, SPEAR, BRACE, PULL, ARROW, CK } = DIM;
const FULL = new Set(['fall', 'downed', 'rise', 'die', 'sleep', 'wake', 'crawl', 'climb']); // the whole body is taken by the action
const BLEND = { die: .14, fall: .1, flinch: .06, block: .05, wake: .1, crawl: .3, climb: .3, sleep: .3 };

// ---------------------------------------------------------------- one material for all; colour alpha = metal; a small own light keeps the colours of the sides readable at night
export function patchSoldierMaterial(s) {
  s.fragmentShader = s.fragmentShader.replace('#include <roughnessmap_fragment>', 'float mtl = step(.75, vColor.a), flm = step(.25, vColor.a) * (1. - mtl); float roughnessFactor = mix(.86, .38, mtl);').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = mtl * .4;').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * (.075 + 3.2 * flm);');
}
export function makeMaterial() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 1, metalness: 1 }); m.onBeforeCompile = patchSoldierMaterial;
  m.customProgramCacheKey = () => 'troy-soldier'; return m;
}
let shared = null; const material = () => shared || (shared = makeMaterial());

const _x = V(), _z = V(), M4 = new THREE.Matrix4();
function basisQ(out, y, xRef) { _x.copy(xRef).addScaledVector(y, -xRef.dot(y)); if (_x.lengthSq() < 1e-5) _x.set(y.y, -y.x, .01); _x.normalize(); _z.crossVectors(_x, y); return out.setFromRotationMatrix(M4.makeBasis(_x, y, _z)); }
function faceQ(out, n, up) { _x.crossVectors(up, n); if (_x.lengthSq() < 1e-4) _x.set(1, 0, 0).addScaledVector(n, -n.x); _x.normalize(); _z.crossVectors(n, _x); return out.setFromRotationMatrix(M4.makeBasis(_x, _z, n)); }

// scratch shared by all soldiers (each solve runs to its end)
const E = new THREE.Euler(), qH = Q(), qS = Q(), qC = Q(), qN = Q(), qHd = Q(), q1 = Q(), q2 = Q(), qR = Q(), qI = Q(), v1 = V(), v2 = V(), v3 = V(), v4 = V(), hipP = V(), spP = V(), chP = V(), nkP = V(), hdP = V(), CC = V();
const dir = V(), pp = V(), fd = V(), end = V(), bx = V(), by = V(), bz = V(), tp = V(), UP = V(0, 1, 0), ONE = V(1, 1, 1), wd = V();
const base = new Float32Array(NP), act = new Float32Array(NP), tmp = new Float32Array(NP);
const vec = (o, p, i) => o.set(p[i], p[i + 1], p[i + 2]);
const eul = (q, p, i) => q.setFromEuler(E.set(p[i], p[i + 1], p[i + 2], 'XYZ'));
function segQ(out, from, to, pole, sgn) { by.subVectors(from, to).normalize(); bz.copy(pole).addScaledVector(by, -pole.dot(by)).multiplyScalar(sgn).normalize(); bx.crossVectors(by, bz); return out.setFromRotationMatrix(M4.makeBasis(bx, by, bz)); }
function limb(S, T, pole, l1, l2, outMid, outEnd) {
  dir.subVectors(T, S); const L = clamp(dir.length(), .12, l1 + l2 - .0015); dir.normalize(); pp.copy(pole).addScaledVector(dir, -pole.dot(dir)); if (pp.lengthSq() < 1e-4) pp.set(0, -.3, -1).addScaledVector(dir, dir.z + .3 * dir.y); pp.normalize();
  const a = (l1 * l1 - l2 * l2 + L * L) / (2 * L), h = sqrt(max(0, l1 * l1 - a * a)); outMid.copy(S).addScaledVector(dir, a).addScaledVector(pp, h); outEnd.copy(S).addScaledVector(dir, L);
}
const SCAB = { p: V(.205, -.02, .04), q: basisQ(Q(), V(.12, -.86, -.5).normalize(), V(1, .1, .05)) };
const STOW = { shield: { p: V(0, .0, -.2), q: faceQ(Q(), V(0, .06, -1).normalize(), UP) }, bow: { p: V(.05, .02, -.27), q: basisQ(Q(), V(.6, .8, .03).normalize(), V(0, 0, -1)) } };

const inverses = new Map();
const HIT = [['head', .175], ['torso', .25], ['torso', .235], ['legL', .16], ['legL', .14], ['legR', .16], ['legR', .14]];
let counter = 0;

export function createSoldierModel({ faction = 'trojan', role = 'spearman', seed = 1 } = {}) {
  if (!VARIANTS[role]) role = 'spearman';
  let h = Math.imul((Math.floor(seed) || 0) + 0x9e37, 0x85ebca6b) >>> 0; h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0; h = (h ^ (h >>> 16)) >>> 0;
  const { geometry, look, triangles } = soldierGeometry(faction, role, (abs(Math.floor(seed) || 0)) % VARIANTS[role]), boss = role === 'deiphobus', named = boss || role === 'menelaus';
  const size = boss ? 1.98 / 1.85 : role === 'menelaus' ? 1.03 : role === 'captain' ? 1.035 : .97 + .05 * ((h >>> 8 & 255) / 255), height = 1.85 * size;
  const cls = look.weapon === 'spear' ? 'spear' : look.bow ? 'bow' : 'sword', P = CLS[cls], dieOwn = 'die' + (h % 3), kneels = named || role === 'captain' || cls === 'bow' || (h >>> 4) % 3 !== 0;
  const root = new THREE.Group(), scaler = new THREE.Group(), body = new THREE.Group(); root.add(scaler); scaler.add(body); scaler.scale.setScalar(size); root.name = `${faction} ${role}`;
  const bind = look.bow ? [...BIND, [0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]] : look.cloak ? [...BIND, ...BIND_CLOAK] : BIND, bones = bind.map(p => { const b = new THREE.Bone(); b.position.set(...p); body.add(b); return b; });
  const ik = look.bow ? 'b' : look.cloak ? 'c' : 'n'; if (!inverses.has(ik)) inverses.set(ik, bind.map(p => new THREE.Matrix4().makeTranslation(-p[0], -p[1], -p[2])));
  const skeleton = new THREE.Skeleton(bones, inverses.get(ik)), mesh = new THREE.SkinnedMesh(geometry, material()); mesh.bind(skeleton, new THREE.Matrix4()); mesh.boundingSphere = new THREE.Sphere(V(0, 1.1, 0), 2.7); mesh.castShadow = mesh.receiveShadow = true; body.add(mesh);
  let dieKey = dieOwn, torchOn = false, torchW = 0, torchMesh = null, torchQ = null, sneakS = 0, searchS = 0, lookS = 0, rallyS = 0;
  let own = null; // flash material, made on the first hit

  let stride = 1, first = true, prevKey = '', prevT = 0, invT = 1, invLen = .15, phase = (h >>> 16 & 255) / 256, sp = 0, mvx = 0, mvz = 1, alertS = 1, guardS = 0, pitchS = 0, drawS = 0, aimW = 0, breath = (h >>> 3 & 255) / 40, yawRate = 0, yawPrev = 0, held = true, heldW = 1, swordOut = look.bow ? 0 : 1, still = false, turnW = 0;
  const cur = new Float32Array(STAND), off = new Float32Array(NP), hold = ((h >>> 20 & 255) / 255 - .5), muzzle = V(0, 1.4, .6);
  const J = { sL: V(), sR: V(), eL: V(), eR: V(), wL: V(), wR: V(), gL: V(), gR: V(), hL: V(), hR: V(), kL: V(), kR: V(), aL: V(), aR: V() };
  const hitSpheres = HIT.map(([part, r]) => ({ part, center: V(), r: r * size })), local = HIT.map(() => V());
  const wq = Q(), lq = Q();
  let lod = 0;

  function arm(S, el, wr, gp, i, target, pole, axis) {
    limb(S, target, pole, UA, FA + HA, el, end); fd.subVectors(end, el).normalize();
    for (let k = lod ? 1 : 0; k < 2; k++) { v3.copy(fd).addScaledVector(axis, -fd.dot(axis) * .62); if (v3.lengthSq() < .02) v3.copy(fd); v3.normalize(); tp.copy(target).addScaledVector(v3, -HA); limb(S, tp, pole, UA, FA, el, wr); fd.subVectors(wr, el).normalize(); }
    segQ(bones[i].quaternion, S, el, pp, -1); segQ(bones[i + 1].quaternion, el, wr, pp, -1); bones[i].position.copy(S); bones[i + 1].position.copy(el); bones[i + 2].position.copy(wr); gp.copy(wr).addScaledVector(v3, HA);
    by.copy(v3).negate(); bz.copy(axis).addScaledVector(by, -axis.dot(by)); if (bz.lengthSq() < 1e-4) bz.set(0, 0, 1).addScaledVector(by, -by.z); bz.normalize(); bx.crossVectors(by, bz); bones[i + 2].quaternion.setFromRotationMatrix(M4.makeBasis(bx, by, bz));
  }
  function leg(p, i, sx, b, S, kn, an) {
    const yaw = p[i + 3], pt = p[i + 4], piv = pt > 0 ? .178 : -.06, c = cos(pt), sn = sin(pt), ay = ANK * c + piv * sn, az = ANK * sn - piv * c + piv; S.set(sx * .1, -.025, 0).applyQuaternion(qH).add(hipP);
    v1.set(p[i] + sin(yaw) * az, p[i + 1] + ay, p[i + 2] + cos(yaw) * az); v2.set(sin(yaw), 0, cos(yaw)).multiplyScalar(.7).add(v3.set(sx * p[i + 5], 0, 1).applyQuaternion(qH)); limb(S, v1, v2, TH, SN, kn, an);
    segQ(bones[b].quaternion, S, kn, pp, 1); segQ(bones[b + 1].quaternion, kn, an, pp, 1); bones[b].position.copy(S); bones[b + 1].position.copy(kn); bones[b + 2].position.copy(an); bones[b + 2].quaternion.setFromEuler(E.set(pt, yaw, 0, 'YXZ'));
  }
  let lowest = 9; const low = (P, r) => { lowest = min(lowest, v1.copy(P).applyQuaternion(body.quaternion).y + body.position.y - r); };
  const footLow = b => { low(v2.set(0, -ANK, .17).applyQuaternion(b.quaternion).add(b.position), .0); low(v2.set(0, -ANK, -.06).applyQuaternion(b.quaternion).add(b.position), .0); };
  const setB = (i, pos, q) => { bones[i].position.copy(pos); bones[i].quaternion.copy(q); };
  /** move a bone toward its place on the ground; w = how far it has got */
  function dropTo(bone, d, i, y, w, shield) {
    if (w <= .001) return; w = min(1, w); q1.copy(body.quaternion).invert(); v1.set(d[i], y, d[i + 1]).sub(body.position).applyQuaternion(q1);
    if (shield) faceQ(q2, UP, v2.set(d[i + 2], 0, d[i + 3]).normalize()); else basisQ(q2, v2.set(d[i + 2], 0, d[i + 3]).normalize(), UP); q2.premultiply(q1); bone.position.lerp(v1, w); bone.quaternion.slerp(q2, w);
  }

  function solve(p, dt, action) {
    eul(qH, p, 9); eul(qC, p, 12); eul(qHd, p, 15); qS.slerpQuaternions(qH, qC, .5);
    vec(hipP, p, 6); hipP.y += .98; spP.set(0, .14, 0).applyQuaternion(qH).add(hipP); chP.set(0, .16, 0).applyQuaternion(qS).add(spP); nkP.set(0, .22, 0).applyQuaternion(qC).add(chP); qN.slerpQuaternions(qC, qHd, .5); hdP.set(0, .1, .01).applyQuaternion(qN).add(nkP); CC.set(0, SY, 0).applyQuaternion(qC).add(chP);
    setB(0, hipP, qH); setB(1, spP, qS); setB(2, chP, qC); setB(3, nkP, qN); setB(4, hdP, qHd);
    const ab = 1 - clamp(p[61], 0, 1), sho = (S, sx, i) => { const y = p[i + 1] - (1 - ab) * CC.y, rise = clamp((y + .1) * .11, 0, .05); S.set(sx * (SX - rise * .4), SY + rise, 0).applyQuaternion(qC).add(chP); S.z += clamp((p[i + 2] - (1 - ab) * CC.z) * .06, -.02, .04); }; sho(J.sL, 1, 42); sho(J.sR, -1, 30);
    // whole body and resting on the ground are needed before the hands only for the planted spear, so limbs first
    leg(p, 18, 1, B.thighL, J.hL, J.kL, J.aL); leg(p, 24, -1, B.thighR, J.hR, J.kR, J.aR);
    // left arm: shield or bow
    vec(v4, p, 42).addScaledVector(CC, ab); vec(wd, p, 48).normalize(); const pull = clamp(p[57], 0, 1.05), lb = bones[B.left];
    if (look.bow || torchW > .5) { const tw = smooth(torchW); if (tw) { const gone = clamp(p[60], 0, 1); v3.set(.3 + .02 * sin(breath), -.06, .36).add(CC); v4.lerp(v3, tw * (1 - gone) * (action === 'sleep' ? 0 : 1)); wd.lerp(v3.set(.16, 1, .12), tw).normalize(); } arm(J.sL, J.eL, J.wL, J.gL, B.armL, v4, vec(v2, p, 45), wd); basisQ(lq, wd, vec(v1, p, 51)); lb.position.copy(J.gL); lb.quaternion.copy(lq); }
    else { // the forearm lies behind the shield, the grip axis along its plane
      const n = wd, ax = tp.copy(UP).addScaledVector(n, -n.y); if (ax.lengthSq() < .02) ax.set(0, 0, 1).addScaledVector(n, -n.z); const axn = end.copy(ax).normalize(), nx = n.x, ny = n.y, nz = n.z; v1.copy(axn); by.copy(v1);
      const gx = v1.x, gy = v1.y, gz = v1.z; armAxis.set(gx, gy, gz); arm(J.sL, J.eL, J.wL, J.gL, B.armL, v4, vec(v2, p, 45), armAxis); n.set(nx, ny, nz);
      v1.subVectors(J.eL, J.gL); const d = v1.dot(n); if (d > 0) { n.addScaledVector(v1.normalize(), -.9 * v1.dot(n)).normalize(); v1.subVectors(J.eL, J.gL); } v1.addScaledVector(n, -v1.dot(n)); lb.position.copy(J.gL).addScaledVector(v1, .4).addScaledVector(n, .055); faceQ(lb.quaternion, n, UP);
    }
    // right arm and weapon
    vec(v4, p, 30).addScaledVector(CC, ab); const wb = bones[B.wpn]; vec(wd, p, 36).normalize();
    if (look.bow) { const w = clamp(p[56], 0, 1); if (w > 0) { v3.set(0, 0, -BRACE - PULL * pull - .01).applyQuaternion(lq).add(J.gL); v4.lerp(v3, w); } }
    rAxis.copy(wd); arm(J.sR, J.eR, J.wR, J.gR, B.armR, v4, vec(v2, p, 33), rAxis); basisQ(wq, rAxis, vec(v1, p, 39));
    // body transform
    vec(body.position, p, 0); eul(body.quaternion, p, 3); const g = clamp(p[58], 0, 1);
    if (g > 0) { lowest = 9; low(hipP, .13); low(chP, .14); low(nkP, .1); low(v2.set(0, .13, 0).applyQuaternion(qHd).add(hdP), .13); low(J.eL, .05); low(J.eR, .05); low(J.gL, .045); low(J.gR, .045); low(J.kL, .06); low(J.kR, .06); footLow(bones[B.footL]); footLow(bones[B.footR]); body.position.y -= lowest * g; }
    let grip = p[54]; const pl = clamp(p[55], 0, 1); if (pl > 0 && look.weapon === 'spear') grip = lerp(grip, (J.gR.y + body.position.y) / max(.3, rAxis.y) - SPEAR, pl);
    wb.position.copy(J.gR).addScaledVector(rAxis, -grip); wb.quaternion.copy(wq); wb.scale.setScalar(1);
    const inHand = heldW * swordOut, dr = DROP[action === 'die' ? dieKey + 'W' : 'sleepW'], dl = DROP[action === 'die' ? dieKey + 'L' : 'sleepL'];
    if (look.weapon === 'sword') { // the sword goes to the scabbard when it is not in the hand
      const sb = bones[B.scab]; q1.setFromAxisAngle(v1.set(1, 0, 0), clamp((.92 - hipP.y) * 2.1, 0, .95) * max(0, cos(p[9])) - .53 * smooth(abs(sin(p[9])) * 1.4 - .4) + .06 * smooth(sp / 3) * sin(phase * 2 * PI)); sb.quaternion.multiplyQuaternions(qH, q1); sb.position.copy(SCAB.p).applyQuaternion(qH).add(hipP); sb.quaternion.multiply(SCAB.q); { v1.copy(UP).applyQuaternion(sb.quaternion); const lo = (.04 - body.position.y - sb.position.y) / .8; if (v1.y < lo) { v2.copy(v1); v2.y = min(.9, lo); const f = sqrt((1 - v2.y * v2.y) / max(1e-4, v1.x * v1.x + v1.z * v1.z)); v2.x *= f; v2.z *= f; sb.quaternion.premultiply(q1.setFromUnitVectors(v1, v2)); } }
      if (inHand < 1) { const w = smooth(inHand); wb.position.lerpVectors(sb.position, wb.position, w); wb.quaternion.slerpQuaternions(sb.quaternion, wq, w); }
      dropTo(wb, dr, 0, .035, smooth(p[59]) * smooth(inHand), false);
    } else { bones[B.scab].position.copy(hipP); if (heldW < .5) wb.scale.setScalar(1e-4); dropTo(wb, dr, 0, .03, smooth(p[59]), false); }
    if (torchMesh) { torchMesh.visible = torchW > .5 && heldW > .5; if (torchMesh.visible) { torchMesh.position.copy(J.gL); torchMesh.quaternion.copy(basisQ(q2, wT.copy(UP).applyQuaternion(lq), X1)); torchMesh.quaternion.multiply(q1.setFromAxisAngle(UP, Math.floor(breath * 9) * 2.4)); dropTo(torchMesh, dl, 0, .05, smooth(p[60]), false); } }
    const hl = heldW * (1 - torchW); if (hl < 1) { const st = look.bow ? STOW.bow : STOW.shield, w = smooth(hl); v1.copy(st.p); if (look.cloak) v1.z -= .05; v1.applyQuaternion(qC).add(chP); q1.multiplyQuaternions(qC, st.q); lb.position.lerpVectors(v1, lb.position, w); lb.quaternion.slerpQuaternions(q1, lb.quaternion, w); }
    dropTo(lb, dl, 0, look.bow ? .03 : .02, smooth(p[60]) * hl, !look.bow);
    if (look.bow) { // limbs bend back about the grip, the string follows the hand
      const w = clamp(p[56], 0, 1) * pull, U = bones[B.bowU], D = bones[B.bowD], S = bones[B.str], A = bones[B.arrow]; U.position.copy(lb.position); D.position.copy(lb.position);
      q1.setFromAxisAngle(v1.set(1, 0, 0), -.36 * w); U.quaternion.multiplyQuaternions(lb.quaternion, q1); q1.setFromAxisAngle(v1, .36 * w); D.quaternion.multiplyQuaternions(lb.quaternion, q1);
      S.quaternion.copy(lb.quaternion); S.position.set(0, 0, -PULL * w).applyQuaternion(lb.quaternion).add(lb.position);
      A.quaternion.setFromAxisAngle(v1.set(1, 0, 0), PI / 2).premultiply(lb.quaternion); A.position.set(.012, .02, -BRACE - PULL * w).applyQuaternion(lb.quaternion).add(lb.position); A.scale.setScalar(arrowOn ? 1 : 1e-4); muzzle.set(0, .02, ARROW - BRACE - PULL * w).applyQuaternion(lb.quaternion).add(lb.position);
    } else muzzle.set(0, look.weapon === 'spear' ? SPEAR : .78, 0).applyQuaternion(wb.quaternion).add(wb.position);
    // centres for the hit test, in the body's space
    local[0].set(0, .12, .01).applyQuaternion(qHd).add(hdP); local[1].set(0, .09, 0).applyQuaternion(qC).add(chP); local[2].set(0, .04, 0).applyQuaternion(qH).add(hipP); local[3].lerpVectors(J.hL, J.kL, .62); local[4].lerpVectors(J.kL, J.aL, .55); local[5].lerpVectors(J.hR, J.kR, .62); local[6].lerpVectors(J.kR, J.aR, .55);
    if (look.cloak) cloakStep(dt);
  }
  const armAxis = V(), rAxis = V(), V1 = V(), V2 = V(), wT = V(), X1 = V(1, 0, 0); let arrowOn = false;

  // ---- cloak: three links hanging from the shoulders, in world space
  const C = look.cloak ? [V(), V(), V(), V()] : null, CO = look.cloak ? [V(), V(), V(), V()] : null, qB = Q(), qW = Q(), wPos = V(), mW = new THREE.Matrix4(); let cReady = false, cTime = 0;
  function cloakStep(dt) {
    const pin = v4.set(0, BIND_CLOAK[0][1] - 1.28, BIND_CLOAK[0][2]).applyQuaternion(qC).add(chP);
    root.updateWorldMatrix(true, false); mW.multiplyMatrices(root.matrixWorld, M4.compose(v1.copy(body.position).multiplyScalar(size), body.quaternion, v2.setScalar(size)));
    const W = v => v.applyMatrix4(mW), L = CK * size, ground = root.matrixWorld.elements[13] + .06;
    W(C[0].copy(pin)); const n = dt > 0 ? (dt > .02 ? 2 : 1) : 0, q = qW.setFromRotationMatrix(M4.extractRotation(mW));
    const dn = [V1.set(0, -1, 0).applyQuaternion(qC).applyQuaternion(q), V2.set(0, -1, 0).applyQuaternion(qH).applyQuaternion(q)], bk = [v1.set(0, 0, -1).applyQuaternion(qC).applyQuaternion(q), v2.set(0, 0, -1).applyQuaternion(qH).applyQuaternion(q)];
    if (!cReady || C[1].distanceToSquared(C[0]) > 1.2) { for (let i = 1; i < 4; i++) { C[i].copy(C[i - 1]); C[i].y -= L; C[i].addScaledVector(bk[1], .03); CO[i].copy(C[i]); } cReady = true; }
    if (!lod || dt === 0) for (let s = 0; s < max(1, n); s++) {
      const hh = n ? dt / n : 0; cTime += hh; const drag = exp(-3.2 * hh);
      if (hh) for (let i = 1; i < 4; i++) { v3.subVectors(C[i], CO[i]).multiplyScalar(drag); if (v3.lengthSq() > .2) v3.setLength(.44); CO[i].copy(C[i]); C[i].add(v3); C[i].y -= 13 * hh * hh; C[i].addScaledVector(bk[1], (.5 + .5 * sin(cTime * 1.7 + i + h % 7)) * .9 * hh * hh); }
      for (let it = 0; it < 2; it++) for (let i = 1; i < 4; i++) {
        v3.subVectors(C[i], C[i - 1]); const l = v3.length() || 1e-4; C[i].copy(C[i - 1]).addScaledVector(v3, L / l);
        { const N = i === 1 ? dn[0] : dn[1], a = v3.subVectors(C[i], C[i - 1]).dot(N); if (a < .62 * L) { v3.addScaledVector(N, -a); const m = v3.length() || 1e-4; C[i].copy(C[i - 1]).addScaledVector(N, .62 * L).addScaledVector(v3, .785 * L / m * min(1, m / (.2 * L))); } }
        // stay behind the back, the hips and the legs
        const N = i === 1 ? bk[0] : bk[1]; tp.copy(i === 1 ? chP : hipP); W(tp); let need = (i === 1 ? .15 : .19) * size; if (i > 1) { for (const k of i === 2 ? [J.kL, J.kR] : [J.kL, J.kR, J.aL, J.aR]) { W(end.copy(k)); const a = end.sub(tp).dot(N) + .11; if (a > need && a < .75) need = min(a, .6); } }
        const d = v3.subVectors(C[i], tp).dot(N); if (d < need) C[i].addScaledVector(N, need - d); if (C[i].y < ground) C[i].y = ground;
      }
    } else for (let i = 1; i < 4; i++) { C[i].copy(C[i - 1]).addScaledVector(bk[1], .06 + .02 * i * sp * .4); C[i].y -= L * .97; if (C[i].y < ground) C[i].y = ground; CO[i].copy(C[i]); }
    // back into the body's space, bones along the links
    M4.copy(mW).invert(); for (let i = 0; i < 4; i++) cl[i].copy(C[i]).applyMatrix4(M4); v2.set(1, 0, 0).applyQuaternion(qB.slerpQuaternions(qC, qH, .5));
    for (let i = 0; i < 3; i++) { const b = bones[B.ck + i]; v1.subVectors(cl[i], cl[i + 1]).normalize(); basisQ(b.quaternion, v1, v2); b.position.copy(cl[i]); }
  }
  const cl = [V(), V(), V(), V()];

  function aimPose(q, P, e, d) { // bow raised; e 0..1 raise to anchor, d = pull
    const c = cos(P), s = sin(P), len = lerp(.5, .7, e), ax = lerp(-.0, -.06, e), ay = .12, az = .08 - P * .05;
    put(q, 12, .06 - P * .42, lerp(-.75, -1.12, e), 0); put(q, 15, -P * .65, .05, lerp(.02, .1, e)); put(q, 42, ax, ay + s * len + max(0, P) * .02, az + c * len); put(q, 45, .8, -.55, .1); put(q, 48, -.1, c, -s); put(q, 51, 1, .1 * c, 0); put(q, 30, ax, ay, az); put(q, 33, -1, .12 - P * .3, -.35); put(q, 36, .1, c, -s + .15); q[56] = 1; q[57] = d; q[55] = 0; q[61] = 0;
  }

  function animate(s, dt) {
    dt = max(0, dt || 0); lod = s.lod ? 1 : 0; const action = s.action || null, t = clamp(s.t || 0, 0, 1), full = action !== null && FULL.has(action);
    if (action === 'die' && t >= 1 && prevT >= 1 && prevKey === 'die' && invT >= 1 && still) return; // the dead lie still
    const inHands = held && action !== 'crawl' && action !== 'climb'; heldW = first ? (inHands ? 1 : 0) : clamp(heldW + (inHands ? dt : -dt) / .25, 0, 1);
    let mx = s.moveX || 0, mz = s.moveZ || 0; const m = hypot(mx, mz), speed = s.speed ?? m;
    if (m > .05) { mvx = damp(mvx, mx / m, 12, dt); mvz = damp(mvz, mz / m, 12, dt); } else if (speed > .05) { mvx = damp(mvx, 0, 12, dt); mvz = damp(mvz, 1, 12, dt); }
    const ml = hypot(mvx, mvz) || 1; mx = mvx / ml; mz = mvz / ml; sp = first ? speed : damp(sp, speed, 16, dt); const v = sp / size, moving = full ? 0 : smooth(v / .8), run = smooth((v - 2.4) / 2.2);
    const turn = s.turn || 0; yawRate = damp(yawRate, turn, 8, dt); turnW = damp(turnW, abs(turn) > .6 ? 1 : 0, 8, dt);
    alertS = first ? s.alert ?? 1 : damp(alertS, s.alert ?? 1, 5, dt); guardS = first ? s.guard || 0 : damp(guardS, s.guard || 0, 12, dt); pitchS = first ? s.aimPitch || 0 : damp(pitchS, s.aimPitch || 0, 14, dt); breath += dt * (1.4 + run * 2);
    sneakS = first ? s.sneak || 0 : damp(sneakS, s.sneak || 0, 8, dt); searchS = first ? s.search || 0 : damp(searchS, action ? 0 : s.search || 0, 5, dt); lookS = first ? s.lookX || 0 : damp(lookS, action ? 0 : clamp(s.lookX || 0, -1.3, 1.3), 6, dt); rallyS = first ? s.rally || 0 : damp(rallyS, s.rally || 0, 6, dt); torchW = first ? (torchOn ? 1 : 0) : clamp(torchW + (torchOn ? dt : -dt) / .3, 0, 1);
    if (action !== 'die') dieKey = dieOwn; else if (prevKey !== 'die') dieKey = s.dieKind === 'takedown' ? 'takedown' : dieOwn;
    const al = smooth(alertS), gu = smooth(guardS) * al, aim = look.bow && !action && s.draw > 0; aimW = damp(aimW, aim ? 1 : 0, 12, dt); if (aim) drawS = damp(drawS, s.draw, 25, dt); arrowOn = false;
    const wantSword = look.bow ? (action === 'slash' || action === 'heavy' || action === 'thrust' || action === 'bash') && t < .92 : true; swordOut = clamp(swordOut + (wantSword ? dt : -dt) / .2, 0, 1); if (first && !look.bow) swordOut = 1;
    let p = base;
    if (full && action !== 'wake' && action !== 'rise') p.set(STAND); else { // standing
      const br = sin(breath), sway = sin(breath * .43 + h % 5); p.set(P.relax); mix(p, P.ready, al); if (gu > .001) mix(p, P.guard, gu);
      p[12] += .02 * br; p[31] += .01 * br; p[43] += .008 * sin(breath - .6); p[7] += .004 * br - al * .01 * (.5 + .5 * sin(breath * 1.6)); p[6] += .016 * sway * (1 - al); p[11] += .02 * sway * (1 - al); p[13] += .06 * hold; p[16] += (.22 * sin(breath * .31 + h % 9) + .1 * hold) * (1 - al); p[15] += .05 * hold;
    }
    const wT = turnW * (1 - moving) * (full ? 0 : 1); if (wT > .01) { if (moving < .3) phase = (phase + dt * clamp(abs(yawRate) * .45, .9, 2.2)) % 1; for (const [i, u] of [[24, phase], [18, phase + .5]]) { const f = max(0, sin(2 * PI * u)); p[i + 1] += .07 * f * wT; p[i + 4] += .25 * f * wT; } }
    if (moving > .001) {
      const duty = v < 3 ? lerp(.64, .5, clamp((v - 1) / 2, 0, 1)) : lerp(.5, .34, clamp((v - 3) / 3, 0, 1)), travel = lerp(.85, mz < 0 ? .62 : .85, abs(mz)) * lerp(1, .72, abs(mx)) * clamp(.42 + v * .26, .4, 1); stride = travel / duty; phase = (phase + v * dt / stride) % 1;
      let hy = Math.atan2(mx, mz); if (hy > PI / 2 + .2) hy -= PI; else if (hy < -PI / 2 - .2) hy += PI; hy = clamp(hy, -.8, .8) * lerp(.55, 1, run); const c1 = cos(2 * PI * phase), bob = lerp(.016, -.04, smooth((v - 2.4) / 2)) * cos(4 * PI * (phase - duty / 2)), up = lerp(.09, .3, run) * lerp(.6, 1, abs(mz)), fw = .5 + .5 * mz;
      foot(p, 24, phase, duty, travel, -1, hy, up, run * fw, mx, mz, moving); foot(p, 18, phase + .5, duty, travel, 1, hy, up, run * fw, mx, mz, moving);
      const lean = .03 + .17 * run, bank = clamp(-yawRate * v * .012, -.25, .25), fight = al * (1 - run); tmp.set(p);
      put(tmp, 6, 0, -lerp(.045, .07, run) - .03 * fight + bob, 0); put(tmp, 9, lean * .7 * mz + .03, hy * .8 + .15 * c1, bank * .6 + .035 * sin(2 * PI * phase) - lean * .3 * mx); put(tmp, 12, lean * mz + .04 + .03 * run * cos(4 * PI * phase), lerp(hy * .3 - .2 * c1, -.35 - .06 * c1, fight), bank - lean * .4 * mx); put(tmp, 15, .03 + lean * .2, clamp(yawRate * .08, -.4, .4), bank * .3); mix(p, tmp, moving, 6, 18);
      const calm = (1 - fight) * moving, a = -c1; tmp.set(p); tmp[55] = 0; // arms swing with what they carry
      if (cls === 'spear') { put(tmp, 30, -.34, lerp(-.42, -.36, run) + .03 * a, .08 + (.1 + .08 * run) * a); put(tmp, 33, -.7, -.3, -1); put(tmp, 36, .05, lerp(.5, .1, max(run, al)) + .04 * a, 1); tmp[54] = -.02; } else if (cls === 'sword') { put(tmp, 30, -.33, lerp(-.52, -.34 + .1 * a, run), lerp(.06 + .16 * a, .12 + .22 * a, run)); put(tmp, 33, -.5, -.4, -1); put(tmp, 36, -.2, lerp(-.5, .5 + .2 * a, run), .8); } else { put(tmp, 30, -.29, lerp(-.52, -.34 + .1 * a, run), lerp(.06 + .2 * a, .1 + .25 * a, run)); put(tmp, 33, -.5, -.5, -1); }
      if (look.bow) { put(tmp, 42, .36, -.44 - .02 * a, .16 - .1 * a); put(tmp, 48, .1, lerp(.8, .5, run), lerp(.6, .9, run)); put(tmp, 51, 1, -.1, -.1); } else { put(tmp, 42, lerp(.36, .3, run), lerp(-.46, -.24, run), lerp(.12, .26, run) - .07 * a); put(tmp, 48, lerp(1, .75, run), .08, lerp(.25, .7, run)); put(tmp, 45, .7, -.7, -.5); }
      if (gu > 0 && !look.bow) for (let i = 42; i < 51; i++) tmp[i] = lerp(tmp[i], P.guard[i], gu * .85); mix(p, tmp, calm, 30, 62); p[31] += .014 * c1 * fight * moving; p[43] -= .014 * c1 * fight * moving;
    }
    if (!full && sneakS > .002) { // bent low: knees deep, back rounded, weapon and shield close
      const k = sneakS, bp = 1 - .35 * moving; tmp.set(p); tmp[7] -= .3 * bp; tmp[8] -= .05; tmp[9] = .32; tmp[12] = .72 + .02 * sin(breath); tmp[13] *= .5; tmp[14] *= .5; tmp[15] = .12; if (moving < 1) { mix(tmp, P.ready, (1 - moving) * .999, 18, 30); tmp[23] = tmp[29] = .35; }
      if (cls === 'spear') { put(tmp, 30, -.35, -.34, .06); put(tmp, 36, .03, .1, 1); tmp[54] = -.05; tmp[55] = 0; } else if (cls === 'sword') { put(tmp, 30, -.34, -.34, .1); put(tmp, 36, -.15, -.1, 1); put(tmp, 33, -.7, -.2, -.9); } else { put(tmp, 30, -.26, -.36, .22); }
      if (look.bow) { put(tmp, 42, .34, -.32, .2); put(tmp, 48, .1, .35, .95); } else { put(tmp, 42, .25, -.26, .3); put(tmp, 48, .6, .05, .8); } mix(p, tmp, k, 0, 59);
    }
    if (rallyS > .002) { tmp.set(p); const w = .03 * sin(phase * 4 * PI); if (cls === 'spear') { put(tmp, 30, -.35, .4 + w, .1); put(tmp, 36, 0, .82, .55); tmp[54] = -.05; } else { put(tmp, 30, -.36, .44 + w, .08); put(tmp, 36, -.1, 1, .2); } put(tmp, 33, -1, .1, .1); tmp[55] = 0; mix(p, tmp, rallyS, 30, 42); mix(p, tmp, rallyS, 54, 56); }
    if (searchS > .002) { // looks for somebody: weapon low in front, the whole upper body turns from side to side
      const a = breath * .85, side = clamp(sin(a) * 1.5, -1, 1), k = searchS; tmp.set(p); tmp[12] = .2; tmp[13] = .5 * side - .1; tmp[15] = .1 + .12 * sin(a * 2.3); tmp[16] = .6 * side; tmp[17] = .05 * side; tmp[10] = lerp(p[10], .15 * side, 1 - moving); tmp[7] -= .03;
      if (cls === 'spear') { put(tmp, 30, -.33, -.36, .14); put(tmp, 33, -.8, -.2, -.9); put(tmp, 36, .12 + .25 * side, -.22, 1); tmp[54] = -.1; tmp[55] = 0; } else if (cls === 'sword') { put(tmp, 30, -.3, -.32, .3); put(tmp, 36, .1 + .2 * side, -.1, 1); } mix(p, tmp, k, 6, 18); mix(p, tmp, k, 30, 42); mix(p, tmp, k, 54, 56);
    }
    if (abs(lookS) > .002) { p[16] += .62 * lookS; p[13] += .34 * lookS; p[10] += .1 * lookS * (1 - moving); }
    if (aimW > .002 && look.bow) { act.set(p); aimPose(act, clamp(pitchS, -1, 1), smooth(drawS * 1.8), drawS); mix(p, act, aimW, 12, 62); if (aim && aimW > .4) arrowOn = true; }
    if (action) {
      const a = act; let own = 1; // own: how much of the pose belongs to the action
      if (action === 'fall') sample(kneels ? P.fallK : P.fallB, t, a); else if (action === 'rise') sample(kneels ? P.riseK : P.riseB, t, a);
      else if (action === 'downed') { a.set(kneels ? P.downK : P.downB); const w = sin(2 * PI * t), w2 = sin(4 * PI * t + 1); a[12] += .05 * w; a[14] += .05 * w; a[15] += .07 * w2; a[17] += .14 * w; a[6] += kneels ? .012 * w : 0; }
      else if (action === 'die') sample(P[dieKey], t, a);
      else if (action === 'sleep') { a.set(P.sleep); const w = sin(2 * PI * t); a[12] += .035 * w; a[15] += .05 * w; a[17] += .03 * w; }
      else if (action === 'wake') sample(P.wake, t, a);
      else if (action === 'crawl') crawl(a, t); else if (action === 'climb') climb(a, t);
      else if (action === 'shoot' && look.bow) {
        const K = clamp(pitchS, -1, 1), raise = smooth((t - .16) / .2), d = smooth((t - .3) / .28), shot = t >= .7, r = clamp((t - .7) / .3, 0, 1); a.set(P.ready); arrowOn = t > .13 && !shot;
        const reach = smooth(t / .1) * (1 - smooth((t - .13) / .1)); if (!shot) { aimPose(tmp, K, d, d); for (let i = 12; i < 62; i++) if (i < 18 || i >= 30) a[i] = lerp(P.ready[i], tmp[i], raise); a[56] = smooth((t - .17) / .09); a[57] = d; if (t < .26) { const nk = 1 - a[56]; a[30] = lerp(a[30], -.2, reach * nk); a[31] = lerp(a[31], .24, reach * nk); a[32] = lerp(a[32], -.14, reach * nk); put(a, 33, -1, .5 * reach, -.2); } }
        else { aimPose(a, K, 1, 0); const k = smooth(r * 6), back = smooth((r - .45) / .55); a[30] = lerp(-.06, -.24, k); a[31] = .14; a[32] = lerp(.08, -.14, k); a[56] = 0; a[42] += .03 * k; a[13] -= .1 * k; a[50] -= .25 * sin(PI * min(1, r * 1.6)); for (let i = 12; i < 62; i++) if (i < 18 || i >= 30) a[i] = lerp(a[i], P.ready[i], back); }
        a[10] = -.55 * raise + -.35 * (1 - raise);
      }
      else if (action === 'flinch' || action === 'block') {
        a.set(p); const f = action === 'flinch', D = f ? HURT : JOLT, e = f ? smooth(t / .22) * smooth((1 - t) / .6) : smooth(t / .12) * smooth((1 - t) / .75); if (!f && !look.bow) { const w = smooth(t / .1) * smooth((1 - t) / .3); for (let i = 42; i < 51; i++) a[i] = lerp(a[i], P.guard[i], w); } for (let i = 0; i < NP; i++) a[i] += D[i] * e; if (f && h & 1) { a[13] -= 2 * D[13] * e; a[14] -= 2 * D[14] * e; }
      } else sample(P[action === 'shoot' ? 'thrust' : action] || P.shout, t, a);
      if (!full && moving > 0) { mix(a, p, moving, 0, 12); mix(a, p, moving, 18, 30); }
      if (action === 'wake' || action === 'rise') mix(a, p, smooth((t - .8) / .2)); // ends in the stance of the moment
      p = a;
    }
    // at a change of action the difference to the last pose dies away smoothly
    const key = action || 'free', again = action && action !== 'sleep' && action !== 'downed' && action !== 'crawl' && action !== 'climb' && t < prevT - .2;
    if (first) { off.fill(0); invT = 1; } else if (key !== prevKey || again) { for (let i = 0; i < NP; i++) off[i] = cur[i] - p[i]; for (let i = 3; i < 6; i++) off[i] = wrapAngle(off[i]); invT = 0; invLen = BLEND[action] || (FULL.has(prevKey) ? .3 : action ? .14 : .22); }
    prevKey = key; prevT = action ? t : 0; if (invT < 1) invT = min(1, invT + dt / invLen); const k = 1 - smooth(invT); still = k === 0;
    for (let i = 0; i < NP; i++) cur[i] = p[i] + off[i] * k;
    solve(cur, dt, action); first = false;
  }

  const world = (o, l) => o.copy(l).applyQuaternion(body.quaternion).add(body.position).multiplyScalar(size).applyMatrix4(root.matrixWorld);
  const api = {
    root, height, animate, hitSpheres, triangles, look,
    updateHitSpheres() { root.updateWorldMatrix(true, false); for (let i = 0; i < hitSpheres.length; i++) world(hitSpheres[i].center, local[i]); return hitSpheres; },
    getMuzzle(o) { root.updateWorldMatrix(true, false); return world(o, muzzle); },
    /** both ends of the weapon in world space, for trails */
    getBlade(a, b) { root.updateWorldMatrix(true, false); const w = bones[B.wpn], sp = look.weapon === 'spear'; world(a, v1.set(0, sp ? .85 : .1, 0).applyQuaternion(w.quaternion).add(w.position)); world(b, v1.set(0, sp ? SPEAR : .78, 0).applyQuaternion(w.quaternion).add(w.position)); },
    setFlash(x) { if (x > .003) { if (!own) { own = makeMaterial(); own.emissive.setRGB(1, .6, .45); } own.emissiveIntensity = clamp(x, 0, 1) * .8; mesh.material = own; } else mesh.material = material(); if (torchMesh) torchMesh.material = mesh.material; },
    /** a burning torch in the left hand; the shield (or bow) hangs on his back meanwhile. No light of its own. */
    setTorch(b) { torchOn = !!b; if (first) torchW = torchOn ? 1 : 0; if (torchOn && !torchMesh) { torchMesh = new THREE.Mesh(torchGeometry(), mesh.material); torchMesh.castShadow = false; torchMesh.visible = false; body.add(torchMesh); } },
    get torch() { return torchOn; }, get torchLit() { return !!torchMesh?.visible; },
    /** middle of the torch's flame in world space */
    getTorch(o) { root.updateWorldMatrix(true, false); return torchMesh ? world(o, v1.set(0, .5, 0).applyQuaternion(torchMesh.quaternion).add(torchMesh.position)) : world(o, hdP); },
    gait: { get phase() { return phase; }, set phase(x) { phase = x; }, get stride() { return stride * size; } }, // metres per cycle; for baking the army
    setHeld(b) { held = !!b; if (first) heldW = held ? 1 : 0; },
    dispose() { root.removeFromParent(); skeleton.dispose(); own?.dispose(); own = null; },
    joints: J, bones, mesh, body, // for tests
  };
  animate({ speed: 0, action: null, t: 0, alert: 1, guard: 0 }, 0); first = true; prevKey = ''; counter++;
  return api;
}

/** Build all geometry ahead of the fight. With {renderer, scene, camera} the shader is compiled too. Returns the number of looks. */
export function prewarmSoldierModels({ renderer, scene, camera } = {}) {
  let n = 0; for (const f of ['greek', 'trojan']) for (const r in VARIANTS) { if (f === 'greek' ? r === 'deiphobus' : r === 'menelaus') continue; for (let v = 0; v < VARIANTS[r]; v++, n++) soldierGeometry(f, r, v); }
  if (renderer && scene && camera) { const m = createSoldierModel({}); m.setTorch(true); m.animate({ speed: 0 }, 1); scene.add(m.root); renderer.compile(scene, camera); m.dispose(); }
  return n;
}
