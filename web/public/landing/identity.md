# Jumpback landing: identity handoff

Two self-contained files, no build step, no external requests:

- `jumpback-hero.html` — 1440 layout (hero + the ladder section)
- `jumpback-hero-390.html` — 390 layout of the same page

Fonts are inlined as data URIs. Every mark, plate, icon and card is inline SVG or type. No images, no canvas, no filters, no third-party scripts. Open either file directly.

## Ground

| Token | Value | Where |
|---|---|---|
| paper | `#F2EAD8` | page ground |
| stock | `#F6EFDF` | sheets, tickets, receipts, the live card |
| ink | `#1F3A93` | every line, rule, label, illustration, heading |
| soft | `#3D4F92` | body copy only |
| hair | `rgba(31,58,147,.38)` | structural rules and dotted leaders only, never a control border |
| void | `#B3271E` | the cancellation stamp on Plate III, and nothing else |

One ink, and one red that is not an accent: `#B3271E` exists for a single stamp struck across a resolved outcome on Plate III. It appears once per page, only where a print settled against the holder or a rung did not clear. It is never a state label, never a badge, never a pair with a green. A control border (the DEVNET stamp) uses solid ink at 1.4px, because the hairline is about 2:1 on paper and that is a rule weight, not a control weight. Structure is carried by hairlines, not by fills or shadows. Body copy `#3D4F92` on paper is 6.9:1; ink on paper is 9.8:1.

## Type

| Role | Face | Size / line | Notes |
|---|---|---|---|
| Display | Fraunces 900 | hero 46/1.06 (-.024em); section 52/1.04 (-.025em); settled 44/1.05 | mobile 37/1.03, 33/1.06, 30/1.07 |
| Brand | Fraunces 900 | 23px (20 at 390) | -0.015em |
| Body | Instrument Sans 400 | 16/1.58 hero sub, 15.5/1.6 section lead, 13.6/1.58 limits | mobile 15/1.55, 14.4, 13.2 |
| Data and labels | JetBrains Mono 400/700 | 12px everywhere, .12–.2em, uppercase | 12px is the floor; nothing on the page is smaller |
| Buttons | Instrument Sans 600 | 14.5px, sentence case | mono is the measuring voice, a button is speech; a price inside a button stays mono |

Numbers are always mono. Prose is never mono. Labels are always uppercase mono with letterspacing.

## Spacing

8px base: 8, 12, 16, 22, 26, 34, 44, 50, 56, 64, 72. Page margin 64 (24 at 390). Content width 1312 (342 at 390). Two-column gap 66. Rule-to-content gap 50–56. Every band is separated by a hairline, never by a box.

## Motion

- **Entrance.** One move repeated: 40px rise + fade, .8s, `cubic-bezier(.16,1,.3,1)`, no overshoot. Stagger .06–.08s down the block. Headline lines rise behind a mask.
- **The plate.** The page's only overshoot, spent here: `translateY(60px) scale(.75)` to `0/1`, 1.2s, `cubic-bezier(.34,1.36,.64,1)`, delay .12s.
- **Mechanical loop.** The strike, 9s cycle: sheet descends, impact ring, stack squashes 1.8%, character bobs. The dial rosette turns in .525s steps, `ease: none`, linear and mechanical.
- **Scroll scrub.** Slow and shallow. Hairline work reads twice as fast, so scrub distances are halved.
- Transform and opacity only. No canvas, no filters, no blur, no parallax on text.
- `prefers-reduced-motion` stops everything. `html.shot` is the screenshot kill-switch: add `?shot` to the URL to capture the settled frame.

## Rules the file already obeys

Nav labels 13.5px (13 at 390), never below 12. Every text colour clears 4.5:1 on its actual ground. No card inside a card. Nothing important below the fold. Nav carries only real destinations: "The print" (`#ladder`) and "Print record" (`/app/proof`). No browser-extension button.

## Assets: what produces what

| Piece | Produced by |
|---|---|
| PLATE I, the machine (hero, right) | inline SVG, drawn: clock, falling sheet, platen hatch, four struck rungs, base print, character, press bed, legend |
| PLATE II, the print close-up (ladder section) | the same drawing at 1.2x, cropped, plus the receipt |
| PLATE II at 390, the receipt close-up | the same SVG at 342x420: the stub with its figures, a torn bottom edge, one rung edge passing behind it, the bed |
| The character | inline SVG, hatched, same line weight as the rungs, feet behind the bed face |
| PLATE III, the settled print | inline SVG: the struck sheet, its register, the tear, the one red VOID stamp |
| The live ticket card | HTML, stamped `QUOTED 19:31 UTC` |
| The mark | inline SVG, 24px: a plate holding one struck rung over two hairlines; also the favicon data URI |
| Type | Fraunces, Instrument Sans, JetBrains Mono, inlined |

Nothing on this page is photographed or generated imagery. Every illustration is a vector we drew.

## The page, in order

1. Fold: nav, headline at 46px, one subline, one button, Plate I at 760x554 with the live card breaking the frame on two sides by 40px right and 24px bottom.
2. Plate II, the ladder: the print close-up at 1.2x plus the limits copy (fee inside the price, thin pools, devnet). At 390 this plate is the receipt close-up instead, with no series head.
3. Plate III, the settled print: the struck sheet with its register, the two rungs that did not clear marked with the single red VOID, the demo ladder's explorer link, the run's numbers, and the footnote that proves the zero.
4. Footer: the mark and wordmark, the full disclosure line, the font licences.

## Figures

**Invariant, print freely:** $4.00 ticket with the $0.08 fee inside it; on-chain cap $4.05; strikes 61.97, 63.77, 65.58, 67.38; base $60.1639 fixed at the ladder open; settlement Friday 11 December, 20:00 UTC, on the Pyth print; each YES pays $1.00 if its strike clears; a rung pays whether or not the others do.

**Live, must be fetched and stamped:** YES per ticket, per-rung payout, the all-four total, spot. The prototype shows a 19:31 UTC read ($1.06 / $1.10 / $1.10 / $1.10, all four $4.36) and the card is stamped with that time. The build must replace both the numbers and the stamp with the real fetch time on every render.

**Retired, must not appear:** $1.26, $1.43, $5.55.

## Inner pages

The identity holds on `/app` and `/app/proof` through the same three moves: warm paper ground, one blue ink on every line and label, and a plate where another product would put a diagram. Numbers there are set in mono and stamped with the time they were read; anything not yet read is not printed.
