import { HTTPException } from 'hono/http-exception';

/**
 * Reads the request body as a JSON object.
 * Bad JSON, or JSON that is not an object, becomes a 400 instead of a 500.
 * @param {import('hono').Context} c
 * @returns {Promise<Record<string, unknown>>}
 */
export async function readJson(c) {
  let body;
  try {
    body = await c.req.json();
  } catch {
    throw new HTTPException(400, { message: 'Request body must be valid JSON' });
  }
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    throw new HTTPException(400, { message: 'Request body must be a JSON object' });
  }
  return body;
}

/**
 * True if `id` looks like a MongoDB ObjectId: exactly 24 hex characters.
 * @param {unknown} id
 * @returns {id is string}
 */
export function isObjectId(id) {
  return typeof id === 'string' && /^[0-9a-f]{24}$/i.test(id);
}

/** Basic email shape: something@something.something, no spaces. */
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * True if `value` is a string with a basic email shape (after trimming), at most 254 characters.
 * @param {unknown} value
 * @returns {value is string}
 */
export function isEmail(value) {
  if (typeof value !== 'string') return false;
  const email = value.trim();
  return email.length <= 254 && EMAIL_PATTERN.test(email);
}

/**
 * True if `value` is a string of at least 8 characters and at most 72 bytes.
 * bcrypt ignores everything after byte 72, so longer passwords are refused.
 * @param {unknown} value
 * @returns {value is string}
 */
export function isPassword(value) {
  return typeof value === 'string' && value.length >= 8 && Buffer.byteLength(value) <= 72;
}
