// The player's phone: join, then one screen per phase.

import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { MIN_PLAYERS, type Read, type Side, type StateMessage } from "@bluff-bet/shared/protocol";
import { socket, useRoomState } from "./socket";
import { nameOf, PHASE_LABEL, Podium, Reveal, Scoreboard, SideTag, Timer } from "./ui";
import "./style.css";

// sessionStorage, so each browser tab can be a separate player when testing on one laptop.
const SEAT_KEY = "bluffbet-seat";
const loadSeat = () => {
  try {
    return JSON.parse(sessionStorage.getItem(SEAT_KEY) ?? "null") as { code: string; playerId: string } | null;
  } catch {
    return null;
  }
};
const saveSeat = (seat: { code: string; playerId: string } | null) => {
  try {
    if (seat) sessionStorage.setItem(SEAT_KEY, JSON.stringify(seat));
    else sessionStorage.removeItem(SEAT_KEY);
  } catch {
    /* private mode: rejoin after refresh won't work, everything else does */
  }
};

function App() {
  const [state, setState] = useRoomState();
  const [error, setError] = useState("");

  // Rejoin silently after a refresh or a dropped connection.
  useEffect(() => {
    const rejoin = () => {
      const seat = loadSeat();
      if (!seat) return;
      socket.emit("room:rejoin", seat, (res) => {
        if (!res.ok) {
          saveSeat(null);
          setState(null);
        }
      });
    };
    socket.on("connect", rejoin);
    if (socket.connected) rejoin();
    return () => void socket.off("connect", rejoin);
  }, [setState]);

  if (!state?.me) return <Join error={error} setError={setError} />;
  return <Game s={state} leave={() => (saveSeat(null), location.reload())} />;
}

function Join({ error, setError }: { error: string; setError: (e: string) => void }) {
  const params = new URLSearchParams(location.search);
  const [name, setName] = useState("");
  const [code, setCode] = useState(params.get("room") ?? "");
  const done = (res: { ok: true; code: string; playerId: string } | { ok: false; error: string }) => {
    if (res.ok) saveSeat({ code: res.code, playerId: res.playerId });
    else setError(res.error);
  };
  return (
    <main className="phone join">
      <h1 className="logo">
        Bluff<span>Bet</span>
      </h1>
      <p className="tagline">Say what you don't believe. Don't get caught.</p>
      <label>
        Nickname
        <input value={name} maxLength={16} onChange={(e) => setName(e.target.value)} placeholder="e.g. Sam" />
      </label>
      <label>
        Room code
        <input
          value={code}
          maxLength={4}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          placeholder="ABCD"
          className="codeInput"
        />
      </label>
      <button className="primary" disabled={!name.trim() || code.length !== 4} onClick={() => socket.emit("room:join", { code, name }, done)}>
        Join room
      </button>
      <div className="or">or</div>
      <button disabled={!name.trim()} onClick={() => socket.emit("room:create", { name }, done)}>
        Host a new room
      </button>
      {error && <p className="error">{error}</p>}
    </main>
  );
}

function Game({ s, leave }: { s: StateMessage; leave: () => void }) {
  const me = s.me!;
  const isHost = me.id === s.hostId;
  return (
    <main className="phone">
      <header className="top">
        <span className="roomCode">{s.code}</span>
        <span className="phaseName">
          {s.phase !== "LOBBY" && s.phase !== "PODIUM" && `Round ${s.round} · `}
          {PHASE_LABEL[s.phase]}
        </span>
        <Timer endsAt={s.endsAt} />
      </header>
      <section className="body">
        <PhaseView s={s} />
      </section>
      {isHost && (
        <footer className="hostBar">
          {s.phase === "LOBBY" && (
            <button className="primary" disabled={s.players.length < MIN_PLAYERS} onClick={() => socket.emit("host:start")}>
              {s.players.length < MIN_PLAYERS ? `Need ${MIN_PLAYERS} players to start` : "Start game"}
            </button>
          )}
          {s.phase === "PODIUM" && (
            <button className="primary" onClick={() => socket.emit("host:playAgain")}>
              Play again
            </button>
          )}
          {s.phase !== "LOBBY" && s.phase !== "PODIUM" && (
            <button className="ghost" onClick={() => socket.emit("host:next")}>
              Force next phase ⏭
            </button>
          )}
        </footer>
      )}
      {s.phase === "LOBBY" && !isHost && (
        <button className="link" onClick={leave}>
          Leave room
        </button>
      )}
    </main>
  );
}

