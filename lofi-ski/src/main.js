// Lofi Ski: race Lofi the Yeti down a snowy mountain piste against NPC skiers.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { buildTrack, HALF_W } from './track.js';
import { makeTerrainTextures, makeTerrainMaterial, buildTerrain } from './terrain.js';
import { createSky, buildScenery, createParticles } from './scenery.js';
import { createSkis, findLimbs, placeSkis } from './ski.js';
import { ROSTER, prepareRider } from './riders.js';
import { Rider, colliderGrid, driveAI, separate } from './physics.js';
import { AudioEngine } from './audio.js';
import { createLake, setLakeOff } from './water.js';
import { createPost } from './post.js';
import { createScatter } from './scatter.js';
import { crowdSpots, createCrowd } from './crowd.js';
import { clamp, lerp, smoothstep } from './noise.js';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const MOBILE = matchMedia('(pointer: coarse)').matches || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
const QUALITY = params.get('q') || (MOBILE ? 'low' : 'high');
const HI = QUALITY === 'high';
document.body.classList.toggle('mobile', MOBILE);

// ---------------- renderer / scene ----------------
const renderer = new THREE.WebGLRenderer({ antialias: !MOBILE, powerPreference: 'high-performance', preserveDrawingBuffer: params.has('shot') });
// phones aim for a steady 60 fps: start near 1x and let adapt() trade resolution and effects for frame rate
const PR_MIN = HI ? 0.75 : 0.6;
let pixelRatio = Math.min(devicePixelRatio, HI ? 2 : 1.1);
renderer.setPixelRatio(pixelRatio);
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = HI ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
$('game').appendChild(renderer.domElement);
renderer.info.autoReset = false;   // several passes per frame: count the whole frame
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(64, innerWidth / innerHeight, 0.15, 6000);
camera.layers.enable(1);          // layer 1: small detail that the lake reflection skips
const audio = new AudioEngine();

const sky = createSky(scene, QUALITY);
const track = buildTrack();
const tex = makeTerrainTextures(HI ? 512 : 256);
const terrainMat = makeTerrainMaterial(tex, QUALITY);
let scenery, particles, colliders, scatter, lake;
const post = createPost(renderer, scene, camera, sky.sunDir, QUALITY);
const riders = [];      // { sim: Rider, def, root, tilt, kit, limbs, rest, mixer, acts, tag }
let player = null;
let crowd = null;

