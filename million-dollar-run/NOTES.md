# Million Dollar Run notes

3D time trial by Andrew, on four real roads. One HTML file (`index.html`), the 3D engine (`three.module.min.js`, three.js 0.170, MIT, same copy as Propwash), one road file per track, and `tracks.js`, which holds everything that differs from track to track. No build step, no accounts, no keys.

## Tracks (Needles Highway and Going-to-the-Sun Road added 2026-12-30, asked for by Nathan)
| Track | Road file | Length | Robot driver, typical | Refused under |
|---|---|---|---|---|
| Million Dollar Highway, US 550 | `road.js` | 3.62 mi | 2:32 | 2:10 |
| Needles Highway, SD 87 | `needles.js` | 5.41 mi | 4:57 | 3:50 |
| Going-to-the-Sun Road | `sun.js` | 6.23 mi | 4:22 | 3:25 |
| Run for the State Line, US 212 | `us212.js` | 4.24 mi | 2:25 to 2:55 | 1:50 |

- "Typical" is a scripted driver whose time on the first road matches the middle of the first 62 real runs there. Falls, wrecks and hits: none, in all four vehicles.
- Nathan's asks: start Needles below Sylvan Lake, finish just past the scenic view, about 5 minutes. Each track has its own leaderboard, ghost and record.
- Needles is all real road, nothing cut. It starts in the switchbacks below the lake (his screenshot showed them). Both rock tunnels are real spots, but about 20 ft wide, not the real 8 to 9.
- Sun has one cut: real road from the West Tunnel past the Loop, a 120 m made-up join, then real road from just before the Bird Woman overlook to Logan Pass.
- The rock needles stand where the survey shows real rock points. Their shapes and heights are ours. The stone guard walls are ours too: about 40% of the drop has them, the rest is open.
- Picking a track reloads the page (`?track=needles`, `sun` or `red`), because only one road is held at a time.
- A road can also have pieces from separate stretches (`LINES`, `BOXES`), a second route (`BRANCH`), side streets (`STREETS`), eased corners (`ROUND`) and fences instead of rock edges (`OPEN`): see `tools/roads/us212.py`.
- New track: write a settings file next to `tools/roads/sun.py`, run `python3 build.py <name> <work folder> ../../<name>.js` there, then add it to `tracks.js` and to `tracks` in `games.json`. The builder downloads the map and elevation itself and takes about 2 minutes.
- **Changing a road's shape makes its old times unfair**: change `best` in `tracks.js` and tell Nathan.
- Racer profiles: tap a name on a leaderboard. The numbers come from `/api/stats?game=million-dollar-run&racer=<device>`. Devices with the same name are shown as one racer. A restart, or leaving a run for the menu, is saved as `quit` with the clock at that moment (`gaveUp`). The first second does not count, and closing the page is not counted. Restarts were not saved before the evening of 2026-12-30.

