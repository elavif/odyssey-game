import * as THREE from 'three';
import { KINDS } from '../js/core/config.js';
export function createGiantModel({ kind }) {
  const root = new THREE.Object3D(), h = KINDS[kind].height;
  const hitSpheres = [['head', 0.9, 0.1], ['torso', 0.62, 0.17], ['legL', 0.25, 0.09], ['legR', 0.25, 0.09]].map(([part, y, r]) => ({ part, y: y * h, center: new THREE.Vector3(), r: r * h }));
  return { root, hitSpheres, stepCount: 0, acc: 0, boulder: false, animate(s, dt) { this.acc += Math.abs(s.speed) * dt; if (this.acc > 2.5) { this.acc = 0; this.stepCount++; } for (const k in s) if (typeof s[k] === 'number' && !Number.isFinite(s[k])) throw new Error('bad pose ' + k); },
    updateHitSpheres() { for (const s of hitSpheres) s.center.set(root.position.x, root.position.y + s.y, root.position.z); },
    getHand: o => o.set(root.position.x, root.position.y + h, root.position.z), setBoulderInHand(b) { this.boulder = b; }, setFlash() {}, dispose() {} };
}
