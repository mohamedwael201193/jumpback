import { useEffect, useRef, useState } from 'react';

import { FRIDAY, roundPda, type FridayQuote } from '../chain/friday';
import { utcTime } from '../chain/settle';
import type { LadderSettlement } from './useLive';
import { usd, usdExact, usdReading } from './format';

const explorer = (addr: string) => `https://explorer.solana.com/address/${addr}?cluster=devnet`;

/**
 * The four strikes and the print on one axis, so the outcome is a picture rather than a
 * sentence. The band on the left is everything below the lowest strike: any print in it
 * settles No on all four rungs. The print line draws itself once, on first view.
 */
function useReveal() {
  const ref = useRef<HTMLDivElement | null>(null);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === 'undefined') { setShown(true); return; }
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) { setShown(true); io.disconnect(); }
    }, { threshold: 0.35 });
    io.observe(el);
    const t = window.setTimeout(() => setShown(true), 4000);
    return () => { io.disconnect(); window.clearTimeout(t); };
  }, []);
  return { ref, shown };
}

function LadderDiagram({ strikes, printUsd }: { strikes: number[]; printUsd: number | null }) {
  const { ref, shown } = useReveal();

  const lo = Math.min(...strikes, printUsd ?? Infinity) * 0.985;
  const hi = Math.max(...strikes, printUsd ?? -Infinity) * 1.015;
  // keep every label inside the box at 390 as well as 1440
  const x = (v: number) => Math.max(4, Math.min(92, ((v - lo) / (hi - lo)) * 100));
  const lowest = Math.min(...strikes);

  return (
    <div className="jb-ladder" ref={ref} data-shown={shown ? 'true' : 'false'}>
      <div className="jb-ladder__band" style={{ width: `${x(lowest)}%` }} />
      <div className="jb-ladder__axis" />
      {strikes.map((s) => (
        <div className="jb-ladder__tick" key={s} style={{ left: `${x(s)}%` }}>
          <span className="jb-ladder__tickv">{usd(s, 2)}</span>
        </div>
      ))}
      {printUsd !== null && (
        <div className="jb-ladder__print" style={{ left: `${x(printUsd)}%` }}>
          <span className="jb-ladder__printv">print {usdReading(printUsd)}</span>
        </div>
      )}
      <span className="jb-ladder__bandl" style={{ left: `${x(lowest)}%` }}>
        {usd(lowest)}, the lowest strike: below this line No wins all four
      </span>
    </div>
  );
}

/** Below 560px the four strikes cannot be labelled on one axis without colliding, and four
 *  unlabelled marks say nothing a reader can use. This draws the same numbers as distances:
 *  every bar starts at the print, so its length is how far that strike sat above the price
 *  that settled it. The shortest bar is the closest miss. */
function DistanceChart({ strikes, offsets, printUsd }: { strikes: number[]; offsets: number[]; printUsd: number }) {
  const { ref, shown } = useReveal();
  const gaps = strikes.map((s) => Math.max(s - printUsd, 0));
  const widest = Math.max(...gaps, 0.000001);
  return (
    <div className="jb-dist" ref={ref} data-shown={shown ? 'true' : 'false'}>
      {strikes.map((s, i) => (
        <div className="jb-dist__row" key={s}>
          <span className="jb-dist__k">{usd(s)}</span>
          <span className="jb-dist__track">
            <span className="jb-dist__bar" style={{ width: `${(gaps[i] / widest) * 100}%` }} />
          </span>
          <span className="jb-dist__o">+{(offsets[i] / 100).toFixed(0)}%</span>
        </div>
      ))}
      <p className="jb-dist__cap">all four measured from the print {usdReading(printUsd)}</p>
    </div>
  );
}

interface Props {
  settlement: LadderSettlement | null;
  quote: FridayQuote | null;
  quoteError: string | null;
}

