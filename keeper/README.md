# keeper/ — seam for the later keeper agent (archiver + ladder operator + sweep)

**This directory is a seam, not an implementation.** The keeper is a separate
job (Render background worker `jumpback-keeper`, `srv-dcb3pvdg1s2s73aikqu0`).
Do not build it here.

## What the keeper must do

1. **Archiver (unique-print fix, Option A).** Poll
   `getAccountInfo(7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE)` every 1–2 s
   from `end - 60 s` to `end + 600 s` per ladder (the program's `MAX_SETTLE_LAG`).
   For each distinct `publish_time`, save the FULL raw PriceUpdateV2 account
   bytes (base64) as evidence. Recording is live-only: the Pyth receiver
   accepts guardian-signed Wormhole updates, not raw account bytes, so the
   keeper must call `record_print` against the sponsored push account while it
   still holds an in-window print, i.e. within `end + 600`. Past that bound the
   program refuses the print (`PrintTooLate`, Custom 31). Saved bytes prove what
   the feed said inside the window; they cannot settle a ladder.
2. **Ladder operator.** Weekly: `create_ladder` + 4 × `create_round`
   (real offsets +3/+6/+9/+12%), seed liquidity from the disclosed treasury
   wallet.
3. **Sweep.** `sweep_creator_fee` (PDA-signed) to the disclosed treasury.

## Interface with this API (the seam)

- **Reads:** `GET /ladders/:id` and `GET /verify-data/:roundId` (live PDAs),
  `GET /health` (program hash — the keeper must check the deployed program
  actually enforces the strict rule before relying on it).
- **Writes (DB, same Postgres `jumpback-db`):**
  - `receipts.print_prev_publish_time` — fill from the archived crossing
    update once known. Until then it stays NULL and `/verify-data` honestly
    reports the strict crossing check as not verifiable from chain.
  - `receipts.rule_used` — set to `'strict-unique-print'` for receipts
    settled under the fixed program; the pre-fix demo receipts stay
    `'legacy-write-once-earliest'`. Never rewrite history.
  - `ladders` / `rounds` — insert new ladders/rounds the operator creates,
    with `wallet_class` from `team_wallets` (operator wallet is team).
  - `team_wallets` — add the operator/treasury pubkeys (role + source tx).
- **Env (Render, keeper service):** `DATABASE_URL`, `SOLANA_RPC_URL`,
  `SOLANA_WS_URL`, `SOLANA_NETWORK=devnet`,
  `PROGRAM_ID=9Gcq1FxxE4sPwL3E4cZJtw5Djq28t9wPuC5RitQYyYpa`,
  `KEEPER_KEYPAIR_JSON` (devnet burner only — never commit), `TREASURY_WALLET`.
- **Build/start (placeholders until the keeper agent sets them):**
  `npm install --prefix keeper` / `npm start --prefix keeper` — or set the
  Render Root Directory to `keeper/` and use plain `npm install` / `npm start`.

## Honesty rules (same as the API)

Devnet only. Never present team-wallet activity as independent traction.
If the keeper misses the recording window, the ladder never settles (NoPrint
23) — it is NEVER settled on a wrong or out-of-window print.
