// Ski physics (arcade, terrain-following with real airtime) and AI skiers.
// ctrl.pedal = 'push': double-pole / skate when slow, aerodynamic tuck when fast. ctrl.brake = snowplough.
import * as THREE from 'three';
import { clamp, lerp } from './noise.js';
import { HALF_W } from './track.js';

const G = 9.81;
const tmpN = new THREE.Vector3(), tmpF = new THREE.Vector3();

export class Rider {
  constructor(track, colliders, { name, isPlayer = false, skill = 1, line = 0 } = {}) {
    this.track = track; this.colliders = colliders;
    this.name = name; this.isPlayer = isPlayer; this.skill = skill; this.line = line;
    this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3();
    this.heading = 0; this.yawRate = 0; this.lean = 0; this.pitch = 0;
    this.grounded = true; this.airT = 0; this.compress = 0; this.gvy = 0; this.lastGy = 0;
    this.crashT = 0; this.crashSpin = new THREE.Vector3(); this.oobT = 0;
    this.s = 0; this.lastGoodS = 0; this.u = 0; this.nextCp = 0; this.cpTimes = [];
    this.finished = false; this.finishTime = 0;
    this.crank = 0; this.pedaling = false; this.braking = false; this.tucking = false;
    this.ctrl = { steer: 0, pedal: 0, brake: 0, jump: false };
    this.surface = 'dirt'; this.rough = 0; this.speed = 0;
    this.events = [];   // 'land', 'crash', 'jump', 'cp', 'finish'
    this.frozen = true;
  }
  place(s, u) {
    const p = this.track.pointAt(s);
    this.pos.set(p.x + Math.cos(p.th) * u, 0, p.z - Math.sin(p.th) * u);
    this.pos.y = this.track.heightAt(this.pos.x, this.pos.z);
    this.heading = p.th; this.vel.set(0, 0, 0); this.grounded = true; this.airT = 0; this.gvy = 0; this.lastGy = this.pos.y;
    this.s = s; this.lastGoodS = s; this.crashT = 0; this.oobT = 0; this.lean = 0;
  }
  get v() { return this.speed; }

