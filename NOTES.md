# Koehl Games

Games Nathan and his cousin play against each other. Each game lives in its own folder and is a plain HTML page (no build step). Vercel deploys every push to `main`.

## Layout
- `index.html` — home page listing the games. Add a link card here for each new game.
- `grub-wars/index.html` — Grub Wars (turn-based artillery, original characters).

## Adding a game (e.g. from a Claude artifact)
1. Make a folder: `my-game/index.html`.
2. Add a card for it in the root `index.html`.
3. Push to `main` — Vercel publishes it at `/my-game/`.

## Online play (how Grub Wars does it)
- Phones connect directly (WebRTC) using the free PeerJS service (`peerjs@1.5.4` from jsDelivr). No server or database of our own, no accounts, no cost.
- The host's device runs the game and streams the state ~10x/second; the guest sends button presses back.
- Join by 4-letter code, or invite link `/grub-wars/#join-CODE`.
- Limits: the host must keep the page open; some cell networks block direct connections (PeerJS's free relay usually covers it; Wi-Fi is most reliable).
- Claude artifacts can't do this for people outside your Claude organization — that's why these games live here.

## Decisions
- 2026-12-03: Hosted on Vercel from this repo; no Supabase (would cost CRK ~$10/mo). Grub Wars online uses peer-to-peer.
