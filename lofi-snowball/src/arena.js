// The snowball arena: a snowy clearing ringed by pines, with snow forts, walls, snowmen and rocks for cover.
// Holds the ground height function, the colliders (2D oriented boxes and circles) and AI cover points.
import * as THREE from 'three';
import { fbm, noise2, mulberry32, clamp, smoothstep } from './noise.js';

export const HALF_X = 30, HALF_Z = 21;          // playable half-extents (an ellipse inside this box)
export const BASE_Z = 17;                        // blue base at -BASE_Z, red base at +BASE_Z

export function heightAt(x, z) {
  const e = Math.hypot(x / (HALF_X + 2), z / (HALF_Z + 2));          // 1 at the arena edge
  const rim = smoothstep(0.95, 1.6, e) * 9 + smoothstep(1.4, 3.5, e) * 24;
  return 0.35 * fbm(x / 14 + 5, z / 14, 3) + 0.08 * noise2(x / 2.5, z / 2.5) + rim + 1.4 * fbm(x / 40, z / 40 + 3, 2) * smoothstep(1, 2, e);
}
export function insideArena(x, z, margin = 0) {
  return (x / (HALF_X - margin)) ** 2 + (z / (HALF_Z - margin)) ** 2 < 1;
}

// ---------- textures ----------
function snowTextures() {
  const S = 512, c = document.createElement('canvas'); c.width = c.height = S;
  const x = c.getContext('2d');
  x.fillStyle = '#eef3fa'; x.fillRect(0, 0, S, S);
  const r = mulberry32(7);
  for (let i = 0; i < 9000; i++) {
    const px = r() * S, py = r() * S, s = 1 + r() * 3.5, v = 220 + r() * 35;
    x.fillStyle = `rgba(${v - 12},${v - 4},${v + 10},${0.25 + r() * 0.35})`;
    x.beginPath(); x.arc(px, py, s, 0, 7); x.fill();
  }
  for (let i = 0; i < 260; i++) {      // sparkle
    x.fillStyle = 'rgba(255,255,255,0.95)'; x.fillRect(r() * S, r() * S, 1.5, 1.5);
  }
  const map = new THREE.CanvasTexture(c); map.wrapS = map.wrapT = THREE.RepeatWrapping; map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  // normal map from a soft noise height field
  const n = document.createElement('canvas'); n.width = n.height = 256; const nx = n.getContext('2d'); const id = nx.createImageData(256, 256);
  const H = (i, j) => noise2(i / 18, j / 18) * 0.7 + noise2(i / 6 + 9, j / 6) * 0.3;
  for (let j = 0; j < 256; j++) for (let i = 0; i < 256; i++) {
    const dx = H(i + 1, j) - H(i - 1, j), dy = H(i, j + 1) - H(i, j - 1);
    const v = new THREE.Vector3(-dx * 3, -dy * 3, 1).normalize(), k = (j * 256 + i) * 4;
    id.data[k] = (v.x * 0.5 + 0.5) * 255; id.data[k + 1] = (v.y * 0.5 + 0.5) * 255; id.data[k + 2] = (v.z * 0.5 + 0.5) * 255; id.data[k + 3] = 255;
  }
  nx.putImageData(id, 0, 0);
  const nmap = new THREE.CanvasTexture(n); nmap.wrapS = nmap.wrapT = THREE.RepeatWrapping;
  return { map, nmap };
}

// ---------- geometry helpers ----------
function lumpyBox(w, h, d, seed) {
  // a soft, hand-packed snow wall: a subdivided box with rounded top edges and noise
  const g = new THREE.BoxGeometry(w, h, d, Math.max(2, Math.round(w * 3)), 4, 3);
  const p = g.attributes.position, r = mulberry32(seed);
  const ox = r() * 100;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const top = (y + h / 2) / h;                     // 0 bottom .. 1 top
    // round the top: pull the upper corners in
    const ez = Math.abs(z) / (d / 2), ex = Math.abs(x) / (w / 2);
    if (top > 0.6) { z *= 1 - 0.35 * (top - 0.6) / 0.4 * ez; y -= 0.12 * ez * (top - 0.6) / 0.4; }
    if (ex > 0.9) y -= 0.15 * top * (ex - 0.9) * 10;
    const nn = noise2(x * 1.6 + ox, y * 1.6 + z) * 0.07;
    x += nn; z += nn * (z > 0 ? 1 : -1); y += nn * 0.6 * top;
    p.setXYZ(i, x, y, z);
  }
  g.translate(0, h / 2, 0);
  g.computeVertexNormals();
  return g;
}

