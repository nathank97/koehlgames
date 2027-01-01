# Frontier Skirmish rebuild, notes

Real-time strategy in the colonial Americas for 1 to 8 armies. Being rebuilt from scratch on the `frontier-rebuild` branch.
The old game stays live on `main`, untouched, until Andrew approves the new one. On this branch `index.html` is the new game.

## Where things stand
- **Stage 1, proof test:** done and accepted. `proof.html` now only points to the game.
- **Stage 2, Battle:** done. British, Spanish, Iroquois and Aztec, computer players, both control layouts, online play.
- **Added at Andrew's request (2026-12-31, build 7):** clearer deaths (the blood went again in build 10), army sizes chosen by the players, land and map size chosen by the host.
- **Stage 3, Build-up:** done, being tried out by Andrew (build 12).
- Stage 4 (the other four nations, balance, sound): not started.

## Files
| File | What it does |
|---|---|
| `src/data.js` | Every number about troops, nations and army mixes. Balance happens here |
| `src/sim.js` | The battle itself: marching, volleys, cannons, hand to hand, morale, woods, rivers. Whole numbers only |
| `src/ai.js` | The computer players. Runs inside the battle on every device, so the same strict rules apply |
| `src/town.js` | Build-up: peasants and jobs, buildings, training, upgrades, storming, score and clock. Runs inside `sim.js`, same strict rules |
| `src/mayor.js` | The computer players in Build-up: what to build and train, when to attack. Uses `ai.js` for the fighting |
| `src/net.js` | Keeps up to 8 devices in the same battle by sharing orders |
| `src/art.js` | Draws every soldier, horse, tree and patch of grass in code |
| `src/view.js` | Puts the battle on the screen. Reads the battle, never changes it |
| `src/hud.js` | Buttons, cards, touch, mouse and keyboard |
| `src/townhud.js` | Build-up's strip of goods, the panel for buildings and peasants, choosing where to build |
| `src/game.js` | Menus, setup, joining, changing hosts, results, stats |
| `fonts/` | IM Fell Double Pica, under the Open Font License |

## Tests
Run from the repo's top folder. The browser ones say at the top what they need.
| Test | What it checks |
|---|---|
| `node frontier-skirmish/tests/sim.test.js` | Same orders in, same battle out. Run after any change to `sim.js`, `ai.js` or `data.js` |
| `node frontier-skirmish/tests/town.test.js` | The same for Build-up, with wild orders. Also score, clock, teams, and who is out. Run after any change to `town.js`, `mayor.js`, `sim.js` or `data.js` |
| `node frontier-skirmish/tests/duel.js 160 2` | Computer against computer: win rates and length |
| `tests/controls.js` | Real touches, mouse and keys |
| `tests/town-controls.js` | Build-up through the real buttons, as a computer, a phone and a small phone |
| `tests/orders.js` | Trading, patrol, guard and hold fire through the real buttons, on three screens |
| `tests/saving.js` | A battle against the computer is saved and goes on exactly where it stopped |
| `tests/online.js` | Setup, joining a running match, dropping out, the host's phone locking, results. `BUILD=1` does it in Build-up |
| `tests/weak-links/` | Linked windows over imitated phone connections, dropouts and changing networks (`dropout.js`, `flap.js`), a second connection next to a good one (`second.js`), orders given meanwhile (`orders.js`), switching tabs and sleeping (`leave.js`) |
| `tests/eight/` | Eight browser windows in one battle, half Chrome and half Safari's engine. `EXTRA='build=1&men=400'` plays Build-up |

## Rules that must not be broken
1. **Nothing in `sim.js` may use `Math.sin`, `Math.cos`, `Math.atan2`, `Math.random`, the clock, or fractions that get stored.** Browsers can differ in the last digit, and one digit is enough to split a match in two. Use the tables and `rnd()` in that file.
2. The battle changes only inside `step(orders)`. Anything that is only for looks (smoke, which frame a man is on) lives in `view.js`.
3. New numbers about soldiers or formations go in the `ALL` list in `sim.js`, or they will not be compared or repaired.
4. Raise `VERSION` in `sim.js` whenever a rule changes, so two devices with different rules refuse to play together.

