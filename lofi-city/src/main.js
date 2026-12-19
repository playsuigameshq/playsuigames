import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { createWorld, CITY_H, WORLD } from './world.js';
import { AudioEngine } from './audio.js';
import { mulberry32, clamp, lerp } from './noise.js';
import { LINES, NAMES } from './dialogue.js';

const $ = (id) => document.getElementById(id);
const MOBILE = matchMedia('(pointer: coarse)').matches || /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
const params = new URLSearchParams(location.search);
const QUALITY = params.get('q') || (MOBILE ? 'low' : 'high');
const LOW = QUALITY === 'low';
const DAY_LEN = 600; // seconds for a full day
const rng = mulberry32(4242);

// ---------------------------------------------------------------- renderer
const renderer = new THREE.WebGLRenderer({ antialias: !LOW, powerPreference: 'high-performance' });
let maxPR = LOW ? 1.25 : 1.75;
let pixelRatio = Math.min(devicePixelRatio, maxPR);
renderer.setPixelRatio(pixelRatio);
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = LOW ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.outputColorSpace = THREE.SRGBColorSpace;
$('game').appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(MOBILE ? 65 : 58, innerWidth / innerHeight, 0.15, 2000);
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

const world = createWorld(scene, { mobile: LOW });
const audio = new AudioEngine();

// ---------------------------------------------------------------- loading
const loader = new GLTFLoader();
const loadGLB = (url) => new Promise((res, rej) => loader.load(url, res, undefined, rej));
const NPC_MODELS = LOW
  ? ['Casual_Male', 'Casual_Female', 'Casual2_Female', 'Worker_Male', 'Suit_Female', 'BlueSoldier_Male']
  : ['Casual_Male', 'Casual_Female', 'Casual2_Male', 'Casual2_Female', 'Casual3_Male', 'Casual3_Female', 'Worker_Male', 'Suit_Female', 'OldClassy_Male', 'BlueSoldier_Male'];
const NPC_BASE = '../game-assets/npc-quaternius/glb/';

// ---------------------------------------------------------------- player
const player = {
  obj: null, mixer: null, actions: {}, current: null,
  pos: world.spawn.clone(), vel: new THREE.Vector3(), yaw: Math.PI / 2, speed: 0,
  onGround: true, swimming: false, stepAcc: 0, wasInWater: false,
};
let camYaw = -Math.PI / 2 + 0.5, camPitch = 0.32, camDist = MOBILE ? 6.8 : 6.2;
const camPos = new THREE.Vector3();

function setAction(p, name, fade = 0.25) {
  const a = p.actions[name];
  if (!a || p.current === a) return;
  a.reset().setEffectiveWeight(1).fadeIn(fade).play();
  if (p.current) p.current.fadeOut(fade);
  p.current = a;
}

async function loadPlayer() {
  const g = await loadGLB('assets/lofi.glb');
  const obj = g.scene;
  obj.traverse((o) => {
    if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; if (o.material) { o.material.roughness = 0.95; o.material.metalness = 0; } }
  });
  scene.add(obj);
  player.obj = obj;
  player.mixer = new THREE.AnimationMixer(obj);
  for (const clip of g.animations) {
    const a = player.mixer.clipAction(clip);
    if (clip.name === 'Jump') { a.setLoop(THREE.LoopOnce); a.clampWhenFinished = true; }
    player.actions[clip.name] = a;
  }
  setAction(player, 'Idle', 0);
}

