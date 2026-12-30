// Procedural downhill mountain bike.
// Coordinates: +Z forward, +Y up, +X = rider's left. Origin on the ground under the bottom bracket.
// Geometry matches game-assets/lofi-yeti/scripts/anim_ride.py (Blender (x,y,z) -> three (x, z, -y)).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const BIKE = {
  wheelR: 0.36,
  rearAxle: new THREE.Vector3(0, 0.36, -0.50),
  frontAxle: new THREE.Vector3(0, 0.36, 0.78),
  bb: new THREE.Vector3(0, 0.34, -0.02),
  crank: 0.17,
  grip: new THREE.Vector3(0.34, 1.08, 0.40),
};

const V = (x, y, z) => new THREE.Vector3(x, y, z);

function tube(points, r, seg = 24, radial = 10) {
  const curve = new THREE.CatmullRomCurve3(points);
  return new THREE.TubeGeometry(curve, seg, r, radial, false);
}
function cyl(a, b, r1, r2 = r1, radial = 12) {
  const d = new THREE.Vector3().subVectors(b, a);
  const g = new THREE.CylinderGeometry(r2, r1, d.length(), radial, 1);
  g.translate(0, d.length() / 2, 0);
  const q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.clone().normalize());
  g.applyQuaternion(q); g.translate(a.x, a.y, a.z);
  return g;
}
function box(w, h, d, x, y, z) { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); return g; }
function clean(g) {
  // merge needs consistent attributes
  const n = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(n.attributes)) if (!['position', 'normal', 'uv'].includes(k)) n.deleteAttribute(k);
  if (!n.attributes.uv) n.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n.attributes.position.count * 2), 2));
  return n;
}
const merge = (list) => mergeGeometries(list.map(clean));

let knobTex = null;
function tireTexture() {
  if (knobTex) return knobTex;
  const c = document.createElement('canvas'); c.width = 256; c.height = 32;
  const x = c.getContext('2d');
  x.fillStyle = '#808080'; x.fillRect(0, 0, 256, 32);
  for (let i = 0; i < 32; i++) {
    const px = i * 8;
    x.fillStyle = '#ffffff'; x.fillRect(px + 1, 4 + (i % 2) * 3, 5, 9);
    x.fillRect(px + 2, 19 - (i % 2) * 3, 4, 8);
  }
  knobTex = new THREE.CanvasTexture(c);
  knobTex.wrapS = knobTex.wrapT = THREE.RepeatWrapping; knobTex.repeat.set(6, 1);
  return knobTex;
}

function makeWheel(mats) {
  const R = BIKE.wheelR;
  const g = new THREE.Group();
  const tireG = new THREE.TorusGeometry(R - 0.034, 0.034, 10, 64);
  tireG.rotateY(Math.PI / 2);
  const tire = new THREE.Mesh(tireG, mats.tire); tire.castShadow = true;
  const rimG = new THREE.TorusGeometry(R - 0.066, 0.011, 6, 48); rimG.rotateY(Math.PI / 2);
  const parts = [rimG];
  const spokes = 28;
  for (let i = 0; i < spokes; i++) {
    const a = (i / spokes) * Math.PI * 2, side = i % 2 ? 1 : -1;
    const hub = V(side * 0.03, Math.cos(a + side * 0.15) * 0.025, Math.sin(a + side * 0.15) * 0.025);
    const rim = V(0, Math.cos(a) * (R - 0.07), Math.sin(a) * (R - 0.07));
    parts.push(cyl(hub, rim, 0.0018, 0.0018, 3));
  }
  parts.push(cyl(V(-0.055, 0, 0), V(0.055, 0, 0), 0.022, 0.022, 12));
  const metal = new THREE.Mesh(merge(parts), mats.alloy); metal.castShadow = true;
  const rotorG = new THREE.RingGeometry(0.06, 0.1, 28, 1); rotorG.rotateY(Math.PI / 2); rotorG.translate(0.05, 0, 0);
  const rotor = new THREE.Mesh(rotorG, mats.rotor);
  g.add(tire, metal, rotor);
  return g;
}

const PALETTES = [
  { frame: 0x1f6fd6, accent: 0xff7a1a },
  { frame: 0xd8262e, accent: 0xf2f2f2 },
  { frame: 0x2a9d4b, accent: 0xffd23f },
  { frame: 0x111111, accent: 0x29c5f6 },
  { frame: 0xf4f4f4, accent: 0xe63946 },
  { frame: 0x8b4cf0, accent: 0x00e0a0 },
];

