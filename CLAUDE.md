# Koehl Games — rules for AI bots

Nathan and his cousin both push here, each with their own Claude. Follow these rules so both sides' games keep working.

## What this repo is
A static website (no build step) plus one small service for stats, on Vercel: https://koehlgames.vercel.app. Every push to `main` deploys.
- `index.html` — hub home page; reads `games.json`. Don't hard-code games into it.
- `games.json` — one entry per game (see format below).
- `<game-id>/index.html` — each game, one folder, preferably one self-contained HTML file (inline CSS/JS).
- `2050/` — the one game with a build step (Next.js). It has its own Vercel project, `koehlgames-2050`, and the `rewrites` in the main `vercel.json` show it at `/2050`. Read `2050/NOTES.md` before touching it. It keeps the Supremacy name and rulebook on Nathan's decision (2026-12-30); that exception covers this game only. It keeps its games in the stats database, in its own tables (`live_2050`, `test_2050`). It doesn't use the shared online play, joining or stats yet.
- `great-powers/` — The Great Powers, built like 2050 (Next.js, own Vercel project `koehlgames-great-powers`, shown at `/great-powers` through the `rewrites`). Read `great-powers/NOTES.md` before touching it. Its matches live in the stats database in their own schemas (`live_great_powers`, `test_great_powers`). Private matches and chats are never shown on the hub, so it doesn't use the shared joining list; finished matches do count on the stats page.
- `shared/koehl-stats.js` + `api/stats.js` + `stats/index.html` — stats for every game, kept per device (see Stats below).
- `shared/koehl-live.js` — who is playing right now, and joining their match (see Joining below). Every online game uses it.
- `shared/koehl-room.js` (+ `shared/peerjs.min.js`) — online play for all games. Changing it affects every game: test at least Grub Wars and Tic-Tac-Toe online after any change. Propwash, Snow Day Showdown and Wings of Fury each run their own copy (`<id>/room.js`), so make a fix in all four and test those three too.
- `shared/koehl-relay.js` + `api/relay.js` — the relay, for Wi-Fi that keeps devices apart (see The relay below).

## Adding a game
1. Folder name = game id: lowercase letters, digits, hyphens (e.g. `space-race`). Put the game at `<id>/index.html`.
2. In `<head>` add `<meta name="koehl-game" content="<id>">` and, if it plays online, `<script src="/shared/koehl-room.js"></script>`.
3. Record stats: add `<script src="/shared/koehl-stats.js" defer></script>` in `<head>` and one call where a match ends (see Stats below).
4. If it plays online, let people drop into a match that is already going (see Joining below).
5. Add a "← All Koehl Games" link to `/` somewhere unobtrusive.
6. Add to `games.json`:
   `{"id":"<id>","name":"Space Race","description":"One sentence.","players":"2–4","online":true,"joinHash":"#room-","by":"<who added it>","added":"YYYY-MM-DD"}`
   `joinHash` is `#room-` for games using the standard online panel; only Grub Wars uses `#join-`.
7. Only edit your own game folder plus `games.json`. Ask before changing someone else's game or `shared/`.
8. `git pull --rebase` before pushing, so you don't overwrite the other person's work.

## Online play — use the artifact room API
Write online games against the same API Claude artifacts use, so one file works both as a Claude artifact and here:
```js
const room = window.claude && await window.claude.use('room'); // null = solo / offline
if (room) {
  room.on('move', m => { if (!m.isMe) apply(m.data); });   // your own emits echo back with isMe
  room.emit('move', {board, ver});                         // send ABSOLUTE state, not deltas
  room.presence({seat: 'X'});                              // per-player state everyone sees
  room.onPeers(ch => { /* ch.peers, ch.joined, ch.left */ });
}
```
On this site `claude.use('room')` shows a "Play online" panel (Host / Join code / Play solo) and resolves with the room (or `null` for solo). Invite links are `/<id>/#room-CODE`.
Supported: `emit, on, presence, peers, onPeers, connected, onConnection, join, leave`. Every other capability (`db`, `user`, `sample`, …) resolves `null` here — the game must still work without them.
Games that need their own lobby can call `KoehlRoom.connect('host'|'guest', CODE, '<id>')` directly (see Grub Wars).
Topology: the host relays everything; when the same game state matters, let one side (usually the host or whoever made the last move) send the full state and give it a version number so late or repeated messages are ignored. When someone joins late, re-send the current state from `onPeers` `joined`.

### The relay
Players connect directly when they can. On networks that keep devices apart (schools, hotels, guest Wi-Fi) the browser falls back on a relay, Cloudflare's TURN service. Games don't have to do anything: all four copies of the room code load `shared/koehl-relay.js`.
- Vercel holds the key, `TURN_KEY_ID` and `TURN_KEY_API_TOKEN`, for the live site and test versions both. Without them `/api/relay` gives an empty list and games connect as they did before.
- A page may set its own servers in `window.__PEER_OPTS`. The relay is added to that list, so don't put a TURN server or a password in a page.
- To check it, open `/tests/online.html` on a test version or the live site. It plays both sides for all four copies of the room code, once as usual and once through the relay only. `?game=grub-wars` shows two of a game side by side.
- Cloudflare is free up to 1,000 GB a month, then $0.05 a GB, with no spending limit. If strangers misuse it, delete the key in Cloudflare: no new passwords can be made then, the old ones run out within 4 hours, and direct play goes on.

