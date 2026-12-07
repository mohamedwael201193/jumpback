// LiveChart — Jumpback's live SOL price chart + linked payout table.
// Data: REAL ONLY. Live ticks come from the Pyth SOL/USD push feed
// (7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE, devnet RPC, parsed in
// ../live.ts — offsets verified live 2026-12-07, see payday-ticket-unique-print-fix.md §2).
// Recorded prints are the real prints from TICKET-EVIDENCE.md §2 and
// public/snapshot.json, plus prints fetched live by the authoring agent on
// 2026-12-07 ~05:12 UTC (see CHART.md for the fetch log). Pyth has no long
// history endpoint, so history is exactly these recorded prints — no OHLC
// candles, no backfill, no smoothed fake curve. The line joins only real
// prints; gaps between prints more than 180 s apart are left unjoined and
// marked with a break glyph. framer-motion is used ONLY for the settlement
// print marker (motion.md vocabulary); everything else is plain SVG + CSS.
//
// TWO ladders, kept separate (honesty verdict round 2, H-13 / H-22):
//  - THE DEMO RUN, drawn on this chart: its own strikes were
//    −20/−10/+10/+300 bps off S0 and resolved YES / YES / NO / NO
//    (TICKET-EVIDENCE §2). These are the only rung lines on the chart.
//  - THE FRIDAY LADDER (live spec), in the payout table below the chart:
//    +3/+6/+9/+12% off the LIVE Friday ladder's S0 ($60.1639, ladder
//    1797019200, ends Fri 11 Dec 20:00 UTC), paying $3/$6/$9/$12 per
//    $100 planned. The table is labelled as the live Friday ladder, never
//    as this demo run.
// Payout math: BUILD-PLAN §7 — model probabilities at 75% vol, labelled MODEL.
// The live quote comes from the pm-AMM pools, not from this model.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { fetchLivePrice, fmtTime, type LivePrice } from '../live';
import { YesTokenIcon, NoTokenIcon } from './CoinIcons';
import './chart.css';

/* ------------------------------------------------------------------ */
/* Recorded prints — every one is a real Pyth print, with its source. */
/* ------------------------------------------------------------------ */
export interface ChartTick {
  publishTime: number;
  /** Previous print's publish_time. null where the source never recorded it — never guessed. */
  prevPublishTime: number | null;
  priceRaw: string;
  priceUsd: number;
  tag: 'LIVE' | 'RECORDED';
  note: string;
}

export const S0_RAW = 6127072737; // demo ladder S0, TICKET-EVIDENCE.md §2
export const S0_USD = 61.27072737;
export const SETTLE_RAW = 6127398997; // settling print, TICKET-EVIDENCE.md §2
export const SETTLE_USD = 61.27398997;
export const SETTLE_PUB = 1796614826;

export const RECORDED_TICKS: ChartTick[] = [
  { publishTime: 1796614389, prevPublishTime: null, priceRaw: '6127072737', priceUsd: 61.27072737, tag: 'RECORDED', note: 'Ladder S0 — create_ladder, tx 4kucNxP2…' },
  { publishTime: 1796614826, prevPublishTime: null, priceRaw: '6127398997', priceUsd: 61.27398997, tag: 'RECORDED', note: 'Settling print — record_print x4, tx 3PWUaTj4…' },
  { publishTime: 1796619993, prevPublishTime: null, priceRaw: '6148978420', priceUsd: 61.4897842, tag: 'RECORDED', note: 'Pyth print before snapshot — snapshot.json pythLive.prevPriceRaw' },
  { publishTime: 1796619994, prevPublishTime: 1796619993, priceRaw: '6167920129', priceUsd: 61.67920129, tag: 'RECORDED', note: 'Snapshot print — snapshot.json pythLive, captured 2026-12-07T05:06:44Z' },
  // Prints fetched live by the authoring agent, 2026-12-07 ~05:12 UTC (see CHART.md §2):
  { publishTime: 1796620309, prevPublishTime: 1796620308, priceRaw: '6199002965', priceUsd: 61.99002965, tag: 'RECORDED', note: 'Live fetch 2026-12-07 ~05:12 UTC, devnet RPC slot 530352721+' },
  { publishTime: 1796620332, prevPublishTime: 1796620331, priceRaw: '6197972216', priceUsd: 61.97972216, tag: 'RECORDED', note: 'Live fetch 2026-12-07 ~05:12 UTC, devnet RPC' },
  { publishTime: 1796620346, prevPublishTime: 1796620345, priceRaw: '6193427730', priceUsd: 61.9342773, tag: 'RECORDED', note: 'Live fetch 2026-12-07 ~05:12 UTC, devnet RPC' },
  { publishTime: 1796620366, prevPublishTime: 1796620365, priceRaw: '6189687574', priceUsd: 61.89687574, tag: 'RECORDED', note: 'Live fetch 2026-12-07 ~05:12 UTC, devnet RPC' },
  { publishTime: 1796620395, prevPublishTime: 1796620394, priceRaw: '6190071442', priceUsd: 61.90071442, tag: 'RECORDED', note: 'Live fetch 2026-12-07 ~05:13 UTC, devnet RPC slot 530353619' },
  { publishTime: 1796620414, prevPublishTime: 1796620413, priceRaw: '6192847350', priceUsd: 61.9284735, tag: 'RECORDED', note: 'Live fetch 2026-12-07 ~05:13 UTC, devnet RPC slot 530353687' },
  { publishTime: 1796620424, prevPublishTime: 1796620423, priceRaw: '6190520380', priceUsd: 61.9052038, tag: 'RECORDED', note: 'Live fetch 2026-12-07 05:13:44 UTC, devnet RPC slot 530353743, conf 1098720' },
];

