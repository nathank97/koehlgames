# Rules engine, map and interpretations

## Engine
`src/lib/engine` takes a board and orders and returns the next board plus a report. It never reads a clock, the network or the order in which things were sent, so the same board and orders always give the same result.

| File | Job |
|---|---|
| `legal.ts` | what a unit may do: moves, supports, convoys, coasts |
| `core.ts` | resolves all moves together |
| `adjudicate.ts` | turns that into a report: who moved, who was beaten, what was cut, where standoffs happened |
| `game.ts` | retreats, captures, builds, removals, winning |
| `text.ts` | standard notation, plain sentences and the reason an order failed |
| `variants.ts` | the official arrangements for 2 to 6 players |

`core.ts` decides each order by asking what it depends on. When orders depend on each other in a circle it tries both answers. If only one fits, that is the result. If a ring of moves supports itself, it goes round. If a convoy undoes itself, the convoy fails.

## Map
`src/lib/map/provinces.ts` is the authority for the game: 75 provinces, 34 supply centers, which borders armies and fleets can cross, and the coasts of Spain, Bulgaria and St. Petersburg. Kiel and Constantinople let fleets through. `geometry.json` is only the drawing.

The borders were compared with the supplied map and with an independent open-source rules library, used for testing only and not included here. There were no differences.

The art is drawn from Natural Earth, which is in the public domain. The supplied map is somebody's signed artwork, so it was used to check borders and not traced.

## Where the rulebook left room
| Question | What the game does |
|---|---|
| A supporter is attacked from the province it is helping against | The support holds unless the supporter is really driven out |
| A convoy's result depends on itself | The convoy fails and the army stays |
| Several convoys depend on each other in a way that never settles | All of those convoys fail |
| An army is ordered by sea, but no chain of fleets joins the two coasts | The order is impossible. The army holds and can be supported |
| An army could go by land or by sea | By land, unless its own country's fleet is ordered to carry it on a complete route, or the player ticks "Go by sea" |
| A beaten unit's retreat | Never to the province its attacker came from, also when the attacker came by sea |
| A fleet is sent to a province with two coasts and no coast is named | If only one coast is reachable it goes there. Otherwise it holds. The screen always asks |
| Support that names a coast | It must be the right coast. Naming no coast is fine |
| Two units attack each other head on | Each one defends with all the support given to its move |
| A player doesn't name units to remove | The rulebook's order on page 15: units on supply centers go last. Among the rest, the one farthest from any center its country owns, fleets before armies, then the alphabet |
| 3 and 4 player games | One country must hold 18 centers. A turn or time limit counts all centers of a player |
| 2 player games | Starts in 1914. 24 centers per player. Italy stays closed until the coin toss late in 1914 |
| Countries nobody plays in 5 and 6 player games | They hold, anybody may support them, and they never build or remove |
