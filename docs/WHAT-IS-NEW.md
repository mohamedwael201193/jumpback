# What is new here, and what is open source

Dated 2026-12-08. The main track scores what a team built during the hackathon window and asks entrants to make the split clear, so this page draws the line file by file. Nothing below is a fork of another entry, and no third-party code has been copied in and relabelled.

The hackathon deadline was Tue 8 Dec 2026 21:00 UTC. This public repo was assembled from the working tree on 2026-12-07 18:25 UTC, so a file's first commit here is the date it was copied in, not the date it was written; the program was built and upgraded on devnet during the window (upgrade txs are in `docs/TICKET-EVIDENCE.md` and re-checked by the verifier). `git log --diff-filter=A --name-only` lists the first commit of every file.

## Written for this entry

One line of lineage, because the split here is per function and not per file: the resolver core in `program/src/lib.rs` (`create_ladder`, `create_round`, `record_print`, `resolve`) was written for our earlier Payday line, before this entry's window. What was written inside the window is what the pm-AMM path needs: the round's `auth` PDA and the `resolve_market` CPI it signs, the `create_ticket` receipt with its cost and tokens-there guards, `sweep_creator_fee`, and the app, verifier and docs listed below. The program was upgraded in place four times on devnet inside the window; the latest, 2026-12-08 15:07 UTC at slot 530,862,078 (sha256 `9077f825…`, 113,168 B), is the build running now. It gives `create_round` an optional opening price for the rung, in basis points, so a ladder's four rungs open at four different prices instead of all at parity; absent, the field means 5000 and an older client keeps working. The build before it added the resolve gate: `resolve` refuses with `TooEarly` (21) until the print window has closed. All four upgrades are recorded in `docs/TICKET-EVIDENCE.md`.

- **`program/src/lib.rs`** the resolver program, Rust, SBPF v3. `create_ladder`, `create_round`, `record_print`, `resolve`, `create_ticket` (Ticket PDA with the `max_cost` guard and the tokens-must-be-there check), `sweep_creator_fee`. Its only dependencies are `solana-program` and `borsh`. Each round gets an `auth` PDA (seeds `["auth", round_id]` under this program) that `create_round` hands to the pm-AMM as the market's authority, and that PDA signs the `resolve_market` CPI, so settlement needs no key.
- **`web/`** the app and the landing page: the pm-AMM quote math in the browser, the swap and ticket instruction builders, the live RPC reads that price the ladder, the wallet path, the guard that keeps the buy control disabled when the quote and the app's cap disagree, the landing page's live writer, and the build-time checker that fails the build if a live value appears outside a hook.
- **`api/`** the Express service: receipts index, ladder state, `/verify` data, the account decoders, and `scripts/verify-chain.mjs`, the keyless verifier described in the README.
- **`keeper/`** the settlement keeper: a specification and runbook, not an implementation.
- **`docs/`** the specs, the evidence tables and the audit. `web/src/chain/friday.test.ts` builds the same swap instruction through the SDK and asserts our hand-port matches it byte for byte and account for account.

## Used as it shipped, not ours and not modified

- **The official pm-AMM program on devnet** (`GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y`). Every market, quote, swap and payout in this product is that program's, called as it is. We deploy no fork of it and hold no authority over it.
- **`@pm-amm/sdk` 0.2.0** as the reference for the swap instruction's layout. The browser bundle has no SDK dependency: the instruction is a hand-port whose data and account metas the test above compares against the SDK's own builder.
- **Pyth**: the push-oracle receiver program and the SOL/USD `PriceUpdateV2` feed (`7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE`). We read the feed; we do not run it, and we do not write to it.
- **Solana libraries and runtime**: `@solana/web3.js`, `@solana/spl-token`, `@solana/wallet-adapter-react`, `@solana/wallet-adapter-wallets` (the umbrella package, which brings a connector package for every wallet it supports; the app registers the Phantom adapter and no other), `solana-program` 2.3, `borsh` 1, the Agave 4.3.2 CLI and `cargo-build-sbf` 4.4.0 toolchain.
- **App stack**: React 18, Vite, react-router, lightweight-charts, framer-motion, gsap, lenis, Tailwind and PostCSS, and the Inter, JetBrains Mono, Fraunces and Instrument Sans typefaces.
- **Service stack**: Express, `pg`, `zod`.
- **Hosting**: Vercel serves the app and the landing page; Render runs the API. Both are infrastructure, not product code.

## Adapted, with the source named

- **The quote math.** The browser prices a rung with a float64 mirror of the pm-AMM's own output formula, ported from the API's `estimateYesOutput` / `priceFromReserves` and validated against a real devnet buy. The port is in `web/src/chain/live.ts`; the validation is in `docs/TICKET-EVIDENCE.md`.
- **The swap instruction.** A hand-port of the pm-AMM swap instruction (discriminator, argument order, twelve accounts), so the browser needs no Anchor and no SDK. Proven by the test named above, not by inspection.

## Third-party interfaces, not code we ship

- **Phantom**, the browser extension. The app talks to it through the wallet adapter and ships no part of it. No other connector is registered: a connector that mounts its own UI on page load can cover the app, and one built for mainnet has no business on a devnet page. The umbrella `@solana/wallet-adapter-wallets` package is a dependency and brings its connector packages with it; that is what is installed, not what is supported.

## What is not here

No mainnet transaction, ever, from this repo. No mock data and no invented numbers: every figure the app shows is read live from devnet RPC and stamped with the time it was read, or is a dated record of a real devnet run marked as a record. No custody: the program never holds user funds, and the ticket is a receipt, not an escrow.

## How to check the split yourself

```bash
git log --diff-filter=A --format='%ad %h %s' --date=iso --name-only   # first commit of every file
node api/scripts/verify-chain.mjs                                     # the claims, from the chain, with no wallet
jq -r '.dependencies|keys[]' web/package.json api/package.json         # what is a dependency
sed -n '/\[dependencies\]/,/^\[/p' program/Cargo.toml                  # and what the program depends on
```
