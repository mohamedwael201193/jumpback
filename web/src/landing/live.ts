// The landing's live writer: one read of the four Friday markets, then every number on the
// page that a read can change. Nothing here invents a value; a failed read blanks back to the
// authored dashes.
//
// The ladder runs once a week and its four markets resolve on the Friday print. From then on
// the quote read answers UNAVAILABLE for every visitor, which used to blank the whole page.
// So the second read here exists: when the quote is not live, the four ROUND accounts say
// whether the ladder settled, what print the program recorded and which side each rung took,
// and the page states that instead of a screen of dashes. A settled ladder is final, so the
// tick stops there rather than polling a page that cannot change.
import { apply, applyFacts, applySettled, blank } from './card';
import { fetchFridayQuote, FRIDAY } from '../chain/friday';
import { fetchLivePrice, SWAP_FEE_BPS } from '../chain/live';

const RPC = typeof window !== 'undefined' ? `${window.location.origin}/api/rpc` : 'https://api.devnet.solana.com';

/** The four round accounts of this ladder, in rung order, from the config the app buys on. */
const ROUNDS: string[] = FRIDAY.rungs.map((r) => r.round);

const FACTS = {
  baseUsd: FRIDAY.baseSolUsd,
  basePub: FRIDAY.basePub,
  endTs: FRIDAY.endTs,
  strikesUsd: FRIDAY.rungs.map((r) => r.strikeUsd),
  offsetsBps: FRIDAY.rungs.map((r) => r.offsetBps),
  // The 2% swap fee inside four one-dollar rungs, and the on-chain max_cost guard. Both are
  // constants the buy path signs against, so they hold whether or not a pool is quoting.
  feeUsd: (FRIDAY.rungs.length * FRIDAY.buyRawPerRung * (SWAP_FEE_BPS / 10000)) / 1e6,
  capUsd: FRIDAY.maxCostRaw / 1e6,
};

type Round = { state: number; outcome: number; hasPrint: boolean; printUsd: number; printPub: number };
type RoundsRead = { settled: boolean; outcomes: number[]; printUsd: number; printPub: number };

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
function i32LE(b: Uint8Array, off: number): number {
  return b[off] | (b[off + 1] << 8) | (b[off + 2] << 16) | (b[off + 3] << 24);
}

/** The four Round accounts, decoded. Null when any of them cannot be read as a Round. */
async function fetchRounds(signal: AbortSignal): Promise<RoundsRead | null> {
  if (ROUNDS.length !== 4 || ROUNDS.some((a) => !a)) return null;
  const ctrl = new AbortController();
  const t = window.setTimeout(() => ctrl.abort(), 8000);
  const onAbort = () => ctrl.abort();
  if (signal.aborted) ctrl.abort();
  else signal.addEventListener('abort', onAbort, { once: true });
  try {
    const r = await fetch(RPC, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0', id: 1, method: 'getMultipleAccounts',
        params: [ROUNDS, { encoding: 'base64' }],
      }),
      signal: ctrl.signal,
    });
    const j = await r.json();
    const value = j?.result?.value;
    if (!Array.isArray(value) || value.length !== 4) return null;
    const rounds: Round[] = [];
    for (const v of value) {
      const b64 = v?.data?.[0];
      if (typeof b64 !== 'string') return null;
      const d = b64ToBytes(b64);
      // The Round account is 174 bytes: state @115, outcome @116, print @117, print time @125,
      // has_print @133, and the print's exponent @91 (i32). Same layout the app reads.
      if (d.length < 134) return null;
      const scale = 10 ** i32LE(d, 91);
      rounds.push({
        state: d[115],
        outcome: d[116],
        hasPrint: d[133] === 1,
        printUsd: Number(i64LE(d, 117)) * scale,
        printPub: Number(i64LE(d, 125)),
      });
    }
    // Settled means every rung is resolved AND carries the print that resolved it. One rung
    // short of that is not a settlement, and this page will not claim one.
    const settled = rounds.every((x) => x.state === 1 && x.hasPrint);
    const first = rounds[0];
    const samePrint = rounds.every((x) => x.printUsd === first.printUsd && x.printPub === first.printPub);
    return {
      settled: settled && samePrint,
      outcomes: rounds.map((x) => x.outcome),
      printUsd: first.printUsd,
      printPub: first.printPub,
    };
  } finally {
    window.clearTimeout(t);
    signal.removeEventListener('abort', onAbort);
  }
}

let timer: number | undefined;
function stop() {
  if (timer !== undefined) { window.clearInterval(timer); timer = undefined; }
}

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
          baseUsd: FRIDAY.baseSolUsd, basePub: FRIDAY.basePub, endTs: FRIDAY.endTs,
          strikesUsd: strikes, offsetsBps: offsets, payoutsUsd: pay,
          pricesYes: q.rungs.map((x) => x.priceYes),
          yesPerRung: q.rungs.map((x) => x.yesOut),
          feeUsd: q.totalFeeUsd, capUsd: q.maxPayUsd, maxPayoutUsd: q.maxPayoutUsd,
          slot: q.slot,
          spotUsd: spot && spot.tag === 'LIVE' ? spot.priceUsd : undefined,
          nowTs: Math.floor(Date.now() / 1000),
        }, q.fetchedAt);
      } else blank();
    } else {
      // No live quote. Either the ladder has settled, which is final, or this read failed.
      const rounds = await fetchRounds(ctrl.signal).catch(() => null);
      if (rounds && rounds.settled) {
        applySettled({ ...FACTS, outcomes: rounds.outcomes, printUsd: rounds.printUsd, printPub: rounds.printPub });
        stop();
      } else {
        blank();
        applyFacts(FACTS);
      }
    }
  } catch {
    blank();
    applyFacts(FACTS);
  } finally {
    window.clearTimeout(kill);
  }
}

// The ladder's own numbers first, so the first paint carries the print and the strikes even if
// every read that follows fails. The card stays in its authored empty state until a read fills
// it, because a card with no quote must not offer a purchase.
blank();
applyFacts(FACTS);
void tick();
timer = window.setInterval(() => { void tick(); }, 15000);
