// Jumpback API — chain reads. Every count and every amount this service
// publishes is decoded here from devnet: Ladder, Round and Ticket PDAs are
// enumerated with getProgramAccounts (owner = the resolver program, filtered by
// data size and by the account tag at byte 0), decoded, and returned with the
// time they were read. Nothing on this path reads the Postgres index.
//
// Why the filters matter: a count of "tickets bought" that accepts any account
// of size 242 can be inflated by anyone. getProgramAccounts is scoped to the
// program (so the owner is the program by construction, and we assert it again
// below), the size filter pins the layout, and the tag byte pins the account
// type inside that layout. A 242-byte account that is not a Ticket cannot be
// counted.
const { Connection, PublicKey } = require('@solana/web3.js');
const cfg = require('./config');
const sol = require('./solana');
const teamFile = require('./team-wallets.json');

const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
function b58(buf) {
  let n = 0n;
  for (const byte of buf) n = (n << 8n) | BigInt(byte);
  let out = '';
  while (n > 0n) { out = B58[Number(n % 58n)] + out; n /= 58n; }
  for (const byte of buf) { if (byte === 0) out = '1' + out; else break; }
  return out || '1';
}

const TAG = { round: 8, ladder: 9, ticket: 10 };
const LEN = { round: 174, ladder: 70, ticket: 242 };
// How long a decoded index may be reused before the next request re-reads the
// chain. Short on purpose: the numbers a judge sees should be the numbers that
// were on chain a moment ago, and every response says exactly when it read.
const INDEX_TTL_MS = 15_000;

let conn = null;
function getConn() {
  if (!conn) conn = new Connection(cfg.SOLANA_RPC_URL, 'confirmed');
  return conn;
}

// One call, then classify by layout. The public devnet RPC rate-limits
// getProgramAccounts hard, and three filtered calls per refresh drew 429s; one
// unfiltered read of the program's own accounts is a third of the traffic. The
// layout checks below are the same ones the filters would have done, applied
// after the read: size must be a Ladder, Round or Ticket length, and byte 0
// must be that account's tag.
async function programAccounts() {
  const raw = await getConn().getProgramAccounts(new PublicKey(cfg.PROGRAM_ID), { encoding: 'base64' });
  const out = { ladders: [], rounds: [], tickets: [], other: 0 };
  for (const a of raw) {
    if (a.account.owner.toBase58() !== cfg.PROGRAM_ID) continue;
    const d = a.account.data;
    const pubkey = a.pubkey.toBase58();
    if (d.length === LEN.ladder && d[0] === TAG.ladder) out.ladders.push({ pubkey, data: d });
    else if (d.length === LEN.round && d[0] === TAG.round) out.rounds.push({ pubkey, data: d });
    else if (d.length === LEN.ticket && d[0] === TAG.ticket) out.tickets.push({ pubkey, data: d });
    else out.other += 1;
  }
  return out;
}

let cache = { at: 0, value: null, inflight: null };
async function readIndex() {
  const started = Date.now();
  const { ladders: lad, rounds: rnd, tickets: tix } = await programAccounts();
  const ladders = lad.map((a) => sol.decodeLadder(a.data)).filter(Boolean).map((l, i) => ({ ...l, pda: lad[i].pubkey }));
  const rounds = [];
  for (const a of rnd) {
    const d = sol.decodeRound(a.data);
    if (d) rounds.push({ ...d, pda: a.pubkey });
  }
  const tickets = [];
  for (const a of tix) {
    const d = sol.decodeTicket(a.data);
    if (d) tickets.push({ ...d, pda: a.pubkey });
  }
  const out = {
    readAt: new Date().toISOString(),
    ms: Date.now() - started,
    accountsRead: lad.length + rnd.length + tix.length,
    ladders,
    rounds,
    tickets,
  };
  return out;
}

