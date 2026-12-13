import { useEffect, useState } from 'react';
import { fetchLivePrice, type LivePrice } from '../chain/live';
import { fetchFridayQuote, FRIDAY, type FridayQuoteResult } from '../chain/friday';
import { fetchSettleRead, type SettleRound } from '../chain/settle';

export interface Point { time: number; value: number }

/** The live SOL/USD print from the Pyth push account, polled. Every point on
 *  the chart is a real print; nothing is backfilled, so a quiet feed shows as
 *  a flat stretch rather than invented history.
 *
 *  Ten seconds, not three. The devnet push account republishes about every
 *  fifteen seconds, and a tick only appends a point when publish_time moves,
 *  so a three-second poll spent three reads of the same account on every
 *  print: three same-origin RPC calls where one would do, and one of them per
 *  three seconds for as long as the page stays open. Ten seconds still lands
 *  on every print the feed makes, and a read that repeats a print costs
 *  nothing to drop. */
export function useLivePrice(intervalMs = 10000) {
  const [price, setPrice] = useState<LivePrice | null>(null);
  const [series, setSeries] = useState<Point[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const ctrl = new AbortController();
    let alive = true;
    const tick = async () => {
      try {
        const p = await fetchLivePrice(ctrl.signal);
        if (!alive) return;
        setPrice(p);
        setError(null);
        setSeries((prev) => {
          const last = prev[prev.length - 1];
          if (last && last.time >= p.publishTime) return prev;
          return [...prev, { time: p.publishTime, value: p.priceUsd }].slice(-600);
        });
      } catch (e) {
        if (alive && !ctrl.signal.aborted) setError(e instanceof Error ? e.message : 'RPC read failed');
      }
    };
    void tick();
    const id = window.setInterval(tick, intervalMs);
    return () => { alive = false; ctrl.abort(); window.clearInterval(id); };
  }, [intervalMs]);

  return { price, series, error };
}

/** The live pm-AMM quote for the open ladder: four markets, read from chain. */
export function useFridayQuote(intervalMs = 15000) {
  const [quote, setQuote] = useState<FridayQuoteResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const ctrl = new AbortController();
    let alive = true;
    const tick = async () => {
      try {
        const q = await fetchFridayQuote(ctrl.signal);
        if (!alive) return;
        setQuote(q);
        setError(null);
      } catch (e) {
        if (alive && !ctrl.signal.aborted) setError(e instanceof Error ? e.message : 'Quote read failed');
      }
    };
    void tick();
    const id = window.setInterval(tick, intervalMs);
    return () => { alive = false; ctrl.abort(); window.clearInterval(id); };
  }, [intervalMs]);

  return { quote, error };
}

/** Seconds until the ladder ends, ticking once a second. */
export function useCountdown(endTs: number) {
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));
  useEffect(() => {
    const id = window.setInterval(() => setNow(Math.floor(Date.now() / 1000)), 1000);
    return () => window.clearInterval(id);
  }, []);
  const left = Math.max(endTs - now, 0);
  const d = Math.floor(left / 86400);
  const h = Math.floor((left % 86400) / 3600);
  const m = Math.floor((left % 3600) / 60);
  const s = left % 60;
  return { left, d, h, m, s };
}

/** The four rungs of this ladder, as the program holds them.
 *
 *  The ticket page needs one fact the quote cannot give it: whether the ladder is
 *  already settled. A resolved pm-AMM zeroes its reserves, so the quote read answers
 *  UNAVAILABLE for a finished ladder and the page used to wait on it forever. This
 *  reads the four round accounts and says which state the ladder is in, with the
 *  print that settled it when there is one. Every number comes from the program. */
export type LadderSettlement =
  | {
    tag: 'SETTLED'; rounds: SettleRound[]; printUsd: number | null; printPub: number | null;
    yesRungs: number; noRungs: number; mixedPrints: boolean; readAt: string; slot: number;
  }
  | { tag: 'OPEN'; rounds: SettleRound[]; readAt: string; slot: number }
  | { tag: 'UNREAD'; reasons: string[]; readAt: string };

export function useLadderSettlement() {
  const [state, setState] = useState<LadderSettlement | null>(null);
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const read = await fetchSettleRead();
        if (!alive) return;
        const want = new Set(FRIDAY.rungs.map((r) => r.roundId));
        const rounds = read.rounds
          .filter((r) => want.has(r.roundId))
          .sort((a, b) => a.roundId - b.roundId);
        if (rounds.length !== FRIDAY.rungs.length) {
          setState({
            tag: 'UNREAD',
            reasons: [`The program returned ${rounds.length} of this ladder's ${FRIDAY.rungs.length} rounds.`],
            readAt: read.readAt,
          });
          return;
        }
        if (!rounds.every((r) => r.state === 1)) {
          setState({ tag: 'OPEN', rounds, readAt: read.readAt, slot: read.slot });
          return;
        }
        const printed = rounds.filter((r) => r.hasPrint);
        const prints = [...new Set(printed.map((r) => r.printUsd))];
        setState({
          tag: 'SETTLED',
          rounds,
          printUsd: prints.length === 1 ? prints[0] : (printed[0]?.printUsd ?? null),
          printPub: printed[0]?.printPub ?? null,
          yesRungs: rounds.filter((r) => r.outcome === 1).length,
          noRungs: rounds.filter((r) => r.outcome === 2).length,
          mixedPrints: prints.length > 1,
          readAt: read.readAt,
          slot: read.slot,
        });
      } catch (e) {
        if (alive) {
          setState({
            tag: 'UNREAD',
            reasons: [e instanceof Error ? e.message : 'The program read did not come back.'],
            readAt: new Date().toISOString(),
          });
        }
      }
    })();
    return () => { alive = false; };
  }, []);
  return state;
}
