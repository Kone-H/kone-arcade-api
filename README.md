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
| `400` | `{ "error" }` | Email or password missing, or bad JSON |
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
