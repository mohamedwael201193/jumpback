// Generate api/snapshot.json from a REAL run: live server endpoints
// (which themselves read live RPC + the Postgres index). Run against a
// running local server:  DATABASE_URL=... npm run snapshot
// Writes the capture timestamp; the frontend paints from this when the API is cold.
const fs = require('fs');
const path = require('path');

async function main() {
  const base = process.env.API_BASE || 'http://127.0.0.1:3000';
  const get = async (p) => {
    const r = await fetch(base + p);
    const j = await r.json();
    if (!r.ok) throw new Error(`${p} -> HTTP ${r.status}: ${JSON.stringify(j).slice(0, 300)}`);
    return j;
  };
  const snap = {
    capturedAt: new Date().toISOString(),
    apiBase: base,
    network: 'devnet',
    note: 'Committed snapshot from a real run (live RPC + Postgres). Frontend fallback when the API is cold; not a substitute for live reads.',
    // Post-upgrade evidence, RPC-verified (devnet getTransaction) in the
    // honesty re-derivations — NOT fetched from an endpoint, because
    // no endpoint serves upgrade history. The hash itself is independently
    // re-derived live in the `health` and `verifyData` sections below.
    // RE-FROZEN 2026-12-07 ~13:00 UTC for the v3 build (Ticket PDA +
    // max_cost guard + creator-fee sweep). The previous ea78c612 build is
    // SUPERSEDED; its Custom-27 proof (2imFFuoW…) attaches to that build only.
    upgrade: {
      programHash: '651f5a23fd4848e94ecd40ece8b1e26759e32119f32da469427d6ba277c67e23',
      programSizeBytes: 111472,
      previousProgramHash: 'ea78c612693a2384ac586c8f07364611ea2f7b1249da07e3f8f61473bb0f851b',
      previousProgramSizeBytes: 96080,
      upgradeTx: 'qJe561oRUNA4bUnQ95KPH7zAscJes6NWNQAVrwd9PfbDCuYNqigzgCRHehEwv696AqoMGWP5XdHSSTHi2HwK3Sb',
      upgradeTxSlot: 530462592,
      upgradeTxUrl: 'https://solscan.io/tx/qJe561oRUNA4bUnQ95KPH7zAscJes6NWNQAVrwd9PfbDCuYNqigzgCRHehEwv696AqoMGWP5XdHSSTHi2HwK3Sb?cluster=devnet',
      strictUniquePrintLive: true,
      strictRuleProofTx: '5t6KDWPSyZNRD1WcdfxK6wLFoZWAs7ttPbHoQP6awoqdHLHgnCgynaBRUeu1rFfo6x3A5K1rA3AFRdfCCYdcfW5k',
      strictRuleProofTxSlot: 530468862,
      strictRuleProofTxUrl: 'https://solscan.io/tx/5t6KDWPSyZNRD1WcdfxK6wLFoZWAs7ttPbHoQP6awoqdHLHgnCgynaBRUeu1rFfo6x3A5K1rA3AFRdfCCYdcfW5k?cluster=devnet',
      strictRuleProof: 'first-posted non-straddling print refused with InstructionError Custom 27 on the CURRENT build (empty v3 rung 17966467961; round stayed empty)',
      upgrades: [
        { build: '8283d69d…', bytes: 96416, upgradeTx: '2pM5jHUrzzogcB9pSfHBjJEKVdMNHFj8DXq6fJFaNXFg8E1tmpYgLayWqYEfAUMAF43k7VHUYcXJBcnuunVTncji', slot: 530327988, status: 'superseded — pre-fix build' },
        { build: 'ea78c612…', bytes: 96080, upgradeTx: '4GWMgFmygYhpLRdW3bUVCxBY1bDpQ1oFB71WuW6fdHspg7XcDKz31dVAbAjD3nHo1yyFwKdQYL3azWqftw9WDAvG', slot: 530367482, status: 'superseded — strict-rule build; its Custom-27 proof is 2imFFuoW2BUMPJwoQMop6yA63qm8rvj9PJfovH91NQabbMXBwcRf6JfDQw4GYaUx1arUypswmqyeR1jvUG7RBDb (slot 530372173)' },
        { build: '651f5a23…', bytes: 111472, upgradeTx: '38czjBrvim1BVqDzG9abysP1N3zwXcJhtRuKkqGwMekXQs1jx2tHK5oKp9hGn7HUxNgZEz82bLSkQCeW9QXXXbFA', slot: 530702670, status: 'live' },
        { build: '3d543a8a…', bytes: 110904, upgradeTx: 'qJe561oRUNA4bUnQ95KPH7zAscJes6NWNQAVrwd9PfbDCuYNqigzgCRHehEwv696AqoMGWP5XdHSSTHi2HwK3Sb', slot: 530462592, status: 'superseded' },
      ],
      v3Features: {
        ticketPdaTx: '5XBvdbDEnSr5z2gL5RLkvcDNAyYrtbJYQNcFZxrY2k9GSWCjruVKBPLnyEkR9y34csrmJBSMGK2xrc942M1CZtWL',
        ticketPdaTxSlot: 530463600,
        ticket: 'Ticket PDA created (owner buyerA, ladder 1796646796, planned 100000000, quotePaid 4000000, maxCost 4050000). NOTE: the in-buy-tx append failed (tx too large 1303 > 1232 bytes), so the ticket was written standalone seconds after the buys — not in the buy tx as planned.',
        maxCostRevertTx: '3H5AWh8Vhxmf63WEW2kxEpk3pfJUayDfx9vpPoohQz4hFm5ZMHxEhycK2QH5j9yaBcHGdYBKnREJCvn2uMcUSRmy',
        maxCostRevertTxSlot: 530463607,
        maxCostRevert: 'create_ticket with max_cost 3000000 < actual spend 4000000 refused with InstructionError Custom 28 (MaxCostExceeded); no ticket created.',
        tokensMissingTx: '4nCcnvXzFcs7RG4bk6kFYVR7XnZWG2vVBWdsUEn7P8hdAXeutSnMnHxyK7Sr6b5STkBBSQFsWLYHazVBEdNLz68E',
        tokensMissingTxSlot: 530463611,
        tokensMissing: 'create_ticket with tokens_per_rung 2x actual YES balances refused with InstructionError Custom 29 (TicketTokensMissing); no ticket created.',
        creatorFeeSweep: 'SWEPT live 2026-12-07 13:18:57Z — tx 3pDhaMn9QNR6gmhd31qxpT1eUjjsg6aYq8sQsL7aJgpgK2AUH6fH9gAPNdyKBmPWqP2vYWTyS4f7NFJSg17raSET (slot 530474904): 10,000 raw mUSDC (the 1% creator share of the $1.00 rung-1 buy) swept from round 17966467961 auth-PDA ATA to the round creator HyBaarLfFkepktK9sGrFqadZjA1N4257pq8mfMRN1GwZ; program log "creator fee swept round=17966467961 amount=10000". Rungs 2-4 fees (10,000 each) not yet swept.',
      },
      note: 'The recorded demo run below still settled under the legacy rule (receipts ruleUsed legacy-write-once-earliest, no stored prev_publish_time). strictUniquePrintLive describes the DEPLOYED program only; no full lifecycle under the strict rule has completed. The v3 DEMO ladder (1796646796, ended 2026-12-07 12:40:16 UTC) is STUCK the same way as the upgrade-run ladder — its crossing update was missed because the settle step was not armed in the window; $8 LP seed + $4 buys stranded, unresolved.',
    },
    health: await get('/health'),
    stats: await get('/stats'),
    receipts: await get('/receipts?limit=50'),
    ladder: await get('/ladders/1796614395'),
    verifyData: await get('/verify-data/17966143951'),
  };
  const out = path.join(__dirname, '..', 'snapshot.json');
  fs.writeFileSync(out, JSON.stringify(snap, null, 2) + '\n');
  console.log('[snapshot] wrote', out, 'at', snap.capturedAt);
}
if (require.main === module) main().catch((e) => { console.error('[snapshot] FAILED:', e.message); process.exit(1); });
module.exports = main;
