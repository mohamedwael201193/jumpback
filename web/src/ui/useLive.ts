import { useEffect, useState } from 'react';
import { fetchLivePrice, type LivePrice } from '../chain/live';
import { fetchFridayQuote, type FridayQuoteResult } from '../chain/friday';

export interface Point { time: number; value: number }

/** The live SOL/USD print from the Pyth push account, polled. Every point on
 *  the chart is a real print; nothing is backfilled, so a quiet feed shows as
 *  a flat stretch rather than invented history. */
export function useLivePrice(intervalMs = 3000) {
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

/** The API's own health, for the system status line. Not a substitute for the
 *  chain reads above: it says whether the index is reachable, nothing more. */
export function useApiStatus(intervalMs = 60000) {
  const [ok, setOk] = useState<boolean | null>(null);
  useEffect(() => {
    let alive = true;
    const tick = async () => {
      try {
        const r = await fetch('https://jumpback-api.onrender.com/health', { cache: 'no-store' });
        if (alive) setOk(r.ok);
      } catch {
        if (alive) setOk(false);
      }
    };
    void tick();
    const id = window.setInterval(tick, intervalMs);
    return () => { alive = false; window.clearInterval(id); };
  }, [intervalMs]);
  return ok;
}
