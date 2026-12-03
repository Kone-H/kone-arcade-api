import { ObjectId } from 'mongodb';
import db from '../db.js';

const users = db.collection('users');

/**
 * Trims and lowercases an email, so "A@X.com " and "a@x.com" are the same account.
 * @param {string} email
 * @returns {string}
 */
export function normalizeEmail(email) {
  return email.trim().toLowerCase();
}

/**
 * Inserts a new user. A duplicate email throws a MongoServerError with code 11000,
 * from the unique index created in db.js.
 * @param {{ email: string, username: string, passwordHash: string }} fields
 */
export async function createUser({ email, username, passwordHash }) {
  const user = { email: normalizeEmail(email), username, passwordHash, createdAt: new Date() };
  const result = await users.insertOne(user);
  return { ...user, _id: result.insertedId };
}

/**
 * Finds a user by email, including the password hash. Only the login route needs this.
 * @param {string} email
 */
export async function findUserByEmail(email) {
  return users.findOne({ email: normalizeEmail(email) });
}

/**
 * Finds a user by id, without the password hash.
 * @param {ObjectId | string} id
 */
export async function findUserById(id) {
  return users.findOne({ _id: new ObjectId(id) }, { projection: { passwordHash: 0 } });
}

/**
 * The only shape of a user that ever leaves the API. Never includes the password hash.
 * The email is included only when the user is asking about themselves (/me).
 * @param {{ _id: ObjectId, username: string, email: string }} user
 * @param {{ withEmail?: boolean }} [options]
 */
export function toPublicUser(user, { withEmail = false } = {}) {
  const publicUser = { id: String(user._id), username: user.username };
  return withEmail ? { ...publicUser, email: user.email } : publicUser;
}

/**
 * Looks up the usernames for a list of user ids in one query.
 * Only the username is read: emails never go into game responses.
 * @param {ObjectId[]} ids
 * @returns {Promise<Map<string, string>>} user id (as a string) -> username
 */
export async function findUsernames(ids) {
  const found = await users
    .find({ _id: { $in: ids } }, { projection: { username: 1 } })
    .toArray();
  return new Map(found.map((user) => [String(user._id), user.username]));
}
