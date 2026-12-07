// Steal-list P0 components (research: ~/workspace/jumpback-build/research/
// steal-list.md — 15 site P0s; P0-16 is SUBMISSION TEXT ONLY and is NOT in
// this file, the repo, or the site). No source name from that file appears
// anywhere here, in the UI, or in any commit. Every number comes from the
// recorded snapshot (public/snapshot.json) or the committed traction file
// (public/pmamm-traction.json), or is computed live in the browser from them.
// Where a P0 needs a live value the prototype cannot read (a live pool quote,
// a live YES price), the component says so plainly and shows the recorded
// run instead — never a made-up number.
import { useEffect, useState } from 'react';
import { SNAP, shortHash, txUrl, fmtTime, fmtUsd, go } from '../live';
import { CopyHash } from './CopyHash';
import { Quoter } from './Quoter';
import tractionRaw from '../../public/pmamm-traction.json';

/** Money formatting — the single formatter for this file (adversarial N-2).
 * `fmtUsd` (live.ts, shared) adds the "$" exactly once; values here are
 * PLAIN numbers with no "$" baked in. Root cause of the double-dollar typo:
 * a literal "$" followed by an interpolation brace, written as JSX TEXT,
 * renders two dollar signs — JSX treats the "$" before "{" as literal text,
 * so the literal "$" plus the value's "$" double up.
 * Never write a literal "$" directly before an interpolation in JSX text;
 * format through fmtSignedUsd / fmtUsd inside a JSX expression instead.
 * B5: pages.tsx call sites should use these same two helpers. */
export function fmtSignedUsd(n: number, decimals = 3): string {
  return `${n < 0 ? '−' : '+'}${fmtUsd(Math.abs(n), decimals)}`;
}

/** BUILD-PLAN §7 MODEL probabilities at 75% vol, per rung — MODEL estimates,
 * labelled as such wherever shown, never live odds and never derived from
 * the flat pool prices ($0.5740/$0.5739/$0.5738/$0.5736 per YES actually
 * received — H-28). */
export const MODEL_PROBS_75 = [0.368, 0.27, 0.189, 0.127];

/** H-18 — the working wallet holding the test mUSDC supply. ADDRESS ONLY
 * (public). Verified live via devnet RPC 2026-12-07: 150 mUSDC
 * (150,000,000 raw, 6 decimals) in token account
 * 7Xcst7snbjy2K7v78nfGqzyHNVYfgRTa4w7pUB1QU4ta, slot 530,424,349.
 * No key material is stored, printed, or committed anywhere. */
const MUSDC_WORKING_WALLET = 'EfKnv8WmQf4Fsaqf8UXXzVFLeHipJUmkoUXZoyW6Ev4T';
const MUSDC_WORKING_TOKEN_ACCOUNT = '7Xcst7snbjy2K7v78nfGqzyHNVYfgRTa4w7pUB1QU4ta';

interface TractionData {
  capturedAt: string; network: string; rpcSlot: number;
  traction: {
    usersTeam: number; usersIndependent: number; usersTotal: number;
    tradesTicketMarkets: number; swapsTicketMarkets: number;
    volumeTicketMusdc: number; volumeNetTicketMusdc: number; distinctTxTicketMarkets: number;
    seedTicketMusdc: number; feesTicketMusdcAt2pct: number;
    tradesAllMarkets: number; swapsAllMarkets: number;
    volumeAllMusdc: number; feesAllMusdcAt2pct: number;
  };
  ticketMarkets: { rung: number; address: string; createRoundTx: string; volumeMusdc: number; seedMusdc: number; claimedMusdc: number; feeMusdcAt2pct: number; swapCount: number; tradeCount: number }[];
  composerMarket: { address: string; volumeMusdc: number; seedMusdc: number; swapCount: number; tradeCount: number };
}
const TRACTION = tractionRaw as unknown as TractionData;
const T = TRACTION.traction;

// ------------------------------------------------------------------ helpers
/** Local tag — same classes as the landing's Tag (App.tsx owns that one). */
function STag({ kind, children }: { kind: 'live' | 'recorded' | 'demo' | 'example' | 'gap'; children: React.ReactNode }) {
  const cls = kind === 'live' ? 'jb-tag jb-tag--live'
    : kind === 'example' ? 'jb-tag jb-tag--example'
    : kind === 'demo' ? 'jb-tag jb-tag--illustration'
    : 'jb-tag jb-tag--recorded';
  return <span className={cls}>{children}</span>;
}

/** Tick once a second — the countdowns and "quoted … ago" lines are live. */
function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
  return now;
}

function fmtCountdown(ms: number): string {
  if (ms <= 0) return '0s';
  const s = Math.floor(ms / 1000);
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  return `${d}d ${h}h ${m}m ${ss}s`;
}

/** Live countdown — its own component with its own 1 s tick, so the tick
    re-renders ONLY this span, never the panel/strip around it (a tick that
    re-rendered the whole transparency table every second cost ~6 fps on the
    throttled-mobile scroll test: 49.1 → 42.9 fps, 5 → 13 long frames). */
function Countdown({ target, style }: { target: Date; style?: React.CSSProperties }) {
  const now = useNow();
  return <span className="jb-mono" style={style}>{fmtCountdown(target.getTime() - now)}</span>;
}

const explorerAddr = (a: string) => `https://explorer.solana.com/address/${a}?cluster=devnet`;

/** Recorded ticket, per rung: what the buyer paid in, the 2% fee, the max. */
const PER_RUNG = TRACTION.ticketMarkets.map((m) => ({
  rung: m.rung, volume: m.volumeMusdc, fee: m.feeMusdcAt2pct,
  max: m.volumeMusdc + m.feeMusdcAt2pct,
}));
const COLLECTED = SNAP.rungs.reduce((a, r) => a + Math.max(0, r.claimMusdc), 0);
/** Whole-ticket money, computed from the per-rung rows (H-1): gross buyer
 * spend $4.00 = $3.92 net + $0.08 fee (2% of gross). */
