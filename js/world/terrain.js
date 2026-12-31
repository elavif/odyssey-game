import * as THREE from 'three';
// Telepylos: ground, cliffs, sea, sky and light. x east, z south, y up, sea level 0.
// The ground is a 1 m height grid; heightAt() reads the very triangles that are drawn. The cliffs are a strip swept
// along one shoreline curve (the "coast"): in from the west, round the western headland, round harbour, shore and town,
// and out again past the eastern headland. A signed distance to that curve decides where one can walk.

const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, v) => { v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); };
const hash = (x, y = 0) => { const s = Math.sin(x * 127.1 + y * 311.7 + 17.3) * 43758.5453; return s - Math.floor(s); };
function noise(x, y) { // value noise, 0..1
  const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
  return lerp(lerp(hash(i, j), hash(i + 1, j), a), lerp(hash(i, j + 1), hash(i + 1, j + 1), a), b);
}

// ---------------------------------------------------------------- layout
const SUN_AZ = 24 * Math.PI / 180, SUN_EL = 20 * Math.PI / 180;   // dusk sun: a little south of west
const NOTCH_X = -46, NOTCH_Z = 9;                                 // gap in the west cliff that the sun shines through
const COAST = [[-330, 190], [-250, 168], [-180, 176], [-120, 152], [-75, 158], [-44, 143], [-22, 142], [-11.5, 136], [-9.6, 127], [-15, 119.5],
  [-32, 110], [-45, 94], [-50, 76], [-49, 56], [-46, 38], [-47, 20], [-46, 2], [-47, -16], [-44, -34], [-37, -46], [-34, -53], [-40, -62], [-46, -76],
  [-45, -92], [-38, -105], [-32, -114], [-33, -126], [-42, -140], [-58, -150], [-62, -161], [-50, -163], [-32, -152], [-21, -136], [-18, -120], [-10, -112],
  [6, -113], [24, -111], [39, -103], [46, -90], [46, -75], [40, -61], [35, -52], [38, -45], [43, -36], [45, -24], [46, -8], [47, 10], [46, 28],
  [47, 44], [50, 60], [49, 80], [44, 96], [31, 110], [15, 119], [9.6, 126], [10.5, 134], [22, 139], [46, 137], [80, 152], [125, 146], [190, 172], [260, 164], [330, 186]];
const STACKS = [[17, 214, 7, 24], [-36, 184, 9, 31], [-52, 197, 5, 15], [70, 196, 8, 27], [-8, 300, 11, 34], [-120, 230, 13, 40], [130, 240, 10, 30], [26, 205, 3, 8]];
const X0 = -72, Z0 = -168, NX = 145, NZ = 325;                    // 1 m grid nodes
const WALK_MARGIN = 1.8, WADE = -0.9;

const notchAt = (x, z) => Math.abs(z - NOTCH_Z - (NOTCH_X - x) * Math.tan(SUN_AZ));
const roadX = z => 1.6 * Math.sin(z * 0.075) * sstep(-30, -45, z) * sstep(-90, -78, z);

/** Ground without cliffs. */
function groundRaw(x, z) {
  const shoreline = 28 + 1.8 * Math.sin(x * 0.085 + 0.6) + 0.9 * Math.sin(x * 0.21) - 3.2 * sstep(30, 46, Math.abs(x));
  const d = shoreline - z;                                        // metres inland
  let y;
  if (d > 0) { const t = clamp(d / 17, 0, 1); y = 2 * (1 - (1 - t) * (1 - t)); }
  else y = -12 * (1 - Math.exp(0.0085 * d - 0.0009 * d * d));
  const flat = sstep(4, 16, d);
  y += flat * ((noise(x * 0.11 + 9, z * 0.11) - 0.5) * 0.34 + (noise(x * 0.33, z * 0.33 + 5) - 0.5) * 0.1);
  const up = sstep(-42, -74, z);
  y += 5.9 * up + 0.4 * sstep(-74, -92, z) + 7 * sstep(-108, -150, z);
  const off = Math.abs(x - roadX(z));
  y += up * sstep(4, 12, off) * (noise(x * 0.09, z * 0.09 + 40) - 0.45) * 0.8;
  if (z < -26 && z > -94) y -= 0.12 * sstep(3.2, 1.6, off) * sstep(-26, -34, z); // worn track
  return y;
}

// ---------------------------------------------------------------- coast curve and distance grid
function buildCoast() {
  const curve = new THREE.CatmullRomCurve3(COAST.map(p => new THREE.Vector3(p[0], 0, p[1])), false, 'centripetal');
  const len = curve.getLength(), n = Math.round(len / 1.5); curve.arcLengthDivisions = n * 2; curve.updateArcLengths();
  const raw = curve.getSpacedPoints(n), P = [];
  for (let i = 0; i <= n; i++) { // roughen, less so at the mouth
    const a = raw[Math.max(0, i - 1)], b = raw[Math.min(n, i + 1)], p = raw[i], l = Math.hypot(b.x - a.x, b.z - a.z), k = Math.hypot(p.x, p.z - 126) < 22 ? 0.3 : 1;
    const o = k * ((noise(i * 0.12, 3) - 0.5) * 3.2 + (noise(i * 0.31, 8) - 0.5) * 1.2);
    P.push({ x: p.x - (b.z - a.z) / l * o, z: p.z + (b.x - a.x) / l * o, s: i * len / n });
  }
  return { P, len };
}
const _near = { d: 0, s: 0 };
function nearest(P, x, z, out = _near) {
  let best = 1e9, bs = 0;
  for (let i = 0; i < P.length - 1; i++) {
    const a = P[i], b = P[i + 1], ex = b.x - a.x, ez = b.z - a.z;
    const t = clamp(((x - a.x) * ex + (z - a.z) * ez) / (ex * ex + ez * ez), 0, 1), dx = x - a.x - ex * t, dz = z - a.z - ez * t, d = dx * dx + dz * dz;
    if (d < best) { best = d; bs = lerp(a.s, b.s, t); }
  }
  out.d = Math.sqrt(best); out.s = bs; return out;
}
function insideOpen(P, x, z) { // true on the harbour, shore, town and open-sea side
  let c = false;
  const test = (ax, az, bx, bz) => { if ((az > z) !== (bz > z) && x < (bx - ax) * (z - az) / (bz - az) + ax) c = !c; };
  for (let i = 0; i < P.length - 1; i++) test(P[i].x, P[i].z, P[i + 1].x, P[i + 1].z);
  const a = P[0], b = P[P.length - 1]; test(b.x, b.z, b.x, 3000); test(b.x, 3000, a.x, 3000); test(a.x, 3000, a.x, a.z);
  return c;
}

