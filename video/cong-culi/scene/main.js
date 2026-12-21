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
const shots = {
  opening(t) {
    setNight(.05, 1.05);
    alleyLampsBase(t, [0, .55, .2, .2, .1]);
    housesLit((h) => (h.lit ? .9 : 0));
    world.cemLamp.set(0);
    const p = prog(t, 0, 10.2, (x) => x);
    cam(lerpV([0, 1.5, 11], [0, 1.5, 4.5], p), [0, 1.45, -40], 48, .03, t);
    // a pale shape far down the alley, gone before you are sure
    if (t > 1.0 && t < 4.6) {
      const p2 = world.pocong; p2.visible = true; p2.position.set(.3, 0, -18); p2.userData.setEyes(.3); p2.rotation.set(0, 0, 0); p2.scale.set(1, 1, 1);
    }
  },
  demangan(t) {
    setNight(.03, 1.1);
    alleyLampsBase(t);
    housesLit((h) => (h.lit ? 1 : 0));
    if (t < 22.3) {
      const p = prog(t, 10.2, 22.3, (x) => x);
      cam(lerpV([-9, 19, 16], [7, 14, -34], p), lerpV([0, 0, -6], [0, 0, -54], p), 55, .02, t);
    } else {
      const p = prog(t, 22.3, 29.8, L.ease);
      cam(lerpV([0, 9, -12], [0, 2.0, -24], p), lerpV([0, 0, -40], [0, 1.4, -60], p), 50, .02, t);
    }
  },
  makam(t) {
    if (t < 39.4) {
      setNight(.04, 1.35, 2.2);
      world.cemLamp.set(1.6 * flicker(t, 70, .15));
      world.fresh.visible = true; world.hole.visible = false;
      const p = prog(t, 29.8, 39.4, (x) => x);
      cam(lerpV([53, 1.8, 11], [57.2, 1.5, 4.2], p), lerpV([59, .8, 2], [60, .4, 0], p), 46, .03, t);
      // flashback: the gravedigger finishing up, then leaving
      if (t > 30.0 && t < 39.0) {
        if (t < 35.6) {
          const dig = Math.abs(Math.sin((t - 30) * 2.6));
          A.petugas.show([61.6, 0, 1.0], null, camera, 'petugas', -.05 * dig);
          A.petugas.mesh.rotation.z = .05 * dig;
        } else {
          const w = prog(t, 35.6, 39.0, (x) => x);
          A.petugas.show(lerpV([61.6, 0, 1.0], [68, 0, 7.5], w), null, camera, 'petugas', Math.abs(Math.sin(w * 30)) * .04);
          A.petugas.mesh.rotation.z = 0;
        }
      }
      const fb = win(t, 30.2, 39.2, .6);
      el.gl.style.filter = fb > 0 ? `sepia(${.55 * fb}) grayscale(${.35 * fb}) contrast(${1 + .1 * fb}) brightness(${1 + .15 * fb})` : 'none';
    } else {
      el.gl.style.filter = 'none';
      setNight(.02, 1.0);
      const p = prog(t, 39.4, 48.2, (x) => x);
      // looking down into the grave at the head, the knot still tied
      cam(lerpV([120.25, 3.1, .1], [120.1, 1.75, -.55], p), [120, .3, -.85], 44, .01, t);
      world.pitLight.intensity = 14 * (0.85 + .15 * noise1(t * 3, 71));
      world.corpse.userData.setEyes(prog(t, 43.6, 47.8) * 1.6);
    }
  },
  keliling(t) {
    setNight(.024, 1.1);
    alleyLampsBase(t, [0, .3, .45, .2, .1]);
    housesLit((h) => (h.lit ? .9 : 0));
    const z = hopPocong(t, 48.6, .2, -44, 1.0, 11);
    world.pocong.userData.setEyes(.5);
    if (t < 54.4) cam([.7, 1.15, 2], [0, 1.25, -40], 34, .02, t);
    else {
      const p = prog(t, 54.4, 59.8, (x) => x);
      cam([-1.6, 1.25, lerp(-24, -26.5, p)], [.2, 1.5, z], lerp(26, 22, p), .015, t);
    }
  },
  kampung_mati(t) {
    setNight(.04, 1.1);
    alleyLampsBase(t, [0, .2, .1, .2, .1]);
    const door = world.houses.find((h) => h.side === 1 && Math.abs(h.z - -9) < 4) || world.houses[1];
    const offs = [66.6, 67.4, 68.2, 69.0];
    const rightRow = world.houses.filter((h) => h.side === 1).slice(0, 6);
    housesLit((h) => {
      const i = rightRow.indexOf(h);
      const tOff = i >= 0 ? offs[i % 4] + (i >= 4 ? .4 : 0) : 66.6 + (Math.abs(h.z) % 3);
      return t < tOff ? 1 : 0;
    });
    world.houses.forEach((h) => h.setDoor(0));
    if (t < 64.2) {
      const fx = door.front, dz = door.z;
      // Bu Daster looks out, then pulls back in and slams the door
      const inside = prog(t, 61.4, 62.6);
      if (t < 62.7) A.daster.show([fx - .35 + inside * .7, 0, dz + .1], null, camera, t < 60.6 ? 'daster_netral' : 'daster_takut');
      door.setDoor(t < 62.75 ? 1.35 : 1.35 * (1 - prog(t, 62.75, 63.0, (x) => x * x)));
      door.setLights(t < 66.6 ? 1 : 0);
      cam([fx - 4.4, 1.5, dz + 1.3], [fx, 1.15, dz], 40, .015, t, t > 63.0 && t < 63.3 ? noise1(t * 60, 5) * .01 : 0);
    } else {
      const p = prog(t, 64.2, 70.4, (x) => x);
      const far = world.houses.find((h) => h.side === -1 && Math.abs(h.z - -22) < 4);
      if (far) far.setDoor(t < 65.2 ? 1.2 : 1.2 * (1 - prog(t, 65.2, 65.4)));
      cam(lerpV([0, 3.4, 5], [0, 3.0, 1], p), [0, 1.0, -36], 50, .01, t);
    }
  },
  ketukan(t) {
    if (t < 77.4) {
      setNight(.04, 1.1);
      alleyLampsBase(t, [0, .15, .1, .2, .1]);
      housesLit(() => 0);
      world.angLight.intensity = 10 * (0.9 + .1 * noise1(t * 6, 80));
      const p = prog(t, 70.4, 77.4, (x) => x);
      const bob = Math.abs(Math.sin(t * 2.1)) * .03;
      A.kumis.show([-2.2, 0, -23.55], null, camera, 'kumis_netral', bob);
      cam(lerpV([1.7, 1.6, -17.2], [.9, 1.45, -19.0], p), [-1.9, 1.2, -22.9], 44, .015, t);
    } else {
      setNight(.06, 1.0);
      world.roomLight.intensity = 7 * flicker(t, 81, t > 84.4 ? .25 : .05);
      world.roomLampMat.color.setRGB(1, .75, .44).multiplyScalar(Math.max(.2, world.roomLight.intensity / 7));
      // door ajar a crack; jolts on each knock
      const knocks = [84.6, 85.15, 85.7];
      const jolt = knocks.reduce((a, k) => a + (t > k && t < k + .18 ? Math.sin((t - k) / .18 * Math.PI) : 0), 0);
      world.roomDoorPivot.rotation.y = -(.11 + jolt * .025);
      const face = t > 84.75 ? 'kumis_takut' : 'kumis_netral';
      const knockShake = jolt * .012;
      if (t < 89.4) {
        A.kumis.show([-59.35, 0, -.35], null, camera, face, 0);
        const p = prog(t, 77.4, 89.4, (x) => x);
        cam(lerpV([-57.95, 1.62, 2.0], [-58.2, 1.55, 1.6], p), lerpV([-59.6, 1.25, -1.6], [-59.9, 1.2, -2.1], p), 50, .012 + knockShake, t);
      } else {
        // creeping toward the gap
        A.kumis.hide();
        const p = prog(t, 89.4, 92.3, (x) => x);
        const pos = lerpV([-58.9, 1.6, .4], [-59.3, 1.7, -1.05], p);
        const glimpse = t > 92.3;
        const fov = glimpse ? lerp(46, 33, prog(t, 92.3, 92.5)) : 46;
        cam(pos, lerpV([-59.7, 1.5, -2.6], [-59.85, 1.78, -2.8], p), fov, .008 + (glimpse ? .015 : 0), t);
        world.doorPocong.visible = true;
        world.doorPocongLight.intensity = glimpse ? 3 * (0.8 + .2 * noise1(t * 20, 82)) : .15;
        world.doorPocong.userData.setEyes(glimpse ? 1.3 : .25);
        world.roomDoorPivot.rotation.y = -(.11 + prog(t, 91.4, 92.3) * .45);
      }
    }
  },
  pembongkaran(t) {
    setDay();
    world.lamps.forEach((l) => l.set(0));
    world.fresh.visible = false; world.hole.visible = true;
    if (t < 103.6) {
      const p = prog(t, 95, 103.6, (x) => x);
      cam(lerpV([59.2, 2.1, 8.2], [60.4, 1.75, 6.0], p), [60, .7, 0], 48, .02, t);
      const dig = Math.abs(Math.sin((t - 95) * 2.4));
      A.petugas.show([60.25, -.45, -.25], null, camera, 'petugas', -.07 * dig);
      A.daster2.show([58.8, 0, 1.2], null, camera, 'daster_takut');
      A.peci.show([61.75, 0, 1.35], null, camera, 'warga_peci');
      A.hijau.show([59.1, 0, -1.9], null, camera, 'warga_hijau');
    } else {
      // the knot comes loose and falls to the earth
      const f = prog(t, 104.0, 105.6, (x) => x * x);
      const tie = world.tie; tie.visible = true;
      tie.position.set(60.0 + f * .08, lerp(1.0, .03, f), 1.65);
      tie.rotation.set(lerp(.9, 0, f), lerp(0, 1.2, f) + .3, lerp(.6, 0, f));
      cam([60.45, 1.15, 2.45], [60.0, .1, 1.62], 42, .006, t);
    }
  },
  penutup(t) {
    setNight(.03, 1.15);
    housesLit((h) => (h.lit ? 1 : 0));
    world.fresh.visible = true; world.hole.visible = false;
    const seen = (t > 126.1 && t < 126.9) || (t > 127.45 && t < 128.3);
    world.alleyLamps.forEach((l, i) => l.set(i === 2 && t > 125.8 && t < 128.6 ? (seen ? .95 : .06 + .3 * Math.max(0, noise1(t * 12, 91))) : .95));
    if (t < 123) {
      const p = prog(t, 107.4, 123, L.ease);
      cam(lerpV([0, 1.6, 7], [0, 7.5, 14], p), lerpV([0, 1.4, -30], [0, .5, -26], p), 50, .015, t);
    } else {
      const p = prog(t, 123, 129, (x) => x);
      cam([.5, 1.5, lerp(-6, -8, p)], [1.6, 1.6, -31], 34, .012, t);
      if (seen) {
        const pc = world.pocong; pc.visible = true; pc.position.set(1.9, 0, -31.2); pc.rotation.set(0, 0, 0); pc.scale.set(1, 1, 1);
        pc.userData.setEyes(.8);
      }
    }
  },
};

function fadeLevel(t) {
  let f = 1 - prog(t, 0, 2.8);                               // opening fade-in
  for (const s of timeline.scenes.slice(1)) f = Math.max(f, 1 - clamp(Math.abs(t - s.start) / .35)); // dips between scenes
  for (const cut of [22.3, 39.4, 54.4, 64.2, 77.4, 103.6]) f = Math.max(f, .7 * (1 - clamp(Math.abs(t - cut) / .18)));
  if (t > 93.55 && t < 95.0) f = 1;                          // hard cut to black after the glimpse
  f = Math.max(f, prog(t, 128.7, 129.6));                    // end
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
  el.flash.style.opacity = t > 92.42 && t < 92.7 ? (1 - prog(t, 92.42, 92.7)) * .8 : 0;
  overlays(t);
  frameNo++;
};
window.timeline = timeline; window.__w = { world, camera, A };
window.ready = true;