  step(dt, raceTime) {
    const T = this.track;
    this.events.length = 0;
    if (this.frozen) { this.pos.y = T.heightAt(this.pos.x, this.pos.z); this.speed = 0; return; }
    if (this.finished) { this.ctrl.pedal = 0; this.ctrl.brake = this.speed > 4 ? 0.6 : 0.2; this.ctrl.steer = this.autoSteer() * 0.9; }
    // ---- crashed: tumble, then respawn ----
    if (this.crashT > 0) {
      this.crashT -= dt;
      this.vel.multiplyScalar(Math.pow(0.15, dt));
      this.vel.y -= G * dt;
      this.pos.addScaledVector(this.vel, dt);
      const gy = T.heightAt(this.pos.x, this.pos.z);
      if (this.pos.y < gy) { this.pos.y = gy; this.vel.y = Math.abs(this.vel.y) * 0.25; }
      this.speed = this.vel.length();
      if (this.crashT <= 0) this.respawn();
      return;
    }
    const c = this.ctrl;
    const q = T.nearest(this.pos.x, this.pos.z);
    const onTrack = q.d !== Infinity && q.d < HALF_W + 0.3;
    if (q.d !== Infinity && Math.abs(q.s - this.lastGoodS) < 40) { this.s = q.s; this.u = q.u; if (onTrack) this.lastGoodS = Math.max(this.lastGoodS, q.s); }
    const elev = this.pos.y;
    this.rough = onTrack ? T.roughAt(this.s) : 1;
    this.surface = !onTrack ? 'powder' : this.rough ? 'moguls' : 'snow';

    if (this.grounded) {
      const nn = T.normalAt(this.pos.x, this.pos.z, 0.6); tmpN.set(nn[0], nn[1], nn[2]);
      tmpF.set(Math.sin(this.heading), 0, Math.cos(this.heading));
      tmpF.addScaledVector(tmpN, -tmpF.dot(tmpN)).normalize();
      let v = Math.max(0, this.vel.dot(tmpF));
      let a = -G * tmpF.y;                                      // gravity along the slope
      // poling pushes you along when slow; above ~9 m/s the same button folds you into a tuck
      this.pedaling = c.pedal > 0 && v < 9 && !this.finished;
      this.tucking = c.pedal > 0 && v >= 9 && !this.finished && Math.abs(c.steer) < 0.6;
      if (this.pedaling) a += Math.max(0.6, 4.2 - v * 0.4) * c.pedal;
      this.braking = c.brake > 0;
      if (this.braking) a -= 7.0 * c.brake * (v > 0.3 ? 1 : 0);
      const crr = !onTrack ? 0.07 : this.rough ? 0.04 : 0.02;                 // deep powder off-piste is slow
      a -= crr * G * tmpN.y * (v > 0.2 ? 1 : 0) + (this.tucking ? 0.0026 : 0.0042) * v * v;
      v = Math.max(0, v + a * dt);
      // steering: lateral grip limited, berms help
      const bank = T.bank(this.s);
      const bermBonus = onTrack ? clamp(Math.abs(bank) * 12, 0, 6) : -2.5;
      const latMax = 8.5 + bermBonus;
      const maxYaw = Math.min(2.1, latMax / Math.max(v, 3.5));
      let steer = c.steer;
      if (this.isPlayer && Math.abs(steer) < 0.05 && onTrack) steer += this.autoSteer() * 0.35;  // gentle assist
      const target = clamp(steer, -1, 1) * maxYaw;
      this.yawRate = lerp(this.yawRate, target, 1 - Math.exp(-dt * 7));
      this.heading += this.yawRate * dt;
      this.vel.copy(tmpF).multiplyScalar(v);
      // jump / bunny hop
      if (c.jump) { this.vel.addScaledVector(tmpN, 3.4); this.grounded = false; this.airT = 0; this.events.push('jump'); c.jump = false; }
      this.pos.addScaledVector(this.vel, dt);
      const gy = T.heightAt(this.pos.x, this.pos.z);
      // takeoff: if the ground falls away faster than gravity can pull the bike down (a lip), leave it
      const gvy = Math.abs(gy - this.lastGy) > 3 ? 0 : (gy - this.lastGy) / dt;
      if (this.grounded && !this.rough && this.gvy > 0.4 && (gvy - this.gvy) / dt < -G * 1.15 && v > 5) {
        this.grounded = false; this.airT = 0;
        const vy = Math.min(this.gvy, v * 0.7); this.vel.y = vy; this.pos.y = this.lastGy + vy * dt;
      } else if (this.grounded && this.pos.y > gy + 0.06 + v * 0.012) { this.grounded = false; this.airT = 0; }
      else if (this.grounded) { this.pos.y = gy; this.gvy = clamp(this.gvy * 0.3 + gvy * 0.7, -v, v * 0.8); this.lastGy = gy; }
      this.pitch = Math.asin(clamp(-tmpF.y, -1, 1));
      this.compress = Math.max(0, this.compress - dt * 2.5);
      // roughness shakes
      if (this.rough && v > 2) this.compress = Math.max(this.compress, 0.25 + Math.random() * 0.25);
      this.speed = v;
    } else {
      this.airT += dt;
      this.vel.y -= G * dt;
      this.vel.multiplyScalar(1 - (this.isPlayer ? 0.0009 : 0.0025) * this.vel.length() * dt);   // light air drag: a jump should not bleed speed
      this.heading += clamp(this.ctrl.steer, -1, 1) * 0.9 * dt;          // small air control
      // nose follows velocity in the air (auto-whip)
      const hs = Math.hypot(this.vel.x, this.vel.z);
      this.pitch = lerp(this.pitch, Math.atan2(-this.vel.y, hs), 1 - Math.exp(-dt * 3));
      this.pos.addScaledVector(this.vel, dt);
      const gy = T.heightAt(this.pos.x, this.pos.z);
      if (this.pos.y <= gy) {
        this.pos.y = gy;
        const nn = T.normalAt(this.pos.x, this.pos.z, 0.6); tmpN.set(nn[0], nn[1], nn[2]);
        const vn = -this.vel.dot(tmpN);
        const velYaw = Math.atan2(this.vel.x, this.vel.z);
        let mis = Math.abs(((this.heading - velYaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
        if (hs < 2) mis = 0;
        if (vn > 12.5 || (mis > 1.0 && hs > 6)) { this.crash(); return; }
        const vIn = this.vel.length();
        this.vel.addScaledVector(tmpN, vn);                           // remove normal component
        // keep the run's momentum: landing on a down-slope turns the fall into forward speed, like a real
        // ski / bike landing. Only a hard flat landing costs a little (max 10%).
        const vt = this.vel.length();
        const downhill = clamp(-(tmpN.x * this.vel.x + tmpN.z * this.vel.z) / Math.max(hs, 0.01) * 4, 0, 1);  // slope facing the way we fly
        const clean = this.isPlayer && this.airT > 0.4 && mis < 0.35 && vn < 9;                // landed straight and not too hard
        const keep = !this.isPlayer ? vt * (1 - clamp((vn - 3.5) / 14, 0, 0.35))   // AI riders: their speed plan is tuned for this
          : lerp(Math.max(hs, vt), vIn, 0.85 + 0.15 * downhill) * (1 - clamp((vn - 9) / 30, 0, 0.08))
          + (clean ? Math.min(2.5, 1 + this.airT * 1.2) : 0);                 // landing boost: a clean landing shoots you on faster
        if (vt > 0.01) this.vel.multiplyScalar(Math.min(keep, vIn + 2.5) / vt);
        this.heading = lerp(this.heading, this.heading - (((this.heading - velYaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI), 0.6);
        this.grounded = true; this.gvy = 0; this.lastGy = this.pos.y;
        this.compress = clamp(vn / 7, 0.2, 1);
        if (this.airT > 0.25) this.events.push({ type: 'land', vn, air: this.airT, boost: clean });
        this.airT = 0;
      }
      this.speed = this.vel.length();
    }
    // ---- lean ----
    const targetLean = clamp(Math.atan((this.speed * this.yawRate) / G), -0.75, 0.75);
    this.lean = lerp(this.lean, this.grounded ? targetLean : this.lean * 0.98, 1 - Math.exp(-dt * 6));
    // ---- crank ----
    if (this.pedaling) this.crank = (this.crank + dt * clamp(0.8 + this.speed * 0.09, 0.8, 2.0)) % 1;
    else if (this.crank > 0.001 && this.crank < 0.999) {
      // freewheel: settle cranks level (left forward) for the attack position
      this.crank = this.crank < 0.5 ? Math.max(0, this.crank - dt * 1.4) : Math.min(1, this.crank + dt * 1.4) % 1;
    }
    // ---- collisions with trees / boulders ----
    const near = this.colliders.query(this.pos.x, this.pos.z);
    for (const o of near) {
      const dx = this.pos.x - o.x, dz = this.pos.z - o.z, d = Math.hypot(dx, dz), r = o.r + 0.42;
      if (d < r && this.pos.y < T.heightAt(o.x, o.z) + o.r * 1.6 + 0.3) {
        if (this.speed > 7.5) { this.crash(); return; }
        const k = (r - d) / Math.max(d, 0.001);
        this.pos.x += dx * k; this.pos.z += dz * k;
        this.vel.multiplyScalar(0.35); this.speed *= 0.35;
      }
    }
    // ---- out of bounds ----
    if (q.d === Infinity || q.d > 24) { this.oobT += dt; if (this.oobT > 1.2) { this.respawn(); this.events.push('oob'); } }
    else this.oobT = 0;
    // ---- checkpoints / finish ----
    const cps = T.checkpoints;
    if (this.nextCp < cps.length && this.lastGoodS >= cps[this.nextCp]) {
      this.cpTimes.push(raceTime); this.events.push({ type: 'cp', index: this.nextCp }); this.nextCp++;
    }
    if (!this.finished && this.nextCp >= cps.length && this.lastGoodS >= T.finish) {
      this.finished = true; this.finishTime = raceTime; this.events.push('finish');
    }
  }
  autoSteer() {
    const T = this.track;
    const look = this.s + 4 + this.speed * 0.5;
    const p = T.pointAt(Math.min(look, T.length - 1));
    const tx = p.x + Math.cos(p.th) * this.line * 0.5, tz = p.z - Math.sin(p.th) * this.line * 0.5;
    const want = Math.atan2(tx - this.pos.x, tz - this.pos.z);
    const diff = ((want - this.heading + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    return clamp(diff * 2.4, -1, 1);
  }
  crash() {
    this.crashT = 1.8;
    this.vel.multiplyScalar(0.6); this.vel.y += 2.5;
    this.crashSpin.set((Math.random() - 0.5) * 8, (Math.random() - 0.5) * 4, (Math.random() - 0.5) * 10);
    this.events.push('crash');
  }
  respawn() {
    const s = Math.max(this.track.start, this.lastGoodS - 3);
    this.place(s, clamp(this.line * 0.5, -1.5, 1.5));
    this.vel.set(Math.sin(this.heading), 0, Math.cos(this.heading)).multiplyScalar(3);
    this.speed = 3;
  }
}

// spatial hash for static colliders
export function colliderGrid(list, cell = 8) {
  const map = new Map();
  for (const o of list) {
    const k = `${Math.floor(o.x / cell)},${Math.floor(o.z / cell)}`;
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(o);
  }
  const res = [];
  return {
    query(x, z) {
      res.length = 0;
      const cx = Math.floor(x / cell), cz = Math.floor(z / cell);
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
        const l = map.get(`${cx + a},${cz + b}`); if (l) for (const o of l) res.push(o);
      }
      return res;
    },
  };
}

// ---------------- AI ----------------
export function driveAI(r, dt, player, raceTime) {
  const T = r.track, c = r.ctrl;
  if (r.crashT > 0 || r.frozen) return;
  if (r.finished) return;
  // steering towards a look-ahead point on the rider's line
  const wobble = Math.sin(raceTime * 0.4 + r.line * 3) * 0.8;
  const look = r.s + 5 + r.speed * 0.55;
  const p = T.pointAt(Math.min(look, T.length - 1));
  const lat = clamp(r.line + wobble, -HALF_W + 1, HALF_W - 1);
  const tx = p.x + Math.cos(p.th) * lat, tz = p.z - Math.sin(p.th) * lat;
  const want = Math.atan2(tx - r.pos.x, tz - r.pos.z);
  const diff = ((want - r.heading + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  c.steer = clamp(diff * 2.6, -1, 1);
  // speed target from upcoming curvature
  let rubber = 0;
  if (player && !player.finished) {
    const gap = player.s - r.s;
    rubber = clamp(gap / 120, -0.08, 0.1);
  }
  const sk = r.skill + rubber;
  let vt = 21 * sk;
  for (let d = 4; d < 45; d += 3) {
    const k = Math.abs(T.curvAt(Math.min(r.s + d, T.length - 1)));
    if (k > 0.001) {
      const bank = Math.abs(T.bank(r.s + d));
      vt = Math.min(vt, Math.sqrt((7.6 + bank * 9) * sk / k) + d * 0.08);
    }
  }
  if (T.roughAt(r.s + 6)) vt = Math.min(vt, 13.5 * sk);
  for (const f of T.features) if (f.type === 'drop' && f.s0 - r.s > -2 && f.s0 - r.s < 35) vt = Math.min(vt, 10.5 * sk);
  c.pedal = r.speed < vt - 0.8 && r.speed < 15 ? 1 : 0;
  c.brake = r.speed > vt + 0.6 ? clamp((r.speed - vt) / 4, 0.2, 1) : 0;
}

// rider-vs-rider contact: each bike is a capsule along its heading. Touching riders push apart, trade
// momentum along the contact (the one riding into the other loses speed) and rub off speed while in contact.
const BIKE_HALF = 0.62, BIKE_R = 0.36;
function closestOnSegs(ax, az, bx, bz, cx, cz, dx, dz) {   // segments P(s)=A+s(B-A), Q(t)=C+t(D-C)
  const ux = bx - ax, uz = bz - az, vx = dx - cx, vz = dz - cz, wx = ax - cx, wz = az - cz;
  const a = ux * ux + uz * uz, b = ux * vx + uz * vz, c = vx * vx + vz * vz, d = ux * wx + uz * wz, e = vx * wx + vz * wz;
  const den = a * c - b * b;
  let s = den > 1e-6 ? Math.min(1, Math.max(0, (b * e - c * d) / den)) : 0;
  let t = (b * s + e) / c;
  if (t < 0) { t = 0; s = Math.min(1, Math.max(0, -d / a)); } else if (t > 1) { t = 1; s = Math.min(1, Math.max(0, (b - d) / a)); }
  return [ax + ux * s, az + uz * s, cx + vx * t, cz + vz * t];
}
export function separate(riders, h = 0.012) {
  for (let i = 0; i < riders.length; i++) for (let j = i + 1; j < riders.length; j++) {
    const a = riders[i], b = riders[j];
    if (a.crashT > 0 || b.crashT > 0 || a.frozen || b.frozen) continue;
    if (Math.abs(a.pos.y - b.pos.y) > 1.2) continue;
    if ((b.pos.x - a.pos.x) ** 2 + (b.pos.z - a.pos.z) ** 2 > 9) continue;
    const sa = Math.sin(a.heading) * BIKE_HALF, ca = Math.cos(a.heading) * BIKE_HALF;
    const sb = Math.sin(b.heading) * BIKE_HALF, cb = Math.cos(b.heading) * BIKE_HALF;
    const [px, pz, qx, qz] = closestOnSegs(a.pos.x - sa, a.pos.z - ca, a.pos.x + sa, a.pos.z + ca,
      b.pos.x - sb, b.pos.z - cb, b.pos.x + sb, b.pos.z + cb);
    let nx = qx - px, nz = qz - pz;
    const d = Math.hypot(nx, nz), min = 2 * BIKE_R;
    if (d >= min) continue;
    if (d < 1e-4) { nx = Math.cos(a.heading); nz = -Math.sin(a.heading); } else { nx /= d; nz /= d; }
    // Lofi the Yeti is the heavyweight: in a bump the NPC takes the whole push and loses the speed, Lofi rides on
    const wa = a.isPlayer ? 0 : b.isPlayer ? 1 : 0.5, wb = 1 - wa;
    const push = min - d;
    a.pos.x -= nx * push * wa; a.pos.z -= nz * push * wa; b.pos.x += nx * push * wb; b.pos.z += nz * push * wb;
    // momentum along the normal (a little bounce); the player's share is zero
    const vr = (b.vel.x - a.vel.x) * nx + (b.vel.z - a.vel.z) * nz;
    if (vr < 0) {
      const jn = -((a.isPlayer || b.isPlayer) ? 1 : 1.25) * vr;   // no bounce off Lofi: the NPC is simply shoved
      a.vel.x -= nx * jn * wa; a.vel.z -= nz * jn * wa; b.vel.x += nx * jn * wb; b.vel.z += nz * jn * wb;
    }
    // rubbing slows NPCs only
    const f = Math.exp(-0.9 * h);
    if (!a.isPlayer) { a.vel.x *= f; a.vel.z *= f; }
    if (!b.isPlayer) { b.vel.x *= f; b.vel.z *= f; }
  }
}
