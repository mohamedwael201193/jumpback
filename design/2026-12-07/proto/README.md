# Jumpback — design prototype (2026-12-07)

Standalone Vite + React + TypeScript prototype of the Jumpback landing. This is the
DESIGN GATE input: the user judges the running prototype, never a generated picture.
It is not the production frontend.

## Run

```sh
npm install
npm run dev      # http://localhost:5199
npm run build    # tsc --noEmit && vite build
npm run preview
```

`?nolenis` disables Lenis smooth scroll (QA). Reduced motion is respected everywhere:
no Lenis, no split-text rise, no magnet/cursor ring, reveals show final states at once.

## What it is

Seven sections, in order (IDENTITY_BRIEF §9): (1) Hero — giant condensed "Jumpback"
wordmark + lead line + CTAs, with the two mascots (the running ticket and the SOL
coin character) jumping over the big purple ticket on a blue blob field, plus the
proof row (4 proof cards + live SOL card) and the timing strip. Layout B (left
headline, mascots right) is the default; layout A (centred giant wordmark) is the
alternate to test — open with `?hero=a`. (2) Live Big-Number Strip — traction from
real on-chain pm-AMM data + the Jump Arc, (3) Pinned Scroll Story — scroll scrubs
the print across the ladder, (4) Threat Shatter — the one dark band, (5) Proof Wall —
dual marquee + full table of real transactions, (6) Checklist & Receipt — honest
statuses + thermal printer, (7) Expanding Inset CTA with a phone showing the REAL
app (live Pyth price + sparkline from fetched prices + rungs) + minimal footer.
Plus the Why-the-pm-AMM block inside the /how section (Spark bounty criterion 2).

## Data — zero mock

- `public/snapshot.json` — live devnet RPC read, captured 2026-12-07T05:06:44Z, slot
  530351955. Pyth SOL/USD push account, ladder PDA, settling print, 4 demo rungs,
  39 transactions. Rendered immediately tagged RECORDED, upgraded in place to LIVE
  when the fetch succeeds.
- `public/pmamm-traction.json` — real on-chain pm-AMM traction, fetched by
  `scripts/fetch-pmamm-traction.mjs`: the 4 rung markets parsed from the create_round
  txs (TICKET-EVIDENCE.md §5), volume = vault deltas on swap txs only (Anchor
  discriminator `f8c69e91e17587c8`), fees computed at the official 2% USDC-leg rate.
  Honest split: 4 team wallets, **0 independent testers**.
- `src/components/LiveChart.tsx` — the chart agent's live chart: real Pyth prints
  (no backfill, gaps shown as gaps), real-spec rungs S0×1.03/1.06/1.09/1.12
  (BUILD-PLAN §7), settlement print, linked payout table. Model probabilities are
  labelled MODEL. Its standalone demo page is preserved at `src/ChartDemo.tsx`.
- `src/components/CoinIcons.tsx` + `public/icons/` — the icon set (official SOL/USDC
  marks; original YES/NO rung glyphs). Full fetch logs: `~/workspace/jumpback-build/CHART.md`,
  `~/workspace/jumpback-build/ICONS.md`.
- `src/components/characters.tsx` — the mascots + hero figures (inline SVG, twin-path
  sticker technique): running ticket, SOL coin character, big purple ticket, blue blob
  field, green jump arrow, proof-card icons, and the phone with the real app.
  `src/components/figures.tsx` — Jump Arc, Pyth Print, logo, coin stickers.
- `src/components/steal.tsx` — the 15 site components from the research steal list
  (P0-1 traction strip under the hero; P0-13 "This week" strip with live countdown;
  P0-5 ticket status timeline; P0-2 pre-sign transparency panel; P0-3 per-rung proof
  verdicts with P0-12 implied chances; P0-4 rules-locked recompute; P0-6 trust story;
  P0-7 failure-modes table; P0-9 perp comparison with live liquidation prices;
  P0-11 fee disclosure; P0-14 faucet links; P0-15 honest-answers FAQ; P0-8 sources
  strip; P0-10 "Not a coin flip" line). P0-16 is submission text only and is NOT
  on the site. No source name from the research file appears anywhere here.
- `src/components/Receipt.tsx` — thermal printer receipt for the recorded demo run.

Labels used on screen: LIVE / RECORDED (+ time) / DEMO / EXAMPLE / MODEL / COMPUTED.
Nothing is invented: no live odds, no projected traction, no mainnet users.

## What it proves / does not prove

