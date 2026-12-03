import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import {
  BOARD_SIZE,
  createRandomBoard,
  isGameComplete,
  isValidShot,
  sunkShips,
  updateBoard,
} from '@kone_h/arcade-core';
import {
  createGame,
  findGameById,
  joinGame,
  listGamesForUser,
  listWaiting,
  saveShot,
} from '../db/model/game.model.js';
import { findUsernames } from '../db/model/user.model.js';
import { getUserId, requireUserId } from '../lib/auth.js';
import { isObjectId, readJson } from '../lib/validate.js';
import { playerIndex, summary, toView } from '../lib/view.js';

// Check order used by every route, so the answers are consistent:
// 400 bad shape -> 401 not logged in -> 404 no such game -> 403 not a player -> 409 wrong state.
// GET /:id is the one exception: a finished game is public.

const games = new Hono();

/**
 * Throws 400 unless the :id path parameter is a valid ObjectId.
 * @param {import('hono').Context} c
 * @returns {string}
 */
function readGameId(c) {
  const id = c.req.param('id');
  if (!isObjectId(id)) {
    throw new HTTPException(400, { message: 'Game id is not valid' });
  }
  return id;
}

/**
 * Loads a game or throws 404.
 * @param {string} id
 */
async function loadGame(id) {
  const game = await findGameById(id);
  if (!game) {
    throw new HTTPException(404, { message: 'Game not found' });
  }
  return game;
}

/**
 * Usernames for every player in these games, in one query.
 * @param {{ players: (import('mongodb').ObjectId | null)[] }[]} list
 */
async function usernamesFor(list) {
  const ids = list.flatMap((game) => game.players).filter((player) => player !== null);
  return findUsernames(ids);
}

/**
 * @param {unknown} value
 * @returns {value is number}
 */
function isCoordinate(value) {
  return Number.isInteger(value) && Number(value) >= 0 && Number(value) < BOARD_SIZE;
}

// GET /api/games -> 200 { waiting, mine }
games.get('/', async function (c) {
  const userId = await requireUserId(c);
  const [waiting, mine] = await Promise.all([listWaiting(userId), listGamesForUser(userId)]);
  const usernames = await usernamesFor([...waiting, ...mine]);
  return c.json(
    {
      waiting: waiting.map((game) => summary(game, userId, usernames)),
      mine: mine.map((game) => summary(game, userId, usernames)),
    },
    200,
  );
});

// POST /api/games -> 201 the creator's view. Both fleets are placed here, on the server.
games.post('/', async function (c) {
  const userId = await requireUserId(c);
  const game = await createGame({
    players: [userId, null],
    boards: [createRandomBoard(), createRandomBoard()],
    turn: userId,
    status: 'waiting',
    winner: null,
    createdAt: new Date(),
  });
  const usernames = await usernamesFor([game]);
  return c.json(toView(game, userId, usernames), 201);
});

// GET /api/games/:id -> 200 the caller's view
// Anyone may see a finished game. Before that: 401 if logged out, 403 if not a player.
games.get('/:id', async function (c) {
  const id = readGameId(c);
  const game = await loadGame(id);
  const userId = await getUserId(c);

  if (game.status !== 'done') {
    if (!userId) {
      throw new HTTPException(401, { message: 'Log in to see a game in progress' });
    }
    if (playerIndex(game, userId) === -1) {
      throw new HTTPException(403, { message: 'Only the players can see this game until it is over' });
    }
  }

  const usernames = await usernamesFor([game]);
  return c.json(toView(game, userId, usernames), 200);
});

// POST /api/games/:id/players -> 201 the joiner's view (a new seat is taken)
games.post('/:id/players', async function (c) {
  const id = readGameId(c);
  const userId = await requireUserId(c);
  const game = await loadGame(id);

  if (game.status !== 'waiting' || game.players[1] !== null) {
    throw new HTTPException(409, { message: 'This game already has two players' });
  }
  if (String(game.players[0]) === String(userId)) {
    throw new HTTPException(409, { message: 'You cannot join your own game' });
  }
  if (!(await joinGame(id, userId))) {
    // someone else took the seat between the read and the update
    throw new HTTPException(409, { message: 'This game already has two players' });
  }

  const joined = await loadGame(id);
  const usernames = await usernamesFor([joined]);
  return c.json(toView(joined, userId, usernames), 201);
});

// POST /api/games/:id/shots { x, y } -> 201 the shooter's view + { result, sunk, gameOver }
games.post('/:id/shots', async function (c) {
  // 1. shape
  const id = readGameId(c);
  const { x, y } = await readJson(c);
  if (!isCoordinate(x) || !isCoordinate(y)) {
    throw new HTTPException(400, { message: `x and y must be whole numbers from 0 to ${BOARD_SIZE - 1}` });
  }

  // 2. identity, 3. existence, 4. permission
  const userId = await requireUserId(c);
  const game = await loadGame(id);
  const me = playerIndex(game, userId);
  if (me === -1) {
    throw new HTTPException(403, { message: 'Only the players can fire in this game' });
  }

  // 5. state
  if (game.status !== 'active') {
    throw new HTTPException(409, { message: 'This game is not in progress' });
  }
  if (String(game.turn) !== String(userId)) {
    throw new HTTPException(409, { message: 'It is not your turn' });
  }
  const opponent = 1 - me;
  const target = game.boards[opponent];
  if (!isValidShot(target, x, y)) {
    throw new HTTPException(409, { message: 'You already fired at that square' });
  }

  // 6. the shot itself, using the shared game logic
  const sunkBefore = sunkShips(target).map((ship) => ship.type);
  const nextBoard = updateBoard(target, x, y);
  const hit = nextBoard.shots[nextBoard.shots.length - 1].hit;
  const newlySunk = sunkShips(nextBoard).find((ship) => !sunkBefore.includes(ship.type));

  // 7. game over, or the turn passes (a hit does not earn another shot)
  const gameOver = isGameComplete(nextBoard);
  const changes = gameOver
    ? { [`boards.${opponent}`]: nextBoard, status: 'done', winner: userId, turn: null }
    : { [`boards.${opponent}`]: nextBoard, turn: game.players[opponent] };

  // 8. save only if nothing changed since the read (a double click loses here)
  if (!(await saveShot(id, userId, changes))) {
    throw new HTTPException(409, { message: 'The game changed. Reload and try again' });
  }

  const updated = await loadGame(id);
  const usernames = await usernamesFor([updated]);
  return c.json(
    {
      ...toView(updated, userId, usernames),
      result: hit ? 'hit' : 'miss',
      sunk: newlySunk ? newlySunk.type : null,
      gameOver,
    },
    201,
  );
});

export default games;
