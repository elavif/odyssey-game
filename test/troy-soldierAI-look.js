// window.look(seconds, ex, ey, ez, tx, ty, tz): lets a market battle run on and draws it once
import * as THREE from 'three';
let S, R, C;
window.look = (sec, ex, ey, ez, tx, ty, tz) => {
  if (!S) {
    S = T.stage(); S.hero.position.set(0, 1, -70); const W = ['spearman', 'swordsman', 'archer', 'captain', 'spearman', 'swordsman', 'archer', 'spearman'];
    for (let i = 0; i < 8; i++) { S.add('greek', W[i], (i - 4) * 1.5, -66); S.add('trojan', W[i], (i - 4) * 2, -84).order({ type: 'attack' }); }
    S.scene.background = new THREE.Color(0x8fa0b8); S.scene.add(new THREE.HemisphereLight(0xffffff, 0x555566, 2)); const L = new THREE.DirectionalLight(0xffffff, 2); L.position.set(5, 9, 6); S.scene.add(L);
    const g = new THREE.Mesh(new THREE.PlaneGeometry(200, 300).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x9a8a70 })); g.position.y = 1; S.scene.add(g);
    const h = new THREE.Mesh(new THREE.CylinderGeometry(.36, .36, 1.85), new THREE.MeshStandardMaterial({ color: 0xffffff })); h.position.set(0, 1.92, -70); S.scene.add(h);
    R = new THREE.WebGLRenderer({ antialias: true }); R.setSize(1280, 800); R.domElement.style.cssText = 'position:fixed;inset:0'; document.body.append(R.domElement); C = new THREE.PerspectiveCamera(45, 1.6, .1, 200);
  }
  S.step(Math.round(sec * 60)); C.position.set(ex, ey, ez); C.lookAt(tx, ty, tz); R.render(S.scene, C); return S.ctx.trojans.map(s => s.state + ':' + s.action).join(' ');
};
