// Sky, lighting, vegetation, rocks, course markers, gates and particles.
import * as THREE from 'three';
import { mulberry32, noise2, fbm, smoothstep, clamp } from './noise.js';
import { HALF_W } from './track.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

// ---------------- sky + lights ----------------
export function createSky(scene, quality) {
  const sunDir = V(-0.42, 0.24, 0.87).normalize();
  const uni = {
    uSunDir: { value: sunDir }, uSunColor: { value: new THREE.Color(1.0, 0.78, 0.52) },
    uTop: { value: new THREE.Color(0.2, 0.38, 0.72) }, uHor: { value: new THREE.Color(0.86, 0.82, 0.78) },
  };
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms: uni,
    vertexShader: 'varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position = p.xyww; }',
    fragmentShader: `uniform vec3 uSunDir, uSunColor, uTop, uHor; varying vec3 vD;
      float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
        return mix(mix(h2(i), h2(i+vec2(1,0)), f.x), mix(h2(i+vec2(0,1)), h2(i+vec2(1,1)), f.x), f.y); }
      float fb(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++){ s += a * vn(p); p *= 2.03; a *= 0.5; } return s; }
      void main(){
        vec3 d = normalize(vD); float h = d.y;
        vec3 col = mix(uHor, uTop, pow(clamp(h, 0.0, 1.0), 0.5));
        col = mix(col, uHor * 0.9, smoothstep(0.02, -0.2, h));
        float sd = max(dot(d, uSunDir), 0.0);
        col += uSunColor * (pow(sd, 1200.0) * 30.0 + pow(sd, 12.0) * 0.35 + pow(sd, 3.0) * 0.12);
        // high thin clouds
        if (h > 0.0) {
          vec2 cp = d.xz / (h + 0.12) * 1.6;
          float c = smoothstep(0.52, 0.85, fb(cp + vec2(3.0, 1.0)));
          vec3 cc = mix(vec3(1.0), uSunColor * 1.2, pow(sd, 6.0) * 0.6);
          col = mix(col, cc, c * 0.75 * smoothstep(0.0, 0.18, h));
        }
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(4000, 32, 16), mat);
  sky.frustumCulled = false; sky.renderOrder = -1; scene.add(sky);

  const hemi = new THREE.HemisphereLight(0xc4d8f2, 0x8a7a66, 1.75); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffd3a0, 2.8);
  sun.castShadow = true;
  const SM = quality === 'high' ? 2048 : 1024;
  sun.shadow.mapSize.set(SM, SM);
  const SB = quality === 'high' ? 34 : 26;
  Object.assign(sun.shadow.camera, { left: -SB, right: SB, top: SB, bottom: -SB, near: 1, far: 260 });
  sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.04;
  scene.add(sun, sun.target);
  scene.fog = new THREE.FogExp2(0xc9cdd4, quality === 'high' ? 0.0019 : 0.0015);
  return {
    sky, sun, hemi, sunDir, sunColor: uni.uSunColor.value,
    follow(p) {
      sky.position.copy(p);
      sun.position.copy(p).addScaledVector(sunDir, 120);
      sun.target.position.copy(p);
    },
  };
}

// ---------------- materials shared helpers ----------------
function snowyMaterial(baseOpts, { snowLine = 170, sway = false, cover = false } = {}) {
  const m = new THREE.MeshStandardMaterial(baseOpts);
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = m.userData.time || (m.userData.time = { value: 0 });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime; varying vec3 vWPs; varying vec3 vWNs;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        ${sway ? `{ vec4 ip = instanceMatrix * vec4(0.0,0.0,0.0,1.0);
          float k = max(position.y - 1.5, 0.0) * 0.012;
          transformed.x += sin(uTime * 1.3 + ip.x * 0.17 + ip.z * 0.11) * k;
          transformed.z += cos(uTime * 1.1 + ip.z * 0.13) * k * 0.6; }` : ''}`)
      .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
        vec4 wpS = modelMatrix * instanceMatrix * vec4(transformed, 1.0); vWPs = wpS.xyz;
        vWNs = normalize(mat3(modelMatrix * instanceMatrix) * objectNormal);`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPs; varying vec3 vWNs;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        float sn = smoothstep(${snowLine.toFixed(1)}, ${(snowLine + 70).toFixed(1)}, vWPs.y) * ${cover
          ? 'clamp(smoothstep(0.05, 0.6, normalize(vWNs).y) * (0.6 + 0.4 * sin(vWPs.x * 3.1 + vWPs.z * 2.3 + vWPs.y * 4.0)), 0.0, 0.72)'   // winter: heavy snow on every branch
          : 'smoothstep(0.35, 0.8, normalize(vWNs).y)'};
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.95, 0.99), sn);`);
  };
  m.customProgramCacheKey = () => `snowy-${snowLine}-${sway}-${cover}`;   // each variant compiles its own shader
  return m;
}

