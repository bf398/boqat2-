// Pure scoring for one round. No timers, no sockets: everything comes in as arguments.
// Every scoring rule lives in this file, so rule changes stay in one place.

import type { Award, DebaterResult, Read, RoundResult, Side } from "./protocol";

export interface Vote {
  finalVote: Side;
  /** debaterId -> TRUTH or BLUFF */
  reads: Record<string, Read>;
}

export interface RoundInput {
  round: number;
  prompt: string;
  debaterYesId: string;
  debaterNoId: string;
  /** Everyone's real belief, debaters included. Missing = didn't pre-vote. */
  preVotes: Record<string, Side | undefined>;
  /** Audience votes only (debaters can't vote). */
  votes: Record<string, Vote | undefined>;
}

export const POINTS = { SWING: 50, CLEAN_BLUFF: 150, FRAMED: 50, SHARP: 50 } as const;

const pct = (part: number, total: number) => (total === 0 ? null : Math.round((part / total) * 100));

export function scoreRound(input: RoundInput): RoundResult {
  const { preVotes, votes } = input;
  const cast = Object.entries(votes).filter((e): e is [string, Vote] => !!e[1]);
  const n = cast.length;
  // With fewer than 2 audience voters, the "most of the room" rules mean nothing.
  const smallRoom = n < 2;

  // Minority across the whole room's pre-vote; no minority on a 50/50 tie.
  const pre = Object.values(preVotes).filter((v): v is Side => !!v);
  const preYes = pre.filter((v) => v === "YES").length;
  const preNo = pre.length - preYes;
  const minoritySide: Side | null = preYes === preNo ? null : preYes < preNo ? "YES" : "NO";

  const awards: Award[] = [];
  const debaters = (
    [
      [input.debaterYesId, "YES"],
      [input.debaterNoId, "NO"],
    ] as const
  ).map(([id, side]): DebaterResult => {
    const belief = preVotes[id] ?? null;
    // Skipping the pre-vote counts as telling the truth.
    const bluffing = belief !== null && belief !== side;
    const bluffReads = cast.filter(([, v]) => v.reads[id] === "BLUFF").length;
    const truthful: Read = bluffing ? "BLUFF" : "TRUTH";

    // Swing: audience members who changed their mind to this debater's side.
    const swung = cast.filter(([vid, v]) => {
      const before = preVotes[vid];
      return before && v.finalVote !== before && v.finalVote === side;
    }).length;
    const underdog = minoritySide === side;
    if (swung > 0) awards.push({ playerId: id, reason: "SWING", points: swung * POINTS.SWING * (underdog ? 2 : 1) });

    if (!smallRoom) {
      if (bluffing && bluffReads * 2 < n) awards.push({ playerId: id, reason: "CLEAN_BLUFF", points: POINTS.CLEAN_BLUFF });
      if (!bluffing && bluffReads * 2 > n) awards.push({ playerId: id, reason: "FRAMED", points: POINTS.FRAMED });
    }

    // Sharp Read: +50 per debater read correctly; Lone Wolf doubles it if under half the room saw it too.
    const correct = cast.filter(([, v]) => v.reads[id] === truthful).map(([vid]) => vid);
    const loneWolf = !smallRoom && correct.length * 2 < n;
    for (const vid of correct)
      awards.push({
        playerId: vid,
        reason: loneWolf ? "LONE_WOLF" : "SHARP",
        points: POINTS.SHARP * (loneWolf ? 2 : 1),
        aboutId: id,
      });

    return { id, side, belief, bluffing, bluffReads, bluffPct: pct(bluffReads, n), swung, underdog };
  }) as [DebaterResult, DebaterResult];

  // Before/after uses the audience only, so the bar compares the same people.
  const audiencePre = cast.map(([id]) => preVotes[id]).filter((v): v is Side => !!v);
  return {
    round: input.round,
    prompt: input.prompt,
    debaters,
    minoritySide,
    beforeYesPct: pct(audiencePre.filter((v) => v === "YES").length, audiencePre.length),
    afterYesPct: pct(cast.filter(([, v]) => v.finalVote === "YES").length, n),
    audienceVoters: n,
    smallRoom,
    awards,
  };
}

export const totalFor = (r: RoundResult, playerId: string) =>
  r.awards.filter((a) => a.playerId === playerId).reduce((s, a) => s + a.points, 0);
