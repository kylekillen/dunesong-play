// DUNESONG — the simulation: dunes, physics, landings, sun, motes, oases, the day's song.
// No drawing, no sound: node tests run it headless.
//
// World: x to the right, y UP, 10 units = 1 metre.
// The feel is the classic "hold to dive, let go to fly" momentum loop: holding
// adds weight, so pressing into a downslope gains speed and releasing on the
// upslope launches you off the crest. Land along a downslope = PERFECT.

export const TUNE = {
  g: 1150,            // gravity
  dive: 1700,         // extra gravity while holding
  float: 0.58,        // falling with nothing held: gravity x this (a glide)
  drag: 0.02,         // per second (fraction of speed)
  drag2: 1.8e-4,      // quadratic air drag: caps top speed around 1500
  minSpeed: 300,      // never stall completely
  maxSpeed: 1900,
  startSpeed: 620,
  perfect: 0.36,      // rad between velocity and slope for a PERFECT (~15°)
  good: 0.70,
  badKeep: 0.55,      // speed kept on a bad landing
  perfectBoost: 1.06,
  feverAt: 3,         // perfects in a row
  feverBoost: 1.04,
  day: 52,            // seconds of sun at the start
  sunPerfect: 1.6, sunMote: 0.35, sunOasis: 14,
  coastEnd: 3.5,      // seconds of dusk coasting before the run ends
};

export function mulberry32(a) {
  return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export function daySeed(d = new Date()) { return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(); }

// ---------------- the dunes ----------------
// Key points alternate crest / trough; cosine between them (zero slope at each key).
export class Dunes {
  constructor(seed) {
    this.rng = mulberry32(seed * 7919 + 13);
    this.kp = [{ x: -800, y: 260 }, { x: 0, y: 260 }, { x: 260, y: 40, low: true }];
    this.motes = []; this.oases = [];
    this.nextOasisX = 14000; this.oasisN = 0;
    this.extend(6000);
  }
  extend(toX) {
    const r = this.rng;
    while (this.kp[this.kp.length - 1].x < toX) {
      const last = this.kp[this.kp.length - 1], n = this.kp.length, dist = last.x;
      const grow = Math.min(1, dist / 30000);          // dunes get longer and taller
      const low = !last.low;
      const dx = 470 + r() * 260 + grow * 380 + (r() < 0.12 ? 240 : 0);
      const amp = 250 + r() * 150 + grow * 330 + (r() < 0.1 ? 180 : 0);
      const base = 160 + Math.sin(dist / 6100) * 90;
      let y = low ? base - amp / 2 : base + amp / 2;
      // an oasis sits in a wide, flat-bottomed valley
      let oasis = false;
      if (low && dist > this.nextOasisX) { oasis = true; y = base - amp / 2 - 20; this.oasisN++; this.nextOasisX = dist + 16000 + this.oasisN * 5000; }
      const p = { x: last.x + (oasis ? dx + 380 : dx), y, low };
      this.kp.push(p);
      if (oasis) { this.oases.push({ x: (last.x + p.x) / 2 + 40, y: p.y, n: this.oasisN, passed: false }); }
      // motes: a glowing string along the arc a good launch off this crest would fly
      if (!low && r() < 0.6 && dist > 600) {
        const v = 760 + r() * 260 + grow * 300, a = (24 + r() * 14) * Math.PI / 180;
        let x = last.x + (p.x - last.x) * 0.78, y = last.y + (p.y - last.y) * (1 - Math.cos(Math.PI * 0.78)) / 2 + 14;
        let vx = v * Math.cos(a), vy = v * Math.sin(a); const k = 4 + Math.floor(r() * 4), skip = 0.32 + r() * 0.2;
        for (let i = 0, t = 0; i < k; t += 1 / 60) {
          vy -= (vy < 0 ? 1150 * 0.58 : 1150) / 60; x += vx / 60; y += vy / 60;
          if (t > skip + i * 0.13) { this.motes.push({ x, y: y + 6, got: false, ph: r() * 6.28 }); i++; }
        }
      }
    }
  }
  _seg(x) {
    const kp = this.kp; let lo = 0, hi = kp.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (kp[m].x <= x) lo = m; else hi = m; }
    return lo;
  }
  y(x) {
    const i = this._seg(x), a = this.kp[i], b = this.kp[i + 1]; if (!b) return a.y;
    const t = (x - a.x) / (b.x - a.x);
    return a.y + (b.y - a.y) * (1 - Math.cos(Math.PI * t)) / 2;
  }
  slope(x) {
    const i = this._seg(x), a = this.kp[i], b = this.kp[i + 1]; if (!b) return 0;
    const w = b.x - a.x, t = (x - a.x) / w;
    return (b.y - a.y) * Math.PI * Math.sin(Math.PI * t) / (2 * w);
  }
}

