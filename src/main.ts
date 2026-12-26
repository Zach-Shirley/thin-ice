import './style.css';
import { Lake, type Layout } from './engine';
import { SHAPES, SIZES } from './lakes';
import { getPrefs, setMusic, setSfx, sfx, unlock } from './audio';
import { load, save } from './storage';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
type Pick = { kind: 'size' | 'shape'; index: number };

const store = {
  get best(): Record<string, number> { try { return JSON.parse(localStorage.getItem('thin-ice.best') || '{}'); } catch { return {}; } },
  set best(v: Record<string, number>) { save('thin-ice.best', JSON.stringify(v)); },
};
const keyOf = (p: Pick) => `${p.kind}-${p.index}`;
const layoutOf = (p: Pick): Layout => (p.kind === 'size' ? SIZES : SHAPES)[p.index];
const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

let pick: Pick = { kind: 'size', index: 0 };
let lake = new Lake(SIZES[0], 1);
let cells: HTMLButtonElement[] = [];
let flagMode = false;
let time = 0, timer = 0, endTimer = 0, cursor = -1;
const touch = matchMedia('(pointer: coarse)').matches;

// ---------- snow and aurora backdrop ----------
const snow = $<HTMLCanvasElement>('snow');
const sctx = snow.getContext('2d')!;
const flakes = Array.from({ length: 70 }, () => ({ x: Math.random(), y: Math.random(), r: 0.6 + Math.random() * 2, v: 0.02 + Math.random() * 0.05, d: Math.random() * 6 }));
function sizeSnow() { const d = Math.min(2, devicePixelRatio || 1); snow.width = innerWidth * d; snow.height = innerHeight * d; sctx.setTransform(d, 0, 0, d, 0, 0); }
sizeSnow();
let lastT = performance.now();
function drawSnow(now: number) {
  const dt = Math.min(0.05, (now - lastT) / 1000); lastT = now;
  const w = innerWidth, h = innerHeight, t = now / 1000;
  const g = sctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#081a30'); g.addColorStop(0.6, '#123a5c'); g.addColorStop(1, '#2a6a8e');
  sctx.fillStyle = g; sctx.fillRect(0, 0, w, h);
  for (let k = 0; k < 3; k++) {
    sctx.beginPath();
    for (let x = 0; x <= w; x += 20) sctx.lineTo(x, h * (0.18 + k * 0.06) + Math.sin(x * 0.006 + t * 0.4 + k) * 30);
    sctx.lineTo(w, 0); sctx.lineTo(0, 0); sctx.closePath();
    sctx.fillStyle = ['rgba(90,255,190,0.06)', 'rgba(120,200,255,0.05)', 'rgba(200,140,255,0.04)'][k]; sctx.fill();
  }
  sctx.fillStyle = 'rgba(255,255,255,0.8)';
  for (const f of flakes) {
    f.y += f.v * dt; f.x += Math.sin(t + f.d) * 0.0006;
    if (f.y > 1.02) { f.y = -0.02; f.x = Math.random(); }
    sctx.beginPath(); sctx.arc(f.x * w, f.y * h, f.r, 0, 7); sctx.fill();
  }
  requestAnimationFrame(drawSnow);
}
requestAnimationFrame(drawSnow);

// ---------- fox ----------
function fox(mood: 'calm' | 'worry' | 'happy' | 'sad') {
  const eyes = $('fox-eyes'), mouth = $('fox-mouth');
  if (mood === 'happy') { eyes.innerHTML = '<path d="M19 33 Q23 28 27 33 M37 33 Q41 28 45 33" stroke="#2a1a12" stroke-width="2.4" fill="none" stroke-linecap="round"/>'; mouth.setAttribute('d', 'M26 46 Q32 53 38 46'); }
  else if (mood === 'sad') { eyes.innerHTML = '<path d="M20 29 L26 35 M26 29 L20 35 M38 29 L44 35 M44 29 L38 35" stroke="#2a1a12" stroke-width="2.4" stroke-linecap="round"/>'; mouth.setAttribute('d', 'M27 50 Q32 46 37 50'); }
  else if (mood === 'worry') { eyes.innerHTML = '<circle cx="23" cy="32" r="4.4" fill="#2a1a12"/><circle cx="41" cy="32" r="4.4" fill="#2a1a12"/>'; mouth.setAttribute('d', 'M30 48 Q32 50 34 48 Q32 46 30 48'); }
  else { eyes.innerHTML = '<circle cx="23" cy="32" r="3.4" fill="#2a1a12"/><circle cx="41" cy="32" r="3.4" fill="#2a1a12"/>'; mouth.setAttribute('d', 'M27 47 Q32 51 37 47'); }
}

