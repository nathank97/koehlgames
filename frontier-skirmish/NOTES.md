# Frontier Skirmish rebuild, notes

Real-time strategy in the colonial Americas for 1 to 8 armies. Being rebuilt from scratch on the `frontier-rebuild` branch.
The old game (`index.html`) stays live and untouched until Andrew approves the new one.

## Where things stand
- **Stage 1, proof test:** done, waiting for Andrew's phone and computer. Open `/frontier-skirmish/proof.html`.
- Stage 2 (Battle), stage 3 (Build-up), stage 4 (all nations, balance, sound): not started.

## Files
| File | What it does |
|---|---|
| `src/sim.js` | The battle itself: marching, volleys, reloading, hand to hand, morale. Whole numbers only |
| `src/net.js` | Keeps up to 8 devices in the same battle by sharing orders |
| `src/art.js` | Draws every soldier, horse, tree and patch of grass in code when the page opens |
| `src/view.js` | Puts the battle on the screen. Reads the battle, never changes it |
| `src/bots.js` | Simulated players, for the proof test only |
| `proof.html` | The stage 1 test page. Goes away later |
| `tests/sim.test.js` | `node frontier-skirmish/tests/sim.test.js`: same orders in, same battle out |
| `tests/weak-links/` | Real linked windows over imitated weak connections: lost packets, narrow links, dropouts |
| `tests/eight/` | Eight real browser windows in one battle, half Chrome and half Safari's engine. See the top of `eight.sh` |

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