// Returns the decoded chain index, reused for at most INDEX_TTL_MS. The caller
// gets `readAt` (when the chain was actually read) and `ageMs`, so a response
// never implies a fresher read than it has.
async function index() {
  const now = Date.now();
  if (cache.value && now - cache.at < INDEX_TTL_MS) {
    return { ...cache.value, ageMs: now - cache.at, cached: true };
  }
  if (cache.inflight) return cache.inflight;
  cache.inflight = (async () => {
    try {
      const fresh = await readIndex();
      cache = { at: Date.now(), value: fresh, inflight: null };
      return { ...fresh, ageMs: 0, cached: false };
    } catch (e) {
      cache.inflight = null;
      if (cache.value) return { ...cache.value, ageMs: Date.now() - cache.at, cached: true, staleError: e.message };
      throw e;
    }
  })();
  return cache.inflight;
}

// ---------- wallet provenance ----------
// team-wallets.json is the recorded list: a wallet is 'team' only if a person
// wrote down who it is and how we know. Everything else has to be proven from
// chain or it stays 'unknown'. There is no default of 'independent'.
const TEAM = new Map((teamFile.wallets || []).map((w) => [w.pubkey, w]));
const DRIP = teamFile.drip || {};
// The demo drip pays 0.02 SOL and 8 mUSDC per visit (web/api/drip.ts: DRIP_SOL,
// DRIP_USDC; GET /api/drip reports the same pair). A transfer from the funder in
// that shape is a demo wallet the visitor's browser created; a plain transfer in
// any other amount is one of ours. That is the only on-chain difference between
// the two.
//
// The amounts are read from team-wallets.json, never from the endpoint: that file
// is the record, and its numbers are what the endpoint actually pays. The drip has
// paid 0.01 SOL, 5 mUSDC and 12 mUSDC in earlier revisions, so the block also lists
// those shapes under solLamportsHistoric / usdcRawHistoric: a wallet funded at an
// old drip amount is still a visitor wallet, and dropping the old shape would
// reclassify it as one of ours.
//
// READ THIS BEFORE CHANGING THE DRIP. If DRIP_SOL or DRIP_USDC in web/api/drip.ts
// changes, put the new amount in team-wallets.json's solLamports / usdcRaw and move
// the old one to the historic list in the SAME commit, or "independent" stops
// meaning what it says. If the drip ever starts paying in a shape that matches how
// we fund our own test wallets, the classification cannot be made from chain alone
// and the honest answer becomes 'unknown' for both.
const DRIP_SOL_LAMPORTS = Number(DRIP.solLamports || 20_000_000);
const DRIP_SOL_LAMPORTS_HISTORIC = (DRIP.solLamportsHistoric || []).map(Number);
const DRIP_USDC_RAW = Number(DRIP.usdcRaw || 8_000_000);
const DRIP_USDC_RAW_HISTORIC = (DRIP.usdcRawHistoric || []).map(Number);
const DRIP_FUNDER = DRIP.funder || null;

const fundCache = new Map(); // pubkey -> { at, evidence }
const FUND_TTL_MS = 10 * 60_000;

