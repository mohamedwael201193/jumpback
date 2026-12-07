// Generates src/lib/snapshot.json from REAL devnet RPC data.
// No sends, no wallet, no secrets. Run: node scripts/gen-snapshot.cjs
// Output is the committed fallback the UI shows (tagged RECORDED) whenever
// a live RPC read fails; live reads always win when they succeed.
const { Connection, PublicKey, Keypair } = require('@solana/web3.js');
const { AnchorProvider, Wallet } = require('@anchor-lang/core');
const { PmAmmClient } = require('@pm-amm/sdk');
const { i80f48ToNumber } = require('@pm-amm/sdk/math');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const RPC = 'https://api.devnet.solana.com';
const PROGRAM_ID = new PublicKey('9Gcq1FxxE4sPwL3E4cZJtw5Djq28t9wPuC5RitQYyYpa');
const PMAMM = new PublicKey('GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y');
const USDC_MINT = new PublicKey('3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ');
const SOL_FEED = new PublicKey('7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE');
const META = new PublicKey('metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s');
const DAO = new PublicKey('4qXyczAr5DuBVaHUwmZT5Xt6hgQ6RwqBYcFGtrv8QEph');
const conn = new Connection(RPC, 'confirmed');
const u64 = (n) => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(n)); return b; };
const ladderPda = (id) => PublicKey.findProgramAddressSync([Buffer.from('ladder'), u64(id)], PROGRAM_ID)[0];
const roundPda = (id) => PublicKey.findProgramAddressSync([Buffer.from('round'), u64(id)], PROGRAM_ID)[0];
const authPda = (id) => PublicKey.findProgramAddressSync([Buffer.from('auth'), u64(id)], PROGRAM_ID)[0];
const marketPda = (id) => PublicKey.findProgramAddressSync([Buffer.from('market'), u64(id)], PMAMM)[0];

function decodeRound(d) {
  let o = 0; const g = (n) => { const b = d.slice(o, o + n); o += n; return b; };
  const r = {};
  r.tag = g(1)[0]; r.bump = g(1)[0]; r.authBump = g(1)[0];
  r.roundId = g(8).readBigUInt64LE().toString(); r.ladderId = g(8).readBigUInt64LE().toString();
  r.market = new PublicKey(g(32)).toBase58(); r.creator = new PublicKey(g(32)).toBase58();
  r.endTs = Number(g(8).readBigInt64LE()); r.expo = g(4).readInt32LE(); r.baseSol = Number(g(8).readBigInt64LE());
  r.offsetBps = g(4).readInt32LE(); r.strike = Number(g(8).readBigInt64LE());
  r.state = g(1)[0]; r.outcome = g(1)[0]; r.printPrice = Number(g(8).readBigInt64LE()); r.printPub = Number(g(8).readBigInt64LE());
  r.hasPrint = g(1)[0]; r.resolver = new PublicKey(g(32)).toBase58(); r.resolvedAt = Number(g(8).readBigInt64LE());
  return r;
}
function decodeLadder(d) {
  let o = 0; const g = (n) => { const b = d.slice(o, o + n); o += n; return b; };
  const r = {}; r.tag = g(1)[0]; r.bump = g(1)[0]; r.ladderId = g(8).readBigUInt64LE().toString();
  r.endTs = Number(g(8).readBigInt64LE()); r.expo = g(4).readInt32LE(); r.baseSol = Number(g(8).readBigInt64LE());
  r.basePub = Number(g(8).readBigInt64LE()); r.creator = new PublicKey(g(32)).toBase58(); return r;
}
// PriceUpdateV2 (Full verification): verification_level @40, price_message @41,
// publish_time @93, prev_publish_time @101.
function parsePyth(data) {
  let o = 40; const vl = data[o]; o += 1; if (vl === 0) o += 1;
  const feedId = Buffer.from(data.slice(o, o + 32)).toString('hex'); o += 32;
  const price = data.readBigInt64LE(o); o += 8;
  const conf = data.readBigUInt64LE(o); o += 8;
  const expo = data.readInt32LE(o); o += 4;
  const publishTime = Number(data.readBigInt64LE(o)); o += 8;
  const prevPublishTime = Number(data.readBigInt64LE(o)); o += 8;
  return { verificationLevel: vl, feedId, price: Number(price), conf: Number(conf), expo, publishTime, prevPublishTime, usd: Number(price) * Math.pow(10, expo) };
}
async function getTx(sig) {
  for (let i = 0; i < 12; i++) {
    try { const t = await conn.getTransaction(sig, { commitment: 'confirmed', maxSupportedTransactionVersion: 0 }); if (t) return t; } catch (e) { /* retry */ }
    await new Promise((r) => setTimeout(r, 2000));
  }
  return null;
}
function tokenDelta(t, owner, mint) {
  const f = (arr) => (arr || []).filter((b) => b.owner === owner && b.mint === mint).reduce((s, b) => s + BigInt(b.uiTokenAmount.amount), 0n);
  return (f(t.meta.postTokenBalances) - f(t.meta.preTokenBalances)).toString();
}

