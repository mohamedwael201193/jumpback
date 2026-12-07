// Jumpback sticker figures — inline SVG, reference technique, OUR drawings.
// Technique (reference SVG technique notes): every shape is TWO paths with identical
// `d` — a FILL path (flat fill, no stroke) + a STROKE path (fill-opacity 0,
// stroke ink, stroke-width 5, linecap butt, linejoin bevel/miter). Flat fills
// ONLY from --jb-* tokens. Slight layer tilt (~1 deg). Motion animates layer
// transforms with framer-motion, never CSS on the whole SVG. Bold simple
// silhouettes, no gradients/shadows/blur, no thin or grey strokes.
// Stroke width is 5 in viewBox units: each figure's viewBox is sized so 5
// units read as ~5px at its display size (500-unit viewBox ≈ 500px display;
// 120-unit viewBox ≈ 120px display). No text inside any figure — labels live
// in HTML beside the figure (hairline skill: no words inside the drawing).
// The reference rocket file is TECHNIQUE REFERENCE ONLY and is never shipped.
import { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';

const INK = '#0e1219';
const PAPER = '#fffdf8';
const GROUND = '#f7f2e9';
const SUNKEN = '#f1ebe0';
/* Identity palette for figures (fix round, adversarial P1-6): the rust-brown
   #c2410c is GONE from this file. The jump arc ribbon is the identity
   ok-green #157a3a (the jump, same family as the green arrow, darkened to
   the accessible token — 5.42:1 on white); structure/lines are INK.
   Green + ink are the only figure accents here. */
const OK = '#157a3a';
const ARC_GREEN = '#157a3a';
/* Official Solana brand bars (tokens --jb-sol-teal/violet/purple) — the mark
   itself, flat, never a gradient. Same three hexes as characters.tsx. */
const SOL_TEAL = '#14f195';
const SOL_VIOLET = '#7c5cff';
const SOL_PURPLE = '#9945ff';

/** One shape, twin paths: flat fill + identical 5px ink outline. */
export function Twin({ d, fill, sw = 5, join = 'bevel' as const }: {
  d: string; fill: string; sw?: number; join?: 'bevel' | 'miter';
}) {
  return (
    <>
      <path d={d} fill={fill} fillOpacity={1} stroke="none" />
      <path
        d={d} fillOpacity={0} stroke={INK} strokeWidth={sw}
        strokeLinecap="butt" strokeLinejoin={join} strokeMiterlimit={join === 'miter' ? 4 : undefined}
      />
    </>
  );
}

/** One thick ink line (not a shape): 5px, butt caps — same visual weight. */
export function Line({ x1, y1, x2, y2, color = INK, sw = 5, dash }: {
  x1: number; y1: number; x2: number; y2: number; color?: string; sw?: number; dash?: string;
}) {
  return (
    <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={color} strokeWidth={sw}
      strokeLinecap="butt" strokeDasharray={dash} />
  );
}

// ------------------------------------------------------------------ logo
/** The Jumpback mark: ticket stub, 4 rung lines, stepped price line crossing
 * the top rung, accent dot at the crossing. Construction geometry + product
 * action (IDENTITY_BRIEF §8). Dedicated 48-unit viewBox so the strokes stay
 * legible at 16/24/32px (strokes thicken at small sizes per the brief). */
export function LogoMark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" fill="none" role="img"
      aria-label="Jumpback: a ticket stub with a price line crossing its rungs"
      style={{ width: size, height: size, flex: 'none', display: 'block' }}>
      <Twin d="M6 12 H42 V36 H6 Z" fill={PAPER} sw={4} join="miter" />
      {/* Four rung lines, bold (3 units ≈ 1.75px at 28px display — the 2-unit
          lines were ~1.2px and read as a hairline smear, adversarial P2-1). */}
      <line x1="10" y1="13" x2="38" y2="13" stroke={INK} strokeWidth={3} strokeLinecap="butt" />
      <line x1="10" y1="19" x2="38" y2="19" stroke={INK} strokeWidth={3} strokeLinecap="butt" />
      <line x1="10" y1="25" x2="38" y2="25" stroke={INK} strokeWidth={3} strokeLinecap="butt" />
      <line x1="10" y1="31" x2="38" y2="31" stroke={INK} strokeWidth={3} strokeLinecap="butt" />
      {/* Stepped price line + crossing dot, identity green, bold: the line is
          the jump, so it takes the jump green, not the retired rust. */}
      <path d="M10 33 L20 33 L20 27 L30 27 L30 21 L40 21" fill="none"
        stroke={OK} strokeWidth={4} strokeLinecap="butt" strokeLinejoin="bevel" />
      <circle cx="40" cy="21" r="3.2" fill={OK} stroke={INK} strokeWidth={2} />
    </svg>
  );
}

