// Terrain meshes (LOD by distance to the course) with a splatted, procedurally textured material.
import * as THREE from 'three';
import { fbm, noise2, smoothstep, clamp } from './noise.js';
import { HALF_W } from './track.js';

// ---------- procedural textures ----------
function canvasTex(size, draw, srgb = true) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const x = c.getContext('2d'); draw(x, size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}
// tileable value noise on a canvas
function noiseLayer(x, size, scale, amp, col, seed = 0) {
  const img = x.getImageData(0, 0, size, size), d = img.data;
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    // tileable: sample on a torus
    const a = (i / size) * Math.PI * 2, b = (j / size) * Math.PI * 2;
    const nx = Math.cos(a) * scale + seed, ny = Math.sin(a) * scale, nz = Math.cos(b) * scale, nw = Math.sin(b) * scale;
    const n = (fbm(nx + nz * 0.7, ny + nw * 0.7, 4) + fbm(nz - seed, nw + nx * 0.3, 3) * 0.5) * amp;
    const k = (j * size + i) * 4;
    d[k] = clamp(d[k] + n * col[0], 0, 255); d[k + 1] = clamp(d[k + 1] + n * col[1], 0, 255); d[k + 2] = clamp(d[k + 2] + n * col[2], 0, 255);
  }
  x.putImageData(img, 0, 0);
}
function speckle(x, size, n, colors, rmin, rmax, alpha = 1) {
  for (let i = 0; i < n; i++) {
    const c = colors[(Math.random() * colors.length) | 0];
    x.fillStyle = c; x.globalAlpha = alpha * (0.5 + Math.random() * 0.5);
    const r = (rmin + Math.random() * (rmax - rmin)) * size / 512, px = Math.random() * size, py = Math.random() * size;
    for (const ox of [-size, 0, size]) for (const oy of [-size, 0, size]) {
      x.beginPath(); x.ellipse(px + ox, py + oy, r, r * (0.6 + Math.random() * 0.5), Math.random() * 3, 0, 7); x.fill();
    }
  }
  x.globalAlpha = 1;
}
// tangent-space normal map from an albedo canvas (luminance used as height), tileable
function normalMapFrom(srcTex, strength, blur = 1) {
  const src = srcTex.image, size = src.width;
  const d = src.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, size, size).data;
  let H = new Float32Array(size * size);
  for (let i = 0; i < size * size; i++) H[i] = (d[i * 4] * 0.3 + d[i * 4 + 1] * 0.59 + d[i * 4 + 2] * 0.11) / 255;
  const w = (i) => (i + size) % size;
  for (let b = 0; b < blur; b++) {
    const T = new Float32Array(size * size);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      let a = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) a += H[w(y + j) * size + w(x + i)];
      T[y * size + x] = a / 9;
    }
    H = T;
  }
  const c = document.createElement('canvas'); c.width = c.height = size;
  const ctx = c.getContext('2d'), img = ctx.createImageData(size, size), o = img.data;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const dx = (H[y * size + w(x + 1)] - H[y * size + w(x - 1)]) * strength;
    const dy = (H[w(y - 1) * size + x] - H[w(y + 1) * size + x]) * strength;   // image rows run against +v
    const l = Math.hypot(dx, dy, 1), k = (y * size + x) * 4;
    o[k] = (-dx / l * 0.5 + 0.5) * 255; o[k + 1] = (-dy / l * 0.5 + 0.5) * 255; o[k + 2] = (1 / l * 0.5 + 0.5) * 255; o[k + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.colorSpace = THREE.NoColorSpace;
  return t;
}
export function makeTerrainTextures(size = 512) {
  const snow = canvasTex(size, (x, s) => {
    x.fillStyle = '#e9eef5'; x.fillRect(0, 0, s, s);
    noiseLayer(x, s, 3, 22, [0.8, 0.9, 1.0], 1);
    speckle(x, s, 300, ['#d6dfeb', '#ffffff'], 2, 9, 0.5);
  });
  const rock = canvasTex(size, (x, s) => {
    x.fillStyle = '#7b7975'; x.fillRect(0, 0, s, s);
    noiseLayer(x, s, 2.2, 55, [1, 0.97, 0.92], 5);
    noiseLayer(x, s, 9, 22, [1, 1, 1], 9);
    // cracks / strata
    x.strokeStyle = 'rgba(40,38,36,0.55)';
    for (let i = 0; i < 70; i++) {
      x.lineWidth = (0.6 + Math.random() * 2.2) * s / 512; x.beginPath();
      let px = Math.random() * s, py = Math.random() * s; x.moveTo(px, py);
      for (let k = 0; k < 6; k++) { px += (Math.random() - 0.3) * 40; py += (Math.random() - 0.5) * 18; x.lineTo(px, py); }
      x.stroke();
    }
    speckle(x, s, 400, ['#9a968f', '#5e5b57', '#a9a49a'], 1, 4, 0.6);
    speckle(x, s, 60, ['#6f7a4e', '#87915c'], 3, 10, 0.35);   // lichen
  });
  const dirt = canvasTex(size, (x, s) => {
    x.fillStyle = '#6b4f37'; x.fillRect(0, 0, s, s);
    noiseLayer(x, s, 3, 38, [1, 0.85, 0.65], 2);
    speckle(x, s, 1600, ['#8a8174', '#5a4a3a', '#9c9488', '#4a3a2b', '#a39a8c'], 1, 3.5, 0.9);  // gravel
    speckle(x, s, 120, ['#7d7a74', '#8f8a82'], 4, 9, 0.9);                                       // stones
  });
  const grass = canvasTex(size, (x, s) => {
    x.fillStyle = '#5e6f38'; x.fillRect(0, 0, s, s);
    noiseLayer(x, s, 3, 40, [0.9, 1.0, 0.5], 3);
    noiseLayer(x, s, 12, 18, [1, 1, 0.6], 7);
    speckle(x, s, 900, ['#7a8a45', '#4b5a2a', '#8f8a50', '#6b5a3a'], 1, 3, 0.7);
  });
  const bump = canvasTex(size, (x, s) => {
    x.fillStyle = '#808080'; x.fillRect(0, 0, s, s);
    noiseLayer(x, s, 6, 60, [1, 1, 1], 11);
    speckle(x, s, 1500, ['#c0c0c0', '#404040', '#a0a0a0'], 1, 3, 0.6);
  }, false);
  // PBR: matching normal maps for every layer
  const nSnow = normalMapFrom(snow, 9, 2), nRock = normalMapFrom(rock, 14, 1), nDirt = normalMapFrom(dirt, 7, 0), nGrass = normalMapFrom(grass, 8, 1);
  return { snow, rock, dirt, grass, bump, nSnow, nRock, nDirt, nGrass };
}

