// Lofi Snowball Fight: team Lofi (blue) vs team Red in a snowy arena. Third-person, PC + phone.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { buildArena, heightAt, BASE_Z, pointHits } from './arena.js';
import { ROSTER, Actor, loadModels, MAX_HP, MAX_AMMO, TEAM_COL } from './actors.js';
import { Brain, spawnPoint, throwSpeed, solveLaunch, arcClear } from './ai.js';
import { createSnowballs, createBursts, createSplats, createSnowfall, G } from './snowballs.js';
import { Sfx } from './audio.js';
import { clamp, lerp } from './noise.js';

const Q = new URLSearchParams(location.search);
const MOBILE = matchMedia('(pointer: coarse)').matches || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
const QUALITY = Q.get('q') || (MOBILE ? 'low' : 'high');
const HI = QUALITY === 'high';
const AUTO = Q.has('auto');                  // test hook: the player is driven by the AI too
const MATCH_TIME = 180, WIN_SCORE = 25;
if (MOBILE) document.body.classList.add('mobile');
const $ = (id) => document.getElementById(id);

// ---------- renderer / scene ----------
const renderer = new THREE.WebGLRenderer({ antialias: HI, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, HI ? 2 : 1.25));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.88;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
$('game').appendChild(renderer.domElement);

const scene = new THREE.Scene();
const SKY_TOP = new THREE.Color(0x6f9fd6), SKY_HOR = new THREE.Color(0xdbe7f3);
scene.fog = new THREE.FogExp2(0xd3e0ee, HI ? 0.0105 : 0.012);
{ // sky dome with a soft sun glow
  const g = new THREE.SphereGeometry(400, 32, 16);
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: SKY_TOP }, hor: { value: SKY_HOR }, sun: { value: new THREE.Vector3(-0.45, 0.42, -0.78).normalize() } },
    vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position.z = gl_Position.w; }',
    fragmentShader: `uniform vec3 top; uniform vec3 hor; uniform vec3 sun; varying vec3 vD;
      void main(){ float h = clamp(vD.y,0.0,1.0); vec3 c = mix(hor, top, pow(h,0.55));
        float s = max(dot(vD,sun),0.0); c += vec3(1.0,0.86,0.62)*(pow(s,40.0)*0.9 + pow(s,6.0)*0.18);
        gl_FragColor = vec4(c,1.0); }`,
  });
  const sky = new THREE.Mesh(g, m); sky.renderOrder = -1; scene.add(sky); scene.userData.sky = sky;
}
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.35;
const hemi = new THREE.HemisphereLight(0xcfe3ff, 0xe8eef7, 1.1); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff0dc, 2.4);
sun.position.set(-18, 26, -30); sun.castShadow = true;
const SM = sun.shadow; SM.mapSize.set(HI ? 2048 : 1024, HI ? 2048 : 1024);
Object.assign(SM.camera, { left: -36, right: 36, top: 28, bottom: -28, near: 5, far: 90 });
SM.bias = -0.0004; SM.normalBias = 0.03; SM.camera.updateProjectionMatrix();
scene.add(sun, sun.target);

const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.1, 500);
const arena = buildArena(scene, QUALITY);
const balls = createSnowballs(scene);
const bursts = createBursts(scene, QUALITY);
const splats = createSplats(scene);
const snowfall = createSnowfall(scene, QUALITY);
const sfx = new Sfx();

// trajectory preview for the player's throw
const AIM_N = 26;
const aimDots = new THREE.InstancedMesh(new THREE.SphereGeometry(0.075, 8, 6), new THREE.MeshBasicMaterial({ color: 0x3fb8ff, transparent: true, opacity: 0.9, depthWrite: false }), AIM_N);
aimDots.frustumCulled = false; aimDots.visible = false; scene.add(aimDots);
const aimRing = new THREE.Mesh(new THREE.RingGeometry(0.28, 0.4, 24), new THREE.MeshBasicMaterial({ color: 0x3fb8ff, transparent: true, opacity: 0.9, depthWrite: false }));
aimRing.rotation.x = -Math.PI / 2; aimRing.visible = false; scene.add(aimRing);

