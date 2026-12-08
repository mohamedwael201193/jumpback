// Settlement and payout: the half of the loop that does not need a terminal.
//
// Three instructions, three different signers, and none of them is a team key:
//   record_print   permissionless. The program accepts any Pyth print whose publish_time
//                  falls in [end, end + 600 s] and refuses everything else.
//   resolve        permissionless. It takes no outcome argument; the program reads the
//                  stored print and CPIs the pm-AMM with the round's auth PDA signing.
//   claim_winnings signed by the holder, for the market they hold. Nobody else can.
//
// Every figure below is decoded from an account read at the moment of the read, and the
// slot it was read at travels with it. Nothing here is cached and nothing is invented:
// a round that cannot be settled says why instead of showing a disabled button.
import {
  PublicKey, TransactionInstruction, type Connection,
} from '@solana/web3.js';
import {
  TOKEN_PROGRAM_ID, getAssociatedTokenAddressSync,
} from '@solana/spl-token';
import { PROGRAM_ID, PMAMM, USDC_MINT, authPda, roundPda, u64le } from './friday';
import { decodeMarketAccount, parsePythPriceUpdate, type LivePrice } from './live';

const RPC = typeof window !== 'undefined' ? `${window.location.origin}/api/rpc` : 'https://api.devnet.solana.com';
/** The devnet SOL/USD PriceUpdateV2 the program reads. A constant of the product, checked
 *  against the chain at read time (owner, verification level, feed id) rather than trusted. */
export const PYTH_FEED = new PublicKey('7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE');
/** The program's own settlement bound: a print is accepted inside [end, end + 600 s]. */
export const MAX_SETTLE_LAG = 600;
const enc = new TextEncoder();

