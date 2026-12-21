// Builds every set of the film once. main.js only moves/toggles what this returns.
import * as THREE from 'three';
import * as L from './lib.js';

const ALLEY_W = 3.0;     // half width of the alley path (house fronts at x = ±3)

function std(opts) { return new THREE.MeshStandardMaterial({ roughness: .95, metalness: 0, ...opts }); }
function box(w, h, d, mat) { return new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); }
function cyl(rt, rb, h, mat, seg = 10) { return new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat); }

// ------------------------------------------------------------------ pocong
export function makePocong(seed = 1) {
  const g = new THREE.Group();
  const r = L.rng(seed);
  const prof = [[0.0, 0], [.2, .03], [.25, .18], [.21, .42], [.24, .7], [.29, 1.0], [.31, 1.22], [.28, 1.42],
    [.21, 1.55], [.165, 1.62], [.19, 1.68], [.215, 1.8], [.205, 1.93], [.15, 2.02], [.06, 2.07], [0, 2.08]]
    .map(([x, y]) => new THREE.Vector2(x, y));
  const geo = new THREE.LatheGeometry(prof, 40);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) { // cloth wrinkles
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const a = Math.atan2(z, x);
    const k = 1 + .045 * Math.sin(a * 9 + y * 6) * Math.sin(y * 13 + a * 3) + .02 * (r() - .5);
    pos.setX(i, x * k); pos.setZ(i, z * k);
  }
  geo.computeVertexNormals();
  const cloth = std({ color: 0xe2e0da, map: L.clothTex(seed + 5), emissive: 0x34383e, emissiveMap: null });
  const body = new THREE.Mesh(geo, cloth);
  g.add(body);
  const ropeMat = std({ color: 0xa79b80 });
  for (const [y, rad] of [[1.62, .17], [.16, .22], [1.0, .3]]) {
    const t = new THREE.Mesh(new THREE.TorusGeometry(rad, .022, 6, 24), ropeMat);
    t.rotation.x = Math.PI / 2; t.position.y = y; g.add(t);
  }
  // head knot: the tie that was never undone ("ears" sticking up)
  const knot = new THREE.Group();
  const ball = new THREE.Mesh(new THREE.SphereGeometry(.055, 10, 8), cloth); knot.add(ball);
  for (const s of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(.04, .11, 8), cloth);
    ear.position.set(s * .05, .035, 0); ear.rotation.z = -s * 1.25; ear.scale.z = .5; knot.add(ear);
  }
  const knotRope = new THREE.Mesh(new THREE.TorusGeometry(.065, .02, 6, 16), ropeMat);
  knotRope.rotation.x = Math.PI / 2; knotRope.position.y = -.02; knot.add(knotRope);
  knot.position.y = 2.08; g.add(knot);
  // face opening: dark, sunken, with two dim eyes
  const face = new THREE.Mesh(new THREE.CircleGeometry(.12, 24), new THREE.MeshBasicMaterial({ color: 0x0b0806 }));
  face.scale.set(1, 1.3, 1); face.position.set(0, 1.79, .224); face.rotation.x = -.08; g.add(face);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(.125, .016, 8, 24), cloth);
  rim.scale.set(1, 1.3, .6); rim.position.copy(face.position); rim.position.z -= .005; g.add(rim);
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x000000 });
  const eyes = [];
  for (const s of [-1, 1]) {
    const e = new THREE.Mesh(new THREE.SphereGeometry(.014, 8, 6), eyeMat);
    e.position.set(s * .045, 1.82, .23); g.add(e); eyes.push(e);
  }
  const glowTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
    const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,90,60,1)'); gr.addColorStop(.3, 'rgba(200,30,20,.5)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = gr; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c);
  })();
  const glowMat = new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0 });
  const glows = eyes.map((e) => { const s = new THREE.Sprite(glowMat); s.scale.set(.09, .09, 1); s.position.copy(e.position); s.position.z += .01; g.add(s); return s; });
  g.userData = {
    body, knot, eyeMat, glowMat,
    /** 0 = dead eyes, 1 = faint red, 2 = burning */
    setEyes(v) {
      eyeMat.color.setRGB(Math.min(1, v * .9), v * .18, v * .12);
      glowMat.opacity = Math.min(1, v * .6);
      glows.forEach((s) => s.scale.setScalar(.04 + v * .03));
    },
  };
  g.userData.setEyes(0);
  g.traverse((o) => { if (o.isMesh) o.castShadow = false; });
  return g;
}

