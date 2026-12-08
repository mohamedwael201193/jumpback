#!/usr/bin/env node
// Keyless chain verification. No wallet, no keypair, no API key: reads devnet
// RPC and the committed evidence capture (api/snapshot.json), then prints one
// PASS or FAIL line per claim. Exit code 0 only when every claim holds.
//
//   node api/scripts/verify-chain.mjs
//
// What it checks, in order:
//   1. the program binary on chain hashes to the build this repo publishes
//   2. the demo ladder account decodes to the recorded ladder
//   3. every rung's round account decodes to the recorded strike, offset,
//      end time, print price and outcome
//   4. every recorded buy and claim transaction is on chain with err null, and
//      the token movements in it match the recorded amounts
//
// Override the RPC with SOLANA_RPC_URL. Mainnet is refused outright: this repo
// is devnet only, and a verifier that silently ran elsewhere would be worse
// than no verifier.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
const SNAPSHOT_PATH = join(HERE, '..', 'snapshot.json');
const RPC = process.env.SOLANA_RPC_URL || 'https://api.devnet.solana.com';

// The build this repo publishes: the binary on chain today. Same constant as
// api/src/server.js PUBLISHED_PROGRAM_BUILD and README "deployed resolver
// binary". Change it only with an upgrade, never to make this pass.
const PUBLISHED_PROGRAM_BUILD = {
  hash: '651f5a23fd4848e94ecd40ece8b1e26759e32119f32da469427d6ba277c67e23',
  bytes: 111472,
  upgradeTx: '38czjBrvim1BVqDzG9abysP1N3zwXcJhtRuKkqGwMekXQs1jx2tHK5oKp9hGn7HUxNgZEz82bLSkQCeW9QXXXbFA',
  upgradeTxSlot: 530702670,
};
const USDC_MINT = '3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ';
const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';

if (/mainnet/i.test(RPC)) {
  console.error(`refusing to run against ${RPC}: this repo is devnet only`);
  process.exit(2);
}

const snap = JSON.parse(readFileSync(SNAPSHOT_PATH, 'utf8'));
const ladderRec = snap.ladder.ladder;
const roundsRec = snap.ladder.rounds;
const receiptsRec = snap.receipts.receipts;
const PROGRAM_ID = snap.health.program;

