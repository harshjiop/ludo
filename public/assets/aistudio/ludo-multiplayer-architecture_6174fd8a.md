# Multiplayer Ludo Game Architecture (Online & Same-Wi-Fi LAN)

## 1. Overview & Core Design Principle
This architecture enables friends to play Ludo together either **online via shared room codes** or **locally over the same Wi-Fi network (LAN)** using a single codebase.

- **Single Source of Truth:** All game rules, dice rolls, turn order, and token movements run on an authoritative Node.js server.
- **Dual Network Support:** The server binds to `0.0.0.0` so local devices on the same router can connect via local IP (`http://<LOCAL-IP>:3000`), while remote players connect via a hosted HTTPS/WSS domain.

---

## 2. Recommended Tech Stack
| Layer | Technology | Purpose |
| :--- | :--- | :--- |
| **Frontend (Client)** | HTML5, CSS3 (Grid/Canvas), Vanilla JS or React | Renders the 15x15 Ludo board, dice animations, and lobby UI |
| **Realtime Transport** | Socket.IO (WebSockets with fallback) | Low-latency bidirectional state sync and room management |
| **Backend (Server)** | Node.js + Express + Socket.IO | Authoritative game engine, RNG dice, room lifecycle |
| **State Storage** | In-Memory `Map` (upgradeable to Redis) | Fast room state access for active matches |

---

## 3. Project Folder Structure
```text
ludo-multiplayer/
├── client/
│   ├── index.html          # Lobby (Create/Join Room) & Game Screen
│   ├── styles.css          # Responsive 15x15 Ludo board layout
│   ├── app.js              # Socket.IO client, UI rendering, input handlers
│   └── board-map.js        # Coordinate mapping for 52 main tiles + home lanes
├── server/
│   ├── index.js            # Express + Socket.IO server bound to 0.0.0.0
│   ├── roomManager.js      # Room creation, joining, reconnect tokens, cleanup
│   ├── gameEngine.js       # Pure Ludo rules: dice RNG, valid moves, captures
│   └── botPlayer.js        # Optional AI fallback when a player disconnects
├── package.json
└── README.md
```

---

## 4. Data Models & State Schema

### Room State Object
```json
{
  "roomId": "LUDO42",
  "status": "PLAYING",
  "maxPlayers": 4,
  "turnIndex": 0,
  "lastDice": 6,
  "consecutiveSixes": 1,
  "canRoll": false,
  "players": [
    {
      "seat": 0,
      "color": "RED",
      "name": "Player 1",
      "socketId": "abc123xyz",
      "reconnectToken": "tok_98a7bc",
      "connected": true,
      "isBot": false,
      "tokens": [-1, 0, 14, 57]
    }
  ],
  "winnerOrder": []
}
```

### Token Position Encoding
- `-1`: Locked in home yard (requires rolling a `6` to enter tile `0`).
- `0` to `50`: Relative steps along the player's 51-step main track.
- `51` to `56`: Colored home stretch lane (safe from opponent captures).
- `57`: Finished in the center home triangle.

---

## 5. Socket.IO Event Protocol

### Client -> Server Events
| Event Name | Payload | Description |
| :--- | :--- | :--- |
| `create_room` | `{ playerName, maxPlayers }` | Creates a new room and assigns Seat 0 (`RED`). |
| `join_room` | `{ roomId, playerName, reconnectToken? }` | Joins an open seat or reclaims a disconnected seat. |
| `start_game` | `{ roomId }` | Host starts the match once 2–4 players have joined. |
| `roll_dice` | `{ roomId }` | Requests a server-generated dice roll (`1–6`). |
| `move_token` | `{ roomId, tokenIndex }` | Requests moving token `0–3` by `lastDice` steps. |

### Server -> Client Events
| Event Name | Payload | Description |
| :--- | :--- | :--- |
| `room_joined` | `{ roomId, seat, reconnectToken }` | Confirms seat assignment and stores reconnect token locally. |
| `room_state` | `RoomState` | Full authoritative snapshot broadcast after every state change. |
| `dice_rolled` | `{ seat, value, validTokens }` | Triggers dice animation and highlights movable tokens. |
| `action_error` | `{ message }` | Notifies client of an invalid move or out-of-turn action. |

---

## 6. Core Ludo Rules & Validation Checklist
1. **Unlocking Tokens:** Rolling a `6` allows moving a token from `-1` to `0` (starting square) OR advancing an active token by `6`.
2. **Extra Turns:** A player earns a bonus roll when they:
   - Roll a `6` (up to 3 consecutive sixes; a third `6` forfeits the turn).
   - Capture an opponent's token.
   - Move a token into the final home square (`57`).
3. **Safe Squares (Star Tiles):** Global board indices `[0, 8, 13, 21, 26, 34, 39, 47]` prevent captures; multiple colors can coexist safely.
4. **Captures:** Landing on a non-safe tile occupied by a single opponent token sends that opponent token back to `-1`.
5. **Auto-Pass:** If `validTokens` is empty after a roll, the server pauses briefly (`1.2s`) so players see the dice result, then advances `turnIndex`.

---

## 7. Running Modes: Same Wi-Fi vs. Online

### Mode A: Same Wi-Fi (Local LAN Play)
1. Connect the host laptop/PC and all players' phones to the **same Wi-Fi router** (avoid Guest Wi-Fi with AP/Client Isolation enabled).
2. Start the server bound to all network interfaces:
   ```js
   server.listen(3000, "0.0.0.0", () => {
     console.log("Ludo server running on port 3000");
   });
   ```
3. Find the host's local IPv4 address:
   - **Windows:** Run `ipconfig` -> look for `IPv4 Address` (e.g., `192.168.1.15`).
   - **macOS / Linux:** Run `ifconfig` or `ip addr` -> look for `inet` under `en0` / `wlan0`.
4. All players open `http://192.168.1.15:3000` in their mobile browsers, enter the room code, and play with near-zero latency.

### Mode B: Online Group Play (Remote)
1. Deploy the `server/` directory to a WebSocket-compatible host (e.g., Render, Railway, Fly.io, or a VPS).
2. Deploy the `client/` directory to static hosting (e.g., Vercel, Netlify, or served directly by Express).
3. Configure the frontend socket URL via an environment variable (`VITE_SOCKET_URL` or `window.location.origin`) so the client seamlessly uses `wss://` in production and `http://<LOCAL-IP>:3000` on LAN.

---

## 8. Resilience & Operational Watch-Outs
- **Wi-Fi Drop Reconnection:** Save `reconnectToken` and `roomId` in `sessionStorage` on the client. On page reload or brief Wi-Fi flicker, emit `join_room` with the token to restore control of the exact seat.
- **Bot Takeover:** If a player stays disconnected for more than `30 seconds`, optionally toggle `player.isBot = true` so the server automatically rolls and picks valid moves until they reconnect.
- **OS Firewall:** On the host machine running LAN mode, allow inbound TCP traffic on port `3000` in Windows Defender Firewall or macOS Firewall.