// ---------- game state ----------
const game = {
  state: 'menu',      // menu | countdown | play | end
  t: 0, clock: MATCH_TIME, score: { blue: 0, red: 0 }, actors: [], brains: new Map(), arena, balls,
  stats: { throws: 0, hits: 0, kos: 0, downs: 0 },
};
let player = null;

game.release = (a, charge) => {
  const from = a.handPos(new THREE.Vector3());
  let vel;
  if (a.isPlayer && !AUTO) vel = playerThrowVel(from, charge);
  else {
    const s = throwSpeed(charge);
    if (a.aimPoint) {
      const d = Math.hypot(a.aimPoint.x - from.x, a.aimPoint.z - from.z);
      vel = solveLaunch(from, a.aimPoint, s, new THREE.Vector3(), false);
      if (!arcClear(arena.colliders, from, vel, d - 0.6)) {           // a wall is in the way: lob it over
        const hv = solveLaunch(from, a.aimPoint, s, new THREE.Vector3(), true);
        if (arcClear(arena.colliders, from, hv, d - 0.6)) vel = hv;
      }
    } else vel = new THREE.Vector3(Math.sin(a.yaw) * s, 3, Math.cos(a.yaw) * s);
    a.aimPoint = null;
  }
  balls.throw(a, from, vel);
  sfx.throw(a.pos.distanceTo(camera.position), charge);
  if (a.isPlayer) game.stats.throws++;
};
game.onScoop = (a) => { if (a.isPlayer || a.pos.distanceTo(camera.position) < 8) sfx.scoop(); if (a.isPlayer) bump($('ammo')); };
game.respawn = (a) => {
  const k = game.actors.filter((o) => o.team === a.team).indexOf(a);
  const s = spawnPoint(a.team, k);
  a.reset(s.x, s.z, s.yaw);
  if (a.isPlayer) { aim.yaw = s.yaw; aim.pitch = -0.05; }
};

function onHit(a, ball, p) {
  if (a.invuln > 0 || game.state !== 'play') { bursts.burst(p, 14); return; }
  const by = ball.owner;
  a.hp--; a.hitT = 0.55; a.flash = 1;
  const v = ball.v; const l = Math.hypot(v.x, v.z) || 1;
  a.vel.x += v.x / l * 3.5; a.vel.z += v.z / l * 3.5;
  a.charging = false; a.charge = 0;
  game.score[by.team]++;
  bursts.burst(p, 34, 1, 1.3);
  sfx.hit(a.isPlayer);
  if (by.isPlayer) { game.stats.hits++; hitMarker(a.hp <= 0); }
  if (a.isPlayer) { damageFlash(); shake = 0.35; }
  if (a.hp <= 0) {
    a.state = 'down'; a.downT = 3; a.charging = false; a.throwT = -1; a.scooping = false;
    if (by.isPlayer) game.stats.kos++;
    if (a.isPlayer) game.stats.downs++;
    feed(by, a);
    sfx.ko(by.team === 'blue');
  }
  if (game.score[by.team] >= WIN_SCORE) endMatch();
}

// ---------- input ----------
const keys = new Set();
const aim = { yaw: 0, pitch: -0.05 };
const touch = { mx: 0, mz: 0, throw: false, scoop: false, jump: false };
let mouseDown = false, scoopKey = false, jumpPressed = false;
addEventListener('keydown', (e) => {
  keys.add(e.code);
  if (e.code === 'Space') { jumpPressed = true; e.preventDefault(); }
  if (e.code === 'KeyE' || e.code === 'KeyR' || e.code === 'ShiftLeft') scoopKey = true;
  if (e.code === 'KeyM') toggleMute();
  if (e.code === 'Escape' && game.state === 'play') {/* pointer lock releases by itself */}
});
addEventListener('keyup', (e) => { keys.delete(e.code); if (e.code === 'KeyE' || e.code === 'KeyR' || e.code === 'ShiftLeft') scoopKey = false; });
const cvs = renderer.domElement;
cvs.addEventListener('mousedown', (e) => {
  if (MOBILE || game.state === 'menu' || game.state === 'end') return;
  if (document.pointerLockElement !== cvs) { cvs.requestPointerLock?.(); return; }
  if (e.button === 0) mouseDown = true;
  if (e.button === 2) scoopKey = true;
});
addEventListener('mouseup', (e) => { if (e.button === 0) mouseDown = false; if (e.button === 2) scoopKey = false; });
addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('mousemove', (e) => {
  if (document.pointerLockElement !== cvs) return;
  aim.yaw -= e.movementX * 0.0024; aim.pitch = clamp(aim.pitch - e.movementY * 0.0022, -0.7, 0.55);
});
document.addEventListener('pointerlockchange', () => { $('lockHint').classList.toggle('hidden', document.pointerLockElement === cvs || MOBILE || game.state !== 'play'); if (document.pointerLockElement !== cvs) mouseDown = false; });

