import { describe, expect, it } from 'vitest';
import { RESOLVE_GRACE_SECONDS, settlementCounts, settlementLine } from './settlement';

const END = 1_797_019_200;

describe('settlement state', () => {
  it('counts an unread census as nothing at all, never as a problem', () => {
    const c = settlementCounts([], END + 10_000);
    expect(c).toEqual({ settled: 0, openBeforeEnd: 0, inGrace: 0, overdue: 0, pastEndOpen: 0 });
    expect(settlementLine(c)).toBe('No rung is past its end without a settlement.');
  });

  it('keeps a rung whose end has not arrived out of the past-end count', () => {
    const c = settlementCounts([{ endTs: END, settled: false }], END - 1);
    expect(c.openBeforeEnd).toBe(1);
    expect(c.pastEndOpen).toBe(0);
    expect(c.overdue).toBe(0);
    expect(settlementLine(c)).toContain('No rung is past its end');
  });

  it('treats the first 600 seconds after the end as grace, with nothing wrong', () => {
    const c = settlementCounts([{ endTs: END, settled: false }], END + 1);
    expect(c.inGrace).toBe(1);
    expect(c.overdue).toBe(0);
    expect(settlementLine(c)).toContain('inside the resolve grace');
    expect(settlementLine(c)).toContain('nothing is wrong');
  });

  it('still treats the last second of the grace as grace', () => {
    const c = settlementCounts([{ endTs: END, settled: false }], END + RESOLVE_GRACE_SECONDS);
    expect(c.inGrace).toBe(1);
    expect(c.overdue).toBe(0);
  });

  it('counts a rung still open after the grace, without calling it a defect', () => {
    const c = settlementCounts([{ endTs: END, settled: false }], END + RESOLVE_GRACE_SECONDS + 1);
    expect(c.overdue).toBe(1);
    expect(c.inGrace).toBe(0);
    expect(c.pastEndOpen).toBe(1);
    expect(settlementLine(c)).toContain('still open');
    expect(settlementLine(c)).not.toContain('defect');
  });

  it('never counts a settled rung, whatever the clock says', () => {
    const c = settlementCounts([{ endTs: END, settled: true }], END + 90_000);
    expect(c).toEqual({ settled: 1, openBeforeEnd: 0, inGrace: 0, overdue: 0, pastEndOpen: 0 });
  });

  it('keeps grace and overdue apart in one mixed read', () => {
    const c = settlementCounts(
      [
        { endTs: END, settled: true },
        { endTs: END, settled: false },
        { endTs: END - 9_000, settled: false },
        { endTs: END + 3_600, settled: false },
      ],
      END + 60,
    );
    expect(c.settled).toBe(1);
    expect(c.inGrace).toBe(1);
    expect(c.overdue).toBe(1);
    expect(c.openBeforeEnd).toBe(1);
    expect(c.pastEndOpen).toBe(2);
  });
});