// ---------------------------------------------------------------- NPCs
const npcs = [];
const SKIN = ['#8d5524', '#c68642', '#e0ac69', '#f1c27d', '#ffdbac', '#5c3b22', '#a1665e'];
async function loadNPCs(onProgress) {
  const protos = [];
  let done = 0;
  await Promise.all(NPC_MODELS.map(async (name) => {
    try {
      const g = await loadGLB(NPC_BASE + name + '.glb');
      const box = new THREE.Box3().setFromObject(g.scene);
      protos.push({ name, gltf: g, scale: 1.72 / Math.max(0.1, box.max.y - box.min.y) });
    } catch (e) { console.warn('NPC load failed', name, e); }
    onProgress(++done / NPC_MODELS.length);
  }));
  protos.sort((a, b) => a.name.localeCompare(b.name));
  if (!protos.length) return;
  const count = LOW ? 20 : 34;
  const corners = world.corners;
  for (let i = 0; i < count; i++) {
    const proto = protos[i % protos.length];
    const obj = SkeletonUtils.clone(proto.gltf.scene);
    obj.scale.setScalar(proto.scale);
    const skin = new THREE.Color(SKIN[Math.floor(rng() * SKIN.length)]);
    obj.traverse((o) => {
      if (!o.isMesh) return;
      o.frustumCulled = false; o.castShadow = false; o.receiveShadow = false;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      const nm = mats.map((m) => {
        if (m.name === 'Skin') { const c = m.clone(); c.color.copy(skin); return c; }
        return m;
      });
      o.material = Array.isArray(o.material) ? nm : nm[0];
    });
    const mixer = new THREE.AnimationMixer(obj);
    const actions = {};
    for (const clip of proto.gltf.animations) actions[clip.name] = mixer.clipAction(clip);
    const beach = i % 3 === 2;
    const npc = {
      obj, mixer, actions, current: null, kind: proto.name, beach,
      name: NAMES[Math.floor(rng() * NAMES.length)],
      voice: { pitch: proto.name.includes('Female') ? 210 + rng() * 60 : 115 + rng() * 45, formant: proto.name.includes('Female') ? 1.12 : 0.95, endBend: rng() < 0.5 ? 1.25 : 0.8 },
      pos: new THREE.Vector3(), target: new THREE.Vector3(), corner: null, wait: rng() * 3, talk: 0, yaw: 0, home: null,
      lastLine: -1,
    };
    if (beach) {
      const s = world.sandSpot();
      npc.pos.set(s.x, 0, s.z); npc.home = { x: s.x, z: s.z };
      npc.target.copy(npc.pos);
    } else {
      const c = corners[Math.floor(rng() * corners.length)];
      npc.corner = c; npc.pos.set(c.x, 0, c.z); npc.target.set(c.x, 0, c.z);
    }
    npc.pos.y = world.groundAt(npc.pos.x, npc.pos.z);
    obj.position.copy(npc.pos);
    scene.add(obj);
    setAction(npc, 'Idle', 0);
    mixer.setTime(rng() * 3);
    npcs.push(npc);
  }
}

function nextCorner(c) {
  const S = 42;
  const opts = [];
  const find = (gx, gz, sx, sz) => world.corners.find((k) => k.gx === gx && k.gz === gz && k.sx === sx && k.sz === sz);
  const a = find(c.gx + c.sx * S, c.gz, -c.sx, c.sz); if (a) opts.push(a, a);
  const b = find(c.gx, c.gz + c.sz * S, c.sx, -c.sz); if (b) opts.push(b, b);
  const x = find(c.gx, c.gz, -c.sx, c.sz); if (x) opts.push(x);
  const z = find(c.gx, c.gz, c.sx, -c.sz); if (z) opts.push(z);
  return opts[Math.floor(Math.random() * opts.length)] || c;
}

function updateNPCs(dt, t) {
  const pp = player.pos;
  for (const n of npcs) {
    const d = n.pos.distanceTo(pp);
    const far = d > (LOW ? 85 : 120);
    n.obj.visible = !far;
    if (far) continue;
    n.obj.traverse((o) => { if (o.isMesh) o.castShadow = d < 28; });
    let moving = false;
    if (n.talk > 0) {
      n.talk -= dt;
      n.yaw = Math.atan2(pp.x - n.pos.x, pp.z - n.pos.z);
    } else if (d < 1.4) {
      n.yaw = Math.atan2(pp.x - n.pos.x, pp.z - n.pos.z);
    } else if (n.wait > 0) {
      n.wait -= dt;
    } else {
      const dx = n.target.x - n.pos.x, dz = n.target.z - n.pos.z, dd = Math.hypot(dx, dz);
      if (dd < 0.3) {
        if (n.beach) {
          const a = Math.random() * 6.28, r = 4 + Math.random() * 14;
          const tx = n.home.x + Math.cos(a) * r, tz = n.home.z + Math.sin(a) * r;
          const h = world.heightAt(tx, tz);
          if (h > 0.6 && h < 3.5) n.target.set(tx, 0, tz);
          n.wait = 2 + Math.random() * 6;
        } else {
          n.corner = nextCorner(n.corner);
          n.target.set(n.corner.x + (Math.random() - 0.5) * 1.2, 0, n.corner.z + (Math.random() - 0.5) * 1.2);
          if (Math.random() < 0.3) n.wait = 1 + Math.random() * 3;
        }
      } else {
        const sp = 1.35 * dt;
        n.pos.x += (dx / dd) * sp; n.pos.z += (dz / dd) * sp;
        n.yaw = Math.atan2(dx, dz);
        moving = true;
      }
    }
    // keep apart from the player
    const px = n.pos.x - pp.x, pz = n.pos.z - pp.z, pd = Math.hypot(px, pz);
    if (pd < 0.8 && pd > 0.001) { n.pos.x = pp.x + (px / pd) * 0.8; n.pos.z = pp.z + (pz / pd) * 0.8; }
    n.pos.y = world.groundAt(n.pos.x, n.pos.z);
    n.obj.position.copy(n.pos);
    let dy = n.yaw - n.obj.rotation.y; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    n.obj.rotation.y += dy * Math.min(1, dt * 8);
    setAction(n, n.talk > 0 && n.talk > 1.6 ? 'Victory' : moving ? 'Walk' : 'Idle', 0.3);
    if (d < 60) n.mixer.update(dt);
  }
}