// The wallet's first inbound funding: which address sent it and how much.
// Read from the oldest signature on the account, so it is the wallet's origin,
// not its latest activity.
async function fundingEvidence(pubkey) {
  const hit = fundCache.get(pubkey);
  if (hit && Date.now() - hit.at < FUND_TTL_MS) return hit.evidence;
  const c = getConn();
  const sigs = await c.getSignaturesForAddress(new PublicKey(pubkey), { limit: 1000 });
  const oldest = sigs[sigs.length - 1];
  let evidence = { funded: false, reason: 'no transaction history for this wallet' };
  if (oldest) {
    const tx = await c.getTransaction(oldest.signature, { commitment: 'confirmed', maxSupportedTransactionVersion: 0 });
    const keys = tx && tx.transaction && tx.transaction.message ? tx.transaction.message.accountKeys : null;
    const parsed = tx && tx.transaction && tx.transaction.message && tx.transaction.message.instructions
      ? tx.transaction.message.instructions : [];
    let source = null; let lamports = null; let mint = null; let amount = null;
    for (const ix of parsed) {
      const info = ix.parsed && ix.parsed.info ? ix.parsed.info : null;
      if (!info) continue;
      if (ix.program === 'system' && info.destination === pubkey && info.source) {
        source = String(info.source); lamports = Number(info.lamports); break;
      }
      if (ix.program === 'spl-token' && (info.destination === pubkey || (info.account === pubkey)) && info.source) {
        source = String(info.source); mint = info.mint || null; amount = info.amount || null; break;
      }
    }
    // Fallback: some funding transactions carry no parsed instruction for the
    // destination (a transfer batched with other instructions), so the wallet's
    // own balance delta is read instead. The funder is then the account whose
    // balance fell by at least that amount in the same transaction.
    if (!source && tx && tx.meta && keys) {
      // accountKeys are PublicKey objects on the default encoding and strings on
      // jsonParsed, so compare base58 either way. Comparing the object to the
      // address string silently found nothing, which made every drip-funded
      // wallet read as 'no readable funding history'.
      const as58 = (k) => (typeof k === 'string' ? k : (k && k.pubkey ? k.pubkey : (k && k.toBase58 ? k.toBase58() : k)));
      const i = keys.findIndex((k) => as58(k) === pubkey);
      if (i >= 0) {
        const pre = tx.meta.preBalances[i] || 0;
        const post = tx.meta.postBalances[i] || 0;
        const delta = post - pre;
        if (delta > 0) {
          for (let j = 0; j < keys.length; j += 1) {
            if (j === i) continue;
            const fell = (tx.meta.preBalances[j] || 0) - (tx.meta.postBalances[j] || 0);
            if (fell >= delta - 5000) {
              source = String(as58(keys[j]));
              lamports = delta;
              break;
            }
          }
        }
      }
    }
    evidence = {
      funded: !!source,
      source, lamports, mint, amount,
      sig: oldest.signature,
      blockTime: oldest.blockTime || null,
      slot: oldest.slot,
      accountKeys: keys ? keys.length : null,
    };
  }
  fundCache.set(pubkey, { at: Date.now(), evidence });
  return evidence;
}

function classifyFrom(pubkey, evidence) {
  const recorded = TEAM.get(pubkey);
  if (recorded) {
    // The recorded class is what the team can prove: 'team' (a key we hold, or a
    // wallet we demonstrably operate), 'team-not-held' (we used it, we do not
    // hold the key) or 'team-funded' (funded from our wallet, nothing more).
    return { walletClass: recorded.class || 'team', basis: recorded.role, evidence: recorded.source };
  }
  if (!evidence || !evidence.funded) {
    return { walletClass: 'unknown', basis: 'no recorded identity and no readable funding history', evidence: evidence ? evidence.reason : null };
  }
  const dripLamports = Number(evidence.lamports);
  const dripAmount = Number(evidence.amount);
  const dripShaped = !!DRIP_FUNDER && evidence.source === DRIP_FUNDER
    && ((dripLamports === DRIP_SOL_LAMPORTS || DRIP_SOL_LAMPORTS_HISTORIC.includes(dripLamports))
      || (evidence.mint === cfg.MUSDC_MINT && (dripAmount === DRIP_USDC_RAW || DRIP_USDC_RAW_HISTORIC.includes(dripAmount))));
  if (dripShaped) {
    return {
      walletClass: 'funded by us, not operated by us',
      basis: 'funded by the demo drip from the team funder at the drip amount, so the key was created in a visitor browser, not by the team',
      evidence: `drip tx ${evidence.sig} at ${evidence.blockTime ? new Date(evidence.blockTime * 1000).toISOString() : 'unknown time'}`,
    };
  }
  // Funding is a note, never the classifier. Team is an address allowlist: a
  // wallet is ours because a person recorded that address with a reason, not
  // because of who paid its rent. Inferring team from the funding trail is how a
  // visitor funded by the demo drip would end up counted as one of ours.
  if (DRIP_FUNDER && evidence.source === DRIP_FUNDER) {
    // Funded from our wallet, but that is all it shows. Not team (we may not
    // operate it) and not independent (it is our money that created it).
    return {
      walletClass: 'team-funded',
      basis: 'funded directly by the team funder wallet at an amount that is not the drip shape; nothing else is known about who operates it',
      evidence: `${evidence.lamports} lamports from ${evidence.source} in tx ${evidence.sig} at ${evidence.blockTime ? new Date(evidence.blockTime * 1000).toISOString() : 'unknown time'}`,
    };
  }
  return {
    walletClass: 'unknown',
    basis: 'not on the recorded team list; funded from an address we cannot attribute',
    evidence: `first funding from ${evidence.source} in tx ${evidence.sig}`,
  };
}