// --------------------------------------------------------------- jump arc
/**
 * Figure 1 — The Jump Arc (hero). The SOL price arc rising across the week
 * as ONE SMOOTH cubic ribbon (not steps — a jump is an arc, and the old
 * stepped ribbon read as stairs, adversarial P1), with the four rungs
 * +3/+6/+9/+12% as white notch discs sitting ON the curve, the Friday
 * 20:00 UTC line at the right, and the settlement print stamped green
 * where the arc crosses it. The disc at the arc end IS the SOL coin (black
 * disc + official bars) — never a plain sun disc: the jump is SOL jumping,
 * and the coin says so. Rung labels (+3% → $3 …) live in the HTML legend
 * under the figure; the legend dots are the same white discs as the
 * notches. NOTE (honesty H-13): the +3/+6/+9/+12% rungs are the FRIDAY
 * ladder spec — the chart behind them draws the recorded demo run's
 * print; the legend says so in plain text.
 * PALETTE (fix round, P1-6): the ribbon is identity ok-green #157a3a, not
 * rust #c2410c; the Friday line/ticks are INK. The arc renders inside
 * section #live ("The week, at a glance" card, .jb-arc wrapper) — the
 * capture script must shoot `#live .jb-arc` after scrolling it into view
 * (it sits inside a Reveal; the ribbon outline animates on mount, the
 * notches spring in 0.35–0.77 s, the stamp at 0.9 s — wait ≥1.5 s after
 * it enters view before shooting).
 */