// touch: left half = move stick, right half = look; buttons for throw / scoop / jump
if (MOBILE) {
  const zone = $('moveZone'), base = $('stickBase'), knob = $('stickKnob');
  let mid = null, ox = 0, oy = 0;
  zone.addEventListener('pointerdown', (e) => { mid = e.pointerId; ox = e.clientX; oy = e.clientY; base.style.display = 'block'; base.style.left = ox + 'px'; base.style.top = oy + 'px'; knob.style.transform = 'translate(0,0)'; zone.classList.add('active'); zone.setPointerCapture(e.pointerId); });
  zone.addEventListener('pointermove', (e) => {
    if (e.pointerId !== mid) return;
    let dx = e.clientX - ox, dy = e.clientY - oy; const d = Math.hypot(dx, dy), R = 55;
    if (d > R) { dx = dx / d * R; dy = dy / d * R; }
    knob.style.transform = `translate(${dx}px,${dy}px)`;
    touch.mx = dx / R; touch.mz = dy / R;
  });
  const endMove = (e) => { if (e.pointerId !== mid) return; mid = null; touch.mx = touch.mz = 0; base.style.display = 'none'; zone.classList.remove('active'); };
  zone.addEventListener('pointerup', endMove); zone.addEventListener('pointercancel', endMove);
  const look = $('lookZone'); const lp = new Map();
  look.addEventListener('pointerdown', (e) => { lp.set(e.pointerId, [e.clientX, e.clientY]); look.setPointerCapture(e.pointerId); });
  look.addEventListener('pointermove', (e) => {
    const p = lp.get(e.pointerId); if (!p) return;
    const k = 0.0062 * (520 / Math.max(360, Math.min(innerWidth, innerHeight)));
    aim.yaw -= (e.clientX - p[0]) * k; aim.pitch = clamp(aim.pitch - (e.clientY - p[1]) * k * 0.8, -0.7, 0.55);
    p[0] = e.clientX; p[1] = e.clientY;
  });
  const endLook = (e) => lp.delete(e.pointerId);
  look.addEventListener('pointerup', endLook); look.addEventListener('pointercancel', endLook);
  // buttons also steer the camera while held (drag on the throw button = aim)
  const hold = (el, key) => {
    let pid = null, lx = 0, ly = 0;
    el.addEventListener('pointerdown', (e) => { pid = e.pointerId; lx = e.clientX; ly = e.clientY; touch[key] = true; el.classList.add('on'); el.setPointerCapture(e.pointerId); e.preventDefault(); });
    el.addEventListener('pointermove', (e) => {
      if (e.pointerId !== pid || key !== 'throw') return;
      const k = 0.0062 * (520 / Math.max(360, Math.min(innerWidth, innerHeight)));
      aim.yaw -= (e.clientX - lx) * k; aim.pitch = clamp(aim.pitch - (e.clientY - ly) * k * 0.8, -0.7, 0.55); lx = e.clientX; ly = e.clientY;
    });
    const up = (e) => { if (e.pointerId !== pid) return; pid = null; touch[key] = false; el.classList.remove('on'); };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  };
  hold($('btnThrow'), 'throw'); hold($('btnScoop'), 'scoop');
  $('btnJump').addEventListener('pointerdown', (e) => { jumpPressed = true; e.preventDefault(); });
}