// ---------------- geometry builders ----------------
function pineGeometry(rng, hi = true) {
  const parts = [];
  const trunk = new THREE.CylinderGeometry(0.1, 0.24, 3.0, 7); trunk.translate(0, 1.5, 0);
  parts.push([trunk, new THREE.Color(0x4a3422)]);
  const layers = hi ? 7 : 5, seg = hi ? 16 : 10, step = hi ? 1.32 : 1.85;
  for (let i = 0; i < layers; i++) {
    const t = i / (layers - 1);
    const r = 2.4 * (1 - t * 0.8) * (0.9 + rng() * 0.2), h = 2.2 * (1 - t * 0.3);
    const c = new THREE.ConeGeometry(r, h * (hi ? 1 : 1.25), seg, hi ? 2 : 1, true);
    // jagged branch tips: alternate rim vertices out/in, droop the tips, shrink the middle ring
    const p = c.attributes.position;
    for (let k = 0; k < p.count; k++) {
      const y = p.getY(k), x = p.getX(k), z = p.getZ(k);
      const a = Math.atan2(z, x), idx = Math.round((a / (Math.PI * 2)) * seg);
      if (y < -h / 2 + 0.01) {
        const out = idx % 2 === 0 ? 1.12 + rng() * 0.18 : 0.62 + rng() * 0.1;
        p.setX(k, x * out); p.setZ(k, z * out); p.setY(k, y - (idx % 2 === 0 ? 0.35 + rng() * 0.2 : -0.05));
      } else if (y < h / 2 - 0.01) { p.setX(k, x * 0.85); p.setZ(k, z * 0.85); }
    }
    c.rotateY(rng() * 6.28);
    c.computeVertexNormals();
    c.translate(0, 1.9 + i * step + h / 2, 0);
    const shade = 0.72 + t * 0.4 + (rng() - 0.5) * 0.1;
    parts.push([c, new THREE.Color(0x26462c).multiplyScalar(shade)]);
  }
  const tip = new THREE.ConeGeometry(0.28, 1.1, 8); tip.translate(0, 1.9 + layers * step + 0.3, 0);
  parts.push([tip, new THREE.Color(0x2f5536)]);
  return mergeColored(parts);
}
function mergeColored(parts) {
  let vc = 0; for (const [g] of parts) vc += (g.index ? g.toNonIndexed() : g).attributes.position.count;
  const P = new Float32Array(vc * 3), N = new Float32Array(vc * 3), C = new Float32Array(vc * 3);
  let o = 0;
  for (const [g0, col] of parts) {
    const g = g0.index ? g0.toNonIndexed() : g0;
    g.computeVertexNormals();
    P.set(g.attributes.position.array, o * 3); N.set(g.attributes.normal.array, o * 3);
    for (let i = 0; i < g.attributes.position.count; i++) {
      const v = 0.88 + Math.random() * 0.24;
      C[(o + i) * 3] = col.r * v; C[(o + i) * 3 + 1] = col.g * v; C[(o + i) * 3 + 2] = col.b * v;
    }
    o += g.attributes.position.count;
  }
  const m = new THREE.BufferGeometry();
  m.setAttribute('position', new THREE.BufferAttribute(P, 3));
  m.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  m.setAttribute('color', new THREE.BufferAttribute(C, 3));
  return m;
}
function rockGeometry(seed, detail = 2) {
  const g = new THREE.IcosahedronGeometry(1, detail);
  const p = g.attributes.position;
  const sx = 1 + (seed % 3) * 0.25, sz = 0.8 + ((seed * 7) % 5) * 0.1;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const n = 1 + 0.28 * noise2(x * 1.7 + seed * 3.1, z * 1.7 + y * 1.3) + 0.12 * noise2(x * 4.3 - seed, y * 4.3 + z);
    x *= n * sx; y *= n * 0.72; z *= n * sz;
    if (y < -0.25) y = -0.25 + (y + 0.25) * 0.3;          // flattish bottom
    // facet: quantise a bit for a chiselled look
    p.setXYZ(i, x, y, z);
  }
  const ng = g.toNonIndexed(); ng.computeVertexNormals();
  return ng;
}