const TOTAL_NET = PER_RUNG.reduce((a, p) => a + p.volume, 0);
const TOTAL_FEE = PER_RUNG.reduce((a, p) => a + p.fee, 0);
const TOTAL_GROSS = TOTAL_NET + TOTAL_FEE;

// ------------------------------------------------------- P0-1 traction strip
/**
 * P0-1 — Live traction strip on the landing, directly under the hero. ONE
 * scope — ticket markets only (honesty H-1) — and ONE money scale, $ (A-4).
 * "26 trades" is relabelled honestly as 24 DISTINCT market txs (honesty
 * H-2/H-21: 26 counts per-rung ENTRIES across the 4 rung lists — the two buy
 * txs each appear in two lists — so the headline is the distinct count, with
 * the 26-entry double-count disclosed, not hidden). "Ticket buys" counts
 * TICKETS — the live total is 15 (honesty H-31, re-frozen 2026-12-07 20:46 UTC:
 * 15 ticket creations on chain — 1 on the v3-run ladder, 6 on short ladders, 8 on the Friday ladder —
 * from 3 buyer wallets), not the recorded run's 1. The recorded demo run is a separate ticket-equivalent
 * (4 rungs, 2 buy txs, $4.00 gross, no ticket PDA — its buys were direct pm-AMM swaps, so it is not
 * one of the 15 creations); its money is re-derived on /verify, not added to the strip total.
 * Volume is GROSS buyer spend $60.00 = $58.80 net + $1.20 fee (2% of gross) — the recorded demo run's own
 * $4.00 = $3.92 net + $0.08 fee is re-derived on /verify. Static final
 * values only — no count-up animation anywhere in this file (adversarial
 * N-3): a KPI that climbs from $0 prints false proof numbers on first
 * paint. Buyer wallets are counted, never classified (honesty H-31: wallet
 * class is not determinable from chain alone — the count is "3 buyer
 * wallets"); independent testers read 0 — the gap,
 * shown, not hidden. Source: the live chain count, re-frozen 2026-12-07
 * 20:46 UTC (program sigs 2,705; 15 ticket creations) + the committed
 * on-chain count (public/pmamm-traction.json, captured 2026-12-07 05:31
 * UTC, slot 530357965) for the recorded-run cells — the same numbers as
 * the big-number strip below and the stats the API serves.
 */
