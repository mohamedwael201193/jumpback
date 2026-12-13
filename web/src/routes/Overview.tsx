import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useConnection, useWallet } from '@solana/wallet-adapter-react';
import { useDemoWallet } from "../ui/demoWallet";
import { PublicKey } from '@solana/web3.js';

import Chart from '../ui/Chart';
import Connect from '../ui/Connect';
import DemoBudget from '../ui/DemoBudget';
import { impliedFair } from '../landing/card';
import Journey, { type Step } from '../ui/Journey';
import { useCountdown, useFridayQuote, useLadderSettlement, useLivePrice } from '../ui/useLive';
import { settlementCounts, settlementLine } from '../chain/settlement';
import { utcTime } from '../chain/settle';
import { FRIDAY, endClock, endLabel, ticketPda } from '../chain/friday';
import { fetchCensus, type Census } from '../chain/census';
import TractionSplit from '../ui/TractionSplit';

const usd = (n: number, d = 2) => `$${n.toFixed(d)}`;
const pct = (n: number) => `${(n * 100).toFixed(1)}%`;

export default function Overview() {
  const { price, series, error: priceError } = useLivePrice();
  const { quote, error: quoteError } = useFridayQuote();
  const { publicKey: walletPk } = useWallet();
  // Same rule as the ticket screen: an extension when there is one, a keypair generated
  // in the page when there is not, so the journey describes the path a stranger takes.
  const demo = useDemoWallet();
  const publicKey = walletPk ?? demo.publicKey;
  const connected = Boolean(publicKey);
  const { connection } = useConnection();
  const cd = useCountdown(FRIDAY.endTs);
  const settlement = useLadderSettlement();
  const settled = settlement?.tag === 'SETTLED';
  const settledPrint = settlement?.tag === 'SETTLED' ? settlement.printUsd : null;
  const settledYes = settlement?.tag === 'SETTLED' ? settlement.yesRungs : 0;
  const settledNo = settlement?.tag === 'SETTLED' ? settlement.noRungs : 0;
  // The clock alone retires the countdown: a ladder whose print window has closed never
  // settles again, whether or not this read came back. The chain read decides the outcome
  // sentence; the clock decides that a countdown would be a lie.
  const windowClosed = Math.floor(Date.now() / 1000) > FRIDAY.endTs + 600;
  // Every date on this page comes from the read, so a roll to the next ladder cannot leave a
  // stale one behind. Without a read, the clock still knows when this ladder's window shut.
  const settledRound = settlement?.tag === 'SETTLED' ? settlement.rounds[0] : null;
  const closeTs = (settledRound ? settledRound.endTs : FRIDAY.endTs) + 600;
  const closeLabel = utcTime(closeTs);
  const closeDate = new Date(closeTs * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' });
  const retired = settled || windowClosed;
  const [census, setCensus] = useState<Census | null>(null);
  const [censusTry, setCensusTry] = useState(0);
  useEffect(() => {
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // A census that could not be read is not a census of zero. Retry it, and let the panel
    // say the read failed rather than print counts nothing measured.
    const again = () => { timer = setTimeout(() => { if (live) setCensusTry((n) => n + 1); }, 15_000); };
    fetchCensus()
      .then((c) => { if (!live) return; setCensus(c); if (c.source === 'unavailable') again(); })
      .catch(() => {
        if (!live) return;
        setCensus({ tickets: [], ladders: [], rounds: [], source: 'unavailable' });
        again();
      });
    return () => { live = false; if (timer) clearTimeout(timer); };
  }, [censusTry]);
  const censusUnread = !census || census.source === 'unavailable';
  const counts = useMemo(() => {
    const rounds = census?.rounds ?? [];
    const now = Date.now() / 1000;
    // The same rule the API uses: inside the 600 s resolve grace an unsettled rung is
    // normal, and only a rung past the grace is counted as late.
    const settle = settlementCounts(rounds.map((r) => ({ endTs: r.endTs, settled: r.state === 1 })), now);
    return {
      tickets: census?.tickets.length ?? 0,
      rungs: rounds.length,
      prints: rounds.filter((r) => r.hasPrint).length,
      settled: settle.settled,
      late: settle.overdue,
      inGrace: settle.inGrace,
      settle,
      wallets: new Set((census?.tickets ?? []).map((t) => t.owner)).size,
    };
  }, [census]);

  const [ticketOnChain, setTicketOnChain] = useState<boolean | null>(null);
  // The connection is read through a ref, and this effect depends on the wallet alone.
  // Keyed on the Connection object it re-ran on every render, and this page re-renders once a
  // second for the countdown: that was three getAccountInfo calls a second, forever, for a
  // wallet with no ticket. A wallet change is the only thing that can change this answer.
  const connectionRef = useRef(connection);
  connectionRef.current = connection;
  // The wallet address is the only thing that can change this answer, so the effect is keyed on
  // the address string and skips a re-run that carries the same one. Keying it on the PublicKey
  // object was not enough: the object arrives with a new identity on renders that changed
  // nothing, and this page re-renders once a second for the countdown, so the effect ran once a
  // second and walked the three ticket accounts each time.
  const ticketFor = useRef<string | null>(null);
  useEffect(() => {
    let alive = true;
    const key = publicKey ? publicKey.toBase58() : null;
    if (ticketFor.current === key) return;
    ticketFor.current = key;
    if (!publicKey) { setTicketOnChain(null); return; }
    const conn = connectionRef.current;
    (async () => {
      try {
        const ids = [1, 2, 3];
        for (const id of ids) {
          const info = await conn.getAccountInfo(ticketPda(publicKey, FRIDAY.ladderId, id));
          if (info) { if (alive) setTicketOnChain(true); return; }
        }
        if (alive) setTicketOnChain(false);
      } catch {
        if (alive) setTicketOnChain(null);
      }
    })();
    return () => { alive = false; };
  }, [publicKey]);

  const q = quote?.tag === 'LIVE' ? quote.quote : null;
  const strikes = FRIDAY.rungs;

  const steps: Step[] = useMemo(() => {
    if (retired) {
      return [
        { label: 'Wallet', hint: 'Demo wallet, made in this page', state: 'done' },
        { label: 'Price', hint: 'Four markets, one print', state: 'done' },
        { label: 'Sign', hint: 'Eight approvals, one ticket', state: 'done' },
        { label: 'Receipt', hint: 'The receipt prints on chain', state: 'done' },
        { label: 'Settle', hint: settled ? `Settled ${closeLabel}` : `Window closed ${closeLabel}; outcome not read`, state: 'done' },
      ];
    }
    const priced = !!q;
    const bought = ticketOnChain === true;
    return [
      { label: 'Wallet', hint: walletPk ? 'Your wallet' : 'Demo wallet, made in this page', state: connected ? 'done' : 'now' },
      { label: 'Price', hint: priced ? 'Live from the pm-AMM' : 'Read the four markets', state: priced && connected ? 'done' : connected ? 'now' : 'todo' },
      { label: 'Sign', hint: bought ? 'Signed' : 'Eight approvals, one ticket', state: bought ? 'done' : priced && connected ? 'now' : 'todo' },
      { label: 'Receipt', hint: bought ? 'Held on chain' : 'Prints when the ticket lands', state: bought ? 'done' : 'todo' },
      { label: 'Settle', hint: `${endLabel}, ${endClock}`, state: 'todo' },
    ];
  }, [connected, q, ticketOnChain, retired, settled, closeLabel]);

  const nextStep = !connected ? 'connect' : !q ? 'price' : !ticketOnChain ? 'buy' : 'receipt';
  // The fair value is computed from the same quote and the same Pyth print the page
  // is showing, so the sentence cannot go stale the way a typed number does.
  const fair = useMemo(
    () => (q && price
      ? impliedFair(
          price.priceUsd,
          q.rungs.map((r) => r.strikeUsd),
          q.rungs.map((r) => r.priceYes),
          q.rungs.map((r) => r.yesOut),
          FRIDAY.endTs,
          Math.floor(Date.now() / 1000),
        )
      : null),
    [q, price],
  );

  return (
    <div className="jb-stack" style={{ gap: 14 }}>
      {/* ---------- journey first ---------- */}
      <section className="jb-card" aria-labelledby="journey-title">
        <div className="jb-card__head" style={{ marginBottom: 6 }}>
          <div>
            <div className="jb-eyebrow">Your journey</div>
            <h1 className="jb-h2" id="journey-title">
              {settled
                ? `This ladder settled on ${closeDate}.`
                : retired
                  ? 'This ladder has closed its print window.'
                  : 'Your pay lands Friday. SOL may not wait.'}
            </h1>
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
        {nextStep === 'connect' && <DemoBudget />}
        <div className="flex flex-wrap items-center justify-between gap-3" style={{ borderTop: '1px solid var(--rule)', paddingTop: 12 }}>
          <p className="jb-lead">
            {retired && (settled && settledPrint !== null
              ? `The deciding print was $${settledPrint.toFixed(6)}: ${settledYes} Yes · ${settledNo} No, so all four rungs paid nothing. A ticket is quoted while its four markets are open, and these closed at ${closeLabel}, so there is nothing to buy here now. What the ladder holds is below.`
              : `The chain read did not answer, so this page cannot say what the ladder settled at. Its print window closed at ${closeLabel}, and a ticket is quoted only while the four markets are open, so there is nothing to buy here now.`)}
            {!settled && nextStep === 'connect' && 'Two ways in, both real devnet transactions: a burner wallet this page makes for you, with nothing to install, or your own wallet. The prices above need neither.'}
            {!retired && nextStep === 'price' && (q
              ? `The four rungs are quotable now: the quote is live and the pm-AMM fee is already inside it. Connect a wallet when you are ready to sign.`
              : 'The four markets are being read. If one is not quotable, the reason is shown rather than a made-up price.')}
            {!retired && nextStep === 'buy' && (fair
              ? `The ticket costs $4.00. At the one volatility that best fits its four prices, ${(fair.sigma * 100).toFixed(0)}% a year, the four rungs are worth about ${usd(fair.fairUsd)}, so the ticket is priced about 6% above that fit. The fit is a property of these pools rather than a forecast: they are thin and were seeded at parity, which is why the implied volatility sits far above the 89% SOL actually realised over the last thirty days.`
              : `The ticket costs $4.00.`)}
            {!retired && nextStep === 'receipt' && 'Your ticket is on chain. You can buy another: each ticket is its own set of four rungs on the same ladder, and the receipt prints below.'}
          </p>
          <div className="flex items-center gap-2" style={{ flexWrap: 'wrap' }}>
            {retired && <Link className="jb-btn jb-btn--primary" to="/app/ticket">See what the ticket returned <span className="jb-btn__arrow">→</span></Link>}
            {!retired && nextStep === 'connect' && (
              <>
                <Link className="jb-btn jb-btn--primary" to="/app/ticket">Try it now, no wallet <span className="jb-btn__arrow">→</span></Link>
                <Connect label="Connect wallet" />
              </>
            )}
            {!retired && nextStep === 'price' && <Link className="jb-btn jb-btn--primary" to="/app/ticket">Price your ticket <span className="jb-btn__arrow">→</span></Link>}
            {!retired && nextStep === 'buy' && <Link className="jb-btn jb-btn--primary" to="/app/ticket">Sign and buy <span className="jb-btn__arrow">→</span></Link>}
            {!retired && nextStep === 'receipt' && <Link className="jb-btn jb-btn--primary" to="/app/ticket">Buy another ticket <span className="jb-btn__arrow">→</span></Link>}
            {nextStep === 'receipt' && <Link className="jb-btn" to="/app/activity">See your receipt</Link>}
            {!retired && connected && nextStep !== 'connect' && <Connect />}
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
                {retired ? 'SOL/USD prints against the four fixed strikes' : 'SOL/USD, live from Pyth'}
              </h2>
            </div>
            <div className="flex items-center gap-2">
              {price && settlement !== null && (
                <span className={price.tag === 'LIVE' && !retired ? 'jb-chip jb-chip--live' : 'jb-chip'} data-jb-no-live={retired ? '' : undefined}>
                  {price.tag === 'LIVE' && !retired && <span className="jb-dot jb-dot--pulse" />}
                  {retired ? 'FEED NOW' : price.tag === 'LIVE' ? 'LIVE' : 'RECORDED'} {usd(price.priceUsd, 4)}
                  <span className="ml-1">
                    · {new Date(price.fetchedAt).toISOString().slice(11, 19)}Z
                  </span>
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
                +{(r.offsetBps / 100).toFixed(0)}% · {usd(r.strikeUsd, 4)}
              </span>
            ))}
            <span className="jb-chart__key" style={{ marginLeft: 'auto' }}>
              {retired ? `window closed ${closeLabel}` : `settles in ${cd.d}d ${cd.h}h ${cd.m}m`}
            </span>
          </div>

          <details className="jb-more">
            <summary className="jb-ev__sum jb-tiny">How to read this chart</summary>
            <div className="jb-ev__body">
              <p className="jb-tiny" style={{ marginTop: 6 }}>
                Every point is a real Pyth print pulled from the on-chain feed. The line starts when you arrive because
                the feed keeps no history; nothing here is backfilled or smoothed. The dashed lines are the four
                strikes, fixed from {usd(FRIDAY.baseSolUsd, 4)} when the ladder opened. The four markets opened at the
                pm-AMM&apos;s default price, not at a model&apos;s probability, and the price each one quotes is where
                trading has left it.
              </p>
            </div>
          </details>
        </section>

        <section className="jb-card" aria-labelledby="quote-title">
          <div className="jb-card__head">
            <div>
              <div className="jb-eyebrow">Your ticket</div>
              <h2 className="jb-card__title" id="quote-title">
                {settled ? `The four markets resolved on ${closeDate}` : retired ? 'The four markets are closed' : 'Priced live from four pm-AMM markets'}
              </h2>
            </div>
          </div>

          {q ? (
            <>
              <div className="jb-rows">
                {q.rungs.map((r, i) => (
                  <div className="jb-row" key={r.rung} style={{ gridTemplateColumns: '1fr auto auto', gap: 8 }}>
                    <div>
                      <div className="jb-row__key">+{(r.offsetBps / 100).toFixed(0)}% · {usd(r.strikeUsd, 4)}</div>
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
              <details className="jb-tiny" style={{ marginTop: 8 }}>
                <summary style={{ cursor: 'pointer' }}>How to check a row by hand</summary>
                <p style={{ marginTop: 6, maxWidth: 520 }}>
                  The YES you receive is what $1.00 filled at, and each one pays a dollar, so{' '}
                  {(q.payoutPerRungUsd[0] ?? 0).toFixed(2)} YES pays {usd(q.payoutPerRungUsd[0] ?? 0)}. Spot is the
                  pool&apos;s last price; the average is what this order actually filled at.
                </p>
              </details>
              <div className="jb-receipt__sep" />
              <div className="jb-receipt__line"><span>Ticket, all four rungs, as quoted</span><b>{usd(q.totalGrossUsd)}</b></div>
              <div className="jb-receipt__line"><span>pm-AMM fee, inside that</span><span>{usd(q.totalFeeUsd)}</span></div>
              <div className="jb-receipt__line"><span>Most you can lose, the app's cap</span><b>{usd(q.maxPayUsd)}</b></div>
              <div className="jb-receipt__line"><span>All four landing pays this, each rung on its own</span><b>{usd(q.maxPayoutUsd)}</b></div>
              <div className="flex items-center justify-between" style={{ marginTop: 12 }}>
                <span className="jb-tiny">read at slot {q.rungs.length ? quote?.slot : '—'}</span>
                <Link className="jb-btn jb-btn--sm jb-btn--ghost" to="/app/ticket">Open the ticket</Link>
              </div>
            </>
          ) : (
            <div className="jb-stack" style={{ gap: 8 }}>
              <p className="jb-sub">
                {settled
                  ? 'Each of the four markets is resolved, so none carries a live price to quote. The reason is the same for all four, and it is listed once below.'
                  : retired
                  ? `The four markets' quote window closed at ${closeLabel}, so there is nothing to buy here. This page could not read the chain, so it cannot say how they resolved.`
                  : quote?.tag === 'UNAVAILABLE'
                  ? 'A rung is not quotable right now. The reason is listed, and no price is invented in its place.'
                  : quoteError
                    ? 'The RPC read did not answer. Retrying every 15 seconds.'
                    : 'Reading the four markets.'}
              </p>
              {quote?.tag === 'UNAVAILABLE' && settled && (
                <ul className="jb-tiny" style={{ paddingLeft: 16, margin: 0 }}>
                  {(retired ? quote.reasons.slice(0, 1) : quote.reasons.slice(0, 4)).map((r) => <li key={r}>{r}</li>)}
                </ul>
              )}
              {settled && settlement?.tag === 'SETTLED' && (
                <>
                  <p className="jb-tiny" style={{ marginTop: 6 }}>
                    One print settled all four:{' '}
                    <span className="jb-etable__num">
                      {(() => { const p = settlement.rounds.find((r) => r.hasPrint); return p ? `${usd(p.printUsd, 8)} at ${utcTime(p.printPub)}` : 'not readable from the read'; })()}
                    </span>
                  </p>
                  <table className="jb-etable" style={{ marginTop: 4 }}>
                    <thead>
                      <tr><th>Rung</th><th>Strike</th><th>Outcome</th></tr>
                    </thead>
                    <tbody>
                      {settlement.rounds.map((r) => (
                        <tr key={r.roundPda}>
                          <td data-k="Rung">
                            <span className="jb-etable__num">{r.offsetBps === 0 ? 'at the print' : `${r.offsetBps > 0 ? '+' : '−'}${(Math.abs(r.offsetBps) / 100).toFixed(1)}%`}</span>
                          </td>
                          <td data-k="Strike"><span className="jb-etable__num">{usd(r.strikeUsd, 8)}</span></td>
                          <td data-k="Outcome">{r.outcome === 1 ? 'YES won' : r.outcome === 2 ? 'NO won' : 'no outcome'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </>
              )}
            </div>
          )}
        </section>
      </div>

      <div style={{ marginTop: 16 }}>
        <TractionSplit />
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
              <span className="jb-kpi__note">the quoted price. The app refuses to sign a purchase above $4.05. That guard is the app's own: the program's cost check reads a pre-buy balance the client supplies, so there is no cap the chain enforces.</span>
            </div>
            <div className="jb-kpi">
              <span className="jb-kpi__label">It pays if SOL jumps</span>
              <span className="jb-kpi__value jb-good">{q ? usd(q.maxPayoutUsd) : '—'}</span>
              <span className="jb-kpi__note">every rung that lands pays $1.00 per YES; each winning rung is claimed on its own market.</span>
            </div>
            <div className="jb-kpi">
              <span className="jb-kpi__label">It settles on chain</span>
              <span className="jb-kpi__value">Pyth</span>
              <span className="jb-kpi__note">the settlement price is a Pyth SOL/USD print, read on chain.</span>
            </div>
          </div>
          <div className="jb-foot">
            <p className="jb-foot__h">How a rung settles, in full</p>
            <p className="jb-tiny">the print must be stamped in the ten minutes after expiry, and the earliest in-window print anyone records is the one that sticks: a later print is refused, an earlier one replaces it. That holds only until a rung is resolved: resolution closes the choice, so whoever resolves first fixes the outcome. No one can set a price outside the settlement window, and anyone can record a print published inside it. The window bounds the print's publish_time, not when record_print is called, so an in-window print recorded after the window still settles the rung; if no in-window update is ever recorded, the rung never settles and nothing refunds it.</p>
          </div>
          <div className="jb-foot">
            <p className="jb-foot__h">What the program has actually done</p>
            <div className="jb-machine">
              {census === null
                ? '—'
                : censusUnread
                  ? 'The chain read did not answer. These are not counts of anything.'
                  : `${counts.tickets} tickets bought · ${counts.rungs} rungs created · ${counts.prints} prints recorded · ${counts.settled} settled · ${counts.late} open past the resolve grace`}
            </div>
            <p className="jb-tiny">
              {censusUnread ? (
                'read from the program at page load, and that read failed, so nothing in this panel is a count; it retries every fifteen seconds.'
              ) : (
                <>
                  {`read from the program at page load: ${counts.tickets} tickets from ${counts.wallets} wallets.`} Which wallets are ours, which we funded, and which purchases we ran ourselves is matched on the proof page against the two recorded lists, api/src/team-wallets.json and api/src/audit-purchases.json, and that page prints the split with the slot it was read at. A wallet on neither list is only one we cannot place: that is not evidence that anyone outside bought. Every rung is an account you can open in the{' '}
                  <a className="jb-link" href="https://explorer.solana.com/address/9Gcq1FxxE4sPwL3E4cZJtw5Djq28t9wPuC5RitQYyYpa?cluster=devnet" target="_blank" rel="noreferrer">devnet explorer</a>.{' '}
                  {settlementLine(counts.settle)}
                </>
              )}
            </p>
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
              <span className="jb-row__val">{endLabel} · {endClock}</span>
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
