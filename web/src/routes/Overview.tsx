import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useConnection, useWallet } from '@solana/wallet-adapter-react';
import { PublicKey } from '@solana/web3.js';

import Chart from '../ui/Chart';
import Connect from '../ui/Connect';
import Journey, { type Step } from '../ui/Journey';
import { useCountdown, useFridayQuote, useLivePrice } from '../ui/useLive';
import { FRIDAY, ticketPda } from '../chain/friday';

const usd = (n: number, d = 2) => `$${n.toFixed(d)}`;
const pct = (n: number) => `${(n * 100).toFixed(1)}%`;

export default function Overview() {
  const { price, series, error: priceError } = useLivePrice();
  const { quote, error: quoteError } = useFridayQuote();
  const { publicKey, connected } = useWallet();
  const { connection } = useConnection();
  const cd = useCountdown(FRIDAY.endTs);

  const [ticketOnChain, setTicketOnChain] = useState<boolean | null>(null);
  useEffect(() => {
    let alive = true;
    if (!publicKey) { setTicketOnChain(null); return; }
    (async () => {
      try {
        const ids = [1, 2, 3];
        for (const id of ids) {
          const info = await connection.getAccountInfo(ticketPda(publicKey, FRIDAY.ladderId, id));
          if (info) { if (alive) setTicketOnChain(true); return; }
        }
        if (alive) setTicketOnChain(false);
      } catch {
        if (alive) setTicketOnChain(null);
      }
    })();
    return () => { alive = false; };
  }, [publicKey, connection]);

  const q = quote?.tag === 'LIVE' ? quote.quote : null;
  const strikes = FRIDAY.rungs;

  const steps: Step[] = useMemo(() => {
    const priced = !!q;
    const bought = ticketOnChain === true;
    return [
      { label: 'Connect', hint: connected ? 'Wallet linked' : 'Your wallet', state: connected ? 'done' : 'now' },
      { label: 'Price', hint: priced ? 'Live from the pm-AMM' : 'Read the four markets', state: priced && connected ? 'done' : connected ? 'now' : 'todo' },
      { label: 'Sign', hint: bought ? 'Signed' : 'Two swaps, one ticket', state: bought ? 'done' : priced && connected ? 'now' : 'todo' },
      { label: 'Receipt', hint: bought ? 'Held on chain' : 'Prints when the ticket lands', state: bought ? 'done' : 'todo' },
      { label: 'Settle', hint: 'Fri 11 Dec, 20:00 UTC', state: 'todo' },
    ];
  }, [connected, q, ticketOnChain]);

  const nextStep = !connected ? 'connect' : !q ? 'price' : !ticketOnChain ? 'buy' : 'receipt';

  return (
    <div className="jb-stack" style={{ gap: 14 }}>
      {/* ---------- journey first ---------- */}
      <section className="jb-card" aria-labelledby="journey-title">
        <div className="jb-card__head" style={{ marginBottom: 6 }}>
          <div>
            <div className="jb-eyebrow">Your journey</div>
            <h1 className="jb-h2" id="journey-title">Your pay lands Friday. SOL may not wait.</h1>
          </div>
          <span className="jb-chip">
            Opened{' '}
            {new Date(FRIDAY.basePub * 1000).toLocaleString('en-GB', {
              weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC',
            })}{' '}
            ·{' '}
            {new Date(FRIDAY.basePub * 1000).toLocaleTimeString('en-GB', {
              hour: '2-digit', minute: '2-digit', timeZone: 'UTC',
            })}{' '}
            UTC
          </span>
        </div>
        <Journey steps={steps} />
        <div className="flex flex-wrap items-center justify-between gap-3" style={{ borderTop: '1px solid var(--rule)', paddingTop: 12 }}>
          <p className="jb-sub" style={{ maxWidth: 560 }}>
            {nextStep === 'connect' && 'Connect a devnet wallet to sign the purchase. The prices above need no wallet; signing does.'}
            {nextStep === 'price' && (q
              ? `The four rungs are quotable now: ${usd(q.totalGrossUsd)} buys the ticket, and the fee is already inside that number. Connect a wallet when you are ready to sign.`
              : 'The four markets are being read. If one is not quotable, the reason is shown rather than a made-up price.')}
            {nextStep === 'buy' && `The ticket is priced at ${usd(q?.totalGrossUsd ?? 0)}. Sign two swaps and the ticket is yours.`}
            {nextStep === 'receipt' && 'Your ticket is on chain. You can buy another: each ticket is its own set of four rungs on the same ladder, and the receipt prints below.'}
          </p>
          <div className="flex items-center gap-2">
            {nextStep === 'connect' && <span className="jb-inline-connect"><Connect primary /></span>}
            {nextStep === 'price' && <Link className="jb-btn jb-btn--primary" to="/app/ticket">Price your ticket <span className="jb-btn__arrow">→</span></Link>}
            {nextStep === 'buy' && <Link className="jb-btn jb-btn--primary" to="/app/ticket">Sign and buy <span className="jb-btn__arrow">→</span></Link>}
            {nextStep === 'receipt' && <Link className="jb-btn jb-btn--primary" to="/app/ticket">Buy another ticket <span className="jb-btn__arrow">→</span></Link>}
            {nextStep === 'receipt' && <Link className="jb-btn" to="/app/activity">See your receipt</Link>}
            {connected && nextStep !== 'connect' && <Connect />}
          </div>
        </div>
      </section>

      {/* ---------- chart + ticket ---------- */}
      <div className="grid gap-4 xl:grid-cols-[1.55fr_1fr]">
        <section className="jb-card" aria-labelledby="ladder-title">
          <div className="jb-card__head">
            <div>
              <div className="jb-eyebrow">The ladder</div>
              <h2 className="jb-card__title" id="ladder-title">
                SOL/USD, live from Pyth
              </h2>
            </div>
            <div className="flex items-center gap-2">
              {price && (
                <span className="jb-chip jb-chip--live">
                  <span className="jb-dot jb-dot--pulse" />
                  LIVE {usd(price.priceUsd, 4)}
                </span>
              )}
              {!price && <span className="jb-chip">{priceError ? 'feed unreachable' : 'reading the feed'}</span>}
            </div>
          </div>

          <Chart series={series} />

          <div className="jb-chart__legend">
            {strikes.map((r) => (
              <span className="jb-chart__key" key={r.rung}>
                <span className="jb-chart__swatch jb-chart__swatch--yes" />
                +{(r.offsetBps / 100).toFixed(0)}% · {usd(r.strikeUsd)}
              </span>
            ))}
            <span className="jb-chart__key" style={{ marginLeft: 'auto' }}>
              settles in {cd.d}d {cd.h}h {cd.m}m
            </span>
          </div>

          <p className="jb-tiny" style={{ marginTop: 8 }}>
            Every point is a real Pyth print pulled from the on-chain feed. The line starts when you arrive because the
            feed keeps no history; nothing here is backfilled or smoothed. The dashed lines are the four strikes, fixed
            when the ladder opened at {usd(FRIDAY.baseSolUsd, 4)}.
          </p>
        </section>

        <section className="jb-card" aria-labelledby="quote-title">
          <div className="jb-card__head">
            <div>
              <div className="jb-eyebrow">Your ticket</div>
              <h2 className="jb-card__title" id="quote-title">Priced live from four pm-AMM markets</h2>
            </div>
          </div>

          {q ? (
            <>
              <div className="jb-rows">
                {q.rungs.map((r, i) => (
                  <div className="jb-row" key={r.rung} style={{ gridTemplateColumns: '1fr auto auto', gap: 8 }}>
                    <div>
                      <div className="jb-row__key">+{(r.offsetBps / 100).toFixed(0)}% · {usd(r.strikeUsd)}</div>
                      <div className="jb-row__sub">
                        spot {pct(r.priceYes)} · you receive {(q.payoutPerRungUsd[i] ?? 0).toFixed(2)} YES ·
                        filled at {((q.payoutPerRungUsd[i] ?? 0) > 0 ? 100 / (q.payoutPerRungUsd[i] as number) : 0).toFixed(1)}c
                        average for {usd(1)}
                      </div>
                    </div>
                    <div className="jb-row__sub" style={{ textAlign: 'right' }}>pays</div>
                    <div className="jb-row__val jb-good">{usd(q.payoutPerRungUsd[i] ?? 0)}</div>
                  </div>
                ))}
              </div>
              <div className="jb-tiny" style={{ marginTop: 8 }}>
                The +6%, +9% and +12% rungs quote alike because all four markets were created at the pm-AMM's default
                parity price and only the near rung has been traded since. They are four separate markets that happen to
                be in the same state, not one market read four times.
              </div>
              <div className="jb-tiny" style={{ marginTop: 6 }}>
                Check any row by hand: the YES you receive is what $1.00 filled at, and each one pays a dollar, so{' '}
                {(q.payoutPerRungUsd[0] ?? 0).toFixed(2)} YES pays {usd(q.payoutPerRungUsd[0] ?? 0)}. Spot is the
                pool&apos;s last price; the average is what this order actually filled at, price impact included.
              </div>
              <div className="jb-tiny" style={{ marginTop: 6 }}>
                Each rung pays on its own: a rung that finishes above its strike pays its full $1.00 per YES whether or
                not the others do. The maximum below is the best case, not the only one.
              </div>
              <div className="jb-receipt__sep" />
              <div className="jb-receipt__line"><span>Ticket, all four rungs, as quoted</span><b>{usd(q.totalGrossUsd)}</b></div>
              <div className="jb-receipt__line"><span>pm-AMM fee, inside that</span><span>{usd(q.totalFeeUsd)}</span></div>
              <div className="jb-receipt__line"><span>Most you can lose, the on-chain cap</span><b>{usd(q.maxPayUsd)}</b></div>
              <div className="jb-receipt__line"><span>Pays if all four rungs land</span><b>{usd(q.maxPayoutUsd)}</b></div>
              <div className="flex items-center justify-between" style={{ marginTop: 12 }}>
                <span className="jb-tiny">read at slot {q.rungs.length ? quote?.slot : '—'}</span>
                <Link className="jb-btn jb-btn--sm jb-btn--ghost" to="/app/ticket">Open the ticket</Link>
              </div>
            </>
          ) : (
            <div className="jb-stack" style={{ gap: 8 }}>
              <p className="jb-sub">
                {quote?.tag === 'UNAVAILABLE'
                  ? 'A rung is not quotable right now. The reason is listed, and no price is invented in its place.'
                  : quoteError
                    ? 'The RPC read did not answer. Retrying every 15 seconds.'
                    : 'Reading the four markets.'}
              </p>
              {quote?.tag === 'UNAVAILABLE' && (
                <ul className="jb-tiny" style={{ paddingLeft: 16, margin: 0 }}>
                  {quote.reasons.slice(0, 4).map((r) => <li key={r}>{r}</li>)}
                </ul>
              )}
            </div>
          )}
        </section>
      </div>

      {/* ---------- facts ---------- */}
      <div className="grid gap-4 xl:grid-cols-[1.55fr_1fr]">
        <section className="jb-card">
          <div className="jb-card__head">
            <div className="jb-eyebrow">What the ticket is</div>
            <Link className="jb-tiny jb-link" to="/app/proof">read the proof</Link>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="jb-kpi">
              <span className="jb-kpi__label">Ticket, quoted</span>
              <span className="jb-kpi__value">{q ? usd(q.totalGrossUsd) : '—'}</span>
              <span className="jb-kpi__note">the quoted price. The only maximum is the on-chain cap, $4.05.</span>
            </div>
            <div className="jb-kpi">
              <span className="jb-kpi__label">It pays if SOL jumps</span>
              <span className="jb-kpi__value jb-good">{q ? usd(q.maxPayoutUsd) : '—'}</span>
              <span className="jb-kpi__note">every rung that lands pays; nothing to claim by hand.</span>
            </div>
            <div className="jb-kpi">
              <span className="jb-kpi__label">It settles by itself</span>
              <span className="jb-kpi__value">Pyth</span>
              <span className="jb-kpi__note">a keyless program PDA reads the print on chain.</span>
            </div>
          </div>
        </section>

        <section className="jb-card">
          <div className="jb-card__head">
            <div className="jb-eyebrow">The ladder on chain</div>
          </div>
          <div className="jb-rows">
            <div className="jb-row" style={{ gridTemplateColumns: '1fr auto' }}>
              <span className="jb-row__key">Opened at</span>
              <span className="jb-row__val">{usd(FRIDAY.baseSolUsd, 4)}</span>
            </div>
            <div className="jb-row" style={{ gridTemplateColumns: '1fr auto' }}>
              <span className="jb-row__key">Ends</span>
              <span className="jb-row__val">Fri 11 Dec · 20:00 UTC</span>
            </div>
            <div className="jb-row" style={{ gridTemplateColumns: '1fr auto' }}>
              <span className="jb-row__key">Ladder PDA</span>
              <a className="jb-row__val jb-link" href={`https://solscan.io/account/${FRIDAY.ladderPda}?cluster=devnet`} target="_blank" rel="noreferrer">
                {FRIDAY.ladderPda.slice(0, 4)}…{FRIDAY.ladderPda.slice(-4)}
              </a>
            </div>
            <div className="jb-row" style={{ gridTemplateColumns: '1fr auto' }}>
              <span className="jb-row__key">Program</span>
              <a className="jb-row__val jb-link" href={`https://solscan.io/account/${FRIDAY.programId}?cluster=devnet`} target="_blank" rel="noreferrer">
                {FRIDAY.programId.slice(0, 4)}…{FRIDAY.programId.slice(-4)}
              </a>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