function pineGeometry() {
  const parts = [];
  const trunk = new THREE.CylinderGeometry(0.16, 0.24, 1.6, 7); trunk.translate(0, 0.8, 0);
  const tc = new THREE.Color(0x5a3d29);
  const paint = (g, col) => { const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = col.r; a[i * 3 + 1] = col.g; a[i * 3 + 2] = col.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
  parts.push(paint(trunk.toNonIndexed(), tc));
  const layers = 5;
  for (let k = 0; k < layers; k++) {
    const t = k / (layers - 1), r = 1.9 * (1 - t * 0.72), h = 1.9 - t * 0.5, y = 1.1 + k * 1.05;
    const cone = new THREE.ConeGeometry(r, h, 9, 1, true); cone.translate(0, y + h / 2, 0);
    const ng = cone.toNonIndexed(), pos = ng.attributes.position, col = new Float32Array(pos.count * 3);
    const g0 = new THREE.Color(0x1f3d2c), snow = new THREE.Color(0xeaf1f8);
    for (let i = 0; i < pos.count; i++) {
      const up = (pos.getY(i) - y) / h;                     // snow on the upper faces
      const c = g0.clone().lerp(snow, up > 0.55 ? 0.85 : up > 0.3 ? 0.25 : 0.0);
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    ng.setAttribute('color', new THREE.BufferAttribute(col, 3));
    parts.push(ng);
  }
  // merge
  let n = 0; for (const g of parts) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
  let o = 0;
  for (const g of parts) { pos.set(g.attributes.position.array, o * 3); col.set(g.attributes.color.array, o * 3); o += g.attributes.position.count; }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3)); out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  out.computeVertexNormals();
  return out;
}

function snowman(mat, accent) {
  const g = new THREE.Group();
  const balls = [[0.62, 0.55], [0.45, 1.45], [0.32, 2.1]];
  for (const [r, y] of balls) { const m = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 3), mat); m.position.y = y; m.castShadow = m.receiveShadow = true; g.add(m); }
  const dark = new THREE.MeshStandardMaterial({ color: 0x23242a, roughness: 0.6 });
  for (const sx of [-0.11, 0.11]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 6), dark); e.position.set(sx, 2.18, 0.29); g.add(e); }
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.3, 8), new THREE.MeshStandardMaterial({ color: 0xf07a22, roughness: 0.5 }));
  nose.rotation.x = Math.PI / 2; nose.position.set(0, 2.1, 0.42); g.add(nose);
  const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.08, 8, 20), new THREE.MeshStandardMaterial({ color: accent, roughness: 0.8 }));
  scarf.rotation.x = Math.PI / 2; scarf.position.y = 1.78; g.add(scarf);
  const hat = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.32, 14), dark); hat.position.y = 2.5; g.add(hat);
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.04, 16), dark); brim.position.y = 2.35; g.add(brim);
  for (const s of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.035, 0.9, 5), new THREE.MeshStandardMaterial({ color: 0x5a3d29 }));
    arm.position.set(s * 0.75, 1.6, 0); arm.rotation.z = s * 1.0; g.add(arm);
  }
  return g;
}

