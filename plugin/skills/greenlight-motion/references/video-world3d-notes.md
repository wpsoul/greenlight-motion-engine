> **A 3D Scene in GreenLight Motion:** a scene script's `world.scene` is `rig.scene` below, and `world.render`, `world.look`
> and `world.exposure` are `rig.render`, `rig.look` and `rig.exposure`. The script writes `"renderer": "world"`, `"lights": []` and
> `"cyclorama": { "shape": "none" }` itself, so the Rig adds no lights and no backdrop: light comes from `scene.lights` and
> `scene.env` (the bundled HDRIs, default `studio_small_03_1k`), and a floor or a studio sweep is an object you model. A
> `world` is in metres (real sizes). The renderer ignores a field it does not know, but the script checks every field
> first and fails the build with the right name. Your own files (models, textures, splats) are not part of a `world` here,
> and titles are the script's scenes. Ignore the `/api/...` routes and the Rig's settings below. To check the picture, use
> look_at_video's critique in a chat, or `npx greenlight-motion check` locally.

# GLEA — 3D Scene field notes

What real Scenes teach: the way an agent naturally builds something, what that looks like on screen, and the fields and
values that do it right. Read it before you build a Scene; the format itself is [video-world3d.md](video-world3d.md), the
simulations' is sim.md (GreenLight Dash only) and a character's is [video-characters.md](video-characters.md). Each note is **Wrong** (the natural way
and what it looks like), **Right** (fields and values) and **Why** (the mechanism, with its measured number). A note that
holds as a general rule moves into the page that owns its topic.

## Contents

