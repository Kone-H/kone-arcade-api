import { HTTPException } from 'hono/http-exception';
import { findSession } from '../db/model/session.model.js';

/**
 * Reads the session id from an "Authorization: Bearer <sessionId>" header.
 * The SvelteKit server sends this header; the browser never calls the API.
 * @param {import('hono').Context} c
 * @returns {string | null}
 */
export function readSessionId(c) {
  const header = c.req.header('Authorization') ?? '';
  const match = /^Bearer ([\w-]{1,100})$/.exec(header);
  return match ? match[1] : null;
}

/**
 * Returns the logged-in user's id, or null if there is no valid session.
 * @param {import('hono').Context} c
 * @returns {Promise<import('mongodb').ObjectId | null>}
 */
export async function getUserId(c) {
  const sessionId = readSessionId(c);
  if (!sessionId) return null;
  const session = await findSession(sessionId);
  return session ? session.userId : null;
}

/**
 * Like getUserId, but throws a 401 when no one is logged in.
 * @param {import('hono').Context} c
 * @returns {Promise<import('mongodb').ObjectId>}
 */
export async function requireUserId(c) {
  const userId = await getUserId(c);
  if (!userId) {
    throw new HTTPException(401, { message: 'You need to log in first' });
  }
  return userId;
}
