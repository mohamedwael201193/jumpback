import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchCensus, explorer, PROGRAM_ID, type Census, type TicketRow } from '../chain/census';
import { fetchPurchase, explorerTx, type PurchaseReceipt } from '../chain/receipt';
import { FRIDAY } from '../chain/friday';

const usd = (n: number) => `$${n.toFixed(2)}`;
const when = (unix: number) =>
  new Date(unix * 1000).toISOString().replace('T', ' ').slice(0, 16) + ' UTC';

/** One purchase, rebuilt from its transactions. Nothing here is derived from a balance. */
function ReceiptBody({ t }: { t: TicketRow }) {
  const [r, setR] = useState<PurchaseReceipt | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    fetchPurchase(t.owner, t.pubkey)
      .then((p) => { if (live) setR(p); })
      .catch((e: unknown) => { if (live) setErr(e instanceof Error ? e.message : 'The read failed.'); });
    return () => { live = false; };
  }, [t.owner, t.pubkey]);

  if (err) {
    return (
      <p className="jb-tiny jb-bad" style={{ margin: '8px 0 0' }}>
        The devnet RPC did not answer, so this receipt is not shown rather than guessed. Reload to try again.
      </p>
    );
  }
  if (!r) return <p className="jb-tiny" style={{ margin: '8px 0 0' }}>Reading the swaps…</p>;

  // The swaps are the best source: a delta is what the buyer actually received. But they can
  // only be matched by the four mints of the product ladder, and a ticket bought on another
  // ladder has different markets, so nothing matches and every row would print 0.000000 under
  // a header that says paid $4.00. When that happens the ticket account's own record is shown
  // instead, labelled, because it was written on chain from the balances the buys produced.
  const derived = r.yesRaw;
  const fromSwaps = r.complete || derived.some((v) => v > 0);
  const rows = fromSwaps ? derived : t.tokens.map((v) => Math.round(v * 1e6));
  const paidRaw = fromSwaps ? r.usdRaw : Math.round(t.paidUsd * 1e6);
  const paidPerRung = paidRaw / 4;
  const known = rows.every((v) => v > 0);
  const yesTotal = rows.reduce((a, b) => a + b, 0);
  // yes is raw 6-decimal units, dollars is raw too, so both sides are scaled the same way
  const cents = (yes: number, dollars: number) => (yes > 0 ? (dollars / yes) * 100 : 0);
  const fig = (yes: number) => (yes > 0 ? (yes / 1e6).toFixed(6) : '—');

  return (
    <div style={{ marginTop: 10 }}>
      <div className="jb-rows">
        {rows.map((yes, i) => (
          <div className="jb-row" key={i} style={{ gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: 8, padding: '6px 0' }}>
            <span className="jb-row__key">+{(FRIDAY.rungs[i].offsetBps / 100).toFixed(0)}%</span>
            <span className="jb-row__val" style={{ textAlign: 'right' }}>{fig(yes)}</span>
            <span className="jb-row__val" style={{ textAlign: 'right' }}>{yes > 0 ? usd(paidPerRung / 1e6) : '—'}</span>
            <span className="jb-row__sub" style={{ textAlign: 'right' }}>{yes > 0 ? `${cents(yes, paidPerRung).toFixed(1)}c a YES` : '—'}</span>
          </div>
        ))}
        <div className="jb-row" style={{ gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: 8, borderTop: '1px solid var(--rule)', paddingTop: 8 }}>
          <span className="jb-row__key">all four</span>
          <b className="jb-row__val" style={{ textAlign: 'right' }}>{fig(yesTotal)}</b>
          <b className="jb-row__val" style={{ textAlign: 'right' }}>{usd(paidRaw / 1e6)}</b>
          <span className="jb-row__sub" style={{ textAlign: 'right' }}>{known ? `${cents(yesTotal, paidRaw).toFixed(1)}c a YES` : '—'}</span>
        </div>
      </div>

      {!fromSwaps && (
        <p className="jb-tiny" style={{ marginTop: 6 }}>
          This ticket was bought on ladder {t.ladderId}, whose four markets are not the product ladder's, so its swaps
          cannot be matched to the four mints above. These four figures are what the ticket account itself recorded when
          it was written, read from the chain now; the ticket write and the account are linked below. Rungs it recorded as
          nothing are shown as a dash, never as zero.
        </p>
      )}
      {fromSwaps && !r.complete && (
        <p className="jb-tiny jb-bad" style={{ marginTop: 6 }}>
          Only {r.swapSigs.length} swap transaction{r.swapSigs.length === 1 ? '' : 's'} could be matched to this ticket, so
          the rungs without a figure are shown as a dash rather than zero.
        </p>
      )}

      <div className="flex gap-3" style={{ marginTop: 10, flexWrap: 'wrap' }}>
        <a className="jb-tiny jb-link" href={explorerTx(r.writeSig)} target="_blank" rel="noreferrer">ticket write ↗</a>
        {r.swapSigs.map((s, i) => (
          <a key={s} className="jb-tiny jb-link" href={explorerTx(s)} target="_blank" rel="noreferrer">swap {i + 1} ↗</a>
        ))}
        <a className="jb-tiny jb-link" href={explorer(t.pubkey)} target="_blank" rel="noreferrer">ticket account ↗</a>
      </div>

      <p className="jb-tiny" style={{ marginTop: 8 }}>
        {fromSwaps
          ? 'Read as token deltas out of the swap transactions themselves, which is what the buyer received. Not from a token balance: a wallet can hold several accounts for the same mint, and a balance carries every earlier ticket with it.'
          : 'Read from the ticket account (ticket account ↗ below), which the program wrote from the YES balances the buys left. Not from a token balance of the wallet, which carries every earlier ticket with it.'}
      </p>
    </div>
  );
}

