import { useEffect, useState } from "react";
import { io, type Socket } from "socket.io-client";
import type { ClientToServer, ServerToClient, StateMessage } from "@bluff-bet/shared/protocol";

export const socket: Socket<ServerToClient, ClientToServer> = io();

let clockOffset = 0; // server time minus this device's time
export const serverNow = () => Date.now() + clockOffset;

/** The latest room state from the server. */
export function useRoomState() {
  const [state, setState] = useState<StateMessage | null>(null);
  useEffect(() => {
    const on = (s: StateMessage) => {
      clockOffset = s.serverNow - Date.now();
      setState(s);
    };
    socket.on("state", on);
    return () => void socket.off("state", on);
  }, []);
  return [state, setState] as const;
}

/** Seconds left until endsAt, ticking. */
export function useSecondsLeft(endsAt: number | null) {
  const [, tick] = useState(0);
  useEffect(() => {
    if (!endsAt) return;
    const t = setInterval(() => tick((n) => n + 1), 250);
    return () => clearInterval(t);
  }, [endsAt]);
  return endsAt ? Math.max(0, Math.ceil((endsAt - serverNow()) / 1000)) : null;
}