// ---------------- loading ----------------
const setLoad = (f, label) => { $('loadbar').style.width = `${Math.round(f * 100)}%`; if (label) $('loadtxt').textContent = label; };
async function load() {
  setLoad(0.02, 'Shaping the mountain…');
  await buildTerrain(track, scene, terrainMat, { quality: QUALITY, onProgress: (f) => setLoad(0.05 + f * 0.55) });
  setLoad(0.62, 'Growing pines and placing rocks…');
  await new Promise((r) => setTimeout(r, 0));
  scenery = buildScenery(scene, track, tex, QUALITY);
  const spots = crowdSpots(track, QUALITY);
  for (const p of spots) scenery.colliders.push({ x: p.x, z: p.z, r: 0.3, kind: 'tree' });
  colliders = colliderGrid(scenery.colliders);
  particles = createParticles(scene, QUALITY);
  scatter = createScatter(scene, track, tex, QUALITY);
  lake = createLake(scene, track, camera, QUALITY);
  setLoad(0.72, 'Loading riders…');
  const loader = new GLTFLoader();
  let n = 0;
  const crowdP = createCrowd(scene, spots, QUALITY).then((c) => { crowd = c; });
  await Promise.all(ROSTER.map((def, i) => new Promise((res, rej) => loader.load(def.url, (g) => {
    const clips = prepareRider(g, def);
    const root = new THREE.Group(), tilt = new THREE.Group();
    tilt.rotation.order = 'YXZ';
    root.add(tilt);
    const kit = createSkis({ palette: def.palette, scale: def.player ? 1 : 0.95, quality: QUALITY });
    tilt.add(kit.group, g.scene);
    const limbs = findLimbs(g.scene);
    scene.add(root);
    const mixer = new THREE.AnimationMixer(g.scene);
    const acts = {};
    for (const k of ['Ride', 'Pedal', 'Crouch', 'Air']) { acts[k] = mixer.clipAction(clips[k]); acts[k].play(); acts[k].setEffectiveWeight(k === 'Ride' ? 1 : 0); }
    const sim = new Rider(track, colliders, { name: def.name, isPlayer: !!def.player, skill: def.player ? 1 : [0.95, 0.9, 1.0, 0.93, 0.88][i - 1], line: [0, -1.6, 1.4, -0.6, 0.8, -1.2][i] });
    const tag = def.player ? null : nameTag(def.name);
    if (tag) root.add(tag);
    // measure the stance once: ankle height above the snow, so skis sit flat under the boots
    mixer.update(0); g.scene.updateMatrixWorld(true);
    const fp = new THREE.Vector3(); (limbs.footL || g.scene).getWorldPosition(fp);
    const rest = { ankle: fp.y - 0.012, fwd: def.player ? 0.06 : 0.05, grip: def.player ? 0.07 : 0.035 };
    riders[i] = { sim, def, root, tilt, kit, limbs, rest, mixer, acts, tag, w: { Ride: 1, Pedal: 0, Crouch: 0, Air: 0 }, rideT: Math.random() * 2 };
    if (def.player) player = sim;
    setLoad(0.72 + (++n / ROSTER.length) * 0.26);
    res();
  }, undefined, rej))));
  await crowdP;
  setLoad(1, 'Ready');
  resetRace();
}
function nameTag(text) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64; const x = c.getContext('2d');
  x.fillStyle = 'rgba(10,20,35,0.55)'; x.beginPath(); x.roundRect(28, 8, 200, 48, 24); x.fill();
  x.fillStyle = '#fff'; x.font = 'bold 30px system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, 128, 33);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthWrite: false, transparent: true }));
  s.scale.set(1.3, 0.33, 1); s.position.y = 2.25; s.renderOrder = 5;
  return s;
}

// ---------------- race state ----------------
let state = 'menu', raceTime = 0, countdown = 0, lastCount = 4, results = [];
const GRID = [[0, 1.4], [0, -1.4], [-3.2, 1.4], [-3.2, -1.4], [-6.4, 1.4], [-6.4, -1.4]];
const ORDER = [2, 0, 1, 4, 3, 5];     // Lofi starts on row 2, left
function resetRace() {
  riders.forEach((r, i) => {
    const [ds, u] = GRID[ORDER[i]];
    r.sim.place(track.start + ds, u);
    r.sim.frozen = true; r.sim.finished = false; r.sim.nextCp = 0; r.sim.cpTimes = []; r.sim.crashT = 0;
    r.sim.lastGoodS = track.start + ds; r.sim.crank = 0;
  });
  raceTime = 0; results = [];
  camState.init = false;
}
function startCountdown() { state = 'countdown'; countdown = 3.999; lastCount = 4; $('results').classList.add('hidden'); }