// ---------------------------------------------------------------- cars
const cars = [];
function buildCars() {
  const R = world.roads;
  const COLS = [0xe63946, 0xf1faee, 0x457b9d, 0xffb703, 0x2a9d8f, 0x8338ec, 0xff006e, 0x1d3557, 0xfb8500, 0x06d6a0];
  const n = LOW ? 7 : 12;
  const bodyG = new THREE.BoxGeometry(1.9, 0.7, 4.2); bodyG.translate(0, 0.65, 0);
  const cabG = new THREE.BoxGeometry(1.6, 0.6, 2.2); cabG.translate(0, 1.28, -0.2);
  const wheelG = new THREE.CylinderGeometry(0.36, 0.36, 0.3, 12); wheelG.rotateZ(Math.PI / 2);
  const glass = new THREE.MeshStandardMaterial({ color: 0x1a2633, roughness: 0.1, metalness: 0.6 });
  const tire = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.9 });
  const headM = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff2c4, emissiveIntensity: 0.2 });
  const tailM = new THREE.MeshStandardMaterial({ color: 0x550000, emissive: 0xff2020, emissiveIntensity: 0.3 });
  const lightG = new THREE.BoxGeometry(0.4, 0.18, 0.05);
  for (let k = 0; k < n; k++) {
    const g = new THREE.Group();
    const body = new THREE.Mesh(bodyG, new THREE.MeshStandardMaterial({ color: COLS[k % COLS.length], roughness: 0.35, metalness: 0.4 }));
    const cab = new THREE.Mesh(cabG, glass);
    body.castShadow = cab.castShadow = true;
    g.add(body, cab);
    for (const [x, z] of [[-0.95, 1.3], [0.95, 1.3], [-0.95, -1.3], [0.95, -1.3]]) { const w = new THREE.Mesh(wheelG, tire); w.position.set(x, 0.36, z); g.add(w); }
    for (const s of [-1, 1]) {
      const h = new THREE.Mesh(lightG, headM); h.position.set(s * 0.6, 0.75, 2.11); g.add(h);
      const tl = new THREE.Mesh(lightG, tailM); tl.position.set(s * 0.6, 0.75, -2.11); g.add(tl);
    }
    const horizontal = k % 2 === 0;
    const ix = Math.floor(rng() * R.x.length), iz = Math.floor(rng() * R.z.length);
    const car = { obj: g, ix, iz, dx: horizontal ? 1 : 0, dz: horizontal ? 0 : 1, prog: rng(), speed: 0, max: 8 + rng() * 3 };
    if (horizontal && ix === R.x.length - 1) car.dx = -1;
    if (!horizontal && iz === R.z.length - 1) car.dz = -1;
    scene.add(g);
    cars.push(car);
  }
  return { headM, tailM };
}
const carLights = buildCars();