// ------------------------------------------------------------------ billboards (2D cut-outs)
export function makeBillboards(textures, cast) {
  const out = {};
  for (const [name, t] of Object.entries(textures)) {
    const m = cast[name];
    const h = name.startsWith('daster') || name === 'warga_hijau' ? 1.58 : 1.68;
    const scale = h / m.h; // trimmed image height = full figure
    const geo = new THREE.PlaneGeometry(m.w * scale, h);
    geo.translate(0, h / 2, 0);
    out[name] = { geo, mat: new THREE.MeshLambertMaterial({ map: t, alphaTest: .45, side: THREE.DoubleSide, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: .28 }) };
  }
  return out;
}

export class Actor {
  constructor(bb, scene, names) {
    this.bb = bb; this.names = names;
    this.mesh = new THREE.Mesh(bb[names[0]].geo, bb[names[0]].mat);
    this.mesh.visible = false;
    scene.add(this.mesh);
  }
  show(pos, look, camera, face = this.names[0], bob = 0) {
    const m = this.mesh; const b = this.bb[face];
    m.geometry = b.geo; m.material = b.mat; m.visible = true;
    m.position.set(pos[0], pos[1] + bob, pos[2]);
    const c = look || camera.position;
    m.rotation.set(0, Math.atan2(c.x - m.position.x, c.z - m.position.z), 0);
  }
  hide() { this.mesh.visible = false; }
}

// ------------------------------------------------------------------ props
function streetLamp(scene, x, z, side, lights) {
  const mat = std({ color: 0x2a2a2a, roughness: .7, metalness: .3 });
  const pole = cyl(.06, .08, 4.6, mat); pole.position.set(x, 2.3, z); scene.add(pole);
  const arm = box(1.1, .06, .06, mat); arm.position.set(x - side * .5, 4.5, z); scene.add(arm);
  const shade = new THREE.Mesh(new THREE.ConeGeometry(.22, .18, 12, 1, true), mat); shade.position.set(x - side * 1.0, 4.42, z); scene.add(shade);
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffd28a });
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(.09, 10, 8), bulbMat); bulb.position.set(x - side * 1.0, 4.32, z); scene.add(bulb);
  const light = new THREE.PointLight(0xffb866, 34, 20, 1.7); light.position.set(x - side * 1.0, 4.2, z); scene.add(light);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTex(), color: 0xffc777, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: .55 }));
  halo.scale.set(2.4, 2.4, 1); halo.position.copy(bulb.position); scene.add(halo);
  const lamp = { light, bulbMat, halo, base: 34, set(v) { light.intensity = this.base * v; bulbMat.color.setRGB(1 * Math.max(.08, v), .82 * Math.max(.06, v), .54 * Math.max(.05, v)); halo.material.opacity = .55 * v; } };
  lights.push(lamp);
  return lamp;
}
let _halo;
function haloTex() {
  if (_halo) return _halo;
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, 'rgba(255,230,180,.9)'); g.addColorStop(.25, 'rgba(255,190,110,.25)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128); _halo = new THREE.CanvasTexture(c); return _halo;
}

function kamboja(scene, x, z, s, r, leafMat, barkMat, flowerMat) {
  const g = new THREE.Group();
  const trunk = cyl(.12 * s, .18 * s, 1.6 * s, barkMat, 7); trunk.position.y = .8 * s; g.add(trunk);
  const n = 4 + Math.floor(r() * 3);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + r();
    const br = cyl(.05 * s, .09 * s, 1.5 * s, barkMat, 6);
    br.position.set(Math.cos(a) * .45 * s, 2.05 * s, Math.sin(a) * .45 * s);
    br.rotation.set(Math.sin(a) * .7, 0, -Math.cos(a) * .7); g.add(br);
    const tip = [Math.cos(a) * .95 * s, 2.7 * s, Math.sin(a) * .95 * s];
    for (let k = 0; k < 6; k++) {
      const leaf = new THREE.Mesh(new THREE.SphereGeometry(.28 * s, 6, 4), leafMat);
      leaf.scale.set(1, .35, .55); leaf.position.set(tip[0] + (r() - .5) * .5 * s, tip[1] + (r() - .3) * .3 * s, tip[2] + (r() - .5) * .5 * s);
      leaf.rotation.set(r() * 3, r() * 3, r() * 3); g.add(leaf);
    }
    for (let k = 0; k < 3; k++) {
      const fl = new THREE.Mesh(new THREE.SphereGeometry(.06 * s, 6, 4), flowerMat);
      fl.position.set(tip[0] + (r() - .5) * .3 * s, tip[1] + .12 * s, tip[2] + (r() - .5) * .3 * s); g.add(fl);
    }
  }
  g.position.set(x, 0, z); g.rotation.y = r() * 6; scene.add(g);
  return g;
}

