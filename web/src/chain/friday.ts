// Friday ladder — the LIVE, unsettled, buyable ladder (1797019200, end Fri
// 11 Dec 2026 20:00 UTC). Quote + buy builders, devnet only.
// Addresses/strikes live in public/friday-ladder.json (recorded 2026-12-07
// from the r6 Friday state: create_ladder + 4x create_round + deposits +
// team-test buys, all on devnet). The file carries ADDRESSES and STRIKES
// only — every price is read live from the pm-AMM pools at quote time.
// Never quote from the resolved demo ladder's snapshot.
//
// QUOTE: reads the four Friday pm-AMM markets live from RPC and prices
// 1 mUSDC per rung with the same float64 math the API uses
// (api/src/quote.js, validated against the real rung-1 buy at +0.26%) —
// ported in src/live.ts (estimateYesOutput / priceFromReserves). The
// resolved demo ladder is never quoted here; an unquotable market returns
// available:false + the reason, never an invented price.
//
// BUY: the swap instruction is a hand-port of the pm-AMM `swap` ix
// (@pm-amm/sdk 0.2.0 IDL: discriminator [248,198,158,145,225,117,135,200],
// UsdcToYes = variant 0, args direction u8 + amount_in u64 + min_output
// u64, 12 accounts in IDL order). The port is proven by
// src/friday.test.ts, which builds the same ix through the SDK itself and
// asserts identical data + account metas. No Anchor dependency in the
// browser bundle — only web3.js v1 + spl-token. The ticket ix is the port
// of common-friday.cjs ixCreateTicket (discriminator [4]).
//
// PROVEN PATH (r6/friday-ladder.cjs, buyerA, devnet): ATA prep tx, then
// TWO buy txs (rungs 1+2, then 3+4, 1 mUSDC each, minOut 95% of quote,
// compute budget 1,400,000 — consumed ~1,046,252 each), then a standalone
// create_ticket tx (tokens_per_rung = actual YES balances, preUsdc read
// before buy 1, max_cost 4,050,000). The in-buy-tx ticket append failed
// (tx too large 1303 > 1232 bytes) — never attempted here.
import {
  ComputeBudgetProgram, Connection, PublicKey, SystemProgram,
  TransactionInstruction,
} from '@solana/web3.js';
import {
  TOKEN_PROGRAM_ID, createAssociatedTokenAccountIdempotentInstruction,
  getAssociatedTokenAddressSync,
} from '@solana/spl-token';
import FRIDAY_JSON from '../public/friday-ladder.json';
import {
  SWAP_FEE_BPS, decodeMarketAccount, estimateYesOutput, priceFromReserves,
} from './live';

export interface FridayRung {
  rung: number; roundId: number; offsetBps: number; strikeRaw: number;
  strikeUsd: number; market: string; auth: string; yes: string; no: string;
  /** The Round PDA this rung's strike and print live on, derived from roundId and the program
   *  id (roundPda below). Recorded in the config so a reader that cannot carry web3.js, such as
   *  the landing's plain script, can still read the round accounts. */
  round: string;
}
export interface FridayLadder {
  ladderId: number; endTs: number; baseSolRaw: number; baseSolUsd: number;
  basePub: number; expo: number; ladderPda: string; programId: string;
  pmAmm: string; usdcMint: string; dao: string; rungs: FridayRung[];
  plannedUsd: number; buyRawPerRung: number; maxCostRaw: number;
}
export const FRIDAY = FRIDAY_JSON as unknown as FridayLadder;

// The end time, formatted once from the ladder config instead of typed into each page. A date
// typed into a page is right until the ladder rolls, and this ladder is weekly: every label
// below used to say "Fri 11 Dec" or "2026-12-11" as a literal.
const END = new Date(FRIDAY.endTs * 1000);
const WEEKDAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August',
  'September', 'October', 'November', 'December'];
const pad = (n: number) => String(n).padStart(2, '0');
export const endLabel = `${WEEKDAY[END.getUTCDay()]} ${END.getUTCDate()} ${MONTH[END.getUTCMonth()]}`;
export const endClock = `${pad(END.getUTCHours())}:${pad(END.getUTCMinutes())} UTC`;
export const endDateLabel = `${END.getUTCDate()} ${MONTH_LONG[END.getUTCMonth()]} ${END.getUTCFullYear()}`;

export const PROGRAM_ID = new PublicKey(FRIDAY.programId);
export const PMAMM = new PublicKey(FRIDAY.pmAmm);
export const USDC_MINT = new PublicKey(FRIDAY.usdcMint);
export const DAO = new PublicKey(FRIDAY.dao);
export const LADDER_PDA = new PublicKey(FRIDAY.ladderPda);

