import { randomUUID } from 'node:crypto';
import db from '../db.js';

const sessions = db.collection('sessions');

/** How long a login lasts: 7 days, in milliseconds. */
const SESSION_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Starts a session for a user and returns its id.
 * The id is random and means nothing without this collection.
 * @param {import('mongodb').ObjectId} userId
 * @returns {Promise<string>}
 */
export async function createSession(userId) {
  const now = new Date();
  const session = {
    _id: randomUUID(),
    userId,
    createdAt: now,
    expiresAt: new Date(now.getTime() + SESSION_LIFETIME_MS),
  };
  await sessions.insertOne(session);
  return session._id;
}

/**
 * Finds a session that has not expired yet. The expiry is part of the query,
 * so an expired session counts as no session even before the TTL index removes it.
 * @param {string} id
 */
export async function findSession(id) {
  return sessions.findOne({ _id: id, expiresAt: { $gt: new Date() } });
}

/**
 * Deletes a session, so its id stops working at once.
 * @param {string} id
 */
export async function deleteSession(id) {
  await sessions.deleteOne({ _id: id });
}
