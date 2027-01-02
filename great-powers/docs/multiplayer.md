# Multiplayer, saving and clocks

## One rule
The server owns the match. A browser only sends what its player wants to do. The server checks who is asking, checks the rules, saves, and sends back what that player may see.

## Tables
| Table | Holds |
|---|---|
| `players`, `devices`, `links` | people, their signed-in devices, one-time codes |
| `games` | settings, the public board, phase, deadline, version number |
| `members`, `seats` | who is in the match, and who or what runs each country |
| `orders` | secret orders, one row per country per phase |
| `history` | the full report of every finished phase |
| `convs`, `msgs`, `reads` | conversations, messages and proposals, what was read |
| `memory` | what each computer country remembers |
| `plans`, `votes`, `settings` | private plans, votes, notification keys |

## Changing a match safely
Every change to a match is one database statement that names the version it was based on. If somebody else got there first, nothing is written and the work is done again on the newer match. So a turn can't be resolved twice, however many people arrive at once, and a failure halfway leaves the match as it was.

## Clocks
- Times are kept in UTC and shown in each player's own time zone.
- Each deadline puts one delayed message in the Vercel queue `great-powers-wake`. It calls the match back at that moment, whoever is or isn't connected. Waits over 6 days are passed along in steps.
- If a message is lost, the next visit does the same work. A daily check catches the rest.
- With weekends off, Saturday and Sunday in the host's time zone don't count. Turns are counted in real elapsed hours, so a clock change never shortens one.
- After an outage the next turn gets its full time. Nobody loses several turns at once.
- A vacation pause stops the clock when every surviving player agrees, and keeps the time that was left.
- Talks close when the final writing window opens, unless a house rule says otherwise. If everybody is final, the turn ends early.

## Missed turns
| Setting | What happens |
|---|---|
| Missed turn | The saved draft is used, or the units hold |
| Computer steps in | After 1, 2 or 3 missed turns, or never. The player takes command back with one tap |
| Replacement player | If the match allows it and the others agree, a one-time seat code puts a new person in. Earlier private talks stay hidden from them |

The host leaving changes nothing once a match has started.

## Coming back, on any device
A device is recognized by a long random token in a cookie that page scripts can't read. The database keeps only its fingerprint.

- **Another device:** My devices → Show a one-time code. Scan the picture or type the code on the other device. It works once, for 10 minutes.
- **After clearing the browser or losing the phone:** the recovery code. It is shown once. Making a new one cancels the old one.
- **A lost device:** remove it in the same list.

A room code only lets somebody join a lobby. It never gives access to a seat. Codes sit behind the `#` of a link, so they never reach a server log, and they are wiped from the address bar at once.

To use this in 2050 Supremacy later, `src/lib/server/auth.ts` and the three tables are all it needs. That would be a separate change.

## Keeping up to date
An open page asks for changes every 3 to 25 seconds, faster while people are talking, and gets only what changed. It stops when the page is hidden or untouched for 10 minutes. A solo game never asks.
