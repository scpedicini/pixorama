# Pixel-art dioramas

Pixel-art scenes that play on an endless loop, each rendered in software at its own
native resolution and shown pixel-perfect at whole-number scale.

| Scene | URL | Size · loop |
| --- | --- | --- |
| **The catalogue**: pick a scene (hover a case to wake it; on touch screens, scroll it to mid-screen) | `/` | — |
| **Mossflower**: a rainy medieval hamlet under a great oak | `?scene=mossflower` | 640×360 (3× at 1080p) · 32 s |
| **Cactus Fiesta**: dancing cacti on a floating desert mesa | `?scene=cactus-dance` | 640×360 (3× at 1080p) · 32 s |
| **Dragon Oven 2**: a slumbering furnace and far too many marshmallows | `?scene=dragon-oven-2` | 640×360 (3× at 1080p) · 32 s |
| **Cloud Bite**: a thirsty giraffe on the savannah | `?scene=giraffe-biting` | 640×360 (3× at 1080p) · 32 s |
| **Standing Room Only**: an overfull disc of land spilling its people into space | `?scene=standing-room` | 640×360 (3× at 1080p) · 24 s |
| **The Dragon Oven**: the first attempt, superseded by Dragon Oven 2 (not listed in the catalogue) | `?scene=dragon-oven` | 640×360 (3× at 1080p) · 32 s |
| **Starter**: a minimal template to copy (not listed in the catalogue; see `UNLISTED` in `registry.ts`) | `?scene=starter` | 480×270 (4× at 1080p) · 12 s |

```
pnpm install
pnpm dev        # http://localhost:6132
pnpm test           # Vitest: engine, per-scene contract tests, scene-specific tests
pnpm build
```

**In a scene:** on-screen controls (back to the catalogue, pause, step, full screen where the browser allows it) show on arrival, fade when idle, and return on a tap or mouse move. Keys: `Space` pause · `←/→` step 1/30 s · `F` fullscreen · `Esc` back to the catalogue
**URL:** `?scene=<id>` picks a scene · `?t=12.5` freezes at 12.5 s

## Adding a new scene

The full guide is **[docs/adding-a-scene.md](docs/adding-a-scene.md)**. In short:

1. `cp -r src/scenes/starter src/scenes/<id>` and edit its `index.ts` (id, title, resolution, loop length).
2. Add `'<id>': () => import('./<id>')` to `src/scenes/registry.ts`.
3. `pnpm test` (the contract tests cover the new scene automatically), then open it from the picker.

`pnpm shots` screenshots and measures the catalogue in Chromium, Firefox and WebKit at 18 sizes (see `scripts/layout-shots.ts`).

## Project layout

```
src/engine/   generic: framebuffer, colour/ramps, dithering, shape masks + pen/sprites, rng, maths, createLoop()
src/fx/       shared effects: mist bands, light, smoke, drips, rain + ripples
src/main.ts   router: `/` → src/picker (the catalogue) · `?scene=<id>` → src/player.ts (full-screen)
src/scenes/   types.ts (scene contract) · registry.ts (lazy-loaded scenes, default id)
  mossflower/  the first diorama (timing.ts, palette, layout, layers, characters, tests, golden.json)
  cactus-dance/  the desert fiesta (timing.ts with a 120 bpm beat grid, halftone.ts, characters/, tests)
  standing-room/ the overcrowded disc (figure.ts: a dedicated person rasteriser; rim.ts: the conveyor that feeds the edge)
  starter/       template scene
tests/        engine tests, contract tests run against every registered scene
scripts/      snap tool (SCENE=<id> SNAP="…" pnpm snap → snaps/<id>/), layout and player checks, icon/OG generators
public/       copied to the site root as-is: the favicon set, robots.txt and og-image.png
```

## Deployment