function bananaTree(scene, x, z, s, r, mat, trunkMat) {
  const g = new THREE.Group();
  const t = cyl(.1 * s, .14 * s, 2.2 * s, trunkMat, 7); t.position.y = 1.1 * s; g.add(t);
  for (let i = 0; i < 6; i++) {
    const leaf = new THREE.Mesh(new THREE.PlaneGeometry(.45 * s, 1.8 * s, 1, 3), mat);
    leaf.geometry.translate(0, .9 * s, 0);
    leaf.position.y = 2.1 * s; leaf.rotation.set(-.9 - r() * .5, i * 1.05 + r() * .3, 0, 'YXZ'); g.add(leaf);
  }
  g.position.set(x, 0, z); scene.add(g);
}

function house(scene, x, z, side, r, mats, opts = {}) {
  // side = -1: left row (front faces +x), +1: right row (front faces -x)
  const W = 5.2 + r() * .8, D = 5, H = 2.9 + r() * .4;
  const g = new THREE.Group();
  const wall = box(D, H, W, mats.plaster[Math.floor(r() * mats.plaster.length)]);
  wall.position.y = H / 2; g.add(wall);
  // pitched roof as a triangular prism (ridge along z)
  const shape = new THREE.Shape(); shape.moveTo(-D / 2 - .5, 0); shape.lineTo(D / 2 + .5, 0); shape.lineTo(0, 1.5); shape.lineTo(-D / 2 - .5, 0);
  const roof = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: W + .6, bevelEnabled: false }), mats.roof);
  roof.position.set(0, H, -(W + .6) / 2); g.add(roof);
  const front = -side * D / 2; // local x of the front face
  // door (pivot at hinge)
  const doorPivot = new THREE.Group();
  const door = box(.07, 2.0, .9, mats.wood[Math.floor(r() * mats.wood.length)]); door.position.set(0, 1.0, .45);
  doorPivot.add(door); doorPivot.position.set(front - side * .04, 0, -.45 + (opts.doorZ || 0)); g.add(doorPivot);
  const frame = box(.12, 2.15, 1.1, mats.frame); frame.position.set(front + side * .02, 1.07, opts.doorZ || 0); g.add(frame);
  const dark = box(.05, 2.0, .9, mats.black); dark.position.set(front + side * .06, 1.0, opts.doorZ || 0); g.add(dark);
  // windows
  const winMats = [];
  for (const wz of [-1.6, 1.6]) {
    const m = new THREE.MeshBasicMaterial({ color: 0x000000 });
    const w = box(.05, .9, 1.0, m); w.position.set(front - side * .03, 1.5, wz); g.add(w);
    const bar = box(.06, .9, .06, mats.frame); bar.position.set(front - side * .04, 1.5, wz); g.add(bar);
    winMats.push(m);
  }
  // porch lamp
  const porchMat = new THREE.MeshBasicMaterial({ color: 0x000000 });
  const porch = new THREE.Mesh(new THREE.SphereGeometry(.07, 8, 6), porchMat); porch.position.set(front - side * .15, 2.35, (opts.doorZ || 0) + .75); g.add(porch);
  // low front fence
  if (opts.fence !== false) {
    for (const fz of [-W / 2 + .3, W / 2 - 1.0]) { const f = box(.15, .7, 1.2, mats.plaster[0]); f.position.set(front - side * 1.0, .35, fz); g.add(f); }
  }
  g.position.set(x, 0, z); scene.add(g);
  const lit = opts.lit ?? (r() < .55);
  const h = {
    group: g, doorPivot, winMats, porchMat, side, front: x + front, z,
    setLights(v) {
      winMats.forEach((m, i) => m.color.setRGB(.55 * v * (i ? 1 : .8), .38 * v * (i ? 1 : .8), .16 * v));
      porchMat.color.setRGB(1 * v, .8 * v, .5 * v);
    },
    // door angle in radians: 0 = closed, positive = open into the house
    setDoor(a) { doorPivot.rotation.y = side * a; },
  };
  h.setLights(lit ? 1 : 0);
  h.lit = lit;
  return h;
}

