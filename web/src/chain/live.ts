// Live data: recorded snapshot first, upgraded in place to LIVE on RPC success.
// Devnet only. Read-only getAccountInfo. No keys, no signing.
import snapshot from '../public/snapshot.json';
import tractionRaw from '../public/pmamm-traction.json';

export type Snap = typeof snapshot;
export const SNAP: Snap = snapshot;

export interface LivePrice {
  priceUsd: number;
  priceRaw: string;
  confRaw: string;
  expo: number;
  publishTime: number;
  prevPublishTime: number;
  tag: 'LIVE' | 'RECORDED';
  fetchedAt: string;
}

const RPC = 'https://api.devnet.solana.com';
const PYTH = '7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE';

function b64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
function i64LE(b: Uint8Array, off: number): bigint {
  let v = 0n;
  for (let i = 7; i >= 0; i--) v = (v << 8n) | BigInt(b[off + i]);
  return v >= 1n << 63n ? v - (1n << 64n) : v;
}
function u64LE(b: Uint8Array, off: number): bigint {
  let v = 0n;
  for (let i = 7; i >= 0; i--) v = (v << 8n) | BigInt(b[off + i]);
  return v;
}
function i32LE(b: Uint8Array, off: number): number {
  const v = b[off] | (b[off + 1] << 8) | (b[off + 2] << 16) | (b[off + 3] << 24);
  return v;
}

/** Parse a Pyth PriceUpdateV2 account (offsets verified live 2026-12-07). */
export function parsePythPriceUpdate(dataB64: string): Omit<LivePrice, 'tag' | 'fetchedAt'> {
  const b = b64ToBytes(dataB64);
  const priceRaw = i64LE(b, 73);
  const expo = i32LE(b, 89);
  return {
    priceUsd: Number(priceRaw) / 10 ** -expo,
    priceRaw: priceRaw.toString(),
    confRaw: u64LE(b, 81).toString(),
    expo,
    publishTime: Number(i64LE(b, 93)),
    prevPublishTime: Number(i64LE(b, 101)),
  };
}

export async function fetchLivePrice(signal: AbortSignal): Promise<LivePrice> {
  // Primary: a same-origin /rpc proxy. The dev server (vite.config.ts) and the
  // capture server (scripts/serve-capture.mjs) forward it to Helius devnet
  // with the key SERVER-SIDE ONLY (scripts/helius-key.mjs — the key never
  // appears in the bundle, the repo, or a log). The sandbox capture browser
  // cannot reach the public RPC directly (tunnel/proxy block), so captures run
  // through this path; a real browser falls back to the public RPC below.
  const ctrl = new AbortController();
  const t = window.setTimeout(() => ctrl.abort(), 8000);
  try {
    return await fetchFrom('/rpc', ctrl.signal);
  } catch (e) {
    if (signal.aborted) throw e;
    // Fallback: the public devnet RPC, keyless — works in any real browser.
    return await fetchFrom(RPC, signal);
  } finally {
    window.clearTimeout(t);
  }
}

async function fetchFrom(url: string, signal: AbortSignal): Promise<LivePrice> {
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getAccountInfo', params: [PYTH, { encoding: 'base64' }] }),
    signal,
  });
  const j = await r.json();
  if (j.error || !j.result?.value?.data?.[0]) throw new Error('RPC read failed');
  return { ...parsePythPriceUpdate(j.result.value.data[0]), tag: 'LIVE', fetchedAt: new Date().toISOString() };
}

export function recordedPrice(): LivePrice {
  const p = SNAP.pythLive;
  return {
    priceUsd: p.priceUsd, priceRaw: p.priceRaw, confRaw: p.confRaw, expo: p.expo,
    publishTime: p.publishTime, prevPublishTime: p.prevPublishTime,
    tag: 'RECORDED', fetchedAt: SNAP.capturedAt,
  };
}

export const DEMO_OFFSETS = ['−0.2%', '−0.1%', '+0.1%', '+3.0%'] as const;

