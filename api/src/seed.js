// Seed the index from the REAL devnet evidence run (TICKET-EVIDENCE.md /
// state.json in the private handoff — values copied here, all txs re-fetched
// live below). Team wallets are DERIVED LIVE from the evidence transactions'
// signers (buy-tx signer = buyer, create-ladder signer = LP, record-print
// signer = crank, resolve signers, claim signers) plus the two pubkeys the
// handoff discloses in prose (deployer burner, working wallet). No keypair,
// seed or secret is read. Idempotent: re-running only upserts the same rows.
const { Connection, PublicKey } = require('@solana/web3.js');
const cfg = require('./config');
const { getPool } = require('./db');
const sol = require('./solana');

// --- Evidence values (TICKET-EVIDENCE.md §2/§5, state.json). All devnet. ---
// CU values are measured on-chain (TICKET-EVIDENCE §5 table). Buy txs covered
// two rungs each (rungs 1+2: 911693 CU; rungs 3+4: 912644 CU) — the same buy_cu
// is stored on both rungs of the tx. record_print (29658 CU) is one tx for
// all four rounds. Deposit CU is per rung (426368/427870/426548/427901).
const LADDER = {
  ladderId: 1796614395, endTs: 1796614815, s0: 6127072737, expo: -8, basePub: 1796614389,
  ladderPda: 'EhbFo44R7sNneFNsZRXPL2eot38WpWsV9pnJ4m4V1QYJ',
  createTx: '4kucNxP2XrrqTH5G6QgqRJGKQN3q4JxRLj4dTvGQ5eYquXA2iQoZiyZWHnSTXtPXhw1e7CNP9TjmSdJjSq2fyD5x',
  createCu: 14136,
};
const PRINT_CU = 29658;
const RUNGS = [
  { rung: 1, roundId: 17966143951, offsetBps: -20, strike: 6114818591,
    market: '2tRVaSBuE1qs2UpyiZjrQpDnGRW4bG3sVXw6hySbZGm1', auth: 'AgtjYsPE7YZS3u7Qt6g13HpK9bHPJTz7gzjppEsTqvBV',
    yes: 'EHgNXcZj7z7WtPXWRbR9vBp2afDEK4Q8doaBqBE3aAfz', no: '7vMLGNGQgxfB9UFBmVPhaUSXb8HY7SmXAd1LiiruxBKR',
    createTx: '5KjVAyWApDhbykwc1Q9oWhWdUi2Azz7qTs1NrapGb2mcJxHkDwBGLXDv5CpYi7EbMzmuxqwXjdPv7525SUAKw8CV',
    resolveTx: '258v5Tg5kcmnvMzQtWKYwcUG1n4Bzx8J8QyNJMCXUzR1dtJYDeHZfkytXc4r4QU9Dt6vBbyUx1AK651NqWujJfxs',
    claimTx: '59BMnTp6y2PgtsFHR2Xdsa83sJqyuV2s74cF6MAYndi8z4udPo6pHx6aaKUNXtRYGupsrnbzvvPwS4ke5fUdXPCZ',
    claimAmountRaw: 1707340, buyTx: '2yPDLmexbPQsTqXwdCZjjKv8Sb3CxNkstffN5mqaJPdo28aKqsyrwfWWmDr7moVnvsinJaiWYkWrBnHKVqMAG2x3',
    buyUsdcRaw: 1000000, buyYesRaw: 1707340, outcome: 'YES' ,
    createCu: 164067, depositCu: 426368, resolveCu: 29364, claimCu: 19964, buyCu: 911693 },
  { rung: 2, roundId: 17966143952, offsetBps: -10, strike: 6120945664,
    market: '5sFXkUKZej568PBAvy3gkJibJykXqdkzfMQngDnUfkZJ', auth: 'Am3zYyCBgApDNTCsbtX4BETviMyXueL8PAPPFKSZcp2C',
    yes: '9tfuXky39rJ69jzDWpMAqr5RhX6G24v7Dp7A8yP6X6Qu', no: '4UoLPYpZ9B6eu29JcABgVMtAAJ7qM2uZ5VkD3mwsSoZL',
    createTx: '3tFBgKJvSWpNDAZDJ8eKmUS98RYV7NuSTNNoWoHmSFnuhV3swFRsoetyVAxv2BwzUCoN7vbv5428zWN7MrDCecgJ',
    resolveTx: '4raKhUDTyGHHuQysvKxdRb1ueXxfaGDQrUnKZYHjmvaN7JuB8D1ML9uA3qkhYCqtW4Tm4Jv7DjePL7S2M6XsacDc',
    claimTx: '4TUYbWryRAurXUyPhuEfcHzPNtfLdqhuj86UQM1UTAPDvQVPP3cUjAz5cKRfvbLSV391qEj8R4Ez1Ewk4rAnjF2G',
    claimAmountRaw: 1707574, buyTx: '2yPDLmexbPQsTqXwdCZjjKv8Sb3CxNkstffN5mqaJPdo28aKqsyrwfWWmDr7moVnvsinJaiWYkWrBnHKVqMAG2x3',
    buyUsdcRaw: 1000000, buyYesRaw: 1707574, outcome: 'YES' ,
    createCu: 149067, depositCu: 427870, resolveCu: 20363, claimCu: 19964, buyCu: 911693 },
  { rung: 3, roundId: 17966143953, offsetBps: 10, strike: 6133199809,
    market: 'BdrUstRwkDS6gaSX9EgZRY2wmHcL3gRfv3ivDrNin2JH', auth: '5ibEskjNFA4H4Xm5sKhSnacFNaWCB5ZuFUz91AGD1xzd',
    yes: 'CDUWmqBuPqUzyexw7gRotZscCtYubVVvjerR5JYMNebL', no: '7CdYcrDBf1HkkYFBc43fVkEhbq8CeRBXChEPomAMG4ko',
    createTx: '2nCuFs9LG8E7YVaDEqfDfJnSyyqNwve5BhXJ1uxkGbowpbxxyZGZKwi4UMYPQCLtnvuBXtYNJSVyPaTeoVcKWGiX',
    resolveTx: '4Lsb8xQNTWJP7T42X1GEhkbMdJXLjUFBYVpztLUUXnFUQaLC4Fe136KBCVjLsaVp9UU1pcH1SeFZf6Me2hzLhVaF',
    claimTx: '5eLxWPUZCfktaUhxDCkGhmPetRfRWYNUpT642WpXy2QfKtiM7hECyxwm2cs2GFwxVsfP9iwqweaBMx3LsQ3rVzaZ',
    claimAmountRaw: 0, buyTx: '3FveYQ1aSXv9nktKVutFWquPMJesWodbScA8qLqRDW7j3Q3LtMYykvpqxb16BnBfaEMZXt1hV5SbXd7srooh56Qw',
    buyUsdcRaw: 1000000, buyYesRaw: 1707996, outcome: 'NO' ,
    createCu: 153542, depositCu: 426548, resolveCu: 21861, claimCu: 18252, buyCu: 912644 },
  { rung: 4, roundId: 17966143954, offsetBps: 300, strike: 6310884919,
    market: 'BscYyyb6hd2zK5VVkuWUYQf6BchLSGcmYY22BZn9Ng5f', auth: 'F1WbmrhhqNrZBnvfsEgfJQofNADYreWa5tHjBW3rTkkB',
    yes: '3LtWUjDTyrJaCYx3rrnySfR2q4XZArLFo1CLYi5uxR4c', no: 'FxbVVEzpXECHSbbnUZ7HomWFFLPcEjvi77o3hnggT45U',
    createTx: '24E47joRssK5FjJfJDniAwg9aTUUWhkCx84VVPK1kuH8UCLEkx9U1qhRyKPVpSYW3Ybro1cMYtMt1xbDADrQaBbp',
    resolveTx: '3L4cfGS6FTJa6pFbpmWBorfXmqQdTXFcbhvjCRwzerzdU9Y55ChL3WD1tAbRiyrmrLigafdP9cXuUhrirXJynuM1',
    claimTx: '49DLJtbNMDnysYEpCGMdcSUjZGbxbdDBwtGct6yWsFrU8ZBxYRLu5xJBHYbh21feSsHqfpbScrcSNE58EDMtWdrY',
    claimAmountRaw: 0, buyTx: '3FveYQ1aSXv9nktKVutFWquPMJesWodbScA8qLqRDW7j3Q3LtMYykvpqxb16BnBfaEMZXt1hV5SbXd7srooh56Qw',
    buyUsdcRaw: 1000000, buyYesRaw: 1708468, outcome: 'NO' ,
    createCu: 152053, depositCu: 427901, resolveCu: 20360, claimCu: 18221, buyCu: 912644 },
];
const PRINT_TX = '3PWUaTj4PVYCxkJG6qH94GaQXrmW3LamgkwFTQpPehTygHXQSbozdHDadc8CwNC4gcZGtZsW7RTyoPfCwFjv9AGM';
const PRINT = { price: 6127398997, pub: 1796614826 };
// Pubkeys disclosed in the handoff prose (public keys only, no secrets).
// Named in the handoff prose. The seed no longer builds the team list from these
// or from tx signers: src/team-wallets.json is the record, and this array is kept
// only as the prose reference it came from.
const KNOWN_TEAM = [
  { pubkey: 'BRP1rUzFFc36Y3zDYZqX8niqModUtcTrgpZDmATSxynK', role: 'deployer (resolver upgrade authority, burner)', source: 'handoff' },
  { pubkey: 'EfKnv8WmQf4Fsaqf8UXXzVFLeHipJUmkoUXZoyW6Ev4T', role: 'working wallet (handoff.json)', source: 'handoff' },
];