function wires(scene, pts, mat) {
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    for (const dy of [0, -.25, -.5]) {
      const mid = new THREE.Vector3((a.x + b.x) / 2, Math.min(a.y, b.y) + dy - .7, (a.z + b.z) / 2);
      const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(a.x, a.y + dy, a.z), mid, new THREE.Vector3(b.x, b.y + dy, b.z));
      scene.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 16, .012, 4), mat));
    }
  }
}

// ------------------------------------------------------------------ build the whole world
export function buildWorld(scene, textures, cast) {
  const r = L.rng(42);
  const mats = {
    plaster: [0, 1, 2, 3].map((i) => std({ map: L.plasterTex(10 + i, ['#cfc7b6', '#bfc4b3', '#d1bfa6', '#b8b9b2'][i]) })),
    roof: std({ map: L.roofTex(3) }),
    wood: [0, 1, 2].map((i) => std({ map: L.woodTex(20 + i, ['#5a3b22', '#3e4b3a', '#6a4a2a'][i]) })),
    frame: std({ color: 0x3a2c20 }),
    black: new THREE.MeshBasicMaterial({ color: 0x050505 }),
    pole: std({ color: 0x55504a }),
    wire: new THREE.MeshBasicMaterial({ color: 0x111111 }),
  };
  const lamps = [];
  const houses = [];

  // ---------- ALLEY (around x=0, z 12 .. -75)
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(40, 110), std({ map: L.groundTex(5) }));
  ground.material.map.repeat.set(6, 16); ground.rotation.x = -Math.PI / 2; ground.position.set(0, 0, -30); scene.add(ground);
  const path = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 110), std({ map: L.groundTex(6, '#4a463e'), color: 0x9a948a }));
  path.material.map.repeat.set(1, 26); path.rotation.x = -Math.PI / 2; path.position.set(0, .01, -30); scene.add(path);
  // gutters
  for (const s of [-1, 1]) { const gt = box(.25, .08, 110, mats.black); gt.position.set(s * 2.3, .02, -30); scene.add(gt); }
  for (const side of [-1, 1]) {
    for (let z = 8; z > -76; z -= 6.8 + r() * 1.2) {
      const h = house(scene, side * (ALLEY_W + 2.5 + .4 + r() * .3), z, side, r, mats);
      houses.push(h);
    }
  }
  const lampSpots = [[2.6, -2, 1], [-2.6, -16, -1], [2.6, -30, 1], [-2.6, -44, -1], [2.6, -58, 1]];
  const alleyLamps = lampSpots.map(([x, z, s]) => streetLamp(scene, x, z, s, lamps));
  // power poles + sagging wires on the left side
  const polePts = [];
  for (let z = 6; z > -76; z -= 14) {
    const p = cyl(.09, .11, 7, mats.pole, 8); p.position.set(-2.4, 3.5, z); scene.add(p);
    const cross = box(.1, .08, 1.4, mats.pole); cross.position.set(-2.4, 6.6, z); cross.rotation.y = Math.PI / 2; scene.add(cross);
    polePts.push(new THREE.Vector3(-2.4, 6.6, z));
  }
  wires(scene, polePts, mats.wire);
  const leaf = std({ color: 0x1f3320 }), bark = std({ color: 0x4a3c30 }), fl = std({ color: 0xe8e2cc, emissive: 0x222018 });
  const banana = std({ color: 0x2d4a25, side: THREE.DoubleSide });
  for (let i = 0; i < 10; i++) {
    const s = i % 2 ? 1 : -1;
    bananaTree(scene, s * (6.8 + r() * 3), 4 - i * 8 - r() * 3, .9 + r() * .4, r, banana, bark);
  }
  // end of alley: a wall so the fog has something to swallow
  const endWall = box(14, 3, .4, mats.plaster[1]); endWall.position.set(0, 1.5, -78); scene.add(endWall);

  // ---------- ANGKRINGAN in front of a left-row house near z=-22
  const ang = new THREE.Group();
  const cartWood = std({ map: L.woodTex(31, '#6b4a2e') });
  const cart = box(1.0, .9, 1.9, cartWood); cart.position.y = .75; ang.add(cart);
  for (const s of [-1, 1]) { const w = new THREE.Mesh(new THREE.TorusGeometry(.32, .05, 6, 18), mats.frame); w.position.set(.55, .35, s * .55); w.rotation.y = Math.PI / 2; ang.add(w); }
  const tarp = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 2.6), std({ map: L.tarpTex(7), side: THREE.DoubleSide }));
  tarp.rotation.set(-Math.PI / 2 + .15, 0, Math.PI / 2); tarp.position.set(0, 2.1, 0); ang.add(tarp);
  for (const [px, pz] of [[-.8, -1.1], [.8, -1.1], [-.8, 1.1], [.8, 1.1]]) { const p = cyl(.03, .03, 2.1, mats.frame, 6); p.position.set(px, 1.05, pz); ang.add(p); }
  const bench = box(.35, .45, 1.8, cartWood); bench.position.set(1.1, .23, 0); ang.add(bench);
  const kettle = cyl(.09, .12, .2, std({ color: 0x777777, metalness: .5, roughness: .4 })); kettle.position.set(0, 1.32, .5); ang.add(kettle);
  for (let i = 0; i < 6; i++) { const gl = cyl(.035, .03, .09, std({ color: 0xcfe0e0, transparent: true, opacity: .7 })); gl.position.set(-.1 + (i % 3) * .1, 1.25, -.4 - Math.floor(i / 3) * .12); ang.add(gl); }
  const teplokMat = new THREE.MeshBasicMaterial({ color: 0xffb35c });
  const teplok = new THREE.Mesh(new THREE.SphereGeometry(.06, 8, 6), teplokMat); teplok.position.set(0, 1.7, .0); ang.add(teplok);
  const angLight = new THREE.PointLight(0xff9a40, 10, 9, 1.6); angLight.position.set(0, 1.75, 0); ang.add(angLight);
  // kentongan (bamboo slit drum) hanging from the tarp pole: this cart doubles as the pos ronda
  const bamboo = std({ color: 0x9c8a55, roughness: .8 });
  const kent = cyl(.075, .075, .55, bamboo, 10); kent.position.set(-.8, 1.45, 1.1); ang.add(kent);
  const slit = box(.02, .32, .05, mats.black); slit.position.set(-.8 + .07, 1.45, 1.1); ang.add(slit);
  const cord = cyl(.006, .006, .25, mats.frame, 4); cord.position.set(-.8, 1.84, 1.1); ang.add(cord);
  ang.position.set(-1.6, 0, -22); scene.add(ang);

  // ---------- CEMETERY around (60, 0, 0)
  const cem = new THREE.Group(); scene.add(cem);
  const cgr = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), std({ map: L.grassTex(8) }));
  cgr.material.map.repeat.set(8, 8); cgr.rotation.x = -Math.PI / 2; cgr.position.set(60, 0, 0); cem.add(cgr);
  const stone = std({ map: L.stoneTex(9) }), stone2 = std({ map: L.stoneTex(10), color: 0xb0aaa0 });
  const earth = std({ map: L.earthTex(11) });
  for (let gx = -4; gx <= 4; gx++) for (let gz = -3; gz <= 4; gz++) {
    if (Math.abs(gx) <= 1 && Math.abs(gz) <= 1) continue; // clearing around the fresh grave
    if (gx >= -3 && gx <= -1 && gz >= 1) continue;          // keep the camera path clear
    if (r() < .18) continue;
    const x = 60 + gx * 2.6 + (r() - .5) * .6, z = gz * 3.2 + (r() - .5) * .8;
    const kind = r();
    if (kind < .55) {
      const k = box(.9, .35 + r() * .2, 1.9, r() < .5 ? stone : stone2); k.position.set(x, .2, z); k.rotation.y = (r() - .5) * .15; cem.add(k);
      const hs = box(.6, .7 + r() * .4, .1, stone); hs.position.set(x, .7, z - .9); hs.rotation.set((r() - .5) * .2, 0, (r() - .5) * .25); cem.add(hs);
    } else {
      const m = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), earth);
      m.scale.set(.5, .3, 1); m.position.set(x, 0, z); cem.add(m);
      const ns = box(.25, .5, .1, r() < .5 ? stone : mats.wood[0]); ns.position.set(x, .35, z - .9); ns.rotation.z = (r() - .5) * .4; cem.add(ns);
    }
  }
  const fresh = new THREE.Group(); cem.add(fresh);
  const mound = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), std({ map: L.earthTex(12), color: 0x8a6a50 }));
  mound.scale.set(.6, .4, 1.15); fresh.add(mound);
  const marker = box(.18, .7, .05, mats.wood[2]); marker.position.set(0, .45, -1.1); fresh.add(marker);
  const petals = new THREE.InstancedMesh(new THREE.SphereGeometry(.035, 5, 4), std({ color: 0xd94a6a }), 60);
  { const m4 = new THREE.Matrix4(); for (let i = 0; i < 60; i++) { const a = r() * 6.28, d = Math.sqrt(r()); m4.makeTranslation(Math.cos(a) * .5 * d, .38 * Math.sqrt(1 - d * d) + .02, Math.sin(a) * 1.0 * d); petals.setMatrixAt(i, m4); } }
  fresh.add(petals);
  const hole = new THREE.Group(); hole.visible = false; cem.add(hole);
  const holeIn = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.2, 2.1), new THREE.MeshStandardMaterial({ map: L.earthTex(13), side: THREE.BackSide, roughness: 1 }));
  holeIn.position.y = -.58; hole.add(holeIn);
  const pitTop = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 2.1), new THREE.MeshBasicMaterial({ color: 0x0d0906 }));
  pitTop.rotation.x = -Math.PI / 2; pitTop.position.y = .015; hole.add(pitTop);
  for (const [x, z, w, d] of [[-.62, 0, .18, 2.3], [.62, 0, .18, 2.3], [0, -1.12, 1.4, .18], [0, 1.12, 1.4, .18]]) { const rim = box(w, .08, d, earth); rim.position.set(x, .04, z); hole.add(rim); }
  const dirtPile = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), earth);
  dirtPile.scale.set(.7, .5, 1.1); dirtPile.position.set(1.6, 0, .3); hole.add(dirtPile);
  fresh.position.set(60, 0, 0); hole.position.set(60, .01, 0);
  const cLeaf = std({ color: 0x223a22 });
  for (const [x, z, s] of [[55.5, -2.5, 1.3], [65.8, 1.5, 1.5], [57, 6.5, 1.1], [64, -7, 1.4], [52, 3, 1.2], [68.5, -3, 1.2]]) kamboja(cem, x, z, s, r, cLeaf, bark, fl);
  for (let i = -11; i <= 11; i++) { // perimeter wall
    for (const z of [-13, 15]) { const w = box(2.6, 1.1, .3, mats.plaster[3]); w.position.set(60 + i * 2.6, .55, z); cem.add(w); }
  }
  const cemLamp = streetLamp(scene, 64.5, 4.5, 1, lamps);

  // ---------- GRAVE PIT close-up set at (120, 0, 0): pocong lying in the grave
  const pit = new THREE.Group(); scene.add(pit);
  const pitBox = new THREE.Mesh(new THREE.BoxGeometry(1.2, 2.4, 2.6), new THREE.MeshStandardMaterial({ map: L.earthTex(14), side: THREE.BackSide, roughness: 1 }));
  pitBox.material.map.repeat.set(2, 2); pitBox.position.set(120, 1.2, 0); pit.add(pitBox);
  const corpse = makePocong(7); corpse.rotation.set(-Math.PI / 2, 0, 0); corpse.position.set(120, .32, 1.02); pit.add(corpse);
  const pitLight = new THREE.SpotLight(0x8fa8d8, 14, 6, .5, .6, 1.5); pitLight.position.set(120.3, 2.6, -.4); pitLight.target.position.set(120, .3, -.9); pit.add(pitLight, pitLight.target);
  const boards = std({ map: L.woodTex(33, '#3a2a1c') });
  for (let i = 0; i < 3; i++) { const b = box(1.1, .04, .5, boards); b.position.set(120, .62, .3 + i * .55); b.rotation.z = (r() - .5) * .1; pit.add(b); }

  // ---------- INTERIOR of Pak Kumis' house at (-60, 0, 0): door on wall z=-2.2
  const room = new THREE.Group(); scene.add(room);
  const wallMat = std({ map: L.plasterTex(45, '#b9ae95') });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 4.4), std({ map: L.groundTex(41, '#4b4136') })); floor.rotation.x = -Math.PI / 2; floor.position.set(-60, .005, 0); room.add(floor);
  const ceil = box(4.4, .1, 4.4, wallMat); ceil.position.set(-60, 2.85, 0); room.add(ceil);
  for (const [x, z, w, d] of [[-62.25, 0, .1, 4.4], [-57.75, 0, .1, 4.4], [-60, 2.25, 4.4, .1]]) { const wl = box(w, 2.8, d, wallMat); wl.position.set(x, 1.4, z); room.add(wl); }
  // back wall with a real door opening (x -60.45 .. -59.55, height 2.0)
  const backL = box(1.75, 2.8, .1, wallMat); backL.position.set(-61.325, 1.4, -2.25); room.add(backL);
  const backR = box(1.75, 2.8, .1, wallMat); backR.position.set(-58.675, 1.4, -2.25); room.add(backR);
  const lintel = box(.9, .8, .1, wallMat); lintel.position.set(-60, 2.4, -2.25); room.add(lintel);
  for (const x of [-60.5, -59.5]) { const jamb = box(.08, 2.05, .14, mats.frame); jamb.position.set(x, 1.02, -2.25); room.add(jamb); }
  const outFloor = new THREE.Mesh(new THREE.PlaneGeometry(8, 8), std({ map: L.groundTex(42) })); outFloor.rotation.x = -Math.PI / 2; outFloor.position.set(-60, 0, -6.3); room.add(outFloor);
  const roomDoorPivot = new THREE.Group();
  const roomDoor = box(.9, 2.0, .06, mats.wood[0]); roomDoor.position.set(.45, 1.0, 0); roomDoorPivot.add(roomDoor);
  roomDoorPivot.position.set(-60.45, 0, -2.2); room.add(roomDoorPivot);
  const table = box(1.1, .75, .7, std({ map: L.woodTex(43) })); table.position.set(-61.5, .375, .9); room.add(table);
  const lampObj = cyl(.06, .08, .22, std({ color: 0x6b5a3a, metalness: .4, roughness: .5 })); lampObj.position.set(-61.5, .86, .9); room.add(lampObj);
  const roomLampMat = new THREE.MeshBasicMaterial({ color: 0xffc070 });
  const flame = new THREE.Mesh(new THREE.SphereGeometry(.035, 8, 6), roomLampMat); flame.scale.y = 1.6; flame.position.set(-61.5, 1.02, .9); room.add(flame);
  const roomLight = new THREE.PointLight(0xffa050, 7, 8, 1.5); roomLight.position.set(-61.3, 1.15, .9); room.add(roomLight);
  const calendar = new THREE.Mesh(new THREE.PlaneGeometry(.5, .7), std({ color: 0xd8d2bf })); calendar.position.set(-62.19, 1.6, .5); calendar.rotation.y = Math.PI / 2; room.add(calendar);
  const chair = box(.5, .45, .5, std({ map: L.woodTex(44) })); chair.position.set(-61.5, .225, 1.65); room.add(chair);
  // pocong waiting outside the door
  const doorPocong = makePocong(3); doorPocong.position.set(-59.85, 0, -3.0); room.add(doorPocong);
  const doorPocongLight = new THREE.PointLight(0x7c96c8, 0, 3, 1.5); doorPocongLight.position.set(-59.5, 2.0, -2.4); room.add(doorPocongLight);

  // ---------- falling tie rope (close-up in scene 7)
  const tieMat = std({ color: 0xd8d2c2, map: L.clothTex(50), emissive: 0x1c1b18 });
  const tie = new THREE.Group();
  tie.add(new THREE.Mesh(new THREE.TorusKnotGeometry(.035, .012, 64, 8, 2, 3), tieMat));
  for (const s of [-1, 1]) {
    const c = new THREE.CatmullRomCurve3([[0, 0, 0], [s * .06, .01, .03], [s * .13, -.01, -.01], [s * .2, 0, .03]].map((p) => new THREE.Vector3(...p)));
    tie.add(new THREE.Mesh(new THREE.TubeGeometry(c, 16, .011, 5), tieMat));
  }
  tie.visible = false; scene.add(tie);

  // ---------- WINDOW set at (-120, 0, 0): a house window whose glass shows what really stands outside it
  const winSet = new THREE.Group(); scene.add(winSet);
  const wMat = std({ map: L.plasterTex(61, '#c9c0ad') });
  const WX = -120, WY = 1.55, WW = 1.0, WH = 1.15;
  for (const [x, y, w, h] of [
    [WX - WW / 2 - (3 - WW / 2) / 2, 1.6, 3 - WW / 2, 3.2],
    [WX + WW / 2 + (3 - WW / 2) / 2, 1.6, 3 - WW / 2, 3.2],
    [WX, (WY - WH / 2) / 2, WW, WY - WH / 2],
    [WX, (WY + WH / 2 + 3.2) / 2, WW, 3.2 - WY - WH / 2]]) {
    const b = box(w, h, .2, wMat); b.position.set(x, y, 0); winSet.add(b);
  }
  const wFrameMat = std({ color: 0x3a2c20 });
  for (const [x, y, w, h] of [[WX, WY + WH / 2, WW + .12, .07], [WX, WY - WH / 2, WW + .16, .09], [WX - WW / 2, WY, .07, WH], [WX + WW / 2, WY, .07, WH], [WX, WY, .05, WH], [WX, WY + .12, WW, .04]]) {
    const b = box(w, h, .26, wFrameMat); b.position.set(x, y, .02); winSet.add(b);
  }
  // the "reflection": a dark night space behind the glass with the pocong standing in it
  const reflRoom = new THREE.Mesh(new THREE.BoxGeometry(8, 5, 8), new THREE.MeshBasicMaterial({ color: 0x0d1424, side: THREE.BackSide }));
  reflRoom.position.set(WX, 2.4, -4.2); winSet.add(reflRoom);
  const reflGround = new THREE.Mesh(new THREE.PlaneGeometry(8, 8), std({ map: L.groundTex(62, '#3a3a40') })); reflGround.rotation.x = -Math.PI / 2; reflGround.position.set(WX, .01, -4.2); winSet.add(reflGround);
  const reflLampHalo = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTex(), color: 0xffc777, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: .7 }));
  reflLampHalo.scale.set(1.6, 1.6, 1); reflLampHalo.position.set(WX + 1.7, 3.6, -6.5); winSet.add(reflLampHalo);
  const reflPocong = makePocong(9); reflPocong.position.set(WX + .12, -.25, -1.35); winSet.add(reflPocong);
  const reflLight = new THREE.PointLight(0x9fb4e0, 0, 4, 1.4); reflLight.position.set(WX + .3, 2.3, -.5); winSet.add(reflLight);
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(WW, WH), new THREE.MeshStandardMaterial({ color: 0x9fb0c8, transparent: true, opacity: .22, roughness: .05, metalness: .6 }));
  glass.position.set(WX, WY, .005); winSet.add(glass);
  // a soft diagonal sheen so it reads as glass
  const sheenTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
    const g = x.createLinearGradient(0, 128, 128, 0); g.addColorStop(.3, 'rgba(255,255,255,0)'); g.addColorStop(.45, 'rgba(255,255,255,.22)'); g.addColorStop(.52, 'rgba(255,255,255,0)'); g.addColorStop(.62, 'rgba(255,255,255,.1)'); g.addColorStop(.7, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c);
  })();
  const sheen = new THREE.Mesh(new THREE.PlaneGeometry(WW, WH), new THREE.MeshBasicMaterial({ map: sheenTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  sheen.position.set(WX, WY, .012); winSet.add(sheen);
  const winGround = new THREE.Mesh(new THREE.PlaneGeometry(10, 6), std({ map: L.groundTex(63) })); winGround.rotation.x = -Math.PI / 2; winGround.position.set(WX, 0, 3); winSet.add(winGround);
  const winPorch = new THREE.PointLight(0xffb866, 6, 6, 1.6); winPorch.position.set(WX + 1.6, 2.6, 1.2); winSet.add(winPorch);

  // ---------- the roaming pocong
  const pocong = makePocong(1); scene.add(pocong);

  // ---------- characters
  const bb = makeBillboards(textures, cast);
  const actors = {
    kumis: new Actor(bb, scene, ['kumis_netral', 'kumis_takut']),
    daster: new Actor(bb, scene, ['daster_netral', 'daster_takut']),
    petugas: new Actor(bb, scene, ['petugas']),
    peci: new Actor(bb, scene, ['warga_peci']),
    hijau: new Actor(bb, scene, ['warga_hijau']),
    daster2: new Actor(bb, scene, ['daster_takut']),
    sri: new Actor(bb, scene, ['daster_takut', 'daster_menangis']),
  };

  // ---------- sky
  const moon = new THREE.Mesh(new THREE.SphereGeometry(6, 20, 14), new THREE.MeshBasicMaterial({ color: 0xcfd8e6, fog: false }));
  moon.position.set(-40, 70, -160); scene.add(moon);
  const starsGeo = new THREE.BufferGeometry(); const sp = [];
  for (let i = 0; i < 500; i++) { const a = r() * 6.28, e = .15 + r() * 1.2, d = 180; sp.push(Math.cos(a) * Math.cos(e) * d, Math.sin(e) * d, Math.sin(a) * Math.cos(e) * d); }
  starsGeo.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
  const stars = new THREE.Points(starsGeo, new THREE.PointsMaterial({ color: 0x9aa6bb, size: .6, fog: false }));
  scene.add(stars);

  return { houses, lamps, alleyLamps, cemLamp, ang, angLight, teplokMat, fresh, hole, mound, pit, corpse, pitLight,
    winSet, reflPocong, reflLight, reflLampHalo,
    room, roomDoorPivot, roomLight, roomLampMat, doorPocong, doorPocongLight, tie, pocong, actors, moon, stars };
}
