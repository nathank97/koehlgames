# NOTES — 2050 Supremacy

## What it is
An online multiplayer strategy board game (world powers, resources, research, combat), playable in the browser. A host creates a game and shares invite links, and each player plays from their own browser. There's also a dev solo mode with a bot opponent.

## How it's set up
- **Code:** GitHub `nathank97/2050` (private), branch `main`.
- **Hosting:** Vercel project `2050`, https://2050-delta.vercel.app. Deploys on push to `main`.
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

## Open
- Games aren't saved anywhere permanent, so they can vanish on a server restart. Real multiplayer needs a database.
- Map feature was the next planned work (as of 2026-03).
- Clean up the duplicate card JSON files so everything loads from `rules/`.
- README is still the Next.js starter text.

## Desktop-only files
None.

- **Vercel bot quiet (Nathan, 2026-12-17):** `github.silent` in vercel.json stops Vercel's pull request comments and the GitHub emails they caused. Deploy status still shows as a check on each PR and in the Vercel dashboard.