// ---------------- the day's song ----------------
// A melody in a pentatonic scale over a 4-chord loop. Each landing plays the
// next note, so the tune only comes out if you keep flowing.
const PROGS = [[0, 9, 5, 7], [0, 7, 9, 5], [9, 5, 0, 7], [0, 5, 9, 7], [5, 7, 0, 0]];
const PENTA = [0, 2, 4, 7, 9];
export function makeSong(seed) {
  const r = mulberry32(seed * 31 + 7);
  const key = [50, 52, 53, 55, 57, 48][Math.floor(r() * 6)];    // MIDI root (D3..A3, C3)
  const prog = PROGS[Math.floor(r() * PROGS.length)];
  const notes = []; let deg = 5 + Math.floor(r() * 3);              // index into a 3-octave pentatonic ladder
  for (let i = 0; i < 64; i++) {
    const chord = prog[Math.floor(i / 8) % 4];
    // chord tones in the ladder for this chord
    const step = r();
    deg += step < 0.4 ? 1 : step < 0.75 ? -1 : step < 0.88 ? 2 : -2;
    if (i % 8 === 0) deg = 5 + Math.floor(r() * 4);                   // phrase starts mid-register
    deg = Math.max(2, Math.min(12, deg));
    let midi = key + 12 + Math.floor(deg / 5) * 12 + PENTA[deg % 5];
    // on strong beats snap to the nearest chord tone
    if (i % 4 === 0) { const tones = [0, 4, 7].map((c) => (chord + c) % 12); let best = midi, bd = 99;
      for (let m = midi - 3; m <= midi + 3; m++) if (tones.includes(((m - key) % 12 + 12) % 12) && Math.abs(m - midi) < bd) { bd = Math.abs(m - midi); best = m; } midi = best; }
    notes.push({ midi, chord: key + chord });
  }
  return { key, prog, notes, length: 32 };
}

// ---------------- a run ----------------
export class Run {
  constructor(seed, { daily = false } = {}) {
    this.seed = seed; this.daily = daily;
    this.dunes = new Dunes(seed);
    this.song = makeSong(seed);
    const x0 = 40;
    this.p = { x: x0, y: this.dunes.y(x0), vx: TUNE.startSpeed, vy: 0, ground: true, air: 0, maxAir: 0 };
    this.t = 0; this.sun = TUNE.day; this.dayTotal = TUNE.day;
    this.combo = 0; this.fever = false; this.feverT = 0;
    this.note = 0; this.played = 0; this.landings = []; // 'p' | 'g' | 'b'
    this.perfects = 0; this.motes = 0; this.oases = 0; this.best = 0;
    this.over = false; this.dusk = false; this.duskT = 0;
    this.events = [];
  }
  get dist() { return Math.max(0, Math.round(this.p.x / 10)); }
  get speed() { return Math.hypot(this.p.vx, this.p.vy); }