function playerInput() {
  const inp = { mx: 0, mz: 0, yaw: aim.yaw, wantCharge: false, wantScoop: false, jump: false };
  let fx = 0, fz = 0;
  if (MOBILE) { fx = touch.mx; fz = -touch.mz; }
  else {
    if (keys.has('KeyW') || keys.has('ArrowUp')) fz += 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) fz -= 1;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) fx -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) fx += 1;
  }
  const l = Math.hypot(fx, fz); if (l > 1) { fx /= l; fz /= l; }
  // camera-relative: forward = aim yaw
  const sy = Math.sin(aim.yaw), cy = Math.cos(aim.yaw);
  inp.mx = sy * fz - cy * fx; inp.mz = cy * fz + sy * fx;
  inp.wantCharge = touch.throw || (!MOBILE && mouseDown);
  inp.wantScoop = MOBILE ? touch.scoop : scoopKey;
  inp.jump = jumpPressed; jumpPressed = false;
  return inp;
}

// the player throws where the crosshair points: forward along the view, tilted up a little
const _f = new THREE.Vector3();
function playerThrowVel(from, charge) {
  const s = throwSpeed(charge), p = aim.pitch + 0.16 + 0.04 * (1 - charge);
  return new THREE.Vector3(Math.sin(aim.yaw) * Math.cos(p) * s, Math.sin(p) * s, Math.cos(aim.yaw) * Math.cos(p) * s);
}
// mild aim assist on phones: nudge the view towards an enemy close to the crosshair
function aimAssist(dt) {
  if (!MOBILE || !player.alive) return;
  let best = null, bd = 0.2;
  for (const e of game.actors) {
    if (e.team === player.team || !e.alive) continue;
    const a = Math.atan2(e.pos.x - player.pos.x, e.pos.z - player.pos.z);
    const d = Math.atan2(Math.sin(a - aim.yaw), Math.cos(a - aim.yaw));
    const dist = e.pos.distanceTo(player.pos);
    if (Math.abs(d) < bd && dist < 26) { bd = Math.abs(d); best = d; }
  }
  if (best !== null) aim.yaw += best * (1 - Math.exp(-dt * 2.2));
}

// ---------- camera ----------
let shake = 0;
const camPos = new THREE.Vector3(), camLook = new THREE.Vector3();
function updateCamera(dt, snap) {
  const portrait = clamp((1 - camera.aspect) / 0.55, 0, 1);
  const dist = 4.3 + portrait * 1.4, side = 0.75 - portrait * 0.4, up = 1.95 + portrait * 0.5;
  const p = player.pos, cy = Math.cos(aim.yaw), sy = Math.sin(aim.yaw);
  const pitch = aim.pitch;
  const target = new THREE.Vector3(
    p.x - sy * dist * Math.cos(pitch) - cy * side,
    p.y + up - Math.sin(pitch) * dist * 0.9,
    p.z - cy * dist * Math.cos(pitch) + sy * side);
  target.y = Math.max(target.y, heightAt(target.x, target.z) + 0.6);
  // keep the camera out of walls, snowmen and trees: pull it in towards the player's head
  const hx = p.x, hy = p.y + 1.6, hz = p.z;
  for (let i = 1; i <= 14; i++) {
    const t = i / 14, x = hx + (target.x - hx) * t, y = hy + (target.y - hy) * t, z = hz + (target.z - hz) * t;
    if (pointHits(arena.colliders, x, y, z, 0.3)) { const k = Math.max(0.12, t - 0.1); target.set(hx + (target.x - hx) * k, hy + (target.y - hy) * k, hz + (target.z - hz) * k); break; }
  }
  const look = new THREE.Vector3(p.x - cy * side * 0.9 + sy * 6, p.y + 1.55 + Math.sin(pitch) * 6, p.z + sy * side * 0.9 + cy * 6);
  const k = snap ? 1 : 1 - Math.exp(-dt * 18);
  camPos.lerp(target, k); camLook.lerp(look, snap ? 1 : 1 - Math.exp(-dt * 24));
  camera.position.copy(camPos);
  if (shake > 0) { shake = Math.max(0, shake - dt); camera.position.x += (Math.random() - 0.5) * shake * 0.3; camera.position.y += (Math.random() - 0.5) * shake * 0.3; }
  camera.fov = 60 + portrait * 14 + (player.charging ? -4 * player.charge : 0);
  camera.updateProjectionMatrix();
  camera.lookAt(camLook);
}

