// Rung-strike regression tests (F-11) — honesty verdict round 2, H-22.
//
// Guards the ONE pure strike formula in LiveChart.tsx:
//   strikeRaw = floor(S0 x (10000 + bps) / 10000)
// The round-1 code multiplied by (100 + bps) / 10000 instead, i.e. S0 x 0.04
// for +3% — $2.4508 instead of $63.1088. These tests pin the correct values
// so that regression can never ship silently again.
//
// All numbers are hand-checked against S0 raw 6127072737 ($61.27072737),
// TICKET-EVIDENCE.md §2 / BUILD-PLAN §7. No mock data: the inputs are the
// recorded demo-run values.
import { describe, expect, it } from 'vitest';
import {
  buildDemoRungs,
  buildRungs,
  FAIR_TOTAL,
  FRIDAY_S0_RAW,
  INCREMENTAL_PAY,
  RUNGS,
  rungFairValue,
  S0_RAW,
  SETTLE_USD,
  strikeRawFor,
} from './components/LiveChart';

const S0 = 6127072737; // $61.27072737, the recorded demo-run S0

describe('strikeRawFor — the one shared integer-bps formula', () => {
  it('Friday-spec strikes are S0 x 1.03 / 1.06 / 1.09 / 1.12', () => {
    expect(S0_RAW).toBe(S0);
    expect(strikeRawFor(S0, 300)).toBe(6310884919);
    expect(strikeRawFor(S0, 600)).toBe(6494697101);
    expect(strikeRawFor(S0, 900)).toBe(6678509283);
    expect(strikeRawFor(S0, 1200)).toBe(6862321465);
  });

  it('demo-run strikes are S0 x (1 - 20/-10/+10/+300 bps)', () => {
    expect(strikeRawFor(S0, -20)).toBe(6114818591);
    expect(strikeRawFor(S0, -10)).toBe(6120945664);
    expect(strikeRawFor(S0, 10)).toBe(6133199809);
    expect(strikeRawFor(S0, 300)).toBe(6310884919);
  });

  it('is never the round-1 bug (S0 x bps/10000, e.g. $2.45 for +3%)', () => {
    // The old formula gave strikeRaw = floor(S0 x 400/10000) = 245082909.
    expect(strikeRawFor(S0, 300)).not.toBe(245082909);
    expect(strikeRawFor(S0, 300) / 1e8).toBeGreaterThan(60);
  });
});

describe('buildRungs — Friday-spec payout-table ladder', () => {
  const rungs = buildRungs(S0);

  it('has four rungs at +3/+6/+9/+12%', () => {
    expect(rungs).toHaveLength(4);
    expect(rungs.map((r) => r.bps)).toEqual([300, 600, 900, 1200]);
    expect(rungs.map((r) => r.mult)).toEqual([1.03, 1.06, 1.09, 1.12]);
    expect(rungs.map((r) => r.paysPer100)).toEqual([3, 6, 9, 12]);
  });

  it('strikeUsd matches the brief figures ($63.1088 / $64.9470 / $66.7851 / $68.6232)', () => {
    // NOTE: the brief figures are TRUNCATED to 4dp; 6494697101 raw is
    // $64.94707101, which rounds to $64.9471 at 4dp — hence the 1e-4
    // tolerance instead of an exact 4dp string match. strikeRaw above is
    // the exact regression guard.
    const expected = [63.1088, 64.947, 66.7851, 68.6232];
    rungs.forEach((r, i) => {
      expect(Math.abs(r.strikeUsd - expected[i])).toBeLessThan(0.0001);
    });
  });

  it('carries the BUILD-PLAN §7 MODEL probabilities at 75% vol', () => {
    expect(rungs.map((r) => r.modelProb75)).toEqual([0.368, 0.27, 0.189, 0.127]);
  });
});

