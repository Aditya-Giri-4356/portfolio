# World Layout — Blacksite Portfolio FPS (Killhouse Campus)

Total footprint: **`102.6 m × 102.6 m`** (`27 × 27` grid, `CELL = 3.8 m`, `WALL_H = 3.6 m`). Every reload randomizes room placement and MST corridor loops via `dungeon.js` while preserving all 5 distinct atmospheric zones, landmarks, soft doorway sightlines, and pitch-black interior ambush rooms.

## Top-Down Zone Map (Conceptual Schematic)

```text
  +-------------------------------------------------------------------+
  |  [Z5: FINAL EXAM VAULT]        <====>       [Z4: NIGHT TRAINING]  |
  |  Glowing Project Terminal #1..3             Pitch-Black Ambush    |
  |  Landmark: Backlit Header + Vault           Landmark: Red Beacons |
  |         ||                                          ||            |
  |         ||  [Z2: CORRIDOR RANGE — Wet Fluorescent Arteries]       |
  |         ||  Landmark: Conduit Archways & Twin Ceiling Tubes       |
  |         ||                                          ||            |
  |  [Z3: URBAN MOCK VILLAGE]  <=====>   [Z5: FINAL EXAM VAULT]       |
  |  Plywood Baffles & Sandbags          Glowing Project Terminal     |
  |  Landmark: Crate Stack & Target      #4..7 + Intel Datapad        |
  |         \\                          //                            |
  |          ==== [Z1: SHOOT HOUSE] ====                              |
  |          Spawn Lobby (Lit Warm Halogen)                           |
  |          Landmark: Tripod Work Light + Radar Dish                 |
  +-------------------------------------------------------------------+
```

## Zones, Sizes, Lighting Moods & Landmarks

| Zone | Area (approx.) | Lighting & Weather Mood | Visible Landmark | Gameplay / Portfolio Role |
| --- | --- | --- | --- | --- |
| **1. Shoot House** (`LOBBY`) | `11.4 × 11.4 m` | Warm halogen work light (`#ffdfad`), soft daylight shafts, light mist (`fog #080b12`) | Tripod Dual-Halogen Work Light + Radar Dish + Control Desk | Safe spawn hub, range target warmup, Intel Pad #1 |
| **2. Corridor Range** (`HALL`) | `~180–260 m²` total runs | Cool white-cyan fluorescents (`#d4f1ff`), wet puddle ray-traced reflections (`fog #060a12`) | Conduit Pipe Archways, Hazard Lintels, Breaker/Extinguisher Stations | Navigating patrols, flanking loops, dynamic `Q` arrow signs, Intel Pad #2 |
| **3. Urban Mock Village** (`PROJECT_ROOM` plywood wing) | `3 rooms × 11.4 m²` | Overcast cool slate dusk mood (`fog #0a0f18`), warm timber contrast | Framed Plywood Baffles, Sandbag Stacks & Stacked `5.56mm` Crates | CQC breach rooms holding portfolio builds, Intel Pad #3 |
| **4. Night Training Area** (`DARK_ROOM` bays) | `4 rooms × 11.4 m²` | Deep night-ops darkness (`0` room lights, `fog #020306`), heavy drip rain | Red Strobing Emergency Doorway Beacons | Ambush gauntlets with patrolling guards & flashlight sweeps, Intel Pad #4 |
| **5. Final Exam Building** (`PROJECT_ROOM` deep vaults) | `4 rooms × 11.4 m²` | High-contrast vault darkness broken by glowing terminal screens (`#6fe7dd` / accent) | Illuminated Backlit Project Header Signs + Glowing Pedestal Terminals | Deepest portfolio breaches (`TermGPS`, `Hopchat`, `FUSION-NOTES`, `Audio.TUI`, `Swift_type.`, `SptTerm`, `NAS Server`), Intel Pad #5 |

## Paths, Checkpoints & Points of Interest
- **Soft gating**: Every major hallway sightline shows the next zone's illuminated doorway header or red beacon before entering.
- **Points of Interest (every ~20–30 s of travel)**: 5 glowing collectible **Intel Datapads** (`+25 Armor`), breaker/extinguisher stations, plywood silhouette shooting targets, and 7 interactive Project Terminals.
- **Checkpoints & Fast Travel**: Entering each zone marks it discovered and saves checkpoint progress to `localStorage` (`blacksite-zones`). Open **Projects** (`#openDirectoryBtn`) to fast-travel between any discovered zone landmarks.
- **Streaming / Culling**: Non-essential distant props/FX beyond `30 m` are distance-culled dynamically to keep frame times at `60 fps` on mid-range GPUs.
