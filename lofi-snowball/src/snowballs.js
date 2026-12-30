// Snowball projectiles (pooled), splat bursts and falling snow.
import * as THREE from 'three';
import { heightAt, pointHits } from './arena.js';

export const G = 15;            // gravity for snowballs (a bit floatier than real, reads better)
const R = 0.11;

export function createSnowballs(scene) {
  const geo = new THREE.IcosahedronGeometry(R, 2);
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55, emissive: 0xbfd8ff, emissiveIntensity: 0.08 });
  const pool = [];
  for (let i = 0; i < 40; i++) {
    const m = new THREE.Mesh(geo, mat); m.castShadow = true; m.visible = false; scene.add(m);
    pool.push({ m, live: false, p: new THREE.Vector3(), v: new THREE.Vector3(), owner: null, t: 0 });
  }
  return {
    pool,
    throw(owner, from, vel) {
      const b = pool.find((x) => !x.live) || pool[0];
      b.live = true; b.owner = owner; b.t = 0; b.p.copy(from); b.v.copy(vel); b.m.visible = true; b.m.position.copy(from);
      return b;
    },
    // returns events: {type:'hit', ball, actor} | {type:'splat', ball, pos, normalUp}
    update(dt, actors, colliders, events) {
      for (const b of pool) {
        if (!b.live) continue;
        b.t += dt;
        const steps = 3, h = dt / steps;
        for (let s = 0; s < steps && b.live; s++) {
          b.v.y -= G * h;
          b.p.addScaledVector(b.v, h);
          // characters (capsule from feet+0.25 to head)
          for (const a of actors) {
            if (!a.alive || a === b.owner || a.team === b.owner.team) continue;
            const dx = b.p.x - a.pos.x, dz = b.p.z - a.pos.z;
            const y0 = a.pos.y + 0.25, y1 = a.pos.y + a.height - 0.15;
            const cy = Math.max(y0, Math.min(y1, b.p.y)), dy = b.p.y - cy;
            const rr = (a.scoopT > 0 && a.scooping ? 0.48 : 0.42) + R;
            if (dx * dx + dz * dz + dy * dy < rr * rr && (a.scooping ? b.p.y < a.pos.y + 1.2 : true)) {
              events.push({ type: 'hit', ball: b, actor: a, pos: b.p.clone() }); b.live = false; break;
            }
          }
          if (!b.live) break;
          const c = pointHits(colliders, b.p.x, b.p.y, b.p.z, R);
          if (c) { events.push({ type: 'splat', ball: b, pos: b.p.clone(), wall: true }); b.live = false; break; }
          const gy = heightAt(b.p.x, b.p.z);
          if (b.p.y < gy + R * 0.5) { b.p.y = gy; events.push({ type: 'splat', ball: b, pos: b.p.clone(), wall: false }); b.live = false; break; }
          if (b.t > 6) b.live = false;
        }
        b.m.position.copy(b.p); b.m.visible = b.live;
      }
    },
    clear() { for (const b of pool) { b.live = false; b.m.visible = false; } },
  };
}

