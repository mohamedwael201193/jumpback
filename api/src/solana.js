// Live devnet reads via @solana/web3.js. No mocks: every function either
// returns real RPC data or throws / returns null with a reason.
const { Connection, PublicKey } = require('@solana/web3.js');
const crypto = require('crypto');
const cfg = require('./config');

let conn = null;
function getConn() {
  if (!conn) conn = new Connection(cfg.SOLANA_RPC_URL, 'confirmed');
  return conn;
}
function u64le(n) {
  const b = Buffer.alloc(8);
  b.writeBigUInt64LE(BigInt(n));
  return b;
}
function pda(seeds, programId) {
  return PublicKey.findProgramAddressSync(seeds, new PublicKey(programId))[0];
}
const ladderPda = (id) => pda([Buffer.from('ladder'), u64le(id)], cfg.PROGRAM_ID);
const roundPda = (id) => pda([Buffer.from('round'), u64le(id)], cfg.PROGRAM_ID);
const authPda = (id) => pda([Buffer.from('auth'), u64le(id)], cfg.PROGRAM_ID);
const marketPda = (id) => pda([Buffer.from('market'), u64le(id)], cfg.PMAMM_PROGRAM_ID);

function decodeRound(buf) {
  const d = Buffer.from(buf);
  if (d.length < 174 || d[0] !== 8) return null;
  let o = 0;
  const g = (n) => { const b = d.subarray(o, o + n); o += n; return b; };
  const r = {};
  r.tag = g(1)[0]; r.bump = g(1)[0]; r.authBump = g(1)[0];
  r.roundId = g(8).readBigUInt64LE().toString();
  r.ladderId = g(8).readBigUInt64LE().toString();
  r.market = new PublicKey(g(32)).toBase58();
  r.creator = new PublicKey(g(32)).toBase58();
  r.endTs = Number(g(8).readBigInt64LE());
  r.expo = g(4).readInt32LE();
  r.baseSol = Number(g(8).readBigInt64LE());
  r.offsetBps = g(4).readInt32LE();
  r.strike = Number(g(8).readBigInt64LE());
  r.state = g(1)[0]; r.outcome = g(1)[0];
  r.printPrice = Number(g(8).readBigInt64LE());
  r.printPub = Number(g(8).readBigInt64LE());
  r.hasPrint = g(1)[0];
  r.resolver = new PublicKey(g(32)).toBase58();
  r.resolvedAt = Number(g(8).readBigInt64LE());
  return r;
}
function decodeLadder(buf) {
  const d = Buffer.from(buf);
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
  r.creator = new PublicKey(g(32)).toBase58();
  return r;
}

// Ticket PDA (TICKET_LEN 242): tag, bump, ticket_id, owner, ladder_id,
// planned_amount, tokens_per_rung[4], markets[4], quote_paid, max_cost, created_at.
function decodeTicket(buf) {
  const d = Buffer.from(buf);
  if (d.length < 242 || d[0] !== 10) return null;
  let o = 0;
  const g = (n) => { const b = d.subarray(o, o + n); o += n; return b; };
  const r = {};
  r.tag = g(1)[0]; r.bump = g(1)[0];
  r.ticketId = g(8).readBigUInt64LE().toString();
  r.owner = new PublicKey(g(32)).toBase58();
  r.ladderId = g(8).readBigUInt64LE().toString();
  r.plannedAmount = g(8).readBigUInt64LE().toString();
  r.tokensPerRung = [];
  for (let i = 0; i < 4; i += 1) r.tokensPerRung.push(g(8).readBigUInt64LE().toString());
  r.markets = [];
  for (let i = 0; i < 4; i += 1) r.markets.push(new PublicKey(g(32)).toBase58());
  r.quotePaid = g(8).readBigUInt64LE().toString();
  r.maxCost = g(8).readBigUInt64LE().toString();
  r.createdAt = Number(g(8).readBigInt64LE());
  return r;
}

// PriceUpdateV2 (Full verification): verification_level @40, price_message @41,
// publish_time @93, prev_publish_time @101. Returns null on wrong owner/disc/feed.
function decodePythFeed(buf) {
  const d = Buffer.from(buf);
  if (d.length < 134) return { ok: false, reason: 'feed account too short' };
  if (d.subarray(0, 8).toString('hex') !== '22f123639d7ef4cd')
    return { ok: false, reason: 'discriminator is not PriceUpdateV2' };
  const verificationLevel = d[40];
  if (verificationLevel !== 1)
    return { ok: false, reason: `verification_level=${verificationLevel}, need Full(1)` };
  const feedId = d.subarray(41, 73).toString('hex');
  if (feedId !== cfg.SOL_FEED_ID_HEX)
    return { ok: false, reason: 'feed_id is not SOL/USD' };
  const price = Number(d.subarray(73, 81).readBigInt64LE());
  const conf = Number(d.subarray(81, 89).readBigUInt64LE());
  const expo = d.subarray(89, 93).readInt32LE();
  const publishTime = Number(d.subarray(93, 101).readBigInt64LE());
  const prevPublishTime = Number(d.subarray(101, 109).readBigInt64LE());
  return { ok: true, price, conf, expo, publishTime, prevPublishTime, verificationLevel, feedId };
}

async function programHash() {
  const c = getConn();
  const prog = await c.getAccountInfo(new PublicKey(cfg.PROGRAM_ID));
  if (!prog) return { exists: false };
  // Upgradeable loader: program account data holds the ProgramData address at bytes 4..36.
  const programDataAddr = new PublicKey(prog.data.subarray(4, 36));
  const pd = await c.getAccountInfo(programDataAddr);
  if (!pd) return { exists: true, executable: !!prog.executable, programData: programDataAddr.toBase58(), hash: null, reason: 'programdata account not found' };
  // ProgramData layout: 45-byte header (4 enum + 8 slot + 1 option + 32 authority), then the .so.
  const hash = crypto.createHash('sha256').update(pd.data.subarray(45)).digest('hex');
  return { exists: true, executable: !!prog.executable, programData: programDataAddr.toBase58(), dataLength: pd.data.length - 45, hash };
}

function solscanTx(sig) { return `https://solscan.io/tx/${sig}?cluster=devnet`; }
function solscanAccount(addr) { return `https://solscan.io/account/${addr}?cluster=devnet`; }

module.exports = { getConn, ladderPda, roundPda, authPda, marketPda, decodeRound, decodeLadder, decodeTicket, decodePythFeed, programHash, solscanTx, solscanAccount };