/** 1 mUSDC in per rung; $4.00 ticket. The proven r6 amount (buyerA). */
export const BUY_RAW_PER_RUNG = FRIDAY.buyRawPerRung;
/** On-chain max_cost slippage guard for the ticket (r6: 4,050,000). */
export const MAX_COST_RAW = FRIDAY.maxCostRaw;
/** What the ticket records as its planned spend: the four $1.00 rungs, 4,000,000 raw.
 *  It used to carry 100,000,000, which was the demo wallet's whole mUSDC budget and not
 *  the ticket's, so every ticket on chain read "planned 100 mUSDC" for a $4 purchase. */
export const PLANNED_RAW = 4_000_000;
/** Compute budget per tx (r6 used 1,400,000; consumed ~1,046,252). */
export const CU_BUY = 1_400_000;
export const CU_PREP = 400_000;
export const CU_TICKET = 300_000;
/** Slippage guard on each swap: 95% of the quoted YES (r6). */
export const MIN_OUT_BPS = 9500;
/** The buy needs 4 mUSDC and enough SOL for the rent and the fees it actually pays. */
export const NEED_USDC_RAW = 4_000_000;
/**
 * SOL a wallet must hold before the first prompt. The setup step creates nine token
 * accounts for a wallet that has none (its own mUSDC account, four YES and four NO), at
 * 2,039,280 lamports of rent each: 18,353,520. A full purchase then measures 0.000993 SOL
 * of fees across its eight transactions. That is 19,346,520, so the guard is 20,000,000
 * (0.02 SOL), the same amount the demo drip pays a visitor. It was 0.005 SOL, which passed
 * a wallet that could not pay the rent and died on the first prompt.
 */
export const NEED_SOL_LAMPORTS = 20_000_000;

const RPC_PUBLIC = typeof window !== 'undefined' ? `${window.location.origin}/api/rpc` : 'https://api.devnet.solana.com';
const enc = new TextEncoder();

/** u64 little-endian, no Buffer (browser-safe). */
export function u64le(n: number | bigint): Uint8Array {
  const b = new Uint8Array(8);
  new DataView(b.buffer).setBigUint64(0, BigInt(n), true);
  return b;
}
function concat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((a, p) => a + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

export const ladderPda = (id: number): PublicKey =>
  PublicKey.findProgramAddressSync([enc.encode('ladder'), u64le(id)], PROGRAM_ID)[0];
export const roundPda = (id: number): PublicKey =>
  PublicKey.findProgramAddressSync([enc.encode('round'), u64le(id)], PROGRAM_ID)[0];
export const authPda = (id: number): PublicKey =>
  PublicKey.findProgramAddressSync([enc.encode('auth'), u64le(id)], PROGRAM_ID)[0];
export const ticketPda = (owner: PublicKey, ladderId: number, ticketId: number): PublicKey =>
  PublicKey.findProgramAddressSync(
    [enc.encode('ticket'), owner.toBuffer(), u64le(ladderId), u64le(ticketId)], PROGRAM_ID,
  )[0];

/**
 * Instruction data without the Node Buffer global: the browser has none, and a
 * polyfill is one more thing to keep alive. Uint8Array is what web3.js encodes
 * anyway; this cast only satisfies its v1 Buffer type.
 */
const ixData = (bytes: Uint8Array): TransactionInstruction['data'] =>
  bytes as unknown as TransactionInstruction['data'];

export const ata = (mint: PublicKey, owner: PublicKey, offCurve = false): PublicKey =>
  getAssociatedTokenAddressSync(mint, owner, offCurve);

/* ------------------------------------------------------------------ */
/* Quote — live pm-AMM reads, same math as api/src/quote.js.           */
/* ------------------------------------------------------------------ */
export interface FridayRungQuote {
  rung: number; offsetBps: number; strikeUsd: number; market: string;
  priceYes: number; yesOutRaw: number; yesOut: number; costGrossUsd: number;
  feeUsd: number; priceAfter: number; priceImpact: number;
}
export interface FridayQuote {
  tag: 'LIVE'; fetchedAt: string; slot: number;
  rungs: FridayRungQuote[];
  totalGrossUsd: number; totalFeeUsd: number;
  /** On-chain max_cost guard for the ticket ($4.05). */
  maxPayUsd: number;
  /** Worst case = the ticket price ($4.00). */
  worstCaseUsd: number;
  /** Max payout if all four rungs land: total YES × $1. */
  maxPayoutUsd: number;
  /** Payout if exactly one rung lands (its YES balance). */
  payoutPerRungUsd: number[];
}
export type FridayQuoteResult =
  | { tag: 'LIVE'; quote: FridayQuote; fetchedAt: string; slot: number }
  | { tag: 'UNAVAILABLE'; reasons: string[]; fetchedAt: string; slot: number };

async function postRpc<T>(body: unknown, signal: AbortSignal): Promise<T> {
  // RPC_PUBLIC is same-origin /api/rpc in a browser and the public devnet
  // endpoint elsewhere. No "/rpc" first attempt: on Vercel that path is
  // rewritten to the SPA, so it answered with HTML and threw every time.
  const ctrl = new AbortController();
  const t = window.setTimeout(() => ctrl.abort(), 8000);
  const onAbort = () => ctrl.abort();
  if (signal.aborted) ctrl.abort();
  else signal.addEventListener('abort', onAbort, { once: true });
  try {
    const r = await fetch(RPC_PUBLIC, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body), signal: ctrl.signal,
    });
    const j = await r.json();
    if (j.error || !j.result) throw new Error('RPC read failed');
    return j.result as T;
  } finally {
    window.clearTimeout(t);
    signal.removeEventListener('abort', onAbort);
  }
}