let failures = 0;
function check(ok, label, detail) {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? `  ${detail}` : ''}`);
  if (!ok) failures += 1;
}

function b58(buf) {
  let n = BigInt('0x' + Buffer.from(buf).toString('hex'));
  let s = '';
  while (n > 0n) { s = B58[Number(n % 58n)] + s; n /= 58n; }
  for (const byte of buf) { if (byte === 0) s = '1' + s; else break; }
  return s;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let rpcId = 0;
// The public devnet RPC answers 429 when it is asked too quickly; back off and
// retry rather than turning a busy endpoint into a failed claim.
async function rpc(method, params, tries = 6) {
  for (let i = 0; i < tries; i += 1) {
    const res = await fetch(RPC, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: ++rpcId, method, params }),
    });
    if (res.status === 429 || res.status === 503) { await sleep(1500 * (i + 1)); continue; }
    if (!res.ok) throw new Error(`RPC ${method} -> HTTP ${res.status}`);
    const j = await res.json();
    if (j.error) throw new Error(`RPC ${method} -> ${JSON.stringify(j.error)}`);
    return j.result;
  }
  throw new Error(`RPC ${method} -> rate limited after ${tries} tries`);
}

async function account(address) {
  const r = await rpc('getAccountInfo', [address, { encoding: 'base64', commitment: 'confirmed' }]);
  if (!r || !r.value) return null;
  return { owner: r.value.owner, executable: r.value.executable, data: Buffer.from(r.value.data[0], 'base64') };
}

function decodeLadder(d) {
  if (d.length < 70 || d[0] !== 9) return null;
  let o = 0;
  const g = (n) => { const b = d.subarray(o, o + n); o += n; return b; };
  const r = {};
  r.tag = g(1)[0]; r.bump = g(1)[0];
  r.ladderId = g(8).readBigUInt64LE().toString();
  r.endTs = Number(g(8).readBigInt64LE());
  r.expo = g(4).readInt32LE();
  r.baseSol = Number(g(8).readBigInt64LE());
  r.basePub = Number(g(8).readBigInt64LE());
  r.creator = b58(g(32));
  return r;
}

function decodeRound(d) {
  if (d.length < 174 || d[0] !== 8) return null;
  let o = 0;
  const g = (n) => { const b = d.subarray(o, o + n); o += n; return b; };
  const r = {};
  r.tag = g(1)[0]; r.bump = g(1)[0]; r.authBump = g(1)[0];
  r.roundId = g(8).readBigUInt64LE().toString();
  r.ladderId = g(8).readBigUInt64LE().toString();
  r.market = b58(g(32));
  r.creator = b58(g(32));
  r.endTs = Number(g(8).readBigInt64LE());
  r.expo = g(4).readInt32LE();
  r.baseSol = Number(g(8).readBigInt64LE());
  r.offsetBps = g(4).readInt32LE();
  r.strike = Number(g(8).readBigInt64LE());
  r.state = g(1)[0]; r.outcome = g(1)[0];
  r.printPrice = Number(g(8).readBigInt64LE());
  r.printPub = Number(g(8).readBigInt64LE());
  r.hasPrint = g(1)[0];
  r.resolver = b58(g(32));
  r.resolvedAt = Number(g(8).readBigInt64LE());
  return r;
}

function tokenDelta(meta, owner, mint) {
  const before = new Map();
  for (const b of meta.preTokenBalances || []) {
    if (b.owner === owner && (!mint || b.mint === mint)) before.set(b.accountIndex, BigInt(b.uiTokenAmount.amount));
  }
  let delta = 0n;
  for (const b of meta.postTokenBalances || []) {
    if (b.owner === owner && (!mint || b.mint === mint)) {
      delta += BigInt(b.uiTokenAmount.amount) - (before.get(b.accountIndex) || 0n);
    }
  }
  return delta;
}

async function tx(sig) {
  return rpc('getTransaction', [sig, { encoding: 'json', maxSupportedTransactionVersion: 0, commitment: 'confirmed' }]);
}

console.log(`verify-chain: ${RPC}`);
console.log(`program ${PROGRAM_ID}, ladder ${ladderRec.ladderPda}, ${roundsRec.length} rungs, ${receiptsRec.length} receipts\n`);

// 1. the deployed binary
const prog = await account(PROGRAM_ID);
check(!!prog && prog.executable, 'program account exists and is executable', PROGRAM_ID);
const programDataAddr = prog && prog.data.length >= 36 ? b58(prog.data.subarray(4, 36)) : null;
const pd = programDataAddr ? await account(programDataAddr) : null;
const elf = pd ? pd.data.subarray(45) : null;
const elfHash = elf ? createHash('sha256').update(elf).digest('hex') : null;
check(!!elf && elf.length === PUBLISHED_PROGRAM_BUILD.bytes, 'on-chain ELF is the published size', `${elf ? elf.length : 0} bytes, published ${PUBLISHED_PROGRAM_BUILD.bytes}`);
check(elfHash === PUBLISHED_PROGRAM_BUILD.hash, 'on-chain ELF hashes to the published build', elfHash || 'no hash');
const upgradeTx = await tx(PUBLISHED_PROGRAM_BUILD.upgradeTx);
check(!!upgradeTx && upgradeTx.meta && upgradeTx.meta.err === null && upgradeTx.slot === PUBLISHED_PROGRAM_BUILD.upgradeTxSlot,
  'published upgrade tx is on chain, succeeded, in the published slot',
  upgradeTx ? `slot ${upgradeTx.slot}, err ${JSON.stringify(upgradeTx.meta && upgradeTx.meta.err)}` : 'not found');

// 2. the settled ladder
const ladderAcc = await account(ladderRec.ladderPda);
check(!!ladderAcc, 'ladder account exists', ladderRec.ladderPda);
const ladder = ladderAcc ? decodeLadder(ladderAcc.data) : null;
check(!!ladder, 'ladder account decodes as a Ladder');
if (ladder) {
  check(ladderAcc.owner === PROGRAM_ID, 'ladder is owned by the resolver program', ladderAcc.owner);
  check(ladder.ladderId === ladderRec.ladderId, 'ladder id matches the record', `${ladder.ladderId} vs ${ladderRec.ladderId}`);
  check(String(ladder.baseSol) === String(ladderRec.s0Raw), 'ladder base price S0 matches the record', `${ladder.baseSol} vs ${ladderRec.s0Raw}`);
  check(ladder.endTs === ladderRec.endTs, 'ladder end time matches the record', `${ladder.endTs} vs ${ladderRec.endTs}`);
  check(ladder.creator === ladderRec.creator, 'ladder creator matches the record', ladder.creator);
}

// 3. every rung
for (const rec of roundsRec) {
  const sign = rec.offsetBps > 0 ? '+' : '';
  const acc = await account(rec.roundPda);
  const round = acc ? decodeRound(acc.data) : null;
  check(!!round, `rung ${sign}${rec.offsetBps}bps round account decodes`, rec.roundPda);
  if (!round) continue;
  check(round.roundId === rec.roundId, `rung ${sign}${rec.offsetBps}bps round id`, round.roundId);
  check(String(round.strike) === String(rec.strikeRaw), `rung ${sign}${rec.offsetBps}bps strike matches the record`, `${round.strike} vs ${rec.strikeRaw}`);
  check(round.offsetBps === rec.offsetBps, `rung ${sign}${rec.offsetBps}bps offset matches the record`, `${round.offsetBps}`);
  check(round.endTs === rec.endTs, `rung ${sign}${rec.offsetBps}bps end time matches the record`, `${round.endTs}`);
  check(round.hasPrint === 1 && String(round.printPrice) === String(rec.printPriceRaw),
    `rung ${sign}${rec.offsetBps}bps print price matches the record`, `${round.printPrice} vs ${rec.printPriceRaw}`);
  check(round.state === rec.state && round.outcome === rec.outcome,
    `rung ${sign}${rec.offsetBps}bps state and outcome match the record`, `state ${round.state}/${rec.state}, outcome ${round.outcome}/${rec.outcome}`);
}

// 4. every receipt. One buy transaction carries two rungs (one swap per
// market), so the mUSDC out of a buy tx is the sum of the receipts that name
// it. The YES a rung received is the delta of that rung's YES mint, and the
// mint is matched to the rung by its mint authority, which is the rung's market
// account. Claims are one transaction per rung.
async function mintAuthority(mint) {
  const r = await rpc('getAccountInfo', [mint, { encoding: 'jsonParsed', commitment: 'confirmed' }]);
  return r && r.value && r.value.data && r.value.data.parsed ? r.value.data.parsed.info.mintAuthority : null;
}

const roundByMarket = new Map(roundsRec.map((r) => [r.market, r]));
const receiptByRound = new Map(receiptsRec.map((r) => [r.roundId, r]));
const byBuyTx = new Map();
for (const rec of receiptsRec) {
  if (!byBuyTx.has(rec.buyTx)) byBuyTx.set(rec.buyTx, []);
  byBuyTx.get(rec.buyTx).push(rec);
}

for (const [sig, recs] of byBuyTx) {
  const rungs = recs.map((r) => r.rung).sort((a, b) => a - b).join('+');
  const buyer = recs[0].buyer;
  const wantUsdc = recs.reduce((n, r) => n + BigInt(r.buyUsdcRaw), 0n);
  const buy = await tx(sig);
  check(!!buy && buy.meta && buy.meta.err === null, `buy tx for rungs ${rungs} is on chain and succeeded`, sig.slice(0, 12));
  if (!buy || !buy.meta) continue;
  const usdc = tokenDelta(buy.meta, buyer, USDC_MINT);
  check(-usdc === wantUsdc, `buy tx for rungs ${rungs} moved the recorded mUSDC`, `${-usdc} vs ${wantUsdc}`);
  // Every non-USDC mint that moved for the buyer is one rung's YES.
  const before = new Map();
  for (const b of buy.meta.preTokenBalances || []) {
    if (b.owner === buyer) before.set(b.accountIndex, BigInt(b.uiTokenAmount.amount));
  }
  const moved = [];
  for (const b of buy.meta.postTokenBalances || []) {
    if (b.owner !== buyer || b.mint === USDC_MINT) continue;
    const d = BigInt(b.uiTokenAmount.amount) - (before.get(b.accountIndex) || 0n);
    if (d !== 0n) moved.push({ mint: b.mint, delta: d });
  }
  check(moved.length === recs.length, `buy tx for rungs ${rungs} moved one YES mint per rung`, `${moved.length} mint(s), ${recs.length} rung(s)`);
  const seen = new Set();
  for (const m of moved) {
    const authority = await mintAuthority(m.mint);
    const round = authority ? roundByMarket.get(authority) : null;
    const rec = round ? receiptByRound.get(round.roundId) : null;
    if (!rec) {
      check(false, `buy tx for rungs ${rungs} YES mint maps to a recorded rung`, `mint ${m.mint.slice(0, 8)} authority ${authority}`);
      continue;
    }
    seen.add(rec.roundId);
    const sign = rec.offsetBps > 0 ? '+' : '';
    check(m.delta === BigInt(rec.buyYesRaw), `rung ${rec.rung} (${sign}${rec.offsetBps}bps) received the recorded YES`,
      `${m.delta} vs ${rec.buyYesRaw}`);
  }
  check(seen.size === recs.length, `buy tx for rungs ${rungs} accounts for every rung it carries`, `${seen.size} of ${recs.length}`);
}

for (const rec of receiptsRec) {
  const sign = rec.offsetBps > 0 ? '+' : '';
  const label = `rung ${rec.rung} (${sign}${rec.offsetBps}bps)`;
  const claim = await tx(rec.claimTx);
  check(!!claim && claim.meta && claim.meta.err === null, `${label} claim tx is on chain and succeeded`, rec.claimTx.slice(0, 12));
  if (claim && claim.meta) {
    const usdc = tokenDelta(claim.meta, rec.buyer, USDC_MINT);
    check(usdc === BigInt(rec.claimAmountRaw), `${label} claim paid the recorded amount`, `${usdc} vs ${rec.claimAmountRaw}`);
  }
}

console.log(`\n${failures === 0 ? 'PASS' : 'FAIL'}: ${failures} failed claim${failures === 1 ? '' : 's'}`);
process.exit(failures === 0 ? 0 : 1);
