// Run api/migrations/*.sql in filename order. Idempotent (IF NOT EXISTS).
const fs = require('fs');
const path = require('path');
const { getPool } = require('./db');

async function main() {
  const pool = getPool();
  if (!pool) { console.error('DATABASE_URL is not set'); process.exit(1); }
  const dir = path.join(__dirname, '..', 'migrations');
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
  for (const f of files) {
    const sql = fs.readFileSync(path.join(dir, f), 'utf8');
    await pool.query(sql);
    console.log(`[migrate] applied ${f}`);
  }
  await pool.end();
  console.log('[migrate] done');
}
if (require.main === module) main().catch((e) => { console.error(e.message); process.exit(1); });
module.exports = main;