// ---------- HUD ----------
const hud = { score: { blue: -1, red: -1 }, hp: -1, ammo: -1 };
function bump(el) { el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); }
function hitMarker(ko) { const h = $('hitmark'); h.classList.toggle('ko', ko); bump(h); }
function damageFlash() { bump($('dmg')); }
function feed(by, who) {
  const li = document.createElement('div'); li.className = 'feedItem';
  const c = (a) => `<b style="color:#${TEAM_COL[a.team].toString(16).padStart(6, '0')}">${a.name}</b>`;
  li.innerHTML = `${c(by)} <span>❄</span> ${c(who)}`;
  $('feed').prepend(li); setTimeout(() => li.remove(), 4200);
  while ($('feed').children.length > 4) $('feed').lastChild.remove();
}
function toast(text, big = false, ms = 1100) {
  const t = $('toast'); t.textContent = text; t.classList.toggle('big', big); t.classList.add('show');
  clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('show'), ms);
}
function updateHud() {
  for (const tm of ['blue', 'red']) if (hud.score[tm] !== game.score[tm]) { hud.score[tm] = game.score[tm]; $('s_' + tm).textContent = game.score[tm]; bump($('s_' + tm)); }
  const m = Math.max(0, Math.ceil(game.clock)); $('clock').textContent = `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
  $('clock').classList.toggle('low', game.clock < 20 && game.state === 'play');
  if (hud.hp !== player.hp) { hud.hp = player.hp; $('hp').innerHTML = Array.from({ length: MAX_HP }, (_, i) => `<i class="${i < player.hp ? 'on' : ''}"></i>`).join(''); }
  if (hud.ammo !== player.ammo) { hud.ammo = player.ammo; $('ammo').innerHTML = Array.from({ length: MAX_AMMO }, (_, i) => `<i class="${i < player.ammo ? 'on' : ''}"></i>`).join(''); }
  const empty = player.ammo === 0 && player.alive && game.state === 'play';
  $('scoopHint').classList.toggle('hidden', !empty || player.scooping);
  $('charge').style.opacity = player.charging ? 1 : 0;
  $('chargeFill').style.width = (player.charge * 100).toFixed(0) + '%';
  $('down').classList.toggle('hidden', player.state !== 'down');
  if (player.state === 'down') $('downT').textContent = Math.ceil(player.downT);
  if (MOBILE) {
    $('btnScoop').classList.toggle('pulse', empty);
    $('btnThrow').classList.toggle('dim', player.ammo === 0);
  }
  // scoop progress ring
  $('scoopRing').style.opacity = player.scooping ? 1 : 0;
  $('scoopRing').style.setProperty('--p', (player.scoopT / 0.55 * 100).toFixed(0));
}

// trajectory preview while charging
const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _v = new THREE.Vector3();
function updateAimArc() {
  const show = player.charging && player.alive && !AUTO;
  aimDots.visible = aimRing.visible = show;
  if (!show) return;
  player.handPos(_p); _v.copy(playerThrowVel(_p, player.charge));
  let n = 0, landed = false; const dt = 0.045;
  for (let i = 0; i < 60 && n < AIM_N; i++) {
    _v.y -= G * dt; _p.addScaledVector(_v, dt);
    const gy = heightAt(_p.x, _p.z);
    if (_p.y < gy) { _p.y = gy + 0.03; landed = true; break; }
    if (i % 2 === 1) { _m.makeTranslation(_p.x, _p.y, _p.z); aimDots.setMatrixAt(n++, _m); }
  }
  for (let i = n; i < AIM_N; i++) { _m.makeScale(0, 0, 0); aimDots.setMatrixAt(i, _m); }
  aimDots.instanceMatrix.needsUpdate = true;
  aimRing.visible = landed; aimRing.position.copy(_p);
}

// ---------- match flow ----------
function setupTeams() {
  const idx = { blue: 0, red: 0 };
  for (const a of game.actors) { const s = spawnPoint(a.team, idx[a.team]++); a.reset(s.x, s.z, s.yaw); a.state = 'play'; a.invuln = 0; }
  balls.clear(); splats.clear();
  aim.yaw = 0; aim.pitch = -0.05;
  game.score.blue = game.score.red = 0; game.clock = MATCH_TIME;
  game.stats = { throws: 0, hits: 0, kos: 0, downs: 0 };
  for (const b of game.brains.values()) { b.goal = null; b.mode = 'attack'; b.waitT = 0.3 + Math.random() * 0.8; }
}
function startMatch() {
  sfx.start();
  setupTeams();
  $('start').classList.add('hidden'); $('end').classList.add('hidden'); $('hud').classList.remove('hidden');
  if (MOBILE) $('touch').classList.remove('hidden');
  else if (!AUTO) cvs.requestPointerLock?.();
  game.state = 'countdown'; game.cd = 3.5; lastCd = 4;
  updateCamera(0, true);
}
let lastCd = 4;
function endMatch() {
  if (game.state === 'end') return;
  game.state = 'end'; mouseDown = false; touch.throw = touch.scoop = false;
  if (document.pointerLockElement) document.exitPointerLock();
  const b = game.score.blue, r = game.score.red;
  const res = b > r ? 'win' : b < r ? 'lose' : 'draw';
  for (const a of game.actors) {
    a.state = 'end'; a.charging = false; a.throwT = -1; a.scooping = false; a.vel.set(0, 0, 0);
    a.endAnim = res === 'draw' ? 'Cheer' : (a.team === 'blue') === (res === 'win') ? 'Cheer' : 'Sad';
    if (a.endAnim === 'Sad' && !a.full.Sad) a.endAnim = null;
  }
  sfx.whistle(true); if (res === 'win') setTimeout(() => sfx.cheer(), 500);
  $('endTitle').textContent = res === 'win' ? 'Victory!' : res === 'lose' ? 'Defeat' : 'Draw';
  $('endTitle').className = res;
  $('endScore').innerHTML = `<b class="blue">${b}</b> <span>–</span> <b class="red">${r}</b>`;
  const st = game.stats, acc = st.throws ? Math.round(st.hits / st.throws * 100) : 0;
  $('endStats').innerHTML = `<div><b>${st.hits}</b><small>Hits</small></div><div><b>${st.kos}</b><small>Knockouts</small></div><div><b>${acc}%</b><small>Accuracy</small></div><div><b>${st.throws}</b><small>Throws</small></div>`;
  const best = +(localStorage.getItem('lofiSnowBest') || 0);
  if (st.hits > best) localStorage.setItem('lofiSnowBest', st.hits);
  $('endBest').textContent = `Best: ${Math.max(best, st.hits)} hits in a match`;
  setTimeout(() => { $('end').classList.remove('hidden'); $('touch').classList.add('hidden'); }, 1600);
}

// ---------- loop ----------
const events = [];
const _n = new THREE.Vector3();
function step(dt) {
  game.t += dt;
  if (game.state === 'countdown') {
    game.cd -= dt;
    const c = Math.ceil(game.cd);
    if (c !== lastCd && c > 0 && c <= 3) { lastCd = c; toast(String(c), true, 700); sfx.beep(false); }
    if (game.cd <= 0) { game.state = 'play'; toast('Fight!', true, 900); sfx.whistle(); }
  } else if (game.state === 'play') {
    game.clock -= dt;
    if (game.clock <= 0) { game.clock = 0; endMatch(); }
  }
  const live = game.state === 'play';
  for (const a of game.actors) {
    let inp;
    if (a.isPlayer && !AUTO) inp = live ? playerInput() : { mx: 0, mz: 0, yaw: aim.yaw, wantCharge: false, wantScoop: false, jump: false };
    else inp = game.brains.get(a).update(dt, game);
    if (!live && game.state !== 'end') { inp.mx = inp.mz = 0; inp.wantCharge = inp.wantScoop = false; }
    a.update(dt, inp, arena.colliders, game);
  }
  if (game.state === 'menu') aim.yaw += dt * 0.12;
  if (AUTO && player.alive) aim.yaw = lerp(aim.yaw, player.yaw, 1 - Math.exp(-dt * 6));
  if (live) aimAssist(dt);
  // fighters push each other apart
  for (let i = 0; i < game.actors.length; i++) for (let j = i + 1; j < game.actors.length; j++) {
    const a = game.actors[i], b = game.actors[j];
    if (!a.alive || !b.alive) continue;
    const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z, d = Math.hypot(dx, dz);
    if (d < 0.8 && d > 1e-4) { const o = (0.8 - d) / 2; a.pos.x -= dx / d * o; a.pos.z -= dz / d * o; b.pos.x += dx / d * o; b.pos.z += dz / d * o; }
  }
  events.length = 0;
  balls.update(dt, game.actors, arena.colliders, events);
  for (const e of events) {
    if (e.type === 'hit') onHit(e.actor, e.ball, e.pos);
    else {
      bursts.burst(e.pos, e.wall ? 18 : 12, e.wall ? 0.8 : 0.6);
      if (e.wall) _n.copy(e.ball.v).setY(0).normalize().negate(); else _n.set(0, 1, 0);
      splats.add(e.pos, _n);
      sfx.splat(e.pos.distanceTo(camera.position));
    }
  }
  bursts.update(dt);
  snowfall.update(dt, game.t, camera.position);
  // flags flutter
  for (const f of flags) { const p = f.geometry.attributes.position; for (let i = 0; i < p.count; i++) { const x = f.userData.x0[i]; p.setZ(i, Math.sin(game.t * 5 + x * 4) * 0.12 * (x + 0.6)); } p.needsUpdate = true; }
  updateCamera(dt, false);
  updateAimArc();
  updateHud();
  // shadow camera follows the player so shadows stay sharp near the action
  sun.target.position.set(player.pos.x * 0.5, 0, player.pos.z * 0.5); sun.position.set(sun.target.position.x - 18, 26, sun.target.position.z - 30);
}
const flags = [];
scene.traverse((o) => { if (o.userData.flag) { flags.push(o); const p = o.geometry.attributes.position; o.userData.x0 = Array.from({ length: p.count }, (_, i) => p.getX(i)); } });

function render() { renderer.render(scene, camera); }

let last = performance.now(), fpsAcc = 0, fpsN = 0, fpsT = 0;
const SHOW_FPS = Q.has('fps');
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (window.__freeze) return;            // test hook: hold the current frame
  if (game.state !== 'menu' || !Q.has('manual')) step(dt);
  render();
  if (SHOW_FPS) { fpsAcc += dt; fpsN++; if (now - fpsT > 500) { $('fps').textContent = Math.round(fpsN / fpsAcc) + ' fps'; fpsAcc = 0; fpsN = 0; fpsT = now; } }
}

addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });
function toggleMute() { sfx.setMuted(!sfx.muted); $('btnMute').textContent = sfx.muted ? '🔇' : '🔊'; }
$('btnMute').addEventListener('click', toggleMute);
$('play').addEventListener('click', startMatch);
$('again').addEventListener('click', startMatch);
$('lockHint').addEventListener('click', () => cvs.requestPointerLock?.());
$('keysTxt').textContent = MOBILE ? 'Left side: move · Right side: aim · Hold ❄ to charge, release to throw · Hold 🤲 to scoop snow'
  : 'WASD move · Mouse aim · Hold click to charge, release to throw · Hold E / right-click to scoop snow · Space jump';
{ const best = +(localStorage.getItem('lofiSnowBest') || 0); if (best) $('bestTxt').textContent = `Your best: ${best} hits in a match`; }

// ---------- boot ----------
(async () => {
  const models = await loadModels((f) => { $('loadbar').style.width = (f * 100).toFixed(0) + '%'; });
  for (const def of ROSTER) {
    const a = new Actor(def, models[def.url], scene, QUALITY);
    game.actors.push(a);
    if (a.isPlayer) player = a;
    if (!a.isPlayer || AUTO) game.brains.set(a, new Brain(a));
  }
  setupTeams();
  // menu view: a slow orbit-ish shot of the arena
  for (const a of game.actors) a.animate(0.016, 0);
  aim.yaw = 0.5; aim.pitch = -0.12;
  updateCamera(0, true);
  renderer.compile(scene, camera);
  $('loadtxt').textContent = 'Ready!'; $('play').disabled = false; $('play').textContent = 'PLAY';
  requestAnimationFrame(frame);
  window.__game = { game, step, render, camera, renderer, scene, player, aim, startMatch, endMatch, arena, balls, touch };
  if (AUTO) startMatch();
})().catch((e) => { console.error(e); $('loadtxt').textContent = 'Could not load the game: ' + e.message; });
