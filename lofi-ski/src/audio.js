// Fully procedural audio for Lofi Ski (no audio files): snow hiss under the skis, wind, music.
import { Music } from './music.js';
const NOTE = (n) => 440 * Math.pow(2, (n - 69) / 12);

// "Powder Day" - bright tropical house, 124 BPM, F major. Fmaj7 - Dm7 - Bbmaj7 - C
const SONG = {
  bpm: 124, swing: 0, gain: 1, rev: 0.3,
  chords: [
    { root: 41, notes: [57, 60, 64, 65] }, { root: 38, notes: [57, 60, 62, 65] },
    { root: 46, notes: [57, 58, 62, 65] }, { root: 48, notes: [55, 60, 64, 67] },
  ],
  stabInst: 'marimba', stabOct: 12, stabs: [[2, 1, 0.1], [6, 1, 0.1], [10, 1, 0.1], [14, 1, 0.085]],   // off-beat mallet chords
  bass: [[0, 0, 3], [3, 0, 1], [6, 0, 2], [8, 0, 3], [11, 12, 1], [14, 7, 2]], bassVel: 0.11,
  kick: [0, 4, 8, 12], clap: [4, 12], clapVel: 0.07, hat: [2, 6, 10, 14], hatVel: 0.03,
  pad: true, padVel: 0.016,
  leadInst: 'bell', leadVel: 0.14,
  lead: [
    [[0, 81, 2], [2, 84, 2], [4, 86, 2], [6, 84, 2], [8, 81, 3], [11, 79, 1], [12, 77, 4]],
    [[0, 81, 2], [2, 79, 2], [4, 77, 2], [6, 74, 2], [8, 77, 6], [14, 79, 2]],
    [[0, 81, 2], [2, 82, 2], [4, 86, 4], [8, 84, 2], [10, 82, 2], [12, 81, 4]],
    [[0, 79, 4], [4, 76, 2], [6, 79, 2], [8, 84, 6], [14, 79, 2]],
    [[0, 81, 2], [2, 84, 2], [4, 86, 2], [6, 84, 2], [8, 81, 3], [11, 79, 1], [12, 77, 4]],
    [[0, 81, 2], [2, 79, 2], [4, 77, 2], [6, 74, 2], [8, 77, 6], [14, 79, 2]],
    [[0, 86, 2], [2, 89, 2], [4, 86, 2], [6, 84, 2], [8, 82, 4], [12, 81, 4]],
    [[0, 79, 2], [2, 81, 2], [4, 84, 4], [8, 79, 8]],
  ],
  arp: { inst: 'marimba', every: 1, pattern: [0, 2, 1, 3, 2, 4, 3, 5], oct: 1, vel: 0.05 },
};


export class AudioEngine {
  constructor() { this.ctx = null; this.started = false; this.muted = false; this.birdT = 3; this.bumpT = 0; this.layers = 1; }

  start() {
    if (this.started) { this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    const ctx = (this.ctx = new AC({ latencyHint: 'interactive' }));
    this.started = true;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -12; comp.ratio.value = 3.5; comp.attack.value = 0.005; comp.release.value = 0.25;
    comp.connect(ctx.destination);
    this.master = ctx.createGain(); this.master.gain.value = 0.9; this.master.connect(comp);
    this.reverb = ctx.createConvolver(); this.reverb.buffer = this.impulse(2.2, 2.6);
    this.revSend = ctx.createGain(); this.revSend.gain.value = 0.4; this.revSend.connect(this.reverb); this.reverb.connect(this.master);
    this.musicBus = ctx.createGain(); this.musicBus.gain.value = 0;
    const mlp = ctx.createBiquadFilter(); mlp.type = 'lowpass'; mlp.frequency.value = 9000;
    this.musicBus.connect(mlp); mlp.connect(this.master);
    this.ambBus = ctx.createGain(); this.ambBus.gain.value = 0.9; this.ambBus.connect(this.master);
    this.sfxBus = ctx.createGain(); this.sfxBus.gain.value = 1.0; this.sfxBus.connect(this.master);
    this.white = this.noise('white', 3); this.brown = this.noise('brown', 4);
    this.gravel = this.grains(3); this.hub = this.freehub();
    this.setupLoops(); this.setupMusic();
    this.musicBus.gain.setTargetAtTime(0.42, ctx.currentTime, 1.2);
  }
  setMuted(m) { this.muted = m; if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.9, this.ctx.currentTime, 0.05); }

