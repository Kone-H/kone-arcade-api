import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import bcrypt from 'bcrypt';
import {
  createUser,
  findUserByEmail,
  findUserById,
  normalizeEmail,
  toPublicUser,
} from '../db/model/user.model.js';
import { createSession, deleteSession } from '../db/model/session.model.js';
import { getUserId, readSessionId } from '../lib/auth.js';
import { isEmail, isPassword, readJson } from '../lib/validate.js';

const auth = new Hono();

/** bcrypt cost factor: each +1 doubles the time a hash takes. */
const SALT_ROUNDS = 10;

/** One message for an unknown email and a wrong password, so it never reveals which emails exist. */
const LOGIN_FAILED = 'Invalid email or password';

/**
 * Validation at the door for signup and login (DesignDoc 3.2):
 * a basic email shape and a password of 8+ characters and at most 72 bytes, or 400.
 * @param {Record<string, unknown>} body
 * @returns {{ email: string, password: string }}
 */
function readCredentials(body) {
  const { email, password } = body;
  if (!isEmail(email)) {
    throw new HTTPException(400, { message: 'Enter a valid email address' });
  }
  if (!isPassword(password)) {
    throw new HTTPException(400, { message: 'Password must be at least 8 characters (and at most 72 bytes)' });
  }
  return { email, password };
}

// POST /api/auth/signup  { email, password } -> 201 { user }
// Creates the account only. The SvelteKit register action logs in with a second call.
auth.post('/signup', async function (c) {
  const { email, password } = readCredentials(await readJson(c));

  const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);
  const username = normalizeEmail(email).split('@')[0];

  let user;
  try {
    user = await createUser({ email, username, passwordHash });
  } catch (err) {
    // 11000 = duplicate key: the unique index on users.email rejected it
    if (err && typeof err === 'object' && 'code' in err && err.code === 11000) {
      throw new HTTPException(409, { message: 'That email is already registered' });
    }
    throw err;
  }

  return c.json({ user: toPublicUser(user) }, 201);
});

// POST /api/auth/login  { email, password } -> 200 { user, sessionId }
auth.post('/login', async function (c) {
  const { email, password } = readCredentials(await readJson(c));

  const user = await findUserByEmail(email);
  const matches = user ? await bcrypt.compare(password, user.passwordHash) : false;
  if (!user || !matches) {
    throw new HTTPException(401, { message: LOGIN_FAILED });
  }

  const sessionId = await createSession(user._id);
  return c.json({ user: toPublicUser(user), sessionId }, 200);
});

// POST /api/auth/logout  (Authorization: Bearer <sessionId>) -> 200 { ok: true }
// Deleting the session row is what makes the old id stop working.
// Also 200 when there was no session: the caller is logged out either way.
auth.post('/logout', async function (c) {
  const sessionId = readSessionId(c);
  if (sessionId) {
    await deleteSession(sessionId);
  }
  return c.json({ ok: true }, 200);
});

// GET /api/auth/me  (Authorization: Bearer <sessionId>) -> 200 { user } | 401
auth.get('/me', async function (c) {
  const userId = await getUserId(c);
  const user = userId ? await findUserById(userId) : null;
  if (!user) {
    throw new HTTPException(401, { message: 'Not logged in' });
  }
  return c.json({ user: toPublicUser(user, { withEmail: true }) }, 200);
});

export default auth;