export function JumpArc() {
  const reduce = useReducedMotion();
  return (
    <svg viewBox="0 0 1000 420" preserveAspectRatio="xMidYMid meet" role="img"
      aria-labelledby="jb-arc-title" style={{ width: '100%', height: 'auto', display: 'block' }}>
      <title id="jb-arc-title">The jump arc: SOL rising across the week in one smooth arc, +3, +6, +9 and +12 percent, with the settlement print stamped at Friday 20:00 UTC</title>
      {/* svg-craft §4.4: one notch definition reused four times via <use>. */}
      <defs>
        <circle id="jb-arc-notch" r={15} fill={PAPER} stroke={INK} strokeWidth={5} />
      </defs>
      <g transform="rotate(-1 500 210)">
        {/* The SOL coin at the arc end — black disc + the official Solana
            bars, same geometry as SolCoinCharacter (centre 160,140 r 95),
            scaled 52/95 to this disc. Painted bounds stay inside the
            viewBox (draw-better-svg: reserve room for strokes). The Twin arc
            path starts at the disc's TOP: M 932 28 … centres it at (932, 80);
            starting at (932, 80) would centre it at (932, 132) and bury it
            behind the top rung. */}
        <Twin d="M 932 28 A 52 52 0 1 1 931.9 28 Z" fill={INK} sw={5} />
        <g transform="translate(932 80) scale(0.5474) translate(-160 -140)">
          <path d="M112 100 L208 100 L192 122 L96 122 Z" fill={SOL_TEAL} />
          <path d="M104 134 L200 134 L184 156 L88 156 Z" fill={SOL_VIOLET} />
          <path d="M96 168 L192 168 L176 190 L80 190 Z" fill={SOL_PURPLE} />
        </g>
        {/* week baseline — ends resolve onto the ribbon corner (left) and the
            Friday line (right); day ticks hang from it, Friday major (anatomy:
            ruler ticks, one live readout). */}
        <Line x1={40} y1={380} x2={960} y2={380} sw={5} />
        {[160, 340, 520, 700].map((x) => (
          <Line key={x} x1={x} y1={380} x2={x} y2={394} sw={4} />
        ))}
        <Line x1={960} y1={380} x2={960} y2={398} sw={4} color={INK} />
        {/* Friday 20:00 UTC line — ends on the baseline; terminal dot on top
            (anatomy: every line ends on something). */}
        <Line x1={960} y1={60} x2={960} y2={380} sw={3} dash="8 8" color={INK} />
        <circle cx={960} cy={60} r={4} fill={INK} />
        {/* the SMOOTH arc ribbon: one cubic top edge rising left → right,
            one cubic bottom edge 40 below, closed at both ends. Fill fades
            in; the 5px outline draws itself (twin paths, same d). Ribbon
            fill is identity green (P1-6), never rust. */}
        <motion.path
          d="M40 340 C 300 340, 380 240, 560 210 C 720 182, 850 160, 960 150 L960 190 C 850 200, 720 222, 560 250 C 380 280, 300 380, 40 380 Z"
          fill={ARC_GREEN} fillOpacity={1} stroke="none"
          initial={reduce ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.4 }}
        />
        <motion.path
          d="M40 340 C 300 340, 380 240, 560 210 C 720 182, 850 160, 960 150 L960 190 C 850 200, 720 222, 560 250 C 380 280, 300 380, 40 380 Z"
          fillOpacity={0} stroke={INK} strokeWidth={5} strokeLinejoin="bevel" strokeLinecap="butt"
          pathLength={1} strokeDasharray="1 1"
          initial={reduce ? false : { strokeDashoffset: 1 }}
          animate={{ strokeDashoffset: 0 }}
          transition={{ duration: 1.1, ease: [0.65, 0, 0.35, 1] }}
        />
        {/* rung notches: white discs ON the curve (one <defs> shape,
            reused — svg-craft §4.4). Positions sit on the top cubic. */}
        {[[280, 315], [520, 218], [760, 175], [960, 150]].map(([cx, cy], i) => (
          <g key={i} transform={`translate(${cx} ${cy})`}>
            <motion.g
              initial={reduce ? false : { scale: 0, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ type: 'spring', stiffness: 420, damping: 22, delay: 0.35 + i * 0.14 }}>
              <use href="#jb-arc-notch" x={0} y={0} />
            </motion.g>
          </g>
        ))}
        {/* settlement print: green stamp where the arc crosses Friday */}
        <g transform="translate(960 150)">
          <motion.g
            initial={reduce ? false : { scale: 0, rotate: -14 }}
            animate={{ scale: 1, rotate: -6 }}
            transition={{ type: 'spring', stiffness: 420, damping: 22, delay: 0.9 }}>
            <circle cx={0} cy={0} r={24} fill={OK} stroke={INK} strokeWidth={5} />
            <path d="M-10 0 L-2 8 L12 -8" fill="none" stroke="#fff" strokeWidth={5}
              strokeLinecap="round" strokeLinejoin="round" />
          </motion.g>
        </g>
      </g>
    </svg>
  );
}

// ------------------------------------------------------------ halftone ridge
/**
 * The HALFTONE RIDGELINE (compliance F-14): the brief's ASCII-mountain
 * anchor — a mountain-ridge silhouette filled with a halftone dot pattern
 * (ink dots on transparent, 12-unit tile), used as the divider between the
 * hero and the proof row. hairline skill: the ridge is a drawn divider,
 * not a decorative image; dots are the pattern, the ridge line is the
 * silhouette edge. No words inside the drawing.
 * RENDER-READY (fix round, F-14) — B1 renders it in the hero; this
 * component takes no layout decisions from its parent except height:
 *   <Ridgeline />                              — default 72px band, full width
 *   <Ridgeline height={96} idPrefix="hero" />  — taller band; idPrefix keeps
 *     the <pattern> id unique if the ridge is rendered twice on one page.
 * viewBox 1000x120 with preserveAspectRatio="none" so the band stretches
 * to any width without letterboxing; place it directly behind/above the
 * hero ladder frame (App.tsx hero), full-bleed inside .wrap. It renders
 * nothing until B1 mounts it — see B4 log for the exact call site note.
 */