export function makeTerrainMaterial(tex, quality) {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, metalness: 0, normalMap: tex.nDirt });
  const hi = quality === 'high';
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { tSnow: { value: tex.snow }, tRock: { value: tex.rock }, tDirt: { value: tex.dirt }, tGrass: { value: tex.grass }, nSnow: { value: tex.nSnow }, nRock: { value: tex.nRock }, nDirt: { value: tex.nDirt }, nGrass: { value: tex.nGrass } });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 splat; varying vec4 vSplat; varying vec3 vWP; varying vec3 vWN;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvSplat = splat; vWP = (modelMatrix * vec4(transformed, 1.0)).xyz; vWN = normalize(mat3(modelMatrix) * objectNormal);');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D tSnow, tRock, tDirt, tGrass, nSnow, nRock, nDirt, nGrass; varying vec4 vSplat; varying vec3 vWP; varying vec3 vWN;
        vec3 tri(sampler2D t, vec3 p, vec3 n){
          vec3 w = pow(abs(n), vec3(4.0)); w /= (w.x + w.y + w.z);
          return texture2D(t, p.zy).rgb * w.x + texture2D(t, p.xz).rgb * w.y + texture2D(t, p.xy).rgb * w.z;
        }
        vec3 two(sampler2D t, vec2 p){ return mix(texture2D(t, p).rgb, texture2D(t, p * 0.27 + 0.31).rgb, 0.4); }
        float h31(vec3 p){ p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
        float rough_out;`)
      .replace('#include <map_fragment>', `
        vec3 wn = normalize(vWN);
        float snow = vSplat.x, rock = vSplat.y, trk = vSplat.z, varn = vSplat.w;
        vec3 cG = two(tSnow, vWP.xz * 0.21) * vec3(0.86, 0.89, 0.95);
        vec3 cS = two(tSnow, vWP.xz * 0.13);
        vec3 cD = two(tDirt, vWP.xz * 0.30);
        ${hi ? 'vec3 cR = tri(tRock, vWP * 0.11, wn);' : 'vec3 cR = two(tRock, vWP.xz * 0.11 + vWP.y * 0.05);'}
        // natural ground: grass -> snow, rock on steep parts; snow settles on flat rock
        vec3 nat = mix(cG, cS, snow);
        float rk = rock * (1.0 - snow * smoothstep(0.75, 0.95, wn.y));
        nat = mix(nat, cR, rk);
        // course surface: packed snow up high, gravelly dirt lower; tyre-polished centre
        // the trail is always worn dirt and gravel, only lightly dusted with snow
        // the piste: groomed, packed snow with a faint blue cast, polished a little in the racing line
        vec3 tc = cS * vec3(0.9, 0.93, 0.98) * (0.97 + 0.03 * sin(vWP.x * 9.0 + vWP.z * 9.0));
        vec3 col = mix(nat, tc, trk);
        col *= 0.86 + 0.28 * varn;
        diffuseColor.rgb *= col;
        rough_out = mix(mix(mix(0.8, 0.62, snow), 0.82, rk), 0.5, trk);
        // snow glitter
        float gl = step(0.9965, h31(floor(vWP * 38.0))) * snow * (1.0 - trk);
        totalEmissiveRadiance += vec3(gl * 0.9);
      `)
      .replace('#include <normal_fragment_maps>', `
        // blend the per-layer normal maps with the same weights as the albedo
        vec3 nG = texture2D(nSnow, vWP.xz * 0.21).xyz * 2.0 - 1.0; nG.xy *= 0.6;
        vec3 nS = texture2D(nSnow, vWP.xz * 0.13).xyz * 2.0 - 1.0;  nS.xy *= 0.6;
        vec3 nR = texture2D(nRock, vWP.xz * 0.11 + vWP.y * 0.05).xyz * 2.0 - 1.0; nR.xy *= 1.5;
        vec3 nD = texture2D(nSnow, vWP.xz * 0.30).xyz * 2.0 - 1.0;  nD.xy *= 0.5;
        float wTk = trk, wRk = rk * (1.0 - trk), wSn = snow * (1.0 - rk) * (1.0 - trk), wGr = (1.0 - snow) * (1.0 - rk) * (1.0 - trk);
        vec3 mapN = normalize(nG * wGr + nS * wSn + nR * wRk + nD * wTk + vec3(0.0, 0.0, 0.001));
        normal = normalize(tbn * mapN);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = rough_out;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>');
    // emissive radiance is declared before map_fragment in three's shader; move our glitter after it
    sh.fragmentShader = sh.fragmentShader.replace('vec3 totalEmissiveRadiance = emissive;', 'vec3 totalEmissiveRadiance = emissive;');
  };
  mat.customProgramCacheKey = () => 'terrain-' + quality;
  return mat;
}