function carPos(c, out) {
  const R = world.roads;
  const x0 = R.x[c.ix], z0 = R.z[c.iz];
  const x1 = R.x[c.ix + c.dx] ?? x0, z1 = R.z[c.iz + c.dz] ?? z0;
  const x = lerp(x0, x1, c.prog), z = lerp(z0, z1, c.prog);
  // keep right: right vector = (-dz, dx)
  return out.set(x + -c.dz * 2.4, CITY_H + 0.03, z + c.dx * 2.4);
}
const _cp = new THREE.Vector3();
function updateCars(dt, env) {
  const R = world.roads;
  let nearest = null;
  for (const c of cars) {
    carPos(c, _cp);
    // obstacle check ahead
    let blocked = false;
    const fx = c.dx, fz = c.dz;
    const check = (p) => {
      const rx = p.x - _cp.x, rz = p.z - _cp.z;
      const ahead = rx * fx + rz * fz, lat = Math.abs(rx * -fz + rz * fx);
      return ahead > 0 && ahead < 8 && lat < 2.4;
    };
    if (check(player.pos)) blocked = true;
    if (!blocked) for (const n of npcs) { if (n.obj.visible && check(n.pos)) { blocked = true; break; } }
    if (!blocked) for (const o of cars) { if (o !== c && check(o.obj.position)) { blocked = true; break; } }
    c.speed = lerp(c.speed, blocked ? 0 : c.max, Math.min(1, dt * (blocked ? 4 : 1)));
    const segLen = Math.abs(c.dx ? R.x[c.ix + c.dx] - R.x[c.ix] : R.z[c.iz + c.dz] - R.z[c.iz]) || 42;
    c.prog += (c.speed * dt) / segLen;
    if (c.prog >= 1) {
      c.ix += c.dx; c.iz += c.dz; c.prog = 0;
      const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dz]) =>
        !(dx === -c.dx && dz === -c.dz) && R.x[c.ix + dx] !== undefined && R.z[c.iz + dz] !== undefined);
      const pick = dirs.length ? dirs[Math.floor(Math.random() * dirs.length)] : [-c.dx, -c.dz];
      c.dx = pick[0]; c.dz = pick[1];
    }
    carPos(c, _cp);
    c.obj.position.copy(_cp);
    const targetYaw = Math.atan2(c.dx, c.dz);
    let dy = targetYaw - c.obj.rotation.y; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    c.obj.rotation.y += dy * Math.min(1, dt * 6);
    const d = _cp.distanceTo(player.pos);
    if (!nearest || d < nearest.d) nearest = { d, x: _cp.x, z: _cp.z, speed: c.speed };
    // push player out of cars
    const px = player.pos.x - _cp.x, pz = player.pos.z - _cp.z, pd = Math.hypot(px, pz);
    if (pd < 2.2 && pd > 0.01 && player.pos.y < CITY_H + 1.6) { player.pos.x = _cp.x + (px / pd) * 2.2; player.pos.z = _cp.z + (pz / pd) * 2.2; }
  }
  carLights.headM.emissiveIntensity = 0.2 + env.night * 4;
  carLights.tailM.emissiveIntensity = 0.3 + env.night * 2;
  return nearest;
}

// ---------------------------------------------------------------- input
const keys = {};
const input = { x: 0, y: 0, run: false, jump: false };
addEventListener('keydown', (e) => {
  keys[e.code] = true;
  if (e.code === 'Space') { input.jump = true; e.preventDefault(); }
  if (e.code === 'KeyE') tryTalk();
  if (e.code === 'KeyM') toggleMute();
});
addEventListener('keyup', (e) => (keys[e.code] = false));

let dragging = false, lastX = 0, lastY = 0;
const canvas = renderer.domElement;
canvas.addEventListener('mousedown', (e) => { dragging = true; lastX = e.clientX; lastY = e.clientY; });
addEventListener('mouseup', () => (dragging = false));
addEventListener('mousemove', (e) => {
  if (!dragging) return;
  camYaw -= (e.clientX - lastX) * 0.006; camPitch = clamp(camPitch + (e.clientY - lastY) * 0.004, -0.2, 1.25);
  lastX = e.clientX; lastY = e.clientY;
});
canvas.addEventListener('wheel', (e) => { camDist = clamp(camDist + e.deltaY * 0.005, 3, 14); }, { passive: true });

// Touch: dynamic joystick on the left half, camera drag on the right half.
const joy = { id: null, ox: 0, oy: 0, x: 0, y: 0 };
const look = { id: null, x: 0, y: 0 };
const stick = $('stick'), knob = $('knob');
canvas.addEventListener('touchstart', (e) => {
  for (const t of e.changedTouches) {
    if (t.clientX < innerWidth * 0.45 && joy.id === null) {
      joy.id = t.identifier; joy.ox = t.clientX; joy.oy = t.clientY; joy.x = joy.y = 0;
      stick.style.display = 'block'; stick.style.left = t.clientX - 60 + 'px'; stick.style.top = t.clientY - 60 + 'px';
      knob.style.transform = 'translate(0px,0px)';
    } else if (look.id === null) { look.id = t.identifier; look.x = t.clientX; look.y = t.clientY; }
  }
  e.preventDefault();
}, { passive: false });
canvas.addEventListener('touchmove', (e) => {
  for (const t of e.changedTouches) {
    if (t.identifier === joy.id) {
      let dx = t.clientX - joy.ox, dy = t.clientY - joy.oy; const l = Math.hypot(dx, dy), m = 55;
      if (l > m) { dx = (dx / l) * m; dy = (dy / l) * m; }
      joy.x = dx / m; joy.y = -dy / m;
      knob.style.transform = `translate(${dx}px,${dy}px)`;
    } else if (t.identifier === look.id) {
      camYaw -= (t.clientX - look.x) * 0.008; camPitch = clamp(camPitch + (t.clientY - look.y) * 0.005, -0.2, 1.25);
      look.x = t.clientX; look.y = t.clientY;
    }
  }
  e.preventDefault();
}, { passive: false });
const endTouch = (e) => {
  for (const t of e.changedTouches) {
    if (t.identifier === joy.id) { joy.id = null; joy.x = joy.y = 0; stick.style.display = 'none'; }
    if (t.identifier === look.id) look.id = null;
  }
};
canvas.addEventListener('touchend', endTouch);
canvas.addEventListener('touchcancel', endTouch);
const bindBtn = (id, fn) => $(id).addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); fn(); });
bindBtn('btnJump', () => (input.jump = true));
bindBtn('btnTalk', () => tryTalk());
let runToggle = false;
bindBtn('btnRun', () => { runToggle = !runToggle; $('btnRun').classList.toggle('on', runToggle); audio.click(); });
bindBtn('btnMute', () => toggleMute());
function toggleMute() {
  if (!audio.started) return;
  const m = audio.master.gain.value > 0.01;
  audio.master.gain.setTargetAtTime(m ? 0 : 0.9, audio.ctx.currentTime, 0.05);
  $('btnMute').textContent = m ? '🔇' : '🔊';
}

