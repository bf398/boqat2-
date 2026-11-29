// One game room: the state machine and its timers. Sockets live in index.ts;
// this file only changes state and calls onChange() so the server can broadcast.

import {
  MIN_PLAYERS,
  PHASE_SECONDS,
  PROMPTS,
  ROUNDS,
  type Read,
  type Phase,
  type Player,
  type RoomView,
  type RoundResult,
  type Side,
} from "@bluff-bet/shared/protocol";
import { scoreRound, type Vote } from "@bluff-bet/shared/scoring";

interface PlayerState extends Player {
  preVote?: Side;
  finalVote?: Side;
  reads?: Record<string, Read>;
  debated: number; // times in the hot seat, so Round 2 rotates
  prompted: number;
}

const NEXT: Record<Phase, Phase> = {
  LOBBY: "PROMPT",
  PROMPT: "PREVOTE",
  PREVOTE: "DEBATE",
  DEBATE: "VOTE",
  VOTE: "REVEAL",
  REVEAL: "PROMPT", // or PODIUM after the last round
  PODIUM: "LOBBY",
};

export class Room {
  phase: Phase = "LOBBY";
  round = 1;
  prompt = "";
  prompterId: string | null = null;
  debaterYesId: string | null = null;
  debaterNoId: string | null = null;
  endsAt: number | null = null;
  results: RoundResult[] = [];
  players = new Map<string, PlayerState>();
  idleSince: number | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    readonly code: string,
    public hostId: string,
    private onChange: () => void,
    private random: () => number = Math.random,
  ) {}

  addPlayer(id: string, name: string) {
    this.players.set(id, { id, name, score: 0, online: true, debated: 0, prompted: 0 });
    this.onChange();
  }

  setOnline(id: string, online: boolean) {
    const p = this.players.get(id);
    if (p) p.online = online;
    this.onChange();
  }

  start() {
    if (this.phase !== "LOBBY" || this.players.size < MIN_PLAYERS) return;
    this.goTo("PROMPT");
  }

  /** The host's "Force Next Phase" button, and what every timer calls. */
  next() {
    if (this.phase === "LOBBY") return this.start();
    if (this.phase === "PODIUM") return;
    if (this.phase === "REVEAL") return this.goTo(this.round >= ROUNDS ? "PODIUM" : "PROMPT", true);
    this.goTo(NEXT[this.phase]);
  }

  playAgain() {
    if (this.phase !== "PODIUM") return;
    for (const p of this.players.values()) Object.assign(p, { score: 0, debated: 0, prompted: 0 });
    this.results = [];
    this.round = 1;
    this.goTo("LOBBY");
  }

  setPrompt(playerId: string, text: string) {
    if (this.phase !== "PROMPT" || playerId !== this.prompterId) return;
    const clean = text.trim().slice(0, 120);
    if (!clean) return;
    this.prompt = clean;
    this.goTo("PREVOTE");
  }

  randomPrompt(playerId: string) {
    if (this.phase !== "PROMPT" || playerId !== this.prompterId) return;
    this.prompt = this.pickPrompt();
    this.goTo("PREVOTE");
  }

  preVote(playerId: string, side: Side) {
    const p = this.players.get(playerId);
    if (this.phase !== "PREVOTE" || !p || p.preVote) return;
    p.preVote = side;
    if (this.voters().every((v) => v.preVote)) this.goTo("DEBATE");
    else this.onChange();
  }

  finalVote(playerId: string, finalVote: Side, reads: Record<string, Read>) {
    const p = this.players.get(playerId);
    if (this.phase !== "VOTE" || !p || this.isDebater(playerId) || p.finalVote) return;
    const read = (id: string | null): Read | undefined => (id && (reads[id] === "TRUTH" || reads[id] === "BLUFF") ? reads[id] : undefined);
    const a = read(this.debaterYesId);
    const b = read(this.debaterNoId);
    if (!a || !b) return;
    p.finalVote = finalVote;
    p.reads = { [this.debaterYesId!]: a, [this.debaterNoId!]: b };
    if (this.voters().every((v) => v.finalVote)) this.goTo("REVEAL");
    else this.onChange();
  }

  view(forPlayerId: string | null): RoomView {
    const me = forPlayerId ? this.players.get(forPlayerId) : undefined;
    const voters = this.voters();
    const votedCount =
      this.phase === "PREVOTE"
        ? voters.filter((v) => v.preVote).length
        : this.phase === "VOTE"
          ? voters.filter((v) => v.finalVote).length
          : 0;
    return {
      code: this.code,
      hostId: this.hostId,
      phase: this.phase,
      round: this.round,
      endsAt: this.endsAt,
      prompt: this.prompt,
      prompterId: this.prompterId,
      debaterYesId: this.debaterYesId,
      debaterNoId: this.debaterNoId,
      players: [...this.players.values()].map(({ id, name, score, online }) => ({ id, name, score, online })),
      votedCount,
      voterCount: voters.length,
      results: this.results,
      me: me
        ? {
            id: me.id,
            preVote: me.preVote ?? null,
            finalVote: me.finalVote ?? null,
            reads: me.reads ?? null,
          }
        : null,
    };
  }

  dispose() {
    if (this.timer) clearTimeout(this.timer);
  }

  // --- internals ---

  private isDebater(id: string) {
    return id === this.debaterYesId || id === this.debaterNoId;
  }

  /** Who is expected to vote now: online players (everyone in PREVOTE, audience in VOTE). */
  private voters() {
    const online = [...this.players.values()].filter((p) => p.online);
    return this.phase === "VOTE" ? online.filter((p) => !this.isDebater(p.id)) : online;
  }

  private pickPrompt() {
    const used = new Set(this.results.map((r) => r.prompt));
    const fresh = PROMPTS.filter((p) => !used.has(p));
    return fresh[Math.floor(this.random() * fresh.length)] ?? PROMPTS[0]!;
  }

  /** Lowest count first, ties broken at random. Offline players go last. */
  private leastUsed(key: "debated" | "prompted", exclude: string[] = []) {
    return [...this.players.values()]
      .filter((p) => !exclude.includes(p.id))
      .map((p) => ({ p, r: this.random() }))
      .sort((x, y) => Number(y.p.online) - Number(x.p.online) || x.p[key] - y.p[key] || x.r - y.r)
      .map((x) => x.p);
  }

  private goTo(phase: Phase, newRound = false) {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (newRound) this.round += 1;
    this.phase = phase;

    if (phase === "PROMPT") {
      for (const p of this.players.values()) {
        delete p.preVote;
        delete p.finalVote;
        delete p.reads;
      }
      this.prompt = "";
      this.debaterYesId = this.debaterNoId = null;
      const prompter = this.leastUsed("prompted")[0]!;
      prompter.prompted += 1;
      this.prompterId = prompter.id;
    }
    if (phase === "PREVOTE" && !this.prompt) this.prompt = this.pickPrompt(); // prompter ran out of time
    if (phase === "DEBATE") {
      // Side drop: two players, rotating so Round 2 gets new faces where possible.
      // The prompter is kept out of the hot seat when there are enough players.
      const exclude = this.players.size > 3 && this.prompterId ? [this.prompterId] : [];
      const [a, b] = this.leastUsed("debated", exclude);
      a!.debated += 1;
      b!.debated += 1;
      const flip = this.random() < 0.5;
      this.debaterYesId = flip ? a!.id : b!.id;
      this.debaterNoId = flip ? b!.id : a!.id;
    }
    if (phase === "REVEAL") {
      const preVotes: Record<string, Side | undefined> = {};
      const votes: Record<string, Vote | undefined> = {};
      for (const p of this.players.values()) {
        preVotes[p.id] = p.preVote;
        if (p.finalVote && p.reads) votes[p.id] = { finalVote: p.finalVote, reads: p.reads };
      }
      const result = scoreRound({
        round: this.round,
        prompt: this.prompt,
        debaterYesId: this.debaterYesId!,
        debaterNoId: this.debaterNoId!,
        preVotes,
        votes,
      });
      for (const a of result.awards) this.players.get(a.playerId)!.score += a.points;
      this.results.push(result);
    }

    const secs = PHASE_SECONDS[phase];
    this.endsAt = secs ? Date.now() + secs * 1000 : null;
    if (secs) this.timer = setTimeout(() => this.next(), secs * 1000);
    this.onChange();
  }
}