// ---------------- input ----------------
const keys = new Set();
addEventListener('keydown', (e) => {
  keys.add(e.code);
  if (e.code === 'Space') { e.preventDefault(); jumpQueued = true; }
  if (e.code === 'KeyM') toggleMute();
  if (e.code === 'KeyR' && state === 'race' && player && player.crashT <= 0) player.respawn();
  if (e.code === 'Enter' && state === 'results') { resetRace(); startCountdown(); }
});
addEventListener('keyup', (e) => keys.delete(e.code));
let jumpQueued = false;
const touch = { pedal: false, brake: false };
function holdBtn(id, key) {
  const el = $(id); if (!el) return;
  const on = (e) => { e.preventDefault(); touch[key] = true; el.classList.add('on'); audio.start(); };
  const off = (e) => { e.preventDefault(); touch[key] = false; el.classList.remove('on'); };
  el.addEventListener('pointerdown', on); el.addEventListener('pointerup', off); el.addEventListener('pointercancel', off); el.addEventListener('pointerleave', off);
}
holdBtn('btnPedal', 'pedal'); holdBtn('btnBrake', 'brake');
// swipe steering: drag left/right anywhere on the left half of the screen
const steerTouch = { id: null, x0: 0, v: 0 };
{
  const zone = $('steerZone'), base = $('steerBase'), knob = $('steerKnob');
  const R = 60;
  zone.addEventListener('pointerdown', (e) => {
    e.preventDefault(); audio.start();
    if (steerTouch.id !== null) return;
    steerTouch.id = e.pointerId; steerTouch.x0 = e.clientX; steerTouch.v = 0;
    try { zone.setPointerCapture(e.pointerId); } catch (_) {}
    base.style.left = e.clientX + 'px'; base.style.top = (e.clientY - zone.getBoundingClientRect().top) + 'px';
    knob.style.transform = 'translateX(0px)'; zone.classList.add('active');
  });
  zone.addEventListener('pointermove', (e) => {
    if (e.pointerId !== steerTouch.id) return;
    const dx = clamp(e.clientX - steerTouch.x0, -R, R);
    steerTouch.v = -dx / R;                       // + = left
    knob.style.transform = `translateX(${dx}px)`;
  });
  const end = (e) => { if (e.pointerId !== steerTouch.id) return; steerTouch.id = null; steerTouch.v = 0; zone.classList.remove('active'); };
  zone.addEventListener('pointerup', end); zone.addEventListener('pointercancel', end);
}
$('btnJump').addEventListener('pointerdown', (e) => { e.preventDefault(); jumpQueued = true; });
$('btnMute').addEventListener('click', toggleMute);
function toggleMute() { audio.setMuted(!audio.muted); $('btnMute').textContent = audio.muted ? '🔇' : '🔊'; }
let steerSmooth = 0;
function readPlayerInput(dt) {
  const L = keys.has('KeyA') || keys.has('ArrowLeft') ;
  const R = keys.has('KeyD') || keys.has('ArrowRight') ;
  const target = clamp((L ? 1 : 0) - (R ? 1 : 0) + steerTouch.v, -1, 1);      // + = left
  steerSmooth = lerp(steerSmooth, target, 1 - Math.exp(-dt * (target === 0 ? 10 : 6)));
  const c = player.ctrl;
  c.steer = steerSmooth;
  c.pedal = keys.has('KeyW') || keys.has('ArrowUp') || touch.pedal ? 1 : 0;
  c.brake = keys.has('KeyS') || keys.has('ArrowDown') || touch.brake ? 1 : 0;
  if (jumpQueued) { if (player.grounded) c.jump = true; jumpQueued = false; }
}

// ---------------- camera ----------------
const camState = { init: false, pos: new THREE.Vector3(), look: new THREE.Vector3(), shake: 0, fov: 64 };
function updateCamera(dt) {
  const r = riders[0].sim;
  const fwd = new THREE.Vector3(Math.sin(r.heading), 0, Math.cos(r.heading));
  const v = r.speed;
  // portrait phones: pull back, go higher and tilt down so the trail fills the tall screen instead of sky
  const pt = clamp((1 - camera.aspect) / 0.55, 0, 1);
  const dist = 3.7 + Math.min(1.5, v * 0.07) + 1.6 * pt, height = 2.35 + Math.min(0.6, v * 0.03) + 1.5 * pt;
  const target = r.pos.clone().addScaledVector(fwd, -dist); target.y = r.pos.y + height;
  const look = r.pos.clone().addScaledVector(fwd, 3 + v * 0.18 - 1.5 * pt); look.y = r.pos.y + 1.0 - 0.9 * pt;
  if (state === 'menu') {   // slow orbit on the start line
    const a = performance.now() * 0.00012;
    target.set(r.pos.x + Math.sin(a) * 9, r.pos.y + 3.2, r.pos.z + Math.cos(a) * 9);
    look.copy(r.pos); look.y += 1;
  }
  if (!camState.init) { camState.pos.copy(target); camState.look.copy(look); camState.init = true; }
  const k = 1 - Math.exp(-dt * (state === 'menu' ? 1.5 : 9));
  camState.pos.lerp(target, k); camState.look.lerp(look, 1 - Math.exp(-dt * 8));
  const gy = track.heightAt(camState.pos.x, camState.pos.z) + 0.9;
  if (camState.pos.y < gy) camState.pos.y = gy;
  camState.shake = Math.max(0, camState.shake - dt * 2.5);
  const sh = camState.shake * 0.12 + (r.rough && r.grounded ? Math.min(1, v / 12) * 0.03 : 0);
  camera.position.copy(camState.pos).add(new THREE.Vector3((Math.random() - 0.5) * sh, (Math.random() - 0.5) * sh, (Math.random() - 0.5) * sh));
  camera.lookAt(camState.look);
  camState.fov = lerp(camState.fov, 62 + Math.min(18, v * 0.75) + 16 * clamp((1 - camera.aspect) / 0.55, 0, 1), 1 - Math.exp(-dt * 2));
  camera.fov = camState.fov; camera.updateProjectionMatrix();
}