## How online play works
- The host is a timekeeper. Ten times a second it sends a numbered turn with everyone's orders. Each device works out the rest.
- A slow device holds up nobody. It falls behind, then catches up.
- Once a second each device sends a checksum. If one differs, the host sends it the whole battle (about 45 KB, in pieces). Joining late works the same way.
- Each device plays just late enough that 9 in 10 turns have already arrived.
- **The fast lane.** The shared room delivers strictly in order, so one lost packet holds up everything behind it. `net.js` opens a second, looser channel on the same connection and repeats whatever was not confirmed. The room is the fallback. Keep it small: when too much went through a narrow phone link, the guest fell behind and never caught up.
- A device that has been silent for 5 seconds loses its army to the host, and gets it back when it is heard again.
- **Seats belong to a page, not a connection.** Each page has its own tag, so somebody who reloads or reconnects gets the same army back.
- **When the host is gone** (6 seconds of silence), the others meet in a new room whose code everybody can work out from the old one. The first in line opens it and carries on from its own copy of the battle. If the old host wakes up, it finds that room and gets its army back.
- **When the connection broke, but everybody is still there** (a phone going from Wi-Fi to cellular: every old link stays dead), the guest knocks on the same room over fresh connections after 2 quiet seconds, long before anybody takes over (`reconnect` and `seek` in `game.js`). A device that did take over but sits there alone keeps looking into the old room and goes back (`lookBack`). An old host without guests looks for the new room (`amIReplaced`).
- Orders the host never confirmed are given again after reconnecting. The readings carry on too.
- **A device can have two connections at once.** When a phone changes networks, its line to the matchmaking service is often cut again a moment later. `shared/koehl-room.js` then opens a second connection and leaves the first one open. So both sides use the connection they last heard something on, and every device keeps saying who it is.
- A device that gets no further while joining for 7 seconds starts over on a fresh connection. It can never wait forever.
- A device asks for the whole battle once at a time, and only the newest answer counts. Two answers at once used to cancel each other out for 8 seconds.
- **Soldiers are drawn in small bites** (`bake` in `art.js`, `ahead` in `view.js`), while the phone is still connecting or in a menu.
- A match against the computer opens a room through `shared/koehl-live.js`, so friends can drop in and take over a computer army. It can be paused until somebody does.

## Stage 1 results (2026-12-29)
Eight simulated players, four Chrome and four Safari-engine (WebKitGTK) windows, about 110 ms round trip with uneven delays, fallen men replaced so the field stayed full.

| Soldiers | Length | Checks across all 8 | Mismatches | Orders take effect |
|---|---|---|---|---|
| 1,600 | 10 min | 631 | 1, planted on purpose, repaired by the next check | 0.20 s typical |
| 3,200 | 10 min | 630 | 1, planted on purpose, repaired by the next check | 0.20 s typical |

