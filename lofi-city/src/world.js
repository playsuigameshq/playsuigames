import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { fbm, ridged, mulberry32, smoothstep, clamp, lerp } from './noise.js';

// ---------------------------------------------------------------------------
// Terrain definition
// ---------------------------------------------------------------------------
export const WORLD = 700;            // terrain size (m)
export const CITY_H = 3.5;           // street level
export const CITY = { x0: -115, x1: 115, z0: -65, z1: 123 };
export const ROADS_X = [-105, -63, -21, 21, 63, 105];
export const ROADS_Z = [-55, -13, 29, 71, 113];
export const ROAD_W = 10;
export const MOUNTAIN = { x: -20, z: -155 };
const ISLET = { x: 182, z: 176 };

function cityMask(x, z) {
  const dx = Math.max(CITY.x0 - x, x - CITY.x1, 0);
  const dz = Math.max(CITY.z0 - z, z - CITY.z1, 0);
  return 1 - smoothstep(0, 28, Math.hypot(dx, dz));
}

export function coastRadius(a) {
  return 232 + 26 * fbm(Math.cos(a) * 1.7 + 3.1, Math.sin(a) * 1.7 + 7.3, 3);
}

function naturalHeight(x, z) {
  const r = Math.hypot(x, z);
  const t = r / coastRadius(Math.atan2(z, x));
  const A = smoothstep(1.0, 0.86, t);
  const B = smoothstep(1.2, 1.0, t);
  let h = 3.5 * A - 2.5 * (1 - A) - 12 * (1 - B);
  const hn = fbm(x * 0.011 + 11, z * 0.011 - 4, 4);
  h += (Math.max(0, hn) * 16 + hn * 3) * smoothstep(0.88, 0.6, t);
  const mdx = x - MOUNTAIN.x, mdz = z - MOUNTAIN.z;
  const m = Math.exp(-(mdx * mdx + mdz * mdz) / (2 * 62 * 62));
  h += m * 80 + m * ridged(x * 0.02, z * 0.02, 4) * 20;
  const di = Math.hypot(x - ISLET.x, z - ISLET.z);
  h += 12 * Math.exp(-(di * di) / (2 * 9 * 9));
  return h;
}

export function heightAt(x, z) {
  const c = cityMask(x, z);
  if (c <= 0) return naturalHeight(x, z);
  if (c >= 1) return CITY_H;
  return lerp(naturalHeight(x, z), CITY_H, c);
}

export function slopeAt(x, z) {
  const e = 1.5;
  const dx = heightAt(x + e, z) - heightAt(x - e, z);
  const dz = heightAt(x, z + e) - heightAt(x, z - e);
  return Math.hypot(dx, dz) / (2 * e);
}

// Matches the vertical part of the water vertex shader (for buoyancy).
const WAVES = [
  { d: [1.0, 0.3], s: 0.16, l: 38 },
  { d: [0.4, 1.0], s: 0.13, l: 21 },
  { d: [-0.7, 0.6], s: 0.10, l: 11 },
  { d: [0.9, -0.5], s: 0.08, l: 6.5 },
];
for (const w of WAVES) {
  const n = Math.hypot(w.d[0], w.d[1]);
  w.d = [w.d[0] / n, w.d[1] / n];
  w.k = (2 * Math.PI) / w.l;
  w.c = Math.sqrt(9.8 / w.k);
}
export function waveHeight(x, z, t) {
  const depth = -heightAt(x, z);
  const damp = clamp(depth / 6, 0.15, 1);
  let y = 0;
  for (const w of WAVES) {
    const f = w.k * (w.d[0] * x + w.d[1] * z - w.c * t);
    y += ((w.s * damp) / w.k) * Math.sin(f);
  }
  return y;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
const srgb = (r, g, b) => new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace);
const hex = (h) => new THREE.Color(h);