- [Motion](#motion)
- [Materials and liquids](#materials-and-liquids)
- [Light and look](#light-and-look)
- [Text and screens in the world](#text-and-screens-in-the-world)
- [Simulations](#simulations)
- [Rendering and checking](#rendering-and-checking)
- [Adding a note](#adding-a-note)

## Motion

### A camera that travels through several beats
For a `scene.camera` driven on the Scene's clocks ([only it does that](video-world3d.md#what-only-scenecamera-does)); a Camera layer
chains its keys instead ([video-design.md](video-design.md#motion-grammar)).
- **Wrong:** the camera keyed pose to pose with in-out eases: it stops on every key.
- **Right:** one base key per driven field ([a drive on a field with no key replaces its value](video-world3d.md#clocks-and-drives)) and
  one drive term per move, each move its own linear clock and its own app ease, the
  next move starting 0.3–0.5 s before the last one lands:
  `"keys": { "at": [{ "t": 0, "v": [0, 0.012, 0.5] }] }, "drive": { "at": [{ "clock": "dive", "map": [[0, [0, 0, 0], "easeInOut"], [1, [-0.58, -0.17, -1.23]]] }, { "clock": "push", "map": [[0, [0, 0, 0], "easeInOut"], [1, [0, 0, -0.1]]] }] }`.
  Split a dive into a `z` term and a later, slower `x`/`y` term to fly straight through a gap first and curve after it; a turn
  round a set is an expression term written to be 0 at its start (`"[rr * sin(a) - r0s, h - h0, rr * cos(a) - r0c]"`, `r0s`,
  `h0`, `r0c` its start values as numbers).
- **Why:** terms add, so where two moves overlap their speeds add and the path never stops between them: six overlapping moves
  over 13.5 s gave no frame-to-frame stop or jump in the render's motion outside the ones keyed on purpose.

### A burst that wipes into the next set
- **Wrong:** pieces flung out of the object's plane and toward the lens while the camera dives through: in a 9:16 frame they
  leave within 3 frames and the next set appears small in an empty frame; a piece whose path crosses the camera's fails the
  frame guard (`FRAME_EMPTY`: "transparent while the world drew 23 objects in view").
- **Right:** pieces that fly on ahead along the camera's way (0.15–1.05 m toward the next set, 0.05–0.22 m outward, `appleOut`
  over 0.8–1.2 s, 8–15 mm coins from a 16 mm one), the camera accelerating after them (`aeSmooth`) so it overtakes them through
  the wipe; each piece checked ≥ 6 cm from the camera's position over the whole burst, then a slow linear drift and `visible` off.
- **Why:** the camera passes the pieces over 0.4 s instead of 0.1 s, so they cross the frame large and blurred through the cut,
  and no frame needs a redraw.

## Materials and liquids

### Glass pieces that fly through the lens's blur
- **Wrong:** small glass objects (a burst of glass coins, shards, drops) at `spp` 24, flying through the out-of-focus zone near the
  lens with motion blur on: the denoiser smears the moving pieces into milky blotches.
- **Right:** `spp` 64 for the shots where glass is out of focus and moving, motion blur left on (it is traced in the same pass), and
  no `dispersion` on them ([glass](video-world3d.md#glass-and-liquids)): `"render": { "mode": "final", "spp": 64 }`,
  `"seaGlass": { "transmission": 1, "roughness": 0.02, "iridescence": 0.85, … }`.
- **Why:** the noise falls as 1/√spp (the difference from a 256-sample frame: 8.05, 6.15, 3.85 at 32, 64, 128); motion blur spreads a
  pixel's samples over the shutter as well as the lens, so 24 left the moving pieces to the denoiser's smear. The same burst at 64
  samples without dispersion, blur on: its pieces keep their edges and lose the speckle.

## Light and look

### Window shadows from a sun's gobo in a moving shot
- **Wrong:** a sun with `"gobo": { "pattern": "window" }` and a camera that turns or pulls back toward the sun's side of the set:
  the gobo is real geometry standing out of frame toward the sun, and the camera comes to see it: a black band with the window's
  bright opening along the frame's edge (the left 8 % of a desk shot's last second).
- **Right:** keep the camera looking away from the sun's side for the whole move (check the move's last frame), or leave the gobo
  out of that shot (`lights: [{ "type": "sun", … }]` with no `gobo`); the same set from the other side keeps its gobo.
- **Why:** the gobo is placed for the light, not for the camera; without it the same last frame showed the wall and the plant only.

### A glowing picture outside the window, in front of an environment map, over a glossy top
- **Wrong:** the outside as a glowing picture plate with `"castShadow": false` while `env.hdri` (a city at night) lights the room, and
  a coated or glossy top in front of the window (`"coat": 0.45` over concrete): in Final the map's bright lights behind the plate
  shine in the top as a wet sheen with fine sparkle that slides with every camera move, though the window shows the plate.
- **Right:** `"castShadow": true` on the plate, so the room is lit by the plate's own glow, the lamps and the screens; keep `false`
  only where the room must take the map's light through the window, and then turn the map (`env.rotation`) so its brightest part is
  not behind the window, or keep the tops matte (`"coat": 0`, `roughness` 0.6 or more).
- **Why:** the light samples pass an object that throws no shadow, so they reach the map behind the plate, and on a glossy top they
  carry most of its reflection: by the macro pad on the coated desk 0.106 (linear) with the plate at `false`, 0.104 with no plate,
  0.027 with it `true`; Cycles reads the plate that throws its shadow at 0.030.

## Text and screens in the world

### White titles over pale rooms
- **Wrong:** white or near-white 3D letters over pastel walls: 1.3–1.6:1 against the wall behind them; the word is lost.
- **Right:** letters in the section's own colour with the hero's kind of material, `"text3d": { "sceneMaterial": "<id>" }` with
  `metalness` 0.55, `roughness` 0.22, `coat` 0.8, `coatRoughness` 0.05, darkened until they read about 3:1 (green #2d8965, blue
  #3e68a8, pink #a04670 on peach, lavender and pink walls: 2.7, 3.3, 3.9:1).
- **Why:** pastel walls sit near L\* 80–85, so the letters must be dark to read; glossy letters keep their colour where they catch
  light.

### A print on a card or a screen that reads mirrored or shows its back
- **Wrong:** a `plane` op's own uv for a card's printed face (it reads mirrored from the front); one print seen through a
  transmissive card from behind (reversed); a screen that turns with its group (it shows its back).
- **Right:** after the plane is turned to face +z, `{ "op": "uvPlanar", "axis": "z", "fit": true, "scale": [1, -1], "offset": [0, 1] }`;
  a second print for the back (`"scale": [-1, -1], "offset": [1, 1]`, turned to face −z) with an opaque core between; a screen's
  own `rot` keys the inverse of its group's turn, so its world turn stays its rest turn and it faces the camera.
- **Why:** a turned plane keeps the uv of its own x and y, which reads mirrored for a viewer in front; `uvPlanar` lays the picture
  as the face is seen.

### A page on a screen that must be read
- **Wrong:** the lens focused on what stands in front (a keyboard at 0.774 m, f/4) with the screen at 1.18 m, then the screen's
  `strength`, the Scene's `exposure` or the bloom tuned to make the page readable.
- **Right:** `camera.focus` keyed on the screen's middle along the move (1.177 m at 0 s to 1.061 m at 5 s, on the push-in's own
  inOut), or a smaller aperture; the screen left at its defaults (`look: "monitor"`, `strength` for the light it throws on the desk).
- **Why:** a screen's picture is drawn in the page's own colours whatever the exposure, so only the lens softens it: 13 px text
  kept 0.36 of the page's 0.54 contrast with the focus on the keyboard and 0.48 with it on the screen.

### A page on a screen that is blank after the cut
- **Wrong:** the html item that feeds a Scene's `screen` (a material's `layer`, a device's `screen.layer`) starting at its Scene's
  cut: the page loads on the shot's first frames, and the screen shows dark or empty for 8–12 frames (0.3–0.4 s) of the render.
- **Right:** start the page's item 1 s before the cut (`freeStart` = cut − 1, 1 s longer) and let the page count its own time from
  there (`draw(t − 1)`); pages of consecutive shots then overlap, so they alternate between two hidden source channels.
- **Why:** the page is loaded and running when its Scene starts: in the render the card showed its page from the cut's first frame,
  where it was black for 9 frames.

### A screen page whose text sets in `system-ui`
- **Wrong:** a page on a Scene's `screen` (or an html clip) whose CSS gives controls `font: … system-ui, -apple-system, sans-serif`
  (buttons, chips, a caption textarea): at home it sets in the Mac's UI face, but rendered on the render farm's Linux pods the same
  text comes out in a monospace face.
- **Right:** name a face the page loads itself (an `@font-face` of the page) for every element, controls included:
  `textarea, input, button, .chip { font-family: 'Inter', -apple-system, sans-serif !important; }`.
- **Why:** `system-ui` is whatever the machine calls its UI font, and the pods resolve it to a mono face; a loaded face travels with
  the page (its font files are shipped with it) and sets the same at home and on the farm.

### Many devices that each show a page or a picture
- **Wrong:** a `model3d` preset layer for every device: a reel of 15 phones is 15 timeline layers keyed in pixels, and they cannot
  ride a spinning Scene object; a picture on a `box` or a `plane` of its own reads upside down or mirrored.
- **Right:** each device built in the Scene: the body an `extrude` of a rounded `rect` (a phone: `{ "rect": [0.0715, 0.1496],
  "radius": 0.0108 }`, `depth` 0.0078, `bevel` 0.0016), a black glass slab inset 1.3 mm, and the screen a 0.1 mm `extrude` inset
  3.1 mm with `{ "op": "uvPlanar", "axis": "z", "fit": true, "scale": [1, -1], "offset": [0, 1] }`,
  its material `{ "base": "#000000", "screen": { "layer": "<html item id>", "resolution": [660, 1434] }, "coat": 1, "coatRoughness": 0.025 }`
  (a page, live) or `{ "emission": "#ffffff", "maps": { "emission": "<png>" }, "emissionStrength": 0.95, "coat": 0.45 }` (a picture).
  Many devices: the same graphs then `{ "op": "transform", "at": [0, 0, R] }` and `{ "op": "radialArray", "count": 15, "axis": "x" }`
  (a reel), one screen object per picture with `count` 3 and its own `rot` offset by whole steps.
- **Why:** the screen's uv is laid as the face is seen, so page and pictures read upright on every copy; a 15-phone reel is 7
  objects instead of 45, and a page's counter runs live on the glass in Draft and Final.

## Simulations

### Foam and floating ice in a poured drink
- **Wrong:** the fuller cellular film of the sea-foam preset (GreenLight Dash only) on a drink: that film is a breaking wave's froth.
- **Right:** the foam a thin surface layer: small wet cells joined at the surface, gaps that show the liquid, patches that drain.
  Each ice cube settled in the glass under gravity before the pour, lifted by its submerged part, its drag sampled at several points
  so the flow can turn it, with convex-hull contacts between cubes and against the glass's inner profile (bottom and walls); each
  pose applied to the visible mesh and to its liquid collider at the same scene time, the fluid clip's speed included.
- **Why:** a cube rises only as the liquid lifts it, and a neighbour holds it back: in a four-cube test the centres first rose 2 mm
  above their starting heights at frames 31, 35, 37 and 58 of a 24 fps pour, a cube touching a neighbour later while the level kept
  rising.

### Bubbles that pop and leave water
- **Wrong:** a sphere keyed to scale 0 (nothing is left), or the freed water pulled together by two dense fields splatted every
  substep (two 25 MB fields cost 165 ms of a 358 ms frame).
- **Right:** each bubble an MPM water film three particles thick (`cell` 0.005), born by its own `emit` with an `init` on its sphere
  (a burst, then a keyed `rate` as it swells); one `snippet` (`phase: "velocity"`, `writes` with `"mat"`) is the gas: a damped spring
  to the radius (`k` 4000, `damp` 20), each gas pushing every film inside it outward, motion along the film damped (12), its thickness
  evened along `gridGrad(p.P)` (0.06); the pop a front `1.6 (t - tp)` of arc from one point: behind it a film inside a living neighbour
  becomes the neighbour's, the rest goes free with 1.6 m/s along the film as `p.mat = MAT_drops;` (gravity, and `gridGrad(p.P) * 0.15`).
  `mpm.materials`: `film` { `kind` "water", `tension` 0.5, `cohesion` 150, `friction` 0.6, `sticky` 0.12 } and `drops` (the same with
  `tension` 2), two waters of their own tension (sim.md (GreenLight Dash only)); draw `of` ["film", "drops"], `smooth` 3, `iso` 0.3, `relax` 8; `mpm.memory` 480; no dense field. A Final video of it: `scene.caustics: false`.
- **Why:** the grid's own mass replaces the fields' 50 MB, not their time (the sim frame at 6 s: 390 ms against 415 with the
  fields; 200 without any grid read). The globe's caustic does not show on a dark stage, and with it each motion-blurred Final frame
  is 16 traces (222 s against 13 s a frame). `scene.warnings` says when `mpm.memory` runs out ("Raise mpm.memory to N").

### A soft part of an imported model that gives under a hit
- **Wrong:** the part (a petal, a leaf, a strap, a flap) given to `cloth` as its own triangles inline (`"mesh": { "positions",
  "indices" }`) with a plain material of its colour: it has no uvs, so its maps (a petal's veins) are gone and it reads as a grey
  rubber sheet.
- **Right:** `{ "op": "cloth", "mesh": "<the imported part's id>", "pin": [<the base's vertex indices>], "bend": 3, "density": 0.35 }`
  with its draw naming no `material` (`{ "set", "piece", "look": "mesh" }`); the part leaves the picture, the cloth stands in its place.
- **Why:** a cloth made from an object keeps that object's corners, uvs and material, and holds the mesh's own folds at rest
  (sim.md (GreenLight Dash only)): untouched it reads as the part it was made from (veins, folds, white), and only what pushes it moves it.

### Two sims in one shot, one of them missing from a farm render's first frames
- **Wrong:** two gas sims that share a shot (a plume and a ground fog round it) with different `clip.preroll`: with the fog's at 5 s
  and the plume's at 4.5 s, the farm's frames before 2 s came without the plume.
- **Right:** the same `clip.preroll` on every sim of the shot (4.5 s on both).
- **Why:** with one preroll both sims had their state on every frame of the farm's ranges, the first 2 s included.

### A smoke column standing on a floor that particles land on
- **Wrong:** a `smoke_column` with `at` at the floor's height in a sim that also has a floor collider there (a `particles` system
  joined to it with `with` brings its `floor`): the smoke rises as a thin straight thread and no longer leans with its `wind`.
- **Right:** put the column's `at` one `radius` above the floor (`"at": [x, floor + radius, z]`), so the gas's own ground is the
  floor: the plume is the one it is alone, and the particles ride it and land downwind.
- **Why:** the recipe sets the gas's ground a `radius` under `at`; a floor plane above that ground buries the lower part of the
  source in a solid. With the plane 8.6 cm above the ground of a 10 cm source the plume lost its width and its lean; with the plane at
  the ground the picture did not change.

### Particles that should cast a shadow in the editor's preview
- **Wrong:** judging a `particles` system's `shadows` (or any sim's) in the preview of a Scene without `"render": { "draftShadows":
  true }`, or under a soft key: no light's shadow is drawn there at all, and a soft key blurs a 3 cm ball's shadow away.
- **Right:** `rig.render.draftShadows: true` for the check (an export always has shadows), a shot that looks down at the floor,
  and a key with `shadowSoftness` 0 to see where the shadows fall.
- **Why:** with it on, a heap of balls darkened 3,892 pixels of a 836 × 469 preview (the floor, a box beside it and each other) by
  up to 130 levels; with it off the two pictures differed in 13 pixels.

### Smoke over filmed footage that slides against the floor
- **Wrong:** a scene camera tracked frame to frame (each pose from the one before), its height set from the performer's feet, or two
  solved cameras joined mid-shot: the small errors add up, and released smoke drifts against the filmed floor while the performer
  still lines up with the plate.
- **Right:** one global solve of the camera against floor points only (texture that moves with the floor plane: drop reflections,
  shadows and walls), from frame pairs 1–24 frames apart, the lens's focal length fixed, no roll; then move the body along the camera
  rays so a standing foot rests on the floor. Judge a floor point's error after 1 s, not after one frame.
- **Why:** after 1 s, frame-to-frame cameras put a floor point 14.5–24.6 px off (median; up to 229 px in the worst seconds), the
  floor-only solve 1.26 px. After one frame all were near 1 px (0.45 for the global solve), which is why the drift went unseen.

### Thin dye spread wide that vanishes in blocks, or a farm range that starts mid-shot without its smoke
- **Wrong:** a `gas.dye` whose thin haze spreads wide (a body emitting through a big box), split over farm pods or rendered from a
  range that starts mid-shot: its sparse 8³ tiles drop the thin haze with straight, stepped edges, and a sim stepped forward to the
  range's first frame keeps almost none of its dye (blocky stamps near the sources).
- **Right:** each pass as one job from the sim's start on one pod; `"dye": { "tiles": "all" }` carries the dye in every tile and keeps
  it, at 1.4× the seconds a frame.
- **Why:** the haze beside a dancer lost 30 % between two frames with sparse tiles and about 2 % a frame with `tiles: "all"`; a pod
  stepped 389 frames forward kept only stamps, while with `tiles: "all"` a 56-frame step forward matched the continuous frame (mean
  added red 10.94 against 10.95). A dense, compact dye showed neither.

## Rendering and checking

### A long Final in one render
- **Wrong:** one render of the whole film: the GPU is held for most of an hour, and a failure near the end loses all of it.
- **Right:** `render-onserver-job` in ranges of about 24 frames, joined as a film rendered in parts (GreenLight Dash only)
  is. 1080 × 1920 at `spp` 64 with `denoiseLook` "clean" takes 9.4 s of rendering a frame, 10.5 s with each range's start-up, on
  an M2 Max: 3.5–5 minutes a range, a 316-frame film 55 minutes.
- **Why:** a range that fails costs only itself, a later change re-renders only its ranges, and the user's app gets the GPU back
  between ranges; the joins show no seam (the change from frame to frame at each join equals Draft's at the same frames).

### A change that shows only in one window of a Scene
- **Wrong:** `reuse` after changing one sim's material: the Scene layer counts as changed, and its whole span renders again.
- **Right:** render only the ranges that show the change, at the first render's range boundaries, and join again
  (a film rendered in parts (GreenLight Dash only)).
- **Why:** reuse (GreenLight Dash only) renders a changed layer's whole time, and the Scene is one layer;
  ranges outside the change stay identical (0.00 levels).

### A card that dissolves in over the last Scene shot
- **Wrong:** the Scene item, its `model3d` layers and the html items its screens read all ending on the frame where an opaque 2D
  card (an end card's field) starts fading in: a frame with no Scene layer draws no world, so the card fades in over the
  project's `background`, not over the shot.
- **Right:** run those items on past that frame until the card is opaque (the card's start + its fade + 2–3 frames: a longer
  `trimEnd` and clip `duration`, the camera keys as they were), and end them there.
- **Why:** the frames under the half-transparent card then show the shot dissolving away. Running the Scene under the whole card
  only adds traces nobody sees: on a 919-frame film whose card fades in over 0.45 s and stays 3.2 s, the farm plans 545 Final
  frames with the Scene ending once the card is opaque and 623 with it running to the end.

### Reading a turn off the render
- **Wrong:** reading an object's turn from its silhouette's width: near facing the camera the width hardly changes (±18° moves it
  5 %), and past a quarter turn a frame it aliases.
- **Right:** two small glowing spheres as children of its turning node, one in front of its face and one behind, both above it
  (`at` [0, 0.13, 0.06] and [0, 0.16, −0.06] in its own space, a `sphere` op of `radius` 0.007, materials
  `{ "base": "#000000", "emission": "#ff0000", "emissionStrength": 3 }` and the same in green); render the object alone over a
  plain background, find both spheres in each frame, and solve the yaw from their horizontal offset through the camera's projection.
- **Why:** a sphere 9 cm off the axis at 1.4 m moves about 6 px a degree: the turn reads to about 1.5°/s frame to frame.

### Light that trembles on a dark glossy surface in a moving Final shot
- **Wrong:** raising `spp` to 64–128 or turning `radianceCache` off because the clip trembles where a still looks clean, or judging
  the trembling with the look's grain on.
- **Right:** keep `spp` 32 and the cache; judge the clip at speed with `"grain": 0` in `look` (grain is new noise on every frame by
  design); where it still trembles, give the camera's move more time: the trembling follows its speed.
- **Why:** with the camera still, two Final frames are the same picture (0.03 levels apart); moving about a pixel a frame, each
  pixel's samples land on a new spot and the denoiser's leftover blotches change every frame: under a metal cup on a dark coated
  desk 1.7 levels of 34 a frame at 32 samples; four times the samples took a fifth off for 3.3× the time, the cache off nothing;
  the push-in's slow start and end trembled a quarter of its fastest middle; grain 0.06 adds 0.5.

## Adding a note

- In the app this page is read-only: write a general lesson to your user's engine notes (`PUT /api/agent/engine-notes/world3d`,
  or the file at the `path` it gives, engine notes (GreenLight Dash only)), and what
  holds for one board only to that board's memory.
- When: a project showed a wrong way, a right way, or a value worth keeping.
- Shape: a heading naming the situation, then **Wrong**, **Right** (fields, values, a JSON fragment) and **Why** (the mechanism and
  its measured number), 3–8 lines, under the group it belongs to.
- Write for an agent that writes JSON and calls endpoints, in the present tense: no UI words, versions, dates, history or project
  names, and link to [video-world3d.md](video-world3d.md) or sim.md (GreenLight Dash only) instead of repeating them.
- Only what the engine does now, checked on a render or in the code.
- Remove a note when the engine no longer behaves that way.
