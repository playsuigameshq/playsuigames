// Procedural soundtrack: a 16th-note sequencer that plays a composed song (chords, bass line, drums,
// a written lead hook and an arpeggio) with soft, rounded instruments. Layers build up as the race goes on:
//   1 = drums + bass + chords, 2 = + lead hook, 3 = + arpeggio and shaker.
// Kept deliberately gentle: no harsh saws, quiet hats, everything low-passed and lightly ducked under the kick.
const NOTE = (n) => 440 * Math.pow(2, (n - 69) / 12);

export class Music {
  constructor(eng, song) {
    this.e = eng; this.ctx = eng.ctx; this.song = song; this.layers = 1;
    const ctx = this.ctx;
    this.out = eng.gain(song.gain ?? 1); this.out.connect(eng.musicBus);
    this.duck = eng.gain(1); this.duck.connect(this.out);              // chords and pad breathe with the kick
    this.rev = eng.gain(song.rev ?? 0.25); this.rev.connect(eng.revSend);
    this.delay = ctx.createDelay(1.5); this.delay.delayTime.value = (60 / song.bpm) * 0.75;   // dotted-8th echo
    const fb = eng.gain(0.26), dl = eng.filt('lowpass', 2200), dOut = eng.gain(0.5);
    this.delay.connect(dl); dl.connect(fb); fb.connect(this.delay); dl.connect(dOut); dOut.connect(this.out);
    this.stepN = 0; this.nextTime = ctx.currentTime + 0.25;
    this.timer = setInterval(() => this.schedule(), 25);
  }

  schedule() {
    const s = this.song, ctx = this.ctx, e = 60 / s.bpm / 4;
    while (this.nextTime < ctx.currentTime + 0.15) {
      const st = this.stepN % 16, bar = Math.floor(this.stepN / 16), L = this.layers;
      const ch = s.chords[bar % s.chords.length];
      const t = this.nextTime + (st % 2 ? e * (s.swing || 0) : 0);
      if (st === 0 && s.pad) this.pad(t, ch.notes, e * 16);
      for (const [k, len, vel] of s.stabs) if (k === st) ch.notes.forEach((n, i) => this[s.stabInst](t + i * 0.007, n + (s.stabOct || 0), vel, e * len));
      for (const [k, iv, len] of s.bass) if (k === st) this.bass(t, ch.root + iv, e * len);
      if (L >= 1) {
        if (s.kick.includes(st)) this.kick(t);
        if (s.clap.includes(st)) this.clap(t);
        if (s.hat.includes(st)) this.hat(t, s.hatVel);
        if (L >= 3 && st % 2) this.shaker(t, s.hatVel * 0.5);
      }
      if (L >= 2) for (const [k, n, len] of s.lead[bar % s.lead.length]) if (k === st) this[s.leadInst](t, n, e * len);
      if (L >= 3 && s.arp && st % s.arp.every === 0) {
        const idx = s.arp.pattern[(st / s.arp.every) % s.arp.pattern.length], nn = ch.notes.length;
        this[s.arp.inst](t, ch.notes[idx % nn] + 12 * (Math.floor(idx / nn) + s.arp.oct), s.arp.vel, e * s.arp.every * 0.9);
      }
      this.nextTime += e; this.stepN++;
    }
  }