Proves: the design language on real data; the scroll-scrub signature interaction; the
Why-pm-AMM story; the honest traction picture (including the 0); the proof wall.
Does NOT prove: the unique-print fix (specified, not live — no tx proves it); the
independent-tester loop (0); max_cost revert / creator-fee sweep (not tested);
a real-strike Friday ladder (demo offsets only); the 390px mobile pass is by capture,
not by a device in hand.

## Capture (QA)

Scripts in `scripts/` (adapted from the design skill checklists §4; workspace paths only):

```sh
node scripts/capture.mjs         # desktop 1440x900 + mobile 390x844 scroll videos + stills (+ ?hero=a stills)
node scripts/figures-review.mjs  # every figure rendered at its display size, desktop + mobile
node scripts/qa.mjs              # reduced-motion check + 4x CPU-throttled mobile scroll FPS
```

Videos + stills go to `~/workspace/jumpback-build/design-captures/` (NOT in the repo).

## Commit rule (user hard rule, 2026-12-07)

Never name a rival project, team, or person in any commit message, code comment,
README, UI copy, or submission text — in the public repo or the handoff repo, every
branch, PR title, and release note. Reference a benchmark only as "benchmark" or
"rival benchmark". A commit that names a rival must be rewritten (amend/rebase)
before push — never pushed as-is. Pre-push checklist: read your messages + diff
before every push. Work logs that name rivals live in the private build dir
(`~/workspace/jumpback-build/`), never in this repo.

## Sources studied (exact)

- `~/workspace/jumpback-build/design/IDENTITY_BRIEF.md`, `tokens.css`
- `~/workspace/jumpback-build/research/design-research.md`, `design-sources-2.md`
- `~/workspace/jumpback-design-skill/identity-design/` — SKILL.md, rules.md, patterns.md,
  motion.md, dashboard.md, checklists.md, references.md (body.md duplicates SKILL.md)
- `~/workspace/jumpback-handoff/HANDOFF.md`, `fresh-round/r6/BUILD-PLAN-PAYDAY-TICKET.md`,
  `TICKET-EVIDENCE.md`, `AUDIT-WEEKBACK-PAYDAY.md`, `FACTS.md`
- `~/workspace/your_files/payday-ticket-unique-print-fix.md`,
  `solana-perps-hackathon-guide.md` (3,364 lines),
  `solana-perps-round11-unbounded.md`, `solana-perps-round12-synthesis.md`,
  `solana-perps-feasibility-unblocked.md`
- `~/workspace/jumpback-build/SPARK-BOUNTY-BRIEF.md` (official Spark wording)
- Reference images: `~/workspace/user/media_library/image/` — Fluxyn (HXuJg95bUAAYJas),
  Lonser (HYM4cCdXQAA4Q4V), Qredible (HYM4cwiWAAA2TkH), ASCII mountain (HX6q74XboAATjzL),
  Iris (HXrOu3ybkAAzo9g), purple DNA firmware (HXrOu7HbYAAKzPG) — viewed directly
- Rival-benchmark backfill: guide §"Competitor algorithms" (full read of the #2 entry),
  field sweep round 2, three-judge maps; research pack `~/workspace/jumpback-handoff/research/research-pack/`
- Reference design study applied — pill-button system, centred giant
  headline, weekly ticker, sticker treatment, solid-colour receipt cards. Borrowed vs
  Jumpback-original is listed in the local reference-study notes
  (private build dir) and `~/workspace/jumpback-build/WORKLOG-design-proto-2026-12-07.md`.
- User hero sketches (idea reference only — mock data inside, never shipped):
  `~/workspace/jumpback-build/design/references/user-sketch-ideas-brief.md`,
  `user-sketch-hero-a-centered.png`, `user-sketch-hero-b-left.png` — the mascots,
  the look, layout B as the stronger structure, layout A as the alternate to test.
- SVG skills applied to the figures: `~/workspace/custom-skills/svg-foundry-skill/`,
  `draw-better-svg/`, `anatomy/`, `iso-figure/`, `svg-character-animator/` — see the
  work log for which rule drove each figure.

## Tensions flagged (not silently resolved)

- Skill rule 10 (public surfaces state only what is proven) vs IDENTITY_BRIEF §8.4 +
  parent task (Threat Shatter states the cranker hole plainly). The brief + task govern
  this prototype; the shatter section states the hole AND marks the fix "specified, not live".
- Fix spec assigns `PrintNotCrossing` error 25 (HANDOFF §3); the resolver source lists
  25 as LadderMismatch. The prototype follows the fix spec; the numbering tension is
  recorded in WORKLOG.md.