async function classify(pubkey) {
  const evidence = await fundingEvidence(pubkey);
  return { ...classifyFrom(pubkey, evidence), funding: evidence };
}

// First ticket purchase for a wallet, with the signature behind it. The ticket
// PDA's oldest signature is the create_ticket transaction, which is the buy.
const buyCache = new Map();
const BUY_TTL_MS = 10 * 60_000;
async function firstPurchase(pubkey, tickets) {
  const hit = buyCache.get(pubkey);
  if (hit && Date.now() - hit.at < BUY_TTL_MS) return hit.value;
  const mine = tickets.filter((t) => t.owner === pubkey).sort((a, b) => a.createdAt - b.createdAt);
  if (!mine.length) return null;
  const sigs = await getConn().getSignaturesForAddress(new PublicKey(mine[0].pda), { limit: 1000 });
  const oldest = sigs[sigs.length - 1] || null;
  const value = {
    ticketPda: mine[0].pda,
    ticketId: mine[0].ticketId,
    ladderId: mine[0].ladderId,
    createdAt: mine[0].createdAt,
    sig: oldest ? oldest.signature : null,
    slot: oldest ? oldest.slot : null,
    blockTime: oldest ? oldest.blockTime : null,
    url: oldest ? sol.solscanTx(oldest.signature) : null,
  };
  buyCache.set(pubkey, { at: Date.now(), value });
  return value;
}

// ---------- derived views ----------
function rungRows(idx) {
  const roundByMarket = new Map(idx.rounds.map((r) => [r.market, r]));
  const rows = [];
  for (const t of idx.tickets) {
    for (let i = 0; i < 4; i += 1) {
      const market = t.markets[i];
      const round = roundByMarket.get(market) || null;
      const tokens = t.tokensPerRung[i];
      let claimable = null;
      let claimableMethod = 'round is not resolved on chain yet';
      if (round && round.state === 1) {
        if (round.outcome === 1) { claimable = tokens; claimableMethod = 'YES won: a winning YES redeems 1 mUSDC per token in the pm-AMM, and tokens_per_rung is the balance the Ticket PDA recorded'; }
        else if (round.outcome === 2) { claimable = 0; claimableMethod = 'NO won: a losing YES redeems 0'; }
      }
      rows.push({
        ticketPda: t.pda,
        ticketId: t.ticketId,
        ladderId: t.ladderId,
        buyer: t.owner,
        rung: i + 1,
        roundId: round ? round.roundId : null,
        roundPda: round ? round.pda : null,
        market,
        offsetBps: round ? round.offsetBps : null,
        strikeRaw: round ? round.strike : null,
        state: round ? round.state : null,
        outcome: round ? (round.outcome === 1 ? 'YES' : round.outcome === 2 ? 'NO' : 'none') : null,
        printPriceRaw: round && round.hasPrint === 1 ? round.printPrice : null,
        printPublishTime: round && round.hasPrint === 1 ? round.printPub : null,
        tokensPerRungRaw: tokens,
        claimableMusdcRaw: claimable,
        claimableMethod,
        roundOnChain: !!round,
      });
    }
  }
  return rows;
}

function counts(idx, nowSec) {
  const resolved = idx.rounds.filter((r) => r.state === 1).length;
  const pastEnd = idx.rounds.filter((r) => r.endTs < nowSec);
  const stranded = pastEnd.filter((r) => r.state === 0).length;
  const open = idx.ladders.filter((l) => l.endTs > nowSec).length;
  return {
    ladders: idx.ladders.length,
    laddersOpen: open,
    rounds: idx.rounds.length,
    roundsResolved: resolved,
    roundsPastEnd: pastEnd.length,
    roundsPastEndUnresolved: stranded,
    roundsWithPrint: idx.rounds.filter((r) => r.hasPrint === 1).length,
    tickets: idx.tickets.length,
    buyerWallets: new Set(idx.tickets.map((t) => t.owner)).size,
    ticketRows: idx.tickets.length * 4,
  };
}

module.exports = {
  getConn, index, classify, classifyFrom, firstPurchase, rungRows, counts, fundingEvidence, b58, TAG, LEN, TEAM, DRIP_FUNDER,
};
