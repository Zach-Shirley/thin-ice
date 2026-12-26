# Thin Ice

**Status: Finished (v1.0, December 2026).** Playable on desktop and phones, installable, plays offline.

A frozen lake hides cracks under the snow. Probe a square and it tells you how many cracks touch it. Flag the cracks, open every safe square, and the lake is cleared. A little fox watches from the top bar: calm while you think, nervous while your finger is down, delighted when you win. Every lake is checked before you play so that it can be solved by logic alone, with no coin-flip guesses.

**Play:** https://thin-ice-lake.vercel.app · also in the [Foundry Arcade](https://foundry-arcade.vercel.app)

![Thin Ice: a pond half solved, with flags on three cracks](docs/screenshot.png)

## How to play

- **Probe** a square: click, or tap. The first probe is always safe and opens a patch of the lake.
- **Flag** a crack: right-click, or long-press on a phone. The ⛏/🚩 button swaps what a tap does.
- A number shows how many of the 8 squares around it hide a crack. Empty squares have none, and open their neighbours for you.
- Probing an open number whose cracks are all flagged opens the rest of its neighbours.
- Keyboard: arrows or WASD move the cursor, Space or Enter probes, F flags, Esc goes to the menu.
- After a lake ends, ↻ (or Enter) starts a new one, even after you close the end card to look at the lake.
- **Quick play**: Pond (9 × 9), Lake (12 × 14) and Glacier (14 × 20), new every time.
- **Shaped lakes**: Fox Den, Snowflake, Ring Lake, Igloo, Twin Ponds and Northern Star.
- Your best time for each lake is saved.

## Run it locally

```
npm install
npm run dev        # http://127.0.0.1:5441
npm test
npm run build      # base "/"
BASE_PATH=/play/thin-ice/ npm run build   # or: npx vite build --base=/play/thin-ice/
```

On Git Bash for Windows, set `MSYS_NO_PATHCONV=1` before passing `BASE_PATH`. When previewing a base-path build, pass the same `BASE_PATH` to `vite preview`.

## How it works

Vite and TypeScript with no runtime dependencies. The lake is a grid of real buttons, so it works with a mouse, touch and the keyboard. `src/engine.ts` holds the rules apart from the page. The cracks are laid only after the first probe, keeping that square and its neighbours clear. A small solver then plays the lake the way a careful player would: single-number rules, the subset rule between two numbers, and the total crack count. If it gets stuck, the cracks are laid again (up to 300 tries). `src/lakes.ts` holds the sizes and the shaped masks. The snowfall and aurora are drawn on a canvas behind the board. All music and sound effects are synthesised in code with Web Audio (`src/audio.ts`): a slow celesta tune, soft taps, a rising chime for big openings and a crack sound. `build/pwa-plugin.ts` writes a service worker that precaches the build relative to its own scope.

## Verification

- `npm test` (17 tests): the first probe is always safe, counting and flood-opening, losing on a crack, flags blocking probes, chording (and a wrong flag making a chord fail), shore squares staying out of play, and the solver passing a logical lake and refusing a 50/50. Every size and shape builds 120 lakes in a row with no guess needed, and sound settings still work when the browser blocks storage.
- Headless Chromium (Playwright): how-to, menu, a Pond solved through real clicks and right-clicks with the best time saved, a loss on Snowflake showing the cracks and the wrong flag, "Look at the lake", keyboard play, Glacier fitting a 1280×720 screen, flag mode on a 390×844 touch screen, and Northern Star in 844×390 landscape. No console errors.
- A separate AI agent play-tested the live site in a browser, including a logic-only solver on every shaped lake (24 runs, no guesses needed). Its fixes: Glacier now fits a landscape phone, a ↻ button after the game ends, the hint follows flag mode, and a shorter phone menu.
- Not tested: real phones (long-press timing) and how the music sounds on phone speakers.

## Known limitations

- Best times are stored per device (localStorage). There's no online leaderboard.
- On a phone the biggest lakes use small squares (about 20 px). Lake and Glacier turn sideways on landscape screens to fit.
- In rare cases, if no logic-only lake turns up in 300 tries, you get a normal random one.

## Story

Part of Foundry's Arcade Classics set: quick, original takes on well-known genres for the Foundry Arcade, a hub of browser games aimed at roughly 11 to 13 year olds. Number-grid logic puzzles about hidden hazards are a familiar idea. Thin Ice's own pieces are the frozen lake, the fox, the shaped lakes and the promise that no lake needs a guess.

## AI assistance and Zach's role

Claude Code (Anthropic) wrote the code, lakes, synthesised audio and tests. Zach Shirley chose to build a quick set of original genre games for his arcade, set the rules for originality and publication, and owns the project.

## Attribution

- No third-party assets. Fonts come from the visitor's own system.

## License

All rights reserved; source is public to read.
