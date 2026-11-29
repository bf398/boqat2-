# Bluff Bet — Handover

> **Demo status (29 Nov 2026):** the whole loop is playable (all five build-plan phases, built at once as a demo).
> Scoring follows the design thread's update, which replaces section 4 below:
> - The audience gives a **final YES/NO vote** and reads **each debater as TRUTH or BLUFF** (no more 4-way liar guess).
> - **Swing** +50 per audience member who switched to a debater's side (doubled for the pre-vote minority side, no doubling on a tie).
> - **Clean Bluff** +150: bluffing and fewer than half the voters said BLUFF. **Framed** +50: honest and more than half said BLUFF.
> - **Sharp Read** +50 per debater read right; **Lone Wolf** doubles it when fewer than half got that read.
> - Fewer than 2 audience voters: only Swing and Sharp Read count. REVEAL lasts 15 s and shows the **Mismatch Meter**.
> All scoring is in `shared/scoring.ts` (tests in `shared/scoring.test.ts`); timings, prompts and types in `shared/protocol.ts`;
> the state machine in `server/src/room.ts`; the views in `client/src/phone.tsx`, `screen.tsx` and `ui.tsx`.

# Bluff Bet — Project Spec & Build Guide

## 1. Core Idea

A 2-round multiplayer party debate game. Everyone secretly locks in their real YES/NO belief on a prompt, two players are randomly assigned sides (forcing 0, 1, or 2 of them to lie), and players score points by convincing the room, defending the minority side, or bluffing without getting caught.

## 2. Rules for Claude (CRITICAL)

* **Build incrementally:** Only implement the single Phase requested by the user. Stop and wait for confirmation before starting the next Phase.

* **Stay compact:** Prefer simple, readable code over abstractions. No over-engineering.

* **Strict scope:** Do NOT add user accounts/auth, AI judging, voice/video chat, 3D/VR, or external databases unless explicitly asked.

* **Stage failsafe:** Always include a host-only "Force Next Phase" button so disconnected players never block a round.

## 3. Game Loop & State Machine

**Phases:** `LOBBY` -> `PROMPT` -> `PREVOTE` -> `DEBATE` -> `VOTE` -> `REVEAL` -> (repeat for Round 2) -> `PODIUM`

1. **PROMPT (15s):** One player enters a YES/NO prompt (or clicks **Random** from a hardcoded 15-prompt list).

2. **PREVOTE (10s):** All players privately tap `YES` or `NO` (their real belief). This determines each debater's truth status and which side is the **minority**.

3. **DEBATE (45s):** Two players are assigned to the hot seat as `YES` and `NO` (ignoring their pre-vote). Timer counts down while they argue live in-room.

4. **VOTE (15s):** Non-debating audience submits two votes:

   * **Convincing:** `YES` | `NO`

   * **Who is lying?** `NEITHER` | `PLAYER_A` | `PLAYER_B` | `BOTH`

5. **REVEAL (10s):** Show Room Before vs. After %, reveal liar(s), award points. After Round 2, go to `PODIUM`.

## 4. Scoring Rules

* **Winning Debater (+100):** Most "Convincing" votes.

* **Underdog Bonus (+100):** Assigned the pre-vote minority side AND won the debate (skip on 50/50 pre-vote tie).

* **Successful Liar (+150):** Assigned side != pre-vote belief AND majority of audience did NOT guess the exact liar status catching them.

* **Sharp Voter (+100):** Audience member guessed the exact liar outcome (`NEITHER` | `PLAYER_A` | `PLAYER_B` | `BOTH`).

## 5. Minimal Room State Shape

```
type Phase = 'LOBBY' | 'PROMPT' | 'PREVOTE' | 'DEBATE' | 'VOTE' | 'REVEAL' | 'PODIUM';

interface Room {
  code: string;                 // 4-letter room code
  hostId: string;
  phase: Phase;
  round: 1 | 2;
  prompt: string;
  debaterYesId: string | null;
  debaterNoId: string | null;
  players: Record<string, {
    id: string;
    name: string;
    score: number;
    preVote?: 'YES' | 'NO';
    convincingVote?: 'YES' | 'NO';
    liarGuess?: 'NEITHER' | 'PLAYER_A' | 'PLAYER_B' | 'BOTH';
  }>;
}

```

## 6. Incremental Build Plan

Track progress by checking off one phase at a time:

* \[ \] **Phase 1 — Lobby & Realtime Sync:** Create/join room via 4-letter code + nickname, live player list, host "Start Game" and "Force Next Phase" controls.

* \[ \] **Phase 2 — Prompt & Secret Pre-Vote:** Custom prompt input + 15 hardcoded fallback prompts; private YES/NO pre-vote screen with submission counter (e.g., `3/5 voted`).

* \[ \] **Phase 3 — Side Drop & Debate Timer:** Randomly pick 2 debaters (rotate in Round 2), assign YES/NO sides, display 45s synced countdown timer and hot-seat view.

* \[ \] **Phase 4 — Double Vote & Scoring Engine:** Audience voting UI (Convincing + Liar Guess) and pure scoring function implementing all 4 scoring rules + minority edge case.

* \[ \] **Phase 5 — Reveal, Round 2 & Podium:** Before/After % bar, liar reveal badges, Round 1 -> Round 2 state reset (preserving scores), Final Podium + "Play Again".