// ---------------- vegetation / rocks / markers ----------------
export function buildScenery(scene, track, tex, quality) {
  const hi = quality === 'high';
  const rng = mulberry32(1234);
  const colliders = [];   // {x, z, r, h}
  const b = track.bounds, PAD = 150;
  const H = track.heightAt;
  const out = { colliders, update: () => {} , materials: [] };

  // ---- pines ----
  const pineMat = snowyMaterial({ vertexColors: true, roughness: 0.9, metalness: 0 }, { snowLine: -400, sway: true, cover: true });
  out.materials.push(pineMat);
  const pineGeo = pineGeometry(rng, hi);
  const pineCount = hi ? 2600 : 1100;
  const pines = new THREE.InstancedMesh(pineGeo, pineMat, pineCount);
  pines.castShadow = true; pines.receiveShadow = false;
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
  let placed = 0, tries = 0;
  while (placed < pineCount && tries < pineCount * 30) {
    tries++;
    // bias placement towards the course so it feels like a forest run
    let x, z;
    if (rng() < 0.7) {
      const i = Math.floor(rng() * track.N), off = (rng() < 0.5 ? -1 : 1) * (HALF_W + 4 + Math.pow(rng(), 1.6) * 90);
      const th = track.TH[i];
      x = track.X[i] + Math.cos(th) * off; z = track.Z[i] - Math.sin(th) * off;
    } else { x = b.minX - PAD + rng() * (b.maxX - b.minX + 2 * PAD); z = b.minZ - PAD + rng() * (b.maxZ - b.minZ + 2 * PAD); }
    const nq = track.nearest(x, z);
    if (nq.d < HALF_W + 3.2 || track.inLake(x, z, 1.7)) continue;
    const y = H(x, z);
    const dens = (1 - smoothstep(250, 300, y)) * (0.35 + 0.65 * smoothstep(-0.2, 0.4, noise2(x / 70, z / 70)));
    if (rng() > dens) continue;
    const n = track.normalAt(x, z, 1.5); if (n[1] < 0.72) continue;
    const sc = 0.75 + rng() * 0.75;
    p.set(x, y - 0.3, z); q.setFromAxisAngle(V(0, 1, 0), rng() * 6.28); s.set(sc * (0.9 + rng() * 0.2), sc, sc * (0.9 + rng() * 0.2));
    m4.compose(p, q, s); pines.setMatrixAt(placed++, m4);
    if (nq.d < 16) colliders.push({ x, z, r: 0.35 * sc + 0.15, kind: 'tree' });
  }
  pines.count = placed; pines.instanceMatrix.needsUpdate = true; pines.computeBoundingSphere();
  scene.add(pines);

  // ---- rocks ----
  const rockMat = snowyMaterial({ map: tex.rock, roughness: 0.86, metalness: 0, normalMap: tex.nRock, normalScale: new THREE.Vector2(1.6, 1.6) }, { snowLine: -400, cover: true });
  out.materials.push(rockMat);
  const rockGeos = [rockGeometry(1), rockGeometry(2), rockGeometry(3, 1)];
  rockGeos.forEach((g) => { const uv = new Float32Array(g.attributes.position.count * 2); const pp = g.attributes.position; for (let i = 0; i < pp.count; i++) { uv[i * 2] = pp.getX(i) * 0.6 + pp.getY(i) * 0.3; uv[i * 2 + 1] = pp.getZ(i) * 0.6 + pp.getY(i) * 0.4; } g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); });
  const rockLists = [[], [], []];
  const addRock = (x, z, sc, sink = 0.35, collide = false) => {
    const y = H(x, z);
    p.set(x, y - sink * sc, z);
    q.setFromEuler(new THREE.Euler((rng() - 0.5) * 0.4, rng() * 6.28, (rng() - 0.5) * 0.4));
    s.set(sc, sc * (0.7 + rng() * 0.5), sc);
    rockLists[Math.floor(rng() * 3)].push(new THREE.Matrix4().compose(p.clone(), q.clone(), s.clone()));
    if (collide) colliders.push({ x, z, r: sc * 0.95, kind: 'rock' });
  };
  // boulders lining the course
  for (let i = 30; i < track.N - 20; i += 7) {
    if (rng() < 0.45) continue;
    const side = rng() < 0.5 ? -1 : 1, th = track.TH[i];
    const off = side * (HALF_W + 1.6 + rng() * 4.5);
    const x = track.X[i] + Math.cos(th) * off, z = track.Z[i] - Math.sin(th) * off;
    const sc = 0.5 + rng() * 1.1;
    addRock(x, z, sc, 0.3, Math.abs(off) - sc < HALF_W + 2.5);
  }
  // rock gardens: small embedded rocks on the course (bumps come from the surface itself)
  for (const f of track.features) if (f.type === 'rocks') {
    for (let k = 0; k < (hi ? 70 : 40); k++) {
      const sAt = f.s0 + 3 + rng() * (f.len - 6), u = (rng() - 0.5) * 2 * (HALF_W - 0.4);
      const pt = track.pointAt(sAt);
      addRock(pt.x + Math.cos(pt.th) * u, pt.z - Math.sin(pt.th) * u, 0.18 + rng() * 0.3, 0.55, false);
    }
  }
  // scattered rocks across the mountain
  for (let k = 0; k < (hi ? 1400 : 600); k++) {
    const x = b.minX - PAD + rng() * (b.maxX - b.minX + 2 * PAD), z = b.minZ - PAD + rng() * (b.maxZ - b.minZ + 2 * PAD);
    const nq = track.nearest(x, z); if (nq.d < HALF_W + 3) continue;
    if (track.inLake(x, z, 0.95)) continue;
    const n = track.normalAt(x, z, 2);
    if (rng() > 0.35 + (1 - n[1]) * 3) continue;
    addRock(x, z, 0.4 + Math.pow(rng(), 2) * 3.2, 0.4, false);
  }
  rockLists.forEach((list, i) => {
    const im = new THREE.InstancedMesh(rockGeos[i], rockMat, list.length);
    list.forEach((mm, k) => im.setMatrixAt(k, mm));
    im.castShadow = true; im.receiveShadow = true; im.computeBoundingSphere();
    scene.add(im);
  });

  // ---- grass tufts (lower slopes) ----
  if (true) {
    const blade = new THREE.PlaneGeometry(0.5, 0.45, 1, 1); blade.translate(0, 0.22, 0);
    const b2 = blade.clone().rotateY(Math.PI / 2);
    const tuft = mergeColored([[blade, new THREE.Color(0x7d8a45)], [b2, new THREE.Color(0x6f7d3d)]]);
    const ny = tuft.attributes.normal; for (let i = 0; i < ny.count; i++) ny.setXYZ(i, 0, 1, 0);
    const gm = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide, alphaTest: 0.5, map: grassBladeTex() });
    const count = hi ? 9000 : 3000;
    const im = new THREE.InstancedMesh(tuft, gm, count);
    let c = 0;
    for (let t = 0; t < count * 6 && c < count; t++) {
      const i = Math.floor(rng() * track.N), off = (rng() < 0.5 ? -1 : 1) * (HALF_W + 0.6 + rng() * 26);
      const th = track.TH[i];
      const x = track.X[i] + Math.cos(th) * off + (rng() - 0.5) * 3, z = track.Z[i] - Math.sin(th) * off + (rng() - 0.5) * 3;
      const y = H(x, z);
      if (true) continue;                                   // winter: no grass
      const sc = 0.7 + rng() * 0.9;
      m4.compose(p.set(x, y - 0.05, z), q.setFromAxisAngle(V(0, 1, 0), rng() * 6.28), s.set(sc, sc * (0.8 + rng() * 0.6), sc));
      im.setMatrixAt(c++, m4);
    }
    im.count = c; im.computeBoundingSphere(); im.layers.set(1); scene.add(im);
  }

  // ---- course marker poles ----
  const poleGeo = new THREE.CylinderGeometry(0.035, 0.035, 1.15, 5); poleGeo.translate(0, 0.575, 0);
  const poleMat = new THREE.MeshStandardMaterial({ roughness: 0.6 });
  const poles = [];
  for (let i = 8; i < track.N - 8; i += 9) for (const side of [-1, 1]) {
    const th = track.TH[i], off = side * (HALF_W + 0.55);
    const x = track.X[i] + Math.cos(th) * off, z = track.Z[i] - Math.sin(th) * off;
    poles.push([x, H(x, z), z, (i / 9) % 2 ? 0xd8262e : 0xf3f3f3]);
  }
  const pim = new THREE.InstancedMesh(poleGeo, poleMat, poles.length);
  const col = new THREE.Color();
  poles.forEach(([x, y, z, c], k) => { m4.makeTranslation(x, y - 0.05, z); pim.setMatrixAt(k, m4); pim.setColorAt(k, col.setHex(c)); });
  pim.castShadow = true; pim.computeBoundingSphere(); scene.add(pim);

  // ---- trail lanterns (procedurally placed instances, emissive glass for bloom) ----
  {
    const postG = new THREE.CylinderGeometry(0.05, 0.07, 1.6, 6); postG.translate(0, 0.8, 0);
    const armG = new THREE.BoxGeometry(0.05, 0.05, 0.42); armG.translate(0, 1.55, 0.18);
    const capG = new THREE.ConeGeometry(0.17, 0.14, 4); capG.rotateY(Math.PI / 4); capG.translate(0, 1.52, 0.38);
    const glassG = new THREE.BoxGeometry(0.17, 0.24, 0.17); glassG.translate(0, 1.33, 0.38);
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x3a2a1d, roughness: 0.9 });
    const metalMat = new THREE.MeshStandardMaterial({ color: 0x1c1d20, metalness: 0.8, roughness: 0.35 });
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x332211, emissive: 0xffb45a, emissiveIntensity: 9, roughness: 0.3 });
    const spots = [];
    for (let i = 20; i < track.N - 10; i += 23) {
      const side = (Math.floor(i / 23) % 2) ? 1 : -1, th = track.TH[i];
      const off = side * (HALF_W + 1.15 + rng() * 0.5);
      const x = track.X[i] + Math.cos(th) * off, z = track.Z[i] - Math.sin(th) * off;
      spots.push([x, H(x, z) - 0.05, z, th + (side > 0 ? -Math.PI / 2 : Math.PI / 2)]);   // arm leans over the trail
      colliders.push({ x, z, r: 0.12, kind: 'tree' });
    }
    const parts = [[postG, woodMat], [armG, metalMat], [capG, metalMat], [glassG, glassMat]];
    for (const [g, m] of parts) {
      const im = new THREE.InstancedMesh(g, m, spots.length);
      spots.forEach(([x, y, z, rot], k) => { m4.compose(p.set(x, y, z), q.setFromAxisAngle(V(0, 1, 0), rot), s.set(1, 1, 1)); im.setMatrixAt(k, m4); });
      im.castShadow = m !== glassMat; im.computeBoundingSphere(); scene.add(im);
    }
    out.lanterns = spots.length;
  }

  // ---- gates ----
  const gates = [];
  const mkBanner = (text, colA, colB, w = 9.2) => {
    const c = document.createElement('canvas'); c.width = 1024; c.height = 160;
    const x = c.getContext('2d');
    if (text === 'FINISH') { for (let i = 0; i < 32; i++) for (let j = 0; j < 5; j++) { x.fillStyle = (i + j) % 2 ? '#111' : '#fff'; x.fillRect(i * 32, j * 32, 32, 32); } x.fillStyle = 'rgba(0,0,0,0.55)'; x.fillRect(250, 20, 524, 120); }
    else { const g = x.createLinearGradient(0, 0, 1024, 0); g.addColorStop(0, colA); g.addColorStop(1, colB); x.fillStyle = g; x.fillRect(0, 0, 1024, 160); }
    x.fillStyle = '#fff'; x.font = 'bold 104px Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText(text, 512, 84);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    return new THREE.Mesh(new THREE.PlaneGeometry(w, w * 160 / 1024), new THREE.MeshStandardMaterial({ map: t, roughness: 0.8 }));
  };
  const postMat = new THREE.MeshStandardMaterial({ color: 0x222428, metalness: 0.6, roughness: 0.4 });
  const addGate = (sAt, text, colA, colB) => {
    const pt = track.pointAt(sAt);
    const g = new THREE.Group();
    const w = HALF_W * 2 + 2;
    for (const side of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 4.6, 8), postMat);
      post.position.set(side * w / 2, 2.3, 0); post.castShadow = true; g.add(post);
    }
    // two single-sided faces so the text reads correctly from both directions
    const ban = mkBanner(text, colA, colB, w + 0.4); ban.position.set(0, 4.1, -0.02); ban.rotation.y = Math.PI; ban.castShadow = true; g.add(ban);
    const back = new THREE.Mesh(ban.geometry, ban.material); back.position.set(0, 4.1, 0.02); g.add(back);
    // emissive LED strips along the posts and the top edge of the banner (they bloom)
    const led = new THREE.MeshStandardMaterial({ color: 0x111111, emissive: new THREE.Color(colA || '#ffffff'), emissiveIntensity: 7 });
    for (const side of [-1, 1]) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.05, 3.4, 0.05), led);
      strip.position.set(side * (w / 2 - 0.13 * side), 1.9, 0); g.add(strip);
    }
    const top = new THREE.Mesh(new THREE.BoxGeometry(w + 0.4, 0.06, 0.06), led); top.position.set(0, 4.1 + (w + 0.4) * 80 / 1024 + 0.04, 0); g.add(top);
    const bot = top.clone(); bot.position.y = 4.1 - (w + 0.4) * 80 / 1024 - 0.04; g.add(bot);
    g.position.set(pt.x, pt.y - 0.1, pt.z); g.rotation.y = pt.th;
    scene.add(g); gates.push(g);
    return g;
  };
  addGate(track.start + 4, 'START', '#1f6fd6', '#29c5f6');
  track.checkpoints.forEach((cp, i) => addGate(cp, `CHECKPOINT ${i + 1}`, '#ff7a1a', '#f2c14e'));
  addGate(track.finish, 'FINISH');

  // finish area: hay bales and a few flags
  const baleMat = new THREE.MeshStandardMaterial({ color: 0xc9a85a, roughness: 1 });
  for (let k = -3; k <= 3; k++) for (const side of [-1, 1]) {
    const sAt = track.finish + k * 4, pt = track.pointAt(sAt), off = side * (HALF_W + 1.3);
    const x = pt.x + Math.cos(pt.th) * off, z = pt.z - Math.sin(pt.th) * off;
    const bale = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.7, 2.2), baleMat);
    bale.position.set(x, H(x, z) + 0.3, z); bale.rotation.y = pt.th; bale.castShadow = true; scene.add(bale);
  }

  out.update = (dt, t) => { pineMat.userData.time && (pineMat.userData.time.value = t); };
  return out;
}

