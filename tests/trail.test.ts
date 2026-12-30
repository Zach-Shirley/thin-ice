import { describe, expect, it } from 'vitest';
import { Lake, clue } from '../src/engine';
import { LIVES, TRAIL, starsFor } from '../src/trail';

/** Cross a lake doing only what the fox says. */
function follow(l: Lake, first: number) {
  l.probe(first);
  let steps = 0;
  while (l.state === 'playing' && steps++ < 400) {
    const c = clue(l);
    if (!c) return { steps, stuck: true };
    expect(c.cells.length).toBeGreaterThan(0);
    for (const i of c.cells) { expect(l.crack[i]).toBe(c.kind === 'crack'); if (c.kind === 'crack') l.toggleFlag(i); else l.probe(i); }
  }
  return { steps, stuck: false };
}
const firsts = (l: Lake) => { const p = l.playable.map((v, i) => (v ? i : -1)).filter(i => i >= 0); return [p[0], p[p.length >> 1], p[p.length - 1], p[(p.length * 0.3) | 0]]; };

describe('the trail', () => {
  it('has fifteen well-formed lakes', () => {
    expect(TRAIL.length).toBe(15);
    for (const L of TRAIL) if (L.mask) { expect(L.mask.length, L.name).toBe(L.h); for (const row of L.mask) expect(row.length, L.name).toBe(L.w); }
  });
  it('every lake can be crossed on the fox\'s hints alone, wherever you start, and none is over at once', { timeout: 120000 }, () => {
    for (const L of TRAIL) {
      let steps = 0, n = 0, rest = 0, slow = 0;
      for (let s = 1; s <= 5; s++) for (const f of firsts(new Lake(L, s))) {
        const l = new Lake(L, s * 131 + f), t0 = performance.now(); l.probe(f); slow = Math.max(slow, performance.now() - t0);
        expect(l.noGuess, `${L.name} ${s} ${f}`).toBe(true);
        rest += l.playable.filter((p, i) => p && !l.crack[i] && !l.open[i]).length;
        const l2 = new Lake(L, s * 131 + f), r = follow(l2, f);
        expect(r.stuck, L.name).toBe(false); expect(l2.state).toBe('won');
        steps += r.steps; n++;
      }
      console.log(L.name.padEnd(12), 'steps', (steps / n).toFixed(1), 'safe squares left after the first', (rest / n).toFixed(0), 'slowest start', slow.toFixed(0), 'ms');
    }
  });
  it('a fall costs a heart, shows the crack for good, and the last one ends the lake', () => {
    const l = new Lake(TRAIL[7], 4); l.lives = LIVES; l.probe(40);
    const cracks = l.crack.map((c, i) => (c ? i : -1)).filter(i => i >= 0);
    l.probe(cracks[0]); expect(l.state).toBe('playing'); expect(l.lives).toBe(2); expect(l.drain()).toContain('slip');
    l.toggleFlag(cracks[0]); expect(l.flag[cracks[0]]).toBe(true);
    l.probe(cracks[1]); l.probe(cracks[2]); expect(l.state).toBe('lost'); expect(l.lives).toBe(0);
  });
  it('quick play still ends on the first crack', () => {
    const l = new Lake(TRAIL[7], 4); l.probe(40); l.probe(l.crack.indexOf(true)); expect(l.state).toBe('lost');
  });
  it('the fox points out a flag in the wrong place first', () => {
    const l = new Lake(TRAIL[7], 9); l.probe(40); const i = l.open.findIndex((o, j) => !o && !l.crack[j]); l.toggleFlag(i);
    expect(clue(l)).toMatchObject({ kind: 'badflag', cells: [i] });
  });
  it('stars: clean is three, falls and help each cost one, finishing is always one', () => {
    expect([starsFor(0, 0), starsFor(0, 3), starsFor(1, 0), starsFor(1, 1), starsFor(2, 2)]).toEqual([3, 2, 2, 1, 1]);
  });
});