// ---------------- rider visuals ----------------
const surfColor = { snow: new THREE.Color(0.8, 0.83, 0.88), dirt: new THREE.Color(0.36, 0.28, 0.2), rock: new THREE.Color(0.55, 0.53, 0.5), grass: new THREE.Color(0.4, 0.45, 0.25) };
function updateVisual(r, dt) {
  const s = r.sim;
  r.root.position.copy(s.pos);
  const t = r.tilt;
  if (s.crashT > 0) {
    t.rotation.x += s.crashSpin.x * dt * (s.crashT / 1.8); t.rotation.z += s.crashSpin.z * dt * (s.crashT / 1.8);
    t.rotation.y = s.heading;
  } else {
    t.rotation.y = s.heading;
    t.rotation.x = lerp(t.rotation.x, s.pitch, 1 - Math.exp(-dt * 12));
    t.rotation.z = lerp(t.rotation.z, -s.lean, 1 - Math.exp(-dt * 10));
  }
  // animation weights
  const w = r.w, k = 1 - Math.exp(-dt * 8);
  const air = !s.grounded && s.airT > 0.12 && s.crashT <= 0 ? 1 : 0;
  const pedal = s.pedaling && !air ? 1 : 0;
  const crouch = air ? 0 : clamp(Math.max(s.compress, s.braking ? 0.45 : 0, s.tucking ? 1 : 0), 0, 1) * (1 - pedal);
  w.Air = lerp(w.Air, air, k); w.Pedal = lerp(w.Pedal, pedal, k); w.Crouch = lerp(w.Crouch, crouch, k);
  w.Ride = Math.max(0, 1 - w.Air - w.Pedal - w.Crouch);
  for (const n in w) r.acts[n].setEffectiveWeight(w[n]);
  r.rideT += dt;
  r.acts.Ride.time = r.rideT % r.acts.Ride.getClip().duration;
  r.acts.Pedal.time = s.crank * r.acts.Pedal.getClip().duration;
  r.acts.Crouch.time = 0; r.acts.Air.time = 0;
  r.mixer.update(0);
  placeSkis(r.kit, r.tilt, r.limbs, r.rest, pedal ? s.crank : -1);
  // spray
  const near = r.sim.pos.distanceToSquared(camera.position) < 60 * 60;
  if (near && s.grounded && s.speed > 5 && s.crashT <= 0 && Math.random() < (HI ? 0.9 : 0.5)) {
    const back = -0.5, hx = s.pos.x + Math.sin(s.heading) * back, hz = s.pos.z + Math.cos(s.heading) * back;
    // snow spray: a fan off the edges when carving or ploughing, a light trail when gliding
    const carve = Math.min(1, Math.abs(s.yawRate) * s.speed / 14);
    const n = s.braking ? 5 : 1 + Math.round(carve * 4);
    const side = Math.sign(s.yawRate || 1), sx = Math.cos(s.heading) * side, sz = -Math.sin(s.heading) * side;
    particles.emit(hx, s.pos.y + 0.08, hz, -Math.sin(s.heading) * s.speed * 0.25 - sx * carve * 3, 0.8 + carve, -Math.cos(s.heading) * s.speed * 0.25 - sz * carve * 3, surfColor.snow, n, 0.6);
  }
  // riders always stay visible: contact is physical (see separate() in physics.js)
  r.root.visible = true;
  if (r.tag) r.tag.visible = state !== 'menu' && r.root.visible && s.pos.distanceToSquared(camera.position) > 49 && s.pos.distanceToSquared(player.pos) < 70 * 70;
}

