import express from "express";
import { createServer } from "http";
import { nanoid } from "nanoid";
import path from "path";
import { Server } from "socket.io";
import { fileURLToPath } from "url";

const PORT = process.env.PORT || 3001;
const isProduction = process.env.NODE_ENV === "production";
const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN || (isProduction ? undefined : "http://localhost:5173");
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distPath = path.resolve(__dirname, "../dist");

const ARENA = { width: 920, height: 560 };
const PLAYER_SIZE = 34;
const PLAYER_SPEED = 285;
const ORB_RADIUS = 12;
const ROUND_MS = 90_000;
const TICK_RATE = 1000 / 30;

const app = express();
const httpServer = createServer(app);
const io = new Server(httpServer, CLIENT_ORIGIN ? {
  cors: {
    origin: CLIENT_ORIGIN,
    methods: ["GET", "POST"]
  }
} : {});

const rooms = new Map();

app.get("/health", (_req, res) => {
  res.json({ ok: true, rooms: rooms.size });
});

if (isProduction) {
  app.use(express.static(distPath));
  app.get("*", (_req, res) => {
    res.sendFile(path.join(distPath, "index.html"));
  });
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function distance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function makeOrb() {
  return {
    id: nanoid(8),
    x: Math.round(ORB_RADIUS + Math.random() * (ARENA.width - ORB_RADIUS * 2)),
    y: Math.round(ORB_RADIUS + Math.random() * (ARENA.height - ORB_RADIUS * 2))
  };
}

function makePlayer(socket, nickname, slot) {
  const spawn = slot === 1
    ? { x: ARENA.width * 0.25, y: ARENA.height * 0.5 }
    : { x: ARENA.width * 0.75, y: ARENA.height * 0.5 };

  return {
    id: socket.id,
    nickname,
    slot,
    x: spawn.x,
    y: spawn.y,
    score: 0,
    input: { up: false, down: false, left: false, right: false }
  };
}

function publicRoom(room) {
  return {
    id: room.id,
    status: room.status,
    arena: ARENA,
    players: [...room.players.values()].map((player) => ({
      id: player.id,
      nickname: player.nickname,
      slot: player.slot,
      x: player.x,
      y: player.y,
      score: player.score
    })),
    orbs: room.orbs,
    startedAt: room.startedAt,
    endsAt: room.endsAt,
    winner: room.winner,
    timeLeftMs: room.endsAt ? Math.max(0, room.endsAt - Date.now()) : ROUND_MS
  };
}

function emitRoom(room) {
  io.to(room.id).emit("room:update", publicRoom(room));
}

function createRoom(socket, nickname) {
  const id = nanoid(7);
  const room = {
    id,
    status: "waiting",
    players: new Map(),
    orbs: Array.from({ length: 5 }, makeOrb),
    startedAt: null,
    endsAt: null,
    winner: null,
    interval: null
  };

  room.players.set(socket.id, makePlayer(socket, nickname, 1));
  rooms.set(id, room);
  socket.join(id);
  socket.data.roomId = id;
  socket.emit("room:created", { roomId: id });
  emitRoom(room);
}

function joinRoom(socket, roomId, nickname) {
  const room = rooms.get(roomId);

  if (!room) {
    socket.emit("room:error", "Dieser Raum existiert nicht mehr.");
    return;
  }

  if (room.players.has(socket.id)) {
    emitRoom(room);
    return;
  }

  if (room.players.size >= 2) {
    socket.emit("room:error", "Dieser Raum ist bereits voll.");
    return;
  }

  room.players.set(socket.id, makePlayer(socket, nickname, 2));
  socket.join(room.id);
  socket.data.roomId = room.id;
  startRound(room);
  emitRoom(room);
}

function startRound(room) {
  room.status = "playing";
  room.startedAt = Date.now();
  room.endsAt = room.startedAt + ROUND_MS;
  room.winner = null;

  if (room.interval) {
    clearInterval(room.interval);
  }

  room.interval = setInterval(() => tickRoom(room), TICK_RATE);
}

function finishRound(room) {
  room.status = "finished";
  clearInterval(room.interval);
  room.interval = null;

  const players = [...room.players.values()];
  const highScore = Math.max(...players.map((player) => player.score));
  const winners = players.filter((player) => player.score === highScore);
  room.winner = winners.length === 1
    ? { id: winners[0].id, nickname: winners[0].nickname, score: winners[0].score }
    : { id: null, nickname: "Unentschieden", score: highScore };

  emitRoom(room);
}

function tickRoom(room) {
  if (room.status !== "playing") return;

  const now = Date.now();
  const dt = TICK_RATE / 1000;

  for (const player of room.players.values()) {
    let dx = 0;
    let dy = 0;

    if (player.input.left) dx -= 1;
    if (player.input.right) dx += 1;
    if (player.input.up) dy -= 1;
    if (player.input.down) dy += 1;

    if (dx !== 0 || dy !== 0) {
      const length = Math.hypot(dx, dy);
      player.x += (dx / length) * PLAYER_SPEED * dt;
      player.y += (dy / length) * PLAYER_SPEED * dt;
      player.x = clamp(player.x, PLAYER_SIZE / 2, ARENA.width - PLAYER_SIZE / 2);
      player.y = clamp(player.y, PLAYER_SIZE / 2, ARENA.height - PLAYER_SIZE / 2);
    }

    for (const orb of [...room.orbs]) {
      if (distance(player, orb) <= PLAYER_SIZE / 2 + ORB_RADIUS) {
        player.score += 1;
        room.orbs = room.orbs.filter((candidate) => candidate.id !== orb.id);
        room.orbs.push(makeOrb());
      }
    }
  }

  if (now >= room.endsAt) {
    finishRound(room);
    return;
  }

  emitRoom(room);
}

function cleanupRoom(roomId) {
  const room = rooms.get(roomId);
  if (!room) return;

  if (room.players.size === 0) {
    if (room.interval) clearInterval(room.interval);
    rooms.delete(roomId);
    return;
  }

  if (room.status === "playing") {
    finishRound(room);
  } else {
    emitRoom(room);
  }
}

io.on("connection", (socket) => {
  socket.on("room:create", ({ nickname }) => {
    createRoom(socket, cleanNickname(nickname));
  });

  socket.on("room:join", ({ roomId, nickname }) => {
    joinRoom(socket, roomId, cleanNickname(nickname));
  });

  socket.on("player:input", (input) => {
    const room = rooms.get(socket.data.roomId);
    const player = room?.players.get(socket.id);
    if (!player || room.status !== "playing") return;

    player.input = {
      up: Boolean(input?.up),
      down: Boolean(input?.down),
      left: Boolean(input?.left),
      right: Boolean(input?.right)
    };
  });

  socket.on("disconnect", () => {
    const roomId = socket.data.roomId;
    const room = rooms.get(roomId);
    if (!room) return;

    room.players.delete(socket.id);
    cleanupRoom(roomId);
  });
});

function cleanNickname(nickname) {
  const trimmed = String(nickname || "").trim().slice(0, 18);
  return trimmed || "Robot Pilot";
}

httpServer.listen(PORT, () => {
  console.log(`Token Robot server running on http://localhost:${PORT}`);
});
