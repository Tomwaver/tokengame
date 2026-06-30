import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { io } from "socket.io-client";
import "./styles.css";

const SERVER_URL = import.meta.env.VITE_SERVER_URL || (import.meta.env.DEV ? "http://localhost:3001" : window.location.origin);

function getInviteRoomFromUrl() {
  const params = new URLSearchParams(window.location.search);
  return params.get("room");
}

function makeInviteLink(roomId) {
  const url = new URL(window.location.href);
  url.searchParams.set("room", roomId);
  return url.toString();
}

function App() {
  const [nickname, setNickname] = useState(localStorage.getItem("tokenRobotNickname") || "");
  const [screen, setScreen] = useState(getInviteRoomFromUrl() ? "join" : "start");
  const [socket, setSocket] = useState(null);
  const [room, setRoom] = useState(null);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const roomFromUrl = getInviteRoomFromUrl();

  useEffect(() => {
    const nextSocket = io(SERVER_URL, { transports: ["websocket"] });
    setSocket(nextSocket);

    nextSocket.on("room:created", ({ roomId }) => {
      window.history.replaceState(null, "", `?room=${roomId}`);
      setScreen("waiting");
    });

    nextSocket.on("room:update", (nextRoom) => {
      setRoom(nextRoom);
      if (nextRoom.status === "waiting") setScreen("waiting");
      if (nextRoom.status === "playing") setScreen("game");
      if (nextRoom.status === "finished") setScreen("result");
    });

    nextSocket.on("room:error", (message) => {
      setError(message);
      setScreen("start");
    });

    return () => nextSocket.disconnect();
  }, []);

  const canSubmit = nickname.trim().length > 0;
  const inviteLink = room?.id ? makeInviteLink(room.id) : "";

  function rememberName() {
    localStorage.setItem("tokenRobotNickname", nickname.trim());
  }

  function createGame() {
    if (!socket || !canSubmit) return;
    rememberName();
    setError("");
    socket.emit("room:create", { nickname });
  }

  function joinGame() {
    if (!socket || !canSubmit || !roomFromUrl) return;
    rememberName();
    setError("");
    socket.emit("room:join", { roomId: roomFromUrl, nickname });
  }

  async function copyInvite() {
    await navigator.clipboard.writeText(inviteLink);
    setCopied(true);
    setTimeout(() => setCopied(false), 1200);
  }

  function resetToStart() {
    window.history.replaceState(null, "", window.location.pathname);
    setRoom(null);
    setError("");
    setScreen("start");
  }

  return (
    <main className="shell">
      <section className="brand">
        <p className="eyebrow">two pilots / one arena / 90 seconds</p>
        <h1>TOKEN ROBOT: DUEL ARENA</h1>
      </section>

      {screen === "start" && (
        <StartPanel
          nickname={nickname}
          setNickname={setNickname}
          canSubmit={canSubmit}
          error={error}
          onCreate={createGame}
        />
      )}

      {screen === "join" && (
        <JoinPanel
          nickname={nickname}
          setNickname={setNickname}
          canSubmit={canSubmit}
          roomId={roomFromUrl}
          onJoin={joinGame}
        />
      )}

      {screen === "waiting" && room && (
        <WaitingPanel
          room={room}
          inviteLink={inviteLink}
          copied={copied}
          onCopy={copyInvite}
          onLeave={resetToStart}
        />
      )}

      {screen === "game" && room && socket && <GameScreen room={room} socket={socket} />}

      {screen === "result" && room && <ResultScreen room={room} onReset={resetToStart} />}
    </main>
  );
}

function NameField({ nickname, setNickname }) {
  return (
    <label className="field">
      <span>Nickname</span>
      <input
        value={nickname}
        maxLength={18}
        placeholder="z.B. NeonBot"
        onChange={(event) => setNickname(event.target.value)}
        onKeyDown={(event) => event.stopPropagation()}
      />
    </label>
  );
}

function StartPanel({ nickname, setNickname, canSubmit, error, onCreate }) {
  return (
    <section className="panel">
      <NameField nickname={nickname} setNickname={setNickname} />
      <button className="primary" disabled={!canSubmit} onClick={onCreate}>
        Spiel erstellen
      </button>
      {error && <p className="error">{error}</p>}
    </section>
  );
}

function JoinPanel({ nickname, setNickname, canSubmit, roomId, onJoin }) {
  return (
    <section className="panel">
      <p className="statusLine">Invite erkannt: Raum <strong>{roomId}</strong></p>
      <NameField nickname={nickname} setNickname={setNickname} />
      <button className="primary" disabled={!canSubmit} onClick={onJoin}>
        Raum beitreten
      </button>
    </section>
  );
}

