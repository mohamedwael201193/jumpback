// Live data: recorded snapshot first, upgraded in place to LIVE on RPC success.
// Devnet only. Read-only getAccountInfo. No keys, no signing.
import snapshot from '../public/snapshot.json';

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

// Reads go through our own proxy; the public endpoint rate limits a page load.
const RPC = typeof window !== 'undefined' ? `${window.location.origin}/api/rpc` : 'https://api.devnet.solana.com';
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

// ------------------------------------------------- pm-AMM math, shared
// The pm-AMM curve, decoded once and shared. src/friday.ts is the only
// quoter: it spends a fixed $1.00 per rung and takes the YES the pool
// returns. The token-plan quoter that used to live here - fix a YES count,
// derive the cost - was the exact inverse of the chain and was deleted so
// nobody reuses it: nothing imported it, and a plausible-looking function
// with the wrong direction is a trap.
//
// What stays: decodeMarketAccount, priceFromReserves, estimateYesOutput and
// SWAP_FEE_BPS, used by src/friday.ts and by the Pyth print above.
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

/** 2% on the USDC leg (pm-AMM program constant SWAP_FEE_BPS = 200). */
export const SWAP_FEE_BPS = 200;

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
