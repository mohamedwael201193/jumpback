// One place that decides what a rung's state means, so the API and the pages cannot
// disagree about it. A rung whose end has passed is not automatically a defect: the
// program refuses to resolve until end + 600 s (TooEarly, 21), so that ten-minute span
// is the resolve grace, and an unsettled rung inside it is normal.
export const RESOLVE_GRACE_SECONDS = 600;

export interface RungState {
  /** The ladder's end, in unix seconds. */
  endTs: number;
  /** True when the round account says the rung is resolved. */
  settled: boolean;
}

export interface SettlementCounts {
  settled: number;
  /** End not reached yet: the window has not opened. */
  openBeforeEnd: number;
  /** End passed, still inside the 600 s resolve grace: normal, not a defect. */
  inGrace: number;
  /** End + 600 s passed with no settlement: still open after the grace, where settling is legal. */
  overdue: number;
  /** Everything past its end with no settlement, grace included. */
  pastEndOpen: number;
}

export function settlementCounts(rungs: RungState[], nowSec: number): SettlementCounts {
  const c: SettlementCounts = { settled: 0, openBeforeEnd: 0, inGrace: 0, overdue: 0, pastEndOpen: 0 };
  for (const r of rungs) {
    if (r.settled) {
      c.settled += 1;
      continue;
    }
    if (nowSec < r.endTs) {
      c.openBeforeEnd += 1;
      continue;
    }
    c.pastEndOpen += 1;
    if (nowSec > r.endTs + RESOLVE_GRACE_SECONDS) c.overdue += 1;
    else c.inGrace += 1;
  }
  return c;
}

/** The one sentence both surfaces print about settlement, or '' when there is nothing to say. */
export function settlementLine(c: SettlementCounts): string {
  if (c.overdue > 0) {
    return `${c.overdue} rung(s) ended more than ${RESOLVE_GRACE_SECONDS} seconds ago and are still open: settlement is legal on them and none has been resolved yet.`;
  }
  if (c.inGrace > 0) {
    return `${c.inGrace} rung(s) ended within the last ${RESOLVE_GRACE_SECONDS} seconds and are inside the resolve grace, where the program refuses to settle yet: nothing is wrong with them.`;
  }
  return 'No rung is past its end without a settlement.';
}