Live at **https://pixel-dioramas.specr.net**. Pushing to the `prod` branch runs
[.github/workflows/deploy.yml](.github/workflows/deploy.yml): type-check, tests and build on the
runner, then an atomic release swap on the VPS (`$DEPLOY_BASE/releases/<sha>-<run>` with `current`
symlinked to it) and a smoke test against the live site. Caddy serves `$DEPLOY_BASE/current`;
its site block sets the cache tiers (hashed `/assets/*` immutable, other files a day, HTML
`no-store`). Repo secrets: `SSH_HOST`, `SSH_USERNAME`, `SSH_KEY`, `SSH_KNOWN_HOSTS`,
and `DEPLOY_BASE` (the site's Caddy `root` without `/current`).

The favicons and the link-preview image are generated, not drawn by hand: `pnpm icons` (needs
ImageMagick) redraws the favicon set from the pixel grid in `scripts/make-icons.ts`, and with a preview
server running, `pnpm og-image` re-screenshots the catalogue into `public/og-image.png`.

---

# Mossflower

A 32-second loop: a rainy medieval woodland hamlet under a great oak, peopled
by cloaked animals going about a quiet afternoon.

## What's in it

- **The badger** stirs chard soup over a fire, then lifts the ladle, blows on it, and tastes (every 16 s).
- **The mouse** harvests rainbow chard: bend, tug, snap, turn to the basket, tug his hood snug, squint at the sky (every 8 s).
- **The hare traveller** walks in from the mist with a lantern on a crook, crosses the bridge (reflected in the stream and pond), and is waved in by **the hedgehog**, who is sweeping the inn's doorstep. The door swings open and they step into the warm room.
- **The squirrel** nibbles an acorn on the branch and shakes the rain off her tail.
- **The frog** fishes. The float nibbles, he strikes, and he recasts with nothing to show for it.
- **The owl** dozes in her hollow and opens her eyes to follow the traveller.
- **A duck and four ducklings** paddle a lap of the pond with wakes and reflections.
- **Rain charms** (strings of painted discs) turn and sway beneath the branch.
- Three layers of rain with gusting sheets, splashes, ripples and drips. Drifting mist bands, smoke and steam. Flickering lamps, a fire and lit village windows. Chard leaves spring back when raindrops hit them, and beads run down the foreground grass.

## Design seed

**`Jacob Hashimoto, American impressionism, swiss chard`**

- **Jacob Hashimoto**, known for layered clouds of small kites on threads:
  - the depth is built from stacked planes with mist drifting between them;
  - the oak's canopy is painted as hundreds of overlapping discs;
  - strings of spinning paper discs hang from the branch as rain charms.
- **American impressionism**, Childe Hassam's rain-soaked avenues:
  - a low-contrast, pearl-grey palette;
  - ordered dithering standing in for broken colour;
  - wet reflections, with lamplight breaking into vertical streaks in the pond.
- **Swiss chard** sets the accent colours (crimson, saffron, magenta, ivory) used by the garden, the soup, the kites, the traveller's cloak and the wildflowers.

The style, anatomy and mood follow the reference board in `assets/`.

## How it works

- **Software rasterizer** (`src/engine`). Every pixel is drawn into a 640×360
  framebuffer by small TypeScript primitives:
  - shape masks (ellipses, polygons, tapered strokes), shaded from their own
    silhouette with 3-tone ramps;
  - auto-inked outlines and rim lights;
  - Bayer-dithered blends.
- **PixiJS** handles presentation. It uploads the frame as a texture and scales
  it by the largest whole number that fits, with nearest-neighbour sampling.
  At 1920×1080 that is exactly 3×, so every art pixel is a crisp 3×3 block.
- **Seamless by construction.**
  - `Scene.render(t)` is a pure function of loop time. No state carries between frames.
  - Everything periodic completes a whole number of cycles per 32 s loop (`cyc`, `osc`, `step` from the scene's `timing.ts`, built with `createLoop`).
  - One-off events (blinks, raindrop hits on leaves) are hashed to fixed moments in the loop.
  - The traveller is safely indoors when the loop wraps.
  - The contract tests check that frame(t) equals frame(t + LOOP).
  - `src/scenes/mossflower/mossflower.test.ts` checks that the change across the wrap is no bigger than an ordinary frame-to-frame step, and compares golden frame hashes. After an intentional art change, refresh them with `pnpm test:update-golden`.
- **Snapshots without a browser:** `SNAP="12.5;3:200,240,120,80:6" pnpm snap` writes PNGs (full frames, or zoomed crops) to `snaps/mossflower/`.

---

# Cactus Fiesta

A 32-second loop: a slab of desert floats on a pale plain under a halftone sun, and on it a troupe of cacti throws a calypso fiesta. The band plays at 120 bpm (64 beats, 16 bars per loop), and everybody moves on that grid.

## What's in it

- **The sombrero trio** dance a chorus line in eight-beat phrases: kick-steps, a side shuffle with waving arms, a calypso "wine" (rolling hips), and a leaping spin that cascades down the line. Ribs slide round their trunks as they turn, their hats lag behind each hop, and their stamps kick up dust.
- **Doña Tuna**, a prickly pear in a three-tier ruffled skirt, sways, then twirls twice (her skirt flares and its dots turn with her), then shakes her tambourine overhead. Ribbons stream along the tambourine's recent path.
- **The band**: a fiddler in a waistcoat sawing one bow stroke a beat, a golden-barrel pan man playing a calypso strum on a steel pan (mallets strike the dents, with sparks), and a mammillaria shaking maracas in eighths. Notes rise from each instrument and dissolve through the halftone.
- **Limbo!** Two small cacti hold a bamboo pole, and a lanky cholla tips back and shimmies under it, over and back twice a loop, with the bar lower each pass. The holders cheer, and he finishes each pass with a burst of notes.
- **Don Barbas**, a shaggy old-man cactus, fills his cup from a cask of colonche, toasts the band, drinks it to the lees, hiccups bubbles, flings the dregs onto the sand (they soak away) and conducts with his empty cup (every 16 s).
- A waltzing couple, six baby cacti bobbing and hopping to the beat, a tall saguaro snoozing with the bunting tied to its arm, the troupe's painted vardo with a smoking chimney and a string of chillies, and pennants rippling in the breeze.
- Around the slab: a collared lizard doing push-ups on the cliff, pebbles crumbling off the edge, a camel caravan crossing the far plain behind the mesa, a hawk circling, small clouds condensing and dissolving, the sun's halo rippling outward once a bar, and a tumbleweed bowling across the foreground.

## Design seed

**`Edwin Lord Weeks, Art Brut, lees`**

- **Edwin Lord Weeks**, the painter of sunlit Orientalist caravans and processions: the hard, high sun and golden light, the camel caravan on the horizon, and a travelling troupe with a painted wagon.
- **Art Brut**, Dubuffet's raw outsider art: naive dot-eyed faces, the vardo's panel painted as an Hourloupe jigsaw of black-edged red, blue and white cells, petroglyphs scratched into the cliff, and crude painted bunting.
- **Lees**, the dregs at the bottom of a wine cask: the mesa's strata are wine-dark sediment, the elder drinks his prickly-pear wine to the lees and flings the dregs, and lees-magenta is the accent colour throughout.

The style, anatomy and mood follow the reference board in `assets/cactus-dance/`: sombrero saguaros on a floating diorama slab, floating notes, and halftone dots for the sky's fade, the sun's halo and every shadow (`halftone.ts`, a clustered-dot screen used in place of Bayer dithering).

## Tests

`src/scenes/cactus-dance/cactus-dance.test.ts` checks that the change across the loop wrap is no bigger than an ordinary frame step. It also checks that dance poses blend without pops across phrase boundaries and the wrap, that the limbo dancer never teleports and ends the loop where he began, and that the tumbleweed is off stage before the wrap.

---

# Standing Room Only

A 24-second loop: a flat disc of green land hangs in space with a few small buildings on it and well over a thousand people too many. There is no room left, so the press of the crowd squeezes them off the edge, some twenty a second, into the dark.

## What's in it

- **The crowd**: 1,069 people on the turf and another 288 queued at the rim, every one an individual (skin, hair, hat, clothes, build), each with three poses. Eight times a loop a **pressure wave** rolls outward from the middle: people are shoved a pixel or two toward the rim and throw their arms up as the crest passes.
- **The rim**: 144 slots ring the disc, each a slow conveyor. Someone is squeezed up out of the press, shuffles onto the edge, and when the next crest arrives they teeter with their arms windmilling under a comic "!" and go over. About 530 people fall per loop.
- **The fall**: every body is redrawn and relit each frame as it tumbles. Most flail; some try to swim back; some fold their arms, shut their eyes and accept it; some make a swan dive of it. Hair streams upward, speed lines trail above, and the dark swallows them. Those who go off the far side drop behind the island and come out small beneath it; a few on the near side are popped up and out **past the lens**, three times the size of anyone on the land.
- **Hanging on**: a chain of three dangles from the near-left rim by one another's ankles, swinging; once a loop the top one loses a hand. A lone clinger hangs from the right.
- **The town**: a church with a clock running at twelve hours a loop and somebody clinging to the spire, a windmill turning, cottages with smoking chimneys, a townhouse, a hut, two apple trees, and people on every ridge and in every branch. A hand-painted sign at the front says **FULL**. A balloon seller has found the only way out that goes up, with a passenger on his ankle.
- **The literary pirate**: a galleon whose hull is a closed book and whose sails are its pages cruises under the island once a loop, the captain reading at the bow, loose pages fluttering from her wake. Books, pages, hats and suitcases go over the edge with their owners, and anyone in a tricorn falls still holding their book.
- **The void**: whirlpools of stars spiralling inward, the great flattened whirlpool under the island that everything is falling toward, twinkling stars, three shooting stars, a sun with wheeling rays, and a cratered moon with a small ochre moon of its own.

## Design seed

**`Ben Nicholson, Naive art, literary pirate`**

- **Ben Nicholson**, carver of white reliefs: the land is his cut-out circle laid flat, the sun is a flat ochre disc with a carved inner ring, and his chalk whites, slate and single red are the quiet end of the palette.
- **Naive art** (Alfred Wallis, whom Nicholson found painting ships on scraps of card; Lowry's teeming streets): frontal, slightly wonky houses with every roof tile drawn, flower boxes and rosy cheeks, a side-on ship, and a crowd where the thousandth figure gets the same care as the first.
- **Literary pirate**: the book-galleon and her cargo of pages, the library going over the edge, and the tricorn-hatted readers.

The brief set the manner: a comic illustration with bold ink outlines, dynamic lighting, expressive characters and a slightly exaggerated perspective, against swirling stars and inky blackness. So the camera is a wide-angle lens (the near rim is drawn at 2.6× the scale of the far rim), every figure is ink-outlined and cel-shaded with a warm key from the sun and a cool rim from the moon, the lee side of the crowd and the buildings' cast shadows sit a tone darker, and anything out in the dark gets a blue-violet line where black ink would vanish.

## How it works

- **One camera** (`layout.ts`): the disc is a plane in a small 3D world, projected with a level, wide-angle lens. The crowd, the buildings' polygons, the rim wall and every faller's flight all go through the same `project()`, so they agree about depth and scale. Verticals stay vertical, which keeps sprites upright.
- **A dedicated figure painter** (`figure.ts`): engine Masks are too slow for this many people, so a small rasteriser draws a jointed person of any height at any rotation: tapered limbs shaded from their own axis, a head with nine hairstyles and five hats, and a face whose detail scales with size (a dot-eyed 3 px head at the back, whites, pupils, brows and a tongue at 70 px). The standing crowd is baked into compact sprites at start-up; fallers, teeterers and hangers are drawn live.
- **Seamless by construction**: every rim slot falls a whole number of times per loop (2, 4 or 8), timed to the wave crest at its bearing; a faller's drift, drag-limited drop and tumble are closed-form functions of the seconds since they tipped; and each is faded or off-frame before their slot comes round again. The whirlpools' sparks sit one place apart along identical lanes, so at the wrap each has simply become the one ahead. The galleon is out of frame at the wrap.
- **Draw order**: void → ship → whoever fell off the far side → island → crowd, rim and town together, far to near (each building is two sprites, far walls and near face, so people can stand beside a wall) → the hangers-on → whoever fell off the near side.

## Tests

`src/scenes/standing-room/standing-room.test.ts` checks that the change across the loop wrap is no bigger than an ordinary frame step, that there are over a thousand people and several hundred falls, that every slot tips on a whole number of waves just as a crest reaches it, that no faller teleports or is still in sight when their slot comes round again, and that the galleon is out of frame at the wrap.
