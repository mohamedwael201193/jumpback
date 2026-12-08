// Generate api/snapshot.json from the service's own chain-backed endpoints.
//
//   cd api && npm run snapshot
//
// No DATABASE_URL and no deployed server are needed: the app is started here on
// an ephemeral port and asked the same questions a judge asks, so the committed
// snapshot is exactly what the API answers, captured at one moment, with the
// chain read time inside it. Every number in the file came from a devnet read a
// second earlier; nothing is typed by hand and nothing comes from the Postgres
// index.
//
// This file used to be a capture of a recorded run and it drifted: it paired the
// current build hash with the previous build's size and upgrade transaction, and
// carried a note saying no full lifecycle had completed under the strict rule.
const fs = require('fs');
const path = require('path');

async function main() {
  const app = require('./server');
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  const get = async (p) => {
    const r = await fetch(base + p);
    const j = await r.json();
    if (!r.ok) throw new Error(`${p} -> HTTP ${r.status}: ${JSON.stringify(j).slice(0, 300)}`);
    return j;
  };
  try {
    const health = await get('/health');
    const stats = await get('/stats');
    const receipts = await get('/receipts?limit=400');
    const ladders = await get('/ladders');
    const snap = {
      capturedAt: new Date().toISOString(),
      network: 'devnet',
      note: 'Committed snapshot of the chain-backed endpoints, captured by `npm run snapshot` from the service itself. Every figure was a devnet read at capturedAt; chainReadAt inside each section says when that read happened. Frontend fallback when the API is cold, not a substitute for a live read.',
      capturedWith: 'cd api && npm run snapshot',
      build: health.programBuild,
      health,
      stats,
      receipts,
      ladders,
    };
    const out = path.join(__dirname, '..', 'snapshot.json');
    fs.writeFileSync(out, JSON.stringify(snap, null, 2) + '\n');
    console.log('[snapshot] wrote', out, 'at', snap.capturedAt);
    console.log(`[snapshot] build ${health.programBuild.hash.slice(0, 12)} (${health.programBuild.bytes} B, slot ${health.programBuild.lastDeploySlot}), matches on-chain: ${health.programHashMatchesPublishedBuild}`);
    console.log(`[snapshot] ${stats.counts.ladders} ladders, ${stats.counts.rounds} rounds, ${stats.counts.tickets} tickets, ${stats.counts.buyerWallets} buyer wallets, independent testers ${stats.byWalletClass['independent-tester'].wallets}`);
  } finally {
    server.close();
  }
}

if (require.main === module) main().catch((e) => { console.error('[snapshot] FAILED:', e.message); process.exit(1); });
module.exports = main;
