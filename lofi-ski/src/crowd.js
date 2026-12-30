// Spectators: small groups of people standing beside the course at random spots. They idle, and cheer
// while riders go past.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { HALF_W } from './track.js';

const SKIN = [0xf3cfb3, 0xe0ac8a, 0xc68e6a, 0xa8714f, 0x8d5a3b, 0xf1c7a5];
const MODELS = ['Casual_Female', 'Chef_Male', 'Cowboy_Male', 'Worker_Female', 'Suit_Male', 'Pirate_Female'];

function rngFrom(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// Deterministic spots beside the course (computed before scenery colliders are frozen).
export function crowdSpots(track, quality) {
  const hi = quality === 'high';
  const rng = rngFrom(9127);
  const groups = hi ? 18 : 10, spots = [];
  let tries = 0;
  while (spots.length < groups * 3 && tries++ < groups * 40) {
    if (spots.length >= groups * 3) break;
    const i = Math.floor(40 + rng() * (track.N - 80));
    const side = rng() < 0.5 ? -1 : 1;
    const th = track.TH[i], nx = Math.cos(th) * side, nz = -Math.sin(th) * side;
    const n = hi ? 2 + Math.floor(rng() * 3) : 1 + Math.floor(rng() * 3);
    const base = HALF_W + 1.8 + rng() * 2.2;
    const group = [];
    for (let k = 0; k < n; k++) {
      const along = (k - (n - 1) / 2) * (0.9 + rng() * 0.4);
      const u = base + (rng() - 0.5) * 0.9;
      const x = track.X[i] + nx * u + Math.sin(th) * along, z = track.Z[i] + nz * u + Math.cos(th) * along;
      if (track.inLake(x, z, 1.2)) { group.length = 0; break; }
      const q = track.nearest(x, z);
      if (q.d < HALF_W + 1.2) { group.length = 0; break; }      // keep off the trail (other stretches too)
      const y = track.heightAt(x, z);
      const e = 0.6, slope = Math.hypot(track.heightAt(x + e, z) - track.heightAt(x - e, z), track.heightAt(x, z + e) - track.heightAt(x, z - e)) / (2 * e);
      if (slope > 0.7) { group.length = 0; break; }
      // face the trail, looking a little up-course
      const lx = track.X[Math.max(0, i - 6)], lz = track.Z[Math.max(0, i - 6)];
      group.push({ x, y, z, yaw: Math.atan2(lx - x, lz - z) + (rng() - 0.5) * 0.5, s: i });
    }
    // no two groups too close
    if (group.length && spots.every((p) => (p.x - group[0].x) ** 2 + (p.z - group[0].z) ** 2 > 30 * 30)) spots.push(...group);
  }
  return spots;
}

export async function createCrowd(scene, spots, quality) {
  const hi = quality === 'high';
  const names = hi ? MODELS : MODELS.slice(0, 3);
  const loader = new GLTFLoader();
  const models = await Promise.all(names.map((n) => loader.loadAsync(`assets/crowd/${n}.glb`).catch(() => null)));
  const ok = models.filter(Boolean);
  const people = [];
  if (!ok.length) return { update() {} };
  const rng = rngFrom(311);
  spots.forEach((sp, k) => {
    const g = ok[k % ok.length];
    const obj = cloneSkinned(g.scene);
    // the source models ship a near-black 'Skin' material: give everyone a real skin tone
    const tone = SKIN[Math.floor(rng() * SKIN.length)];
    obj.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = hi; o.receiveShadow = false;
      if (o.material.name === 'Skin') { o.material = o.material.clone(); o.material.color.setHex(tone); o.material.roughness = 0.7; }
    });
    const box = new THREE.Box3().setFromObject(obj), h = box.max.y - box.min.y || 1;
    const sc = (1.55 + rng() * 0.3) / h;
    obj.scale.setScalar(sc);
    obj.position.set(sp.x, sp.y - box.min.y * sc, sp.z);
    obj.rotation.y = sp.yaw;
    scene.add(obj);
    const mixer = new THREE.AnimationMixer(obj);
    const clip = (n) => g.animations.find((a) => a.name === n || a.name.endsWith(n));
    const idle = mixer.clipAction(clip('Idle')), cheer = clip('Victory') ? mixer.clipAction(clip('Victory')) : null;
    idle.play(); idle.time = rng() * idle.getClip().duration;
    if (cheer) { cheer.play(); cheer.setEffectiveWeight(0); cheer.timeScale = 0.9 + rng() * 0.3; }
    mixer.update(0.001);            // pose them right away (never a T-pose at a distance)
    people.push({ obj, mixer, idle, cheer, w: 0, x: sp.x, z: sp.z });
  });
  const ANIM = hi ? 140 : 100, SHOW = ANIM;   // only animated people are drawn
  return {
    people,
    // riders: array of positions; cheer when one is within 22 m
    update(dt, camPos, riderPos) {
      for (const p of people) {
        const dc = (p.x - camPos.x) ** 2 + (p.z - camPos.z) ** 2;
        p.obj.visible = dc < SHOW * SHOW;
        if (dc > ANIM * ANIM) continue;
        let near = false;
        for (const r of riderPos) if ((r.x - p.x) ** 2 + (r.z - p.z) ** 2 < 22 * 22) { near = true; break; }
        if (p.cheer) {
          p.w += ((near ? 1 : 0) - p.w) * Math.min(1, dt * 4);
          p.cheer.setEffectiveWeight(p.w); p.idle.setEffectiveWeight(1 - p.w);
        }
        p.mixer.update(dt);
      }
    },
  };
}
