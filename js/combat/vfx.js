// Pooled effects. Sprites are stateless on the GPU (written once at birth); chunks, trail, streaks and decals use fixed pools.
import * as THREE from 'three';
import { PALETTE } from '../core/config.js';
import { clamp, lerp } from '../core/physics.js';

const rnd = (a = 1, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a);
const TAU = Math.PI * 2;
const PUFF = 0, SPARK = 1, GLOW = 2, DROP = 3, RING = 4;
const C = {}; // linear colours, made once
for (const [k, h] of Object.entries({
  dust: 0xbd8f63, dustDark: 0x86624a, stone: PALETTE.limestone, stoneDark: PALETTE.limestoneDark, earth: PALETTE.earth, blood: 0xa3211a,
  bloodDark: 0x6a1210, spark: 0xffa850, gold: 0xffa81e, goldPale: 0xffcf5a, foam: PALETTE.foam, sea: 0x5fa3a6, wine: 0x9a3a5a, white: 0xfff4dc,
})) C[k] = new THREE.Color(h);

const TAIL = '#include <tonemapping_fragment>\n#include <colorspace_fragment>\n#include <fog_fragment>\n';
function shader(uniforms, vertexShader, fragmentShader, extra = {}) {
  const premul = extra.premul; delete extra.premul;
  const m = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, uniforms]), fog: true, transparent: true, depthWrite: false,
    vertexShader: '#include <fog_pars_vertex>\n' + vertexShader, fragmentShader: '#include <common>\n#include <fog_pars_fragment>\n' + fragmentShader, ...extra,
  });
  if (premul) { m.blending = THREE.CustomBlending; m.blendSrc = THREE.OneFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor; m.blendSrcAlpha = THREE.OneFactor; m.blendDstAlpha = THREE.OneMinusSrcAlphaFactor; }
  return m;
}

/* ------------------------------------------------------------------ sprites */
function createSprites(scene, CAP = 1800) {
  const STRIDE = 20, data = new Float32Array(CAP * STRIDE);
  const buf = new THREE.InstancedInterleavedBuffer(data, STRIDE, 1); buf.setUsage(THREE.DynamicDrawUsage);
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  ['aPos', 'aVel', 'aSize', 'aCol', 'aMisc'].forEach((n, i) => g.setAttribute(n, new THREE.InterleavedBufferAttribute(buf, 4, i * 4)));
  g.instanceCount = CAP;
  const mat = shader({ uTime: { value: 0 }, uLight: { value: 1 } }, `
    attribute vec4 aPos, aVel, aSize, aCol, aMisc; uniform float uTime; varying vec2 vUv; varying vec4 vCol; varying float vType, vAge, vSeed;
    void main(){
      float t = uTime - aPos.w, k = t / aVel.w; vUv = position.xy; vType = aMisc.x; vAge = k; vSeed = aMisc.z; vCol = aCol;
      if (k < 0. || k >= 1. || aVel.w <= 0.) { gl_Position = vec4(2., 2., 2., 1.); 
        #ifdef USE_FOG
        vFogDepth = 0.;
        #endif
        return; }
      float d = max(aSize.w, .001), e = exp(-d * t);
      vec3 p = aPos.xyz + aVel.xyz * (1. - e) / d; p.y -= .5 * aSize.z * t * t;
      vec3 vel = aVel.xyz * e; vel.y -= aSize.z * t;
      float grow = 1. - (1. - k) * (1. - k); float s = mix(aSize.x, aSize.y, grow);
      vec4 mvPosition = viewMatrix * vec4(p, 1.);
      float a = aMisc.y + (aMisc.w * t); vec2 c = position.xy;
      if (vType > .5 && vType < 1.5) {
        vec2 vv = (viewMatrix * vec4(vel, 0.)).xy; float l = length(vv); vec2 ax = l > .01 ? vv / l : vec2(0., 1.);
        c = ax * c.y * (1. + l * .16) + vec2(ax.y, -ax.x) * c.x * .55;
      } else c = mat2(cos(a), sin(a), -sin(a), cos(a)) * c;
      mvPosition.xy += c * s;
      float fade = vType < .5 ? pow(1. - k, 1.3) * smoothstep(0., .08, k) : vType > 2.5 && vType < 3.5 ? 1. - smoothstep(.75, 1., k) : 1. - k * k;
      vCol.a *= fade; if (vType < .5) vCol.a *= smoothstep(2., 6., -mvPosition.z);   // dust never blinds the camera
      gl_Position = projectionMatrix * mvPosition;
      #include <fog_vertex>
    }`, `
    uniform float uLight; varying vec2 vUv; varying vec4 vCol; varying float vType, vAge, vSeed;
    void main(){
      float r = length(vUv), a = vCol.a, add = 0.; vec3 col = vCol.rgb;
      if (vType < .5) {           // chunky, two-tone dust puff
        float an = atan(vUv.y, vUv.x), edge = .78 + .1 * sin(an * 3. + vSeed * 20.) + .07 * sin(an * 5. - vSeed * 31.);
        a *= 1. - smoothstep(edge - .3, edge, r);
        col *= mix(.72, 1.1, step(.12 * sin(an * 2. + vSeed * 9.), vUv.y * .7 + .25)); col = mix(col, col * vec3(.72, .7, .95), .35 * (1. - smoothstep(-.8, .2, vUv.y))); col *= uLight;
      } else if (vType < 1.5) { a *= (1. - smoothstep(.1, 1., abs(vUv.x))) * (1. - smoothstep(.3, 1., abs(vUv.y))); add = .85; col *= 1.6; }
      else if (vType < 2.5) { float q = max(0., 1. - r); a *= q * q; add = 1.; col *= 1.5; }
      else if (vType < 3.5) { a *= 1. - smoothstep(.75, .95, r); col *= uLight * (.8 + .35 * vUv.y); }
      else { a *= smoothstep(.62, .86, r) * (1. - smoothstep(.88, 1., r)); add = .35; col *= 1.25; }
      if (a < .004) discard;
      gl_FragColor = vec4(col, a);
      ${TAIL}
      gl_FragColor = vec4(gl_FragColor.rgb * a, a * (1. - add));
    }`, { premul: true });
  const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.renderOrder = 5; scene.add(mesh);
  const range = { start: 0, count: 0 }; let next = 0, lo = Infinity, hi = -1, time = 0;
  return {
    mesh, mat,
    emit(type, x, y, z, vx, vy, vz, life, s0, s1, col, alpha = 1, grav = 0, drag = 0, spin = 0) {
      const o = next * STRIDE; next = (next + 1) % CAP;
      data[o] = x; data[o + 1] = y; data[o + 2] = z; data[o + 3] = time; data[o + 4] = vx; data[o + 5] = vy; data[o + 6] = vz; data[o + 7] = life;
      data[o + 8] = s0; data[o + 9] = s1; data[o + 10] = grav; data[o + 11] = drag; data[o + 12] = col.r; data[o + 13] = col.g; data[o + 14] = col.b; data[o + 15] = alpha;
      data[o + 16] = type; data[o + 17] = type === PUFF ? rnd(TAU) : 0; data[o + 18] = Math.random(); data[o + 19] = spin;
      if (o < lo) lo = o; if (o + STRIDE > hi) hi = o + STRIDE;
    },
    update(dt) {
      time += dt; mat.uniforms.uTime.value = time;
      if (hi < 0) return;
      const rs = buf.updateRanges;
      if (rs.length) { const e = Math.max(hi, rs[0].start + rs[0].count); lo = Math.min(lo, rs[0].start); hi = e; } // last upload not drawn yet
      range.start = lo; range.count = hi - lo; rs.length = 0; rs.push(range); buf.needsUpdate = true; lo = Infinity; hi = -1;
    },
    clear() { for (let i = 0; i < CAP; i++) data[i * STRIDE + 7] = 0; lo = 0; hi = data.length; },
    alive() { let n = 0; for (let i = 0; i < CAP; i++) { const o = i * STRIDE; if (data[o + 7] > 0 && time - data[o + 3] < data[o + 7]) n++; } return n; },
  };
}

