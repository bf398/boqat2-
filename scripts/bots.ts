// Fills a room with fake players so you can try the game alone.
//   npm run bots -- ABCD 4            (4 bots join room ABCD)
//   npm run bots -- ABCD 4 http://localhost:3000
// Bots pick prompts, pre-vote and vote at random after a short pause.

import { io } from "socket.io-client";
import { PROMPTS, type ClientToServer, type Read, type ServerToClient, type Side, type StateMessage } from "../shared/protocol";
import type { Socket } from "socket.io-client";

const [code = "", countArg = "4", url = "http://localhost:3000"] = process.argv.slice(2);
if (code.length !== 4) {
  console.error("Usage: npm run bots -- <ROOM CODE> [count] [server url]");
  process.exit(1);
}
const NAMES = ["Riley", "Jordan", "Priya", "Kofi", "Mei", "Tomás", "Aisha", "Finn", "Noor", "Leo"];
const pick = <T,>(xs: readonly T[]) => xs[Math.floor(Math.random() * xs.length)]!;
const side = (): Side => (Math.random() < 0.5 ? "YES" : "NO");
const later = (fn: () => void) => setTimeout(fn, 800 + Math.random() * 2500);

for (let i = 0; i < Number(countArg); i++) {
  const s: Socket<ServerToClient, ClientToServer> = io(url, { transports: ["websocket"] });
  const name = `${NAMES[i % NAMES.length]}${i >= NAMES.length ? i : ""} 🤖`;
  let acted = ""; // the phase+round we last acted in, so each bot acts once per phase
  s.on("connect", () =>
    s.emit("room:join", { code, name }, (res) => {
      if (!res.ok) console.error(`${name}: ${res.error}`);
      else console.log(`${name} joined ${res.code}`);
    }),
  );
  s.on("state", (st: StateMessage) => {
    const me = st.me;
    const key = `${st.round}:${st.phase}`;
    if (!me || acted === key) return;
    if (st.phase === "PROMPT" && st.prompterId === me.id) {
      acted = key;
      later(() => (Math.random() < 0.5 ? s.emit("prompt:random") : s.emit("prompt:set", { text: pick(PROMPTS) })));
    }
    if (st.phase === "PREVOTE" && !me.preVote) {
      acted = key;
      later(() => s.emit("vote:pre", { side: side() }));
    }
    const debating = me.id === st.debaterYesId || me.id === st.debaterNoId;
    if (st.phase === "VOTE" && !debating && !me.finalVote) {
      acted = key;
      const read = (): Read => (Math.random() < 0.5 ? "TRUTH" : "BLUFF");
      later(() => s.emit("vote:final", { finalVote: side(), reads: { [st.debaterYesId!]: read(), [st.debaterNoId!]: read() } }));
    }
  });
}