/** Height of the cliff top, by position. */
function topAt(x, z) {
  let h = 37 + 13 * (noise(x * 0.035 + 3, z * 0.035) - 0.4) + 6 * sstep(-50, -95, z);
  if (z > 104) h = lerp(h, x < 0 ? 40 : 34, sstep(104, 120, z));
  h -= 9 * sstep(22, 6, Math.hypot(x + 26, z + 128) - 6);          // lower where the northern road leaves
  if (x < -30 && z > -50 && z < 110) h = Math.min(h, 9.5 + 38 * sstep(3, 50, notchAt(x, z)));
  return h;
}

// ---------------------------------------------------------------- cliffs
const C = h => new THREE.Color(h);
const ROCK = [C(0xe2cfac), C(0xd3b98f), C(0xc9ad8a), C(0xdcc8a8), C(0xb99a7c), C(0xe6d6b8)], ROCK_SOFT = C(0x8f7763), MOSS = C(0x76804a), WET = C(0x3f4640), FAR = C(0x7d6675);
const STRATA = (() => { // beds of uneven thickness; thick ones get a middle row so that their faces break into planes
  const out = []; let y = -5, k = 0;
  while (y < 60) {
    const q = hash(k, 1), soft = k > 1 && q < 0.3 && !out[out.length - 1].soft, t = soft ? 0.8 + hash(k, 2) * 1.3 : 2.2 + hash(k, 3) ** 2 * 8;
    out.push({ y, y1: y + t, soft, k }); y += t; k++;
  }
  return out;
})();
class Soup { // growing triangle list with colours, flat shaded
  constructor() { this.p = []; this.c = []; this.i = []; }
  v(x, y, z, c, m = 1) { this.p.push(x, y, z); this.c.push(c.r * m, c.g * m, c.b * m); return this.p.length / 3 - 1; }
  geo() {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setIndex(this.i); g.computeVertexNormals(); g.computeBoundingSphere(); return g;
  }
}
/** Sweep a stratified rock wall along points P ({x,z,s}); the rock lies to the right of travel when side = 1. */
function sweepCliff(soup, P, len, { side = 1, top, setback, seed = 0, close = false, capTo = 11 }) {
  // Blocks of rock of very uneven width, grouped into buttresses. Columns bunch at the joints so that these stay crisp.
  const cols = []; let s = 0, b = seed * 100, group = 0, gEnd = 0, gOff = 0, gTop = 0;
  while (s < len) {
    if (s >= gEnd) { group++; gEnd = s + 9 + hash(group, seed + 1) * 20; gOff = hash(group, seed + 2) ** 1.4 * 4.2; gTop = (hash(group, seed + 3) - 0.5) * 11; }
    const crack = hash(b, 5) < 0.13, w = Math.min(len - s, crack ? 1 + hash(b, 6) * 1.3 : 2.4 + hash(b, 6) * hash(b, 7) * 11), n = Math.max(0, Math.round(w / 1.9) - 1), B = { b, crack, off: gOff + hash(b, 3) * 1.3, top: gTop + (hash(b, 11) - 0.5) * 5, s: s + w / 2 };
    cols.push([s + 0.15, B, false, b]); for (let i = 1; i <= n; i++) cols.push([s + w * (i + (hash(b, i) - 0.5) * 0.6) / (n + 1), B]); cols.push([s + w - 0.15, B, false, b + 1]);
    s += w; b++;
  }
  if (close) cols.push([len, cols[0][1], true, cols[0][3]]);
  const rows = STRATA.length * 3 + 2, base = soup.p.length / 3, col = new THREE.Color(), at = { x: 0, z: 0, j: 0 };
  const point = q => { let j = at.j; if (q < P[j].s) j = 0; while (j < P.length - 2 && P[j + 1].s < q) j++; const a = P[j], c = P[j + 1], t = clamp((q - a.s) / (c.s - a.s), 0, 1); at.x = lerp(a.x, c.x, t); at.z = lerp(a.z, c.z, t); at.j = j; };
  cols.forEach(([cs, B, wrap, joint = -1], ci) => {
    point(B.s); const k = setback(at.x, at.z), blockTop = top(at.x, at.z), blk = B.b;
    point(wrap ? cols[0][0] : cs); let { x, z } = at; const j = at.j, x1 = x, z1 = z, cj = wrap ? 0 : ci, m1 = P.length - 1;
    const p0 = P[close ? (j - 2 + m1) % m1 : Math.max(0, j - 2)], p1 = P[close ? (j + 3) % m1 : Math.min(m1, j + 3)];
    let nx = -(p1.z - p0.z), nz = p1.x - p0.x; const l = Math.hypot(nx, nz) * side; nx /= l; nz /= l;   // into the rock
    const H = Math.max(5, blockTop + B.top * k + (hash(cj, 12) - 0.5) * 2.6 - (B.crack ? 4 * k : 0)), warp = 2.4 * Math.sin(x * 0.03 + 1) + 2.1 * Math.sin(z * 0.041);
    const edge = r => STRATA[r] ? STRATA[r].y + warp + (hash(cj, r + 100) - 0.5) * 0.7 + (hash(blk, r + 140) - 0.5) * 0.9 : 70;
    const cr0 = hash(blk, 8) * 0.5 * STRATA.length, crackHere = r => B.crack && r >= cr0; let set = 0, over = 0;
    for (let r = 0; r < STRATA.length; r++) {
      const st = STRATA[r], run = noise(cs * 0.055 + r * 13.7, r * 3.1 + seed), ledge = sstep(0.42, 0.85, run);   // ledges come and go along the wall
      if (joint >= 0) { const q = (hash(joint, r + 700) - 0.5) * 1.5; x = x1 + nz * q; z = z1 - nx * q; }   // joints step sideways from bed to bed
      if (r > 1) set += (st.soft ? 0.15 : 0.06 + ledge * 2.7) * k;
      const deep = crackHere(r) ? 1.5 : 0, own = B.off * Math.max(k, 0.3) + hash(blk * 3, r) * 0.7 * k + deep + (st.soft ? 0.5 : 0);
      let y0 = r ? edge(r) : -8, y1 = edge(r + 1); if (y1 < y0 + 0.1) y1 = y0 + 0.1;
      if (y0 > H) { y0 = H; over++; set += 0.6 * k; } if (y1 > H) y1 = H + (hash(cj, 40) - 0.5) * 0.4;
      const o0 = set + own + (hash(cj, r) - 0.5) * 0.7, o1 = set + own + 0.22 + (hash(cj, r + 200) - 0.5) * 0.7, om = (o0 + o1) / 2 + (hash(cj, r + 300) - 0.6) * 1.1, f = 0.3 + 0.4 * hash(cj, r + 400), topped = over > 0;
      const tone = noise(cs * 0.03 + r * 5.3, r * 1.7) * 6;
      col.copy(st.soft ? ROCK_SOFT : ROCK[st.k * 5 % ROCK.length]).lerp(ROCK[Math.floor(tone) % 6], 0.45);
      if (!st.soft && y0 > 5) col.lerp(MOSS, topped ? 0.35 : 0.45 * ledge * hash(blk, r + 60));
      if (y0 < 1.5) col.lerp(WET, z > 22 ? 0.75 : 0.15);
      const m = (deep ? 0.62 : 0.95 + (hash(blk, r + 80) - 0.5) * 0.12) * (0.93 + hash(cj, r + 3) * 0.12);
      soup.v(x + nx * o0, y0, z + nz * o0, col, m * 0.8); soup.v(x + nx * om, lerp(y0, y1, f), z + nz * om, col, m); soup.v(x + nx * o1, y1, z + nz * o1, col, m * 1.06);
    }
    set += capTo * k; soup.v(x + nx * set, H - 1.2, z + nz * set, MOSS, 0.9); soup.v(x + nx * (set + 0.6), -6, z + nz * (set + 0.6), ROCK_SOFT, 0.9); // top and back
  });
  for (let i = 0; i < cols.length - 1; i++) for (let r = 0; r < rows - 1; r++) {
    const a = base + i * rows + r, d = a + rows, flip = hash(i, r + 500) < 0.5;   // mixed diagonals: no regular weave
    const t = flip ? [a, a + 1, d + 1, a, d + 1, d] : [a, a + 1, d, d, a + 1, d + 1];
    if (side > 0) soup.i.push(...t); else soup.i.push(t[0], t[2], t[1], t[3], t[5], t[4]);
  }
}