/**
 * The first thing the page says. One state, one fact, and the numbers that back it.
 * A settled ladder never shows a waiting line: the panel states the outcome and the
 * print that produced it. If a number cannot be read, the panel says so instead of
 * filling the space with something that looks like data.
 */
export default function TicketState({ settlement, quote, quoteError }: Props) {
  if (settlement?.tag === 'SETTLED') {
    const { rounds, printUsd, printPub, yesRungs } = settlement;
    const strikes = rounds.map((r) => r.strikeUsd);
    const returned = yesRungs === 0 ? usd(0) : null;
    return (
      <>
        <div className="jb-verdict" style={{ marginTop: 16 }} data-state="settled">
          <div className="jb-verdict__main">
            <div className="jb-verdict__n">{returned ?? `${yesRungs} of 4`}</div>
            <div className="jb-verdict__l">
              {returned
                ? `what a $4.00 ticket returned: ${yesRungs} of 4 rungs paid Yes`
                : 'rungs paid Yes. A ticket returns the Yes it received on those rungs, which its receipt records'}
            </div>
          </div>
          <div className="jb-verdict__side">
            <div className="jb-verdict__row">
              <span className="jb-verdict__k">Strikes</span>
              <span className="jb-verdict__v">{strikes.map((s) => usd(s)).join(' · ')}</span>
            </div>
            <div className="jb-verdict__row">
              <span className="jb-verdict__k">The print that settled them</span>
              <span className="jb-verdict__v">
                {printUsd === null ? 'not readable from the program' : `${usdReading(printUsd)}${printPub ? ` · ${utcTime(printPub)}` : ''}`}
              </span>
            </div>
            <div className="jb-verdict__row">
              <span className="jb-verdict__k">Window closed</span>
              <span className="jb-verdict__v">{utcTime(rounds[0].endTs + 600)}</span>
            </div>
            <div className="jb-verdict__row">
              <span className="jb-verdict__k">Outcome</span>
              <span className="jb-verdict__v">
                {yesRungs} Yes · {settlement.noRungs} No
              </span>
            </div>
          </div>
        </div>
        <a className="jb-btn jb-btn--primary" style={{ marginTop: 14, alignSelf: 'flex-start' }} href="#evidence">
          See the evidence
        </a>
        {printUsd === null ? null : (
          <DistanceChart strikes={strikes} offsets={rounds.map((r) => r.offsetBps)} printUsd={printUsd} />
        )}
        <LadderDiagram strikes={strikes} printUsd={printUsd} />
      </>
    );
  }

  if (settlement?.tag === 'UNREAD') {
    return (
      <div className="jb-verdict jb-verdict--unread" style={{ marginTop: 16 }} data-state="unread">
        <div className="jb-verdict__main">
          <div className="jb-verdict__n">—</div>
          <div className="jb-verdict__l">
            the four rounds could not be read, so this page will not show a price or an outcome it cannot stand behind
          </div>
        </div>
        <div className="jb-verdict__side">
          <div className="jb-verdict__row">
            <span className="jb-verdict__k">The read</span>
            <span className="jb-verdict__v">{settlement.reasons[0] ?? 'no reason came back'}</span>
          </div>
          <div className="jb-verdict__row">
            <span className="jb-verdict__k">Tried at</span>
            <span className="jb-verdict__v">{settlement.readAt.slice(11, 19)} UTC</span>
          </div>
        </div>
      </div>
    );
  }

  if (settlement?.tag === 'OPEN' && quote) {
    return (
      <div className="jb-verdict" style={{ marginTop: 16 }}>
        <div className="jb-verdict__main">
          <div className="jb-verdict__n">{usd(quote.worstCaseUsd)}</div>
          <div className="jb-verdict__l">one ticket: four rungs, $1.00 a rung, and that is the most it can lose</div>
        </div>
        <div className="jb-verdict__side">
          <div className="jb-verdict__row">
            <span className="jb-verdict__k">Four legs can pay at most</span>
            <span className="jb-verdict__v">{usd(quote.maxPayoutUsd)}</span>
          </div>
          <div className="jb-verdict__row">
            <span className="jb-verdict__k">pm-AMM fee, inside the price</span>
            <span className="jb-verdict__v">{usd(quote.totalFeeUsd)}</span>
          </div>
          <div className="jb-verdict__row">
            <span className="jb-verdict__k">Quoted at slot</span>
            <span className="jb-verdict__v">{quote.slot}</span>
          </div>
        </div>
      </div>
    );
  }

  // The rounds are open, but the pm-AMM will not quote them: say that, with the reason it
  // gave. This is not a loading state, so it must not be dressed as one.
  if (settlement?.tag === 'OPEN') {
    return (
      <div className="jb-verdict jb-verdict--unread" style={{ marginTop: 16 }} data-state="open-no-quote">
        <div className="jb-verdict__main">
          <div className="jb-verdict__n">—</div>
          <div className="jb-verdict__l">
            the four markets are open but not quoting, so this page shows no price rather than a stale one
          </div>
        </div>
        <div className="jb-verdict__side">
          <div className="jb-verdict__row">
            <span className="jb-verdict__k">The quote read</span>
            <span className="jb-verdict__v">{quoteError ?? 'no live price came back'}</span>
          </div>
        </div>
      </div>
    );
  }

  // Genuinely still reading. A settled ladder never reaches this branch.
  return (
    <div className="jb-verdict jb-verdict--unread" style={{ marginTop: 16 }} data-state="reading">
      <div className="jb-verdict__main">
        <div className="jb-verdict__n">…</div>
        <div className="jb-verdict__l">reading the four rounds and their markets from the program</div>
      </div>
      <div className="jb-verdict__side">
        <div className="jb-verdict__row">
          <span className="jb-verdict__k">The quote read</span>
          <span className="jb-verdict__v">{quoteError ? 'failed' : 'in flight'}</span>
        </div>
      </div>
    </div>
  );
}

