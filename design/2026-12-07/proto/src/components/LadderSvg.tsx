import { SNAP } from '../live';

/**
 * The ladder, drawn as hairline isometric SVG from the real demo run.
 * Price range maps linearly to y; S0 is the dashed baseline; the settling
 * print is the accent line; the live price is the dot that travels.
 * `printProgress` (0..1) optionally overrides the print line position for the
 * scroll-scrubbed story (0 = below rung 1, 1 = above rung 4).
 */
const W = 560, H = 368, PAD_L = 8, PAD_R = 8, TOP = 30, BOT = 210;
const LO = 6100000000, HI = 6330000000; // raw price bounds framing all 4 strikes
const yFor = (raw: number) => BOT - ((raw - LO) / (HI - LO)) * (BOT - TOP);
/* Rung-label LANES (fix round 2, P0-3): the round-1 lane strip fixed the
   rung-vs-rung collisions, but the a752191 stills showed two defects
   left: (1) the S0 beside-the-line label sat INSIDE the rung cluster
   (R1 350.2, R2 341.2, R3 323.2, S0 332.2, PRINT 331.7 — all inside
   27px), so it was struck through by the rung lines and cut at the
   right edge; (2) the RIGHT leader line at x = W-PAD_R struck through
   the claim texts that end at the same x ("+$1.708" read cut). So S0
   joins the strip as a FIFTH lane, in price order top→bottom
   (R4 63.11 > R3 61.33 > S0 61.27 > R2 61.21 > R1 61.15), the right
   leaders are deleted, and the left leaders are replaced by ONE spine
   at x = PAD_L+2 (per-rung leaders at the same x stacked their 0.35
   opacity into a near-solid bar where they overlapped). Lane texts
   start at x = PAD_L+10, 8 units right of the spine, so no glyph ever
   touches it; claims end at W-PAD_R-6. H grows 480 → 504 for the fifth
   lane (22px pitch, 12px font → 10px clear between baselines).
   Fix round 4, N-32: the ridge raise (below) is the fill fix; a lane
   pitch compression to 20px was tried and REVERTED — it put the R4 lane
   at 232, 4px below the LIVE label's baseline (228 when the live price
   sits below LO and the dot clamps to BOT), so the label overwrote the
   R4 claim "$0" (b020831 stills). Lanes stay at 22px pitch.
   Fix round 5, N-37 / F-30: the LIVE label itself moved OUT of the plot —
   it sat at liveY + 18 (baseline 228 when the price clamps to BOT), where
   the isometric plinth (BOT+8 → BOT+26, i.e. y 218–236) drew straight
   through it and it crowded the R4 lane (240, 12px below). The label now
   lives on its own footer row below the lane strip (baseline 356), with
   a hairline divider above it — no line or lane can reach it at any live
   price, since the label no longer tracks liveY at all. Claim values
   also move 10 units off the right edge (W-PAD_R-16, not -6).
   CI must verify: at 390px and 1440px the five lane texts are each on
   their own row with no overlap against each other, "$0", "S0 $61.2707"
   or the PRINT callout, and no claim value is cut at the right edge. */
const LANE_BY_RUNG: Record<number, number> = { 4: 240, 3: 262, 2: 306, 1: 328 };
const S0_LANE_Y = 284;
const GREEN = '#157a3a'; // identity ok-green: YES rungs + print, never rust