## Run for the State Line (US 212, asked for by Andrew 2026-12-30)
Andrew wanted a flat road the pickup can win. The police chase you to the Wyoming line, still against the clock. Being caught ends the run (his choice).
- Road: real US 212 from the northeast into Newell, SD, west on 8th Street, left on Dartmouth Avenue, south out of town (3.1 mi without a cut), then the real curve at Highway 79 and the real last half mile before Wyoming. Two made-up joins (120 m and 180 m). The street corner is eased to a radius of about 19 m.
- Second route: the real gravel road around town, the same length as the way through it. Its rows come after the main road's in the same arrays (`n1`, `fork` in the road file; `N1`, `S1`, `FORK`, `route` and `prog` in the game). `prog(s)` turns a spot on either route into distance along the run. Use it for anything about progress, never `s` alone. The other tracks have no fork and drive exactly as before (checked: same times to the last digit).
- `chase.js` (loaded only where `tracks.js` has `chase`) holds the police. `prairie.js` is the roadside, only looks.
- Random layout (Andrew, 2026-12-31): every run is laid out fresh by `layout(seed)` when it starts. `PLAN` says how many of each: on the highway always 2 patrol cars from behind, 3 lying in wait, 3 roadblocks and 2 spike strips, so no run is easier by count. The gravel road gets 1 patrol car, and about two times in three also a roadblock or a strip. `FIT` holds every spot that is allowed: not on a landing, a sharp bend or a junction. Set `mdr.CH.seed` in `#test` to repeat a layout. Times on the board now have some luck in them, and runs from before this had fixed places.
- Patrol cars: the two from behind come 3 to 13 seconds after the start. The ones in wait stand on either side with their lights off, and pull out behind you or well ahead of you. Top speed 168 mph on pavement, 87 on gravel. They tail, pull alongside and shove, get in front and slow down, and turn round if they overshoot. Once a run is laid out nothing about them is random.
- A patrol car only spins out when the player does the hitting. It gets going again once after 7 seconds. The heavier the vehicle (`MASS`), the less it is pushed and the more it pushes.
- Busted: under 18 mph within 11 m of a patrol car for 2.3 seconds, a wreck, or getting stuck off the road. No time is saved; it counts as an attempt, like a restart (`bust`).
- Crossing the line counts as a finish even in a wreck (Nathan, 2027-01-02, because the last roadblock can stand close to it). A wreck is normally called after 1.1 seconds. While the car is still moving and could reach the line (`rolling` in `chase.js`), the call waits. The clock keeps running, and the middle of the car has to cross. Tested on 130 wrecks at real last roadblocks: 54 rolled over and all 54 counted, where before none did.
- Roadblocks: each is two rows 90 m apart with opposite sides open, and which side comes first changes. Low cars weave through the 5.6 m gaps, the pickup goes down the middle at about 16 mph lost a row.
- No warnings (Andrew, 2026-12-31): nothing pops up or beeps for the police, the roadblocks or the spikes, and the map in the corner does not show them. It only shows patrol cars that are already after you.
- Spike strips cover one side of the road. A flat (`me.flat`) costs grip and speed to the finish.
- Snow storm (Andrew's ask, the same evening): `snow` in `tracks.js` gives its strength from 0 to 1 by distance along the run (`stormAt`), so it is the same for everyone. It starts as a dusting and is at full strength for the last mile. It closes in the haze, whitens the land and road, and cuts grip, launch and braking (at most 25, 16 and 22%, times the vehicle's own `snow` number in `VEH`). The police lose grip too. `snow.js` is the falling flakes. The rest is in the shaders (`STORM`, `white`, `snake`) and is left out completely on tracks without `snow`.
- Hills (Andrew, the same evening: "slightly more hilly", "a little air"): the real road is nearly flat, so the hills are ours (`HILLS`, `HILLS2` in `tools/roads/us212.py`), 3 to 5 m high. Cars leave the ground from about 115 mph. The pickup gets up to about 190 ft, the muscle car 270. `ride` in the game does it, only on tracks with `jumps`: no grip, gas or brakes in the air. None are near the roadblocks, spikes or junctions, except the low one before the last roadblock.
- There is a secret way through a field (Andrew's ask). **He does not want to be told where it is**, so do not say, mark it on the map or describe it here. It is the third route in the road file (`routes`, rows from `S2` on), set by `FIELD` in the road's settings. Driven well it is worth 6 to 10 seconds. The police do not follow. It is not shown on the map in the corner.
- Damage: patrol cars take it too (`hurt` in `chase.js`): dents, smoke past half, up to 30% slower, and at 100% they are out for good. Each keeps its own dents. The pickup does them the most harm.
- Roadside: fences, hedges, walls and power poles all damage the player's car here (`side` in `tracks.js`, the last number in a `TRUNK` entry for poles). A pole at 60 mph wrecks the coupe, takes about 80% off the rally hatch and muscle car, and 50% off the pickup. Small signs, flags and cones are still only looks.
- Balance, scripted drivers over 12 random layouts each, middle time: good driver, pickup 2:25, rally hatch 2:26, coupe 2:29, muscle car 2:31. Average driver: pickup 2:32, rally hatch 2:39, muscle car 2:44, coupe 2:46. One layout can be 5 to 10 seconds quicker or slower than another. The gravel road is 15 to 25 seconds slower, with fewer police.
- `rut` in `VEH` is how much the gravel road holds back a low car. It only applies on a second route, so the other tracks never see it.
- Patrol cars are our own design with no agency's markings. Nobody is ever shown hurt.

## The first road and the game

**Where it stands:** everything is built. Unless it says otherwise, the rest of this file is about the first road. The leaderboard is the site's shared scorekeeper.

- Road: 3.62 miles, start line to summit. Real stretches of the highway at full size, moved closer together but never turned or bent, joined by short made-up connectors. In order: Ouray switchbacks, tunnel, Bear Creek Falls, gorge cliffs, snowshed, Ironton straight, first Red Mountain hairpins, Idarado hairpins, summit. The list with exact spots is `SEG` in `tools/layout.py`.
- Grades are the real ones. The altitude on screen is the survey height of that spot on the real road, so it jumps ahead at each connector. The survey puts the pass at about 11,086 ft; the summit sign says 11,018 ft, like the real sign.
- Every edge is worked out from the real land: rock wall, drop-off or open ground (`edgeAt` in the game). A drop only counts as a cliff if it keeps falling, and the Ironton flats have none.
- `road.js` is made by the scripts in `tools/`. Only needed to change the route or the land. In an empty folder: `sh fetch.sh`, `python3 fetch1m.py`, then `python3 paint.py ../road.js` (needs numpy, scipy, tifffile, matplotlib).
- Four vehicles: `VEH` holds how each one drives, `SHAPES` how it looks (all original, no real makes). The coupe is the one whose steering Andrew approved, so leave its numbers alone. The bars in the garage are worked out from `VEH` (`STATS`), so they cannot disagree with how it drives.
- Balance, clean fast test runs: coupe, rally hatch and muscle car within a second of each other, pickup about 6 seconds slower. Driven roughly, the pickup comes out ahead. Re-run after any change to `VEH`.
- For stage 3: save the vehicle with each time (`OPT.veh`), since vehicles change the driving and paint does not.
- Physics runs in fixed steps of 1/120 s and only needs steer, gas and brake, so ghosts or other cars can reuse `Car`. Paint colors only change the paint.
- Test-driver times with no falls: careful 3:07, average 2:56, near perfect 2:34 (coupe). Coupe top speed 159 mph. Re-check these after changing the road or `VEH`; any change makes old times unfair.
- Gas is a slide. Below `FULL` its height sets a speed the car holds, uphill or down (`holdSpeed`); above that it is flat out. Lifting the thumb coasts. Keyboard and automatic gas are always flat out.
- Damage runs 0 to 100% (`harm`, `HURT`). Rock walls, trees and going over the edge add to it, by how hard the hit is. It takes away power and a little grip, bends the steering, dents the bodywork (`dent`) and smokes past 45%. At 100% the car is wrecked: new car at the last checkpoint, 10 seconds added (`WRECK`).
- Checkpoints (`cps` in `tracks.js`) sit just past the hard parts: nine here, ten on the newer tracks. Going over the edge goes back to the last one passed, standing still, clock running, damage kept.
- Trees within 24 m of the road are solid (`TRUNK`). Flags, signs and posts are not.
- Stuck help: a "hold the brake to back up" hint after 1.4 s, and a tow to the last checkpoint after 6 s of crawling off the pavement (`S.off`).
- Scenery from the map: Ouray's and Idarado's real building footprints (heights, colors and roofs are made up), Bear Creek, Red Mountain Creek, the Uncompahgre, Crystal Lake, and the Idarado Mine at its mapped spot. The Ironton cabins are ours, because the real townsite is on a part of the road that was cut. Bear Creek Falls drops about 67 m, close to the real one.
- Peaks more than about 180 m from the road are drawn up to a third taller than life, with rougher ridges (`taller` in `tools/bake.py`). The road and everything beside it are not stretched.
- Sound is all made in code (section 7). Each vehicle has its own firing order in `ENG`. The tunnel echo is a generated room, faded in by road position. Andrew has approved how it sounds.
- Time trial: splits are at Bear Creek Falls, Ironton and Idarado Mine (`splits` in `tracks.js`). One best run is kept per device and track, whichever vehicle set it, with its ghost, under `best`. Change that key whenever the road or `VEH` changes.
- Leaderboard: uses the site's shared scorekeeper (see Stats in `CLAUDE.md`). `submit` sends each finished run with result `done`, its time in milliseconds, and the vehicle as `mode`. `refresh` reads the board. The game side is "shared leaderboard" in section 7.
- Ghost to race: My best (blue) or Record (pink, because gold gets lost among the aspens), set on the leaderboard screen. Split gaps follow whichever ghost the run started with (`S.vs`).
- Record ghost: the scorekeeper holds one recording per track. `syncRecord` runs each time the board loads: a phone in first place sends its own best run if the recording there is not that one, everyone else fetches it. `setRec` checks a recording before using it. The last one is kept on the phone (`REC_KEY`), so it can be raced with no connection.
- Times under 2:10 are refused (`minTime` in `games.json`). It was 2:20 until 2026-12-30, when a search for the best line in each vehicle found near-perfect runs of 2:14.61 (muscle car), 2:15.14 (coupe), 2:15.96 (rally hatch) and 2:21.29 (pickup). Nothing checks how a slower time was driven, so a made-up time of 2:10 or more would be accepted. If Nathan deletes a bad result from the database, its recording goes with it.
- The leaderboard screen lists the twenty fastest runs on a track, one line per run (`top=20`), so one driver can hold several places. Each line shows the date and time the run was saved, in the viewer's own time zone. The finish box compares the run just finished with that list. No weekly board or top speed.
- If the road or `VEH` changes enough to change run times, old times on the board stop being fair. To start a board over, give the track a new `board` and `best` in `tracks.js` and the same new id in `games.json`. The old runs then have no board, but they stay in the database until Nathan deletes them.
- Run for the State Line was started over on 2027-01-01 (Andrew), when its police became random: the board is `us212-2` now. Andrew wants the old runs, track `us212`, erased and no board kept for them. Nathan has to do that in the database: `delete from live.results where game = 'million-dollar-run' and stats->>'track' = 'us212'; delete from live.replays where game = 'million-dollar-run/us212';`. Until then they count in the totals under "Every game" on the stats page. Do not use the id `us212` for a board again.
- Turning sideways works like Propwash (`size`, `rot`, `pt`).
- Speed: sunlight and shadows are baked into the land, trees far away use simple shapes, and `watchSpeed` lowers the picture detail by itself (`LEVELS`).
- Open the page with `#test` to get `window.mdr` for automated testing.
- Credits that must stay on screen: road map © OpenStreetMap contributors (ODbL), elevation USGS 3DEP (public domain).