// little white bursts when a snowball breaks
export function createBursts(scene, quality) {
  const N = quality === 'high' ? 900 : 450;
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(N * 3), size = new Float32Array(N);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('size', new THREE.BufferAttribute(size, 1));
  const vel = new Float32Array(N * 3), life = new Float32Array(N);
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uScale: { value: 300 } },
    vertexShader: `attribute float size; uniform float uScale; varying float vA;
      void main(){ vec4 mv = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * mv; gl_PointSize = size * uScale / -mv.z; vA = clamp(size*12.0,0.0,1.0); }`,
    fragmentShader: `varying float vA; void main(){ vec2 c = gl_PointCoord-0.5; float d = length(c); if(d>0.5) discard; gl_FragColor = vec4(0.97,0.98,1.0, (1.0-d*2.0)*0.95*vA); }`,
  });
  const pts = new THREE.Points(geo, mat); pts.frustumCulled = false; scene.add(pts);
  let head = 0;
  return {
    mat,
    burst(p, n = 22, up = 1, power = 1) {
      for (let k = 0; k < n; k++) {
        const i = head; head = (head + 1) % N;
        pos[i * 3] = p.x; pos[i * 3 + 1] = p.y + 0.05; pos[i * 3 + 2] = p.z;
        const a = Math.random() * Math.PI * 2, s = (0.8 + Math.random() * 2.6) * power;
        vel[i * 3] = Math.cos(a) * s; vel[i * 3 + 1] = (1 + Math.random() * 3) * up; vel[i * 3 + 2] = Math.sin(a) * s;
        life[i] = 0.5 + Math.random() * 0.5; size[i] = 0.05 + Math.random() * 0.08;
      }
    },
    update(dt) {
      for (let i = 0; i < N; i++) {
        if (life[i] <= 0) { size[i] = 0; continue; }
        life[i] -= dt;
        vel[i * 3 + 1] -= 9 * dt;
        pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] += vel[i * 3 + 1] * dt; pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
        const gy = heightAt(pos[i * 3], pos[i * 3 + 2]);
        if (pos[i * 3 + 1] < gy) { pos[i * 3 + 1] = gy; vel[i * 3] *= 0.3; vel[i * 3 + 2] *= 0.3; vel[i * 3 + 1] = 0; }
        size[i] *= life[i] < 0.2 ? 0.9 : 1;
      }
      geo.attributes.position.needsUpdate = true; geo.attributes.size.needsUpdate = true;
    },
  };
}

// persistent splat marks on walls and ground
export function createSplats(scene) {
  const N = 60;
  const tex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
    for (let i = 0; i < 14; i++) { const a = Math.random() * 6.28, r = 8 + Math.random() * 16; x.fillStyle = 'rgba(255,255,255,0.9)'; x.beginPath(); x.arc(32 + Math.cos(a) * r * 0.6, 32 + Math.sin(a) * r * 0.6, 4 + Math.random() * 8, 0, 7); x.fill(); }
    x.beginPath(); x.arc(32, 32, 13, 0, 7); x.fill();
    return new THREE.CanvasTexture(c);
  })();
  const geo = new THREE.PlaneGeometry(0.55, 0.55);
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  const list = []; let head = 0;
  for (let i = 0; i < N; i++) { const m = new THREE.Mesh(geo, mat); m.visible = false; scene.add(m); list.push(m); }
  return {
    add(p, normal) {
      const m = list[head]; head = (head + 1) % N;
      m.visible = true; m.position.copy(p).addScaledVector(normal, 0.03);
      m.lookAt(p.clone().add(normal)); m.rotateZ(Math.random() * 6.28);
      const s = 0.8 + Math.random() * 0.6; m.scale.set(s, s, s);
    },
    clear() { list.forEach((m) => (m.visible = false)); },
  };
}

export function createSnowfall(scene, quality) {
  const N = quality === 'high' ? 2200 : 900, AREA = 60, H = 22;
  const g = new THREE.BufferGeometry(), p = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) { p[i * 3] = (Math.random() - 0.5) * AREA; p[i * 3 + 1] = Math.random() * H; p[i * 3 + 2] = (Math.random() - 0.5) * AREA; }
  g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  const m = new THREE.PointsMaterial({ color: 0xffffff, size: 0.07, transparent: true, opacity: 0.85, depthWrite: false });
  const pts = new THREE.Points(g, m); pts.frustumCulled = false; scene.add(pts);
  return {
    update(dt, t, cam) {
      for (let i = 0; i < N; i++) {
        let y = p[i * 3 + 1] - dt * (1.0 + (i % 7) * 0.12);
        if (y < 0) y += H;
        p[i * 3 + 1] = y;
        p[i * 3] += Math.sin(t * 0.7 + i) * dt * 0.25;
      }
      g.attributes.position.needsUpdate = true;
      pts.position.set(Math.round(cam.x / 4) * 4, 0, Math.round(cam.z / 4) * 4);
    },
  };
}