// Client-side route navigation (history API): same-document, instant,
// no loading state — the user standing UX rule. Used by every in-app link.
export function go(path: string) {
  if (window.location.pathname === path) return;
  window.history.pushState(null, '', path);
  window.dispatchEvent(new PopStateEvent('popstate'));
  window.scrollTo(0, 0);
}

export const shortHash = (h: string) => h.slice(0, 10) + '…' + h.slice(-4);
export const txUrl = (sig: string) => `${SNAP.explorerTx}${sig}?cluster=devnet`;
export const fmtUsd = (n: number, d = 2) =>
  // Never let a locale-dependent call throw: a currency format that fails is a
  // blank panel, and a blank panel reads as a broken product.
  (() => { try { return n.toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: d, maximumFractionDigits: d }); } catch { return `$${n.toFixed(d)}`; } })();
export const fmtTime = (unix: number) =>
  new Date(unix * 1000).toISOString().replace('T', ' ').slice(0, 19) + ' UTC';

// ------------------------------------------------------- pm-AMM live quoter
// F-04 — the live quote for a planned buy, read from the pm-AMM pools.
// BUILD-PLAN §5/§8: a ticket for a $100 planned buy holds 3 YES per rung
// (each landed rung pays $3); the quote is the sum of the pm-AMM's quoted
// cost for those tokens on each rung, read live from pool state just before
// signing; "max you pay" is the slippage-guard number; worst case is the
// ticket price. No key, no signing, devnet only — one read-only
// getMultipleAccounts call, /rpc proxy first (key server-side only, same as
// fetchLivePrice), public devnet RPC as fallback.
//
// CORRECTION to the brief: the 4 rung market ADDRESSES are not in
// public/snapshot.json (it carries no market addresses) — they are in
// public/pmamm-traction.json `ticketMarkets` (parsed from the create_round
// txs). Addresses are read from that file, never hard-coded; no PRICE is
// ever hard-coded. Verified live 2026-12-07 ~12:00 EET from the public
// devnet RPC (keyless): all 4 markets exist, 443 bytes, owner = the pm-AMM
// program, endTs 1796614815, resolved = 1, winning sides 1/1/2/2 — so the
// recorded ladder has NO live quote (reserves zeroed on resolve, trading
// closed, same as api/src/quote.js). The quoter therefore reports
// NO_LIVE_MARKET for these markets and shows the recorded quote labelled
// RECORDED — never a live-looking price. The live path below is real and
// validated (see the math note) for any OPEN ladder.
//
// MATH — faithful port of the YES branch of @pm-amm/sdk@0.2.0 math
// (estimateSwapOutput / priceFromReserves / capitalPhi / phi, Apache-style
// SDK math; same formulas as api/src/quote.js). One fix against quote.js:
// reserves and lZero are i80f48 fixed-point (u128 ÷ 2^48) on chain — they
// MUST be unscaled to raw µUSDC before the math, or the price saturates.
// Proof on the composer market (unresolved, live read): reserveYes u128
// 4,899,011,580,618,845,033 ÷ 2^48 = 17,404.79 raw ($0.0174 — matches its
// $0.0347 vault); lastAccrualTs @240 = 1796611260, a real timestamp.
// VALIDATION of this port (python replay before writing): rung 1, L0 =
// 248,193.2 read live from market bytes, 50/50 reserves x = y = L_eff ×
// phi(0), 980,000 net in (2% fee on 1,000,000) at 250 s remaining → output
// 1,678,030 YES vs the real buy's 1,673,695 (+0.26% — exactly the
// api/src/quote.js validation figure). This is a float64 display estimate,
// not a simulated transaction and not the program's fixed-point math.
//
// MARKET ACCOUNT LAYOUT — pm-AMM Market, @pm-amm/sdk@0.2.0 IDL
// (src/idl/pm_amm.json), offsets verified live against the rung + composer
// markets: vault pubkey @144, end_ts i64 @184, l_zero u128 (i80f48) @192,
// reserve_yes u128 (i80f48) @208, reserve_no u128 (i80f48) @224,
// last_accrual_ts i64 @240, resolved bool @312, winning_side u8 @313.
// (The IDL accounts for 429 bytes; deployed accounts are 443 — 14 trailing
// bytes are unread and unused by the quote.)