/* ------------------------------------------------------------------ solid chunks (stone, clods, blood) */
function createChunks(scene, world, CAP = 260) {
  const geo = new THREE.IcosahedronGeometry(1, 0), p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) { const h = Math.sin(Math.round(p.getX(i) * 50) * 12.9 + Math.round(p.getY(i) * 50) * 78.2 + Math.round(p.getZ(i) * 50) * 37.7) * .25 + .95; p.setXYZ(i, p.getX(i) * h, p.getY(i) * h * .8, p.getZ(i) * h); }
  geo.computeVertexNormals();
  const mesh = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ flatShading: true, roughness: .9 }), CAP);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.setColorAt(0, C.stone); mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
  mesh.count = 0; mesh.frustumCulled = false; mesh.castShadow = true; scene.add(mesh);
  const items = Array.from({ length: CAP }, () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, t: 0, life: 0, s: 0, a: 0, w: 0, ax: new THREE.Vector3(), r: 0, g: 0, b: 0, wet: false }));
  let n = 0; const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3();
  return {
    mesh,
    add(x, y, z, vx, vy, vz, s, life, col, wet = false) {
      const c = items[n < CAP ? n++ : (Math.random() * CAP) | 0], v = rnd(.8, 1.1);
      c.x = x; c.y = y; c.z = z; c.vx = vx; c.vy = vy; c.vz = vz; c.s = s; c.t = 0; c.life = life; c.a = rnd(TAU); c.w = rnd(-14, 14); c.wet = wet;
      c.ax.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize(); c.r = col.r * v; c.g = col.g * v; c.b = col.b * v;
    },
    update(dt) {
      for (let i = 0; i < n; i++) {
        const c = items[i]; c.t += dt; c.vy -= 20 * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt; c.a += c.w * dt;
        if (c.vy < 0) {
          const h = world.heightAt(c.x, c.z);
          if (h < 0 && c.y < 0) c.t = c.life;
          else if (c.y < h + c.s * .4) {
            c.y = h + c.s * .4;
            if (c.wet) { c.vx = c.vz = c.vy = c.w = 0; c.life = Math.min(c.life, c.t + .5); }
            else { c.vy = c.vy < -2 ? -c.vy * .35 : 0; c.vx *= .55; c.vz *= .55; c.w *= .4; }
          }
        }
        if (c.t >= c.life) { items[i] = items[--n]; items[n] = c; i--; }
      }
      const col = mesh.instanceColor.array;
      for (let i = 0; i < n; i++) {
        const c = items[i], k = c.t / c.life, s = c.s * (k > .7 ? (1 - k) / .3 : 1);
        M.compose(P.set(c.x, c.y, c.z), Q.setFromAxisAngle(c.ax, c.a), S.set(s, s, s)); mesh.setMatrixAt(i, M);
        col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
      }
      mesh.visible = n > 0; mesh.count = n; if (n) { mesh.instanceMatrix.needsUpdate = true; mesh.instanceColor.needsUpdate = true; }
    },
    clear() { n = 0; mesh.count = 0; }, get count() { return n; },
  };
}

