# NOTES — 2050 Supremacy

## What it is
An online multiplayer strategy board game (world powers, resources, research, combat), playable in the browser. A host creates a game and shares invite links, and each player plays from their own browser. There's also a dev solo mode with a bot opponent.

## How it's set up
- **Code:** the `2050/` folder of GitHub `nathank97/koehlgames` (public), branch `main`. Run every command (`npm test`, `npm run build`) inside this folder.
- **Hosting:** its own Vercel project, `koehlgames-2050`, with this folder as its root. The Koehl Games site passes `/2050` through to it (`rewrites` in the main `vercel.json`), so players use https://koehlgames.vercel.app/2050.
- **Web address prefix:** `basePath` in `next.config.ts` is `/2050`. Next.js adds it to pages and links, but not to `fetch()`, so write `fetch("/2050/api/...")`.
- **When it deploys:** on a push to `main` that changes this folder. `ignoreCommand` in `2050/vercel.json` skips the rest. Games in progress survive a deploy.
- **Database:** Neon, the same free database as the Koehl Games scoreboard, in this game's own tables: `live_2050` for the live site, `test_2050` for test versions. Each has `games` (one row per game: invite code, version number, the whole game) and `seats` (which seat code belongs to which player). The tables make themselves. `src/lib/store.ts` is the only file that talks to it. Without a database (a developer's own machine) games stay in memory.
- **Saving a move:** always through `playMove()` in `src/lib/play.ts`. It saves only if nobody else saved first; otherwise it checks and plays the move again on the newer game, so two moves at once both count. The game is stored as `json`, not `jsonb`, because `jsonb` reorders names and the first player is the host.
- **Keeping it free:** the database sleeps after 5 idle minutes and has about 400 awake hours a month, shared with the scoreboard. The game page stops asking when its tab is hidden or untouched for 10 minutes, and the server sends the game only when it changed. Keep it that way. `regions` in `2050/vercel.json` runs the server next to the database (Oregon).
- **Login:** none. A player's seat code is kept in the browser: `sessionStorage` for the open tab (two tabs can be two players), plus a copy in `localStorage` that gives the "Back to my game" button on the start page (`src/lib/seat.ts`). It works in the same browser only, and an iPhone can clear it after a week without a visit.
- **Stack:** Next.js 16 (App Router), React 19, TypeScript, Tailwind v4, Vitest for tests (`npm test`).
- **Game data:** `rules/` (map, layout, cards) plus `research_cards.json`, `research_deck_global.json` and `strategic_reserves.json` at the root (identical copies of the ones in `rules/`; the code imports some from each place). Rules text: `rulebook.md`.

## Keys
- `DATABASE_URL`: held by Vercel, which got it when the Koehlgames database was connected to this project on 2026-12-30 (Storage page). The other database variables there come with it and aren't used.

## Decided
- The server runs the game engine and decides every result; browsers only send moves.
- Combat dice use a seeded random generator stored in the game, so results can be replayed.
- Players can't see each other's cash.
- Turn phases: lobby → deployment (turn 0) → salaries → trade → combat → redeploy → build.
- Moved off the desktop to GitHub on 2026-11-30.
- Moved from its own private repo into Koehl Games on 2026-12-30, as is, with its full history (Nathan). He chose to keep the Supremacy name and rulebook in the public repo, as an exception to the hub's "no names from existing games" rule.

- Games are saved in the existing Neon database, not a second one, because it's about two games a year (Nathan, 2026-12-30).

## Open
- Saved games are never deleted. Each takes about 30 KB early on and grows with its log, so this can wait for years.
- Map feature was the next planned work (as of 2026-03).
- Clean up the duplicate card JSON files so everything loads from `rules/`.
- README is still the Next.js starter text.

## Desktop-only files
None.

- **Vercel bot quiet (Nathan, 2026-12-17):** `github.silent` in vercel.json stops Vercel's pull request comments and the GitHub emails they caused. Deploy status still shows as a check on each PR and in the Vercel dashboard.