/**
 * Live quote for the Friday ladder: 1 mUSDC in per rung.
 * Returns UNAVAILABLE with a reason per unquotable rung — never a price
 * for a resolved/ended market (reserves are zeroed on resolve).
 */
export async function fetchFridayQuote(signal: AbortSignal): Promise<FridayQuoteResult> {
  const addresses = FRIDAY.rungs.map((r) => r.market);
  const res = await postRpc<{ context: { slot: number }; value: { data?: [string, string] }[] }>(
    { jsonrpc: '2.0', id: 1, method: 'getMultipleAccounts', params: [addresses, { encoding: 'base64' }] },
    signal,
  );
  const fetchedAt = new Date().toISOString();
  const slot = res.context.slot;
  const now = Math.floor(Date.now() / 1000);
  const rungs: FridayRungQuote[] = [];
  const reasons: string[] = [];
  for (let i = 0; i < FRIDAY.rungs.length; i++) {
    const rung = FRIDAY.rungs[i];
    const v = res.value[i];
    if (!v || !v.data?.[0]) { reasons.push(`Rung ${rung.rung} market not found on devnet RPC.`); continue; }
    const m = decodeMarketAccount(v.data[0], rung.market);
    if (!m) { reasons.push(`Rung ${rung.rung} market account is too short to decode.`); continue; }
    if (m.resolved) {
      const side = m.winningSide === 1 ? 'YES' : m.winningSide === 2 ? 'NO' : `${m.winningSide}`;
      reasons.push(`Rung ${rung.rung} market is resolved (${side} won) — trading is closed and the pm-AMM reserves are zeroed on resolve, so there is no live price to quote.`);
      continue;
    }
    const remaining = m.endTs - now;
    if (remaining <= 0) { reasons.push(`Rung ${rung.rung} market end_ts ${m.endTs} has passed (now ${now}) — trading is closed.`); continue; }
    if (!(m.lZero > 0) || !Number.isFinite(m.lZero)) { reasons.push(`Rung ${rung.rung} market lZero is not positive — cannot compute L_eff.`); continue; }
    const lEffNow = m.lZero * Math.sqrt(remaining);
    const accrualRemaining = Math.max(m.endTs - m.lastAccrualTs, 0);
    const lEffAccrual = m.lZero * Math.sqrt(accrualRemaining);
    let scale = 1;
    if (lEffAccrual > 0 && lEffNow <= lEffAccrual) scale = lEffNow / lEffAccrual;
    const x = m.reserveYes * scale;
    const y = m.reserveNo * scale;
    if (!(x >= 0) || !(y >= 0) || !(lEffNow > 0)) { reasons.push(`Rung ${rung.rung} market reserves / L_eff are not usable for a quote.`); continue; }
    const priceYes = priceFromReserves(x, y, lEffNow);
    if (!Number.isFinite(priceYes) || priceYes <= 0 || priceYes >= 1) {
      reasons.push(`Rung ${rung.rung} implied YES price ${priceYes} is outside (0, 1) — reserves are not quotable.`);
      continue;
    }
    const netRaw = Math.floor(BUY_RAW_PER_RUNG * (1 - SWAP_FEE_BPS / 10000));
    const out = estimateYesOutput(x, y, lEffNow, netRaw);
    rungs.push({
      rung: rung.rung, offsetBps: rung.offsetBps, strikeUsd: rung.strikeUsd,
      market: rung.market, priceYes, yesOutRaw: Math.floor(out.output),
      yesOut: Math.floor(out.output) / 1e6, costGrossUsd: BUY_RAW_PER_RUNG / 1e6,
      feeUsd: (BUY_RAW_PER_RUNG - netRaw) / 1e6,
      priceAfter: out.priceAfter, priceImpact: out.priceImpact,
    });
  }
  if (reasons.length > 0 || rungs.length !== FRIDAY.rungs.length) {
    return { tag: 'UNAVAILABLE', reasons, fetchedAt, slot };
  }
  const totalGrossUsd = rungs.reduce((a, r) => a + r.costGrossUsd, 0);
  const totalFeeUsd = rungs.reduce((a, r) => a + r.feeUsd, 0);
  // One payout number, computed one way: each rung pays its YES count at $1.00
  // each, rounded to cents once, and the ticket total is the sum of those cents.
  // Every surface reads these two values, so a reader can multiply a row out by
  // hand and reach the same number the receipt prints.
  // The per-rung values stay exact and the total is rounded once, from the exact
  // sum, so the total can never be the sum of four rounded cells.
  const payoutPerRung = rungs.map((r) => r.yesOut);
  const maxPayoutUsd = Math.round(payoutPerRung.reduce((a, v) => a + v, 0) * 100) / 100;
  return {
    tag: 'LIVE',
    quote: {
      tag: 'LIVE', fetchedAt, slot, rungs, totalGrossUsd, totalFeeUsd,
      maxPayUsd: MAX_COST_RAW / 1e6, worstCaseUsd: totalGrossUsd,
      maxPayoutUsd, payoutPerRungUsd: payoutPerRung,
    },
    fetchedAt, slot,
  };
}