// ---------- board ----------
function fit() {
  const L = lake.L;
  const bar = 72, tip = innerHeight <= 500 ? 0 : 26, pad = innerHeight <= 500 ? 14 : 30;
  const cw = (innerWidth - pad) / L.w, ch = (innerHeight - bar - tip - pad - 16) / L.h;
  const size = Math.max(16, Math.min(46, Math.floor(Math.min(cw, ch) - 2)));
  $('board').style.setProperty('--cell', `${size}px`);
}
window.addEventListener('resize', () => { sizeSnow(); if (!$('game').hidden) fit(); });

function build() {
  const b = $('board'); b.innerHTML = '';
  b.style.gridTemplateColumns = `repeat(${lake.w}, var(--cell))`;
  cells = [];
  for (let i = 0; i < lake.w * lake.h; i++) {
    const c = document.createElement('button');
    c.type = 'button'; c.className = 'cell'; c.dataset.i = String(i); c.tabIndex = -1;
    if (!lake.playable[i]) c.classList.add('shore');
    b.appendChild(c); cells.push(c);
  }
  fit();
  paint();
}
function paint() {
  for (let i = 0; i < cells.length; i++) {
    if (!lake.playable[i]) continue;
    const c = cells[i];
    const over = lake.state === 'lost';
    let cls = 'cell', txt = '', label = 'ice';
    if (lake.open[i]) { cls += ` open n${lake.count[i]}`; txt = lake.count[i] ? String(lake.count[i]) : ''; label = lake.count[i] ? `${lake.count[i]} cracks near` : 'clear'; }
    else if (over && lake.crack[i] && !lake.flag[i]) { cls += ' crack' + (i === lake.hit ? ' hit' : ''); txt = '✶'; label = 'crack'; }
    else if (lake.flag[i]) { cls += ' flag' + (over && !lake.crack[i] ? ' wrong' : ''); txt = over && !lake.crack[i] ? '✕' : '⚑'; label = 'flagged'; }
    if (i === cursor) cls += ' cursor';
    if (c.className !== cls) c.className = cls;
    if (c.textContent !== txt) c.textContent = txt;
    c.setAttribute('aria-label', label);
  }
  $('left').textContent = String(lake.left);
}

function start(p: Pick) {
  pick = p;
  let L = layoutOf(p);
  // plain rectangles turn sideways on a landscape screen so they fit
  if (!L.mask && innerWidth > innerHeight && L.h > L.w) L = { ...L, w: L.h, h: L.w };
  lake = new Lake(L, L.seed !== undefined ? L.seed * 7919 + Math.floor(Math.random() * 1e6) : (Math.random() * 1e9) | 0);
  time = 0; clearInterval(timer); timer = 0; clearTimeout(endTimer); cursor = -1;
  $('time').textContent = fmt(time);
  flagMode = false; syncMode();
  hideAll();
  $('game').hidden = false;
  fox('calm');
  build();
}
function syncMode() {
  const done = lake.state === 'won' || lake.state === 'lost';
  $('mode').textContent = done ? '↻' : flagMode ? '🚩' : '⛏';
  $('mode').setAttribute('aria-pressed', String(flagMode && !done));
  $('mode').setAttribute('aria-label', done ? 'New lake' : flagMode ? 'Flag mode (tap to switch to probing)' : 'Probe mode (tap to switch to flagging)');
  $('tip').textContent = done ? (touch ? 'Tap ↻ for a new lake' : 'Press ↻ or Enter for a new lake')
    : touch ? (flagMode ? 'Tap to flag · long-press to probe' : 'Tap to probe · long-press to flag')
    : (flagMode ? 'Click to flag · right-click to probe · arrows + Space work too' : 'Click to probe · right-click to flag · arrows + Space work too');
}

