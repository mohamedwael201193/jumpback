// F-04 — live quoter for a planned buy (default $100).
// Reads the 4 rung pm-AMM markets live from devnet RPC (keyless, no signing)
// and quotes the cost of 3 YES per rung — the ticket for a $100 planned buy
// (BUILD-PLAN §5: each landed rung pays $3, max payout $12). Per-rung YES
// price + total ticket cost + 2% fee line + max you pay + worst case +
// quote freshness. Three honest states, never a 0, never an invented price,
// never a stale quote dressed as live:
//   LIVE — fresh pool read, all 4 rungs quotable.
//   NO_LIVE_MARKET — the pool read succeeded but the markets cannot quote
//     (the recorded ladder is resolved: trading closed, reserves zeroed).
//     Shows the recorded quote, labelled RECORDED, with the live reason.
//   RECORDED — the RPC read failed; shows the committed snapshot quote +
//     its capture time (2026-12-07 13:02:49 UTC).
// Polls every 30 s (quotes move slowly; gentle on the public RPC). Initial
// paint is the recorded quote, labelled as such — same pattern as the live
// SOL price (recorded first, upgraded to LIVE on RPC success).
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  fetchMarketQuotes, recordedQuote, fmtUsd, PLANNED_USD_DEFAULT,
  type QuoteResult, type TicketQuote,
} from '../live';

const POLL_MS = 30000;

function fmtTs(iso: string): string {
  return `${new Date(iso).toISOString().slice(0, 19).replace('T', ' ')} UTC`;
}

function QTag({ kind, children }: { kind: 'live' | 'recorded'; children: React.ReactNode }) {
  return <span className={kind === 'live' ? 'jb-tag jb-tag--live' : 'jb-tag jb-tag--recorded'}>{children}</span>;
}