/* ------------------------------------------------------------------ */
/* Strikes — ONE pure formula, shared by both ladders.                 */
/*                                                                    */
/* strikeRaw = floor(S0 × (10000 + bps) / 10000) — the same integer-bps */
/* formula the /verify RulesLocked recompute uses. The round-1 code    */
/* multiplied by (100 + bps) / 10000 instead, i.e. S0 × 0.04 for +3%  */
/* ($2.45 instead of $63.11) — honesty verdict round 2, H-22.         */
/* Hand-checked against S0 raw 6127072737 ($61.27072737) for the demo run,
 * and against the LIVE Friday ladder's S0 raw 6016386232 ($60.16386232,
 * friday-ladder.json, ladder 1797019200, created 2026-12-07) for the
 * Friday spec (honesty H-34 — the Friday spec must use the live Friday
 * S0, not the demo S0):
 *   Friday spec (live Friday S0): +300 → 6196877818 = $61.9688 ·
 *   +600 → 6377369405 = $63.7737 · +900 → 6557860992 = $65.5786 ·
 *   +1200 → 6738352579 = $67.3835.
 *   Demo run: −20 → 6114818591 = $61.1482 (matches the RulesLocked
 *   recompute) · −10 → 6120945664 = $61.2095 · +10 → 6133199809 =
 *   $61.3320 · +300 → 6310884919 = $63.1088.
 * ------------------------------------------------------------------ */
export function strikeRawFor(s0Raw: number, bps: number): number {
  return Math.floor((s0Raw * (10000 + bps)) / 10000);
}

/* ------------------------------------------------------------------ */
/* Friday ladder — LIVE spec — the payout table's rungs. BUILD-PLAN §7. */
/* The strikes are built from the LIVE Friday ladder's S0 ($60.16386232, */
/* raw 6016386232, public/friday-ladder.json, ladder 1797019200), NOT    */
/* the demo S0 (honesty H-34). MODEL probabilities and fair values do   */
/* not depend on S0 — they are unchanged ($1.10 / $0.81 / $0.57 / $0.38, */
/* total $2.86).                                                         */
/* ------------------------------------------------------------------ */
export interface Rung {
  rung: number;
  pct: string;
  mult: number;
  bps: number;
  strikeRaw: number;
  strikeUsd: number;
  paysPer100: number;
  modelProb75: number; // BUILD-PLAN §7, labelled MODEL
}

const FRIDAY_BPS = [300, 600, 900, 1200];
const FRIDAY_PROBS = [0.368, 0.27, 0.189, 0.127];
const FRIDAY_PAYS = [3, 6, 9, 12];

/** The LIVE Friday ladder's S0 (ladder 1797019200, created 2026-12-07,
 *  public/friday-ladder.json: baseSolRaw 6016386232, baseSolUsd
 *  60.16386232). The Friday-spec table is built from this S0, never from
 *  the demo S0 (S0_RAW below, $61.27072737) — honesty H-34. */
export const FRIDAY_S0_RAW = 6016386232;
export const FRIDAY_S0_USD = 60.16386232;

/** Pure: Friday-spec strikes from S0. Exported for the regression test. */
export function buildRungs(s0Raw: number): Rung[] {
  return FRIDAY_BPS.map((bps, i) => {
    const strikeRaw = strikeRawFor(s0Raw, bps);
    return {
      rung: i + 1,
      pct: `+${bps / 100}%`,
      mult: 1 + bps / 10000,
      bps,
      strikeRaw,
      strikeUsd: strikeRaw / 1e8,
      paysPer100: FRIDAY_PAYS[i],
      modelProb75: FRIDAY_PROBS[i],
    };
  });
}

export const RUNGS = buildRungs(FRIDAY_S0_RAW);

/** Incremental fair value of one rung: MODEL P × the $3 that rung alone
 *  adds. The rungs nest (a +12% jump also clears +3/+6/+9%), so the fair
 *  value of a rung is its probability times the INCREMENTAL $3 — never
 *  times the cumulative $3/$6/$9/$12, which double-counts (that error
 *  summed to $5.94; the incremental sum is $2.86 — H-22).
 *  0.368×$3=$1.10 · 0.270×$3=$0.81 · 0.189×$3=$0.57 · 0.127×$3=$0.38. */
export const INCREMENTAL_PAY = 3;
export function rungFairValue(r: Rung): number {
  return r.modelProb75 * INCREMENTAL_PAY;
}
export const FAIR_TOTAL = RUNGS.reduce((sum, r) => sum + rungFairValue(r), 0); // 2.862 → $2.86

/* ------------------------------------------------------------------ */
/* Demo run — the strikes actually drawn on the chart.                 */
/* The settlement print ($61.27398997) crossed R1/R2 and held below    */
/* R3/R4, so the outcomes below are DERIVED (settle >= strike), never  */
/* hardcoded: YES / YES / NO / NO (TICKET-EVIDENCE §2).               */
/* ------------------------------------------------------------------ */
export interface DemoRung {
  rung: number;
  bps: number;
  label: string; // '−20 bps' / '+300 bps'
  strikeRaw: number;
  strikeUsd: number;
  settled: 'YES' | 'NO';
}

export const DEMO_BPS = [-20, -10, 10, 300];

/** Pure: the demo run's own strikes from S0. Exported for the regression test. */
export function buildDemoRungs(s0Raw: number, settleUsd: number): DemoRung[] {
  return DEMO_BPS.map((bps, i) => {
    const strikeRaw = strikeRawFor(s0Raw, bps);
    const strikeUsd = strikeRaw / 1e8;
    return {
      rung: i + 1,
      bps,
      label: `${bps > 0 ? '+' : '−'}${Math.abs(bps)} bps`,
      strikeRaw,
      strikeUsd,
      settled: settleUsd >= strikeUsd ? 'YES' : 'NO',
    };
  });
}