function readInput() {
  let x = 0, y = 0;
  if (keys.KeyW || keys.ArrowUp) y += 1;
  if (keys.KeyS || keys.ArrowDown) y -= 1;
  if (keys.KeyA || keys.ArrowLeft) x -= 1;
  if (keys.KeyD || keys.ArrowRight) x += 1;
  if (joy.id !== null) { x = joy.x; y = joy.y; }
  const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; }
  input.x = x; input.y = y;
  input.run = keys.ShiftLeft || keys.ShiftRight || runToggle || (joy.id !== null && Math.hypot(joy.x, joy.y) > 0.92);
}

// ---------------------------------------------------------------- dialogue + HUD
let dialogTimer = 0;
let toastTimer = 0;
function toast(text, secs = 4) {
  const el = $('toast'); el.textContent = text; el.classList.add('show'); toastTimer = secs;
}
function nearestNPC(maxD) {
  let best = null, bd = maxD;
  for (const n of npcs) { if (!n.obj.visible) continue; const d = n.pos.distanceTo(player.pos); if (d < bd) { bd = d; best = n; } }
  return best;
}
function tryTalk() {
  const n = nearestNPC(2.8);
  if (!n) return;
  const pool = LINES[n.kind] || LINES.default;
  let line;
  const remaining = world.cassettes.filter((c) => !c.taken);
  if (remaining.length && Math.random() < 0.4) {
    const c = remaining[Math.floor(Math.random() * remaining.length)];
    line = LINES.hint[Math.floor(Math.random() * LINES.hint.length)].replace('{place}', c.name);
  } else {
    let i; do { i = Math.floor(Math.random() * pool.length); } while (pool.length > 1 && i === n.lastLine);
    n.lastLine = i; line = pool[i];
  }
  if (world.env.night > 0.6 && Math.random() < 0.3) line = LINES.night[Math.floor(Math.random() * LINES.night.length)];
  const dur = audio.speak(n.pos.x, n.pos.z, n.voice, Math.min(14, 4 + Math.floor(line.length / 9)));
  n.talk = Math.max(2.5, dur + 1.2);
  $('dlgName').textContent = n.name;
  typeText($('dlgText'), line);
  $('dialog').classList.add('show');
  dialogTimer = Math.max(4, line.length * 0.06 + 2);
}
let typeJob = null;
function typeText(el, text) {
  clearInterval(typeJob); el.textContent = ''; let i = 0;
  typeJob = setInterval(() => { el.textContent = text.slice(0, ++i); if (i >= text.length) clearInterval(typeJob); }, 22);
}

// Minimap: pre-rendered island.
const mm = $('minimap'), mctx = mm.getContext('2d');
const MM = 150, MR = 300;
const mapBg = document.createElement('canvas'); mapBg.width = mapBg.height = MM;
{
  const c = mapBg.getContext('2d'), img = c.createImageData(MM, MM);
  for (let j = 0; j < MM; j++) for (let i = 0; i < MM; i++) {
    const x = (i / MM - 0.5) * 2 * MR, z = (j / MM - 0.5) * 2 * MR, h = world.heightAt(x, z);
    let col = h < 0 ? [40 + h * 1.5, 120 + h * 4, 170 + h * 3] : h < 2.3 ? [228, 208, 160] : h > 52 ? [240, 244, 250] : [90 + h, 150 - h * 0.6, 70];
    if (world.cityMask(x, z) > 0.9) {
      const R = world.roads;
      const onRoad = R.x.some((v) => Math.abs(x - v) < 5) || R.z.some((v) => Math.abs(z - v) < 5);
      col = onRoad ? [70, 72, 80] : [205, 200, 190];
    }
    img.data.set([...col.map((v) => clamp(v, 0, 255)), 255], (j * MM + i) * 4);
  }
  c.putImageData(img, 0, 0);
}
function drawMinimap() {
  mctx.clearRect(0, 0, MM, MM);
  mctx.save(); mctx.beginPath(); mctx.arc(MM / 2, MM / 2, MM / 2 - 1, 0, 7); mctx.clip();
  mctx.drawImage(mapBg, 0, 0);
  const toM = (x, z) => [(x / (2 * MR) + 0.5) * MM, (z / (2 * MR) + 0.5) * MM];
  for (const c of world.cassettes) {
    if (c.taken) continue;
    const [x, y] = toM(c.x, c.z);
    mctx.fillStyle = '#ffde59'; mctx.strokeStyle = '#000'; mctx.lineWidth = 1;
    mctx.beginPath(); mctx.arc(x, y, 3.2, 0, 7); mctx.fill(); mctx.stroke();
  }
  const [px, py] = toM(player.pos.x, player.pos.z);
  mctx.translate(px, py); mctx.rotate(-player.yaw + Math.PI);
  mctx.fillStyle = '#4da3ff'; mctx.strokeStyle = '#fff'; mctx.lineWidth = 1.5;
  mctx.beginPath(); mctx.moveTo(0, -7); mctx.lineTo(5, 5); mctx.lineTo(0, 2); mctx.lineTo(-5, 5); mctx.closePath(); mctx.fill(); mctx.stroke();
  mctx.restore();
}

