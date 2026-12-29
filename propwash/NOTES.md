# Propwash notes

3D FPV drone paintball. One HTML file (`index.html`) plus the 3D engine (`three.module.min.js`, three.js 0.170, MIT). No build step here, no accounts, no keys.

- Modes: 1 on 1 (first to 5), 2 on 2 and free for all (first to 10). Computers fill empty spots, so 2 people can play 2 computers. Up to 4 people online.
- Paint only: no blood, no violence. Four guns, all in `GUNS`: shotgun (to about 33 m, knocks drones down), pistol (carries further, wanders more), rifle (20 rounds, semi or auto, kicks up, drops past 20 m), bolt-action sniper (scope, 5 rounds, drops past 25 m, so aim above anyone far away; the scope marks are worked out from the same numbers).
- Supply crates come down by parachute (host picks when, where and what). Prizes: drone swarm (next launch is 5 drones, you fly the lead), drone grenade (5 drones dive from 300 ft on enemies within 100 ft of where it lands), player locator (next flight marks enemies with beams and arrows), homing drones (one per opponent, starts 300 ft over the middle of the map, everyone is warned, hunts until it hits, crashes, is shot down or runs out its 100 s battery; it finds its way indoors). Code section: "supply crates and what is in them".
- Climbing (`09-climb` section): walk into a ladder to climb it (both grain bins, flat-top silo, barn). Jump at a window to go through. `LADDERS` and `WINDOWS` are filled in while the map is built. Only people climb, computers stay on the ground.
- The woods past the barn are thinned by `thinWoods`, which takes trees out after planting so nothing else on the map moves.
- A crashed drone takes 30 seconds to replace.
- `room.js` is this game's own copy of `/shared/koehl-room.js` with one fix: the shared one drops a joining connection and starts over every 3 seconds, so on slow networks people got in late or never. The shared one has the fix too since 2026-12-28.
- Rules near the top of the game code: `RELOAD`, `BATTERY`, `MATCH`, `GUNS`, `QUAL`, `DIFF`.
- Online uses `KoehlRoom.connect` from `room.js` with its own waiting room. Each player sends their own position about 20 times a second with `room.emit('s')`. The host also runs the computers, picks who plays and keeps the score. The shooter claims a hit, the painted player's game confirms it.
- Dropping in (`DOOR`, `goLive`, `goSolo`): a match against the computer opens a room in the background and becomes a hosted one when somebody joins. Solo players already use the id they would have online, so nothing is renamed. `cfg.live` marks these matches: the computer fills every empty spot, also in 1 on 1.
- Speed: sun shadows for buildings and trees are drawn once at start, far plants use simple shapes, and the game lowers the picture size by itself if a device falls behind.
- Photos: bark from ambientCG (CC0), leaves, grass and dirt from EZ-Tree by Daniel Greenheck (MIT). Everything else is made in code.
