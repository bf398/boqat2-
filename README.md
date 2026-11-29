# Bluff Bet

**A party debate game about the gap between what you say and what you believe.** CamHack 2026, theme "Out of sync".

Everyone secretly locks in what they really think about a YES/NO prompt. Two players are then dropped onto random sides and have to argue them, so each one may be defending something they don't believe. The room votes again and reads each debater as truth or bluff. Points go for swinging the room, bluffing cleanly, and spotting the mismatch.

The full spec and the current scoring are in **[CLAUDE.md](CLAUDE.md)**.

## Getting started

Needs Node.js 20 or newer.

```bash
npm install
npm run dev
```

Open http://localhost:3000, type a nickname and press **Host a new room**. Other players open the address the server prints (phones on the same Wi-Fi) and type the room code. For a projector, open `http://localhost:3000/screen.html?room=CODE`; it shows a QR code that phones can scan to join.

**Testing on your own:** each browser tab is a separate player, or fill the room with bots:

```bash
npm run bots -- ABCD 4     # 4 bots join room ABCD and play at random
```

## How a round works

`LOBBY → PROMPT (15s) → PREVOTE (10s) → DEBATE (45s) → VOTE (15s) → REVEAL (15s)`, twice, then `PODIUM`.

The host's phone always has a **Force next phase** button, so a dropped player never stalls the game. Rooms live in memory only: no accounts, no database.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Server with Vite built in: one port, hot reload |
| `npm run build` | Builds the client into `client/dist` |
| `npm start` | Production mode, serving `client/dist` |
| `npm run typecheck` | Type-checks every workspace |
| `npm test` | Runs the scoring tests (Vitest) |
| `npm run bots -- CODE N` | N fake players join room CODE |

## Deploying to Render

`render.yaml` sets up a Node web service: build `npm install --include=dev && npm run build`, start `npm start`, health check `/health`. In the Render dashboard choose **New → Blueprint** and pick this repo. The join link and QR code use Render's public address automatically.

## Project structure

| Path | What goes there |
| --- | --- |
| `shared/protocol.ts` | The contract: phases, timings, prompts, types and socket events |
| `shared/scoring.ts` | Every scoring rule, as one pure function |
| `server/src/room.ts` | One room's state machine and timers |
| `server/src/index.ts` | Express + Socket.IO, rooms in memory |
| `client/index.html`, `client/src/phone.tsx` | The player's phone |
| `client/screen.html`, `client/src/screen.tsx` | The big screen |
| `client/src/ui.tsx` | Shared pieces: Mismatch Meter reveal, scoreboard, podium |
| `scripts/bots.ts` | Fake players for testing |
