// Preview: Lofi and the NPC riders pedalling their bikes (turntable).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createBike } from './bike.js';
import { ROSTER, prepareRider } from './riders.js';

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9fb8cf); scene.fog = new THREE.Fog(0x9fb8cf, 12, 40);
const pm = new THREE.PMREMGenerator(renderer);
scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.55;
const camera = new THREE.PerspectiveCamera(38, innerWidth / innerHeight, 0.1, 100);
scene.add(new THREE.HemisphereLight(0xcfe3ff, 0x6b5a48, 0.8));
const sun = new THREE.DirectionalLight(0xfff1dc, 2.6); sun.position.set(6, 10, 5); sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8 });
sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02; scene.add(sun);
// snowy gravel ground
const c = document.createElement('canvas'); c.width = c.height = 512; const x = c.getContext('2d');
x.fillStyle = '#8d8a85'; x.fillRect(0, 0, 512, 512);
for (let i = 0; i < 9000; i++) { const v = 90 + Math.random() * 120 | 0; x.fillStyle = `rgb(${v},${v - 4},${v - 8})`; x.fillRect(Math.random() * 512, Math.random() * 512, 2 + Math.random() * 4, 2 + Math.random() * 3); }
for (let i = 0; i < 260; i++) { x.fillStyle = `rgba(245,248,255,${0.5 + Math.random() * 0.5})`; x.beginPath(); x.ellipse(Math.random() * 512, Math.random() * 512, 6 + Math.random() * 26, 4 + Math.random() * 14, Math.random() * 3, 0, 7); x.fill(); }
const gt = new THREE.CanvasTexture(c); gt.wrapS = gt.wrapT = THREE.RepeatWrapping; gt.repeat.set(10, 10); gt.colorSpace = THREE.SRGBColorSpace;
const ground = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), new THREE.MeshStandardMaterial({ map: gt, roughness: 0.95 }));
ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);

const riders = [];
const loader = new GLTFLoader();
const list = ROSTER.map((r) => [r.url, r.name]);
const params = new URLSearchParams(location.search);
const only = params.get('only');
const layout = only ? [[0, 0]] : [[0, 0], [-1.6, -2.2], [1.6, -2.2], [-3.2, -4.4], [0, -4.4], [3.2, -4.4]];
let loaded = 0;
list.forEach(([url, name], i) => {
  if (only && name !== only) return;
  loader.load(url, (g) => {
    const root = new THREE.Group();
    const bike = createBike({ palette: i });
    root.add(bike.group, g.scene);
    prepareRider(g, ROSTER[i]);
    const k = only ? 0 : i; root.position.set(layout[k][0], 0, layout[k][1]);
    scene.add(root);
    const mixer = new THREE.AnimationMixer(g.scene);
    const clip = g.animations.find((a) => a.name === (params.get('anim') || 'Pedal'));
    const act = mixer.clipAction(clip); act.play();
    riders.push({ mixer, act, bike, clip, offset: i * 0.13 });
    loaded++;
  });
});
window.__preview = { get ready() { return loaded === (only ? 1 : list.length); } };
let T = 0;
function frame(dt) {
  T += dt;
  for (const r of riders) {
    r.act.time = ((T * 1.1 + r.offset) % 1) * r.clip.duration;  // 1.1 crank rev / s
    r.mixer.update(0);
    r.bike.update(dt, 5.5, r.act.time / r.clip.duration);
  }
  if (params.has('side')) {        // fixed side view for checking the pedal stroke
    camera.position.set(3.2, 0.75, 0.15); camera.lookAt(0, 0.62, 0.15); renderer.render(scene, camera); return;
  }
  const a = T * 0.35 + 0.9, rad = only ? 3.9 : 8.5;
  camera.position.set(Math.sin(a) * rad, only ? 1.45 : 2.6, Math.cos(a) * rad + (only ? 0 : -2.2));
  camera.lookAt(0, only ? 0.95 : 0.6, only ? 0 : -2.2);
  renderer.render(scene, camera);
}
window.__step = (dt) => frame(dt);
if (!params.has('manual')) { let last = performance.now(); renderer.setAnimationLoop((t) => { frame(Math.min(0.05, (t - last) / 1000)); last = t; }); }
addEventListener('resize', () => { renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); });