export const DEMO_RUNGS = buildDemoRungs(S0_RAW, SETTLE_USD);

/* Geometry — desktop values live in the component (they vary by viewport:
   N-16: mobile gets its own taller, narrower viewBox so 12px type renders
   ~12px at 1x instead of ~5px). MB reserves the rung-label strip BELOW the
   plot (fix round 2, P2-7): five lanes, one per demo rung + S0, in price
   order R4/R3/S0/R2/R1, 22px apart, with the x-axis tick labels under them.
   The old in-place rung labels shared the plot with the S0 line, the
   settlement line and each other — R1/R2/R3 sit within $0.18, so their rows
   are 9–17px apart while a label needs ~16px, and the a752191 stills show
   R1/R3 overlapping and struck through at desktop, tablet AND mobile.
   Labels no longer live beside their lines at all: each label sits in its
   own strip lane with a spine at the plot's left edge touching its line.
   MT is DYNAMIC (see geom): one annotation lane per gap lane, packed so no
   two gap labels ever share a row OR overlap horizontally — the old
   two-lane alternation piled 437s/315s/5167s/19357s on top of each other the
   moment live ticks extended the time axis. The settlement label stays at
   the BOTTOM of its vertical line, and the "time (UTC) →" tag stays in the
   legend below the chart, where it cannot collide with an x tick. */
const GAP_MAX_S = 180; // prints further apart than this are NOT joined by a line

const hhmmss = (unix: number) => new Date(unix * 1000).toISOString().slice(11, 19);

function niceTicks(min: number, max: number, count: number): number[] {
  const step = (max - min) / (count - 1);
  return Array.from({ length: count }, (_, i) => min + step * i);
}

/** Width estimate for a mono 12px label, for gap-lane packing. */
const labelW = (s: string) => s.length * 7.4 + 10;

