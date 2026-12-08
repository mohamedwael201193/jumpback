// Jumpback API — devnet only. Every response carries `source` (live | recorded)
// and a timestamp. Nothing is invented: if the chain or DB does not return a
// value, the field is null with a reason, or the endpoint returns an honest error.
// Traction is reported for INDEPENDENT testers only; team-wallet activity is
// counted separately and never mixed in. All money is devnet mUSDC (no value).
const express = require('express');
const fs = require('fs');
const path = require('path');
const { z } = require('zod');
const { PublicKey } = require('@solana/web3.js');
const cfg = require('./config');
const { getPool, dbPing } = require('./db');
const sol = require('./solana');
const { quoteMarket } = require('./quote');

const app = express();
app.use(express.json());
// CORS: every endpoint below is a public GET serving read-only public data
// (no credentials, no writes). The site fetches them cross-origin (Vercel
// -> onrender), so without this header the browser blocks the fetch and the
// page logs console errors (E2E run 47803526643: /stats blocked, ERR_FAILED).
app.use((req, res, next) => {
  if (req.method === 'GET') res.setHeader('Access-Control-Allow-Origin', '*');
  next();
});
const nowIso = () => new Date().toISOString();
// pm-AMM fee, computed from RECORDED buy volume at the verified protocol rate
// (Guide §4 + FACTS §4 + @pm-amm/sdk SWAP_FEE_BPS=200: 2% on the USDC leg only,
// YES<->NO free; split 50% protocol DAO / 50% market creator = 1% each).
// This is arithmetic from a verified protocol constant applied to recorded
// volume — labelled as computed, with the method stated. It is NOT measured
// per trade on-chain (the API does not parse fee transfers from each swap tx).
function feesFor(buyVolumeRaw) {
  const v = BigInt(buyVolumeRaw || 0);
  const total = (v * 200n) / 10000n;
  const creator = total / 2n;
  const dao = total - creator;
  return { totalMusdcRaw: total.toString(), creatorMusdcRaw: creator.toString(), daoMusdcRaw: dao.toString() };
}
const FEES_METHOD = 'computed from recorded buy volume at the protocol rate: 2% on the USDC leg (SWAP_FEE_BPS=200), split 50% creator / 50% DAO (1% each). Not measured per trade on-chain.';

// The resolver is upgraded in place under the BPF loader, so the binary on
// chain is whatever the last upgrade installed. The hash a judge can check is
// the chain's, not ours: /health and `npm run verify:chain` both re-derive it
// from the ProgramData account (45-byte loader header skipped, sha256 of the
// ELF). Re-verified against devnet on 2026-12-08 00:08 EET: ProgramData
// 72D71Mj58V5AuDtwswX2K6GWWjUvXbWu5A4q9YCQ8jRm (110,949 B = 45 + 110,904),
// ELF sha256 3d543a8a..., loader last-deploy slot 530462592, upgrade tx
// qJe561oRUNA4bUnQ95KPH7zAscJes6NWNQAVrwd9PfbDCuYNqigzgCRHehEwv696AqoMGWP5XdHSSTHi2HwK3Sb
// (err null).
//
// The strict unique-print rule this build enforces is proven by the Custom-27
// refusal tx
// 5t6KDWPSyZNRD1WcdfxK6wLFoZWAs7ttPbHoQP6awoqdHLHgnCgynaBRUeu1rFfo6x3A5K1rA3AFRdfCCYdcfW5k
// (slot 530468862, InstructionError Custom 27, empty v3 rung, round stayed empty).
const PUBLISHED_PROGRAM_BUILD = {
  hash: '651f5a23fd4848e94ecd40ece8b1e26759e32119f32da469427d6ba277c67e23',
  bytes: 111472,
  sbpf: 'v3',
  upgradeTx: '38czjBrvim1BVqDzG9abysP1N3zwXcJhtRuKkqGwMekXQs1jx2tHK5oKp9hGn7HUxNgZEz82bLSkQCeW9QXXXbFA',
  upgradeTxSlot: 530702670,
};
// Superseded builds, newest first. They stay listed because the evidence txs
// recorded against them belong to those builds only and do not carry over.
const SUPERSEDED_PROGRAM_BUILDS = [
  {
    hash: '3d543a8a47c62949e46817a8f91fc607af0944249a3abfb0eeaf519d3b6c7a25',
    bytes: 110904,
    upgradeTx: 'qJe561oRUNA4bUnQ95KPH7zAscJes6NWNQAVrwd9PfbDCuYNqigzgCRHehEwv696AqoMGWP5XdHSSTHi2HwK3Sb',
    slot: 530462592,
    status: 'superseded 2026-12-08 04:29 UTC by 651f5a23',
  },
  {
    hash: 'ea78c612693a2384ac586c8f07364611ea2f7b1249da07e3f8f61473bb0f851b',
    bytes: 96080,
    upgradeTx: '4GWMgFmygYhpLRdW3bUVCxBY1bDpQ1oFB71WuW6fdHspg7XcDKz31dVAbAjD3nHo1yyFwKdQYL3azWqftw9WDAvG',
    slot: 530367482,
    rule: 'strict-unique-print',
  },
  {
    hash: '8283d69d3d9c824e67a603fbc846b4a5a19ea1bfd008ef0630b47e206948419c',
    bytes: 96416,
    upgradeTx: '2pM5jHUrzzogcB9pSfHBjJEKVdMNHFj8DXq6fJFaNXFg8E1tmpYgLayWqYEfAUMAF43k7VHUYcXJBcnuunVTncji',
    slot: 530327988,
    rule: 'legacy-write-once-earliest',
  },
];
// Deprecated alias, kept because the health monitor keys on the field built
// from it. It names the superseded pre-fix build, so that field reads false on
// a healthy deployment: read programHashMatchesPublishedBuild instead.
const PREFIX_PROGRAM_HASH = SUPERSEDED_PROGRAM_BUILDS[1].hash;
const UPGRADED_PROGRAM_HASH = PUBLISHED_PROGRAM_BUILD.hash;

