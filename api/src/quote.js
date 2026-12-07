// Live pm-AMM quote via @pm-amm/sdk 0.2.0 (read-only client + float64 math).
//
// Method (SDK docs: node_modules/@pm-amm/sdk/README.md "Pricing math" and
// llms.txt; program constants: SWAP_FEE_BPS=200, PROTOCOL_DAO):
//   L_eff(t) = L0 * sqrt(endTs - t), L0 = i80f48(lZero) — time-decaying liquidity.
//   Stored reserves are as of lastAccrualTs; quoting "now" rescales them by
//   L_eff(now)/L_eff(lastAccrualTs) (the on-chain accrue step). Quoting stale
//   reserves over-promises, so the rescale is mandatory, not optional.
//   The 2% swap fee applies to the USDC leg before the AMM math
//   (estimateSwapOutput itself has no fee term), so effectiveIn = in * 0.98.
//
// VALIDATION against a real on-chain trade (TICKET-EVIDENCE.md §5, state.json):
//   rung 1: buyer paid 1,000,000 mUSDC raw -> received 1,673,695 YES raw.
//   Replaying the model at the buy (reserves decayed with L_eff from their
//   50/50 deposit values, fee applied) reproduces 1,673,695 within +0.26% at
//   the most likely buy time (remaining ~250s) and within +/-3% across the
//   whole plausible buy window (remaining 150-400s). The no-fee variant is
//   also within ~3%, so the fee split cannot be distinguished from this one
//   trade — the fee is applied because the program constant says so
//   (SWAP_FEE_BPS=200), not because the trade proves it.
//   Pool-value check at creation: L_eff * phi(0) = 2,024,361 micro-USDC vs
//   the 2,000,000 deposit (+1.2%) — the L0 scaling is right.
//   (Validation script: api/quote-validate.cjs + quote-validate2.cjs —
//   scratch, not shipped; results recorded here and in api/README.md.)
//
// Limits, stated honestly: this is the SDK's float64 display math, NOT a
// simulated transaction and NOT the program's fixed-point math. It is an
// estimate for display. Resolved/ended markets have no quote (reserves are
// zeroed on resolve; trading is closed).
const { Connection, PublicKey } = require('@solana/web3.js');
const { PmAmmClient, SWAP_FEE_BPS } = require('@pm-amm/sdk');
const math = require('@pm-amm/sdk/math');
const cfg = require('./config');

let client = null;
function getClient(conn) {
  if (!client) {
    client = PmAmmClient.readOnly(
      conn,
      new PublicKey(cfg.PMAMM_PROGRAM_ID),
      new PublicKey(cfg.MUSDC_MINT),
    );
  }
  return client;
}

// Quote a market for a USDC buy (raw micro-USDC in). Returns an object with
// available:false + reason when no quote exists, never an invented price.
async function quoteMarket(conn, marketPubkey, amountInRaw = 1_000_000) {
  const c = getClient(conn);
  const m = await c.fetchMarket(new PublicKey(marketPubkey));
  if (!m) return { available: false, reason: `pm-AMM market ${marketPubkey} not found on devnet RPC` };
  if (m.resolved) {
    return {
      available: false, resolved: true,
      winningSide: m.winningSide === 1 ? 'YES' : m.winningSide === 2 ? 'NO' : m.winningSide,
      reason: 'market is resolved — trading is closed and the pm-AMM reserves are zeroed on resolve, so there is no live price to quote.',
    };
  }
  const now = Math.floor(Date.now() / 1000);
  const endTs = Number(m.endTs.toString());
  const lastAccrual = Number(m.lastAccrualTs.toString());
  const remaining = endTs - now;
  if (remaining <= 0) return { available: false, reason: `market end_ts ${endTs} has passed (now ${now}) — trading is closed.` };
  const lZero = math.i80f48ToNumber(m.lZero);
  if (!(lZero > 0) || !Number.isFinite(lZero)) return { available: false, reason: 'market lZero is not positive — cannot compute L_eff.' };
  const lEffNow = lZero * Math.sqrt(remaining);
  const accrualRemaining = Math.max(endTs - lastAccrual, 0);
  const lEffAccrual = lZero * Math.sqrt(accrualRemaining);
  // Stored reserves are as of lastAccrualTs; rescale to now. Guard: never
  // scale UP (lastAccrual in the future / rounding) and never divide by 0.
  let scale = 1;
  if (lEffAccrual > 0 && lEffNow <= lEffAccrual) scale = lEffNow / lEffAccrual;
  const x = Number(m.reserveYes.toString()) * scale;
  const y = Number(m.reserveNo.toString()) * scale;
  if (!(x >= 0) || !(y >= 0) || !(lEffNow > 0)) return { available: false, reason: 'market reserves/L_eff are not usable for a quote.' };
  const priceYes = math.priceFromReserves(x, y, lEffNow);
  if (!Number.isFinite(priceYes) || priceYes <= 0 || priceYes >= 1) {
    return { available: false, reason: `implied YES price ${priceYes} is outside (0,1) — reserves are not quotable.` };
  }
  const feeBps = SWAP_FEE_BPS; // 200 = 2% on the USDC leg (program constant)
  const effectiveIn = Math.floor(amountInRaw * (1 - feeBps / 10000));
  const qYes = math.estimateSwapOutput(x, y, lEffNow, effectiveIn, 'yes');
  const qNo = math.estimateSwapOutput(x, y, lEffNow, effectiveIn, 'no');
  return {
    available: true,
    method: 'live fetchMarket (@pm-amm/sdk 0.2.0) + @pm-amm/sdk/math estimateSwapOutput; reserves rescaled from lastAccrualTs to now via L_eff(now)/L_eff(lastAccrual); 2% USDC-leg fee applied before the AMM math. Float64 display estimate, not a simulated transaction. Validated against the real rung-1 buy (reproduces 1,673,695 YES within +0.26% at the most likely buy time).',
    market: marketPubkey,
    at: new Date().toISOString(),
    endTs, secondsRemaining: remaining, lastAccrualTs: lastAccrual,
    lEff: lEffNow, reserveScaleApplied: scale,
    reserveYesRaw: Math.round(x), reserveNoRaw: Math.round(y),
    priceYes, priceNo: 1 - priceYes,
    amountInRaw, feeBps, feeRaw: amountInRaw - effectiveIn,
    buyYes: { outputRaw: Math.round(qYes.output), priceAfter: qYes.priceAfter, priceImpact: qYes.priceImpact },
    buyNo: { outputRaw: Math.round(qNo.output), priceAfter: qNo.priceAfter, priceImpact: qNo.priceImpact },
    poolValueRaw: Math.round(math.poolValue(priceYes, lEffNow)),
  };
}

module.exports = { quoteMarket, getClient };