export function Quoter({ compact = false, plannedUsd = PLANNED_USD_DEFAULT }: {
  compact?: boolean;
  plannedUsd?: number;
}) {
  const [quote, setQuote] = useState<TicketQuote>(() => recordedQuote(plannedUsd));
  const [liveRead, setLiveRead] = useState<{ fetchedAt: string; slot: number; reasons: string[] } | null>(null);
  const [rpcFailed, setRpcFailed] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  const poll = useCallback(async () => {
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    try {
      const res: QuoteResult = await fetchMarketQuotes(ctrl.signal, plannedUsd);
      setRpcFailed(false);
      if (res.tag === 'LIVE') {
        setQuote(res.quote);
        setLiveRead(null);
      } else {
        setQuote(res.quote);
        setLiveRead({ fetchedAt: res.fetchedAt, slot: res.slot, reasons: res.reasons });
      }
    } catch (e) {
      if ((e as Error).name !== 'AbortError') {
        // RPC unreachable — keep the recorded quote, labelled as such.
        setRpcFailed(true);
      }
    }
  }, [plannedUsd]);

  useEffect(() => {
    setQuote(recordedQuote(plannedUsd));
    void poll();
    const id = window.setInterval(() => void poll(), POLL_MS);
    return () => {
      window.clearInterval(id);
      abortRef.current?.abort();
    };
  }, [poll, plannedUsd]);

  const isLive = quote.tag === 'LIVE';
  const usable = quote.rungs.length > 0 && quote.rungs.every((r) => r.priceYes > 0 && r.costGrossUsd > 0);

  if (!usable) {
    return (
      <div className="jb-transparency__rows" aria-label="Ticket quote — unavailable">
        <div>
          <b>No quote available <QTag kind="recorded">RECORDED</QTag></b>
          <span>The recorded run has no pool price for a rung, so no quote — live or recorded — can be computed. Nothing is shown instead of a price.</span>
        </div>
      </div>
    );
  }

  if (compact) {
    return (
      <div className="jb-transparency__rows" aria-label="Ticket quote">
        <div>
          <b>
            Quote for a {'$'}{plannedUsd} planned buy — {fmtUsd(quote.totalGrossUsd)} max you pay{' '}
            {isLive ? <QTag kind="live">LIVE</QTag> : <QTag kind="recorded">RECORDED</QTag>}
          </b>
          <span>
            {isLive
              ? `Live from the pools — quoted ${fmtTs(quote.fetchedAt)} · worst case ${fmtUsd(quote.worstCaseUsd)} · pays up to ${fmtUsd(quote.maxPayoutUsd)}.`
              : liveRead
                ? `No live quote — ${liveRead.reasons[0]} Recorded quote ${fmtTs(quote.fetchedAt)} · worst case ${fmtUsd(quote.worstCaseUsd)} · pays up to ${fmtUsd(quote.maxPayoutUsd)}.`
                : `Recorded quote ${fmtTs(quote.fetchedAt)} — the pools could not be read${rpcFailed ? ' (devnet RPC unreachable)' : ''} · worst case ${fmtUsd(quote.worstCaseUsd)} · pays up to ${fmtUsd(quote.maxPayoutUsd)}.`}
          </span>
        </div>
      </div>
    );
  }

  return (
    <div aria-label={`Live quote for a ${plannedUsd} planned buy`}>
      <div className="jb-transparency__rows" style={{ marginTop: 0 }}>
        <div>
          <b>
            Quote for a {'$'}{plannedUsd} planned buy — {quote.tokensPerRung} YES per rung{' '}
            {isLive ? <QTag kind="live">LIVE</QTag> : <QTag kind="recorded">RECORDED</QTag>}
          </b>
          <span>
            {isLive
              ? `Live from the pm-AMM pools — ${fmtUsd(quote.totalGrossUsd)} is the most you pay.`
              : liveRead
                ? `No live quote — the recorded markets settled, so this is the recorded quote, not a live price.`
                : `Recorded quote — the pools could not be read${rpcFailed ? ' (devnet RPC unreachable)' : ''}, so this is the committed snapshot quote, not a live price.`}
          </span>
        </div>
        <div>
          <b>Worst case — {'$'}{plannedUsd} planned-buy quote: {fmtUsd(quote.worstCaseUsd)}</b>
          <span>The most you can lose: the ticket price. No liquidation, no margin, no debt. Pays up to {fmtUsd(quote.maxPayoutUsd)} — {fmtUsd(quote.tokensPerRung)} per landed rung.</span>
        </div>
      </div>
      <table className="jb-steal-table">
        <thead><tr><th>Rung</th><th>YES price</th><th>YES you get</th><th>Cost</th><th>Fee · 2%</th><th>Max you pay</th></tr></thead>
        <tbody>
          {quote.rungs.map((r) => (
            <tr key={r.rung}>
              <td><b>R{r.rung}</b> · {r.offsetBps > 0 ? '+' : ''}{r.offsetBps} bps · strike ${r.strikeUsd.toFixed(4)}</td>
              <td className="jb-mono">{fmtUsd(r.priceYes, 3)}{isLive && r.priceImpact > 0 ? ` → ${fmtUsd(r.priceAfter, 3)} after` : ''}</td>
              <td className="jb-mono">{r.yesOut.toFixed(6)}</td>
              <td className="jb-mono">{fmtUsd(r.costNetUsd)}</td>
              <td className="jb-mono">{fmtUsd(r.feeUsd, 4)}</td>
              <td className="jb-mono">{fmtUsd(r.costGrossUsd, 4)}</td>
            </tr>
          ))}
          <tr>
            <td><b>Whole ticket</b></td>
            <td className="jb-mono">—</td>
            <td className="jb-mono">{(quote.tokensPerRung * 4).toFixed(6)} YES</td>
            <td className="jb-mono">{fmtUsd(quote.totalNetUsd)}</td>
            <td className="jb-mono">{fmtUsd(quote.totalFeeUsd, 4)}</td>
            <td className="jb-mono"><b>{fmtUsd(quote.totalGrossUsd, 4)}</b></td>
          </tr>
        </tbody>
      </table>
      <div className="jb-transparency__rows">
        <div>
          <b>Max you pay — {fmtUsd(quote.maxPayUsd, 4)}</b>
          <span>The slippage-guard number: if the pools move before you sign and the real cost exceeds this, the buy reverts and nothing is spent.</span>
        </div>
        <div>
          <b>Quote freshness</b>
          <span>
            {isLive
              ? `Live pool read ${fmtTs(quote.fetchedAt)} · devnet slot ${quote.slot === null ? '—' : quote.slot.toLocaleString('en-US')} · re-quoted every 30 s.`
              : liveRead
                ? `Live pool read ${fmtTs(liveRead.fetchedAt)} (slot ${liveRead.slot.toLocaleString('en-US')}) found no quotable market. Recorded quote captured ${fmtTs(quote.fetchedAt)}.`
                : `Recorded run — captured ${fmtTs(quote.fetchedAt)}.${rpcFailed ? ' Devnet RPC unreachable — showing the recorded quote.' : ''}`}
          </span>
        </div>
      </div>
      {liveRead && liveRead.reasons.length > 0 && (
        <p style={{ fontSize: 13, color: 'var(--jb-dark-muted)', marginTop: 12 }}>
          Why there is no live quote: {liveRead.reasons.join(' ')}
        </p>
      )}
      <p style={{ fontSize: 13, color: 'var(--jb-dark-muted)', marginTop: 12 }}>
        {isLive
          ? 'Live quote: float64 display estimate from live pool reserves (reserves rescaled to now, 2% USDC-leg fee applied before the AMM math) — not a simulated transaction. Validated against the real rung-1 buy (reproduces 1,673,695 YES within +0.26%).'
          : 'Recorded quote: per-rung average $/YES from the recorded run ($0.98 net bought the recorded YES per rung) — computed from the recorded buyYesRaw, which understates the YES actually received on-chain; what the pool charged, not a prediction. The live quote at signing comes from the pool.'}
      </p>
    </div>
  );
}
