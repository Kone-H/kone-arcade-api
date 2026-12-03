import { MongoClient } from 'mongodb';

const uri = process.env.MONGODB_URI;
if (!uri) {
  throw new Error('MONGODB_URI is not set. Copy .env.example to .env and fill it in.');
}

const client = new MongoClient(uri);
await client.connect();

const db = client.db('arcade');

/**
 * Creates the indexes the API relies on. Safe to run on every start:
 * MongoDB does nothing if an identical index already exists.
 */
export async function ensureIndexes() {
  // Email uniqueness is enforced by the database, not by a check in code.
  await db.collection('users').createIndex({ email: 1 }, { unique: true });
  // MongoDB deletes a session automatically once its expiresAt has passed.
  await db.collection('sessions').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
}

export default db;
