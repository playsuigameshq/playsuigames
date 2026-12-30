// Procedural sound for Lofi Snowball Fight (no audio files): whooshes, splats, hits, whistles, a cheer,
// soft wind and a gentle lofi loop.
const NOTE = (n) => 440 * Math.pow(2, (n - 69) / 12);

export class Sfx {
  constructor() { this.ctx = null; this.muted = false; }
  start() {
    if (this.ctx) { this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    const ctx = (this.ctx = new AC({ latencyHint: 'interactive' }));
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 3; comp.connect(ctx.destination);
    this.master = ctx.createGain(); this.master.gain.value = 0.9; this.master.connect(comp);
    this.white = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = this.white.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // wind bed
    const w = ctx.createBufferSource(); w.buffer = this.white; w.loop = true;
    const wf = ctx.createBiquadFilter(); wf.type = 'bandpass'; wf.frequency.value = 420; wf.Q.value = 0.6;
    const wg = ctx.createGain(); wg.gain.value = 0.035; w.connect(wf); wf.connect(wg); wg.connect(this.master); w.start();
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.07; const lg = ctx.createGain(); lg.gain.value = 180; lfo.connect(lg); lg.connect(wf.frequency); lfo.start();
    this.music();
  }
  setMuted(m) { this.muted = m; if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.9, this.ctx.currentTime, 0.05); }
  noise(t, dur, f0, f1, q, gain, type = 'bandpass') {
    const ctx = this.ctx, s = ctx.createBufferSource(); s.buffer = this.white;
    const f = ctx.createBiquadFilter(); f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + Math.min(0.02, dur * 0.2)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(this.master); s.start(t, Math.random()); s.stop(t + dur + 0.05);
  }
  tone(t, dur, f0, f1, gain, type = 'sine') {
    const ctx = this.ctx, o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.05);
  }
  vol(dist) { return Math.max(0.08, 1 / (1 + dist * 0.12)); }
  throw(dist = 0, power = 0.5) { if (!this.ctx) return; const t = this.ctx.currentTime; this.noise(t, 0.22 + power * 0.1, 900, 2600, 1.2, 0.25 * this.vol(dist)); }
  splat(dist = 0) { if (!this.ctx) return; const t = this.ctx.currentTime, v = this.vol(dist); this.noise(t, 0.16, 1800, 500, 0.8, 0.5 * v, 'lowpass'); this.noise(t, 0.08, 4000, 2500, 1, 0.12 * v); }
  hit(isMe = false) {
    if (!this.ctx) return; const t = this.ctx.currentTime;
    this.noise(t, 0.18, 1600, 400, 0.8, 0.7, 'lowpass');
    this.tone(t + 0.02, 0.2, isMe ? 220 : 520, isMe ? 140 : 380, 0.18, 'triangle');
  }
  ko(good) {
    if (!this.ctx) return; const t = this.ctx.currentTime;
    const seq = good ? [72, 76, 79, 84] : [67, 63, 60];
    seq.forEach((n, i) => this.tone(t + i * 0.09, 0.22, NOTE(n), NOTE(n) * 1.001, 0.16, 'triangle'));
  }
  scoop() { if (!this.ctx) return; const t = this.ctx.currentTime; this.noise(t, 0.12, 700, 300, 0.7, 0.18, 'lowpass'); }
  whistle(long = false) {
    if (!this.ctx) return; const t = this.ctx.currentTime, d = long ? 0.9 : 0.35;
    const o = this.ctx.createOscillator(); o.type = 'sine'; o.frequency.value = 2900;
    const lfo = this.ctx.createOscillator(); lfo.frequency.value = 38; const lg = this.ctx.createGain(); lg.gain.value = 140; lfo.connect(lg); lg.connect(o.frequency);
    const g = this.ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.12, t + 0.02); g.gain.setValueAtTime(0.12, t + d - 0.05); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.connect(g); g.connect(this.master); o.start(t); lfo.start(t); o.stop(t + d + 0.05); lfo.stop(t + d + 0.05);
  }
  cheer() { if (!this.ctx) return; const t = this.ctx.currentTime; for (let i = 0; i < 10; i++) this.noise(t + i * 0.12, 0.9, 900 + Math.random() * 900, 600, 0.9, 0.12); }
  beep(hi = false) { if (!this.ctx) return; const t = this.ctx.currentTime; this.tone(t, hi ? 0.4 : 0.18, hi ? 1320 : 660, hi ? 1320 : 660, 0.16, 'square'); }
  // a soft lofi loop: Rhodes-ish chords over a lazy beat
  music() {
    const ctx = this.ctx, bus = ctx.createGain(); bus.gain.value = 0.22;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2400; bus.connect(lp); lp.connect(this.master);
    const chords = [[57, 60, 64, 67], [53, 57, 60, 64], [55, 59, 62, 65], [52, 55, 59, 62]];
    const bar = 2.6; let next = ctx.currentTime + 0.2, k = 0;
    const sched = () => {
      while (next < ctx.currentTime + 1.5) {
        const ch = chords[k % 4];
        ch.forEach((n, i) => {
          const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = NOTE(n);
          const g = ctx.createGain(); const t = next + i * 0.03;
          g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.09, t + 0.04); g.gain.exponentialRampToValueAtTime(0.0001, t + bar * 0.95);
          o.connect(g); g.connect(bus); o.start(t); o.stop(t + bar);
        });
        for (let b = 0; b < 4; b++) {
          const t = next + b * bar / 4;
          if (b % 2 === 0) { const o = ctx.createOscillator(); o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(45, t + 0.18); const g = ctx.createGain(); g.gain.setValueAtTime(0.5, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.25); o.connect(g); g.connect(bus); o.start(t); o.stop(t + 0.3); }
          else { const s = ctx.createBufferSource(); s.buffer = this.white; const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1800; const g = ctx.createGain(); g.gain.setValueAtTime(0.18, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.15); s.connect(f); f.connect(g); g.connect(bus); s.start(t); s.stop(t + 0.2); }
          const h = ctx.createBufferSource(); h.buffer = this.white; const hf = ctx.createBiquadFilter(); hf.type = 'highpass'; hf.frequency.value = 7000; const hg = ctx.createGain(); hg.gain.setValueAtTime(0.05, t + bar / 8); hg.gain.exponentialRampToValueAtTime(0.001, t + bar / 8 + 0.05); h.connect(hf); hf.connect(hg); hg.connect(bus); h.start(t + bar / 8); h.stop(t + bar / 8 + 0.08);
        }
        next += bar; k++;
      }
      setTimeout(sched, 400);
    };
    sched();
  }
}