// ---------------- HUD ----------------
const fmt = (t) => { const m = Math.floor(t / 60), s = t - m * 60; return `${m}:${s < 10 ? '0' : ''}${s.toFixed(2)}`; };
let toastT = 0;
function toast(msg, secs = 1.6, big = false) { const el = $('toast'); el.textContent = msg; el.classList.toggle('big', big); el.classList.add('show'); toastT = secs; }
function standings() {
  return riders.map((r) => r.sim).slice().sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1; if (b.finished) return 1;
    return b.lastGoodS - a.lastGoodS;
  });
}
const dots = [];
function buildProgressDots() {
  const bar = $('progress');
  riders.forEach((r, i) => { const d = document.createElement('div'); d.className = 'dot' + (r.def.player ? ' me' : ''); d.title = r.def.name; bar.appendChild(d); dots[i] = d; });
}
let lastPos = 0;
function updateHUD(dt) {
  if (toastT > 0) { toastT -= dt; if (toastT <= 0) $('toast').classList.remove('show'); }
  if (!player) return;
  const order = standings();
  const pos = order.indexOf(player) + 1;
  $('pos').textContent = pos; $('posOf').textContent = `/${riders.length}`;
  if (state === 'race' && lastPos && pos < lastPos) audio.whoosh(0.4);
  lastPos = pos;
  $('time').textContent = fmt(state === 'race' || state === 'results' ? (player.finished ? player.finishTime : raceTime) : 0);
  $('speed').textContent = Math.round(player.speed * 3.6);
  const frac = (s) => clamp((s - track.start) / (track.finish - track.start), 0, 1);
  riders.forEach((r, i) => { dots[i].style.left = `${frac(r.sim.lastGoodS) * 100}%`; });
  $('cpTxt').textContent = `CP ${Math.min(player.nextCp, track.checkpoints.length)}/${track.checkpoints.length}`;
}

