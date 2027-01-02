# Koehl Games

Simple games Nathan and his cousin build (mostly as Claude artifacts) and play against each other.
Live site: https://koehlgames.vercel.app — every push to `main` goes live in about a minute.

## How it's laid out
| Path | What it is |
|---|---|
| `index.html` | Home page. Builds the game list from `games.json`, plus a "Got a room code?" box. |
| `games.json` | The list of games. Add one entry per game. |
| `<game-id>/index.html` | One folder per game. The folder name is the game's id and its web address. |
| `2050/` | The 2050 board game. Built differently from the rest (Next.js), so it has its own Vercel project, `koehlgames-2050`, shown at `/2050`. |
| `great-powers/` | The Great Powers, a diplomacy and war board game. Built like 2050 (Next.js), with its own Vercel project, `koehlgames-great-powers`, shown at `/great-powers`. |
| `shared/koehl-room.js` | Online play for every game (host a room, join by code or invite link). |
| `shared/koehl-relay.js`, `api/relay.js` | The relay that connects players when their Wi-Fi keeps devices apart. |
| `shared/koehl-live.js` | Shows who is playing right now and lets you join them, even if they are playing the computer. |
| `shared/koehl-stats.js` | Asks each device for a name once and saves every finished match. |
| `api/stats.js`, `stats/` | The scorekeeper and the stats page at `/stats/`. |
| `CLAUDE.md` | Rules for any AI bot working in this repo. |

## Adding a game
Easiest: tell your Claude "add this artifact to the koehlgames repo as a new game" and it follows `CLAUDE.md`.
By hand:
1. Make a folder named for the game, like `space-race/`, and save the artifact's HTML as `space-race/index.html`.
2. If it has online play, add `<script src="/shared/koehl-room.js"></script>` in its `<head>`.
3. Add an entry to `games.json`.
4. Push to `main`.

## How online play works
- Phones connect directly, using the free PeerJS service to find each other. No game server of ours.
- Whoever hosts runs the room; everyone else connects through the host. The host must keep the game open.
- A match against the computer opens a room quietly in the background, so others can see it and take over a computer player.
- Some networks keep devices apart (schools, hotels, guest Wi-Fi). There the game goes through a Cloudflare relay, free up to 1,000 GB a month. It needs its key in Vercel; without it, those networks can't play online.
- Games written for Claude artifact rooms (`window.claude.use('room')`) work here unchanged.

## Decisions
- 2026-12-03: Games are hosted here instead of as Claude artifacts, because Claude only lets people in the owner's organization into artifact rooms.
- 2026-12-03: No Supabase (would add ~$10/month on the CRK account). Peer-to-peer instead.
- 2026-12-26: Stats for every game, kept per device, on Neon's Free plan (no card, so no bill). Replaces the Supabase idea. It also keeps best times for racing games, so no second database (Upstash was considered) is needed. Players name their device once. No sign-ins or PINs: a player with two devices has two entries.
- 2026-12-28: Anyone on the site can see who is playing and join with one tap, in every online game, including matches against the computer. Uses the stats database for the list and the same direct connections for play, so still no cost.
- 2026-12-30: 2050 moved in from its own repo with its full history. It runs as a second Vercel project from this same repo, so the other games keep no build step.
- 2026-12-30: Our own relay at Cloudflare, because PeerJS shut its free ones down and nobody could play on Wi-Fi that keeps devices apart. Asked for by Andrew, approved by Nathan.
