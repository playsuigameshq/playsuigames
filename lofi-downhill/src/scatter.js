// Procedural instancing: ground detail (pebbles, shrubs, snow clumps) generated on the fly in cells
// around the camera. Every cell is seeded by its coordinates, so the same spot always grows the same
// detail; cells that fall out of range hand their slice of the instance buffers to new cells.
import * as THREE from 'three';
import { mulberry32, noise2 } from './noise.js';
import { splatAt } from './terrain.js';

const CELL = 14;

function pebbleGeometry() {
  const g = new THREE.DodecahedronGeometry(1, 0);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = 1 + 0.22 * noise2(x * 2.1 + 1.7, z * 2.1 + y * 1.3);
    p.setXYZ(i, x * k * 1.2, Math.max(y * 0.6 * k, -0.2), z * k);
  }
  g.computeVertexNormals();
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) { uv[i * 2] = p.getX(i) * 0.5 + p.getY(i) * 0.25; uv[i * 2 + 1] = p.getZ(i) * 0.5; }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}
function shrubTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
  for (let i = 0; i < 70; i++) {
    const bx = 64 + (Math.random() - 0.5) * 70, h = 40 + Math.random() * 80, lean = (bx - 64) * 0.7 + (Math.random() - 0.5) * 20;
    const g = 110 + Math.random() * 60 | 0;
    x.strokeStyle = `rgb(${g + 40},${g + 20},${70 + Math.random() * 40 | 0})`;   // dry alpine grass / heather
    x.lineWidth = 1.5 + Math.random() * 2; x.beginPath(); x.moveTo(64 + (bx - 64) * 0.3, 128); x.quadraticCurveTo(bx, 128 - h * 0.5, bx + lean * 0.4, 128 - h); x.stroke();
  }
  for (let i = 0; i < 30; i++) { x.fillStyle = `rgba(${150 + Math.random() * 60 | 0},${60 + Math.random() * 40 | 0},${120 + Math.random() * 60 | 0},0.9)`; x.beginPath(); x.arc(64 + (Math.random() - 0.5) * 80, 30 + Math.random() * 60, 1.5 + Math.random() * 2, 0, 7); x.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function shrubGeometry() {
  const parts = [];
  for (let k = 0; k < 3; k++) { const pl = new THREE.PlaneGeometry(1, 0.8); pl.translate(0, 0.4, 0); pl.rotateY(k * Math.PI / 3); parts.push(pl); }
  const g = new THREE.BufferGeometry();
  const P = [], N = [], U = [];
  for (const pl of parts) { const ni = pl.toNonIndexed(); P.push(...ni.attributes.position.array); U.push(...ni.attributes.uv.array); for (let i = 0; i < ni.attributes.position.count; i++) N.push(0, 1, 0); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  return g;
}

export function createScatter(scene, track, tex, quality) {
  const hi = quality === 'high';
  const RADIUS = hi ? 5 : 3;                       // in cells
  const cells = [];
  for (let j = -RADIUS; j <= RADIUS; j++) for (let i = -RADIUS; i <= RADIUS; i++) if (i * i + j * j <= RADIUS * RADIUS + 1) cells.push([i, j]);
  cells.sort((a, b) => a[0] * a[0] + a[1] * a[1] - b[0] * b[0] - b[1] * b[1]);
  const SLOTS = cells.length;
  const types = [
    { name: 'pebble', cap: hi ? 40 : 20, geo: pebbleGeometry(), mat: new THREE.MeshStandardMaterial({ map: tex.rock, normalMap: tex.nRock, normalScale: new THREE.Vector2(1.4, 1.4), roughness: 0.85 }), cast: hi },
    { name: 'shrub', cap: hi ? 16 : 8, geo: shrubGeometry(), mat: new THREE.MeshStandardMaterial({ map: shrubTexture(), alphaTest: 0.45, side: THREE.DoubleSide, roughness: 1 }), cast: false },
    { name: 'clump', cap: hi ? 10 : 6, geo: new THREE.IcosahedronGeometry(1, 1), mat: new THREE.MeshStandardMaterial({ color: 0xeef3fa, normalMap: tex.nSnow, roughness: 0.62 }), cast: hi },
  ];
  for (const t of types) {
    t.mesh = new THREE.InstancedMesh(t.geo, t.mat, SLOTS * t.cap);
    t.mesh.frustumCulled = false; t.mesh.castShadow = t.cast; t.mesh.receiveShadow = true;
    t.mesh.layers.set(1); t.mesh.name = 'scatter_' + t.name;
    t.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < SLOTS * t.cap; i++) { t.mesh.setMatrixAt(i, zero); t.mesh.setColorAt(i, new THREE.Color(1, 1, 1)); }
    scene.add(t.mesh);
  }
  const free = Array.from({ length: SLOTS }, (_, i) => i);
  const live = new Map();          // "cx,cz" -> slot
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), pv = new THREE.Vector3(), sv = new THREE.Vector3(), col = new THREE.Color();
  const H = track.heightAt;

  function fill(cx, cz, slot) {
    const rng = mulberry32(((cx * 73856093) ^ (cz * 19349663)) >>> 0);
    const n = { pebble: 0, shrub: 0, clump: 0 };
    const tries = hi ? 140 : 70;
    for (let k = 0; k < tries; k++) {
      const x = (cx + rng()) * CELL, z = (cz + rng()) * CELL;
      const r1 = rng(), r2 = rng(), r3 = rng(), r4 = rng();
      if (track.inLake(x, z, 0.98)) continue;
      const y = H(x, z);
      const nn = track.normalAt(x, z, 0.7);
      const [snow, rock, trk] = splatAt(track, x, y, z, nn[1]);
      const nq = track.nearest(x, z);
      const onLine = nq.d < 1.6;           // keep the racing line clean
      let type = null;
      const pPeb = (trk * (onLine ? 0.08 : 0.55) + rock * 0.9) * 0.6, pClump = snow * (1 - trk) * 0.22, pShrub = (1 - snow) * (1 - rock) * (1 - trk) * (y < 240 ? 0.5 : 0.1);
      const roll = r1 * 1.4;
      if (roll < pPeb) type = types[0]; else if (roll < pPeb + pShrub) type = types[1]; else if (roll < pPeb + pShrub + pClump) type = types[2];
      if (!type || n[type.name] >= type.cap) continue;
      const idx = slot * type.cap + n[type.name]++;
      if (type === types[0]) {
        const sc = 0.05 + Math.pow(r2, 3) * (rock > 0.5 ? 0.55 : 0.22);
        e.set((r3 - 0.5) * 0.6, r4 * 6.28, (r2 - 0.5) * 0.6); q.setFromEuler(e);
        m4.compose(pv.set(x, y - sc * 0.15, z), q, sv.set(sc, sc * (0.7 + r3 * 0.6), sc));
        col.setScalar(0.75 + r4 * 0.45);
      } else if (type === types[1]) {
        const sc = 0.45 + r2 * 0.7;
        q.setFromAxisAngle(pv.set(0, 1, 0), r3 * 6.28);
        m4.compose(pv.set(x, y - 0.04, z), q, sv.set(sc, sc * (0.7 + r4 * 0.6), sc));
        col.setRGB(0.85 + r4 * 0.3, 0.85 + r3 * 0.2, 0.8);
      } else {
        const sc = 0.25 + r2 * 0.55;
        q.setFromAxisAngle(pv.set(0, 1, 0), r3 * 6.28);
        m4.compose(pv.set(x, y - sc * 0.35, z), q, sv.set(sc * 1.4, sc * 0.45, sc * (1 + r4 * 0.6)));
        col.setScalar(0.95 + r4 * 0.08);
      }
      type.mesh.setMatrixAt(idx, m4); type.mesh.setColorAt(idx, col);
    }
    // clear the rest of the slot
    const zero = m4.makeScale(0, 0, 0);
    for (const t of types) {
      for (let i = n[t.name]; i < t.cap; i++) t.mesh.setMatrixAt(slot * t.cap + i, zero);
      t.mesh.instanceMatrix.addUpdateRange(slot * t.cap * 16, t.cap * 16);
      t.mesh.instanceColor.addUpdateRange(slot * t.cap * 3, t.cap * 3);
      t.mesh.instanceMatrix.needsUpdate = true; t.mesh.instanceColor.needsUpdate = true;
    }
  }

  return {
    types,
    update(camPos, budget = hi ? 6 : 4) {
      const ccx = Math.floor(camPos.x / CELL), ccz = Math.floor(camPos.z / CELL);
      const want = new Set(cells.map(([i, j]) => `${ccx + i},${ccz + j}`));
      for (const [key, slot] of live) if (!want.has(key)) { live.delete(key); free.push(slot); }
      // nearest cells first
      let made = 0;
      for (const [i, j] of cells) {
        if (made >= budget) break;
        const key = `${ccx + i},${ccz + j}`;
        if (live.has(key) || !free.length) continue;
        const slot = free.pop(); live.set(key, slot); fill(ccx + i, ccz + j, slot); made++;
      }
    },
    get liveCells() { return live.size; },
  };
}