// ---------- build ----------
export function buildArena(scene, quality) {
  const hi = quality === 'high';
  const { map, nmap } = snowTextures();
  const colliders = [];   // {type:'box', x, z, hx, hz, yaw, h} | {type:'circle', x, z, r, h}
  const cover = [];       // {x, z, nx, nz}  standing spot, (nx, nz) = direction the wall protects against

  // ground
  const SIZE = 200, SEG = hi ? 220 : 140;
  const gg = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG); gg.rotateX(-Math.PI / 2);
  const gp = gg.attributes.position;
  for (let i = 0; i < gp.count; i++) gp.setY(i, heightAt(gp.getX(i), gp.getZ(i)));
  gg.computeVertexNormals();
  const uv = gg.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, gp.getX(i) / 6, gp.getZ(i) / 6);
  const groundMat = new THREE.MeshStandardMaterial({ map, normalMap: nmap, normalScale: new THREE.Vector2(0.6, 0.6), roughness: 0.82, color: 0xffffff });
  const ground = new THREE.Mesh(gg, groundMat); ground.receiveShadow = true; scene.add(ground);

  const snowMat = new THREE.MeshStandardMaterial({ map, normalMap: nmap, normalScale: new THREE.Vector2(1.2, 1.2), roughness: 0.75, color: 0xf6f9ff });

  // walls: [x, z, length, yaw, height]
  const walls = [];
  for (const side of [-1, 1]) {
    const bz = side * (BASE_Z - 3.2);
    // the base fort: a long wall with two angled wings
    walls.push([0, bz, 7, 0, 1.35], [-5.2, bz - side * 1.2, 3.6, side * 0.55, 1.35], [5.2, bz - side * 1.2, 3.6, -side * 0.55, 1.35]);
    // forward cover on each half
    walls.push([-13, side * 9.5, 4, side * 0.2, 1.25], [13, side * 9.5, 4, -side * 0.2, 1.25], [-6.5, side * 5.5, 3, 0, 1.2], [7, side * 5, 3, 0.15 * side, 1.2]);
    walls.push([-21, side * 3.5, 3.5, 1.1, 1.3], [21, side * 3.5, 3.5, -1.1, 1.3]);
  }
  walls.push([0, 0, 3.4, Math.PI / 2, 1.3]);   // centre wall, along the half-way line
  walls.forEach(([x, z, len, yaw, h], i) => {
    const m = new THREE.Mesh(lumpyBox(len, h, 0.75, i + 11), snowMat);
    m.position.set(x, heightAt(x, z) - 0.15, z); m.rotation.y = yaw; m.castShadow = m.receiveShadow = true; scene.add(m);
    colliders.push({ type: 'box', x, z, hx: len / 2, hz: 0.42, yaw, h: h - 0.15, base: heightAt(x, z) - 0.15 });
    // cover spots on both faces of the wall, spread along it
    const nx = Math.sin(yaw), nz = Math.cos(yaw), tx = Math.cos(yaw), tz = -Math.sin(yaw);
    for (const f of [-1, 1]) for (const a of len > 3.5 ? [-0.3, 0.3] : [0]) {
      cover.push({ x: x + nx * f * 1.05 + tx * a * len, z: z + nz * f * 1.05 + tz * a * len, nx: -nx * f, nz: -nz * f });
    }
  });

  // snowballs piled at each base (decoration)
  const pileMat = snowMat;
  for (const side of [-1, 1]) for (let k = 0; k < 9; k++) {
    const b = new THREE.Mesh(new THREE.IcosahedronGeometry(0.13, 2), pileMat);
    const a = k * 2.3, r = k < 6 ? 0.25 : 0.1;
    b.position.set(2.6 + Math.cos(a) * r, heightAt(2.6, side * (BASE_Z - 2)) + 0.12 + (k >= 6 ? 0.18 : 0), side * (BASE_Z - 2) + Math.sin(a) * r);
    b.castShadow = true; scene.add(b);
  }

  // snowmen on the field
  const sm = [[-9, 0.5, 0x29c5f6], [9.5, -0.8, 0xff5a4f], [-24, -12, 0x29c5f6], [24, 12, 0xff5a4f]];
  for (const [x, z, c] of sm) {
    const s = snowman(snowMat, c); s.position.set(x, heightAt(x, z) - 0.05, z); s.rotation.y = Math.atan2(-x, -z); scene.add(s);
    colliders.push({ type: 'circle', x, z, r: 0.62, h: 2.6, base: heightAt(x, z) });
    for (const [dx, dz] of [[1.1, 0], [-1.1, 0], [0, 1.1], [0, -1.1]]) cover.push({ x: x + dx, z: z + dz, nx: -dx / 1.1, nz: -dz / 1.1, soft: true });
  }

  // rocks poking through the snow
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x6d7480, roughness: 0.9, flatShading: true });
  const rr = mulberry32(42);
  const rocks = [[-16, -2, 1.1], [16, 2.5, 1.0], [-3.5, 12.5, 0.8], [4, -12.5, 0.8], [-25, 9, 1.3], [25, -9, 1.3]];
  for (const [x, z, s] of rocks) {
    const g = new THREE.DodecahedronGeometry(s, 1); const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) * (0.9 + rr() * 0.25), p.getY(i) * (0.55 + rr() * 0.15), p.getZ(i) * (0.9 + rr() * 0.25));
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, rockMat); m.position.set(x, heightAt(x, z) + s * 0.15, z); m.rotation.y = rr() * 6; m.castShadow = m.receiveShadow = true; scene.add(m);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(s * 0.8, 10, 6, 0, Math.PI * 2, 0, 1.0), snowMat); cap.scale.y = 0.35; cap.position.set(x, heightAt(x, z) + s * 0.62, z); scene.add(cap);
    colliders.push({ type: 'circle', x, z, r: s * 0.95, h: s * 0.8, base: heightAt(x, z) });
  }

  // pines: a ring around the arena plus a few inside
  const pg = pineGeometry();
  const pmat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, flatShading: true });
  const spots = [];
  const r = mulberry32(99);
  for (let k = 0; k < (hi ? 170 : 110); k++) {
    const a = r() * Math.PI * 2, e = 1.1 + r() * (k < 60 ? 0.25 : 1.4);
    const x = Math.cos(a) * HALF_X * e, z = Math.sin(a) * HALF_Z * e;
    spots.push([x, z, 0.8 + r() * 0.7]);
  }
  for (const [x, z] of [[-18, -9], [18, 9], [-27, 2], [27, -2], [-11, 15.5], [11, -15.5]]) spots.push([x, z, 0.9]);
  const pines = new THREE.InstancedMesh(pg, pmat, spots.length);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sv = new THREE.Vector3();
  spots.forEach(([x, z, s], i) => {
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), r() * 6.28);
    m4.compose(new THREE.Vector3(x, heightAt(x, z) - 0.1, z), q, sv.set(s, s * (0.9 + r() * 0.3), s));
    pines.setMatrixAt(i, m4);
    if (insideArena(x, z, -3)) colliders.push({ type: 'circle', x, z, r: 0.35 * s + 0.1, h: 6, base: heightAt(x, z) });
  });
  pines.castShadow = true; pines.receiveShadow = true; scene.add(pines);

  // team banners on poles behind each base
  for (const [side, col] of [[-1, 0x29a8f6], [1, 0xff5a4f]]) for (const x of [-5, 5]) {
    const z = side * (BASE_Z + 7), y = heightAt(x, z);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 3.2, 6), new THREE.MeshStandardMaterial({ color: 0x8a8f99, metalness: 0.4, roughness: 0.5 }));
    pole.position.set(x, y + 1.6, z); pole.castShadow = true; scene.add(pole);
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.7, 6, 2), new THREE.MeshStandardMaterial({ color: col, roughness: 0.7, side: THREE.DoubleSide, emissive: col, emissiveIntensity: 0.15 }));
    flag.position.set(x + 0.62, y + 2.8, z); flag.userData.flag = true; scene.add(flag);
  }
  return { colliders, cover, ground, snowMat };
}

