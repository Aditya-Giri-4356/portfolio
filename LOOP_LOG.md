# Self-Improvement Loop Log — Blacksite Portfolio FPS (Killhouse Prompt 1)

Target: Prompt 1 visual/gameplay polish integrated onto Aditya Giri's Blacksite Portfolio FPS (`http://127.0.0.1:4173/`).

## Round 1 (Baseline -> Killhouse + IBL + Weapon Textures + Tracers + Crouch/Lean/Perf)

- **Screenshot Evidence**:
  - Before: `final_step_282.png` (P90-X corridor), `final_step_304.png` (enemy firefight with flat orange sphere orb)
  - After: `final_step_328.png` (`?shot=1&perf=1` Killhouse lobby, tripod work light, plywood shooting target, MK-18 Carbine, corridor puddles, `FUSION-NOTES` doorway)
- **Live `?perf=1` Telemetry (`1280×800`, `MODE Auto`)**:
  - Killhouse lobby live: **`60 fps` (`1% low 57 fps`)**, `DRAW 512`, `TRIS 39k`, `TEX 55`, `GEO 133`
  - After crouch (`C`) + lean (`X`) + fire (`LMB`): **`60 fps` (`1% low 57 fps`)**, `DRAW 514`, `TRIS 39k`, `TEX 55`, `GEO 143`
  - Corridor live: **`60 fps` (`1% low 57 fps`)**, `DRAW 584`, `TRIS 51k`, `TEX 67`, `GEO 164`
  - Frozen `?shot=1&perf=1`: `DRAW 355`, `TRIS 21k`, `TEX 46`
- **What Changed**:
  - Added baked indoor fluorescent corridor IBL (`createEnvironmentMap`, `mapping = 303`) + `HemisphereLight`, eliminating dead `#000000` silhouettes on weapons/jambs/crates.
  - Added procedural brushed-metal, stippled-polymer, and ripstop-cloth PBR maps on all 4 guns and gloved hands.
  - Fixed ceiling fluorescent `+` cross reflections in `evalRTHitRadiance`, softened water puddle drip ripples, gated caustics by local light, added world-space concrete macro variation, and enabled `anisotropy = 4`.
  - Added Killhouse plywood baffles, burlap sandbag barricades, IPSC silhouette targets, lobby tripod halogen work light, soft radial contact shadows, elongated velocity-aligned enemy tracer streaks, brass shell casings, concrete dust puffs, crouch (`C`/`Ctrl`), lean (`Z`/`X`), mantle boost (`Space` near cover), room clear timer + accuracy %, surface-aware footsteps, reverb tails, procedural tension score, Gamepad API aim assist, `Low / Medium / High / Ultra` quality presets, `Credits` modal, `?perf=1`, and `?shot=1..6`.
  - Clamped `createActorShaderMaterial` cloth/armor flashlight blowout so enemy legs read as dark charcoal BDU fabric.
- **ART Scores (Round 1 -> Post-Fix)**:
  - Lighting: `6` -> `7.5` (IBL + work light + agreed slate/amber palette)
  - Materials: `6` -> `7.5` (metal, Cerakote, rubber, cloth, plywood, burlap, concrete separated clearly)
  - Scale & grounding: `7` -> `8` (contact shadows present under props/enemies/targets; tripod leg tilt fixed in Round 2)
  - Composition: `7.5` -> `8` (work light, desk, target, doorway, and MK-18 framed cleanly)
  - Image quality: `7` -> `8` (no moiré, no `+` cross reflections, crisp tile bevels)
  - Overall realism ("mistake for footage?"): `6` -> `6.5` (strong stylized/tactical WebGL look; full photorealism awaits live Sketchfab CC0/CC-BY downloads once `SKETCHFAB_API_TOKEN` is added to `.env`)
- **PLAY Scores**:
  - Room traversal & clear loop: `8.5`
  - Cover/wall collision & AI: `8`
  - Recoil, hit detection & gun feel: `8.5`
  - Console errors & FPS: `9` (`0` errors, `60 fps` avg, `1% low 57 fps`)

## Round 2 (Targeted Micro-Fixes)
- Fixed tripod halogen work light leg sign/collar pivot so all 3 tripod legs join cleanly at the central hub collar in `world.js`.
- Added `white-space: nowrap` on `.brand__name` in `styles.css` (and bumped cache query in `index.html` after checking) to keep top-left HUD single-line at `1280px`.
- Logged remaining draw-call optimization item: batching multi-part `buildMilitaryCrate` / `buildSandbagStack` sub-meshes into instanced buffers would drop live corridor draw calls from `512-584` to `< 350`.

## Prompt 2 — Cinematic Look & Game Feel (Verified `styles.css?v=7`, `0` console errors)

