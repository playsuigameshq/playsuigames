// Ski course: centreline spline, elevation profile, features (jumps, drops, rock gardens, berms)
// and the terrain height function shared by rendering and physics.
import { fbm, ridged, noise2, clamp, smoothstep, lerp } from './noise.js';

export const HALF_W = 4.6;        // half piste width (m)
export const SHOULDER = 6.5;      // blend distance from track edge to natural terrain
const STEP = 1;                   // centreline sample spacing (m)

// [length m, turn deg] — positive = left turn
const SEGMENTS = [
  // Yeti Peak ski piste (a different course from Lofi Downhill): a schuss off the start, giant-slalom S-turns,
  // two hairpins, a rhythm section, a long fast traverse past the frozen lake and a wide finish run-out
  [90, 0], [45, -34], [45, 70], [45, -68], [45, 38], [60, 0], [70, 80], [35, 0], [60, -155], [55, 0],
  [40, 55], [40, 50], [40, -55], [40, 50], [90, 0], [55, -50], [50, 40], [110, 0], [55, -95], [45, 0],
  [70, 145], [50, 0], [45, -65], [45, -35], [45, 55], [55, -30], [80, 0], [50, 20], [140, 0],
];

// natural mountain (before the track is carved in)
export function mountain(x, z) {
  return 330 - 0.165 * z
    + 16 * fbm(x / 210 + 7.4, z / 210 + 5.2, 4)
    + 0.0009 * x * x                                   // valley that the course follows
    + 140 * Math.pow(ridged(x / 520 + 2.5, z / 520 + 4.0, 4), 2.2) * smoothstep(260, 620, Math.abs(x)); // peaks on the sides
}
function detail(x, z) {
  return 2.6 * fbm(x / 34, z / 34, 3) + 0.55 * fbm(x / 7.5, z / 7.5, 3);
}

