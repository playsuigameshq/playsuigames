// Characters: Lofi (the player) and the NPC snowballers. Loads the GLBs, sets up an animation rig where the upper
// body can throw while the legs keep running, and holds each fighter's state.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { heightAt, resolveCircle } from './arena.js';
import { clamp, lerp } from './noise.js';

export const TEAM_COL = { blue: 0x29a8f6, red: 0xff5a4f };
export const MAX_HP = 3, MAX_AMMO = 5;
export const ROSTER = [
  { name: 'Lofi', team: 'blue', url: 'assets/lofi.glb', player: true, height: 1.8 },
  { name: 'Max', team: 'blue', url: 'assets/npc/Casual_Male.glb', skin: 0xe0ac8a, skill: 0.75 },
  { name: 'Rina', team: 'blue', url: 'assets/npc/Casual2_Female.glb', skin: 0xc68e6a, skill: 0.8 },
  { name: 'Dusty', team: 'red', url: 'assets/npc/Cowboy_Male.glb', skin: 0xf1c7a5, skill: 0.8 },
  { name: 'Coral', team: 'red', url: 'assets/npc/Pirate_Female.glb', skin: 0x8d5a3b, skill: 0.75 },
  { name: 'Bjorn', team: 'red', url: 'assets/npc/Viking_Male.glb', skin: 0xf3cfb3, skill: 0.85 },
];

// clip names per model family -> our names
const MAP_NPC = { Idle: 'Idle', Walk: 'Walk', Run: 'Run', Throw: 'SwordSlash', Scoop: 'PickUp', Hit: 'RecieveHit', Cheer: 'Victory', Sad: 'Defeat' };
const MAP_LOFI = { Idle: 'Idle', Walk: 'Walk', Run: 'Run', Throw: 'Throw', Scoop: 'Scoop', Hit: 'Hit', Cheer: 'Cheer', Sad: 'Hit' };
// throw timing (fraction of the clip): when the arm is cocked, and when the ball leaves the hand
const THROW_T = { lofi: { cock: 0.33, release: 0.5 }, npc: { cock: 0.3, release: 0.48 } };

const LOWER = /(thigh|shin|foot|toe|UpperLeg|LowerLeg|Hips|^Body$|^Bone$|Root|pelvis|DEF-spine$)/i;   // node names lose their dots in three.js
function boneOf(track) { const n = track.name; return n.slice(0, n.lastIndexOf('.')); }
function split(clip, keepLower) {
  const c = clip.clone();
  c.tracks = c.tracks.filter((t) => LOWER.test(boneOf(t)) === keepLower);
  c.name = clip.name + (keepLower ? '_lo' : '_up');
  return c;
}

export async function loadModels(onProgress) {
  const loader = new GLTFLoader();
  const urls = [...new Set(ROSTER.map((r) => r.url))];
  let n = 0;
  const out = {};
  await Promise.all(urls.map((u) => loader.loadAsync(u).then((g) => { out[u] = g; onProgress && onProgress(++n / urls.length); })));
  return out;
}

function nameTag(text, col) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64; const x = c.getContext('2d');
  x.fillStyle = 'rgba(12,18,32,0.6)'; x.beginPath(); x.roundRect(28, 8, 200, 48, 24); x.fill();
  x.fillStyle = '#' + col.toString(16).padStart(6, '0'); x.beginPath(); x.arc(56, 32, 9, 0, 7); x.fill();
  x.fillStyle = '#fff'; x.font = 'bold 28px system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, 138, 33);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthWrite: false, transparent: true, sizeAttenuation: false }));
  s.scale.set(0.13, 0.0325, 1);   // constant size on screen s.renderOrder = 5;
  return s;
}

