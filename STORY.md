# Story — Blacksite Portfolio FPS (Killhouse Arc)

## Premise
A sharp-shooting recruit with great aim and questionable discipline enters the Blacksite Killhouse evaluation to earn clearance on the security team—competing against rival recruit **Kestrel** while uncovering **7 classified project builds** locked inside the facility's unlit vaults.

## Cast
- **You (Recruit)**: Good aim, fast trigger, hates waiting for briefings.
- **Handler (Instructor)**: Dry, calm, watches the stopwatch over facility comms.
- **Kestrel (Rival Recruit)**: By-the-book perfectionist holding the course record.

## 5 Playable Missions (Mapped to Campus Zones & Project Breaches)

| Chapter | Mission Title | Zone | Goal | Fail State | Reward |
| --- | --- | --- | --- | --- | --- |
| **1** | **Pass the Range Test** | Shoot House | Enter the facility, test your weapon or inspect **1** project room (or grab Intel #1) | Downed by guard crossfire | Unlocks Ch. 2 + `+25 Armor` |
| **2** | **Clear the Shoot House** | Corridor Range | Neutralize **2** hostiles or breach **2/7** project rooms | Downed by guard crossfire | Unlocks Ch. 3 + Kestrel radio check |
| **3** | **Night Training** | Night Training Area | Sweep dark rooms with `F` flashlight; reach **3/7** project rooms or visit a Night Bay | Downed by ambushers | Unlocks Ch. 4 + `+25 Armor` |
| **4** | **Team Exercise in the Village** | Urban Mock Village | Reach **5/7** project rooms breached (with plywood cover & patrols) | Downed by crossfire | Unlocks Ch. 5 + tension score swell |
| **5** | **Final Exam** | Final Exam Vault | Breach all **7/7** project rooms inside the dark vaults | Downed in final sector | **Top of the Class** ending cutscene + rolling credits |

## Ending — Top of the Class
When the 7th project terminal is breached:
- Letterboxed in-engine camera flyover glides over the lit lobby/corridor.
- Full main theme chord resolves (`Sound.unlockTerminal()` + calm triumph drone).
- Final line — **HANDLER**: *"Kestrel's record just fell. Top of the class, recruit."*
- Rolling end credits list every CC0 1.0 model, `"3D models provided by Sketchfab"`, Three.js, Space Grotesk, and procedural Web Audio.

## Persistence & Chapter Select
- Saved after every beat in `localStorage` under **`blacksite-story-v1`** (versioned JSON: `version`, `chapter`, `completed`, `bestTime`).
- Unlocked chapters appear inside **Projects / Manifest (`#directoryDialog`)** so players can jump directly to any completed beat.

## Dialogue Lines (All Under 15 Words, Skippable)
- **Ch.1 (Handler)**: *"Eyes up, recruit. Weapons hot. Break Kestrel's clock and clear the rooms."*
- **Ch.1 (Kestrel)**: *"Don't rush the range. Accuracy counts more than ego."*
- **Ch.2 (Handler)**: *"Corridors are live. Watch wet corners and check the waypoint arrow."*
- **Ch.3 (Handler)**: *"Lights killed inside the bays. Sweep dark rooms with your flashlight."*
- **Ch.3 (Kestrel)**: *"Still upright? Cute. Watch your six in the dark."*
- **Ch.4 (Handler)**: *"Five vaults close. Keep moving, flank the patrols."*
- **Ch.5 (Handler)**: *"Final exam. One vault left. Finish it clean."*
- **Ending (Handler)**: *"Kestrel's record just fell. Top of the class, recruit."*