function buildCliffs(coast) {
  const soup = new Soup(), { P, len } = coast;
  sweepCliff(soup, P, len, { side: -1, top: topAt, setback: (x, z) => z > 100 && Math.abs(x) < 70 ? lerp(0.95, 0.42, sstep(100, 118, z) * sstep(70, 30, Math.abs(x))) : 0.95 });
  STACKS.forEach(([cx, cz, r, h], n) => {
    const Q = [], N = 24; let L = 0;
    for (let i = 0; i <= N; i++) { const a = i / N * Math.PI * 2, q = r * (0.8 + 0.4 * hash(i % N, n + 50)); Q.push({ x: cx + Math.cos(a) * q * 1.2, z: cz + Math.sin(a) * q, s: 0 }); if (i) L += Math.hypot(Q[i].x - Q[i - 1].x, Q[i].z - Q[i - 1].z); Q[i].s = L; }
    sweepCliff(soup, Q, L, { side: 1, top: () => h, setback: () => Math.min(0.5, r * 0.035), seed: n + 9, close: true, capTo: r * 0.35 / Math.min(0.5, r * 0.035) });
  });
  // plateau and the mountains behind
  const S = 7, gx0 = -340, gz0 = -330, gx = 98, gz = 76, idx = new Int32Array(gx * gz).fill(-1), col = new THREE.Color();
  for (let j = 0; j < gz; j++) for (let i = 0; i < gx; i++) {
    const x = gx0 + (i + (hash(i, j) - 0.5) * 0.7) * S, z = gz0 + (j + (hash(j, i + 7) - 0.5) * 0.7) * S;
    if (insideOpen(P, x, z)) continue; const q = nearest(P, x, z); if (q.d < 5) continue;
    const far = sstep(12, 110, q.d), ridge = 1 - Math.abs(noise(x * 0.018 + 5, z * 0.018) * 2 - 1);
    let h = topAt(x, z) - 1.5 + 5 * hash(i, j + 90) * sstep(8, 20, q.d) + far * (ridge * ridge * 62 * (0.35 + 0.65 * sstep(-20, -130, z)) + 45 * sstep(-90, -190, z)) - 26 * far * sstep(40, 130, z);
    if (x < NOTCH_X) h = Math.min(h, 7 - far * 5 + 0.85 * Math.max(0, notchAt(x, z) - 7));
    col.copy(ROCK[Math.floor(hash(i, j) * 6)]).lerp(MOSS, 0.5 * (1 - far) + 0.1).lerp(FAR, 0.7 * far); idx[j * gx + i] = soup.v(x, q.d < 12 ? -3 : Math.max(h, 1.5), z, col, 0.95);
  }
  for (let j = 0; j < gz - 1; j++) for (let i = 0; i < gx - 1; i++) {
    const a = idx[j * gx + i], b = idx[j * gx + i + 1], c = idx[(j + 1) * gx + i], d = idx[(j + 1) * gx + i + 1];
    if (b >= 0 && c >= 0) { if (a >= 0) soup.i.push(a, c, b); if (d >= 0) soup.i.push(b, c, d); }
  }
  // fallen blocks along the foot of the wall
  const ico = new THREE.DodecahedronGeometry(1, 0).attributes.position, v = new THREE.Vector3(), e = new THREE.Euler();
  for (let n = 0, s = 0; s < len; n++, s += 1.6 + hash(n, 1) * 5) {
    const k = Math.min(P.length - 2, Math.floor(s / len * (P.length - 1))), a = P[k], b = P[k + 1], l = Math.hypot(b.x - a.x, b.z - a.z), big = hash(n, 2) ** 3;
    const r = 0.35 + big * 1.5, o = 1.1 - r * 0.75, x = a.x + (b.z - a.z) / l * o, z = a.z - (b.x - a.x) / l * o; if (z > 160) continue;
    const y = Math.max(groundRaw(x, z), -1.2) + r * 0.2; e.set(hash(n, 3) * 6, hash(n, 4) * 6, hash(n, 5) * 6);
    col.copy(ROCK[n % 6]).multiplyScalar(0.92); if (y < 0.7 && z > 20) col.lerp(WET, 0.6);
    for (let i = 0; i < ico.count; i++) { v.fromBufferAttribute(ico, i); v.multiplyScalar(r); v.y *= 0.75; v.applyEuler(e); soup.i.push(soup.v(x + v.x, y + v.y, z + v.z, col)); }
  }
  return soup.geo();
}

