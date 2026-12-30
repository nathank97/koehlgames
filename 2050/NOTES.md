# NOTES — 2050 Supremacy

## What it is
An online multiplayer strategy board game (world powers, resources, research, combat), playable in the browser. A host creates a game and shares invite links, and each player plays from their own browser. There's also a dev solo mode with a bot opponent.

## How it's set up
- **Code:** the `2050/` folder of GitHub `nathank97/koehlgames` (public), branch `main`. Run every command (`npm test`, `npm run build`) inside this folder.
- **Hosting:** its own Vercel project, `koehlgames-2050`, with this folder as its root. The Koehl Games site passes `/2050` through to it (`rewrites` in the main `vercel.json`), so players use https://koehlgames.vercel.app/2050.
- **Web address prefix:** `basePath` in `next.config.ts` is `/2050`. Next.js adds it to pages and links, but not to `fetch()`, so write `fetch("/2050/api/...")`.
- **When it deploys:** on a push to `main` that changes this folder. `ignoreCommand` in `2050/vercel.json` skips the rest, because every deploy wipes games in progress.
- **Database:** none. Games are kept in server memory (`src/lib/store.ts`), so a game can vanish when Vercel restarts the server. The plan is to swap in a real store (e.g. Vercel KV / Upstash Redis) when needed.
- **Login:** none. Players use invite tokens kept in the browser (sessionStorage).
- **Stack:** Next.js 16 (App Router), React 19, TypeScript, Tailwind v4, Vitest for tests (`npm test`).
- **Game data:** `rules/` (map, layout, cards) plus `research_cards.json`, `research_deck_global.json` and `strategic_reserves.json` at the root (identical copies of the ones in `rules/`; the code imports some from each place). Rules text: `rulebook.md`.

## Keys
None. The app uses no secrets or environment variables.

## Decided
- The server runs the game engine and decides every result; browsers only send moves.
- Combat dice use a seeded random generator stored in the game, so results can be replayed.
- Players can't see each other's cash.
- Turn phases: lobby → deployment (turn 0) → salaries → trade → combat → redeploy → build.
- Moved off the desktop to GitHub on 2026-11-30.
- Moved from its own private repo into Koehl Games on 2026-12-30, as is, with its full history (Nathan). He chose to keep the Supremacy name and rulebook in the public repo, as an exception to the hub's "no names from existing games" rule.

## Open
- Games aren't saved anywhere permanent, so they can vanish on a server restart. Real multiplayer needs a database.
- Map feature was the next planned work (as of 2026-03).
- Clean up the duplicate card JSON files so everything loads from `rules/`.
- README is still the Next.js starter text.

## Desktop-only files
None.

- **Vercel bot quiet (Nathan, 2026-12-17):** `github.silent` in vercel.json stops Vercel's pull request comments and the GitHub emails they caused. Deploy status still shows as a check on each PR and in the Vercel dashboard.