const EVIDENCE_TXS = {
  ladder: '4kucNxP2XrrqTH5G6QgqRJGKQN3q4JxRLj4dTvGQ5eYquXA2iQoZiyZWHnSTXtPXhw1e7CNP9TjmSdJjSq2fyD5x',
  creates: [
    '5KjVAyWApDhbykwc1Q9oWhWdUi2Azz7qTs1NrapGb2mcJxHkDwBGLXDv5CpYi7EbMzmuxqwXjdPv7525SUAKw8CV',
    '3tFBgKJvSWpNDAZDJ8eKmUS98RYV7NuSTNNoWoHmSFnuhV3swFRsoetyVAxv2BwzUCoN7vbv5428zWN7MrDCecgJ',
    '2nCuFs9LG8E7YVaDEqfDfJnSyyqNwve5BhXJ1uxkGbowpbxxyZGZKwi4UMYPQCLtnvuBXtYNJSVyPaTeoVcKWGiX',
    '24E47joRssK5FjJfJDniAwg9aTUUWhkCx84VVPK1kuH8UCLEkx9U1qhRyKPVpSYW3Ybro1cMYtMt1xbDADrQaBbp',
  ],
  deposits: [
    '2WLMKrTYLqw8WL3cnp9n41adCuKPgGSY2Bb2eJ1WH7TJhan1hjJ38RNSuH9UyyeGhPhNqNGRev9f5SYFLnvfkh7R',
    '3YYbXW1rAp54BiW3CsuxLZvj3toZi6CPsFwttxvKG3P8bDEmTo35Taat824DS23k3GwXaMr23tmRrmo6H8pwH6BL',
    '5Z9aiyG65PunY4LK6jQEaRQrF4SnUZiNWhPhovT71g6aqnZhGF2Jr8DpXF1w2PLHDi3dtgjQQXYA6D3zu5BQveys',
    '4CQCmAdmDUuwg8JWWd5bNPZBYiLwbk23wEAN4nueJ5zHsasHzi1jdck74ZK5pSt9a98KEfjtkW8DbFBePhBSWbJ8',
  ],
  buys: [
    '2yPDLmexbPQsTqXwdCZjjKv8Sb3CxNkstffN5mqaJPdo28aKqsyrwfWWmDr7moVnvsinJaiWYkWrBnHKVqMAG2x3',
    '3FveYQ1aSXv9nktKVutFWquPMJesWodbScA8qLqRDW7j3Q3LtMYykvpqxb16BnBfaEMZXt1hV5SbXd7srooh56Qw',
  ],
  recordPrint: '3PWUaTj4PVYCxkJG6qH94GaQXrmW3LamgkwFTQpPehTygHXQSbozdHDadc8CwNC4gcZGtZsW7RTyoPfCwFjv9AGM',
  resolves: [
    '258v5Tg5kcmnvMzQtWKYwcUG1n4Bzx8J8QyNJMCXUzR1dtJYDeHZfkytXc4r4QU9Dt6vBbyUx1AK651NqWujJfxs',
    '4raKhUDTyGHHuQysvKxdRb1ueXxfaGDQrUnKZYHjmvaN7JuB8D1ML9uA3qkhYCqtW4Tm4Jv7DjePL7S2M6XsacDc',
    '4Lsb8xQNTWJP7T42X1GEhkbMdJXLjUFBYVpztLUUXnFUQaLC4Fe136KBCVjLsaVp9UU1pcH1SeFZf6Me2hzLhVaF',
    '3L4cfGS6FTJa6pFbpmWBorfXmqQdTXFcbhvjCRwzerzdU9Y55ChL3WD1tAbRiyrmrLigafdP9cXuUhrirXJynuM1',
  ],
  claims: [
    '59BMnTp6y2PgtsFHR2Xdsa83sJqyuV2s74cF6MAYndi8z4udPo6pHx6aaKUNXtRYGupsrnbzvvPwS4ke5fUdXPCZ',
    '4TUYbWryRAurXUyPhuEfcHzPNtfLdqhuj86UQM1UTAPDvQVPP3cUjAz5cKRfvbLSV391qEj8R4Ez1Ewk4rAnjF2G',
    '5eLxWPUZCfktaUhxDCkGhmPetRfRWYNUpT642WpXy2QfKtiM7hECyxwm2cs2GFwxVsfP9iwqweaBMx3LsQ3rVzaZ',
    '49DLJtbNMDnysYEpCGMdcSUjZGbxbdDBwtGct6yWsFrU8ZBxYRLu5xJBHYbh21feSsHqfpbScrcSNE58EDMtWdrY',
  ],
  negatives: {
    resolveBeforeEnd21: ['hKDdzA66fCaaaB9fEpgdZpmTyNjaDdDrefCfCRFsMLJhFcqTGWVHtH2eKmjiXnbxTumfPNn1NwNp5QQVT5DTTaT', '3KArr4oVeDXit37DkAyiaYp2fnFQEDvaEdLyG1JHR4VN7Q281JozbPeQiLLnsoic2V8X3GsNTA8urvVgHFzeujoe'],
    recordPrintBeforeEnd22: '2uqj9skdgMNJ6ccoSsWNg2LXX6CjkyBM8NuJ7dkyV7xZc75r1sXzdLUDjwmzpCR6Zo1squFysm7AeHnAqdCrnot5',
    laterPrintRefused24: '4EAcknh4mSWFUuopTZqgMVhtwkyXLASjALqhxaZJzy667Gqu4jg4trBm5YfxW1nM3bdVQFMSGBK1h76wUYuVJmS5',
    directResolve6008: ['28KvpMqVZqApUbAqGbtxRa135vwuZNeb8JiChbgfSDZvHeu8a3Hf7CtJxLBvEsrXxkRpyhGruHm8zFBWfNxo8iMW', '37zkQgjkdBMVXDqQc7Lxd7JWrNJZTpWTEu88G3tVK7ChuwtYc98MrknjmYoj4RvreSbDwjSwJzieTWs33ACw1KTS'],
  },
  upgrade: '2pM5jHUrzzogcB9pSfHBjJEKVdMNHFj8DXq6fJFaNXFg8E1tmpYgLayWqYEfAUMAF43k7VHUYcXJBcnuunVTncji',
};