- Processor work with the whole field on screen, slowed 6 times to act like an old phone: 1,600 men use about 23% of a 60-a-second frame, 3,200 about 31%.
- Real frame rates (Andrew's devices): Android phone 60 at 1,600, 2,400 and 3,200, full quality. Windows computer 209 to 230.
- First real link between his phone and computer failed: orders took 1.3 to 6 s and the computer stopped at step 339. Imitating a weak link gave the same result. Fixed with the fast lane, half-size joins and sending the oldest missing turns first.

| Imitated link | Before: order delay typical / worst | After |
|---|---|---|
| Phone-like: 220 ms round trip, 1% lost | 0.49 / 1.65 s | 0.30 / 0.31 s |
| 120 kilobits a second, 2 to 3% lost | stopped for good | 0.40 / 0.48 s |
| 5 to 8% lost | 0.95 / 1.89 s, or never joined | 0.38 / 0.54 s |

Eight linked Chrome windows, the host and three guests on the phone-like link: 10 minutes, 608 of 608 checks matched, orders 0.30 s (0.50 s when both ends were on the poor link).

## Stage 2 results (2026-12-29)
- Eight players, half Chrome and half Safari's engine, everybody giving orders, 10 minutes: 638 checks across all eight, 636 equal. The other 2 were the fault planted on purpose, repaired within 2 seconds.
- Eight linked Chrome windows, four of them on phone-like connections, 4 minutes: 241 of 241 equal. Orders take 0.33 s when one end is on the phone-like link, 0.55 s when both are.
- The host's phone locks: another device carries on after about 13 seconds.
- Processor work with 8 armies on screen, slowed 6 times to act like an old phone: 2 ms a picture, 2.4 ms a battle step.
- Not tested: a real iPhone, and this stage on a real cellular connection.

Computer against computer, Normal. A fair share is 50% of two, 25% of four, 12.5% of eight:
| Armies | Middle length | British | Spanish | Iroquois | Aztec |
|---|---|---|---|---|---|
| 2 (160 matches) | 5.3 min | 44% | 50% | 48% | 57% |
| 4 (64) | 6.8 min | 39% | 22% | 16% | 22% |
| 8 (48) | 8.0 min | 15% | 26% | 1% | 7% |

- For stage 4: with 8 armies the Iroquois hardly ever win. Making them less patient did not help. About 1 match in 100 between computers does not finish in 20 minutes.
- Each nation in a match takes about 40 MB of graphics memory. Eight nations at once in stage 4 needs a look at phone memory.
- Easy beat Normal in 24 of 96, Normal beat Hard in 37 of 96, Easy beat Hard in 22 of 96.

## Stage 2, build 2 (2026-12-29), after Andrew's first try-out on phone and computer
His readings: phone 60 pictures a second, computer 160, 39 of 39 checks equal, one order at 0.24 s. The phone was the host and changed networks twice: 13 s each time until both were together again, and orders the computer gave meanwhile were lost. Joining froze the phone for 2.5 s.
- Changing networks, phone as host or as guest, on imitated links: together again 3 to 7 s after the network is back. With a 3 s gap, 6 to 8 s in all (20 of 20 runs), where it took 13.
- Joining, slowed 4 times and without a graphics chip: longest standstill 1.1 s, was 12.4 s. On a real phone: not measured yet.
- The readings now say which network the phone is on (Android only), how many orders were counted, and which build this is.

## Stage 2, build 3 (2026-12-30), after the second try-out
Andrew's readings: orders 0.13 s on both devices, 60 and 232 pictures a second, 178 of 178 checks equal. But after two of his four switches from Wi-Fi to cellular the phone said "reconnected" and never got the battle: it stood still for 2 minutes and for the last 3. Cause: the second connection described above. The fast lane sent on one connection and listened on the other, so the host kept sending the same 8 pieces.
- `second.js` on build 2: stood still for 10.7 s, 5.1 s, then for good at the third change. On build 3: 3 to 4 s with the phone as guest (10 of 10), 5 to 7 s with the phone as host, never for good.
- Also fixed: after a quick change a phone could come back to a different army.

## Stage 2, build 4 (2026-12-30)
Andrew's laptop could not join the phone at all. The phone saw three tries of about 40 seconds, and no route between the two was ever found. What build 4 did about it:
- `index.html` gives the shared room two servers that tell a device how others can reach it (Google and Cloudflare). The shared room has only Google's. Both relays are PeerJS's public ones. Whether those still work could not be checked from here.
- A failed join says what to try, and the start screen can copy test readings. `tries` in the readings shows for every try what kinds of addresses each side had (`host` same network, `srflx` found from outside, `relay` through a helper), never the addresses themselves, and `sameNetwork`.

**What it was** (readings from build 4): the Wi-Fi he was on keeps its devices apart. Both had `srflx` addresses and `sameNetwork: true`, and no try got through. It worked within 8 s when the phone went to cellular, failed again when it went back to that Wi-Fi, and worked 3 s after the next switch to cellular. 136 of 136 checks equal, orders 0.16 and 0.24 s, no freeze.

**There is no working relay.** Not one try on either device got a `relay` address: both of PeerJS's public relays answered with error 701 (cannot be reached), on that Wi-Fi and on cellular. So on any network like this, no online game on the hub can connect two devices. That needs a relay of our own, with a small file in `api/` that hands out short-lived passwords. It is Nathan's call; Andrew has the message for him.

Build 5: a failed join on such a network now says to switch one device to cellular.

## Stage 2, build 6 (2026-12-30): the relay
Nathan put a relay of our own on `main` (`shared/koehl-relay.js`, `api/relay.js`, Cloudflare). Merged into this branch. `index.html` no longer lists PeerJS's two dead relays, only the two servers that say how a device can be reached; the shared code adds the relay.
- Tested with nothing but a relay to connect through, handed out the way the live site does it (`HUB=1` before any test in `tests/weak-links/`): joining, playing and ten network changes all work, 3 s standstill for a guest and 5 to 6 s for a host.
- In the readings, `"path":"relay"` means the relay is in use, `"direct"` means it was not needed.
- Not tested from here: Cloudflare's relay itself, because this machine can only reach web pages. Andrew tries it on the Wi-Fi that keeps devices apart.

## Stage 2, build 7 (2026-12-31): deaths, army sizes, land
Andrew asked for these after playing build 6.
- **Deaths.** Men cut down drop where they stand, men who are shot are knocked over with blood behind them, cannons throw men and pieces. Bodies and blood stay. Only `view.js` and `art.js` know about it; the battle just says how a man died in its events, which are not compared. `LEVELS` in `view.js` sets how much a slower device keeps.
- **Army sizes.** Every army has its own number of soldiers, 10 or more (`men`, 0 = recommended). The recommended sizes add up to about 1,600, as before. All armies together stay at or under `MOST` = 3,200, the number stage 1 proved. This took the place of the +25 to +100% handicap. The host sets anybody's, a guest only their own, and the host's device enforces the limit.
- **Land:** Countryside (hills, woods, sometimes a river), Open plains, Mountains (nobody can climb them, passes in between are at least 290 pixels wide) and Coast (the sea along one side, only to look at and be stopped by until there are ships). **Map size:** Small 3,200, Medium 4,224, Large 5,632, Huge 7,168 pixels wide, or recommended for the number of armies. All of it grows from the seed, in whole numbers. Build-up will use the same maps, plus how much there is to mine.
- `peaks` are circles, so walking around them is simple geometry (`around` and `keep` in `sim.js`). A formation goes around on its own.
- Fixed on the way: where a river ran steeply, a formation could wait forever at a bridge (1 in 100 matches on normal maps, 1 in 3 on huge ones). Two Iroquois computers could hide from each other forever. A last runaway could get stuck at the edge of the field.

Checks: 2,543 of 2,543 the same in Safari's engine and in Node over all four lands. Eight players, half Chrome and half Safari's engine, 3,200 soldiers, mountains, the biggest map, 7 minutes: 401 of 403 equal, the other 2 were the planted fault. Work with 3,200 soldiers, slowed 6 times to act like an old phone: 2.3 ms a picture, 6 ms a battle step (of 100). Not yet seen on Andrew's phone.

Computer against computer, Normal, recommended sizes and countryside. None of more than 800 matches on normal maps was still going after 20 minutes:
| Armies | Middle length | British | Spanish | Iroquois | Aztec |
|---|---|---|---|---|---|
| 2 (160 matches) | 5.2 min | 45% | 60% | 40% | 55% |
| 4 (96) | 6.3 min | 20% | 16% | 36% | 28% |
| 8 (64) | 8.2 min | 2% | 7% | 23% | 17% |

- On the biggest map battles take 6 to 8 minutes with 2 armies and 10 to 15 with 8.
- For stage 4: now that Iroquois computers no longer wait forever, they do best in big free-for-alls and the British worst.

## Stage 2, build 8 (2026-12-31): a wider view
Andrew's phone on build 7: 60 pictures a second at full quality with 3,152 soldiers, 1.7 ms a battle step. He asked to zoom out further.
- The view now zooms out until the whole width of the field fits on the screen (`lim` in `hud.js`). Before, a phone stopped at about a third of the huge map.
- With the whole huge map in view, 3,152 soldiers and all its trees, slowed 6 times: 7.4 ms a picture (2.3 before, closer in).
- Also fixed: on the two biggest map sizes trees did not turn see-through above soldiers, and mountains on high ground looked flat.

## Stage 3, build 9 (2027-01-01): Build-up
- **Setup.** Battle or Build-up at the top. The host picks the length (Short 15, Normal 30, Long 60 minutes), how much there is to mine (Little, Normal, Plenty), land, map size, and the most people each town can have (60 or more, 3,200 together, recommended 1,600 split evenly). A computer player can get 50, 100 or 200% extra goods at the start.
- **Everything scales with a town's limit** (`scaled` in `data.js`, 400 people is the base): costs, work, workers per building, room, formation size. So a town of 100 plays like one of 800. The length changes the pace of births, gathering, building and training (`q`), not of marching and fighting.
- **Peasants** who do the same job at the same place are counted together as a gang, an ordinary formation slot, the first 32 of every army. Since build 10 orders name single peasants, and players never see a gang. `useful` in `town.js` finds work where hands are missing. New peasants go there, or where the player says.
- **Buildings** hold people (`inb`), who shoot from the windows. Attackers who reach the door fight the ones inside; when nobody is left inside, it changes hands and half its cost counts for the new owner. Cannons shoot it down. Anything near the enemy can be defended by peasants.
- **Out** means no buildings and no peasants. When time is up, the best score wins: people at what they cost to train, half of the enemies defeated, half of the buildings. Teams add up. An equal score is a draw.
- **Unexplored land** is only drawn dark (`fog` in `view.js`); what a player may see of moving enemies follows the same rule as in Battle. Computer players use only what their own people have seen.
- The town pictures add one sheet per mix of nations (about 0.5 s of drawing, in small bites), not one per nation.

Checks: 9,743 of 9,743 equal between Node and Safari's engine (2,543 in Battle, 7,200 in Build-up). Eight players, half Chrome and half Safari's engine, 400 people each (3,200), 8 minutes, everybody giving orders: 462 of 464 equal, the other 2 were the planted fault. Orders 0.20 s, 1.25 KB a second. Joining late sends 50 to 85 KB. Work with 8 towns, slowed 6 times to act like an old phone: 3.5 ms a picture, 4.6 with the whole field in view, 2.7 ms a battle step (of 100). Not yet seen on Andrew's devices.

Computer against computer, Normal, countryside, recommended limits:
| Armies, length | Matches | Ended by the clock | British | Spanish | Iroquois | Aztec |
|---|---|---|---|---|---|---|
| 2, Short | 96 | all | 44% | 71% | 52% | 33% |
| 4, Short | 48 | all | 27% | 40% | 23% | 10% |
| 8, Short | 24 | all | 17% | 19% | 13% | 2% |
| 2, Normal | 48 | 28 | 29% | 79% | 50% | 42% |
| 4, Normal | 24 | all | 17% | 42% | 33% | 8% |
| 2, Long | 16 | 1 | 63% | 88% | 38% | 13% |

For stage 4:
- The Spanish are too strong in Build-up and the Aztec too weak.
- Hard is hardly stronger than Normal (15 of 24 on Short, 12 of 24 on Normal). Easy is clearly weaker than both.
- Towns are half full after 5 minutes on Short, 9 on Normal, 17 on Long.

## Stage 3, build 10 (2027-01-01), after Andrew's first look at Build-up
- **Peasants are single workers.** Orders carry the people they are for, 30 to a number (`pack` in `town.js`). A tap picks one, twice picks everybody in view with the same work, a box picks who is in it, and "5 more" adds the nearest. Idle peasants stroll around the town hall. Everybody has his own tree.
- **Mines start with room for 5**, whatever the size of the army, as in the original. Three enlargements add 5 each (`MINERS`, `BIGGER` in `data.js`). In armies over 333 people each miner brings up more (`dig`), so a mine still matters there.
- **Fields wear down.** 12 patches around the mill. A patch gives a few harvests (`sheaves`), lies bare, and is ripe again after 70 seconds (`GROWN`). Fully staffed fields run short; about two thirds of the places is what a field can feed for good.
- **Houses and the town hall** make peasants nonstop, not at all, or so many (`MAKE`). They keep three meals for everybody in store before making another one.
- **No blood and no body parts**, in both types of battle. The fallen lie sprawled with a soft shadow, cannons still throw men, some drop their musket.
- **Cannons reach 1,300 (British) and 1,250 pixels (Spanish)**, before 680 and 660. Muskets reach 370 to 390. Far shots scatter more. A gun that fires shows itself to the army it fires at.

Checks: 9,794 of 9,794 equal between Node and Safari's engine (2,594 in Battle, 7,200 in Build-up). Eight players, half Chrome and half Safari's engine, 3,200 people, 5 minutes: 310 of 312 equal, the other 2 were the planted fault. Controls on a computer, a phone and a small phone, and online play: all passed.

Computer against computer, Normal, countryside, recommended sizes:
| Type, armies | Matches | British | Spanish | Iroquois | Aztec |
|---|---|---|---|---|---|
| Battle, 2 | 160 | 50% | 40% | 53% | 57% |
| Battle, 4 | 64 | 14% | 20% | 39% | 27% |
| Build-up Short, 2 | 48 | 54% | 50% | 67% | 29% |
| Build-up Short, 4 | 32 | 44% | 22% | 34% | 0% |
| Build-up Normal, 2 | 24 | 57% | 57% | 40% | 40% |

Hard beat Normal in 11 of 16 on Short, before the food reserve went in. For stage 4: the Aztec are still too weak in Build-up.

## Stage 3, build 11 (2027-01-01), after Andrew's first match in Build-up
- **Peasants wait for orders.** New ones stand around the town hall, and those whose work is finished stand in front of the building (`freed` in `town.js`). Only an order puts them to work; woodcutters go on to the next wood by themselves. Training and building take people who stand around, never workers. "Where needed" is still a choice, for the people picked or for all new ones. A computer's peasants find work as before (`brain`).
- **No formation buttons for peasants.** A box or a tap in `hud.js` can only pick soldiers; peasants belong to `townhud.js`.
- **Training one by one.** A fort or stable keeps a list of how many of each kind it should still make (`bwant`, -1 = nonstop): buttons for 1, 5, nonstop and stop. Each soldier is paid for when he puts on his coat. He joins the formation of his kind nearby until it is full (`company`), then a new one starts. The officer, drummer and flag bearer come once there are 6, 9 and 12 soldiers. **Join** makes one formation out of several of the same kind (130 at most).
- **Twenty new kinds of soldiers**, marked `more` in `data.js`: only in Build-up, not in Battle's ready-made armies. Nine can be trained from the start, eleven have to be learned. Their pictures are in `MORE` in `art.js`, two nations to a sheet. A match starts before these are drawn; until then they look like their countrymen (`pack` in `view.js`).
- **The government house** (kind 7, a different building for every nation) sells three levels of Weapons, Drill, Farming, Woodcutting and Mining, and teaches the new kinds. Town hall and fort no longer sell anything.
- **Fields** have 24 patches with 8 harvests each (12 with 6 before) and 16 places. About half of a fully staffed field is ripe at any time.
- **Everybody out** sends peasants back to the work they did before they went inside (`pold`, `back`).
- **Computers** train in batches, join what is left of their formations, build the government house and use it. Easy lets its town grow about half as fast.

Checks: 9,788 of 9,788 equal between Node and Safari's engine (2,594 in Battle, 7,194 in Build-up). Eight players, half Chrome and half Safari's engine, 3,200 people, 5 minutes: 281 of 283 equal, the other 2 were the planted fault. Controls on a computer, a phone and a small phone, and online play in both types of battle: all passed. Work with 8 towns is the same as in build 10.

Computer against computer, Normal, countryside, recommended sizes:
| Build-up | Matches | British | Spanish | Iroquois | Aztec |
|---|---|---|---|---|---|
| Short, 2 armies | 48 | 58% | 50% | 45% | 46% |
| Short, 4 armies | 64 | 24% | 48% | 11% | 17% |
| Normal, 2 armies | 24 | 64% | 43% | 45% | 29% |

Hard beat Normal in 8 of 12 on Short, with 1.7 times its score. For stage 4: with four armies the Spanish win too often and the Iroquois too rarely. Graphics memory: a Build-up match with four nations uses 8 sheets of about 22 MB, two more than before; eight nations would need 14.

## Stage 3, build 12 (2027-01-01): four things from the original
Andrew asked what the original has that ours lacks, and picked these to add before stage 4. Left for later: healers and experience (both change who wins, so balance first), ships and campaigns.
- **Trading post** (kind 8). Swaps one good for another (`swap` in `town.js`). `VALUE` in `data.js` says what goods are worth against each other, `FEE` is the 30% it keeps. Every hundred sold (for a town of 400) makes that good 3% cheaper and the other 3% dearer, and prices come back by themselves (`rate`). A big swap is worked out bit by bit, so it is never better than many small ones. Computers sell what they have over 1,600 of for what they have under 260 of.
- **Storehouse** (kind 9). Takes in wood, like the town hall and mills (`takes`). Cheap and small. Computers build one when the nearest trees are far from home.
- **Patrol, Guard, Hold fire**, in both types of battle (`fplan`, `fquiet` in `sim.js`). Patrol swaps its two ends each time it arrives. A guard keeps a place next to a formation or a building and goes for whoever comes within about 320 pixels of it. Two formations cannot guard each other, because they would walk off together. Any march, attack or stop ends a patrol or a guard. An attack or charge ends Hold fire. When the computer takes over an army, or gives it back, all three are cleared. On narrow screens they are behind More.
- **Solo battles are saved** on the device (`SAVE` in `game.js`, localStorage, 75 to 170 KB): every 15 seconds, when paused, when the page is hidden or closed. One at a time, and only battles that began without a room. It uses the same `save` and `load` as joining late, so it goes on exactly where it stopped. When a friend joins, the save goes away, because the battle then goes on without this device. A save from another `VERSION` cannot be opened and is put away with a message.
- A player's houses now keep 90 seconds of food in store before making another peasant (computers 30), because peasants who stand around eat too.
- A tap on a building with people in front of it picks the building.

Checks: 9,794 of 9,794 equal between Node and Safari's engine. Eight players, half Chrome and half Safari's engine, 3,200 people, 5 minutes: 282 of 284 equal, the other 2 were the planted fault. All controls, saving and online tests passed.

Computer against computer, Normal, countryside: 2 armies Short (32 matches) 63/44/44/50%, 4 armies Short (24) 42/46/4/8%, British/Spanish/Iroquois/Aztec. With four armies the two European nations now win far too often: the first thing to fix in stage 4. Hard beat Normal in 6 of 8.