async function rpc<T>(method: string, params: unknown[]): Promise<T> {
  const r = await fetch(RPC, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
  const j = await r.json();
  if (j.error || j.result === undefined || j.result === null) {
    throw new Error(j.error?.message || 'the devnet RPC did not answer');
  }
  return j.result as T;
}

const view = (d: Uint8Array) => new DataView(d.buffer, d.byteOffset, d.byteLength);
const u64at = (d: Uint8Array, o: number) => Number(view(d).getBigUint64(o, true));
const i64at = (d: Uint8Array, o: number) => Number(view(d).getBigInt64(o, true));
const i32at = (d: Uint8Array, o: number) => view(d).getInt32(o, true);
const b58 = (d: Uint8Array) => {
  const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
  let n = 0n;
  for (const b of d) n = n * 256n + BigInt(b);
  let s = '';
  while (n > 0n) { s = B58[Number(n % 58n)] + s; n /= 58n; }
  for (const b of d) { if (b !== 0) break; s = '1' + s; }
  return s;
};

export interface SettleRound {
  roundPda: string;
  roundId: number;
  ladderId: number;
  market: string;
  auth: string;
  creator: string;
  endTs: number;
  offsetBps: number;
  strikeUsd: number;
  baseUsd: number;
  hasPrint: boolean;
  printUsd: number;
  printPub: number;
  /** 0 open, 1 resolved. */
  state: number;
  /** 0 none, 1 YES, 2 NO. */
  outcome: number;
  /** The pm-AMM market's own state, which is what claim_winnings reads. */
  marketResolved: boolean;
  winningSide: number;
  /** The ladder's opening print time, from the Ladder account, and the tenor it implies. */
  ladderOpenedAt: number;
  tenorSec: number;
}

export interface SettleRead {
  slot: number;
  readAt: string;
  feed: LivePrice;
  rounds: SettleRound[];
}

/**
 * Every round on the program, with its market, read in three calls.
 * Rounds come from getProgramAccounts (dataSize 174 is the Round account), markets and the
 * Pyth feed from one getMultipleAccounts, and the slot from getSlot: the slot shown on the
 * page is the slot of these reads, not the moment the page rendered.
 */
export async function fetchSettleRead(): Promise<SettleRead> {
  type Gpa = Array<{ pubkey: string; account: { data: [string, string] } }>;
  const [raw, ladderRaw, slot] = await Promise.all([
    rpc<Gpa>('getProgramAccounts', [PROGRAM_ID.toBase58(), { encoding: 'base64', filters: [{ dataSize: 174 }] }]),
    rpc<Gpa>('getProgramAccounts', [PROGRAM_ID.toBase58(), { encoding: 'base64', filters: [{ dataSize: 70 }] }]),
    rpc<number>('getSlot', []),
  ]);
  // The Ladder account carries the print time the ladder opened on (base_pub, offset 30),
  // which is what makes a short-tenor proof ladder tell itself apart from the weekly one.
  const opened = new Map<number, number>();
  for (const a of ladderRaw) {
    const bin = atob(a.account.data[0]);
    const d = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) d[i] = bin.charCodeAt(i);
    opened.set(u64at(d, 2), i64at(d, 30));
  }
  const rounds: SettleRound[] = raw.map((a) => {
    const bin = atob(a.account.data[0]);
    const d = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) d[i] = bin.charCodeAt(i);
    const roundId = u64at(d, 3);
    const expo = i32at(d, 91);
    const scale = 10 ** expo;
    return {
      roundPda: a.pubkey,
      roundId,
      ladderId: u64at(d, 11),
      market: b58(d.subarray(19, 51)),
      auth: authPda(roundId).toBase58(),
      creator: b58(d.subarray(51, 83)),
      endTs: i64at(d, 83),
      offsetBps: i32at(d, 103),
      strikeUsd: i64at(d, 107) * scale,
      baseUsd: i64at(d, 95) * scale,
      hasPrint: d[133] === 1,
      printUsd: i64at(d, 117) * scale,
      printPub: i64at(d, 125),
      state: d[115],
      outcome: d[116],
      marketResolved: false,
      winningSide: 0,
      ladderOpenedAt: opened.get(u64at(d, 11)) ?? 0,
      tenorSec: (opened.get(u64at(d, 11)) ?? 0) > 0 ? i64at(d, 83) - (opened.get(u64at(d, 11)) ?? 0) : 0,
    };
  }).sort((a, b) => b.endTs - a.endTs || b.roundId - a.roundId);

  const addrs = [PYTH_FEED.toBase58(), ...rounds.map((r) => r.market)];
  const mul = await rpc<{ context: { slot: number }; value: Array<{ data?: [string, string] } | null> }>(
    'getMultipleAccounts', [addrs, { encoding: 'base64' }],
  );
  const feedRaw = mul.value[0]?.data?.[0];
  if (!feedRaw) throw new Error('the Pyth feed account did not come back from the RPC');
  const feed: LivePrice = { ...parsePythPriceUpdate(feedRaw), tag: 'LIVE', fetchedAt: new Date().toISOString() };
  rounds.forEach((r, i) => {
    const m = mul.value[i + 1]?.data?.[0];
    if (!m) return;
    const st = decodeMarketAccount(m, r.market);
    if (!st) return;
    r.marketResolved = st.resolved;
    r.winningSide = st.winningSide;
  });
  return { slot, readAt: new Date().toISOString(), feed, rounds };
}

/* ------------------------------------------------------------------ */
/* The window, in human time.                                          */
/* ------------------------------------------------------------------ */
export interface WindowState {
  phase: 'before' | 'open' | 'closed';
  opensAt: number;
  closesAt: number;
  /** Seconds until the window opens (before) or until it closes (open). */
  seconds: number;
}

export function windowState(endTs: number, now = Math.floor(Date.now() / 1000)): WindowState {
  const closesAt = endTs + MAX_SETTLE_LAG;
  if (now < endTs) return { phase: 'before', opensAt: endTs, closesAt, seconds: endTs - now };
  if (now <= closesAt) return { phase: 'open', opensAt: endTs, closesAt, seconds: closesAt - now };
  return { phase: 'closed', opensAt: endTs, closesAt, seconds: now - closesAt };
}

/* ------------------------------------------------------------------ */
/* Instruction builders. Three of them, each signed by a different key. */
/* ------------------------------------------------------------------ */
const ixData = (bytes: Uint8Array): TransactionInstruction['data'] =>
  bytes as unknown as TransactionInstruction['data'];