/* ------------------------------------------------------------------ */
/* Holdings + ticket slot (reads via the wallet connection).           */
/* ------------------------------------------------------------------ */
export interface FridayHoldings {
  usdcRaw: number; solLamports: number; yesRaw: number[];
}
export async function getFridayHoldings(connection: Connection, owner: PublicKey): Promise<FridayHoldings> {
  const usdcAta = ata(USDC_MINT, owner);
  let usdcRaw = 0;
  try { usdcRaw = Number((await connection.getTokenAccountBalance(usdcAta)).value.amount); } catch { /* no ATA yet */ }
  const solLamports = await connection.getBalance(owner);
  const yesRaw: number[] = [];
  for (const r of FRIDAY.rungs) {
    try {
      yesRaw.push(Number((await connection.getTokenAccountBalance(ata(new PublicKey(r.yes), owner))).value.amount));
    } catch { yesRaw.push(0); }
  }
  return { usdcRaw, solLamports, yesRaw };
}

/** First free ticket id for this owner on this ladder (1, 2, then 3). */
export async function findFreeTicketId(connection: Connection, owner: PublicKey): Promise<number | null> {
  for (const id of [1, 2, 3]) {
    const info = await connection.getAccountInfo(ticketPda(owner, FRIDAY.ladderId, id));
    if (!info) return id;
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* Instruction builders — the buy path.                                */
/* ------------------------------------------------------------------ */

/**
 * pm-AMM `swap` ix, hand-ported from the @pm-amm/sdk 0.2.0 IDL.
 * Direction UsdcToYes = variant 0. Accounts in IDL order; the creator fee
 * share goes to the round authority's USDC ATA (off-curve owner).
 * Proven by src/friday.test.ts against the SDK's own builder.
 */
export function buildSwapIx(owner: PublicKey, rung: number, amountInRaw: number, minOutputRaw: number): TransactionInstruction {
  const r = FRIDAY.rungs[rung - 1];
  const market = new PublicKey(r.market);
  const auth = new PublicKey(r.auth);
  const yesMint = PublicKey.findProgramAddressSync([enc.encode('yes_mint'), market.toBuffer()], PMAMM)[0];
  const noMint = PublicKey.findProgramAddressSync([enc.encode('no_mint'), market.toBuffer()], PMAMM)[0];
  const vault = PublicKey.findProgramAddressSync([enc.encode('vault'), market.toBuffer()], PMAMM)[0];
  const data = concat(
    new Uint8Array([248, 198, 158, 145, 225, 117, 135, 200]),
    new Uint8Array([0]), // UsdcToYes
    u64le(amountInRaw),
    u64le(minOutputRaw),
  );
  return new TransactionInstruction({
    programId: PMAMM,
    keys: [
      { pubkey: owner, isSigner: true, isWritable: true },
      { pubkey: market, isSigner: false, isWritable: true },
      { pubkey: USDC_MINT, isSigner: false, isWritable: false },
      { pubkey: yesMint, isSigner: false, isWritable: true },
      { pubkey: noMint, isSigner: false, isWritable: true },
      { pubkey: vault, isSigner: false, isWritable: true },
      { pubkey: ata(USDC_MINT, owner), isSigner: false, isWritable: true },
      { pubkey: ata(yesMint, owner), isSigner: false, isWritable: true },
      { pubkey: ata(noMint, owner), isSigner: false, isWritable: true },
      { pubkey: ata(USDC_MINT, DAO, true), isSigner: false, isWritable: true },
      { pubkey: ata(USDC_MINT, auth, true), isSigner: false, isWritable: true },
      { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
    ],
    // web3.js v1 types the ix data as Buffer; concat() yields Uint8Array.
    data: ixData(data),
  });
}

/**
 * ATA prep, one tx (r6 did one prep tx per rung; the 13 creates fit one
 * tx at ~400k CU). Idempotent: existing accounts are a no-op success.
 * Order mirrors r6: per rung YES, NO, auth USDC ATA; DAO USDC ATA once.
 */
export function buildPrepIx(owner: PublicKey): TransactionInstruction[] {
  const ixs: TransactionInstruction[] = [];
  // The buyer's own mUSDC account first. It used to be left out on the assumption that the
  // drip could create it, but a token transfer cannot land in an account that does not exist:
  // the mUSDC half was refused and the first swap died on a missing account.
  ixs.push(createAssociatedTokenAccountIdempotentInstruction(owner, ata(USDC_MINT, owner), owner, USDC_MINT));
  FRIDAY.rungs.forEach((r, k) => {
    const yesMint = new PublicKey(r.yes);
    const noMint = new PublicKey(r.no);
    const auth = new PublicKey(r.auth);
    ixs.push(createAssociatedTokenAccountIdempotentInstruction(owner, ata(yesMint, owner), owner, yesMint));
    ixs.push(createAssociatedTokenAccountIdempotentInstruction(owner, ata(noMint, owner), owner, noMint));
    ixs.push(createAssociatedTokenAccountIdempotentInstruction(owner, ata(USDC_MINT, auth, true), auth, USDC_MINT));
    if (k === 0) {
      ixs.push(createAssociatedTokenAccountIdempotentInstruction(owner, ata(USDC_MINT, DAO, true), DAO, USDC_MINT));
    }
  });
  return ixs;
}

export const cuIx = (units: number): TransactionInstruction =>
  ComputeBudgetProgram.setComputeUnitLimit({ units });

/**
 * Resolver `create_ticket` ix (discriminator [4]) — port of
 * common-friday.cjs ixCreateTicket. tokensPerRung must be the ACTUAL YES
 * balances read after the buys (r6 standalone fallback); preUsdc is the
 * buyer's USDC balance before buy 1; maxCost is the on-chain guard.
 */
export function buildTicketIx(
  owner: PublicKey, ticketId: number, tokensPerRungRaw: number[], preUsdcRaw: number,
): TransactionInstruction {
  const roundIds = FRIDAY.rungs.map((r) => r.roundId);
  const keys: { pubkey: PublicKey; isSigner: boolean; isWritable: boolean }[] = [
    { pubkey: owner, isSigner: true, isWritable: true },
    { pubkey: ticketPda(owner, FRIDAY.ladderId, ticketId), isSigner: false, isWritable: true },
    { pubkey: LADDER_PDA, isSigner: false, isWritable: false },
  ];
  for (const r of FRIDAY.rungs) keys.push({ pubkey: roundPda(r.roundId), isSigner: false, isWritable: false });
  for (const r of FRIDAY.rungs) keys.push({ pubkey: ata(new PublicKey(r.yes), owner), isSigner: false, isWritable: false });
  keys.push({ pubkey: ata(USDC_MINT, owner), isSigner: false, isWritable: false });
  keys.push({ pubkey: SystemProgram.programId, isSigner: false, isWritable: false });
  const parts: Uint8Array[] = [
    new Uint8Array([4]), u64le(ticketId), u64le(FRIDAY.ladderId),
  ];
  for (const id of roundIds) parts.push(u64le(id));
  parts.push(u64le(PLANNED_RAW));
  for (const t of tokensPerRungRaw) parts.push(u64le(t));
  parts.push(u64le(preUsdcRaw), u64le(MAX_COST_RAW));
  // web3.js v1 types the ix data as Buffer; concat() yields Uint8Array.
  return new TransactionInstruction({ programId: PROGRAM_ID, keys, data: ixData(concat(...parts)) });
}