function srcLive() { return { source: 'live', network: cfg.SOLANA_NETWORK, at: nowIso() }; }
function srcRecorded() { return { source: 'recorded', network: cfg.SOLANA_NETWORK, at: nowIso() }; }
function err(res, status, code, detail) {
  return res.status(status).json({ ...srcLive(), error: code, detail });
}

// ---------- team-wallet classification ----------
// A wallet is 'team' iff its pubkey is in team_wallets (disclosed team test
// wallets). Everything else is 'independent-tester'. The DB table is the
// source of truth; the checked-in team-wallets.json is the seed copy.
let teamSet = new Set();
try {
  const f = JSON.parse(fs.readFileSync(path.join(__dirname, 'team-wallets.json'), 'utf8'));
  for (const w of f.wallets || []) teamSet.add(w.pubkey);
} catch { /* seed populates it; empty set => everything classifies independent (safe direction is to say so) */ }
async function refreshTeamSet() {
  const pool = getPool();
  if (!pool) return;
  try {
    const r = await pool.query('SELECT pubkey FROM team_wallets');
    teamSet = new Set(r.rows.map((x) => x.pubkey));
  } catch { /* table may not exist yet; keep file copy */ }
}
function walletClass(pubkey) {
  if (!pubkey) return 'independent-tester';
  return teamSet.has(pubkey) ? 'team' : 'independent-tester';
}

// ---------- root ----------
app.get('/', (req, res) => {
  res.json({
    ...srcLive(),
    service: 'jumpback-api',
    network: cfg.SOLANA_NETWORK,
    program: cfg.PROGRAM_ID,
    pmAmm: cfg.PMAMM_PROGRAM_ID,
    note: 'Devnet only. No mainnet transaction has ever been sent. Traction counts independent devnet testers only; team-wallet activity is reported separately.',
    endpoints: [
      'GET /health', 'GET /stats', 'GET /receipts', 'GET /ladders/:id',
      'GET /verify-data/:roundId', 'GET /snapshot',
    ],
  });
});