// ---------------- events from sims ----------------
function handleEvents(r) {
  for (const e of r.sim.events) {
    const isP = r.sim === player;
    if (e === 'crash') { if (isP) { audio.crash(); toast('CRASH! 💥', 1.4, true); camState.shake = 1; } }
    else if (e === 'oob') { if (isP) toast('Back on the trail!', 1.4); }
    else if (e === 'jump') { if (isP) audio.jump(); }
    else if (e === 'finish') {
      results.push({ name: r.def.name, time: r.sim.finishTime, player: isP });
      if (isP) finishPlayer();
    } else if (e.type === 'land') { if (isP) { audio.land(e.vn); camState.shake = Math.min(1, e.vn / 9); if (e.boost) audio.whoosh(0.5); if (e.air > 0.6 || e.boost) toast(e.boost ? `Air ${e.air.toFixed(1)}s ✨ Boost!` : `Air ${e.air.toFixed(1)}s ✨`, 1.2); } }
    else if (e.type === 'cp') {
      if (isP) {
        audio.chime();
        // split versus the leader at this checkpoint
        const leaderTimes = riders.map((x) => x.sim.cpTimes[e.index]).filter((x) => x !== undefined);
        const best = Math.min(...leaderTimes);
        const diff = raceTime - best;
        toast(`Checkpoint ${e.index + 1}  ${diff <= 0.001 ? 'P1!' : '+' + diff.toFixed(2) + 's'}`, 2);
        audio.setLayers(Math.min(3, 1 + Math.floor((e.index + 1) / 2)));
      }
    }
  }
}
// Finished races wait here until the player saves them to Sui testnet from the Rewards tab of the site.
function logRun(won) {
  if (new URLSearchParams(location.search).has('auto')) return; // autopilot test runs are not real races
  try {
    const runs = JSON.parse(localStorage.getItem('psgRuns') || '[]');
    runs.push({ g: 'ski', ms: Math.round(player.finishTime * 1000), won, at: Date.now() });
    localStorage.setItem('psgRuns', JSON.stringify(runs.slice(-60)));
  } catch (e) { /* storage blocked: the race still counts locally */ }
}
function finishPlayer() {
  const order = standings(); const pos = order.indexOf(player) + 1;
  audio.fanfare(pos === 1);
  toast(pos === 1 ? 'YOU WIN! 🏆' : `Finished P${pos}`, 3, true);
  const best = parseFloat(localStorage.getItem('lofiSkiBest') || '0');
  if (!best || player.finishTime < best) { localStorage.setItem('lofiSkiBest', player.finishTime.toFixed(2)); }
  logRun(pos === 1);
  setTimeout(showResults, 3500);
}
function showResults() {
  state = 'results';
  // riders still on course get an estimated time
  const order = standings();
  const rows = order.map((s, i) => {
    const t = s.finished ? s.finishTime : raceTime + (track.finish - s.lastGoodS) / Math.max(8, s.speed);
    return `<tr class="${s === player ? 'me' : ''}"><td>${i + 1}</td><td>${s.name}</td><td>${s.finished ? fmt(t) : '~' + fmt(t)}</td></tr>`;
  }).join('');
  $('resTable').innerHTML = rows;
  const best = parseFloat(localStorage.getItem('lofiSkiBest') || '0');
  $('resBest').textContent = best ? `Your best: ${fmt(best)}` : '';
  $('results').classList.remove('hidden');
}

// ---------------- adaptive quality ----------------
let fpsAcc = 0, fpsN = 0, fpsT = 0;
// effect tiers dropped (in order) when resolution alone cannot hold the frame rate
let tier = 0;
const TIERS = [
  () => { post.rays.enabled = false; },
  () => { setLakeOff(true); },
  () => { post.bloom.enabled = false; },
  () => { shadowEvery = 3; },
];
let shadowEvery = HI ? 1 : 2, shadowTick = 0;
let fpsLast = performance.now(), slowN = 0;
function adapt() {   // measured on the wall clock (the sim dt is clamped and would hide slow frames)
  const now = performance.now(), rdt = (now - fpsLast) / 1000; fpsLast = now;
  fpsAcc += rdt; fpsN++; fpsT += rdt;
  if (fpsT < 1.5) return;
  const fps = fpsN / fpsAcc; fpsAcc = 0; fpsN = 0; fpsT = 0;
  if (params.has('fps')) $('fps').textContent = `${fps.toFixed(0)} fps • x${pixelRatio.toFixed(2)} • tier ${tier} • ${renderer.info.render.calls} calls • ${(renderer.info.render.triangles / 1000).toFixed(0)}k tris`;
  if (state !== 'race' && state !== 'countdown') return;
  // resizing the canvas and render targets can flash a frame, so resolution only ever steps down during a
  // race, and only after two slow readings in a row (no up/down oscillation)
  const setPR = (p) => { pixelRatio = p; renderer.setPixelRatio(p); post.setPixelRatio(p); };
  slowN = fps < 52 ? slowN + 1 : 0;
  if (slowN >= 2) {
    slowN = 0;
    if (pixelRatio > PR_MIN + 0.01) setPR(Math.max(PR_MIN, pixelRatio - (fps < 40 ? 0.25 : 0.15)));
    else if (tier < TIERS.length) TIERS[tier++]();
  }
}