// ---------- geometry ----------
export function splatAt(track, x, y, z, ny) {
  const n = noise2(x / 23, z / 23) * 0.5 + noise2(x / 6, z / 6) * 0.25;
  // semi-snow: full snow high up, patchy in the middle band, none in the valley
  // semi-snow: patchy snow that thickens with altitude, settling only on gentle slopes
  const patch = noise2(x / 47 + 11, z / 47) * 0.7 + noise2(x / 13, z / 13 + 5) * 0.3;
  // deep winter: snow everywhere it can settle; only the steepest faces stay bare
  let snow = smoothstep(-0.6, -0.2, patch * 0.4 + n * 0.3) * smoothstep(0.45, 0.7, ny);
  // exposed rock: steep faces + rocky outcrops and scree fields
  const crag = smoothstep(0.25, 0.6, noise2(x / 19 + 4, z / 19) + noise2(x / 5, z / 5) * 0.25);
  const rock = smoothstep(0.8, 0.6, ny) + crag * 0.3;
  const q = track.nearest(x, z);
  const trk = q.d === Infinity ? 0 : 1 - smoothstep(HALF_W - 0.5, HALF_W + 1.4 + n, q.d);
  const varn = 0.5 + 0.5 * fbm(x / 60, z / 60, 2);
  return [snow, clamp(rock, 0, 1) * (1 - trk), trk, varn];
}