describe('RUNGS — the payout table is built from the LIVE Friday S0 (H-34)', () => {
  it('FRIDAY_S0_RAW is the live Friday ladder S0 (friday-ladder.json baseSolRaw)', () => {
    expect(FRIDAY_S0_RAW).toBe(6016386232);
  });

  it('Friday-spec strikes are the live Friday S0 x 1.03 / 1.06 / 1.09 / 1.12', () => {
    expect(RUNGS.map((r) => r.strikeRaw)).toEqual([
      6196877818, 6377369405, 6557860992, 6738352579,
    ]);
    const expected = [61.9688, 63.7737, 65.5786, 67.3835];
    RUNGS.forEach((r, i) => {
      expect(Math.abs(r.strikeUsd - expected[i])).toBeLessThan(0.0001);
    });
  });

  it('is never the demo-S0 strikes ($63.1088 / $64.9470 / $66.7851 / $68.6232)', () => {
    expect(RUNGS.map((r) => r.strikeRaw)).not.toEqual([
      6310884919, 6494697101, 6678509283, 6862321465,
    ]);
  });
});

describe('rungFairValue / FAIR_TOTAL — incremental, never cumulative', () => {
  const rungs = buildRungs(S0);

  it('each rung is MODEL P x the incremental $3 it alone adds', () => {
    expect(INCREMENTAL_PAY).toBe(3);
    expect(rungFairValue(rungs[0])).toBeCloseTo(1.104, 6);
    expect(rungFairValue(rungs[1])).toBeCloseTo(0.81, 6);
    expect(rungFairValue(rungs[2])).toBeCloseTo(0.567, 6);
    expect(rungFairValue(rungs[3])).toBeCloseTo(0.381, 6);
  });

  it('FAIR_TOTAL is $2.86 — the incremental sum, not the $5.94 cumulative sum', () => {
    expect(FAIR_TOTAL).toBeCloseTo(2.862, 6);
    expect(FAIR_TOTAL.toFixed(2)).toBe('2.86');
    // The round-1 error (P x cumulative $3/$6/$9/$12) summed to $5.949.
    // If anyone re-introduces cumulative payouts, this fails loudly.
    const cumulativeBug = 0.368 * 3 + 0.27 * 6 + 0.189 * 9 + 0.127 * 12;
    expect(cumulativeBug).toBeCloseTo(5.949, 6);
    expect(Math.abs(FAIR_TOTAL - cumulativeBug)).toBeGreaterThan(1);
  });
});

describe('buildDemoRungs — the strikes actually drawn on the chart', () => {
  it('matches the demo run: -20/-10/+10/+300 bps, YES / YES / NO / NO', () => {
    const demo = buildDemoRungs(S0, SETTLE_USD);
    expect(SETTLE_USD).toBeCloseTo(61.27398997, 8);
    expect(demo.map((r) => r.bps)).toEqual([-20, -10, 10, 300]);
    expect(demo.map((r) => r.strikeRaw)).toEqual([
      6114818591, 6120945664, 6133199809, 6310884919,
    ]);
    const expectedUsd = [61.1482, 61.2095, 61.332, 63.1088];
    demo.forEach((r, i) => {
      expect(Math.abs(r.strikeUsd - expectedUsd[i])).toBeLessThan(0.0001);
    });
    expect(demo.map((r) => r.settled)).toEqual(['YES', 'YES', 'NO', 'NO']);
    expect(demo.map((r) => r.label)).toEqual([
      '−20 bps', '−10 bps', '+10 bps', '+300 bps',
    ]);
  });

  it('settled is DERIVED from settle vs strike, never hardcoded', () => {
    // Settle above every strike -> all YES; below every strike -> all NO.
    expect(buildDemoRungs(S0, 70).map((r) => r.settled)).toEqual([
      'YES', 'YES', 'YES', 'YES',
    ]);
    expect(buildDemoRungs(S0, 50).map((r) => r.settled)).toEqual([
      'NO', 'NO', 'NO', 'NO',
    ]);
  });
});