function prep(geo, color) {
  let g = geo.index ? geo.toNonIndexed() : geo;
  const n = g.attributes.position.count;
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { col[i * 3] = color.r; col[i * 3 + 1] = color.g; col[i * 3 + 2] = color.b; }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  return g;
}
function constUV(g, u, v) {
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, u, v);
  return g;
}
function canvasTex(w, h, draw, repeat = true) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}
function noiseFill(ctx, w, h, base, amt, rng) {
  const img = ctx.createImageData(w, h);
  for (let i = 0; i < w * h; i++) {
    const n = (rng() - 0.5) * amt;
    img.data[i * 4] = clamp(base[0] + n, 0, 255);
    img.data[i * 4 + 1] = clamp(base[1] + n, 0, 255);
    img.data[i * 4 + 2] = clamp(base[2] + n, 0, 255);
    img.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
}

// Vertex-shader wind sway for instanced foliage.
function addWind(mat, uniforms, strength, startY, noFlip = false) {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    if (noFlip) shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n  normal = normalize(vNormal);');
    shader.vertexShader = 'uniform float uTime;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vec3 ip = instanceMatrix[3].xyz;
      #else
        vec3 ip = vec3(0.0);
      #endif
        float hy = max(position.y - ${startY.toFixed(2)}, 0.0);
        float sw = sin(uTime * 1.6 + ip.x * 0.35 + ip.z * 0.21) + 0.4 * sin(uTime * 3.7 + ip.z);
        transformed.x += sw * ${strength.toFixed(3)} * hy;
        transformed.z += cos(uTime * 1.3 + ip.x * 0.2) * ${(strength * 0.6).toFixed(3)} * hy;`
    );
  };
}

// ---------------------------------------------------------------------------
// World builder
// ---------------------------------------------------------------------------
export function createWorld(scene, opts) {
  const rng = mulberry32(1337);
  const shared = { uTime: { value: 0 } };
  const colliders = [];       // {x0,x1,z0,z1}
  const platforms = [];       // {x0,x1,z0,z1,y}  walkable surfaces above terrain
  const updaters = [];

  // ---------------- Terrain ----------------
  const SEG = opts.mobile ? 170 : 230;
  const tg = new THREE.PlaneGeometry(WORLD, WORLD, SEG, SEG);
  tg.rotateX(-Math.PI / 2);
  const pos = tg.attributes.position;
  const cols = new Float32Array(pos.count * 3);
  const cSand = srgb(0.87, 0.79, 0.6), cWet = srgb(0.62, 0.55, 0.42), cGrass = srgb(0.36, 0.55, 0.22),
    cGrass2 = srgb(0.48, 0.6, 0.25), cRock = srgb(0.46, 0.43, 0.4), cSnow = srgb(0.93, 0.95, 1.0),
    cCity = srgb(0.42, 0.56, 0.3), cDeep = srgb(0.35, 0.4, 0.38);
  const tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const h = heightAt(x, z);
    pos.setY(i, h);
    const s = slopeAt(x, z);
    const n = fbm(x * 0.05, z * 0.05, 3);
    tmp.copy(cGrass).lerp(cGrass2, clamp(0.5 + n, 0, 1));
    if (cityMask(x, z) > 0.5) tmp.copy(cCity);
    const sandT = 1 - smoothstep(1.6 + n * 0.8, 2.6 + n, h);
    tmp.lerp(cSand, sandT);
    if (h < 0.15) tmp.copy(cWet).lerp(cDeep, smoothstep(0, -10, h));
    tmp.lerp(cRock, smoothstep(0.55, 0.95, s) * (h > 1 ? 1 : 0.3));
    const snowLine = 52 + n * 8;
    if (h > snowLine) tmp.lerp(cSnow, smoothstep(snowLine, snowLine + 6, h) * (1 - smoothstep(0.9, 1.4, s)));
    cols[i * 3] = tmp.r; cols[i * 3 + 1] = tmp.g; cols[i * 3 + 2] = tmp.b;
  }
  tg.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  tg.computeVertexNormals();
  const detail = canvasTex(256, 256, (ctx, w, h) => noiseFill(ctx, w, h, [235, 235, 235], 50, mulberry32(7)));
  detail.repeat.set(140, 140);
  const terrain = new THREE.Mesh(tg, new THREE.MeshStandardMaterial({ vertexColors: true, map: detail, roughness: 0.95 }));
  terrain.receiveShadow = true;
  scene.add(terrain);

  // Height texture for the water shader (shore depth, foam).
  const HM = 256;
  const hdata = new Uint16Array(HM * HM);
  for (let j = 0; j < HM; j++) for (let i = 0; i < HM; i++) {
    const x = (i / (HM - 1) - 0.5) * WORLD, z = (j / (HM - 1) - 0.5) * WORLD;
    hdata[j * HM + i] = THREE.DataUtils.toHalfFloat(heightAt(x, z));
  }
  const heightTex = new THREE.DataTexture(hdata, HM, HM, THREE.RedFormat, THREE.HalfFloatType);
  heightTex.magFilter = heightTex.minFilter = THREE.LinearFilter;
  heightTex.needsUpdate = true;

  // ---------------- Water ----------------
  const NM = 256;
  const ndata = new Uint8Array(NM * NM * 4);
  const comps = [];
  const nr = mulberry32(99);
  for (let k = 0; k < 14; k++) comps.push({ a: Math.floor(nr() * 9) - 4 || 1, b: Math.floor(nr() * 9) - 4, p: nr() * 6.28, amp: 1 / (1 + k * 0.4) });
  for (let j = 0; j < NM; j++) for (let i = 0; i < NM; i++) {
    const u = i / NM, v = j / NM;
    let dx = 0, dy = 0, hh = 0;
    for (const c of comps) {
      const ph = 2 * Math.PI * (c.a * u + c.b * v) + c.p;
      hh += Math.sin(ph) * c.amp;
      dx += Math.cos(ph) * c.amp * c.a; dy += Math.cos(ph) * c.amp * c.b;
    }
    const nx = -dx * 0.08, ny = -dy * 0.08, nz = 1;
    const l = Math.hypot(nx, ny, nz);
    const o = (j * NM + i) * 4;
    ndata[o] = ((nx / l) * 0.5 + 0.5) * 255; ndata[o + 1] = ((ny / l) * 0.5 + 0.5) * 255;
    ndata[o + 2] = ((nz / l) * 0.5 + 0.5) * 255; ndata[o + 3] = clamp((hh / 4) * 0.5 + 0.5, 0, 1) * 255;
  }
  const normalTex = new THREE.DataTexture(ndata, NM, NM, THREE.RGBAFormat);
  normalTex.wrapS = normalTex.wrapT = THREE.RepeatWrapping;
  normalTex.magFilter = THREE.LinearFilter; normalTex.minFilter = THREE.LinearMipmapLinearFilter;
  normalTex.generateMipmaps = true; normalTex.needsUpdate = true;

  const skyU = {
    uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunColor: { value: new THREE.Color() },
    uSkyTop: { value: new THREE.Color() }, uSkyHorizon: { value: new THREE.Color() },
    uFogColor: { value: new THREE.Color() }, uFogDensity: { value: 0.0026 }, uNight: { value: 0 },
  };
  const waterMat = new THREE.ShaderMaterial({
    transparent: true,
    uniforms: { uTime: shared.uTime, uHeight: { value: heightTex }, uWorldSize: { value: WORLD }, uNormalMap: { value: normalTex }, ...skyU },
    vertexShader: /* glsl */`
      uniform float uTime; uniform sampler2D uHeight; uniform float uWorldSize;
      varying vec3 vWorld; varying vec3 vN; varying float vDepth; varying float vCrest;
      vec3 gerstner(vec2 d, float steep, float wl, vec2 p, float t, inout vec3 tg, inout vec3 bn){
        float k = 6.28318 / wl; float c = sqrt(9.8 / k); d = normalize(d);
        float f = k * (dot(d, p) - c * t); float a = steep / k;
        float sf = sin(f), cf = cos(f);
        tg += vec3(-d.x*d.x*steep*sf, d.x*steep*cf, -d.x*d.y*steep*sf);
        bn += vec3(-d.x*d.y*steep*sf, d.y*steep*cf, -d.y*d.y*steep*sf);
        return vec3(d.x*a*cf, a*sf, d.y*a*cf);
      }
      void main(){
        vec4 wp = modelMatrix * vec4(position, 1.0);
        float ground = texture2D(uHeight, wp.xz / uWorldSize + 0.5).r;
        float depth = -ground; vDepth = depth;
        float damp = clamp(depth / 6.0, 0.15, 1.0);
        vec3 tg = vec3(1.0, 0.0, 0.0), bn = vec3(0.0, 0.0, 1.0), disp = vec3(0.0);
        disp += gerstner(vec2(1.0, 0.3), 0.16*damp, 38.0, wp.xz, uTime, tg, bn);
        disp += gerstner(vec2(0.4, 1.0), 0.13*damp, 21.0, wp.xz, uTime, tg, bn);
        disp += gerstner(vec2(-0.7, 0.6), 0.10*damp, 11.0, wp.xz, uTime, tg, bn);
        disp += gerstner(vec2(0.9, -0.5), 0.08*damp, 6.5, wp.xz, uTime, tg, bn);
        vec3 p = wp.xyz + disp; vCrest = disp.y;
        vN = normalize(cross(bn, tg)); vWorld = p;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */`
      uniform float uTime; uniform sampler2D uNormalMap;
      uniform vec3 uSunDir; uniform vec3 uSunColor; uniform vec3 uSkyTop; uniform vec3 uSkyHorizon;
      uniform vec3 uFogColor; uniform float uFogDensity; uniform float uNight;
      varying vec3 vWorld; varying vec3 vN; varying float vDepth; varying float vCrest;
      void main(){
        vec4 t1 = texture2D(uNormalMap, vWorld.xz * 0.035 + vec2(uTime * 0.010, uTime * 0.006));
        vec4 t2 = texture2D(uNormalMap, vWorld.xz * 0.090 - vec2(uTime * 0.014, -uTime * 0.009));
        vec3 d1 = t1.xyz * 2.0 - 1.0, d2 = t2.xyz * 2.0 - 1.0;
        vec3 n = normalize(normalize(vN) + vec3(d1.x + d2.x, 0.0, d1.y + d2.y) * 0.45);
        vec3 V = normalize(cameraPosition - vWorld);
        float ndv = max(dot(n, V), 0.0);
        float fres = 0.02 + 0.98 * pow(1.0 - ndv, 5.0);
        vec3 R = reflect(-V, n); R.y = abs(R.y);
        vec3 sky = mix(uSkyHorizon, uSkyTop, pow(clamp(R.y, 0.0, 1.0), 0.5));
        float depth = max(vDepth, 0.0);
        float sunUp = clamp(uSunDir.y * 4.0 + 0.15, 0.06, 1.0);
        vec3 shallow = vec3(0.07, 0.50, 0.48), deep = vec3(0.005, 0.07, 0.13);
        vec3 body = mix(shallow, deep, smoothstep(0.0, 9.0, depth)) * sunUp;
        body += vec3(0.03, 0.20, 0.17) * clamp(vCrest * 1.4, 0.0, 1.0) * sunUp;
        vec3 col = mix(body, sky, fres);
        float sd = max(dot(R, uSunDir), 0.0);
        col += uSunColor * (pow(sd, 260.0) * 4.0 + pow(sd, 20.0) * 0.12);
        float fn = t2.a * 0.6 + t1.a * 0.4;
        float band = 0.5 + 0.5 * sin(depth * 6.0 - uTime * 1.8 + fn * 3.0);
        float foam = smoothstep(1.0, 0.0, depth) * smoothstep(0.35, 0.8, fn * 0.7 + band * 0.55);
        foam += smoothstep(0.2, 0.0, depth) * 0.6;
        foam += smoothstep(0.55, 0.95, vCrest) * smoothstep(0.5, 0.8, fn) * 0.5;
        foam = clamp(foam, 0.0, 1.0);
        col = mix(col, vec3(0.92) * sunUp + vec3(0.03), foam);
        float alpha = mix(0.35, 0.96, smoothstep(0.0, 2.2, depth));
        alpha = max(alpha, foam * 0.9);
        float dist = length(cameraPosition - vWorld);
        float fogF = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
        col = mix(col, uFogColor, fogF);
        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const WSEG = opts.mobile ? 150 : 200;
  const wg = new THREE.PlaneGeometry(900, 900, WSEG, WSEG);
  wg.rotateX(-Math.PI / 2);
  const water = new THREE.Mesh(wg, waterMat);
  water.frustumCulled = false;
  water.renderOrder = 2;
  scene.add(water);
  const wStep = 900 / WSEG;

  // ---------------- Sky dome ----------------
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { ...skyU, uTime: shared.uTime },
    vertexShader: `varying vec3 vDir; void main(){ vDir = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position = p.xyww; }`,
    fragmentShader: /* glsl */`
      uniform vec3 uSunDir; uniform vec3 uSunColor; uniform vec3 uSkyTop; uniform vec3 uSkyHorizon; uniform float uNight; uniform float uTime;
      varying vec3 vDir;
      float hash(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      void main(){
        vec3 d = normalize(vDir);
        float h = clamp(d.y, -1.0, 1.0);
        vec3 col = mix(uSkyHorizon, uSkyTop, pow(clamp(h, 0.0, 1.0), 0.45));
        col = mix(col, uSkyHorizon * 0.6, smoothstep(0.0, -0.3, h));
        float sd = max(dot(d, uSunDir), 0.0);
        col += uSunColor * (pow(sd, 900.0) * 18.0 + pow(sd, 8.0) * 0.25 + pow(sd, 2.0) * 0.06);
        vec3 md = -uSunDir; float mdot = max(dot(d, md), 0.0);
        col += vec3(0.8, 0.85, 1.0) * pow(mdot, 1500.0) * 6.0 * uNight;
        vec3 sp = floor(d * 380.0);
        float s = step(0.9975, hash(sp)) * smoothstep(0.0, 0.25, h);
        col += vec3(s) * uNight * (0.6 + 0.4 * sin(uTime * 3.0 + hash(sp + 3.0) * 40.0));
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1400, 32, 16), skyMat);
  sky.frustumCulled = false;
  sky.renderOrder = -1;
  scene.add(sky);

  // ---------------- Lights ----------------
  const hemi = new THREE.HemisphereLight(0xbfd8ff, 0x5a4a35, 0.8);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffffff, 3);
  sun.castShadow = true;
  const SM = opts.mobile ? 1024 : 2048;
  sun.shadow.mapSize.set(SM, SM);
  const SB = opts.mobile ? 38 : 55;
  Object.assign(sun.shadow.camera, { left: -SB, right: SB, top: SB, bottom: -SB, near: 1, far: 400 });
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.04;
  scene.add(sun, sun.target);
  scene.fog = new THREE.FogExp2(0xaaccff, skyU.uFogDensity.value);

  // ---------------- Materials ----------------
  const matVC = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
  const matVCflat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true });
  const neonMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const lampMat = new THREE.MeshStandardMaterial({ color: 0x222222, emissive: 0xffd28a, emissiveIntensity: 0 });

  // ---------------- City: roads, sidewalks, buildings ----------------
  const asphalt = canvasTex(256, 256, (ctx, w, h) => noiseFill(ctx, w, h, [70, 72, 78], 26, mulberry32(3)));
  asphalt.repeat.set(1, 1);
  const roadGeos = [];
  const rx0 = ROADS_X[0] - ROAD_W / 2, rx1 = ROADS_X[ROADS_X.length - 1] + ROAD_W / 2;
  const rz0 = ROADS_Z[0] - ROAD_W / 2, rz1 = ROADS_Z[ROADS_Z.length - 1] + ROAD_W / 2;
  for (const x of ROADS_X) {
    const g = new THREE.PlaneGeometry(ROAD_W, rz1 - rz0); g.rotateX(-Math.PI / 2); g.translate(x, CITY_H + 0.03, (rz0 + rz1) / 2);
    const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * ROAD_W / 12, uv.getY(i) * (rz1 - rz0) / 12);
    roadGeos.push(g);
  }
  for (const z of ROADS_Z) {
    const g = new THREE.PlaneGeometry(rx1 - rx0, ROAD_W); g.rotateX(-Math.PI / 2); g.translate((rx0 + rx1) / 2, CITY_H + 0.035, z);
    const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (rx1 - rx0) / 12, uv.getY(i) * ROAD_W / 12);
    roadGeos.push(g);
  }
  const roads = new THREE.Mesh(mergeGeometries(roadGeos), new THREE.MeshStandardMaterial({ map: asphalt, roughness: 0.92 }));
  roads.receiveShadow = true;
  scene.add(roads);
  // lane dashes
  const dashGeos = [];
  const dashC = srgb(0.95, 0.85, 0.4);
  const inX = (v) => ROADS_X.some((r) => Math.abs(v - r) < ROAD_W / 2 + 1);
  const inZ = (v) => ROADS_Z.some((r) => Math.abs(v - r) < ROAD_W / 2 + 1);
  for (const x of ROADS_X) for (let z = rz0; z < rz1; z += 6) if (!inZ(z)) { const g = new THREE.BoxGeometry(0.25, 0.02, 2.6); g.translate(x, CITY_H + 0.05, z); dashGeos.push(prep(g, dashC)); }
  for (const z of ROADS_Z) for (let x = rx0; x < rx1; x += 6) if (!inX(x)) { const g = new THREE.BoxGeometry(2.6, 0.02, 0.25); g.translate(x, CITY_H + 0.055, z); dashGeos.push(prep(g, dashC)); }
  scene.add(new THREE.Mesh(mergeGeometries(dashGeos), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 })));

  // Building facade texture (4x4 bays), with emissive variant for lit windows.
  const BAY = 64, BAYS = 4;
  const winRng = mulberry32(21);
  const lit = [];
  for (let i = 0; i < BAYS * BAYS; i++) lit.push(winRng() < 0.55);
  const facade = canvasTex(BAY * BAYS, BAY * BAYS, (ctx) => {
    ctx.fillStyle = '#f2efe8'; ctx.fillRect(0, 0, BAY * BAYS, BAY * BAYS);
    for (let by = 0; by < BAYS; by++) for (let bx = 0; bx < BAYS; bx++) {
      const x = bx * BAY, y = by * BAY;
      ctx.fillStyle = '#d9d4ca'; ctx.fillRect(x + 8, y + 10, 48, 40);
      const g = ctx.createLinearGradient(x, y + 12, x + 40, y + 50);
      g.addColorStop(0, '#5b7c99'); g.addColorStop(1, '#1d2e40');
      ctx.fillStyle = g; ctx.fillRect(x + 11, y + 13, 42, 34);
      ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.fillRect(x + 11, y + 13, 42, 6);
      ctx.fillStyle = '#c9c3b8'; ctx.fillRect(x + 31, y + 13, 2, 34);
      ctx.fillStyle = '#e8e3da'; ctx.fillRect(x + 6, y + 50, 52, 4);
    }
  });
  const facadeE = canvasTex(BAY * BAYS, BAY * BAYS, (ctx) => {
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, BAY * BAYS, BAY * BAYS);
    for (let by = 0; by < BAYS; by++) for (let bx = 0; bx < BAYS; bx++) {
      if (!lit[by * BAYS + bx]) continue;
      const warm = winRng() < 0.7;
      ctx.fillStyle = warm ? '#ffcf86' : '#bfe4ff';
      ctx.fillRect(bx * BAY + 11, by * BAY + 13, 42, 34);
    }
  });
  const bMat = new THREE.MeshStandardMaterial({
    map: facade, emissiveMap: facadeE, emissive: 0xffffff, emissiveIntensity: 0, vertexColors: true, roughness: 0.75,
  });
  const PASTEL = ['#ffd1dc', '#ffe5b4', '#b5ead7', '#c7ceea', '#fff1a8', '#ffc6a5', '#a8e6f0', '#f4c2f2', '#e2f0cb', '#ffffff', '#f9d5a7'];

  function boxWithFacade(w, h, d, x, y, z, color) {
    const g = new THREE.BoxGeometry(w, h, d).toNonIndexed();
    const uv = g.attributes.uv;
    const fw = [d, d, 0, 0, w, w];
    for (let f = 0; f < 6; f++) for (let k = 0; k < 6; k++) {
      const i = f * 6 + k;
      if (f === 2 || f === 3) uv.setXY(i, 0.01, 0.01);
      else uv.setXY(i, (uv.getX(i) * fw[f]) / (3.2 * BAYS), (uv.getY(i) * h) / (3.4 * BAYS));
    }
    g.translate(x, y + h / 2, z);
    return prep(g, color);
  }

  const bGeos = [], roofGeos = [], neonGeos = [];
  const blocks = [];
  const NEON = [srgb(1, 0.2, 0.6), srgb(0.2, 0.9, 1), srgb(0.7, 0.3, 1), srgb(1, 0.55, 0.15)];
  const roofC = srgb(0.55, 0.55, 0.58);
  const swGeos = [];
  const concrete = srgb(0.78, 0.76, 0.72);
  let parkBlocks = [];
  for (let i = 0; i < ROADS_X.length - 1; i++) for (let j = 0; j < ROADS_Z.length - 1; j++) {
    const x0 = ROADS_X[i] + ROAD_W / 2, x1 = ROADS_X[i + 1] - ROAD_W / 2;
    const z0 = ROADS_Z[j] + ROAD_W / 2, z1 = ROADS_Z[j + 1] - ROAD_W / 2;
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    const isPark = (i === 2 && j === 1) || (i === 1 && j === 3) || (i === 4 && j === 0);
    const sw = new THREE.BoxGeometry(x1 - x0, 0.3, z1 - z0); sw.translate(cx, CITY_H + 0.0, cz);
    swGeos.push(prep(sw, isPark ? srgb(0.36, 0.56, 0.24) : concrete));
    if (isPark) {
      // grass inner + concrete rim
      const rim = [[x1 - x0, 2, cx, z0 + 1], [x1 - x0, 2, cx, z1 - 1], [2, z1 - z0, x0 + 1, cz], [2, z1 - z0, x1 - 1, cz]];
      for (const [w, d, px, pz] of rim) { const g = new THREE.BoxGeometry(w, 0.32, d); g.translate(px, CITY_H + 0.01, pz); swGeos.push(prep(g, concrete)); }
    }
    platforms.push({ x0, x1, z0, z1, y: CITY_H + 0.15 });
    const blk = { x0, x1, z0, z1, cx, cz, park: isPark, i, j };
    blocks.push(blk);
    if (isPark) { parkBlocks.push(blk); continue; }
    const ix0 = x0 + 3, ix1 = x1 - 3, iz0 = z0 + 3, iz1 = z1 - 3;
    const lots = [];
    const mode = rng();
    if (mode < 0.25) lots.push([ix0, ix1, iz0, iz1]);
    else if (mode < 0.55) {
      const m = lerp(ix0, ix1, 0.45 + rng() * 0.1);
      lots.push([ix0, m - 1, iz0, iz1], [m + 1, ix1, iz0, iz1]);
    } else {
      const mx = (ix0 + ix1) / 2, mz = (iz0 + iz1) / 2;
      lots.push([ix0, mx - 1, iz0, mz - 1], [mx + 1, ix1, iz0, mz - 1], [ix0, mx - 1, mz + 1, iz1], [mx + 1, ix1, mz + 1, iz1]);
    }
    const distC = Math.hypot(cx, cz - 29);
    for (const [a0, a1, b0, b1] of lots) {
      if (rng() < 0.1) continue; // empty lot / plaza gap
      const w = a1 - a0, d = b1 - b0, bx = (a0 + a1) / 2, bz = (b0 + b1) / 2;
      const hgt = Math.round((8 + Math.max(0, 1 - distC / 150) * 34 + rng() * 16) / 3.4) * 3.4;
      const c = new THREE.Color(PASTEL[Math.floor(rng() * PASTEL.length)]); // sRGB hex -> linear handled by Color
      bGeos.push(boxWithFacade(w, hgt, d, bx, CITY_H, bz, c));
      // roof rim + details
      const rim = new THREE.BoxGeometry(w + 0.6, 0.6, d + 0.6); rim.translate(bx, CITY_H + hgt + 0.3, bz);
      roofGeos.push(prep(rim, c.clone().multiplyScalar(0.85)));
      if (hgt > 24 && rng() < 0.7) {
        const sw2 = w * 0.6, sd2 = d * 0.6, sh = 3.4 * (1 + Math.floor(rng() * 3));
        bGeos.push(boxWithFacade(sw2, sh, sd2, bx, CITY_H + hgt + 0.6, bz, c));
        const cap = new THREE.BoxGeometry(sw2 * 0.4, 2.5, sd2 * 0.4); cap.translate(bx, CITY_H + hgt + 0.6 + sh + 1.25, bz);
        roofGeos.push(prep(cap, c.clone().multiplyScalar(0.9)));
        if (rng() < 0.5) { const ant = new THREE.CylinderGeometry(0.08, 0.12, 6, 5); ant.translate(bx, CITY_H + hgt + sh + 5.5, bz); roofGeos.push(prep(ant, roofC)); }
      }
      for (let k = 0; k < 2; k++) {
        const ac = new THREE.BoxGeometry(1.6, 1.2, 1.2);
        ac.translate(bx + (rng() - 0.5) * w * 0.6, CITY_H + hgt + 1.2, bz + (rng() - 0.5) * d * 0.6);
        roofGeos.push(prep(ac, roofC));
      }
      if (rng() < 0.6) {
        const nc = NEON[Math.floor(rng() * NEON.length)];
        const y = CITY_H + hgt + 0.65;
        for (const [ww, dd, px, pz] of [[w + 0.7, 0.15, bx, b0 - 0.32], [w + 0.7, 0.15, bx, b1 + 0.32], [0.15, d + 0.7, a0 - 0.32, bz], [0.15, d + 0.7, a1 + 0.32, bz]]) {
          const g = new THREE.BoxGeometry(ww, 0.18, dd); g.translate(px, y, pz); neonGeos.push(prep(g, nc));
        }
        if (rng() < 0.6) for (const [px, pz] of [[a0 - 0.05, b0 - 0.05], [a1 + 0.05, b1 + 0.05]]) {
          const g = new THREE.BoxGeometry(0.16, hgt - 4, 0.16); g.translate(px, CITY_H + 4 + (hgt - 4) / 2, pz); neonGeos.push(prep(g, nc));
        }
      }
      // ground floor awning
      if (rng() < 0.6) {
        const aw = new THREE.BoxGeometry(w * 0.7, 0.15, 1.6); aw.translate(bx, CITY_H + 3.2, b1 + 0.8);
        roofGeos.push(prep(aw, NEON[Math.floor(rng() * NEON.length)].clone().multiplyScalar(0.6)));
      }
      colliders.push({ x0: a0, x1: a1, z0: b0, z1: b1 });
    }
  }
  const sidewalks = new THREE.Mesh(mergeGeometries(swGeos), new THREE.MeshStandardMaterial({ vertexColors: true, map: detail, roughness: 0.9 }));
  sidewalks.receiveShadow = true;
  scene.add(sidewalks);
  const buildings = new THREE.Mesh(mergeGeometries(bGeos), bMat);
  buildings.castShadow = buildings.receiveShadow = true;
  scene.add(buildings);
  const roofs = new THREE.Mesh(mergeGeometries(roofGeos), matVC);
  roofs.castShadow = roofs.receiveShadow = true;
  scene.add(roofs);
  if (neonGeos.length) scene.add(new THREE.Mesh(mergeGeometries(neonGeos), neonMat));

  // ---------------- Instanced props helper ----------------
  const dummy = new THREE.Object3D();
  function instanced(geo, mat, items, { shadow = true, receive = false, colorFn = null } = {}) {
    const m = new THREE.InstancedMesh(geo, mat, items.length);
    items.forEach((it, i) => {
      dummy.position.set(it.x, it.y, it.z);
      dummy.rotation.set(it.rx || 0, it.ry || 0, it.rz || 0);
      dummy.scale.setScalar(it.s || 1);
      if (it.sv) dummy.scale.set(it.sv[0], it.sv[1], it.sv[2]);
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
      if (colorFn) m.setColorAt(i, colorFn(it, i));
    });
    m.castShadow = shadow; m.receiveShadow = receive;
    m.computeBoundingSphere();
    scene.add(m);
    return m;
  }

  // Street lamps along roads
  const lamps = [];
  for (const x of ROADS_X) for (let z = rz0 + 8; z < rz1; z += 21) if (!inZ(z)) lamps.push({ x: x + ROAD_W / 2 + 0.6, y: CITY_H, z }, { x: x - ROAD_W / 2 - 0.6, y: CITY_H, z: z + 10 });
  for (const z of ROADS_Z) for (let x = rx0 + 8; x < rx1; x += 21) if (!inX(x)) lamps.push({ x, y: CITY_H, z: z + ROAD_W / 2 + 0.6 });
  const poleG = new THREE.CylinderGeometry(0.07, 0.1, 5.2, 6); poleG.translate(0, 2.6, 0);
  instanced(poleG, new THREE.MeshStandardMaterial({ color: 0x2b2f36, roughness: 0.5, metalness: 0.6 }), lamps);
  const headG = new THREE.SphereGeometry(0.28, 10, 8); headG.translate(0, 5.3, 0);
  instanced(headG, lampMat, lamps, { shadow: false });

  // Fake light pools under lamps (additive decals, visible at night).
  const poolTex = canvasTex(64, 64, (ctx) => {
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,210,140,1)'); g.addColorStop(0.5, 'rgba(255,190,110,0.35)'); g.addColorStop(1, 'rgba(255,170,90,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64);
  }, false);
  const poolMat = new THREE.MeshBasicMaterial({ map: poolTex, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const poolG = new THREE.PlaneGeometry(9, 9); poolG.rotateX(-Math.PI / 2); poolG.translate(0, 0.33, 0);
  const pools = instanced(poolG, poolMat, lamps, { shadow: false });
  pools.renderOrder = 1;
  updaters.push((dt, t, env) => { poolMat.opacity = env.night * 0.55; pools.visible = env.night > 0.02; });

  // ---------------- Vegetation ----------------
  function palmGeometry() {
    const parts = [];
    const trunk = new THREE.CylinderGeometry(0.16, 0.26, 7.5, 7, 8, true); trunk.translate(0, 3.75, 0);
    const tp = trunk.attributes.position;
    for (let i = 0; i < tp.count; i++) { const y = tp.getY(i); tp.setX(i, tp.getX(i) + Math.pow(y / 7.5, 2) * 1.3); }
    trunk.computeVertexNormals();
    parts.push(prep(trunk, srgb(0.55, 0.43, 0.3)));
    return mergeGeometries(parts);
  }
  function frondGeometry() {
    const parts = [];
    for (let k = 0; k < 9; k++) {
      const f = new THREE.PlaneGeometry(0.9, 4.2, 1, 5);
      const p = f.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const y = p.getY(i) + 2.1; // 0..4.2 along the frond
        const w = Math.sin((y / 4.2) * Math.PI) * 1.0 + 0.15;
        p.setX(i, p.getX(i) * w);
        p.setY(i, 0); p.setZ(i, y);
        p.setY(i, -Math.pow(y / 4.2, 1.8) * 2.2 + y * 0.35);
      }
      f.rotateY((k / 9) * Math.PI * 2 + (k % 2) * 0.2);
      f.translate(1.3, 7.5, 0);
      f.computeVertexNormals();
      parts.push(prep(f, srgb(0.25 + (k % 3) * 0.04, 0.5, 0.18)));
    }
    return mergeGeometries(parts);
  }
  const leafMat = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.8 });
  addWind(leafMat, shared, 0.025, 6.5);
  const trunkMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });

  function scatter(n, test, tries = n * 40) {
    const out = [];
    for (let k = 0; k < tries && out.length < n; k++) {
      const x = (rng() - 0.5) * (WORLD - 40), z = (rng() - 0.5) * (WORLD - 40);
      const r = test(x, z);
      if (r) out.push(r === true ? { x, z } : r);
    }
    return out;
  }
  const notOnRoad = (x, z) => !(x > rx0 - 2 && x < rx1 + 2 && z > rz0 - 2 && z < rz1 + 2 && (inX(x) || inZ(z)));
  const inBuilding = (x, z, m = 1.5) => colliders.some((c) => x > c.x0 - m && x < c.x1 + m && z > c.z0 - m && z < c.z1 + m);

  const palms = scatter(opts.mobile ? 150 : 230, (x, z) => {
    const h = heightAt(x, z);
    return h > 0.9 && h < 4.5 && cityMask(x, z) < 0.2 && slopeAt(x, z) < 0.35;
  });
  // palms in city sidewalks + parks
  for (const b of blocks) {
    if (b.park) for (let k = 0; k < 6; k++) palms.push({ x: lerp(b.x0 + 4, b.x1 - 4, rng()), z: lerp(b.z0 + 4, b.z1 - 4, rng()) });
    else for (const [px, pz] of [[b.x0 + 1.2, b.z0 + 1.2], [b.x1 - 1.2, b.z1 - 1.2], [b.x0 + 1.2, b.z1 - 1.2], [b.x1 - 1.2, b.z0 + 1.2]]) if (!inBuilding(px, pz, 0.6)) palms.push({ x: px, z: pz });
  }
  palms.forEach((p) => { p.y = groundAt(p.x, p.z) - 0.1; p.ry = rng() * 6.28; p.s = 0.8 + rng() * 0.5; });
  instanced(palmGeometry(), trunkMat, palms);
  instanced(frondGeometry(), leafMat, palms);

  // Broadleaf trees
  const canopyG = (() => {
    const parts = [];
    const tr = new THREE.CylinderGeometry(0.18, 0.3, 3.2, 6); tr.translate(0, 1.6, 0); parts.push(prep(tr, srgb(0.42, 0.32, 0.22)));
    for (let k = 0; k < 4; k++) {
      const s = new THREE.IcosahedronGeometry(1.5 + (k % 2) * 0.5, 1);
      s.translate(Math.cos(k * 1.9) * 1.0, 3.8 + (k % 3) * 0.6, Math.sin(k * 1.9) * 1.0);
      parts.push(prep(s, srgb(0.27 + k * 0.03, 0.46 + k * 0.02, 0.18)));
    }
    return mergeGeometries(parts);
  })();
  const treeMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true });
  addWind(treeMat, shared, 0.012, 2.5);
  const trees = scatter(opts.mobile ? 220 : 380, (x, z) => {
    const h = heightAt(x, z);
    return h > 4.5 && h < 40 && cityMask(x, z) < 0.05 && slopeAt(x, z) < 0.6;
  });
  trees.forEach((p) => { p.y = heightAt(p.x, p.z) - 0.2; p.ry = rng() * 6.28; p.s = 0.8 + rng() * 0.7; });
  instanced(canopyG, treeMat, trees, { colorFn: () => new THREE.Color().setHSL(0.24 + rng() * 0.08, 0.5, 0.45 + rng() * 0.2) });

  // Pines on the mountain
  const pineG = (() => {
    const parts = [];
    const tr = new THREE.CylinderGeometry(0.15, 0.25, 2, 6); tr.translate(0, 1, 0); parts.push(prep(tr, srgb(0.36, 0.26, 0.18)));
    for (let k = 0; k < 3; k++) { const c = new THREE.ConeGeometry(2.0 - k * 0.5, 2.6, 8); c.translate(0, 2.4 + k * 1.5, 0); parts.push(prep(c, srgb(0.16, 0.34 - k * 0.02, 0.2))); }
    return mergeGeometries(parts);
  })();
  const pines = scatter(opts.mobile ? 220 : 340, (x, z) => {
    const h = heightAt(x, z);
    return h > 22 && h < 62 && slopeAt(x, z) < 0.9;
  });
  pines.forEach((p) => { p.y = heightAt(p.x, p.z) - 0.2; p.ry = rng() * 6.28; p.s = 0.9 + rng() * 0.8; });
  instanced(pineG, treeMat, pines, { colorFn: (p) => (p.y > 50 ? new THREE.Color(0xe8f0f5) : new THREE.Color().setHSL(0.33, 0.25, 0.5 + rng() * 0.15)) });

  // Rocks
  const rockG = new THREE.IcosahedronGeometry(1, 1);
  { const p = rockG.attributes.position; for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) * (0.8 + rng() * 0.4), p.getY(i) * (0.6 + rng() * 0.3), p.getZ(i) * (0.8 + rng() * 0.4)); rockG.computeVertexNormals(); }
  const rocks = scatter(140, (x, z) => { const h = heightAt(x, z); return h > -1.5 && cityMask(x, z) < 0.05 && (slopeAt(x, z) > 0.4 || (h < 1.5 && rng() < 0.3)); });
  rocks.forEach((p) => { p.y = heightAt(p.x, p.z) - 0.2; p.ry = rng() * 6.28; p.s = 0.5 + rng() * 1.6; });
  instanced(rockG, new THREE.MeshStandardMaterial({ color: 0x8a837a, roughness: 1, flatShading: true }), rocks, { receive: true });

  // Grass tufts + flowers
  const grassG = (() => {
    const parts = [];
    for (let k = 0; k < 7; k++) {
      const g = new THREE.PlaneGeometry(0.07, 0.42, 1, 1);
      const p = g.attributes.position;
      const lean = 0.08 + (k % 3) * 0.05;
      for (let i = 0; i < p.count; i++) {
        const y = p.getY(i) + 0.21; const t = y / 0.42;
        p.setX(i, p.getX(i) * (1 - t * 0.95)); p.setY(i, y * (0.7 + (k % 4) * 0.12)); p.setZ(i, lean * t);
      }
      g.rotateY((k / 7) * Math.PI * 2 + k * 0.3);
      g.translate(Math.cos(k * 2.4) * 0.12, 0, Math.sin(k * 2.4) * 0.12);
      const c = new Float32Array(p.count * 3), nrm = g.attributes.normal;
      for (let i = 0; i < p.count; i++) {
        const t = p.getY(i) / 0.5; const col = srgb(0.3 + t * 0.2, 0.48 + t * 0.2, 0.16 + t * 0.05);
        c.set([col.r, col.g, col.b], i * 3); nrm.setXYZ(i, 0, 1, 0); // up-facing normals blend with terrain lighting
      }
      g.setAttribute('color', new THREE.BufferAttribute(c, 3));
      parts.push(g);
    }
    return mergeGeometries(parts);
  })();
  const grassMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  addWind(grassMat, shared, 0.18, 0.05, true);
  const grass = scatter(opts.mobile ? 4500 : 10000, (x, z) => {
    const h = heightAt(x, z);
    if (!(h > 2.8 && h < 45 && slopeAt(x, z) < 0.5)) return false;
    if (cityMask(x, z) > 0.1) {
      const pb = parkBlocks.find((b) => x > b.x0 + 2 && x < b.x1 - 2 && z > b.z0 + 2 && z < b.z1 - 2);
      return pb ? { x, z, park: true } : false;
    }
    return true;
  }, 60000);
  grass.forEach((p) => { p.y = groundAt(p.x, p.z) - 0.02; p.ry = rng() * 6.28; p.s = 0.8 + rng() * 0.9; });
  instanced(grassG, grassMat, grass, { shadow: false });
  const flowerG = new THREE.IcosahedronGeometry(0.09, 0); flowerG.translate(0, 0.3, 0);
  const flowers = grass.filter(() => rng() < 0.15);
  const FC = [0xff6fa8, 0xffe066, 0xffffff, 0xb28dff, 0xff8c42];
  instanced(flowerG, new THREE.MeshStandardMaterial({ roughness: 0.6 }), flowers, { shadow: false, colorFn: () => new THREE.Color(FC[Math.floor(rng() * FC.length)]) });

  // ---------------- Landmarks ----------------
  const wood = canvasTex(128, 128, (ctx, w, h) => {
    noiseFill(ctx, w, h, [150, 110, 72], 30, mulberry32(5));
    ctx.fillStyle = 'rgba(60,40,25,0.5)'; for (let y = 0; y < h; y += 16) ctx.fillRect(0, y, w, 2);
  });
  const woodMat = new THREE.MeshStandardMaterial({ map: wood, roughness: 0.85 });

  // Pier heading east from the city.
  const PZ = 29;
  let px = CITY.x1;
  while (heightAt(px, PZ) > 1.0 && px < 330) px += 1;
  const pierX0 = px - 14, pierX1 = px + 46, PW = 6, PY = 2.1;
  {
    const deck = new THREE.BoxGeometry(pierX1 - pierX0, 0.35, PW);
    const uv = deck.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (pierX1 - pierX0) / 4, uv.getY(i) * PW / 4);
    deck.translate((pierX0 + pierX1) / 2, PY - 0.17, PZ);
    const parts = [deck];
    for (let x = pierX0 + 2; x < pierX1; x += 5) for (const s of [-1, 1]) {
      const post = new THREE.CylinderGeometry(0.18, 0.18, 10, 6); post.translate(x, PY - 5, PZ + s * (PW / 2 - 0.3)); parts.push(post);
      const rail = new THREE.CylinderGeometry(0.08, 0.08, 1.1, 5); rail.translate(x, PY + 0.55, PZ + s * (PW / 2 - 0.2)); parts.push(rail);
    }
    for (const s of [-1, 1]) { const r = new THREE.BoxGeometry(pierX1 - pierX0, 0.1, 0.12); r.translate((pierX0 + pierX1) / 2, PY + 1.05, PZ + s * (PW / 2 - 0.2)); parts.push(r); }
    const pier = new THREE.Mesh(mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g))), woodMat);
    pier.castShadow = pier.receiveShadow = true;
    scene.add(pier);
    platforms.push({ x0: pierX0, x1: pierX1, z0: PZ - PW / 2, z1: PZ + PW / 2, y: PY });
  }
  // Lighthouse on a round rock platform at the pier end.
  const LH = { x: pierX1 + 7, z: PZ };
  const lighthouse = new THREE.Group();
  {
    const base = new THREE.CylinderGeometry(6, 7, 6, 16); base.translate(0, -1, 0);
    const baseMesh = new THREE.Mesh(base, new THREE.MeshStandardMaterial({ color: 0x7d776f, roughness: 1, flatShading: true }));
    baseMesh.receiveShadow = baseMesh.castShadow = true;
    lighthouse.add(baseMesh);
    const stripes = canvasTex(64, 256, (ctx) => { for (let i = 0; i < 8; i++) { ctx.fillStyle = i % 2 ? '#c8202a' : '#f6f3ee'; ctx.fillRect(0, i * 32, 64, 32); } }, false);
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 2.3, 20, 20), new THREE.MeshStandardMaterial({ map: stripes, roughness: 0.6 }));
    tower.position.y = 12; tower.castShadow = true; lighthouse.add(tower);
    const gallery = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.4, 0.4, 20), new THREE.MeshStandardMaterial({ color: 0x222222 }));
    gallery.position.y = 22.2; lighthouse.add(gallery);
    const lampRoom = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.3, 2.4, 16), new THREE.MeshStandardMaterial({ color: 0xfff4c2, emissive: 0xffe08a, emissiveIntensity: 0.3, transparent: true, opacity: 0.85 }));
    lampRoom.position.y = 23.6; lighthouse.add(lampRoom);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(1.7, 1.8, 16), new THREE.MeshStandardMaterial({ color: 0xa01820 }));
    roof.position.y = 25.7; lighthouse.add(roof);
    const beam = new THREE.Mesh(new THREE.ConeGeometry(5, 70, 16, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xfff0b0, transparent: true, opacity: 0.0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    beam.geometry.translate(0, -35, 0); beam.geometry.rotateZ(Math.PI / 2);
    const beamPivot = new THREE.Group(); beamPivot.position.y = 23.6; beamPivot.add(beam); lighthouse.add(beamPivot);
    lighthouse.position.set(LH.x, 0.3, LH.z);
    scene.add(lighthouse);
    colliders.push({ x0: LH.x - 2.4, x1: LH.x + 2.4, z0: LH.z - 2.4, z1: LH.z + 2.4 });
    platforms.push({ circle: true, x: LH.x, z: LH.z, r: 6.2, y: 2.3 });
    updaters.push((dt, t, env) => {
      beamPivot.rotation.y = t * 0.6;
      beam.material.opacity = 0.16 * env.night;
      lampRoom.material.emissiveIntensity = 0.3 + env.night * 2.5;
    });
  }

  // Boats bobbing near the pier
  const boats = [];
  {
    const hullG = new THREE.BoxGeometry(5, 1.2, 2.2, 4, 1, 1);
    const p = hullG.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i); if (x > 1.5) p.setZ(i, p.getZ(i) * (1 - (x - 1.5) / 1.6)); if (y < 0) p.setZ(i, p.getZ(i) * 0.75); }
    hullG.computeVertexNormals();
    const cabG = new THREE.BoxGeometry(1.6, 1.0, 1.6); cabG.translate(-0.6, 1.1, 0);
    const COLS = [0xffffff, 0x2a6fdb, 0xe8505b, 0xf2c14e];
    for (let k = 0; k < 4; k++) {
      const b = new THREE.Group();
      const hull = new THREE.Mesh(hullG, new THREE.MeshStandardMaterial({ color: COLS[k], roughness: 0.5 }));
      const cab = new THREE.Mesh(cabG, new THREE.MeshStandardMaterial({ color: 0xf5f5f5, roughness: 0.4 }));
      hull.castShadow = cab.castShadow = true;
      b.add(hull, cab);
      const bx = pierX1 - 26 + k * 7, bz = PZ + (k % 2 ? 7.5 : -7.5);
      b.position.set(bx, 0, bz); b.rotation.y = (k % 2 ? 0.2 : -0.15);
      scene.add(b); boats.push(b);
      colliders.push({ x0: bx - 2.5, x1: bx + 2.5, z0: bz - 1.2, z1: bz + 1.2, water: true });
    }
    updaters.push((dt, t) => boats.forEach((b, k) => {
      b.position.y = waveHeight(b.position.x, b.position.z, t) + 0.15;
      b.rotation.z = Math.sin(t * 1.1 + k) * 0.05; b.rotation.x = Math.sin(t * 0.8 + k * 2) * 0.04;
    }));
  }

  // Ferris wheel "Big Chill" on the south beach.
  let fz = CITY.z1 + 10;
  const FX = 40;
  while (heightAt(FX, fz) > 2.4 && fz < 320) fz += 1;
  const FW = { x: FX, z: fz - 4, y: heightAt(FX, fz - 4) };
  const wheel = new THREE.Group();
  const wheelRot = new THREE.Group();
  const cabins = [];
  {
    const R = 14, HUB = 16.5;
    const steel = new THREE.MeshStandardMaterial({ color: 0xf2f2f2, roughness: 0.35, metalness: 0.5 });
    for (const s of [-1, 1]) {
      const rim = new THREE.Mesh(new THREE.TorusGeometry(R, 0.22, 6, 64), steel);
      rim.position.z = s * 1.2; wheelRot.add(rim);
      for (let k = 0; k < 16; k++) {
        const sp = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, R, 4), steel);
        sp.geometry.translate(0, R / 2, 0); sp.rotation.z = (k / 16) * Math.PI * 2; sp.position.z = s * 1.2; wheelRot.add(sp);
      }
      for (const lx of [-1, 1]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.45, HUB / Math.cos(0.32), 8), steel);
        leg.position.set(lx * HUB * Math.tan(0.32) / 2, HUB / 2, s * 2.2); leg.rotation.z = -lx * 0.32; leg.castShadow = true; wheel.add(leg);
      }
    }
    const lightG = new THREE.SphereGeometry(0.16, 6, 4);
    const bulbs = [];
    for (let k = 0; k < 48; k++) { const a = (k / 48) * Math.PI * 2; bulbs.push({ x: Math.cos(a) * R, y: Math.sin(a) * R, z: 1.45 }); bulbs.push({ x: Math.cos(a) * R, y: Math.sin(a) * R, z: -1.45 }); }
    const bulbMat = new THREE.MeshBasicMaterial({ vertexColors: false, toneMapped: false, color: 0xffffff });
    const bulbMesh = new THREE.InstancedMesh(lightG, bulbMat, bulbs.length);
    bulbs.forEach((b, i) => { dummy.position.set(b.x, b.y, b.z); dummy.rotation.set(0, 0, 0); dummy.scale.setScalar(1); dummy.updateMatrix(); bulbMesh.setMatrixAt(i, dummy.matrix); bulbMesh.setColorAt(i, new THREE.Color().setHSL((i / bulbs.length) * 3 % 1, 1, 0.6)); });
    wheelRot.add(bulbMesh);
    const cabColors = [0xff5c8a, 0x47c9e5, 0xffc94d, 0x9b7bff, 0x5fd38d, 0xff8a4d];
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      const cab = new THREE.Group();
      const body = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 0.9, 1.6, 8), new THREE.MeshStandardMaterial({ color: cabColors[k % 6], roughness: 0.5 }));
      body.position.y = -1.3; body.castShadow = true;
      const top = new THREE.Mesh(new THREE.ConeGeometry(1.2, 0.6, 8), new THREE.MeshStandardMaterial({ color: 0xffffff }));
      top.position.y = -0.2;
      cab.add(body, top);
      cab.position.set(Math.cos(a) * R, Math.sin(a) * R, 0);
      wheelRot.add(cab); cabins.push(cab);
    }
    wheelRot.position.y = HUB;
    wheel.add(wheelRot);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, 4.6, 12), steel); hub.rotation.x = Math.PI / 2; hub.position.y = HUB; wheel.add(hub);
    wheel.position.set(FW.x, FW.y, FW.z);
    wheel.rotation.y = 0.15;
    scene.add(wheel);
    colliders.push({ x0: FW.x - 6, x1: FW.x + 6, z0: FW.z - 2.8, z1: FW.z + 2.8 });
    updaters.push((dt, t, env) => {
      wheelRot.rotation.z = t * 0.06;
      cabins.forEach((c) => (c.rotation.z = -wheelRot.rotation.z));
      bulbMat.color.setScalar(0.5 + env.night * 1.6);
    });
  }

  // Beach umbrellas + towels
  {
    const umbs = scatter(26, (x, z) => { const h = heightAt(x, z); return h > 1.0 && h < 2.2 && cityMask(x, z) < 0.05 && z > 60; });
    const pole = new THREE.CylinderGeometry(0.04, 0.04, 2.4, 5); pole.translate(0, 1.2, 0);
    const top = new THREE.ConeGeometry(1.4, 0.6, 10, 1, true); top.translate(0, 2.4, 0);
    const towel = new THREE.BoxGeometry(0.9, 0.03, 1.8); towel.translate(1.2, 0.02, 0);
    umbs.forEach((p) => { p.y = heightAt(p.x, p.z) - 0.05; p.ry = rng() * 6.28; p.rz = (rng() - 0.5) * 0.2; });
    instanced(pole, new THREE.MeshStandardMaterial({ color: 0xdddddd }), umbs);
    const UC = [0xff4f79, 0x3fb5ff, 0xffd23f, 0x5ee6a3, 0xff8f3f, 0xb07cff];
    instanced(top, new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.7 }), umbs, { colorFn: () => new THREE.Color(UC[Math.floor(rng() * UC.length)]) });
    instanced(towel, new THREE.MeshStandardMaterial({ roughness: 0.9 }), umbs, { shadow: false, receive: true, colorFn: () => new THREE.Color(UC[Math.floor(rng() * UC.length)]) });
  }

  // Plaza fountain (park block i=2,j=1).
  const plaza = parkBlocks[0] ? parkBlocks.find((b) => b.i === 2 && b.j === 1) : null;
  if (plaza) {
    const g = new THREE.Group();
    const stone = new THREE.MeshStandardMaterial({ color: 0xe8e2d6, roughness: 0.8 });
    const basin = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.5, 0.9, 32, 1, true), stone);
    basin.position.y = 0.45; basin.castShadow = basin.receiveShadow = true;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(4.3, 0.25, 8, 40), stone); rim.rotation.x = Math.PI / 2; rim.position.y = 0.9;
    const pool = new THREE.Mesh(new THREE.CircleGeometry(4.2, 32), new THREE.MeshStandardMaterial({ color: 0x3fa7c4, roughness: 0.05, metalness: 0.3, transparent: true, opacity: 0.85 }));
    pool.rotation.x = -Math.PI / 2; pool.position.y = 0.7;
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.8, 2.6, 12), stone); col.position.y = 1.3;
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 0.4, 0.5, 20), stone); bowl.position.y = 2.6;
    const jet = new THREE.Mesh(new THREE.ConeGeometry(0.35, 1.8, 10, 1, true), new THREE.MeshBasicMaterial({ color: 0xcff6ff, transparent: true, opacity: 0.55 }));
    jet.position.y = 3.6;
    g.add(basin, rim, pool, col, bowl, jet);
    g.position.set(plaza.cx, CITY_H + 0.15, plaza.cz);
    scene.add(g);
    colliders.push({ x0: plaza.cx - 4.4, x1: plaza.cx + 4.4, z0: plaza.cz - 4.4, z1: plaza.cz + 4.4 });
    updaters.push((dt, t) => { jet.scale.y = 1 + Math.sin(t * 6) * 0.08; jet.rotation.y = t; });
    // benches
    const benchG = new THREE.BoxGeometry(2.2, 0.15, 0.6); benchG.translate(0, 0.5, 0);
    const benches = [];
    for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI * 2; benches.push({ x: plaza.cx + Math.cos(a) * 8, y: CITY_H + 0.15, z: plaza.cz + Math.sin(a) * 8, ry: -a + Math.PI / 2 }); }
    instanced(benchG, woodMat, benches);
  }

  // Grandma's cabin near the mountain top.
  const CAB = { x: MOUNTAIN.x + 22, z: MOUNTAIN.z + 18 };
  CAB.y = heightAt(CAB.x, CAB.z);
  {
    const g = new THREE.Group();
    const walls = new THREE.Mesh(new THREE.BoxGeometry(6, 3.2, 5), woodMat); walls.position.y = 1.6; walls.castShadow = true;
    const roofG = new THREE.CylinderGeometry(0.01, 4.4, 2.6, 4, 1); roofG.rotateY(Math.PI / 4); roofG.scale(1.05, 1, 0.85);
    const roof = new THREE.Mesh(roofG, new THREE.MeshStandardMaterial({ color: 0xf3f6fb, roughness: 0.9 })); roof.position.y = 4.4; roof.castShadow = true;
    const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.7, 2, 0.7), new THREE.MeshStandardMaterial({ color: 0x6b5d52 })); chimney.position.set(1.6, 4.8, 0.8);
    const win = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 1), new THREE.MeshStandardMaterial({ color: 0x332211, emissive: 0xffb347, emissiveIntensity: 0.6 }));
    win.position.set(0, 1.8, 2.51);
    g.add(walls, roof, chimney, win);
    g.position.set(CAB.x, CAB.y - 0.3, CAB.z);
    scene.add(g);
    colliders.push({ x0: CAB.x - 3, x1: CAB.x + 3, z0: CAB.z - 2.5, z1: CAB.z + 2.5 });
    updaters.push((dt, t, env) => (win.material.emissiveIntensity = 0.4 + env.night * 2));
  }

  // Clouds
  const clouds = [];
  {
    const cmat = new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x334455, emissiveIntensity: 0.4, flatShading: true });
    for (let k = 0; k < (opts.mobile ? 12 : 20); k++) {
      const parts = [];
      const n = 5 + Math.floor(rng() * 5);
      for (let i = 0; i < n; i++) {
        const s = new THREE.IcosahedronGeometry(8 + rng() * 9, 1);
        s.scale(1.3, 0.6, 1); s.translate((i - n / 2) * 9 + rng() * 6, rng() * 5, (rng() - 0.5) * 14);
        parts.push(s.index ? s.toNonIndexed() : s);
      }
      const m = new THREE.Mesh(mergeGeometries(parts), cmat);
      m.position.set((rng() - 0.5) * 900, 140 + rng() * 60, (rng() - 0.5) * 900);
      scene.add(m); clouds.push(m);
    }
    updaters.push((dt, t, env) => {
      clouds.forEach((c) => { c.position.x += dt * 2.5; if (c.position.x > 500) c.position.x = -500; });
      cmat.color.copy(env.cloudColor);
      cmat.emissive.copy(env.horizon).multiplyScalar(0.35);
    });
  }

  // Seagulls circling the beach
  const gulls = [];
  {
    const wingG = new THREE.BufferGeometry();
    wingG.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, -0.9, 0.1, -0.2, -0.2, 0, 0.25, 0, 0, 0, 0.2, 0, 0.25, 0.9, 0.1, -0.2], 3));
    wingG.computeVertexNormals();
    const gm = new THREE.MeshLambertMaterial({ color: 0xf4f4f4, side: THREE.DoubleSide });
    for (let k = 0; k < 10; k++) {
      const g = new THREE.Mesh(wingG.clone(), gm);
      g.userData = { cx: (rng() - 0.5) * 300, cz: 150 + rng() * 80, r: 20 + rng() * 30, h: 18 + rng() * 15, sp: 0.2 + rng() * 0.2, ph: rng() * 6 };
      scene.add(g); gulls.push(g);
    }
    updaters.push((dt, t) => gulls.forEach((g) => {
      const u = g.userData; const a = t * u.sp + u.ph;
      g.position.set(u.cx + Math.cos(a) * u.r, u.h + Math.sin(a * 2) * 2, u.cz + Math.sin(a) * u.r);
      g.rotation.y = -a; g.rotation.z = 0.25;
      const p = g.geometry.attributes.position; const f = Math.sin(t * 9 + u.ph) * 0.35;
      p.setY(1, 0.1 + f); p.setY(5, 0.1 + f); p.needsUpdate = true;
    }));
  }

  // ---------------- Cassettes (collectibles) ----------------
  const spots = [];
  const sandSpot = (cond) => scatter(1, (x, z) => { const h = heightAt(x, z); return h > 1.1 && h < 2.2 && cityMask(x, z) < 0.05 && cond(x, z); }, 20000)[0];
  if (plaza) spots.push({ x: plaza.cx + 6, z: plaza.cz + 6, name: 'Fountain Plaza' });
  spots.push({ x: pierX1 - 3, z: PZ, name: 'the Pier End' });
  spots.push({ x: FW.x + 9, z: FW.z + 3, name: 'the Big Chill Ferris Wheel' });
  spots.push({ x: ISLET.x, z: ISLET.z, name: 'Coral Islet' });
  spots.push({ x: CAB.x - 4, z: CAB.z + 5, name: "Grandma's Cabin" });
  const westBeach = sandSpot((x) => x < -150); if (westBeach) spots.push({ ...westBeach, name: 'West Beach' });
  const swBeach = sandSpot((x, z) => x > 60 && z > 120); if (swBeach) spots.push({ ...swBeach, name: 'Umbrella Beach' });
  const forest = trees[Math.floor(trees.length * 0.37)]; if (forest) spots.push({ x: forest.x + 2.5, z: forest.z, name: 'the Hill Forest' });
  const hillTree = trees.find((t) => t.x > 80 && heightAt(t.x, t.z) > 10); if (hillTree) spots.push({ x: hillTree.x + 2, z: hillTree.z + 2, name: 'the East Hills' });
  const park2 = parkBlocks.find((b) => b.i === 1 && b.j === 3); if (park2) spots.push({ x: park2.cx, z: park2.cz, name: 'South Park' });
  const alley = blocks.find((b) => !b.park && b.i === 0 && b.j === 0); if (alley) spots.push({ x: alley.x0 + 1.5, z: alley.z0 + 1.5, name: 'Bassline Alley' });
  const midMountain = pines.find((p) => heightAt(p.x, p.z) > 35 && heightAt(p.x, p.z) < 45); if (midMountain) spots.push({ x: midMountain.x + 2.5, z: midMountain.z, name: 'the Mountain Trail' });

  const cassetteTex = canvasTex(128, 80, (ctx) => {
    ctx.fillStyle = '#1b1b24'; ctx.fillRect(0, 0, 128, 80);
    ctx.fillStyle = '#ffd6e5'; ctx.fillRect(8, 8, 112, 40);
    ctx.fillStyle = '#4da3ff'; ctx.font = 'bold 15px sans-serif'; ctx.fillText('LOFI TAPE', 22, 33);
    ctx.fillStyle = '#e6e6ee'; ctx.beginPath(); ctx.arc(40, 62, 9, 0, 7); ctx.arc(88, 62, 9, 0, 7); ctx.fill();
  }, false);
  const cassMat = [
    new THREE.MeshStandardMaterial({ color: 0x23232d }), new THREE.MeshStandardMaterial({ color: 0x23232d }),
    new THREE.MeshStandardMaterial({ color: 0x23232d }), new THREE.MeshStandardMaterial({ color: 0x23232d }),
    new THREE.MeshStandardMaterial({ map: cassetteTex, emissive: 0xffffff, emissiveMap: cassetteTex, emissiveIntensity: 0.35 }),
    new THREE.MeshStandardMaterial({ map: cassetteTex, emissive: 0xffffff, emissiveMap: cassetteTex, emissiveIntensity: 0.35 }),
  ];
  const beamMat = new THREE.MeshBasicMaterial({ color: 0x7fd3ff, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false });
  const cassettes = spots.map((s) => {
    const g = new THREE.Group();
    const c = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.56, 0.14), cassMat);
    c.castShadow = true;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.04, 6, 32), new THREE.MeshBasicMaterial({ color: 0x9fe6ff, toneMapped: false }));
    ring.rotation.x = Math.PI / 2; ring.position.y = -0.6;
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 40, 10, 1, true), beamMat);
    beam.position.y = 19;
    g.add(c, ring, beam);
    const y = groundAt(s.x, s.z);
    g.position.set(s.x, Math.max(y, 0) + 1.1, s.z);
    scene.add(g);
    return { ...s, group: g, spin: c, taken: false, y: g.position.y };
  });
  updaters.push((dt, t) => cassettes.forEach((c, i) => {
    if (c.taken) return;
    c.spin.rotation.y = t * 1.8 + i;
    c.group.position.y = c.y + Math.sin(t * 2 + i) * 0.15;
  }));

  // ---------------- Ground query including platforms ----------------
  function groundAt(x, z) {
    let h = heightAt(x, z);
    for (const p of platforms) {
      if (p.circle) { if (Math.hypot(x - p.x, z - p.z) < p.r) h = Math.max(h, p.y); }
      else if (x > p.x0 && x < p.x1 && z > p.z0 && z < p.z1) h = Math.max(h, p.y);
    }
    return h;
  }

  // ---------------- Day / night ----------------
  const K = [
    { e: -0.35, top: srgb(0.02, 0.035, 0.09), hor: srgb(0.07, 0.1, 0.2), sun: srgb(0.5, 0.6, 1), sunI: 0.75, hemi: 0.9 },
    { e: -0.08, top: srgb(0.08, 0.09, 0.25), hor: srgb(0.42, 0.24, 0.42), sun: srgb(0.6, 0.6, 0.9), sunI: 0.5, hemi: 0.7 },
    { e: 0.06, top: srgb(0.22, 0.32, 0.62), hor: srgb(1.0, 0.6, 0.38), sun: srgb(1, 0.62, 0.38), sunI: 2.0, hemi: 0.6 },
    { e: 0.25, top: srgb(0.24, 0.46, 0.82), hor: srgb(0.75, 0.82, 0.92), sun: srgb(1, 0.9, 0.78), sunI: 2.8, hemi: 0.85 },
    { e: 1.0, top: srgb(0.18, 0.42, 0.85), hor: srgb(0.62, 0.78, 0.95), sun: srgb(1, 0.97, 0.92), sunI: 3.2, hemi: 0.95 },
  ];
  const env = { night: 0, horizon: new THREE.Color(), cloudColor: new THREE.Color(), tod: 0, sunDir: new THREE.Vector3() };
  function applyTime(tod) {
    env.tod = tod;
    const a = (tod - 0.25) * Math.PI * 2;
    const sd = new THREE.Vector3(Math.cos(a) * 0.85, Math.sin(a), -0.38).normalize();
    env.sunDir.copy(sd);
    const e = sd.y;
    let i = 0; while (i < K.length - 2 && e > K[i + 1].e) i++;
    const k0 = K[i], k1 = K[i + 1];
    const f = clamp((e - k0.e) / (k1.e - k0.e), 0, 1);
    skyU.uSkyTop.value.copy(k0.top).lerp(k1.top, f);
    skyU.uSkyHorizon.value.copy(k0.hor).lerp(k1.hor, f);
    skyU.uSunColor.value.copy(k0.sun).lerp(k1.sun, f);
    skyU.uSunDir.value.copy(sd);
    skyU.uFogColor.value.copy(skyU.uSkyHorizon.value);
    scene.fog.color.copy(skyU.uSkyHorizon.value);
    env.horizon.copy(skyU.uSkyHorizon.value);
    const night = 1 - smoothstep(-0.12, 0.08, e);
    env.night = night; skyU.uNight.value = night;
    const lightDir = e > -0.02 ? sd : sd.clone().negate();
    sun.userData.dir = lightDir;
    sun.intensity = lerp(k0.sunI, k1.sunI, f) * (e > -0.02 ? smoothstep(-0.02, 0.05, e) : smoothstep(0.0, 0.15, -e));
    sun.color.copy(e > -0.02 ? skyU.uSunColor.value : srgb(0.55, 0.65, 1));
    hemi.intensity = lerp(k0.hemi, k1.hemi, f);
    hemi.color.copy(skyU.uSkyTop.value).lerp(night > 0.5 ? new THREE.Color(0.35, 0.45, 0.8) : new THREE.Color(1, 1, 1), night > 0.5 ? 0.6 : 0.35);
    env.cloudColor.copy(new THREE.Color(1, 1, 1)).lerp(skyU.uSkyHorizon.value, 0.45).multiplyScalar(lerp(1, 0.25, night));
    bMat.emissiveIntensity = night * 1.4;
    lampMat.emissiveIntensity = night * 3;
    neonMat.color.setScalar(lerp(0.55, 1.8, night));
  }

  function update(dt, t, tod, focus) {
    shared.uTime.value = t;
    applyTime(tod);
    // shadow camera follows the focus point
    const d = sun.userData.dir;
    sun.position.set(focus.x + d.x * 150, focus.y + d.y * 150, focus.z + d.z * 150);
    sun.target.position.copy(focus);
    sun.target.updateMatrixWorld();
    water.position.set(Math.round(focus.x / wStep) * wStep, 0, Math.round(focus.z / wStep) * wStep);
    sky.position.copy(focus);
    for (const u of updaters) u(dt, t, env);
  }

  // Spawn near the lighthouse-end of the pier, facing the city.
  const spawn = new THREE.Vector3(pierX0 + 4, PY, PZ);

  // Road graph nodes (sidewalk corners) for NPC navigation.
  const corners = [];
  for (const x of ROADS_X) for (const z of ROADS_Z) for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const cx = x + sx * (ROAD_W / 2 + 1.4), cz = z + sz * (ROAD_W / 2 + 1.4);
    if (cx < rx0 || cx > rx1 || cz < rz0 || cz > rz1) continue;
    corners.push({ x: cx, z: cz, gx: x, gz: z, sx, sz });
  }

  return {
    heightAt, groundAt, colliders, platforms, cassettes, spawn, env, update, waveHeight,
    corners, blocks, roads: { x: ROADS_X, z: ROADS_Z, w: ROAD_W, rx0, rx1, rz0, rz1 },
    landmarks: { pier: { x0: pierX0, x1: pierX1, z: PZ }, lighthouse: LH, wheel: FW, cabin: CAB, plaza },
    sandSpot: () => sandSpot(() => true),
    cityMask, sun,
  };
}