function act(i: number, flag: boolean) {
  if (lake.state === 'won' || lake.state === 'lost' || !lake.playable[i]) return;
  unlock();
  if (flag) lake.toggleFlag(i);
  else lake.probe(i);
  if (lake.state === 'playing' && !timer) {
    timer = window.setInterval(() => { time += 1; $('time').textContent = fmt(time); }, 1000);
  }
  for (const ev of lake.drain()) {
    if (ev === 'crack') { sfx('crack'); fox('sad'); end(false); }
    else if (ev === 'win') { sfx('win'); fox('happy'); end(true); }
    else sfx(ev);
  }
  paint();
}

function end(won: boolean) {
  clearInterval(timer); timer = 0;
  const L = layoutOf(pick);
  if (won) {
    const all = store.best; const k = keyOf(pick); const prev = all[k];
    const isBest = prev === undefined || time < prev;
    if (isBest) { all[k] = time; store.best = all; setTimeout(() => sfx('best'), 50); }
    $('end-title').textContent = 'Lake cleared!';
    $('end-text').innerHTML = `${L.name} in <b>${fmt(time)}</b>${isBest ? ' · new best!' : ` · best ${fmt(prev!)}`}`;
  } else {
    $('end-title').textContent = 'The ice cracked!';
    const safeLeft = lake.playable.filter((p, i) => p && !lake.crack[i] && !lake.open[i]).length;
    $('end-text').textContent = `${safeLeft} safe square${safeLeft === 1 ? '' : 's'} were left. Every lake can be solved without guessing, so look for a number that gives it away.`;
  }
  syncMode();
  endTimer = window.setTimeout(() => show('end'), won ? 700 : 800);
}

// pointer: tap/click probes; right-click or long-press flags; flag mode swaps them
let press: { i: number; timer: number; fired: boolean; id: number } | null = null;
$('board').addEventListener('contextmenu', e => e.preventDefault());
$('board').addEventListener('pointerdown', e => {
  const el = (e.target as HTMLElement).closest('.cell') as HTMLElement | null;
  if (!el) return;
  const i = Number(el.dataset.i);
  if (e.button === 2) { act(i, true); return; }
  if (e.button !== 0) return;
  if (lake.state !== 'won' && lake.state !== 'lost' && !lake.open[i]) fox('worry');
  const p = { i, fired: false, id: e.pointerId, timer: 0 };
  p.timer = window.setTimeout(() => { p.fired = true; act(i, !flagMode); navigator.vibrate?.(25); }, 380);
  press = p;
});
const release = (e: PointerEvent) => {
  if (!press || e.pointerId !== press.id) return;
  clearTimeout(press.timer);
  const el = document.elementFromPoint(e.clientX, e.clientY)?.closest('.cell') as HTMLElement | null;
  if (!press.fired && e.type === 'pointerup' && el && Number(el.dataset.i) === press.i) act(press.i, flagMode);
  if (lake.state === 'playing' || lake.state === 'ready') fox('calm');
  press = null;
};
window.addEventListener('pointerup', release);
window.addEventListener('pointercancel', release);

// ---------- overlays ----------
const OVERLAYS = ['menu', 'how', 'end'];
function show(id: string) {
  for (const o of OVERLAYS) $(o).hidden = o !== id;
  if (id === 'end') (document.activeElement as HTMLElement | null)?.blur();
  else ($(id).querySelector('button') as HTMLElement | null)?.focus({ preventScroll: true });
  ($(id).querySelector('.panel') as HTMLElement).scrollTop = 0;
}
function hideAll() { for (const o of OVERLAYS) $(o).hidden = true; }