/* ------------------------------------------------------------------ ground decals */
const RINGS = 10, SEGS = 40, TELE = 0, CRACK = 1, MARK = 2;
function createDecals(scene, world, CAP = 40) {
  const index = [];
  for (let r = 0; r < RINGS; r++) for (let s = 0; s < SEGS; s++) { const a = r * SEGS + s, b = r * SEGS + (s + 1) % SEGS, c = a + SEGS, d = b + SEGS; index.push(a, b, c, b, d, c); }
  const uv = new Float32Array((RINGS + 1) * SEGS * 2);
  for (let r = 0; r <= RINGS; r++) for (let s = 0; s < SEGS; s++) { const i = (r * SEGS + s) * 2, a = s / SEGS * TAU, q = r / RINGS; uv[i] = Math.sin(a) * q; uv[i + 1] = Math.cos(a) * q; }
  const uvAttr = new THREE.BufferAttribute(uv, 2), idx = new THREE.BufferAttribute(new Uint16Array(index), 1);
  const base = shader({ uMode: { value: 0 }, uT: { value: 0 }, uA: { value: 1 }, uSeed: { value: 0 }, uR: { value: 1 }, uTime: { value: 0 } }, `
    varying vec2 vP; void main(){ vP = uv; vec4 mvPosition = viewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
    }`, `
    uniform float uMode, uT, uA, uSeed, uR, uTime; varying vec2 vP;
    float h1(float n){ return fract(sin(n * 91.7 + uSeed * 13.1) * 4375.5); }
    float ns(float x, float s){ float i = floor(x), f = x - i; return mix(h1(i + s * 17.), h1(i + 1. + s * 17.), f) * 2. - 1.; }
    void main(){
      float r = length(vP), an = atan(vP.x, vP.y); vec3 col; float a;
      vec3 terra = vec3(.50, .055, .012), amber = vec3(1., .30, .02);
      float aa = fwidth(r) * 1.2;
      if (uMode < .5) {                       // telegraph: rim, ticks, and a fill that reaches the rim when the blow lands
        float lw = .09 / uR;
        float rim = smoothstep(1. - lw * 2. - aa, 1. - lw * 2., r) * (1. - smoothstep(1. - aa, 1., r));
        float n = floor(6.2831 * uR / .8), tick = step(.5, fract(an / 6.2831853 * n)) * step(1. - lw * 5., r) * step(r, 1. - lw * 3.);
        float fill = 1. - smoothstep(uT - aa, uT, r), front = fill * smoothstep(uT - .16, uT, r);
        col = mix(terra, amber, clamp(uT * uT * .55 + front * .6 + rim * .3, 0., 1.)) * 1.1;
        a = max(max(rim * .95, tick * .7), max(fill * (.34 + .2 * uT) + front * .3, .12 * step(r, 1.)));
      } else if (uMode < 1.5) {               // cracks, revealed out to uT
        a = 0.; float wk = min(1., .35 + 1.6 / uR);
        for (int i = 0; i < 11; i++) { float fi = float(i), len = .5 + .5 * h1(fi + 40.), ba = (fi + h1(fi) * .8) / 11. * 6.2831853;
          float d = an - ba - ns(r * 7., fi) * .16 - ns(r * 19., fi + 30.) * .05; d = abs(mod(d + 3.14159265, 6.2831853) - 3.14159265) * r;
          float w = .032 * wk * (1. - r / len) + .001; if (r < len) a = max(a, 1. - smoothstep(w * .6, w + aa * .7, d));
          float d2 = an - ba - (r - len * .45) * (h1(fi + 9.) > .5 ? 1.3 : -1.3) - ns(r * 11., fi + 60.) * .06; d2 = abs(mod(d2 + 3.14159265, 6.2831853) - 3.14159265) * r;
          if (r > len * .45 && r < len * .85) a = max(a, .9 * (1. - smoothstep(.008 * wk, .016 * wk + aa * .6, d2))); }
        float q = .22 + .03 * ns(an * 3.5, 80.); a = max(a, .7 * (1. - smoothstep(.0, .014 + aa, abs(r - q))) * step(.35, h1(floor(an * 3.) + 7.)));
        a = max(a * .92, .32 * (1. - smoothstep(0., .5, r))); a *= 1. - smoothstep(uT - .03, uT, r); col = vec3(.035, .022, .025);
      } else {                                // boulder: fixed danger disc, a ring closing onto its edge
        float k = 1. / 2.3, lw = .035, ring = mix(1. - lw, k, uT);
        float disc = 1. - smoothstep(k - aa, k, r), edge = disc * smoothstep(k - .045, k - .03, r);
        float cl = smoothstep(ring - lw - aa, ring - lw, r) * (1. - smoothstep(ring, ring + aa, r));
        float cr = disc * step(min(abs(vP.x), abs(vP.y)), .012) * step(r, .12);
        col = mix(terra, amber, clamp(cl * .5 + uT * .5, 0., 1.)) * 1.1; a = max(max(edge * .95, cl * (.3 + .6 * uT)), max(disc * (.2 + .3 * uT), cr * .9));
      }
      a *= uA; if (a < .004) discard; gl_FragColor = vec4(col, a);
      ${TAIL}
    }`, { side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 });
  const pool = Array.from({ length: CAP }, (_, i) => {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((RINGS + 1) * SEGS * 3), 3)); g.setAttribute('uv', uvAttr); g.setIndex(idx);
    const m = new THREE.Mesh(g, i ? base.clone() : base); m.frustumCulled = false; m.visible = false; m.renderOrder = 1; scene.add(m);
    return { mesh: m, u: m.material.uniforms, on: false, mode: 0, t: 0, dur: 1, hold: 0, serial: 0, manual: false };
  });
  let stamp = 0;
  return {
    pool,
    add(mode, x, z, radius, dur, hold, manual = false) {
      let d = null; for (const q of pool) if (!q.on) { d = q; break; }
      if (!d) { for (const q of pool) if (q.mode === CRACK && (!d || q.serial < d.serial)) d = q; d = d || pool[0]; }
      const R = mode === MARK ? radius * 2.3 : radius, pos = d.mesh.geometry.attributes.position, a = pos.array;
      for (let i = 0, n = pos.count; i < n; i++) { const px = x + uv[i * 2] * R, pz = z + uv[i * 2 + 1] * R, h = world.heightAt(px, pz); a[i * 3] = px; a[i * 3 + 1] = h < 0 ? .16 : h + .07; a[i * 3 + 2] = pz; }
      // On steep ground beside a cliff the disc must not climb the wall
      const h0 = Math.max(0, world.heightAt(x, z)); for (let i = 1; i < a.length; i += 3) a[i] = clamp(a[i], h0 - radius, h0 + radius);
      pos.needsUpdate = true; d.on = true; d.mesh.visible = true; d.mode = mode; d.t = 0; d.dur = Math.max(.05, dur); d.hold = hold; d.manual = manual; d.serial = ++stamp;
      d.mesh.renderOrder = mode === CRACK ? 1 : 2; d.u.uMode.value = mode; d.u.uSeed.value = rnd(50); d.u.uR.value = radius; d.u.uT.value = 0; d.u.uA.value = 1;
      return d;
    },
    release(d, serial) { if (d.serial === serial && d.on && d.t < d.dur) { d.manual = false; d.t = d.dur; d.hold = Math.min(d.hold, .15); } },
    update(dt) {
      for (const d of pool) if (d.on) {
        d.t += dt; const k = d.t / d.dur;
        if (d.t >= d.dur + d.hold) { d.on = d.mesh.visible = false; continue; }
        if (!d.manual) d.u.uT.value = d.mode === CRACK ? 1.05 * Math.min(1, k) : Math.min(1, k);
        const out = d.t > d.dur ? 1 - (d.t - d.dur) / d.hold : 1; d.u.uA.value = (d.mode === CRACK ? Math.min(1, out * 1.8) : out * Math.min(1, d.t / .08));
      }
    },
    clear() { for (const d of pool) { d.on = d.mesh.visible = false; d.serial = ++stamp; } },
  };
}

