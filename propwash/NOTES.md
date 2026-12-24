# Propwash notes

3D FPV drone paintball. One HTML file (`index.html`) plus the 3D engine (`three.module.min.js`, three.js 0.170, MIT). No build step here, no accounts, no keys.

- Modes: 1 on 1 (first to 5), 2 on 2 and free for all (first to 10). Computers fill empty spots, so 2 people can play 2 computers. Up to 4 people online.
- Paint only: no blood, no violence. Guns are a paintball shotgun (to about 33 m, knocks drones down) and a paintball pistol (carries further, wanders more).
- Rules near the top of the game code: `RELOAD`, `BATTERY`, `MATCH`, `GUNS`, `QUAL`, `DIFF`.
- Online uses `KoehlRoom.connect` with its own waiting room. Each player sends their own position about 20 times a second with `room.emit('s')`. The host also runs the computers, picks who plays and keeps the score. The shooter claims a hit, the painted player's game confirms it.
- Speed: sun shadows for buildings and trees are drawn once at start, far plants use simple shapes, and the game lowers the picture size by itself if a device falls behind.
- Photos: bark from ambientCG (CC0), leaves, grass and dirt from EZ-Tree by Daniel Greenheck (MIT). Everything else is made in code.
