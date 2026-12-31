import './style.css';
import { Lake, clue, type Clue, type Layout } from './engine';
import { TRAIL, LIVES, starsFor } from './trail';
import { SHAPES, SIZES } from './lakes';
import { getPrefs, setMusic, setSfx, sfx, unlock } from './audio';
import { load, save } from './storage';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
type Pick = { kind: 'size' | 'shape' | 'trail'; index: number };

const store = {
  get best(): Record<string, number> { try { return JSON.parse(localStorage.getItem('thin-ice.best') || '{}'); } catch { return {}; } },
  set best(v: Record<string, number>) { save('thin-ice.best', JSON.stringify(v)); },
  /** stars won on each lake of the trail */
  get trail(): number[] { try { const v = JSON.parse(load('thin-ice.trail') || '[]'); return Array.isArray(v) ? v.slice(0, TRAIL.length).map(n => Math.min(3, Math.max(0, Number(n) || 0))) : []; } catch { return []; } },
  set trail(v: number[]) { save('thin-ice.trail', JSON.stringify(v)); },
};
const keyOf = (p: Pick) => `${p.kind}-${p.index}`;
const layoutOf = (p: Pick): Layout => (p.kind === 'size' ? SIZES : p.kind === 'shape' ? SHAPES : TRAIL)[p.index];
/** The next lake to cross: the first without a star. */
const nextLake = () => { const t = store.trail; for (let i = 0; i < TRAIL.length; i++) if (!t[i]) return i; return TRAIL.length; };
const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

let pick: Pick = { kind: 'size', index: 0 };
let lake = new Lake(SIZES[0], 1);
let cells: HTMLButtonElement[] = [];
let flagMode = false;
let falls = 0, asked = 0, taught = 0, hint: Clue | null = null;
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
  // the fox talks above the lake, or beside it on a sideways screen
  const low = innerHeight <= 500, bar = 72 + (pick.kind === 'trail' && !low ? 84 : 0), tip = innerHeight <= 500 ? 0 : 26, pad = innerHeight <= 500 ? 14 : 30;
  const cw = (innerWidth - pad - (pick.kind === 'trail' && low ? 440 : 0)) / L.w, ch = (innerHeight - bar - tip - pad - 16) / L.h;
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
    else if (lake.hole.has(i)) { cls += ' crack'; txt = '✶'; label = 'crack you fell in'; }
    else if (over && lake.crack[i] && !lake.flag[i]) { cls += ' crack' + (i === lake.hit ? ' hit' : ''); txt = '✶'; label = 'crack'; }
    else if (lake.flag[i]) { cls += ' flag' + (over && !lake.crack[i] ? ' wrong' : ''); txt = over && !lake.crack[i] ? '✕' : '⚑'; label = 'flagged'; }
    if (hint?.from.includes(i)) cls += ' why';
    if (hint?.cells.includes(i)) cls += hint.kind === 'safe' ? ' point safe' : ' point';
    if (i === cursor) cls += ' cursor';
    if (c.className !== cls) c.className = cls;
    if (c.textContent !== txt) c.textContent = txt;
    c.setAttribute('aria-label', label);
  }
  $('left').textContent = String(lake.left);
  if (pick.kind === 'trail') $('hearts').textContent = '❤️'.repeat(lake.lives) + '🖤'.repeat(LIVES - lake.lives);
}

