// The opening price of a rung, through create_round, on the exact binary under test.
//
// Two things are being pinned here. First, that a caller-supplied opening price reaches the
// pm-AMM's initialize_market unchanged, so the four rungs of one ladder open at four different
// prices that fall as the strike rises, instead of all opening at parity. Second, that the
// instruction still accepts its old layout, with no trailing u16, because the site cannot be
// redeployed in step with this upgrade and its round creation must keep working.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv } from './harness.mjs';

const Phi = (z) => { if (z < -8) return 0; if (z > 8) return 1;
  const a1=0.254829592,a2=-0.284496736,a3=1.421413741,a4=-1.453152027,a5=1.061405429,p=0.3275911;
  const s = z<0?-1:1, x=Math.abs(z)/Math.SQRT2, t=1/(1+p*x);
  const erf = 1-((((a5*t+a4)*t+a3)*t+a2)*t+a1)*t*Math.exp(-x*x); return 0.5*(1+s*erf); };
const phi = (z) => Math.exp(-z*z/2)/Math.sqrt(2*Math.PI);

/** The market's implied probability of YES, read from its own state. */
function priceOf(d) {
  const g = (off) => Number(BigInt('0x' + Buffer.from(d.slice(off, off + 16)).reverse().toString('hex'))) / 2 ** 48;
  const x = g(208), y = g(224);
  if (!(x > 0 && y > 0)) return 0.5;
  const r = x / y;
  let lo = -6, hi = 6;
  for (let i = 0; i < 80; i++) { const u = (lo + hi) / 2; const f = 1 - u / (u * Phi(u) + phi(u)); if (f > r) lo = u; else hi = u; }
  return Phi((lo + hi) / 2);
}

/** P(S_T > K) = Phi(-ln(K/S0) / (sigma sqrt(T))), the model the crank uses. */
const SIGMA_ANNUAL = 0.89;
const modelBps = (offsetBps, days = 7) =>
  Math.round(Phi(-Math.log(1 + offsetBps / 10000) / (SIGMA_ANNUAL / Math.sqrt(365 / days))) * 10000);

test('create_round passes an explicit opening price through, four prices monotone in the strike', async () => {
  const env = await makeEnv();
  const ladder = await env.createLadder({});
  const offsets = [300, 600, 900, 1200];
  const opened = [];
  for (const [i, offsetBps] of offsets.entries()) {
    const bps = modelBps(offsetBps);
    const r = await env.createRound({ ladder, roundId: 9100n + BigInt(i), offsetBps, initPriceBps: bps });
    // A market with no reserves has no price to read, so the rung is seeded first. The deposit
    // preserves the opening price the instruction set, which is the property under test.
    await env.depositLiquidity(r);
    const p = priceOf(env.account(r.market).data);
    opened.push({ offsetBps, bps, p });
  }
  // Four different prices, not four coin flips at parity.
  assert.equal(new Set(opened.map((o) => o.p.toFixed(4))).size, 4, `opened at ${JSON.stringify(opened)}`);
  // Monotone: a higher strike opens cheaper.
  for (let i = 1; i < opened.length; i++) {
    assert.ok(opened[i].p < opened[i - 1].p, `+${opened[i].offsetBps / 100}% opened at ${opened[i].p}, not below +${opened[i - 1].offsetBps / 100}% at ${opened[i - 1].p}`);
  }
  // The far rung is cheap, not a 50c coin flip.
  assert.ok(opened[3].p < 0.20, `the +12% rung opened at ${opened[3].p}`);
  // And every one is within a cent of the price that was asked for.
  for (const o of opened) assert.ok(Math.abs(o.p * 10000 - o.bps) < 100, `asked ${o.bps} bps, opened at ${(o.p * 10000).toFixed(0)}`);
});

test('create_round still accepts the old layout, with no trailing u16', async () => {
  const env = await makeEnv();
  const ladder = await env.createLadder({});
  const r = await env.createRound({ ladder, roundId: 9200n, offsetBps: 300, initPriceBps: null });
  assert.ok(r.market, 'the round and its market were created');
  await env.depositLiquidity(r);
  // Absent means parity, which is what this instruction passed before the field existed.
  const p = priceOf(env.account(r.market).data);
  assert.ok(Math.abs(p - 0.5) < 0.01, `an instruction with no price field opened at ${p}`);
});
