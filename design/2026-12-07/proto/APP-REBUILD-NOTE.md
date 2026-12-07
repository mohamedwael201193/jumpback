# /app rebuild — build note (2026-12-07)

Verdict #3 answer: /app is now a real app, not a black document. The live
trading chart is the hero; the journey is a stepper; the wallet is wired;
the Friday ladder can be quoted and bought for real.

## What changed

- **App shell** (`src/components/AppShell.tsx`, `src/app.css`): desktop
  232px sidebar (Brand → Overview / Your journey / Buy a ticket / Activity /
  Receipts / Proof → /verify / system status / Back to site); mobile slim
  top bar + drawer + 5-slot bottom nav. The landing nav never appears on
  /app. Warm paper ground replaces the black document read.
- **Chart hero** (`src/pages.tsx`): the existing `LiveChart` (real Pyth
  prints, demo strikes, settlement print) is now the full-width hero,
  directly under the journey card.
- **Journey stepper** (`src/components/JourneyStepper.tsx`): Connect wallet
  → Buy the ticket → Settle → Collect → Receipt, done/now derived from
  live state (wallet connected, Friday YES held, ticket PDA on chain).
  One primary action per step; the detail panel opens in the same view.
  Settle/Collect sit in place DISABLED with the true reason (the Friday
  ladder ends Fri 11 Dec 20:00 UTC — nothing to settle or collect yet).
- **KPI cards**: tabular numerals, no mid-word label wraps, the date
  "Mon 14 Dec 2026" stays whole on one line.
- **Wallet** (`src/main.tsx`, `src/components/ConnectWalletButton.tsx`):
  official Solana wallet adapter v1 (see `WALLET-DECISION.md`), Phantom
  first / Solflare second, autoConnect, devnet only. No-wallet panel with
  install links; rejection is one plain sentence; connected state shows
  short address + copy/disconnect.
- **Live quoter + real buy** (`src/friday.ts`, `src/components/FridayBuy.tsx`):
  the Friday ladder (1797019200) is quoted live from the pm-AMM pools —
  per-rung cost, 2% fee line, max pay $4.05, worst case $4.00, quote
  freshness, 30 s poll. Review screen, then four wallet approvals, one
  tx at a time (prepare accounts, buy rungs 1+2, buy rungs 3+4, create
  ticket). The swap ix is hand-ported from the SDK IDL and proven
  byte-identical by `src/friday.test.ts` (SDK oracle, devDependency only).
  Rejection: "nothing was bought, nothing was charged". Timeout: the
  signature is shown with "check the explorer".
- **Activity** (newest first, every row a real devnet tx) and the recorded
  receipt stay, with program + live-hash footer.
- **/verify untouched** — its partial-limitation wording is preserved.

## Skill sections applied

- `dashboard.md` §2 sidebar IA (shell structure, mobile drawer/bottom nav)
- `dashboard.md` §3 Overview (journey card first, then KPIs/activity/receipt)
- `dashboard.md` §1 + §4 journey-step anatomy (verbs, done/now/remaining,
  one primary action per step, result in the same view)
- `dashboard.md` §5 wallet states (not installed / rejected / pending /
  connected across reloads, one plain sentence + one action each)
- `dashboard.md` §6 preview/act/receipt (review-before-act panel, Escape
  closes, receipt on chain)
- `SKILL.md` §7 app shell (paper ground, tokens, no landing chrome on /app)
- `rules.md` hard rules (no mock data, every number live or labelled
  recorded, disabled money buttons carry one plain sentence)
- `motion.md` (step-dot pop only, everything reduced-motion-safe)

## Out of scope, stated plainly

- Settle/Collect senders are NOT built: the Friday ladder ends after the
  submission deadline, so no settled ladder exists to test them against.
  Their steps show the honest disabled reason instead of a fake action.
- The buy only buys a FIRST ticket: if the wallet already holds Friday
  YES, buy disables honestly (resume accounting for preUsdc is unknowable;
  a second ticket would misstate quotePaid).