function PhaseView({ s }: { s: StateMessage }) {
  const me = s.me!;
  const isDebater = me.id === s.debaterYesId || me.id === s.debaterNoId;
  const mySide: Side | null = me.id === s.debaterYesId ? "YES" : me.id === s.debaterNoId ? "NO" : null;

  switch (s.phase) {
    case "LOBBY":
      return (
        <>
          <p className="hint">Share the code. Big screen: open {location.origin}/screen.html?room={s.code}</p>
          <ul className="players">
            {s.players.map((p) => (
              <li key={p.id} className={p.online ? "" : "offline"}>
                {p.name}
                {p.id === s.hostId && " 👑"}
                {p.id === me.id && " (you)"}
              </li>
            ))}
          </ul>
          <p className="hint">
            {s.players.length} joined{me.id !== s.hostId && " · waiting for the host to start"}
          </p>
        </>
      );

    case "PROMPT":
      return me.id === s.prompterId ? <PromptEntry /> : <p className="wait">✍️ {nameOf(s, s.prompterId)} is picking the prompt…</p>;

    case "PREVOTE":
      return (
        <>
          <div className="promptCard">“{s.prompt}”</div>
          {me.preVote ? (
            <p className="wait">
              Locked in <SideTag side={me.preVote} />
              <br />
              <span className="count">
                {s.votedCount}/{s.voterCount} voted
              </span>
            </p>
          ) : (
            <>
              <p className="hint">What do you really think? Nobody sees this.</p>
              <div className="yesno">
                <button className="yesBtn" onClick={() => socket.emit("vote:pre", { side: "YES" })}>
                  YES
                </button>
                <button className="noBtn" onClick={() => socket.emit("vote:pre", { side: "NO" })}>
                  NO
                </button>
              </div>
              <p className="count">
                {s.votedCount}/{s.voterCount} voted
              </p>
            </>
          )}
        </>
      );

    case "DEBATE":
      if (isDebater && mySide) {
        const bluffing = me.preVote !== null && me.preVote !== mySide;
        return (
          <div className={`hotSeat ${mySide.toLowerCase()}`}>
            <div className="big">🔥 You're in the hot seat</div>
            <div className="assign">
              Argue <SideTag side={mySide} />
            </div>
            <div className="promptCard small">“{s.prompt}”</div>
            <div className={`secret ${bluffing ? "liar" : "honest"}`}>
              {me.preVote === null
                ? "You skipped the pre-vote, so you're telling the truth either way."
                : bluffing
                  ? `You secretly said ${me.preVote}. You're bluffing, so sell it! +150 if under half the room calls BLUFF.`
                  : "You actually believe this. +50 if most of the room thinks you're bluffing anyway."}
            </div>
            <p className="hint">Vs {nameOf(s, mySide === "YES" ? s.debaterNoId : s.debaterYesId)}</p>
          </div>
        );
      }
      return (
        <>
          <div className="promptCard small">“{s.prompt}”</div>
          <div className="matchup">
            <div className="yes">
              {nameOf(s, s.debaterYesId)}
              <SideTag side="YES" />
            </div>
            <div className="vs">VS</div>
            <div className="no">
              {nameOf(s, s.debaterNoId)}
              <SideTag side="NO" />
            </div>
          </div>
          <p className="hint">Listen closely. Who's saying what they don't believe?</p>
        </>
      );

    case "VOTE":
      if (isDebater)
        return (
          <p className="wait">
            🗳️ The room is voting on you…
            <br />
            <span className="count">
              {s.votedCount}/{s.voterCount} voted
            </span>
          </p>
        );
      if (me.finalVote)
        return (
          <p className="wait">
            Votes in ✅
            <br />
            <span className="count">
              {s.votedCount}/{s.voterCount} voted
            </span>
          </p>
        );
      return <FinalVote s={s} />;

    case "REVEAL": {
      const r = s.results[s.results.length - 1];
      return r ? (
        <>
          <Reveal room={s} r={r} myId={me.id} />
          <Scoreboard room={s} />
        </>
      ) : null;
    }

    case "PODIUM":
      return (
        <>
          <h2 className="center">🏁 Final scores</h2>
          <Podium room={s} />
          <Scoreboard room={s} />
        </>
      );
  }
}

function PromptEntry() {
  const [text, setText] = useState("");
  return (
    <>
      <p className="hint">You pick this round's prompt. Make it a YES/NO statement people disagree on.</p>
      <textarea value={text} maxLength={120} onChange={(e) => setText(e.target.value)} placeholder="e.g. Cereal is a soup." />
      <button className="primary" disabled={!text.trim()} onClick={() => socket.emit("prompt:set", { text })}>
        Use my prompt
      </button>
      <button onClick={() => socket.emit("prompt:random")}>🎲 Random</button>
    </>
  );
}

function FinalVote({ s }: { s: StateMessage }) {
  const [finalVote, setFinalVote] = useState<Side | null>(null);
  const [reads, setReads] = useState<Record<string, Read>>({});
  const debaters = [s.debaterYesId!, s.debaterNoId!];
  const ready = finalVote && debaters.every((id) => reads[id]);
  return (
    <>
      <div className="promptCard small">“{s.prompt}”</div>
      <h3>What do you think now?</h3>
      <div className="yesno">
        <button className={`yesBtn ${finalVote === "YES" ? "picked" : ""}`} onClick={() => setFinalVote("YES")}>
          YES
        </button>
        <button className={`noBtn ${finalVote === "NO" ? "picked" : ""}`} onClick={() => setFinalVote("NO")}>
          NO
        </button>
      </div>
      <h3>Truth or bluff?</h3>
      {debaters.map((id) => (
        <div key={id} className="readRow">
          <span>
            {nameOf(s, id)} <SideTag side={id === s.debaterYesId ? "YES" : "NO"} />
          </span>
          <div className="grid2">
            {(["TRUTH", "BLUFF"] as const).map((r) => (
              <button key={r} className={reads[id] === r ? "picked" : ""} onClick={() => setReads({ ...reads, [id]: r })}>
                {r === "TRUTH" ? "😇 Truth" : "🤥 Bluff"}
              </button>
            ))}
          </div>
        </div>
      ))}
      <button className="primary" disabled={!ready} onClick={() => finalVote && socket.emit("vote:final", { finalVote, reads })}>
        Lock in votes
      </button>
      <p className="count">
        {s.votedCount}/{s.voterCount} voted
      </p>
    </>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