export default function LiveChart() {
  const [ticks, setTicks] = useState<ChartTick[]>(RECORDED_TICKS);
  const [live, setLive] = useState<LivePrice | null>(null);
  const [rpcError, setRpcError] = useState<string | null>(null);
  const [activeRung, setActiveRung] = useState<number | null>(null);
  const [activeDemoRung, setActiveDemoRung] = useState<number | null>(null);
  const [zoom, setZoom] = useState<'ladder' | 'price'>('ladder');
  const abortRef = useRef<AbortController | null>(null);
  const still = useReducedMotion();
  // N-16 (fix round 3): the mobile chart is its own layout, not the desktop
  // SVG scaled down. At 390px the 760-wide viewBox rendered 12px labels at
  // ~5px — unreadable. Mobile gets a 360-wide, 640-tall viewBox, so the
  // same 12px type renders ~12px at 1x, with the gap lanes replaced by a
  // plain-text gap note below the plot (there is no room to pack four lanes
  // above a 360-wide plot).
  const [isMobile, setIsMobile] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(max-width: 640px)').matches,
  );
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 640px)');
    const onChange = () => setIsMobile(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  const W = isMobile ? 360 : 760;
  const H = isMobile ? 640 : 500;
  // N-16 fix-up: ML 58 / MR 36, not 46 / 12 — the first capture showed the
  // y-axis "$" clipped at the SVG's left edge ("$63.32" read ":63.32"), the
  // last x tick cut at the right edge ("11:36:"), and the S0/settle dots
  // half-clipped on the plot's left edge. The y labels need ~44px left of
  // the plot (end at ML-8) and the last x label needs ~30px right of its
  // centre (W-MR); 58/36 gives both room with the strip labels still
  // fitting (longest ~215px from ML+10=68, ends ~283 < W-MR=324).
  const ML = isMobile ? 58 : 68;
  const MR = isMobile ? 36 : 76;
  const MB = isMobile ? 150 : 142;
  const PLOT_BOTTOM = H - MB;
  const STRIP_LANE_Y = [H - 118, H - 96, H - 74, H - 52, H - 30]; // R4, R3, S0, R2, R1
  /** Strip lane for a demo rung, in price order top→bottom (R4/R3/S0/R2/R1).
   *  The strip lives below the plot, so lanes are fixed slots — a rung that
   *  is off-chart in "Zoom to price" simply leaves its lane empty. */
  const STRIP_LANE_BY_RUNG: Record<number, number> = {
    4: STRIP_LANE_Y[0], 3: STRIP_LANE_Y[1], 2: STRIP_LANE_Y[3], 1: STRIP_LANE_Y[4],
  };
  const stripLaneYForRung = (rung: number): number => STRIP_LANE_BY_RUNG[rung];
  const S0_STRIP_Y = STRIP_LANE_Y[2];

  const poll = useCallback(async () => {
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    try {
      const p = await fetchLivePrice(ctrl.signal);
      setLive(p);
      setRpcError(null);
      setTicks((prev) => {
        if (prev.some((t) => t.publishTime === p.publishTime)) return prev;
        return [
          ...prev,
          {
            publishTime: p.publishTime,
            prevPublishTime: p.prevPublishTime,
            priceRaw: p.priceRaw,
            priceUsd: p.priceUsd,
            tag: 'LIVE',
            note: `Live poll ${p.fetchedAt}`,
          },
        ];
      });
    } catch (e) {
      if ((e as Error).name !== 'AbortError') {
        // dashboard.md §7: show the last verified value with its time, never 0.
        setRpcError('Devnet RPC unreachable — showing the last recorded print.');
      }
    }
  }, []);

  useEffect(() => {
    void poll();
    const id = setInterval(() => void poll(), 5000);
    return () => {
      clearInterval(id);
      abortRef.current?.abort();
    };
  }, [poll]);

  const sorted = useMemo(() => [...ticks].sort((a, b) => a.publishTime - b.publishTime), [ticks]);
  const tMin = sorted[0].publishTime;
  const tMax = sorted[sorted.length - 1].publishTime;
  const priceMin = Math.min(...sorted.map((t) => t.priceUsd), S0_USD);
  const priceMax = Math.max(...sorted.map((t) => t.priceUsd), S0_USD);

  const yDomain = useMemo(() => {
    if (zoom === 'price') {
      const pad = (priceMax - priceMin) * 0.25 + 0.05;
      return { lo: priceMin - pad, hi: priceMax + pad };
    }
    // Demo ladder: the domain must contain every DEMO strike and every
    // print, with a small pad — and nothing else. The old code set hi
    // from the (wrong) Friday-spec rungTop, which sat below priceMin and
    // inverted the axis ($7.98 top, $60.96 bottom — H-22). With recorded
    // data this domain is ≈ $60.94–$63.32: the live price, all four demo
    // strikes and every print are visible, with no vast empty field.
    // A $61–$69 domain would be the empty field again — the Friday-spec
    // strikes are not drawn here (H-13), so they do not set the domain.
    const strikeLo = Math.min(...DEMO_RUNGS.map((r) => r.strikeUsd));
    const strikeHi = Math.max(...DEMO_RUNGS.map((r) => r.strikeUsd));
    const lo0 = Math.min(priceMin, strikeLo);
    const hi0 = Math.max(priceMax, strikeHi);
    const pad = (hi0 - lo0) * 0.08 + 0.05;
    const lo = lo0 - pad;
    let hi = hi0 + pad;
    if (!(hi > lo + 0.1)) hi = lo + 0.1; // the axis can never invert
    return { lo, hi };
  }, [zoom, priceMin, priceMax]);

  // Geometry is memoised on the inputs that move it (ticks, domain) so a
  // 5 s live poll or a hover does not recompute the whole chart: the only
  // per-render work is mapping the ~11 dots. No per-frame animation lives
  // in this component — framer-motion runs once, on the settlement marker.
  const geom = useMemo(() => {
    // N-22 (fix round 6): pad the x-domain START so the earliest
    // print's dot renders whole inside the plot. Its x was exactly ML
    // (the plot's left edge), so its circle was cut in half by the edge
    // and the strip spine, and — 437 s from the settle print, ~8 viewBox
    // units away on desktop, ~4 on mobile — the two earliest dots read
    // as one bisected "0"/"⊘" glyph straddling the amber settle line
    // (r6 crops mfp-chart-0glyph.png, fp-d-chart-left2.png; b479306
    // stills show the same "oo" at the edge at desktop and tablet).
    // The pad is a VISUAL mapping only: no print moves in time, none is
    // hidden, the axis ticks still label the real tMin..tMax. It is
    // sized in viewBox units — 8 units, so the dot (r 3 + stroke) clears
    // the spine at ML+2 by ~2 units at EVERY size — by converting it to
    // a time pad of 8/plotW of the span.
    const plotW = W - ML - MR;
    const tPad = ((tMax - tMin) * 8) / Math.max(1, plotW);
    const t0 = tMin - tPad;
    const x = (t: number) => ML + ((t - t0) / Math.max(1, tMax - t0)) * plotW;
    // Gap labels are PACKED into lanes (fix round 2, N-3): each gap's
    // label is an interval [cx − w/2, cx + w/2]; gaps are placed left to
    // right onto the lowest lane whose previous label ends ≥ 12px before
    // this one starts, opening a new lane when none fits. Lanes stack
    // downward from y = 16 (18px pitch) and MT sits 10px below the last
    // lane, so the lane count — and the plot top — grow with however many
    // gaps the live session appends. No two labels can share a row or
    // overlap horizontally, at any gap count. Each gap also gets a short
    // break tick at its true midpoint (mx) on the plot's top edge, so the
    // label is anchored to the hole it names. MOBILE (N-16): no lanes at
    // all — the gaps are listed as plain text under the plot instead, and
    // MT is just the top pad.
    const rawGaps: { cx: number; mx: number; label: string; w: number }[] = [];
    if (!isMobile) {
      for (let i = 1; i < sorted.length; i++) {
        const a = sorted[i - 1];
        const b = sorted[i];
        if (b.publishTime - a.publishTime > GAP_MAX_S) {
          const label = `‖ ${b.publishTime - a.publishTime}s — no prints recorded`;
          const w = labelW(label);
          const mx = (x(a.publishTime) + x(b.publishTime)) / 2;
          const cx = Math.min(Math.max(mx, ML + w / 2), W - MR - w / 2);
          rawGaps.push({ cx, mx, label, w });
        }
      }
    }
    const laneEnds: number[] = [];
    const gaps: { x: number; y: number; label: string; mx: number }[] = rawGaps
      .map((g, i) => ({ ...g, i }))
      .sort((a, b) => a.cx - b.cx)
      .map((g) => {
        let lane = laneEnds.findIndex((end) => g.cx - g.w / 2 >= end + 12);
        if (lane === -1) {
          lane = laneEnds.length;
          laneEnds.push(0);
        }
        laneEnds[lane] = g.cx + g.w / 2;
        return { x: g.cx, y: 16 + lane * 18, label: g.label, mx: g.mx, i: g.i };
      })
      .sort((a, b) => a.i - b.i)
      .map(({ x: gx, y: gy, label, mx }) => ({ x: gx, y: gy, label, mx }));
    const mt = 16 + laneEnds.length * 18 + 10;
    const y = (p: number) => mt + (1 - (p - yDomain.lo) / (yDomain.hi - yDomain.lo)) * (H - mt - MB);
    // Line segments: join only real prints <= GAP_MAX_S apart. Anything further
    // apart is a gap — no line, a break marker instead (never a fake curve).
    const segments: { x1: number; y1: number; x2: number; y2: number; live: boolean }[] = [];
    for (let i = 1; i < sorted.length; i++) {
      const a = sorted[i - 1];
      const b = sorted[i];
      if (b.publishTime - a.publishTime <= GAP_MAX_S) {
        segments.push({ x1: x(a.publishTime), y1: y(a.priceUsd), x2: x(b.publishTime), y2: y(b.priceUsd), live: b.tag === 'LIVE' });
      }
    }
    return { x, y, segments, gaps, mt, settleX: x(SETTLE_PUB), settleY: y(SETTLE_USD) };
  }, [sorted, yDomain, tMin, tMax, isMobile, W, H, ML, MR, MB, PLOT_BOTTOM]);

  const { x, y, segments, gaps, mt, settleX, settleY } = geom;

  // Mobile gap note (N-16): the same gaps the desktop lanes name, as plain
  // text — durations computed from the real prints, never guessed.
  const gapDurations = useMemo(() => {
    const ds: number[] = [];
    for (let i = 1; i < sorted.length; i++) {
      const d = sorted[i].publishTime - sorted[i - 1].publishTime;
      if (d > GAP_MAX_S) ds.push(d);
    }
    return ds;
  }, [sorted]);

  // P2-7 (fix round 3, sparsity): alternating rung-zone bands — the price
  // zones between the demo run's own strikes (R1/R2/S0/R3/R4). Real
  // boundaries, no invented data: they give the plot vertical structure so
  // the frame is not one empty field with a stripe at the bottom. The big
  // [R3, R4] zone is filled (odd bands); the "no recorded prints" band
  // still tints its top on top of it. Clamped to the plot; drawn under the
  // rung lines.
  const zoneEdges = [...DEMO_RUNGS.map((r) => r.strikeUsd), S0_USD].sort((a, b) => a - b);
  const zoneBands = zoneEdges
    .slice(0, -1)
    .map((lo, i) => {
      const hi = zoneEdges[i + 1];
      const top = Math.max(mt, y(hi));
      const bottom = Math.min(PLOT_BOTTOM, y(lo));
      return { top, bottom, filled: i % 2 === 1 };
    })
    .filter((z) => z.bottom - z.top > 0);

  const xTicks = niceTicks(tMin, tMax, 5);
  const yTicks = niceTicks(yDomain.lo, yDomain.hi, 5);
  const last = sorted[sorted.length - 1];
  const ageS = live ? Math.max(0, Math.round(Date.now() / 1000 - live.publishTime)) : null;

  // Demo rungs whose lines fall outside the current domain (only possible
  // in "Zoom to price") are shown as fixed-slot edge chips, never as lines
  // drawn outside the plot — slots are fixed positions, so chips cannot
  // collide with each other or with the gap lanes.
  const offTop = DEMO_RUNGS.filter((r) => y(r.strikeUsd) < mt - 4);
  const offBottom = DEMO_RUNGS.filter((r) => y(r.strikeUsd) > PLOT_BOTTOM + 4);
  const onChart = DEMO_RUNGS.filter((r) => y(r.strikeUsd) >= mt - 4 && y(r.strikeUsd) <= PLOT_BOTTOM + 4);
  const s0OnChart = y(S0_USD) >= mt - 4 && y(S0_USD) <= PLOT_BOTTOM + 4;
  // "No recorded prints" band (fix round 2, P2-7 sparsity): the ladder
  // domain must contain R4 ($63.11) while every recorded print sits at
  // or below the live price (~$62.1), so the top of the plot is empty
  // field. The band tints the span between the R4 line and the highest
  // recorded print — by construction no RECORDED print falls inside it
  // (the top print is its lower edge) — and says so in plain text. It
  // is drawn only when the span is at least 20px tall and both edges
  // are on the plot; it never invents a print.
  const maxPrint = Math.max(...sorted.map((t) => t.priceUsd));
  const bandTop = y(DEMO_RUNGS[3].strikeUsd);
  const bandBottom = y(maxPrint);
  const showBand = bandTop >= mt - 4 && bandBottom <= PLOT_BOTTOM + 4 && bandBottom - bandTop >= 20;
  // Strip spine (fix round 2, P2-7): one hairline at the plot's left edge
  // from the highest on-chart rung/S0 line down to the lowest used strip
  // lane. It touches every strip entry's line by crossing it; strip
  // texts start 8 units right of it, so no glyph is ever struck. Per-rung
  // leaders at the same x would stack their opacity where they overlap.
  const stripLineYs = [...onChart.map((r) => y(r.strikeUsd)), ...(s0OnChart ? [y(S0_USD)] : [])];
  const stripLaneYs = [...onChart.map((r) => stripLaneYForRung(r.rung)), ...(s0OnChart ? [S0_STRIP_Y] : [])];
  const stripSpine = stripLineYs.length > 0
    ? { top: Math.min(...stripLineYs), bottom: Math.max(...stripLaneYs) - 12 }
    : null;

  return (
    <div className="jb-chart">
      <div className="jb-chart__head">
        <div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <span className="jb-chart__price">${last.priceUsd.toFixed(4)}</span>
            <span className={`jb-tag ${live && !rpcError ? 'jb-tag--live' : 'jb-tag--recorded'}`}>
              {live && !rpcError ? `LIVE · ${ageS}s old` : 'RECORDED'}
            </span>
            <span className="jb-tag jb-tag--demo">DEMO ladder</span>
          </div>
          <p className="jb-chart__meta" style={{ margin: '6px 0 0' }}>
            SOL/USD · Pyth push feed <span className="jb-mono">7UVimffx…pjLiE</span> · devnet RPC
            <br />
            Print <span className="jb-mono">{last.priceRaw}</span> · conf ±$
            {live ? (Number(live.confRaw) / 1e8).toFixed(4) : '—'} · publish_time{' '}
            <span className="jb-mono">{last.publishTime}</span> · {fmtTime(last.publishTime)}
          </p>
        </div>
        <div className="jb-chart__toggle" role="group" aria-label="Chart vertical scale">
          <button type="button" aria-pressed={zoom === 'ladder'} onClick={() => setZoom('ladder')}>
            Demo ladder
          </button>
          <button type="button" aria-pressed={zoom === 'price'} onClick={() => setZoom('price')}>
            Zoom to price
          </button>
        </div>
      </div>

      {rpcError && (
        <p className="jb-chart__err" role="alert">
          {rpcError} Last print ${last.priceUsd.toFixed(4)} at {fmtTime(last.publishTime)}.
          <button type="button" className="jb-btn jb-btn--ghost" onClick={() => void poll()}>
            Retry
          </button>
        </p>
      )}

      <svg
        className="jb-chart__svg"
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`Live SOL price chart. Latest recorded print $${last.priceUsd.toFixed(4)} at ${fmtTime(last.publishTime)}. Demo run strikes: minus 20 basis points $${DEMO_RUNGS[0].strikeUsd.toFixed(4)}, minus 10 basis points $${DEMO_RUNGS[1].strikeUsd.toFixed(4)}, plus 10 basis points $${DEMO_RUNGS[2].strikeUsd.toFixed(4)}, plus 300 basis points $${DEMO_RUNGS[3].strikeUsd.toFixed(4)}. Settlement print $${SETTLE_USD.toFixed(4)} at publish time ${SETTLE_PUB}.`}
      >
        {/* gridlines + y axis (real prices) */}
        {yTicks.map((p) => (
          <g key={p}>
            <line x1={ML} y1={y(p)} x2={W - MR} y2={y(p)} stroke="#e6dccb" strokeWidth="1" />
            <text x={ML - 8} y={y(p) + 4} textAnchor="end" fontSize="12" fill="#4d4a44">
              ${p.toFixed(2)}
            </text>
          </g>
        ))}
        {/* x axis (real timestamps, UTC) */}
        {xTicks.map((t) => (
          <text key={t} x={x(t)} y={H - 12} textAnchor="middle" fontSize="12" fill="#4d4a44">
            {hhmmss(Math.round(t))}
          </text>
        ))}

        {/* rung-zone bands (fix round 3, P2-7) — see the zoneBands note above. */}
        {zoneBands.map((z, i) => z.filled && (
          <rect key={i} x={ML} y={z.top} width={W - ML - MR} height={z.bottom - z.top} fill="#efe9dc" opacity="0.5" />
        ))}

        {/* S0 baseline — drawn only while it is on the plot (in "Zoom to
            price" it can leave the domain; an unclipped line would strike
            across the gap lanes / strip). Its label lives in the strip
            below (S0_STRIP_Y): the old label sat OUTSIDE the plot at
            x = W − MR + 6, flush against the SVG edge, and read cut. */}
        {s0OnChart && (
          <line x1={ML} y1={y(S0_USD)} x2={W - MR} y2={y(S0_USD)} stroke="#0e1219" strokeWidth="1" strokeDasharray="5 5" opacity="0.65" />
        )}

        {/* "No recorded prints" band — see the showBand note above. */}
        {showBand && (
          <g>
            <rect x={ML} y={bandTop} width={W - ML - MR} height={bandBottom - bandTop} fill="#f1ebe0" opacity="0.55" />
            <text x={W - MR - 6} y={bandTop + 16} textAnchor="end" fontSize="12" fill="#4d4a44">
              no recorded prints above ${maxPrint.toFixed(2)}
            </text>
          </g>
        )}

        {/* Demo-run rung lines — the demo run's OWN strikes (H-13). The
            Friday-spec +3/+6/+9/+12% lines are NOT drawn here; they live
            only in the "next ladder" payout table below. Labels live in
            the strip below the plot (fix round 2, P2-7): R1–R3 cluster
            within $0.18, so in-place labels cannot be separated — the old
            left/right alternation still put R1 and R3 in one column 9px
            apart, struck through by the S0 and settlement lines. Each
            rung's strip lane is a fixed slot in price order
            (R4/R3/S0/R2/R1); the spine at the plot's left edge touches
            its line. Hover/focus still highlights the line itself. */}
        {stripSpine && (
          <line x1={ML + 2} y1={stripSpine.top} x2={ML + 2} y2={stripSpine.bottom} stroke="#0e1219" strokeWidth={1} opacity={0.35} />
        )}
        {onChart.map((r) => {
          const ry = y(r.strikeUsd);
          const active = activeDemoRung === r.rung;
          const label = `R${r.rung} ${r.label} · $${r.strikeUsd.toFixed(4)} · ${r.settled} ${r.settled === 'YES' ? '✓' : '✗'}`;
          const laneY = stripLaneYForRung(r.rung);
          return (
            <g
              key={r.rung}
              className="jb-chart__rung-hit"
              tabIndex={0}
              role="button"
              aria-label={`Demo rung ${r.rung}: ${r.label} off S0, strike $${r.strikeUsd.toFixed(4)}, settled ${r.settled}`}
              onMouseEnter={() => setActiveDemoRung(r.rung)}
              onMouseLeave={() => setActiveDemoRung(null)}
              onFocus={() => setActiveDemoRung(r.rung)}
              onBlur={() => setActiveDemoRung(null)}
              onClick={() => setActiveDemoRung(active ? null : r.rung)}
            >
              {/* wide invisible hit area */}
              <line x1={ML} y1={ry} x2={W - MR} y2={ry} stroke="transparent" strokeWidth="18" />
              <line
                x1={ML}
                y1={ry}
                x2={W - MR}
                y2={ry}
                className="jb-chart__rung-line"
                stroke={active ? '#c2410c' : '#0e1219'}
                strokeWidth={active ? 2.5 : 1.5}
              />
              <text x={ML + 10} y={laneY} fontSize="12" fill={active ? '#9a3412' : '#0e1219'} fontWeight={active ? 700 : 400}>
                {label}
              </text>
            </g>
          );
        })}
        {/* S0 strip lane — same strip, price order between R3 and R2. */}
        {s0OnChart && (
          <text x={ML + 10} y={S0_STRIP_Y} fontSize="12" fill="#4d4a44">
            S0 ${S0_USD.toFixed(4)}
          </text>
        )}

        {/* off-chart demo rungs (Zoom to price only): fixed-slot edge chips */}
        {offTop.map((r, i) => (
          <text key={r.rung} x={W - MR - 4} y={mt + 14 + i * 18} textAnchor="end" fontSize="12" fill="#9a3412" fontWeight={600}>
            ↑ R{r.rung} {r.label} · ${r.strikeUsd.toFixed(2)}
          </text>
        ))}
        {offBottom.map((r, i) => (
          <text key={r.rung} x={W - MR - 4} y={PLOT_BOTTOM - 6 - (offBottom.length - 1 - i) * 18} textAnchor="end" fontSize="12" fill="#9a3412" fontWeight={600}>
            ↓ R{r.rung} {r.label} · ${r.strikeUsd.toFixed(2)}
          </text>
        ))}

        {/* gap markers — where no prints were recorded, the line stops.
            Each label sits on its own packed lane above the plot (see
            geom); a short break tick at the gap's true midpoint anchors
            the label to the hole. The settlement label is at the BOTTOM
            of its line, so the three annotation kinds never share a row. */}
        {gaps.map((g, i) => (
          <g key={i}>
            <line x1={g.mx} y1={mt - 6} x2={g.mx} y2={mt + 2} stroke="#4d4a44" strokeWidth="1.5" />
            <text x={g.x} y={g.y} textAnchor="middle" fontSize="12" fill="#4d4a44">
              {g.label}
            </text>
          </g>
        ))}

        {/* settlement print — framer-motion marker (the only motion in this chart) */}
        <motion.g
          initial={still ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.9, ease: [0.65, 0, 0.35, 1] }}
        >
          <line
            x1={settleX}
            y1={mt}
            x2={settleX}
            y2={PLOT_BOTTOM}
            stroke="#c2410c"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <circle cx={settleX} cy={settleY} r="5" fill="#c2410c" stroke="#fffdf8" strokeWidth="2" />
          <text x={Math.min(settleX + 8, W - MR - 170)} y={PLOT_BOTTOM - 8} fontSize="12" fill="#9a3412" fontWeight={600}>
            PRINT ${SETTLE_USD.toFixed(4)} · PUB {SETTLE_PUB}
          </text>
        </motion.g>

        {/* the real prints: segments join only prints <= 180 s apart */}
        {segments.map((s, i) => (
          <line key={i} x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} stroke={s.live ? '#c2410c' : '#0e1219'} strokeWidth={s.live ? 2 : 1.5} strokeLinecap="round" />
        ))}
        {sorted.map((t) => (
          <circle
            key={t.publishTime}
            cx={x(t.publishTime)}
            cy={y(t.priceUsd)}
            r={t.tag === 'LIVE' ? 3.5 : 3}
            fill={t.tag === 'LIVE' ? '#c2410c' : '#fffdf8'}
            stroke={t.tag === 'LIVE' ? '#c2410c' : '#0e1219'}
            strokeWidth="1.5"
          >
            <title>
              {t.tag} ${t.priceUsd.toFixed(4)} · publish_time {t.publishTime} · {fmtTime(t.publishTime)} · {t.note}
            </title>
          </circle>
        ))}
        {/* live head dot */}
        {live && (
          <circle cx={x(last.publishTime)} cy={y(last.priceUsd)} r="6" fill="#c2410c" stroke="#fffdf8" strokeWidth="2">
            <title>LIVE ${last.priceUsd.toFixed(4)} · publish_time {last.publishTime}</title>
          </circle>
        )}
      </svg>

      {/* N-16: on mobile the gap lanes do not exist — the gaps are named here,
          in plain text at readable size, with the same durations. */}
      {isMobile && gapDurations.length > 0 && (
        <p style={{ fontSize: 13, color: 'var(--jb-muted)', margin: '10px 0 0', lineHeight: 1.5 }}>
          Gaps with no prints recorded: {gapDurations.map((d) => `${d}s`).join(' · ')} — the line stops at each gap; nothing is backfilled.
        </p>
      )}

      <div className="jb-chart__legend">
        <span>
          <span className="sw" /> Recorded prints (ink)
        </span>
        <span>
          <span className="sw sw--accent" /> Live prints, this session (amber)
        </span>
        <span>
          <span className="sw sw--dashed" /> S0 baseline (dashed)
        </span>
        <span>Shaded bands: price zones between the demo run&rsquo;s own strikes.</span>
        <span>Rung lines: the demo run&rsquo;s own strikes (−20/−10/+10/+300 bps).</span>
        <span>X axis: time (UTC), HH:MM:SS.</span>
        <span>Every dot is a real Pyth print. No candles, no backfill, no smoothing.</span>
      </div>

      {/* payout table — the LIVE Friday ladder (Friday spec), clearly
          separated from the demo run drawn above. Strikes come from
          buildRungs(FRIDAY_S0_RAW), so they are the corrected live-Friday
          S0 × 1.03/1.06/1.09/1.12 (H-22, H-34). The wrapper scrolls
          horizontally: at 390px the six columns cannot fit the card, and
          the old un-wrapped table clipped its last columns off the card's
          right edge (a752191 mobile still). */}
      {/* N-17 (fix round 3): the heading lives OUTSIDE the table — as a
          <caption> it was squeezed into a ~70px column by the stacked-table
          CSS at ≤640px ("Next / ladder / — / Friday / spec · …", one word
          per line) while the stacked cards below it were full-width.
          Outside the table it is full-width at every size. */}
      <p style={{ fontWeight: 600, fontSize: 16, lineHeight: 1.4, margin: '24px 0 8px' }}>
        Friday ladder — live spec · payouts per $100 planned (not the demo run above)
      </p>
      <div style={{ overflowX: 'auto', WebkitOverflowScrolling: 'touch' }}>
      <table className="jb-payout">
        <thead>
          <tr>
            <th scope="col">Rung</th>
            <th scope="col">Jump</th>
            <th scope="col">Strike</th>
            <th scope="col">Pays / $100</th>
            <th scope="col">MODEL P (75% vol)</th>
            <th scope="col">MODEL fair value / $100 (incremental)</th>
          </tr>
        </thead>
        <tbody>
          {RUNGS.map((r) => (
            <tr
              key={r.rung}
              tabIndex={0}
              className={activeRung === r.rung ? 'is-active' : undefined}
              onMouseEnter={() => setActiveRung(r.rung)}
              onMouseLeave={() => setActiveRung(null)}
              onFocus={() => setActiveRung(r.rung)}
              onBlur={() => setActiveRung(null)}
              onClick={() => setActiveRung(activeRung === r.rung ? null : r.rung)}
            >
              <td>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <YesTokenIcon size={16} /> R{r.rung} YES
                </span>
              </td>
              <td className="jb-mono">{r.pct}</td>
              <td className="jb-mono">${r.strikeUsd.toFixed(4)}</td>
              <td className="jb-mono" style={{ fontWeight: 600 }}>
                ${r.paysPer100}
              </td>
              <td className="jb-mono">{r.modelProb75.toFixed(3)}</td>
              <td className="jb-mono">${rungFairValue(r).toFixed(2)}</td>
            </tr>
          ))}
          <tr>
            <td>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <NoTokenIcon size={16} /> No jump
              </span>
            </td>
            <td className="jb-mono">&lt; +3%</td>
            <td className="jb-mono">—</td>
            <td className="jb-mono" style={{ fontWeight: 600 }}>
              $0
            </td>
            <td className="jb-mono">—</td>
            <td className="jb-mono">—</td>
          </tr>
        </tbody>
        {/* N-17 (fix round 3): ONE cell, not two — the stacked-table CSS
            labels every 2nd td "Jump", which leaked onto this total's value
            cell ("Jump $2.86"). The total's real meaning is the MODEL fair
            value total: $2.86. */}
        <tfoot>
          <tr>
            {/* N-35 (fix round 4): ONE cell, not two — the stacked-table CSS
                labels every 2nd td "Jump", which leaked onto this total's
                value cell ("Jump $2.86"). The total's real meaning is the
                MODEL fair value total: $2.86. The label + value are plain
                inline content (no flex space-between): on mobile the flex
                row's value was pushed past the card's right edge and the
                "6" was clipped ($2.8) in the 9f68142 stills. Inline, the
                total starts at the card's left edge and its natural width
                fits the card; if it ever did not fit, the value would wrap
                to a second line in the same card — visible, never clipped. */}
            <td colSpan={6}>
              <span style={{ whiteSpace: 'nowrap' }}>Total MODEL fair value</span>{' '}
              <span className="jb-mono" style={{ whiteSpace: 'nowrap' }}>${FAIR_TOTAL.toFixed(2)}</span>
            </td>
          </tr>
        </tfoot>
      </table>
      </div>
      <p className="jb-payout__note">
        Strikes are S0 × 1.03 / 1.06 / 1.09 / 1.12 with S0 = ${FRIDAY_S0_USD.toFixed(4)} — the LIVE
        Friday ladder's S0 (ladder 1797019200, ends Fri 11 Dec 20:00 UTC, 8 tickets sold, re-frozen 2026-12-07 20:46 UTC), NOT the
        demo run drawn on the chart above, whose own S0 was ${S0_USD.toFixed(4)} and whose strikes were
        −20/−10/+10/+300 bps and resolved YES / YES / NO / NO, TICKET-EVIDENCE §2). Each
        landed rung pays $3 per $100 planned, so +3% pays $3, +6% pays $6, +12% or more pays
        $12. Probabilities and fair values are the BUILD-PLAN §7 MODEL at 75% vol — estimates,
        never live odds; no chance here is derived from the flat pm-AMM pool prices. Each
        rung&rsquo;s fair value is its MODEL probability × the $3 that rung alone adds
        (incremental: the rungs nest, so multiplying by the cumulative $3/$6/$9/$12 would
        double-count). They sum to ${FAIR_TOTAL.toFixed(2)} = 2.86% of $100, matching the
        plan&rsquo;s 2.86% fair cost; the live quote comes from the pm-AMM pools, not this model.
      </p>
    </div>
  );
}
