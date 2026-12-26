import { describe, expect, it } from 'vitest';
import { Lake, solvable, type Layout } from '../src/engine';
import { SHAPES, SIZES } from '../src/lakes';

const tiny: Layout = { name: 't', brief: '', w: 5, h: 5, cracks: 3 };

function setCracks(l: Lake, idx: number[]) {
  l.crack.fill(false); for (const i of idx) l.crack[i] = true;
  (l as unknown as { recount(): void }).recount();
  l.state = 'playing';
}

describe('lake rules', () => {
  it('the first probe is always safe and opens its neighbours', () => {
    for (let s = 1; s <= 30; s++) {
      const l = new Lake(SIZES[0], s);
      l.probe(40);
      expect(l.state).not.toBe('lost');
      expect(l.nbrs(40).every(j => !l.crack[j])).toBe(true);
      expect(l.crack.filter(Boolean).length).toBe(10);
    }
  });
  it('counts touching cracks and floods across zeros', () => {
    const l = new Lake(tiny, 1);
    setCracks(l, [24]);
    expect(l.count[18]).toBe(1);
    expect(l.count[0]).toBe(0);
    l.probe(0);
    expect(l.open.filter(Boolean).length).toBe(24);
    expect(l.state).toBe('won');
  });
  it('probing a crack loses, flags block probes, chording opens around a satisfied number', () => {
    const l = new Lake(tiny, 1);
    setCracks(l, [0, 4]);
    l.toggleFlag(0);
    l.probe(0);
    expect(l.state).toBe('playing');
    l.probe(1);                     // count 1 (touches 0)
    expect(l.open[1]).toBe(true);
    l.probe(1);                     // chord: one flag around → opens 5, 6, 2
    expect(l.open[5] && l.open[6] && l.open[2]).toBe(true);
    const m = new Lake(tiny, 1);
    setCracks(m, [0, 4]);
    m.probe(4);
    expect(m.state).toBe('lost');
    expect(m.hit).toBe(4);
  });
  it('a wrong flag makes a chord fail', () => {
    const l = new Lake(tiny, 1);
    setCracks(l, [0]);
    l.probe(6); // count 1
    l.toggleFlag(5);
    l.probe(6);
    expect(l.state).toBe('lost');
  });
  it('the no-guess check passes a logical lake and spots a coin-flip', () => {
    const corridor = new Lake({ name: 'c', brief: '', w: 5, h: 1, cracks: 1 }, 1);
    setCracks(corridor, [4]);
    expect(solvable(corridor, 0)).toBe(true);
    // 3×2: after opening the left column, the two right squares look identical
    const flip = new Lake({ name: 'f', brief: '', w: 3, h: 2, cracks: 1 }, 1);
    setCracks(flip, [2]);
    expect(solvable(flip, 3)).toBe(false);
  });
  it('masks keep the shore out of play', () => {
    const l = new Lake(SHAPES[2], 5);
    expect(l.cells).toBeLessThan(144);
    expect(l.playable[0]).toBe(false);
    l.probe(0);
    expect(l.state).toBe('ready');
  });
});

describe('every layout builds fair lakes', () => {
  it('no lake needs a guess, over 120 lakes of every size and shape', () => {
    for (const L of [...SIZES, ...SHAPES]) {
      let guess = 0;
      for (let s = 1; s <= 120; s++) {
        const l = new Lake(L, 5000 + s);
        const spots = l.playable.map((p, i) => (p ? i : -1)).filter(i => i >= 0);
        l.probe(spots[(s * 7) % spots.length]);
        if (!l.noGuess) guess++;
      }
      expect(guess, L.name).toBe(0);
    }
  }, 60000);
  for (const L of [...SIZES, ...SHAPES]) {
    it(`${L.name}: no-guess lakes from several first probes`, () => {
      let ok = 0, n = 0;
      for (let s = 1; s <= 6; s++) {
        const l = new Lake(L, 1000 + s);
        const spots = l.playable.map((p, i) => (p ? i : -1)).filter(i => i >= 0);
        const first = spots[Math.floor(spots.length * (s / 7))];
        l.probe(first);
        n++;
        expect(l.state).not.toBe('lost');
        if (l.noGuess) ok++;
        expect(l.crack.filter(Boolean).length).toBe(L.cracks);
      }
      expect(ok, `${L.name}: ${ok}/${n} no-guess`).toBeGreaterThanOrEqual(5);
    });
  }
});
