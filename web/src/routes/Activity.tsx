import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchCensus, explorer, PROGRAM_ID, type Census, type TicketRow } from '../chain/census';
import { fetchPurchase, explorerTx, type PurchaseReceipt } from '../chain/receipt';
import { usdExact } from '../ui/format';
import type { RoundRow } from '../chain/census';

const usd = (n: number) => `$${n.toFixed(2)}`;
const when = (unix: number) =>
  new Date(unix * 1000).toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
/** A print's own moment, to the second: the time is what ties the number to the chain. */
const stamp = (unix: number) =>
  new Date(unix * 1000).toISOString().replace('T', ' ').slice(0, 19) + ' UTC';

/** A rung's strike offset as a person reads it: +3%, -0.2%. */
function offsetLabel(bps: number) {
  const pct = bps / 100;
  return `${pct > 0 ? '+' : ''}${pct.toFixed(Number.isInteger(pct) ? 0 : 1)}%`;
}

/** One ladder's rungs and what they resolved to, read from the round accounts themselves.
 *  `settled` needs every rung of the ladder resolved and the print recorded; anything less is
 *  reported as no outcome rather than as a result. */
function summarise(rs: RoundRow[]) {
  const sorted = [...rs].sort((a, b) => a.offsetBps - b.offsetBps);
  const settled = sorted.length > 0 && sorted.every((r) => r.state === 1 && r.hasPrint);
  const printed = sorted.find((r) => r.hasPrint);
  const print = printed?.printUsd ?? 0;
  return {
    rs: sorted, settled, print, printPub: printed?.printPub ?? 0,
    yes: sorted.filter((r) => r.outcome === 1).length,
    no: sorted.filter((r) => r.outcome === 2).length,
  };
}