function WaitingPanel({ room, inviteLink, copied, onCopy, onLeave }) {
  return (
    <section className="panel wide">
      <div className="roomHeader">
        <div>
          <p className="eyebrow">Raum bereit</p>
          <h2>{room.id}</h2>
        </div>
        <button className="secondary" onClick={onLeave}>Zurueck</button>
      </div>
      <div className="inviteBox">
        <input value={inviteLink} readOnly onFocus={(event) => event.target.select()} />
        <button className="primary compact" onClick={onCopy}>{copied ? "Kopiert" : "Link kopieren"}</button>
      </div>
      <p className="waitingPulse">Warte auf zweiten Spieler...</p>
      <PlayerList players={room.players} />
    </section>
  );
}

function GameScreen({ room, socket }) {
  useKeyboardInput(socket);

  const sortedPlayers = [...room.players].sort((a, b) => a.slot - b.slot);
  const timeLeft = Math.ceil(room.timeLeftMs / 1000);

  return (
    <section className="gameLayout">
      <div className="hud">
        <Scoreboard players={sortedPlayers} />
        <div className="timer">{timeLeft}s</div>
      </div>
      <Arena room={room} />
    </section>
  );
}

function ResultScreen({ room, onReset }) {
  const sortedPlayers = [...room.players].sort((a, b) => b.score - a.score);
  return (
    <section className="panel wide">
      <p className="eyebrow">Runde beendet</p>
      <h2>{room.winner?.nickname || "Unentschieden"}</h2>
      <p className="statusLine">
        {room.winner?.id ? `Gewinnt mit ${room.winner.score} Punkten.` : `Beide Roboter landen bei ${room.winner?.score || 0} Punkten.`}
      </p>
      <Scoreboard players={sortedPlayers} />
      <button className="primary" onClick={onReset}>Neues Spiel vorbereiten</button>
    </section>
  );
}

function Scoreboard({ players }) {
  return (
    <div className="scoreboard">
      {players.map((player) => (
        <div className="score" key={player.id}>
          <span className={`pilot p${player.slot}`}>{player.nickname}</span>
          <strong>{player.score}</strong>
        </div>
      ))}
    </div>
  );
}

function PlayerList({ players }) {
  return (
    <div className="playerList">
      {players.map((player) => (
        <div className="playerChip" key={player.id}>
          <span className={`dot p${player.slot}`} />
          {player.nickname}
        </div>
      ))}
      {players.length < 2 && <div className="playerChip muted">Offener Slot</div>}
    </div>
  );
}

function Arena({ room }) {
  return (
    <div className="arena" style={{ aspectRatio: `${room.arena.width} / ${room.arena.height}` }}>
      <div className="gridGlow" />
      {room.orbs.map((orb) => (
        <div
          className="orb"
          key={orb.id}
          style={{
            left: `${(orb.x / room.arena.width) * 100}%`,
            top: `${(orb.y / room.arena.height) * 100}%`
          }}
        />
      ))}
      {room.players.map((player) => (
        <div
          className={`robot p${player.slot}`}
          key={player.id}
          style={{
            left: `${(player.x / room.arena.width) * 100}%`,
            top: `${(player.y / room.arena.height) * 100}%`
          }}
        >
          <span />
        </div>
      ))}
    </div>
  );
}

function useKeyboardInput(socket) {
  const keys = useRef({ up: false, down: false, left: false, right: false });
  const lastPayload = useRef("");

  useEffect(() => {
    function send() {
      const payload = JSON.stringify(keys.current);
      if (payload !== lastPayload.current) {
        lastPayload.current = payload;
        socket.emit("player:input", keys.current);
      }
    }

    function setKey(event, pressed) {
      const key = event.key.toLowerCase();
      const map = { w: "up", a: "left", s: "down", d: "right" };
      if (!map[key]) return;
      event.preventDefault();
      keys.current = { ...keys.current, [map[key]]: pressed };
      send();
    }

    function onDown(event) {
      setKey(event, true);
    }

    function onUp(event) {
      setKey(event, false);
    }

    window.addEventListener("keydown", onDown);
    window.addEventListener("keyup", onUp);
    return () => {
      window.removeEventListener("keydown", onDown);
      window.removeEventListener("keyup", onUp);
      socket.emit("player:input", { up: false, down: false, left: false, right: false });
    };
  }, [socket]);
}

createRoot(document.getElementById("root")).render(<App />);
