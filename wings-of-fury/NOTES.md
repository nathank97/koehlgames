# Wings of Fury: 1944, notes

3D World War II air combat for 1 to 4 people, plus computer players. No build step, no accounts, no keys, no cost. Plays on computers (mouse and keyboard) and on phones and tablets (thumbs), together in the same match.

- **Dogfight** (map: Black Oak Valley): free for all or 2 against 2, first to 10 kills or 10 minutes.
- **Base Defense** (map: Operation Iron Valley): attackers get a few planes each to destroy five targets in 15 minutes. Defenders fight on foot, on seventeen anti-aircraft guns (six are 88s), and in fighters parked by the runway, with four-wheelers to get around.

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
| `src/touch.js`, `src/screen.js` | Thumb stick and buttons; phone screen size, notch, and turning the game sideways |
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
- Dropping in (`door`, `adopt`, `alone` in `net.js`): a match against the computer opens a room in the background. When somebody joins, it becomes a hosted match and they take a computer's spot through `lateJoin`. When the last one leaves it is solo again and can pause.
- `VERSION` in `config.js`: raise it when online messages change. Old and new copies then refuse to mix.

## Vehicles, big bombers and gunners
- **Kinds of player** (`e.kind`): `soldier`, `plane`, or `gunner`. A soldier can also be on a gun (`e.sta`), or on a four-wheeler (`e.quad`). A gunner rides in `e.ride` on turret `e.tur` (0 top, 1 belly) and has no body of his own.
- **Climbing on and off** is one key (`use`) and one button on phones. `Game.steer` decides what is in reach (`game.can`), the player claims it, and the host allows or refuses it (`man`, `quad`, `board`, `climbOut`, `tur` in `match.js`).
- **Heavy bombers**: B-17, Pe-8 and He 177. `heavy: true` and `turrets` in `PLANES`. They start at 1,000 to 1,200 m, above everything but the 88s and fighters.
- **Gunners** cost no aircraft, also when their side has none left. If nobody mans a turret, the plane's own crew shoots back weakly (`crew` in `WEAPONS`).
- **The 88** (`flak`): the shell is set to burst at the height of the plane nearest the sight (`setFuse` in `world.js`). It will not burst below 110 m, so low planes are safe from it. Six seconds between shots.
- **Base fighters** (`PADS`): four on the grass by the runway, a new one 45 seconds after one is taken. Losing one costs nothing but the wait. They can land and be handed back. Attackers cannot use them.
- **Four-wheelers** (`QUAD`): ten of them. Left alone for 45 seconds, one goes back to its spot. Nobody can shoot from one.

## Phones
- A finger on the screen brings up the thumb controls, a real mouse click puts them away.
- The buttons press the same switches the keyboard and mouse do (`vk`, `ve`, `mb` in `game.js`), so new controls work both ways once they have a button in `B` (`touch.js`) and a place in `style.css`.
- Held upright, the whole game is turned a quarter during a match, so it works with the phone's rotation lock on. Use `SCR.w`, `SCR.h` and `spot()` from `screen.js`, never `innerWidth` or a raw touch position.
- Thumbs get aim help: near the gold mark the aim leans toward it and keeps up with it (`help` in `game.js`). Players can turn it off. For anything fired from the ground it is off unless the player turns on "Ground guns track planes" (`track`), which also shows the gold mark there. All numbers are in `TOUCH` (`config.js`). It only moves the player's aim. Damage and hit sizes are the same for everybody.
- Phones start on Low graphics. If a phone still can't keep up, the picture gets a little less sharp by itself.
- Labels inside a touch button must keep `pointer-events:none`. A label that is redrawn under a finger swallows the lift-off and the button sticks.
- If a phone player leaves the game for more than 7 seconds the computer flies for them, and they get their spot back when they return. If the host does that for more than 12 seconds, the match ends for the others.