(async () => {
  const capturedAt = new Date().toISOString();
  const capturedUnix = Math.floor(Date.now() / 1000);

  // 1. Program hash (live)
  const progAcc = await conn.getAccountInfo(PROGRAM_ID);
  const progDataAddr = new PublicKey(progAcc.data.slice(4, 36));
  const pdAcc = await conn.getAccountInfo(progDataAddr);
  const soBytes = pdAcc.data.slice(45, 45 + 96416);
  const programHash = crypto.createHash('sha256').update(soBytes).digest('hex');
  const programHashExpected = '8283d69d3d9c824e67a603fbc846b4a5a19ea1bfd008ef0630b47e206948419c';

  // 2. Live Pyth print
  const pythAcc = await conn.getAccountInfoAndContext(SOL_FEED, 'confirmed');
  const pyth = parsePyth(pythAcc.value.data);
  pyth.slot = pythAcc.context.slot;
  pyth.owner = pythAcc.value.owner.toBase58();

  // 3. Demo ladder + rounds (live decode)
  const ladderId = 1796614395;
  const ladder = decodeLadder((await conn.getAccountInfo(ladderPda(ladderId))).data);
  const client = PmAmmClient.fromProvider(
    new AnchorProvider(conn, new Wallet(Keypair.generate()), { commitment: 'confirmed' }),
    PMAMM, USDC_MINT,
  );
  const rungs = [];
  for (let k = 1; k <= 4; k++) {
    const roundId = ladderId * 10 + k;
    const round = decodeRound((await conn.getAccountInfo(roundPda(roundId))).data);
    const market = new PublicKey(round.market);
    const m = await client.fetchMarket(market);
    const yes = PublicKey.findProgramAddressSync([Buffer.from('yes_mint'), market.toBuffer()], PMAMM)[0];
    const no = PublicKey.findProgramAddressSync([Buffer.from('no_mint'), market.toBuffer()], PMAMM)[0];
    rungs.push({
      rung: k,
      roundId: round.roundId,
      offsetBps: round.offsetBps,
      strike: round.strike,
      strikeUsd: round.strike * Math.pow(10, round.expo),
      market: round.market,
      auth: authPda(roundId).toBase58(),
      yesMint: yes.toBase58(),
      noMint: no.toBase58(),
      state: round.state,
      outcome: round.outcome === 1 ? 'YES' : round.outcome === 2 ? 'NO' : 'UNRESOLVED',
      outcomeCode: round.outcome,
      printPrice: round.printPrice,
      printPub: round.printPub,
      hasPrint: round.hasPrint === 1,
      resolvedAt: round.resolvedAt,
      marketResolved: m.resolved,
      marketWinningSide: m.winningSide,
      marketEndTs: m.endTs.toNumber(),
      marketLastAccrualTs: m.lastAccrualTs.toNumber(),
      reserveYes: i80f48ToNumber(m.reserveYes),
      reserveNo: i80f48ToNumber(m.reserveNo),
      lZero: i80f48ToNumber(m.lZero),
      createSig: EVIDENCE_TXS.creates[k - 1],
      depositSig: EVIDENCE_TXS.deposits[k - 1],
      resolveSig: EVIDENCE_TXS.resolves[k - 1],
      claimSig: EVIDENCE_TXS.claims[k - 1],
    });
  }

  // 4. Re-fetch key txs live: slot, CU, err + buyer USDC deltas (claims + buys)
  async function txRow(sig) {
    const t = await getTx(sig);
    if (!t) return { signature: sig, found: false };
    return { signature: sig, found: true, slot: t.slot, blockTime: t.blockTime, cu: t.meta.computeUnitsConsumed, err: t.meta.err, feeLamports: t.meta.fee };
  }
  const buyRows = [];
  for (const sig of EVIDENCE_TXS.buys) {
    const row = await txRow(sig);
    const t = await getTx(sig);
    if (t) {
      const payer = t.transaction.message.getAccountKeys().get(0).toBase58();
      row.buyerUsdcDeltaRaw = tokenDelta(t, payer, USDC_MINT.toBase58());
      row.feePayer = payer;
    }
    buyRows.push(row);
  }
  const claimRows = [];
  for (const sig of EVIDENCE_TXS.claims) {
    const row = await txRow(sig);
    const t = await getTx(sig);
    if (t) {
      const payer = t.transaction.message.getAccountKeys().get(0).toBase58();
      row.buyerUsdcDeltaRaw = tokenDelta(t, payer, USDC_MINT.toBase58());
      row.feePayer = payer;
    }
    claimRows.push(row);
  }
  const resolveRows = [];
  for (const sig of EVIDENCE_TXS.resolves) resolveRows.push(await txRow(sig));
  const recordPrintRow = await txRow(EVIDENCE_TXS.recordPrint);
  const ladderRow = await txRow(EVIDENCE_TXS.ladder);
  const negRows = {};
  for (const [k, v] of Object.entries(EVIDENCE_TXS.negatives)) {
    negRows[k] = [];
    for (const sig of Array.isArray(v) ? v : [v]) negRows[k].push(await txRow(sig));
  }

  const snap = {
    schema: 1,
    capturedAt,
    capturedUnix,
    network: 'devnet',
    rpc: RPC,
    program: {
      resolver: PROGRAM_ID.toBase58(),
      pmAmm: PMAMM.toBase58(),
      usdcMint: USDC_MINT.toBase58(),
      pythFeed: SOL_FEED.toBase58(),
      dao: DAO.toBase58(),
      metaplex: META.toBase58(),
      resolverSha256: programHash,
      resolverSha256Expected: programHashExpected,
      resolverSha256Match: programHash === programHashExpected,
      resolverBytes: 96416,
    },
    pyth: {
      priceRaw: pyth.price,
      confRaw: pyth.conf,
      expo: pyth.expo,
      usd: pyth.usd,
      publishTime: pyth.publishTime,
      prevPublishTime: pyth.prevPublishTime,
      verificationLevel: pyth.verificationLevel,
      slot: pyth.slot,
      owner: pyth.owner,
      feedId: pyth.feedId,
    },
    demoLadder: {
      label: 'DEMO',
      ladderId: ladder.ladderId,
      ladderPda: ladderPda(ladderId).toBase58(),
      endTs: ladder.endTs,
      expo: ladder.expo,
      baseSol: ladder.baseSol,
      baseSolUsd: ladder.baseSol * Math.pow(10, ladder.expo),
      basePub: ladder.basePub,
      creator: ladder.creator,
      rungs,
      recordPrintSig: EVIDENCE_TXS.recordPrint,
      recordPrint: recordPrintRow,
      ladderTx: ladderRow,
      buys: buyRows,
      resolves: resolveRows,
      claims: claimRows,
      negatives: negRows,
      // Recorded run economics (2026-12-07, team test wallets only):
      // buyer put in 1 mUSDC per rung (4 mUSDC), collected 1.707340 +
      // 1.707574 mUSDC on the two landed rungs. Net -0.585086 mUSDC.
      buyerInRaw: 4000000,
      buyerOutRaw: 3414914,
      buyerNetRaw: -585086,
      wallets: 'team test wallets only — buyer, liquidity provider, deployer and settler are the team\'s own devnet burners. No independent devnet testers yet.',
    },
    upgradeSig: EVIDENCE_TXS.upgrade,
    uniquePrintFix: {
      status: 'pending',
      rule: 'prev_publish_time < end <= publish_time; reject prev == publish_time and prev == 0; new error PrintNotCrossing (25)',
      note: 'Specified, implementation in progress by a parallel workstream. The current program only rejects a later print once an earlier one is stored (Custom 24).',
    },
    checks: {
      ladderMatchesEvidence: ladder.baseSol === 6127072737 && ladder.endTs === 1796614815 && ladder.basePub === 1796614389,
      strikesMatchEvidence: rungs[0].strike === 6114818591 && rungs[1].strike === 6120945664 && rungs[2].strike === 6133199809 && rungs[3].strike === 6310884919,
      outcomesMatchEvidence: rungs[0].outcome === 'YES' && rungs[1].outcome === 'YES' && rungs[2].outcome === 'NO' && rungs[3].outcome === 'NO',
      printMatchesEvidence: rungs.every((r) => r.printPrice === 6127398997 && r.printPub === 1796614826),
      claimsMatchEvidence: claimRows[0].buyerUsdcDeltaRaw === '1707340' && claimRows[1].buyerUsdcDeltaRaw === '1707574' && claimRows[2].buyerUsdcDeltaRaw === '0' && claimRows[3].buyerUsdcDeltaRaw === '0',
      buysMatchEvidence: buyRows.every((r) => r.err === null) && buyRows[0].cu === 911693 && buyRows[1].cu === 912644,
    },
  };

  const outPath = path.join(__dirname, '..', 'src', 'lib', 'snapshot.json');
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(snap, null, 2) + '\n');
  console.log(JSON.stringify({ capturedAt, checks: snap.checks, programHashMatch: snap.program.resolverSha256Match, pythUsd: pyth.usd, pythPublishTime: pyth.publishTime }, null, 2));
})().catch((e) => { console.error('SNAPSHOT FAILED', e); process.exit(1); });
