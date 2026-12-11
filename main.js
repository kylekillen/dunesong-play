// DUNESONG — the game loop: input, flow (title -> run -> results), HUD, saving, sharing.
import { Run, daySeed, TUNE } from './sim.js';
import { Renderer, BIOME_NAMES } from './render.js';
import { Song } from './audio.js';

const $ = (id) => document.getElementById(id);
const canvas = $('c'), R = new Renderer(canvas), audio = new Song();
const today = daySeed(), todayStr = new Date().toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
const KEY = 'dunesong.v1';
const save = (() => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } })();
const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch {} };
save.daily = save.daily || {}; save.bestFree = save.bestFree || 0; save.runs = save.runs || 0;

const S = { mode: 'title', run: null, hold: false, time: 0, dt: 0, biome: 0, biomeT: 0, tutorial: !save.runs, overT: 0, menuX: 0, menuSun: 0.3 };
let menuRun = new Run(today);   // the title screen drifts over today's dunes
addEventListener('resize', () => { R.resize(); R.cam.inited = false; });

// ---------- input: anywhere on the screen, or space ----------
const down = (e) => {
  if (e.target.closest && e.target.closest('button')) return;
  audio.unlock();
  if (S.mode === 'run') { S.hold = true; e.preventDefault && e.preventDefault(); }
  else if (S.mode === 'results' && S.overT > 0.9 && e.type === 'keydown') start(S.run.daily);
};
const up = () => { S.hold = false; };
addEventListener('pointerdown', down, { passive: false });
addEventListener('pointerup', up); addEventListener('pointercancel', up); addEventListener('blur', up);
addEventListener('keydown', (e) => { if (e.code === 'Space' || e.code === 'ArrowDown') { if (!e.repeat) down(e); e.preventDefault(); } });
addEventListener('keyup', (e) => { if (e.code === 'Space' || e.code === 'ArrowDown') up(); });
addEventListener('contextmenu', (e) => e.preventDefault());
document.addEventListener('visibilitychange', () => { if (document.hidden) S.hold = false; });

$('mute').onclick = () => { audio.setMuted(!audio.muted); $('mute').textContent = audio.muted ? '✕' : '♪'; save.muted = audio.muted; persist(); };
if (save.muted) { audio.muted = true; $('mute').textContent = '✕'; }
$('playDaily').onclick = () => start(true);
$('playFree').onclick = () => start(false);
$('again').onclick = () => start(S.run.daily);
$('home').onclick = () => title();
$('share').onclick = share;

function title() {
  S.mode = 'title'; $('title').classList.remove('hidden'); $('results').classList.add('hidden'); $('hud').classList.add('hidden');
  const d = save.daily[today];
  $('dailySub').textContent = d ? `Your best today: ${d.dist.toLocaleString()} m · ${d.song}% of the song` : 'Same dunes and song for everyone';
  $('freeSub').textContent = save.bestFree ? `Best: ${save.bestFree.toLocaleString()} m` : 'New dunes every time';
  menuRun = new Run(today); R.cam.inited = false; R.scarf.length = 0; R.trail.length = 0;
  audio.stop();
}

function start(daily) {
  audio.unlock();
  const seed = daily ? today : (Math.random() * 1e9) | 0;
  S.run = new Run(seed, { daily }); S.mode = 'run'; S.hold = false; S.biome = 0; S.biomeT = 0; S.overT = 0;
  R.cam.inited = false; R.parts.length = 0; R.pops.length = 0; R.scarf.length = 0; R.trail.length = 0;
  $('title').classList.add('hidden'); $('results').classList.add('hidden'); $('hud').classList.remove('hidden');
  $('song').innerHTML = '';
  audio.start(S.run.song);
  banner(daily ? `TODAY'S DUNE · ${todayStr.toUpperCase()}` : 'FREE RIDE', BIOME_NAMES[0], 2.6);
}