export const PLANNED_USD_DEFAULT = 100;
/** YES tokens per rung per $100 planned (BUILD-PLAN §5: each landed rung pays $3). */
export const TOKENS_PER_RUNG_PER_100 = 3;
/** 2% on the USDC leg (pm-AMM program constant SWAP_FEE_BPS = 200). */
export const SWAP_FEE_BPS = 200;

const TRACTION = tractionRaw as unknown as { ticketMarkets: { rung: number; address: string }[] };

/** The 4 rung market addresses, rung order, from the traction file. */
export function marketAddresses(): string[] {
  return [...TRACTION.ticketMarkets].sort((a, b) => a.rung - b.rung).map((m) => m.address);
}

function u128LE(b: Uint8Array, off: number): bigint {
  let v = 0n;
  for (let i = 15; i >= 0; i--) v = (v << 8n) | BigInt(b[off + i]);
  return v;
}

/** i80f48 (Q64.64) fixed-point → plain number (SDK math.i80f48ToNumber). */
function i80f48ToNumber(raw: bigint): number {
  const SCALE = 1n << 48n;
  const intPart = raw / SCALE;
  const fracPart = raw % SCALE;
  return Number(intPart) + Number(fracPart) / 2 ** 48;
}

function phi(z: number): number {
  return Math.exp(-z * z / 2) / Math.sqrt(2 * Math.PI);
}

function capitalPhi(z: number): number {
  if (z < -8) return 0;
  if (z > 8) return 1;
  const a1 = 0.254829592, a2 = -0.284496736, a3 = 1.421413741;
  const a4 = -1.453152027, a5 = 1.061405429, p = 0.3275911;
  const sign = z < 0 ? -1 : 1;
  const x = Math.abs(z) / Math.SQRT2;
  const t = 1 / (1 + p * x);
  const erf = 1 - ((((a5 * t + a4) * t + a3) * t + a2) * t + a1) * t * Math.exp(-x * x);
  return 0.5 * (1 + sign * erf);
}

/** Marginal YES price from reserves: P = Phi((y − x) / L_eff). Exported for the Friday quoter (src/friday.ts) — same math, different markets. */
export function priceFromReserves(x: number, y: number, lEff: number): number {
  return capitalPhi((y - x) / lEff);
}

function findXFromY(yTarget: number, lEff: number): number {
  let lo = -6, hi = 6;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    const yMid = lEff * (mid * capitalPhi(mid) + phi(mid));
    if (yMid < yTarget) lo = mid;
    else hi = mid;
  }
  const u = (lo + hi) / 2;
  return lEff * (u * capitalPhi(u) + phi(u) - u);
}

/** YES branch of SDK estimateSwapOutput: net µUSDC in → YES out (raw units). Exported for the Friday quoter (src/friday.ts). */
export function estimateYesOutput(reserveYes: number, reserveNo: number, lEff: number, amountInNet: number): {
  output: number; priceAfter: number; priceImpact: number;
} {
  if (lEff <= 0 || amountInNet <= 0) return { output: 0, priceAfter: 0.5, priceImpact: 0 };
  const priceBefore = priceFromReserves(reserveYes, reserveNo, lEff);
  const yNew = reserveNo + amountInNet;
  const xNew = findXFromY(yNew, lEff);
  const output = Math.max(0, amountInNet + (reserveYes - xNew));
  const priceAfter = priceFromReserves(xNew, yNew, lEff);
  return { output, priceAfter, priceImpact: priceBefore > 0 ? Math.abs(priceAfter - priceBefore) / priceBefore : 0 };
}

export interface MarketState {
  address: string;
  endTs: number;
  lZero: number;
  reserveYes: number;
  reserveNo: number;
  lastAccrualTs: number;
  resolved: boolean;
  winningSide: number;
}

