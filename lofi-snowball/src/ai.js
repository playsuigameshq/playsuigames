// NPC snowballers: pick a target, use the forts for cover, lead their throws, dodge incoming balls and
// scoop more snow when they run dry.
import * as THREE from 'three';
import { clearLine, pointHits, heightAt, BASE_Z } from './arena.js';
import { clamp } from './noise.js';
import { G } from './snowballs.js';

export const throwSpeed = (charge) => 13 + 11 * charge;

// launch velocity to hit `to` from `from` at speed s (low arc); null when out of range
export function solveLaunch(from, to, s, out = new THREE.Vector3(), high = false) {
  const dx = to.x - from.x, dz = to.z - from.z, dy = to.y - from.y, d = Math.hypot(dx, dz);
  if (d < 0.01) return out.set(0, s, 0);
  const s2 = s * s, disc = s2 * s2 - G * (G * d * d + 2 * dy * s2);
  let th;
  if (disc < 0) th = Math.PI / 4;
  else th = Math.atan((s2 + (high ? 1 : -1) * Math.sqrt(disc)) / (G * d));
  const c = Math.cos(th);
  return out.set(dx / d * s * c, s * Math.sin(th), dz / d * s * c);
}

// does a throw with this launch velocity get past the walls for the first `dist` metres?
const _q = new THREE.Vector3(), _w = new THREE.Vector3();
export function arcClear(colliders, from, vel, dist) {
  _q.copy(from); _w.copy(vel); const h = 0.03;
  for (let i = 0; i < 80; i++) {
    _w.y -= G * h; _q.addScaledVector(_w, h);
    if (Math.hypot(_q.x - from.x, _q.z - from.z) > dist) return true;
    if (pointHits(colliders, _q.x, _q.y, _q.z, 0.1) || _q.y < heightAt(_q.x, _q.z)) return false;
  }
  return true;
}

export class Brain {
  constructor(actor) {
    this.a = actor; this.thinkT = Math.random() * 0.3; this.goal = null; this.target = null;
    this.strafe = Math.random() < 0.5 ? -1 : 1; this.strafeT = 0; this.chargeGoal = 0.5; this.dodgeT = 0; this.dodgeDir = 0;
    this.dodged = new WeakSet(); this.stuckT = 0; this.lastPos = new THREE.Vector3(); this.mode = 'attack'; this.waitT = 0.6 + Math.random();
    this.cool = 0;
    this.input = { mx: 0, mz: 0, yaw: actor.yaw, wantCharge: false, wantScoop: false, jump: false };
  }

  pickCover(game, from, threat, minD, maxD) {
    let best = null, bs = Infinity;
    for (const c of game.arena.cover) {
      const tx = threat.x - c.x, tz = threat.z - c.z, td = Math.hypot(tx, tz);
      if (td < minD || td > maxD) continue;
      const protect = (c.nx * tx + c.nz * tz) / td;          // wall between me and the threat?
      if (protect < 0.35) continue;
      if (game.actors.some((o) => o !== this.a && o.alive && (o.pos.x - c.x) ** 2 + (o.pos.z - c.z) ** 2 < 1.4)) continue;
      const travel = Math.hypot(c.x - from.x, c.z - from.z);
      const score = travel + (c.soft ? 2 : 0) - protect * 2 + Math.random() * 1.5;
      if (score < bs) { bs = score; best = c; }
    }
    return best;
  }

