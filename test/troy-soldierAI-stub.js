import * as THREE from 'three';
export function createSoldierModel() {
  const root = new THREE.Object3D();
  const hitSpheres = [['head', 1.62, .17], ['torso', 1.2, .3], ['torso', .95, .27], ['legL', .4, .2], ['legR', .4, .2]].map(([part, y, r]) => ({ part, y, center: new THREE.Vector3(), r }));
  return { root, height: 1.85, hitSpheres, animate(s) { for (const k in s) if (typeof s[k] === 'number' && !Number.isFinite(s[k])) throw new Error('bad pose ' + k); },
    updateHitSpheres() { const s = Math.sin(root.rotation.y) * .1, c = Math.cos(root.rotation.y) * .1; for (const h of hitSpheres) { const q = h.part === 'legL' ? 1 : h.part === 'legR' ? -1 : 0; h.center.set(root.position.x + c * q, root.position.y + h.y, root.position.z - s * q); } },
    getMuzzle: o => o.set(root.position.x + Math.sin(root.rotation.y) * .4, root.position.y + 1.45, root.position.z + Math.cos(root.rotation.y) * .4), setFlash() {}, setHeld() {}, dispose() {} };
}