export default function Activity() {
  const [census, setCensus] = useState<Census | null>(null);
  const [open, setOpen] = useState<string | null>(
    typeof window === 'undefined' ? null : window.location.hash.replace('#', '') || null,
  );

  useEffect(() => {
    let live = true;
    fetchCensus().then((c) => { if (live) setCensus(c); }).catch(() => setCensus({ tickets: [], ladders: [], rounds: [], source: 'unavailable' }));
    return () => { live = false; };
  }, []);

  const tickets = census?.tickets ?? [];
  const ladders = census?.ladders ?? [];
  const endOf = (id: number) => ladders.find((l) => l.ladderId === id)?.endTs ?? 0;

  // The app keeps the previous route's scroll position, so this page used to land
  // already scrolled: the newest row sat above the fold and the receipt it opens
  // never appeared on screen. Land at the top of the page, then, when a link named
  // a ticket, bring that row and its open receipt to the top of the viewport.
  useEffect(() => {
    window.scrollTo(0, 0);
    const id = typeof window === 'undefined' ? '' : window.location.hash.replace('#', '');
    if (!id) return;
    const t = window.setTimeout(() => {
      const el = document.getElementById(id);
      if (!el) return;
      window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 12, behavior: 'auto' });
    }, 350);
    return () => window.clearTimeout(t);
  }, [tickets.length]);

  return (
    <div className="jb-stack" style={{ gap: 14 }}>
      <section className="jb-card">
        <div className="jb-eyebrow">Activity</div>
        <h1 className="jb-h2" style={{ marginTop: 4 }}>
          {census === null ? 'Reading the program…' : census.source === 'unavailable'
            ? 'The chain read failed'
            : `${tickets.length} ticket${tickets.length === 1 ? '' : 's'} bought on devnet`}
        </h1>
        <p className="jb-lead" style={{ marginTop: 10 }}>
          {census === null
            ? 'Every row here is a real devnet account. This page reads the program when it loads, so it cannot show anything that is not on chain.'
            : census.source === 'unavailable'
              ? 'The devnet RPC did not answer, so this page cannot tell you what is on chain. It is not saying there is nothing: reload to try again.'
              : 'Read from the program account itself when this page loaded. Each receipt is rebuilt from that purchase\u2019s own transactions, so it shows a fill, not a quote.'}
        </p>
        {census?.source === 'live' && (
          <p className="jb-tiny" style={{ marginTop: 8 }}>
            Live read · {ladders.length} ladders · program{' '}
            <a href={explorer(PROGRAM_ID)} target="_blank" rel="noreferrer">{PROGRAM_ID.slice(0, 8)}…</a>
          </p>
        )}
      </section>

      {tickets.length > 0 && (
        <section className="jb-card" style={{ padding: 0 }}>
          {tickets.map((t) => {
            const end = endOf(t.ladderId);
            const isOpen = open === t.pubkey;
            return (
              <div key={t.pubkey} id={t.pubkey} className="jb-row" style={{ padding: '14px 16px', borderTop: '1px solid var(--line)', display: 'block' }}>
                <div className="flex items-start justify-between gap-3" style={{ flexWrap: 'wrap' }}>
                  <div style={{ minWidth: 0 }}>
                    <div className="jb-mono" style={{ fontSize: 14 }}>{when(t.createdAt)}</div>
                    <div className="jb-row__sub" style={{ marginTop: 3 }}>
                      Four rungs on ladder {t.ladderId}
                      {end ? ` · settles ${when(end)}` : ''} · paid {usd(t.paidUsd)}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="jb-mono" style={{ fontSize: 13 }}>cap {usd(t.capUsd)}</span>
                    <button
                      className="jb-btn jb-btn--sm jb-btn--ghost"
                      aria-expanded={isOpen}
                      onClick={() => setOpen(isOpen ? null : t.pubkey)}
                    >
                      {isOpen ? 'Hide receipt' : 'Receipt'}
                    </button>
                  </div>
                </div>
                {isOpen && <ReceiptBody t={t} />}
              </div>
            );
          })}
        </section>
      )}

      {census?.source === 'live' && tickets.length === 0 && (
        <section className="jb-card">
          <p className="jb-sub">The program has no ticket accounts on devnet right now.</p>
        </section>
      )}

      <Link className="jb-btn jb-btn--ghost jb-btn--onfield" to="/app">Back to overview</Link>
    </div>
  );
}