// ---------- /health ----------
app.get('/health', async (req, res) => {
  const out = { ...srcLive(), service: 'jumpback-api', network: cfg.SOLANA_NETWORK, program: cfg.PROGRAM_ID };
  try {
    const ph = await sol.programHash();
    out.programExists = ph.exists === true;
    out.programExecutable = ph.executable === true;
    out.programHash = ph.hash || null;
    // One truthful answer to "is the binary on chain the one we publish".
    out.programHashMatchesPublishedBuild = ph.hash === PUBLISHED_PROGRAM_BUILD.hash;
    out.programHashStatus = !ph.hash ? 'unavailable'
      : ph.hash === PUBLISHED_PROGRAM_BUILD.hash ? 'current'
        : SUPERSEDED_PROGRAM_BUILDS.some((b) => b.hash === ph.hash) ? 'superseded'
          : 'unrecognised';
    out.programBuild = { ...PUBLISHED_PROGRAM_BUILD };
    out.programBuildSuperseded = SUPERSEDED_PROGRAM_BUILDS.map((b) => ({ hash: b.hash, bytes: b.bytes, upgradeTx: b.upgradeTx, slot: b.slot }));
    // Kept for the health monitor and truthful as named: the live hash is not
    // the superseded pre-fix build, so this is false and should be on a healthy
    // deployment. programHashMatchesUpgradedBuild is the older name for the
    // published-build comparison and now carries the same value.
    out.programHashMatchesPrefixedBuild = ph.hash === PREFIX_PROGRAM_HASH;
    out.programHashMatchesUpgradedBuild = ph.hash === PUBLISHED_PROGRAM_BUILD.hash;
    if (!ph.exists) out.programError = 'program account not found on devnet RPC';
    if (ph.reason) out.programNote = ph.reason;
  } catch (e) {
    out.programExists = false; out.programError = `RPC error: ${e.message}`;
  }
  try {
    const c = sol.getConn();
    const feed = await c.getAccountInfo(new PublicKey(cfg.PYTH_FEED));
    out.pythFeedExists = !!feed;
    if (feed) {
      if (feed.owner.toBase58() !== cfg.PYTH_OWNER) out.pythFeedNote = 'feed owner is not the Pyth receiver program';
      const dec = sol.decodePythFeed(feed.data);
      out.pythFeed = dec.ok ? { priceRaw: dec.price, expo: dec.expo, publishTime: dec.publishTime, prevPublishTime: dec.prevPublishTime } : { error: dec.reason };
    }
  } catch (e) {
    out.pythFeedExists = false; out.pythFeedError = `RPC error: ${e.message}`;
  }
  const db = await dbPing();
  out.db = db;
  const ok = out.programExists === true && db.ok === true;
  res.status(ok ? 200 : 503).json(out);
});