function buildChunk(track, x0, z0, size, resIn, withSkirt) {
  const n = Math.max(1, Math.round(size / resIn));
  const res = size / n;            // exact spacing so every chunk reaches its edges (no gaps between chunks)
  const verts = (n + 1) * (n + 1);
  const skirtV = withSkirt ? 4 * (n + 1) : 0;
  const pos = new Float32Array((verts + skirtV) * 3), nor = new Float32Array((verts + skirtV) * 3);
  const uv = new Float32Array((verts + skirtV) * 2), spl = new Float32Array((verts + skirtV) * 4);
  const H = track.heightAt;
  const e = Math.max(0.5, res * 0.5);
  let k = 0;
  const put = (x, y, z, nx, ny, nz, sp) => {
    pos[k * 3] = x; pos[k * 3 + 1] = y; pos[k * 3 + 2] = z;
    nor[k * 3] = nx; nor[k * 3 + 1] = ny; nor[k * 3 + 2] = nz;
    uv[k * 2] = x / 4; uv[k * 2 + 1] = z / 4;
    spl.set(sp, k * 4); k++;
  };
  const cache = [];
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
    const x = x0 + i * res, z = z0 + j * res;
    const y = H(x, z);
    const hx = H(x + e, z) - H(x - e, z), hz = H(x, z + e) - H(x, z - e);
    const l = Math.hypot(hx, 2 * e, hz), nx = -hx / l, ny = 2 * e / l, nz = -hz / l;
    const sp = splatAt(track, x, y, z, ny);
    put(x, y, z, nx, ny, nz, sp);
    cache.push([x, y, z, nx, ny, nz, sp]);
  }
  const idx = [];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const a = j * (n + 1) + i, b = a + 1, c = a + n + 1, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  if (withSkirt) {
    const edges = [
      Array.from({ length: n + 1 }, (_, i) => i),                         // z0 edge
      Array.from({ length: n + 1 }, (_, i) => n * (n + 1) + i),           // z1 edge
      Array.from({ length: n + 1 }, (_, j) => j * (n + 1)),               // x0 edge
      Array.from({ length: n + 1 }, (_, j) => j * (n + 1) + n),           // x1 edge
    ];
    const drop = res * 2 + 3;   // deep enough to hide LOD mismatches on steep banks
    edges.forEach((edge, ei) => {
      const base = k;
      for (const vi of edge) { const v = cache[vi]; put(v[0], v[1] - drop, v[2], v[3], v[4], v[5], v[6]); }
      for (let t = 0; t < n; t++) {
        const a = edge[t], b = edge[t + 1], c = base + t, d = base + t + 1;
        if (ei === 0 || ei === 3) idx.push(a, b, c, b, d, c); else idx.push(a, c, b, b, c, d);
      }
    });
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('splat', new THREE.BufferAttribute(spl, 4));
  g.setIndex(idx);
  return g;
}

function mergeSimple(geos) {
  let vc = 0, ic = 0;
  for (const g of geos) { vc += g.attributes.position.count; ic += g.index.count; }
  const P = new Float32Array(vc * 3), Nn = new Float32Array(vc * 3), U = new Float32Array(vc * 2), S = new Float32Array(vc * 4);
  const I = new Uint32Array(ic);
  let vo = 0, io = 0;
  for (const g of geos) {
    P.set(g.attributes.position.array, vo * 3); Nn.set(g.attributes.normal.array, vo * 3);
    U.set(g.attributes.uv.array, vo * 2); S.set(g.attributes.splat.array, vo * 4);
    const src = g.index.array; for (let i = 0; i < src.length; i++) I[io + i] = src[i] + vo;
    vo += g.attributes.position.count; io += src.length;
  }
  const m = new THREE.BufferGeometry();
  m.setAttribute('position', new THREE.BufferAttribute(P, 3));
  m.setAttribute('normal', new THREE.BufferAttribute(Nn, 3));
  m.setAttribute('uv', new THREE.BufferAttribute(U, 2));
  m.setAttribute('splat', new THREE.BufferAttribute(S, 4));
  m.setIndex(new THREE.BufferAttribute(I, 1));
  m.computeBoundingSphere(); m.computeBoundingBox();
  return m;
}