## Common changes
- **Balance**: `config.js`. `PLANES` (health, speed, turning, bombs), `WEAPONS`, `STATIONS`, `OBJECTIVES`, `FAIR` (buildings get tougher for bigger attacking teams), `BOTS`.
- **New aircraft**: stats in `PLANES` (config.js), body measurements in `SHAPE` and colors in `PAINT` (view/planes.js). The menus assume one fighter, one bomber and one heavy per nation (`planeFor`).
- **New map**: an entry in `MAPS` plus a layout function in `map.js`, then pick it in `Game.begin` (game.js).
- **Controls**: `BINDS` in `main.js`. Players can also change keys in the game.

## Tests
- `node wings-of-fury/tests/rules.mjs`: 118 checks of flying, weapons, bombsight, guns, the 88, four-wheelers, takeoff and landing, gunners, targets, respawns and every way to win.
- `node wings-of-fury/tests/sim.mjs 6 normal`: computer-only matches, for balance.
- `/wings-of-fury/tests/look.html`: model viewer used from the browser console.

## Decided or assumed
- Speeds shown are historical. The world moves about 1.55 times slower than that so fights stay close (`SHOW_KMH`).
- Crouch is C. Ctrl also works, but Ctrl+W closes a browser tab and no web page can stop that. The game asks before closing during a match.
- Crashing into a building does very little damage on purpose.
- No blood. German markings are plain crosses.

## Licenses
three.js 0.170 (MIT). Fonts: Stardos Stencil, League Gothic, Courier Prime (SIL Open Font License, in `fonts/`). PeerJS in `/shared` (MIT). Every model, texture and sound is made in code for this game.

## Shots from the ground, following a shot, plane list, six seats (added 2026-12-26)
- Ground guns shoot in an arc. In `WEAPONS`: `g` is the pull downward, `k` is air drag, `range` how far they count. `solve()` in `ballistics.js` says where to aim, drop included. Computer gunners, the 88's height setting and the optional gold mark all use it, so change the numbers and everything follows.
- 20 mm shells blow up on a hit, or at `burst` (1,000 m). `frag` is the splinter damage around a burst. The real shells went off at about 2,000 m; 1,000 keeps them away from the high bombers, which are the 88s' job.
- Watch your shot: `watch`, `chase`, `verdict` and `autopilot` in `game.js`. It follows the last bomb, rocket or 88 shell of a batch. It is only a camera, so nothing is sent online for it.
- `cfg.air` is the host's list of planes the attackers may fly (empty means all). `flyable()` in `config.js` picks the closest allowed plane. The referee enforces it.
- `SEATS` in `config.js` is the most people in a room. Six use about 40 KB a second of the host's upload.

## Carrier Battle (added 2026-12-26)
- Same rules as Base Defense. It is `cfg.mode === 'base'` plus `cfg.sea = 1`, so everything that works for the airbase works here. `mapFor()` and `modeName()` in `config.js` pick the map and the words.
- `src/ship.js` is the map: deck shape, where the 18 guns, 4 parked fighters, 4 four-wheelers and the five sections are. `src/view/ship.js` draws the sea, hull and deck. The ship never moves. The water slides past it.
- The deck counts as the ground (`map.h`), at 19 m. Everything off the ship is water at 0. The hull is boxes that only stop planes and shots.
- Guns sit on platforms outside the deck edge: 6 twin machine guns, 6 of the 20 mm, 4 four-barrel 40 mm (`bofors`, `aaBofors`), and one 88 on each side in the middle. People cannot fall off the sides (tall unseen walls), only off the bow and the stern.
- Torpedoes (`torp` in `WEAPONS`, `swim` and `predictTorp` in `ballistics.js`): dropped below about 70 m or they break up, then run straight for 900 m. They cannot hit the island. `e.ld` is 1 when a plane carries them, and `bm` is the count. `LOADOUT.torps` sets how many per plane. The player's choice travels as `load` in the lobby and `pickL` in the match.
- Deck flying: rolling off the end puts you in the air whatever your speed, with a few seconds of grace. Landing hooks a wire (`PADS.wire`), and only works over the deck.
- Computer pilots pick torpedoes about a third to half of the time (`TORP_SHARE` in `net.js`) and fly `torps()` in `ai.js`.
- The same update fixed an older bug: the host now sees guests' bombs, rockets and shells. Before, only the other guests did.
