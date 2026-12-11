// DUNESONG — the picture. Canvas 2D, tuned for phones: layered parallax
// (mesas, far dunes, near dunes), a sunset that actually sets as your time runs
// out, rim-lit sand, a scarf-trailing sprite, glowing motes, oases with palms.
import { mulberry32 } from './sim.js';

// ---------- colour ----------
const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const rgb = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// one palette per stretch of desert; each oasis crosses into the next
const P = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, Array.isArray(v) ? v.map(hex) : hex(v)]));
export const BIOMES = [
  P({ top: '#24407a', mid: '#d98f86', hor: '#ffcf96', sun: '#fff1c4', far: ['#b9787e', '#d68f62', '#c0703f'], lit: '#f7bf72', shade: '#b0603a', base: '#5e2a1e', rim: '#fff0c4', scarf: '#17b3a6', mote: '#fff4c0' }),
  P({ top: '#2c2f72', mid: '#c77a9e', hor: '#ffb79a', sun: '#ffeedd', far: ['#a86a8e', '#c9787e', '#ad5866'], lit: '#f4a088', shade: '#a64c5e', base: '#4c2034', rim: '#ffe2d2', scarf: '#ffd34d', mote: '#fff0f0' }),
  P({ top: '#1f4a86', mid: '#8bb8d2', hor: '#f4eee0', sun: '#ffffff', far: ['#9ab4cc', '#a9c2d4', '#86a2bc'], lit: '#eef0ee', shade: '#8ea6be', base: '#3e5478', rim: '#ffffff', scarf: '#ff5a5a', mote: '#e8fbff' }),
  P({ top: '#2a1a56', mid: '#b04e70', hor: '#ff9152', sun: '#ffd08a', far: ['#9a4258', '#b8503e', '#963834'], lit: '#ec7a48', shade: '#8a2f2a', base: '#401420', rim: '#ffc48a', scarf: '#5ad0ff', mote: '#ffe0b0' }),
  P({ top: '#1a1c4c', mid: '#5c4c9c', hor: '#d4a2d0', sun: '#fbe8ff', far: ['#6c5c9e', '#8470ae', '#5e4c88'], lit: '#c6a8e2', shade: '#6a4c94', base: '#2a1c46', rim: '#f4e0ff', scarf: '#ffcf5a', mote: '#f8ecff' }),
];
export const BIOME_NAMES = ['The Amber Sea', 'Rose Canyon', 'Salt Glass', 'Ember Reach', 'Moonfields'];
const DUSK = P({ top: '#1e2160', mid: '#9a4a7c', hor: '#ff7e48', sun: '#ff8e4a', lit: '#e88a5a', shade: '#7a3a48', base: '#3a1a30', rim: '#ffb070', far: ['#a05468', '#80405a', '#603048'] });
const NIGHT = P({ top: '#0a0c24', mid: '#1c1c48', hor: '#3a2c5a', sun: '#ffd0a0', lit: '#4a4a80', shade: '#262650', base: '#120e28', rim: '#9a9ae0', far: ['#2a2a58', '#22224a', '#1a183c'] });

function palette(biomeF, sunF) {
  const i = Math.floor(biomeF) % BIOMES.length, j = (i + 1) % BIOMES.length, bt = smooth(0, 1, biomeF - Math.floor(biomeF));
  const A = BIOMES[i], B = BIOMES[j], dusk = smooth(0.45, 0.85, sunF), night = smooth(0.86, 1.02, sunF);
  const out = {};
  for (const k of Object.keys(A)) {
    if (k === 'name') continue;
    const blend = (a, b, d, n) => { let c = mix(a, b, bt); if (d) c = mix(c, d, dusk * (k === 'scarf' || k === 'mote' ? 0 : 0.75)); if (n) c = mix(c, n, night * (k === 'scarf' || k === 'mote' ? 0.3 : 0.85)); return c; };
    out[k] = k === 'far' ? A[k].map((c, q) => blend(c, B[k][q], DUSK[k] && DUSK[k][q], NIGHT[k] && NIGHT[k][q])) : blend(A[k], B[k], DUSK[k], NIGHT[k]);
  }
  out.dusk = dusk; out.night = night;
  return out;
}

