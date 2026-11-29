// The contract between the server, the phones and the big screen.

export type Phase = "LOBBY" | "PROMPT" | "PREVOTE" | "DEBATE" | "VOTE" | "REVEAL" | "PODIUM";
export type Side = "YES" | "NO";
/** The audience's read on one debater: do they believe their side, or are they bluffing? */
export type Read = "TRUTH" | "BLUFF";

export const ROUNDS = 2;
export const MIN_PLAYERS = 3; // two debaters and at least one voter

/** Seconds each timed phase lasts. LOBBY and PODIUM wait for the host. */
export const PHASE_SECONDS: Partial<Record<Phase, number>> = {
  PROMPT: 15,
  PREVOTE: 10,
  DEBATE: 45,
  VOTE: 15,
  REVEAL: 15,
};

export const PROMPTS = [
  "Pineapple belongs on pizza.",
  "A hot dog is a sandwich.",
  "Cereal is a soup.",
  "It's fine to recline your seat on a plane.",
  "Dogs are better than cats.",
  "You should always split the bill evenly.",
  "Morning people have it better.",
  "Texting is better than calling.",
  "Socks with sandals is acceptable.",
  "Water is wet.",
  "Group projects are worth it.",
  "You should tell a friend their partner is cheating.",
  "Superheroes would make the world worse.",
  "It's okay to re-gift a present.",
  "Exams should be scrapped.",
];

export interface Player {
  id: string;
  name: string;
  score: number;
  online: boolean;
}

export type AwardReason = "SWING" | "CLEAN_BLUFF" | "FRAMED" | "SHARP" | "LONE_WOLF";

export interface Award {
  playerId: string;
  reason: AwardReason;
  points: number;
  /** Which debater a Sharp Read / Lone Wolf was about. */
  aboutId?: string;
}

/** One row of the Mismatch Meter: what a debater said, believed, and what the room thought. */
export interface DebaterResult {
  id: string;
  side: Side;
  /** Their real belief from the pre-vote, null if they skipped it. */
  belief: Side | null;
  bluffing: boolean;
  bluffReads: number;
  /** Share of audience voters (0–100) who read them as BLUFF. */
  bluffPct: number | null;
  /** Audience members who changed their mind to this debater's side. */
  swung: number;
  /** Their side got strictly fewer pre-votes, so swing points double. */
  underdog: boolean;
}

export interface RoundResult {
  round: number;
  prompt: string;
  debaters: [DebaterResult, DebaterResult]; // YES debater first
  /** Side with fewer pre-votes across the room, null on a tie. */
  minoritySide: Side | null;
  /** Audience YES share (0–100) before (pre-vote) and after (final vote). */
  beforeYesPct: number | null;
  afterYesPct: number | null;
  audienceVoters: number;
  /** Fewer than 2 audience voters: Clean Bluff, Framed and Lone Wolf were skipped. */
  smallRoom: boolean;
  awards: Award[];
}

/** What one person sees. Secrets (other people's votes) are never in here until REVEAL. */
export interface RoomView {
  code: string;
  hostId: string;
  phase: Phase;
  round: number;
  endsAt: number | null;
  prompt: string;
  prompterId: string | null;
  debaterYesId: string | null;
  debaterNoId: string | null;
  players: Player[];
  /** How many have voted in the current voting phase, and how many can. */
  votedCount: number;
  voterCount: number;
  results: RoundResult[];
  /** Only for a player, never for the big screen. */
  me: {
    id: string;
    preVote: Side | null;
    finalVote: Side | null;
    reads: Record<string, Read> | null;
  } | null;
}

export type Ack<T = object> = (res: ({ ok: true } & T) | { ok: false; error: string }) => void;

export interface ClientToServer {
  "room:create": (p: { name: string }, ack: Ack<{ code: string; playerId: string }>) => void;
  "room:join": (p: { code: string; name: string }, ack: Ack<{ code: string; playerId: string }>) => void;
  "room:rejoin": (p: { code: string; playerId: string }, ack: Ack) => void;
  "room:watch": (p: { code: string }, ack: Ack) => void;
  "host:start": () => void;
  "host:next": () => void;
  "host:playAgain": () => void;
  "prompt:set": (p: { text: string }) => void;
  "prompt:random": () => void;
  "vote:pre": (p: { side: Side }) => void;
  "vote:final": (p: { finalVote: Side; reads: Record<string, Read> }) => void;
}

export interface ServerToClient {
  state: (view: StateMessage) => void;
}

/** What the server sends: the view, the link phones join with, and the server clock for synced timers. */
export type StateMessage = RoomView & { joinUrl: string; serverNow: number };
