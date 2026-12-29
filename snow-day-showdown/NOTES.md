# Snow Day Showdown notes

Snowball fight in the spirit of the late-90s browser classics, with its own name, art and sound. One HTML file (`index.html`) plus `room.js`. No build step, accounts or keys.

- Controls (`ctrl`): one thumb slides the picked kid, the other side of the screen charges and throws, tap a kid to switch. Right thumb, left thumb, or `o` for the original one-touch way. Mouse: drag a kid to move, hold on open snow (or right button, or space) to charge. Keyboard: 1 to 3 pick a kid, arrows move, space throws.
- Three hits lays a kid out flat with their hat, scarf, mittens and boots scattered (`flatOut`). The snowsuit stays on.
- Power-ups (`GOODS`, `KIND`, `dropGoods`, `takeGood`): land at the same spot on every side, one squad weapon at a time, off switch in the game options. The host decides pickups and sends weapons and items with every position update.
- Sniper slingshot: 3 shots, flies nearly flat to the crosshairs (`snipe`, `scope`, `aimBy`). Unsteady shots stray by up to `WILD`; moving the kid unsteadies them. Everyone sees a dashed line from a kid who is lining one up.
- Sounds are made in code (`SFX`), no files.
- Modes (`cfg.mode`): `coop` (levels of 3, 5, 7, 9, 12, 12 computer kids, then bonus levels), `teams` (1 on 1 or 2 on 2), `ffa` (four corners). All three work solo or online, up to 4 people. The computer fills empty spots.
- Rules live between `SIM-START` and `SIM-END` with no page code, so they can be run in Node to check balance. Settings near the top: `CHARGE`, `MAXHP`, `STUN`, `LIMIT`, `WAVES`, `SKILL`.
- Everyone sees their own side at the bottom right. The field is mirrored per player (`FLIP`, `vis`).
- Online: the host runs the computer kids and the score. Each player moves their own kids and decides hits on them, so dodging has no lag. If someone drops for 3 seconds the computer plays for them until they return.
- Dropping in (`openDoor`, `dropIn`, `gSeat`): whoever shows up during a fight gets a computer squad, or three more kids on the players' side in `coop`. A fight against the computer opens a room in the background and becomes a hosted one (`live`) when somebody joins.
- `room.js` is a copy of Propwash's room code. The shared one has the same slow-join fix since 2026-12-28.
- Phones held upright: the field turns sideways by itself.
