# Wings of Fury: 1944, notes

3D World War II air combat for 1 to 4 people, plus computer players. No build step, no accounts, no keys, no cost. Needs a mouse and keyboard (phones get a message saying so).

- **Dogfight** (map: Black Oak Valley): free for all or 2 against 2, first to 10 kills or 10 minutes.
- **Base Defense** (map: Operation Iron Valley): attackers get a few planes each to destroy five targets in 15 minutes. Defenders fight on foot and on eight anti-aircraft guns.

## Where things are
| File | What it does |
|---|---|
| `src/config.js` | **Every balance number**: planes, guns, bombs, buildings, soldiers, timers, computer skill, graphics levels |
| `src/map.js` | Both maps: land shape, where everything stands, what is solid |
| `src/flight.js` | How planes fly, how soldiers move |
| `src/ballistics.js` | Bullets, rockets, bombs, flak, and the bombsight prediction (same steps as the real bomb) |
| `src/match.js` | The referee: damage, kills, planes left, guns, winning. Runs only on the host |
| `src/world.js` | The running match on each computer |
| `src/ai.js` | Computer pilots and gunners |
| `src/net.js`, `room.js` | Online play |
| `src/game.js` | Controls, cameras, turning events into sights and sounds |
| `src/hud.js`, `src/main.js`, `index.html`, `style.css` | Screen display and menus |
| `src/stage.js`, `src/view/*` | The 3D picture: land, buildings, planes, soldiers, smoke and fire |
| `src/audio.js` | All sound, made in code |

`config.js`, `util.js`, `map.js`, `flight.js`, `ballistics.js`, `world.js`, `match.js` and `ai.js` use no graphics, so the tests can play whole matches in Node.

## Online play
- The host's computer runs the match and is the only one that decides damage, kills, planes left, building health, the clock and who won. If the host leaves, the match ends.
- Each player moves their own plane or soldier, so controls never lag. Positions go out 30 times a second, 42 bytes each. Others are drawn a tenth of a second behind and eased, so a slow connection looks smooth.
- Hits: the shooter's game sees the hit, the host checks it (rate of fire, distance, still alive) and applies the damage. Bullets are never sent one by one.
- The host sends the full state once a second, so nobody can drift out of step.
- `room.js` is Propwash's room code plus a second channel that may drop a message but never waits (positions use it) and direct messages. Changes are marked ADDED.
- A dropped player is noticed after 7 seconds of silence and the computer takes over. Coming back with the same browser gives them their spot back.
- `VERSION` in `config.js`: raise it when online messages change. Old and new copies then refuse to mix.

## Common changes
- **Balance**: `config.js`. `PLANES` (health, speed, turning, bombs), `WEAPONS`, `STATIONS`, `OBJECTIVES`, `FAIR` (buildings get tougher for bigger attacking teams), `BOTS`.
- **New aircraft**: stats in `PLANES` (config.js), body measurements in `SHAPE` and colors in `PAINT` (view/planes.js). The menus assume one fighter and one bomber per nation (`planeFor`).
- **New map**: an entry in `MAPS` plus a layout function in `map.js`, then pick it in `Game.begin` (game.js).
- **Controls**: `BINDS` in `main.js`. Players can also change keys in the game.

## Tests
- `node wings-of-fury/tests/rules.mjs`: 32 checks of flying, weapons, bombsight, guns, targets, respawns and every way to win.
- `node wings-of-fury/tests/sim.mjs 6 normal`: computer-only matches, for balance.
- `/wings-of-fury/tests/look.html`: model viewer used from the browser console.

## Decided or assumed
- Speeds shown are historical. The world moves about 1.55 times slower than that so fights stay close (`SHOW_KMH`).
- Crouch is C. Ctrl also works, but Ctrl+W closes a browser tab and no web page can stop that. The game asks before closing during a match.
- Crashing into a building does very little damage on purpose.
- No blood. German markings are plain crosses.

## Licenses
three.js 0.170 (MIT). Fonts: Stardos Stencil, League Gothic, Courier Prime (SIL Open Font License, in `fonts/`). PeerJS in `/shared` (MIT). Every model, texture and sound is made in code for this game.