// ---------- the fox helps on the trail ----------
const FLAG_HOW = touch ? 'Hold a square to flag it.' : 'Right-click flags a square.';
/** The first two lakes are lessons: the fox talks you through the first few steps without being asked. */
const lesson = () => pick.kind === 'trail' && (pick.index === 0 || (pick.index === 1 && taught < 4)) && !store.trail[pick.index];
function say(text: string) { $('say').textContent = text; }
function guide() {
  if (pick.kind !== 'trail') return;
  // a hint about several squares stays until each of them is dealt with
  const old = hint; hint = null;
  if (old && lake.state === 'playing') {
    const cells = old.cells.filter(i => old.kind === 'safe' ? !lake.open[i] : old.kind === 'crack' ? !lake.flag[i] : lake.flag[i]);
    if (cells.length && !(old.kind !== 'badflag' && lake.flag.some((f, i) => f && !lake.crack[i]))) { hint = { ...old, cells }; return; }
  }
  if (lake.state === 'won') return say('We made it across!');
  if (lake.state === 'lost') return say('Brr. Let\'s warm up and try again.');
  if (lake.state === 'ready') return say(pick.index === 0 ? `Help me get home! ${touch ? 'Tap' : 'Click'} any square. The first one is always safe.` : lesson() ? 'Off we go. Open any square to start.' : 'Stuck? Ask me: tap the fox.');
  if (!lesson()) return say('Stuck? Ask me: tap the fox.');
  hint = clue(lake); taught++;
  // the very first hint also says what a number is
  if (hint) say((pick.index === 0 && taught === 1 ? 'A number counts the cracks around it. ' : '') + hint.say + (hint.kind === 'crack' ? ' ' + FLAG_HOW : ''));
}
function ask() {
  if (pick.kind !== 'trail' || lake.state !== 'playing') return;
  unlock(); sfx('click');
  if (hint) return;
  hint = clue(lake); asked++;
  say(hint ? hint.say : 'Hmm, I can\'t see it either. Go carefully.');
  paint();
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
  falls = 0; asked = 0; taught = 0; hint = null;
  const trail = p.kind === 'trail';
  if (trail) lake.lives = LIVES;
  $('hearts-pill').hidden = $('say').hidden = !trail; $('time-pill').hidden = trail;
  $('game').classList.toggle('trail', trail); ($('ask') as HTMLButtonElement).disabled = !trail;
  fox('calm');
  guide();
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

let holes = 0;
function act(i: number, flag: boolean) {
  if (lake.state === 'won' || lake.state === 'lost' || !lake.playable[i]) return;
  unlock();
  if (flag) lake.toggleFlag(i);
  else lake.probe(i);
  if (lake.state === 'playing' && !timer) {
    timer = window.setInterval(() => { time += 1; $('time').textContent = fmt(time); }, 1000);
  }
  for (const ev of lake.drain()) {
    if (ev === 'slip') { sfx('crack'); fox('sad'); falls++; navigator.vibrate?.(60); setTimeout(() => { if (lake.state === 'playing') fox('calm'); }, 1100); continue; }
    if (ev === 'crack') { sfx('crack'); fox('sad'); end(false); }
    else if (ev === 'win') { sfx('win'); fox('happy'); end(true); }
    else sfx(ev);
  }
  const fell = pick.kind === 'trail' && lake.hole.size > holes; holes = lake.hole.size;
  guide();
  if (fell && lake.state === 'playing') say(`Splash! ${hint ? '' : 'There was a crack there. '}${lake.lives} ${lake.lives === 1 ? 'heart' : 'hearts'} left. ${hint ? hint.say : ''}`);
  paint();
}

function end(won: boolean) {
  clearInterval(timer); timer = 0;
  const L = layoutOf(pick);
  $('end-stars').hidden = !(won && pick.kind === 'trail');
  $('end-primary').textContent = pick.kind !== 'trail' ? 'New lake' : won ? (pick.index + 1 < TRAIL.length ? 'Next lake' : 'Back to the trail') : 'Try again';
  if (pick.kind === 'trail') {
    if (won) {
      const n = starsFor(falls, asked), all = store.trail; const last = pick.index + 1 === TRAIL.length;
      for (let i = 0; i <= pick.index; i++) all[i] ??= 0;
      all[pick.index] = Math.max(all[pick.index], n); store.trail = all;
      $('end-title').textContent = last ? 'The fox is home!' : `${L.name} crossed!`;
      $('end-stars').innerHTML = '★'.repeat(n) + '<i>★</i>'.repeat(3 - n);
      const why = [falls ? `${falls} fall${falls === 1 ? '' : 's'}` : '', asked ? 'asked the fox' : ''].filter(Boolean).join(' and ');
      $('end-text').textContent = why ? `${why[0].toUpperCase()}${why.slice(1)}. Cross with no falls and no help for three stars.` : last ? 'All the way across the ice, and a perfect last lake.' : 'A perfect crossing: no falls and no help.';
    } else {
      $('end-title').textContent = 'Out of hearts!';
      $('end-text').textContent = 'The lake freezes over and the cracks move. If you get stuck, ask the fox: it only costs a star.';
    }
  } else if (won) {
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
/** What the main button does after a lake: the next one on the trail, or the same kind again. */
function again() {
  if (pick.kind === 'trail' && lake.state === 'won') { if (pick.index + 1 < TRAIL.length) start({ kind: 'trail', index: pick.index + 1 }); else openMenu(); }
  else start(pick);
}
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
  // the trail: lakes you have crossed, the one the fox is waiting at, and the ones still ahead
  const got = store.trail, at = nextLake(), tr = $('trail'); tr.innerHTML = '';
  TRAIL.forEach((L, i) => {
    const b = document.createElement('button'), n = got[i] || 0;
    b.type = 'button'; b.className = `stop${n ? ' done' : ''}${i === at ? ' here' : ''}`; b.disabled = i > at;
    b.innerHTML = `<b>${i === at ? '🦊' : i === TRAIL.length - 1 ? '🏠' : i + 1}</b><span>${n ? '★'.repeat(n) + `<i>${'★'.repeat(3 - n)}</i>` : ''}</span>`;
    b.setAttribute('aria-label', `Lake ${i + 1}, ${L.name}${n ? `, ${n} of 3 stars` : i > at ? ', not reached yet' : ''}`);
    b.addEventListener('click', () => { unlock(); sfx('click'); start({ kind: 'trail', index: i }); });
    tr.appendChild(b);
  });
  const total = got.reduce((a, b) => a + (b || 0), 0);
  $('go').textContent = at === 0 ? 'Start the trail' : at < TRAIL.length ? `Lake ${at + 1}: ${TRAIL[at].name}` : 'Cross the last lake again';
  $('trail-stars').textContent = at === 0 ? '' : `★ ${total} of ${TRAIL.length * 3}`;
  syncToggles();
  show('menu');
}

const click = (id: string, fn: () => void) => $(id).addEventListener('click', () => { unlock(); sfx('click'); fn(); });
click('how-btn', () => show('how'));
click('how-close', () => { save('thin-ice.seenHow', '1'); openMenu(); });
click('menu-btn', openMenu);
click('go', () => start({ kind: 'trail', index: Math.min(nextLake(), TRAIL.length - 1) }));
$('ask').addEventListener('click', ask);
click('mode', () => { if (lake.state === 'won' || lake.state === 'lost') again(); else { flagMode = !flagMode; syncMode(); } });
click('end-primary', again);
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
  if (lake.state === 'won' || lake.state === 'lost') { if (k === 'enter' || k === ' ') { e.preventDefault(); again(); } return; }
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
  else if (k === 'h') ask();
  else if (k === 'f' && cursor >= 0) { e.preventDefault(); act(cursor, !flagMode); }
});
document.addEventListener('visibilitychange', () => { if (document.hidden) { clearInterval(timer); timer = 0; } else if (lake.state === 'playing' && !$('game').hidden && !timer) timer = window.setInterval(() => { time += 1; $('time').textContent = fmt(time); }, 1000); });

openMenu(); // the first lake of the trail teaches the rules; the page of them is a button away

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {}));
}

(window as unknown as Record<string, unknown>).__ice = {
  get lake() { return lake; },
  act,
  clue: () => clue(lake),
  start: (kind: 'size' | 'shape' | 'trail', index: number) => start({ kind, index }),
};
