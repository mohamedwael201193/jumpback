// Jumpback — design prototype landing, REBUILD 2026-12-07.
// Reference-level detail, Jumpback's own figures (inline SVG, twin-path sticker
// technique — see src/components/figures.tsx). Every number on screen comes
// from the recorded snapshot (public/snapshot.json, captured
// 2026-12-07T05:06:44Z), the live pm-AMM traction file
// (public/pmamm-traction.json), or the chart agent's LiveChart (real Pyth
// prints + real-spec rungs, BUILD-PLAN §7) — upgraded in place to LIVE when
// the /rpc read succeeds (Helius proxy, key server-side only). Demo ladders
// are labelled DEMO; example pricing is labelled EXAMPLE; model probabilities
// are labelled MODEL.
// Sections (IDENTITY_BRIEF §9 + Spark bounty criterion 2): hero, ticker,
// live chart + big numbers, pinned scroll story, why the pm-AMM, threat
// shatter (dark), proof wall, checklist + receipt, expanding CTA + footer.
// The chart agent's standalone demo page is preserved verbatim at
// src/ChartDemo.tsx; the landing mounts <LiveChart /> in the live section.
import { memo, useEffect, useRef, useState } from 'react';
import Lenis from 'lenis';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import {
  motion, useScroll, useTransform, useMotionValue, useSpring,
  useMotionValueEvent, useReducedMotion,
} from 'framer-motion';
import { SNAP, LivePrice, fetchLivePrice, recordedPrice, shortHash, txUrl, fmtTime, go } from './live';
import tractionRaw from '../public/pmamm-traction.json';
import { LadderSvg } from './components/LadderSvg';
import LiveChart from './components/LiveChart';
import { Receipt } from './components/Receipt';
import { CopyHash } from './components/CopyHash';
import { Coin3D } from './components/Coin3D';
import { YesTokenIcon } from './components/CoinIcons';
import { LogoMark, JumpArc, CoinSticker, PythPrint, Ridgeline } from './components/figures';
import { RunningTicket, SolCoinCharacter, BigPurpleTicket, BlobField, WordmarkTubes, GreenJumpArrow, ProofIcon, PhoneApp, PriceTicket } from './components/characters';
import { AppPage, TicketPage, VerifyPage, HowPage } from './pages';
import {
  TractionStrip, ThisWeekStrip, StatusTimeline, TransparencyPanel, ProofVerdicts, fmtSignedUsd,
  TrustStory, PerpComparison, FeeDisclosure, FaucetPanel, HonestFAQ, SourcesStrip, NotCoinFlip,
} from './components/steal';

interface TractionData {
  capturedAt: string; network: string; rpcSlot: number;
  traction: {
    usersTeam: number; usersIndependent: number; usersTotal: number;
    tradesTicketMarkets: number; swapsTicketMarkets: number;
    volumeTicketMusdc: number; seedTicketMusdc: number; feesTicketMusdcAt2pct: number;
    tradesAllMarkets: number; swapsAllMarkets: number;
    volumeAllMusdc: number; feesAllMusdcAt2pct: number;
  };
  ticketMarkets: { rung: number; address: string; createRoundTx: string; volumeMusdc: number; seedMusdc: number; claimedMusdc: number; swapCount: number; tradeCount: number }[];
  composerMarket: { address: string; volumeMusdc: number; seedMusdc: number; swapCount: number; tradeCount: number };
}
const TRACTION = tractionRaw as unknown as TractionData;

// ---------------------------------------------------------------- helpers
function useFinePointer() {
  const [fine, setFine] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(pointer: fine)');
    setFine(mq.matches);
    const fn = (e: MediaQueryListEvent) => setFine(e.matches);
    mq.addEventListener('change', fn);
    return () => mq.removeEventListener('change', fn);
  }, []);
  return fine;
}

/** Capture mode (?static=1): every Reveal renders settled/opaque at once —
 * no fade-in, no observer. The fullpage capture runs in this mode so no
 * section can be caught mid-reveal. (Round 3's blank tail was measured to
 * end at exactly device row 16,383 — Chromium's 16,384px single-shot
 * texture limit — so the fullpage is now sliced + stitched in capture.mjs;
 * static mode is the belt-and-braces that also settles the story and hides
 * nothing.) Also the anchor target's Reveals render opaque immediately
 * (N-15): when the URL hash names the section a Reveal sits in, it never
 * fades in. */
function isStaticMode() {
  return typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('static');
}

