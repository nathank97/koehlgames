# NOTES — The Great Powers

Read this first. What is finished, open and decided is in [PROJECT_STATUS.md](PROJECT_STATUS.md).

## What it is
An online board game of diplomacy and war in Europe, 1901, for 1 to 7 people. Players talk in private, write secret orders, and all orders are opened at once. Computers run any country nobody picks. A match can take one evening or several weeks.

## How it's set up
- **Code:** the `great-powers/` folder of GitHub `nathank97/koehlgames` (public). Run every command in this folder.
- **Hosting:** its own Vercel project, `koehlgames-great-powers`, with this folder as its root. The Koehl Games site passes `/great-powers` through to it (`rewrites` in the main `vercel.json`).
- **Web address prefix:** `basePath` is `/great-powers`. Next.js adds it to pages and links, not to `fetch()`. Use `get` and `post` from `src/lib/client/api.ts`.
- **When it deploys:** the live site on a push to `main` that changes this folder, a test version on every other branch. Matches in progress survive a deploy.
- **Database:** the existing Neon database, in this game's own schemas: `live_great_powers` for the live site, `test_great_powers` for everything else. The tables make themselves. `src/lib/server/db.ts` is the only file that connects.
- **Clock:** a delayed message in a Vercel queue wakes the game at each deadline. Nothing polls. See [docs/multiplayer.md](docs/multiplayer.md).
- **Stack:** Next.js 16, React 19, TypeScript, plain CSS in `src/app/globals.css`, Vitest.

## Commands
| Command | What it does |
|---|---|
| `npm install` | `.npmrc` already holds the setting it needs |
| `npm test` | every automated test, on an in-memory Postgres |
| `GP_TEST_PG=postgres://… npx vitest run tests/server.test.ts` | the same online tests on a real Postgres (it empties `test_great_powers` there first) |
| `npm run sim -- 20 hard 1915` | 20 games between computers, with a summary |
| `npm run dev` | the game on this machine; needs `DATABASE_URL` |
| `<test version>/great-powers/api/selftest?run` | checks the real hosting; the live site answers 404 |

## Where things are
| Folder | What's in it |
|---|---|
| `src/lib/map` | provinces, borders, coasts, and the drawn shapes |
| `src/lib/engine` | the rules. No database, no clock, no screen |
| `src/lib/ai` | the computer countries |
| `src/lib/diplomacy` | proposals |
| `src/lib/game` | match settings, deadlines, lessons, shared types |
| `src/lib/server` | saving, signing in, resolving turns, talking, notifications |
| `src/lib/client`, `src/components` | the screens |
| `scripts/map` | how the map art was made (needs Natural Earth files, not kept here) |
| `docs` | [rules](docs/rules.md), [multiplayer and saving](docs/multiplayer.md), [privacy and security](docs/privacy.md), [computers](docs/computers.md), [hosting, cost and rollback](docs/hosting.md), [testing](docs/testing.md) |

## Keys
- `DATABASE_URL`: held by Vercel, from connecting the Koehlgames database on the Storage page.
- Notification signing keys: made by the game on first use and kept in its `settings` table.
- `CRON_SECRET` is optional. Without it, the daily check only answers Vercel's own scheduler.

## Don't
- Don't put the rulebook or map PDFs in this repo. It is public.
- Don't send a browser anything about another player's orders, plans or private talks. `tests/server.test.ts` checks this.
- Don't add polling. The free database must be able to sleep.
- Don't touch `live_2050`, `test_2050` or the scoreboard tables.