export function TractionStrip() {
  return (
    <div className="jb-traction" aria-label="Live traction, counted from chain">
      <div className="jb-traction__head">
        <b>Traction — counted from chain</b>
        <STag kind="live">DEVNET</STag>
        <STag kind="recorded">RE-FROZEN 2026-12-07 20:46 UTC</STag>
        <span className="jb-traction__src">
          Live chain totals. The recorded demo run — 1 ticket, $4.00 — is re-derived on /verify.{' '}
          <a href="/verify" onClick={(e) => { e.preventDefault(); go('/verify'); }}>Counted from chain ↗</a>
        </span>
      </div>
      <div className="jb-traction__grid">
        <div><b>15</b><span>Tickets sold</span><i>15 tickets · 3 buyer wallets · RECORDED 2026-12-07 20:46 UTC</i></div>
        <div><b>{T.usersIndependent}</b><span>Independent testers</span><i><STag kind="gap">THE GAP</STag> 3 buyer wallets, 0 independent testers · RECORDED 2026-12-07 20:46 UTC</i></div>
        <div><b>{T.distinctTxTicketMarkets}</b><span>Market txs</span><i>recorded run — distinct signatures · 26 entries across 4 rung lists (each buy tx covers 2 rungs): 2 buys · 4 claims · 4 successful resolves (2 more failed) · 6 failed · 4 seed · 4 creates</i></div>
        <div><b>$60.00</b><span>Volume</span><i>gross buyer spend, all 15 tickets · $58.80 net + $1.20 fee — seed excluded · RECORDED 2026-12-07 20:46 UTC</i></div>
        <div><b>$1.20</b><span>Fees</span><i>2% of gross volume — computed · RECORDED 2026-12-07 20:46 UTC</i></div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------- P0-13 this week
/**
 * P0-13 — "This week" strip. The week is a visible object: what is live now,
 * what ends when, what comes next. The Friday ladder (1797019200) IS live —
 * it ends Fri 11 Dec 20:00 UTC with 8 tickets sold — so the strip counts down
 * to its END, and says plainly that seven ladders are stuck ($28 of buys
 * stranded), not two. The recorded demo ladder is settled history (7-minute
 * cycle, ended Mon 07 Dec 03:40 UTC); its receipts are below. Honesty H-32:
 * the old "No live ladder right now — next opens Monday" copy was false and
 * is retired. Neutral styling: no warning-banner look for a ladder that
 * simply has not opened.
 */
export function ThisWeekStrip() {
  const fridayEnd = new Date(1797019200 * 1000);
  return (
    <div className="jb-week" aria-label="This week" style={{ background: 'var(--jb-surface)', borderColor: 'var(--jb-line)' }}>
      <div className="jb-week__main">
        <b>This week</b>
        <span>
          The Friday ladder is <b>LIVE now</b> — ends <b>Fri 11 Dec 20:00 UTC</b>, 8 tickets sold
          (re-frozen 2026-12-07 20:46 UTC). The DEMO ladder before it (7-minute cycle, ended{' '}
          {fmtTime(SNAP.ladder.endTs)}) settled — its receipts are below. Seven ladders are stuck
          (the v3-run ladder, ended {SNAP.stuckLadderV3.endTime}, and six short ladders created after
          it) — $28 of buys stranded, unresolved; the recovery path is not tested.
        </span>
      </div>
      <div className="jb-week__count">
        <span>Friday ladder ends</span>
        <b>Fri 11 Dec 20:00 UTC</b>
        <Countdown target={fridayEnd} style={{ color: 'var(--jb-ink)' }} />
      </div>
      <p className="jb-week__stuck" style={{ borderTopColor: 'var(--jb-line)' }}>
        <b>Seven ladders are stuck.</b> The v3-run ladder ({shortHash(SNAP.stuckLadderV3.account)}) and six
        short ladders (1796651050, 1796651749, 1796652342, 1796653387, 1796659064, 1796661074) never
        recorded a print — $28 of buys is stranded across the seven ($4 each), unresolved, and the
        recovery path is not tested. <a href="/verify" onClick={(e) => { e.preventDefault(); go('/verify'); }}>See /verify ↗</a>
      </p>
    </div>
  );
}

// ------------------------------------------------------- P0-5 status timeline
/**
 * P0-5 — Ticket status timeline. Five stages, each with its live state
 * (done / current / upcoming) and its timestamp or tx link where one exists;
 * the current stage carries the one primary action. The recorded ticket is
 * fully settled and collected, so every stage is done and the action is to
 * verify it. Compact form (chips only) renders on the live-ladder card.
 */
export function StatusTimeline({ compact = false, goTo }: {
  compact?: boolean;
  goTo?: (hash: string) => (e: React.MouseEvent) => void;
}) {
  const stages = [
    { name: 'Created', state: 'done', note: fmtTime(SNAP.ladder.basePub), links: [{ label: 'ladder tx', href: txUrl(SNAP.ladderTx) }] },
    { name: 'Bought', state: 'done', note: '2 buy txs · 911,693 / 912,644 CU', links: SNAP.buys.map((b) => ({ label: `rungs ${b.rungs}`, href: txUrl(b.tx) })) },
    { name: 'Ends', state: 'done', note: fmtTime(SNAP.ladder.endTs), links: [] },
    { name: 'Settled', state: 'done', note: '4/4 rungs resolved from the stored print', links: SNAP.rungs.map((r) => ({ label: `R${r.rung}`, href: txUrl(r.resolveTx) })) },
    { name: 'Collected', state: 'done', note: `${fmtSignedUsd(COLLECTED)} · rungs 3–4 paid $0`, links: SNAP.rungs.filter((r) => r.claimMusdc > 0).map((r) => ({ label: `R${r.rung} claim`, href: txUrl(r.claimTx) })) },
  ];
  if (compact) {
    return (
      <div className="jb-timeline jb-timeline--compact" aria-label="Ticket status: created, bought, ended, settled, collected — all done">
        {stages.map((s, i) => (
          <span key={s.name} className="jb-timeline__chip is-done">
            <i aria-hidden="true">✓</i> {s.name}{i < stages.length - 1 ? ' →' : ''}
          </span>
        ))}
      </div>
    );
  }
  return (
    <div className="jb-timeline" aria-label="Ticket status timeline">
      {stages.map((s, i) => (
        <div key={s.name} className={`jb-timeline__stage is-${s.state}`}>
          <span className="jb-timeline__dot" aria-hidden="true">{s.state === 'done' ? '✓' : i + 1}</span>
          <div>
            <b>{s.name}</b>
            <span>{s.note}</span>
            {s.links.length > 0 && (
              <span className="jb-mono">
                {s.links.map((l) => (
                  <a key={l.label} href={l.href} target="_blank" rel="noreferrer">{l.label} ↗</a>
                )).reduce<React.ReactNode[]>((acc, el, j) => (j === 0 ? [el] : [...acc, ' · ', el]), [])}
              </span>
            )}
          </div>
        </div>
      ))}
      <div className="jb-timeline__action">
        <span>Every stage is done — the ticket is settled and collected.</span>
        {goTo ? (
          <a className="jb-btn jb-btn--primary" href="#receipt" onClick={goTo('#receipt')}>See the receipt →</a>
        ) : (
          <a className="jb-btn jb-btn--primary" href="#receipt">See the receipt →</a>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------- P0-2 pre-sign transparency
/**
 * P0-2 — Pre-sign transparency panel. Everything before the button: the
 * ticket cost (live quote from pool state via the B7 quoter, compact line
 * below the head — this prototype shows the RECORDED ticket, labelled as
 * such, when the pools cannot be read), per-rung breakdown, the 2% fee line, max you pay, worst case,
 * payouts, expiry + countdown, settlement source, quote freshness, and the
 * line "the quote on this ticket is the price — if anything on the page
 * differs, the ticket wins." Nothing is hidden until after commitment; the
 * worst case is on the form, not in the docs.
 */
export function TransparencyPanel() {
  return (
    <div className="jb-transparency" aria-label="Before you sign — the recorded ticket, rung by rung">
      <div className="jb-transparency__head">
        <div>
          <p className="jb-sectionlabel">Buy — before you sign</p>
          <h3>Everything, before the button.</h3>
          <p>
            The recorded ticket, rung by rung — the real buys, the real fee, the real payouts.
            The live quote at signing comes from the pool, not from this page.
          </p>
        </div>
        <STag kind="recorded">RECORDED</STag>
      </div>
      {/* F-04 — live quoter (B7, verbatim integration): the compact quote line. */}
      <Quoter compact />
      {/* P0-7 (fix round 3): the payout table already lives in full in the
          LiveChart card above — this recorded-ticket table is the same money
          re-printed, so it folds CLOSED. The whole-ticket worst case stays
          visible in the row below; the per-rung detail is one click away,
          here and on /how (same component). */}
      <details className="jb-fold">
        <summary><b>Recorded ticket, rung by rung — cost, fee, payout</b> · the whole ticket&rsquo;s worst case is below</summary>
      <table className="jb-steal-table jb-transparency__table">
        <thead><tr><th>Rung</th><th>Cost</th><th>Fee · 2%</th><th>Max you pay</th><th>What it paid</th></tr></thead>
        <tbody>
          {SNAP.rungs.map((r, i) => (
            <tr key={r.rung}>
              <td><b>R{r.rung}</b> · {r.offsetBps > 0 ? '+' : ''}{r.offsetBps} bps · strike ${r.strikeUsd.toFixed(4)}</td>
              <td className="jb-mono">${PER_RUNG[i].volume.toFixed(2)}</td>
              <td className="jb-mono">${PER_RUNG[i].fee.toFixed(4)}</td>
              <td className="jb-mono">${PER_RUNG[i].max.toFixed(4)}</td>
              <td>{r.claimMusdc > 0 ? <b>{fmtSignedUsd(r.claimMusdc)}</b> : '$0 — rung did not land'}</td>
            </tr>
          ))}
          <tr>
            <td><b>Whole ticket</b></td>
            <td className="jb-mono">{fmtUsd(TOTAL_NET)}</td>
            <td className="jb-mono">{fmtUsd(TOTAL_FEE, 4)}</td>
            <td className="jb-mono"><b>{fmtUsd(TOTAL_GROSS, 4)}</b></td>
            <td><b>{fmtSignedUsd(COLLECTED)}</b> collected · net {fmtSignedUsd(SNAP.buyerNetMusdc)}</td>
          </tr>
        </tbody>
      </table>
      </details>
      <div className="jb-transparency__rows">
        <div><b>Worst case — recorded ticket</b><span>The most you can lose on this recorded ticket: <b>{fmtUsd(TOTAL_GROSS, 4)}</b> — no liquidation, no margin, no debt. $7.14 is the quote for a $100 planned buy (3 YES per rung, recorded quote — computed from the recorded buyYesRaw, which understates the YES actually received); $4.00 is the recorded ticket's actual worst case (4 × $1.00). (The worked example on this page is a $2.40 ticket — worst case $2.40.)</span></div>
        <div><b>Friday ladder — live now</b><span>The Friday ladder (1797019200) is live — ends Fri 11 Dec 20:00 UTC, 8 tickets sold (re-frozen 2026-12-07 20:46 UTC). The recorded ticket ended {fmtTime(SNAP.ladder.endTs)} — settled. <Countdown target={new Date(1797019200 * 1000)} /></span></div>
        <div><b>Settlement source</b><span>Pyth SOL/USD — this recorded run settled under the LEGACY rule (legacy-write-once-earliest): the crank recorded the first print it posted after end, and no prev_publish_time was stored or checked. The STRICT rule (prev_publish_time &lt; end ≤ publish_time) is the fix — proven live in the upgraded program (a non-straddling print was refused on-chain, Custom 27) and governs NEW ladders, not this run. The price itself is the proof.</span></div>
        <div><b>Quote freshness</b><span>Recorded run — captured {new Date(SNAP.capturedAt).toISOString().slice(0, 19).replace('T', ' ')} UTC. The live quote at signing comes from the pool.</span></div>
        <div><b>The ticket wins</b><span>The quote on this ticket is the price — if anything on the page differs, the ticket wins.</span></div>
      </div>
      <p className="jb-transparency__foot">
        <a href="#faucets">Get test funds →</a> · devnet SOL from the official faucet; test mUSDC comes from the team&rsquo;s working wallet {shortHash(MUSDC_WORKING_WALLET)} — 150 mUSDC, verified live on devnet (the official mUSDC faucet is closed; no public request path).
      </p>
    </div>
  );
}

// ------------------------------------------------- P0-3 per-rung proof verdicts
/**
 * P0-3 — Per-rung proof verdicts. One proof block per rung: strike, stored
 * Pyth print (price, publish_time), the crossing check (end ≤ publish, print
 * vs strike), outcome, payout, settle tx — plus a verdict badge. NO PASS
 * badge while a check is open (honesty H-6 / compliance F-02): the badge is
 * PARTIAL, because this demo run's print has no stored prev_publish_time,
 * so its own strict check (prev < end) stays open. The strict RULE is
 * proven live by the upgrade-run Custom-27 refusal (tx linked) — the card
 * says exactly that. NO implied-chance figure is printed (honesty H-5):
 * the old 57.4% does not re-derive. Instead each card shows the corrected
 * computation — the pool price paid per YES, from the YES the buyer actually
 * received on-chain (buyYesActualRaw) — and the note that the claim equals
 * the YES actually received (rungs 1–2), while the recorded buyYesRaw
 * understates it by +2.0% (rung 1) / +1.2% (rung 2) / +1.4% (rung 3) /
 * +1.7% (rung 4); why the recorded figure quotes low is unconfirmed from
 * the seed code (H-28). Each card also
 * shows the BUILD-PLAN §7 MODEL probability at 75% vol (0.368 / 0.270 /
 * 0.189 / 0.127), labelled MODEL estimate — never live odds, and never
 * derived from the flat pool prices ($0.5740 / $0.5739 / $0.5738 / $0.5736).
 */
export function ProofVerdicts() {
  const print = SNAP.settlingPrint;
  const end = SNAP.ladder.endTs;
  return (
    <div className="jb-verdicts" aria-label="Per-rung proof verdicts">
      {SNAP.rungs.map((r, i) => {
        // Whether the print actually crossed this rung's strike (price above
        // it). YES rungs land when it crosses; NO rungs land when it does
        // not — the text must say what the print DID, not whether the check
        // passed (a NO rung that "crossed ✓" contradicts its own outcome).
        const printCrossed = print.priceUsd > r.strikeUsd;
        const vol = PER_RUNG[i].volume;
        // H-28 — the pool price is per YES actually received on-chain
        // (buyYesActualRaw), NOT per recorded buyYesRaw, which understates
        // the YES received on all 4 rungs (+2.0%/+1.2%/+1.4%/+1.7%).
        // Claims equal actual YES exactly. Only the mechanism — why the
        // recorded figure quotes low — stays unconfirmed (seed code).
        const buyYes = Number(r.buyYesActualRaw) / 1e6;
        const buyYesRecorded = Number(r.buyYesRaw) / 1e6;
        const perYes = vol / buyYes;
        const gap = ((buyYes / buyYesRecorded) - 1) * 100;
        const gapNote = r.claimMusdc > 0
          ? ` Note: the claim equals the YES the buyer actually received on-chain (${Number(r.buyYesActualRaw).toLocaleString('en-US')}); the recorded buyYesRaw (${Number(r.buyYesRaw).toLocaleString('en-US')}) understates it by +${gap.toFixed(1)}% — why the recorded figure quotes low is unconfirmed from the seed code.`
          : ` Note: the buyer actually received ${Number(r.buyYesActualRaw).toLocaleString('en-US')} YES on-chain; the recorded buyYesRaw (${Number(r.buyYesRaw).toLocaleString('en-US')}) understates it by +${gap.toFixed(1)}% — why the recorded figure quotes low is unconfirmed from the seed code.`;
        return (
          <div key={r.rung} className="jb-verdict">
            <div className="jb-verdict__head">
              <b>Rung {r.rung} · {r.offsetBps > 0 ? '+' : ''}{r.offsetBps} bps · {r.outcome}</b>
              <span className="jb-verdict__partial">PARTIAL — 1 CHECK OPEN</span>
            </div>
            <dl>
              <div><dt>Strike</dt><dd className="jb-mono">${r.strikeUsd.toFixed(8)}</dd></div>
              <div><dt>Stored print</dt><dd className="jb-mono">${print.priceUsd.toFixed(8)} · pub {print.publishTime}</dd></div>
              <div><dt>Crossing check</dt><dd>end {end} ≤ publish {print.publishTime} ✓ · print ${print.priceUsd.toFixed(4)} vs strike ${r.strikeUsd.toFixed(4)} — {printCrossed ? 'crossed ✓' : 'not crossed ✓'}</dd></div>
              <div><dt>prev_publish_time</dt><dd>Not stored for this run — the strict check (prev &lt; end) stays open on this card. The strict rule itself is proven live: a print that does not straddle end was refused on-chain (Custom 27, upgrade run) — <CopyHash sig={SNAP.custom27Tx} /></dd></div>
              <div><dt>Outcome</dt><dd>{r.outcome === 'YES' ? 'Landed — the print crossed the rung' : 'Missed — the print held below the rung'}</dd></div>
              <div><dt>Payout</dt><dd>{r.claimMusdc > 0 ? <b>{fmtSignedUsd(r.claimMusdc)}</b> : '$0'}</dd></div>
              <div><dt>MODEL chance</dt><dd>MODEL estimate at 75% vol (BUILD-PLAN §7): {(MODEL_PROBS_75[i] * 100).toFixed(1)}% — a model estimate, not live odds and not derived from the pool price above. The pool charged ${perYes.toFixed(4)} per YES; the model is a separate estimate.</dd></div>
              <div><dt>Pool price paid</dt><dd>${vol.toFixed(2)} net bought {buyYes.toFixed(6)} YES (${perYes.toFixed(4)} per YES). What the pool charged, not a prediction — no implied-chance figure is printed, because the previously published figure does not re-derive from the recorded buys.{gapNote}</dd></div>
              <div><dt>Settle tx</dt><dd className="jb-mono">resolve <CopyHash sig={r.resolveTx} /> · claim <CopyHash sig={r.claimTx} /></dd></div>
            </dl>
          </div>
        );
      })}
      <p className="jb-verdicts__note">
        PARTIAL means the strike, the print, the payout, and the settle transactions all check out against the
        chain — and one check stays open: this run's print has no stored prev_publish_time, so its own strict
        unique-print check cannot be verified. The strict rule is proven live by the upgrade-run refusal above;
        the fix itself is proven by the upgrade tx <CopyHash sig={SNAP.upgradeTxV3} /> (program hash{' '}
        <span className="jb-mono">3d543a8a…</span> — the live hash, not the dead pre-upgrade one).
      </p>
    </div>
  );
}

// -------------------------------------------------- P0-4 rules locked at creation
/**
 * P0-4 — "Rules locked at creation." The Ladder PDA contents as stored
 * on-chain (S0, end_ts) and a client-side recompute: strike = S0 × (10000 +
 * bps) / 10000 for each rung, computed in the browser from the fetched PDA,
 * compared against the on-chain strike, with a match line per rung. The rules
 * were locked when this ladder opened — recompute them here.
 */
export function RulesLocked() {
  const s0 = BigInt(SNAP.ladder.baseSolRaw);
  return (
    <div className="jb-rules" aria-label="Rules locked at creation — recompute them here">
      <p className="jb-sectionlabel">Verify it yourself — no wallet needed</p>
      <h3>The rules were locked when this ladder opened — recompute them here.</h3>
      <p>
        Ladder PDA <a className="jb-mono" href={explorerAddr(SNAP.ladder.account)} target="_blank" rel="noreferrer">{shortHash(SNAP.ladder.account)} ↗</a> ·
        S0 ${SNAP.ladder.baseSolUsd.toFixed(8)} (raw {SNAP.ladder.baseSolRaw}) · end {SNAP.ladder.endTs} ·{' '}
        strike = S0 × (10000 + bps) / 10000, computed in your browser from the PDA above.
      </p>
      <table className="jb-steal-table">
        <thead><tr><th>Rung</th><th>Offset</th><th>Recomputed strike</th><th>On-chain strike</th><th>Match</th></tr></thead>
        <tbody>
          {SNAP.rungs.map((r) => {
            const recomputed = (s0 * BigInt(10000 + r.offsetBps)) / 10000n;
            const match = recomputed === BigInt(r.strikeRaw);
            return (
              <tr key={r.rung}>
                <td><b>R{r.rung}</b></td>
                <td className="jb-mono">{r.offsetBps > 0 ? '+' : ''}{r.offsetBps} bps</td>
                <td className="jb-mono">{recomputed.toString()}</td>
                <td className="jb-mono">{r.strikeRaw}</td>
                <td>{match ? <b style={{ color: 'var(--jb-ok)' }}>✓ MATCH</b> : <b style={{ color: 'var(--jb-bad)' }}>✗ MISMATCH</b>}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p style={{ fontSize: 13, color: 'var(--jb-muted)' }}>
        Demo offsets (−20 / −10 / +10 / +300 bps). The Friday ladder uses +300 / +600 / +900 / +1200 bps — the same formula, the same lock.
      </p>
    </div>
  );
}

// ------------------------------------------------------- P0-6 trust story
/**
 * P0-6 — The trust story in three steps, in our own words. Each step links
 * to its proof: the Ladder PDA, the reverted direct-resolve transactions,
 * the refused later print. No step asks for trust — each one is checkable.
 */
export function TrustStory() {
  return (
    <div className="jb-trust" aria-label="How the settlement is locked — three steps">
      <p className="jb-sectionlabel">How the settlement is locked</p>
      <h3>Three locks. Each one checkable.</h3>
      <ol>
        <li>
          <span className="jb-trust__n" aria-hidden="true">1</span>
          <div>
            <b>The rules are written when the ladder opens.</b>
            <span>S0 and the end time are stored in the Ladder PDA at creation. They cannot change after that — the strike for every rung is fixed by the formula, and anyone can recompute it.</span>
            <a className="jb-mono" href={explorerAddr(SNAP.ladder.account)} target="_blank" rel="noreferrer">Ladder PDA {shortHash(SNAP.ladder.account)} ↗</a>
          </div>
        </li>
        <li>
          <span className="jb-trust__n" aria-hidden="true">2</span>
          <div>
            <b>No wallet can pick the outcome.</b>
            <span>Only the keyless resolver PDA can sign the resolve — no wallet, no keeper, no team key can choose a winner. A wallet that tried to resolve directly was refused by the program.</span>
            <span className="jb-mono">
              <a href={txUrl(SNAP.negatives[3].tx)} target="_blank" rel="noreferrer">direct resolve refused · 6008 ↗</a>
              {' · '}
              <a href={txUrl(SNAP.negatives[4].tx)} target="_blank" rel="noreferrer">after end, refused again ↗</a>
            </span>
          </div>
        </li>
        <li>
          <span className="jb-trust__n" aria-hidden="true">3</span>
          <div>
            <b>The crank picks the first RECORDED print — and the strict rule is what the upgrade fixed.</b>
            <span>The crank records the first Pyth print it sees after end, then resolves from it — the
            settlement uses the first recorded print, not the best one. That is the legacy rule
            (legacy-write-once-earliest) this recorded run settled under — no prev_publish_time was
            stored or checked for it. The upgrade tightened the rule: the
            print must straddle end (prev_publish_time &lt; end ≤ publish_time). A print that does not
            straddle is refused on-chain — proven live in the upgrade run. A later print still cannot
            overwrite the stored one.</span>
            <span className="jb-mono">
              strict rule proven · <CopyHash sig={SNAP.custom27Tx} />{' · '}
              <a href={txUrl(SNAP.negatives[2].tx)} target="_blank" rel="noreferrer">later print refused · Custom 24 ↗</a>
            </span>
          </div>
        </li>
      </ol>
    </div>
  );
}

// --------------------------------------------------- P0-7 failure-modes table
/**
 * P0-7 — Failure-modes table. What can go wrong, in plain words, with the
 * outcome for the user's money on every row and a tx link where one exists.
 * Two rows have no tx — the max-cost guard and the shallow-pool refusal were
 * never triggered live — and they are tagged NOT TESTED / SPECIFIED, not
 * dressed up with a borrowed link. Headline, stated plainly: there is no
 * fallback and no human who can settle it instead.
 */
export function FailureModes() {
  const rows: { what: string; money: string; proof: React.ReactNode }[] = [
    {
      what: 'Resolve is attempted before end',
      money: 'Nothing settles. The money stays in the pools.',
      proof: <><a className="jb-mono" href={txUrl(SNAP.negatives[0].tx)} target="_blank" rel="noreferrer">reverts · Custom 21 ↗</a></>,
    },
    {
      what: 'record_print is attempted before end',
      money: 'No print is stored. Nothing settles.',
      proof: <><a className="jb-mono" href={txUrl(SNAP.negatives[1].tx)} target="_blank" rel="noreferrer">reverts · Custom 22 ↗</a></>,
    },
    {
      what: 'A second print is recorded after the first is stored',
      money: 'Refused. The stored print does not change; settlement uses the first print.',
      proof: <><a className="jb-mono" href={txUrl(SNAP.negatives[2].tx)} target="_blank" rel="noreferrer">refused · Custom 24 ↗</a></>,
    },
    {
      what: 'A wallet tries to resolve directly',
      money: 'No outcome is set. No money moves.',
      proof: <><a className="jb-mono" href={txUrl(SNAP.negatives[3].tx)} target="_blank" rel="noreferrer">reverts · 6008 ↗</a>{' · '}<a className="jb-mono" href={txUrl(SNAP.negatives[4].tx)} target="_blank" rel="noreferrer">after end, refused again ↗</a></>,
    },
    {
      what: 'The quote moves before you sign',
      money: 'The max-cost guard reverts. Nothing is spent.',
      proof: <><a className="jb-mono" href={txUrl(SNAP.maxCostTx)} target="_blank" rel="noreferrer">reverts · Custom 28 ↗</a> — max_cost below the actual spend refused on the current build.</>,
    },
    {
      what: 'A rung’s pool is too shallow for the size',
      money: 'The quote shows it and the buy is refused before signing. Nothing is spent.',
      proof: <><STag kind="recorded">SPECIFIED — NOT LIVE</STag> — the guardrail is not built yet.</>,
    },
    {
      what: 'No print is ever recorded (seven ladders stuck)',
      money: 'Nothing settles and nothing refunds by itself. $28 of buys is stranded across the seven stuck ladders ($4 each), unresolved. LP seed $8 on the v3-run ladder (snapshot); seed on the six short ladders not re-verified.',
      proof: <><a className="jb-mono" href={explorerAddr(SNAP.stuckLadderV3.account)} target="_blank" rel="noreferrer">v3-run stuck ladder {shortHash(SNAP.stuckLadderV3.account)} ↗</a> · six more short ladders (1796651050, 1796651749, 1796652342, 1796653387, 1796659064, 1796661074) — ticket txs on /verify ↗ · <STag kind="recorded">NOT TESTED</STag> — the recovery path is unproven.</>,
    },
  ];
  return (
    <div className="jb-failures" aria-label="Failure modes — what can go wrong">
      <p className="jb-sectionlabel">Failure modes — stated, not hidden</p>
      <h3>What can go wrong, and what happens to your money.</h3>
      <p><b>There is no fallback and no human who can settle it instead.</b> If no print is recorded, nothing settles and the money stays in the pools.</p>
      <table className="jb-steal-table">
        <thead><tr><th>If…</th><th>Your money</th><th>Proof</th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.what}>
              <td>{r.what}</td>
              <td>{r.money}</td>
              <td>{r.proof}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// --------------------------------------------------- P0-9 perp comparison panel
/**
 * P0-9 — Perp comparison panel. The same $100 planned buy, three ways: the
 * ticket, a 1× perp long, a 5× perp long. Liquidation prices are computed
 * live from the current SOL price (5× isolated long liquidates near 0.8 ×
 * entry, before the exchange's maintenance margin — stated as such; a 1× long
 * has no liquidation price, but funding and fees can erode its margin over
 * time without SOL going to $0). The public liquidation
 * event is cited with a verified source link: 10 Oct 2025, ~$19B liquidated
 * in 24 hours, the largest day on record (figures are estimates aggregated
 * from exchange reports and may undercount — the source's own caveat).
 * Labelled: comparison, not a trade — no perp is executed here.
 */
export function PerpComparison({ livePriceUsd }: { livePriceUsd: number }) {
  const liq5x = 0.8 * livePriceUsd;
  return (
    <div className="jb-perp" aria-label="Why not just a perp — comparison">
      <p className="jb-sectionlabel">Why not just a perp?</p>
      <h3>The same $100 planned buy, three ways.</h3>
      <table className="jb-steal-table">
        <thead><tr><th></th><th>You put in</th><th>Most you can lose</th><th>Liquidation</th><th>Funding</th></tr></thead>
        <tbody>
          <tr>
            <td><b>Jumpback ticket</b></td>
            <td>$2.40 <span className="jb-mono" style={{ fontSize: 12 }}>(example)</span></td>
            <td><b>$2.40</b> — the ticket price</td>
            <td><b>None.</b> The ticket cannot liquidate.</td>
            <td>None.</td>
          </tr>
          <tr>
            <td><b>1× perp long</b></td>
            <td>$100 margin</td>
            <td><b>$100</b> — SOL going to $0 wipes it out; funding and fees can also erode the margin over time</td>
            <td>No liquidation price on a 1× long — but funding and fees can erode the $100 margin over time without SOL going to $0.</td>
            <td>Yes — rate varies by venue.</td>
          </tr>
          <tr>
            <td><b>5× perp long</b></td>
            <td>$20 margin for $100 exposure</td>
            <td><b>$20</b> + funding, if it liquidates</td>
            <td>Near <b className="jb-mono">${liq5x.toFixed(2)}</b> — 0.8 × the live SOL price (${livePriceUsd.toFixed(2)}), before the exchange&rsquo;s maintenance margin.</td>
            <td>Yes — rate varies by venue.</td>
          </tr>
        </tbody>
      </table>
      <p>
        The other side of leverage: on 10 Oct 2025, ~$19B in leveraged positions was liquidated in 24 hours — the
        largest day on record.{' '}
        <a href="https://coinclass.com/liquidation-events" target="_blank" rel="noreferrer">Source: liquidation events, verified 2026-12-07 ↗</a>{' '}
        (figures are estimates aggregated from exchange reports and may undercount).
      </p>
      <p><b>Comparison, not a trade — no perp is executed here.</b></p>
    </div>
  );
}

// -------------------------------------------------------- P0-11 fee disclosure
/**
 * P0-11 — Fee disclosure. Exactly what the product charges: the pm-AMM's 2%
 * on the USDC leg, the 1% creator share accruing to the authority PDA (swept
 * live on v3 rung 1 — tx 3pDhaMn9QNR6gmhd31qxpT1eUjjsg6aYq8sQsL7aJgpgK2AUH6fH9gAPNdyKBmPWqP2vYWTyS4f7NFJSg17raSET),
 * and Jumpback charging no fee on top — the ticket price IS the quote.
 */
export function FeeDisclosure() {
  return (
    <div className="jb-fees" aria-label="Fees — exactly what Jumpback charges">
      <p className="jb-sectionlabel">Fees</p>
      <h3>Exactly what it costs. Nothing on top.</h3>
      <ul>
        <li><b>The pm-AMM charges 2% on the USDC leg</b> of every swap — it goes to the pm-AMM DAO and the market creator. On the recorded ticket that was $0.08.</li>
        <li><b>The creator share is 1%</b> and accrues to the authority PDA. Swept live on v3 rung 1 — <a className="jb-mono" href={txUrl('3pDhaMn9QNR6gmhd31qxpT1eUjjsg6aYq8sQsL7aJgpgK2AUH6fH9gAPNdyKBmPWqP2vYWTyS4f7NFJSg17raSET')} target="_blank" rel="noreferrer">10,000 raw mUSDC swept ↗</a> (slot 530,474,904); rungs 2–4 fees not yet swept.</li>
        <li><b>Jumpback charges no fee on top</b> — the ticket price IS the quote. If anything on this page differs from the ticket, the ticket wins.</li>
      </ul>
    </div>
  );
}

// ------------------------------------------------------------ P0-14 faucet links
/**
 * P0-14 — Faucet links. Help an independent tester get test funds, in one
 * click, before any wallet decision. Links only — no wallet creation, no
 * funds held by us. The devnet SOL faucet is verified (Solana Foundation,
 * 2 requests / 8h). The mUSDC faucet is NOT linked: the official mUSDC
 * faucet is closed (410/429) — test mUSDC for this demo comes from the
 * team's working wallet (address + balance below, verified live on devnet
 * via RPC 2026-12-07: 150 mUSDC, slot 530,424,349). No public request path
 * exists, so the panel says so instead of implying one.
 */
export function FaucetPanel() {
  return (
    <div className="jb-faucet" id="faucets" aria-label="Try it on devnet — get test funds">
      <p className="jb-sectionlabel">Try it on devnet</p>
      <h3>Get test funds. No real money, ever.</h3>
      <ul>
        <li>
          <b>Test SOL</b> — <a href="https://faucet.solana.com/" target="_blank" rel="noreferrer">official devnet faucet ↗</a> (Solana Foundation, 2 requests / 8h, devnet tab).
        </li>
        <li>
          <b>Test mUSDC</b> — the official mUSDC faucet is closed (410/429), and there is no public request path. Test mUSDC for this demo comes from the team&rsquo;s working wallet <a className="jb-mono" href={explorerAddr(MUSDC_WORKING_WALLET)} target="_blank" rel="noreferrer">{shortHash(MUSDC_WORKING_WALLET)} ↗</a> — 150 mUSDC, verified live on devnet (token account <a className="jb-mono" href={explorerAddr(MUSDC_WORKING_TOKEN_ACCOUNT)} target="_blank" rel="noreferrer">{shortHash(MUSDC_WORKING_TOKEN_ACCOUNT)} ↗</a>, slot 530,424,349).
        </li>
      </ul>
      <p>Links only — no wallet creation, no funds held by us.</p>
    </div>
  );
}

// -------------------------------------------------------- P0-15 honest answers
/**
 * P0-15 — "Honest answers" FAQ. Plain questions, one or two plain sentences
 * each, every answer from the build plan's honest limits.
 */
export function HonestFAQ() {
  const qa: { q: string; a: string }[] = [
    { q: 'What is the most I can lose?', a: 'The ticket price. The recorded ticket’s worst case was $4.00 ($3.92 net + $0.08 fee); the worked example on this page is a $2.40 ticket — worst case $2.40.' },
    { q: 'Is this real money?', a: 'No — devnet, test funds, labelled. Nothing here has real value.' },
    { q: 'Who decides the outcome?', a: 'Nobody — the Pyth print, via a keyless program. No wallet, no keeper, no team key can pick a winner.' },
    { q: 'What if no print is recorded?', a: 'Nothing settles. There is no fallback and no human who can settle it instead — the money stays in the pools.' },
    { q: 'Is the payout exact?', a: 'No — a step, approximate. A small jump pays a little, a big jump pays more; the table is exact.' },
    { q: 'Do liquidity providers earn fees?', a: 'No — pm-AMM LPs earn no fee. The 1% creator share offsets part of the seed’s loss, disclosed above.' },
    { q: 'What if no ladder is live?', a: 'A ladder is live right now — the Friday ladder, ends Fri 11 Dec 20:00 UTC. When none is live, the strip at the top says so plainly.' },
    { q: 'What about the stuck ladders?', a: 'Seven ladders are stuck (verified, re-frozen 2026-12-07 20:46 UTC): the v3-run ladder and six short ladders — $28 of buys stranded, unresolved, and the recovery path is not tested. They are disclosed on this page and on /verify — they are not hidden.' },
  ];
  return (
    <div className="jb-faq" aria-label="Honest answers">
      <p className="jb-sectionlabel">Honest answers</p>
      <h3>The hard questions, answered plainly.</h3>
      <dl>
        {qa.map((x) => (
          <div key={x.q}>
            <dt>{x.q}</dt>
            <dd>{x.a}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

// ------------------------------------------------------ P0-8 sourced claims
/**
 * P0-8 — Sourced claims. Every external claim on this page links to its
 * source next to it; this strip lists each source once. A source link that
 * was not opened and checked is not listed — the liquidation figure was
 * verified on its page 2026-12-07, the Pyth feed id matches the on-chain
 * feed, the faucet is the Solana Foundation's own page.
 */
export function SourcesStrip() {
  // Clone: reference ecosystem tile grid (static, links kept verbatim).
  return (
    <div className="jb-sources" aria-label="Sources">
      <b>Sources —</b>
      <a className="jb-source-tile" href="https://pyth.network/developers/price-feed-ids" target="_blank" rel="noreferrer">Pyth SOL/USD feed</a>
      <a className="jb-source-tile" href={explorerAddr(SNAP.pmAmm)} target="_blank" rel="noreferrer">pm-AMM program</a>
      <a className="jb-source-tile" href="https://explorer.solana.com/?cluster=devnet" target="_blank" rel="noreferrer">Solana Explorer (devnet)</a>
      <a className="jb-source-tile" href="https://faucet.solana.com/" target="_blank" rel="noreferrer">devnet SOL faucet</a>
      <a className="jb-source-tile" href="https://coinclass.com/liquidation-events" target="_blank" rel="noreferrer">Liquidation events</a>
      <a className="jb-source-tile" href="https://github.com/mohamedwael201193/jumpback" target="_blank" rel="noreferrer">Public repo</a>
      <span className="jb-sources__note">Snapshot + traction files in the repo (design/2026-12-07/proto/public/).</span>
    </div>
  );
}

// ------------------------------------------------------- P0-10 not a coin flip
/**
 * P0-10 — "Not a coin flip." The four-rung shape, named above the payout
 * table and on /how: a step, approximate — said so.
 */
export function NotCoinFlip() {
  return (
    <p className="jb-notflip">
      <b>Not a coin flip</b> — four rungs, partial payouts. A small jump pays a little; a big jump pays more.
      The payout is a step, approximate — the table is exact.
    </p>
  );
}