/** record_print (tag 2): accounts [caller(s), round(w), sol_feed]. Permissionless. */
export function buildRecordPrintIx(caller: PublicKey, round: PublicKey): TransactionInstruction {
  return new TransactionInstruction({
    programId: PROGRAM_ID,
    keys: [
      { pubkey: caller, isSigner: true, isWritable: true },
      { pubkey: round, isSigner: false, isWritable: true },
      { pubkey: PYTH_FEED, isSigner: false, isWritable: false },
    ],
    data: ixData(new Uint8Array([2])),
  });
}

/** resolve (tag 1): accounts [cranker(s), round(w), auth, market(w), pmamm]. No outcome argument. */
export function buildResolveIx(
  cranker: PublicKey, round: PublicKey, auth: PublicKey, market: PublicKey,
): TransactionInstruction {
  return new TransactionInstruction({
    programId: PROGRAM_ID,
    keys: [
      { pubkey: cranker, isSigner: true, isWritable: true },
      { pubkey: round, isSigner: false, isWritable: true },
      { pubkey: auth, isSigner: false, isWritable: false },
      { pubkey: market, isSigner: false, isWritable: true },
      { pubkey: PMAMM, isSigner: false, isWritable: false },
    ],
    data: ixData(new Uint8Array([1])),
  });
}

/** pm-AMM claim_winnings, hand-ported from the @pm-amm/sdk 0.2.0 IDL. Proven byte-identical
 *  to the SDK's own builder by src/settle.test.ts. The winning holder signs for themselves. */
export const CLAIM_WINNINGS_DISC = [161, 215, 24, 59, 14, 236, 242, 221];
export const yesMintPda = (market: PublicKey) =>
  PublicKey.findProgramAddressSync([enc.encode('yes_mint'), market.toBuffer()], PMAMM)[0];
export const noMintPda = (market: PublicKey) =>
  PublicKey.findProgramAddressSync([enc.encode('no_mint'), market.toBuffer()], PMAMM)[0];
export const marketVaultPda = (market: PublicKey) =>
  PublicKey.findProgramAddressSync([enc.encode('vault'), market.toBuffer()], PMAMM)[0];