// ---------- collision queries ----------
const tmp = { x: 0, z: 0 };
function toLocal(c, x, z) {
  const dx = x - c.x, dz = z - c.z, cs = Math.cos(c.yaw), sn = Math.sin(c.yaw);
  tmp.x = dx * cs - dz * sn; tmp.z = dx * sn + dz * cs;   // rotate by -yaw (box axes: local x along its length)
  return tmp;
}
// push a circle (x, z, r) out of all colliders; returns the corrected position
export function resolveCircle(colliders, x, z, r) {
  for (const c of colliders) {
    if (c.type === 'circle') {
      const dx = x - c.x, dz = z - c.z, d = Math.hypot(dx, dz), m = c.r + r;
      if (d < m && d > 1e-5) { x = c.x + dx / d * m; z = c.z + dz / d * m; }
    } else {
      const l = toLocal(c, x, z);
      const px = clamp(l.x, -c.hx, c.hx), pz = clamp(l.z, -c.hz, c.hz);
      const dx = l.x - px, dz = l.z - pz, d = Math.hypot(dx, dz);
      if (d < r) {
        let ox, oz;
        if (d > 1e-5) { ox = dx / d * (r - d); oz = dz / d * (r - d); }
        else { // centre inside the box: push out along the shallowest axis
          const ex = c.hx - Math.abs(l.x), ez = c.hz - Math.abs(l.z);
          if (ex < ez) { ox = Math.sign(l.x) * (ex + r); oz = 0; } else { ox = 0; oz = Math.sign(l.z) * (ez + r); }
        }
        const cs = Math.cos(c.yaw), sn = Math.sin(c.yaw);
        x += ox * cs + oz * sn; z += -ox * sn + oz * cs;
      }
    }
  }
  // stay inside the arena ellipse
  const e = Math.hypot(x / HALF_X, z / HALF_Z);
  if (e > 1) { x /= e; z /= e; }
  return [x, z];
}
// does a point (x, y, z) sit inside a collider?
export function pointHits(colliders, x, y, z, r = 0) {
  for (const c of colliders) {
    if (y > c.base + c.h + r) continue;
    if (c.type === 'circle') { if ((x - c.x) ** 2 + (z - c.z) ** 2 < (c.r + r) ** 2) return c; }
    else { const l = toLocal(c, x, z); if (Math.abs(l.x) < c.hx + r && Math.abs(l.z) < c.hz + r) return c; }
  }
  return null;
}
// line of sight between two points (samples the segment)
export function clearLine(colliders, ax, ay, az, bx, by, bz) {
  const d = Math.hypot(bx - ax, bz - az), n = Math.max(2, Math.ceil(d / 0.35));
  for (let i = 1; i < n; i++) {
    const t = i / n;
    if (pointHits(colliders, ax + (bx - ax) * t, ay + (by - ay) * t, az + (bz - az) * t)) return false;
  }
  return true;
}