// ---------- /stats ----------
app.get('/stats', async (req, res) => {
  const pool = getPool();
  if (!pool) return err(res, 503, 'db_unconfigured', 'DATABASE_URL is not set on this service');
  await refreshTeamSet();
  try {
    const q = async (sql, p = []) => (await pool.query(sql, p)).rows;
    const ladders = await q('SELECT COUNT(*)::int AS n FROM ladders');
    const rounds = await q('SELECT COUNT(*)::int AS n, COUNT(*) FILTER (WHERE state=1)::int AS resolved FROM rounds');
    const byClass = await q(`SELECT wallet_class,
        COUNT(*)::int AS receipts,
        COUNT(*) FILTER (WHERE claim_amount_raw > 0)::int AS claims_paid,
        COALESCE(SUM(buy_usdc_raw),0)::bigint AS buy_volume_musdc_raw,
        COALESCE(SUM(claim_amount_raw),0)::bigint AS claimed_musdc_raw,
        COUNT(DISTINCT buyer)::int AS distinct_wallets
      FROM receipts GROUP BY wallet_class`);
    const byClassObj = { team: null, 'independent-tester': null };
    for (const r of byClass) {
      byClassObj[r.wallet_class] = {
        receipts: r.receipts, claimsPaid: r.claims_paid,
        buyVolumeMusdcRaw: r.buy_volume_musdc_raw.toString(),
        claimedMusdcRaw: r.claimed_musdc_raw.toString(),
        distinctWallets: r.distinct_wallets,
      };
    }
    // Live chain cross-check: re-read the known ladder + round PDAs.
    let chain = { checked: 0, existing: 0, resolved: 0, error: null };
    try {
      const ladderRows = await q('SELECT ladder_id FROM ladders');
      const roundRows = await q('SELECT round_id FROM rounds');
      const c = sol.getConn();
      const addrs = [
        ...ladderRows.map((r) => sol.ladderPda(r.ladder_id)),
        ...roundRows.map((r) => sol.roundPda(r.round_id)),
      ];
      // NB: @solana/web3.js 1.98 has no getMultipleAccounts on Connection —
      // parallel getAccountInfo instead.
      const infos = await Promise.all(addrs.map((a) => c.getAccountInfo(a)));
      chain.checked = infos.length;
      chain.existing = infos.filter(Boolean).length;
      chain.resolved = roundRows.filter((_, i) => {
        const info = infos[ladderRows.length + i];
        if (!info) return false;
        const dec = sol.decodeRound(info.data);
        return dec && dec.state === 1;
      }).length;
    } catch (e) { chain.error = e.message; }

    const independent = byClassObj['independent-tester'];
    const teamFees = feesFor(byClassObj.team?.buyVolumeMusdcRaw || '0');
    const indFees = feesFor(independent?.buyVolumeMusdcRaw || '0');
    const totalBuy = BigInt(byClassObj.team?.buyVolumeMusdcRaw || '0') + BigInt(independent?.buyVolumeMusdcRaw || '0');
    res.json({
      ...srcRecorded(),
      counts: {
        ladders: ladders[0].n, rounds: rounds[0].n, roundsResolved: rounds[0].resolved,
        receipts: (byClassObj.team?.receipts || 0) + (independent?.receipts || 0),
      },
      chain, // live re-read of the same PDAs, tagged live-in-recorded response
      byWalletClass: byClassObj,
      // Spark bounty Traction numbers, from real on-chain pm-AMM results
      // (recorded receipts): users, trades, volume, fees — devnet, split.
      fees: { ...feesFor(totalBuy.toString()), method: FEES_METHOD, rateBps: 200, split: '50% creator / 50% DAO' },
      traction: {
        network: 'devnet',
        scope: 'independent-tester wallets only (strangers, own wallets, faucet-funded). Team-wallet activity is NOT traction and is counted separately above.',
        independentTesters: independent || { receipts: 0, claimsPaid: 0, buyVolumeMusdcRaw: '0', claimedMusdcRaw: '0', distinctWallets: 0 },
        team: byClassObj.team || { receipts: 0, claimsPaid: 0, buyVolumeMusdcRaw: '0', claimedMusdcRaw: '0', distinctWallets: 0 },
        fees: { independentTesters: { ...indFees, method: FEES_METHOD }, team: { ...teamFees, method: FEES_METHOD } },
        statement: (independent?.distinctWallets || 0) === 0
          ? 'No independent tester has used the product yet: all recorded activity so far is from disclosed team test wallets. This is stated plainly, not hidden.'
          : `${independent.distinctWallets} independent tester wallet(s) have used the product on devnet.`,
      },
    });
  } catch (e) {
    return err(res, 500, 'db_error', e.message);
  }
});

// ---------- /receipts ----------
app.get('/receipts', async (req, res) => {
  const pool = getPool();
  if (!pool) return err(res, 503, 'db_unconfigured', 'DATABASE_URL is not set on this service');
  const parsed = z.object({
    wallet_class: z.enum(['team', 'independent-tester']).optional(),
    ladder_id: z.coerce.number().int().optional(),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  }).safeParse(req.query);
  if (!parsed.success) return err(res, 400, 'bad_query', parsed.error.message);
  const { wallet_class, ladder_id, limit } = parsed.data;
  try {
    const conds = []; const params = [];
    if (wallet_class) { params.push(wallet_class); conds.push(`wallet_class = $${params.length}`); }
    if (ladder_id) { params.push(ladder_id); conds.push(`ladder_id = $${params.length}`); }
    params.push(limit);
    const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';
    const rows = (await pool.query(
      `SELECT * FROM receipts ${where} ORDER BY created_at DESC, id DESC LIMIT $${params.length}`, params)).rows;
    res.json({
      ...srcRecorded(),
      count: rows.length,
      receipts: rows.map((r) => ({
        roundId: r.round_id.toString(), ladderId: r.ladder_id.toString(), rung: r.rung,
        offsetBps: r.offset_bps, strikeRaw: r.strike_raw.toString(),
        printPriceRaw: r.print_price_raw ? r.print_price_raw.toString() : null,
        printPublishTime: r.print_pub ? Number(r.print_pub) : null,
        printPrevPublishTime: r.print_prev_publish_time ? Number(r.print_prev_publish_time) : null,
        ruleUsed: r.rule_used,
        outcome: r.outcome, buyer: r.buyer, walletClass: r.wallet_class,
        buyTx: r.buy_tx, buyTxUrl: r.buy_tx ? sol.solscanTx(r.buy_tx) : null,
        buyUsdcRaw: r.buy_usdc_raw ? r.buy_usdc_raw.toString() : null,
        buyYesRaw: r.buy_yes_raw ? r.buy_yes_raw.toString() : null,
        claimTx: r.claim_tx, claimTxUrl: r.claim_tx ? sol.solscanTx(r.claim_tx) : null,
        claimAmountRaw: r.claim_amount_raw.toString(),
        // Compute units, measured on-chain (TICKET-EVIDENCE §5). buy_cu is the
        // CU of the whole buy tx, which bought two rungs — the same value is
        // stored on both rungs of that tx. record_print_cu (29658) is one tx
        // for all four rounds.
        computeUnits: { buy: r.buy_cu, recordPrint: r.record_print_cu, resolve: r.resolve_cu, claim: r.claim_cu },
      })),
    });
  } catch (e) {
    return err(res, 500, 'db_error', e.message);
  }
});