// ---------------------------------------------------------------- shaders
const NOISE_GLSL = /* glsl */`
float h21(vec2 p){ p=fract(p*vec2(.1031,.1030)); p+=dot(p,p.yx+33.33); return fract((p.x+p.y)*p.x*7.13); }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
`;
const SKY_GLSL = NOISE_GLSL + /* glsl */`
uniform vec3 uSunDir,uTop,uMid,uHorSun,uHorFar,uGlow,uDisc,uCloudLit,uCloudDark; uniform float uTime,uStars,uDiscSize,uCloudAmt;
vec3 skyBase(vec3 d){
  float h=max(d.y,0.), a=dot(normalize(d.xz+1e-5),normalize(uSunDir.xz))*.5+.5;
  vec3 hor=mix(uHorFar,uHorSun,a*a);
  vec3 c=mix(hor,uMid,smoothstep(0.,mix(.38,.72,a),h));
  c=mix(c,uTop,smoothstep(mix(.25,.5,a),mix(.8,1.,a),h));
  float g=max(dot(d,uSunDir),0.);
  return c+uGlow*(pow(g,5.)*.22+pow(g,28.)*.5+pow(g,220.)*.9);
}`;
const skyVert = /* glsl */`varying vec3 vDir; void main(){ vDir=position; vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.); gl_Position=p.xyww; }`;
const skyFrag = SKY_GLSL + /* glsl */`
varying vec3 vDir; uniform float uEnv;
float fbm(vec2 p){ float s=0.,a=.5; for(int i=0;i<5;i++){ s+=a*vn(p); p=mat2(1.6,1.2,-1.2,1.6)*p+3.1; a*=.5; } return s; }
void main(){
  vec3 d=normalize(vDir), c=skyBase(d); float g=max(dot(d,uSunDir),0.);
  if(uEnv<.5){
    if(uStars>0.&&d.y>0.){ // stars on a cube-ish lattice
      vec3 q=d*150.; vec3 id=floor(q); float r=h21(id.xy+id.z*17.7); vec3 f=fract(q)-.5;
      float tw=.7+.3*sin(uTime*2.+r*90.); c+=uStars*step(.988,r)*smoothstep(.34,.0,length(f))*tw*mix(vec3(1.,.85,.7),vec3(.75,.85,1.),fract(r*77.))*smoothstep(.05,.4,d.y)*1.6;
    }
    float rr=acos(clamp(g,0.,1.)); c=mix(c,uDisc,smoothstep(uDiscSize,uDiscSize*.86,rr));
  }
  if(d.y>.01){
    vec2 s=normalize(uSunDir.xz), p=d.xz/(d.y+.16); p=vec2(dot(p,s),dot(p,vec2(-s.y,s.x)));
    // high streaks
    vec2 q=p*vec2(1.7,.55)+vec2(uTime*.004,2.); float hi=smoothstep(.5,.82,fbm(q+fbm(q*.7)*.9));
    c=mix(c,mix(uCloudDark,uCloudLit,.35+.65*pow(g,2.)),hi*.5*uCloudAmt*smoothstep(.02,.3,d.y));
    // banked cloud, lit from the sun side, kept in crisp steps
    q=p*vec2(1.5,.42)+vec2(uTime*.009,uTime*.003)+7.3; q.x+=.5*vn(q*1.3+4.); float n=fbm(q), n2=fbm(q+vec2(.13,0.));
    float den=smoothstep(.5,.66,n), lit=clamp((n-n2)*7.+.35,0.,1.), rim=smoothstep(.7,.52,n);
    vec3 cc=mix(uCloudDark,uCloudLit,clamp(lit*(.3+.8*pow(g,1.5))+rim*.45*pow(g,3.),0.,1.));
    c=mix(c,cc,den*uCloudAmt*smoothstep(.02,.18,d.y)*.92);
  }
  if(uEnv>.5) c=mix(c,vec3(.16,.09,.07)*(uHorSun.r+.15),smoothstep(.02,-.15,d.y));
  gl_FragColor=vec4(c,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
const SEA_TEX = { x0: -96, z0: 8, w: 192, n: 256 };
const waterVert = /* glsl */`
uniform sampler2D uGround; uniform float uTime; varying vec3 vP; varying float vH;
void main(){
  vec4 w=modelMatrix*vec4(position,1.); vec2 uv=(w.xz-vec2(${SEA_TEX.x0}.,${SEA_TEX.z0}.))/${SEA_TEX.w}.;
  float dep=(uv.x<0.||uv.x>1.||uv.y<0.||uv.y>1.)?10.:max(0.,-textureLod(uGround,uv,0.).r);
  float open=smoothstep(105.,170.,w.z), amp=mix(.075,.34,open)*smoothstep(0.,3.,dep)*smoothstep(700.,200.,length(w.xz));
  float h=sin(w.z*.42+w.x*.10+uTime*1.15)*.5+sin(w.x*.31-w.z*.23+uTime*.9)*.35+sin(w.z*.17+w.x*.05+uTime*.62)*.8;
  w.y+=h*amp+.035*sin(uTime*.7+w.x*.06); vH=h; vP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w;
}`;
const waterFrag = SKY_GLSL + /* glsl */`
uniform sampler2D uGround; uniform vec3 uShallow,uDeep,uFoam,uSunCol,uRockLit,uRockDark,fogColor; uniform float fogNear,fogFar; varying vec3 vP; varying float vH;
vec2 wv(vec2 p,vec2 k,float w,float a){ return k*(a*cos(dot(p,k)+w*uTime)); }
void main(){
  vec3 V=cameraPosition-vP; float dist=length(V); V/=dist; vec2 p=vP.xz;
  vec2 uv=(p-vec2(${SEA_TEX.x0}.,${SEA_TEX.z0}.))/${SEA_TEX.w}.; bool oob=uv.x<0.||uv.x>1.||uv.y<0.||uv.y>1.;
  vec2 g=oob?vec2(-10.,30.):texture2D(uGround,uv).rg; float dep=vP.y-g.r, open=smoothstep(105.,170.,p.y);
  // surface slope: a few long waves plus drifting ripples that fade with distance
  vec2 w=p+vec2(vn(p*.23+uTime*.11),vn(p*.21-uTime*.13))*2.2;
  vec2 s=wv(w,vec2(.10,.42),1.15,.10)+wv(w,vec2(.31,-.23),.9,.10)+wv(w,vec2(-.72,.55),1.6,.055)+wv(w,vec2(.9,1.15),2.1,.034)+wv(w,vec2(-1.7,.6),2.6,.02);
  float e=.09, det=exp(-dist*.012); vec2 r1=p*1.7+vec2(uTime*.5,uTime*.33), r2=p*4.1-vec2(uTime*.7,-uTime*.45);
  float a0=vn(r1),b0=vn(r2); s+=det*(vec2(vn(r1+vec2(e,0.))-a0,vn(r1+vec2(0.,e))-a0)/e*.16+vec2(vn(r2+vec2(e,0.))-b0,vn(r2+vec2(0.,e))-b0)/e*.085);
  s*=mix(1.,1.5,open)*mix(.35,1.,smoothstep(0.,2.,dep)); vec3 N=normalize(vec3(-s.x,1.,-s.y));
  float nv=max(dot(N,V),.02), fr=.03+.97*pow(1.-nv,5.); fr=min(fr,.55);
  vec3 R=reflect(-V,N); R.y=abs(R.y); vec3 refl=skyBase(R);
  // the cliffs stand in the reflection inside the harbour
  float side=dot(normalize(R.xz+1e-4),normalize(uSunDir.xz)); vec3 rock=mix(uRockDark,uRockLit,smoothstep(.35,-.6,side));
  float wall=(1.-open)*smoothstep(.62,.5,R.y+.1*vn(p*.4))*(1.-smoothstep(.86,.97,side)); refl=mix(refl,rock,wall*.85);
  vec3 body=mix(uShallow,uDeep,smoothstep(.2,6.,dep)); body+=uShallow*.35*smoothstep(.5,2.2,vH)*open; vec3 c=mix(body,refl,fr);
  // sun on the water: a broad sheen and hard sparkles
  vec3 H=normalize(V+uSunDir); float nh=max(dot(N,H),0.); float sp=pow(nh,90.)*.35+smoothstep(.9955,.9985,nh)*2.2*(.4+.6*b0);
  c+=uSunCol*sp;
  // foam: a breathing line at the beach, thin lines rolling in behind it, and wash against rock
  float n=vn(p*.55+uTime*.12), m=vn(p*3.4-uTime*.2), k=vn(p*9.+uTime*.3); float lace=smoothstep(.28,.62,m*.6+k*.4);
  float reach=.16+.10*sin(uTime*.8+n*5.+p.x*.12);
  float f=smoothstep(reach,reach*.35,dep)*(.55+.45*lace);
  float roll=sin(dep*8.+uTime*1.25+vn(p*.16)*2.5+m*.5); f=max(f,smoothstep(.9,.995,roll)*smoothstep(.25,.6,vn(p*vec2(.22,.5)+uTime*.05))*smoothstep(1.35,.25,dep)*smoothstep(.02,.2,dep)*lace*.9);
  float rockD=g.g; f=max(f,smoothstep(1.0+.5*sin(uTime*.9+n*7.),.1,rockD-m*.5)*mix(.35,lace,exp(-dist*.015))*.7*smoothstep(.4,1.,dep));
  f=max(f,open*smoothstep(1.32,1.6,vH+m*.35)*lace*.4);
  c=mix(c,uFoam,clamp(f,0.,1.));
  float alpha=max(clamp(f,0.,1.),max(1.-exp(-.5*max(dep,0.)/max(V.y,.05)),smoothstep(.3,2.6,dep)*.97)); if(dep<0.) alpha*=smoothstep(-.05,0.,dep);
  float fog=smoothstep(fogNear,fogFar,dist); vec3 hz=skyBase(normalize(vec3(-V.x,.004,-V.z))); c=mix(c,mix(fogColor,hz,smoothstep(110.,420.,dist)),max(fog,smoothstep(260.,820.,dist)));
  gl_FragColor=vec4(c,alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
/** Fine surface detail in world space for the big static meshes, so they hold up near the camera. */
function detail(mat, body) {
  mat.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWp=(modelMatrix*vec4(position,1.)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;\n' + NOISE_GLSL).replace('#include <color_fragment>', '#include <color_fragment>\n{ float D=length(vViewPosition); ' + body + ' }');
  };
  mat.customProgramCacheKey = () => body; return mat;
}

// ---------------------------------------------------------------- times of day
const dir = (az, el) => new THREE.Vector3(-Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el));
const TIMES = {
  dusk: { sunDir: dir(SUN_AZ, SUN_EL), sun: 0xffb06a, sunI: 5.2, hemiSky: 0x8a86dc, hemiGround: 0x8a6a62, hemiI: 2.2, fill: 0x7d78e0, fillI: 0.75, env: 0.55, exposure: 1.0,
    fog: 0x9a5f6a, fogNear: 50, fogFar: 620, top: 0x0f0a26, mid: 0x4a2352, horSun: 0xff8a2e, horFar: 0xa04a5a, glow: 0xff7a22, disc: [7, 4.6, 2.2], discSize: 0.05, cloudLit: [1.5, 0.52, 0.17], cloudDark: 0x2b1838, cloudAmt: 1, stars: 0.5,
    shallow: 0x1f7a78, deep: 0x0a3a44, foam: 0xf3dcc4, rockLit: 0x9a6a48, rockDark: 0x1c2440, spec: [2.6, 1.25, 0.5] },
  noon: { sunDir: dir(0.7, 0.98), sun: 0xfff0d2, sunI: 4.6, hemiSky: 0xa9c6ee, hemiGround: 0xa58c66, hemiI: 2.0, fill: 0x9ab4e6, fillI: 0.4, env: 0.6, exposure: 0.9,
    fog: 0xb4c4d0, fogNear: 70, fogFar: 800, top: 0x1d4f9c, mid: 0x4f8cc8, horSun: 0xc9dbe2, horFar: 0xb7cfdd, glow: 0x6a6250, disc: [6, 5.6, 4.6], discSize: 0.03, cloudLit: [1.25, 1.2, 1.12], cloudDark: 0x8e9db4, cloudAmt: 0.85, stars: 0,
    shallow: 0x2f9c94, deep: 0x0a4358, foam: 0xf6f8f2, rockLit: 0xa8977a, rockDark: 0x5e5a5c, spec: [1.8, 1.7, 1.5] },
  night: { sunDir: dir(SUN_AZ, 0.46), sun: 0xa9c0ff, sunI: 2.0, hemiSky: 0x5f6fc0, hemiGround: 0x3c3a5a, hemiI: 1.9, fill: 0x5a5fc0, fillI: 0.5, env: 0.5, exposure: 1.05,
    fog: 0x1c2244, fogNear: 45, fogFar: 520, top: 0x04050f, mid: 0x0d1330, horSun: 0x2a3866, horFar: 0x1b2146, glow: 0x24345e, disc: [2.6, 2.8, 3.1], discSize: 0.04, cloudLit: [0.3, 0.36, 0.56], cloudDark: 0x0a0d20, cloudAmt: 0.8, stars: 1.6,
    shallow: 0x123f52, deep: 0x040f1e, foam: 0x8fa6c8, rockLit: 0x2c3454, rockDark: 0x090c1c, spec: [0.8, 0.95, 1.3] },
};

export function createTerrain({ scene, renderer }) {
  renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const coast = buildCoast(), P = coast.P;
  // ---- grids: ground height and signed distance to the cliff foot (positive in the open)
  const H = new Float32Array(NX * NZ), D = new Float32Array(NX * NZ);
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
    const x = X0 + i, z = Z0 + j, k = j * NX + i, d = nearest(P, x, z).d * (insideOpen(P, x, z) ? 1 : -1);
    D[k] = d; H[k] = groundRaw(x, z) + (z < 30 ? 0.55 * sstep(4.5, 0, d) * (0.4 + noise(x * 0.4, z * 0.4)) : 0) - (z > 30 ? 2.5 * sstep(1, -4, d) : 0);
  }
  const XM = X0 + NX - 1.001, ZM = Z0 + NZ - 1.001;
  function distAt(x, z) {
    const fx = clamp(x, X0, XM) - X0, fz = clamp(z, Z0, ZM) - Z0, i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, k = j * NX + i;
    return (D[k] * (1 - u) + D[k + 1] * u) * (1 - v) + (D[k + NX] * (1 - u) + D[k + NX + 1] * u) * v;
  }
  function heightAt(x, z) {
    if (!(x >= X0 && x <= XM && z >= Z0 && z <= ZM)) return z > 150 ? -11.9 : 42;
    const fx = x - X0, fz = z - Z0, i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, k = j * NX + i, b = H[k + 1], c = H[k + NX];
    const y = u + v <= 1 ? H[k] + (b - H[k]) * u + (c - H[k]) * v : H[k + NX + 1] + (c - H[k + NX + 1]) * (1 - u) + (b - H[k + NX + 1]) * (1 - v);
    if (D[k] > 1.5) return y;
    const d = distAt(x, z); return d >= 0 ? y : y + Math.min(-d * 7, 38);
  }
  function isWalkable(x, z) { return x > X0 && x < XM && z > -119 && z < 60 && distAt(x, z) >= WALK_MARGIN && heightAt(x, z) > WADE; }

  // ---- ground mesh, same diagonals as heightAt
  const pal = { sand: C(0xdcb878), sandPale: C(0xead092), earth: C(0xb69660), earthDark: C(0x8c6c44), grass: C(0x74893c), grassDry: C(0xa9a352), path: C(0xdabd84), wet: C(0x7d6249), sea: C(0x4b6258) };
  const pos = new Float32Array(NX * NZ * 3), colr = new Float32Array(NX * NZ * 3), c = new THREE.Color();
  for (let j = 0, k = 0; j < NZ; j++) for (let i = 0; i < NX; i++, k++) {
    const x = X0 + i, z = Z0 + j, y = H[k], big = noise(x * 0.07 + 2, z * 0.07), mid = noise(x * 0.21, z * 0.21 + 30), r = Math.hypot(x, z + 15), dd = D[k];
    c.copy(pal.earth).lerp(pal.earthDark, sstep(0.45, 0.8, mid) * 0.7).lerp(pal.path, sstep(0.55, 0.25, big) * 0.45);
    const grass = Math.max(sstep(25, 39, r + (mid - 0.5) * 22) * sstep(15, 2, z), 0.95 * sstep(-44, -56, z)) * sstep(0.24, 0.5, big * 0.5 + mid * 0.5 + 0.12);
    c.lerp(big > 0.5 ? pal.grass : pal.grassDry, grass * 0.92);
    c.lerp(mid > 0.5 ? pal.sand : pal.sandPale, sstep(3, 15, z + (big - 0.5) * 14));
    c.lerp(pal.path, sstep(4.6, 2, Math.abs(x - roadX(z)) + (mid - 0.5) * 2.4) * sstep(-22, -38, z) * sstep(-112, -84, z) * 0.9);
    if (z < -95) c.lerp(pal.path, sstep(6, 3, Math.abs(x + 26 - (z + 112) * 0.1)) * 0.8);
    if (z > 12) { c.lerp(pal.wet, sstep(0.62, 0.22, y + (mid - 0.5) * 0.25)); c.lerp(pal.sea, sstep(-0.3, -2.5, y)); }
    c.multiplyScalar((0.9 + hash(i, j) * 0.17) * lerp(0.72, 1, sstep(0.3, 5, dd)));
    pos.set([x, y, z], k * 3); colr.set([c.r, c.g, c.b], k * 3);
  }
  const index = [];
  for (let j = 0; j < NZ - 1; j++) for (let i = 0; i < NX - 1; i++) {
    const a = j * NX + i, b = a + 1, e = a + NX, f = e + 1;
    if (Math.max(D[a], D[b], D[e], D[f]) < -9) continue; // under the rock
    index.push(a, e, b, b, e, f);
  }
  const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); gg.setAttribute('color', new THREE.BufferAttribute(colr, 3)); gg.setIndex(index); gg.computeVertexNormals();
  const ground = new THREE.Mesh(gg, detail(new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }), /* glsl */`
    vec2 p=vWp.xz; float f=exp(-D*.045), a=vn(p*1.1), b=vn(p*5.3+a*2.), q=vn(p*17.);
    diffuseColor.rgb*=.93+.14*a+f*(.24*(b-.5)+.22*(q-.5)); float peb=smoothstep(.80,.86,vn(p*3.7+40.)); diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*1.25+.03,peb*f*.6*smoothstep(.1,.6,vWp.y));`));
  ground.receiveShadow = true; ground.name = 'ground'; ground.matrixAutoUpdate = false; scene.add(ground);

  const cliffs = new THREE.Mesh(buildCliffs(coast), detail(new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide }), /* glsl */`
    float t=vWp.x*.7+vWp.z*.7, y=vWp.y+.5*vn(vec2(t*.13,vWp.y*.2)), f=exp(-D*.012), g=exp(-D*.05);
    float bed=vn(vec2(t*.05,y*2.3)), fine=vn(vec2(t*.22,y*7.)), pit=vn(vec2(t*2.1,y*2.6));
    vec3 fn=normalize(cross(dFdx(vWp),dFdy(vWp))); float st=smoothstep(.75,.45,abs(fn.y))*exp(-D*.006); diffuseColor.rgb*=1.+st*(.24*(bed-.5)+f*.2*(fine-.5))+g*.34*(pit-.5); diffuseColor.rgb*=1.-st*.16*smoothstep(.62,.8,vn(vec2(t*.6,y*.12)));`));
  cliffs.receiveShadow = true; cliffs.castShadow = false; cliffs.name = 'cliffs'; cliffs.matrixAutoUpdate = false; scene.add(cliffs);

  // ---- sea
  const { x0, z0, w: tw, n: tn } = SEA_TEX, tex = new Uint16Array(tn * tn * 4), half = THREE.DataUtils.toHalfFloat;
  for (let j = 0; j < tn; j++) for (let i = 0; i < tn; i++) {
    const x = x0 + (i + 0.5) / tn * tw, z = z0 + (j + 0.5) / tn * tw, q = nearest(P, x, z), open = insideOpen(P, x, z); let d = open ? q.d : -q.d;
    for (const s of STACKS) d = Math.min(d, Math.hypot((x - s[0]) / 1.2, z - s[1]) - s[2]);
    tex.set([half(x > X0 && x < XM && z < ZM && open ? heightAt(x, z) : groundRaw(x, z)), half(d), 0, half(1)], (j * tn + i) * 4);
  }
  const groundTex = new THREE.DataTexture(tex, tn, tn, THREE.RGBAFormat, THREE.HalfFloatType); groundTex.magFilter = groundTex.minFilter = THREE.LinearFilter; groundTex.needsUpdate = true;
  const col = () => ({ value: new THREE.Color() }), U = { uTime: { value: 0 }, uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uTop: col(), uMid: col(), uHorSun: col(), uHorFar: col(), uGlow: col(), uDisc: col(), uDiscSize: { value: 0.04 },
    uCloudLit: col(), uCloudDark: col(), uCloudAmt: { value: 1 }, uStars: { value: 0 }, uEnv: { value: 0 }, uGround: { value: groundTex }, uShallow: col(), uDeep: col(), uFoam: col(), uSunCol: col(), uRockLit: col(), uRockDark: col(), fogColor: col(), fogNear: { value: 1 }, fogFar: { value: 1 } };
  const wg = new THREE.PlaneGeometry(2, 1, 150, 130), wp = wg.attributes.position;
  for (let i = 0; i < wp.count; i++) { const u = wp.getX(i), v = 0.5 - wp.getY(i); wp.setXYZ(i, 75 * u + 1100 * u ** 7, 0, 12 + 150 * v + 1100 * v ** 6); }
  const sea = new THREE.Mesh(wg, new THREE.ShaderMaterial({ uniforms: U, vertexShader: waterVert, fragmentShader: waterFrag, transparent: true }));
  sea.frustumCulled = false; sea.renderOrder = -10; sea.name = 'sea'; scene.add(sea); // drawn before other transparent things

  // ---- sky
  const sky = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 20), new THREE.ShaderMaterial({ uniforms: U, vertexShader: skyVert, fragmentShader: skyFrag, side: THREE.DoubleSide, depthWrite: false }));
  sky.frustumCulled = false; sky.renderOrder = 1000; sky.name = 'sky'; scene.add(sky);              // after the opaque things: only open sky is shaded
  const envScene = new THREE.Scene(), pmrem = new THREE.PMREMGenerator(renderer); let envRT = null;

  // ---- light
  const sun = new THREE.DirectionalLight(0xffffff, 1), hemi = new THREE.HemisphereLight(), fill = new THREE.DirectionalLight(0xffffff, 1);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.06; sun.shadow.radius = 2.5;
  Object.assign(sun.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, near: 1, far: 260 }); sun.shadow.camera.updateProjectionMatrix();
  scene.add(sun, sun.target, hemi, fill, fill.target);
  scene.fog = new THREE.Fog(0, 1, 2); scene.background = new THREE.Color();

  const sd = U.uSunDir.value, rx = new THREE.Vector3(), ry = new THREE.Vector3(), foc = new THREE.Vector3(0, 2, -15);
  function placeSun() { // move in whole shadow-map texels so that shadow edges do not crawl
    const px = 90 / 2048, a = Math.round(foc.dot(rx) / px) * px, b = Math.round(foc.dot(ry) / px) * px, d = foc.dot(sd);
    sun.target.position.set(0, 0, 0).addScaledVector(rx, a).addScaledVector(ry, b).addScaledVector(sd, d); sun.position.copy(sun.target.position).addScaledVector(sd, 130);
  }
  const api = {
    heightAt, isWalkable, colliders: [], sun, time: 'dusk',
    setTime(name) {
      const t = TIMES[name]; if (!t) return; api.time = name;
      const set = (c, v) => Array.isArray(v) ? c.setRGB(v[0], v[1], v[2]) : c.set(v);
      sd.copy(t.sunDir).normalize(); rx.set(0, 1, 0).cross(sd).normalize(); ry.crossVectors(sd, rx); placeSun();
      sun.color.set(t.sun); sun.intensity = t.sunI; hemi.color.set(t.hemiSky); hemi.groundColor.set(t.hemiGround); hemi.intensity = t.hemiI;
      fill.color.set(t.fill); fill.intensity = t.fillI; fill.position.set(-sd.x * 50, 35, -sd.z * 50);
      for (const [u, k] of [['uTop', 'top'], ['uMid', 'mid'], ['uHorSun', 'horSun'], ['uHorFar', 'horFar'], ['uGlow', 'glow'], ['uDisc', 'disc'], ['uCloudLit', 'cloudLit'], ['uCloudDark', 'cloudDark'], ['uShallow', 'shallow'], ['uDeep', 'deep'], ['uFoam', 'foam'], ['uSunCol', 'spec'], ['uRockLit', 'rockLit'], ['uRockDark', 'rockDark'], ['fogColor', 'fog']]) set(U[u].value, t[k]);
      U.uDiscSize.value = t.discSize; U.uCloudAmt.value = t.cloudAmt; U.uStars.value = t.stars; U.fogNear.value = t.fogNear; U.fogFar.value = t.fogFar;
      scene.fog.color.set(t.fog); scene.fog.near = t.fogNear; scene.fog.far = t.fogFar; scene.background.set(t.fog); renderer.toneMappingExposure = t.exposure;
      U.uEnv.value = 1; envScene.add(sky); const old = envRT; envRT = pmrem.fromScene(envScene, 0.02); scene.add(sky); U.uEnv.value = 0; // soft sky light and sheen on bronze
      scene.environment = envRT.texture; scene.environmentIntensity = t.env; old?.dispose();
    },
    update(dt, elapsed, focus) { U.uTime.value = elapsed; if (focus) foc.copy(focus); placeSun(); },
  };
  api.setTime('dusk');
  return api;
}