/** Decode one pm-AMM Market account (base64). Null when too short to read. */
export function decodeMarketAccount(dataB64: string, address: string): MarketState | null {
  const b = b64ToBytes(dataB64);
  if (b.length < 315) return null;
  return {
    address,
    endTs: Number(i64LE(b, 184)),
    lZero: i80f48ToNumber(u128LE(b, 192)),
    reserveYes: i80f48ToNumber(u128LE(b, 208)),
    reserveNo: i80f48ToNumber(u128LE(b, 224)),
    lastAccrualTs: Number(i64LE(b, 240)),
    resolved: b[312] !== 0,
    winningSide: b[313],
  };
}

export interface RungQuote {
  rung: number;
  address: string;
  offsetBps: number;
  strikeUsd: number;
  /** Marginal YES price (live) or average $/YES actually paid (recorded). */
  priceYes: number;
  /** YES tokens bought on this rung (human units). */
  yesOut: number;
  costNetUsd: number;
  feeUsd: number;
  costGrossUsd: number;
  /** Live only: YES price after this buy; 0 impact on the recorded quote. */
  priceAfter: number;
  priceImpact: number;
}

export interface TicketQuote {
  tag: 'LIVE' | 'RECORDED';
  plannedUsd: number;
  tokensPerRung: number;
  /** ISO timestamp — live read time, or the snapshot capture time when RECORDED. */
  fetchedAt: string;
  slot: number | null;
  rungs: RungQuote[];
  totalNetUsd: number;
  totalFeeUsd: number;
  totalGrossUsd: number;
  /** Max you pay = total gross (the slippage-guard number). */
  maxPayUsd: number;
  /** Worst case = the ticket price (lose the whole ticket, nothing more). */
  worstCaseUsd: number;
  /** Max payout = tokensPerRung × 4 rungs × $1 per winning token. */
  maxPayoutUsd: number;
}

export type QuoteResult =
  | { tag: 'LIVE'; quote: TicketQuote; fetchedAt: string; slot: number }
  | { tag: 'NO_LIVE_MARKET'; quote: TicketQuote; fetchedAt: string; slot: number; reasons: string[] };

function finishQuote(tag: 'LIVE' | 'RECORDED', plannedUsd: number, tokensPerRung: number, fetchedAt: string, slot: number | null, rungs: RungQuote[]): TicketQuote {
  const totalNetUsd = rungs.reduce((a, r) => a + r.costNetUsd, 0);
  const totalFeeUsd = rungs.reduce((a, r) => a + r.feeUsd, 0);
  const totalGrossUsd = rungs.reduce((a, r) => a + r.costGrossUsd, 0);
  return {
    tag, plannedUsd, tokensPerRung, fetchedAt, slot, rungs,
    totalNetUsd, totalFeeUsd, totalGrossUsd,
    maxPayUsd: totalGrossUsd, worstCaseUsd: totalGrossUsd,
    maxPayoutUsd: tokensPerRung * 4,
  };
}

/**
 * The recorded quote for a planned buy, from the committed snapshot: each
 * rung's $0.98 net bought buyYesRaw YES, so the average $/YES is
 * 0.98 / (buyYesRaw / 1e6) and 3 YES cost 3× that. Gross = net / 0.98.
 * Every number traces to snapshot.json — nothing invented, nothing live.
 * H-28: buyYesRaw understates the YES actually received on-chain; the
 * recorded quote is labelled as computed from the recorded figure (the
 * verdict cards show the true per-YES prices from buyYesActualRaw).
 */
