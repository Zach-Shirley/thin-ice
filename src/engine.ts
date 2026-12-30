// Thin Ice rules: a frozen lake hides cracks. Numbers count the cracks touching a square.
// Boards are built after the first probe so it is always safe, and (when possible) so that the
// whole lake can be solved by logic alone, with no guessing.

export interface Layout { name: string; brief: string; w: number; h: number; cracks: number; mask?: string[]; seed?: number; rest?: number; }
export type State = 'ready' | 'playing' | 'won' | 'lost';
export type Event = 'probe' | 'open' | 'flag' | 'unflag' | 'crack' | 'win' | 'chord' | 'slip';

export function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}

export class Lake {
  w: number; h: number;
  playable: boolean[];
  crack: boolean[];
  open: boolean[];
  flag: boolean[];
  count: number[];
  state: State = 'ready';
  events: Event[] = [];
  noGuess = false;
  hit = -1;
  /** falls you can take before the lake is lost, and the holes they left */
  lives = 1;
  hole: Set<number> = new Set();
  private r: () => number;

  constructor(public L: Layout, seed = L.seed ?? Date.now()) {
    this.w = L.w; this.h = L.h;
    const n = L.w * L.h;
    this.playable = Array.from({ length: n }, (_, i) => !L.mask || L.mask[Math.floor(i / L.w)][i % L.w] !== '.');
    this.crack = new Array(n).fill(false);
    this.open = new Array(n).fill(false);
    this.flag = new Array(n).fill(false);
    this.count = new Array(n).fill(0);
    this.r = rng(seed);
  }

  get cells() { return this.playable.filter(Boolean).length; }
  get flags() { return this.flag.filter(Boolean).length; }
  get left() { return this.L.cracks - this.flags; }

  nbrs(i: number) {
    const x = i % this.w, y = Math.floor(i / this.w), out: number[] = [];
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= this.w || ny >= this.h) continue;
      const j = ny * this.w + nx;
      if (this.playable[j]) out.push(j);
    }
    return out;
  }

  /** Lay the cracks, keeping the first probe and its neighbours clear. Tries for a no-guess lake: the hardest shapes
   *  pass about 1 try in 100, so 3000 tries practically never run out. */
  place(first: number, tries = 3000) {
    const safe = new Set([first, ...this.nbrs(first)]);
    const spots = this.playable.map((p, i) => (p && !safe.has(i) ? i : -1)).filter(i => i >= 0);
    const k = Math.min(this.L.cracks, spots.length);
    for (let t = 0; t < tries; t++) {
      this.crack.fill(false);
      const pool = spots.slice();
      for (let m = 0; m < k; m++) { const j = Math.floor(this.r() * pool.length); this.crack[pool[j]] = true; pool.splice(j, 1); }
      this.recount();
      if (this.L.rest && t < tries * 0.9 && this.covered(first) < this.L.rest) continue; // over too soon
      if (solvable(this, first)) { this.noGuess = true; return; }
    }
    this.noGuess = false;
  }
  /** Safe squares the first probe would leave covered. */
  private covered(first: number) {
    const seen = new Set([first]), st = [first];
    while (st.length) { const j = st.pop()!; if (this.count[j] === 0) for (const k of this.nbrs(j)) if (!seen.has(k)) { seen.add(k); st.push(k); } }
    return this.cells - Math.min(this.L.cracks, this.cells) - seen.size;
  }
  private recount() {
    for (let i = 0; i < this.count.length; i++) this.count[i] = this.nbrs(i).filter(j => this.crack[j]).length;
  }

  probe(i: number) {
    if (this.state === 'won' || this.state === 'lost' || !this.playable[i] || this.flag[i]) return;
    if (this.open[i]) { this.chord(i); return; }
    if (this.state === 'ready') { this.place(i); this.state = 'playing'; }
    if (this.crack[i]) { this.lose(i); return; }
    const opened = this.flood(i);
    this.events.push(opened > 1 ? 'open' : 'probe');
    this.checkWin();
  }
  /** Open a square, and spread across connected zeros. Returns how many opened. */
  private flood(i: number) {
    let n = 0;
    const st = [i];
    while (st.length) {
      const j = st.pop()!;
      if (this.open[j] || this.flag[j] || this.crack[j]) continue;
      this.open[j] = true; n++;
      if (this.count[j] === 0) for (const k of this.nbrs(j)) if (!this.open[k]) st.push(k);
    }
    return n;
  }
  /** On an open number with the right number of flags around it, open all its other neighbours. */
  chord(i: number) {
    const ns = this.nbrs(i);
    if (ns.filter(j => this.flag[j]).length !== this.count[i] || !ns.some(j => !this.open[j] && !this.flag[j])) return;
    this.events.push('chord');
    for (const j of ns) {
      if (this.open[j] || this.flag[j]) continue;
      if (this.crack[j]) { this.lose(j); return; }
      this.flood(j);
    }
    this.checkWin();
  }
  toggleFlag(i: number) {
    if (this.state === 'won' || this.state === 'lost' || !this.playable[i] || this.open[i] || this.hole.has(i)) return;
    this.flag[i] = !this.flag[i];
    this.events.push(this.flag[i] ? 'flag' : 'unflag');
  }
  private lose(i: number) {
    // with a life to spare you scramble out, and at least you know where that crack is
    if (this.lives > 1) { this.lives--; this.hole.add(i); this.flag[i] = true; this.events.push('slip'); return; }
    this.lives = 0;
    this.state = 'lost'; this.hit = i; this.events.push('crack');
  }
  private checkWin() {
    for (let i = 0; i < this.open.length; i++) if (this.playable[i] && !this.crack[i] && !this.open[i]) return;
    this.state = 'won';
    for (let i = 0; i < this.flag.length; i++) if (this.crack[i]) this.flag[i] = true;
    this.events.push('win');
  }
  drain() { const e = this.events; this.events = []; return e; }
}

