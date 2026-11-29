// Express + Socket.IO. Serves the client through Vite in dev (one port, hot
// reload) or from client/dist in production, and keeps every room in memory.

import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { networkInterfaces } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import { Server, type Socket } from "socket.io";
import type { ClientToServer, ServerToClient } from "@bluff-bet/shared/protocol";
import { Room } from "./room";

const rootDir = fileURLToPath(new URL("../..", import.meta.url));
const clientDir = path.join(rootDir, "client");
const PORT = Number(process.env.PORT ?? 3000);
const isProd = process.env.NODE_ENV === "production";

function lanAddress(): string {
  for (const addresses of Object.values(networkInterfaces())) {
    for (const a of addresses ?? []) if (a.family === "IPv4" && !a.internal) return a.address;
  }
  return "localhost";
}
// Phones can't open "localhost", so the join link uses the LAN address locally.
// On Render (or anywhere with PUBLIC_URL set) it uses the public address instead.
const lanUrl = process.env.PUBLIC_URL ?? process.env.RENDER_EXTERNAL_URL ?? `http://${lanAddress()}:${PORT}`;

const app = express();
const httpServer = createServer(app);
const io = new Server<ClientToServer, ServerToClient>(httpServer, { pingInterval: 10_000, pingTimeout: 8_000 });

const rooms = new Map<string, Room>();
type Seat = { code: string; playerId: string | null };
const seats = new Map<string, Seat>(); // socket.id -> where it sits

function broadcast(room: Room) {
  for (const [socketId, seat] of seats) {
    if (seat.code !== room.code) continue;
    io.to(socketId).emit("state", { ...room.view(seat.playerId), joinUrl: lanUrl, serverNow: Date.now() });
  }
}

function newCode() {
  const letters = "ABCDEFGHJKLMNPQRSTUVWXYZ"; // no I or O, they look like 1 and 0
  let code = "";
  do code = Array.from({ length: 4 }, () => letters[Math.floor(Math.random() * letters.length)]).join("");
  while (rooms.has(code));
  return code;
}

const cleanName = (name: unknown) => String(name ?? "").trim().slice(0, 16);

io.on("connection", (socket: Socket<ClientToServer, ServerToClient>) => {
  const seat = () => seats.get(socket.id);
  const myRoom = () => rooms.get(seat()?.code ?? "");
  const sit = (room: Room, playerId: string | null) => {
    seats.set(socket.id, { code: room.code, playerId });
    if (playerId) room.setOnline(playerId, true);
    else broadcast(room);
  };

  socket.on("room:create", ({ name }, ack) => {
    const n = cleanName(name);
    if (!n) return ack({ ok: false, error: "Enter a nickname." });
    const code = newCode();
    const playerId = randomUUID();
    const room = new Room(code, playerId, () => broadcast(room));
    rooms.set(code, room);
    room.addPlayer(playerId, n);
    ack({ ok: true, code, playerId });
    sit(room, playerId);
  });

  socket.on("room:join", ({ code, name }, ack) => {
    const room = rooms.get(String(code).toUpperCase().trim());
    const n = cleanName(name);
    if (!room) return ack({ ok: false, error: "No room with that code." });
    if (!n) return ack({ ok: false, error: "Enter a nickname." });
    if ([...room.players.values()].some((p) => p.name.toLowerCase() === n.toLowerCase()))
      return ack({ ok: false, error: "That nickname is taken in this room." });
    const playerId = randomUUID();
    room.addPlayer(playerId, n);
    ack({ ok: true, code: room.code, playerId });
    sit(room, playerId);
  });

  socket.on("room:rejoin", ({ code, playerId }, ack) => {
    const room = rooms.get(code);
    if (!room || !room.players.has(playerId)) return ack({ ok: false, error: "That game has ended." });
    ack({ ok: true });
    sit(room, playerId);
  });

  socket.on("room:watch", ({ code }, ack) => {
    const room = rooms.get(String(code).toUpperCase().trim());
    if (!room) return ack({ ok: false, error: "No room with that code." });
    ack({ ok: true });
    sit(room, null);
  });

  const asHost = (fn: (room: Room) => void) => () => {
    const room = myRoom();
    if (room && seat()?.playerId === room.hostId) fn(room);
  };
  socket.on("host:start", asHost((r) => r.start()));
  socket.on("host:next", asHost((r) => r.next()));
  socket.on("host:playAgain", asHost((r) => r.playAgain()));

  const asPlayer = <A extends unknown[]>(fn: (room: Room, playerId: string, ...args: A) => void) =>
    (...args: A) => {
      const room = myRoom();
      const id = seat()?.playerId;
      if (room && id) fn(room, id, ...args);
    };
  socket.on("prompt:set", asPlayer((r, id, { text }: { text: string }) => r.setPrompt(id, String(text ?? ""))));
  socket.on("prompt:random", asPlayer((r, id) => r.randomPrompt(id)));
  socket.on("vote:pre", asPlayer((r, id, { side }) => (side === "YES" || side === "NO") && r.preVote(id, side)));
  socket.on(
    "vote:final",
    asPlayer((r, id, { finalVote, reads }) => {
      if ((finalVote === "YES" || finalVote === "NO") && reads && typeof reads === "object") r.finalVote(id, finalVote, reads);
    }),
  );

  socket.on("disconnect", () => {
    const s = seat();
    seats.delete(socket.id);
    const room = rooms.get(s?.code ?? "");
    if (!room || !s?.playerId) return;
    const stillHere = [...seats.values()].some((o) => o.playerId === s.playerId);
    if (!stillHere) room.setOnline(s.playerId, false);
  });
});

// Rooms with nobody connected for 30 minutes are dropped.
setInterval(() => {
  for (const room of rooms.values()) {
    const anyone = [...seats.values()].some((s) => s.code === room.code);
    if (anyone) room.idleSince = null;
    else if (!room.idleSince) room.idleSince = Date.now();
    else if (Date.now() - room.idleSince > 30 * 60_000) {
      room.dispose();
      rooms.delete(room.code);
    }
  }
}, 60_000).unref();

app.get("/health", (_req, res) => res.json({ ok: true, rooms: rooms.size }));
app.get("/screen", (_req, res) => res.redirect("/screen.html"));

if (isProd) {
  app.use(express.static(path.join(clientDir, "dist")));
} else {
  const { createServer: createViteServer } = await import("vite");
  const vite = await createViteServer({
    root: clientDir,
    configFile: path.join(clientDir, "vite.config.ts"),
    server: { middlewareMode: true, hmr: { server: httpServer } },
    appType: "mpa",
  });
  app.use(vite.middlewares);
}

httpServer.listen(PORT, "0.0.0.0", () => {
  console.log(`Bluff Bet ${isProd ? "(production)" : "(dev)"}`);
  console.log(`  Phones:     ${lanUrl}/`);
  console.log(`  Big screen: http://localhost:${PORT}/screen.html`);
});
