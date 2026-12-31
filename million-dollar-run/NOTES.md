# Million Dollar Run notes

3D time trial on US 550, Ouray to Red Mountain Pass, by Andrew. One HTML file (`index.html`), the 3D engine (`three.module.min.js`, three.js 0.170, MIT, same copy as Propwash) and the road and land (`road.js`). No build step, no accounts, no keys.

**Where it stands:** all three stages are built (road and driving; scenery, sound and the time trial; shared leaderboard). The leaderboard is the site's shared scorekeeper.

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
- Nine checkpoints (`CPS`), just past the hard parts. Going over the edge goes back to the last one passed, standing still, clock running, damage kept.
- Trees within 24 m of the road are solid (`TRUNK`). Flags, signs and posts are not.
- Stuck help: a "hold the brake to back up" hint after 1.4 s, and a tow to the last checkpoint after 6 s of crawling off the pavement (`S.off`).
- Scenery from the map: Ouray's and Idarado's real building footprints (heights, colors and roofs are made up), Bear Creek, Red Mountain Creek, the Uncompahgre, Crystal Lake, and the Idarado Mine at its mapped spot. The Ironton cabins are ours, because the real townsite is on a part of the road that was cut. Bear Creek Falls drops about 67 m, close to the real one.
- Peaks more than about 180 m from the road are drawn up to a third taller than life, with rougher ridges (`taller` in `tools/bake.py`). The road and everything beside it are not stretched.
- Sound is all made in code (section 7). Each vehicle has its own firing order in `ENG`. The tunnel echo is a generated room, faded in by road position. Andrew has approved how it sounds.
- Time trial: splits are at Bear Creek Falls, Ironton and Idarado Mine (`SPLITS`). One best run is kept per device, whichever vehicle set it, with its ghost, under `BEST_KEY`. Change that key whenever the road or `VEH` changes.
- Leaderboard: uses the site's shared scorekeeper (see Stats in `CLAUDE.md`). `submit` sends each finished run with result `done`, its time in milliseconds, and the vehicle as `mode`. `refresh` reads the board. The game side is "shared leaderboard" in section 7.
- Ghost to race: My best (blue) or Record (pink, because gold gets lost among the aspens), set on the leaderboard screen. Split gaps follow whichever ghost the run started with (`S.vs`).
- Record ghost: the scorekeeper holds one recording per game. `syncRecord` runs each time the board loads: a phone in first place sends its own best run if the recording there is not that one, everyone else fetches it. `setRec` checks a recording before using it. The last one is kept on the phone (`REC_KEY`), so it can be raced with no connection.
- Times under 2:10 are refused (`minTime` in `games.json`). It was 2:20 until 2026-12-30, when a search for the best line in each vehicle found near-perfect runs of 2:14.61 (muscle car), 2:15.14 (coupe), 2:15.96 (rally hatch) and 2:21.29 (pickup). Nothing checks how a slower time was driven, so a made-up time of 2:10 or more would be accepted. If Nathan deletes a bad result from the database, its recording goes with it.
- The leaderboard screen lists the ten fastest runs, one line per run (`top=10`), so one driver can hold several places. Each line shows the date and time the run was saved, in the viewer's own time zone. The finish box compares the run just finished with that list. No weekly board or top speed.
- If the road or `VEH` changes enough to change run times, old times on the board stop being fair. Tell Nathan, because clearing them is a scorekeeper job.
- Turning sideways works like Propwash (`size`, `rot`, `pt`).
- Speed: sunlight and shadows are baked into the land, trees far away use simple shapes, and `watchSpeed` lowers the picture detail by itself (`LEVELS`).
- Open the page with `#test` to get `window.mdr` for automated testing.
- Credits that must stay on screen: road map © OpenStreetMap contributors (ODbL), elevation USGS 3DEP (public domain).
