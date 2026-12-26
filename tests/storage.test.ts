import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });

describe('blocked storage', () => {
  it('sound settings still load and change when the browser refuses storage', async () => {
    const refuse = () => { throw new Error('storage blocked'); };
    vi.stubGlobal('localStorage', { getItem: refuse, setItem: refuse });
    vi.stubGlobal('document', { addEventListener() {} });
    vi.stubGlobal('window', {});
    const audio = await import('../src/audio');
    expect(audio.getPrefs()).toEqual({ music: true, sfx: true });
    audio.setMusic(false); audio.setSfx(false);
    expect(audio.getPrefs()).toEqual({ music: false, sfx: false });
  });
});
