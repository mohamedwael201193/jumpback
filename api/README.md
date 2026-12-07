# Jumpback API

Devnet only. Receipts index, ladder state and `/verify` data for the Jumpback
(Solana Perps & Prediction Markets) ticket. No mainnet, no mock data: every
number comes from devnet RPC or the Postgres index, tagged with its source.

## Stack

Plain Node 20 + Express + `pg` + `zod` + `@solana/web3.js`. No TypeScript
build step on purpose: `npm install` + `npm start` must just work on Render
with zero build risk before the deadline.

## Run

```sh
npm install
DATABASE_URL=... SOLANA_RPC_URL=https://api.devnet.solana.com npm start  # :3000
```

Migrations + seed (seed re-verifies every evidence value live against devnet
RPC before writing anything — program hash, Round/Ladder PDA decodes, and
derives the team-wallet list from the evidence transactions' signers):

```sh
npm run migrate   # api/migrations/*.sql
npm run seed      # ladders/rounds/receipts/team_wallets from TICKET-EVIDENCE
npm run snapshot  # writes snapshot.json from a running server (needs DATABASE_URL)
```

## Endpoints (all carry `source` + timestamp)

| Endpoint | What it returns |
|---|---|
| `GET /health` | Program existence/executable/hash via RPC, Pyth feed decode, DB ping |
| `GET /stats` | Live counts from chain + DB, split by `wallet_class`; Traction block counts **independent-tester** activity only |
| `GET /receipts` | Newest first, Solscan devnet links; `?wallet_class=team\|independent-tester`, `?ladder_id=`, `?limit=` |
| `GET /ladders/:id` | Ladder + rounds + live PDA re-read + live Pyth price; quote honestly unavailable (pm-AMM quote decoding not implemented — no price invented) |
| `GET /verify-data/:roundId` | Program hash, PDAs, print-vs-strike recomputed from the on-chain stored print, claim amounts, settlement rule of the deployed program, strict-crossing status |
| `GET /snapshot` | Committed snapshot (frontend fallback when the API is cold) |

## Traction framing (user correction, 2026-12-07)

No entrant has mainnet users; everything is devnet. Traction = independent
people (strangers, own wallets, faucet-funded) using the devnet product.
`wallet_class` is `team` iff the pubkey is in `team_wallets` (disclosed team
test wallets, see `src/team-wallets.json`); anything else is
`independent-tester`. Team activity is reported separately and never mixed
into Traction. If only team wallets have used it, `/stats` says so plainly.

## Keeper seam

See `keeper/README.md`. The archiver fills
`receipts.print_prev_publish_time` and sets `rule_used='strict-unique-print'`
for post-fix receipts. Until then, `/verify-data` reports the strict crossing
check as not verifiable from chain — honestly, not faked.

## Env vars (Render `jumpback-api`)

`DATABASE_URL` (from the Render dashboard, never committed),
`SOLANA_RPC_URL`, `SOLANA_WS_URL`, `SOLANA_NETWORK=devnet`,
`PROGRAM_ID=9Gcq1FxxE4sPwL3E4cZJtw5Djq28t9wPuC5RitQYyYpa`.

## Fees, CU, and live quotes (2026-12-07)

- **Fees (`GET /stats` → `fees` + `traction.fees`)**: computed from recorded
  buy volume at the verified protocol rate — 2% on the USDC leg only
  (`SWAP_FEE_BPS=200`, Guide §4 / FACTS §4 / `@pm-amm/sdk`), split 50%
  creator / 50% DAO (1% each). Labelled `computed`, method stated in the
  response. NOT measured per trade on-chain. Demo totals: 4,000,000 mUSDC
  raw buy volume → 80,000 total fees (40,000 creator / 40,000 DAO).
- **Compute units (`002_cu.sql`)**: measured on-chain CU per tx
  (TICKET-EVIDENCE §5), exposed in `/receipts`, `/ladders/:id` rounds and
  `/verify-data/:roundId`. Buy txs covered two rungs each (911693 /
  912644 CU); the same `buy_cu` is stored on both rungs of the tx.
  Record-print (29658 CU) is one tx for all four rounds.
- **Live quote (`GET /ladders/:id` → per-round `quote`)**: real
  `@pm-amm/sdk@0.2.0` `fetchMarket` + `math.estimateSwapOutput`, reserves
  rescaled from `lastAccrualTs` to now via `L_eff(now)/L_eff(lastAccrual)`
  (`L_eff = L0·sqrt(endTs−t)`, `L0 = i80f48(lZero)`), 2% USDC-leg fee
  applied. Validated against the real rung-1 buy: replays 1,673,695 YES
  within +0.26% at the most likely buy time (remaining ~250s), ±3% across
  the whole plausible window. The demo ladder's markets are RESOLVED, so
  their quotes return `available:false` with the reason — the unresolved-
  market quote path is implemented and offline-validated but has never run
  against a live unresolved market (none exists on devnet for Jumpback).
