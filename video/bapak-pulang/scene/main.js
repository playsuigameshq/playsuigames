// Director: window.renderFrame(t) draws the whole film at time t (seconds), deterministically.
import * as THREE from 'three';
import * as L from './lib.js';
import { buildWorld } from './world.js';

const { prog, win, lerp, lerpV, smooth, clamp, noise1, flicker } = L;
const params = new URLSearchParams(location.search);
const SCALE = parseFloat(params.get('scale') || '1');
// on-screen text (captions/titles) is off by default; ?text=1 brings it back
const SHOW_TEXT = params.get('text') === '1';

const W = 1080, H = 1920;
const stage = document.getElementById('stage');
stage.style.transform = `scale(${SCALE})`;
document.body.style.width = `${W * SCALE}px`; document.body.style.height = `${H * SCALE}px`;

const renderer = new THREE.WebGLRenderer({ canvas: document.getElementById('gl'), antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(SCALE);
renderer.setSize(W, H, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;

const scene = new THREE.Scene();
const NIGHT = new THREE.Color(0x15213a), DAY = new THREE.Color(0x7d848a);
scene.background = NIGHT.clone();
scene.fog = new THREE.FogExp2(NIGHT.clone(), .045);
const camera = new THREE.PerspectiveCamera(50, W / H, .05, 220);

const hemi = new THREE.HemisphereLight(0x3a4a70, 0x1a140e, .55); scene.add(hemi);
const moonLight = new THREE.DirectionalLight(0x8aa0d0, .7); moonLight.position.set(-30, 60, -40); scene.add(moonLight);

// ------------------------------------------------------------------ load data
const timeline = await (await fetch('../timeline.json')).json();
const cast = await (await fetch('../characters/cast.json')).json();
const loader = new THREE.TextureLoader();
const textures = {};
await Promise.all(Object.keys(cast).map(async (k) => {
  const t = await loader.loadAsync(`../characters/${k}.png`);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; textures[k] = t;
}));
const world = buildWorld(scene, textures, cast);
const A = world.actors;

// ------------------------------------------------------------------ overlays
const el = {
  fade: document.getElementById('fade'), flash: document.getElementById('flash'), gl: document.getElementById('gl'),
  cap: document.getElementById('caption'), capSpan: document.querySelector('#caption span'),
  title: document.getElementById('title'), tt: document.querySelector('#title .t'), ts: document.querySelector('#title .s'),
  grain: document.getElementById('grain'),
};
const gctx = el.grain.getContext('2d');
const gimg = gctx.createImageData(270, 480);
function grain(frame) {
  const r = L.rng(frame * 7919 + 1);
  const d = gimg.data;
  for (let i = 0; i < d.length; i += 4) { const v = r() * 255; d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255; }
  gctx.putImageData(gimg, 0, 0);
}
function overlays(t) {
  if (!SHOW_TEXT) { el.cap.style.opacity = 0; el.title.style.opacity = 0; return; }
  const c = timeline.captions.find((c) => t >= c.start && t < c.end);
  if (c) {
    el.cap.style.opacity = 1; el.capSpan.textContent = c.text; el.cap.className = 'layer ' + c.who;
    const shake = c.who === 'pocong' ? 4 : 0;
    el.cap.style.transform = `translate(${noise1(t * 30, 1) * shake}px, ${noise1(t * 30, 2) * shake}px)`;
  } else el.cap.style.opacity = 0;
  const ti = timeline.titles.find((x) => t >= x.start && t < x.end);
  if (ti) {
    el.title.className = 'layer ' + ti.style; el.tt.textContent = ti.text; el.ts.textContent = ti.sub;
    el.title.style.opacity = win(t, ti.start, ti.end, ti.style === 'end' ? 1.2 : .8);
  } else el.title.style.opacity = 0;
}

// ------------------------------------------------------------------ helpers
function cam(pos, look, fov = 50, shake = 0, t = 0, roll = 0) {
  camera.position.set(pos[0] + noise1(t * 1.3, 11) * shake, pos[1] + noise1(t * 1.1, 12) * shake, pos[2] + noise1(t * .9, 13) * shake * .5);
  camera.lookAt(look[0] + noise1(t * .8, 14) * shake * 2, look[1] + noise1(t * .7, 15) * shake * 2, look[2]);
  camera.rotation.z += roll;
  if (camera.fov !== fov) { camera.fov = fov; camera.updateProjectionMatrix(); }
}
function setNight(density = .045, exposure = 1, moon = 1) {
  // clear moonlit night: lighter fog, stronger moon/sky fill, brighter exposure
  scene.background.copy(NIGHT); scene.fog.color.copy(NIGHT); scene.fog.density = density * .55;
  hemi.color.set(0x7088c0); hemi.groundColor.set(0x2a2218); hemi.intensity = 1.5 * moon;
  moonLight.color.set(0xa8bce6); moonLight.intensity = 2.0 * moon;
  renderer.toneMappingExposure = exposure + .45;
  world.moon.visible = world.stars.visible = true;
}
function setDay() {
  scene.background.copy(DAY); scene.fog.color.copy(DAY); scene.fog.density = .035;
  hemi.color.set(0xc4c9cf); hemi.groundColor.set(0x4a4236); hemi.intensity = 1.6;
  moonLight.color.set(0xdfe3ea); moonLight.intensity = 1.1;
  renderer.toneMappingExposure = .9;
  world.moon.visible = world.stars.visible = false;
}
function hideAll() {
  Object.values(A).forEach((a) => a.hide());
  world.pocong.visible = false; world.tie.visible = false;
  world.doorPocongLight.intensity = 0; world.doorPocong.userData.setEyes(0);
  world.pocong.userData.setEyes(0);
  world.doorPocong.visible = false; world.reflPocong.visible = false;
}
const HOP = .95;
/** place the roaming pocong hopping from z0 toward +z; returns current z */
function hopPocong(t, t0, x, z0, step = 1.1, maxHops = 99) {
  const k = Math.max(0, (t - t0) / HOP);
  const n = Math.min(Math.floor(k), maxHops), ph = k - Math.floor(k);
  const z = z0 + (n + (n < maxHops ? smooth(ph) : 0)) * step;
  const p = world.pocong;
  const air = n < maxHops ? Math.sin(Math.PI * ph) : 0;
  p.visible = true;
  p.position.set(x + noise1(t * .7, 30) * .15, air * .38, z);
  p.rotation.set(-.08 * air, Math.PI * 0 + noise1(t * .5, 31) * .15, noise1(t * 2, 32) * .04);
  const squash = ph < .12 || ph > .9 ? .93 : 1.0;
  p.scale.set(1 / Math.sqrt(squash), squash, 1 / Math.sqrt(squash));
  return z;
}
function alleyLampsBase(t, flick = [0, .35, .1, .2, .1], seedT = t) {
  world.alleyLamps.forEach((l, i) => l.set(flicker(seedT, 50 + i, flick[i] || 0)));
}
function housesLit(fn) { world.houses.forEach((h, i) => h.setLights(fn(h, i))); }

// ------------------------------------------------------------------ scenes
const S = Object.fromEntries(timeline.scenes.map((s) => [s.id, s]));
// Bu Sri's house: right-hand row, door facing the alley (-x)
const SRI = world.houses.find((h) => h.side === 1 && Math.abs(h.z - -9) < 4) || world.houses.find((h) => h.side === 1);
const DOOR = { x: SRI.front, z: SRI.z };
const knockJolt = (t, ks, len = .18) => ks.reduce((a, k) => a + (t > k && t < k + len ? Math.sin((t - k) / len * Math.PI) : 0), 0);

function interior(t, flick = .05) {
  setNight(.06, 1.05);
  world.roomLight.intensity = 9 * flicker(t, 81, flick);
  world.roomLampMat.color.setRGB(1, .75, .44).multiplyScalar(Math.max(.2, world.roomLight.intensity / 9));
}
function pocongAt(p, pos, rotY, eyes = .6) {
  p.visible = true; p.position.set(pos[0], pos[1], pos[2]); p.rotation.set(0, rotY, 0); p.scale.set(1, 1, 1); p.userData.setEyes(eyes);
}
/** Pak Darmo walking toward +z; returns his z. hops = times of each step. */
function walkZ(t, hops, z0, step) {
  let n = 0; while (n < hops.length && t >= hops[n]) n++;
  const ph = n > 0 && n < hops.length + 1 && t - hops[n - 1] < .95 ? smooth(clamp((t - hops[n - 1]) / .7)) : 1;
  return z0 + (Math.max(0, n - 1) + (n ? ph : 0)) * step;
}

const shots = {
  hook(t) {
    interior(t, t > 9.5 ? .2 : .06);
    SRI.setLights(1);
    const ks = [.25, .8, 1.35, 9.6, 10.15, 12.35];
    const jolt = knockJolt(t, ks);
    world.roomDoorPivot.rotation.y = -jolt * .03;
    const back = prog(t, 0, 6, L.ease);
    A.sri.show([lerp(-59.75, -59.45, back), 0, lerp(-1.1, -.55, back)], null, camera, 'daster_takut', 0);
    const p = prog(t, 0, 12.6, (x) => x);
    cam(lerpV([-58.45, 1.5, 2.15], [-58.75, 1.48, 1.55], p), lerpV([-59.9, 1.2, -2.2], [-60, 1.15, -2.25], p), 50, .012 + jolt * .02, t);
  },
  kampung(t) {
    setNight(.03, 1.1);
    alleyLampsBase(t);
    const HOP0 = 16.0, STEP = 1.1, N = 9, PX = DOOR.x - 1.0, Z0 = DOOR.z - N * STEP;
    const z = t < HOP0 ? Z0 : hopPocong(t, HOP0, PX, Z0, STEP, N);
    if (t < HOP0) pocongAt(world.pocong, [PX, 0, Z0], 0, .4);
    world.pocong.userData.setEyes(.55);
    // turn toward the door once it has arrived
    const arrived = HOP0 + N * .95;
    if (t > arrived) world.pocong.rotation.y = lerp(0, Math.PI / 2, prog(t, arrived, arrived + 1.2, L.ease));
    // windows go dark as it passes
    housesLit((h) => (h === SRI ? 1 : (h.lit && !(z > h.z - 3 && t > HOP0) ? 1 : 0)));
    if (t < 21.5) {
      const p = prog(t, 13.2, 21.5, (x) => x);
      cam(lerpV([-6, 16, 6], [-3, 9, -2], p), lerpV([0, 0, -24], [.5, 0, -18], p), 52, .02, t);
    } else if (t < 26.2) {
      const p = prog(t, 21.5, 26.2, (x) => x);
      cam(lerpV([-.6, 1.6, z + 5.5], [-.6, 1.55, DOOR.z + 4.2], p), [PX, 1.3, z - 3], 44, .02, t);
    } else {
      const p = prog(t, 26.2, 29.6, L.ease);
      cam(lerpV([-2.4, 1.6, DOOR.z + 3.4], [-1.6, 1.65, DOOR.z + 2.0], p), [DOOR.x - .4, 1.35, DOOR.z], 44, .015, t);
    }
  },
  ronda(t) {
    setNight(.03, 1.1);
    alleyLampsBase(t, [0, .2, .1, .2, .1]);
    housesLit((h) => (h.lit ? .9 : 0));
    world.angLight.intensity = 11 * (0.9 + .1 * noise1(t * 6, 80));
    const KUMIS = [-.35, 0, -23.7];
    const face = t > 42.6 ? 'kumis_bingung' : 'kumis_netral';
    // Pak Slamet comes up the alley, sees him, and runs
    if (t > 38.6 && t < 45.0) {
      let pos;
      if (t < 41.6) pos = lerpV([1.0, 0, -33], [.9, 0, -27.2], prog(t, 38.6, 41.6, (x) => x));
      else if (t < 42.1) pos = [.9, 0, -27.2];
      else pos = lerpV([.9, 0, -27.2], [1.2, 0, -41], prog(t, 42.1, 45.0, (x) => x));
      const bob = t < 41.6 ? Math.abs(Math.sin(t * 6)) * .04 : t > 42.1 ? Math.abs(Math.sin(t * 11)) * .07 : 0;
      A.peci.show(pos, null, camera, 'warga_peci', bob);
    }
    // what Pak Slamet actually sees (a few frames only)
    const glimpse = t > 41.75 && t < 41.92;
    if (glimpse) pocongAt(world.pocong, [KUMIS[0], 0, KUMIS[2]], .5, 1.2);
    else A.kumis.show(KUMIS, null, camera, face, Math.abs(Math.sin(t * 2.1)) * .02);
    if (t < 38.6) {
      const p = prog(t, 29.6, 38.6, (x) => x);
      cam(lerpV([2.2, 2.3, -15.0], [1.4, 1.6, -18.2], p), [-.6, 1.15, -23.2], 46, .015, t);
    } else if (t < 45.5) {
      cam([2.0, 1.7, -15.0], [-.6, 1.15, -25.6], 50, .015, t);
    } else {
      const p = prog(t, 45.5, 51.2, (x) => x);
      cam(lerpV([1.3, 1.6, -19.6], [.35, 1.6, -21.5], p), [-.35, 1.35, -23.7], 42, .012, t);
    }
  },
  ikut(t) {
    setNight(.03, 1.1);
    const off = [0, 66.2, 64.9, 63.6, 99];          // lamp i goes dark at this time (index 0 is behind the camera)
    world.alleyLamps.forEach((l, i) => {
      let v = t > off[i] ? 0 : flicker(t, 50 + i, i === 3 ? .35 : .1);
      if (i === 3 && t > 58.0 && t < 58.9) v *= .2 + .8 * Math.max(0, noise1(t * 14, 90));
      l.set(v);
    });
    housesLit(() => 0);
    const H = timeline.walk_hops, RH = timeline.run_hops;
    let z;
    if (t < 62.8) z = walkZ(t, H, -35.5, .95);
    else z = walkZ(t, RH, -35.5 + 5 * .95 + .2, 1.75);
    if (t < 57.0 || (t > 58.9 && t < 62.8)) {
      const walking = t < 56.8;
      A.kumis.show([.1, 0, z], null, camera, t < 57 ? 'kumis_netral' : 'kumis_takut', walking ? Math.abs(Math.sin((t - 51.6) / .95 * Math.PI)) * .04 : 0);
      cam([.25, 1.25, z + 3.1], [0, 1.25, z - 6], 46, .02, t);
    } else if (t < 58.9) {
      // his eyes: the empty alley behind him
      const p = prog(t, 57.0, 58.9, (x) => x);
      cam([.1, 1.62, z - .2], lerpV([.0, 1.5, z - 20], [.2, 1.45, z - 20], p), 50, .01, t);
    } else {
      A.kumis.show([.1, 0, z], null, camera, 'kumis_takut', Math.abs(Math.sin((t - 62.9) / .5 * Math.PI)) * .08);
      cam([.3, 1.3, z + 3.6], [0, 1.2, z - 8], 50, .045, t);
    }
  },
  pintu(t) {
    if (t < 72.6 || t >= 80.8) {
      setNight(.03, 1.1);
      alleyLampsBase(t, [0, .2, .1, .2, .1]);
      housesLit((h) => (h === SRI ? 1 : 0));
      const bang = knockJolt(t, [68.1, 68.55, 69.0, 72.25], .2);
      const face = t >= 80.8 ? 'kumis_bingung' : 'kumis_takut';
      const step = t >= 80.8 ? prog(t, 81.4, 84.0, L.ease) : 0;
      A.kumis.show([DOOR.x - .75 - step * .6, 0, DOOR.z + .8], null, camera, face, t < 72.6 ? Math.abs(Math.sin(t * 5)) * .03 : 0);
      cam([DOOR.x - 3.9, 1.5, DOOR.z + 2.3], [DOOR.x - .45, 1.2, DOOR.z + .3], 46, .015 + bang * .02, t);
    } else {
      interior(t, .1);
      world.roomDoorPivot.rotation.y = 0;
      A.sri.show([-59.75, 0, -1.55], null, camera, 'daster_menangis', -prog(t, 73, 80, (x) => x) * .05);
      const p = prog(t, 72.6, 80.8, (x) => x);
      cam(lerpV([-58.75, 1.5, .5], [-59.2, 1.5, -.25], p), [-59.85, 1.2, -1.9], 46, .012, t);
    }
  },
  twist(t) {
    if (t < 96.4) {
      setNight(.03, 1.1);
      const WX = -120;
      const lit = t > 85.3;
      world.reflPocong.userData.setEyes(lit ? 1.4 + .2 * noise1(t * 8, 95) : .0);
      world.reflLight.intensity = lit ? 3.2 : .5;
      world.reflPocong.visible = lit;
      const face = t > 85.3 ? 'kumis_takut' : 'kumis_bingung';
      A.kumis.show([WX + .72, 0, 1.55], null, camera, face, 0);
      const p = prog(t, 85.3, 96.4, (x) => x);
      const pos = t < 85.3 ? [WX + .55, 1.55, 3.0] : lerpV([WX + .45, 1.6, 2.6], [WX + .1, 1.66, 1.05], p);
      const look = t < 85.3 ? [WX + .3, 1.45, 0] : lerpV([WX + .1, 1.5, 0], [WX + .05, 1.58, -.4], p);
      cam(pos, look, t < 85.3 ? 48 : lerp(44, 36, p), .01 + (t > 85.3 && t < 85.8 ? .05 : 0), t);
    } else {
      // and outside the door, where Pak Darmo was standing
      setNight(.03, 1.1);
      alleyLampsBase(t, [0, .2, .1, .3, .1]);
      housesLit((h) => (h === SRI ? 1 : 0));
      pocongAt(world.pocong, [DOOR.x - .75, 0, DOOR.z + .8], Math.PI / 2, .9);
      const p = prog(t, 96.4, 102.6, (x) => x);
      cam(lerpV([DOOR.x - 4.6, 1.55, DOOR.z + 2.9], [DOOR.x - 3.7, 1.6, DOOR.z + 2.3], p), [DOOR.x - .6, 1.25, DOOR.z + .5], 44, .012, t);
    }
  },
  penutup(t) {
    setNight(.03, 1.1);
    alleyLampsBase(t, [0, .2, .1, .3, .1]);
    housesLit((h) => (h === SRI ? 1 : 0));
    const cpos = [DOOR.x - 3.7, 1.6, DOOR.z + 2.3];
    if (t < 105.0) {
      // it turns around... and comes for the camera
      const turn = prog(t, 102.8, 103.9, L.ease);
      const hops = [103.9, 104.45];
      const k = hops.filter((h) => t >= h).length;
      const ph = k ? clamp((t - hops[k - 1]) / .45) : 0;
      const d = (Math.max(0, k - 1) + (k ? smooth(ph) : 0)) * .8;
      const dir = [cpos[0] - (DOOR.x - .75), cpos[2] - (DOOR.z + .8)];
      const len = Math.hypot(dir[0], dir[1]);
      const yaw = Math.atan2(dir[0], dir[1]);
      const p = world.pocong;
      pocongAt(p, [DOOR.x - .75 + dir[0] / len * d, k && ph < 1 ? Math.sin(Math.PI * ph) * .35 : 0, DOOR.z + .8 + dir[1] / len * d], lerp(Math.PI / 2, yaw, turn), .9 + turn * .8);
      cam(cpos, [DOOR.x - .6 + dir[0] / len * d * .5, 1.25 + turn * .3, DOOR.z + .5 + dir[1] / len * d * .5], 44, .012, t);
    } else {
      // right against the screen
      const p = world.pocong;
      pocongAt(p, [DOOR.x - 2.5, 0, DOOR.z + .55], Math.atan2(cpos[0] - (DOOR.x - 2.5), cpos[2] - (DOOR.z + .55)), 1.8 + .2 * noise1(t * 6, 97));
      const knock = knockJolt(t, [105.2, 105.75, 106.3], .16);
      const slow = prog(t, 106.6, 110.0, (x) => x);
      const head = new THREE.Vector3(0, 1.8, 0).applyEuler(p.rotation).add(p.position);
      const back = new THREE.Vector3(Math.sin(p.rotation.y), 0, Math.cos(p.rotation.y));
      const dist = lerp(.78, .55, slow);
      cam([head.x + back.x * dist, head.y + .02, head.z + back.z * dist], [head.x, head.y - .02, head.z], 40, .004 + knock * .05, t, knock * .015);
    }
  },
};

function fadeLevel(t) {
  let f = 1 - prog(t, 0, .5);                                // quick open: the knocking is already happening
  for (const s of timeline.scenes.slice(1)) f = Math.max(f, 1 - clamp(Math.abs(t - s.start) / .3));
  for (const cut of [21.5, 26.2, 38.6, 45.5, 72.6, 80.8, 96.4]) f = Math.max(f, .6 * (1 - clamp(Math.abs(t - cut) / .15)));
  if (t > 12.6 && t < 13.2) f = 1;                            // knocking stops -> black
  if (t > 104.95 && t < 105.15) f = 1;                        // blink before the knocks on the screen
  f = Math.max(f, t > 109.95 ? 1 : 0);                        // hard cut to black
  return clamp(f);
}

let frameNo = 0;
window.renderFrame = async (t) => {
  hideAll();
  el.gl.style.filter = 'none';
  const s = timeline.scenes.find((x) => t >= x.start && t < x.end) || timeline.scenes[timeline.scenes.length - 1];
  shots[s.id](t);
  renderer.render(scene, camera);
  el.fade.style.opacity = fadeLevel(t);
  el.flash.style.opacity = t > 85.3 && t < 85.6 ? (1 - prog(t, 85.3, 85.6)) * .7 : 0;
  overlays(t);
  frameNo++;
};
window.timeline = timeline; window.__w = { world, camera, A };
window.ready = true;