export function Ridgeline({ height = 72, idPrefix = 'jb' }: { height?: number; idPrefix?: string }) {
  return (
    <svg viewBox="0 0 1000 120" preserveAspectRatio="none" role="img"
      aria-label="A halftone mountain ridgeline dividing the hero from the proof row"
      style={{ width: '100%', height, display: 'block' }}>
      <defs>
        <pattern id={`${idPrefix}-halftone`} width={12} height={12} patternUnits="userSpaceOnUse">
          <circle cx={6} cy={6} r={3.2} fill={INK} />
        </pattern>
      </defs>
      <path d="M0 120 L0 72 L120 42 L260 80 L380 30 L520 86 L660 46 L800 92 L920 56 L1000 82 L1000 120 Z"
        fill={`url(#${idPrefix}-halftone)`} />
    </svg>
  );
}

// ------------------------------------------------------------------- coins
/**
 * Figures 3 + 4 — Coin stickers. The SKETCH COIN, one treatment everywhere
 * (adversarial P2-2): SOL is a BLACK disc + the three flat official bars
 * (teal → violet → purple, the mark itself — flat fills, never a gradient;
 * the verdict's "gradient bars" is the colour sequence, not a gradient
 * fill). mUSDC stays a DISTINCT blue $ coin (its own official mark on a
 * blue disc) — never a SOL coin. YES = ok-green disc + white check;
 * NO = sunken disc + ink cross. Labels live in HTML.
 *
 * DEFECT FIXED 2026-12-07: the disc was a Twin arc path starting at
 * (112, 60) — SVG endpoint-to-center math put its centre at (60, 112), so
 * only the top quarter of the disc rendered (YES/NO looked like
 * quarter-circles; SOL/mUSDC showed a stray black curve swooping off to the
 * right). A <circle> cannot be mis-centred, so the disc is now one —
 * fill + identical 5px ink stroke, the twin pattern applied to a circle.
 * svg-craft §4.4 / draw-better-svg: render at the size shown, fix the most
 * visible defect first. Verified by re-capture (figures-review).
 */
export function CoinSticker({ coin, size = 120 }: {
  coin: 'sol' | 'usdc' | 'yes' | 'no'; size?: number;
}) {
  const discFill = coin === 'yes' ? OK : coin === 'no' ? SUNKEN : coin === 'sol' ? INK : PAPER;
  const imgSize = Math.round(size * 0.56);
  return (
    <span style={{
      position: 'relative', display: 'inline-block', width: size, height: size, flex: 'none',
    }}>
      <svg viewBox="0 0 120 120" preserveAspectRatio="xMidYMid meet" width={size} height={size} role="img"
        aria-label={coin === 'sol' ? 'Solana coin' : coin === 'usdc' ? 'USDC coin' : coin === 'yes' ? 'YES token' : 'NO token'}
        style={{ display: 'block' }}>
        <circle cx={60} cy={60} r={52} fill={discFill} stroke="none" />
        <circle cx={60} cy={60} r={52} fill="none" stroke={INK} strokeWidth={5} />
        {coin === 'sol' && (
          /* Sketch coin bars: the SolCoinCharacter bar geometry (centre
             160,140, viewBox 320) scaled into this 120-unit disc — same
             three parallelograms, same order, flat fills. */
          <g transform="translate(60 60) scale(0.375) translate(-160 -140)">
            <path d="M112 100 L208 100 L192 122 L96 122 Z" fill={SOL_TEAL} />
            <path d="M104 134 L200 134 L184 156 L88 156 Z" fill={SOL_VIOLET} />
            <path d="M96 168 L192 168 L176 190 L80 190 Z" fill={SOL_PURPLE} />
          </g>
        )}
        {coin === 'yes' && (
          <path d="M40 61 L55 76 L82 44" fill="none" stroke="#fff" strokeWidth={7}
            strokeLinecap="round" strokeLinejoin="round" />
        )}
        {coin === 'no' && (
          <path d="M44 44 L76 76 M76 44 L44 76" fill="none" stroke={INK} strokeWidth={7}
            strokeLinecap="round" />
        )}
      </svg>
      {coin === 'usdc' && (
        <img src="/icons/usdc.svg"
          alt="USDC" width={imgSize} height={imgSize}
          style={{
            position: 'absolute', left: '50%', top: '50%',
            transform: 'translate(-50%, -50%)', width: imgSize, height: imgSize,
          }} />
      )}
    </span>
  );
}

