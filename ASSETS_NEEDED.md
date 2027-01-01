# Assets Needed (Sketchfab Queue)

`SKETCHFAB_API_TOKEN` in `.env` is currently empty, so live Sketchfab downloads are ready to run the moment you add a free token from https://sketchfab.com/settings/password and execute:

```bash
npm run fetch:sketchfab
```

All curated models below were selected strictly from Sketchfab's public search API JSON (CC Attribution, within face and texture budgets). `glb.js` supports `EXT_texture_webp`, `normalMap`, `roughnessMap`, `metalnessMap`, `emissiveMap`, and automatic 1K texture clamping so they drop straight in with zero extra loader dependencies.

| ID | Sketchfab Model | Author | Role | Faces | Max Tex | Licence | Current Fallback |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `sf-sandbag` | [Sandbag \[Low Poly Realist\]](https://sketchfab.com/3d-models/none-7d52600a15c747749d845d9f906045cf) | `Islide` | Tactical cover | `712` | `2048` | CC Attribution | Procedural burlap sandbag stacks |
| `sf-shooting-target` | [Gun Targets](https://sketchfab.com/3d-models/none-eb9fbe283faa41ef8685359a0769d303) | `FrodoUndead` | Killhouse targets | `2,343` | `2048` | CC Attribution | Procedural plywood silhouette targets |
| `sf-military-crate` | [Military Crates](https://sketchfab.com/3d-models/none-4c9619e4336f4cbe9390d4c679e04fc2) | `luddepubde` | Warehouse crates | `9,120` | `2048` | CC Attribution | Procedural PBR military crates |
| `sf-electrical-panel` | [Electrical Panel](https://sketchfab.com/3d-models/none-75367f3627374636ad1d9ad858a66c6b) | `Prstk` | Corridor wall prop | `4,548` | `2048` | CC Attribution | Procedural corridor fixtures |
| `sf-training-bot` | [Trainig bot (in progress)](https://sketchfab.com/3d-models/none-3f46e348a12d430f9b6f2bd47ddcdb4c) | `mrudkovsky` | Training target bot | `5,290` | `2048` | CC Attribution | Articulated CC0 Quaternius SWAT & Kenney Soldier |
| `sf-rifle` | [AR-181](https://sketchfab.com/3d-models/none-f32fe06215434fb2a159d29343079a1e) | `Frostoise` | Weapon prop | `4,582` | `2048` | CC Attribution | 4 custom procedural PBR viewmodels |

Alternative free generation: [Vi3W](https://app.vi3w.in) (text/sketch/image to rigged game-ready GLB).
