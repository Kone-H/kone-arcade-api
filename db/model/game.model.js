import { ObjectId } from 'mongodb';
import db from '../db.js';

const games = db.collection('games');

/**
 * Inserts a new game document and returns it with its _id.
 * @param {object} doc
 */
export async function createGame(doc) {
  const result = await games.insertOne(doc);
  return { ...doc, _id: result.insertedId };
}

/**
 * @param {ObjectId | string} id
 */
export async function findGameById(id) {
  return games.findOne({ _id: new ObjectId(id) });
}

/**
 * Games waiting for a second player, created by someone other than `excludeUserId`. Newest first.
 * @param {ObjectId} excludeUserId
 */
export async function listWaiting(excludeUserId) {
  return games
    .find({ status: 'waiting', 'players.0': { $ne: excludeUserId } })
    .sort({ createdAt: -1 })
    .toArray();
}

/**
 * Every game the user plays in, any status. Newest first.
 * @param {ObjectId} userId
 */
export async function listGamesForUser(userId) {
  return games.find({ players: userId }).sort({ createdAt: -1 }).toArray();
}

/**
 * Makes `userId` the second player. One conditional update: it only matches a game that is
 * still waiting, still has a free seat, and was not created by this user, so two people
 * joining at the same moment cannot both win the seat.
 * @param {ObjectId | string} id
 * @param {ObjectId} userId
 * @returns {Promise<boolean>} false if the game was no longer joinable
 */
export async function joinGame(id, userId) {
  const result = await games.updateOne(
    { _id: new ObjectId(id), status: 'waiting', 'players.1': null, 'players.0': { $ne: userId } },
    { $set: { 'players.1': userId, status: 'active' } },
  );
  return result.matchedCount === 1;
}

/**
 * Saves the result of a shot. Only matches if the game is still active and it is still the
 * caller's turn, so a double click cannot record two shots for one turn.
 * @param {ObjectId | string} id
 * @param {ObjectId} callerId
 * @param {Record<string, unknown>} changes fields to $set
 * @returns {Promise<boolean>} false if the game changed since it was read
 */
export async function saveShot(id, callerId, changes) {
  const result = await games.updateOne(
    { _id: new ObjectId(id), status: 'active', turn: callerId },
    { $set: changes },
  );
  return result.matchedCount === 1;
}