// ---------------------------------------------------------------- player update
const tmpV = new THREE.Vector3();
let tod = 0.58;
let collected = 0;
function surfaceAt(x, z, ground) {
  const w = world;
  if (ground < 0.25) return 'water';
  for (const p of w.platforms) if (!p.circle && x > p.x0 && x < p.x1 && z > p.z0 && z < p.z1) return p.y < 3 ? 'wood' : 'stone';
  if (w.cityMask(x, z) > 0.8) return 'stone';
  if (ground > 50) return 'snow';
  if (ground < 2.4) return 'sand';
  return 'grass';
}

function updatePlayer(dt, t) {
  readInput();
  const fx = -Math.sin(camYaw), fz = -Math.cos(camYaw);
  const rx = Math.cos(camYaw), rz = -Math.sin(camYaw);
  let mx = fx * input.y + rx * input.x, mz = fz * input.y + rz * input.x;
  const ml = Math.hypot(mx, mz);
  const p = player;
  const wave = world.waveHeight(p.pos.x, p.pos.z, t);
  const ground = world.groundAt(p.pos.x, p.pos.z);
  const swimLevel = wave - 1.25;
  p.swimming = ground < swimLevel - 0.05 && p.pos.y <= swimLevel + 0.15;
  const maxSp = p.swimming ? 2.6 : input.run ? 7.4 : 3.4;
  const targetSp = ml > 0.05 ? maxSp * Math.min(1, ml) : 0;
  p.speed = lerp(p.speed, targetSp, Math.min(1, dt * (targetSp > p.speed ? 6 : 9)));
  if (ml > 0.05) {
    const yaw = Math.atan2(mx, mz);
    let dy = yaw - p.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    p.yaw += dy * Math.min(1, dt * 10);
  }
  const ox = p.pos.x, oz = p.pos.z;
  p.pos.x += Math.sin(p.yaw) * p.speed * dt;
  p.pos.z += Math.cos(p.yaw) * p.speed * dt;
  // collisions with static boxes
  const r = 0.45;
  for (const c of world.colliders) {
    const cx = clamp(p.pos.x, c.x0, c.x1), cz = clamp(p.pos.z, c.z0, c.z1);
    const dx = p.pos.x - cx, dz = p.pos.z - cz, d2 = dx * dx + dz * dz;
    if (d2 < r * r) {
      if (d2 > 1e-6) { const d = Math.sqrt(d2); p.pos.x = cx + (dx / d) * r; p.pos.z = cz + (dz / d) * r; }
      else { p.pos.x = ox; p.pos.z = oz; }
    }
  }
  const half = WORLD / 2 - 20;
  p.pos.x = clamp(p.pos.x, -half, half); p.pos.z = clamp(p.pos.z, -half, half);
  let g2 = world.groundAt(p.pos.x, p.pos.z);
  if (p.onGround && g2 - p.pos.y > 0.75) { p.pos.x = ox; p.pos.z = oz; g2 = world.groundAt(ox, oz); }

  // vertical
  if (p.swimming) {
    p.vel.y = 0;
    p.pos.y = lerp(p.pos.y, swimLevel, Math.min(1, dt * 5));
    p.onGround = false;
    if (input.jump && ground > swimLevel - 1.6) { p.vel.y = 6; p.pos.y += 0.1; p.swimming = false; }
  } else {
    if (input.jump && p.onGround) { p.vel.y = 8.2; p.onGround = false; audio.jump(); setAction(p, 'Jump', 0.1); }
    p.vel.y -= 22 * dt;
    p.pos.y += p.vel.y * dt;
    if (p.pos.y <= g2) {
      if (!p.onGround && p.vel.y < -6) audio.land();
      p.pos.y = g2; p.vel.y = 0; p.onGround = true;
    } else if (p.pos.y - g2 > 0.3) p.onGround = false;
    if (g2 < swimLevel - 0.05 && p.pos.y < swimLevel) { p.pos.y = swimLevel; p.vel.y = 0; }
  }
  input.jump = false;
  if (p.swimming && !p.wasInWater) { audio.splash(); toast('Splash! Lofi is swimming 🌊', 2); }
  p.wasInWater = p.swimming;

  // animation
  if (p.swimming) setAction(p, 'Swim', 0.3);
  else if (!p.onGround && Math.abs(p.vel.y) > 1.5) setAction(p, 'Jump', 0.15);
  else if (p.speed > 5) setAction(p, 'Run', 0.2);
  else if (p.speed > 0.4) setAction(p, 'Walk', 0.25);
  else setAction(p, 'Idle', 0.35);
  if (p.actions.Walk) p.actions.Walk.timeScale = clamp(p.speed / 3.2, 0.6, 1.4);
  if (p.actions.Run) p.actions.Run.timeScale = clamp(p.speed / 7, 0.7, 1.2);

  // footsteps
  if (p.onGround && p.speed > 0.5) {
    p.stepAcc += p.speed * dt;
    const stride = p.speed > 5 ? 1.25 : 0.8;
    if (p.stepAcc > stride) { p.stepAcc = 0; audio.step(surfaceAt(p.pos.x, p.pos.z, g2), p.speed > 5 ? 1.2 : 0.8); }
  } else if (p.swimming && p.speed > 0.5) {
    p.stepAcc += p.speed * dt;
    if (p.stepAcc > 1.6) { p.stepAcc = 0; audio.step('water', 0.6); }
  }

  if (p.obj) {
    p.obj.position.copy(p.pos);
    p.obj.rotation.y = p.yaw;
    p.mixer.update(dt);
  }

  // cassettes
  for (const c of world.cassettes) {
    if (c.taken) continue;
    if (Math.hypot(c.group.position.x - p.pos.x, c.group.position.z - p.pos.z) < 1.8 && Math.abs(c.group.position.y - (p.pos.y + 1)) < 2.5) {
      c.taken = true; c.group.visible = false; collected++;
      audio.collect(); audio.setProgress(collected, world.cassettes.length);
      $('count').textContent = `${collected}/${world.cassettes.length}`;
      if (collected === world.cassettes.length) toast('📻 All cassettes collected! Lofi FM is ON AIR. The city can finally chill.', 8);
      else toast(`📼 Cassette found at ${c.name}! (${collected}/${world.cassettes.length})`, 3.5);
    }
  }
}

