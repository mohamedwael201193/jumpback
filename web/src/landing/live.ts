// The landing's live writer: one read of the four Friday markets, then every number on the
// page that a read can change. Nothing here invents a value; a failed read blanks back to the
// authored dashes.
import { apply, blank } from './card';
import { fetchFridayQuote, FRIDAY } from '../chain/friday';

async function tick() {
  const ctrl = new AbortController();
  const kill = window.setTimeout(() => ctrl.abort(), 12000);
  try {
    const r = await fetchFridayQuote(ctrl.signal);
    if (r.tag === 'LIVE') {
      const q = r.quote;
      const pay = q.payoutPerRungUsd;
      const strikes = q.rungs.map((x) => x.strikeUsd);
      const offsets = q.rungs.map((x) => x.offsetBps);
      if (pay.length === 4 && pay.every((n) => Number.isFinite(n) && n >= 0)) {
        apply({ baseUsd: FRIDAY.baseSolUsd, endTs: FRIDAY.endTs, strikesUsd: strikes, offsetsBps: offsets, payoutsUsd: pay }, q.fetchedAt);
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