let bannerT = 0;
function banner(top, main, secs = 2.4) { $('bannerTop').textContent = top; $('bannerMain').textContent = main; $('banner').style.opacity = 1; bannerT = secs; }

function finish() {
  const r = S.run; S.mode = 'results'; S.overT = 0; save.runs++;
  const pct = r.note ? Math.round(100 * r.played / r.note) : 0;
  let best = '';
  if (r.daily) {
    const d = save.daily[today];
    if (!d || r.dist > d.dist) { save.daily[today] = { dist: r.dist, song: pct, perfects: r.perfects }; best = d ? 'NEW BEST TODAY' : ''; }
    else best = `Today's best ${d.dist.toLocaleString()} m`;
  } else {
    if (r.dist > save.bestFree) { best = save.bestFree ? 'NEW BEST' : ''; save.bestFree = r.dist; } else best = `Best ${save.bestFree.toLocaleString()} m`;
  }
  persist();
  $('rTitle').textContent = r.daily ? `Today's Dune · ${todayStr}` : 'Free Ride';
  $('rDist').textContent = `${r.dist.toLocaleString()} m`;
  $('rBest').textContent = best;
  $('rSong').textContent = pct + '%'; $('rPerf').textContent = r.perfects; $('rOasis').textContent = r.oases;
  $('rStrip').textContent = r.landings.slice(0, 40).map((q) => ({ p: '🟨', g: '🟧', b: '⬛' }[q])).join('');
  setTimeout(() => { if (S.mode === 'results') { $('results').classList.remove('hidden'); $('hud').classList.add('hidden'); } }, 1100);
  audio.stop();
}

async function share() {
  const text = S.run.shareText(todayStr) + '\n' + location.href.split('?')[0];
  try { if (navigator.share) { await navigator.share({ text }); return; } } catch { return; }
  try { await navigator.clipboard.writeText(text); toast('Copied — paste it anywhere'); } catch { toast('Could not copy'); }
}
function toast(t) { $('toast').textContent = t; $('toast').style.opacity = 1; setTimeout(() => ($('toast').style.opacity = 0), 1800); }

// ---------- events from the sim -> sound, particles, words ----------
const WORDS = { p: ['PERFECT', 'SWEET', 'SMOOTH', 'FLOW'], g: ['NICE'], b: ['THUD'] };
function handle(e, r) {
  const p = r.p;
  if (e.type === 'land') {
    audio.land(e, r.fever);
    const dot = document.createElement('i'); dot.className = e.q; $('song').appendChild(dot);
    if ($('song').children.length > 32) $('song').firstChild.remove();
    if (e.q === 'p') {
      R.pop(e.combo >= TUNE.feverAt ? `${WORDS.p[e.combo % 4]} ×${e.combo}` : WORDS.p[0], p.x, p.y, '#fff1b8', 1 + Math.min(0.5, e.combo * 0.06));
      R.burst(p.x, p.y + 20, R.pal.mote, 18, 380, 0.9, 3.2, 120); R.sand(p.x, p.y, p.vx, 14); R.flash = 0.5; R.squash = 0.5;
      navigator.vibrate && navigator.vibrate(12);
    } else if (e.q === 'g') { R.pop('NICE', p.x, p.y, '#ffd0a0', 0.85); R.sand(p.x, p.y, p.vx, 18); R.squash = 0.8; }
    else { R.pop('THUD', p.x, p.y, '#e9b0b0', 0.9); R.sand(p.x, p.y, p.vx * 0.5, 34); R.shake = 12; R.squash = 1; navigator.vibrate && navigator.vibrate([30, 30, 30]); }
    if (e.height > 450) R.pop('BIG AIR', p.x, p.y + 90, '#bfe8ff', 0.8);
  } else if (e.type === 'launch') { if (e.speed > 900) audio.whoosh(); }
  else if (e.type === 'mote') { audio.mote(e.n, r.song.notes[r.note % r.song.notes.length].chord); R.burst(e.x, e.y, R.pal.mote, 10, 200, 0.5, 2.4); }
  else if (e.type === 'fever') { R.pop('FEVER', p.x, p.y + 140, '#ffd27a', 1.4); R.flash = 1; }
  else if (e.type === 'oasis') {
    S.biomeT = S.biome + 1; audio.oasis(r.song.key);
    banner(`OASIS ${e.n} · +${TUNE.sunOasis}s OF SUN`, BIOME_NAMES[e.n % BIOME_NAMES.length], 2.8);
    R.burst(e.x, e.y + 200, [255, 220, 150], 40, 500, 1.4, 3.5, 200);
  } else if (e.type === 'dusk') { banner('THE SUN HAS SET', 'Glide home…', 2.5); }
  else if (e.type === 'over') finish();
}

