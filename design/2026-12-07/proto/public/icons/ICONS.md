# Icon inventory — Jumpback (devnet prototype)

Every icon and image on the site must be deliberate and on-brand. This file is
the complete inventory for the prototype's icon set. Production path:
`~/workspace/jumpback/frontend/public/icons/` (same filenames; copy, do not
re-create — the frontend is under the design gate and takes this set as-is
once signed off).

## The set

| File | What | Source | Size | Used where |
|---|---|---|---|---|
| `sol.svg` | Solana logomark (three parallelograms, black) | Official artwork, unaltered. Solana Foundation file from solana.com/branding, mirrored on Wikimedia Commons as `File:Solana-sol-logo-horizontal-2025.svg` (CC0, author: The Solana Foundation, source stated as https://solana.com/branding). Mark group extracted verbatim from that file; wordmark omitted. Direct download from solana.com was blocked for non-browser clients by a Vercel security checkpoint (HTTP 429) at fetch time — see CHART.md §4. | 2,093 B · viewBox 0 0 109 96 | `CoinIcons.tsx` `SolIcon`, `CoinChip coin="sol"`; chart demo coin set; ticket rows (via `CoinChip`) |
| `usdc.svg` | Circle USDC Token mark (#0B53BF disc, white $ + side arcs) | Official Circle brand kit, verbatim: `usdc.zip` from Circle's own host `6778953.fs1.hubspotusercontent-na1.net/hubfs/6778953/Pressroom/brandkit/logo-downloads/usdc.zip`, file `Token Logo/USDC Token.svg` (1,309 B, 2025-03-20). Confirmed as Circle's official brand-kit source via react-web3-icons' source note for the same file. | 1,309 B · 96×96 | `CoinIcons.tsx` `UsdcIcon`, `CoinChip coin="usdc"`; chart demo coin set; mUSDC amounts |
| `yes.svg` | YES token — original | Original Jumpback drawing (hairline style, 1 px strokes at 16 px viewBox). Rung line in ink; print line crossing up through the rung in amber `#c2410c` (money moves); amber dot at the crossing end. Reads at 16 px and 24 px. | 630 B · viewBox 0 0 16 16 | `CoinIcons.tsx` `YesTokenIcon`; payout table rung rows; `CoinChip coin="yes"` |
| `no.svg` | NO token — original | Original Jumpback drawing (hairline style, 1 px strokes at 16 px viewBox). Rung line in ink; print line holding flat below the rung in ink; ink dot. No amber — no money moves. Reads at 16 px and 24 px. | 585 B · viewBox 0 0 16 16 | `CoinIcons.tsx` `NoTokenIcon`; payout table "No jump" row; `CoinChip coin="no"` |

## Rules the set follows

- Self-hosted under `public/icons/` in the prototype (`frontend/public/icons/` in
  production). Never hotlinked, never emoji, never a mismatched pack.
- One stroke language: the original YES/NO glyphs use the identity's hairline
  style (1 px strokes, round caps, ink `#0e1219`, amber `#c2410c` only where
  money moves) — the same language as `tokens.css` `.jb-fig` and the ladder
  figures in `LadderSvg.tsx`.
- Official marks are used unaltered (no recolor, no stretch, no added effects),
  per the Solana brand page ("Keep the official artwork unaltered") and Circle's
  pressroom rules ("use approved logos as provided. Do not alter, stretch, or
  modify the assets").
- No other images ship in this set. The prototype's only other image is
  `public/favicon.svg` (pre-existing, not part of this delivery).

## Verification (2026-12-07 ~05:11 UTC)

- `sol.svg`: path extracted from the official horizontal file; XML parses;
  mark geometry is the three-parallelogram logomark (x 0–109, y 0–96), black
  fill exactly as in the source file (the source file's current version is the
  black variant, per its file history: "Color=black").
- `usdc.svg`: byte-identical copy of the brand-kit's `Token Logo/USDC Token.svg`;
  XML parses; 96×96 disc `#0B53BF` with white `$` and side arcs — the correct
  official token mark.
- `yes.svg` / `no.svg`: hand-written, XML parses; viewed as text and checked
  against the rung-glyph spec (rung line + print line + end dot, correct
  geometry at 16×16). Visual render check at 16/24 px is pending a browser
  pass (no live-browser tool in this agent; see CHART.md §6).
