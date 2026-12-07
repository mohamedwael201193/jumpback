// Routes (compliance F-01): /app, /ticket/:id, /verify, /how — real content
// from the live API / recorded snapshot, no mock data. History-API router
// lives in App.tsx; these pages are plain components. Every in-app link
// uses go() (live.ts) — same-document, instant, no loading state.
import { useEffect, useState } from 'react';
import { SNAP, LivePrice, fetchLivePrice, recordedPrice, fmtTime, fmtUsd, go, DEMO_OFFSETS } from './live';
import TRACTION from '../public/pmamm-traction.json';
import './app.css';
import { LogoMark } from './components/figures';
import { Receipt } from './components/Receipt';
import { CopyHash } from './components/CopyHash';
import { Quoter } from './components/Quoter';
import LiveChart from './components/LiveChart';
import { AppShell } from './components/AppShell';
import { JourneyStepper } from './components/JourneyStepper';
import { FridayBuy } from './components/FridayBuy';
import {
  StatusTimeline, TransparencyPanel, ProofVerdicts, RulesLocked, fmtSignedUsd,
  TrustStory, FailureModes, PerpComparison, FeeDisclosure, FaucetPanel, HonestFAQ, SourcesStrip, NotCoinFlip,
} from './components/steal';

export function SiteNav() {
  return (
    <nav className="jb-nav" aria-label="Sections">
      <div className="jb-nav__in">
        <a className="jb-nav__brand" href="/" onClick={(e) => { e.preventDefault(); go('/'); }}><LogoMark size={28} /> Jumpback</a>
        <div className="jb-nav__links">
          <a href="/how" onClick={(e) => { e.preventDefault(); go('/how'); }}>How</a>
          <a href="/#live" onClick={(e) => { e.preventDefault(); go('/#live'); }}>Live</a>
          <a href="/verify" onClick={(e) => { e.preventDefault(); go('/verify'); }}>Verify</a>
          <a href="/ticket/demo" onClick={(e) => { e.preventDefault(); go('/ticket/demo'); }}>Ticket</a>
          <a className="jb-btn jb-btn--primary jb-nav__cta" href="/app" onClick={(e) => { e.preventDefault(); go('/app'); }}>Buy a ticket</a>
        </div>
        <span className="jb-tag jb-tag--live">DEVNET</span>
      </div>
    </nav>
  );
}

function PageShell({ children, title }: { children: React.ReactNode; title: string }) {
  return (
    <div className="jb-route">
      <SiteNav />
      <main className="wrap" style={{ paddingTop: 32, paddingBottom: 64 }}>
        <h1 className="jb-h2" style={{ marginTop: 0 }}>{title}</h1>
        {children}
      </main>
      <footer className="jb-footer">
        <div className="wrap">
          <span>Jumpback — design prototype · <b>Devnet only</b> · test money only, not financial advice.</span>
          <span><a href="https://github.com/mohamedwael201193/jumpback" target="_blank" rel="noreferrer">Public repo ↗</a></span>
        </div>
      </footer>
    </div>
  );
}

