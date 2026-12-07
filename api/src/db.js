// Postgres pool. DATABASE_URL comes from the environment (Render dashboard /
// service env var). Never logged. SSL required for Render Postgres (external
// URL); the internal Render URL also works with sslmode handling by pg.
const { Pool } = require('pg');
const { DATABASE_URL } = require('./config');

let pool = null;
function getPool() {
  if (pool) return pool;
  if (!DATABASE_URL) return null;
  pool = new Pool({
    connectionString: DATABASE_URL,
    ssl: { rejectUnauthorized: false },
    max: 5,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000,
  });
  pool.on('error', (err) => console.error('[db] pool error', err.message));
  return pool;
}
async function dbPing() {
  const p = getPool();
  if (!p) return { ok: false, error: 'DATABASE_URL not configured' };
  try {
    await p.query('SELECT 1');
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}
module.exports = { getPool, dbPing };