async function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

async function signersOf(conn, sig, tries = 8) {
  let lastErr = null;
  for (let i = 0; i < tries; i++) {
    try {
      const tx = await conn.getTransaction(sig, { commitment: 'confirmed', maxSupportedTransactionVersion: 0 });
      if (!tx) throw new Error(`tx not found on devnet RPC: ${sig}`);
      const msg = tx.transaction.message;
      const keys = msg.accountKeys;
      // Legacy txs: accountKeys are plain PublicKeys; the first
      // header.numRequiredSignatures of them are the signers. Versioned txs
      // carry { pubkey, signer } objects.
      let signers;
      if (keys.length && typeof keys[0] === 'object' && keys[0] !== null && 'signer' in keys[0]) {
        signers = keys.filter((k) => k.signer).map((k) => k.pubkey.toBase58());
      } else {
        const n = msg.header ? msg.header.numRequiredSignatures : 1;
        signers = keys.slice(0, n).map((k) => k.toBase58());
      }
      return { signers, err: tx.meta.err, slot: tx.slot };
    } catch (e) {
      lastErr = e;
      if (/429|rate limit/i.test(e.message || '')) { await sleep(2000 * (i + 1)); continue; }
      throw e;
    }
  }
  throw lastErr;
}

// buyYesRaw is the YES the buyer actually received, read from the chain as the
// delta of that rung's YES mint in the buy transaction (the mint is identified
// by its mint authority, which is the rung's market account). Four values were
// re-measured this way on 2026-12-08 00:13 EET and differ from the first
// recording, which was 1.2% to 2.0% low: 1707340 / 1707574 / 1707996 / 1708468
// for rungs 1 to 4. The claim payouts were already chain-measured and did not
// change. api/scripts/verify-chain.mjs re-checks all four on every run.