export interface Clue { kind: 'safe' | 'crack' | 'badflag'; from: number[]; cells: number[]; say: string; }
/** The next thing that can be worked out from what the player can see, and the numbers that give it away. */
export function clue(L: Lake): Clue | null {
  const bad = L.flag.findIndex((f, i) => f && !L.crack[i]);
  if (bad >= 0) return { kind: 'badflag', from: [], cells: [bad], say: 'This flag is in the wrong place. Take it off.' };
  const cons: { i: number; cells: number[]; need: number; total: number }[] = [];
  for (let i = 0; i < L.open.length; i++) {
    if (!L.open[i] || !L.count[i]) continue;
    const cells = L.nbrs(i).filter(j => !L.open[j] && !L.flag[j]);
    if (cells.length) cons.push({ i, cells, need: L.count[i] - L.nbrs(i).filter(j => L.flag[j]).length, total: L.count[i] });
  }
  const squares = (n: number) => (n === 1 ? 'square' : `${n} squares`);
  for (const c of cons) if (c.need === 0) return { kind: 'safe', from: [c.i], cells: c.cells, say: `This ${c.total} already has ${c.total === 1 ? 'its crack' : 'all its cracks'} flagged. The other ${squares(c.cells.length)} by it ${c.cells.length === 1 ? 'is' : 'are'} safe: open ${c.cells.length === 1 ? 'it' : 'them'}.` };
  for (const c of cons) if (c.need === c.cells.length) return { kind: 'crack', from: [c.i], cells: c.cells, say: c.need === c.total
    ? `This ${c.total} touches only ${c.total} covered ${c.total === 1 ? 'square' : 'squares'}. ${c.total === 1 ? 'That must be the crack: flag it.' : `${c.total === 2 ? 'Both must' : 'They must all'} be cracks: flag them.`}`
    : `This ${c.total} still needs ${c.need} more ${c.need === 1 ? 'crack' : 'cracks'}, and only ${c.need} covered ${c.need === 1 ? 'square is' : 'squares are'} left by it. Flag ${c.need === 1 ? 'it' : 'them'}.` };
  for (const a of cons) for (const b of cons) {
    if (a === b || a.cells.length >= b.cells.length || !a.cells.every(c => b.cells.includes(c))) continue;
    const cells = b.cells.filter(c => !a.cells.includes(c)), need = b.need - a.need;
    if (need === 0) return { kind: 'safe', from: [a.i, b.i], cells, say: 'Compare these two numbers. The cracks one needs are enough for both, so the marked ' + (cells.length === 1 ? 'square is safe.' : 'squares are safe.') };
    if (need === cells.length) return { kind: 'crack', from: [a.i, b.i], cells, say: 'Compare these two numbers. One needs more than they share, so the marked ' + (cells.length === 1 ? 'square is a crack.' : 'squares are cracks.') };
  }
  const rest = L.open.map((o, i) => (L.playable[i] && !o && !L.flag[i] ? i : -1)).filter(i => i >= 0);
  if (rest.length && L.left === 0) return { kind: 'safe', from: [], cells: rest, say: 'Every crack is flagged. All the ice that is left is safe.' };
  if (rest.length && L.left === rest.length) return { kind: 'crack', from: [], cells: rest, say: 'There are as many cracks left as covered squares. Flag them all.' };
  return null;
}

