// Pieces used by both the phone and the big screen.

import type { Award, DebaterResult, RoomView, RoundResult, Side } from "@bluff-bet/shared/protocol";
import { useSecondsLeft } from "./socket";

export const nameOf = (room: RoomView, id: string | null) => room.players.find((p) => p.id === id)?.name ?? "?";

export const PHASE_LABEL: Record<RoomView["phase"], string> = {
  LOBBY: "Lobby",
  PROMPT: "Pick a prompt",
  PREVOTE: "Secret pre-vote",
  DEBATE: "Debate",
  VOTE: "Vote",
  REVEAL: "Reveal",
  PODIUM: "Podium",
};

const REASON: Record<Award["reason"], string> = {
  SWING: "Swing",
  CLEAN_BLUFF: "Clean Bluff",
  FRAMED: "Framed",
  SHARP: "Sharp Read",
  LONE_WOLF: "Lone Wolf",
};

export function Timer({ endsAt, big }: { endsAt: number | null; big?: boolean }) {
  const s = useSecondsLeft(endsAt);
  if (s === null) return null;
  return <div className={`timer ${big ? "big" : ""} ${s <= 5 ? "urgent" : ""}`}>{s}</div>;
}

export function SideTag({ side }: { side: Side }) {
  return <span className={`tag ${side.toLowerCase()}`}>{side}</span>;
}

function Bar({ label, yesPct }: { label: string; yesPct: number | null }) {
  return (
    <div className="barRow">
      <span className="barLabel">{label}</span>
      {yesPct === null ? (
        <div className="bar empty">no votes</div>
      ) : (
        <div className="bar">
          <div className="yes" style={{ width: `${yesPct}%` }}>{yesPct > 12 && `YES ${yesPct}%`}</div>
          <div className="no" style={{ width: `${100 - yesPct}%` }}>{100 - yesPct > 12 && `NO ${100 - yesPct}%`}</div>
        </div>
      )}
    </div>
  );
}

function awardText(room: RoomView, a: Award, underdog = false) {
  const about = a.aboutId ? ` on ${nameOf(room, a.aboutId)}` : "";
  const doubled = a.reason === "SWING" && underdog ? " (underdog ×2)" : "";
  return `+${a.points} ${REASON[a.reason]}${about}${doubled}`;
}

/** One row of the Mismatch Meter: what a debater said, what they believed, and what the room thought. */
function MeterRow({ room, r, d }: { room: RoomView; r: RoundResult; d: DebaterResult }) {
  const got = r.awards.filter((a) => a.playerId === d.id);
  return (
    <div className={`meterRow ${d.side.toLowerCase()} ${d.bluffing ? "mismatch" : ""}`}>
      <div className="dName">{nameOf(room, d.id)}</div>
      <div className="cell">
        <span className="small">Said</span>
        <SideTag side={d.side} />
      </div>
      <div className="cell">
        <span className="small">Believed</span>
        {d.belief ? <SideTag side={d.belief} /> : <span className="small">skipped</span>}
      </div>
      <div className={`badge ${d.bluffing ? "liar" : "honest"}`}>{d.bluffing ? "⚡ MISMATCH" : "✓ IN SYNC"}</div>
      <div className="cell wide">
        <span className="small">Room said BLUFF</span>
        <div className="miniBar">
          <div style={{ width: `${d.bluffPct ?? 0}%` }} />
        </div>
        <b>{d.bluffPct === null ? "–" : `${d.bluffPct}%`}</b>
      </div>
      <div className="pts">
        {got.length ? got.map((a) => awardText(room, a, d.underdog)).join(" · ") : "no points"}
      </div>
    </div>
  );
}

export function Reveal({ room, r, myId }: { room: RoomView; r: RoundResult; myId?: string }) {
  const mine = myId ? r.awards.filter((a) => a.playerId === myId) : [];
  const reads = r.awards.filter((a) => a.reason === "SHARP" || a.reason === "LONE_WOLF");
  return (
    <div className="reveal">
      <div className="promptCard small">“{r.prompt}”</div>
      <h3>Mismatch Meter</h3>
      <div className="meter">
        {r.debaters.map((d) => (
          <MeterRow key={d.id} room={room} r={r} d={d} />
        ))}
      </div>
      <div className="bars">
        <Bar label="Before" yesPct={r.beforeYesPct} />
        <Bar label="After" yesPct={r.afterYesPct} />
      </div>
      {reads.length > 0 && (
        <div className="small center">
          🎯{" "}
          {reads
            .map((a) => `${nameOf(room, a.playerId)} read ${nameOf(room, a.aboutId ?? null)}${a.reason === "LONE_WOLF" ? " 🐺" : ""}`)
            .join(" · ")}
        </div>
      )}
      {r.smallRoom && <div className="small center">Fewer than 2 voters, so only Swing and Sharp Read count this round.</div>}
      {myId && (
        <div className="mine">
          {mine.length ? `You scored +${mine.reduce((s, a) => s + a.points, 0)} this round` : "No points for you this round"}
          {mine.length > 0 && <div className="small">{mine.map((a) => awardText(room, a)).join(" · ")}</div>}
        </div>
      )}
    </div>
  );
}

export function Scoreboard({ room }: { room: RoomView }) {
  const sorted = [...room.players].sort((a, b) => b.score - a.score);
  return (
    <ol className="scores">
      {sorted.map((p) => (
        <li key={p.id} className={p.online ? "" : "offline"}>
          <span>{p.name}</span>
          <b>{p.score}</b>
        </li>
      ))}
    </ol>
  );
}

export function Podium({ room }: { room: RoomView }) {
  const [first, second, third] = [...room.players].sort((a, b) => b.score - a.score);
  const step = (p: typeof first, place: number) =>
    p && (
      <div className={`step p${place}`}>
        <div className="pName">{p.name}</div>
        <div className="pScore">{p.score}</div>
        <div className="block">{place}</div>
      </div>
    );
  return (
    <div className="podium">
      {step(second, 2)}
      {step(first, 1)}
      {step(third, 3)}
    </div>
  );
}