// ---------- /ladders/:id ----------
// Base58 + u64 LE for the getProgramAccounts memcmp filter. Kept local so the
// service does not take a new dependency for eight bytes.
const B58A = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
function b58(buf) {
  let n = 0n;
  for (const byte of buf) n = (n << 8n) | BigInt(byte);
  let out = '';
  while (n > 0n) { out = B58A[Number(n % 58n)] + out; n /= 58n; }
  for (const byte of buf) { if (byte === 0) out = '1' + out; else break; }
  return out || '1';
}
function u64le(n) {
  const b = Buffer.alloc(8);
  b.writeBigUInt64LE(BigInt(n));
  return b;
}

app.get('/ladders/:id', async (req, res) => {
  const id = z.coerce.number().int().safeParse(req.params.id);
  if (!id.success) return err(res, 400, 'bad_id', 'ladder id must be an integer');
  const pool = getPool();
  let ladder = null;
  let rounds = [];
  let indexedFrom = 'recorded-index';
  try {
    if (pool) {
      ladder = (await pool.query('SELECT * FROM ladders WHERE ladder_id=$1', [id.data])).rows[0] || null;
      if (ladder) rounds = (await pool.query('SELECT * FROM rounds WHERE ladder_id=$1 ORDER BY round_id', [id.data])).rows;
    }
    // On-chain fallback. The recorded index only holds the ladders the run
    // scripts wrote to Postgres. A ladder created directly on devnet (the open
    // Friday ladder 1797019200 is one) is real and quotable, so it is read from
    // chain instead of answered with not_found. Every field below is decoded
    // from the account; nothing is inferred.
    if (!ladder) {
      const c = sol.getConn();
      const lpda = sol.ladderPda(id.data);
      const linfo = await c.getAccountInfo(lpda);
      const dec = linfo ? sol.decodeLadder(linfo.data) : null;
      if (!dec) {
        return err(res, 404, 'not_found', `no ladder ${id.data} in the recorded index and no ladder PDA ${lpda.toBase58()} on devnet`);
      }
      const found = await c.getProgramAccounts(new PublicKey(cfg.PROGRAM_ID), {
        filters: [
          { dataSize: 174 },
          { memcmp: { offset: 11, bytes: b58(u64le(id.data)) } },
        ],
      });
      const decs = found
        .map((a) => sol.decodeRound(a.account.data))
        .filter(Boolean)
        .sort((a, b) => Number(a.roundId) - Number(b.roundId));
      ladder = {
        ladder_id: id.data,
        ladder_pda: lpda.toBase58(),
        end_ts: dec.endTs,
        s0_raw: dec.baseSol,
        expo: dec.expo,
        base_pub: dec.basePub,
        creator: dec.creator,
        wallet_class: walletClass(dec.creator),
        state: dec.endTs * 1000 > Date.now() ? 'open' : 'ended',
        create_tx: null,
        create_cu: null,
      };
      rounds = decs.map((r) => ({
        round_id: r.roundId,
        round_pda: sol.roundPda(r.roundId).toBase58(),
        auth_pda: sol.authPda(r.roundId).toBase58(),
        market: r.market,
        offset_bps: r.offsetBps,
        strike_raw: r.strike,
        end_ts: r.endTs,
        state: r.state,
        outcome: r.outcome,
        print_price_raw: r.printPrice || null,
        print_pub: r.printPub || null,
        create_tx: null,
        resolve_tx: null,
        create_cu: null,
        deposit_cu: null,
        record_print_cu: null,
        resolve_cu: null,
      }));
      indexedFrom = 'chain';
    }
    // Live re-read of the ladder + round PDAs and pm-AMM market accounts.
    const c = sol.getConn();
    const live = { ladderPda: null, rounds: [], error: null };
    try {
      const lpda = sol.ladderPda(id.data);
      const linfo = await c.getAccountInfo(lpda);
      live.ladderPda = linfo ? { exists: true, owner: linfo.owner.toBase58(), data: sol.decodeLadder(linfo.data) } : { exists: false };
      for (const r of rounds) {
        const rinfo = await c.getAccountInfo(sol.roundPda(r.round_id));
        const minfo = await c.getAccountInfo(new PublicKey(r.market));
        live.rounds.push({
          roundId: r.round_id.toString(),
          roundPda: r.round_pda,
          roundExists: !!rinfo,
          round: rinfo ? sol.decodeRound(rinfo.data) : null,
          market: r.market,
          marketExists: !!minfo,
          marketOwner: minfo ? minfo.owner.toBase58() : null,
          marketLamports: minfo ? minfo.lamports : null,
        });
      }
    } catch (e) { live.error = e.message; }
    // Live Pyth price for context (real, current — not a quote).
    let pyth = null;
    try {
      const feed = await c.getAccountInfo(new PublicKey(cfg.PYTH_FEED));
      if (feed) { const dec = sol.decodePythFeed(feed.data); if (dec.ok) pyth = { priceRaw: dec.price, expo: dec.expo, publishTime: dec.publishTime }; }
    } catch { /* leave null */ }
    // Live pm-AMM quotes, one per round market (@pm-amm/sdk, see src/quote.js).
    // Resolved markets quote as unavailable with the reason — never a price.
    const quotes = {};
    for (const r of rounds) {
      try { quotes[r.round_id.toString()] = await quoteMarket(c, r.market, 1_000_000); }
      catch (e) { quotes[r.round_id.toString()] = { available: false, reason: `quote failed: ${e.message}` }; }
    }
    res.json({
      ...(indexedFrom === 'chain' ? srcLive() : srcRecorded()),
      indexedFrom,
      ...(indexedFrom === 'chain' ? {
        note: 'This ladder is not in the recorded Postgres index. It was read from the devnet program accounts: ladder PDA by id, rounds by ladder_id. Quotes below are live pm-AMM reads.',
      } : {}),
      ladder: {
        ladderId: ladder.ladder_id.toString(), ladderPda: ladder.ladder_pda,
        endTs: Number(ladder.end_ts), s0Raw: ladder.s0_raw.toString(), expo: ladder.expo,
        basePub: ladder.base_pub ? Number(ladder.base_pub) : null,
        creator: ladder.creator, walletClass: ladder.wallet_class, state: ladder.state,
        createTx: ladder.create_tx, createTxUrl: ladder.create_tx ? sol.solscanTx(ladder.create_tx) : null,
        createCu: ladder.create_cu,
      },
      rounds: rounds.map((r) => ({
        roundId: r.round_id.toString(), roundPda: r.round_pda, authPda: r.auth_pda,
        market: r.market, marketUrl: sol.solscanAccount(r.market),
        offsetBps: r.offset_bps, strikeRaw: r.strike_raw.toString(), endTs: Number(r.end_ts),
        state: r.state, outcome: r.outcome,
        printPriceRaw: r.print_price_raw ? r.print_price_raw.toString() : null,
        printPub: r.print_pub ? Number(r.print_pub) : null,
        createTxUrl: r.create_tx ? sol.solscanTx(r.create_tx) : null,
        resolveTxUrl: r.resolve_tx ? sol.solscanTx(r.resolve_tx) : null,
        computeUnits: { create: r.create_cu, deposit: r.deposit_cu, recordPrint: r.record_print_cu, resolve: r.resolve_cu },
        quote: quotes[r.round_id.toString()] || { available: false, reason: 'quote not computed' },
      })),
      live, // live RPC re-read, tagged inside a recorded response
      pyth,
    });
  } catch (e) {
    return err(res, 500, 'db_error', e.message);
  }
});