// ---------- tutorial hints (first run, until you get the hang of it) ----------
function hint(r) {
  const el = $('hint');
  if (!S.tutorial || r.perfects >= 4 || r.t > 40 || r.dusk) { el.style.opacity = 0; if (r.perfects >= 4) S.tutorial = false; return; }
  const D = r.dunes, p = r.p;
  const ahead = p.ground ? D.slope(p.x + 20) : D.slope(p.x + p.vx * 0.3);
  const wantHold = p.ground ? ahead < -0.03 : (p.vy < 0 && ahead < 0 && p.y - D.y(p.x + p.vx * 0.3) < 260);
  el.textContent = wantHold ? 'HOLD' : 'LET GO'; el.classList.toggle('hold', wantHold); el.style.opacity = 1;
}

// ---------- HUD ----------
// (innerHTML below only ever holds numbers we computed, never outside text)
let hudT = 0;
function hud(r, dt) {
  if ((hudT -= dt) > 0) return; hudT = 0.08;
  $('dist').innerHTML = `${r.dist.toLocaleString()}<small>m</small>`;
  const f = Math.max(0, Math.min(1, r.sun / Math.max(r.dayTotal, TUNE.day)));
  $('sunfill').style.width = (f * 100) + '%'; $('sundot').style.left = (f * 100) + '%';
  $('sunlbl').textContent = r.dusk ? 'DUSK' : f < 0.2 ? 'SUNSET SOON' : 'SUNSET';
  $('combo').innerHTML = r.fever ? `<span class="f">FEVER ×${r.combo}</span>` : r.combo >= 2 ? `×${r.combo}` : '';
}

// ---------- loop ----------
let last = performance.now(), acc = 0;
const DT = 1 / 120;
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now; S.time += dt; S.dt = dt;
  if (bannerT > 0) { bannerT -= dt; if (bannerT <= 0) $('banner').style.opacity = 0; }
  if (S.biome < S.biomeT) S.biome = Math.min(S.biomeT, S.biome + dt * 0.35);
  if (S.mode === 'run' || S.mode === 'results') {
    const r = S.run;
    if (S.mode === 'run') {
      acc += dt;
      while (acc >= DT) { r.step(DT, S.hold); acc -= DT; for (const e of r.events) handle(e, r); if (S.mode !== 'run') break; }
      hint(r); hud(r, dt);
    } else { S.overT += dt; r.step(dt, false); }
    audio.update(r.speed, !r.p.ground, r.fever);
    R.updateCamera(r, dt);
    R.draw(r, { time: S.time, dt, biome: S.biome, hold: S.hold });
  } else {
    // title: an autopilot sprite rides today's dunes behind the logo
    const r = menuRun, p = r.p, D = r.dunes;
    const hold = p.ground ? D.slope(p.x + 20) < -0.02 : (p.vy < 0 && D.slope(p.x + p.vx * 0.25) < 0 && p.y - D.y(p.x + p.vx * 0.25) < 200);
    r.sun = r.dayTotal * 0.75; r.step(dt, hold);
    R.updateCamera(r, dt);
    R.draw(r, { time: S.time, dt, biome: 0, hold });
  }
  requestAnimationFrame(frame);
}
title();
requestAnimationFrame(frame);
window.__dune = { S, R, start, title, audio };