function syncToggles() {
  const p = getPrefs();
  $('music-btn').setAttribute('aria-pressed', String(p.music)); $('music-btn').textContent = `♪ Music: ${p.music ? 'On' : 'Off'}`;
  $('sfx-btn').setAttribute('aria-pressed', String(p.sfx)); $('sfx-btn').textContent = `🔊 Sound: ${p.sfx ? 'On' : 'Off'}`;
}
function card(L: Layout, p: Pick) {
  const b = document.createElement('button');
  b.className = 'level'; b.type = 'button';
  const best = store.best[keyOf(p)];
  b.innerHTML = `<span>${L.name}</span><em>${L.brief}</em><span class="best ${best !== undefined ? 'done' : ''}">${best !== undefined ? `✓ best ${fmt(best)}` : `${L.cracks} cracks`}</span>`;
  b.addEventListener('click', () => { unlock(); sfx('click'); start(p); });
  return b;
}
function openMenu() {
  clearInterval(timer); timer = 0; clearTimeout(endTimer);
  $('game').hidden = true;
  const sz = $('sizes'); sz.innerHTML = ''; SIZES.forEach((L, i) => sz.appendChild(card(L, { kind: 'size', index: i })));
  const sh = $('shapes'); sh.innerHTML = ''; SHAPES.forEach((L, i) => sh.appendChild(card(L, { kind: 'shape', index: i })));
  syncToggles();
  show('menu');
}

const click = (id: string, fn: () => void) => $(id).addEventListener('click', () => { unlock(); sfx('click'); fn(); });
click('how-btn', () => show('how'));
click('how-close', () => { save('thin-ice.seenHow', '1'); openMenu(); });
click('menu-btn', openMenu);
click('mode', () => { if (lake.state === 'won' || lake.state === 'lost') start(pick); else { flagMode = !flagMode; syncMode(); } });
click('end-primary', () => start(pick));
click('end-look', () => hideAll());
click('end-secondary', openMenu);
$('music-btn').addEventListener('click', () => { unlock(); setMusic(!getPrefs().music); syncToggles(); });
$('sfx-btn').addEventListener('click', () => { unlock(); setSfx(!getPrefs().sfx); syncToggles(); sfx('click'); });

// ---------- keyboard ----------
window.addEventListener('keydown', e => {
  unlock();
  const k = e.key.toLowerCase();
  if (k === 'escape') {
    if (!$('how').hidden) { save('thin-ice.seenHow', '1'); return openMenu(); }
    if (!$('end').hidden) return hideAll();
    if (!$('game').hidden) return openMenu();
    return;
  }
  if (!$('end').hidden) {
    if (k === 'enter' && document.activeElement === document.body) { e.preventDefault(); $('end-primary').click(); }
    return;
  }
  if ($('game').hidden || !$('menu').hidden || !$('how').hidden) return;
  if (lake.state === 'won' || lake.state === 'lost') { if (k === 'enter' || k === ' ') { e.preventDefault(); start(pick); } return; }
  const mv: Record<string, [number, number]> = { arrowup: [0, -1], arrowdown: [0, 1], arrowleft: [-1, 0], arrowright: [1, 0], w: [0, -1], s: [0, 1], a: [-1, 0], d: [1, 0] };
  if (mv[k]) {
    e.preventDefault();
    if (cursor < 0) cursor = lake.playable.findIndex((p, i) => p && i >= Math.floor(lake.h / 2) * lake.w + Math.floor(lake.w / 2)) ;
    let x = cursor % lake.w, y = Math.floor(cursor / lake.w);
    for (let n = 0; n < Math.max(lake.w, lake.h); n++) {
      x = (x + mv[k][0] + lake.w) % lake.w; y = (y + mv[k][1] + lake.h) % lake.h;
      if (lake.playable[y * lake.w + x]) break;
    }
    cursor = y * lake.w + x;
    paint();
  } else if ((k === ' ' || k === 'enter') && cursor >= 0) { e.preventDefault(); act(cursor, flagMode); }
  else if (k === 'f' && cursor >= 0) { e.preventDefault(); act(cursor, !flagMode); }
});
document.addEventListener('visibilitychange', () => { if (document.hidden) { clearInterval(timer); timer = 0; } else if (lake.state === 'playing' && !$('game').hidden && !timer) timer = window.setInterval(() => { time += 1; $('time').textContent = fmt(time); }, 1000); });

if (!load('thin-ice.seenHow')) show('how'); else openMenu();

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {}));
}

(window as unknown as Record<string, unknown>).__ice = {
  get lake() { return lake; },
  act,
  start: (kind: 'size' | 'shape', index: number) => start({ kind, index }),
};
