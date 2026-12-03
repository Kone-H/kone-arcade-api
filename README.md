# kone-arcade-api

The backend for the arcade's Battleship game: Hono on Node, MongoDB Atlas, bcrypt.
Only the SvelteKit server calls this API; the browser never does.

## Run it locally

```bash
npm install
cp .env.example .env   # then fill in MONGODB_URI
npm run dev            # http://localhost:3000
```

| Variable | Meaning |
| :--- | :--- |
| `MONGODB_URI` | Atlas connection string. Never commit it. |
| `PORT` | Port to listen on. Defaults to `3000`; Render sets it for you. |

## Conventions

- Request and response bodies are JSON.
- Every error response is `{ "error": "<message>" }`.
- A body that is not valid JSON, or not a JSON object, gets `400`.
- An unknown path gets `404`. An unexpected server error gets `500` with a generic message; the details are only logged.
- Logged-in requests send the session id from login as `Authorization: Bearer <sessionId>`.
- A user object never contains the password hash. Other players only see `{ id, username }`; the email is returned only to its owner by `/api/auth/me`.

## Health

| Method | Path | Response |
| :--- | :--- | :--- |
| `GET` | `/api/health` | `200 { "ok": true }` after a database ping |

## Auth

`username` is the part of the email before `@`, saved at signup. Emails are trimmed and lowercased, and are unique in the database.

### `POST /api/auth/signup`

Creates an account. It does not log in: call `/api/auth/login` next.

Body: `{ "email": "alice@example.com", "password": "at-least-8-chars" }`

| Status | Body | When |
| :--- | :--- | :--- |
| `201` | `{ "user": { "id", "username" } }` | Account created |
| `400` | `{ "error" }` | Email missing or not an email; password not a string of 8+ characters and at most 72 bytes; bad JSON |
| `409` | `{ "error": "That email is already registered" }` | Email already used (any letter case) |

### `POST /api/auth/login`

Checks the email and password and starts a 7-day session.

Body: `{ "email": "alice@example.com", "password": "..." }`

| Status | Body | When |
| :--- | :--- | :--- |
| `200` | `{ "user": { "id", "username" }, "sessionId" }` | Correct email and password |
| `400` | `{ "error" }` | Same checks as signup: email missing or not an email; password not a string of 8+ characters and at most 72 bytes; bad JSON |
| `401` | `{ "error": "Invalid email or password" }` | Unknown email or wrong password (same message for both) |

### `POST /api/auth/logout`

Header: `Authorization: Bearer <sessionId>`. Deletes the session, so that id stops working at once.

| Status | Body | When |
| :--- | :--- | :--- |
| `200` | `{ "ok": true }` | Always, including when there was no valid session |

### `GET /api/auth/me`

Header: `Authorization: Bearer <sessionId>`.

| Status | Body | When |
| :--- | :--- | :--- |
| `200` | `{ "user": { "id", "username", "email" } }` | Valid, unexpired session |
| `401` | `{ "error": "Not logged in" }` | No header, unknown id, logged-out id, or expired session |

## Games

All game rules run here, on the server, using `@kone_h/arcade-core`: ship placement, hit or miss, sunk ships, whose turn it is, and game over. The frontend only displays what these endpoints return.

Coordinates: `x` is the column and `y` is the row, both `0`-`9`. `x: 1, y: 3` is square `B4`.
Seats: `players[0]` created the game and fires first; `players[1]` joined it. `turn`, `winner` and `yourIndex` are seat numbers (`0` or `1`), never user ids. `yourIndex` is `-1` for someone who is not a player.

Check order for every route: `400` bad id or body, then `401` not logged in, then `404` no such game, then `403` not a player, then `409` wrong state. `GET /api/games/:id` is the exception: a finished game is public.

### Shapes

A **summary** (lobby lists, no boards):

```json
{ "id": "…", "status": "waiting | active | done", "players": ["alice", "bob"], "yourIndex": 0, "yourTurn": true, "winner": null, "createdAt": "…" }
```

A **game view** while the game is `waiting` or `active` (players only):

```json
{
  "id": "…", "status": "active", "players": ["alice", "bob"], "turn": 0, "winner": null,
  "yourIndex": 0, "yourTurn": true, "createdAt": "…",
  "yourBoard": { "ships": [{ "type": "carrier", "length": 5, "cells": [{ "x": 0, "y": 0 }] }], "shots": [{ "x": 4, "y": 4, "hit": false }] },
  "opponentBoard": { "shots": [{ "x": 2, "y": 7, "hit": true }], "sunkShips": [] }
}
```

`yourBoard` is your fleet plus the shots fired at you. `opponentBoard` is only the shots you fired and the ships you have sunk: the opponent's other ship squares are never sent.

A **game view** once the game is `done` (anyone, logged in or not): the same fields without `yourBoard` and `opponentBoard`, plus `boards: [board0, board1]` with both full fleets.

### `GET /api/games`

| Status | Body | When |
| :--- | :--- | :--- |
| `200` | `{ "waiting": [summary], "mine": [summary] }` | `waiting`: games by other users that need a second player. `mine`: every game you play in, any status. Newest first. |
| `401` | `{ "error" }` | Not logged in |

### `POST /api/games`

No body. Creates a game with both fleets placed at random on the server. You are `players[0]` and fire first once someone joins.

| Status | Body | When |
| :--- | :--- | :--- |
| `201` | game view (`status: "waiting"`) | Game created |
| `401` | `{ "error" }` | Not logged in |

### `GET /api/games/:id`

| Status | Body | When |
| :--- | :--- | :--- |
| `200` | game view | You are a player, or the game is `done` (then anyone may look, even logged out) |
| `400` | `{ "error" }` | `:id` is not a valid id |
| `401` | `{ "error" }` | Game not finished and you are not logged in |
| `403` | `{ "error" }` | Game not finished and you are not one of its players |
| `404` | `{ "error" }` | No game with that id |

### `POST /api/games/:id/players`

No body. Joins a waiting game as `players[1]`; the game becomes `active`.

| Status | Body | When |
| :--- | :--- | :--- |
| `201` | game view (`status: "active"`) | You took the second seat |
| `400` | `{ "error" }` | `:id` is not a valid id |
| `401` | `{ "error" }` | Not logged in |
| `404` | `{ "error" }` | No game with that id |
| `409` | `{ "error" }` | Your own game, already two players, or the game is over. If two people join at the same moment, one gets `201` and the other `409`. |

### `POST /api/games/:id/shots`

Body: `{ "x": 3, "y": 4 }`. Fires at the opponent's board. The turn always passes to the other player afterwards, hit or miss.

| Status | Body | When |
| :--- | :--- | :--- |
| `201` | game view plus `"result": "hit" \| "miss"`, `"sunk": "<ship type>" \| null`, `"gameOver": true \| false` | Shot recorded. `sunk` names the ship this shot sank. When `gameOver` is true the view is the finished game and `winner` is your seat. |
| `400` | `{ "error" }` | Bad `:id`, bad JSON, or `x`/`y` not whole numbers from 0 to 9 |
| `401` | `{ "error" }` | Not logged in |
| `403` | `{ "error" }` | You are not a player in this game |
| `404` | `{ "error" }` | No game with that id |
| `409` | `{ "error" }` | Game not active (waiting or over), not your turn, square already fired at, or a second shot sent before the first was saved (double click) |