  // ---------- instruments ----------
  osc(type, f, t, stop) { const o = this.ctx.createOscillator(); o.type = type; o.frequency.value = f; o.start(t); o.stop(stop); return o; }
  env(t, peak, a, dur, rel) {
    const g = this.e.gain(0);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + a);
    g.gain.setTargetAtTime(peak * 0.6, t + a, dur * 0.5); g.gain.setTargetAtTime(0.0001, t + dur, rel);
    return g;
  }
  rhodes(t, m, vel, dur) {        // warm electric piano
    const f = NOTE(m), end = t + dur + 1.2;
    const g = this.e.gain(0); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vel, t + 0.008);
    g.gain.exponentialRampToValueAtTime(vel * 0.4, t + 0.35); g.gain.setTargetAtTime(0.0001, t + dur, 0.12);
    const bell = this.e.gain(0); bell.gain.setValueAtTime(vel * 0.25, t); bell.gain.setTargetAtTime(0.0001, t, 0.08);
    const lp = this.e.filt('lowpass', 2100);
    this.osc('sine', f, t, end).connect(g); this.osc('sine', f * 2, t, end).connect(bell); bell.connect(g);
    g.connect(lp); lp.connect(this.duck); lp.connect(this.rev);
  }
  marimba(t, m, vel, dur) {       // wooden mallet: fundamental + fast-dying 4th partial
    const f = NOTE(m), end = t + 0.9;
    const g = this.e.gain(0); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vel, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + Math.min(0.5, 0.18 + dur));
    const p = this.e.gain(0); p.gain.setValueAtTime(vel * 0.5, t); p.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
    this.osc('sine', f, t, end).connect(g); this.osc('sine', f * 3.98, t, end).connect(p);
    const sum = this.e.gain(1); g.connect(sum); p.connect(sum); sum.connect(this.duck); sum.connect(this.rev);
  }
  bell(t, m, dur) {               // glockenspiel lead with a soft echo
    const f = NOTE(m), vel = this.song.leadVel, end = t + dur + 1.6;
    const g = this.e.gain(0); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vel, t + 0.005);
    g.gain.exponentialRampToValueAtTime(vel * 0.25, t + 0.4); g.gain.setTargetAtTime(0.0001, t + dur, 0.25);
    const h = this.e.gain(0); h.gain.setValueAtTime(vel * 0.35, t); h.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    this.osc('sine', f, t, end).connect(g); this.osc('sine', f * 2.756, t, end).connect(h); h.connect(g);
    g.connect(this.out); g.connect(this.delay); g.connect(this.rev);
  }
  softLead(t, m, dur) {           // rounded synth lead, two triangles a hair apart, gentle vibrato
    const f = NOTE(m), vel = this.song.leadVel, end = t + dur + 0.6;
    const g = this.env(t, vel, 0.02, dur, 0.09), lp = this.e.filt('lowpass', 2300);
    const lfo = this.osc('sine', 5.2, t, end), lg = this.e.gain(f * 0.004); lfo.connect(lg);
    for (const d of [0.998, 1.002]) { const o = this.osc('triangle', f * d, t, end); lg.connect(o.frequency); o.connect(g); }
    g.connect(lp); lp.connect(this.out); lp.connect(this.delay); lp.connect(this.rev);
  }
  pluck(t, m, vel, dur) {         // short filtered pluck for arpeggios
    const f = NOTE(m), end = t + 0.6;
    const g = this.e.gain(0); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vel, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + Math.min(0.4, dur + 0.15));
    const lp = this.e.filt('lowpass', 3200); lp.frequency.setValueAtTime(3200, t); lp.frequency.exponentialRampToValueAtTime(700, t + 0.15);
    this.osc('triangle', f, t, end).connect(g); g.connect(lp); lp.connect(this.out); lp.connect(this.delay);
  }
  pad(t, notes, dur) {
    const end = t + dur + 1.4, lp = this.e.filt('lowpass', 950);
    const g = this.e.gain(0); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(this.song.padVel, t + 0.5);
    g.gain.setTargetAtTime(0.0001, t + dur - 0.1, 0.35);
    for (const n of notes) for (const d of [0.996, 1.004]) this.osc('triangle', NOTE(n) * d, t, end).connect(g);
    g.connect(lp); lp.connect(this.duck); lp.connect(this.rev);
  }
  bass(t, m, dur) {
    const f = NOTE(m), end = t + dur + 0.4, vel = this.song.bassVel;
    const g = this.e.gain(0); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vel, t + 0.01);
    g.gain.setTargetAtTime(vel * 0.7, t + 0.01, 0.15); g.gain.setTargetAtTime(0.0001, t + dur, 0.05);
    const lp = this.e.filt('lowpass', 650, 1.2); lp.frequency.setValueAtTime(1100, t); lp.frequency.exponentialRampToValueAtTime(500, t + 0.12);
    this.osc('triangle', f, t, end).connect(g); this.osc('sine', f, t, end).connect(g);
    g.connect(lp); lp.connect(this.out);
  }
  kick(t) {
    const o = this.ctx.createOscillator(); o.frequency.setValueAtTime(125, t); o.frequency.exponentialRampToValueAtTime(46, t + 0.12);
    const g = this.e.gain(0); g.gain.setValueAtTime(0.34, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    o.connect(g); g.connect(this.out); o.start(t); o.stop(t + 0.34);
    this.duck.gain.setValueAtTime(0.6, t); this.duck.gain.linearRampToValueAtTime(1, t + 0.22);
  }
  noiseHit(t, type, f, Q, vel, decay, rev) {
    const n = this.ctx.createBufferSource(); n.buffer = this.e.white;
    const g = this.e.gain(0); g.gain.setValueAtTime(vel, t); g.gain.exponentialRampToValueAtTime(0.001, t + decay);
    const fl = this.e.filt(type, f, Q); n.connect(fl); fl.connect(g); g.connect(this.out); if (rev) g.connect(this.rev);
    n.start(t, Math.random() * 2); n.stop(t + decay + 0.02);
  }
  clap(t) { const v = this.song.clapVel; for (const d of [0, 0.011, 0.022]) this.noiseHit(t + d, 'bandpass', 1500, 0.9, v, d === 0.022 ? 0.14 : 0.012, true); }
  hat(t, vel) { this.noiseHit(t, 'highpass', 7000, 0.7, vel, 0.03, false); }
  shaker(t, vel) { this.noiseHit(t, 'bandpass', 5200, 1.2, vel, 0.045, false); }
}
