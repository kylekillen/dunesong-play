// DUNESONG — the song you play by landing. All synthesized (Web Audio), no files.
// Landings play the day's melody note by note; the chord pad follows the melody;
// a bass enters at combo 2; FEVER adds an arpeggio shimmer. A convolution reverb
// and a dotted echo give it room. Wind rises with speed.
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

export class Song {
  constructor() { this.ctx = null; this.muted = false; this.padNotes = []; this.chord = null; }
  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
    const ctx = this.ctx = new C();
    this.master = ctx.createGain(); this.master.gain.value = this.muted ? 0 : 0.8;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 3;
    this.master.connect(comp); comp.connect(ctx.destination);
    // reverb: decaying stereo noise impulse
    const len = ctx.sampleRate * 3.2, ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6); }
    this.verb = ctx.createConvolver(); this.verb.buffer = ir;
    const vg = ctx.createGain(); vg.gain.value = 0.55; this.verb.connect(vg); vg.connect(this.master);
    // dotted-eighth echo
    this.echo = ctx.createDelay(1); this.echo.delayTime.value = 0.36;
    const fb = ctx.createGain(); fb.gain.value = 0.32; const ef = ctx.createBiquadFilter(); ef.type = 'lowpass'; ef.frequency.value = 2600;
    this.echo.connect(ef); ef.connect(fb); fb.connect(this.echo); ef.connect(this.verb);
    const eo = ctx.createGain(); eo.gain.value = 0.35; ef.connect(eo); eo.connect(this.master);
    // buses
    this.dry = ctx.createGain(); this.dry.gain.value = 0.9; this.dry.connect(this.master); this.dry.connect(this.verb);
    this.send = ctx.createGain(); this.send.gain.value = 0.6; this.send.connect(this.echo);
    // pad bus (warm low-pass)
    this.padBus = ctx.createGain(); this.padBus.gain.value = 0.0;
    this.padF = ctx.createBiquadFilter(); this.padF.type = 'lowpass'; this.padF.frequency.value = 900; this.padF.Q.value = 0.4;
    this.padBus.connect(this.padF); this.padF.connect(this.master); this.padF.connect(this.verb);
    // wind: looped noise through a moving band-pass
    const nb = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), nd = nb.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    this.noise = nb;
    const ns = ctx.createBufferSource(); ns.buffer = nb; ns.loop = true;
    this.windF = ctx.createBiquadFilter(); this.windF.type = 'bandpass'; this.windF.Q.value = 0.7; this.windF.frequency.value = 400;
    this.wind = ctx.createGain(); this.wind.gain.value = 0;
    ns.connect(this.windF); this.windF.connect(this.wind); this.wind.connect(this.master); ns.start();
  }
  setMuted(m) { this.muted = m; if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.8, this.ctx.currentTime, 0.05); }

  // a soft plucked/bell voice
  voice(midi, { t = 0, vel = 1, dur = 1.6, bright = 1, echo = true, type = 'triangle' } = {}) {
    if (!this.ctx) return;
    const ctx = this.ctx, at = ctx.currentTime + t, f = mtof(midi);
    const g = ctx.createGain(); g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(0.22 * vel, at + 0.008); g.gain.exponentialRampToValueAtTime(0.0008, at + dur);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(900 + 3800 * bright, at); lp.frequency.exponentialRampToValueAtTime(500 + 600 * bright, at + dur * 0.6);
    const o1 = ctx.createOscillator(); o1.type = type; o1.frequency.value = f;
    const o2 = ctx.createOscillator(); o2.type = 'sine'; o2.frequency.value = f * 2.003;
    const g2 = ctx.createGain(); g2.gain.value = 0.35 * bright;
    o1.connect(lp); o2.connect(g2); g2.connect(lp); lp.connect(g); g.connect(this.dry); if (echo) g.connect(this.send);
    o1.start(at); o2.start(at); o1.stop(at + dur + 0.05); o2.stop(at + dur + 0.05);
  }
  setChord(root) { // root = MIDI of the chord root; crossfades a 4-voice pad
    if (!this.ctx || root === this.chord) return; this.chord = root;
    const ctx = this.ctx, now = ctx.currentTime;
    for (const v of this.padNotes) { v.g.gain.setTargetAtTime(0, now, 0.6); v.o.forEach((o) => o.stop(now + 3)); }
    this.padNotes = [];
    // chord quality from the scale: degree 0/5/7 major, 9 minor
    const rel = ((root - this.key) % 12 + 12) % 12, minor = rel === 9 || rel === 2 || rel === 4;
    for (const iv of [0, minor ? 3 : 4, 7, 12]) {
      const f = mtof(root - 12 + iv), g = ctx.createGain(); g.gain.value = 0; g.gain.setTargetAtTime(0.05, now, 0.8);
      const os = [-6, 6].map((cents) => { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = cents; o.connect(g); o.start(); return o; });
      g.connect(this.padBus); this.padNotes.push({ g, o: os });
    }
  }
  start(song) { this.unlock(); if (!this.ctx) return; this.key = song.key; this.chord = null; this.setChord(song.notes[0].chord); this.padBus.gain.setTargetAtTime(0.5, this.ctx.currentTime, 1.5); }
  stop() { if (!this.ctx) return; this.padBus.gain.setTargetAtTime(0.0, this.ctx.currentTime, 1.2); this.wind.gain.setTargetAtTime(0, this.ctx.currentTime, 0.5); }

  // a landing plays the next note of the song
  land(e, fever) {
    if (!this.ctx) return;
    const n = e.note;
    this.setChord(n.chord);
    if (e.q === 'p') {
      this.voice(n.midi, { vel: 1, bright: 1.2, dur: 2.2 });
      this.voice(n.midi + (e.combo % 2 ? 4 : 7), { t: 0.02, vel: 0.45, bright: 0.8, dur: 1.8 }); // harmony
      if (e.combo >= 2) this.bass(n.chord - 12);
      if (fever) for (let i = 0; i < 4; i++) this.voice(n.midi + 12 + [0, 4, 7, 12][i], { t: 0.09 * (i + 1), vel: 0.22, dur: 0.6, bright: 1.4, type: 'sine' });
    } else if (e.q === 'g') {
      this.voice(n.midi, { vel: 0.7, bright: 0.6, dur: 1.4 });
    } else {
      this.thud(); this.voice(n.midi - 1, { vel: 0.25, bright: 0.1, dur: 0.5, echo: false, type: 'sine' }); // a sour, smothered note
    }
  }
  bass(midi) {
    const ctx = this.ctx, at = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine'; o.frequency.value = mtof(midi);
    g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(0.32, at + 0.02); g.gain.exponentialRampToValueAtTime(0.001, at + 1.4);
    o.connect(g); g.connect(this.master); o.start(at); o.stop(at + 1.5);
  }
  thud() {
    const ctx = this.ctx, at = ctx.currentTime, s = ctx.createBufferSource(); s.buffer = this.noise;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 260;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.5, at); g.gain.exponentialRampToValueAtTime(0.001, at + 0.3);
    s.connect(f); f.connect(g); g.connect(this.master); s.start(at, Math.random()); s.stop(at + 0.35);
  }
  mote(n, chordRoot) { // sparkle in the current chord, climbing as you collect
    const tones = [0, 4, 7, 12, 16, 19, 24];
    this.voice(chordRoot + 24 + tones[n % tones.length], { vel: 0.3, dur: 0.9, bright: 1.5, type: 'sine' });
  }
  oasis(key) { [0, 4, 7, 11, 14].forEach((iv, i) => this.voice(key + 12 + iv, { t: i * 0.11, vel: 0.5, dur: 2.6, bright: 1.1 })); }
  whoosh() {
    if (!this.ctx) return; const ctx = this.ctx, at = ctx.currentTime, s = ctx.createBufferSource(); s.buffer = this.noise;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 1.2; f.frequency.setValueAtTime(500, at); f.frequency.exponentialRampToValueAtTime(2400, at + 0.35);
    const g = ctx.createGain(); g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(0.12, at + 0.08); g.gain.exponentialRampToValueAtTime(0.001, at + 0.5);
    s.connect(f); f.connect(g); g.connect(this.master); s.start(at, Math.random()); s.stop(at + 0.55);
  }
  update(speed, air, fever) {
    if (!this.ctx) return; const t = this.ctx.currentTime;
    this.wind.gain.setTargetAtTime(Math.min(0.16, (speed / 1600) ** 2 * 0.16) * (air ? 1.3 : 0.8), t, 0.15);
    this.windF.frequency.setTargetAtTime(250 + speed * 0.9, t, 0.2);
    this.padF.frequency.setTargetAtTime(fever ? 2400 : 900, t, 0.6);
  }
}
