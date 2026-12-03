import { boardForOpponent } from '@kone_h/arcade-core';

/**
 * @typedef {import('mongodb').ObjectId} ObjectId
 * @typedef {{ _id: ObjectId, players: (ObjectId | null)[], boards: object[], turn: ObjectId | null,
 *   status: 'waiting' | 'active' | 'done', winner: ObjectId | null, createdAt: Date }} Game
 */

/**
 * Position of `userId` in game.players: 0, 1, or -1 when they are not a player (or logged out).
 * @param {Game} game
 * @param {ObjectId | null} userId
 */
export function playerIndex(game, userId) {
  if (!userId) return -1;
  return game.players.findIndex((player) => player !== null && String(player) === String(userId));
}

/**
 * Turns a stored user id into that player's index, so responses never need raw user ids.
 * @param {Game} game
 * @param {ObjectId | null} userId
 * @returns {0 | 1 | null}
 */
function indexOrNull(game, userId) {
  const index = playerIndex(game, userId);
  return index === -1 ? null : /** @type {0 | 1} */ (index);
}

/**
 * The usernames of both seats, in seat order. A free seat is null.
 * @param {Game} game
 * @param {Map<string, string>} usernames from findUsernames
 * @returns {(string | null)[]}
 */
export function seatNames(game, usernames) {
  return game.players.map((player) => (player ? usernames.get(String(player)) ?? 'unknown player' : null));
}

/**
 * What one viewer may see of a game. This is the data-hygiene boundary:
 * while a game is waiting or active, the opponent's board is reduced to
 * { shots, sunkShips }, so no unhit ship square ever leaves the server.
 * A finished game is public, so both full boards are returned.
 * @param {Game} game
 * @param {ObjectId | null} viewerId null for a logged-out visitor (done games only)
 * @param {Map<string, string>} usernames
 */
export function toView(game, viewerId, usernames) {
  const yourIndex = playerIndex(game, viewerId);
  const base = {
    id: String(game._id),
    status: game.status,
    players: seatNames(game, usernames),
    turn: indexOrNull(game, game.turn),
    winner: indexOrNull(game, game.winner),
    yourIndex,
    yourTurn: game.status === 'active' && yourIndex !== -1 && String(game.turn) === String(viewerId),
    createdAt: game.createdAt,
  };

  if (game.status === 'done') {
    return { ...base, boards: game.boards };
  }

  // waiting or active: the route has already made sure the viewer is a player
  return {
    ...base,
    yourBoard: game.boards[yourIndex],
    opponentBoard: boardForOpponent(game.boards[1 - yourIndex]),
  };
}

/**
 * A short form of a game for the lobby lists. No boards at all.
 * @param {Game} game
 * @param {ObjectId} viewerId
 * @param {Map<string, string>} usernames
 */
export function summary(game, viewerId, usernames) {
  const yourIndex = playerIndex(game, viewerId);
  return {
    id: String(game._id),
    status: game.status,
    players: seatNames(game, usernames),
    yourIndex,
    yourTurn: game.status === 'active' && yourIndex !== -1 && String(game.turn) === String(viewerId),
    winner: indexOrNull(game, game.winner),
    createdAt: game.createdAt,
  };
}