// ---------- /verify-data/:roundId ----------
app.get('/verify-data/:roundId', async (req, res) => {
  const pool = getPool();
  if (!pool) return err(res, 503, 'db_unconfigured', 'DATABASE_URL is not set on this service');
  const id = z.coerce.number().int().safeParse(req.params.roundId);
  if (!id.success) return err(res, 400, 'bad_id', 'round id must be an integer');
  try {
    const round = (await pool.query('SELECT * FROM rounds WHERE round_id=$1', [id.data])).rows[0];
    if (!round) return err(res, 404, 'not_found', `no round ${id.data} in the index`);
    const receipts = (await pool.query('SELECT * FROM receipts WHERE round_id=$1', [id.data])).rows;
    const c = sol.getConn();
    const out = { ...srcLive(), roundId: id.data.toString() };
    // Program hash (live) — decides which settlement rule the deployed program uses.
    try {
      const ph = await sol.programHash();
      out.program = { programId: cfg.PROGRAM_ID, exists: ph.exists === true, executable: ph.executable === true, hash: ph.hash || null };
      // The strict unique-print rule is live iff the deployed hash is the
      // upgraded build (proven by the Custom-27 refusal on-chain). The
      // RECORDED demo run itself still settled under the legacy rule — its
      // receipts keep ruleUsed "legacy-write-once-earliest" and no stored
      // prev_publish_time; this flag describes the DEPLOYED program only.
      out.strictUniquePrintLive = ph.hash === PUBLISHED_PROGRAM_BUILD.hash;
      const superseded = SUPERSEDED_PROGRAM_BUILDS.find((b) => b.hash === ph.hash);
      out.settlementRuleInDeployedProgram = ph.hash === PUBLISHED_PROGRAM_BUILD.hash
        ? 'strict-unique-print'
        : (superseded
          ? `${superseded.rule} (a superseded build is what is deployed; re-upgrade before trusting the strict-rule claim)`
          : (ph.hash ? 'unknown: deployed hash matches neither the published build nor a recorded superseded build; re-verify before trusting any rule claim' : 'unknown: program hash unavailable'));
    } catch (e) { out.program = { error: e.message }; out.settlementRuleInDeployedProgram = 'unknown'; out.strictUniquePrintLive = false; }
    // PDAs (derived, then read live).
    out.pdas = {
      round: sol.roundPda(id.data).toBase58(),
      auth: sol.authPda(id.data).toBase58(),
      ladder: sol.ladderPda(Number(round.ladder_id)).toBase58(),
      market: round.market,
    };
    try {
      const rinfo = await c.getAccountInfo(sol.roundPda(id.data));
      out.roundOnChain = rinfo ? sol.decodeRound(rinfo.data) : null;
      out.roundExistsOnChain = !!rinfo;
      const linfo = await c.getAccountInfo(sol.ladderPda(Number(round.ladder_id)));
      out.ladderOnChain = linfo ? sol.decodeLadder(linfo.data) : null;
    } catch (e) { out.chainError = e.message; }
    // Print vs strike, recomputed from the on-chain stored print (not from DB).
    const oc = out.roundOnChain;
    if (oc && oc.hasPrint === 1) {
      out.printVsStrike = {
        printPriceRaw: oc.printPrice, strikeRaw: oc.strike,
        printGreaterThanStrike: oc.printPrice > oc.strike,
        recomputedOutcome: oc.printPrice > oc.strike ? 'YES' : 'NO',
        recordedOutcome: oc.outcome === 1 ? 'YES' : oc.outcome === 2 ? 'NO' : 'none',
        match: (oc.printPrice > oc.strike ? 1 : 2) === oc.outcome,
        printPublishTime: oc.printPub, endTs: oc.endTs,
        printAtOrAfterEnd: oc.printPub >= oc.endTs,
      };
      // Strict unique-print crossing check needs prev_publish_time of the STORED
      // print. The live feed has moved on, so it cannot be recomputed from the
      // chain alone — that is exactly what the archiver keeper must record.
      const rec = receipts[0];
      out.strictCrossingCheck = {
        verifiableFromChainNow: false,
        reason: 'prev_publish_time of the stored print is not stored in the Round PDA and the live Pyth feed has moved past it; only the archiver keeper (which saves the crossing update when it lands) can supply it.',
        storedPrintPrevPublishTime: rec && rec.print_prev_publish_time ? Number(rec.print_prev_publish_time) : null,
        ruleUsedForThisReceipt: rec ? rec.rule_used : null,
        keeperSeam: 'keeper/ archives PriceUpdateV2 bytes keyed by publish_time and fills receipts.print_prev_publish_time; then this endpoint can evaluate prev_publish_time < end <= publish_time.',
      };
    } else {
      out.printVsStrike = null;
      out.strictCrossingCheck = { verifiableFromChainNow: false, reason: 'no print stored on-chain for this round yet' };
    }
    // Claims (recorded receipts — real txs from the evidence run).
    out.computeUnits = {
      create: round.create_cu, deposit: round.deposit_cu,
      recordPrint: round.record_print_cu, resolve: round.resolve_cu,
      note: 'Measured on-chain CU (TICKET-EVIDENCE §5). The buy tx covered two rungs (911693 / 912644 CU); per-receipt buy CU is on each claim below.',
    };
    out.claims = receipts.map((r) => ({
      buyer: r.buyer, walletClass: r.wallet_class,
      claimTx: r.claim_tx, claimTxUrl: r.claim_tx ? sol.solscanTx(r.claim_tx) : null,
      claimAmountRaw: r.claim_amount_raw.toString(),
      buyTxUrl: r.buy_tx ? sol.solscanTx(r.buy_tx) : null,
      ruleUsed: r.rule_used,
      computeUnits: { buy: r.buy_cu, recordPrint: r.record_print_cu, resolve: r.resolve_cu, claim: r.claim_cu },
    }));
    out.resolveTxUrl = round.resolve_tx ? sol.solscanTx(round.resolve_tx) : null;
    out.recordPrintTxUrl = round.record_print_tx ? sol.solscanTx(round.record_print_tx) : null;
    res.json(out);
  } catch (e) {
    return err(res, 500, 'db_error', e.message);
  }
});