// ------------------------------------------------------------------- /app
/** Next Monday strictly after `from` (weekly ladder opens Monday) + the
 * Friday 20:00 UTC end of that week — same rule as the landing strip
 * (steal.tsx nextMonday/fridayEnd); computed live so the card never goes
 * stale. Formatted "Mon 14 Dec 2026" (no weekday doubling). */
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function nextMonday(from: Date): Date {
  const d = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate()));
  const add = ((8 - d.getUTCDay()) % 7) || 7;
  d.setUTCDate(d.getUTCDate() + add);
  return d;
}
function fmtDayUTC(d: Date): string {
  const wd = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getUTCDay()];
  return `${wd} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

export function AppPage() {
  const [live, setLive] = useState<LivePrice>(() => recordedPrice());
  useEffect(() => {
    const ac = new AbortController();
    fetchLivePrice(ac.signal).then(setLive).catch(() => { /* stays RECORDED */ });
    return () => ac.abort();
  }, []);
  // The figures are the recorded run's, re-derived from the snapshot the
  // page already reads — no new claim. The live price upgrades in place.
  const claimsPaid = SNAP.rungs.reduce((a, r) => a + r.claimMusdc, 0);
  const monday = nextMonday(new Date());
  const friday = new Date(Date.UTC(monday.getUTCFullYear(), monday.getUTCMonth(), monday.getUTCDate() + 4, 20, 0, 0));
  // Activity, newest first (slot order: upgrade, claims, resolves, buys, ladder).
  const activity: { what: string; result: string; sig: string }[] = [
    { what: 'Ladder created', result: `Ladder PDA · S0 $${SNAP.ladder.baseSolUsd.toFixed(8)} · end ${fmtTime(SNAP.ladder.endTs)}`, sig: SNAP.ladderTx },
    ...SNAP.buys.map((b) => ({ what: `Buy rungs ${b.rungs}`, result: `${b.cu.toLocaleString('en-US')} CU · 2 legs, one tx`, sig: b.tx })),
    ...SNAP.rungs.map((r) => ({ what: `Resolve rung ${r.rung}`, result: `Resolved ${r.outcome} from the stored print`, sig: r.resolveTx })),
    ...SNAP.rungs.map((r) => ({ what: `Claim rung ${r.rung}`, result: r.claimMusdc > 0 ? `Paid ${fmtSignedUsd(r.claimMusdc)}, 1:1` : 'No payout — rung did not land', sig: r.claimTx })),
    { what: 'Program upgraded (SBPF v3)', result: 'New build 3d543a8a… · 110,904 B', sig: SNAP.upgradeTxV3 },
  ].reverse();
  return (
    <AppShell liveTag={live.tag}>
      <section id="jb-app-overview" className="jb-app-section">
        <div className="jb-app-head">
          <h1>Overview</h1>
          <span className="jb-tag jb-tag--demo">DEVNET</span>
          <span className={`jb-tag ${live.tag === 'LIVE' ? 'jb-tag--live' : 'jb-tag--recorded'}`}>
            {live.tag === 'LIVE' ? `LIVE SOL $${live.priceUsd.toFixed(4)}` : 'RECORDED'}
          </span>
        </div>
        <div id="jb-app-journey" className="jb-app-section">
          <JourneyStepper />
        </div>
      </section>

      <section id="jb-app-chart" className="jb-app-section" aria-label="Live chart">
        <div className="jb-app-chartcard">
          <div className="jb-app-chartcard__head">
            <h2>The ladder, live</h2>
            <span>Real Pyth prints · the demo run&rsquo;s own strikes · settlement print marked</span>
          </div>
          <LiveChart />
        </div>
      </section>

      <section className="jb-app-section" aria-label="Key figures">
        <div className="jb-app-kpis">
          <div className="jb-app-kpi">
            <span className="jb-app-kpi__value">${live.priceUsd.toFixed(4)}</span>
            <span className="jb-app-kpi__label">Live SOL (Pyth)</span>
            <span className="jb-app-kpi__sub">pub {live.publishTime} · {live.tag}</span>
          </div>
          <div className="jb-app-kpi">
            <span className="jb-app-kpi__value">${SNAP.ladder.baseSolUsd.toFixed(4)}</span>
            <span className="jb-app-kpi__label">S0 — recorded ladder base</span>
            <span className="jb-app-kpi__sub">raw {SNAP.ladder.baseSolRaw}</span>
          </div>
          <div className="jb-app-kpi">
            <span className="jb-app-kpi__value">${SNAP.settlingPrint.priceUsd.toFixed(4)}</span>
            <span className="jb-app-kpi__label">Settling print — recorded</span>
            <span className="jb-app-kpi__sub">pub {SNAP.settlingPrint.publishTime} · 2 of 4 rungs landed</span>
          </div>
          <div className="jb-app-kpi">
            <span className="jb-app-kpi__value">{fmtSignedUsd(claimsPaid)}</span>
            <span className="jb-app-kpi__label">Claims paid — recorded ticket</span>
            <span className="jb-app-kpi__sub">buyer net {fmtSignedUsd(SNAP.buyerNetMusdc)} · rungs 3–4 paid $0</span>
          </div>
          <div className="jb-app-kpi">
            <span className="jb-app-kpi__value jb-app-kpi__value--text"><span className="jb-nowrap">{fmtDayUTC(monday)}</span></span>
            <span className="jb-app-kpi__label">Next ladder opens</span>
            <span className="jb-app-kpi__sub">ends <span className="jb-nowrap">{fmtDayUTC(friday)}</span> 20:00 UTC</span>
          </div>
        </div>
      </section>

      <section id="jb-app-buy" className="jb-app-section" aria-label="Buy the Friday ladder">
        <h2>Buy the ticket</h2>
        <p>The Friday ladder is open now — the recorded ticket above is settled history. This is the live one.</p>
        <FridayBuy />
      </section>

      <section id="jb-app-activity" className="jb-app-section" aria-label="Activity">
        <h2>Activity</h2>
        <p>Newest first — every row is a real devnet transaction from the recorded run.</p>
        <div className="jb-app-activity">
          <table>
            <thead><tr><th>What</th><th>Result</th><th>Transaction</th></tr></thead>
            <tbody>
              {activity.map((row) => (
                <tr key={row.sig}>
                  <td><b>{row.what}</b></td>
                  <td>{row.result}</td>
                  <td><CopyHash sig={row.sig} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="jb-app-foot">
          Program <CopyHash sig={SNAP.program.id} kind="addr" /> · live hash{' '}
          <span className="jb-mono">3d543a8a…</span> (re-frozen 2026-12-07 13:02 UTC)
        </p>
      </section>

      <section id="jb-app-receipt" className="jb-app-section jb-app-receipt" aria-label="Latest ticket receipt">
        <h2>Latest ticket — the receipt</h2>
        <p>The recorded demo ticket, settled and collected. Your Friday ticket prints its own receipt when it is created.</p>
        <Receipt />
        <div className="jb-app-receipt__actions">
          <a className="jb-btn jb-btn--secondary" href="/ticket/demo" onClick={(e) => { e.preventDefault(); go('/ticket/demo'); }}>Open the ticket →</a>{' '}
          <a className="jb-btn jb-btn--secondary" href="/verify" onClick={(e) => { e.preventDefault(); go('/verify'); }}>Verify every row →</a>
        </div>
      </section>
    </AppShell>
  );
}

// ---------------------------------------------------------- /ticket/:id
export function TicketPage({ id }: { id: string }) {
  const isDemo = id === 'demo';
  return (
    <PageShell title={isDemo ? 'Ticket — the recorded demo ticket' : `Ticket — ${id}`}>
      <p className="jb-lede">
        {isDemo
          ? 'The one ticket ever sold: 4 rungs, 2 buy transactions, settled and collected. Every row below is from the recorded run — nothing here is a quote for a ticket you can buy today.'
          : 'Unknown ticket id — the only ticket on record is the demo ticket.'}
      </p>
      {!isDemo && (
        <p><a className="jb-btn jb-btn--primary" href="/ticket/demo" onClick={(e) => { e.preventDefault(); go('/ticket/demo'); }}>Open the demo ticket →</a></p>
      )}
      {isDemo && (
        <>
          {/* F-07 second face: the holder planning to sell into a pump. */}
          <p className="jb-lede">
            Planning to sell some SOL into a pump anyway? Get paid now for the jump you'd sell into.
          </p>
          <StatusTimeline compact />
          <table className="jb-steal-table">
            <thead><tr><th>Rung</th><th>Demo offset</th><th>Strike</th><th>Outcome</th><th>Claim</th><th>Pool price paid</th></tr></thead>
            <tbody>
              {SNAP.rungs.map((r) => {
                const buyYes = Number(r.buyYesActualRaw) / 1e6;
                return (
                  <tr key={r.rung}>
                    <td><b>R{r.rung}</b></td>
                    <td className="jb-mono">{DEMO_OFFSETS[r.rung - 1]}</td>
                    <td className="jb-mono">${r.strikeUsd.toFixed(4)}</td>
                    <td>{r.outcome}</td>
                    <td>{r.claimMusdc > 0 ? <b>{fmtSignedUsd(r.claimMusdc, 3)}</b> : '$0'}</td>
                    <td className="jb-mono">$0.98 net bought {buyYes.toFixed(6)} YES</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div className="jb-transparency__rows" style={{ marginTop: 24 }}>
            {/* F-04 — live quoter (B7, verbatim integration): replaces the
                "Recorded quote" row, which said no live quoter exists. */}
            <Quoter />
            <div><b>Worst case — recorded ticket: $4.00</b><span>For the whole recorded ticket — the most the buyer could lose. $7.14 is the quote for a $100 planned buy (3 YES per rung, recorded quote — computed from the recorded buyYesRaw, which understates the YES actually received); $4.00 is the recorded ticket's actual worst case (4 × $1.00). The worked example elsewhere on this site is a $2.40 ticket — worst case $2.40.</span></div>
            <div><b>Holder</b><span>Buyer <CopyHash sig={SNAP.buyer} kind="addr" /> (team wallet — the only buyer so far; 0 independent testers).</span></div>
            <div><b>Buys</b><span>Two transactions, 911,693 CU (rungs 1+2) + 912,644 CU (rungs 3+4) = 1,824,337 CU total. <CopyHash sig={SNAP.buys[0].tx} /> · <CopyHash sig={SNAP.buys[1].tx} /></span></div>
          </div>
          <h2 className="jb-h2" style={{ fontSize: 28, marginTop: 40 }}>The receipt</h2>
          <Receipt />
        </>
      )}
    </PageShell>
  );
}

// ---------------------------------------------------------------- /verify
export function VerifyPage() {
  const negatives = SNAP.negatives;
  // H-9/H-10: every count on this page is recomputed from the data files,
  // never a hardcoded total. txRows lists the transactions the snapshot
  // names directly; the recompute fold below re-derives the strip's headline
  // counts from the traction file's per-market rows.
  const txRows: { step: string; sig: string; result: string }[] = [
    { step: 'Ladder created', sig: SNAP.ladderTx, result: `Ladder PDA · S0 $61.27072737 · end ${SNAP.ladder.endTs}` },
    ...SNAP.buys.map((b) => ({ step: `Buy rungs ${b.rungs}`, sig: b.tx, result: `${b.cu.toLocaleString('en-US')} CU · 2 legs, one tx` })),
    ...SNAP.rungs.map((r) => ({ step: `Resolve rung ${r.rung}`, sig: r.resolveTx, result: `Resolved ${r.outcome} from the stored print` })),
    ...SNAP.rungs.map((r) => ({ step: `Claim rung ${r.rung}`, sig: r.claimTx, result: r.claimMusdc > 0 ? `Paid ${fmtSignedUsd(r.claimMusdc, 3)}, 1:1` : 'No payout — rung did not land' })),
    { step: 'Program upgraded (SBPF v3)', sig: SNAP.upgradeTxV3, result: 'New build 3d543a8a… · 110,904 B' },
    { step: 'Strict rule proven (Custom 27)', sig: SNAP.custom27Tx, result: 'A print that does not straddle end was refused' },
    ...negatives.map((n) => ({ step: n.label, sig: n.tx, result: `Rejected as designed · ${n.code}` })),
  ];
  const allTrades = TRACTION.ticketMarkets.flatMap((m) => m.trades);
  const distinctTradeSigs = new Set(allTrades.map((t) => t.sig));
  const kindCount = (k: string) => allTrades.filter((t) => t.kind === k).length;
  const resolveRows = allTrades.filter((t) => t.kind === 'resolve');
  const resolvesSucceeded = resolveRows.filter((t) => !t.err).length;
  const resolvesFailed = resolveRows.filter((t) => t.err).length;
  const swaps = allTrades.filter((t) => t.kind === 'swap');
  const netSwapVol = swaps.reduce((a, t) => a + t.vaultDeltaMusdc, 0);
  const grossVol = TRACTION.ticketMarkets.reduce((a, m) => a + m.volumeGrossMusdc, 0);
  const claimsPaid = SNAP.rungs.reduce((a, r) => a + r.claimMusdc, 0);
  const namedSigs = new Set<string>([...txRows.map((r) => r.sig), ...TRACTION.ticketMarkets.map((m) => m.createRoundTx), ...allTrades.map((t) => t.sig)]);
  return (
    <PageShell title="Verify — don't take our word for it">
      <p className="jb-lede">
        Summary first: the program hash is live (<span className="jb-mono">3d543a8a…</span>, re-frozen 2026-12-07
        13:02 UTC — the pre-upgrade hash <span className="jb-mono">ea78c612…</span> is dead); {SNAP.txCounts.total} transactions on
        devnet ({SNAP.txCounts.evidenceRows} evidence rows + {SNAP.txCounts.namedExtras} named extras + {SNAP.txCounts.furtherProgramSig} further program invocations + {SNAP.txCounts.sweepSig} sweep) — the union of the evidence file and all {SNAP.txCounts.programSigTotal} ticket-program signatures, counted {SNAP.txCounts.asOf} (newest program signature slot {SNAP.txCounts.asOfSlot.toLocaleString('en-US')}); 4 rungs, 2 landed / 2 did not; claims +$1.707340 /
        +$1.707574; swaps 911,693 / 912,644 CU. The folds below let you recompute each claim yourself.
      </p>
      <StatusTimeline compact />
      <details className="jb-fold" open>
        <summary><b>Program hash — recompute it</b></summary>
        <p>
          The shipped program is <CopyHash sig={SNAP.program.id} kind="addr" />. Its build hash is{' '}
          <span className="jb-mono">3d543a8a47c62949e46817a8f91fc607af0944249a3abfb0eeaf519d3b6c7a25</span> (110,904 B,
          SBPF v3). Recompute: <span className="jb-mono">sha256sum</span> the .so in the public repo release and
          compare — the hash must match exactly. Upgrade tx <CopyHash sig={SNAP.upgradeTxV3} /> (slot{' '}
          {SNAP.upgradeTxV3Slot.toLocaleString('en-US')}). The previous build{' '}
          <span className="jb-mono">ea78c612…</span> (96,080 B) is superseded — any page showing it is stale.
        </p>
      </details>
      <details className="jb-fold">
        <summary><b>Strikes — recompute them</b></summary>
        <RulesLocked />
      </details>
      <details className="jb-fold">
        <summary><b>Solvency — the money in, the money out</b></summary>
        <p>
          Buyer paid $4.00 gross ($3.92 net + $0.08 fee). Claims paid $3.415 (rungs 1–2). Buyer net −$0.585.
          The pools held the $4.00; the claims came out of the pools, 1:1, on-chain — see the claim txs below.
          The stuck upgrade-run ladder is the exception: $8 of LP seed + $4 of buys stranded, unresolved —
          ladder <CopyHash sig={SNAP.stuckLadder.account} kind="addr" /> (S0 $61.97595708, end{' '}
          {fmtTime(SNAP.stuckLadder.endTs)}). Recovery not tested.
        </p>
      </details>
      <details className="jb-fold">
        <summary><b>Headline counts — recomputed from the data files</b></summary>
        <p>
          The landing strip's headline counts, re-derived here from the traction file's per-market rows —
          not from the strip's own rolled-up fields. The strip reads the same files; this fold shows the
          working, so the "Counted from chain" link verifies what the strip claims.
        </p>
        <table className="jb-proof-table">
          <thead><tr><th>Count</th><th>Recomputed</th><th>How</th></tr></thead>
          <tbody>
            <tr><td>Market txs</td><td><b>{allTrades.length} entries · {distinctTradeSigs.size} distinct</b></td><td>Per-rung trade lists sum to {allTrades.length} entries; the 2 buy txs each appear under 2 rungs, so distinct signatures are {distinctTradeSigs.size}. Kinds: {kindCount('swap')} swaps · {kindCount('claim')} claims · {kindCount('resolve')} resolve attempts — {resolvesSucceeded} succeeded, {resolvesFailed} failed (6008) · {kindCount('deposit')} deposits · {kindCount('other')} other.</td></tr>
            <tr><td>Ticket sold</td><td><b>1</b></td><td>{SNAP.buys.length} buy txs covering {SNAP.rungs.length} rungs of one ladder — one ticket, not {SNAP.buys.length} buys.</td></tr>
            <tr><td>Independent testers</td><td><b>{TRACTION.traction.usersIndependent}</b></td><td>Distinct wallets: 1 team wallet (the buyer — the only receipt wallet) and {TRACTION.traction.usersIndependent} others. The /stats count at capture: independentTesters.distinctWallets {TRACTION.traction.usersIndependent}.</td></tr>
            <tr><td>Swaps</td><td><b>{swaps.length}</b></td><td>Trade rows with kind "swap" — one per rung.</td></tr>
            <tr><td>Gross volume</td><td><b>{fmtUsd(grossVol)}</b></td><td>Per-rung gross buyer spend sums to {fmtUsd(grossVol)} (4 × $1.00). Net vault receipts on the swaps are {fmtUsd(netSwapVol)}; {fmtUsd(netSwapVol)} ÷ 0.98 (2% fee) = {fmtUsd(grossVol)} — same answer both ways. The rolled-up field agrees: {fmtUsd(TRACTION.traction.volumeTicketMusdc)}.</td></tr>
            <tr><td>Fees</td><td><b>{fmtUsd(grossVol * 0.02)}</b></td><td>2% of gross {fmtUsd(grossVol)}. The rolled-up field agrees: {fmtUsd(TRACTION.traction.feesTicketMusdcAt2pct)}.</td></tr>
            <tr><td>Claims paid</td><td><b>{fmtUsd(claimsPaid, 3)}</b></td><td>Rung claims sum to {fmtUsd(claimsPaid, 3)} (rungs 1–2 landed).</td></tr>
          </tbody>
        </table>
      </details>
      <details className="jb-fold" open>
        <summary><b>Transactions — {txRows.length} listed here, of {SNAP.txCounts.total} distinct in total, with copy buttons</b></summary>
        <p>
          This fold lists the {txRows.length} transactions the snapshot names directly (ladder, buys,
          resolves, claims, upgrade, Custom-27 proof, refusals). The snapshot + traction files between
          them name {namedSigs.size} distinct signatures; the other {SNAP.txCounts.total - namedSigs.size} are
          the evidence-only signatures in TICKET-EVIDENCE.md §5 and the program signatures listed in the
          snapshot data (txCounts.furtherProgramSigs, txCounts.v3RunAggregateSigs, txCounts.stagingTx,
          txCounts.sweepTx, plus ticketTx / maxCostTx / tokensMissingTx) — every member of the {SNAP.txCounts.total} is named in this fold, in §5, or in the snapshot file. The {SNAP.txCounts.total} total
          re-derives as: {SNAP.txCounts.note}
        </p>
        <table className="jb-proof-table jb-proof-table--stack">
          <thead><tr><th>Step</th><th>Transaction</th><th>Result</th></tr></thead>
          <tbody>
            {txRows.map((row) => (
              <tr key={row.sig}><td>{row.step}</td><td><CopyHash sig={row.sig} /></td><td>{row.result}</td></tr>
            ))}
          </tbody>
        </table>
      </details>
      <div style={{ marginTop: 32 }}>
        <ProofVerdicts />
      </div>
    </PageShell>
  );
}

// ------------------------------------------------------------------ /how
export function HowPage() {
  const [live, setLive] = useState<LivePrice>(() => recordedPrice());
  useEffect(() => {
    const ac = new AbortController();
    fetchLivePrice(ac.signal).then(setLive).catch(() => { /* stays RECORDED */ });
    return () => ac.abort();
  }, []);
  return (
    <div className="jb-route">
      <SiteNav />
      <main className="wrap" style={{ paddingTop: 32, paddingBottom: 64 }}>
        <h1 className="jb-h2" style={{ marginTop: 0 }}>How it works — the math, the limits, the failures</h1>
        <p className="jb-lede">
          Everything, before the button — the recorded ticket rung by rung, the trust story, the failure modes,
          the perp comparison, the fees, the faucets, the honest answers, the sources. Live SOL is{' '}
          ${live.priceUsd.toFixed(4)} ({live.tag}).
        </p>
        <NotCoinFlip />
        <TransparencyPanel />
        <TrustStory />
        <FailureModes />
        <PerpComparison livePriceUsd={live.priceUsd} />
        <FeeDisclosure />
        <FaucetPanel />
        <HonestFAQ />
        <SourcesStrip />
        <p style={{ marginTop: 24 }}>
          <a className="jb-btn jb-btn--primary" href="/app" onClick={(e) => { e.preventDefault(); go('/app'); }}>Open the app →</a>{' '}
          <a className="jb-btn jb-btn--secondary" href="/verify" onClick={(e) => { e.preventDefault(); go('/verify'); }}>Verify every row →</a>
        </p>
      </main>
      <footer className="jb-footer">
        <div className="wrap">
          <span>Jumpback — design prototype · <b>Devnet only</b> · test money only, not financial advice.</span>
          <span><a href="https://github.com/mohamedwael201193/jumpback" target="_blank" rel="noreferrer">Public repo ↗</a></span>
        </div>
      </footer>
    </div>
  );
}