/** One purchase, rebuilt from its transactions. Nothing here is derived from a balance. */
function ReceiptBody({ t, rungs }: { t: TicketRow; rungs: RoundRow[] }) {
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
  const ladder = summarise(rungs);
  // A row can only be labelled with an offset when this ladder's own rungs line up with the
  // rows shown. When they do not, the row says it is unplaced: borrowing the product ladder's
  // +3/+6/+9/+12 would put another ladder's strikes under this ticket's figures.
  const placed = ladder.rs.length === rows.length;

  return (
    <div style={{ marginTop: 10 }}>
      <p className="jb-tiny" style={{ margin: '0 0 2px' }}>
        Per rung: strike offset, YES received, what it cost, price per YES.
      </p>
      <div className="jb-rows">
        {rows.map((yes, i) => (
          <div className="jb-row jb-rung" key={i}>
            <span className="jb-row__key jb-rung__off">
              {placed ? offsetLabel(ladder.rs[i].offsetBps) : '—'}
            </span>
            <span className="jb-row__val jb-rung__tok">{fig(yes)}</span>
            <span className="jb-row__val jb-rung__paid">{yes > 0 ? usd(paidPerRung / 1e6) : '—'}</span>
            <span className="jb-row__sub jb-rung__cents">{yes > 0 ? `${cents(yes, paidPerRung).toFixed(1)}c a YES` : '—'}</span>
          </div>
        ))}
        <div className="jb-row jb-rung jb-rung--total">
          <span className="jb-row__key jb-rung__off">all four</span>
          <b className="jb-row__val jb-rung__tok">{fig(yesTotal)}</b>
          <b className="jb-row__val jb-rung__paid">{usd(paidRaw / 1e6)}</b>
          <span className="jb-row__sub jb-rung__cents">{known ? `${cents(yesTotal, paidRaw).toFixed(1)}c a YES` : '—'}</span>
        </div>
      </div>

      {!placed && (
        <p className="jb-tiny" style={{ marginTop: 6 }}>
          These rows could not be placed against this ladder's rungs ({ladder.rs.length} rung account
          {ladder.rs.length === 1 ? '' : 's'} read for {rows.length} rows), so no strike offset is shown
          rather than another ladder's.
        </p>
      )}
      {ladder.settled && (
        <p className="jb-tiny" style={{ marginTop: 8 }}>
          This ladder settled at a print of {usdExact(ladder.print)}. Its {ladder.rs.length} rungs, lowest strike first,
          resolved {ladder.rs.map((r) => (r.outcome === 1 ? 'YES' : r.outcome === 2 ? 'NO' : 'no outcome')).join(', ')}.
        </p>
      )}
      {!ladder.settled && ladder.rs.length > 0 && (
        <p className="jb-tiny" style={{ marginTop: 8 }}>
          This ladder has no outcome to show: {ladder.rs.filter((r) => r.state === 1).length} of its {ladder.rs.length} rungs
          are resolved and {ladder.rs.filter((r) => r.hasPrint).length === 0 ? 'no print is recorded' : 'its print is recorded'}.
        </p>
      )}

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

  const tickets = [...(census?.tickets ?? [])].sort((a, b) => b.createdAt - a.createdAt);
  const ladders = census?.ladders ?? [];
  const owners = new Set(tickets.map((t) => t.owner)).size;
  const ladderCount = new Set(tickets.map((t) => t.ladderId)).size;
  const endOf = (id: number) => ladders.find((l) => l.ladderId === id)?.endTs ?? 0;
  // The ladder-to-rungs link, read the way Settle reads it: the round account carries its
  // ladder id, so a ticket's ladder can be answered with the rungs that actually decided it.
  const rungsOf = (id: number) => (census?.rounds ?? []).filter((r) => r.ladderId === id);
  // One block per ladder, newest first: the tickets are already newest-first, so the order of
  // first appearance is the order of the newest purchase on each ladder.
  const perLadder = [...new Set(tickets.map((t) => t.ladderId))].map((id) => {
    const rows = tickets.filter((t) => t.ladderId === id);
    return { id, rows, count: rows.length, ...summarise(rungsOf(id)) };
  });
  const settledLadders = perLadder.filter((l) => l.settled);
  const unsettledLadders = perLadder.filter((l) => !l.settled);
  const rungsHeld = settledLadders.reduce((a, l) => a + l.count * l.rs.length, 0);
  const rungsYes = settledLadders.reduce((a, l) => a + l.count * l.yes, 0);
  const prints = settledLadders.map((l) => l.print).filter((p) => p > 0);
  const printLow = prints.length ? Math.min(...prints) : 0;
  const printHigh = prints.length ? Math.max(...prints) : 0;
  const outcomeSentence = () => {
    if (!settledLadders.length) {
      return `None of those ${perLadder.length} ladders has settled yet, so none of these tickets has an outcome to show.`;
    }
    const all = settledLadders.length === perLadder.length;
    const head = all
      ? `All ${perLadder.length} have closed and settled`
      : `${settledLadders.length} of those ${perLadder.length} ladders have closed and settled, and ${unsettledLadders.length} ${unsettledLadders.length === 1 ? 'has' : 'have'} no outcome yet`;
    const spread = !prints.length
      ? ''
      : printLow === printHigh
        ? ` on a print of ${usdExact(printLow)}`
        : ` on prints from ${usdExact(printLow)} to ${usdExact(printHigh)}`;
    return `${head}. Of the ${rungsHeld} rungs their tickets hold on settled ladders, ${rungsYes} resolved YES and ${rungsHeld - rungsYes} resolved NO${spread}.`;
  };
  return (
    <div className="jb-stack" style={{ gap: 14 }}>
      <section className="jb-card">
        <div className="jb-eyebrow">Activity</div>
        <h1 className="jb-h2" style={{ marginTop: 4 }}>
          {census === null ? 'Reading the program…' : census.source === 'unavailable'
            ? 'The chain read failed'
            : `${tickets.length} ticket${tickets.length === 1 ? '' : 's'} from ${owners} wallet${owners === 1 ? '' : 's'}${ladderCount === ladders.length ? ` across all ${ladderCount} ladders` : ` on ${ladderCount} of the ${ladders.length} ladders`}`}
        </h1>
        <p className="jb-lead" style={{ marginTop: 10 }}>
          {census === null
            ? 'Every row here is a real devnet account. This page reads the program when it loads, so it cannot show anything that is not on chain.'
            : census.source === 'unavailable'
              ? 'The devnet RPC did not answer, so this page cannot tell you what is on chain. It is not saying there is nothing: reload to try again.'
              : `${outcomeSentence()} Read from the program account itself when this page loaded, so every figure here is what the chain recorded, not a quote. The newest purchase is ${when(tickets[0].createdAt)}, the oldest ${when(tickets[tickets.length - 1].createdAt)}.`}
        </p>
        {census?.source === 'live' && (
          <p className="jb-tiny" style={{ marginTop: 8 }}>
            Live read · {ladders.length} ladders · program{' '}
            <a href={explorer(PROGRAM_ID)} target="_blank" rel="noreferrer">{PROGRAM_ID.slice(0, 8)}…</a>
          </p>
        )}
      </section>

      {perLadder.map((g) => {
        const end = endOf(g.id);
        const closed = end > 0 && end * 1000 < Date.now();
        const held = g.count * g.rs.length;
        return (
          <section key={g.id} className="jb-card" style={{ padding: 0 }}>
            <div style={{ padding: '14px 16px', borderBottom: '1px solid var(--rule)' }}>
              <div className="jb-eyebrow">Ladder {g.id}</div>
              <h2 className="jb-h3" style={{ marginTop: 4 }}>
                {g.settled
                  ? <>Print {usdExact(g.print)} <span className="jb-tiny" style={{ fontWeight: 400, whiteSpace: 'nowrap', wordSpacing: '0.28em' }}>stamped {stamp(g.printPub)}</span></>
                  : g.rs.length ? 'No print recorded for this ladder' : 'No rung accounts on devnet for this ladder'}
              </h2>
              <p className="jb-sub" style={{ marginTop: 4 }}>
                {g.count} ticket{g.count === 1 ? '' : 's'}
                {g.settled
                  ? ` · ${g.yes * g.count} of the ${held} rungs they hold resolved YES`
                  : ` · ${g.rs.length} rung${g.rs.length === 1 ? '' : 's'} read, no outcome yet`}
              </p>
              <p className="jb-tiny" style={{ marginTop: 3 }}>
                {g.settled
                  ? `Rungs lowest strike first: ${g.rs.map((r) => (r.outcome === 1 ? 'YES' : r.outcome === 2 ? 'NO' : 'no outcome')).join(', ')}`
                  : g.rs.length ? `${g.rs.filter((r) => r.state === 1).length} of its ${g.rs.length} rungs resolved` : 'No rungs to read'}
                {end ? (closed ? ` · window closed ${when(end)}` : ` · window closes ${when(end)}`) : ''}
              </p>
            </div>
            {g.rows.map((t) => {
              const isOpen = open === t.pubkey;
              return (
                <div key={t.pubkey} id={t.pubkey} className="jb-row" style={{ padding: '12px 16px', borderTop: '1px solid var(--line)', display: 'block' }}>
                  <div className="flex items-start justify-between gap-3" style={{ flexWrap: 'wrap' }}>
                    <div style={{ minWidth: 0 }}>
                      <div className="jb-mono" style={{ fontSize: 14 }}>{when(t.createdAt)}</div>
                      <div className="jb-row__sub" style={{ marginTop: 3 }}>
                        {t.owner.slice(0, 4)}…{t.owner.slice(-4)} bought four rungs
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="jb-mono" style={{ fontSize: 13 }}>paid {usd(t.paidUsd)} · cap {usd(t.capUsd)}</span>
                    </div>
                  </div>
                  <details className="jb-more" open={isOpen} onToggle={(e) => setOpen((e.currentTarget as HTMLDetailsElement).open ? t.pubkey : null)}>
                    <summary className="jb-ev__sum jb-tiny">The receipt for this purchase</summary>
                    <div className="jb-ev__body">
                      <ReceiptBody t={t} rungs={rungsOf(t.ladderId)} />
                    </div>
                  </details>
                </div>
              );
            })}
          </section>
        );
      })}

      {census?.source === 'live' && tickets.length === 0 && (
        <section className="jb-card">
          <p className="jb-sub">The program has no ticket accounts on devnet right now.</p>
        </section>
      )}

      <Link className="jb-btn jb-btn--ghost jb-btn--onfield" to="/app">Back to overview</Link>
    </div>
  );
}
