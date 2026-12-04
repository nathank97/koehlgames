# Koehl Games — rules for AI bots

Nathan and his cousin both push here, each with their own Claude. Follow these rules so both sides' games keep working.

## What this repo is
A static website (no build step) on Vercel: https://koehlgames.vercel.app. Every push to `main` deploys.
- `index.html` — hub home page; reads `games.json`. Don't hard-code games into it.
- `games.json` — one entry per game (see format below).
- `<game-id>/index.html` — each game, one folder, preferably one self-contained HTML file (inline CSS/JS).
- `shared/koehl-room.js` (+ `shared/peerjs.min.js`) — online play for all games. Changing it affects every game: test at least Grub Wars and Tic-Tac-Toe online after any change.

## Adding a game
1. Folder name = game id: lowercase letters, digits, hyphens (e.g. `space-race`). Put the game at `<id>/index.html`.
2. In `<head>` add `<meta name="koehl-game" content="<id>">` and, if it plays online, `<script src="/shared/koehl-room.js"></script>`.
3. Add a "← All Koehl Games" link to `/` somewhere unobtrusive.
4. Add to `games.json`:
   `{"id":"<id>","name":"Space Race","description":"One sentence.","players":"2–4","online":true,"joinHash":"#room-","by":"<who added it>","added":"YYYY-MM-DD"}`
   `joinHash` is `#room-` for games using the standard online panel; only Grub Wars uses `#join-`.
5. Only edit your own game folder plus `games.json`. Ask before changing someone else's game or `shared/`.
6. `git pull --rebase` before pushing, so you don't overwrite the other person's work.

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

## Ground rules
- Original characters and art only: no copyrighted characters, logos or names from existing games.
- Test before pushing: open the page, play a round, and for online games test host + join in two browser windows.
- Keep secrets out of the repo. No accounts, keys or databases are needed for this site.