/** Reveal on scroll: IntersectionObserver + 2.5 s timed fallback. Never stays invisible. */
function Reveal({ children, className, delay = 0 }: { children: React.ReactNode; className?: string; delay?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [on, setOn] = useState(() => isStaticMode());
  const reduce = useReducedMotion();
  useEffect(() => {
    if (reduce || isStaticMode()) { setOn(true); return; }
    const el = ref.current;
    if (!el) return;
    // N-15 — anchor target: opaque immediately, no fade-in.
    const hash = window.location.hash;
    if (hash) {
      try { if (el.closest(hash)) { setOn(true); return; } } catch { /* bad hash selector — fall through to the observer */ }
    }
    const t = window.setTimeout(() => setOn(true), 2500);
    const io = new IntersectionObserver(
      ([e]) => { if (e.isIntersecting) { setOn(true); io.disconnect(); window.clearTimeout(t); } },
      { threshold: 0.1 },
    );
    io.observe(el);
    return () => { io.disconnect(); window.clearTimeout(t); };
  }, [reduce]);
  return (
    <div ref={ref} className={className} style={{
      opacity: on ? 1 : 0,
      transform: on ? 'none' : 'translateY(14px)',
      transition: isStaticMode() ? 'none' : `opacity 600ms ease ${delay}ms, transform 600ms cubic-bezier(0.22,1,0.36,1) ${delay}ms`,
    }}>{children}</div>
  );
}

const explorerAddr = (a: string) => `https://explorer.solana.com/address/${a}?cluster=devnet`;

/** Threat tx lookup by signature prefix — the three ordered refusals live in
 * SNAP.negatives; prefix lookup avoids transcribing 88-char signatures. */
const negTx = (prefix: string) => SNAP.negatives.find((n) => n.tx.startsWith(prefix))!.tx;

// ---------------------------------------------------------------------------
// Local copies of two steal.tsx components (B1 fix round). steal.tsx is
// B3-owned; these two land here so the landing copy is fixed in this commit
// without touching B3's file. CANONICAL HOME is still steal.tsx — B3/B5 must
// port the two corrected wordings back (P1-9 rows, P1-10 cell labels) and
// delete these shadows, or the landing and /how will drift. /how renders
// steal.tsx's versions (pages.tsx), so until the port lands /how still shows
// the old wording — see B1-app-LOG.md.
/** P1-9 — failures table: the two untested rows state NOT TESTED as the
 * PRIMARY statement (in the "Your money" cell itself), not as a small pill
 * beside a guarantee. Everything else is steal.tsx's rows verbatim. */
function FailureModes() {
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
      money: 'Refused. The max-cost guard reverts — nothing is spent.',
      proof: <><a className="jb-mono" href={txUrl(SNAP.maxCostTx)} target="_blank" rel="noreferrer">reverts · Custom 28 ↗</a> — max_cost below the actual spend refused on the current build.</>,
    },
    {
      what: 'A rung’s pool is too shallow for the size',
      money: 'NOT BUILT — the shallow-pool guardrail is specified, not live; what the quote shows and whether the buy is refused before signing is unproven.',
      proof: <>SPECIFIED — NOT LIVE — the guardrail is not built yet.</>,
    },
    {
      what: 'No print is ever recorded (seven ladders stuck)',
      money: 'Nothing settles and nothing refunds by itself. $28 of buys is stranded across the seven stuck ladders ($4 each), unresolved. LP seed $8 on the v3-run ladder (snapshot); seed on the six short ladders not re-verified.',
      proof: <><a className="jb-mono" href={explorerAddr(SNAP.stuckLadderV3.account)} target="_blank" rel="noreferrer">v3-run stuck ladder {shortHash(SNAP.stuckLadderV3.account)} ↗</a> · six more short ladders (1796651050, 1796651749, 1796652342, 1796653387, 1796659064, 1796661074) — ticket txs on /verify ↗ · <Tag kind="recorded">NOT TESTED</Tag> — the recovery path is unproven.</>,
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

/** P1-10 — rules-locked recompute: steal.tsx's table verbatim, except the
 * two strike cells carry their own small labels ("Recomputed strike" /
 * "On-chain strike"), so the stacked mobile cards never show two bare
 * duplicated numbers with no meaning. On desktop the labels sit above the
 * values under the same column headers — redundant, but harmless. */
function RulesLocked() {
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
                <td className="jb-mono"><span style={{ display: 'block', fontSize: 12, color: 'var(--jb-muted)' }}>Recomputed strike</span>{recomputed.toString()}</td>
                <td className="jb-mono"><span style={{ display: 'block', fontSize: 12, color: 'var(--jb-muted)' }}>On-chain strike</span>{r.strikeRaw}</td>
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

/** Follower-ring cursor — fine pointers only, never on touch / reduced motion. */
function CursorRing() {
  const fine = useFinePointer();
  const reduce = useReducedMotion();
  const x = useMotionValue(-100);
  const y = useMotionValue(-100);
  const sx = useSpring(x, { stiffness: 500, damping: 35 });
  const sy = useSpring(y, { stiffness: 500, damping: 35 });
  useEffect(() => {
    if (!fine || reduce) return;
    const move = (e: PointerEvent) => { x.set(e.clientX); y.set(e.clientY); };
    window.addEventListener('pointermove', move);
    return () => window.removeEventListener('pointermove', move);
  }, [fine, reduce, x, y]);
  if (!fine || reduce) return null;
  return (
    <motion.div aria-hidden="true" style={{
      position: 'fixed', left: 0, top: 0, x: sx, y: sy, width: 26, height: 26,
      marginLeft: -13, marginTop: -13, borderRadius: '50%',
      border: '1.5px solid var(--jb-accent)', pointerEvents: 'none', zIndex: 200,
    }} />
  );
}

function Tag({ kind, children }: { kind: 'live' | 'recorded' | 'demo' | 'example' | 'gap'; children: React.ReactNode }) {
  const cls = kind === 'live' ? 'jb-tag jb-tag--live'
    : kind === 'example' ? 'jb-tag jb-tag--example'
    : kind === 'demo' ? 'jb-tag jb-tag--illustration'
    : 'jb-tag jb-tag--recorded';
  return <span className={cls}>{children}</span>;
}

// ------------------------------------------------------------ proof data
interface ProofRow { label: string; sig: string; slot: string; result: string }
const CREATE_CU = ['164,067', '149,067', '153,542', '152,053'];
const CREATE_SLOTS = ['530,328,618', '530,328,643', '530,328,648', '530,328,654'];
const RESOLVE_CU = ['29,364', '20,363', '21,861', '20,360'];
const RESOLVE_SLOTS = ['530,330,543', '530,330,548', '530,330,553', '530,330,559'];
const CLAIM_SLOTS = ['530,330,576', '530,330,598', '530,330,612', '530,330,628'];

const PROOF_ROWS: ProofRow[] = [
  { label: 'Ladder created', sig: SNAP.ladderTx, slot: '—', result: 'Ladder PDA EhbFo44…1QYJ · S0 $61.27072737 · end 1796614815' },
  ...TRACTION.ticketMarkets.map((m, i) => ({
    label: `Rung ${m.rung} market created (CPI)`, sig: m.createRoundTx, slot: CREATE_SLOTS[i],
    result: `pm-AMM market ${shortHash(m.address)} · ${CREATE_CU[i]} CU`,
  })),
  ...SNAP.buys.map((b) => ({
    label: `Buy rungs ${b.rungs}`, sig: b.tx, slot: b.tx.startsWith('2yPD') ? '530,328,960' : '530,328,967',
    result: `${b.cu.toLocaleString('en-US')} CU · 2 legs, one tx`,
  })),
  ...SNAP.rungs.map((r, i) => ({
    label: `Resolve rung ${r.rung}`, sig: r.resolveTx, slot: RESOLVE_SLOTS[i],
    result: `Resolved ${r.outcome} from the stored print · ${RESOLVE_CU[i]} CU`,
  })),
  ...SNAP.rungs.map((r, i) => ({
    label: `Claim rung ${r.rung}`, sig: r.claimTx, slot: CLAIM_SLOTS[i],
    result: r.claimMusdc > 0 ? `Paid +${r.claimMusdc.toFixed(6)} mUSDC, 1:1` : 'No payout — rung did not land',
  })),
  // H-20 — the upgrade row links the CURRENT upgrade tx (qJe561oRUNA…, slot
  // 530,462,592), NOT the old 2pM5jH… upgrade that installed build
  // 8283d69d… nor the superseded V3 upgrade (4GWMgFmyg…, slot 530,367,482).
  // SNAP.upgradeTxV3 always points at the current upgrade so the link can
  // never drift back to a superseded tx. The Custom-27 proof row is one of
  // the 74 counted transactions (H-9, full union): the proof wall's count
  // re-derives from txCounts.
  { label: 'Program upgraded (SBPF v3)', sig: SNAP.upgradeTxV3, slot: '530,462,592', result: `.so sha256 ${SNAP.program.soSha256.slice(0, 16)}… · ${SNAP.program.soBytes.toLocaleString('en-US')} B` },
  { label: 'Non-straddling print refused (Custom 27)', sig: SNAP.custom27Tx, slot: '530,468,862', result: 'PrintNotCrossing — a print that does not straddle end was refused on-chain' },
  ...SNAP.negatives.map((n) => ({
    label: n.label, sig: n.tx, slot: '—', result: `Rejected as designed · ${n.code}`,
  })),
];

// ------------------------------------------------------------------- app
// Fix round 5, P1-7 (motion budget) — the pinned story owns its scroll
// state in THIS component, not in App. The round-4 quantization lever
// (Math.round(v*20)/20) cut the updates to ~21 per full scroll, but every
// one of those still re-rendered the WHOLE App — LiveChart, proof rows,
// verdicts, everything — on a 4x-throttled phone. Now the ~21 re-renders
// land on this small component only; App re-renders at most twice per pass
// (settled true/false, via onSettled, for the timing button above the
// story). The bar still rides the raw MotionValue, the rung/step thresholds
// still land on the 5% step boundaries, and the scrub behaviour is
// unchanged — only the render scope shrank. If the QA mean still misses
// 16.7ms, report it honestly; never fake the number.
// Fix round 6, P1-7 headroom lever: memoize the ladder so a coarser
// printProgress (see PinnedStory) actually skips re-renders. Defined here,
// in App.tsx — LadderSvg itself is untouched.
const MemoLadderSvg = memo(LadderSvg);

function PinnedStory({ livePriceUsd, reduce, priceCrossedCount, onSettled }: {
  livePriceUsd: number; reduce: boolean | null; priceCrossedCount: number; onSettled: (settled: boolean) => void;
}) {
  const storyRef = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: storyRef, offset: ['start start', 'end end'] });
  const [storyProgress, setStoryProgress] = useState(0);
  // ?static=1 (fullpage capture): the story renders in its SETTLED state —
  // all four rows revealed, progress bar full — instead of its unscrolled
  // state. Live scrolling is untouched.
  const staticMode = isStaticMode();
  const settledRef = useRef(staticMode);
  // Fix round 6, P1-7 (motion budget, mean clause only) — ONE more lever,
  // then stop: rAF-throttle the story scroll handler. useScroll can fire
  // 'change' several times per frame while the main thread is throttled
  // (scroll events keep arriving while rAF runs slow), and every event
  // ran setStoryProgress + the settled check. Now the latest value is
  // coalesced into a single state update per animation frame; the
  // progress bar still rides the raw MotionValue, so the scrub itself is
  // untouched, and the 5% quantization / rung thresholds are unchanged.
  // If the QA mean still misses 16.7ms, report it honestly; never fake
  // the number.
  const pendingRef = useRef<number | null>(null);
  const rafRef = useRef(0);
  useEffect(() => () => { if (rafRef.current) cancelAnimationFrame(rafRef.current); }, []);
  useMotionValueEvent(scrollYProgress, 'change', (v) => {
    pendingRef.current = v;
    if (rafRef.current) return;
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = 0;
      const latest = pendingRef.current;
      pendingRef.current = null;
      if (latest === null) return;
      const q = Math.round(latest * 20) / 20;
      setStoryProgress(q);
      const settled = q >= 0.75;
      if (settled !== settledRef.current) { settledRef.current = settled; onSettled(settled); }
    });
  });
  const barScale = useTransform(scrollYProgress, [0, 1], [0, 1]);
  const effProgress = staticMode ? 1 : storyProgress;
  // Fix round 6, P1-7 (motion budget, headroom bar) — ONE more lever, then
  // stop: the LadderSvg re-rendered on every 0.05 story step (~21 per pass),
  // reconciling its whole ~50-node SVG each time on a 4x-throttled phone.
  // Its printProgress input is now quantized to 0.1 (~10 steps per pass)
  // AND the SVG is memoized, so the in-between 0.05 steps skip the
  // re-render entirely. Rows/steps keep the 0.05 grid (rung thresholds
  // 0.15/0.35/0.55/0.75 unchanged) — only the print line moves coarser,
  // ~21 CSS px per step on mobile instead of ~11. That is the deliberate
  // trade H1 rejected; it stands ONLY if the CI scroll video shows no
  // visible stepping of the print line — if it steps, revert this and
  // report P1-7 as a residual. livePriceUsd is fetched once on mount, so
  // memo is not defeated by price updates during the scroll.
  const ladderProgress = staticMode ? 1 : Math.round(storyProgress * 10) / 10;
  const step = effProgress < 0.34 ? 0 : effProgress < 0.67 ? 1 : 2;
  const rungAt = [0.15, 0.35, 0.55, 0.75];
  // `crossed` is SCROLL progress — which receipt rows the reader has
  // revealed. It is NOT an outcome count and must never be quoted as one.
  const crossed = SNAP.rungs.filter((_, i) => effProgress >= rungAt[i]);
  // Pin track 140vh live (200vh stitched ~960px of blank paper; 140vh
  // keeps a ~420px scrub). In ?static=1 the story renders SETTLED, so the
  // track is its natural height (auto) — the stitched fullpage carries no
  // blank band. Live scrolling is untouched.
  return (
    <div ref={storyRef} style={{ height: staticMode ? 'auto' : '140vh' }}>
        <div className="jb-story__sticky">
          <div className="wrap">
            <div className="jb-story__grid">
              <div>
                {[
                  { n: 1, t: 'Buy', d: 'One ticket buys YES on every rung’s pm-AMM market — TWO transactions (rungs 1+2, then 3+4), 911,693 + 912,644 CU = 1,824,337 CU total.' },
                  { n: 2, t: 'Settle', d: 'At end, the resolver records the Pyth print and resolves each rung from it — permissionless, one call per rung.' },
                  { n: 3, t: 'Collect', d: 'Winning rungs pay 1:1. Rungs 1 and 2 paid +$1.707 and +$1.708; rungs 3 and 4 paid $0.' },
                ].map((s, i) => (
                  <div key={s.n} className={`jb-step ${step === i ? 'is-on' : step > i ? 'is-done' : ''}`}>
                    <span className="jb-step__n">{step > i ? '✓' : s.n}</span>
                    <span><b>{s.t}.</b> {s.d}</span>
                  </div>
                ))}
                <div className="jb-progress" aria-hidden="true">
                  <motion.div className="jb-progress__bar" style={{ scaleX: staticMode ? 1 : barScale }} />
                </div>
                <div className="jb-story__rows" aria-live="polite">
                  {crossed.length === 0 && (
                    <div className="jb-story__row">Scroll to reveal each rung&rsquo;s receipt row.</div>
                  )}
                  {crossed.map((r) => reduce || staticMode ? (
                    <div key={r.rung} className="jb-story__row">
                      R{r.rung} {r.offsetBps > 0 ? '+' : ''}{r.offsetBps} bps → {r.outcome} · claim {r.claimMusdc > 0 ? fmtSignedUsd(r.claimMusdc) : '$0'} · resolve <CopyHash sig={r.resolveTx} />
                    </div>
                  ) : (
                    <motion.div key={r.rung} className="jb-story__row"
                      initial={{ opacity: 0, scale: 0.92, rotate: -14 }}
                      animate={{ opacity: 1, scale: 1, rotate: -6 }}
                      transition={{ type: 'spring', stiffness: 420, damping: 22 }}>
                      R{r.rung} {r.offsetBps > 0 ? '+' : ''}{r.offsetBps} bps → {r.outcome} · claim {r.claimMusdc > 0 ? fmtSignedUsd(r.claimMusdc) : '$0'} · resolve <CopyHash sig={r.resolveTx} />
                    </motion.div>
                  ))}
                </div>
                {/* H-26 — the settled sentence states the PRICE truth:
                    4 of 4 resolved, 2 of 4 crossed (R3/R4 paid $0). */}
                {crossed.length === 4 && (
                  <div className="jb-story__row" style={{ borderStyle: 'solid' }}>
                    All four rungs settled — the print crossed {priceCrossedCount} of 4.{' '}
                    <a href="/app" onClick={(e) => { e.preventDefault(); go('/app'); }}>Open the app →</a>
                  </div>
                )}
                {/* P0-10 — not a coin flip: the four-rung shape, as in the
                    LiveChart payout table above. A step, approximate — said so. */}
                <NotCoinFlip />
                {/* P0-7 — the story payout table is DELETED: the LiveChart
                    payout table above is the ONE payout table on the page. */}
              </div>
              <div className="jb-ladder">
                <div className="jb-card" style={{ padding: 0, overflow: 'hidden' }}>
                  <div className="jb-figframe">
                    <span>Fig 1</span><span>THE LADDER</span>
                  </div>
                  <div className="jb-ladder__cap">
                    <span><b>Demo ladder</b> · S0 ${SNAP.ladder.baseSolUsd.toFixed(4)}</span>
                    <Tag kind="demo">DEMO</Tag>
                  </div>
                  <MemoLadderSvg printProgress={ladderProgress} livePriceUsd={livePriceUsd} idPrefix="story" />
                  <div className="jb-figframe jb-figframe--bottom">
                    <span>Scroll to settle</span>
                    <span className="jb-mono">PRINT ${SNAP.settlingPrint.priceUsd.toFixed(4)} · PUB {SNAP.settlingPrint.publishTime}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
  );
}