  // ---------- buffers ----------
  noise(kind, secs) {
    const ctx = this.ctx, n = Math.floor(ctx.sampleRate * secs), b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0);
    let last = 0;
    for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; if (kind === 'brown') { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w; }
    return b;
  }
  grains(secs) {      // gravel crunch: dense random clicks of varied size
    const ctx = this.ctx, sr = ctx.sampleRate, n = Math.floor(sr * secs), b = ctx.createBuffer(1, n, sr), d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * 0.04;
    for (let k = 0; k < secs * 900; k++) {
      const p = Math.floor(Math.random() * n), a = (Math.random() ** 2) * (Math.random() < 0.5 ? -1 : 1), len = 20 + Math.random() * 120;
      for (let j = 0; j < len && p + j < n; j++) d[p + j] += a * Math.exp(-j / (len / 4)) * Math.sin(j * (0.6 + Math.random() * 0.2));
    }
    return b;
  }
  freehub() {         // ratchet clicks, 1 s with 48 clicks (pitch via playbackRate)
    const ctx = this.ctx, sr = ctx.sampleRate, n = sr, b = ctx.createBuffer(1, n, sr), d = b.getChannelData(0);
    for (let k = 0; k < 48; k++) { const p = Math.floor(k * n / 48); for (let j = 0; j < 90; j++) d[p + j] += Math.exp(-j / 14) * Math.sin(j * 1.9) * 0.8 + (Math.random() - 0.5) * Math.exp(-j / 8) * 0.4; }
    return b;
  }
  vinyl(secs) {
    const ctx = this.ctx, n = Math.floor(ctx.sampleRate * secs), b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < n; i++) { d[i] = (Math.random() * 2 - 1) * 0.015; if (Math.random() < 0.0003) { const a = Math.random() * 0.6; for (let k = 0; k < 30 && i + k < n; k++) d[i + k] += a * Math.exp(-k / 5); } }
    return b;
  }
  impulse(secs, decay) {
    const ctx = this.ctx, n = Math.floor(ctx.sampleRate * secs), b = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, decay); }
    return b;
  }
  loop(buf, rate = 1) { const s = this.ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.playbackRate.value = rate; s.start(0, Math.random() * buf.duration); return s; }
  chain(...nodes) { for (let i = 0; i < nodes.length - 1; i++) nodes[i].connect(nodes[i + 1]); return nodes[nodes.length - 1]; }
  filt(type, f, Q = 0.7) { const b = this.ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = Q; return b; }
  gain(v = 0) { const g = this.ctx.createGain(); g.gain.value = v; return g; }

  // ---------- continuous loops ----------
  setupLoops() {
    // mountain wind (howl)
    this.windBp = this.filt('bandpass', 420, 1.2); this.windG = this.gain(0);
    this.chain(this.loop(this.white, 0.6), this.windBp, this.windG, this.ambBus);
    // speed wind rush
    this.rushHp = this.filt('highpass', 600); this.rushLp = this.filt('lowpass', 2500); this.rushG = this.gain(0);
    this.chain(this.loop(this.white), this.rushHp, this.rushLp, this.rushG, this.sfxBus);
    // tyre roll: low rumble + gravel grains
    this.rumbleLp = this.filt('lowpass', 180); this.rumbleG = this.gain(0);
    this.chain(this.loop(this.brown), this.rumbleLp, this.rumbleG, this.sfxBus);
    this.gravelSrc = this.loop(this.gravel); this.gravelBp = this.filt('bandpass', 2400, 0.6); this.gravelG = this.gain(0);
    this.chain(this.gravelSrc, this.gravelBp, this.gravelG, this.sfxBus);
    // snow hiss
    this.snowBp = this.filt('bandpass', 5200, 0.8); this.snowG = this.gain(0);
    this.chain(this.loop(this.white, 0.8), this.snowBp, this.snowG, this.sfxBus);
    // freehub
    this.hubSrc = this.loop(this.hub); this.hubHp = this.filt('highpass', 1800); this.hubG = this.gain(0);
    this.chain(this.hubSrc, this.hubHp, this.hubG, this.sfxBus);
    // chain whir while pedalling
    this.chainBp = this.filt('bandpass', 900, 3); this.chainG = this.gain(0);
    this.chain(this.loop(this.gravel, 0.5), this.chainBp, this.chainG, this.sfxBus);
    // brake squeal
    this.squeal = this.ctx.createOscillator(); this.squeal.type = 'sine'; this.squeal.frequency.value = 1850;
    const sq2 = this.ctx.createOscillator(); sq2.type = 'sine'; sq2.frequency.value = 3712;
    this.squealG = this.gain(0); const sg2 = this.gain(0.35);
    this.squeal.connect(this.squealG); sq2.connect(sg2); sg2.connect(this.squealG); this.squealG.connect(this.sfxBus);
    this.squeal.start(); sq2.start();
  }

  // ---------- music (see music.js; each game has its own song) ----------
  setupMusic() { this.music = new Music(this, SONG); this.music.layers = this.layers; }
  setLayers(n) { this.layers = n; if (this.music) this.music.layers = n; }

  // ---------- one-shots ----------
  thump(vol = 0.6, f0 = 120) {
    const ctx = this.ctx, t = ctx.currentTime;
    const o = ctx.createOscillator(); o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(38, t + 0.16);
    const g = this.gain(0); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    o.connect(g); g.connect(this.sfxBus); o.start(t); o.stop(t + 0.32);
    const n = ctx.createBufferSource(); n.buffer = this.gravel; const ng = this.gain(0); ng.gain.setValueAtTime(vol * 0.9, t); ng.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
    this.chain(n, this.filt('bandpass', 1600, 0.6), ng, this.sfxBus); n.start(t, Math.random()); n.stop(t + 0.3);
    // suspension clank
    const c = ctx.createOscillator(); c.type = 'square'; c.frequency.value = 610; const cg = this.gain(0); cg.gain.setValueAtTime(vol * 0.05, t); cg.gain.exponentialRampToValueAtTime(0.0005, t + 0.06);
    this.chain(c, this.filt('bandpass', 1200, 4), cg, this.sfxBus); c.start(t); c.stop(t + 0.08);
  }
  land(vn) { if (!this.started) return; this.thump(Math.min(1, 0.25 + vn / 10), 130); }
  jump() {
    if (!this.started) return; const ctx = this.ctx, t = ctx.currentTime;
    const n = ctx.createBufferSource(); n.buffer = this.white; const bp = this.filt('bandpass', 700, 1); const g = this.gain(0);
    bp.frequency.setValueAtTime(400, t); bp.frequency.exponentialRampToValueAtTime(1800, t + 0.3);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.18, t + 0.08); g.gain.exponentialRampToValueAtTime(0.001, t + 0.4);
    this.chain(n, bp, g, this.sfxBus); n.start(t, Math.random()); n.stop(t + 0.42);
  }
  crash() {
    if (!this.started) return; const t = this.ctx.currentTime;
    for (let i = 0; i < 4; i++) setTimeout(() => this.thump(0.7 - i * 0.12, 90 + Math.random() * 60), i * 140 + Math.random() * 60);
    const o = this.ctx.createOscillator(); o.type = 'triangle'; o.frequency.setValueAtTime(2600, t); o.frequency.exponentialRampToValueAtTime(900, t + 0.4);
    const g = this.gain(0); g.gain.setValueAtTime(0.06, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
    this.chain(o, g, this.sfxBus); o.start(t); o.stop(t + 0.5);
  }
  beep(f = 880, dur = 0.18, vol = 0.25) {
    if (!this.started) return; const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator(); o.type = 'square'; o.frequency.value = f;
    const g = this.gain(0); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    this.chain(o, this.filt('lowpass', 3000), g, this.sfxBus); o.start(t); o.stop(t + dur + 0.02);
  }
  chime() {
    if (!this.started) return; const t = this.ctx.currentTime;
    [76, 81, 88].forEach((m, i) => { const o = this.ctx.createOscillator(); o.type = 'sine'; o.frequency.value = NOTE(m); const g = this.gain(0); g.gain.setValueAtTime(0, t + i * 0.08); g.gain.linearRampToValueAtTime(0.18, t + i * 0.08 + 0.01); g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.08 + 0.7); o.connect(g); g.connect(this.sfxBus); g.connect(this.revSend); o.start(t + i * 0.08); o.stop(t + i * 0.08 + 0.75); });
  }
  fanfare(win) {
    if (!this.started) return; const t = this.ctx.currentTime;
    const seq = win ? [72, 76, 79, 84, 79, 84, 88] : [69, 72, 76, 74];
    seq.forEach((m, i) => { const o = this.ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = NOTE(m); const g = this.gain(0); const st = t + i * 0.14; g.gain.setValueAtTime(0, st); g.gain.linearRampToValueAtTime(0.09, st + 0.02); g.gain.exponentialRampToValueAtTime(0.001, st + (i === seq.length - 1 ? 1.4 : 0.3)); this.chain(o, this.filt('lowpass', 2600), g); g.connect(this.sfxBus); g.connect(this.revSend); o.start(st); o.stop(st + 1.5); });
    // crowd cheer
    const n = this.ctx.createBufferSource(); n.buffer = this.white; const g = this.gain(0);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(win ? 0.16 : 0.08, t + 0.4); g.gain.setTargetAtTime(0.0001, t + 2.2, 0.6);
    this.chain(n, this.filt('bandpass', 1300, 0.4), g, this.sfxBus); n.start(t); n.stop(t + 4.5);
  }
  whoosh(pan = 0) {
    if (!this.started) return; const t = this.ctx.currentTime;
    const n = this.ctx.createBufferSource(); n.buffer = this.white; const p = this.ctx.createStereoPanner(); p.pan.value = pan;
    const bp = this.filt('bandpass', 900, 0.8); bp.frequency.setValueAtTime(500, t); bp.frequency.exponentialRampToValueAtTime(2200, t + 0.25); bp.frequency.exponentialRampToValueAtTime(600, t + 0.6);
    const g = this.gain(0); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.14, t + 0.2); g.gain.exponentialRampToValueAtTime(0.001, t + 0.65);
    this.chain(n, bp, g, p, this.sfxBus); n.start(t, Math.random()); n.stop(t + 0.7);
  }
  bird() {
    const ctx = this.ctx; let t = ctx.currentTime + 0.05;
    const g0 = this.gain(0.08); const p = ctx.createStereoPanner(); p.pan.value = Math.random() * 1.6 - 0.8; g0.connect(p); p.connect(this.ambBus); g0.connect(this.revSend);
    const base = 2600 + Math.random() * 1500;
    for (let i = 0; i < 3 + Math.floor(Math.random() * 5); i++) {
      const o = ctx.createOscillator(); const f = base * (0.85 + Math.random() * 0.3);
      o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * (Math.random() < 0.5 ? 1.4 : 0.75), t + 0.07);
      const g = this.gain(0); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.5, t + 0.01); g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
      o.connect(g); g.connect(g0); o.start(t); o.stop(t + 0.1); t += 0.09 + Math.random() * 0.08;
    }
  }

  // ---------- per-frame ----------
  update(dt, st) {
    if (!this.started) return;
    const t = this.ctx.currentTime, v = st.speed || 0, k = 0.08;
    const grounded = st.grounded && !st.crashed;
    const roll = grounded ? Math.min(1, v / 14) : 0;
    this.windG.gain.setTargetAtTime(0.05 + Math.min(0.12, Math.max(0, (st.elev - 150) / 900)), t, 0.5);
    this.windBp.frequency.setTargetAtTime(380 + Math.sin(t * 0.3) * 120 + Math.sin(t * 0.71) * 60, t, 0.4);
    this.rushG.gain.setTargetAtTime(Math.min(0.32, v * v * 0.0011), t, k);
    this.rushLp.frequency.setTargetAtTime(1500 + v * 140, t, k);
    const surf = st.surface;
    const gravel = true;          // skis on snow: a soft hiss that rises with speed and gets coarser on moguls / powder
    this.rumbleG.gain.setTargetAtTime(roll * (surf === 'rock' ? 0.55 : 0.32), t, k);
    this.gravelG.gain.setTargetAtTime(roll * (surf === 'moguls' ? 0.42 : surf === 'powder' ? 0.3 : 0.24) * (st.braking ? 1.8 : 1), t, k);
    this.gravelSrc.playbackRate.setTargetAtTime(0.55 + v * 0.06, t, k);
    this.gravelBp.frequency.setTargetAtTime(surf === 'powder' ? 1300 : st.braking ? 2000 : 3400, t, 0.2);
    this.snowG.gain.setTargetAtTime(surf === 'snow' ? roll * 0.22 : 0, t, k);
    const coasting = grounded && !st.pedaling && v > 1.2;
    this.hubG.gain.setTargetAtTime(0, t, 0.05);   // no freehub on skis
    this.hubSrc.playbackRate.setTargetAtTime(0.4 + v * 0.16, t, 0.05);
    this.chainG.gain.setTargetAtTime(st.pedaling ? 0.05 : 0, t, 0.05);
    this.squealG.gain.setTargetAtTime(st.braking && v > 5 && grounded ? Math.min(0.03, (v - 5) * 0.004) : 0, t, 0.04);
    // rough ground thumps
    if (grounded && st.rough && v > 3) { this.bumpT -= dt; if (this.bumpT <= 0) { this.thump(0.12 + Math.random() * 0.15, 160 + Math.random() * 60); this.bumpT = 0.07 + Math.random() * 0.12; } }
    // birds in the lower forest
    if (st.elev < 190) { this.birdT -= dt; if (this.birdT <= 0) { this.bird(); this.birdT = 2.5 + Math.random() * 5; } }
  }
}
