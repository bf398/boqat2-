import { describe, expect, it } from "vitest";
import type { Read, Side } from "./protocol";
import { scoreRound, totalFor, type RoundInput } from "./scoring";

// A = YES debater, B = NO debater; lower-case ids are the audience.
const v = (finalVote: Side, a: Read, b: Read) => ({ finalVote, reads: { A: a, B: b } });
const base = (over: Partial<RoundInput>): RoundInput => ({
  round: 1,
  prompt: "Water is wet.",
  debaterYesId: "A",
  debaterNoId: "B",
  preVotes: {},
  votes: {},
  ...over,
});
const reasons = (r: ReturnType<typeof scoreRound>, id: string) =>
  r.awards.filter((a) => a.playerId === id).map((a) => a.reason);

describe("scoreRound", () => {
  it("gives +50 per audience member swung to a debater's side", () => {
    const r = scoreRound(
      base({
        preVotes: { A: "YES", B: "YES", c: "NO", d: "NO", e: "YES" },
        votes: { c: v("YES", "TRUTH", "TRUTH"), d: v("NO", "TRUTH", "TRUTH"), e: v("YES", "TRUTH", "TRUTH") },
      }),
    );
    // c swung NO -> YES. e stayed YES, so doesn't count. YES had 4 of 5 pre-votes: no underdog.
    expect(r.debaters[0].swung).toBe(1);
    expect(r.awards.find((a) => a.playerId === "A" && a.reason === "SWING")?.points).toBe(50);
  });

  it("doubles swing points for the underdog side, but not on a tie", () => {
    const pre = { A: "NO", B: "NO", c: "NO", d: "NO" } as const;
    const r = scoreRound(base({ preVotes: pre, votes: { c: v("YES", "TRUTH", "TRUTH"), d: v("YES", "TRUTH", "TRUTH") } }));
    expect(r.minoritySide).toBe("YES");
    expect(r.debaters[0].underdog).toBe(true);
    expect(r.awards.find((a) => a.reason === "SWING")?.points).toBe(200);

    const tie = scoreRound(
      base({ preVotes: { A: "YES", B: "NO", c: "NO", d: "YES" }, votes: { c: v("YES", "TRUTH", "TRUTH"), d: v("YES", "TRUTH", "TRUTH") } }),
    );
    expect(tie.minoritySide).toBeNull();
    expect(tie.awards.find((a) => a.reason === "SWING")?.points).toBe(50);
  });

  it("gives a Clean Bluff when fewer than half read the bluffer as BLUFF", () => {
    // A believes NO but argues YES.
    const r = scoreRound(
      base({
        preVotes: { A: "NO", B: "NO", c: "NO", d: "NO", e: "NO" },
        votes: { c: v("NO", "BLUFF", "TRUTH"), d: v("NO", "TRUTH", "TRUTH"), e: v("NO", "TRUTH", "TRUTH") },
      }),
    );
    expect(r.debaters[0].bluffing).toBe(true);
    expect(r.debaters[0].bluffPct).toBe(33);
    expect(reasons(r, "A")).toContain("CLEAN_BLUFF");
  });

  it("gives no Clean Bluff when half or more caught it", () => {
    const r = scoreRound(
      base({ preVotes: { A: "NO", B: "NO" }, votes: { c: v("NO", "BLUFF", "TRUTH"), d: v("NO", "TRUTH", "TRUTH") } }),
    );
    expect(reasons(r, "A")).not.toContain("CLEAN_BLUFF");
  });

  it("gives Framed to an honest debater most of the room read as BLUFF, including a skipped pre-vote", () => {
    const r = scoreRound(
      base({
        preVotes: { A: "YES" /* B skipped */, c: "YES", d: "YES", e: "YES" },
        votes: { c: v("YES", "BLUFF", "BLUFF"), d: v("YES", "BLUFF", "BLUFF"), e: v("YES", "TRUTH", "TRUTH") },
      }),
    );
    expect(reasons(r, "A")).toEqual(["FRAMED"]);
    expect(r.debaters[1].belief).toBeNull();
    expect(reasons(r, "B")).toEqual(["FRAMED"]);
  });

  it("gives Sharp Read per correct read, doubled to Lone Wolf when under half got it", () => {
    // A bluffs, B is honest. Only c spots A's bluff (1 of 3 -> Lone Wolf). c, d and e all read B right (3 of 3 -> plain Sharp).
    const r = scoreRound(
      base({
        preVotes: { A: "NO", B: "NO", c: "NO", d: "NO", e: "NO" },
        votes: { c: v("NO", "BLUFF", "TRUTH"), d: v("NO", "TRUTH", "TRUTH"), e: v("NO", "TRUTH", "TRUTH") },
      }),
    );
    expect(totalFor(r, "c")).toBe(100 + 50);
    expect(reasons(r, "c")).toEqual(["LONE_WOLF", "SHARP"]);
    expect(totalFor(r, "d")).toBe(50);
  });

  it("with fewer than 2 audience voters keeps only Swing and Sharp Read", () => {
    const r = scoreRound(base({ preVotes: { A: "NO", B: "NO", c: "NO" }, votes: { c: v("YES", "TRUTH", "BLUFF") } }));
    expect(r.smallRoom).toBe(true);
    // A bluffed and c missed it, but no Clean Bluff in a small room. B honest, read as BLUFF, but no Framed.
    expect(reasons(r, "A")).toEqual(["SWING"]);
    expect(reasons(r, "B")).toEqual([]);
    expect(reasons(r, "c")).toEqual([]); // both reads wrong
  });

  it("computes the audience before/after bar", () => {
    const r = scoreRound(
      base({ preVotes: { A: "YES", B: "NO", c: "YES", d: "YES" }, votes: { c: v("YES", "TRUTH", "TRUTH"), d: v("NO", "TRUTH", "TRUTH") } }),
    );
    expect(r.beforeYesPct).toBe(100);
    expect(r.afterYesPct).toBe(50);
  });
});