/* ------------------------------------------------------------------ shock wave ring */
function createWaves(scene, world, CAP = 6) {
  const N = 96, ROWS = [[.55, .02], [.12, .5], [-.35, .62], [-1.1, .2], [-2.6, .03]], R = ROWS.length, index = [], side = new Float32Array((N + 1) * R * 2);
  for (let i = 0; i <= N; i++) for (let r = 0; r < R; r++) { const v = i * R + r; side[v * 2] = i / N; side[v * 2 + 1] = r / (R - 1); if (i < N && r < R - 1) index.push(v, v + R, v + 1, v + 1, v + R, v + R + 1); }
  const uvA = new THREE.BufferAttribute(side, 2), idx = new THREE.BufferAttribute(new Uint16Array(index), 1);
  const jag = Array.from({ length: N }, () => rnd(.55, 1.35)); jag.push(jag[0]);
  const mat = shader({ uA: { value: 1 }, uLight: { value: 1 }, uRad: { value: 1 } }, `
    varying vec2 vP; void main(){ vP = uv; vec4 mvPosition = viewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
    }`, `
    uniform float uA, uLight, uRad; varying vec2 vP;
    void main(){ float n = sin(vP.x * 6.2831853 * 23.) * .5 + sin(vP.x * 6.2831853 * 41. + 1.7) * .5, y = vP.y;
      float crest = 1. - smoothstep(.3, .5 + .1 * n, y); vec3 col = mix(vec3(.30, .20, .13), vec3(.60, .36, .19), crest) * uLight;
      col = mix(col, vec3(.85, .58, .33) * uLight, step(.14, y) * step(y, .3 + .06 * n));
      float a = uA * (smoothstep(0., .12, y)) * mix(.45 * (1. - y) , .92, crest); if (a < .004) discard; gl_FragColor = vec4(col, a);
      ${TAIL} }`, { side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 });
  const pool = Array.from({ length: CAP }, (_, i) => {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((N + 1) * R * 3), 3)); g.setAttribute('uv', uvA); g.setIndex(idx);
    const m = new THREE.Mesh(g, i ? mat.clone() : mat); m.visible = false; m.frustumCulled = false; m.renderOrder = 3; scene.add(m); return m;
  });
  return {
    pool,
    set(i, x, z, radius, k, light) { // k = progress 0..1
      const m = pool[i], a = m.geometry.attributes.position.array, H = (1 - k * .55) * Math.min(1, radius / 1.5); m.visible = true;
      for (let s = 0, o = 0; s <= N; s++) {
        const an = (s % N) / N * TAU, sx = Math.sin(an), cz = Math.cos(an), j = jag[(s + i * 13) % N];
        for (let r = 0; r < R; r++, o += 3) { const q = Math.max(0, radius + ROWS[r][0]), px = x + sx * q, pz = z + cz * q; a[o] = px; a[o + 1] = Math.max(0, world.heightAt(px, pz)) + .06 + ROWS[r][1] * j * H; a[o + 2] = pz; }
      }
      m.geometry.attributes.position.needsUpdate = true; m.material.uniforms.uA.value = Math.min(1, (1 - k) * 3); m.material.uniforms.uLight.value = light;
    },
    hide(i) { pool[i].visible = false; }, clear() { for (const m of pool) m.visible = false; },
  };
}