/** Can a careful player clear the lake from `first` without guessing? (single-square and subset rules) */
export function solvable(L: Lake, first: number) {
  const n = L.w * L.h;
  const open = new Array(n).fill(false), mine = new Array(n).fill(false);
  const nb = Array.from({ length: n }, (_, i) => L.playable[i] ? L.nbrs(i) : []);
  const reveal = (i: number) => {
    const st = [i];
    while (st.length) {
      const j = st.pop()!;
      if (open[j]) continue;
      if (L.crack[j]) return false;
      open[j] = true;
      if (L.count[j] === 0) for (const k of nb[j]) if (!open[k]) st.push(k);
    }
    return true;
  };
  if (!reveal(first)) return false;
  let progress = true;
  while (progress) {
    progress = false;
    // gather constraints from open numbers that still touch unknown squares
    const cons: { cells: number[]; need: number }[] = [];
    for (let i = 0; i < n; i++) {
      if (!open[i] || !L.playable[i] || L.count[i] === 0) continue;
      const unk = nb[i].filter(j => !open[j] && !mine[j]);
      if (!unk.length) continue;
      const need = L.count[i] - nb[i].filter(j => mine[j]).length;
      cons.push({ cells: unk, need });
    }
    const markSafe = (cells: number[]) => { for (const c of cells) if (!open[c]) { reveal(c); progress = true; } };
    const markMine = (cells: number[]) => { for (const c of cells) if (!mine[c]) { mine[c] = true; progress = true; } };
    for (const c of cons) {
      if (c.need === 0) markSafe(c.cells);
      else if (c.need === c.cells.length) markMine(c.cells);
    }
    if (progress) continue;
    // subset rule
    for (let a = 0; a < cons.length && !progress; a++) for (let b = 0; b < cons.length && !progress; b++) {
      if (a === b) continue;
      const A = cons[a], B = cons[b];
      if (A.cells.length >= B.cells.length || !A.cells.every(c => B.cells.includes(c))) continue;
      const diff = B.cells.filter(c => !A.cells.includes(c));
      const need = B.need - A.need;
      if (need === 0) markSafe(diff);
      else if (need === diff.length) markMine(diff);
    }
    if (!progress) {
      // global count: if the remaining cracks equal the remaining unknowns, they're all cracks (or all safe)
      const unknown: number[] = [];
      let mines = 0;
      for (let i = 0; i < n; i++) if (L.playable[i]) { if (mine[i]) mines++; else if (!open[i]) unknown.push(i); }
      const rest = L.L.cracks - mines;
      if (unknown.length && rest === 0) markSafe(unknown);
      else if (unknown.length && rest === unknown.length) markMine(unknown);
    }
  }
  for (let i = 0; i < n; i++) if (L.playable[i] && !L.crack[i] && !open[i]) return false;
  return true;
}
