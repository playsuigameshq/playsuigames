// Procedural skis and poles that follow each skier's feet and hands.
// They live in the rider's tilt group (+Z forward, +Y up, X = rider's left) and are placed every frame from
// the animated foot / hand bones, so they work for Lofi and for every NPC rig without per-model setup.
import * as THREE from 'three';

const PALETTES = [
  { base: 0x1f6fd6, stripe: 0xff7a1a },   // Lofi: blue / orange
  { base: 0xd8342c, stripe: 0xffffff },
  { base: 0x1e1e24, stripe: 0x3ce0b0 },
  { base: 0xf2c230, stripe: 0x1a1a1a },
  { base: 0x7d3ad8, stripe: 0xffd36b },
  { base: 0x2aa35a, stripe: 0xf3f3f3 },
];

let topTex = null;
function skiTopTexture() {           // graphic top sheet: stripes + logo band, tinted per rider in the material
  if (topTex) return topTex;
  const c = document.createElement('canvas'); c.width = 32; c.height = 256; const x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, 32, 256);
  x.fillStyle = '#000'; x.fillRect(0, 96, 32, 64);              // binding zone (dark)
  x.fillStyle = '#7f7f7f'; x.fillRect(12, 0, 8, 256);            // centre stripe (accent)
  topTex = new THREE.CanvasTexture(c); topTex.colorSpace = THREE.SRGBColorSpace;
  return topTex;
}

function skiGeometry(len, w) {
  // a long thin board with a rounded, upturned tip and a slightly raised tail
  const seg = 28, g = new THREE.BoxGeometry(w, 0.018, len, 1, 1, seg);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const z = p.getZ(i), t = z / (len / 2);                 // -1 tail .. +1 tip
    let y = p.getY(i), x = p.getX(i);
    if (t > 0.72) { const k = (t - 0.72) / 0.28; y += 0.11 * k * k; x *= 1 - 0.35 * k * k; }
    if (t < -0.88) { const k = (-t - 0.88) / 0.12; y += 0.03 * k * k; x *= 1 - 0.2 * k; }
    x *= 1 - 0.12 * (1 - Math.abs(t));                       // sidecut: narrower waist
    p.setXYZ(i, x, y, z);
  }
  g.computeVertexNormals();
  return g;
}

export function createSkis({ palette = 0, scale = 1, quality = 'high' } = {}) {
  const pal = PALETTES[palette % PALETTES.length];
  const hi = quality === 'high';
  const group = new THREE.Group();
  const skiMat = new THREE.MeshStandardMaterial({ color: pal.base, map: skiTopTexture(), roughness: 0.32, metalness: 0.15 });
  const bindMat = new THREE.MeshStandardMaterial({ color: 0x23262d, roughness: 0.5, metalness: 0.5 });
  const accentMat = new THREE.MeshStandardMaterial({ color: pal.stripe, roughness: 0.4, metalness: 0.2 });
  const poleMat = new THREE.MeshStandardMaterial({ color: 0xc9ced6, roughness: 0.28, metalness: 0.85 });
  const len = 1.62 * scale, w = 0.085 * scale;
  const sg = skiGeometry(len, w);
  const skis = [], poles = [];
  for (let i = 0; i < 2; i++) {
    const s = new THREE.Group();
    const board = new THREE.Mesh(sg, skiMat); board.castShadow = true; s.add(board);
    const bind = new THREE.Mesh(new THREE.BoxGeometry(w * 0.9, 0.05, 0.3 * scale), bindMat); bind.position.set(0, 0.035, -0.02); s.add(bind);
    const heel = new THREE.Mesh(new THREE.BoxGeometry(w * 0.85, 0.07, 0.07 * scale), accentMat); heel.position.set(0, 0.045, -0.2 * scale); s.add(heel);
    group.add(s); skis.push(s);
    // pole: shaft along -Y from the grip, a grip, and a basket near the tip
    const pl = new THREE.Group();
    const L = 1.18 * scale;
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.007, L, hi ? 8 : 6), poleMat); shaft.position.y = -L / 2; shaft.castShadow = true;
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.016, 0.16, 8), bindMat); grip.position.y = -0.04;
    const basket = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.01, 12), accentMat); basket.position.y = -L + 0.08;
    pl.add(shaft, grip, basket); pl.userData.len = L;
    group.add(pl); poles.push(pl);
  }
  return { group, skis, poles, len };
}

// find the foot and hand bones of a rig (Lofi: DEF-foot.L / DEF-hand.L, Quaternius: Foot.L / Fist.L)
export function findLimbs(root) {
  const b = {};
  root.traverse((o) => {
    if (!o.isBone) return;
    const n = o.name;
    if (/^(DEF-foot|Foot)\.?L$/.test(n)) b.footL = o;
    if (/^(DEF-foot|Foot)\.?R$/.test(n)) b.footR = o;
    if (/^(DEF-hand|Fist)\.?L$/.test(n)) b.handL = o;
    if (/^(DEF-hand|Fist)\.?R$/.test(n)) b.handR = o;
  });
  return b;
}

const _v = new THREE.Vector3(), _a = new THREE.Vector3(), _d = new THREE.Vector3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4();
const DOWN = new THREE.Vector3(0, -1, 0);

// Call after the mixer has posed the rig. `tilt` is the rider's tilt group, `rest` holds per-rig offsets
// measured once in the riding stance (ankle height, grip offset along the hand bone).
export function placeSkis(kit, tilt, limbs, rest, pushPhase = -1) {
  tilt.updateMatrixWorld(true);
  _m.copy(tilt.matrixWorld).invert();
  const feet = [limbs.footL, limbs.footR], hands = [limbs.handL, limbs.handR];
  for (let i = 0; i < 2; i++) {
    const f = feet[i];
    if (f) {
      f.getWorldPosition(_v).applyMatrix4(_m);
      kit.skis[i].position.set(_v.x, Math.max(0.012, _v.y - rest.ankle), _v.z + rest.fwd);
    }
    const h = hands[i];
    if (h) {
      h.getWorldPosition(_v);
      // grip centre: a little way along the hand bone (towards the knuckles)
      _a.set(0, rest.grip, 0).applyQuaternion(h.getWorldQuaternion(_q));
      _v.add(_a).applyMatrix4(_m);
      const p = kit.poles[i];
      p.position.copy(_v);
      // tip target: behind and outside the hand, on the snow; planted further back while pushing
      const side = i === 0 ? 1 : -1;
      const back = pushPhase >= 0 ? -0.15 - 0.45 * Math.min(1, pushPhase / 0.55) : -0.55;
      _d.set(_v.x + side * 0.12, 0.0, _v.z + back).sub(_v).normalize();
      p.quaternion.setFromUnitVectors(DOWN, _d);
    }
  }
}