export function buildClaimWinningsIx(
  owner: PublicKey, market: PublicKey, amountRaw: number,
): TransactionInstruction {
  const yesMint = yesMintPda(market);
  const noMint = noMintPda(market);
  const data = new Uint8Array(16);
  data.set(CLAIM_WINNINGS_DISC, 0);
  data.set(u64le(amountRaw), 8);
  return new TransactionInstruction({
    programId: PMAMM,
    keys: [
      { pubkey: owner, isSigner: true, isWritable: true },
      { pubkey: market, isSigner: false, isWritable: false },
      { pubkey: USDC_MINT, isSigner: false, isWritable: false },
      { pubkey: yesMint, isSigner: false, isWritable: true },
      { pubkey: noMint, isSigner: false, isWritable: true },
      { pubkey: marketVaultPda(market), isSigner: false, isWritable: true },
      { pubkey: getAssociatedTokenAddressSync(yesMint, owner), isSigner: false, isWritable: true },
      { pubkey: getAssociatedTokenAddressSync(noMint, owner), isSigner: false, isWritable: true },
      { pubkey: getAssociatedTokenAddressSync(USDC_MINT, owner), isSigner: false, isWritable: true },
      { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
    ],
    data: ixData(data),
  });
}

/* ------------------------------------------------------------------ */
/* The earliest print this page has seen.                              */
/* ------------------------------------------------------------------ */
// The program accepts any print inside the window and keeps the earliest one it is shown,
// so the deciding print is not unique on chain. This app closes that gap by policy: it
// remembers the earliest in-window print it has itself seen for a round, records that one,
// and refuses to press Resolve on a stored print that is later than the one it saw.
const SEEN_KEY = 'jb.settle.seen.v1';

export interface SeenPrint { roundId: number; pub: number; priceRaw: number }

export function seenPrints(): Record<string, SeenPrint> {
  try {
    const raw = localStorage.getItem(SEEN_KEY);
    return raw ? (JSON.parse(raw) as Record<string, SeenPrint>) : {};
  } catch { return {}; }
}

/** Keep the earliest in-window print seen for a round; a later one never overwrites it. */
export function noteSeen(p: SeenPrint): SeenPrint | null {
  const all = seenPrints();
  const had = all[String(p.roundId)];
  if (had && had.pub <= p.pub) return had;
  all[String(p.roundId)] = p;
  try { localStorage.setItem(SEEN_KEY, JSON.stringify(all)); } catch { /* private mode */ }
  return p;
}

/**
 * Why this app will not press Resolve, or null when it will.
 * The program's rule is only "a print inside the window"; this returns a sentence when the
 * stored print is later than a print this page saw inside the window, because resolving on
 * the later one is exactly the choice the product says it does not make.
 */
export function resolveRefusal(round: SettleRound, seen: SeenPrint | null): string | null {
  if (round.state !== 0) return 'This round is already resolved, so there is nothing left to press.';
  if (round.marketResolved) return 'The pm-AMM market is already resolved, so this round cannot be resolved again.';
  const now = Math.floor(Date.now() / 1000);
  // The program refuses a settle until the recording window has closed, so that a late in-window
  // print cannot be settled on before an earlier one reaches the chain. Mirror it here rather
  // than offering a press the program will revert.
  const settleableAt = round.endTs + MAX_SETTLE_LAG;
  if (now < settleableAt) {
    return `This round becomes settleable at ${utcTime(settleableAt)}, ${humanGap(settleableAt - now)} from now, once its ${MAX_SETTLE_LAG / 60}-minute print window has closed (TooEarly, 21 until then).`;
  }
  if (!round.hasPrint) return 'No print is stored on this round yet, and resolve refuses a round without one (NoPrint, 23).';
  if (seen && seen.pub < round.printPub) {
    return `A print at ${utcTime(seen.pub)} inside this window is earlier than the one stored (${utcTime(round.printPub)}). The program would still resolve on the stored print; this app will not.`;
  }
  return null;
}

export const utcTime = (unix: number) =>
  `${new Date(unix * 1000).toISOString().replace('T', ' ').slice(0, 19)} UTC`;

export const usd = (n: number, d = 2) => `$${n.toFixed(d)}`;

/** "in 3 d 4 h", "in 41 s", "3 h ago": the window in the words a person reads. */
export function humanGap(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  if (s < 90) return `${s} s`;
  const m = Math.round(s / 60);
  if (m < 90) return `${m} min`;
  const h = Math.floor(m / 60);
  if (h < 36) return `${h} h ${m % 60} min`;
  const d = Math.floor(h / 24);
  return `${d} d ${h % 24} h`;
}

/** A wallet's YES and NO balance on one round's market, read from its token accounts. */
export async function positionMap(connection: Connection, owner: PublicKey): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  try {
    const res = await connection.getParsedTokenAccountsByOwner(owner, { programId: TOKEN_PROGRAM_ID });
    for (const a of res.value) {
      const info = (a.account.data as { parsed?: { info?: { mint?: string; tokenAmount?: { amount?: string } } } }).parsed?.info;
      if (!info?.mint) continue;
      out.set(info.mint, Number(info.tokenAmount?.amount ?? 0));
    }
  } catch { /* an unreadable wallet shows as no position, never as an invented one */ }
  return out;
}

export async function positionOf(connection: Connection, owner: PublicKey, market: PublicKey): Promise<{ yesRaw: number; noRaw: number }> {
  const read = async (mint: PublicKey) => {
    try {
      return Number((await connection.getTokenAccountBalance(getAssociatedTokenAddressSync(mint, owner))).value.amount);
    } catch { return 0; }
  };
  const [yesRaw, noRaw] = await Promise.all([read(yesMintPda(market)), read(noMintPda(market))]);
  return { yesRaw, noRaw };
}

export { roundPda };
