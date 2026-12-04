// All sound is synthesised with Web Audio: no audio files.
// Music: an original, calm celesta-and-pad piece for thinking.

let ctx: AudioContext | null = null;
let master: GainNode, sfxBus: GainNode, musicBus: GainNode, verb: ConvolverNode;
const KEY = 'thin-ice';
const prefs = { music: localStorage.getItem(`${KEY}.music`) !== '0', sfx: localStorage.getItem(`${KEY}.sfx`) !== '0' };
const MUSIC_VOL = 0.28;

function ensure() {
  if (ctx) return ctx;
  const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain(); master.gain.value = 0.85; master.connect(ctx.destination);
  verb = ctx.createConvolver();
  const len = ctx.sampleRate * 2.5, buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) { const d = buf.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.5); }
  verb.buffer = buf;
  const wet = ctx.createGain(); wet.gain.value = 0.4; verb.connect(wet).connect(master);
  sfxBus = ctx.createGain(); sfxBus.gain.value = prefs.sfx ? 0.8 : 0; sfxBus.connect(master);
  musicBus = ctx.createGain(); musicBus.gain.value = prefs.music ? MUSIC_VOL : 0; musicBus.connect(master); musicBus.connect(verb);
  return ctx;
}
export function unlock() {
  const c = ensure();
  if (c && c.state === 'suspended') c.resume();
  if (c && !timer) startMusic();
}
export const getPrefs = () => ({ ...prefs });
export function setMusic(on: boolean) {
  prefs.music = on; localStorage.setItem(`${KEY}.music`, on ? '1' : '0');
  if (ctx) musicBus.gain.setTargetAtTime(on ? MUSIC_VOL : 0, ctx.currentTime, 0.1);
}
export function setSfx(on: boolean) {
  prefs.sfx = on; localStorage.setItem(`${KEY}.sfx`, on ? '1' : '0');
  if (ctx) sfxBus.gain.setTargetAtTime(on ? 0.8 : 0, ctx.currentTime, 0.05);
}

const mtof = (m: number) => 440 * 2 ** ((m - 69) / 12);
function tone(bus: AudioNode, t: number, f: number, vol: number, dur: number, type: OscillatorType = 'sine', f2?: number) {
  const c = ctx!;
  const o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t);
  if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
  const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(bus); o.start(t); o.stop(t + dur + 0.05);
}
// music-box tine: sine plus a bright, fast-decaying overtone
function tine(bus: AudioNode, t: number, f: number, vol: number) {
  tone(bus, t, f, vol, 1.4, 'sine');
  tone(bus, t, f * 4.02, vol * 0.25, 0.25, 'sine');
}
function noiseHit(t: number, vol: number, dur: number, freq: number) {
  const c = ctx!;
  const b = c.createBuffer(1, c.sampleRate * dur, c.sampleRate);
  const d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const n = c.createBufferSource(); n.buffer = b;
  const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq;
  const g = c.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  n.connect(f).connect(g).connect(sfxBus); n.start(t);
}

export type Sfx = 'probe' | 'open' | 'flag' | 'unflag' | 'crack' | 'win' | 'chord' | 'click' | 'best';
export function sfx(kind: Sfx) {
  const c = ensure(); if (!c || !prefs.sfx) return;
  const t = c.currentTime + 0.005;
  switch (kind) {
    case 'probe': tone(sfxBus, t, 1800, 0.05, 0.06, 'sine', 1400); noiseHit(t, 0.04, 0.03, 5000); break;
    case 'open': [88, 91, 93, 96, 98].forEach((m, i) => tine(sfxBus, t + i * 0.035, mtof(m), 0.035)); break;
    case 'chord': [86, 90, 93].forEach((m, i) => tine(sfxBus, t + i * 0.03, mtof(m), 0.04)); break;
    case 'flag': noiseHit(t, 0.08, 0.08, 1500); tone(sfxBus, t, 500, 0.06, 0.1, 'triangle', 700); break;
    case 'unflag': noiseHit(t, 0.05, 0.06, 1200); tone(sfxBus, t, 600, 0.04, 0.08, 'triangle', 420); break;
    case 'crack':
      for (let i = 0; i < 6; i++) noiseHit(t + i * 0.04 + Math.random() * 0.02, 0.25 - i * 0.03, 0.12, 2500 - i * 300);
      tone(sfxBus, t + 0.05, 90, 0.25, 0.9, 'sine', 40);
      noiseHit(t + 0.2, 0.15, 0.8, 300);
      break;
    case 'win': [76, 80, 83, 88, 92, 95, 100].forEach((m, i) => tine(sfxBus, t + i * 0.08, mtof(m), 0.08)); break;
    case 'best': [88, 95, 100].forEach((m, i) => tine(sfxBus, t + 0.7 + i * 0.1, mtof(m), 0.07)); break;
    case 'click': tine(sfxBus, t, mtof(91), 0.04); break;
  }
}

// ---- music: slow 3-against-4 celesta arpeggios, E major colours, 72 BPM ----
let timer = 0, step = 0, next = 0;
const E8 = 60 / 72 / 2;
// Emaj7 – C#m7 – Amaj7 – B6
const CHORDS = [[52, 56, 59, 63], [49, 52, 56, 59], [45, 49, 52, 56], [47, 51, 54, 56]];
const ARP = [0, 1, 2, 3, 2, 1, 3, 2];
const MEL = [[-1, -1, 80, -1, 78, -1, -1, -1], [76, -1, -1, -1, 75, -1, 73, -1], [-1, -1, 76, -1, 80, -1, 81, -1], [80, -1, -1, -1, 78, -1, -1, -1]];
function scheduleStep(t: number, s: number) {
  const bar = Math.floor(s / 8) % 4, pos = s % 8, cycle = Math.floor(s / 32);
  const ch = CHORDS[bar];
  tine(musicBus, t, mtof(ch[ARP[pos]] + 12), 0.035);
  if (pos === 0) {
    const c = ctx!;
    tone(musicBus, t, mtof(ch[0] - 12), 0.07, E8 * 7, 'sine');
    for (const m of ch) {
      const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = mtof(m);
      const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.012, t + 1); g.gain.linearRampToValueAtTime(0.0001, t + E8 * 8);
      o.connect(g).connect(musicBus); o.start(t); o.stop(t + E8 * 8 + 0.05);
    }
  }
  const n = MEL[bar][pos];
  if (cycle % 2 === 1 && n > 0) tine(musicBus, t, mtof(n + 12), 0.05);
}
function startMusic() {
  const c = ctx!;
  next = c.currentTime + 0.1;
  timer = window.setInterval(() => {
    if (c.state !== 'running') return;
    while (next < c.currentTime + 0.25) { scheduleStep(next, step++); next += E8; }
  }, 40);
}
document.addEventListener('visibilitychange', () => {
  if (!ctx) return;
  if (document.hidden) ctx.suspend(); else { ctx.resume(); next = ctx.currentTime + 0.1; }
});