export function LadderSvg({ printProgress, livePriceUsd, showLiveDot = true, idPrefix = 'hero' }: {
  printProgress?: number; livePriceUsd: number; showLiveDot?: boolean; idPrefix?: string;
}) {
  const printRaw = Number(SNAP.settlingPrint.priceRaw);
  const printY = printProgress === undefined ? yFor(printRaw) : BOT - printProgress * (BOT - TOP);
  const liveRaw = Math.round(livePriceUsd * 1e8);
  const liveY = yFor(Math.min(Math.max(liveRaw, LO), HI));
  const s0Y = yFor(Number(SNAP.ladder.baseSolRaw));
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Ladder diagram: four demo rung strikes, S0 baseline, settling print line and live SOL price" className="jb-fig jb-ladder-svg" style={{ width: '100%', height: 'auto' }}>
      <defs>
        <pattern id={`${idPrefix}-dots`} width="18" height="18" patternUnits="userSpaceOnUse">
          <circle cx="2" cy="2" r="1" fill="#0e1219" opacity="0.14" />
        </pattern>
      </defs>
      <rect x="0" y="0" width={W} height={H} fill={`url(#${idPrefix}-dots)`} stroke="none" />
      {/* halftone ridgeline backdrop — fix round 4, N-32: the old ridge sat
          low (peaks y 127–208), leaving the middle (y 60–170) vacant between
          the R4 line at y 45 and the rung bunch at y 185–198, so the chart
          read as a dotted arc over empty white. The ridge rises 70px (same
          zigzag, peaks y 57–138) to fill the middle; the linear y-domain
          and the rung lines' true prices are untouched. */}
      <path d="M0 138 L70 115 L150 123 L230 96 L310 105 L390 74 L470 85 L560 57 L560 344 L0 344 Z" fill="#f1ebe0" stroke="none" opacity="0.7" />
      {/* S0 baseline — the label lives in the lane strip below (S0_LANE_Y),
          never beside the line: the line sits inside the rung cluster and
          any label there is struck through. The spine crosses the S0 line;
          the strip row carries the full value. */}
      <line x1={PAD_L} y1={s0Y} x2={W - PAD_R} y2={s0Y} className="jb-fig__i" strokeDasharray="5 5" opacity="0.65" />
      {/* rungs — labels in the dedicated lane strip below the plot (P0-3):
          one fixed lane per rung in price order, full label left + claim
          right. ONE spine at x = PAD_L+2 runs from the top rung line to
          the bottom lane and touches every rung line and the S0 line by
          crossing them; lane texts start 8 units right of it. NO right
          leaders: the old ones struck through the claim values. */}
      <line x1={PAD_L + 2} y1={Math.min(...SNAP.rungs.map((r) => yFor(Number(r.strikeRaw))))} x2={PAD_L + 2} y2={LANE_BY_RUNG[1] - 12} stroke="#0e1219" strokeWidth={1} opacity={0.35} />
      {SNAP.rungs.map((r) => {
        const y = yFor(Number(r.strikeRaw));
        const yes = r.outcome === 'YES';
        const laneY = LANE_BY_RUNG[r.rung];
        return (
          <g key={r.rung}>
            {/* YES rungs + print are identity green (#157a3a), never rust:
                the old jb-fig__a / jb-fig__dot classes resolve --jb-accent
                to #c2410c, so the YES lines and the print dot rendered
                rust in the a752191 stills despite the green print line. */}
            <line x1={PAD_L} y1={y} x2={W - PAD_R} y2={y} stroke={yes ? GREEN : '#0e1219'} strokeWidth={yes ? 2 : 1.5} />
            <text x={PAD_L + 10} y={laneY} fontFamily="JetBrains Mono, monospace" fontSize="12" fill={yes ? GREEN : '#0e1219'}>
              R{r.rung} {r.offsetBps > 0 ? '+' : ''}{r.offsetBps} bps · ${r.strikeUsd.toFixed(4)} · {r.outcome}
            </text>
            <text x={W - PAD_R - 16} y={laneY} textAnchor="end" fontFamily="JetBrains Mono, monospace" fontSize="12" fill="#4d4a44">
              {r.claimMusdc > 0 ? `+$${r.claimMusdc.toFixed(3)}` : '$0'}
            </text>
          </g>
        );
      })}
      {/* S0 lane — same strip, price order between R3 and R2. */}
      <text x={PAD_L + 10} y={S0_LANE_Y} fontFamily="JetBrains Mono, monospace" fontSize="12" fill="#4d4a44">
        S0 ${SNAP.ladder.baseSolUsd.toFixed(4)}
      </text>
      {/* settling print line — label is a TOP callout with a leader line
          (the print line sits ~1px from the S0 line, so no label can live
          beside it without colliding). Print line + label are identity
          green, never rust. */}
      <line x1={PAD_L} y1={printY} x2={W - PAD_R} y2={printY} stroke="#157a3a" strokeWidth="2" strokeLinecap="round" />
      <circle cx={W - PAD_R - 4} cy={printY} r="5" fill={GREEN} />
      <line x1={PAD_L + 2} y1={26} x2={PAD_L + 2} y2={printY - 2} stroke="#157a3a" strokeWidth={1} opacity={0.6} />
      <text x={PAD_L + 8} y={22} fontFamily="JetBrains Mono, monospace" fontSize="12" fill="#157a3a" fontWeight={600}>
        PRINT ${SNAP.settlingPrint.priceUsd.toFixed(4)} · PUB {SNAP.settlingPrint.publishTime}
      </text>
      {/* live price dot — the label lives on its own footer row below the
          lane strip (N-37 / F-30, fix round 5): the old label at liveY + 18
          was struck through by the isometric plinth whenever the live price
          sat below LO and the dot clamped to BOT. The dot + dashed line
          stay in the plot; the text cannot collide with any line now. */}
      {showLiveDot && (
        <g>
          <line x1={PAD_L} y1={liveY} x2={W - PAD_R} y2={liveY} stroke="#0e1219" strokeWidth="1" strokeDasharray="2 4" opacity="0.55" />
          <circle cx={PAD_L + 14} cy={liveY} r="6" fill="#0e1219" stroke="#fffdf8" strokeWidth="2" />
        </g>
      )}
      {/* LIVE footer row — hairline divider above, label right-anchored with
          the same 16-unit right clearance as the claim values. */}
      {showLiveDot && (
        <g>
          <line x1={PAD_L} y1={344} x2={W - PAD_R} y2={344} stroke="#0e1219" strokeWidth="1" opacity="0.25" />
          <text x={W - PAD_R - 16} y={362} textAnchor="end" fontFamily="JetBrains Mono, monospace" fontSize="12" fill="#0e1219" fontWeight={600}>
            LIVE ${livePriceUsd.toFixed(4)}
          </text>
        </g>
      )}
      {/* isometric plinth */}
      <path d={`M${PAD_L} ${BOT + 8} L${W / 2} ${BOT + 26} L${W - PAD_R} ${BOT + 8}`} fill="none" stroke="#0e1219" strokeWidth="1.5" />
    </svg>
  );
}
