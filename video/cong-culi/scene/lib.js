// Shared helpers: seeded RNG, easing, keyframes and procedural canvas textures.
import * as THREE from 'three';

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Deterministic 1D value noise in [-1, 1]. */
export function noise1(x, seed = 0) {
  const h = (n) => { const s = Math.sin(n * 127.1 + seed * 311.7) * 43758.5453; return s - Math.floor(s); };
  const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f);
  return (h(i) * (1 - u) + h(i + 1) * u) * 2 - 1;
}

export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (t) => { t = clamp(t); return t * t * (3 - 2 * t); };
export const ease = (t) => { t = clamp(t); return t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
/** 0..1 progress of t inside [a,b] with easing */
export const prog = (t, a, b, fn = smooth) => fn((t - a) / (b - a));
/** window: rises a..a+f, falls b-f..b */
export const win = (t, a, b, f = .3) => clamp((t - a) / f) * clamp((b - t) / f);

export function v3(a) { return new THREE.Vector3(a[0], a[1], a[2]); }
export function lerpV(a, b, t) { return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]; }

/** Flicker 0..1 for lamps: mostly on, with dropouts controlled by amount. */
export function flicker(t, seed, amount) {
  const n = noise1(t * 9, seed) * .5 + noise1(t * 23, seed + 3) * .5;
  const drop = n < -1 + amount * 1.6 ? 0.08 : 1;
  return drop * (0.85 + 0.15 * noise1(t * 40, seed + 9));
}

// ------------------------------------------------------------------ textures
function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }
function tex(c, repeat = [1, 1]) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat[0], repeat[1]);
  t.anisotropy = 4;
  return t;
}
function speckle(g, w, h, r, n, color, size = [1, 3], alpha = [.05, .2]) {
  for (let i = 0; i < n; i++) {
    g.fillStyle = color.replace('A', (alpha[0] + r() * (alpha[1] - alpha[0])).toFixed(3));
    const s = size[0] + r() * (size[1] - size[0]);
    g.fillRect(r() * w, r() * h, s, s);
  }
}
function stains(g, w, h, r, n, rgb, maxA = .25) {
  for (let i = 0; i < n; i++) {
    const x = r() * w, y = r() * h, rad = 10 + r() * 60;
    const gr = g.createRadialGradient(x, y, 0, x, y, rad);
    gr.addColorStop(0, `rgba(${rgb},${(r() * maxA).toFixed(3)})`);
    gr.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = gr; g.beginPath(); g.arc(x, y, rad, 0, 7); g.fill();
  }
}

