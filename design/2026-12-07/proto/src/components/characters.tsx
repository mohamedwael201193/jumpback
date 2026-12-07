// Jumpback mascots + hero figures — inline SVG, reference technique, OUR drawings.
// User hero direction 2026-12-07 07:51 EET (user-sketch-ideas-brief.md):
// two imaginary hero sketches are IDEA REFERENCE ONLY — the characters, the
// drawings and the look are taken; their mock prices, copy and mockups are NOT.
// Technique (reference SVG technique notes): every shape is TWO paths with identical
// `d` — flat fill + 5px ink outline (Twin, imported from figures.tsx). Flat
// fills ONLY from --jb-* tokens (purple = the ticket, blues = the blob field,
// green = the jump arrow; the coin's three bars are the official Solana brand
// bars, flat, as the mark itself is drawn — never a gradient). No text inside
// any figure — labels live in HTML beside the figure.
// Skills applied (cited per figure in the work log):
// - svg-craft: viewBox sized so 5 units ≈ 5px at display size; <title> +
//   aria-labelledby on single-instance figures; <defs>/<use> reuse.
// - draw-better-svg: composition → structure → geometry → style passes;
//   render at display size and fix the most visible defect first.
// - svg-character-animator: TRANSFORM over MORPH (no path morphing — every
//   state change is a transform); two-layer model (idle loop + run/jump
//   state); bottom-centre pivots via fill-box origins; reduced motion = the
//   final state, static.
// - anatomy: lines resolve (every line ends on a face, line, or terminal
//   dot); frame + readout where the figure is a working object.
// - iso-figure: vector-effect non-scaling strokes on the hairline parts.
// GSAP (DrawSVGPlugin) is used by GreenJumpArrow for the outline draw.
// MOBILE (fix round, P0-1/P1-4): NOTHING in this file hides by viewport —
 // no breakpoint classes, no matchMedia, no conditional rendering by width
 // (only useReducedMotion). The mobile absence in the round-2 captures came
 // from styles.css @640 `.jb-hero-a__arrow, .jb-hero-a__priceticket
 // { display: none }` (B1 owns styles.css/App.tsx) — B1 must delete that
 // rule; these components are sized to render at 390px when included:
 // RunningTicket 84px, coins 64/72px, arrow ~100px, PriceTicket 160px
 // (overlay reflowed to fit 160px, see PriceTicket). All artwork sits
 // inside its viewBox with margin — nothing clips at the viewport edge.
import { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import gsap from 'gsap';
import { DrawSVGPlugin } from 'gsap/DrawSVGPlugin';
gsap.registerPlugin(DrawSVGPlugin);
import { Twin, Line } from './figures';
import { SNAP, LivePrice, fetchLivePrice, recordedPrice, DEMO_OFFSETS, go } from '../live';

const INK = '#0e1219';
const PAPER = '#fffdf8';
const PURPLE = '#7c3aed';
const PURPLE_DEEP = '#5b21b6';
const BLUE = '#2563eb';
const BLUE_DEEP = '#1d4ed8';
const BLUE_LIGHT = '#60a5fa';
const GREEN = '#22c55e';
const OK = '#157a3a';
const BAD = '#b42318';
const SOL_TEAL = '#14f195';
const SOL_VIOLET = '#7c5cff';
const SOL_PURPLE = '#9945ff';

/** A chunky high-top sneaker, toe pointing +x. Local coords: the ankle is at
 * (-x), the toe at (+x); the parent positions + rotates it at the ankle.
 * Drawn at 1.55x (fix round 4, P1-4): the old sneakers were ~29 units in a
 * 320-unit viewBox — ~20px at 220px display, lost at thumbnail size. */
function Sneaker({ x, y, rot = 0, sole = PURPLE_DEEP }: { x: number; y: number; rot?: number; sole?: string }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${rot}) scale(1.55)`}>
      <path d="M-17 6 L-17 -8 Q-17 -17 -8 -17 L3 -17 Q12 -17 12 -8 L12 1 Q12 7 5 7 L-10 7 Q-17 7 -17 6 Z"
        fill={PAPER} stroke={INK} strokeWidth={4} strokeLinejoin="miter" />
      <path d="M-17 3 L12 3 L12 7 L-10 7 Q-17 7 -17 6 Z" fill={sole} stroke="none" />
      <line x1={-8} y1={-11} x2={0} y2={-9} stroke={INK} strokeWidth={2.5} strokeLinecap="round" />
      <line x1={-8} y1={-5} x2={0} y2={-3} stroke={INK} strokeWidth={2.5} strokeLinecap="round" />
    </g>
  );
}

// ------------------------------------------------------- running ticket
/**
 * Mascot 1 — the RUNNING TICKET. Purple ticket body with torn notches, big
 * eyes, smile, glove hands, legs mid-stride, high-top sneakers, speed lines.
 * Living states (svg-character-animator, TRANSFORM only): idle bob + blink,
 * run cycle (limb rotations around fill-box pivots at shoulder/hip, 0.5 s),
 * whole-character hop (1.6 s). Reduced motion: the final pose, static.
 * viewBox 320: displayed ~220–280px, so 5 units ≈ 4–5px on screen.
 * READABILITY (fix round, P1-4): limbs are 16 units thick (were 12 — at
 * 84px mobile display 12 units read ~3px and vanished), gloves r15,
 * sneakers 1.3x, pupils r7.5. Every line ends ON the body/glove/sneaker —
 * no detached stray lines anywhere (user rejection, twice).
 */
export function RunningTicket() {
  const reduce = useReducedMotion();
  const loop = (d: number, delay = 0) => reduce ? undefined : { duration: d, repeat: Infinity, ease: 'easeInOut' as const, delay };
  return (
    <motion.svg viewBox="0 0 320 320" preserveAspectRatio="xMidYMid meet" role="img"
      aria-labelledby="jb-runner-title" style={{ width: '100%', height: 'auto', display: 'block', transformBox: 'fill-box', transformOrigin: '50% 100%' }}
      whileHover={reduce ? undefined : { scale: 1.07, rotate: -3 }}
      transition={{ type: 'spring', stiffness: 300, damping: 14 }}>
      <title id="jb-runner-title">The running ticket: a purple ticket with eyes, arms, legs and sneakers, jumping over the headline</title>
      {/* hop (1.6 s) + idle bob (1.8 s) — two nested layers, both transforms. */}
      <motion.g
        animate={reduce ? undefined : { y: [0, -16, 0] }}
        transition={loop(1.6)}>
        <motion.g
          animate={reduce ? undefined : { y: [0, -5, 0] }}
          transition={loop(1.8, 0.2)}>
          <g transform="rotate(-12 160 155)">
            {/* ATTACHED motion marks (anatomy: lines resolve): each stroke
                starts ON the left glove and points away — never floating.
                The 0852 critique bans detached marks; the target brief
                keeps motion marks. Attached marks satisfy both. */}
            <g stroke={INK} strokeWidth={7} strokeLinecap="round">
              <line x1={46} y1={176} x2={16} y2={164} />
              <line x1={48} y1={190} x2={20} y2={182} />
            </g>
            {/* ticket body — torn notches on the left edge */}
            <Twin d="M72 92 H248 V208 H72 V188 A9 9 0 0 1 72 170 V142 A9 9 0 0 1 72 124 V92 Z" fill={PURPLE} sw={5} join="miter" />
            {/* eyes — white ovals, pupils forward; blink = scaleY on the whites */}
            <motion.g
              animate={reduce ? undefined : { scaleY: [1, 1, 0.08, 1, 1] }}
              transition={reduce ? undefined : { duration: 3.6, repeat: Infinity, times: [0, 0.85, 0.9, 0.95, 1] }}
              style={{ transformBox: 'fill-box', originX: 0.5, originY: 0.5 }}>
              <ellipse cx={138} cy={134} rx={19} ry={24} fill={PAPER} stroke={INK} strokeWidth={4.5} />
              <ellipse cx={186} cy={130} rx={19} ry={24} fill={PAPER} stroke={INK} strokeWidth={4.5} />
            </motion.g>
            <circle cx={142} cy={132} r={10} fill={INK} />
            <circle cx={190} cy={128} r={10} fill={INK} />
            <circle cx={145} cy={129} r={2.5} fill={PAPER} />
            <circle cx={193} cy={125} r={2.5} fill={PAPER} />
            {/* smile — ends on the face, not floating */}
            <path d="M148 168 Q164 180 182 170" fill="none" stroke={INK} strokeWidth={6} strokeLinecap="round" />
            {/* right arm — forward, up: pivot = shoulder (bbox bottom-left).
                Long enough to read as an arm, not a stub: the glove clears
                the ticket's top-right corner. */}
            <g transform="translate(240 140)">
              <motion.g
                animate={reduce ? undefined : { rotate: [0, -16, 0, 10, 0] }}
                transition={loop(0.5)}
                style={{ transformBox: 'fill-box', originX: 0, originY: 1 }}>
                <line x1={0} y1={0} x2={38} y2={-34} stroke={INK} strokeWidth={20} strokeLinecap="round" />
                <circle cx={42} cy={-38} r={18} fill={PAPER} stroke={INK} strokeWidth={5} />
              </motion.g>
            </g>
            {/* left arm — back, down: pivot = shoulder (bbox top-right) */}
            <g transform="translate(84 150)">
              <motion.g
                animate={reduce ? undefined : { rotate: [0, 14, 0, -10, 0] }}
                transition={loop(0.5)}
                style={{ transformBox: 'fill-box', originX: 1, originY: 0 }}>
                <line x1={0} y1={0} x2={-38} y2={26} stroke={INK} strokeWidth={20} strokeLinecap="round" />
                <circle cx={-42} cy={30} r={18} fill={PAPER} stroke={INK} strokeWidth={5} />
              </motion.g>
            </g>
            {/* front leg — forward stride: pivot = hip (bbox top-right) */}
            <g transform="translate(140 208)">
              <motion.g
                animate={reduce ? undefined : { rotate: [0, 16, 0, -12, 0] }}
                transition={loop(0.5)}
                style={{ transformBox: 'fill-box', originX: 1, originY: 0 }}>
                <path d="M0 0 L-14 34 L-26 58" fill="none" stroke={INK} strokeWidth={20} strokeLinecap="round" strokeLinejoin="round" />
                <Sneaker x={-32} y={64} rot={-24} />
              </motion.g>
            </g>
            {/* back leg — trailing: pivot = hip (bbox top-left), opposite phase */}
            <g transform="translate(190 208)">
              <motion.g
                animate={reduce ? undefined : { rotate: [0, -14, 0, 12, 0] }}
                transition={loop(0.5, 0.25)}
                style={{ transformBox: 'fill-box', originX: 0, originY: 0 }}>
                <path d="M0 0 L16 32 L30 52" fill="none" stroke={INK} strokeWidth={20} strokeLinecap="round" strokeLinejoin="round" />
                <Sneaker x={36} y={58} rot={14} />
              </motion.g>
            </g>
          </g>
        </motion.g>
      </motion.g>
    </motion.svg>
  );
}

// ---------------------------------------------------- SOL coin character
/**
 * Mascot 2 — the SOL COIN CHARACTER. Black coin with the official Solana
 * bars (three flat parallelograms: teal → violet → purple — the mark itself,
 * never a gradient), eyes peeking over the top rim, one glove down, one fist
 * raised, legs mid-jump, high-top sneakers. Idle bob + fist pump (1.4 s) +
 * blink; the coin tilts -2°↔+2° as it hangs in the air. Reduced motion: static.
 */
export function SolCoinCharacter() {
  const reduce = useReducedMotion();
  const loop = (d: number, delay = 0) => reduce ? undefined : { duration: d, repeat: Infinity, ease: 'easeInOut' as const, delay };
  return (
    <motion.svg viewBox="0 0 320 320" preserveAspectRatio="xMidYMid meet" role="img"
      aria-labelledby="jb-coinchar-title" style={{ width: '100%', height: 'auto', display: 'block', transformBox: 'fill-box', transformOrigin: '50% 100%' }}
      whileHover={reduce ? undefined : { scale: 1.07, rotate: 4 }}
      transition={{ type: 'spring', stiffness: 300, damping: 14 }}>
      <title id="jb-coinchar-title">The SOL coin character: a black coin with the Solana bars, eyes, arms, legs and sneakers, fist raised, jumping over the big ticket</title>
      {/* ATTACHED motion marks: two short strokes starting ON the coin rim
          (top-right, on the r=95 circle) — never floating. */}
      <g stroke={INK} strokeWidth={5} strokeLinecap="round">
        <line x1={228} y1={79} x2={246} y2={61} />
        <line x1={240} y1={94} x2={258} y2={82} />
      </g>
      {/* hang in the air: slow tilt + bob */}
      <motion.g
        animate={reduce ? undefined : { y: [0, -8, 0], rotate: [-2, 2, -2] }}
        transition={loop(2.2)}>
        {/* raised fist arm — behind the coin, pump 1.4 s; pivot = shoulder */}
        <g transform="translate(232 108)">
          <motion.g
            animate={reduce ? undefined : { rotate: [0, -14, 0] }}
            transition={loop(1.4)}
            style={{ transformBox: 'fill-box', originX: 0, originY: 1 }}>
            <line x1={0} y1={0} x2={26} y2={-34} stroke={INK} strokeWidth={15} strokeLinecap="round" />
            <circle cx={30} cy={-38} r={15} fill={PAPER} stroke={INK} strokeWidth={5} />
          </motion.g>
        </g>
        {/* legs — mid-jump, one tucked, one extended (16-unit limbs, P1-4) */}
        <g transform="translate(138 226)">
          <path d="M0 0 L-16 26 L-30 40" fill="none" stroke={INK} strokeWidth={16} strokeLinecap="round" strokeLinejoin="round" />
          <Sneaker x={-36} y={46} rot={-30} />
        </g>
        <g transform="translate(182 226)">
          <path d="M0 0 L14 30 L26 52" fill="none" stroke={INK} strokeWidth={16} strokeLinecap="round" strokeLinejoin="round" />
          <Sneaker x={32} y={58} rot={18} />
        </g>
        {/* coin — one disc, twin outline (the old duplicate shadow circle
            behind it is deleted: two coincident discs read as a stray ring). */}
        <Twin d="M160 45 A95 95 0 1 1 159.9 45 Z" fill={INK} sw={5} />
        {/* official Solana bars — three flat parallelograms, teal → violet → purple */}
        <path d="M112 100 L208 100 L192 122 L96 122 Z" fill={SOL_TEAL} />
        <path d="M104 134 L200 134 L184 156 L88 156 Z" fill={SOL_VIOLET} />
        <path d="M96 168 L192 168 L176 190 L80 190 Z" fill={SOL_PURPLE} />
        {/* eyes peeking over the top rim */}
        <motion.g
          animate={reduce ? undefined : { scaleY: [1, 1, 0.08, 1, 1] }}
          transition={reduce ? undefined : { duration: 4.1, repeat: Infinity, times: [0, 0.85, 0.9, 0.95, 1] }}
          style={{ transformBox: 'fill-box', originX: 0.5, originY: 0.5 }}>
          <ellipse cx={132} cy={48} rx={13} ry={16} fill={PAPER} stroke={INK} strokeWidth={4} />
          <ellipse cx={176} cy={44} rx={13} ry={16} fill={PAPER} stroke={INK} strokeWidth={4} />
        </motion.g>
        <circle cx={135} cy={47} r={7} fill={INK} />
        <circle cx={179} cy={43} r={7} fill={INK} />
        <circle cx={137.5} cy={44.5} r={2} fill={PAPER} />
        <circle cx={181.5} cy={40.5} r={2} fill={PAPER} />
        {/* left arm — down, glove open */}
        <g transform="translate(72 150)">
          <line x1={0} y1={0} x2={-26} y2={18} stroke={INK} strokeWidth={15} strokeLinecap="round" />
          <circle cx={-30} cy={22} r={14} fill={PAPER} stroke={INK} strokeWidth={5} />
        </g>
      </motion.g>
    </motion.svg>
  );
}

// ------------------------------------------------------ big purple ticket
/**
 * Figure 3 — the BIG PURPLE TICKET. The ticket from the sketch, redrawn:
 * purple stub, white perforation dashes, four rung boxes (two landed green
 * with checks, two unlanded white with crosses), white mini jump arc ending
 * on the perforation line. The worked example "$2.40 → $12" is an HTML
 * overlay (text stays in HTML, never inside the figure) in the empty band
 * above the stub — clear of the top border and the perforation.
 * Supersedes the small paper TicketFigure (figures.tsx, removed).
 */
export function BigPurpleTicket() {
  const reduce = useReducedMotion();
  /* F-22 timed fallback, same 1.8 s pattern as Receipt.tsx: the mini arc
     draws when (printed || inView) — never whileInView alone, so it cannot
     stay undrawn if the observer never fires. */
  const [printed, setPrinted] = useState(false);
  const [inView, setInView] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const t = window.setTimeout(() => setPrinted(true), 1800);
    const el = wrapRef.current;
    if (!el) return () => window.clearTimeout(t);
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) setInView(true); }, { threshold: 0.1 });
    io.observe(el);
    return () => { window.clearTimeout(t); io.disconnect(); };
  }, []);
  const arcDrawn = printed || inView;
  return (
    <div ref={wrapRef} style={{ position: 'relative', transform: reduce ? undefined : 'rotate(-1deg)' }}>
      <svg viewBox="0 0 500 320" preserveAspectRatio="xMidYMid meet" role="img"
        aria-labelledby="jb-bigticket-title" style={{ width: '100%', height: 'auto', display: 'block' }}>
        <title id="jb-bigticket-title">The big purple ticket: perforated stub with four rung boxes, two landed and two not, and a white jump arc</title>
        {/* stub body */}
        <Twin d="M20 70 H480 V250 H20 Z" fill={PURPLE} sw={5} join="miter" />
        {/* perforation — white dashes on purple */}
        <Line x1={170} y1={70} x2={170} y2={250} sw={3} dash="6 8" color={PAPER} />
        {/* rung boxes, left panel (2x2) */}
        {([[52, 96, true], [106, 96, true], [52, 150, false], [106, 150, false]] as [number, number, boolean][]).map(([x, y, landed], i) => (
          <g key={i}>
            <rect x={x} y={y} width={44} height={44} rx={8}
              fill={landed ? OK : PAPER} stroke={INK} strokeWidth={5} />
            {landed
              ? <path d={`M${x + 11} ${y + 23} L${x + 19} ${y + 31} L${x + 34} ${y + 14}`} fill="none"
                  stroke="#fff" strokeWidth={5} strokeLinecap="round" strokeLinejoin="round" />
              : <path d={`M${x + 14} ${y + 14} L${x + 30} ${y + 30} M${x + 30} ${y + 14} L${x + 14} ${y + 30}`} fill="none"
                  stroke={INK} strokeWidth={5} strokeLinecap="round" />}
          </g>
        ))}
        {/* mini jump arc, right panel — starts ON the perforation line,
            white on purple (amber would be muddy here). */}
        <motion.path d="M170 210 H280 V170 H350 V130 H420 V100 H450"
          fill="none" stroke={PAPER} strokeWidth={8} strokeLinecap="butt" strokeLinejoin="bevel"
          pathLength={1} strokeDasharray="1 1"
          initial={reduce ? false : { strokeDashoffset: 1 }}
          animate={reduce ? undefined : { strokeDashoffset: arcDrawn ? 0 : 1 }}
          transition={{ duration: 0.9, ease: [0.65, 0, 0.35, 1] }} />
        <circle cx={450} cy={100} r={11} fill={PAPER} stroke={INK} strokeWidth={4} />
      </svg>
      {/* worked example — HTML overlay, not drawn text */}
      <div style={{
        position: 'absolute', left: '62%', top: '2%', transform: 'translateX(-50%)',
        fontFamily: 'var(--jb-mono)', fontSize: 'clamp(15px, 2.4vw, 22px)', fontWeight: 600,
        background: 'var(--jb-ink)', color: 'var(--jb-ground)', padding: '6px 14px', borderRadius: 999,
        whiteSpace: 'nowrap',
      }}>$2.40 → $12 · EXAMPLE</div>
    </div>
  );
}

// ------------------------------------------------------ small price ticket
/**
 * The tilted purple "$2.40 TICKET" stub from sketch A (right side of the
 * hero): a small torn-edge ticket stub with "$2.40" + "TICKET" as an HTML
 * overlay (text stays in HTML, never inside the figure). Tilted −8° by
 * the parent. "EXAMPLE" is printed on the stub — the $2.40 is the worked
 * example only, not a price the app charges today.
 */
export function PriceTicket() {
  return (
    <div style={{ position: 'relative' }}>
      <svg viewBox="0 0 320 150" preserveAspectRatio="xMidYMid meet" role="img"
        aria-label="A purple ticket stub reading two dollars forty, example" style={{ width: '100%', height: 'auto', display: 'block' }}>
        <path d="M18 20 H302 Q314 20 314 32 V52 Q302 58 302 66 Q302 74 314 80 V118 Q314 130 302 130 H18 Q6 130 6 118 V80 Q18 74 18 66 Q18 58 6 52 V32 Q6 20 18 20 Z"
          fill={PURPLE} stroke={INK} strokeWidth={5} strokeLinejoin="miter" />
        <line x1={44} y1={26} x2={44} y2={124} stroke={PAPER} strokeWidth={3} strokeDasharray="6 8" />
      </svg>
      <div style={{
        position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column',
        alignItems: 'center', justifyContent: 'center', paddingLeft: 16,
        /* Rebuild: paper-white on the purple stub (4.96:1) — the old ink text
           on purple was ~1.6:1, unreadable. */
        fontFamily: 'var(--jb-display)', color: 'var(--jb-paper)',
      }}>
        {/* Mobile-safe (rebuild, fdefc23 stills): the 18px / 0.06em "TICKET ·
            EXAMPLE" line was wider than the stub at every width and its final
            E was cut at the right border. 14px cap + 0.01em tracking + 16px
            left padding fits: ~144px of a 150px mobile stub, ~146px of a
            212px desktop stub. The floor stays 12px (never under 12px).
            Fix round 4, N-31: the label still sat ~0 from the notched
            right edge — translateX(-8px) + 0 tracking adds ~8px of right
            clearance without breaking the 12px floor. */}
        <span style={{ fontSize: 'clamp(24px, 4vw, 44px)', fontWeight: 700, lineHeight: 1, whiteSpace: 'nowrap' }}>$2.40</span>
        <span style={{ fontSize: 'clamp(12px, 1.4vw, 14px)', fontWeight: 700, letterSpacing: 0, whiteSpace: 'nowrap', transform: 'translateX(-8px)' }}>TICKET · EXAMPLE</span>
      </div>
    </div>
  );
}

// ---------------------------------------------------------- blue blob field
/**
 * Figure 4 — the BLUE BLOB FIELD. The sketch's flowing blue tubes, redrawn
 * as flat overlapping ellipses in three blues (back deep → mid → front
 * light): the overlap gives depth without any gradient, blur or shadow.
 * The blobs are BACKGROUND, not figures — no ink outline on them (the
 * outlined sticker language belongs to the characters and the ticket).
 * Fix round 2, P2-5 / F-32: STATIC — the four slow drift loops are gone
 * (motion.md §1/§2: nothing loops except a live dot or a flowing dash;
 * the recorded idle-mascot allowance covers mascots, not blob drift).
 * viewBox 600: displayed ~600px wide, 5 units ≈ 5px.
 */
export function BlobField() {
  return (
    <svg viewBox="0 0 600 600" preserveAspectRatio="xMidYMid slice" role="img"
      aria-label="Blue blob field behind the mascots" style={{ width: '100%', height: '100%', display: 'block' }}>
      <g>
        <ellipse cx={300} cy={290} rx={270} ry={130} fill={BLUE_DEEP} transform="rotate(-24 300 290)" />
      </g>
      <g>
        <ellipse cx={330} cy={380} rx={250} ry={120} fill={BLUE} transform="rotate(-12 330 380)" />
      </g>
      <g>
        <ellipse cx={240} cy={210} rx={190} ry={95} fill={BLUE_LIGHT} transform="rotate(-32 240 210)" />
      </g>
      <g>
        <ellipse cx={480} cy={140} rx={110} ry={60} fill={BLUE} transform="rotate(-15 480 140)" />
      </g>
    </svg>
  );
}

// ------------------------------------------------------- wordmark tubes
/**
 * Fix round 5, N-28 — the WORDMARK TUBES. The photo backdrop could not be
 * made to fill the middle behind the wordmark at tablet/mobile: the source
 * image has a CLEAR OPEN CENTRE by design, and object-fit: cover at a
 * narrow width crops to that empty centre column — three rounds of
 * reposition/rescale/rotate nudges only moved the empty window. This is a
 * fundamentally different approach: two VECTOR tubes drawn as SVG strokes
 * with preserveAspectRatio="none", so they always span the full width of
 * the wordmark band at ANY viewport and always cross its centre — they
 * cannot be cropped away. One continuous diagonal flow (blue + green,
 * the photo's own palette, ~-12° like the photo's flow), never a tangle
 * (user ban stands). The layer lives inside .jb-hero-a__wordwrap, behind
 * the word (z-0 vs the word's z-1), so it touches the lead and the pill
 * never — the tubes cross the letters only, showing through the counters.
 * viewBox 1000x200; at x=500 (centre) the blue tube covers y 42–118 and
 * the green tube y 123–181 — the middle is filled at every width.
 */
export function WordmarkTubes() {
  return (
    <svg viewBox="0 0 1000 200" preserveAspectRatio="none" aria-hidden="true"
      style={{ width: '100%', height: '100%', display: 'block' }}>
      <line x1={-40} y1={200} x2={1040} y2={-40} stroke={BLUE} strokeWidth={76} strokeLinecap="round" />
      <line x1={-40} y1={272} x2={1040} y2={32} stroke={GREEN} strokeWidth={58} strokeLinecap="round" />
    </svg>
  );
}

// --------------------------------------------------------- green jump arrow
/**
 * Figure 5 — the GREEN JUMP ARROW. A chunky rising arrow (shaft + head, one
 * polygon), green fill, 8px ink outline, two motion marks at the head.
 * viewBox 200: displayed ~150–190px, 5 units ≈ 4–5px.
 * READABILITY (fix round 4, P1-4): the old arrow was still small and thin
 * next to the sketch's big 3D arrow — so it now carries a darker-green
 * (#157a3a) extruded side face offset (+6,+7) behind the bright fill: a
 * 3D step, not a flat sliver. Outline 6px → 8px, motion marks 5px → 7px
 * and longer. Fill stays the bright arrow green; the outline is INK.
 * MOTION (fix round 4, N-9): the 2s infinite bob is GONE — a figure loop
 * outside the §5.4 mascot-idle allowance. The arrow draws once on mount
 * (GSAP DrawSVG) and replays on hover; nothing loops.
 */
export function GreenJumpArrow() {
  const reduce = useReducedMotion();
  const strokeRef = useRef<SVGPathElement>(null);
  // GSAP DrawSVGPlugin (gsap 3.15.1, all plugins free): the arrow's 6px ink
  // outline draws itself on view, and replays on hover. Reduced motion:
  // the full outline, static.
  useEffect(() => {
    if (reduce || !strokeRef.current) return;
    const tween = gsap.fromTo(strokeRef.current,
      { drawSVG: '0%' },
      { drawSVG: '100%', duration: 1.1, ease: 'power3.inOut', delay: 0.4 });
    return () => { tween.kill(); };
  }, [reduce]);
  const replay = () => {
    if (reduce || !strokeRef.current) return;
    gsap.fromTo(strokeRef.current, { drawSVG: '0%' }, { drawSVG: '100%', duration: 0.9, ease: 'power3.inOut' });
  };
  return (
    <svg viewBox="0 0 200 200" preserveAspectRatio="xMidYMid meet" role="img"
      aria-label="A green arrow jumping up and to the right" style={{ width: '100%', height: 'auto', display: 'block' }}
      onMouseEnter={replay}>
      {/* N-9: plain <g> — no bob, no loop. Draw-on-mount + hover replay
          (GSAP, above) is the only motion this arrow has. */}
      <g>
        {/* 3D extrude: the same polygon in dark green, offset down-right
            behind the bright fill — the arrow reads as a solid step. */}
        <path d="M22 176 L104 94 L78 94 L150 20 L160 94 L134 86 L56 168 L64 192 Z" fill={OK} stroke="none" transform="translate(6 7)" />
        <path d="M22 176 L104 94 L78 94 L150 20 L160 94 L134 86 L56 168 L64 192 Z" fill={GREEN} stroke="none" />
        <path ref={strokeRef} d="M22 176 L104 94 L78 94 L150 20 L160 94 L134 86 L56 168 L64 192 Z"
          fill="none" stroke={INK} strokeWidth={8} strokeLinecap="butt" strokeLinejoin="miter" strokeMiterlimit={4} />
        {/* ATTACHED motion marks: both start ON the head's right edge
            (tip (150,20) → (160,94)) — never floating. */}
        <line x1={152} y1={34} x2={174} y2={14} stroke={INK} strokeWidth={7} strokeLinecap="round" />
        <line x1={156} y1={58} x2={180} y2={40} stroke={INK} strokeWidth={7} strokeLinecap="round" />
      </g>
    </svg>
  );
}

// ----------------------------------------------------------- proof-card icons
/** Small 48-unit icons for the proof row — same twin-path language, drawn
 * at icon scale (3px strokes read ~3px at 40px display; icons are not
 * figures, so the 5-unit figure rule does not apply). */
export function ProofIcon({ kind }: { kind: 'jump' | 'noclaim' | 'fixed' | 'instant' | 'calendar' }) {
  return (
    <svg viewBox="0 0 48 48" width={40} height={40} role="img" aria-hidden="true" style={{ display: 'block' }}>
      {kind === 'jump' && (
        <g>
          <rect x={9} y={28} width={7} height={12} fill={INK} />
          <rect x={20} y={20} width={7} height={20} fill={INK} />
          <rect x={31} y={12} width={7} height={28} fill={INK} />
          {/* F-28: the jump line strokes #157a3a (5.42:1 on white), never the
              old #22c55e (2.28:1, fails the 3:1 non-text floor). */}
          <path d="M9 26 L21 15 L29 19 L41 7" fill="none" stroke={OK} strokeWidth={3.5} strokeLinecap="round" strokeLinejoin="round" />
          <path d="M35 7 L41 7 L41 13" fill="none" stroke={OK} strokeWidth={3.5} strokeLinecap="round" strokeLinejoin="round" />
        </g>
      )}
      {kind === 'noclaim' && (
        <g>
          <rect x={12} y={7} width={24} height={34} rx={3} fill={PAPER} stroke={INK} strokeWidth={3} />
          <line x1={18} y1={15} x2={30} y2={15} stroke={INK} strokeWidth={2.5} strokeLinecap="round" />
          <line x1={18} y1={21} x2={30} y2={21} stroke={INK} strokeWidth={2.5} strokeLinecap="round" />
          <line x1={14} y1={36} x2={34} y2={12} stroke={BAD} strokeWidth={4} strokeLinecap="round" />
        </g>
      )}
      {kind === 'fixed' && (
        <g>
          <path d="M24 6 L38 11 V22 Q38 34 24 40 Q10 34 10 22 V11 Z" fill={PAPER} stroke={INK} strokeWidth={3} strokeLinejoin="miter" />
          <path d="M17 23 L22 28 L31 18" fill="none" stroke={OK} strokeWidth={3.5} strokeLinecap="round" strokeLinejoin="round" />
        </g>
      )}
      {kind === 'instant' && (
        <g>
          <path d="M27 6 L12 28 H21 L17 42 L34 20 H24 L27 6 Z" fill={OK} stroke={INK} strokeWidth={3} strokeLinejoin="miter" />
        </g>
      )}
      {kind === 'calendar' && (
        <g>
          <rect x={8} y={10} width={32} height={30} rx={4} fill={PAPER} stroke={INK} strokeWidth={3} />
          <line x1={16} y1={6} x2={16} y2={14} stroke={INK} strokeWidth={3} strokeLinecap="round" />
          <line x1={32} y1={6} x2={32} y2={14} stroke={INK} strokeWidth={3} strokeLinecap="round" />
          <line x1={8} y1={18} x2={40} y2={18} stroke={INK} strokeWidth={2.5} />
          <rect x={14} y1={24} width={5} height={5} fill={INK} />
          <rect x={22} y1={24} width={5} height={5} fill={INK} />
          <rect x={30} y1={24} width={5} height={5} fill={INK} />
        </g>
      )}
    </svg>
  );
}

// ------------------------------------------------------------ phone, real app
/**
 * The REAL app on a phone — never a mockup. Live SOL price from the Pyth
 * feed (same fetchLivePrice as the hero quote, 5 s poll, RECORDED fallback
 * from the snapshot), a sparkline drawn from the four RECORDED Pyth prices
 * in snapshot.json (S0 → settling print → prev → latest — one fixed
 * series, so its shape is identical at every size, N-5), the four rungs
 * from the recorded ladder, and a Buy button that scrolls to the story. If
 * the live read fails, the phone says RECORDED and shows the snapshot
 * price — never a fake number.
 */
export function PhoneApp() {
  const [live, setLive] = useState<LivePrice>(() => recordedPrice());
  useEffect(() => {
    let dead = false;
    const ctrl = new AbortController();
    const tick = async () => {
      try {
        const p = await fetchLivePrice(ctrl.signal);
        if (dead) return;
        setLive(p);
      } catch { /* keep the recorded price; the tag says RECORDED */ }
    };
    void tick();
    const id = window.setInterval(() => void tick(), 5000);
    return () => { dead = true; ctrl.abort(); window.clearInterval(id); };
  }, []);
  /* Sparkline — ONE fixed series, identical at every size (adversarial
     N-5). The old sparkline drew the prices fetched THIS session, so the
     desktop capture (fetched while the price fell) declined while the
     mobile/tablet captures (fetched while it rose) rose — one live price
     cannot do both. This series is the four RECORDED Pyth prices in
     snapshot.json, in time order: S0 $61.2707 (basePub) → settling print
     $61.2740 → prev $61.4898 → latest $61.7363 (pythLive). Real recorded
     values only, same array on every mount at every width — the shape
     cannot disagree with itself. The price header above still ticks live
     every 5 s; the sparkline is the recorded path. */
  const pts = [
    Number(SNAP.ladder.baseSolUsd),
    Number(SNAP.settlingPrint.priceUsd),
    Number(SNAP.pythLive.prevPriceRaw) / 1e8,
    Number(SNAP.pythLive.priceRaw) / 1e8,
  ];
  const lo = Math.min(...pts);
  const hi = Math.max(...pts);
  const span = hi - lo || 1;
  const line = pts.map((p, i) =>
    `${((i / (pts.length - 1)) * 216).toFixed(1)},${(52 - ((p - lo) / span) * 44).toFixed(1)}`).join(' ');
  const last = pts[pts.length - 1];
  const lastX = 216;
  const lastY = 52 - ((last - lo) / span) * 44;
  return (
    <div className="jb-phone" role="img" aria-label="The real Jumpback app on a phone: live SOL price, sparkline from recorded Pyth prints, and the four rungs">
      <div className="jb-phone__notch" aria-hidden="true" />
      <div className="jb-phone__screen">
        <div className="jb-phone__head">
          <span className="jb-phone__brand">Jumpback</span>
          {live.tag === 'LIVE'
            ? <span className="jb-tag jb-tag--live">LIVE</span>
            : <span className="jb-tag jb-tag--recorded">RECORDED</span>}
        </div>
        <div className="jb-phone__price">${live.priceUsd.toFixed(4)}</div>
        <div className="jb-phone__sub">SOL / USD · Pyth · pub {live.publishTime}</div>
        <svg viewBox="0 0 220 60" className="jb-phone__spark" aria-hidden="true" role="img"
          aria-label="Recorded Pyth prints rising: S0 61.27, settling print 61.27, previous 61.49, latest 61.74">
          <polyline points={line} fill="none" stroke="#157a3a" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />
          <circle cx={lastX} cy={lastY} r={4} fill={OK} stroke="#fff" strokeWidth={1.5} />
        </svg>
        <div className="jb-phone__rungs">
          {SNAP.rungs.map((r) => (
            /* N-5 no-wrap rows: the whole row is one nowrap flex line
               (12px mono, ~206px of the ~228px content width at 390px, so
               it fits without wrapping or clipping): "−0.2% · demo" can
               never split mid-phrase and "YES ✓" never drops a line. */
            <div key={r.rung} className="jb-phone__rung" style={{ flexWrap: 'nowrap', whiteSpace: 'nowrap' }}>
              <span style={{ whiteSpace: 'nowrap', flexShrink: 0 }}>{DEMO_OFFSETS[r.rung - 1]} · demo</span>
              <span style={{ whiteSpace: 'nowrap', flexShrink: 0 }}>{r.outcome === 'YES' ? 'YES ✓' : 'NO ✗'}</span>
              <span style={{ whiteSpace: 'nowrap', flexShrink: 0 }}>{r.claimMusdc > 0 ? `+$${r.claimMusdc.toFixed(3)}` : '$0'}</span>
            </div>
          ))}
        </div>
        <a className="jb-phone__buy" href="/app" onClick={(e) => { e.preventDefault(); go('/app'); }}>Buy a ticket</a>
        <div className="jb-phone__foot">Devnet · real price, not a mockup</div>
      </div>
    </div>
  );
}
