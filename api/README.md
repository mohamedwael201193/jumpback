# Jumpback API

Devnet only. Ladder state, tickets and `/verify` data for the Jumpback (Solana
Perps & Prediction Markets) ticket. No mainnet, no mock data, no hand-typed
numbers: every count and every amount is decoded from the resolver program's own
accounts on devnet at request time, and every response says when it read.

## Stack

Plain Node 20 + Express + `pg` + `zod` + `@solana/web3.js`. No TypeScript build
step on purpose: `npm install` + `npm start` must just work on Render with zero
build risk before the deadline.

## Run

```sh
npm install
npm start                      # :3000 — the chain-backed endpoints need no database
DATABASE_URL=... npm start     # optional: adds the recorded-run overlay to /verify-data
```

The Postgres index is optional. `/health`, `/stats`, `/receipts`, `/ladders` and
`/verify-data` all answer without it, because they read the chain.

```sh
npm run chain:build   # writes src/program-build.json from the ProgramData account
npm run chain:index   # prints the chain index: ladders, rounds, tickets, buyer wallets
npm run verify:chain  # PASS/FAIL on the deployed build, every settled round, and the cited ladder's lifecycle
npm run snapshot      # rewrites snapshot.json from the endpoints above (no DB needed)
```

Migrations + seed still exist for the recorded-run overlay and are not on the
read path:

```sh
npm run migrate   # api/migrations/*.sql
npm run seed      # ladders/rounds/receipts from TICKET-EVIDENCE (recorded overlay only)
```

## One source of truth for the build

`src/program-build.json` is written by `npm run chain:build` from a live read of
the ProgramData account: the ELF size, its sha256, the loader's last-deploy slot,
the upgrade authority, and the upgrade transaction found in that slot. `/health`
compares the live hash against it and answers one question with one field,
`programHashMatchesPublishedBuild`. `npm run verify:chain` prints the hash and
slot it read and fails when either differs. Nothing else in the repo holds a
build hash that can go stale.

## Endpoints (all carry `source` + timestamp)

| Endpoint | What it returns |
|---|---|
| `GET /health` | Program existence, executable, live hash vs the published build, ProgramData, upgrade authority, Pyth feed decode, DB state |
| `GET /stats` | Counts decoded from the program's accounts, buyer wallets classified by proof, Traction block counting **funded by us, not operated by us** activity only. On the deployed service this route answers from a frozen recorded snapshot of one ladder, not a live read |
| `GET /receipts` | One row per rung of every Ticket on chain, newest first; `?wallet_class=team\|funded by us, not operated by us\|unknown`, `?ladder_id=`, `?limit=` |
| `GET /ladders` | Every Ladder PDA on the program, with its round and ticket counts |
| `GET /ladders/:id` | Ladder + rounds + live PDA re-read + live Pyth price + pm-AMM quotes |
| `GET /verify-data/:roundId` | Round found on chain, print vs strike recomputed, holders and what each rung is worth, settlement rule of the deployed program, and a `lifecycle` block read from transactions: the print, the resolve, the claim that paid this round with its mUSDC delta, and every refusal that touched the round with its Custom code (cached five minutes, with `ageMs`) |
| `GET /snapshot` | Committed snapshot of the endpoints above (frontend fallback when the API is cold) |

`/receipts` states which fields it dropped and why: the Ticket PDA does not
store the buy signature, per-rung USDC, the claim signature or compute units, so
those are absent rather than estimated. `claimableMusdcRaw` is derived from the
resolved Round outcome and says so.

## Wallet classification: proof, not default

`src/team-wallets.json` is the record. Every wallet on it names its class and the
evidence, and anything not on it is classified only by what the chain shows:

- `team` - a key we hold, or a wallet we demonstrably operate (it created our
  ladders or upgraded the program).
- `team-not-held` - a wallet we used but whose key we do not hold.
- `team-funded` - funded from one of our wallets, with nothing else known. A
  weaker claim than team, and not traction either way.
- `funded by us, not operated by us` - not on the record, and funded by the demo drip at the
  drip amount, which is the shape of a wallet created in a visitor's browser.
- `unknown` - no evidence either way. This is the default for anything unproven.

The drip amount is part of that definition, and the classifier reads it from the
`drip` block in that file (`solLamports`, `usdcRaw`, plus the `solLamportsHistoric`
/ `usdcRawHistoric` lists), never from the endpoint. `web/api/drip.ts` is what a
visitor is actually paid, and the block has to match it: change `DRIP_SOL` or
`DRIP_USDC` in the drip function and move the old amount to the historic list and
the new one into the block, in the same commit, or every wallet funded at the old
amount is classified by a rule that no longer matches the drip.

Read at 2026-12-08T05:14Z: 19 tickets across 5 buyer wallets - 1 wallet on the
record as team (10 tickets), 1 as team-not-held (1 ticket), 3 as team-funded
(8 tickets), 0 independent, 0 unknown. The deployed service's `/stats` does not
serve that read: it answers from a frozen recorded snapshot of one ladder, and
its `funded by us, not operated by us` field comes back null rather than 0.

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
  (`SWAP_FEE_BPS=200` in `@pm-amm/sdk`), split 50%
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