/* ------------------------------------------------------------------ blade ribbon */
function createTrail(scene) {
  const MAX = 20, SUB = 4, ROW = (MAX - 1) * SUB + 1, LIFE = .2;
  const pos = new Float32Array(ROW * 6), al = new Float32Array(ROW * 4), index = [];
  for (let i = 0; i < ROW; i++) { al[i * 4 + 1] = 0; al[i * 4 + 3] = 1; if (i < ROW - 1) { const a = i * 2; index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('uv', new THREE.BufferAttribute(al, 2).setUsage(THREE.DynamicDrawUsage)); g.setIndex(index);
  const mat = shader({}, `varying vec2 vP; void main(){ vP = uv; vec4 mvPosition = viewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
    }`, `varying vec2 vP; void main(){ float e = smoothstep(.0, 1., vP.y), a = vP.x * (e * e * .55 + .5 * smoothstep(.86, .97, vP.y)); vec3 col = mix(vec3(.95, .33, .09), vec3(1., .88, .6), smoothstep(.3, 1., vP.x * vP.y)) * 1.3; if (a < .004) discard;
      gl_FragColor = vec4(col, a);
      ${TAIL} gl_FragColor = vec4(gl_FragColor.rgb * a, a * .35); }`, { premul: true, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.visible = false; mesh.renderOrder = 6; scene.add(mesh);
  const s = Array.from({ length: MAX }, () => ({ b: new THREE.Vector3(), t: new THREE.Vector3(), born: 0, brk: false })); let n = 0, wasOn = false, time = 0;
  const cr = (a, b, c, d, t) => .5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
  return {
    mesh,
    push(base, tip, on) {
      if (on) {
        const last = s[n - 1];
        if (!wasOn || !n || last.t.distanceToSquared(tip) > 1e-4 || last.b.distanceToSquared(base) > 1e-4) {
          if (n === MAX) { const f = s.shift(); s.push(f); n--; }
          const q = s[n++]; q.b.copy(base); q.t.copy(tip); q.born = time; q.brk = !wasOn;
        }
      }
      wasOn = !!on;
    },
    update(dt) {
      time += dt; while (n && time - s[0].born > LIFE) { const f = s.shift(); s.push(f); n--; }
      if (n < 2) { mesh.visible = false; return; }
      let row = 0;
      for (let i = 0; i < n - 1; i++) {
        const p1 = s[i], p2 = s[i + 1], p0 = i && !p1.brk ? s[i - 1] : p1, p3 = i + 2 < n && !s[i + 2].brk ? s[i + 2] : p2, last = i === n - 2 ? SUB + 1 : SUB;
        for (let j = 0; j < last; j++, row++) {
          const u = j / SUB, o = row * 6, a = p2.brk ? 0 : clamp(1 - (time - lerp(p1.born, p2.born, u)) / LIFE, 0, 1);
          pos[o] = cr(p0.b.x, p1.b.x, p2.b.x, p3.b.x, u); pos[o + 1] = cr(p0.b.y, p1.b.y, p2.b.y, p3.b.y, u); pos[o + 2] = cr(p0.b.z, p1.b.z, p2.b.z, p3.b.z, u);
          pos[o + 3] = cr(p0.t.x, p1.t.x, p2.t.x, p3.t.x, u); pos[o + 4] = cr(p0.t.y, p1.t.y, p2.t.y, p3.t.y, u); pos[o + 5] = cr(p0.t.z, p1.t.z, p2.t.z, p3.t.z, u);
          al[row * 4] = al[row * 4 + 2] = a;
        }
      }
      g.setDrawRange(0, (row - 1) * 6); g.attributes.position.needsUpdate = true; g.attributes.uv.needsUpdate = true; mesh.visible = true;
    },
    clear() { n = 0; wasOn = false; mesh.visible = false; }, get count() { return n; },
  };
}

/* ------------------------------------------------------------------ streaks behind projectiles, and the spear's glint */
function createStreaks(scene, CAP = 80) {
  const A = new Float32Array(CAP * 12), B = new Float32Array(CAP * 12), K = new Float32Array(CAP * 16), index = [];
  for (let i = 0; i < CAP; i++) { const v = i * 4; index.push(v, v + 1, v + 2, v + 1, v + 3, v + 2); }
  const g = new THREE.BufferGeometry(); const at = (n, a, s) => { const q = new THREE.BufferAttribute(a, s).setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, q); return q; };
  const pa = at('position', A, 3), pb = at('aB', B, 3), pk = at('aK', K, 4); g.setIndex(index); // aK = side, end, alpha, width (negative width: vertical glint)
  const mat = shader({}, `attribute vec3 aB; attribute vec4 aK; varying vec4 vK; varying vec2 vS; void main(){ vK = aK; vS = aK.xy;
      vec4 a = viewMatrix * vec4(position, 1.), b = viewMatrix * vec4(aB, 1.); vec2 d = b.xy - a.xy; d = length(d) > .001 ? normalize(d) : vec2(0., 1.);
      vec4 mvPosition = mix(a, b, aK.y); mvPosition.xy += vec2(-d.y, d.x) * aK.x * abs(aK.w) * max(1., -mvPosition.z * .035); gl_Position = projectionMatrix * mvPosition;
      #include <fog_vertex>
    }`, `varying vec4 vK; varying vec2 vS; void main(){ float e = 1. - abs(vS.x), g = step(vK.w, 0.); float a = vK.z * mix(vS.y * vS.y * e, (1. - vS.y) * (1. - vS.y) * e * e, g); if (a < .003) discard;
      gl_FragColor = vec4(mix(vec3(1., .85, .6), vec3(1., .66, .2), g) * 1.3, a);
      ${TAIL} gl_FragColor = vec4(gl_FragColor.rgb * a, a * .1); }`, { premul: true, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.renderOrder = 6; scene.add(mesh); let n = 0;
  return {
    mesh,
    begin() { n = 0; },
    add(ax, ay, az, bx, by, bz, alpha, width) {
      if (n >= CAP) return; for (let i = 0; i < 4; i++) { const o = (n * 4 + i) * 3, k = (n * 4 + i) * 4; A[o] = ax; A[o + 1] = ay; A[o + 2] = az; B[o] = bx; B[o + 1] = by; B[o + 2] = bz; K[k] = i & 1 ? 1 : -1; K[k + 1] = i >> 1; K[k + 2] = alpha; K[k + 3] = width; } n++;
    },
    end() { mesh.visible = n > 0; g.setDrawRange(0, n * 6); if (n) pa.needsUpdate = pb.needsUpdate = pk.needsUpdate = true; },
  };
}

/* ================================================================== */
export function createVfx({ scene, world, events }) {
  const group = new THREE.Group(); group.name = 'vfx'; scene.add(group);
  const sp = createSprites(group), ch = createChunks(group, world), de = createDecals(group, world), wv = createWaves(group, world), tr = createTrail(group), st = createStreaks(group);
  const sunBase = world.sun?.isLight ? Math.max(.01, world.sun.intensity * (world.sun.color.r + world.sun.color.g + world.sun.color.b)) : 0;
  let light = 1, hero = null, foot = 1;
  const wisps = Array.from({ length: 6 }, () => ({ on: false, p: new THREE.Vector3(), v: new THREE.Vector3(), t: 0, acc: 0, king: false }));
  const E = sp.emit, wetAt = (x, z) => world.heightAt(x, z) < -.05, groundAt = (x, z) => Math.max(0, world.heightAt(x, z));

  const vfx = {
    group, sprites: sp, chunks: ch, decals: de, waves: wv, streaks: st,
    setHero(h) { hero = h; }, get light() { return light; },
    updateTrail(base, tip, on) { tr.push(base, tip, on); }, trail(base, tip, on) { tr.push(base, tip, on); },
    trailLength: () => tr.count,

    blood(p, dir, power = 1) {
      const n = Math.round(9 + power * 11);
      for (let i = 0; i < n; i++) { const v = rnd(2, 7) * (.7 + power * .4); ch.add(p.x, p.y, p.z, -dir.x * v * .6 + rnd(-3, 3), rnd(.5, 5), -dir.z * v * .6 + rnd(-3, 3), rnd(.035, .09) * (.8 + power * .5), rnd(.6, 1.1), Math.random() < .5 ? C.blood : C.bloodDark, true); }
      for (let i = 0; i < 6 + power * 6; i++) E(DROP, p.x, p.y, p.z, -dir.x * rnd(1, 5) + rnd(-2.5, 2.5), rnd(0, 4), -dir.z * rnd(1, 5) + rnd(-2.5, 2.5), rnd(.25, .5), rnd(.05, .11), .02, C.blood, 1, 12, 1.5);
      E(PUFF, p.x, p.y, p.z, 0, .5, 0, .28, .15, .55 + power * .3, C.blood, .55, 0, 1);
      E(GLOW, p.x, p.y, p.z, 0, 0, 0, .12, .5 + power * .3, .9 + power * .4, C.white, .7);
    },
    sparks(p, power = 1) {
      for (let i = 0; i < 6 + power * 12; i++) { const a = rnd(TAU), v = rnd(3, 9); E(SPARK, p.x, p.y, p.z, Math.sin(a) * v, rnd(1, 7), Math.cos(a) * v, rnd(.18, .42), rnd(.04, .07), .01, C.spark, 1, 16, 1); }
      E(GLOW, p.x, p.y, p.z, 0, 0, 0, .1, .4, .8, C.spark, .8);
    },
    gold(p, power = 1) { // critical hit
      E(GLOW, p.x, p.y, p.z, 0, 0, 0, .26, 1.0, 2.1 * power, C.gold, .9); E(RING, p.x, p.y, p.z, 0, 0, 0, .34, .4, 2.6 * power, C.goldPale, .85);
      for (let i = 0; i < 26; i++) { const a = rnd(TAU), u = rnd(-1, 1), q = Math.sqrt(1 - u * u), v = rnd(6, 14) * power; E(SPARK, p.x, p.y, p.z, Math.sin(a) * q * v, u * v, Math.cos(a) * q * v, rnd(.35, .7), rnd(.12, .2), .03, Math.random() < .5 ? C.gold : C.goldPale, 1, 5, 3.2); }
      for (let i = 0; i < 8; i++) E(GLOW, p.x + rnd(-.5, .5), p.y + rnd(-.5, .5), p.z + rnd(-.5, .5), rnd(-1, 1), rnd(.5, 2), rnd(-1, 1), rnd(.5, .9), .14, .03, C.gold, 1, 0, 1.5);
    },
    dust(x, z, power = .5, y) { // low billow around a point; water gives a splash instead
      if (y === undefined && wetAt(x, z)) return vfx.splash(x, z, power);
      const g = y ?? groundAt(x, z), n = Math.round(4 + power * 14);
      for (let i = 0; i < n; i++) { const a = rnd(TAU), v = rnd(1, 3) + power * rnd(2, 6), r = rnd(.2, .5 + power); E(PUFF, x + Math.sin(a) * r, g + .15, z + Math.cos(a) * r, Math.sin(a) * v, rnd(.4, 1.2 + power * 1.6), Math.cos(a) * v, rnd(.45, .75) + power * .5, .12 + power * .25, .4 + power * rnd(.7, 1.1), Math.random() < .6 ? C.dust : C.dustDark, .4 + power * .2, 0, 3.2, rnd(-1, 1)); }
      for (let i = 0; i < power * 10; i++) { const a = rnd(TAU), v = rnd(2, 6); ch.add(x + Math.sin(a) * .5, g + .1, z + Math.cos(a) * .5, Math.sin(a) * v, rnd(3, 5 + power * 5), Math.cos(a) * v, rnd(.05, .09 + power * .1), rnd(.8, 1.5), Math.random() < .5 ? C.earth : C.stoneDark); }
    },
    dustRing(x, z, radius, power = 1) {
      const n = Math.round(16 + power * 14); for (let i = 0; i < n; i++) { const a = i / n * TAU + rnd(.2), r = radius * .35, px = x + Math.sin(a) * r, pz = z + Math.cos(a) * r, v = radius * rnd(2, 2.8); E(PUFF, px, groundAt(px, pz) + .2, pz, Math.sin(a) * v, rnd(.3, 1), Math.cos(a) * v, rnd(.6, 1), .25, .6 + power * .5, i % 3 ? C.dust : C.stone, .55, 0, 3.4, rnd(-1, 1)); }
    },
    splash(x, z, power = .5) {
      const n = Math.round(10 + power * 34);
      for (let i = 0; i < n; i++) { const a = rnd(TAU), v = rnd(.4, 1.6) + power * rnd(.5, 3); E(DROP, x + Math.sin(a) * power * .5, .1, z + Math.cos(a) * power * .5, Math.sin(a) * v, rnd(2, 4) + power * rnd(2, 11), Math.cos(a) * v, rnd(.5, .8) + power * .5, .05 + power * .1, .03, i % 3 ? C.foam : C.sea, .95, 13, .3); }
      for (let i = 0; i < 4 + power * 10; i++) { const a = rnd(TAU); E(PUFF, x + Math.sin(a) * power * .7, .2, z + Math.cos(a) * power * .7, Math.sin(a) * (1 + 2 * power), rnd(.5, 1 + 3 * power), Math.cos(a) * (1 + 2 * power), rnd(.5, .9), .15, .3 + power * .9, C.foam, .45, 2, 2.5); }
    },
    stone(p, r = .8) { // a boulder going to pieces
      for (let i = 0; i < 24; i++) { const a = rnd(TAU), v = rnd(2, 8); ch.add(p.x + Math.sin(a) * r * .4, p.y + rnd(0, r), p.z + Math.cos(a) * r * .4, Math.sin(a) * v, rnd(2, 9), Math.cos(a) * v, i < 7 ? r * rnd(.24, .4) : r * rnd(.08, .2), rnd(1.1, 2.1), i % 3 ? C.stone : C.stoneDark); }
    },
    trailDust(p, v) { for (let i = 0; i < 2; i++) E(PUFF, p.x + rnd(-.3, .3), p.y + rnd(-.3, .3), p.z + rnd(-.3, .3), v.x * .15, 0, v.z * .15, .45, .25, .5, C.stone, .4, 0, 2); },
    crack(x, z, radius, hold = 5) { if (!wetAt(x, z)) de.add(CRACK, x, z, radius, .12, hold); },
    telegraph({ x, z, radius, duration }) { const d = de.add(TELE, x, z, radius, duration, .18), s = d.serial; return { cancel: () => de.release(d, s) }; },
    marker(x, z, radius, duration) { const d = de.add(MARK, x, z, radius, duration, .12), s = d.serial; return { cancel: () => de.release(d, s) }; },
    waveCrack(x, z, radius, duration) { if (!wetAt(x, z)) de.add(CRACK, x, z, radius, duration, 3); },
    wave(i, x, z, radius, k, dt) {
      wv.set(i, x, z, radius, k, light);
      const n = 1 + Math.random() * dt * 150 | 0; // dust and small stones thrown up along the front
      for (let j = 0; j < n; j++) { const a = rnd(TAU), px = x + Math.sin(a) * radius, pz = z + Math.cos(a) * radius, g = groundAt(px, pz); if (wetAt(px, pz)) { E(DROP, px, g + .1, pz, 0, rnd(2, 5), 0, .5, .1, .03, C.foam, .9, 13); continue; }
        E(PUFF, px, g + .3, pz, Math.sin(a) * 3, rnd(.6, 1.6), Math.cos(a) * 3, rnd(.4, .7), .25, rnd(.6, 1), C.dust, .5 * (1 - k * .5), 0, 2.5); if (j % 2) ch.add(px, g + .2, pz, Math.sin(a) * 3, rnd(3, 6), Math.cos(a) * 3, rnd(.05, .13), .8, C.earth); }
    },
    waveEnd(i) { wv.hide(i); },
    wisp(p, king = false) {
      const w = wisps.find(q => !q.on) || wisps[0]; w.on = true; w.p.copy(p); w.v.set(rnd(-1, 1), 4.5, rnd(-1, 1)); w.t = 0; w.acc = 0; w.king = king;
      for (let i = 0; i < 22; i++) E(GLOW, p.x + rnd(-1.5, 1.5), p.y + rnd(-1, 1), p.z + rnd(-1.5, 1.5), rnd(-.5, .5), rnd(1, 3), rnd(-.5, .5), rnd(.8, 1.6), .2, .04, C.gold, .9, 0, .6);
    },
    update(dt) {
      if (sunBase) light = clamp(Math.sqrt(world.sun.intensity * (world.sun.color.r + world.sun.color.g + world.sun.color.b) / sunBase), .3, 1.15);
      sp.mat.uniforms.uLight.value = light;
      for (const w of wisps) if (w.on) {
        w.t += dt; const px = w.p.x, py = w.p.y, pz = w.p.z;
        if (hero && w.t > .8) { const k = 1 - Math.exp(-(w.t - .8) * 5 * dt), dx = hero.position.x - px, dy = hero.position.y + 1.2 - py, dz = hero.position.z - pz, d = Math.hypot(dx, dy, dz) || 1, v = 7 + (w.t - .8) * 16;
          w.v.x += (dx / d * v - w.v.x) * k; w.v.y += (dy / d * v - w.v.y) * k; w.v.z += (dz / d * v - w.v.z) * k;
          if (d < .9 || w.t > 6) { w.on = false; for (let i = 0; i < 14; i++) { const a = rnd(TAU); E(GLOW, px, py, pz, Math.sin(a) * 2.5, rnd(0, 3), Math.cos(a) * 2.5, .5, .16, .03, C.goldPale, 1, 0, 2); } continue; } }
        else w.v.multiplyScalar(1 - 1.2 * dt);
        w.p.addScaledVector(w.v, dt); w.acc += dt * 70; const s = w.king ? 1.6 : 1;
        for (const n = w.acc; w.acc >= 1; w.acc--) { const u = w.acc / n; E(GLOW, lerp(px, w.p.x, u) + Math.sin(w.t * 9 + u) * .22, lerp(py, w.p.y, u), lerp(pz, w.p.z, u) + Math.cos(w.t * 9 + u) * .22, 0, .2, 0, .55, .2 * s, .04, C.gold, .7); }
        E(GLOW, w.p.x, w.p.y, w.p.z, 0, 0, 0, .09, .55 * s, .45 * s, C.goldPale, .8);
      }
      ch.update(dt); de.update(dt); tr.update(dt); sp.update(dt);
    },
    clear() { sp.clear(); ch.clear(); de.clear(); wv.clear(); tr.clear(); st.begin(); st.end(); for (const w of wisps) w.on = false; },
  };

  const tmp = new THREE.Vector3(), near = (x, z) => !hero || Math.hypot(x - hero.position.x, z - hero.position.z) < 70;
  events.on('giant:hit', e => { vfx.blood(e.point, tmp.set(hero ? e.point.x - hero.position.x : 0, 0, hero ? e.point.z - hero.position.z : 1).normalize(), clamp((e.dealt ?? 20) / 40, .25, 1.3)); if (e.crit) vfx.gold(e.point, 1); });
  events.on('giant:step', e => { if (near(e.x, e.z)) vfx.dust(e.x, e.z, e.giant?.kind === 'king' ? .5 : .3); });
  events.on('giant:impact', e => {
    if (e.giant?.human) return;
    const p = clamp(e.power ?? .7, 0, 1); if (wetAt(e.x, e.z)) return vfx.splash(e.x, e.z, p);
    vfx.dust(e.x, e.z, p); if (p > .3) { vfx.dustRing(e.x, e.z, 1.2 + p * 1.6, p); vfx.crack(e.x, e.z, 1.5 + p * 2.2); tmp.set(e.x, groundAt(e.x, e.z) + .2, e.z); vfx.sparks(tmp, p * .5); }
  });
  events.on('giant:downed', e => { const g = e.giant; if (!g) return; if (g.human) return vfx.dust(g.position.x, g.position.z, .35); const r = g.radius || 1.5; vfx.dustRing(g.position.x, g.position.z, r * 2.2, 1); vfx.dust(g.position.x, g.position.z, 1); vfx.crack(g.position.x, g.position.z, r * 2.2, 4); });
  events.on('giant:died', e => { const g = e.giant; if (!g) return; if (g.human && !g.boss) return; tmp.copy(g.position); tmp.y += (g.height || 7) * .55; vfx.wisp(tmp, g.kind === 'king' || !!g.boss); });
  events.on('hero:hit', () => { if (hero) { tmp.copy(hero.position); tmp.y += 1.2; for (let i = 0; i < 10; i++) E(DROP, tmp.x, tmp.y, tmp.z, rnd(-3, 3), rnd(0, 4), rnd(-3, 3), rnd(.25, .45), rnd(.04, .08), .02, C.blood, 1, 12, 1); } });
  events.on('hero:roll', () => { if (hero) vfx.dust(hero.position.x, hero.position.z, .28); });
  events.on('hero:drink', () => { if (hero) for (let i = 0; i < 10; i++) { const a = rnd(TAU); E(GLOW, hero.position.x + Math.sin(a) * .5, hero.position.y + rnd(.2, 1.2), hero.position.z + Math.cos(a) * .5, 0, rnd(.6, 1.4), 0, rnd(.7, 1.1), .1, .03, i % 2 ? C.wine : C.gold, .9); } });
  events.on('hero:step', e => {
    if (!hero) return; foot = -foot; const y = hero.yaw || 0, x = hero.position.x + Math.cos(y) * .16 * foot, z = hero.position.z - Math.sin(y) * .16 * foot;
    if (wetAt(x, z)) { vfx.splash(x, z, .08); return; } const n = (e.speed || 0) > 7 ? 3 : (e.speed || 0) > 4 ? 2 : 1, g = groundAt(x, z);
    for (let i = 0; i < n; i++) E(PUFF, x + rnd(-.1, .1), g + .08, z + rnd(-.1, .1), -Math.sin(y) * rnd(.3, 1), rnd(.3, .7), -Math.cos(y) * rnd(.3, 1), rnd(.3, .5), .06, rnd(.18, .3), C.dust, .4, 0, 2.5);
  });
  return vfx;
}