export function recordedQuote(plannedUsd = PLANNED_USD_DEFAULT): TicketQuote {
  const tokensPerRung = (TOKENS_PER_RUNG_PER_100 * plannedUsd) / 100;
  const addresses = marketAddresses();
  const feeFactor = 1 - SWAP_FEE_BPS / 10000;
  const rungs: RungQuote[] = SNAP.rungs.map((r) => {
    const buyYes = Number(r.buyYesRaw) / 1e6;
    const priceYes = buyYes > 0 ? 0.98 / buyYes : 0;
    const costNetUsd = tokensPerRung * priceYes;
    const costGrossUsd = costNetUsd / feeFactor;
    return {
      rung: r.rung, address: addresses[r.rung - 1] ?? '', offsetBps: r.offsetBps,
      strikeUsd: r.strikeUsd, priceYes, yesOut: tokensPerRung,
      costNetUsd, feeUsd: costGrossUsd - costNetUsd, costGrossUsd,
      priceAfter: priceYes, priceImpact: 0,
    };
  });
  return finishQuote('RECORDED', plannedUsd, tokensPerRung, SNAP.capturedAt, null, rungs);
}

/**
 * Gross µUSDC in (fee included) that buys targetYesRaw YES on an open
 * market — bisection on the gross input, fee applied before the AMM math.
 * Null when the pool cannot yield the target below a $1,000 gross cap
 * (too shallow for the size — refused before signing, nothing spent).
 */
function costForYesOutput(x: number, y: number, lEff: number, targetYesRaw: number): {
  grossRaw: number; netRaw: number; priceAfter: number; priceImpact: number;
} | null {
  const feeFactor = 1 - SWAP_FEE_BPS / 10000;
  const outAt = (grossRaw: number) =>
    estimateYesOutput(x, y, lEff, Math.floor(grossRaw * feeFactor)).output;
  let hi = Math.max(targetYesRaw * 2, 1);
  while (outAt(hi) < targetYesRaw) {
    if (hi >= 1_000_000_000) return null;
    hi *= 2;
  }
  let lo = 0;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (outAt(mid) < targetYesRaw) lo = mid;
    else hi = mid;
  }
  const grossRaw = Math.ceil((lo + hi) / 2);
  const netRaw = Math.floor(grossRaw * feeFactor);
  const { priceAfter, priceImpact } = estimateYesOutput(x, y, lEff, netRaw);
  return { grossRaw, netRaw, priceAfter, priceImpact };
}

type RungOutcome =
  | { ok: true; quote: RungQuote }
  | { ok: false; reason: string };

function quoteOpenMarket(m: MarketState, rung: number, offsetBps: number, strikeUsd: number, tokensPerRung: number, now: number): RungOutcome {
  if (m.resolved) {
    const side = m.winningSide === 1 ? 'YES' : m.winningSide === 2 ? 'NO' : `${m.winningSide}`;
    return { ok: false, reason: `Rung ${rung} market is resolved (${side} won) — trading is closed and the pm-AMM reserves are zeroed on resolve, so there is no live price to quote.` };
  }
  const remaining = m.endTs - now;
  if (remaining <= 0) return { ok: false, reason: `Rung ${rung} market end_ts ${m.endTs} has passed (now ${now}) — trading is closed.` };
  if (!(m.lZero > 0) || !Number.isFinite(m.lZero)) return { ok: false, reason: `Rung ${rung} market lZero is not positive — cannot compute L_eff.` };
  const lEffNow = m.lZero * Math.sqrt(remaining);
  const accrualRemaining = Math.max(m.endTs - m.lastAccrualTs, 0);
  const lEffAccrual = m.lZero * Math.sqrt(accrualRemaining);
  // Stored reserves are as of lastAccrualTs; rescale to now (the on-chain
  // accrue step). Never scale UP and never divide by 0 — same guard as
  // api/src/quote.js.
  let scale = 1;
  if (lEffAccrual > 0 && lEffNow <= lEffAccrual) scale = lEffNow / lEffAccrual;
  const x = m.reserveYes * scale;
  const y = m.reserveNo * scale;
  if (!(x >= 0) || !(y >= 0) || !(lEffNow > 0)) return { ok: false, reason: `Rung ${rung} market reserves / L_eff are not usable for a quote.` };
  const priceYes = priceFromReserves(x, y, lEffNow);
  if (!Number.isFinite(priceYes) || priceYes <= 0 || priceYes >= 1) {
    return { ok: false, reason: `Rung ${rung} implied YES price ${priceYes} is outside (0, 1) — reserves are not quotable.` };
  }
  const targetYesRaw = tokensPerRung * 1_000_000;
  const cost = costForYesOutput(x, y, lEffNow, targetYesRaw);
  if (!cost) return { ok: false, reason: `Rung ${rung} pool is too shallow for ${tokensPerRung} YES — the buy is refused before signing.` };
  return {
    ok: true,
    quote: {
      rung, address: m.address, offsetBps, strikeUsd, priceYes, yesOut: tokensPerRung,
      costNetUsd: cost.netRaw / 1e6, feeUsd: (cost.grossRaw - cost.netRaw) / 1e6,
      costGrossUsd: cost.grossRaw / 1e6, priceAfter: cost.priceAfter, priceImpact: cost.priceImpact,
    },
  };
}

