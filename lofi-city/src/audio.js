// Fully procedural audio: lofi music, nature ambience, NPC voices, SFX.
// Nothing is loaded from files; every sound is synthesized with Web Audio.

const NOTE = (n) => 440 * Math.pow(2, (n - 69) / 12);

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.started = false;
    this.listener = { x: 0, y: 0, z: 0, rx: 1, rz: 0 };
    this.timers = { bird: 3, gull: 5, cricket: 1, honk: 20, voice: 4 };
    this.musicLevel = 0;
  }

  start() {
    if (this.started) { this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    const ctx = (this.ctx = new AC({ latencyHint: 'playback' }));
    this.started = true;

    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 3; comp.attack.value = 0.01; comp.release.value = 0.3;
    comp.connect(ctx.destination);
    this.master = ctx.createGain(); this.master.gain.value = 0.9; this.master.connect(comp);

    this.reverb = ctx.createConvolver();
    this.reverb.buffer = this.makeImpulse(2.6, 2.2);
    this.revSend = ctx.createGain(); this.revSend.gain.value = 0.5;
    this.revSend.connect(this.reverb); this.reverb.connect(this.master);

    this.musicBus = ctx.createGain(); this.musicBus.gain.value = 0.0;
    this.musicTone = ctx.createBiquadFilter(); this.musicTone.type = 'lowpass'; this.musicTone.frequency.value = 3800;
    this.musicBus.connect(this.musicTone); this.musicTone.connect(this.master);
    this.ambBus = ctx.createGain(); this.ambBus.gain.value = 0.8; this.ambBus.connect(this.master);
    this.sfxBus = ctx.createGain(); this.sfxBus.gain.value = 0.9; this.sfxBus.connect(this.master);
    this.voiceBus = ctx.createGain(); this.voiceBus.gain.value = 0.85; this.voiceBus.connect(this.master);

    this.white = this.makeNoise('white', 3);
    this.brown = this.makeNoise('brown', 5);
    this.crackle = this.makeCrackle(4);


    this.setupAmbience();
    this.setupMusic();
    this.musicBus.gain.setTargetAtTime(0.55, ctx.currentTime, 1.5);
  }

  // ------------------------------------------------------------ buffers
  makeNoise(kind, secs) {
    const ctx = this.ctx, n = Math.floor(ctx.sampleRate * secs);
    const buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < n; i++) {
      const w = Math.random() * 2 - 1;
      if (kind === 'brown') { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w;
    }
    return buf;
  }
  makeCrackle(secs) {
    const ctx = this.ctx, n = Math.floor(ctx.sampleRate * secs);
    const buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) {
      d[i] = (Math.random() * 2 - 1) * 0.02;
      if (Math.random() < 0.0004) { const a = (Math.random() * 0.8 + 0.2) * (Math.random() < 0.5 ? -1 : 1); for (let k = 0; k < 40 && i + k < n; k++) d[i + k] += a * Math.exp(-k / 6); }
    }
    return buf;
  }
  makeImpulse(secs, decay) {
    const ctx = this.ctx, n = Math.floor(ctx.sampleRate * secs);
    const buf = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = buf.getChannelData(c); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, decay); }
    return buf;
  }
  loop(buf, rate = 1) {
    const s = this.ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.playbackRate.value = rate;
    s.loopStart = 0; s.start(0, Math.random() * buf.duration); return s;
  }

  // ------------------------------------------------------------ ambience
  setupAmbience() {
    const ctx = this.ctx;
    // Ocean: brown noise swell + white-noise wash
    const oSrc = this.loop(this.brown);
    const oLp = ctx.createBiquadFilter(); oLp.type = 'lowpass'; oLp.frequency.value = 520;
    const swell = ctx.createGain(); swell.gain.value = 0.55;
    const lfo1 = ctx.createOscillator(); lfo1.frequency.value = 0.11;
    const lfo1g = ctx.createGain(); lfo1g.gain.value = 0.35; lfo1.connect(lfo1g); lfo1g.connect(swell.gain); lfo1.start();
    const lfoF = ctx.createGain(); lfoF.gain.value = 260; lfo1.connect(lfoF); lfoF.connect(oLp.frequency);
    const wSrc = this.loop(this.white);
    const wBp = ctx.createBiquadFilter(); wBp.type = 'bandpass'; wBp.frequency.value = 1400; wBp.Q.value = 0.5;
    const wash = ctx.createGain(); wash.gain.value = 0.06;
    const lfo2 = ctx.createOscillator(); lfo2.frequency.value = 0.11; lfo2.start();
    const lfo2g = ctx.createGain(); lfo2g.gain.value = 0.055; lfo2.connect(lfo2g); lfo2g.connect(wash.gain);
    this.oceanG = ctx.createGain(); this.oceanG.gain.value = 0;
    oSrc.connect(oLp); oLp.connect(swell); swell.connect(this.oceanG);
    wSrc.connect(wBp); wBp.connect(wash); wash.connect(this.oceanG);
    this.oceanG.connect(this.ambBus);

    // Wind
    const wn = this.loop(this.white, 0.7);
    this.windBp = ctx.createBiquadFilter(); this.windBp.type = 'bandpass'; this.windBp.frequency.value = 500; this.windBp.Q.value = 0.8;
    this.windG = ctx.createGain(); this.windG.gain.value = 0;
    wn.connect(this.windBp); this.windBp.connect(this.windG); this.windG.connect(this.ambBus);
    this.windPhase = 0;

    // City hum
    const ch = this.loop(this.brown, 0.8);
    const chLp = ctx.createBiquadFilter(); chLp.type = 'lowpass'; chLp.frequency.value = 220;
    this.cityG = ctx.createGain(); this.cityG.gain.value = 0;
    ch.connect(chLp); chLp.connect(this.cityG); this.cityG.connect(this.ambBus);

    // Underwater muffle
    this.waterG = ctx.createGain(); this.waterG.gain.value = 0;
    const uw = this.loop(this.brown, 0.5);
    const uwLp = ctx.createBiquadFilter(); uwLp.type = 'lowpass'; uwLp.frequency.value = 300;
    uw.connect(uwLp); uwLp.connect(this.waterG); this.waterG.connect(this.ambBus);

    // Car engine (driven by nearest car)
    this.engOsc = ctx.createOscillator(); this.engOsc.type = 'sawtooth'; this.engOsc.frequency.value = 50;
    const engLp = ctx.createBiquadFilter(); engLp.type = 'lowpass'; engLp.frequency.value = 260;
    this.engG = ctx.createGain(); this.engG.gain.value = 0;
    this.engPan = ctx.createStereoPanner();
    this.engOsc.connect(engLp); engLp.connect(this.engG); this.engG.connect(this.engPan); this.engPan.connect(this.ambBus);
    this.engOsc.start();
  }

  // ------------------------------------------------------------ music
  setupMusic() {
    const ctx = this.ctx;
    this.musicIn = ctx.createGain(); this.musicIn.connect(this.musicBus);
    const cr = this.loop(this.crackle);
    const crHp = ctx.createBiquadFilter(); crHp.type = 'highpass'; crHp.frequency.value = 900;
    const crG = ctx.createGain(); crG.gain.value = 0.55;
    cr.connect(crHp); crHp.connect(crG); crG.connect(this.musicBus);
    // echo for melody
    this.delay = ctx.createDelay(1.5); this.delay.delayTime.value = 0.62;
    const fb = ctx.createGain(); fb.gain.value = 0.35;
    const dLp = ctx.createBiquadFilter(); dLp.type = 'lowpass'; dLp.frequency.value = 2200;
    this.delay.connect(dLp); dLp.connect(fb); fb.connect(this.delay); dLp.connect(this.musicIn);
    this.musicRev = ctx.createGain(); this.musicRev.gain.value = 0.35; this.musicRev.connect(this.revSend);

    this.bpm = 72;
    this.stepN = 0;              // 8th-note counter
    this.nextTime = ctx.currentTime + 0.3;
    // progression: Fmaj9 - Em7 - Am9 - Dm9 (MIDI)
    this.chords = [
      { root: 41, notes: [57, 60, 64, 67] },
      { root: 40, notes: [55, 59, 62, 64] },
      { root: 45, notes: [55, 59, 60, 64] },
      { root: 38, notes: [57, 60, 62, 65] },
    ];
    this.penta = [65, 67, 69, 72, 74, 77, 79, 81];
    this.layers = 1;
    this.timer = setInterval(() => this.schedule(), 25);
  }
  setProgress(n, total) { this.layers = 1 + Math.min(3, Math.floor((n / total) * 4)); }

  schedule() {
    const ctx = this.ctx;
    const eighth = 60 / this.bpm / 2;
    while (this.nextTime < ctx.currentTime + 0.15) {
      const s = this.stepN % 8;
      const bar = Math.floor(this.stepN / 8);
      const ch = this.chords[bar % 4];
      const swing = s % 2 === 1 ? eighth * 0.16 : 0;
      const t = this.nextTime + swing + (Math.random() - 0.5) * 0.008;
      // keys
      if (s === 0) this.chord(t, ch.notes, 0.11, eighth * 7.5);
      if (s === 3 && Math.random() < 0.5) this.chord(t, ch.notes.slice(1), 0.05, eighth * 3);
      // bass
      if (s === 0) this.bass(t, ch.root, eighth * 3);
      if (s === 4) this.bass(t, ch.root + (Math.random() < 0.5 ? 7 : 12), eighth * 2);
      if (s === 7 && Math.random() < 0.4) this.bass(t, ch.root + 5, eighth * 0.9);
      // drums
      if (this.layers >= 1) {
        if (s === 0 || (s === 5 && Math.random() < 0.8) || (s === 3 && Math.random() < 0.25)) this.kick(t);
        if (s === 2 || s === 6) this.snare(t);
        if (Math.random() < 0.92) this.hat(t, s % 2 === 0 ? 0.11 : 0.06);
      }
      // melody
      if (this.layers >= 2 && Math.random() < 0.13 + this.layers * 0.04) {
        const n = this.penta[Math.floor(Math.random() * this.penta.length)];
        this.lead(t, n, eighth * (Math.random() < 0.5 ? 1.8 : 3));
      }
      this.nextTime += eighth;
      this.stepN++;
    }
  }
  epNote(t, midi, vel, dur, dest) {
    const ctx = this.ctx;
    const o1 = ctx.createOscillator(); o1.type = 'sine'; o1.frequency.value = NOTE(midi);
    const o2 = ctx.createOscillator(); o2.type = 'triangle'; o2.frequency.value = NOTE(midi) * 2.001;
    this.wob(o1.detune, t, dur); this.wob(o2.detune, t, dur);
    const g2 = ctx.createGain(); g2.gain.value = 0.18;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vel, t + 0.015);
    g.gain.exponentialRampToValueAtTime(vel * 0.45, t + 0.4);
    g.gain.setTargetAtTime(0.0001, t + dur, 0.35);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1700;
    o1.connect(g); o2.connect(g2); g2.connect(g); g.connect(lp); lp.connect(dest || this.musicIn); lp.connect(this.musicRev);
    o1.start(t); o2.start(t); o1.stop(t + dur + 2); o2.stop(t + dur + 2);
  }
  // tape wobble: slow pitch drift, automated per note (no long-lived connections)
  wob(param, t, dur) {
    const w = (x) => 8 * Math.sin(x * 2 * Math.PI * 0.45) + 3 * Math.sin(x * 2 * Math.PI * 1.3);
    param.setValueAtTime(w(t), t); param.linearRampToValueAtTime(w(t + dur + 1), t + dur + 1);
  }
  chord(t, notes, vel, dur) { notes.forEach((n, i) => this.epNote(t + i * 0.018, n, vel * (0.85 + Math.random() * 0.3), dur)); }
  bass(t, midi, dur) {
    const ctx = this.ctx;
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = NOTE(midi);
    const o2 = ctx.createOscillator(); o2.type = 'triangle'; o2.frequency.value = NOTE(midi);
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.32, t + 0.02);
    g.gain.setTargetAtTime(0.0001, t + dur, 0.12);
    const g2 = ctx.createGain(); g2.gain.value = 0.15;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 400;
    o.connect(g); o2.connect(g2); g2.connect(g); g.connect(lp); lp.connect(this.musicIn);
    o.start(t); o2.start(t); o.stop(t + dur + 1); o2.stop(t + dur + 1);
  }
  lead(t, midi, dur) {
    const ctx = this.ctx;
    const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = NOTE(midi);
    this.wob(o.detune, t, dur);
    const vib = ctx.createOscillator(); vib.frequency.value = 5; const vg = ctx.createGain(); vg.gain.value = 6;
    vib.connect(vg); vg.connect(o.detune);
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.05, t + 0.04);
    g.gain.setTargetAtTime(0.0001, t + dur * 0.6, 0.2);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2200;
    o.connect(g); g.connect(lp); lp.connect(this.musicIn); lp.connect(this.delay); lp.connect(this.musicRev);
    o.start(t); vib.start(t); o.stop(t + dur + 1.5); vib.stop(t + dur + 1.5);
  }
  kick(t) {
    const ctx = this.ctx;
    const o = ctx.createOscillator(); o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.55, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.38);
    o.connect(g); g.connect(this.musicIn); o.start(t); o.stop(t + 0.4);
  }
  snare(t) {
    const ctx = this.ctx;
    const n = ctx.createBufferSource(); n.buffer = this.white;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1900; bp.Q.value = 0.7;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3800;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.22, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
    n.connect(bp); bp.connect(lp); lp.connect(g); g.connect(this.musicIn); g.connect(this.musicRev);
    n.start(t, Math.random() * 2); n.stop(t + 0.22);
    const o = ctx.createOscillator(); o.frequency.value = 190;
    const og = ctx.createGain(); og.gain.setValueAtTime(0.1, t); og.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
    o.connect(og); og.connect(this.musicIn); o.start(t); o.stop(t + 0.1);
  }
  hat(t, vel) {
    const ctx = this.ctx;
    const n = ctx.createBufferSource(); n.buffer = this.white;
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 7000;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 10000;
    const g = ctx.createGain(); g.gain.setValueAtTime(vel * 0.6, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.045);
    n.connect(hp); hp.connect(lp); lp.connect(g); g.connect(this.musicIn);
    n.start(t, Math.random() * 2); n.stop(t + 0.06);
  }

  // ------------------------------------------------------------ spatial helpers
  setListener(x, y, z, rx, rz) { Object.assign(this.listener, { x, y, z, rx, rz }); }
  spatial(x, z, ref = 8) {
    const L = this.listener;
    const dx = x - L.x, dz = z - L.z, d = Math.hypot(dx, dz);
    const pan = d > 0.01 ? Math.max(-1, Math.min(1, (dx * L.rx + dz * L.rz) / d)) * 0.8 : 0;
    return { pan, gain: 1 / (1 + Math.pow(d / ref, 1.6)), d };
  }
  out(pan, gain, bus) {
    const p = this.ctx.createStereoPanner(); p.pan.value = pan;
    const g = this.ctx.createGain(); g.gain.value = gain;
    p.connect(g); g.connect(bus || this.sfxBus);
    return p;
  }

  // ------------------------------------------------------------ nature one-shots
  bird(x, z) {
    const ctx = this.ctx, sp = this.spatial(x, z, 14); if (sp.gain < 0.03) return;
    const dest = this.out(sp.pan, sp.gain * 0.35, this.ambBus);
    let t = ctx.currentTime + 0.05;
    const n = 3 + Math.floor(Math.random() * 5), base = 2400 + Math.random() * 1600;
    for (let i = 0; i < n; i++) {
      const o = ctx.createOscillator(); o.type = 'sine';
      const f0 = base * (0.85 + Math.random() * 0.3);
      o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f0 * (Math.random() < 0.5 ? 1.5 : 0.7), t + 0.07);
      const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.5, t + 0.01); g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
      o.connect(g); g.connect(dest); o.start(t); o.stop(t + 0.1);
      t += 0.09 + Math.random() * 0.08;
    }
  }
  gull(x, z) {
    const ctx = this.ctx, sp = this.spatial(x, z, 25); if (sp.gain < 0.03) return;
    const dest = this.out(sp.pan, sp.gain * 0.25, this.ambBus);
    let t = ctx.currentTime + 0.05;
    for (let i = 0; i < 2 + Math.floor(Math.random() * 3); i++) {
      const o = ctx.createOscillator(); o.type = 'sawtooth';
      o.frequency.setValueAtTime(1500, t); o.frequency.exponentialRampToValueAtTime(820, t + 0.32);
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1600; bp.Q.value = 2.5;
      const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.6, t + 0.03); g.gain.exponentialRampToValueAtTime(0.001, t + 0.36);
      o.connect(bp); bp.connect(g); g.connect(dest); o.start(t); o.stop(t + 0.4);
      t += 0.38 + Math.random() * 0.15;
    }
  }
  crickets(x, z) {
    const ctx = this.ctx, sp = this.spatial(x, z, 10);
    const dest = this.out(sp.pan, Math.max(0.15, sp.gain) * 0.06, this.ambBus);
    let t = ctx.currentTime + 0.02;
    const f = 4200 + Math.random() * 600;
    for (let k = 0; k < 3; k++) {
      const o = ctx.createOscillator(); o.frequency.value = f;
      const am = ctx.createOscillator(); am.frequency.value = 45; const amg = ctx.createGain(); amg.gain.value = 0.5;
      const g = ctx.createGain(); g.gain.value = 0.5;
      am.connect(amg); amg.connect(g.gain);
      const env = ctx.createGain(); env.gain.setValueAtTime(0, t); env.gain.linearRampToValueAtTime(1, t + 0.02); env.gain.linearRampToValueAtTime(0, t + 0.13);
      o.connect(g); g.connect(env); env.connect(dest); o.start(t); am.start(t); o.stop(t + 0.15); am.stop(t + 0.15);
      t += 0.2;
    }
  }
  honk(x, z) {
    const ctx = this.ctx, sp = this.spatial(x, z, 30);
    const dest = this.out(sp.pan, sp.gain * 0.12, this.ambBus);
    const t = ctx.currentTime + 0.02;
    for (const f of [392, 494]) {
      const o = ctx.createOscillator(); o.type = 'square'; o.frequency.value = f;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1800;
      const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.3, t + 0.02); g.gain.setValueAtTime(0.3, t + 0.25); g.gain.linearRampToValueAtTime(0, t + 0.3);
      o.connect(lp); lp.connect(g); g.connect(dest); o.start(t); o.stop(t + 0.32);
    }
  }

  // ------------------------------------------------------------ NPC voice (gibberish)
  speak(x, z, voice, syllables = 8) {
    if (!this.started) return 0;
    const ctx = this.ctx, sp = this.spatial(x, z, 6);
    if (sp.gain < 0.02) return 0;
    const dest = this.out(sp.pan, sp.gain * 0.5, this.voiceBus);
    const V = [[730, 1090], [530, 1840], [270, 2290], [570, 840], [300, 870], [660, 1700]];
    let t = ctx.currentTime + 0.03;
    for (let i = 0; i < syllables; i++) {
      const [f1, f2] = V[Math.floor(Math.random() * V.length)];
      const f0 = voice.pitch * (1 + (Math.random() - 0.5) * 0.25) * (i === syllables - 1 ? voice.endBend : 1);
      const len = 0.07 + Math.random() * 0.05;
      const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(f0, t);
      o.frequency.linearRampToValueAtTime(f0 * (0.9 + Math.random() * 0.25), t + len);
      const b1 = ctx.createBiquadFilter(); b1.type = 'bandpass'; b1.frequency.value = f1 * voice.formant; b1.Q.value = 6;
      const b2 = ctx.createBiquadFilter(); b2.type = 'bandpass'; b2.frequency.value = f2 * voice.formant; b2.Q.value = 8;
      const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.9, t + 0.012); g.gain.setTargetAtTime(0, t + len - 0.02, 0.015);
      o.connect(b1); o.connect(b2); b1.connect(g); b2.connect(g); g.connect(dest);
      o.start(t); o.stop(t + len + 0.1);
      t += len + 0.02 + (Math.random() < 0.15 ? 0.09 : 0);
    }
    return t - ctx.currentTime;
  }

  // ------------------------------------------------------------ SFX
  step(surface, vol = 1) {
    if (!this.started) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const n = ctx.createBufferSource(); n.buffer = surface === 'water' ? this.brown : this.white;
    const f = ctx.createBiquadFilter();
    const g = ctx.createGain();
    let dur = 0.08, lvl = 0.12;
    if (surface === 'sand') { f.type = 'lowpass'; f.frequency.value = 700 + Math.random() * 300; lvl = 0.1; dur = 0.12; }
    else if (surface === 'grass') { f.type = 'bandpass'; f.frequency.value = 2200; f.Q.value = 0.4; lvl = 0.07; dur = 0.1; }
    else if (surface === 'wood') { f.type = 'bandpass'; f.frequency.value = 500 + Math.random() * 150; f.Q.value = 1.5; lvl = 0.35; dur = 0.09; }
    else if (surface === 'snow') { f.type = 'bandpass'; f.frequency.value = 1300; f.Q.value = 0.8; lvl = 0.14; dur = 0.16; }
    else if (surface === 'water') { f.type = 'lowpass'; f.frequency.value = 900; lvl = 0.35; dur = 0.3; }
    else { f.type = 'bandpass'; f.frequency.value = 1500 + Math.random() * 400; f.Q.value = 1.2; lvl = 0.16; dur = 0.06; }
    g.gain.setValueAtTime(lvl * vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    n.connect(f); f.connect(g); g.connect(this.sfxBus);
    n.start(t, Math.random() * 2); n.stop(t + dur + 0.02);
  }
  jump() { this.whoosh(0.25, 900, 2200); }
  land() { this.step('wood', 0.6); }
  whoosh(dur, f0, f1) {
    const ctx = this.ctx, t = ctx.currentTime;
    const n = ctx.createBufferSource(); n.buffer = this.white;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.2;
    bp.frequency.setValueAtTime(f0, t); bp.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.12, t + dur * 0.3); g.gain.linearRampToValueAtTime(0, t + dur);
    n.connect(bp); bp.connect(g); g.connect(this.sfxBus); n.start(t, Math.random()); n.stop(t + dur + 0.05);
  }
  splash() {
    const ctx = this.ctx, t = ctx.currentTime;
    const n = ctx.createBufferSource(); n.buffer = this.white;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass';
    lp.frequency.setValueAtTime(4000, t); lp.frequency.exponentialRampToValueAtTime(300, t + 0.7);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.4, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.8);
    n.connect(lp); lp.connect(g); g.connect(this.sfxBus); g.connect(this.revSend); n.start(t); n.stop(t + 0.85);
  }
  collect() {
    const ctx = this.ctx, t0 = ctx.currentTime;
    [77, 81, 84, 89, 93].forEach((m, i) => {
      const t = t0 + i * 0.09;
      for (const [mul, amp] of [[1, 0.18], [2.76, 0.05], [5.4, 0.02]]) {
        const o = ctx.createOscillator(); o.frequency.value = NOTE(m) * mul;
        const g = ctx.createGain(); g.gain.setValueAtTime(amp, t); g.gain.exponentialRampToValueAtTime(0.0005, t + 1.4);
        o.connect(g); g.connect(this.sfxBus); g.connect(this.revSend); o.start(t); o.stop(t + 1.5);
      }
    });
  }
  click() {
    if (!this.started) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const o = ctx.createOscillator(); o.frequency.setValueAtTime(900, t); o.frequency.exponentialRampToValueAtTime(500, t + 0.06);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.08, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
    o.connect(g); g.connect(this.sfxBus); o.start(t); o.stop(t + 0.1);
  }

  // ------------------------------------------------------------ per-frame update
  update(dt, s) {
    if (!this.started) return;
    const ctx = this.ctx, now = ctx.currentTime, k = 0.4;
    this.oceanG.gain.setTargetAtTime(s.sea * (s.underwater ? 0.25 : 0.55), now, k);
    this.windPhase += dt * (0.2 + Math.random() * 0.1);
    this.windBp.frequency.setTargetAtTime(380 + Math.sin(this.windPhase) * 160 + s.altitude * 6, now, 0.8);
    this.windG.gain.setTargetAtTime(0.025 + Math.min(0.3, s.altitude / 160) + (Math.sin(this.windPhase * 0.7) * 0.5 + 0.5) * 0.03, now, k);
    this.cityG.gain.setTargetAtTime(s.city * (0.12 - s.night * 0.05), now, k);
    this.waterG.gain.setTargetAtTime(s.underwater ? 0.25 : 0, now, 0.2);
    this.musicTone.frequency.setTargetAtTime(s.underwater ? 500 : 3800 - s.night * 1400, now, 0.3);
    this.engG.gain.setTargetAtTime(s.car ? s.car.gain * 0.12 : 0, now, 0.15);
    if (s.car) { this.engPan.pan.setTargetAtTime(s.car.pan, now, 0.1); this.engOsc.frequency.setTargetAtTime(38 + s.car.speed * 3, now, 0.2); }

    const T = this.timers;
    for (const key in T) T[key] -= dt;
    const L = this.listener;
    if (T.bird <= 0) { T.bird = 1.5 + Math.random() * 4; if (s.night < 0.5 && s.green > 0.1) this.bird(L.x + (Math.random() - 0.5) * 30, L.z + (Math.random() - 0.5) * 30); }
    if (T.gull <= 0) { T.gull = 4 + Math.random() * 8; if (s.night < 0.5 && s.sea > 0.2) this.gull(L.x + (Math.random() - 0.5) * 60, L.z + (Math.random() - 0.5) * 60); }
    if (T.cricket <= 0) { T.cricket = 0.4 + Math.random() * 1.2; if (s.night > 0.5 && s.green > 0.05) this.crickets(L.x + (Math.random() - 0.5) * 20, L.z + (Math.random() - 0.5) * 20); }
    if (T.honk <= 0) { T.honk = 12 + Math.random() * 25; if (s.city > 0.5) this.honk(L.x + (Math.random() - 0.5) * 80, L.z + (Math.random() - 0.5) * 80); }
  }
}
