# Token Robot: Duel Arena

Ein kleiner 2-Spieler-Browsergame-Prototyp mit React, Vite, Express und Socket.IO.

## Start

```bash
npm install
npm run dev
```

Frontend: http://localhost:5173  
Backend Healthcheck: http://localhost:3001/health

## Online deployen

Die App ist fuer ein Single-Service-Deployment vorbereitet: Express liefert in Production auch das gebaute React-Frontend aus. WebSockets laufen dann ueber dieselbe Domain.

### Render

1. Projekt in ein GitHub-Repository hochladen.
2. Bei Render "New Web Service" aus diesem Repository erstellen.
3. Render erkennt `render.yaml` automatisch.
4. Nach dem Deploy die Render-URL oeffnen und den Invite-Link mit Spieler 2 teilen.

Manuelle Render-Einstellungen, falls du ohne `render.yaml` arbeitest:

```text
Build Command: npm install && npm run build
Start Command: npm start
Environment: NODE_ENV=production
```

### Railway

Railway kann dieselben Commands verwenden:

```text
Build Command: npm run build
Start Command: npm start
```

Wichtig: Das Hosting muss dauerhaft laufende Node-Server und WebSockets unterstuetzen.

## Spielablauf

1. Spieler 1 gibt einen Nickname ein und erstellt ein Spiel.
2. Spieler 1 kopiert den Invite-Link.
3. Spieler 2 oeffnet den Invite-Link, gibt einen Nickname ein und tritt bei.
4. Die 90-Sekunden-Runde startet automatisch.
5. Beide Spieler bewegen sich mit WASD.
6. Energie-Orbs geben beim Beruehren 1 Punkt.
7. Der Server berechnet Bewegung, Kollisionen, Punkte und Gewinner.

## Projektstruktur

```text
server/
  index.js          Express + Socket.IO authoritative game server
client/src/
  main.jsx          React screens and socket client
  styles.css        Futuristic dark/orange styling
```

Keine Accounts, keine Datenbank, keine Persistenz.