/** Read the 4 rung markets live (one getMultipleAccounts call). Throws on RPC failure. */
async function fetchQuotesFrom(url: string, signal: AbortSignal, plannedUsd: number): Promise<QuoteResult> {
  const addresses = marketAddresses();
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getMultipleAccounts', params: [addresses, { encoding: 'base64' }] }),
    signal,
  });
  const j = await r.json();
  if (j.error || !Array.isArray(j.result?.value)) throw new Error('RPC read failed');
  const slot: number = typeof j.result?.context?.slot === 'number' ? j.result.context.slot : 0;
  const fetchedAt = new Date().toISOString();
  const now = Math.floor(Date.now() / 1000);
  const tokensPerRung = (TOKENS_PER_RUNG_PER_100 * plannedUsd) / 100;
  const rungs: RungQuote[] = [];
  const reasons: string[] = [];
  for (let i = 0; i < addresses.length; i++) {
    const v = j.result.value[i] as { owner?: string; data?: [string, string] } | null;
    const snap = SNAP.rungs[i];
    if (!v || !v.data?.[0]) { reasons.push(`Rung ${i + 1} market not found on devnet RPC.`); continue; }
    if (v.owner !== SNAP.pmAmm) { reasons.push(`Rung ${i + 1} market owner is not the pm-AMM program.`); continue; }
    const m = decodeMarketAccount(v.data[0], addresses[i]);
    if (!m) { reasons.push(`Rung ${i + 1} market account is too short to decode.`); continue; }
    const out = quoteOpenMarket(m, snap.rung, snap.offsetBps, snap.strikeUsd, tokensPerRung, now);
    if (out.ok) rungs.push(out.quote);
    else reasons.push(out.reason);
  }
  if (reasons.length === 0 && rungs.length === addresses.length) {
    return { tag: 'LIVE', quote: finishQuote('LIVE', plannedUsd, tokensPerRung, fetchedAt, slot, rungs), fetchedAt, slot };
  }
  // No live quote: show the recorded quote, labelled RECORDED, with the
  // live-read reasons attached — never a stale price dressed as live.
  return { tag: 'NO_LIVE_MARKET', quote: recordedQuote(plannedUsd), fetchedAt, slot, reasons };
}

/**
 * Live quote for a planned buy. /rpc proxy first (key server-side only),
 * public devnet RPC fallback — same pattern as fetchLivePrice. Throws when
 * both RPC paths fail; the caller then keeps the recorded quote.
 */
export async function fetchMarketQuotes(signal: AbortSignal, plannedUsd = PLANNED_USD_DEFAULT): Promise<QuoteResult> {
  const ctrl = new AbortController();
  const t = window.setTimeout(() => ctrl.abort(), 8000);
  try {
    return await fetchQuotesFrom('/rpc', ctrl.signal, plannedUsd);
  } catch (e) {
    if (signal.aborted) throw e;
    return await fetchQuotesFrom(RPC, signal, plannedUsd);
  } finally {
    window.clearTimeout(t);
  }
}