  update(dt, game) {
    const a = this.a, inp = this.input;
    inp.jump = false;
    if (!a.alive || game.state !== 'play') { inp.mx = inp.mz = 0; inp.wantCharge = inp.wantScoop = false; return inp; }
    this.waitT -= dt; this.cool -= dt;
    if (this.waitT > 0) { inp.mx = inp.mz = 0; return inp; }
    const enemies = game.actors.filter((o) => o.team !== a.team && o.alive);
    // ---- think ----
    this.thinkT -= dt;
    if (this.thinkT <= 0) {
      this.thinkT = 0.25 + Math.random() * 0.15;
      // target: nearest, strongly preferring ones in clear view; small bias towards the player so fights find you
      let best = null, bs = Infinity;
      for (const e of enemies) {
        const d = a.pos.distanceTo(e.pos);
        const vis = clearLine(game.arena.colliders, a.pos.x, a.pos.y + 1.5, a.pos.z, e.pos.x, e.pos.y + 1.2, e.pos.z);
        const s = d - (vis ? 7 : 0) - (e.isPlayer ? 2.5 : 0) + (e === this.target ? -2 : 0);
        if (s < bs) { bs = s; best = e; }
      }
      this.target = best;
      const t = this.target;
      if (!t) { this.mode = 'idle'; }
      else {
        const d = a.pos.distanceTo(t.pos);
        if (a.ammo === 0 || (a.ammo < 2 && d > 16)) {
          if (this.mode !== 'reload') { this.mode = 'reload'; this.goal = this.pickCover(game, a.pos, t.pos, 6, 40); }
        } else if (this.mode === 'reload' && a.ammo < Math.min(5, 3 + Math.round(this.a.skill * 2)) && d > 7) {
          // keep scooping until topped up enough
        } else {
          this.mode = 'attack';
          if (d > 19 || (!this.goal && d > 15) || Math.random() < 0.04) {
            const c = this.pickCover(game, a.pos, t.pos, 9, 17);
            if (c) this.goal = c; else this.goal = { x: (a.pos.x + t.pos.x) / 2, z: (a.pos.z + t.pos.z) / 2 };
          } else if (d < 6.5) {
            const ax = a.pos.x - t.pos.x, az = a.pos.z - t.pos.z, l = Math.hypot(ax, az) || 1;
            this.goal = { x: a.pos.x + ax / l * 4, z: a.pos.z + az / l * 4 };
          }
          this.chargeGoal = clamp((d - 8) / 15, 0.1, 1) * (0.85 + Math.random() * 0.3);
        }
      }
    }
    const t = this.target;
    // ---- move ----
    let mx = 0, mz = 0;
    if (this.goal) {
      const gx = this.goal.x - a.pos.x, gz = this.goal.z - a.pos.z, gd = Math.hypot(gx, gz);
      if (gd > 0.5) { mx = gx / gd; mz = gz / gd; } else if (this.mode !== 'reload') this.goal = null;
    }
    if (this.mode === 'attack' && !this.goal && t) {
      this.strafeT -= dt;
      if (this.strafeT <= 0) { this.strafeT = 0.8 + Math.random() * 1.6; this.strafe = Math.random() < 0.3 ? 0 : (Math.random() < 0.5 ? -1 : 1); }
      const tx = t.pos.x - a.pos.x, tz = t.pos.z - a.pos.z, l = Math.hypot(tx, tz) || 1;
      mx = -tz / l * this.strafe * 0.6; mz = tx / l * this.strafe * 0.6;
    }
    // dodge incoming balls
    this.dodgeT -= dt;
    if (this.dodgeT <= 0) {
      for (const b of game.balls.pool) {
        if (!b.live || b.owner.team === a.team || this.dodged.has(b)) continue;
        // closest approach in the next 0.7 s (ignoring gravity, good enough)
        const rx = a.pos.x - b.p.x, rz = a.pos.z - b.p.z, vv = b.v.x * b.v.x + b.v.z * b.v.z;
        const tt = clamp((rx * b.v.x + rz * b.v.z) / (vv || 1), 0, 0.7);
        const cx = b.p.x + b.v.x * tt - a.pos.x, cz = b.p.z + b.v.z * tt - a.pos.z;
        if (tt > 0.12 && cx * cx + cz * cz < 1.4) {
          this.dodged.add(b);
          if (Math.random() < 0.25 + a.skill * 0.45) {
            const l = Math.sqrt(vv) || 1;
            this.dodgeDir = Math.random() < 0.5 ? -1 : 1;
            this.dodgeVec = { x: -b.v.z / l * this.dodgeDir, z: b.v.x / l * this.dodgeDir };
            this.dodgeT = 0.38; if (Math.random() < 0.2) inp.jump = true;
          }
          break;
        }
      }
    } else if (this.dodgeVec) { mx = this.dodgeVec.x; mz = this.dodgeVec.z; }
    // unstick
    if (Math.hypot(mx, mz) > 0.3 && a.pos.distanceTo(this.lastPos) < dt * 0.6) this.stuckT += dt; else this.stuckT = 0;
    this.lastPos.copy(a.pos);
    if (this.stuckT > 0.7) { this.stuckT = 0; const ang = Math.random() * 6.28; this.goal = { x: a.pos.x + Math.cos(ang) * 3, z: a.pos.z + Math.sin(ang) * 3 }; }
    inp.mx = mx; inp.mz = mz;
    // ---- scoop / charge / aim ----
    const atCover = this.mode === 'reload' && (!this.goal || Math.hypot(this.goal.x - a.pos.x, this.goal.z - a.pos.z) < 0.7);
    const enemyClose = t && a.pos.distanceTo(t.pos) < 7;
    inp.wantScoop = this.mode === 'reload' && (atCover || enemyClose || !this.goal) && this.dodgeT <= 0;
    if (inp.wantScoop) { inp.mx = inp.mz = 0; }
    if (this.mode === 'attack' && t && a.ammo > 0) {
      const d = a.pos.distanceTo(t.pos);
      if (d < 26) {
        if (!a.charging && a.throwT < 0 && this.cool <= 0) inp.wantCharge = true;
        if (a.charging && a.charge >= this.chargeGoal) {
          // aim: lead the target and add skill-based error
          const s = throwSpeed(a.charge), flight = d / (s * 0.85);
          const aim = t.chest().addScaledVector(t.vel, flight * (0.5 + 0.5 * a.skill));
          const err = (1 - a.skill) * 3.2 + 0.5 + d * 0.06;
          aim.x += (Math.random() - 0.5) * err; aim.z += (Math.random() - 0.5) * err; aim.y += (Math.random() - 0.5) * err * 0.4;
          a.aimPoint = aim;
          // lob over a wall if the straight line is blocked
          a.aimHigh = false;
          inp.wantCharge = false;
          this.cool = 0.5 + Math.random() * 1.1 + (1 - a.skill) * 1.2;
        }
      } else inp.wantCharge = false;
    } else inp.wantCharge = false;
    // face the target (or the way we're running)
    if (t && (inp.wantCharge || a.charging || a.throwT >= 0 || Math.hypot(mx, mz) < 0.3 || this.mode === 'attack')) inp.yaw = Math.atan2(t.pos.x - a.pos.x, t.pos.z - a.pos.z);
    else if (Math.hypot(mx, mz) > 0.3) inp.yaw = Math.atan2(mx, mz);
    return inp;
  }
}

export function spawnPoint(team, k) {
  const side = team === 'blue' ? -1 : 1;
  return { x: (k - 1) * 2.2 + (Math.random() - 0.5) * 0.8, z: side * (BASE_Z + (Math.random() - 0.5) * 1.2), yaw: side < 0 ? 0 : Math.PI };
}