export function createBike({ palette = 0, quality = 'high' , crankLen = BIKE.crank } = {}) {
  const pal = PALETTES[palette % PALETTES.length];
  const hi = quality === 'high';
  const Std = hi ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial;
  const mats = {
    frame: new Std(Object.assign({ color: pal.frame, metalness: 0.35, roughness: 0.32 }, hi ? { clearcoat: 1, clearcoatRoughness: 0.08 } : {})),
    accent: new THREE.MeshStandardMaterial({ color: pal.accent, metalness: 0.2, roughness: 0.45 }),
    black: new THREE.MeshStandardMaterial({ color: 0x1a1a1c, metalness: 0.4, roughness: 0.55 }),
    alloy: new THREE.MeshStandardMaterial({ color: 0x9da3aa, metalness: 1, roughness: 0.32 }),
    gold: new THREE.MeshStandardMaterial({ color: 0xd9a441, metalness: 1, roughness: 0.18 }),
    rotor: new THREE.MeshStandardMaterial({ color: 0xc9ccd0, metalness: 1, roughness: 0.25, side: THREE.DoubleSide }),
    tire: new THREE.MeshStandardMaterial({ color: 0x1b1b1b, roughness: 0.92, metalness: 0, bumpMap: tireTexture(), bumpScale: 2.5 }),
    rubber: new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.95 }),
  };
  const bike = new THREE.Group();
  const { rearAxle: RA, frontAxle: FA, bb: BB } = BIKE;

  // steering axis
  const axis = new THREE.Vector3().subVectors(V(0, 0.98, 0.49), FA).normalize();
  const htTop = V(0, 0.98, 0.49), htBot = htTop.clone().addScaledVector(axis, -0.15);

  // ---- frame (front triangle) ----
  const seatTop = V(0, 0.64, -0.19);   // dropper post slammed (downhill)
  const frameParts = [
    tube([BB.clone().add(V(0, 0.03, 0.02)), V(0, 0.52, 0.22), htBot.clone().add(V(0, 0.01, 0))], 0.032, 20, 12), // down tube
    tube([V(0, 0.73, -0.17), V(0, 0.86, 0.18), htTop.clone().addScaledVector(axis, -0.03)], 0.026, 20, 12),     // top tube
    cyl(BB.clone().add(V(0, 0.02, -0.01)), seatTop, 0.025, 0.022, 12),                                        // seat tube
    cyl(htBot.clone().addScaledVector(axis, -0.01), htTop.clone().addScaledVector(axis, 0.01), 0.034, 0.03, 16), // head tube
    cyl(V(0, 0.33, -0.05), V(0, 0.35, 0.05), 0.045, 0.045, 14),                                               // bb shell (as box-ish)
  ];
  // rear triangle (both sides)
  for (const s of [1, -1]) {
    frameParts.push(tube([BB.clone().add(V(s * 0.03, 0, -0.03)), V(s * 0.06, 0.37, -0.26), RA.clone().add(V(s * 0.065, 0, 0))], 0.017, 12, 8));
    frameParts.push(tube([V(s * 0.03, 0.64, -0.16), V(s * 0.055, 0.52, -0.33), RA.clone().add(V(s * 0.065, 0.015, 0.01))], 0.015, 12, 8));
  }
  const frame = new THREE.Mesh(merge(frameParts), mats.frame); frame.castShadow = true; bike.add(frame);

  // ---- rear shock: body + coil spring ----
  const shockA = V(0, 0.78, 0.10), shockB = V(0, 0.60, -0.15);
  const shockBody = merge([cyl(shockA, shockA.clone().lerp(shockB, 0.55), 0.019, 0.019, 12), cyl(shockA.clone().lerp(shockB, 0.45), shockB, 0.012, 0.012, 10)]);
  bike.add(new THREE.Mesh(shockBody, mats.black));
  const coil = [];
  const dir = new THREE.Vector3().subVectors(shockB, shockA), len = dir.length(); dir.normalize();
  const side1 = new THREE.Vector3(1, 0, 0), side2 = new THREE.Vector3().crossVectors(dir, side1).normalize();
  for (let i = 0; i <= 120; i++) {
    const t = i / 120, a = t * Math.PI * 2 * 9;
    coil.push(shockA.clone().addScaledVector(dir, 0.04 + t * (len - 0.08)).addScaledVector(side1, Math.cos(a) * 0.03).addScaledVector(side2, Math.sin(a) * 0.03));
  }
  const spring = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(coil), 240, 0.0055, 5, false), mats.accent);
  spring.castShadow = true; bike.add(spring);

  // ---- fork (dual crown), bars, stem: steer group ----
  const steer = new THREE.Group(); bike.add(steer);
  const forkLow = [], forkUp = [], forkBlack = [];
  const crownLow = htBot.clone().addScaledVector(axis, -0.03), crownTop = htTop.clone().addScaledVector(axis, 0.03);
  for (const s of [1, -1]) {
    const off = V(s * 0.078, 0, 0);
    const axle = FA.clone().add(off);
    const lowTop = axle.clone().addScaledVector(axis, 0.36);
    forkBlack.push(cyl(axle.clone().addScaledVector(axis, -0.02), lowTop, 0.024, 0.026, 12));
    forkUp.push(cyl(lowTop.clone().addScaledVector(axis, -0.02), crownTop.clone().add(off), 0.019, 0.019, 12));
    forkBlack.push(box(0.03, 0.05, 0.05, axle.x, axle.y, axle.z));
  }
  forkBlack.push(box(0.21, 0.035, 0.07, crownLow.x, crownLow.y, crownLow.z));
  forkBlack.push(box(0.21, 0.03, 0.065, crownTop.x, crownTop.y, crownTop.z));
  // stem + riser bar
  const stemTop = V(0, 1.035, 0.455);
  forkBlack.push(box(0.05, 0.04, 0.06, stemTop.x, stemTop.y, stemTop.z));
  const barPts = (s) => [V(0, 1.035, 0.452), V(s * 0.09, 1.045, 0.445), V(s * 0.16, 1.07, 0.425), V(s * 0.27, 1.08, 0.405), V(s * 0.405, 1.085, 0.398)];
  forkBlack.push(tube(barPts(1), 0.0115, 16, 8), tube(barPts(-1), 0.0115, 16, 8));
  steer.add(new THREE.Mesh(merge(forkUp), mats.gold));
  const fb = new THREE.Mesh(merge(forkBlack), mats.black); fb.castShadow = true; steer.add(fb);
  const grips = merge([cyl(V(0.27, 1.08, 0.405), V(0.405, 1.085, 0.398), 0.017, 0.017, 10), cyl(V(-0.27, 1.08, 0.405), V(-0.405, 1.085, 0.398), 0.017, 0.017, 10)]);
  steer.add(new THREE.Mesh(grips, mats.rubber));
  const levers = merge([tube([V(0.2, 1.085, 0.42), V(0.25, 1.08, 0.47), V(0.3, 1.07, 0.48)], 0.005, 6, 5), tube([V(-0.2, 1.085, 0.42), V(-0.25, 1.08, 0.47), V(-0.3, 1.07, 0.48)], 0.005, 6, 5)]);
  steer.add(new THREE.Mesh(levers, mats.alloy));

  // ---- seat (dropped) ----
  const seat = merge([cyl(seatTop, V(0, 0.70, -0.21), 0.015, 0.015, 8), box(0.12, 0.04, 0.24, 0, 0.72, -0.20)]);
  bike.add(new THREE.Mesh(seat, mats.black));
  // rear light under the saddle (emissive, picked up by bloom)
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.03, 0.02), new THREE.MeshStandardMaterial({ color: 0x220000, emissive: 0xff2a1a, emissiveIntensity: 8 }));
  tail.position.set(0, 0.675, -0.335); bike.add(tail);

  // ---- wheels ----
  const rear = makeWheel(mats); rear.position.copy(RA); bike.add(rear);
  const front = makeWheel(mats); front.position.copy(FA); steer.add(front);

  // ---- drivetrain ----
  const chainring = new THREE.Mesh((() => { const g = new THREE.TorusGeometry(0.075, 0.006, 4, 34); g.rotateY(Math.PI / 2); g.translate(BB.x + 0.06, BB.y, BB.z); return g; })(), mats.alloy);
  bike.add(chainring);
  const cassette = new THREE.Mesh((() => { const g = new THREE.CylinderGeometry(0.055, 0.03, 0.035, 18); g.rotateZ(Math.PI / 2); g.translate(RA.x + 0.045, RA.y, RA.z); return g; })(), mats.alloy);
  bike.add(cassette);
  const chainG = merge([
    cyl(V(0.06, BB.y + 0.075, BB.z), V(0.06, RA.y + 0.055, RA.z), 0.004, 0.004, 4),
    cyl(V(0.06, BB.y - 0.075, BB.z), V(0.06, RA.y - 0.04, RA.z + 0.02), 0.004, 0.004, 4),
  ]);
  bike.add(new THREE.Mesh(chainG, mats.black));
  const crank = new THREE.Group(); crank.position.copy(BB); bike.add(crank);
  const crankParts = [];
  for (const s of [1, -1]) {
    const dirz = s; // left arm points +Z at angle 0, right arm points -Z
    crankParts.push(box(0.018, 0.024, crankLen + 0.02, s * 0.085, 0, dirz * crankLen / 2));
  }
  crankParts.push(cyl(V(-0.09, 0, 0), V(0.09, 0, 0), 0.012, 0.012, 8));
  const crankMesh = new THREE.Mesh(merge(crankParts), mats.black); crankMesh.castShadow = true; crank.add(crankMesh);
  const pedals = [];
  for (const s of [1, -1]) {
    const p = new THREE.Group(); p.position.set(s * 0.155, 0, s * crankLen);
    const pm = new THREE.Mesh(merge([box(0.095, 0.018, 0.1, 0, 0, 0)]), mats.black); pm.castShadow = true;
    p.add(pm); crank.add(p); pedals.push(p);
  }

  bike.traverse((o) => { if (o.isMesh) o.receiveShadow = false; });

  let spin = 0;
  return {
    group: bike, steer, front, rear, crank,
    /** speed in m/s, crankPhase 0..1 (left crank forward at 0), lean in radians (visual) */
    update(dt, speed, crankPhase) {
      spin += (speed * dt) / BIKE.wheelR;
      front.rotation.x = spin; rear.rotation.x = spin;
      const a = crankPhase * Math.PI * 2;
      crank.rotation.x = a;
      for (const p of pedals) p.rotation.x = -a;  // keep pedals level
    },
  };
}