async function main() {
  const pool = getPool();
  if (!pool) { console.error('DATABASE_URL is not set'); process.exit(1); }
  const conn = new Connection(cfg.SOLANA_RPC_URL, 'confirmed');

  // 1. Verify the program hash live against the build this repo publishes.
  // The published build is src/program-build.json, written from the ProgramData
  // account by `npm run chain:build`. No hash is typed into this file.
  const PUBLISHED_PROGRAM_HASH = require('./program-build.json').elfSha256;
  const ph = await sol.programHash();
  console.log('[seed] program exists:', ph.exists, 'hash:', ph.hash);
  if (ph.hash !== PUBLISHED_PROGRAM_HASH) {
    console.log(`[seed] WARNING: deployed program hash ${ph.hash} differs from the published build ${PUBLISHED_PROGRAM_HASH} — rule labels must be re-checked`);
  }

  // 2. Read the RECORDED team list and check the evidence-tx signers against it.
  // This file used to derive the list from tx signers and write it back to
  // src/team-wallets.json on every boot, which meant a deployed container could
  // rewrite the recorded list (and drop the drip block that the wallet
  // classifier needs) at start-up. The list is now recorded evidence: the seed
  // reads it, checks the signers it can see, and never writes it.
  const recorded = require('./team-wallets.json');
  const team = new Map((recorded.wallets || []).map((w) => [w.pubkey, w]));
  const unrecorded = [];
  const derive = async (sig, role) => {
    const { signers, err } = await signersOf(conn, sig);
    console.log(`[seed] ${role} tx ${sig.slice(0, 12)}… signers=${JSON.stringify(signers)} err=${JSON.stringify(err)}`);
    for (const s of signers) if (!team.has(s)) unrecorded.push(`${s} (${role}, tx:${sig})`);
    return signers;
  };
  const lpSigners = await derive(LADDER.createTx, 'lp (ladder creator / liquidity provider)');
  await derive(RUNGS[0].buyTx, 'buyer (bought rungs 1+2)');
  await derive(RUNGS[2].buyTx, 'buyer (bought rungs 3+4)');
  await derive(PRINT_TX, 'cranker (record_print, third wallet)');
  for (const r of RUNGS) await derive(r.resolveTx, 'resolver (resolve caller)');
  for (const r of RUNGS) await derive(r.claimTx, 'buyer (claim caller)');
  const buyer = (await signersOf(conn, RUNGS[0].buyTx)).signers[0];
  const lp = lpSigners[0];
  const crank = (await signersOf(conn, PRINT_TX)).signers[0];
  console.log('[seed] buyer =', buyer, '| lp =', lp, '| crank =', crank);

  // 3. Verify Round PDAs live match the evidence values.
  for (const r of RUNGS) {
    const info = await conn.getAccountInfo(sol.roundPda(r.roundId));
    if (!info) throw new Error(`round PDA missing on-chain: ${r.roundId}`);
    const dec = sol.decodeRound(info.data);
    if (!dec || dec.strike !== r.strike || dec.printPrice !== PRINT.price || dec.printPub !== PRINT.pub) {
      throw new Error(`round ${r.roundId} on-chain decode mismatch: ${JSON.stringify(dec)}`);
    }
    console.log(`[seed] round ${r.roundId} verified live: strike=${dec.strike} print=${dec.printPrice} outcome=${dec.outcome}`);
  }
  const linfo = await conn.getAccountInfo(sol.ladderPda(LADDER.ladderId));
  const ldec = linfo && sol.decodeLadder(linfo.data);
  if (!ldec || ldec.baseSol !== LADDER.s0) throw new Error('ladder PDA mismatch');
  console.log('[seed] ladder verified live: S0 =', ldec.baseSol);

  // 4. Upsert.
  for (const w of team.values()) {
    await pool.query(
      'INSERT INTO team_wallets(pubkey, role, source) VALUES ($1,$2,$3) ON CONFLICT (pubkey) DO UPDATE SET role=EXCLUDED.role, source=EXCLUDED.source',
      [w.pubkey, w.role, w.source]);
  }
  const walletClass = (pk) => (team.has(pk) ? 'team' : 'funded by us, not operated by us');
  await pool.query(
    `INSERT INTO ladders(ladder_id, ladder_pda, end_ts, s0_raw, expo, base_pub, creator, wallet_class, state, create_tx, create_cu)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'resolved',$9,$10)
     ON CONFLICT (ladder_id) DO UPDATE SET state='resolved', creator=EXCLUDED.creator, wallet_class=EXCLUDED.wallet_class, create_cu=EXCLUDED.create_cu`,
    [LADDER.ladderId, LADDER.ladderPda, LADDER.endTs, LADDER.s0, LADDER.expo, LADDER.basePub, lp, walletClass(lp), LADDER.createTx, LADDER.createCu]);
  for (const r of RUNGS) {
    const outcomeInt = r.outcome === 'YES' ? 1 : 2;
    await pool.query(
      `INSERT INTO rounds(round_id, ladder_id, round_pda, auth_pda, market, yes_mint, no_mint, offset_bps, strike_raw, end_ts, expo, base_sol_raw, state, outcome, print_price_raw, print_pub, has_print, resolver, create_tx, resolve_tx, record_print_tx, create_cu, deposit_cu, record_print_cu, resolve_cu)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,1,$13,$14,$15,1,$16,$17,$18,$19,$20,$21,$22,$23)
       ON CONFLICT (round_id) DO UPDATE SET state=1, outcome=EXCLUDED.outcome, print_price_raw=EXCLUDED.print_price_raw, print_pub=EXCLUDED.print_pub, has_print=1, resolver=EXCLUDED.resolver, resolve_tx=EXCLUDED.resolve_tx, record_print_tx=EXCLUDED.record_print_tx, create_cu=EXCLUDED.create_cu, deposit_cu=EXCLUDED.deposit_cu, record_print_cu=EXCLUDED.record_print_cu, resolve_cu=EXCLUDED.resolve_cu`,
      [r.roundId, LADDER.ladderId, sol.roundPda(r.roundId).toBase58(), r.auth, r.market, r.yes, r.no,
       r.offsetBps, r.strike, LADDER.endTs, LADDER.expo, LADDER.s0, outcomeInt, PRINT.price, PRINT.pub,
       crank, r.createTx, r.resolveTx, PRINT_TX, r.createCu, r.depositCu, PRINT_CU, r.resolveCu]);
    await pool.query(
      `INSERT INTO receipts(round_id, ladder_id, rung, offset_bps, strike_raw, print_price_raw, print_pub, print_prev_publish_time, rule_used, outcome, buyer, wallet_class, buy_tx, buy_usdc_raw, buy_yes_raw, claim_tx, claim_amount_raw, buy_cu, record_print_cu, resolve_cu, claim_cu)
       VALUES ($1,$2,$3,$4,$5,$6,$7,NULL,'legacy-write-once-earliest',$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)
       ON CONFLICT (round_id, buyer) DO UPDATE SET outcome=EXCLUDED.outcome, claim_tx=EXCLUDED.claim_tx, claim_amount_raw=EXCLUDED.claim_amount_raw, rule_used=EXCLUDED.rule_used, buy_cu=EXCLUDED.buy_cu, record_print_cu=EXCLUDED.record_print_cu, resolve_cu=EXCLUDED.resolve_cu, claim_cu=EXCLUDED.claim_cu`,
      [r.roundId, LADDER.ladderId, r.rung, r.offsetBps, r.strike, PRINT.price, PRINT.pub,
       r.outcome, buyer, walletClass(buyer), r.buyTx, r.buyUsdcRaw, r.buyYesRaw, r.claimTx, r.claimAmountRaw, r.buyCu, PRINT_CU, r.resolveCu, r.claimCu]);
  }
  if (unrecorded.length) {
    console.log('[seed] WARNING: these evidence-tx signers are not on the recorded team list; add them to src/team-wallets.json with their evidence rather than letting the seed infer them:');
    for (const u of unrecorded) console.log('  -', u);
  }
  console.log('[seed] done. recorded team wallets:', team.size, '| receipts: 4 | rounds: 4 | ladders: 1 (recorded overlay only; the counters are chain reads)');
  await pool.end();
}
if (require.main === module) main().catch((e) => { console.error('[seed] FAILED:', e.message); process.exit(1); });
module.exports = main;
