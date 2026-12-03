import { serve } from '@hono/node-server';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import db, { ensureIndexes } from './db/db.js';
import auth from './routes/auth.route.js';
import games from './routes/games.route.js';

await ensureIndexes();

const app = new Hono();

app.use(async function logRequest(c, next) {
  const start = Date.now();
  await next();
  console.log(c.req.method, c.req.path, c.res.status, `${Date.now() - start}ms`);
});

app.get('/api/health', async function (c) {
  await db.command({ ping: 1 });
  return c.json({ ok: true }, 200);
});

app.route('/api/auth', auth);
app.route('/api/games', games);

app.notFound(function (c) {
  return c.json({ error: 'Not found' }, 404);
});

app.onError(function (err, c) {
  if (err instanceof HTTPException) {
    return c.json({ error: err.message }, err.status);
  }
  console.error(err);
  return c.json({ error: 'Something went wrong' }, 500);
});

const port = Number(process.env.PORT) || 3000;
serve({ fetch: app.fetch, port }, function () {
  console.log(`API listening on http://localhost:${port}`);
});