/** The evidence behind the panel: one row per rung, each linking its own round account. */
export function SettledRungs({ settlement }: { settlement: Extract<LadderSettlement, { tag: 'SETTLED' }> }) {
  return (
    <div id="evidence" style={{ scrollMarginTop: 80 }}>
      <div className="jb-rows">
        {settlement.rounds.map((r, i) => (
          <div className="jb-row" key={r.roundPda} style={{ gridTemplateColumns: '1.1fr 1fr 1fr auto', gap: 10 }}>
            <div>
              <div className="jb-row__key">Rung {i + 1} · +{(r.offsetBps / 100).toFixed(0)}%</div>
              <div className="jb-row__sub">strike {usdExact(r.strikeUsd)}</div>
            </div>
            <div>
              <div className="jb-row__val">{r.outcome === 1 ? 'Yes won' : r.outcome === 2 ? 'No won' : 'not resolved'}</div>
              <div className="jb-row__sub">read from the round account</div>
            </div>
            <div>
              <div className="jb-row__val">{r.hasPrint ? usdExact(r.printUsd) : 'no print'}</div>
              <div className="jb-row__sub">{r.hasPrint ? `stamped ${utcTime(r.printPub)}` : 'nothing to settle on'}</div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <a className="jb-link jb-tiny" href={explorer(roundPda(r.roundId).toBase58())} target="_blank" rel="noreferrer">
                The round ↗
              </a>
            </div>
          </div>
        ))}
      </div>
      <p className="jb-tiny" style={{ marginTop: 10 }}>
        Read from the program at {settlement.readAt.slice(11, 19)} UTC, slot {settlement.slot}. The print above is the
        Pyth price the program accepted inside the ten-minute window; the outcome follows from that print and the
        strikes, not from anything this page decides.
        {settlement.mixedPrints ? ' The four rounds did not all carry the same print, so each row shows its own.' : ''}
      </p>
      <p className="jb-tiny" style={{ marginTop: 6 }}>
        Ladder {FRIDAY.ladderId}, four rungs, one print.
      </p>
    </div>
  );
}