// ---------- /snapshot ----------
app.get('/snapshot', (req, res) => {
  const p = path.join(__dirname, '..', 'snapshot.json');
  if (!fs.existsSync(p)) return err(res, 404, 'no_snapshot', 'snapshot.json has not been generated yet (run npm run snapshot against a live server)');
  res.json(JSON.parse(fs.readFileSync(p, 'utf8')));
});

app.use((req, res) => err(res, 404, 'not_found', `no route ${req.method} ${req.path}`));

if (require.main === module) {
  // Listen first, then self-initialize in the background.
  // WHY: direct Postgres wire protocol from the dev VM is blocked by the VM's
  // egress proxy (198.19.0.1:3128 — TLS handshake ok, Postgres startup gets
  // EOF; proven with raw sockets, node pg and psycopg2 alike). The Render
  // service runs inside Render's network with the internal DATABASE_URL, where
  // standard pg works. So the service runs its own idempotent migrations +
  // evidence seed on first boot (only when receipts is empty), logging the
  // outcome; /health reports the DB state honestly meanwhile.
  refreshTeamSet().finally(() => {
    app.listen(cfg.PORT, '0.0.0.0', () => {
      console.log(`[jumpback-api] listening on :${cfg.PORT} network=${cfg.SOLANA_NETWORK} program=${cfg.PROGRAM_ID}`);
      if (cfg.DATABASE_URL) {
        const { spawn } = require('child_process');
        const init = spawn('node', ['src/migrate.js'], { cwd: __dirname + '/..', env: process.env });
        init.stdout.on('data', (d) => process.stdout.write(`[init] ${d}`));
        init.stderr.on('data', (d) => process.stderr.write(`[init] ${d}`));
        init.on('close', (code) => {
          console.log(`[init] migrate exited ${code}`);
          if (code !== 0) return;
          const seed = spawn('node', ['src/seed.js'], { cwd: __dirname + '/..', env: process.env });
          seed.stdout.on('data', (d) => process.stdout.write(`[init] ${d}`));
          seed.stderr.on('data', (d) => process.stderr.write(`[init] ${d}`));
          seed.on('close', (c2) => console.log(`[init] seed exited ${c2}`));
        });
      } else {
        console.log('[init] DATABASE_URL not set — skipping migrate/seed; /health will report db_unconfigured');
      }
    });
  });
}
module.exports = app;