- **Screenshot Evidence**: `final_step_364.png` (`?perf=1`, Photo Mode active in Killhouse lobby/corridor, `1280×800`)
- **Live `?perf=1` Stats (`MODE Auto`)**: `FPS 60` (`1% low 57`), `DRAW 327–477`, `TRIS 38k–46k`, `TEX 62–66`, `GEO 151–166`
- **What Changed**:
  - Title-screen elliptical dolly spline flyover behind Briefing modal (`!state.started && !SHOT_PARAM`).
  - Photo Mode (`P` key / compact icon button `#photoBtn`) with free-fly camera, FOV (`40–95°`), Exposure (`0.7–1.8`), Hide HUD, and Exit.
  - Spring-damped camera & weapon rig: sprint FOV kick (`+5°`), landing dip (`landKick`), damped trauma-curve shake (`shakeTrauma`), mouse-velocity weapon sway lag, strafe roll tilt, wall-collision-clamped tactical lean (`Z`/`X`), and adaptive auto-exposure (`1.06` lit ↔ `1.32` dark room).
  - Split-tone filmic colour grade in `finalizeColor`, volumetric lobby light shafts, swaying overhead cables, pooled bullet-hole decals (max 32), and wet boot footprints (max 24).
  - 3-layer adaptive score in `audio.js` (calm pad, tension fifth drone, action sub pulse) with automatic ducking (`Sound.duck()`).
  - Removed duplicate flyover/photoMode blocks in `updateHudStats()` and `renderOnce()` (fixing `now is not defined`), and compacted `<= 1360px` header spacing so all top-bar buttons fit cleanly inside `1280px`.
- **Minor Note**: At `1280px` width while Photo Mode is open, the `photo-bar` slightly overlaps the lower edge of the `Floor radar` box (`Hide HUD` clears it for captures).
- **ART / PLAY Scores**:
  - Lighting: `8.0 / 10` | Materials: `7.5 / 10` | Scale & grounding: `8.0 / 10` | Composition: `8.5 / 10` | Image quality: `8.5 / 10` | Overall realism: `7.0 / 10` (stylized-cinematic WebGL without Sketchfab GLBs yet)
  - Feel & responsiveness: `8.5 / 10` | Camera & clip safety: `8.5 / 10` | VFX clarity: `8.5 / 10` | Errors & FPS: `9.0 / 10` (`0` errors, `60 fps` avg, `1% low 57`)

## Prompt 3 — World Structure (`WORLD.md`, 5 Zones, Intel POIs, Fast Travel)

- **Screenshot Evidence**: `final_step_381.png` (`?shot=1&perf=1`, Shoot House lobby with cyan Intel Datapad, radar dish, tripod work light, plywood shooting target, MK-18 Carbine)
- **Live `?perf=1` Stats (`MODE Auto`)**: `FPS 60` (`1% low 57`), `DRAW 338–417`, `TRIS 35k–46k`, `TEX 62–63`, `GEO 149–152` (`0` console errors)
- **What Changed**:
  - Wrote `WORLD.md` (top-down ASCII map, `102.6m × 102.6m` scale, 5 zone moods, landmarks, POIs, checkpoints, streaming rules).
  - Added 5 distinct Campus Zones (`Shoot House`, `Corridor Range`, `Urban Mock Village`, `Night Training Area`, `Final Exam Vault`) with progressive fog/lighting mood transitions, `localStorage` checkpoint saving (`blacksite-zones`), strobing red Night Training doorway beacons, 5 rotating collectible Intel Datapads (`+25 Armor`), distant terminal bloom culling (`< 34m`), and Fast Travel buttons inside the `Projects` manifest (`#zoneFastTravel`).
  - Fixed contrast on locked zone fast-travel buttons & heading inside the light `#directoryDialog` paper modal.
- **ART / PLAY Scores**:
  - Lighting: `8.0 / 10` | Materials: `7.5 / 10` | Scale & grounding: `8.0 / 10` | Composition: `8.5 / 10` | Image quality: `8.5 / 10` | Overall realism: `7.0 / 10`
  - Navigation / zone variety / fast travel: `9.0 / 10` | Errors & FPS: `9.0 / 10` (`0` errors, `60 fps` avg, `1% low 57`)

## Prompt 4 — Story (`STORY.md`, 5 Chapters, Subtitles, Letterbox, Ending Credits)

- **Screenshot Evidence**: `final_step_396.png` (post-`Skip` Killhouse lobby, `1280×800`, `?perf=1`)
- **Live `?perf=1` Stats (`MODE Auto`)**: **`FPS 60` (`1% low 57`)**, **`DRAW 297–299`** (`< 400` budget!), `TRIS 33k`, `TEX 49`, `GEO 141` (`0` console errors)
- **What Changed**:
  - Wrote `STORY.md` defining premise (recruit vs rival `Kestrel` + `Handler` comms), 5 mission beats mapped to the 5 Campus Zones & 7 project breaches, fail states, rewards, and skippable `< 15`-word dialogue lines.
  - Added versioned `localStorage` save (`blacksite-story-v1`), Chapter progression (`checkStoryProgress`), **Chapter Select** (`#chapterSelect`) inside `#directoryDialog` (with high-contrast dark-ink locked buttons), cinema letterbox bars (`#letterbox`), skippable subtitle comms bar (`#subtitleBar` + `#subtitleSkipBtn`), and the **Top of the Class** ending banner with rolling end credits (`credits-roll`).
- **Final ART / PLAY Table (Prompts 1–4 Complete)**:
  - Lighting: `8.0 / 10` | Materials: `7.5 / 10` | Scale & grounding: `8.0 / 10` | Composition: `8.5 / 10` | Image quality: `8.5 / 10` | Overall realism: `7.0 / 10`
  - Mission flow / pacing / ending / controls: `9.0 / 10` | Errors & FPS: `9.5 / 10` (`0` errors, `60 fps` avg, `1% low 57`, `DRAW 297`)
