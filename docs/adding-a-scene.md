# Adding a scene

Every scene is a folder under `src/scenes/` plus one line in
`src/scenes/registry.ts`. It appears in the catalogue at `/` (in registry
order), plays full-screen at `?scene=<id>`, is rendered by
`SCENE=<id> pnpm snap`, and checked by the generic contract tests in
`tests/scenes.test.ts`, all without further wiring. (To keep a scene playable
but out of the catalogue, as the starter is, add its id to `UNLISTED` there.)

## 1. Start from the template

```sh
cp -r src/scenes/starter src/scenes/<id>
```

Then edit `src/scenes/<id>/index.ts`:

- **`id`** must match the folder name and registry key. Use lowercase letters, digits and dashes.
- **`width` / `height`** set the native art resolution. Pick a size that scales by a whole number to your target. For 1080p:
  - 640×360 is 3× (detailed, small characters about 30–50 px);
  - 480×270 is 4× (chunkier);
  - 384×216 is 5× (very chunky).
- **`loopSeconds`** is the loop length. Set it in the scene's `timing.ts` (`createLoop(seconds)`) and read it back from there.
- **`title`** reads as `"Name — subtitle"`, and the catalogue splits it at the dash.
- **`description`** (optional) is one or two sentences on what the scene is about, shown on the tag under the subtitle. Keep it short enough to fit the card.
- **`notes`** (optional) credit the seed and references. Neither is shown on the tag; any other text is.
- **`posterTime`** (optional) is the loop time shown as the catalogue thumbnail. Pick a flattering moment; the default is mid-loop.

Register it:

```ts
// src/scenes/registry.ts
export const SCENES = {
  ...
  '<id>': () => import('./<id>'),
};
```

Check `pnpm test`, then `pnpm dev`. Your scene is in the catalogue at `http://localhost:6132/`, or go straight to `?scene=<id>`.

## 2. Design (optional but recommended)

1. **References.** Put the reference board in `assets/<id>/` and study it for style, anatomy, mood, palette and composition.
2. **Palette.** Put it in `palette.ts`: a few base colours plus `ramp()` 3-tone ramps for anything shaded. Keep it small and deliberate.
3. **Layout.** Put it in `layout.ts`: a sketch comment, the horizon, key positions, and anything several layers must agree on.

## 3. Build it in layers

Paint far to near. A typical `render(t, out)`:

| Layer | How |
| --- | --- |
| Sky and far scenery | Paint once into a `PixelBuffer` in the constructor; `out.copyFrom()` it each frame |
| Static mid/near scenery | Paint once, `buf.freeze()`, then `out.blitFrozen()` (bulk span copy) |
| Atmosphere | `MistBand`, `drawSmoke`, `drip` from `src/fx` |
| Characters and props | A `Sprite` per character: draw parts with its `Pen`, `finish()` to ink the outline, then `drawTo()` |
| Light | `applyLight()` for each `Light`; also pass the lights to `Rain` so drops warm up near lamps |
| Rain and foreground | `Rain.draw` / `Rain.ripples`, then plants and blades right in front of the lens |

Water reflections (`src/scenes/mossflower/water.ts`) are still Mossflower-specific. Lift them into `src/fx` when a second scene needs them.

### The rules that keep the loop seamless

- `render` must depend **only on `t`**. Don't keep state between frames, and never use `Math.random()`. Use `rand(...)` / `Rng` from `engine/rng` with fixed seeds.
- Import time helpers from **your scene's `timing.ts`**, never a global:
  - `cyc(t, n)` gives a phase that repeats `n` times per loop, so `n` **must be an integer**;
  - `osc(t, n)` is a sine with `n` whole periods per loop;
  - `step(t, n, frames)` gives stepped sprite frames;
  - `since(t, at)` is the time since a once-per-loop event, wrapping across the seam;
  - `local(t, n)` is the time within an `n`-per-loop cycle.
- Moving noise must tile: `noise2`/`fbm2` take a `periodX`. Slide by exactly one period per loop (see `MistBand`).
- Things that travel (walkers, boats) must be off-screen, indoors, or back where they started when the loop wraps. Ducks circling a pond are fine; a walker crossing once is fine if they leave the frame.
- Construct heavy assets in the scene's constructor (called from `create()`), not at module import time.

## 4. Check it

- `pnpm test` runs the contract tests for every scene. They check that every pixel is overwritten each frame, the output is deterministic and history-independent, `frame(t) == frame(t + loop)`, and that the scene animates.
- `SCENE=<id> SNAP="0;3.5;7:100,80,120,70:6" pnpm snap` saves full frames and zoomed crops to `snaps/<id>/`.
- For a seam check like Mossflower's, use `seamStats()` from `tests/helpers/frames.ts`. Best on a variant without high-frequency noise such as rain.
- In the browser, a 1920×1080 window should show every art pixel as an exact N×N block.
- Optional: a pixel-exact golden test (see `src/scenes/mossflower/mossflower.test.ts`) guards a finished scene against accidental changes to shared engine/fx code.