let bladeTex = null;
function grassBladeTex() {
  if (bladeTex) return bladeTex;
  const c = document.createElement('canvas'); c.width = 64; c.height = 64; const x = c.getContext('2d');
  for (let i = 0; i < 14; i++) {
    const bx = 4 + Math.random() * 56, h = 30 + Math.random() * 32, lean = (Math.random() - 0.5) * 18;
    x.strokeStyle = `rgba(${200 + Math.random() * 55 | 0},${210 + Math.random() * 45 | 0},${140 + Math.random() * 60 | 0},1)`;
    x.lineWidth = 2 + Math.random() * 2; x.beginPath(); x.moveTo(bx, 64); x.quadraticCurveTo(bx + lean * 0.3, 64 - h * 0.6, bx + lean, 64 - h); x.stroke();
  }
  bladeTex = new THREE.CanvasTexture(c); bladeTex.colorSpace = THREE.SRGBColorSpace;
  return bladeTex;
}

// ---------------- particles ----------------
function dotTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.4, 'rgba(255,255,255,0.6)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); return t;
}
export function createParticles(scene, quality) {
  const hi = quality === 'high';
  const tex = dotTexture();
  // snowfall around the camera
  const SN = hi ? 1600 : 700;
  const sg = new THREE.BufferGeometry(), sp = new Float32Array(SN * 3);
  for (let i = 0; i < SN; i++) { sp[i * 3] = (Math.random() - 0.5) * 60; sp[i * 3 + 1] = Math.random() * 30; sp[i * 3 + 2] = (Math.random() - 0.5) * 60; }
  sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
  const snowMat = new THREE.PointsMaterial({ map: tex, size: 0.13, transparent: true, depthWrite: false, opacity: 0.85, color: 0xffffff });
  const snow = new THREE.Points(sg, snowMat); snow.frustumCulled = false; snow.layers.set(1); scene.add(snow);
  // wheel spray (pooled)
  const PN = hi ? 700 : 320;
  const pg = new THREE.BufferGeometry();
  const pp = new Float32Array(PN * 3), pc = new Float32Array(PN * 3), vel = new Float32Array(PN * 3), life = new Float32Array(PN);
  pg.setAttribute('position', new THREE.BufferAttribute(pp, 3)); pg.setAttribute('color', new THREE.BufferAttribute(pc, 3));
  for (let i = 0; i < PN; i++) pp[i * 3 + 1] = -9999;
  const sprayMat = new THREE.PointsMaterial({ map: tex, size: 0.22, transparent: true, depthWrite: false, vertexColors: true, opacity: 0.8 });
  const spray = new THREE.Points(pg, sprayMat); spray.frustumCulled = false; spray.layers.set(1); scene.add(spray);
  let head = 0;
  return {
    emit(x, y, z, vx, vy, vz, color, n = 1, spread = 1) {
      for (let k = 0; k < n; k++) {
        const i = head; head = (head + 1) % PN;
        pp[i * 3] = x + (Math.random() - 0.5) * 0.3; pp[i * 3 + 1] = y; pp[i * 3 + 2] = z + (Math.random() - 0.5) * 0.3;
        vel[i * 3] = vx + (Math.random() - 0.5) * 2 * spread; vel[i * 3 + 1] = vy + Math.random() * 1.6 * spread; vel[i * 3 + 2] = vz + (Math.random() - 0.5) * 2 * spread;
        pc[i * 3] = color.r; pc[i * 3 + 1] = color.g; pc[i * 3 + 2] = color.b;
        life[i] = 0.6 + Math.random() * 0.6;
      }
    },
    update(dt, cam, snowAmount) {
      // snowfall follows camera, wraps
      snow.position.set(Math.floor(cam.x / 60) * 60, 0, Math.floor(cam.z / 60) * 60);
      snowMat.opacity = 0.85 * snowAmount; snow.visible = snowAmount > 0.02;
      if (snow.visible) {
        for (let i = 0; i < SN; i++) {
          let y = sp[i * 3 + 1] - dt * (1.2 + (i % 7) * 0.12);
          sp[i * 3] += Math.sin((y + i) * 0.7) * dt * 0.3;
          const wx = snow.position.x + sp[i * 3], wz = snow.position.z + sp[i * 3 + 2];
          if (y < cam.y - 8) y += 30;
          if (y > cam.y + 22) y -= 30;
          if (wx - cam.x > 30) sp[i * 3] -= 60; if (wx - cam.x < -30) sp[i * 3] += 60;
          if (wz - cam.z > 30) sp[i * 3 + 2] -= 60; if (wz - cam.z < -30) sp[i * 3 + 2] += 60;
          sp[i * 3 + 1] = y;
        }
        sg.attributes.position.needsUpdate = true;
      }
      for (let i = 0; i < PN; i++) {
        if (life[i] <= 0) continue;
        life[i] -= dt;
        vel[i * 3 + 1] -= 6 * dt;
        pp[i * 3] += vel[i * 3] * dt; pp[i * 3 + 1] += vel[i * 3 + 1] * dt; pp[i * 3 + 2] += vel[i * 3 + 2] * dt;
        vel[i * 3] *= 0.97; vel[i * 3 + 2] *= 0.97;
        if (life[i] <= 0) pp[i * 3 + 1] = -9999;
      }
      pg.attributes.position.needsUpdate = true; pg.attributes.color.needsUpdate = true;
    },
  };
}