function updateCamera(dt) {
  const target = tmpV.set(player.pos.x, player.pos.y + 1.5, player.pos.z);
  if (!dragging && look.id === null && player.speed > 0.5) {
    // gently swing behind the player while moving
    const behind = player.yaw + Math.PI;
    let dy = behind - camYaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    camYaw += dy * Math.min(1, dt * 0.8) * clamp(Math.abs(input.y) + 0.2, 0, 1);
  }
  let dist = camDist;
  const dirX = Math.sin(camYaw) * Math.cos(camPitch), dirY = Math.sin(camPitch), dirZ = Math.cos(camYaw) * Math.cos(camPitch);
  for (let s = 1; s <= 8; s++) {
    const d = (camDist * s) / 8, x = target.x + dirX * d, z = target.z + dirZ * d;
    if (world.colliders.some((c) => !c.water && x > c.x0 - 0.2 && x < c.x1 + 0.2 && z > c.z0 - 0.2 && z < c.z1 + 0.2)) { dist = Math.max(1.2, d - 0.6); break; }
  }
  const want = new THREE.Vector3(target.x + dirX * dist, target.y + dirY * dist, target.z + dirZ * dist);
  const gy = Math.max(world.groundAt(want.x, want.z), world.waveHeight(want.x, want.z, clock.elapsedTime)) + 0.4;
  if (want.y < gy) want.y = gy;
  camPos.lerp(want, Math.min(1, dt * 10));
  camera.position.copy(camPos);
  camera.lookAt(target);
}

