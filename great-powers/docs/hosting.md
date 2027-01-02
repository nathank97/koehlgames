# Hosting, cost and rollback

## What it needs
| Service | For | Status |
|---|---|---|
| Vercel, Pro plan (already had it) | pages, server, queue, daily check | project `koehlgames-great-powers` |
| Neon, Free plan (already had it) | saved matches | connected to the project for Production and Preview |
| Vercel Queues (public beta) | deadlines with nobody connected | used by the test version, working |

Minute-level clocks need the queue. A once-a-day schedule isn't used for deadlines, only to catch a lost message.

## Cost
Nothing new to subscribe to. Figures are from the pricing pages on 2027-01-02. The usage rows are estimates.

| | Allowance or price | One evening, 7 people | One match over a month, 7 people |
|---|---|---|---|
| Neon awake time | about 400 hours a month free, shared with the scoreboard and 2050 | 4–5 h | 50–140 h |
| Neon storage | 1 GB free | about 0.5 MB | about 0.5 MB |
| Vercel requests | $0.60 per million | about 20,000 (1 cent) | about 60,000 (4 cents) |
| Vercel queue | $0.60 per million operations | a few hundred | a few hundred |

Vercel's part is cents a month and comes out of the usage credit in the Pro plan.

**The real limit is Neon's awake time.** The database sleeps 5 minutes after the last request, so visits at different times add up and visits at the same time don't.

| Matches over days at the same time | Estimated awake hours a month |
|---|---|
| 1 | 50–140 |
| 5 | 150–300 |
| 10 | 250–400, close to the limit |

If the free hours run out, Neon stops the database until the next month. That also stops the scoreboard and 2050. The next step up is Neon's pay-as-you-go plan, $0.106 per compute hour, so roughly $3–$11 a month at this size. Nothing switches to it by itself.

Solo matches use the database only when a turn is played.

## Going live
1. Merge the pull request. Vercel builds the live site, and the live tables make themselves on the first visit.
2. Open https://koehlgames.vercel.app/great-powers and start a solo match.

## Going back
- **Take it off the site:** in Vercel, roll `koehlgames-great-powers` back to an earlier version, or revert the pull request. Matches stay saved.
- **Other games:** they are separate. This change only adds a line to `games.json` and three routes to `vercel.json`.
- **Data:** everything is in `live_great_powers` and `test_great_powers`. Removing the game doesn't remove them.
