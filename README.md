# Aditya Giri — Tech Portfolio

**Live:** https://aditya-giri-4356.github.io/portfolio/

This repository is **my personal tech portfolio** — an interactive 3D first-person shooter portfolio built with vanilla HTML, CSS, JavaScript, and a self-hosted vendored build of Three.js (`vendor/three-esm/`). Every reload or layout reroll generates a new randomized multi-room architectural building containing all seven of my featured projects inside unlit rooms guarded by patrolling and ambushing hostiles.

> **On a phone?** The 3D game isn't optimized for phones yet — a mobile build is planned for a future update. The portfolio itself works great on mobile, and the game is best played on a desktop with a keyboard and mouse.

## Run locally

```bash
python3 -m http.server 4173 --bind 127.0.0.1
# Open http://127.0.0.1:4173/
```

## Controls

| Input | Action |
| --- | --- |
| `W A S D` / Arrow keys | Move (`Shift` to sprint, `Space` to jump) |
| Mouse (Pointer Lock) / Drag | Look & aim |
| `LMB` | Fire MK-18 Carbine (also breaches project terminals on hit) |
| `RMB` | Aim down holographic sights (ADS) |
| `F` | Toggle tactical weapon flashlight |
| `R` | Reload 18-round magazine |
| `Q` / `Tab` | Cycle the dynamic project waypoint arrow |
| `E` | Inspect nearby Project Terminal dossier |
| `Esc` | Pause / close open dossier |

## Key features

- **Randomized building generator (`dungeon.js`)**: Procedurally places a lit Spawn Lobby, 7 unlit Project Rooms, 4 unlit ambush rooms, tactical cover (pillars, crates, server racks), and looping corridors with BFS shortest-path navigation.
- **Pitch-dark rooms & tactical flashlight (`world.js`)**: Project and ambush rooms have zero room lighting; sweep corners with your raycasted weapon flashlight, volumetric cone shader, and muzzle flashes.
- **Searching & ambushing guards (`app.js`)**: Articulated 3D hostiles with glowing NVG optics and targeting lasers patrol hallways, investigate gunfire, and ambush from dark rooms.
- **Dynamic varying waypoint arrow (`app.js`, `styles.css`)**: Pathfinding-guided compass arrow at top-center (plus 3D corridor wall arrow plaques) shifts color, icon, distance, and direction per project room and layout.
- **All 7 featured projects**: `TermGPS`, `Hopchat`, `FUSION-NOTES`, `Audio.TUI`, `Swift_type.`, `SptTerm`, and `NAS Server`, accessible both in-world and via the accessible Project Directory `<dialog>`.
- **Open-source 3D figures & props (`glb.js`, `assets/models/`)**: Self-hosted CC0 1.0 `.glb` models from Kenney (`arena-soldier-character.glb`, `control-desk-with-screens.glb`, `control-computer.glb`, `road-barrier.glb`, `radar-on-a-tripod.glb`) and Quaternius (`low-poly-swat-officer.glb`) via `mintdotgg/free-low-poly-models` (see `assets/models/LICENSE.txt`).
- **Hybrid audio engine (`audio.js`, `assets/audio/`)**: Procedural Web Audio synthesis layered with CC0 1.0 field recordings (Freesound + Kenney) for light switches, fluorescent flicker/hum, power outages, circuit arcs, elevator and blast doors.
- **Frosted-glass in-game UI**: No-box translucent pause briefing, operator-down overlay, project dossiers, building manifest, profile, reader and credits — full-screen backdrop blur with text-only controls in the game's amber/mint/chalk palette.