// ---------------- main loop ----------------
let last = performance.now(), T = 0;
function frame(dtIn, render = true) {
  const dt = Math.min(0.05, dtIn);
  T += dt;
  if (player) {
    if (state === 'countdown') {
      countdown -= dt;
      const c = Math.ceil(countdown);
      if (c !== lastCount && c > 0) { lastCount = c; toast(String(c), 0.9, true); audio.beep(660, 0.2); }
      if (countdown <= 0) { state = 'race'; toast('GO!', 1, true); audio.beep(1320, 0.45, 0.3); riders.forEach((r) => (r.sim.frozen = false)); }
    }
    if (state === 'race' || state === 'results') {
      raceTime += state === 'race' ? dt : 0;
      readPlayerInput(dt);
      for (const r of riders) if (!r.def.player || params.has('auto')) driveAI(r.sim, dt, r.def.player ? null : player, raceTime);
      // fixed sub-steps for stable physics
      const sub = Math.ceil(dt / 0.012), h = dt / sub;
      for (let k = 0; k < sub; k++) { for (const r of riders) r.sim.step(h, raceTime); separate(riders.map((r) => r.sim), h); for (const r of riders) handleEvents(r); }
      // end the race for everyone when all finished or 25 s after the player
      if (state === 'race' && player.finished && riders.every((r) => r.sim.finished)) { /* results shown by timer */ }
    } else for (const r of riders) r.sim.step(dt, 0);
    if (!render) { updateCamera(dt); return; }
    for (const r of riders) updateVisual(r, dt);
    updateCamera(dt);
    scenery.update(dt, T);
    const snowAmt = 0.55 + 0.45 * smoothstep(150, 230, camera.position.y);
    particles.update(dt, camera.position, snowAmt);
    scatter.update(camera.position);
    if (crowd) crowd.update(dt, camera.position, riders.map((r) => r.sim.pos));
    lake.update(dt, T, { dir: sky.sunDir, color: sky.sunColor }, scene.fog);
    audio.update(dt, { speed: player.speed, grounded: player.grounded, crashed: player.crashT > 0, surface: player.surface, pedaling: player.pedaling, braking: player.braking, elev: player.pos.y, rough: player.rough });
    updateHUD(dt);
  }
  renderer.info.reset();
  sky.sky.position.copy(camera.position);
  // low quality: refresh the sun's shadow map every other frame (every third once tier 4 kicks in)
  renderer.shadowMap.autoUpdate = false;
  // the shadow camera only moves on frames that re-render the shadow map, so stale maps never shift (flicker)
  if (++shadowTick >= shadowEvery) { shadowTick = 0; renderer.shadowMap.needsUpdate = true; sky.follow(camera.position); }
  post.render(T);
  adapt(dt);
}
window.__game = { render: () => post.render(T), post, audio, placeSkisFor: (i, ph) => placeSkis(riders[i].kit, riders[i].tilt, riders[i].limbs, riders[i].rest, ph), get crowd() { return crowd; }, track, riders, get player() { return player; }, camera, renderer, scene, get state() { return state; }, step: (dt) => frame(dt), sim: (dt, n) => { for (let i = 0; i < n; i++) frame(dt, false); }, start: () => { $('start').classList.add('hidden'); startCountdown(); } };
if (!params.has('manual')) renderer.setAnimationLoop((t) => { frame((t - last) / 1000); last = t; });

addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); post.setSize(innerWidth, innerHeight); });

// ---------------- UI wiring ----------------
$('play').addEventListener('click', () => {
  audio.start();
  $('start').classList.add('hidden'); $('hud').classList.remove('hidden');
  if (MOBILE) { try { document.documentElement.requestFullscreen?.(); } catch (e) {} }
  startCountdown();
  toast(MOBILE ? '◀ ▶ steer • PUSH/TUCK • BRAKE • JUMP' : 'A/D steer • W push / tuck • S snowplough • Space jump', 3);
});
$('again').addEventListener('click', () => { resetRace(); startCountdown(); });
load().then(() => {
  buildProgressDots();
  const best = parseFloat(localStorage.getItem('lofiSkiBest') || '0');
  if (best) $('bestTxt').textContent = `Best time: ${fmt(best)}`;
  $('play').disabled = false; $('play').textContent = 'RACE';
}).catch((e) => { console.error(e); $('play').textContent = 'Failed to load 😢'; });
