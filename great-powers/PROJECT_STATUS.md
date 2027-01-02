# PROJECT STATUS — The Great Powers

Updated 2027-01-02. Branch `great-powers`. Not live yet.

## Finished
- Map: 75 provinces, 34 centers, original art and pieces, easier colors, zoom, pan, pinch, full screen
- Rules: the whole rulebook, arrangements for 2 to 6 players, standoffs, convoys, retreats, builds, civil disorder, every way to win
- Orders by tapping, saved as you go, undo and redo, warnings, hand in, make final
- Private plans with arrows, notes and sharing
- General Assembly, private talks, groups, ten kinds of proposals, counteroffers
- Computers: three levels, seven personalities, memory, talking, draws
- Clocks from 90 seconds to days, weekends off, vacation pause, missed turns, takeover, replacement players
- Turns end on time with nobody connected
- My games, second device by picture or code, recovery code, removing a device
- Turn reveal step by step, reasons for every result, history, chart, campaign replay, numbers, rematch, opening the talks if everybody agrees
- 13 playable lessons and a short rules page
- Phone layout, install as an app, notifications, quiet hours
- Listed on the Koehl Games home page, results on the stats page

## Now
Waiting for Nathan to try the test version and say yes to going live.

## To do
1. Try it on a real Android phone, with a notification
2. Merge the pull request (Nathan decides)
3. After going live: open the live address, start a solo match, and check that a second device can join
4. An evening with the cousins, then fix what comes up

## Decided
| What | Why |
|---|---|
| Own Vercel project, same Neon database in its own schemas | Same pattern as 2050, no new cost, nothing shared with its tables |
| Vercel Queues for deadlines | The only way to end a turn on the minute without polling or a new service |
| Map drawn from public-domain geography | The repo is public and the supplied map is somebody's artwork |
| Players are known by device, with one-time and recovery codes | No passwords or sign-up |
| Private matches stay off the home page list | Asked for in the brief. It overrides the site's "anyone can join" rule for this game |
| No language model | No paid services. There is one place to add it later |
| Listed as not "online" on the home page | That label adds a game to the home page's 4-letter code box. This game's codes have 6 |
| The two PDFs are not in the repo | The repo is public |

## Known limits and test results
See [docs/testing.md](docs/testing.md).

## Needed to go live
Nothing new. The database is connected for the live site too. Merging is enough.
