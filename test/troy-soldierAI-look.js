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

window.night = async (i, sec) => { // the watch: 0 a patrol with a torch, 1 a man who has heard something, 2 Greeks in hiding
  const S2 = T.stage(false); S2.ctx.alarm = false; S2.hero.position.set(i === 1 ? 0 : -33, 1, i === 1 ? 24 : 40); S2.scene.background = new THREE.Color(0x45506a); S2.scene.add(new THREE.HemisphereLight(0xffffff, 0x555566, 2.5));
  const g = new THREE.Mesh(new THREE.PlaneGeometry(200, 300).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x6a6a70 })); g.position.y = 1; S2.scene.add(g);
  S2.add('trojan', 'spearman', 0, 14).order({ type: 'patrol', points: [[0, 14], [0, 22]], wait: 2 }); S2.add('trojan', 'swordsman', 3, 19, { yaw: 0 }).order({ type: 'sentry', x: 3, z: 19, yaw: 0 }); for (let k = 0; k < 3; k++) S2.add('greek', ['spearman', 'swordsman', 'archer'][k], -4 - k, 18).order({ type: 'hide', x: -4 - k * 1.2, z: 18 });
  S2.step(Math.round(sec * 60), () => { S2.hero.noise = i === 1 && S2.time > 2 && S2.time < 2.8 ? 6 : 0; }); C.position.set(-1, 3, 26); C.lookAt(-1, 1.6, 17); R.render(S2.scene, C); return S2.ctx.trojans.map(s => `${s.mind} ${s.state} ${s.aware.toFixed(2)} ${s.position.z.toFixed(1)}`);
};