export function buildTerrain(track, scene, material, { quality = 'high', onProgress } = {}) {
  const hi = quality === 'high';
  const RES = hi ? [1, 3, 8] : [1.75, 5, 12];
  const CH = 32, PAD = 170;
  const b = track.bounds;
  const x0 = Math.floor((b.minX - PAD) / CH) * CH, x1 = Math.ceil((b.maxX + PAD) / CH) * CH;
  const z0 = Math.floor((b.minZ - PAD) / CH) * CH, z1 = Math.ceil((b.maxZ + PAD) / CH) * CH;
  // distance from chunk centre to course (coarse)
  const distTo = (x, z) => { let m = Infinity; for (let i = 0; i < track.N; i += 4) { const d = (x - track.X[i]) ** 2 + (z - track.Z[i]) ** 2; if (d < m) m = d; } return Math.sqrt(m); };
  const groups = new Map();
  const TILE = 256;
  const tasks = [];
  for (let cz = z0; cz < z1; cz += CH) for (let cx = x0; cx < x1; cx += CH) tasks.push([cx, cz]);
  const meshes = [];
  let done = 0;
  return new Promise((resolve) => {
    const work = () => {
      const t0 = performance.now();
      while (done < tasks.length && performance.now() - t0 < 30) {
        const [cx, cz] = tasks[done++];
        const d = distTo(cx + CH / 2, cz + CH / 2) - CH * 0.71;
        const lod = d < 14 ? 0 : d < 75 ? 1 : 2;
        const g = buildChunk(track, cx, cz, CH, RES[lod], true);
        const key = `${lod}_${Math.floor(cx / TILE)}_${Math.floor(cz / TILE)}`;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(g);
      }
      onProgress && onProgress(done / tasks.length);
      if (done < tasks.length) { setTimeout(work, 0); return; }
      for (const [key, list] of groups) {
        const m = new THREE.Mesh(mergeSimple(list), material);
        m.receiveShadow = true; m.name = 'terrain_' + key;
        scene.add(m); meshes.push(m);
        list.forEach((g) => g.dispose());
      }
      // far backdrop (mountains around the near area)
      const FAR = 2600, FR = hi ? 26 : 36, n = Math.round(FAR * 2 / FR);
      const cxm = (b.minX + b.maxX) / 2, czm = (b.minZ + b.maxZ) / 2;
      const fg = new THREE.PlaneGeometry(FAR * 2, FAR * 2, n, n); fg.rotateX(-Math.PI / 2); fg.translate(cxm, 0, czm);
      const p = fg.attributes.position, sp = new Float32Array(p.count * 4);
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), z = p.getZ(i);
        const inside = x > x0 + 8 && x < x1 - 8 && z > z0 + 8 && z < z1 - 8;
        const y = track.heightAt(x, z) - (inside ? 12 : 0);
        p.setY(i, y);
        sp.set([smoothstep(150, 260, y + noise2(x / 80, z / 80) * 40), 0.35 + 0.3 * noise2(x / 150, z / 150), 0, 0.5], i * 4);
      }
      fg.computeVertexNormals();
      // steepness -> rock
      const nn = fg.attributes.normal;
      for (let i = 0; i < p.count; i++) { const ny = nn.getY(i); sp[i * 4 + 1] = Math.max(sp[i * 4 + 1] * 0.5, smoothstep(0.92, 0.7, ny)); sp[i * 4] *= smoothstep(0.55, 0.8, ny); }
      fg.setAttribute('splat', new THREE.BufferAttribute(sp, 4));
      const far = new THREE.Mesh(fg, material); far.receiveShadow = false; far.name = 'terrain_far';
      scene.add(far); meshes.push(far);
      resolve(meshes);
    };
    work();
  });
}
