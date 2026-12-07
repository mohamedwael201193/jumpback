import { type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { motion, useReducedMotion } from 'framer-motion';
import SETTLED from '../public/settled-ladder.json';
import { FRIDAY } from '../chain/friday';

const usd = (n: number, d = 2) =>
  `$${n.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d })}`;

const hhmm = (iso: string) => {
  const d = new Date(iso);
  return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')} UTC`;
};

const settled = SETTLED as unknown as {
  ladderId: number;
  ladderPda: string;
  baseSolUsd: number;
  endIso: string;
  rounds: { offsetBps: number; strikeUsd: number; printUsd: number; outcome: number; resolvedAtIso: string }[];
};
const rounds = [...settled.rounds].sort((a, b) => a.offsetBps - b.offsetBps);
const settlePrint = rounds[0]?.printUsd ?? 0;

/** One figure, one source: the app and this page read the same ladder object. */
const ticketCost = FRIDAY.buyRawPerRung / 1e6 * FRIDAY.rungs.length;
const rungPct = (bps: number) => `${bps > 0 ? '+' : ''}${(bps / 100).toFixed(0)}%`;

/** Every section arrives on scroll. Reduced motion shows the final frame. */
function Reveal({ children, delay = 0 }: { children: ReactNode; delay?: number }) {
  const reduce = useReducedMotion();
  if (reduce) return <div>{children}</div>;
  return (
    <motion.div
      initial={{ opacity: 0, y: 22 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.35 }}
      transition={{ duration: 0.62, delay, ease: [0.16, 1.02, 0.3, 1] }}
    >
      {children}
    </motion.div>
  );
}

/** Our own diagram: the ladder, the strikes, and what each rung pays. */
function LadderDiagram() {
  const reduce = useReducedMotion();
  const W = 720;
  const H = 300;
  const padL = 58;
  const padR = 96;
  const base = FRIDAY.baseSolUsd;
  const top = Math.max(...FRIDAY.rungs.map((r) => r.strikeUsd));
  const lo = base - (top - base) * 0.06;
  const hi = top + (top - base) * 0.1;
  const y = (p: number) => H - 40 - ((p - lo) / (hi - lo)) * (H - 80);
  const x0 = padL;
  const x1 = W - padR;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="The Friday ladder: the base price and four strikes, each paying one dollar per YES if SOL prints above it at the close" style={{ width: '100%', height: 'auto' }}>
      <line x1={x0} y1={y(base)} x2={x1} y2={y(base)} stroke="#8a8271" strokeWidth="1" />
      <text x={x1 + 8} y={y(base) + 4} fontSize="11" fill="#5c5545" fontFamily="ui-monospace, monospace">
        base {usd(base, 2)}
      </text>
      {FRIDAY.rungs.map((r, i) => {
        const yy = y(r.strikeUsd);
        return (
          <g key={r.rung}>
            <motion.line
              x1={x0}
              y1={yy}
              x2={x1}
              y2={yy}
              stroke="#0c6b41"
              strokeWidth="1.25"
              strokeDasharray="5 4"
              initial={reduce ? undefined : ({ pathLength: 0 } as never)}
              whileInView={reduce ? undefined : ({ pathLength: 1 } as never)}
              viewport={{ once: true, amount: 0.4 }}
              transition={{ duration: 0.5, delay: 0.12 * i, ease: 'easeOut' }}
            />
            <text x={x1 + 8} y={yy + 4} fontSize="11" fill="#0c6b41" fontFamily="ui-monospace, monospace">
              {rungPct(r.offsetBps)} · {usd(r.strikeUsd, 2)}
            </text>
            <rect x={x0 - 26} y={yy - 7} width="18" height="14" fill="#15130d" opacity={0.06} />
            <text x={x0 - 30} y={yy + 4} fontSize="10" fill="#5c5545" textAnchor="end" fontFamily="ui-monospace, monospace">
              {i + 1}
            </text>
          </g>
        );
      })}
      <line x1={x0} y1={y(base)} x2={x0} y2={y(top)} stroke="#15130d" strokeWidth="1" opacity="0.25" />
      <text x={x0} y={H - 12} fontSize="11" fill="#5c5545" fontFamily="ui-monospace, monospace">
        one rung = one pm-AMM market · pays $1.00 per YES if SOL prints above its strike at the close
      </text>
    </svg>
  );
}