export function plasterTex(seed, base = '#cfc7b6') {
  const r = rng(seed); const [c, g] = canvas(256, 256);
  g.fillStyle = base; g.fillRect(0, 0, 256, 256);
  stains(g, 256, 256, r, 40, '60,55,45', .18);
  // rain streaks from the top + damp bottom
  for (let i = 0; i < 26; i++) { g.fillStyle = `rgba(50,45,40,${.05 + r() * .12})`; g.fillRect(r() * 256, 0, 1 + r() * 3, 40 + r() * 120); }
  const gr = g.createLinearGradient(0, 180, 0, 256); gr.addColorStop(0, 'rgba(40,40,30,0)'); gr.addColorStop(1, 'rgba(40,45,30,.55)');
  g.fillStyle = gr; g.fillRect(0, 180, 256, 76);
  speckle(g, 256, 256, r, 1500, 'rgba(0,0,0,A)');
  return tex(c);
}
export function woodTex(seed, base = '#5a3b22') {
  const r = rng(seed); const [c, g] = canvas(128, 256);
  g.fillStyle = base; g.fillRect(0, 0, 128, 256);
  const planks = 4;
  for (let p = 0; p < planks; p++) {
    const x = p * 128 / planks;
    g.fillStyle = `rgba(${r() * 40},${r() * 25},0,${.15 + r() * .2})`; g.fillRect(x, 0, 128 / planks, 256);
    for (let i = 0; i < 18; i++) { g.strokeStyle = `rgba(20,10,0,${.1 + r() * .2})`; g.beginPath(); const xx = x + r() * 32; g.moveTo(xx, 0); g.bezierCurveTo(xx + r() * 6 - 3, 80, xx + r() * 6 - 3, 170, xx, 256); g.stroke(); }
    g.fillStyle = 'rgba(10,5,0,.8)'; g.fillRect(x, 0, 2, 256);
  }
  speckle(g, 128, 256, r, 500, 'rgba(0,0,0,A)');
  return tex(c);
}
export function roofTex(seed) {
  const r = rng(seed); const [c, g] = canvas(256, 256);
  g.fillStyle = '#5b2c1d'; g.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 16) for (let x = (y / 16) % 2 ? -16 : 0; x < 256; x += 32) {
    const v = 60 + r() * 40; g.fillStyle = `rgb(${v + 40},${v * .45},${v * .3})`; g.fillRect(x + 1, y + 1, 30, 13);
    g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(x, y + 12, 32, 4);
  }
  stains(g, 256, 256, r, 30, '20,30,10', .45);
  return tex(c);
}
export function groundTex(seed, a = '#3a352c', b = '#2a2620') {
  const r = rng(seed); const [c, g] = canvas(512, 512);
  g.fillStyle = a; g.fillRect(0, 0, 512, 512);
  stains(g, 512, 512, r, 120, '15,12,8', .35);
  stains(g, 512, 512, r, 40, '70,70,50', .12);
  speckle(g, 512, 512, r, 9000, 'rgba(0,0,0,A)', [1, 3], [.05, .3]);
  speckle(g, 512, 512, r, 3000, 'rgba(180,170,150,A)', [1, 2], [.03, .12]);
  g.fillStyle = b;
  return tex(c);
}
export function grassTex(seed) {
  const r = rng(seed); const [c, g] = canvas(512, 512);
  g.fillStyle = '#2b3322'; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 9000; i++) { const v = 30 + r() * 50; g.strokeStyle = `rgba(${v * .7},${v + 10},${v * .4},.5)`; g.beginPath(); const x = r() * 512, y = r() * 512; g.moveTo(x, y); g.lineTo(x + r() * 4 - 2, y - 3 - r() * 6); g.stroke(); }
  stains(g, 512, 512, r, 60, '40,30,20', .5);
  return tex(c);
}
export function clothTex(seed) {
  const r = rng(seed); const [c, g] = canvas(256, 512);
  g.fillStyle = '#d8d1c0'; g.fillRect(0, 0, 256, 512);
  for (let i = 0; i < 60; i++) { // folds
    const x = r() * 256; g.strokeStyle = `rgba(90,80,60,${.05 + r() * .12})`; g.lineWidth = 1 + r() * 4;
    g.beginPath(); g.moveTo(x, r() * 512); g.bezierCurveTo(x + r() * 30 - 15, r() * 512, x + r() * 30 - 15, r() * 512, x + r() * 20 - 10, r() * 512); g.stroke();
  }
  stains(g, 256, 512, r, 35, '95,75,45', .35);   // soil
  stains(g, 256, 140, r, 8, '60,40,30', .3);
  const gr = g.createLinearGradient(0, 380, 0, 512); gr.addColorStop(0, 'rgba(60,45,30,0)'); gr.addColorStop(1, 'rgba(60,45,30,.6)');
  g.fillStyle = gr; g.fillRect(0, 380, 256, 132);
  speckle(g, 256, 512, r, 2500, 'rgba(40,30,20,A)', [1, 2], [.05, .2]);
  return tex(c);
}
export function earthTex(seed) {
  const r = rng(seed); const [c, g] = canvas(256, 256);
  g.fillStyle = '#3d2c1f'; g.fillRect(0, 0, 256, 256);
  stains(g, 256, 256, r, 70, '20,12,6', .5);
  speckle(g, 256, 256, r, 4000, 'rgba(120,100,80,A)', [1, 3], [.05, .25]);
  for (let i = 0; i < 30; i++) { g.fillStyle = `rgba(90,85,80,${.3 + r() * .4})`; g.beginPath(); g.arc(r() * 256, r() * 256, 1 + r() * 4, 0, 7); g.fill(); }
  return tex(c);
}
export function stoneTex(seed) {
  const r = rng(seed); const [c, g] = canvas(128, 128);
  g.fillStyle = '#8d8a82'; g.fillRect(0, 0, 128, 128);
  stains(g, 128, 128, r, 30, '40,45,30', .45);
  stains(g, 128, 128, r, 10, '20,20,20', .4);
  speckle(g, 128, 128, r, 1500, 'rgba(0,0,0,A)');
  return tex(c);
}
export function tarpTex(seed, base = '#c4632a') {
  const r = rng(seed); const [c, g] = canvas(128, 128);
  g.fillStyle = base; g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 128; i += 8) { g.fillStyle = 'rgba(0,0,0,.08)'; g.fillRect(i, 0, 2, 128); g.fillRect(0, i, 128, 2); }
  stains(g, 128, 128, r, 14, '30,20,10', .4);
  return tex(c);
}