export function buildTrack() {
  // ---- centreline ----
  const curv = [];
  for (const [len, deg] of SEGMENTS) {
    const k = (deg * Math.PI / 180) / len;
    for (let i = 0; i < len; i += STEP) curv.push(k);
  }
  // smooth curvature so corners have transitions
  const sm = (arr, r) => arr.map((_, i) => { let s = 0, n = 0; for (let j = -r; j <= r; j++) { const v = arr[i + j]; if (v !== undefined) { s += v; n++; } } return s / n; });
  const k1 = sm(sm(curv, 10), 10);
  const N = k1.length;
  const X = new Float32Array(N), Z = new Float32Array(N), TH = new Float32Array(N);
  let x = 0, z = -60, th = -0.1;
  for (let i = 0; i < N; i++) {
    X[i] = x; Z[i] = z; TH[i] = th;
    th += k1[i] * STEP;
    x += Math.sin(th) * STEP; z += Math.cos(th) * STEP;
  }
  // ---- elevation: follow the mountain, smoothed, always downhill ----
  const raw = new Float32Array(N);
  for (let i = 0; i < N; i++) raw[i] = mountain(X[i], Z[i]);
  const rs = sm(sm(Array.from(raw), 25), 25);
  const Y = new Float32Array(N);
  Y[0] = rs[0];
  for (let i = 1; i < N; i++) {
    const s = i * STEP;
    let minG = 0.035, maxG = 0.30;
    if (s < 35) { minG = 0.06; maxG = 0.12; }           // start ramp
    if (s > N - 90) { minG = 0.02; maxG = 0.06; }       // run-out to finish
    Y[i] = clamp(rs[i], Y[i - 1] - maxG * STEP, Y[i - 1] - minG * STEP);
  }
  // ---- features on straight-ish sections ----
  const features = [];
  const types = ['rocks', 'kicker', 'tabletop', 'rocks', 'double', 'kicker', 'rocks', 'drop', 'tabletop', 'rocks', 'kicker', 'double'];   // 'rocks' = mogul field on the piste
  let ti = 0, lastEnd = 110;
  for (let i = 110; i < N - 130; i++) {
    if (i < lastEnd + 70) continue;
    let ok = true;
    for (let j = i - 6; j < i + 34; j++) if (Math.abs(k1[j]) > 0.009) { ok = false; break; }
    if (!ok) continue;
    const type = types[ti++ % types.length];
    const len = type === 'rocks' ? 45 : type === 'double' ? 24 : type === 'tabletop' ? 20 : 8;
    features.push({ type, s0: i, len });
    lastEnd = i + len;
  }
  // drops shift the downstream profile down
  const DROP_H = 1.6;
  const dropOffset = new Float32Array(N);
  let acc = 0;
  for (let i = 0; i < N; i++) {
    for (const f of features) if (f.type === 'drop' && i === f.s0 + 4) acc -= DROP_H;
    dropOffset[i] = acc;
  }

  const sampleArr = (arr, s) => {
    const f = clamp(s / STEP, 0, N - 1.001), i = Math.floor(f), t = f - i;
    return arr[i] + (arr[i + 1] - arr[i]) * t;
  };

  // feature height along s (smooth shapes), plus roughness for rock gardens
  function featureHeight(s, u) {
    let h = 0;
    for (const f of features) {
      const t = s - f.s0;
      if (t < -2 || t > f.len + 4) continue;
      if (f.type === 'kicker') {
        if (t > 0 && t < 5) h += 1.15 * Math.pow(t / 5, 1.7);
        else if (t >= 5 && t < 5.7) h += 1.15 * (1 - (t - 5) / 0.7);
      } else if (f.type === 'tabletop') {
        if (t > 0 && t < 5) h += 1.4 * smoothstep(0, 5, t);
        else if (t >= 5 && t < 12) h += 1.4;
        else if (t >= 12 && t < 20) h += 1.4 * (1 - smoothstep(12, 20, t));
      } else if (f.type === 'double') {
        if (t > 0 && t < 4.5) h += 1.3 * Math.pow(t / 4.5, 1.6);
        else if (t >= 4.5 && t < 5.2) h += 1.3 * (1 - (t - 4.5) / 0.7) - 0.25 * smoothstep(4.5, 5.2, t);
        else if (t >= 5.2 && t < 11) h += -0.25;
        else if (t >= 11 && t < 14.5) h += lerp(-0.25, 0.9, smoothstep(11, 14.5, t));
        else if (t >= 14.5 && t < 24) h += 0.9 * (1 - smoothstep(14.5, 24, t));
      } else if (f.type === 'drop') {
        // small lip, then a vertical-ish drop handled by dropOffset (applied at s0+4)
        // dropOffset ramps -DROP_H linearly over t in [3,4] (sample interpolation): cancel it so the lip stays flat
        if (t > 0 && t < 3) h += 0.35 * smoothstep(0, 3, t);
        else if (t >= 3 && t < 4) h += 0.35 + DROP_H * (t - 3);
        else if (t >= 4 && t < 4.35) h += (0.35 + DROP_H) * (1 - (t - 4) / 0.35);
      } else if (f.type === 'rocks') {
        const w = smoothstep(0, 4, t) * (1 - smoothstep(f.len - 4, f.len, t));
        h += w * (0.16 * noise2(s * 0.9, u * 0.9) + 0.08 * noise2(s * 2.1 + 7, u * 2.1));
      }
    }
    return h;
  }
  function roughAt(s) {
    for (const f of features) if (f.type === 'rocks' && s > f.s0 && s < f.s0 + f.len) return 1;
    return 0;
  }
  // berm: raise the outside of corners
  function bank(s) {
    const k = sampleArr(k1Arr, s);
    if (Math.abs(k) < 0.008) return 0;
    return clamp(-k * 16, -0.55, 0.55);
  }
  const k1Arr = Float32Array.from(k1);
  function trackSurface(s, u) {
    return sampleArr(Y, s) + sampleArr(dropOffset, s) + featureHeight(s, u) + bank(s) * u * smoothstep(0.0, 1.0, Math.abs(u) / HALF_W) * Math.sign(u) * Math.sign(u)
      - 0.012 * u * u;
  }

  // ---- nearest-centreline lookup grid ----
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (let i = 0; i < N; i++) { minX = Math.min(minX, X[i]); maxX = Math.max(maxX, X[i]); minZ = Math.min(minZ, Z[i]); maxZ = Math.max(maxZ, Z[i]); }
  const PAD = 40, CELL = 4;
  const gx0 = minX - PAD, gz0 = minZ - PAD;
  const GW = Math.ceil((maxX - minX + 2 * PAD) / CELL), GH = Math.ceil((maxZ - minZ + 2 * PAD) / CELL);
  const grid = new Int32Array(GW * GH).fill(-1);
  const R2 = 34 * 34;
  for (let i = 0; i < N; i += 2) {
    const cx = Math.floor((X[i] - gx0) / CELL), cz = Math.floor((Z[i] - gz0) / CELL);
    const r = Math.ceil(34 / CELL);
    for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) {
      const gx = cx + a, gz = cz + b;
      if (gx < 0 || gz < 0 || gx >= GW || gz >= GH) continue;
      const px = gx0 + (gx + 0.5) * CELL, pz = gz0 + (gz + 0.5) * CELL;
      const d = (px - X[i]) ** 2 + (pz - Z[i]) ** 2;
      if (d > R2) continue;
      const idx = gz * GW + gx, cur = grid[idx];
      if (cur < 0 || d < (px - X[cur]) ** 2 + (pz - Z[cur]) ** 2) grid[idx] = i;
    }
  }
  const out = { s: 0, u: 0, d: Infinity, i: 0 };
  function nearest(x, z) {
    const gx = Math.floor((x - gx0) / CELL), gz = Math.floor((z - gz0) / CELL);
    out.d = Infinity;
    if (gx < 0 || gz < 0 || gx >= GW || gz >= GH) return out;
    const c = grid[gz * GW + gx];
    if (c < 0) return out;
    let best = c, bd = Infinity;
    for (let j = Math.max(0, c - 8); j <= Math.min(N - 1, c + 8); j++) {
      const d = (x - X[j]) ** 2 + (z - Z[j]) ** 2;
      if (d < bd) { bd = d; best = j; }
    }
    // project onto local tangent for sub-sample s and signed lateral u (+ = left)
    const th = TH[best], tx = Math.sin(th), tz = Math.cos(th);
    const dx = x - X[best], dz = z - Z[best];
    const along = dx * tx + dz * tz;
    out.i = best; out.s = clamp(best * STEP + along, 0, (N - 1) * STEP);
    out.u = dx * tz - dz * tx;   // left normal = (cos th, -sin th)
    out.d = Math.abs(out.u);
    return out;
  }

  // ---- slope limiter: cut and fill slopes of at most ~38 degrees around the course ----
  // U = lowest cone (track height + K*dist) above the course, L = highest cone below it; natural ground is clamped
  // between them so deep cuts become sloped banks instead of vertical walls. Both fields are continuous.
  const FC = 2, FPAD = 96, K = 0.78;
  const fx0 = minX - FPAD, fz0 = minZ - FPAD;
  const FW = Math.ceil((maxX - minX + 2 * FPAD) / FC) + 1, FH = Math.ceil((maxZ - minZ + 2 * FPAD) / FC) + 1;
  const FU = new Float32Array(FW * FH).fill(1e9), FL = new Float32Array(FW * FH).fill(-1e9), FD = new Float32Array(FW * FH).fill(1e9);
  for (let i = 0; i < N; i++) {
    const th = TH[i], c = Math.cos(th), sn = Math.sin(th);
    for (let u = -HALF_W; u <= HALF_W + 1e-6; u += 1.2) {
      const x = X[i] + c * u, z = Z[i] - sn * u;
      const gx = Math.round((x - fx0) / FC), gz = Math.round((z - fz0) / FC), k = gz * FW + gx;
      const t = trackSurface(i * STEP, u);
      FU[k] = Math.min(FU[k], t); FL[k] = Math.max(FL[k], t); FD[k] = 0;
    }
  }
  {
    const D1 = FC, D2 = FC * Math.SQRT2;
    const relax = (k, n, d) => {
      const a = FU[n] + K * d; if (a < FU[k]) FU[k] = a;
      const b = FL[n] - K * d; if (b > FL[k]) FL[k] = b;
      const e = FD[n] + d; if (e < FD[k]) FD[k] = e;
    };
    for (let pass = 0; pass < 2; pass++) {
      for (let z = 1; z < FH - 1; z++) for (let x = 1; x < FW - 1; x++) {
        const k = z * FW + x;
        relax(k, k - 1, D1); relax(k, k - FW, D1); relax(k, k - FW - 1, D2); relax(k, k - FW + 1, D2);
      }
      for (let z = FH - 2; z > 0; z--) for (let x = FW - 2; x > 0; x--) {
        const k = z * FW + x;
        relax(k, k + 1, D1); relax(k, k + FW, D1); relax(k, k + FW + 1, D2); relax(k, k + FW - 1, D2);
      }
    }
  }
  function field(arr, x, z) {
    const fx = clamp((x - fx0) / FC, 0, FW - 1.001), fz = clamp((z - fz0) / FC, 0, FH - 1.001);
    const ix = Math.floor(fx), iz = Math.floor(fz), tx = fx - ix, tz = fz - iz, k = iz * FW + ix;
    return (arr[k] * (1 - tx) + arr[k + 1] * tx) * (1 - tz) + (arr[k + FW] * (1 - tx) + arr[k + FW + 1] * tx) * tz;
  }
  function limitSlope(base, x, z) {
    const d = field(FD, x, z);
    if (d > 88) return base;
    const h = clamp(base, field(FL, x, z), field(FU, x, z));
    return lerp(h, base, smoothstep(60, 88, d));   // hand back to the untouched mountains far from the course
  }

  // ---- alpine tarn: a flat-ish spot beside the lower course, carved into the natural ground ----
  const lake = (() => {
    let best = null;
    const R = 24;
    for (let i = 650; i < N - 140; i += 6) for (const side of [-1, 1]) for (const off of [R + 17, R + 26]) {
      const th = TH[i], cx = X[i] + Math.cos(th) * off * side, cz = Z[i] - Math.sin(th) * off * side;
      let md = Infinity; for (let j = 0; j < N; j += 3) md = Math.min(md, (cx - X[j]) ** 2 + (cz - Z[j]) ** 2);
      if (Math.sqrt(md) < R + 15) continue;
      const e = 18, gx = mountain(cx + e, cz) - mountain(cx - e, cz), gz = mountain(cx, cz + e) - mountain(cx, cz - e);
      const slope = Math.hypot(gx, gz) / (2 * e);
      const score = slope + Math.abs(off - R - 20) * 0.002;
      if (!best || score < best.score) best = { x: cx, z: cz, r: R, score, s: i };
    }
    let lo = Infinity;
    for (let a = 0; a < 24; a++) { const t = a / 24 * Math.PI * 2; lo = Math.min(lo, mountain(best.x + Math.cos(t) * R, best.z + Math.sin(t) * R)); }
    best.level = lo - 0.6;
    return best;
  })();
  function lakeShape(x, z) {   // normalised radius with an irregular shoreline
    const dx = x - lake.x, dz = z - lake.z;
    return Math.hypot(dx, dz) / (lake.r * (1 + 0.16 * noise2(x / 17 + 3, z / 17) + 0.06 * noise2(x / 6, z / 6)));
  }
  function carveLake(base, x, z) {
    const dx = x - lake.x, dz = z - lake.z;
    if (dx * dx + dz * dz > (lake.r * 2.2) ** 2) return base;
    const r = lakeShape(x, z);
    const rim = lake.level + 0.45;
    if (r < 1) return rim - 2.6 * (1 - r * r) + 0.25 * noise2(x / 4, z / 4) * (1 - r);
    return lerp(rim, base, smoothstep(1, 1.75, r));
  }
  const inLake = (x, z, margin = 1) => (x - lake.x) ** 2 + (z - lake.z) ** 2 < (lake.r * 1.4 * margin) ** 2 && lakeShape(x, z) < margin;

  function heightAt(x, z) {
    const base = limitSlope(carveLake(mountain(x, z) + detail(x, z), x, z), x, z);
    const q = nearest(x, z);
    if (q.d === Infinity) return base;
    const w = 1 - smoothstep(HALF_W, HALF_W + SHOULDER, q.d);
    if (w <= 0) return base;
    // natural ground near the course: valley walls rising away from the track
    const ts = trackSurface(q.s, q.u);
    return lerp(base, ts, w);
  }
  function normalAt(x, z, e = 0.5) {
    const hx = heightAt(x + e, z) - heightAt(x - e, z);
    const hz = heightAt(x, z + e) - heightAt(x, z - e);
    const l = Math.hypot(hx, 2 * e, hz);
    return [-hx / l, (2 * e) / l, -hz / l];
  }
  function pointAt(s) {
    return { x: sampleArr(X, s), z: sampleArr(Z, s), th: sampleArr(TH, s), y: trackSurface(s, 0) };
  }
  const length = (N - 1) * STEP;
  const checkpoints = [];
  for (let c = 1; c <= 5; c++) checkpoints.push(Math.round((length - 30) * c / 6));
  return {
    N, X, Z, TH, Y, curvature: k1Arr, features, length, checkpoints,
    finish: length - 25, start: 12,
    bounds: { minX, maxX, minZ, maxZ },
    nearest, heightAt, normalAt, trackSurface, pointAt, roughAt, bank, lake, inLake,
    curvAt: (s) => sampleArr(k1Arr, s),
  };
}