export default function Landing() {
  return (
    <div style={{ background: 'var(--paper)', color: 'var(--ink)', minHeight: '100vh' }}>
      <header
        className="jb-landing-head"
        style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          padding: '18px 26px', borderBottom: '1px solid rgba(21,19,13,0.12)',
          position: 'sticky', top: 0, background: 'var(--paper)', zIndex: 5,
        }}
      >
        <Link to="/" style={{ display: 'flex', alignItems: 'center', gap: 10, color: 'var(--ink)', textDecoration: 'none' }}>
          <img src="/mark.svg" alt="" width={24} height={24} />
          <span style={{ fontFamily: 'var(--font-mono)', fontSize: 13, letterSpacing: '0.14em' }}>JUMPBACK</span>
        </Link>
        <nav className="jb-landing-nav" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Link className="jb-btn jb-btn--sm jb-btn--ghost jb-landing-nav__secondary" to="/app/proof">Read the proof</Link>
          <Link className="jb-btn jb-btn--sm jb-btn--primary" to="/app">Open the app</Link>
        </nav>
      </header>

      <main style={{ maxWidth: 1180, margin: '0 auto', padding: '0 26px 0' }}>
        {/* 1 — the five-second screen */}
        <section style={{ padding: '56px 0 48px', maxWidth: 880 }}>
          <div className="jb-eyebrow">WEEKLY · DEVNET</div>
          <h1
            style={{
              fontFamily: 'var(--font-mono)', fontSize: 'clamp(34px, 6vw, 72px)', lineHeight: 0.92,
              letterSpacing: '-0.02em', margin: '14px 0 18px', fontWeight: 700,
            }}
          >
            Your pay lands Friday.<br />SOL may not wait.
          </h1>
          <p style={{ fontSize: 'clamp(17px, 2vw, 21px)', lineHeight: 1.45, color: 'var(--ink-2)', maxWidth: 700 }}>
            A weekly ticket on SOL: four strikes on the Friday ladder, bought with the pay you are waiting for.
            It costs {usd(ticketCost)} for four rungs and pays $1.00 for every YES that lands, so a single rung that finishes above its strike pays on its own.
          </p>
          <div style={{ display: 'flex', gap: 10, marginTop: 26, flexWrap: 'wrap' }}>
            <Link className="jb-btn jb-btn--primary" to="/app">
              Price this Friday&apos;s ladder <span className="jb-btn__arrow">→</span>
            </Link>
            <Link className="jb-btn" to="/app/proof">See what is on chain</Link>
          </div>
        </section>

        {/* 2 — the mechanism, on the page */}
        <Reveal>
          <section style={{ padding: '44px 0', borderTop: '1px solid rgba(21,19,13,0.12)' }}>
            <div className="jb-eyebrow">WHAT YOU ARE BUYING</div>
            <h2 style={{ fontFamily: 'var(--font-mono)', fontSize: 'clamp(24px, 3.4vw, 38px)', lineHeight: 1, letterSpacing: '-0.02em', margin: '12px 0 26px' }}>
              A strike, a price, and a print at the close.
            </h2>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 22 }}>
              {[
                ['A strike', 'Each rung is set at the open: SOL spot plus 3, 6, 9 or 12 percent. It never moves after that.'],
                ['A price', 'Each rung is its own pm-AMM market. You buy YES at the price that pool quotes, live, before you sign.'],
                ['A print', 'At the close a keeper records the first Pyth print after expiry, and only if it straddles expiry. Anything else is refused on chain.'],
              ].map(([t, d]) => (
                <div key={t}>
                  <div style={{ fontFamily: 'var(--font-mono)', fontSize: 15, marginBottom: 8 }}>{t}</div>
                  <p style={{ color: 'var(--ink-2)', lineHeight: 1.55, fontSize: 15 }}>{d}</p>
                </div>
              ))}
            </div>
          </section>
        </Reveal>

        {/* 3 — the diagram */}
        <Reveal>
          <section className="jb-card" style={{ padding: '22px 24px 18px' }} aria-labelledby="diagram-title">
            <div className="jb-eyebrow">THE LADDER, DRAWN</div>
            <h2 className="jb-card__title" id="diagram-title" style={{ fontSize: 20, margin: '8px 0 16px' }}>
              Four rungs above the price SOL opened at
            </h2>
            <LadderDiagram />
          </section>
        </Reveal>

        {/* 4 — the settled object */}
        <Reveal>
          <section style={{ padding: '52px 0 0' }}>
            <div className="jb-eyebrow">THE OBJECT</div>
            <h2 style={{ fontFamily: 'var(--font-mono)', fontSize: 'clamp(24px, 3.4vw, 38px)', lineHeight: 1, letterSpacing: '-0.02em', margin: '12px 0 10px' }}>
              A ladder that settled, printed at the size it happened.
            </h2>
            <p style={{ color: 'var(--ink-2)', maxWidth: 660, lineHeight: 1.55 }}>
              Four markets, one print, four outcomes written on chain. Base {usd(settled.baseSolUsd, 4)} at the open,
              closed {hhmm(settled.endIso)}, settled by the print at {usd(settlePrint, 4)}.
            </p>
          </section>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', marginTop: 20, border: '1px solid rgba(21,19,13,0.12)' }}>
            {rounds.map((r) => (
              <div key={r.offsetBps} style={{ padding: '18px 20px', borderRight: '1px solid rgba(21,19,13,0.08)' }}>
                <div className="jb-tiny" style={{ letterSpacing: '0.1em' }}>{rungPct(r.offsetBps)}</div>
                <div style={{ fontFamily: 'var(--font-mono)', fontSize: 24, marginTop: 6 }}>{usd(r.strikeUsd, 2)}</div>
                <div style={{ marginTop: 10, fontSize: 14, fontWeight: 600, color: r.outcome === 1 ? 'var(--yes)' : 'var(--no)' }}>
                  {r.outcome === 1 ? 'YES paid' : 'NO won'}
                </div>
                <div className="jb-tiny" style={{ marginTop: 4 }}>resolved {hhmm(r.resolvedAtIso)}</div>
              </div>
            ))}
          </div>
          <p className="jb-tiny" style={{ marginTop: 12, maxWidth: 780 }}>
            No ticket was held on this ladder: it is the first end-to-end run of the settlement rule, not a sale.
            The tickets that exist are on the open Friday ladder, and their prices are in the app. Ladder{' '}
            <a href={`https://solscan.io/account/${settled.ladderPda}?cluster=devnet`} style={{ color: 'var(--ink)', textDecoration: 'underline' }}>
              {settled.ladderPda.slice(0, 6)}…{settled.ladderPda.slice(-4)}
            </a>{' '}
            on devnet.
          </p>
        </Reveal>

        {/* 5 — the spine, and the honest half of it */}
        <Reveal>
          <section style={{ padding: '60px 0 0', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 40 }}>
            <div>
              <div className="jb-eyebrow">WHY A WEEK</div>
              <h2 style={{ fontFamily: 'var(--font-mono)', fontSize: 'clamp(22px, 3vw, 32px)', lineHeight: 1.02, letterSpacing: '-0.02em', marginTop: 12 }}>
                A week is the tenor where the curve does work for a person.
              </h2>
              <p style={{ color: 'var(--ink-2)', marginTop: 16, lineHeight: 1.55 }}>
                The pm-AMM&apos;s liquidity scales with the square root of the time left to expiry. On a weekly ladder
                that is the point: a ticket bought on Monday is cheap and thin, and by Friday the same rung has
                converged and the pool is tight. Hourly and daily markets never get to show that. A payday does.
              </p>
            </div>
            <div>
              <div className="jb-eyebrow">WHAT OURS HAS NOT DONE YET</div>
              <h2 style={{ fontFamily: 'var(--font-mono)', fontSize: 'clamp(20px, 2.6vw, 28px)', lineHeight: 1.05, letterSpacing: '-0.01em', marginTop: 12 }}>
                Every rung was seeded at parity, so nothing has converged.
              </h2>
              <p style={{ color: 'var(--ink-2)', marginTop: 16, lineHeight: 1.55 }}>
                The four markets on the live Friday ladder were created at the pm-AMM&apos;s default parity price. Trading
                has moved the near rung since: +3% quotes about 73.5% while the three far rungs still sit near 63.5%,
                because nothing has traded them yet. The near rung pricing higher than the far ones is the direction a
                ladder should go. What has not happened is a proper spread across all four, and that needs each market
                seeded at the model&apos;s probability, which is a program upgrade. Until then the app prints what the market
                actually charges and nothing else: no model column, no implied probability we have not measured.
              </p>
            </div>
          </section>
        </Reveal>

        {/* 6 — the numbers */}
        <Reveal>
          <section className="jb-card" style={{ marginTop: 60 }} aria-labelledby="numbers-title">
            <div className="jb-card__head">
              <div>
                <div className="jb-eyebrow">THE NUMBERS, AS THEY ARE</div>
                <h2 className="jb-card__title" id="numbers-title">Everything this project has done on devnet</h2>
              </div>
            </div>
            <div className="jb-rows">
              {[
                ['Ladders created', '10'],
                ['Rungs created', '41'],
                ['Tickets bought', '8'],
                ['Wallets that have bought', '2'],
                ['Wallets that have ever traded', '5'],
                ['Rounds resolved, inside one settled ladder', '4'],
                ['Rungs stranded by the print window', '33'],
                ['Wallets outside the team', '0'],
              ].map(([k, v]) => (
                <div className="jb-row" key={k} style={{ gridTemplateColumns: '1fr auto' }}>
                  <span className="jb-row__key">{k}</span>
                  <span className="jb-row__val">{v}</span>
                </div>
              ))}
            </div>
            <p className="jb-tiny" style={{ marginTop: 12 }}>
              Counted from the resolver program on devnet: getProgramAccounts on 9Gcq1Fxx…, accounts classified by byte
              length against the on-chain layouts. The zero is checkable rather than asserted: every address that has
              ever touched this program traces to one treasury funding transaction, 3nCVAo…, slot 530214754, and the
              five are the deployer, the creator and LP, the buyer, the settler and the cranker. Two of them have
              bought a ticket; all five are ours.
            </p>
          </section>
        </Reveal>

        <footer style={{ margin: '64px 0 0', padding: '22px 0 46px', borderTop: '1px solid rgba(21,19,13,0.12)', display: 'flex', gap: 20, flexWrap: 'wrap', alignItems: 'center' }}>
          <span className="jb-tiny">Devnet only</span>
          <a className="jb-tiny" href="https://github.com/mohamedwael201193/jumpback" style={{ color: 'var(--ink)' }}>Public repo</a>
          <Link className="jb-tiny" to="/app" style={{ color: 'var(--ink)' }}>The app</Link>
          <Link className="jb-tiny" to="/app/proof" style={{ color: 'var(--ink)' }}>Proof</Link>
          <Link className="jb-tiny" to="/app/activity" style={{ color: 'var(--ink)' }}>Activity</Link>
          <a className="jb-tiny" href="https://github.com/mohamedwael201193/jumpback/blob/main/NOTICE" target="_blank" rel="noreferrer" style={{ color: 'var(--ink)' }}>
            Licences
          </a>
        </footer>
      </main>
    </div>
  );
}