// -------------------------------------------------------------- pyth print
/**
 * Figure 6 — The Pyth Print. The unique-print rule made visible: one
 * timeline, three ticks — prev_publish_time, end (Friday 20:00 UTC), and
 * publish_time. The crossing print sits ON the end line (accepted); a later
 * print is struck through (refused, PrintNotCrossing). Labels live in HTML.
 */
export function PythPrint() {
  const reduce = useReducedMotion();
  /* F-22 timed fallback, same 1.8 s pattern as Receipt.tsx: the stamp shows
     when (printed || inView) — never whileInView alone, so it cannot stay
     at scale 0 if the observer never fires. */
  const [printed, setPrinted] = useState(false);
  const [inView, setInView] = useState(false);
  const svgRef = useRef<SVGSVGElement>(null);
  useEffect(() => {
    const t = window.setTimeout(() => setPrinted(true), 1800);
    const el = svgRef.current;
    if (!el) return () => window.clearTimeout(t);
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) setInView(true); }, { threshold: 0.1 });
    io.observe(el);
    return () => { window.clearTimeout(t); io.disconnect(); };
  }, []);
  const stampShown = printed || inView;
  return (
    <svg ref={svgRef} viewBox="0 0 500 260" preserveAspectRatio="xMidYMid meet" role="img"
      aria-labelledby="jb-print-title" style={{ width: '100%', height: 'auto', display: 'block' }}>
      <title id="jb-print-title">The unique-print rule: the accepted print straddles Friday 20:00 UTC; a later print is refused</title>
      <g transform="rotate(-0.5 250 130)">
        {/* timeline — terminal dots on both ends (anatomy: lines resolve). */}
        <Line x1={30} y1={180} x2={470} y2={180} sw={5} />
        <circle cx={30} cy={180} r={4} fill={INK} />
        <circle cx={470} cy={180} r={4} fill={INK} />
        {/* prev_publish_time tick — hangs from the timeline (ruler tick). */}
        <Line x1={180} y1={180} x2={180} y2={204} sw={5} />
        {/* end line — Friday 20:00 UTC — ends ON the timeline. Identity
            green (the settlement line), never rust. */}
        <Line x1={280} y1={60} x2={280} y2={180} sw={5} color={OK} />
        {/* publish_time tick — hangs from the timeline. */}
        <Line x1={380} y1={180} x2={380} y2={204} sw={5} />
        {/* the crossing print: accepted, stamped on the end line */}
        <g transform="translate(280 180)">
          <motion.g
            initial={reduce ? false : { scale: 0, rotate: -14 }}
            animate={reduce ? undefined : { scale: stampShown ? 1 : 0, rotate: stampShown ? -6 : -14 }}
            transition={{ type: 'spring', stiffness: 420, damping: 22 }}>
            <circle cx={0} cy={0} r={24} fill={OK} stroke={INK} strokeWidth={5} />
            <path d="M-10 0 L-2 8 L12 -8" fill="none" stroke="#fff" strokeWidth={5}
              strokeLinecap="round" strokeLinejoin="round" />
          </motion.g>
        </g>
        {/* the later print: refused — it sits ON the timeline at x = 430,
            AFTER the publish_time tick (380), with one red strike on its
            own diameter, ends on the outline (anatomy: lines resolve).
            Fix round 2, P1-5: the old position (430, 110) floated free in
            the top-right with no connector to the timeline it annotates —
            the a752191 stills show it hovering disconnected above the
            timeline. On the timeline it is anchored by construction, the
            same visual language as the accepted stamp at (280, 180). */}
        <g opacity={0.9}>
          <circle cx={430} cy={180} r={18} fill={PAPER} stroke={INK} strokeWidth={5} />
          <path d="M417 167 L443 193" stroke="#b42318" strokeWidth={5} strokeLinecap="butt" />
        </g>
      </g>
    </svg>
  );
}

export { GROUND };