export default function App() {
  // History-API router (compliance F-01): /app, /ticket/:id, /verify, /how.
  // No react-router-dom (40 lines for four static routes); refresh-safe via
  // the vercel.json catch-all. Landing anchors from other routes scroll
  // after the landing mounts (see the hash effect below).
  const [route, setRoute] = useState(() => window.location.pathname + window.location.hash);
  useEffect(() => {
    const onPop = () => setRoute(window.location.pathname + window.location.hash);
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  const path = route.split('#')[0];
  const hash = route.includes('#') ? '#' + route.split('#')[1] : '';

  const lenisRef = useRef<Lenis | null>(null);
  const heroRef = useRef<HTMLElement>(null);
  const [live, setLive] = useState<LivePrice>(() => recordedPrice());
  const reduce = useReducedMotion();

  useEffect(() => {
    const ac = new AbortController();
    fetchLivePrice(ac.signal).then(setLive).catch(() => { /* stays RECORDED */ });
    return () => ac.abort();
  }, []);

  useEffect(() => {
    if (reduce) return;
    if (path !== '/') return;
    if (isStaticMode()) return; // capture mode: no smooth-scroll hijack
    if (new URLSearchParams(window.location.search).has('nolenis')) return;
    // Fix round 2, P1-7 (motion budget): no Lenis on touch / coarse-pointer
    // devices. Its perpetual rAF loop + scroll hijack is the heaviest
    // continuous main-thread cost while scrolling on mobile; native scroll
    // is the right feel there, and anchor scrolling falls back to
    // scrollIntoView (see goTo). Desktop keeps Lenis.
    if (window.matchMedia('(pointer: coarse)').matches) return;
    const lenis = new Lenis({ lerp: 0.1 });
    lenisRef.current = lenis;
    let raf = 0;
    const loop = (t: number) => { lenis.raf(t); raf = requestAnimationFrame(loop); };
    raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); lenis.destroy(); lenisRef.current = null; };
  }, [reduce, path]);

  // Scroll to a landing anchor after a route change (e.g. /how → /#live).
  useEffect(() => {
    if (path !== '/' || !hash) return;
    const t = window.setTimeout(() => {
      const el = document.querySelector(hash);
      if (el) el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth' });
    }, 80);
    return () => window.clearTimeout(t);
  }, [route, path, hash, reduce]);

  // GSAP hero motion (gsap 3.15.1, ScrollTrigger — the fantastical brief's
  // engine shelf): scroll-scrub parallax on the hero layers at different
  // depths (backdrop 0.08, mascots 0.18, arrow 0.28) + the H1 letter rise
  // (Split Text mechanics, own split — one letter span per character,
  // staggered 0.05 s). framer-motion keeps component transitions; GSAP owns
  // scroll-linked hero motion. Reduced motion: nothing runs, final pose.
  useEffect(() => {
    if (reduce || path !== '/') return;
    gsap.registerPlugin(ScrollTrigger);
    if (!heroRef.current) return;
    const ctx = gsap.context(() => {
      gsap.fromTo('.jb-hero-a__letters .jb-letter',
        { yPercent: 110 },
        { yPercent: 0, duration: 0.9, ease: 'power3.out', stagger: 0.05, delay: 0.15 });
      // Fix round 2, P1-7 (motion budget): scroll-scrub parallax is a
      // fine-pointer / desktop effect only. On touch devices it is pure
      // scroll cost (five scrubbed layers incl. the full-bleed backdrop)
      // with no pointer to drive it; the one-time letter rise above still
      // runs everywhere.
      if (window.matchMedia('(pointer: fine)').matches) {
        gsap.utils.toArray<HTMLElement>('[data-parallax]').forEach((el) => {
          const depth = parseFloat(el.dataset.parallax || '0.1');
          gsap.to(el, {
            yPercent: depth * 100,
            ease: 'none',
            scrollTrigger: { trigger: heroRef.current, start: 'top top', end: 'bottom top', scrub: 0.6 },
          });
        });
      }
    }, heroRef);
    return () => ctx.revert();
  }, [reduce, path]);

  const goTo = (hash: string) => (e: React.MouseEvent) => {
    e.preventDefault();
    const el = document.querySelector(hash);
    if (!el) return;
    if (lenisRef.current) lenisRef.current.scrollTo(el as HTMLElement, { offset: -72 });
    else el.scrollIntoView({ behavior: 'smooth' });
  };

  // Pinned-story scroll state lives in <PinnedStory> (fix round 5, P1-7).
  // App keeps only the one bit the timing button above the story needs:
  // whether all four receipt rows are revealed (progress >= 0.75).
  // That flips at most twice per pass, so a full scroll no longer
  // re-renders the whole landing.
  const [storySettled, setStorySettled] = useState(false);
  const staticMode = isStaticMode();
  // H-26 (fix round 3): the CLAIM comes from the price, not the scroll.
  // The recorded print ($61.2740) crossed only R1 ($61.1482) and R2
  // ($61.2095) — R3 ($61.3320) and R4 ($63.1088) held above it and paid $0.
  // 2 of 4 crossed; 4 of 4 settled (resolved).
  const priceCrossed = SNAP.rungs.filter((r) => SNAP.settlingPrint.priceUsd >= r.strikeUsd);


  // Hero layout: A (centred giant wordmark, sketch-A target) is the DEFAULT
  // (target brief 08:57 EET governs composition); B (left headline + mascots
  // right) is the alternate — open with ?hero=b. Backdrop (rebuild,
  // reference-study-2 rule 4): the DEFAULT is the DIAGONAL-FLOW image
  // (blob-field-diagonal-open.webp — the diagonal-flow generation, verified
  // identical to the reference PNG, mean channel diff 0.43): blue + purple +
  // green tubes flowing diagonally with a CLEAR OPEN CENTRE. ?blob=c opts
  // into the calm sparse wave; ?blob=open reframes the diagonal flow on its
  // open half. Dense tangled tube fields are banned outright by the user
  // (2026-12-07 09:17 EET) and are referenced nowhere.
  const heroLayout = typeof window !== 'undefined'
    && new URLSearchParams(window.location.search).get('hero') === 'b' ? 'b' : 'a';
  const blobVariant = typeof window !== 'undefined'
    ? new URLSearchParams(window.location.search).get('blob')
    : null;
  const blobSrc = blobVariant === 'c' ? '/images/blob-field-c-sparse.webp' : '/images/blob-field-diagonal-open.webp';
  const blobSrcSet = undefined;
  const blobImgStyle = { objectPosition: blobVariant === 'open' ? '20% 50%' : '50% 100%' };

  // Fix round 4, P1-1 — compact proof strip: the 4 proofs + Live SOL in
  // one short strip ON the first screen, in both hero layouts. The full
  // proof cards stay below the hero (unchanged); this strip is the
  // first-screen summary only. Every figure is the recorded run's or the
  // live price — no new claim: $2.40→$12 is the worked example, 2/4 rungs
  // paid is the recorded outcome, SOL is the live Pyth price (or RECORDED
  // fallback, same `live` the hero card reads).
  const proofStrip = (
    <div className="jb-proofstrip" aria-label="Proof at a glance">
      <span><b>Jump &amp; win</b> · $2.40→$12 · EXAMPLE</span>
      <span><b>No claim</b> · settles on chain</span>
      <span><b>Fixed risk</b> · $2.40</span>
      <span><b>Settled</b> · 2/4 paid · RECORDED</span>
      <span><b>Live SOL</b> · ${live.priceUsd.toFixed(4)} · {live.tag}</span>
    </div>
  );

  // Routes (AFTER all hooks — React hook order must not change).
  if (path === '/app') return <AppPage />;
  if (path === '/verify') return <VerifyPage />;
  if (path === '/how') return <HowPage />;
  if (path.startsWith('/ticket/')) return <TicketPage id={path.replace('/ticket/', '') || 'demo'} />;

  return (
    <div className="jb-landing">
      <CursorRing />
      <nav className="jb-nav" aria-label="Sections">
        <div className="jb-nav__in">
          <a className="jb-nav__brand" href="#top" onClick={goTo('#top')}><LogoMark size={28} /> Jumpback</a>
          <div className="jb-nav__links">
            <a href="/how" onClick={(e) => { e.preventDefault(); go('/how'); }}>How</a>
            <a href="#live" onClick={goTo('#live')}>Live</a>
            <a href="#threat" onClick={goTo('#threat')}>Threat</a>
            <a href="/verify" onClick={(e) => { e.preventDefault(); go('/verify'); }}>Verify</a>
            <a href="#receipt" onClick={goTo('#receipt')}>Receipt</a>
            <a className="jb-btn jb-btn--primary jb-nav__cta" href="/app" onClick={(e) => { e.preventDefault(); go('/app'); }}>Buy a ticket</a>
            <a className="jb-btn jb-btn--secondary jb-nav__cta" href="/app" onClick={(e) => { e.preventDefault(); go('/app'); }}>Connect Wallet</a>
          </div>
          <Tag kind="live">DEVNET</Tag>
        </div>
      </nav>

      {/* Weekly ticker — MARQUEE (rebuild, reference-study-2 rule 12): full-bleed
          band, our weekly rhythm in black condensed uppercase, cropped at
          both edges. Two identical spans for the seamless -50% loop; pauses
          on hover; static under reduced motion (styles.css). This replaces
          the fix-round-2 static band (P2-5/F-32): the rebuild brief's
          checklist requires the marquee. Words unchanged, verbatim. */}
      <div className="jb-ticker" aria-hidden="true">
        <div className="jb-ticker__track">
          <span>
            FRIDAY PAYDAY <b>•</b> SOL CAN JUMP BEFORE THEN <b>•</b> $2.40 IS THE MOST YOU CAN LOSE · EXAMPLE <b>•</b> SETTLES ON THE PYTH PRINT <b>•</b> NO FORM, NO CLAIM <b>•</b>{' '}
          </span>
          <span>
            FRIDAY PAYDAY <b>•</b> SOL CAN JUMP BEFORE THEN <b>•</b> $2.40 IS THE MOST YOU CAN LOSE · EXAMPLE <b>•</b> SETTLES ON THE PYTH PRINT <b>•</b> NO FORM, NO CLAIM <b>•</b>{' '}
          </span>
        </div>
      </div>

      {/* (1) Hero — user direction 2026-12-07 07:51 EET (user-sketch-ideas-brief.md).
          Layout A (centred giant wordmark) is the default; layout B (left
          headline + lead + CTAs, mascots right) is the alternate (?hero=b).
          The lead sentence is ONE merged sub (leadline + lead, verbatim) on
          the icy ground panel. Rebuild (reference-study-2): the hero is a pale-
          ice PANEL inset on the near-black ground; the diagonal-flow tube
          field is a band behind the wordmark, masked into the ice; the
          figures OVERLAP the wordmark's edges (rule 6 layer order) — the
          runner jumps over its top, the SOL coin peeks from behind its
          top-right, the green arrow rises in front at the right, the $2.40
          stub overlaps the ground panel's top-right corner. The old in-flow
          decor row above the wordmark is deleted — it read flat, which the
          user rejected 2026-12-07 15:40 EET. Overlaps touch letter EDGES
          only, never a letter body (P0-1 "MPBAC" stays fixed). */}
      {heroLayout === 'a' ? (
        <header id="top" className="jb-hero jb-hero--a" ref={heroRef}>
          <div className="jb-hero__grain" aria-hidden="true" />
          <div className="wrap">
            <div className="jb-hero-a__stage">
              <div className="jb-hero-a__backdrop" aria-hidden="true" data-parallax="0.08">
                <img src={blobSrc} srcSet={blobSrcSet} sizes="100vw" alt="" style={blobImgStyle} />
              </div>
              <p className="jb-eyebrow">SOL · Friday 20:00 UTC · Pyth print · devnet</p>
              <div className="jb-hero-a__wordwrap">
                {/* Fix round 5, N-28 — vector tubes behind the wordmark (see
                    WordmarkTubes): they cross the centre at every width,
                    where the photo backdrop shows only its empty centre. */}
                <div aria-hidden="true" className="jb-hero-a__tubes"><WordmarkTubes /></div>
                <div aria-hidden="true" className="jb-grounded jb-hero-a__coin-ov">
                  <CoinSticker coin="sol" size={96} />
                </div>
                <div className="jb-hero-a__word">
                  {reduce ? (
                    <h1 className="jb-cond" style={{ fontSize: 'clamp(3.5rem, 17.5vw, 15rem)' }}>Jumpback</h1>
                  ) : (
                    <h1 className="jb-cond jb-hero-a__letters" aria-label="Jumpback" style={{ fontSize: 'clamp(3.5rem, 17.5vw, 15rem)' }}>
                      {'Jumpback'.split('').map((ch, i) => (
                        <span key={i} style={{ display: 'inline-block', overflow: 'hidden' }}>
                          <span className="jb-letter" style={{ display: 'inline-block' }}>{ch}</span>
                        </span>
                      ))}
                    </h1>
                  )}
                </div>
                <div aria-hidden="true" className="jb-grounded jb-hero-a__runner-ov"><RunningTicket /></div>
                <div aria-hidden="true" className="jb-grounded jb-hero-a__arrow-ov"><GreenJumpArrow /></div>
              </div>
              {/* P1-1 + F-10/N-9 — ONE merged sub (leadline + lead, verbatim)
                  on B5's icy .jb-hero__ground panel: the text block sits on
                  light ground at every width, never on saturated blue. The
                  F-07 holder face follows as its own line in the same panel. */}
              <div className="jb-hero__ground">
                {/* $2.40 stub (rule 6): tilted, overlapping the ground
                    panel's top-right corner, in front of the pale
                    background. The panel's top padding clears the lead. */}
                <div aria-hidden="true" className="jb-grounded jb-hero-a__stub-ov"><PriceTicket /></div>
                <p className="jb-hero__lead">
                  Your pay lands Friday but <b>SOL</b> can <span className="jb-jumpword">jump</span> before then.
                  A $2.40 ticket pays you $3 for every 3% it jumps, up to $12 — no form, no claim, and $2.40 is the most you can lose. <Tag kind="example">WORKED EXAMPLE</Tag>
                </p>
                <div className="jb-worst">
                  <b>Worst case: you lose $2.40.</b> No margin call, no liquidation — the ticket cannot lose more
                  than its price. <Tag kind="example">EXAMPLE</Tag>
                </div>
                {proofStrip}
                <div className="jb-hero__ctas">
                    <a className="jb-btn jb-btn--primary" href="/app" onClick={(e) => { e.preventDefault(); go('/app'); }}>
                      Buy a ticket <span className="jb-btn__arrow">→</span>
                    </a>
                  <a className="jb-btn jb-btn--secondary" href="#how" onClick={goTo('#how')}>See how it works</a>
                </div>
              </div>
              <p className="jb-hero-a__holder">
                Holder of the recorded ticket: <CopyHash sig={SNAP.buyer} kind="addr" /> (team wallet — one of 3 buyer wallets; re-frozen 2026-12-07 20:46 UTC)
              </p>
            </div>
          </div>
        </header>
      ) : (
        <header id="top" className="jb-hero jb-hero--b" ref={heroRef}>
          <div className="jb-hero-a__backdrop" aria-hidden="true">
            <img src={blobSrc} srcSet={blobSrcSet} sizes="100vw" alt="" style={blobImgStyle} />
          </div>
          <div className="jb-hero__grain" aria-hidden="true" />
          <div className="wrap">
            <div className="jb-hero__grid">
              <div className="jb-hero__copy">
                <p className="jb-eyebrow">SOL · Friday 20:00 UTC · Pyth print · devnet</p>
                {reduce ? (
                  <h1 className="jb-cond">Jumpback</h1>
                ) : (
                  <h1 className="jb-cond" aria-label="Jumpback">
                    <span style={{ display: 'block', overflow: 'hidden' }}>
                      <motion.span style={{ display: 'inline-block' }}
                        initial={{ y: '110%' }} animate={{ y: '0%' }}
                        transition={{ type: 'spring', stiffness: 260, damping: 17 }}>Jumpback</motion.span>
                    </span>
                  </h1>
                )}
                {/* P1-1 + F-10/N-9 — one merged sub on icy ground (as in A). */}
                <div className="jb-hero__ground">
                  <p className="jb-hero__lead">
                    Your pay lands Friday but <b>SOL</b> can <span className="jb-jumpword">jump</span> before then.
                    A $2.40 ticket pays you $3 for every 3% it jumps, up to $12 — no form, no claim, and $2.40 is the most you can lose. <Tag kind="example">WORKED EXAMPLE</Tag>
                  </p>
                  <div className="jb-worst">
                    <b>Worst case: you lose $2.40.</b> No margin call, no liquidation — the ticket cannot lose more
                    than its price. <Tag kind="example">EXAMPLE</Tag>
                  </div>
                  {proofStrip}
                  <div className="jb-hero__ctas">
                      <a className="jb-btn jb-btn--primary" href="/app" onClick={(e) => { e.preventDefault(); go('/app'); }}>
                        Buy a ticket <span className="jb-btn__arrow">→</span>
                      </a>
                    <a className="jb-btn jb-btn--secondary" href="#how" onClick={goTo('#how')}>See how it works</a>
                  </div>
                </div>
              </div>
              {/* Mascot scene — blob field behind, big purple ticket below, the
                  SOL coin jumping over it, the running ticket jumping over the
                  headline's right end, the green arrow rising through it. */}
              <div className="jb-scene" aria-label="Jumpback mascots: the running ticket and the SOL coin jumping over the big purple ticket">
                <div className="jb-scene__blobs" aria-hidden="true"><BlobField /></div>
                <div className="jb-scene__ticket jb-grounded"><BigPurpleTicket /></div>
                <div className="jb-scene__coin jb-grounded"><SolCoinCharacter /></div>
                <div className="jb-scene__runner jb-grounded"><RunningTicket /></div>
                <div className="jb-scene__arrow jb-grounded"><GreenJumpArrow /></div>
              </div>
            </div>
          </div>
        </header>
      )}

      {/* Proof section (fix round 3, P0-7): the proof row (4 cards + Live
          SOL) + mini ladder + big purple ticket moved OUT of the hero
          panel into their own section directly below it, so the hero is
          a first-screen panel again (wordmark, mascots, lead, both CTAs
          on the first screen at 1440/820/390). All content stays on the
          page — nothing is cut. Layout B never carried these in its hero,
          so the section renders for layout A only. */}
      {heroLayout === 'a' && (
        <section className="jb-proofsection" aria-label="Why the ticket works">
          <div className="wrap">
            {/* Big-words showcase (clone: reference big-words block) — our
                own words, verbatim from the lead sentence above: the ticket
                pays $3 for every 3%, up to $12. */}
            <div className="jb-bigwords" aria-label="Every 3 percent pays 3 dollars, up to 12 dollars">
              <p className="jb-bigwords__line">Every 3%</p>
              <p className="jb-bigwords__line jb-bigwords__line--it">Pays $3</p>
              <p className="jb-bigwords__line">Up to $12</p>
            </div>
            <div className="jb-proofsection__duo">
              <div className="jb-hero-a__ticket jb-grounded" style={{ maxWidth: 300 }}><BigPurpleTicket /></div>
              {/* F-06 — mini live ladder frame: the halftone ridgeline
                  (B4, render-ready) directly above the mini LadderSvg.
                  NOTE: the follow-up asked for <Ridgeline height={96}
                  idPrefix="hero" /> — the committed figures.tsx Ridgeline
                  takes no props (B4's props are uncommitted), so the bare
                  form mounts here; upgrade to height={96} idPrefix="hero"
                  the moment B4's figures.tsx lands. */}
              <div className="jb-card" style={{ maxWidth: 400, margin: '28px auto 0', padding: 16 }}>
                <div className="jb-ladder__cap">
                  <span><b>Mini ladder</b> · the recorded demo run</span>
                  <Tag kind="demo">DEMO</Tag>
                </div>
                <Ridgeline />
                <LadderSvg livePriceUsd={live.priceUsd} idPrefix="hero" />
              </div>
            </div>
            {/* Proof row (rebuild, rule 6): 4 proof cards + the Live SOL
                card. Live price, never mock — same code as before, only
                the location moved (out of the hero panel, fix round 3). */}
            <div className="jb-proofrow" aria-label="Why the ticket works">
              <div className="jb-proofcard">
                <ProofIcon kind="jump" />
                <b>Jump &amp; Win</b>
                <span>Get paid when SOL moves up — a $2.40 ticket pays $3 for every 3% it jumps, up to $12.</span>
                <Tag kind="example">WORKED EXAMPLE</Tag>
              </div>
              <div className="jb-proofcard">
                <ProofIcon kind="noclaim" />
                <b>No Claim</b>
                <span>Just hold the ticket. No form, no claim — settlement is on-chain.</span>
              </div>
              <div className="jb-proofcard">
                <ProofIcon kind="fixed" />
                <b>Your Risk is Fixed</b>
                <span>Max loss: $2.40. The ticket cannot lose more than its price — no margin call, no liquidation.</span>
                <Tag kind="example">WORKED EXAMPLE</Tag>
              </div>
              <div className="jb-proofcard">
                <ProofIcon kind="instant" />
                <b>Instant Settlement</b>
                <span>Automatically. Winners claim 1:1 in mUSDC — rungs 1–2 paid +$1.707 / +$1.708 on devnet.</span>
                <Tag kind="recorded">RECORDED</Tag>
              </div>
              <div className="jb-proofcard jb-proofcard--live">
                <span className="jb-proofcard__livehead"><i className="jb-dot jb-dot--ok" /> Live SOL</span>
                {reduce ? <CoinSticker coin="sol" size={84} /> : <Coin3D size={84} />}
                <span className="jb-price">${live.priceUsd.toFixed(4)}</span>
                {live.tag === 'LIVE' ? <Tag kind="live">LIVE</Tag> : <Tag kind="recorded">RECORDED</Tag>}
                <span className="jb-mono" style={{ fontSize: 12 }}>Pyth push · pub {live.publishTime}</span>
                <a href="#live" onClick={goTo('#live')}>See the chart ↓</a>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Timing strip — structure from the sketch, facts ours only. The proof
          row (4 cards + Live SOL) now lives in the proof section directly
          below the hero (fix round 3, P0-7), not inside the hero panel. */}
      <div className="wrap">
        <div className="jb-timing">
          <ProofIcon kind="calendar" />
          <div>
            <b>Your payday + SOL&rsquo;s jump = perfect timing</b>
            <span>Your paycheck lands Friday — SOL can jump before then. The ticket pays when the price does.</span>
          </div>
          {/* F-20 / H-26 — the CTA changes when the fourth row is revealed.
              The wording is the PRICE truth, never the scroll count: the
              print crossed 2 of 4 rungs, and all 4 settled (resolved). */}
          <a className="jb-btn jb-btn--secondary" href="/app" onClick={(e) => { e.preventDefault(); go('/app'); }}>{(storySettled || staticMode) ? `All 4 rungs settled — ${priceCrossed.length} of 4 crossed · open the app` : 'Open the app'} <span className="jb-btn__arrow">→</span></a>
        </div>

      {/* P0-1 — live traction strip, directly under the hero. Five figures from
          the committed on-chain count; one source of truth with the stats
          below. Team wallets counted separately; independent testers read 0. */}
      <TractionStrip />
      </div>

      {/* (2) Live chart + big-number strip — the chart is the product */}
      <section id="live" aria-label="Live chart and traction">
        <div className="wrap">
          <Reveal>
            <p className="jb-sectionlabel">Live — the chart is the product, not a picture of it</p>
            <h2 className="jb-h2">The ladder, live.</h2>
            <p className="jb-lede">Real Pyth prints, the demo run&rsquo;s own strikes, and the Friday-spec rungs in the table below.
              Gaps between prints are shown as gaps; nothing is backfilled.</p>
          </Reveal>
          {/* P0-13 — "This week": what is live now, what ends when, what comes
              next. The Friday ladder is live — said plainly, never a stale one.
              P0-5 compact timeline: the recorded ticket's five stages, all done. */}
          <ThisWeekStrip />
          <StatusTimeline compact />
          <Reveal delay={80}>
            <div className="jb-card jb-livecard">
              <div className="jb-ladder__cap">
                <span><b>Live chart</b> · Pyth SOL/USD · devnet</span>
                <span className="jb-mono">rungs pay $3 / $6 / $9 / $12 per $100 planned</span>
              </div>
              <div style={{ padding: 16 }}>
                <LiveChart />
              </div>
              <p style={{ margin: '0 16px 16px', fontSize: 14, color: 'var(--jb-muted)' }}>
                Rung probabilities are a MODEL at 75% vol (BUILD-PLAN §7) — the live quote comes from the
                pm-AMM pools, never from the model.
              </p>
            </div>
          </Reveal>
          {/* P0-7/N-3 — the CountUp KPI strip is DELETED: it was the second
              traction presentation, and its count-up printed false proof
              numbers on first paint. The one static strip is B3's
              TractionStrip above the ticker (gross $4.00 volume, 24 distinct
              market txs); the buy CU figures 911,693 / 912,644 live in its
              sublabel, in story step 1, and in the proof table below (F-05). */}
          {/* The Jump Arc — the week's ladder at a glance, kept from the first
              hero: the stepped ribbon, the four rung notches, the Friday line. */}
          <Reveal delay={160}>
            <div className="jb-card" style={{ marginTop: 32, padding: 24 }}>
              <p className="jb-sectionlabel">The week, at a glance</p>
              <div className="jb-arc" style={{ marginTop: 8 }}>
                <JumpArc />
                <div className="jb-arc__legend" aria-label="Rung legend">
                  <span><i className="jb-dot" /> Mon</span>
                  <span>+3% → $3</span>
                  <span>+6% → $6</span>
                  <span>+9% → $9</span>
                  <span>+12% → $12</span>
                  <span><i className="jb-dot jb-dot--ok" /> Friday 20:00 UTC · the print settles it</span>
                </div>
                <p style={{ fontSize: 13, color: 'var(--jb-muted)', marginTop: 8 }}>
                  The +3/+6/+9/+12% rungs are the Friday ladder spec. The chart above draws the recorded demo
                  run's print (demo offsets −20/−10/+10/+300 bps) — the rungs and the print come from different
                  runs, and the legend says so.
                </p>
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      {/* (3) Pinned scroll story — the signature interaction */}
      <section id="how" aria-label="How it works">
        <div className="wrap">
          <Reveal>
            <p className="jb-sectionlabel">How it works — buy, settle, collect</p>
            <h2 className="jb-h2">Scroll the print across the ladder.</h2>
            <p className="jb-lede">Each rung the print crosses stamps itself and prints its receipt row. This is the
              recorded demo run — DEMO offsets, S0 $61.27072737, end {fmtTime(SNAP.ladder.endTs)}.</p>
          </Reveal>
          {/* P0-5 — ticket status timeline (full): the recorded ticket's five
              stages, each with its timestamp or tx link; the one primary action
              is to see the receipt. */}
          <StatusTimeline goTo={goTo} />
        </div>
        <PinnedStory livePriceUsd={live.priceUsd} reduce={reduce} priceCrossedCount={priceCrossed.length} onSettled={setStorySettled} />
        {/* /how — the trust pages. P0-2 pre-sign transparency, P0-6 trust story,
            P0-7 failure modes, P0-9 perp comparison, P0-11 fees, P0-14 faucets,
            P0-15 honest answers, P0-8 sources. All from the recorded run. */}
        <div className="wrap">
          <TransparencyPanel />
          <TrustStory />
          <FailureModes />
          <PerpComparison livePriceUsd={live.priceUsd} />
          <FeeDisclosure />
          <FaucetPanel />
          <HonestFAQ />
          <SourcesStrip />
        </div>
      </section>

      {/* Why the pm-AMM — Spark bounty criterion 2, explicit */}
      <section id="why" aria-label="Why the pm-AMM">
        <div className="wrap">
          <Reveal>
            <p className="jb-sectionlabel">Why the pm-AMM — Spark bounty criterion 2</p>
            <h2 className="jb-h2">The ticket IS a pm-AMM market.</h2>
            <p className="jb-lede">Every rung is a pm-AMM market. Every buy is a swap. Every claim is a 1:1 redemption.
              Remove the pm-AMM and there is no ticket — it is the core, not a side feature and not a mock.</p>
          </Reveal>
          <Reveal delay={80}>
            <div className="jb-coins" role="list" aria-label="The coins of the ticket">
              {([
                ['sol', 'SOL', 'The jump — what the ticket pays on'],
                ['usdc', 'mUSDC', 'The ticket price and the payout, 1:1'],
                ['yes', 'YES', 'Right — the print crossed the rung'],
                ['no', 'NO', 'Not crossed — the rung pays $0'],
              ] as const).map(([coin, label, meaning]) => (
                <div className="jb-coin" role="listitem" key={coin}>
                  <CoinSticker coin={coin} size={104} />
                  <b>{label}</b>
                  <span>{meaning}</span>
                </div>
              ))}
            </div>
          </Reveal>
          <Reveal delay={100}>
            {/* Fix round 4, N-36: stack at 390px — the three ~90px columns
                read as three threads. The --slots "Slot" label does NOT
                apply here (3rd column is "What the pm-AMM does"). */}
            <table className="jb-proof-table jb-proof-table--stack">
              <thead><tr><th>Instead of</th><th>What breaks</th><th>What the pm-AMM does</th></tr></thead>
              <tbody>
                <tr>
                  <td><b>Order book</b></td>
                  <td>Needs a counterparty at your exact strike and size. On devnet the book is empty — a Friday ticket may never fill.</td>
                  <td>The pool is always the counterparty. 1 YES + 1 NO always redeems for 1 USDC, so the ticket always has a price.</td>
                </tr>
                <tr>
                  <td><b>LMSR</b></td>
                  <td>The market maker moves the price against you as you buy, and holds the inventory risk. Cost grows with size.</td>
                  <td>YES↔NO swaps are free and the redeem value is fixed at 1 USDC — no maker holds your risk.</td>
                </tr>
                <tr>
                  <td><b>Constant-product AMM</b></td>
                  <td>Price is a ratio of reserves. A binary payoff needs an external resolver and a second hop to redeem — and slippage on lumpy outcomes.</td>
                  <td>The payoff IS the token: 1 winning token = 1 USDC. Redemption is one instruction, no second market.</td>
                </tr>
                <tr>
                  <td><b>Parimutuel</b></td>
                  <td>Your payout depends on the final pool split. You don&rsquo;t know what you win when you buy.</td>
                  <td>The payout is fixed when you buy — 1 token = 1 USDC if right — so the ticket can print its payout on its face.</td>
                </tr>
              </tbody>
            </table>
          </Reveal>
          <Reveal delay={150}>
            <div className="jb-coreproof">
              <p>
                <b>What it makes possible that they don&rsquo;t:</b> a ticket whose payout is printed before you sign, whose
                market always exists because the pool is the counterparty, and whose settlement is one authority call the
                ticket program makes itself by CPI — no keeper, no vote, no second market to redeem through.
              </p>
            </div>
            <p className="jb-mono" style={{ fontSize: 13, color: 'var(--jb-muted)', overflowWrap: 'anywhere', marginTop: 20 }}>
              Depth: resolver creates, buys, resolves and claims by CPI into the official program {SNAP.pmAmm} · 2% fee on the
              USDC leg only · two legs is the atomic ceiling under the 1,400,000 CU cap · markets last ≥ 302 s.
            </p>
          </Reveal>
        </div>
      </section>

      {/* (4) Threat shatter — the one dark band. No generated backdrop here:
          threat-backdrop-dark.webp is the same dense-tangle family the user
          rejected 2026-12-07 09:17 EET, so it stays unreferenced until the
          user judges it separately; the section falls back to its plain
          dark background. File left on disk, unreferenced. */}
      <section id="threat" className="jb-dark" aria-label="The threat and the fix">
        <div className="wrap">
          <Reveal>
            <p className="jb-sectionlabel" style={{ color: 'var(--jb-dark-muted)' }}>The threat — stated plainly</p>
            <h2 className="jb-h2">One hole decides whether the ticket is fair.</h2>
            <p className="jb-lede" style={{ color: 'var(--jb-dark-muted)' }}>
              The settlement price is a Pyth print. Whoever posts the print after end decides what the ticket pays —
              unless the program refuses every print except the one that straddles end.
            </p>
          </Reveal>
          <div className="jb-shatter__grid">
            <Reveal>
              <div className="jb-card jb-shatter__card">
                {/* H-19 — PAST tense throughout: the hole describes the
                    PRE-UPGRADE rule. The shipped program is upgraded (Custom
                    27 refuses non-straddling prints), so the card must not
                    say the hole is "live in the shipped program" while the
                    fix is proven live in it. */}
                <h3>The hole: the cranker picked the print.</h3>
                <p className="jb-muted">Before the upgrade, the resolver recorded the first Pyth update the cranker posted after end. A cranker
                  who waited could post a later print that favoured one side — the settlement price was whoever shouted first,
                  not the price at end.</p>
                {/* P1-16 — the superseded formula stays READABLE: no
                    strikethrough across the key sentence, just a tag. */}
                <p className="jb-formula">recorded = first update posted after end <Tag kind="recorded">SUPERSEDED — PRE-UPGRADE RULE</Tag></p>
                <svg className="jb-crack" viewBox="0 0 400 90" fill="none" aria-hidden="true">
                  <path d="M20 84 L90 52 L150 66 L210 22 L268 44 L330 10 L380 30" stroke="#c2410c" strokeWidth="2" strokeLinecap="round" />
                  <path d="M210 22 L196 58 M268 44 L300 72" stroke="#c2410c" strokeWidth="1.4" strokeLinecap="round" opacity="0.7" />
                </svg>
                <p className="jb-mono" style={{ fontSize: 12, color: 'var(--jb-dark-muted)' }}>Status: closed by the upgrade below — this card describes the PRE-UPGRADE rule (build {SNAP.program.previousSoSha256.slice(0, 8)}…); the shipped program ({SNAP.program.soSha256.slice(0, 8)}…) refuses non-straddling prints.</p>
              </div>
            </Reveal>
            <Reveal delay={120}>
              <div className="jb-card jb-shatter__card" style={{ borderColor: 'var(--jb-accent)' }}>
                <h3>The fix: the strict crossing rule.</h3>
                <p className="jb-muted">Accept only the update that straddles end. Anything else is refused with the new
                  error <b>PrintNotCrossing</b> — a keeper to save the crossing update and re-post it is
                  planned, not yet proven: 7 ladders have lost their prints and no re-post has ever succeeded
                  (re-frozen 2026-12-07 20:46 UTC).</p>
                <PythPrint />
                {/* P1-16 — legend dots are light on the dark ground (the old
                    ink dots were invisible here); the prohibition sign
                    anchoring is B4's (inside PythPrint, figures.tsx). */}
                <div className="jb-figlegend" aria-label="Print figure legend">
                  <span><i className="jb-dot" style={{ background: '#93c5fd' }} /> prev_publish_time</span>
                  <span><i className="jb-dot jb-dot--accent" style={{ background: '#fb923c' }} /> end — Friday 20:00 UTC</span>
                  <span><i className="jb-dot" style={{ background: '#93c5fd' }} /> publish_time</span>
                  <span><i className="jb-dot jb-dot--bad" style={{ background: '#f87171' }} /> later print — refused</span>
                </div>
                <p className="jb-formula">accept only prev_publish_time &lt; end ≤ publish_time<br />reject prev_publish_time == publish_time · reject prev_publish_time == 0<br />validate owner · discriminator · Full verification level · feed_id</p>
                <p style={{ marginTop: 16 }}><Tag kind="live">PROVEN LIVE</Tag></p>
                <p className="jb-mono" style={{ fontSize: 12, color: 'var(--jb-dark-muted)' }}>
                  Upgrade <CopyHash sig={SNAP.upgradeTxV3} /> · a print that does not straddle end was refused on-chain (Custom 27) <CopyHash sig={SNAP.custom27Tx} /> · program hash 3d543a8a… (live).
                  {/* F-18 — the three ordered txs, linked in this section: the
                      later-print refusal (Custom 24) and the two direct-resolve
                      refusals (6008). */}
                  <br />The old rule&rsquo;s refusals, on-chain: later print cannot overwrite the first (Custom 24) <CopyHash sig={negTx('4EAcknh4mS')} /> · direct resolve by a wallet refused (6008) <CopyHash sig={negTx('28KvpMqVZq')} /> · <CopyHash sig={negTx('37zkQgjkdB')} />
                </p>
                <p>No full lifecycle under the strict rule has completed yet — the only evidence is the Custom-27 refusal.</p>
              </div>
            </Reveal>
          </div>
        </div>
      </section>

      {/* (5) Proof wall — the prototype's /verify surface (P0-1 links here). */}
      <section id="proof" aria-label="Proof">
        <span id="verify" />
        <div className="wrap">
          <Reveal>
            <p className="jb-sectionlabel">Proof wall — every row is a real transaction</p>
            <h2 className="jb-h2">Don&rsquo;t take our word for it. Take the chain&rsquo;s.</h2>
            {/* H-9 — the total re-derives from txCounts (2729, full union:
                evidence ∪ ticket-program signatures), and the table states
                what it shows: PROOF_ROWS.length key rows. /verify lists the
                named rows and re-derives the full total. */}
            <p className="jb-lede">{SNAP.txCounts.total} transactions on devnet ({SNAP.txCounts.evidenceRows} evidence rows + {SNAP.txCounts.namedExtras} named extras + {SNAP.txCounts.furtherProgramSig} further program invocations + {SNAP.txCounts.sweepSig} sweep) — the union of the evidence file and all {SNAP.txCounts.programSigTotal} ticket-program signatures (overlap {SNAP.txCounts.unionOverlap}), counted {SNAP.txCounts.asOf} (newest program signature slot {SNAP.txCounts.asOfSlot.toLocaleString('en-US')}). The {PROOF_ROWS.length} key rows are in the fold below — click any hash to open it on the explorer, or copy it with the Copy button. /verify lists the named rows and re-derives the full {SNAP.txCounts.total}.</p>
          </Reveal>
          {/* P0-3 — per-rung proof verdicts (strike, print, crossing check,
              outcome, payout, settle tx, PASS badge; each card also carries its
              P0-12 implied chance). P0-4 — rules locked at creation, recompute
              them here. */}
          {/* B3 fix round 2 (P0-7 — page length): the per-rung verdicts and
              the full transaction table live in full on /verify. On the
              landing they are folded CLOSED — the page was re-printing them
              after the chart table already showed the payouts. RulesLocked
              stays open: it is the interactive recompute, not a repeat. */}
          {/* P1-8 caveat (fix round 3): in ?static=1 capture mode the fold
              renders OPEN, so the PARTIAL badges are visible in the evidence
              again. Live default stays closed. */}
          <details className="jb-fold" open={staticMode}>
            <summary><b>Per-rung verdicts — strike, print, payout, settle tx</b> · full detail on /verify</summary>
            <ProofVerdicts />
          </details>
          <RulesLocked />
        </div>
        <div className="wrap">
          <details className="jb-fold">
            <summary><b>All {PROOF_ROWS.length} transactions — every hash, linked</b> · full table on /verify</summary>
            <table className="jb-proof-table jb-proof-table--stack jb-proof-table--slots">
              <thead><tr><th>Step</th><th>Transaction</th><th>Slot</th><th>Result</th></tr></thead>
              <tbody>
                {PROOF_ROWS.map((r) => (
                  <tr key={r.sig + r.label}>
                    <td>{r.label}</td>
                    <td className="jb-mono"><CopyHash sig={r.sig} /></td>
                    <td className="jb-mono">{r.slot}</td>
                    <td>{r.result}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p style={{ marginTop: 12 }}>
              <a href="/verify" onClick={(e) => { e.preventDefault(); go('/verify'); }}>Verify every row →</a>
            </p>
          </details>
        </div>
      </section>

      {/* (6) Checklist & receipt */}
      <section id="receipt" aria-label="Checklist and receipt">
        <div className="wrap">
          <Reveal>
            <p className="jb-sectionlabel">Judge checklist — honest statuses, nothing padded</p>
            <h2 className="jb-h2">What works, what doesn&rsquo;t — yet.</h2>
          </Reveal>
          <div className="jb-check__grid">
            <Reveal>
              <ul className="jb-check">
                {[
                  { s: 'DONE', t: 'Ticket buys YES/NO on the official pm-AMM', n: '15 tickets sold (re-frozen 2026-12-07 20:46 UTC): 15 on-chain tickets at $4.00 each — 1 on the v3-run ladder, 6 on short ladders, 8 on the Friday ladder; $60.00 gross volume ($58.80 net + $1.20 fee). The recorded demo run is separate: 4 rungs, 2 buy txs, $4.00 gross.', links: SNAP.buys.map((b) => ({ label: `buy rungs ${b.rungs}`, href: txUrl(b.tx) })) },
                  { s: 'DONE', t: 'Ladder resolves from the stored Pyth print', n: '4/4 rungs resolved · winning side 1 = YES, 2 = NO, on-chain', links: SNAP.rungs.map((r) => ({ label: `R${r.rung}`, href: txUrl(r.resolveTx) })) },
                  { s: 'DONE', t: 'Claims pay 1:1', n: '+$1.707 / +$1.708 landed in the buyer wallet', links: SNAP.rungs.filter((r) => r.claimMusdc > 0).map((r) => ({ label: `R${r.rung} claim`, href: txUrl(r.claimTx) })) },
                  { s: 'DONE', t: 'Unique-print strict rule (Option A)', n: 'Proven live in the upgrade run — a non-straddling print was refused (Custom 27). This demo run’s own prev_publish_time was not stored, so its check stays open on the proof verdicts.', links: [{ label: 'Custom 27 proof', href: txUrl(SNAP.custom27Tx) }, { label: 'upgrade', href: txUrl(SNAP.upgradeTxV3) }] },
                  { s: 'TESTED', t: 'max_cost revert', n: 'BUILD-PLAN §9 — refused on-chain (Custom 28) on the current build', links: [{ label: 'Custom 28 proof', href: txUrl(SNAP.maxCostTx) }] },
                  { s: 'TESTED', t: 'Creator-fee sweep', n: 'Swept live on v3 rung 1 — 10,000 raw mUSDC to the round creator (slot 530,474,904); rungs 2–4 fees not yet swept', links: [{ label: 'sweep tx', href: txUrl('3pDhaMn9QNR6gmhd31qxpT1eUjjsg6aYq8sQsL7aJgpgK2AUH6fH9gAPNdyKBmPWqP2vYWTyS4f7NFJSg17raSET') }] },
                  { s: 'DONE', t: 'Real-strike Friday ladder', n: 'LIVE: ladder 1797019200, S0 $60.1639, strikes $61.9688 / $63.7737 / $65.5786 / $67.3835 (+300 / +600 / +900 / +1200 bps), 8 tickets sold (re-frozen 2026-12-07 20:46 UTC)', links: [{ label: 'Friday ladder', href: 'https://explorer.solana.com/address/4kiU2sHVnfPgRXmRMYFehJWnQ4VtsUXa7u1uWLdRpRux?cluster=devnet' }] },
                  { s: 'NOT DONE', t: 'Authority move off a single key', n: 'Single-key upgrade authority, disclosed', links: [] },
                  { s: '0', t: 'Independent tester loop', n: '3 buyer wallets, 0 independent testers (re-frozen 2026-12-07 20:46 UTC) — the gap to close', links: [] },
                  { s: 'NOT DONE', t: 'Public repo + short demo', n: 'Public repo: live (link in the footer). Short demo: BUILD-PLAN item — no public short demo exists yet; the desktop + mobile scroll videos are QA captures in a private directory, not a public demo.', links: [] },
                ].map((c) => (
                  <li key={c.t}>
                    <span className="jb-check__mark" aria-hidden="true">
                      {c.s === 'DONE' ? <YesTokenIcon size={24} /> : <span className="jb-tag jb-tag--recorded">{c.s}</span>}
                    </span>
                    <span className="jb-check__body"><b>{c.t}.</b> {c.n}
                      {c.links.length > 0 && (
                        <span className="jb-mono jb-check__links">
                          {c.links.map((l) => (
                            <a key={l.label} href={l.href} target="_blank" rel="noreferrer">{l.label} ↗</a>
                          )).reduce<React.ReactNode[]>((acc, el, j) => (j === 0 ? [el] : [...acc, ' · ', el]), [])}
                        </span>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            </Reveal>
            <Reveal delay={120}>
              <Receipt />
            </Reveal>
          </div>
        </div>
      </section>

      {/* (7) Expanding inset CTA + footer */}
      <section id="try" className="jb-cta" aria-label="Try it">
        <div className="wrap">
          <Reveal>
            <div className="jb-cta__card">
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 32, alignItems: 'flex-start', justifyContent: 'space-between' }}>
                <div style={{ flex: '1 1 420px' }}>
                  <p className="jb-sectionlabel">Try it now — no wallet</p>
                  <h2>Scroll the story. Stamp the rungs. Print the receipt.</h2>
                  <p className="jb-lede">Nothing here signs, nothing here takes your money. The whole ticket — buy, settle,
                    collect, verify — runs on recorded devnet data in this prototype.</p>
                  {/* P2-4 — the CTAs live in the copy column now: the old
                      layout left a hollow gap between the copy and the
                      buttons at the bottom of the desktop card. */}
                  <div className="jb-hero__ctas" style={{ justifyContent: 'flex-start' }}>
                      <a className="jb-btn jb-btn--primary" href="/app" onClick={(e) => { e.preventDefault(); go('/app'); }}>
                        Buy a ticket <span className="jb-btn__arrow">→</span>
                      </a>
                    <a className="jb-btn jb-btn--secondary" href="/app" onClick={(e) => { e.preventDefault(); go('/app'); }}>Use with your wallet</a>
                  </div>
                  <p style={{ marginTop: 16, fontSize: 13, color: 'var(--jb-muted)' }}>
                    Devnet only. The story demo on this page never asks for a wallet — the app (/app) connects one when you buy.
                  </p>
                  {/* B3 fix round 2 (P2-4): the tall card's left column ended
                      mid-card (~330px blank white below on desktop). Fill it
                      with real proof + the 30-second path, so the column ends
                      with its content instead of a void. All figures are the
                      recorded run's, already shown above. */}
                  <div aria-label="Settled on-chain — the recorded run" style={{ marginTop: 24, padding: 16, border: '1.5px solid var(--jb-line)', borderRadius: 14, background: 'var(--jb-paper)', fontSize: 15, lineHeight: 1.55 }}>
                    <b>Settled on-chain.</b>{' '}
                    <span>4/4 rungs resolved from the stored print · claims +$1.707 / +$1.708, paid 1:1 · {PROOF_ROWS.length} transactions, every row linked on <a href="/verify" onClick={(e) => { e.preventDefault(); go('/verify'); }}>Verify →</a></span>
                  </div>
                  <ol aria-label="Try it in 30 seconds" style={{ listStyle: 'none', padding: 0, margin: '20px 0 0', display: 'grid', gap: 10, fontSize: 15, lineHeight: 1.5 }}>
                    <li><b>1 · Scroll the story</b> — watch the print cross the rungs. <a href="#how" onClick={goTo('#how')}>How it works ↓</a></li>
                    <li><b>2 · Read the receipt</b> — the recorded ticket, rung by rung. <a href="#receipt" onClick={goTo('#receipt')}>Receipt ↓</a></li>
                    <li><b>3 · Verify every row</b> — {PROOF_ROWS.length} transactions, linked. <a href="/verify" onClick={(e) => { e.preventDefault(); go('/verify'); }}>Verify →</a></li>
                  </ol>
                </div>
                <div style={{ flex: '1 1 300px', maxWidth: 320, margin: '0 auto' }}>
                  <PhoneApp />
                  <p style={{ marginTop: 12, fontSize: 14, color: 'var(--jb-muted)', textAlign: 'center' }}>
                    {live.tag === 'LIVE'
                      ? 'The real app, live — not a mockup. Price from Pyth, rungs from the recorded ladder, devnet.'
                      : 'The real app — recorded data. Price from the recorded snapshot, rungs from the recorded ladder, devnet.'}
                  </p>
                </div>
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      {/* BUY A TICKET marquee — reference GET-marquee pattern, our own
          CTA copy (the nav already says "Buy a ticket"). */}
      <div className="jb-getmarquee" aria-hidden="true">
        <div className="jb-getmarquee__row">
          {Array.from({ length: 12 }).map((_, i) => (
            <span key={i} className="jb-getmarquee__tile">Buy a ticket</span>
          ))}
        </div>
        <div className="jb-getmarquee__row jb-getmarquee__row--rev">
          {Array.from({ length: 12 }).map((_, i) => (
            <span key={i} className="jb-getmarquee__tile">Buy a ticket</span>
          ))}
        </div>
      </div>

      <footer className="jb-footer">
        <div className="wrap">
          <span>Jumpback — design prototype · <b>Devnet only</b> · test money only, not financial advice.</span>
          <span className="jb-mono" style={{ fontSize: 12 }}>
            Resolver <CopyHash sig={SNAP.program.id} kind="addr" />
            {' '}· pm-AMM <CopyHash sig={SNAP.pmAmm} kind="addr" />
          </span>
          <span><a href="https://github.com/mohamedwael201193/jumpback" target="_blank" rel="noreferrer">Public repo ↗</a></span>
          <span className="jb-mono" style={{ fontSize: 12 }}>
            Snapshot {new Date(SNAP.capturedAt).toISOString().slice(0, 19).replace('T', ' ')} UTC · Traction file {new Date(TRACTION.capturedAt).toISOString().slice(0, 19).replace('T', ' ')} UTC (file capture) · Live totals re-frozen 2026-12-07 20:46 UTC
          </span>
        </div>
      </footer>
    </div>
  );
}