  step(dt, hold) {
    if (this.over) return;
    const T = TUNE, p = this.p, D = this.dunes; this.events.length = 0;
    this.t += dt;
    D.extend(p.x + 4000);
    // sun
    const rate = this.fever ? 0.55 : 1;
    if (!this.dusk) { this.sun -= dt * rate; if (this.sun <= 0) { this.sun = 0; this.dusk = true; this.events.push({ type: 'dusk' }); } }
    if (this.dusk) { hold = false; this.duskT += dt; }
    const g = T.g + (hold ? T.dive : 0);
    if (p.ground) {
      const s = D.slope(p.x), c = 1 / Math.sqrt(1 + s * s);
      let sp = Math.hypot(p.vx, p.vy);
      sp += -g * s * c * dt;                 // gravity along the slope (downhill speeds you up)
      sp -= (sp * T.drag + sp * sp * T.drag2) * dt;
      if (this.dusk) sp -= 140 * dt;
      sp = Math.max(this.dusk ? 0 : T.minSpeed, Math.min(T.maxSpeed, sp));
      const nx = p.x + sp * c * dt;
      p.vx = sp * c; p.vy = sp * s * c;
      // leave the ground if a free-fall path would stay above the dune
      const fy = p.y + p.vy * dt - 0.5 * g * dt * dt, gy = D.y(nx);
      if (fy > gy + 0.01 && sp > 1) { p.ground = false; p.x = nx; p.y = fy; p.vy -= g * dt; p.air = 0; this.events.push({ type: 'launch', speed: sp }); }
      else { p.x = nx; p.y = gy; }
    } else {
      // in the air: let go and the scarf-kite floats on the way down; hold to dive
      const ga = hold ? g : p.vy < 0 ? T.g * T.float : T.g;
      p.vy -= ga * dt; p.vx -= (p.vx * T.drag * 0.5 + p.vx * Math.abs(p.vx) * T.drag2 * 0.5) * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.air += dt;
      const gy = D.y(p.x);
      p.maxAir = Math.max(p.maxAir, p.y - gy);
      if (p.y <= gy) { p.y = gy; this.land(); }
    }
    // motes
    for (const m of D.motes) {
      if (m.got || m.x < p.x - 60 || m.x > p.x + 60) continue;
      if (Math.hypot(m.x - p.x, m.y - p.y - 14) < 46) { m.got = true; this.motes++; this.sun = Math.min(this.dayTotal + 20, this.sun + T.sunMote); this.events.push({ type: 'mote', x: m.x, y: m.y, n: this.motes }); }
    }
    // oases
    for (const o of D.oases) if (!o.passed && p.x > o.x) {
      o.passed = true; this.oases++; this.sun += T.sunOasis; this.dayTotal = Math.max(this.dayTotal, this.sun);
      this.events.push({ type: 'oasis', n: o.n, x: o.x, y: o.y });
    }
    if (this.fever) { this.feverT -= dt; if (this.feverT <= 0) { this.fever = false; this.events.push({ type: 'feverEnd' }); } }
    if (this.dusk && (this.duskT > T.coastEnd + 4 || (p.ground && Math.hypot(p.vx, p.vy) < 40 && this.duskT > 1))) { this.over = true; this.events.push({ type: 'over' }); }
  }

  land() {
    const T = TUNE, p = this.p, s = this.dunes.slope(p.x);
    const ta = Math.atan(s), va = Math.atan2(p.vy, p.vx), diff = Math.abs(va - ta);
    const sp = Math.hypot(p.vx, p.vy);
    let q, keep;
    if (diff < T.perfect && s < 0.05) { q = 'p'; keep = sp * T.perfectBoost; }
    else if (diff < T.good) { q = 'g'; keep = sp * Math.cos(diff); }
    else { q = 'b'; keep = sp * Math.cos(Math.min(diff, 1.2)) * T.badKeep; }
    const air = p.air;
    if (air < 0.18) { // a tiny hop: no note, no judgement
      const c = 1 / Math.sqrt(1 + s * s); p.vx = Math.max(T.minSpeed, keep) * c; p.vy = p.vx * s; p.ground = true; return;
    }
    if (q === 'p') { this.combo++; this.perfects++; this.sun += T.sunPerfect; if (this.combo >= T.feverAt) { if (!this.fever) this.events.push({ type: 'fever' }); this.fever = true; this.feverT = 5.5; keep *= T.feverBoost; } }
    else if (q === 'g') { this.combo = Math.max(0, this.combo - 1); }
    else { this.combo = 0; if (this.fever) { this.fever = false; this.events.push({ type: 'feverEnd' }); } }
    const c = 1 / Math.sqrt(1 + s * s); const v = Math.max(T.minSpeed, Math.min(T.maxSpeed, keep));
    p.vx = v * c; p.vy = v * s * c; p.ground = true;
    const n = this.song.notes[this.note % this.song.notes.length], idx = this.note;
    this.note++; if (q !== 'b') this.played++;
    this.landings.push(q);
    this.events.push({ type: 'land', q, note: n, idx, combo: this.combo, air, height: p.maxAir, x: p.x, y: p.y });
    p.maxAir = 0;
  }

  shareText(dateStr) {
    const em = { p: '🟨', g: '🟧', b: '⬛' };
    const strip = this.landings.slice(0, 30).map((q) => em[q]).join('');
    const pct = this.note ? Math.round(100 * this.played / this.note) : 0;
    return `DUNESONG ${this.daily ? dateStr : '(free ride)'}\n🏜️ ${this.dist.toLocaleString()} m · 🎵 ${pct}% of the song · ✨ ${this.perfects} perfect\n${strip}`;
  }
}