export class Actor {
  constructor(def, gltf, scene, quality) {
    this.def = def; this.name = def.name; this.team = def.team; this.isPlayer = !!def.player;
    this.skill = def.skill ?? 1;
    const obj = cloneSkinned(gltf.scene);
    const hi = quality === 'high';
    obj.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = true; o.receiveShadow = hi; o.frustumCulled = false;
      if (o.material && o.material.name === 'Skin' && def.skin) { o.material = o.material.clone(); o.material.color.setHex(def.skin); o.material.roughness = 0.7; }
    });
    // normalise height
    const box = new THREE.Box3().setFromObject(obj), h = box.max.y - box.min.y || 1;
    const target = def.height || 1.62;
    obj.scale.setScalar(target / h);
    obj.position.y = -box.min.y * (target / h);
    this.height = target;
    this.root = new THREE.Group();      // world position + yaw
    this.body = new THREE.Group();      // knock-down tilt
    this.root.add(this.body); this.body.add(obj);
    scene.add(this.root);
    // team marker: a soft coloured disc under the feet
    const disc = new THREE.Mesh(new THREE.RingGeometry(0.32, 0.46, 28), new THREE.MeshBasicMaterial({ color: TEAM_COL[this.team], transparent: true, opacity: 0.7, depthWrite: false }));
    disc.rotation.x = -Math.PI / 2; disc.position.y = 0.03; this.root.add(disc); this.disc = disc;
    if (!this.isPlayer) { this.tag = nameTag(this.name, TEAM_COL[this.team]); this.tag.position.y = target + 0.45; this.root.add(this.tag); }
    // the ball held in the throwing hand
    this.hand = null;
    obj.traverse((o) => { if (o.isBone && !this.hand && /(hand|Fist|Wrist)[._]?R$/i.test(o.name)) this.hand = o; });
    this.heldBall = new THREE.Mesh(new THREE.IcosahedronGeometry(0.11, 2), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 }));
    this.heldBall.visible = false; scene.add(this.heldBall);

    // ---- animation ----
    const MAP = this.isPlayer ? MAP_LOFI : MAP_NPC;
    this.tt = this.isPlayer ? THROW_T.lofi : THROW_T.npc;
    const clip = (k) => gltf.animations.find((a) => a.name === MAP[k] || a.name.endsWith(MAP[k]));
    this.mixer = new THREE.AnimationMixer(obj);
    const act = (c, loop = true) => { const a = this.mixer.clipAction(c); a.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce); a.clampWhenFinished = !loop; a.enabled = true; a.setEffectiveWeight(0); a.play(); return a; };
    this.loco = {};
    for (const k of ['Idle', 'Walk', 'Run']) {
      const c = clip(k);
      this.loco[k] = { lo: act(split(c, true)), up: act(split(c, false)) };
    }
    this.throwClip = clip('Throw');
    this.throwAct = act(split(this.throwClip, false), false);
    this.full = {};
    for (const k of ['Scoop', 'Hit', 'Cheer', 'Sad']) { const c = clip(k); if (c) this.full[k] = act(c, k === 'Scoop' || k === 'Cheer' || k === 'Sad'); }
    this.w = { Idle: 1, Walk: 0, Run: 0 }; this.wThrow = 0; this.wFull = 0; this.fullName = null;

    this.reset(0, 0, 0);
  }
  reset(x, z, yaw) {
    this.pos = new THREE.Vector3(x, heightAt(x, z), z); this.vel = new THREE.Vector3();
    this.yaw = yaw; this.pitch = 0; this.hp = MAX_HP; this.ammo = MAX_AMMO;
    this.state = 'play';          // play | down
    this.downT = 0; this.invuln = 1.5; this.charge = 0; this.charging = false;
    this.throwT = -1; this.thrown = false; this.scooping = false; this.scoopT = 0; this.hitT = 0;
    this.vy = 0; this.grounded = true; this.moveSpeed = 0; this.flash = 0;
    this.body.rotation.set(0, 0, 0);
    this.root.visible = true;
  }
  get alive() { return this.state === 'play'; }
  eye() { return new THREE.Vector3(this.pos.x, this.pos.y + this.height * 0.9, this.pos.z); }
  chest() { return new THREE.Vector3(this.pos.x, this.pos.y + this.height * 0.62, this.pos.z); }

  // input: { mx, mz } world-space move wish (length <= 1), yaw (facing), wantCharge, wantScoop, jump
  update(dt, input, colliders, game) {
    this.invuln = Math.max(0, this.invuln - dt);
    this.hitT = Math.max(0, this.hitT - dt);
    this.flash = Math.max(0, this.flash - dt * 3);
    if (this.state === 'down') {
      this.downT -= dt;
      this.body.rotation.x = lerp(this.body.rotation.x, -Math.PI / 2 * 0.92, 1 - Math.exp(-dt * 10));
      if (this.downT <= 0) game.respawn(this);
      this.animate(dt, 0);
      return;
    }
    if (this.state === 'end') { this.animate(dt, 0); return; }
    // scooping: crouch and pack snow, can't move
    this.scooping = input.wantScoop && this.ammo < MAX_AMMO && this.throwT < 0 && this.grounded;
    if (this.scooping) {
      this.charging = false; this.charge = 0;
      this.scoopT += dt;
      if (this.scoopT > 0.55) { this.scoopT = 0; this.ammo++; game.onScoop(this); }
    } else this.scoopT = Math.max(0, this.scoopT - dt);
    // charging / throwing
    if (!this.scooping && this.throwT < 0) {
      if (input.wantCharge && this.ammo > 0) { this.charging = true; this.charge = Math.min(1, this.charge + dt / 0.85); }
      else if (this.charging) { this.charging = false; this.throwT = 0; this.thrown = false; }
    }
    if (this.throwT >= 0) {
      this.throwT += dt;
      const dur = this.throwClip.duration / 1.7;
      if (!this.thrown && this.throwT >= dur * (this.tt.release - this.tt.cock)) { this.thrown = true; this.ammo--; game.release(this, this.charge); this.charge = 0; }
      if (this.throwT >= dur * (1 - this.tt.cock)) this.throwT = -1;
    }
    // movement
    const slow = this.scooping ? 0 : this.charging ? 0.62 : this.hitT > 0 ? 0.5 : 1;
    const top = 4.6 * slow;
    const wantX = input.mx * top, wantZ = input.mz * top;
    const acc = this.grounded ? 14 : 3;
    this.vel.x += clamp(wantX - this.vel.x, -acc * dt, acc * dt);
    this.vel.z += clamp(wantZ - this.vel.z, -acc * dt, acc * dt);
    let nx = this.pos.x + this.vel.x * dt, nz = this.pos.z + this.vel.z * dt;
    [nx, nz] = resolveCircle(colliders, nx, nz, 0.38);
    this.vel.x = (nx - this.pos.x) / dt; this.vel.z = (nz - this.pos.z) / dt;
    this.pos.x = nx; this.pos.z = nz;
    const gy = heightAt(nx, nz);
    if (input.jump && this.grounded && !this.scooping) { this.vy = 5.2; this.grounded = false; }
    if (!this.grounded) { this.vy -= 16 * dt; this.pos.y += this.vy * dt; if (this.pos.y <= gy) { this.pos.y = gy; this.grounded = true; this.vy = 0; } }
    else this.pos.y = gy;
    // facing
    let dy = input.yaw - this.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    this.yaw += dy * (1 - Math.exp(-dt * (this.isPlayer ? 30 : 9)));
    this.moveSpeed = Math.hypot(this.vel.x, this.vel.z);
    this.animate(dt, this.moveSpeed);
  }

  animate(dt, speed) {
    const k = 1 - Math.exp(-dt * 10);
    const tw = { Idle: speed < 0.4 ? 1 : 0, Walk: speed >= 0.4 && speed < 3.2 ? 1 : 0, Run: speed >= 3.2 ? 1 : 0 };
    for (const n in tw) this.w[n] = lerp(this.w[n], tw[n], k);
    // walk/run playback follows ground speed
    this.loco.Walk.lo.timeScale = this.loco.Walk.up.timeScale = clamp(speed / 1.9, 0.6, 1.6);
    this.loco.Run.lo.timeScale = this.loco.Run.up.timeScale = clamp(speed / 4.4, 0.7, 1.4);
    // full-body overlay
    let want = null;
    if (this.state === 'down') want = 'Hit';
    else if (this.state === 'end') want = this.endAnim;
    else if (this.scooping) want = 'Scoop';
    else if (this.hitT > 0.25) want = 'Hit';
    if (want && this.full[want] && want !== this.fullName) {
      if (this.fullName && this.full[this.fullName]) this.full[this.fullName].setEffectiveWeight(0);
      this.fullName = want; const a = this.full[want]; a.reset(); a.play();
      if (want === 'Hit') { a.setLoop(THREE.LoopOnce); a.clampWhenFinished = true; }
    }
    this.wFull = lerp(this.wFull, want ? 1 : 0, 1 - Math.exp(-dt * 14));
    if (!want && this.wFull < 0.01) this.fullName = null;
    // upper-body throw
    const throwing = this.charging || this.throwT >= 0;
    this.wThrow = lerp(this.wThrow, throwing ? 1 : 0, 1 - Math.exp(-dt * 16));
    const d = this.throwClip.duration;
    if (this.charging) { this.throwAct.paused = true; this.throwAct.time = d * this.tt.cock * (0.4 + 0.6 * this.charge); }
    else if (this.throwT >= 0) { this.throwAct.paused = true; this.throwAct.time = Math.min(d * 0.999, d * this.tt.cock + this.throwT * 1.7); }
    const wf = this.wFull;
    for (const n in this.loco) {
      this.loco[n].lo.setEffectiveWeight(this.w[n] * (1 - wf));
      this.loco[n].up.setEffectiveWeight(this.w[n] * (1 - this.wThrow) * (1 - wf));
    }
    this.throwAct.setEffectiveWeight(this.wThrow * (1 - wf));
    if (this.fullName && this.full[this.fullName]) this.full[this.fullName].setEffectiveWeight(wf);
    this.mixer.update(dt);
    // place in the world
    this.root.position.copy(this.pos);
    this.root.rotation.y = this.yaw;
    if (this.state === 'play') this.body.rotation.x = lerp(this.body.rotation.x, 0, 1 - Math.exp(-dt * 8));
    // the ball in hand while winding up
    const holding = (this.charging || (this.throwT >= 0 && !this.thrown) || this.scooping && this.scoopT > 0.3) && this.hand;
    this.heldBall.visible = !!holding;
    if (holding) { this.hand.getWorldPosition(this.heldBall.position); }
    // blink when invulnerable after respawn
    this.root.visible = this.invuln > 0 && this.state === 'play' ? Math.floor(this.invuln * 10) % 2 === 0 : true;
  }

  handPos(out) {
    if (this.hand) return this.hand.getWorldPosition(out);
    return out.set(this.pos.x + Math.cos(this.yaw) * -0.3, this.pos.y + this.height * 0.85, this.pos.z + Math.sin(this.yaw) * 0.3);
  }
}