## Joining — nobody should be stuck playing the computer alone
Nathan's rule: when somebody is already playing, everyone else sees it on the home page and on every game's menu, and can join with one tap. This covers matches against the computer too. `shared/koehl-live.js` has the full instructions at the top. In short:
```html
<script src="/shared/koehl-live.js"></script>   <!-- after the room script, no defer -->
```
```js
window.KoehlLive?.game(() => onMenu ? 'menu' : hosting ? { code, people, seats, doing } : null);   // asked every second
const room = await window.KoehlLive?.room();     // when a match against the computer starts. null = not possible, play on
```
- The match stays an ordinary solo match (it can still pause) until somebody shows up in `room.onPeers`. Then it becomes a hosted one and they take over a computer player as it stands. When they leave, the computer takes the spot back. When the last one leaves it is solo again.
- `seats` counts every spot the computer holds. A match is listed only while `people < seats`.
- A game must join by itself when opened with its invite link. Use `KoehlLive.name()` when the player has not typed a name in your game.
- Leave the room when the player goes back to the menu.
- Tic-Tac-Toe has no computer player, so only its hosted rooms show up.
- The list is one small table in the stats database. Pages stop asking when hidden or untouched for 10 minutes, so the free database can sleep. Keep it that way: Neon's Free plan allows about 400 hours of awake time a month.

## Stats — one call when a match ends
```js
window.KoehlStats?.match({ result: 'win', rivals: 2, mode: 'ffa', stats: { kills, deaths, shots, hits, level } });
```
- Call it once per finished match, on every player's own device, for that player only. `result` is `win`, `loss` or `draw`.
- `rivals` is how many people (not computers) were on the other side. 0 means only the computer.
- `mode` and `stats` are optional. The numbers kept are `kills`, `deaths`, `shots` + `hits`, `downed`, `crashed`, `bombs` + `bombHits`, `drones` + `droneHits`, `level` (highest wins) and `time` (lowest wins). Send only the ones that fit your game. Pairs show as a percentage.
- To give them your game's own words on the stats page, add `"stats": {"kills":"players painted","hit":"shots on target"}` to its `games.json` entry (`hit`, `bombHit` and `droneHit` name the percentages).
- **Time trials and leaderboards**: call `await window.KoehlStats?.match({ result: 'done', stats: { time: ms } })` once per finished run, with `time` in milliseconds. To show the board inside the game, read `(await (await fetch('/api/stats?game=<id>')).json()).board`: best time first, one row per device with `name`, `time`, `runs` and `me`. For a list of the fastest runs, where one person can hold several places, read `/api/stats?game=<id>&top=10` → `{ top: [{ id, name, me, time, mode, at }] }`. The game must still work when that fails.
- **Several tracks in one game**: list them in the game's `games.json` entry as `"tracks": [{"id":"","name":"First road","minTime":130000}, {"id":"sun","name":"…"}]`. The empty id is the first track, which also owns every run saved before there were tracks. Send `track: '<id>'` with a match or recording, and add `&track=<id>` when reading `game=`, `top=` or `replay=`. Each track gets its own board, limit and recording.
- **Racer profiles**: `/api/stats?game=<id>&racer=<device id from a top= row>` → `{ racer: { name, me, rows: [{ track, mode, runs, quits, best, avg, quitAvg, first, last }] } }`. To count runs that were started over, send `match({ result: 'quit', mode, track, stats: { ran: ms } })`. Nothing else counts those as games played.
- **Impossible times**: add `"minTime": 140000` (milliseconds) to the game's `games.json` entry and anything faster is refused.
- **Racing the record**: the service keeps one recording per game, for its fastest run. When the board shows this device in first place, send `{ replay: { game, time, data } }` to `/api/stats` with that same time; `data` is text of the game's own making, up to 64 KB. Read it with `/api/stats?replay=<id>` → `{ replay: { name, me, time, data } }` or `null`. Check `data` before using it, because it comes from another player's device. See Million Dollar Run.
- Keep the `?.` so the game still works as a Claude artifact.
- Skip it when several people share one screen.
- The game must be in `games.json` or its matches are refused.
- A device is asked once for a name, on whatever page it opens first. Don't add your own name prompt for stats.
- Shared data for every game goes through this one service. Don't add a second database or another `api/` file for scores. If a game needs a number it doesn't keep, add it to `LIMITS` in `api/_lib/stats.js`.
- The database is Neon (Free plan), connected through Vercel, which holds the keys. Test versions use separate tables from the live site. To run it all on your own machine: `npm install`, then `npm test` or `node tests/serve.js`.

## Ground rules
- Original characters and art only: no copyrighted characters, logos or names from existing games.
- Test before pushing: open the page, play a round, and for online games test host + join in two browser windows.
- Keep secrets out of the repo. The only keys are the stats database (`DATABASE_URL`) and the relay (`TURN_KEY_ID`, `TURN_KEY_API_TOKEN`), and Vercel holds them.
