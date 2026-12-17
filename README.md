# Tile Runs

A number-tile rummy game for 2 to 4 players with an original name and look. 106 tiles: 1 to 13 in four colours,
twice, plus two jokers. Make runs (same colour, in order) and sets (same number, different colours), and rework the
tiles already on the table as long as every group on it stays valid. First to empty their rack wins.

* **Ranked**: official rules (first meld of 30 points from your own tiles, one round). Ladders: Duel (2) and Table
  (3 to 4).
* **Casual**: no first-meld minimum (good for kids), and three rounds with points.

* Bots at four levels (Easy, Normal, Hard, Expert), lobby, quick match, create table, spectators, chat and LiveKit
  voice. Plays on phones and computers (side panel with players, chat and log on wide screens). Works with the
  launcher's couch mode: a paired TV watches from a spectator seat (`#tv=1`), friends can watch (`#watch=`), and a
  dropped player's seat is saved for 5 minutes before a bot covers it.

## Layout

| Package | What |
| --- | --- |
| `packages/rules` | Pure TypeScript rules engine, bots and per-seat views (tests in `test/`). |
| `packages/server` | Colyseus server: lobby, tables, bots, signed results to the launcher, voice tokens. Also serves the built client. |
| `packages/client` | Vite + plain TypeScript client: lobby, create table, board, rankings, profile. |
| `packages/launcher-mock` | A small dev launcher (sign-in, settings, OpenSkill ratings) for local play. |

The launcher contract is in [`docs/launcher-sync.md`](docs/launcher-sync.md). In production the game runs as its own
container behind the launcher at `/play/tile-runs/` (see the launcher repo's `games/tile-runs/`).

## Develop

```bash
npm install
npm run dev      # dev launcher :4000, game server :2567, client :5173 (dev name sign-in)
npm test         # rules + server tests
npm run build
```

Docker: `docker build -f deploy/Dockerfile --build-arg VITE_BASE=/play/tile-runs/ .`
