// The big screen (projector/TV). Watches a room; never shows anyone's secret votes before REVEAL.

import QRCode from "qrcode";
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import type { StateMessage } from "@bluff-bet/shared/protocol";
import { socket, useRoomState } from "./socket";
import { nameOf, PHASE_LABEL, Podium, Reveal, Scoreboard, SideTag, Timer } from "./ui";
import "./style.css";

function App() {
  const [state] = useRoomState();
  const [code, setCode] = useState(new URLSearchParams(location.search).get("room")?.toUpperCase() ?? "");
  const [error, setError] = useState("");

  useEffect(() => {
    if (code.length !== 4) return;
    const watch = () =>
      socket.emit("room:watch", { code }, (res) => {
        if (!res.ok) setError(res.error);
        else {
          setError("");
          history.replaceState(null, "", `?room=${code}`);
        }
      });
    socket.on("connect", watch);
    if (socket.connected) watch();
    return () => void socket.off("connect", watch);
  }, [code]);

  if (!state)
    return (
      <main className="screen center">
        <h1 className="logo huge">
          Bluff<span>Bet</span>
        </h1>
        <label className="screenJoin">
          Room code to show
          <input value={code} maxLength={4} onChange={(e) => setCode(e.target.value.toUpperCase())} className="codeInput" placeholder="ABCD" />
        </label>
        {error && <p className="error">{error}</p>}
      </main>
    );
  return <Stage s={state} />;
}

function Stage({ s }: { s: StateMessage }) {
  return (
    <main className="screen">
      <header className="top">
        <span className="logo">
          Bluff<span>Bet</span>
        </span>
        <span className="phaseName">
          {s.phase !== "LOBBY" && s.phase !== "PODIUM" && `Round ${s.round} of 2 · `}
          {PHASE_LABEL[s.phase]}
        </span>
        <Timer endsAt={s.endsAt} big />
      </header>
      <section className="stage">
        <StageBody s={s} />
      </section>
    </main>
  );
}

function StageBody({ s }: { s: StateMessage }) {
  switch (s.phase) {
    case "LOBBY":
      return <Lobby s={s} />;
    case "PROMPT":
      return <p className="wait huge">✍️ {nameOf(s, s.prompterId)} is picking the prompt…</p>;
    case "PREVOTE":
      return (
        <>
          <div className="promptCard huge">“{s.prompt}”</div>
          <p className="hint big">Everyone: what do you really think? Vote in secret on your phone.</p>
          <div className="count huge">
            {s.votedCount}/{s.voterCount} voted
          </div>
        </>
      );
    case "DEBATE":
    case "VOTE":
      return (
        <>
          <div className="promptCard big">“{s.prompt}”</div>
          <div className="matchup huge">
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
          {s.phase === "DEBATE" ? (
            <p className="hint big">🔥 Debate! At least one of them might be lying…</p>
          ) : (
            <div className="count huge">
              🗳️ {s.votedCount}/{s.voterCount} voted · Who convinced you? Who's lying?
            </div>
          )}
        </>
      );
    case "REVEAL": {
      const r = s.results[s.results.length - 1];
      return r ? (
        <div className="revealStage">
          <Reveal room={s} r={r} />
          <Scoreboard room={s} />
        </div>
      ) : null;
    }
    case "PODIUM":
      return (
        <>
          <Podium room={s} />
          <Scoreboard room={s} />
        </>
      );
  }
}

function Lobby({ s }: { s: StateMessage }) {
  // Opened as localhost, phones need the LAN address instead; anywhere else, this address works.
  const base = ["localhost", "127.0.0.1"].includes(location.hostname) ? s.joinUrl : location.origin;
  const url = `${base}/?room=${s.code}`;
  const [qr, setQr] = useState("");
  useEffect(() => void QRCode.toDataURL(url, { margin: 1, width: 360 }).then(setQr), [url]);
  return (
    <div className="lobby">
      <div>
        <p className="hint big">Join at</p>
        <p className="url">{base.replace(/^https?:\/\//, "")}</p>
        <p className="hint big">with code</p>
        <div className="bigCode">{s.code}</div>
        {qr && <img className="qr" src={qr} alt={`QR code for ${url}`} />}
      </div>
      <div>
        <h2>{s.players.length} joined</h2>
        <ul className="players big">
          {s.players.map((p) => (
            <li key={p.id} className={p.online ? "" : "offline"}>
              {p.name}
              {p.id === s.hostId && " 👑"}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
