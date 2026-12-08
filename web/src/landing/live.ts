// The landing's live writer: one read of the four Friday markets, then every number on the
// page that a read can change. Nothing here invents a value; a failed read blanks back to the
// authored dashes.
import { apply, blank } from './card';
import { fetchFridayQuote, FRIDAY } from '../chain/friday';
import { fetchLivePrice } from '../chain/live';

async function tick() {
  const ctrl = new AbortController();
  const kill = window.setTimeout(() => ctrl.abort(), 12000);
  try {
    // The four markets and the Pyth spot are two reads of the same moment: the
    // fair-value line needs both, so they go out together and the slower one
    // sets the stamp. A spot that fails costs only that one line.
    const [r, spot] = await Promise.all([
      fetchFridayQuote(ctrl.signal),
      fetchLivePrice(ctrl.signal).catch(() => null),
    ]);
    if (r.tag === 'LIVE') {
      const q = r.quote;
      const pay = q.payoutPerRungUsd;
      const strikes = q.rungs.map((x) => x.strikeUsd);
      const offsets = q.rungs.map((x) => x.offsetBps);
      if (pay.length === 4 && pay.every((n) => Number.isFinite(n) && n >= 0)) {
        apply({
          baseUsd: FRIDAY.baseSolUsd, endTs: FRIDAY.endTs,
          strikesUsd: strikes, offsetsBps: offsets, payoutsUsd: pay,
          pricesYes: q.rungs.map((x) => x.priceYes),
          yesPerRung: q.rungs.map((x) => x.yesOut),
          feeUsd: q.totalFeeUsd, capUsd: q.maxPayUsd, maxPayoutUsd: q.maxPayoutUsd,
          slot: q.slot,
          spotUsd: spot && spot.tag === 'LIVE' ? spot.priceUsd : undefined,
          nowTs: Math.floor(Date.now() / 1000),
        }, q.fetchedAt);
      } else blank();
    } else blank();
  } catch {
    blank();
  } finally {
    window.clearTimeout(kill);
  }
}

blank();
void tick();
window.setInterval(() => { void tick(); }, 15000);