// smooth 1-D value noise for silhouettes
function noise1(seed) {
  const r = mulberry32(seed), v = Array.from({ length: 512 }, () => r());
  return (x) => { const i = Math.floor(x), f = x - i, a = v[((i % 512) + 512) % 512], b = v[(((i + 1) % 512) + 512) % 512]; const t = f * f * (3 - 2 * f); return a + (b - a) * t; };
}

export class Renderer {
  constructor(canvas) {
    this.c = canvas; this.g = canvas.getContext('2d', { alpha: false });
    this.n = [noise1(11), noise1(23), noise1(37), noise1(51)];
    const r = mulberry32(99);
    this.stars = Array.from({ length: 160 }, () => ({ x: r(), y: r() * 0.7, s: 0.4 + r() * 1.4, t: r() * 6.28 }));
    this.clouds = Array.from({ length: 7 }, () => ({ x: r() * 3000, y: 0.08 + r() * 0.3, w: 220 + r() * 420, h: 10 + r() * 18 }));
    this.dust = Array.from({ length: 40 }, () => ({ x: r(), y: r(), s: 0.6 + r() * 1.6, v: 0.2 + r() * 0.8 }));
    this.cam = { x: 0, y: 0, s: 0.5, inited: false };
    this.parts = []; this.pops = []; this.scarf = []; this.trail = [];
    this.shake = 0; this.flash = 0; this.squash = 0;
    this.grain = this._grain();
    this.resize();
  }
  _grain() {
    const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), d = g.createImageData(128, 128);
    for (let i = 0; i < d.data.length; i += 4) { const v = Math.random() * 255; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 18; }
    g.putImageData(d, 0, 0); return c;
  }
  resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.W = innerWidth; this.H = innerHeight; this.dpr = dpr;
    this.c.width = Math.round(this.W * dpr); this.c.height = Math.round(this.H * dpr);
    this.c.style.width = this.W + 'px'; this.c.style.height = this.H + 'px';
  }

  // ---------- camera ----------
  updateCamera(run, dt) {
    const p = run.p, D = run.dunes, W = this.W, H = this.H, cam = this.cam;
    const portrait = H > W;
    const minW = portrait ? 1050 : 1500;
    // lowest ground in a window around the player
    let low = Infinity; for (let x = p.x - 400; x <= p.x + 1500; x += 60) low = Math.min(low, D.y(x));
    const height = p.y - low;
    const viewH = Math.max(portrait ? 1100 : 820, height * 1.35 + 380);
    const s = Math.min(H / viewH, W / minW);
    const tx = p.x - (W / s) * (portrait ? 0.3 : 0.28);
    // keep the valley floor near the bottom; in portrait the ground sits lower-middle
    const ty = low - (portrait ? (H / s) * 0.12 : 60);
    if (!cam.inited) { cam.x = tx; cam.y = ty; cam.s = s; cam.inited = true; }
    const k = 1 - Math.exp(-dt * 4), ks = 1 - Math.exp(-dt * 1.6);
    cam.s += (s - cam.s) * ks; cam.x = tx; cam.y += (ty - cam.y) * k;
  }
  sx(x) { return (x - this.cam.x) * this.cam.s; }
  sy(y) { return this.H - (y - this.cam.y) * this.cam.s; }

  // ---------- effects ----------
  burst(x, y, color, n = 14, speed = 260, life = 0.8, size = 3, up = 0) {
    for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, v = speed * (0.3 + Math.random() * 0.7);
      this.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v + up, life, t: 0, color, size: size * (0.5 + Math.random()) }); }
  }
  sand(x, y, vx, n = 18) {
    for (let i = 0; i < n; i++) this.parts.push({ x: x + (Math.random() - 0.5) * 30, y, vx: vx * (0.2 + Math.random() * 0.5) + (Math.random() - 0.5) * 160, vy: 80 + Math.random() * 260, life: 0.6 + Math.random() * 0.5, t: 0, color: null, size: 2 + Math.random() * 3, sand: true });
  }
  pop(text, x, y, color, big = 1) { this.pops.push({ text, x, y, color, t: 0, big }); }

  // ---------- draw ----------
  draw(run, state) {
    const g = this.g, W = this.W, H = this.H, dpr = this.dpr, t = state.time;
    const sunF = run ? 1 - run.sun / Math.max(1, run.dayTotal) : state.menuSun ?? 0.25;
    const pal = palette(state.biome || 0, Math.max(0, Math.min(1.05, sunF)));
    this.pal = pal;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    let shx = 0, shy = 0; if (this.shake > 0) { shx = (Math.random() - 0.5) * this.shake; shy = (Math.random() - 0.5) * this.shake; }
    // sky
    const sky = g.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, rgb(pal.top)); sky.addColorStop(0.5, rgb(pal.mid)); sky.addColorStop(0.82, rgb(pal.hor)); sky.addColorStop(1, rgb(pal.hor));
    g.fillStyle = sky; g.fillRect(0, 0, W, H);
    // stars
    if (pal.night > 0.02 || pal.dusk > 0.6) {
      const a = Math.max(pal.night, (pal.dusk - 0.6) * 0.8);
      for (const s of this.stars) { g.fillStyle = `rgba(255,248,235,${a * (0.5 + 0.5 * Math.sin(t * 2 + s.t))})`; g.fillRect(s.x * W, s.y * H, s.s, s.s); }
    }
    const camX = this.cam.x, horizon = H * (H > W ? 0.6 : 0.62);
    // sun: sinks toward the horizon as the day runs out (ahead of you, in the west)
    const sunY = horizon - (1 - smooth(0, 1.05, sunF)) * Math.min(H * 0.3, W * 0.55) + Math.min(W, H) * 0.05, sunX = W * 0.72, sunR = Math.min(W, H) * 0.075;
    let gl = g.createRadialGradient(sunX, sunY, 0, sunX, sunY, sunR * 7);
    gl.addColorStop(0, rgb(pal.sun, 0.55)); gl.addColorStop(0.25, rgb(pal.hor, 0.25)); gl.addColorStop(1, rgb(pal.hor, 0));
    g.globalCompositeOperation = 'lighter'; g.fillStyle = gl; g.fillRect(0, 0, W, H); g.globalCompositeOperation = 'source-over';
    const sd = g.createRadialGradient(sunX, sunY - sunR * 0.3, sunR * 0.2, sunX, sunY, sunR);
    sd.addColorStop(0, rgb(mix(pal.sun, [255, 255, 255], 0.5))); sd.addColorStop(1, rgb(mix(pal.sun, pal.hor, 0.35)));
    g.fillStyle = sd; g.beginPath(); g.arc(sunX, sunY, sunR, 0, 6.283); g.fill();
    // soft light rays fanning from the sun
    g.globalCompositeOperation = 'lighter';
    for (let k = 0; k < 7; k++) {
      const a0 = -Math.PI * 0.92 + k * 0.42 + Math.sin(t * 0.07 + k) * 0.05, w = 0.035 + (k % 3) * 0.02, L = Math.max(W, H) * 1.3;
      const rg = g.createRadialGradient(sunX, sunY, sunR, sunX, sunY, L);
      rg.addColorStop(0, rgb(pal.sun, 0.07 * (1 - pal.night))); rg.addColorStop(0.5, rgb(pal.sun, 0.02 * (1 - pal.night))); rg.addColorStop(1, rgb(pal.sun, 0));
      g.fillStyle = rg; g.beginPath(); g.moveTo(sunX, sunY); g.arc(sunX, sunY, L, a0, a0 + w); g.closePath(); g.fill();
    }
    g.globalCompositeOperation = 'source-over';
    // clouds: soft stacked puffs, lit from below by the low sun
    for (const c of this.clouds) {
      const x = ((c.x - camX * 0.03) % (W + 900) + W + 900) % (W + 900) - 450, y = c.y * H;
      for (let k = 0; k < 5; k++) {
        const cx = x + (k - 2) * c.w * 0.18, cy = y - Math.sin(k * 1.3 + c.x) * c.h * 0.6, rx = c.w * (0.22 + (k % 2) * 0.08), ry = c.h * (1.1 + (k % 3) * 0.3);
        const cg = g.createRadialGradient(cx, cy + ry * 0.5, 0, cx, cy, rx);
        cg.addColorStop(0, rgb(mix(pal.sun, pal.hor, 0.3), 0.55)); cg.addColorStop(0.6, rgb(mix(pal.mid, pal.hor, 0.5), 0.28)); cg.addColorStop(1, rgb(pal.mid, 0));
        g.fillStyle = cg; g.beginPath(); g.ellipse(cx, cy, rx, ry, 0, 0, 6.283); g.fill();
      }
    }
    // far mesas, mid dunes, near dunes (parallax), each hazier the further it is
    const layers = [
      { par: 0.06, base: horizon - H * 0.02, amp: Math.min(H * 0.13, W * 0.3), freq: 1 / Math.min(W, H) * 2.2, n: this.n[0], mesa: true, col: mix(pal.far[0], pal.hor, 0.5) },
      { par: 0.16, base: horizon + H * 0.06, amp: Math.min(H * 0.1, W * 0.22), freq: 1 / Math.min(W, H) * 1.7, n: this.n[1], col: mix(pal.far[1], pal.hor, 0.35) },
      { par: 0.34, base: horizon + H * 0.15, amp: Math.min(H * 0.09, W * 0.2), freq: 1 / Math.min(W, H) * 1.4, n: this.n[2], col: mix(pal.far[2], pal.hor, 0.18) },
    ];
    for (const L of layers) {
      const lg = g.createLinearGradient(0, L.base - L.amp, 0, L.base + H * 0.12);
      lg.addColorStop(0, rgb(L.col)); lg.addColorStop(1, rgb(mix(L.col, pal.hor, 0.45)));
      g.fillStyle = lg; g.beginPath(); g.moveTo(0, H);
      const off = camX * this.cam.s * L.par, vy = (this.cam.y * this.cam.s) * L.par * 0.25;
      for (let x = -4; x <= W + 8; x += 6) {
        const u = (x + off) * L.freq;
        let h = L.n(u) * 0.65 + L.n(u * 2.3 + 40) * 0.35;
        if (L.mesa) h = Math.round(h * 3.2) / 3.2 * 0.7 + h * 0.3; // stepped table-tops
        g.lineTo(x, L.base - h * L.amp + vy);
      }
      g.lineTo(W + 8, H); g.closePath(); g.fill();
    }
    // haze band at the horizon
    const hz = g.createLinearGradient(0, horizon - H * 0.12, 0, horizon + H * 0.25);
    hz.addColorStop(0, rgb(pal.hor, 0)); hz.addColorStop(0.5, rgb(pal.hor, 0.28)); hz.addColorStop(1, rgb(pal.hor, 0));
    g.fillStyle = hz; g.fillRect(0, horizon - H * 0.12, W, H * 0.37);

    if (!run) { this.vignette(pal); return; }
    g.save(); g.translate(shx, shy);
    this.drawOases(run, pal, t);
    this.drawGround(run, pal);
    this.drawMotes(run, pal, t);
    this.drawPlayer(run, pal, t, state);
    this.drawParticles(pal, state.dt);
    g.restore();
    this.drawPops(state.dt);
    // fever glow + landing flash
    if (run.fever) { const fv = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.75); fv.addColorStop(0, 'rgba(255,220,140,0)'); fv.addColorStop(1, `rgba(255,190,90,${0.16 + 0.06 * Math.sin(t * 8)})`); g.fillStyle = fv; g.fillRect(0, 0, W, H); }
    if (this.flash > 0) { g.fillStyle = `rgba(255,245,220,${this.flash * 0.35})`; g.fillRect(0, 0, W, H); this.flash = Math.max(0, this.flash - state.dt * 3); }
    this.shake = Math.max(0, this.shake - state.dt * 40);
    this.vignette(pal);
  }

  vignette(pal) {
    const g = this.g, W = this.W, H = this.H;
    const v = g.createRadialGradient(W / 2, H * 0.45, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.8);
    v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, `rgba(20,8,30,${0.32 + pal.night * 0.25})`);
    g.fillStyle = v; g.fillRect(0, 0, W, H);
    g.globalAlpha = 0.5; g.fillStyle = g.createPattern(this.grain, 'repeat'); g.fillRect(0, 0, W, H); g.globalAlpha = 1;
  }

  drawGround(run, pal) {
    const g = this.g, W = this.W, H = this.H, D = run.dunes, s = this.cam.s;
    const step = 5, pts = [];
    for (let x = -10; x <= W + 10; x += step) { const wx = this.cam.x + x / s; pts.push([x, this.sy(D.y(wx)), D.slope(wx), wx]); }
    // body: lit top to deep base
    let top = H; for (const p of pts) top = Math.min(top, p[1]);
    const body = g.createLinearGradient(0, top, 0, H);
    body.addColorStop(0, rgb(pal.lit)); body.addColorStop(0.45, rgb(mix(pal.lit, pal.shade, 0.45))); body.addColorStop(1, rgb(mix(pal.shade, pal.base, 0.55)));
    g.fillStyle = body; g.beginPath(); g.moveTo(pts[0][0], H);
    for (const p of pts) g.lineTo(p[0], p[1]);
    g.lineTo(pts[pts.length - 1][0], H); g.closePath(); g.fill();
    // self-shadow on faces turned away from the sun (sun is ahead: upslopes face back),
    // as one smooth horizontal gradient over the dune body
    const shg = g.createLinearGradient(0, 0, W, 0);
    for (let i = 0; i < pts.length; i += 3) shg.addColorStop(Math.max(0, Math.min(1, pts[i][0] / W)), rgb(pal.shade, Math.max(0, Math.min(0.5, pts[i][2] * 0.55))));
    g.fillStyle = shg; g.fillRect(0, top, W, H - top);
    // warm bounce light near the crest line on sunward faces
    const lit = g.createLinearGradient(0, 0, W, 0);
    for (let i = 0; i < pts.length; i += 3) lit.addColorStop(Math.max(0, Math.min(1, pts[i][0] / W)), rgb(pal.rim, Math.max(0, Math.min(0.18, -pts[i][2] * 0.2))));
    g.fillStyle = lit; g.fillRect(0, top, W, H - top);
    // wind ripples: faint lines that follow the dune
    g.lineWidth = 1.2;
    for (const [off, a] of [[26, 0.22], [58, 0.15], [100, 0.1], [150, 0.07]]) {
      g.strokeStyle = rgb(mix(pal.rim, pal.lit, 0.4), a); g.beginPath();
      pts.forEach((p, i) => { const y = p[1] + off * s + Math.sin(p[3] * 0.02 + off) * 3 * s; i ? g.lineTo(p[0], y) : g.moveTo(p[0], y); });
      g.stroke();
    }
    g.restore();
    // rim light on faces toward the sun
    g.lineCap = 'round';
    for (let i = 0; i < pts.length - 1; i++) {
      const sl = pts[i][2]; const a = smooth(0.0, -0.5, sl);
      if (a <= 0.02) continue;
      g.strokeStyle = rgb(pal.rim, 0.85 * a); g.lineWidth = 2 + 2.5 * a;
      g.beginPath(); g.moveTo(pts[i][0], pts[i][1] + 0.5); g.lineTo(pts[i + 1][0], pts[i + 1][1] + 0.5); g.stroke();
    }
  }

  drawMotes(run, pal, t) {
    const g = this.g, s = this.cam.s, x0 = this.cam.x - 100, x1 = this.cam.x + this.W / s + 100;
    g.globalCompositeOperation = 'lighter';
    for (const m of run.dunes.motes) {
      if (m.got || m.x < x0 || m.x > x1) continue;
      const x = this.sx(m.x), y = this.sy(m.y + Math.sin(t * 2.2 + m.ph) * 6), r = Math.max(5, 15 * s);
      const gr = g.createRadialGradient(x, y, 0, x, y, r * 3.2);
      gr.addColorStop(0, rgb(pal.mote, 0.95)); gr.addColorStop(0.25, rgb(pal.mote, 0.45)); gr.addColorStop(1, rgb(pal.mote, 0));
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, r * 3.2, 0, 6.283); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.95)'; g.beginPath(); g.arc(x, y, r * 0.42, 0, 6.283); g.fill();
    }
    g.globalCompositeOperation = 'source-over';
  }

  drawOases(run, pal, t) {
    const g = this.g, s = this.cam.s;
    for (const o of run.dunes.oases) {
      const x = this.sx(o.x), y = this.sy(run.dunes.y(o.x));
      if (x < -900 * s || x > this.W + 900 * s) continue;
      // pool: reflects the sky
      const pw = 300 * s, ph = 26 * s;
      const pool = g.createLinearGradient(0, y - ph, 0, y + ph);
      pool.addColorStop(0, rgb(pal.hor)); pool.addColorStop(1, rgb(pal.top));
      g.fillStyle = pool; g.beginPath(); g.ellipse(x, y + 6 * s, pw, ph, 0, 0, 6.283); g.fill();
      g.strokeStyle = rgb([255, 255, 255], 0.35); g.lineWidth = 1;
      for (let k = 0; k < 3; k++) { const yy = y + (2 + k * 7) * s; g.beginPath(); g.moveTo(x - pw * (0.6 - k * 0.12) + Math.sin(t + k) * 8, yy); g.lineTo(x + pw * (0.4 - k * 0.1) + Math.sin(t + k) * 8, yy); g.stroke(); }
      // palms (silhouettes lit at the rim)
      const palm = (px, h, lean) => {
        const bx = this.sx(px), by = this.sy(run.dunes.y(px)), hh = h * s, tx = bx + lean * hh, ty = by - hh;
        g.strokeStyle = rgb(pal.base); g.lineWidth = Math.max(2, 9 * s); g.lineCap = 'round';
        g.beginPath(); g.moveTo(bx, by); g.quadraticCurveTo(bx + lean * hh * 0.2, by - hh * 0.6, tx, ty); g.stroke();
        g.fillStyle = rgb(mix(pal.base, pal.shade, 0.3));
        for (let f = 0; f < 7; f++) {
          const a = -Math.PI / 2 + (f - 3) * 0.55 + Math.sin(t * 1.3 + f + px) * 0.05, L = (70 + (f % 2) * 25) * s;
          g.beginPath(); g.moveTo(tx, ty);
          g.quadraticCurveTo(tx + Math.cos(a) * L * 0.6, ty + Math.sin(a) * L * 0.6 - 18 * s, tx + Math.cos(a) * L, ty + Math.sin(a) * L + L * 0.45);
          g.quadraticCurveTo(tx + Math.cos(a) * L * 0.5, ty + Math.sin(a) * L * 0.5 - 4 * s, tx, ty); g.fill();
        }
      };
      palm(o.x - 260, 230, -0.18); palm(o.x - 160, 300, 0.12); palm(o.x + 230, 260, 0.2);
      // floating lanterns
      g.globalCompositeOperation = 'lighter';
      for (let k = 0; k < 5; k++) {
        const lx = this.sx(o.x - 200 + k * 100), ly = this.sy(run.dunes.y(o.x) + 260 + Math.sin(t * 1.1 + k * 1.7) * 30 + k * 26);
        const r = Math.max(4, 12 * s), lg = g.createRadialGradient(lx, ly, 0, lx, ly, r * 4);
        lg.addColorStop(0, 'rgba(255,214,140,0.9)'); lg.addColorStop(1, 'rgba(255,150,60,0)');
        g.fillStyle = lg; g.beginPath(); g.arc(lx, ly, r * 4, 0, 6.283); g.fill();
      }
      g.globalCompositeOperation = 'source-over';
    }
  }

  drawPlayer(run, pal, t, state) {
    const g = this.g, p = run.p, s = this.cam.s;
    const R = Math.max(11, 26 * s);                    // never tiny on a phone
    const x = this.sx(p.x), y = this.sy(p.y) - R * 0.95;
    const ang = Math.atan2(-p.vy, p.vx) * (p.ground ? 1 : 0.85);
    // trail in the air
    this.trail.push([x + this.cam.x * s, y, p.ground ? 0 : 1]); if (this.trail.length > 46) this.trail.shift();
    g.globalCompositeOperation = 'lighter'; g.lineCap = 'round';
    for (let i = 1; i < this.trail.length; i++) {
      const a = this.trail[i - 1], b = this.trail[i]; if (!a[2] || !b[2]) continue;
      const k = i / this.trail.length;
      g.strokeStyle = run.fever ? `rgba(255,210,120,${0.5 * k})` : rgb(pal.mote, 0.32 * k); g.lineWidth = R * (run.fever ? 0.9 : 0.5) * k;
      g.beginPath(); g.moveTo(a[0] - this.cam.x * s, a[1]); g.lineTo(b[0] - this.cam.x * s, b[1]); g.stroke();
    }
    g.globalCompositeOperation = 'source-over';
    // scarf: a ribbon that streams behind and flutters
    const neck = [x - Math.cos(ang) * R * 0.5, y - Math.sin(ang) * R * 0.1 + R * 0.25];
    this.scarf.unshift([neck[0] + this.cam.x * s, neck[1]]); if (this.scarf.length > 16) this.scarf.pop();
    if (this.scarf.length > 3) {
      const pts = this.scarf.map((q, i) => [q[0] - this.cam.x * s - i * 1.5, q[1] + Math.sin(t * 14 - i * 0.7) * i * 0.45 * (R / 20)]);
      g.fillStyle = rgb(pal.scarf); g.beginPath();
      for (let i = 0; i < pts.length; i++) { const w = R * 0.34 * (1 - i / pts.length) + 0.6; g[i ? 'lineTo' : 'moveTo'](pts[i][0], pts[i][1] - w); }
      for (let i = pts.length - 1; i >= 0; i--) { const w = R * 0.34 * (1 - i / pts.length) + 0.6; g.lineTo(pts[i][0], pts[i][1] + w); }
      g.closePath(); g.fill();
    }
    // body: a round sand-sprite with a soft lit side and one bright eye
    this.squash = Math.max(0, this.squash - state.dt * 4);
    g.save(); g.translate(x, y); g.rotate(ang);
    const sq = 1 + this.squash * 0.35, st = 1 - this.squash * 0.25;
    g.scale(sq, st);
    if (run.fever) { const fg = g.createRadialGradient(0, 0, R * 0.5, 0, 0, R * 2.4); fg.addColorStop(0, 'rgba(255,230,150,0.55)'); fg.addColorStop(1, 'rgba(255,180,80,0)'); g.fillStyle = fg; g.beginPath(); g.arc(0, 0, R * 2.4, 0, 6.283); g.fill(); }
    const bg = g.createRadialGradient(R * 0.35, -R * 0.4, R * 0.1, 0, 0, R * 1.1);
    bg.addColorStop(0, '#fffaf0'); bg.addColorStop(0.65, '#f4e4cc'); bg.addColorStop(1, rgb(mix([214, 180, 150], pal.shade, 0.35)));
    g.fillStyle = bg; g.beginPath(); g.ellipse(0, 0, R * 1.08, R, 0, 0, 6.283); g.fill();
    g.strokeStyle = rgb(pal.rim, 0.9); g.lineWidth = Math.max(1, R * 0.08); g.beginPath(); g.arc(0, 0, R * 1.0, -1.2, 0.4); g.stroke();
    // little wing that tucks when diving
    const tuck = state.hold ? 0.2 : 1;
    g.fillStyle = '#efdcc0'; g.beginPath(); g.ellipse(-R * 0.25, R * 0.1, R * 0.55 * (0.6 + 0.4 * tuck), R * 0.32, -0.4 + (1 - tuck) * 0.5 + (p.ground ? 0 : Math.sin(t * 20) * 0.25 * tuck), 0, 6.283); g.fill();
    // eye
    g.fillStyle = '#2a1a22'; g.beginPath(); g.ellipse(R * 0.48, -R * 0.22, R * 0.15, R * (state.hold ? 0.08 : 0.2), 0, 0, 6.283); g.fill();
    g.fillStyle = '#fff'; g.beginPath(); g.arc(R * 0.53, -R * 0.3, R * 0.06, 0, 6.283); g.fill();
    // beak
    g.fillStyle = '#ff9a4a'; g.beginPath(); g.moveTo(R * 0.98, -R * 0.05); g.lineTo(R * 1.35, R * 0.06); g.lineTo(R * 0.95, R * 0.2); g.closePath(); g.fill();
    g.restore();
    // ground shadow when flying
    if (!p.ground) {
      const gy = this.sy(run.dunes.y(p.x)), h = Math.min(1, (gy - y) / 400);
      g.fillStyle = `rgba(30,10,20,${0.22 * (1 - h)})`; g.beginPath(); g.ellipse(x, gy, R * (1.2 - h * 0.6), R * 0.25 * (1 - h * 0.5), 0, 0, 6.283); g.fill();
    }
  }

  drawParticles(pal, dt) {
    const g = this.g, s = this.cam.s;
    for (let i = this.parts.length - 1; i >= 0; i--) {
      const q = this.parts[i]; q.t += dt; if (q.t > q.life) { this.parts.splice(i, 1); continue; }
      q.vy -= (q.sand ? 900 : 120) * dt; q.vx *= 1 - dt * 1.5; q.x += q.vx * dt; q.y += q.vy * dt;
      const a = 1 - q.t / q.life, x = this.sx(q.x), y = this.sy(q.y);
      if (q.sand) { g.fillStyle = rgb(pal.lit, a * 0.9); g.fillRect(x, y, q.size, q.size); }
      else { g.globalCompositeOperation = 'lighter'; g.fillStyle = rgb(q.color, a); g.beginPath(); g.arc(x, y, q.size * (0.6 + a), 0, 6.283); g.fill(); g.globalCompositeOperation = 'source-over'; }
    }
  }

  drawPops(dt) {
    const g = this.g;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    for (let i = this.pops.length - 1; i >= 0; i--) {
      const q = this.pops[i]; q.t += dt; if (q.t > 1.1) { this.pops.splice(i, 1); continue; }
      const k = q.t / 1.1, sc = (k < 0.15 ? 0.6 + k / 0.15 * 0.55 : 1.15 - (k - 0.15) * 0.18) * q.big;
      const x = this.sx(q.x), y = this.sy(q.y) - 70 - k * 50;
      g.save(); g.translate(x, y); g.scale(sc, sc); g.globalAlpha = k > 0.7 ? (1 - k) / 0.3 : 1;
      g.font = '900 26px ui-rounded, "SF Pro Rounded", "Nunito", system-ui, sans-serif';
      g.lineWidth = 6; g.strokeStyle = 'rgba(40,12,30,0.45)'; g.strokeText(q.text, 0, 0);
      g.fillStyle = q.color; g.fillText(q.text, 0, 0);
      g.restore();
    }
    g.globalAlpha = 1;
  }
}