// ---------------------------------------------------------------- loop
const clock = new THREE.Clock();
let running = false;
let fpsAcc = 0, fpsN = 0, fpsT = 0, goodT = 0;
function adapt(dt) {
  fpsAcc += dt; fpsN++;
  if (fpsAcc < 2) return;
  const fps = fpsN / fpsAcc; fpsAcc = 0; fpsN = 0;
  $('fps').textContent = Math.round(fps) + ' fps';
  if (fps < 40 && pixelRatio > 0.7) { pixelRatio = Math.max(0.7, pixelRatio - 0.15); renderer.setPixelRatio(pixelRatio); goodT = 0; }
  else if (fps > 57) { goodT += 2; if (goodT > 8 && pixelRatio < Math.min(devicePixelRatio, maxPR)) { pixelRatio = Math.min(maxPR, pixelRatio + 0.1); renderer.setPixelRatio(pixelRatio); goodT = 0; } }
}

function frame() {
  requestAnimationFrame(frame);
  const dt = Math.min(clock.getDelta(), 0.05);
  const t = clock.elapsedTime;
  if (running) {
    tod = (tod + dt / DAY_LEN) % 1;
    updatePlayer(dt, t);
    updateNPCs(dt, t);
  }
  const car = updateCars(dt, world.env);
  world.update(dt, t, tod, player.pos);
  updateCamera(dt);
  if (running) {
    const fx = Math.cos(camYaw), fz = -Math.sin(camYaw);
    audio.setListener(player.pos.x, player.pos.y, player.pos.z, fx, fz);
    const g = world.heightAt(player.pos.x, player.pos.z);
    let sea = 0;
    for (const [dx, dz] of [[25, 0], [-25, 0], [0, 25], [0, -25], [0, 0]]) if (world.heightAt(player.pos.x + dx, player.pos.z + dz) < 0) sea += 0.22;
    let carS = null;
    if (car) { const sp = audio.spatial(car.x, car.z, 10); carS = { gain: sp.gain, pan: sp.pan, speed: car.speed }; }
    audio.update(dt, {
      sea: Math.min(1, sea + (g < 3 ? 0.25 : 0)), altitude: Math.max(0, player.pos.y), city: world.cityMask(player.pos.x, player.pos.z),
      night: world.env.night, green: g > 2.5 && world.cityMask(player.pos.x, player.pos.z) < 0.5 ? 1 : 0.15,
      underwater: player.swimming && camera.position.y < 0, car: carS,
    });
    // ambient NPC chatter
    if (audio.timers.voice <= 0) {
      audio.timers.voice = 3 + Math.random() * 5;
      const n = npcs[Math.floor(Math.random() * npcs.length)];
      if (n && n.obj.visible && n.talk <= 0 && n.pos.distanceTo(player.pos) < 16) audio.speak(n.pos.x, n.pos.z, n.voice, 3 + Math.floor(Math.random() * 4));
    }
    // HUD
    const n = nearestNPC(2.8);
    $('btnTalk').classList.toggle('show', !!n);
    $('prompt').classList.toggle('show', !!n && !MOBILE);
    if (dialogTimer > 0) { dialogTimer -= dt; if (dialogTimer <= 0) $('dialog').classList.remove('show'); }
    if (toastTimer > 0) { toastTimer -= dt; if (toastTimer <= 0) $('toast').classList.remove('show'); }
    const hh = Math.floor(tod * 24), mi = Math.floor((tod * 24 * 60) % 60);
    $('clock').textContent = `${String(hh).padStart(2, '0')}:${String(mi).padStart(2, '0')}`;
    drawMinimap();
    adapt(dt);
  }
  renderer.render(scene, camera);
}

// ---------------------------------------------------------------- boot
camPos.set(player.pos.x + 30, player.pos.y + 25, player.pos.z + 30);
$('count').textContent = `0/${world.cassettes.length}`;
const bar = $('loadbar');
let npcReady = false;
loadPlayer().then(() => {
  bar.style.width = '35%';
  $('play').disabled = false; $('play').textContent = 'PLAY';
  loadNPCs((f) => (bar.style.width = 35 + f * 65 + '%')).then(() => { npcReady = true; bar.style.width = '100%'; });
}).catch((e) => { $('play').textContent = 'Failed to load 😢'; console.error(e); });
frame();

$('play').addEventListener('click', () => {
  audio.start();
  audio.click();
  $('start').classList.add('hide');
  $('hud').classList.add('show');
  if (MOBILE) {
    $('mobile').classList.add('show');
    const el = document.documentElement;
    if (el.requestFullscreen) el.requestFullscreen().catch(() => {});
  }
  running = true;
  clock.getDelta();
  setTimeout(() => toast('LOUDCORP stole the Snow Tape! Collect every lofi cassette in Lofi City 📼', 6), 600);
  setTimeout(() => toast(MOBILE ? 'Left joystick to move, drag right side for camera' : 'WASD move • Shift run • Space jump • E talk • drag mouse = camera', 6), 7000);
});

window.__game = { world, player, npcs, cars, camera, renderer, setTod: (v) => (tod = v), get tod() { return tod; } };
