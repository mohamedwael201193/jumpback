# Jumpback

[![program-build](https://github.com/mohamedwael201193/jumpback/actions/workflows/program-build.yml/badge.svg)](https://github.com/mohamedwael201193/jumpback/actions/workflows/program-build.yml)
[![program tests](https://img.shields.io/github/actions/workflow/status/mohamedwael201193/jumpback/program-build.yml?label=program%20tests)](https://github.com/mohamedwael201193/jumpback/actions/workflows/program-build.yml)

**A weekly SOL ticket on Solana: four strikes, one $4.00 ticket, settled by a Pyth print and a keyless on-chain resolver.**

Live on devnet: **[jumpback-rho.vercel.app](https://jumpback-rho.vercel.app)** · Devnet only. No mainnet transaction has ever been sent from this repo.

**Demo film:** [Jumpback, a weekly SOL ticket on Solana](https://www.youtube.com/watch?v=0w5yLN9CYOU), on devnet.

## Three things to try, in order

1. **Buy a ticket with no wallet and nothing installed.** Open [jumpback-rho.vercel.app](https://jumpback-rho.vercel.app) and press **Try a ticket, no wallet**. The page makes a burner key in the browser, the devnet drip funds it with 0.02 SOL and 8 mUSDC, which is two tickets, and the ticket is bought on the live Friday ladder for $4.00 of devnet mUSDC. No extension, no account, no API key. Run end to end on 2026-12-08 at 15:52 UTC: eight transactions, ticket `3NRHQs…QAHT` on ladder 1797019200, the last one [`5QiUv5n3o8…`](https://solscan.io/tx/5QiUv5n3o8gjZ8EYCzHUxjcaSzwRtzxWksN6pURk667jH5dySnHeiPpXhaDkGPRBgteWKdtB475NPvo2UgdaKK9A?cluster=devnet).
2. **Check a claim against the chain.** Open [the proof page](https://jumpback-rho.vercel.app/app/proof). It counts tickets, buying wallets, ladders, rungs, prints and settlements from the program's own accounts at page load, and every figure carries the slot it was read at. The program addresses open in the explorer.
3. **Run the tests against the binary devnet is running.** `cd program/tests && npm install && npm test` fetches the deployed resolver, checks it against the pinned sha256 `9077f825…` (113,168 bytes), and runs 20 tests. All 20 pass, in about two seconds.

## Contents

- [What it looks like](#what-it-looks-like)
- [How it works](#how-it-works)
- [Why the pm-AMM](#why-the-pm-amm)
- [How a ladder moves](#how-a-ladder-moves)
- [Where the money goes](#where-the-money-goes)
- [Who bought](#who-bought)
- [Live proof on devnet](#live-proof-on-devnet)
- [Test coverage](#test-coverage)
- [Run it yourself](#run-it-yourself)
- [Integrations and addresses](#integrations-and-addresses)
- [Repo map](#repo-map)
- [Docs](#docs)

## What it looks like

Five screens of the running app, captured on 8 December 2026.

![The landing page](docs/images/landing.jpg)

*The landing page. The headline states the offer, the ticket card on the right is a live quote read from the four pm-AMM markets (quoted 15:48 UTC in this capture), and the footer strip carries the figures that card is built from: the base print `$60.1639` that set the four strikes, the strikes themselves (`61.9688`, `63.7737`, `65.5786`, `67.3835`), and the settlement time, Friday 11 December 20:00 UTC.*

![The overview](docs/images/overview.jpg)

*The app's overview, with the ladder drawn live. The number in red, `$58.9902`, is the SOL/USD price read from the Pyth feed at that moment; the dashed lines across the chart are the four strikes. The right-hand card is the ticket priced from the four pm-AMM pools: `$4.00` for the ticket, `$0.08` of pm-AMM fee inside it, `$12.41` the most the four legs can pay at those quotes, and `$4.05` the cap the app will not sign past. The strip across the top is the five steps of a purchase, with this browser's ticket already written on chain.*

![The ticket page mid-purchase](docs/images/ticket.png)

*The ticket page at the review step, before anything is signed. Every figure is a live read stamped `Quoted at 16:03 UTC`: ladder `1797019200` settling Friday 11 December 20:00 UTC, four rungs at +3 / +6 / +9 / +12 percent, `$4.00` for the ticket, `$0.08` pm-AMM fee inside it, `$11.76` the most the four legs can pay at those quotes, `$4.05` the cap. The wallet line is the burner the page just made for this purchase. Pressing **Sign the purchase** sends the eight transactions the note below it describes.*

![The proof page](docs/images/proof.jpg)

*The proof page, read from the program's own accounts at page load: `28` tickets bought, `12` buying wallets, `20` ladders created, `50` rungs, `46` prints recorded, `46` settled, and `0` under the label this capture carries, "Past end, still open" (the page now labels that figure "Past the resolve grace, still open", and the wording under it no longer calls an open rung a defect). The line under the counters is the same read at finalized slot `530873133`, 2026-12-08 15:50:34 UTC, with the buying wallets split by what the repo can prove about each one.*

![The settle page](docs/images/settle.jpg)

*The settle page. Each card is one rung of the live ladder: its strike (`$61.96877818` on the +3 percent rung), the ten-minute window that opens at the end, the print stored so far, the outcome, and the wallet's own holding on that market (`2.185584 YES · 0.000000 NO`). Under each card are the three presses: record the print, resolve, collect. The capture was taken against the read at slot `530874005`, 2026-12-08 15:54:03 UTC, with the Pyth feed at `$59.0668022`.*

## How it works

### What a ticket is

One purchase, one price, four rungs. You buy the ticket once for $4.00, and each of the four rungs gets $1.00 of YES in its own market. The ticket runs from the moment the ladder opens until Friday 20:00 UTC. Each rung pays on its own: a rung that clears pays whether or not the other three do, and the most you can lose is the ticket price.

### What a strike is

The ladder opens on one Pyth SOL/USD print, which the program stores on chain as `S0`. Each rung's strike is computed inside the program from that one number: `S0 × (10000 + offset_bps) / 10000`, with offsets of +300, +600, +900 and +1200 basis points. The Friday ladder live on 8 December opened from the print `60.16386232` (published 14:39:01 UTC on 7 December, `publish_time` 1796654341) and carries strikes of `61.96877818`, `63.77369405`, `65.57860992` and `67.38352579`. Nobody types a strike; the program derives it, and the round stores it.

### Where the price comes from

From the pools. Each rung is a plain binary market on the official pm-AMM, and a rung's YES price is whatever its pool quotes: the app asks each pool what 1 mUSDC buys, prints the answer with the slot it read it at, and that is the price you pay. `create_round` sets each market's opening price through the pm-AMM's `initial_price_bps` argument, within the program's bounds and on the correct side of parity for that rung's offset, and trading moves it from there. The four pools are shallow, so a $4.00 ticket moves them, which is why the app quotes all four together and stamps the slot rather than printing a price that ages.

### Why the pm-AMM

A ticket needs four binary claims on one print, each priced at the moment a buyer looks, each buyable without a counterparty waiting on the other side, and each settleable by a program rather than by us. The pm-AMM is what this build uses for those four markets, and the integration is the settlement path rather than a wrapper around it:

- One Pyth print sets four strikes, and each strike is its own binary market on the pm-AMM, created by CPI from the round's own `auth` PDA.
- Each buy is a swap into YES against that market's own pool, and the price the app shows is that pool's quote at the slot it was read, not a model's probability.
- `resolve` takes no outcome from its caller: the program derives the side from the stored print and the strike and passes it to the pm-AMM's `resolve_market`, signed by the same `auth` PDA.
- A winning token redeems at 1 mUSDC through `claim_winnings`, which the holder signs.
- The pm-AMM's 2 percent fee sits inside each swap. On the swaps we decoded from the chain, a 1.00 mUSDC swap moved 0.98 into the pool vault and 0.01 to each of the two fee accounts the pm-AMM keeps, which is the 2 percent split in the program's own numbers rather than ours.

What this build does not claim about the market maker: we did not benchmark it against other mechanisms, and nothing here is a measured comparison. The pools are ours and they are shallow, so a $4 ticket moves them; that is why the app quotes all four together, stamps the slot, and prints the payout it would actually fill rather than a fixed return.

### What the print is

The print is a Pyth SOL/USD price whose `publish_time` falls inside `[end, end + 600 s]`: the ladder's end, plus up to ten minutes. `record_print` is permissionless and takes a full `PriceUpdateV2` from the Pyth receiver with the SOL/USD feed id and a confidence of at most 1 percent; it stores the price and its `publish_time` in the round. It refuses a print stamped before the end (`PriceBeforeEnd`, 22), a print more than 600 seconds past it (`PrintTooLate`, 31), and a print stamped at or after the one already stored (`PrintNotEarlier`, 24). Resolution is what closes the choice: `resolve` refuses to settle until `end + 600 s` has passed (`TooEarly`, 21), so the window is over before any outcome is written, and once a round is settled `record_print` refuses with `NotOpen` (20).

### If the print never lands

The window bounds the print's timestamp, not the moment it is recorded: `record_print` never reads the clock, so a print from inside the window can be posted later. A signed Pyth update stamped inside that window goes through the receiver (`postUpdateAtomic`) and then through `record_print`, and the rung settles on it. That is how every rung on this deployment that missed its live push was closed, and the [proof page](https://jumpback-rho.vercel.app/app/proof) lists each of those runs with its signed update, its print and resolve transactions, and its outcome. Until a print is stored, `resolve` refuses with `NoPrint` (23) rather than inventing a price.

### How a payout is claimed

`resolve` settles each rung's pm-AMM market and takes no outcome from its caller: the program reads the stored print and the strike, derives YES when the print is strictly above the strike (a tie is NO), and passes that derived side to the pm-AMM's `resolve_market`, signed by that round's own `auth` PDA. A winning token then redeems at 1 mUSDC. `claim_winnings` pays it, closes the position so the same winnings cannot be claimed twice, and the pm-AMM requires the signature of the token account's owner, so the payout is always the holder's own transaction. The [settle page](https://jumpback-rho.vercel.app/app/settle) builds that call for the wallet it holds, shows the amount that wallet holds on the winning side, and prints the signature it lands with.

## How a ladder moves

One ladder, from the price that opens it to the payout it makes. Every box is an instruction in [`program/src/lib.rs`](program/src/lib.rs).

```mermaid
flowchart TD
  S0["Pyth SOL/USD print, read on chain at the ladder's open"] --> CL["create_ladder<br/>Ladder PDA: base price S0 + one end time for every rung"]
  CL --> CR["create_round, once per rung<br/>strike = S0 x (10000 + offset_bps) / 10000"]
  CR --> MK["pm-AMM initialize_market, by CPI<br/>authority = the round's own auth PDA"]
  MK --> BUY["buy: mUSDC to YES in each market<br/>create_ticket writes the receipt last"]
  BUY --> DUE{"Friday 20:00 UTC<br/>the ladder's end"}
  DUE --> RP["record_print, anyone may send it<br/>a Pyth print published inside the ten minutes after the end"]
  RP --> RES["resolve, anyone may send it<br/>waits for end + 600 s, then YES iff the print is above the strike"]
  RES --> CPI["pm-AMM resolve_market, by CPI<br/>signed by the round's auth PDA"]
  CPI --> COL["claim_winnings, the holder signs<br/>1 mUSDC per winning token"]
  BUY -.->|"a print recorded inside the window<br/>closes a rung whose live push was missed"| RP
```

## Where the money goes

One $4.00 ticket, followed through the four markets to the payout. Amounts are the ticket's own: $1.00 of YES per rung, and the pm-AMM's 2 percent fee on the USDC leg, which is $0.02 per rung and $0.08 on the ticket.

```mermaid
flowchart LR
  W["Buyer wallet<br/>4.00 mUSDC"] -->|"1.00"| M1["+3% market"]
  W -->|"1.00"| M2["+6% market"]
  W -->|"1.00"| M3["+9% market"]
  W -->|"1.00"| M4["+12% market"]
  M1 -->|"0.02 fee, inside the 1.00"| FEE["pm-AMM fee<br/>1% DAO, 1% creator"]
  M1 -->|"YES at the pool price"| ATA["The buyer's own YES token accounts"]
  M2 --> ATA
  M3 --> ATA
  M4 --> ATA
  P["The stored Pyth print"] --> RS["resolve, signed by the round's auth PDA"]
  RS -->|"YES iff the print is above the strike, per rung"| M1
  ATA -->|"claim_winnings, the holder signs"| PAY["Buyer wallet<br/>1.00 mUSDC per winning token"]
  M1 -->|"winning side redeems at 1.00"| PAY
```

Tokens never leave the buyer's own token accounts between the swap and the claim, and no vault of ours holds them.

## Who bought

Read from the program's own accounts at finalized slot 530872123, 2026-12-08 15:46:31 UTC: 28 tickets from 12 buying wallets, across 20 ladders, with 46 prints recorded and 46 rounds settled.

| Buying wallets | Count | What we can prove |
|---|---|---|
| Ours | 4 | named in api/src/team-wallets.json as team or team-not-held |
| Funded by us before their first purchase | 5 | team-funded: we paid the gas, so we count them as ours |
| Our own purchases from wallets on neither list | 3 wallets, 5 tickets | named in api/src/audit-purchases.json, with the ticket PDA and the slot that created it |
| Unclassified | 0 | in neither file |

Independent users: unknown. Zero wallets are unclassified on this read, and that is the whole claim: nothing here is a third-party user, and we do not count one. The classifier is an address list, so a wallet that is not on it prints as unclassified rather than as a user, and the five we funded are ours whether a stranger or our own test drove them. Re-read it yourself at /api/stats; the panel on the overview page is the same read with its slot.

## Live proof on devnet

Every row below is a real devnet transaction. The full list, with slots and block times, is in [`docs/TICKET-EVIDENCE.md`](docs/TICKET-EVIDENCE.md), and `npm run verify:chain` re-checks it against RPC without a wallet or an API key.

### One ladder, end to end

Ladder `1796704174` ran the whole lifecycle on the build devnet is running now: the ladder and its four pm-AMM markets created by CPI, four buys at one leg per rung, the ticket, a print whose `publish_time` is 17 seconds after the end, four resolves and four claims, two of which paid `1.848646` mUSDC each.

| Step | Transaction |
|---|---|
| Ladder created (S0 and the end time stored) | [`2j919ZCM…`](https://solscan.io/tx/2j919ZCMQXmUMd7dLg86AXtAYUGZbG1catCJuK4wkECCgkFCAphPJUmFqpGK5PwV6VP6TQYwhCxHbNtjVJ4SwvVV?cluster=devnet) |
| Print recorded for all four rungs | [`3YR3TjNf…`](https://solscan.io/tx/3YR3TjNfxqQ77qNnYfFDpSAacRQTjMww2qd9X1eePTSyA527qwMc7KoVDovFZRmhrY4c3x937xVbpvJcQmQHes6s?cluster=devnet) |
| Resolve, rung +3% (YES) | [`GeNrhKVC…`](https://solscan.io/tx/GeNrhKVCHFoLYKkPZMZyvgbGDLWkMWWqPeEqgV3KvMpbfuKyUJgceubV6f8Qh4VqfRoFcqweHMQsFLmuB3FFzPq?cluster=devnet) |
| Resolve, rung +6% (YES) | [`3Y5X5sPp…`](https://solscan.io/tx/3Y5X5sPpVenzbZrQ2Uiytgj2dwCSvmWyQqKRh6r9Vz5tuj6ob8V5ntRQJGe4yAnQgzMv5je6sATL2VHtzfi5D8Uu?cluster=devnet) |
| Claim, rung +3% (paid 1.848646 mUSDC) | [`89Mjwpkk…`](https://solscan.io/tx/89Mjwpkk5dnRj2PHetDtHmHNB1MvCnf3VP5YYRndysENBVmboeneXnkNyewZQKLHbbL6dxWhR3qmXeKAviHTpqZ?cluster=devnet) |
| Claim, rung +6% (paid 1.848646 mUSDC) | [`548LfLQJ…`](https://solscan.io/tx/548LfLQJATvcp33bqy12qv93B21kNKkkzVTY6Gsw7HZ7jRGT9RFjJowmgSTwnANhEih6rNmrmUdTV6DUQqE1ZEjB?cluster=devnet) |

### The program refuses what it should refuse

Each row is a guard firing on chain, on a real transaction, with its signature. The refusals are the evidence that the settle rule is enforced rather than described.

| Attempt | Result | Transaction |
|---|---|---|
| Resolve before the ladder's end | `TooEarly` (21) | [`hKDdzA66…`](https://solscan.io/tx/hKDdzA66fCaaaB9fEpgdZpmTyNjaDdDrefCfCRFsMLJhFcqTGWVHtH2eKmjiXnbxTumfPNn1NwNp5QQVT5DTTaT?cluster=devnet) |
| Record a print stamped before the end | `PriceBeforeEnd` (22) | [`2uqj9skd…`](https://solscan.io/tx/2uqj9skdgMNJ6ccoSsWNg2LXX6CjkyBM8NuJ7dkyV7xZc75r1sXzdLUDjwmzpCR6Zo1squFysm7AeHnAqdCrnot5?cluster=devnet) |
| Overwrite the stored print with a later one | `PrintNotEarlier` (24), stored print unchanged | [`4EAcknh4…`](https://solscan.io/tx/4EAcknh4mSWFUuopTZqgMVhtwkyXLASjALqhxaZJzy667Gqu4jg4trBm5YfxW1nM3bdVQFMSGBK1h76wUYuVJmS5?cluster=devnet) |
| Record a second print once one is stored, on the deployed build | `PrintNotEarlier` (24), slot 530704348 | [`4sHa61wo…`](https://solscan.io/tx/4sHa61woQHuxvtPDQwXTRGtuxfVD7Tio1o9adWxTHiwCasuyaWUaFuERJtfg9tMEudJfTWDwG9PMfr3xEfWRXne4?cluster=devnet) |
| Resolve a round that has already settled | `NotOpen` (20), slot 530705003 | [`5XA247c5…`](https://solscan.io/tx/5XA247c5ScTkcPqtzft6vmdv2kdQDYE6P6RF85gba2ouDjqYFP67rpWebVPvuiK2fSEUzn6xZBSr6vn9eG7WUMYM?cluster=devnet) |
| Resolve a pm-AMM market directly, without the round's PDA | the pm-AMM's own `Unauthorized` (6008) | [`28KvpMqV…`](https://solscan.io/tx/28KvpMqVZqApUbAqGbtxRa135vwuZNeb8JiChbgfSDZvHeu8a3Hf7CtJxLBvEsrXxkRpyhGruHm8zFBWfNxo8iMW?cluster=devnet) |

## Test coverage

Counted by running the suites on 8 December 2026, not by reading the files.

| Suite | File | Cases | What it proves | Command |
|---|---|---|---|---|
| Resolver, in LiteSVM against the deployed binaries | [`program/tests/resolver.test.mjs`](program/tests/resolver.test.mjs) | 18 | The ladder's minimum duration; S0 captured from the Pyth account; the strike computed on chain; the pm-AMM market created by CPI; a buy that records what was paid; a print accepted exactly at `end` and exactly at `end + 600`; a print before the end refused (22); a print past the window refused (31); a later print refused and an earlier one replacing it (24); permissionless resolve setting YES above the strike and refusing a second resolve; a print exactly on the strike settling NO with a claim that pays nothing; a claim paying exactly `tokens_per_rung` on a winner and zero on a loser; a buy above `max_cost` refused (28); a ticket refused when a rung holds too few YES (29); `record_print` refused once the round is resolved (20); `resolve` refused until the recording window has closed (21); a claim closing the position so the same winnings cannot be claimed twice; the pm-AMM's 2 percent fee taken out of the buy and split DAO, creator, pool | `cd program/tests && npm test` |
| Opening price | [`program/tests/initial-price.test.mjs`](program/tests/initial-price.test.mjs) | 2 | `create_round` passes an explicit opening price through, with four prices monotone in the strike, and still accepts a caller that omits the field | `cd program/tests && npm test` |
| Settlement ports | [`web/src/chain/settle.test.ts`](web/src/chain/settle.test.ts) | 7 | The app's `claim_winnings` instruction is byte-identical to the SDK's; the claim amount is the last u64 of the data; `record_print` is tag 2 with the caller signing; `resolve` is tag 1 with no outcome argument; the window is closed before the end, open inside `[end, end + 600]`, and closed one second past it | `cd web && npm test` |
| Settlement state rule | [`web/src/chain/settlement.test.ts`](web/src/chain/settlement.test.ts) | 7 | The one rule the API and the pages share for an open rung: an unread census counts as nothing rather than as a problem; a rung whose end has not arrived is not counted; the first 600 seconds after the end are the resolve grace, its last second included; past that a rung is counted as still open; a settled rung is never counted; one mixed read keeps grace and still-open apart | `cd web && npm test` |
| Ladder and ticket ports | [`web/src/chain/friday.test.ts`](web/src/chain/friday.test.ts) | 4 | The strikes match `S0 × (10000 + bps) / 10000` exactly; u64 little-endian encoding; the rung-1 swap instruction is byte-identical to the SDK's; `create_ticket` carries the right discriminator, key order and data length | `cd web && npm test` |
| Purchase runner | [`web/src/ui/purchase.test.ts`](web/src/ui/purchase.test.ts) | 4 | A stale blockhash is retried and the landing signature returned; a program refusal is not retried; nothing is resent when the wallet never answered; the signature is kept on the error when a sent transaction never confirms | `cd web && npm test` |

Totals from those runs: **20 program cases, 22 app cases, 42 in all, none failing.** The program suite is pinned to the binary devnet is running: `fetch-binaries.mjs` pulls the deployed resolver and refuses to run if its sha256 is not `9077f825…` at 113,168 bytes. The same suite runs in CI on every push that touches `program/` (`.github/workflows/program-build.yml`, job `tests`); the workflow's other job builds the program with the SBF toolchain and publishes the `.so` as an artifact. Nothing in that workflow deploys anything.

## Run it yourself

Only git and Node 20 are needed. Every command below was run from a fresh clone on 8 December 2026, in this order, with the output quoted.

```bash
git clone https://github.com/mohamedwael201193/jumpback.git
cd jumpback
```

**Run the site locally.**

```bash
cd web && npm install && npm run dev
```

A successful run prints the Vite banner and the local address: `VITE v5.4.21  ready in 225 ms` and `➜  Local:   http://localhost:5200/`. The page reads SOL/USD and the four markets from devnet RPC in the browser, so it shows live prices with no key and no account.

**Run the app's tests.**

```bash
cd web && npm test
```

A successful run prints `Test Files  4 passed (4)` and `Tests  22 passed (22)`, in about four seconds.

**Run the program tests against the deployed binary.**

```bash
cd program/tests && npm install && npm test
```

A successful run fetches the resolver (about 2.9 MB, once), pins it by sha256, and prints `# tests 20`, `# pass 20`, `# fail 0` in about two seconds. Every transaction runs inside the test process: no keypair, no chain write, nothing spent.

**Run the API.**

```bash
cd api && npm install && npm start
```

A successful run prints `[jumpback-api] listening on :3000 network=devnet program=9Gcq1FxxE4sPwL3E4cZJtw5Djq28t9wPuC5RitQYyYpa`. `/health`, `/stats`, `/receipts` and `/ladders` answer straight from devnet RPC with no database; `curl localhost:3000/stats` returns the ticket, wallet, ladder and print counts with the slot it read them at.

**Re-derive the whole thing from the chain.**

```bash
cd api && npm install && npm run verify:chain
```

A successful run prints one `PASS` line per check and ends with `PASS: 0 failed claims`, exit code 0. It checks the on-chain hash against the published build, decodes every ladder, round and ticket, checks every settled round's print against its window and its outcome against its strike, and replays ladder 1796704174 transaction by transaction.

**Exercise the numbers without touching the chain.**

```bash
node backtest/resolve-backtest.mjs --check
```

This replays the program's settlement rule over 52 weeks of real Pyth SOL/USD prices, from the committed capture, with no network and no key. A successful run prints `checked 52 weeks and 208 rung-rounds against the rule, no network and no key`, the YES/NO count per rung (`+3%: 52 rounds, 17 YES, 35 NO` and so on), and `VERDICT: every row matches the rule, and the counts match the committed counts`. Add `PYTH_API_KEY` to re-fetch the year of prices and rewrite the capture instead of checking it.

## Integrations and addresses

Read from the repo and from devnet on 8 December 2026.

| What | Address | Explorer |
|---|---|---|
| Jumpback resolver program | `9Gcq1FxxE4sPwL3E4cZJtw5Djq28t9wPuC5RitQYyYpa` | [Solscan](https://solscan.io/account/9Gcq1FxxE4sPwL3E4cZJtw5Djq28t9wPuC5RitQYyYpa?cluster=devnet) |
| Its ProgramData account | `72D71Mj58V5AuDtwswX2K6GWWjUvXbWu5A4q9YCQ8jRm` | [Solscan](https://solscan.io/account/72D71Mj58V5AuDtwswX2K6GWWjUvXbWu5A4q9YCQ8jRm?cluster=devnet) |
| Official pm-AMM program | `GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y` | [Solscan](https://solscan.io/account/GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y?cluster=devnet) |
| Pyth receiver program | `rec5EKMGg6MxZYaMdyBfgwp4d5rB9T1VQH5pJv5LtFJ` | [Solscan](https://solscan.io/account/rec5EKMGg6MxZYaMdyBfgwp4d5rB9T1VQH5pJv5LtFJ?cluster=devnet) |
| Pyth SOL/USD push feed | `7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE` | [Solscan](https://solscan.io/account/7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE?cluster=devnet) |
| Pyth SOL/USD feed id | `ef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d` | — |
| mUSDC mint (devnet) | `3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ` | [Solscan](https://solscan.io/account/3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ?cluster=devnet) |
| Devnet RPC | `https://api.devnet.solana.com` | — |

### The build devnet is running

| Field | Value |
|---|---|
| ELF size | 113,168 bytes (SBPF v3) |
| sha256 of the ELF | `9077f825c67bcc30f2fc773afefbdc1a925cecb6159ee73a65b4ad2571c01859` |
| ProgramData account size | 113,213 bytes (45-byte loader header plus the ELF) |
| Last deploy slot | 530,862,078, 2026-12-08 15:07 UTC |
| Upgrade transaction | [`BaqaQqqA…`](https://solscan.io/tx/BaqaQqqAV3NDvAjNLCvdZaHCNw9UcFqM6cFbHVmiT7bd8VdykxzFXdTwctqcJiq1pLNGYG5t9Urr4mLwkHsHcHY?cluster=devnet) |
| Where that record lives | [`api/src/program-build.json`](api/src/program-build.json), written by `npm run chain:build` from the ProgramData account |

The hash above was re-read from the chain at 15:51 UTC on 8 December by `npm run verify:chain`, which compares the live ELF against the pinned value and fails loudly if they differ. [`/api/health`](https://jumpback-rho.vercel.app/api/health) re-derives the same hash on every call and returns `matchesDeployedBuild: true`.

## Repo map

```
jumpback/
├── program/                  # the resolver program (Rust, SBPF v3, devnet only)
│   ├── src/lib.rs            # create_ladder, create_round, record_print, resolve, create_ticket, sweep_creator_fee
│   └── tests/                # LiteSVM tests against the binaries deployed on devnet, pinned by sha256
├── web/                      # the app and the landing page (Vite + TypeScript), deployed
│   ├── src/chain/            # pm-AMM quote, swap and ticket builders, RPC reads, the settle and claim ports
│   ├── src/ui/               # the purchase runner, the in-page demo wallet, the wallet path, the guards
│   ├── src/routes/           # the app's screens: overview, ticket, activity, settle, proof, risk
│   ├── src/landing/          # the landing page's live writer
│   ├── src/public/           # the recorded captures the app ships, and the traction snapshot
│   └── scripts/              # build steps, including the landing hook checker
├── api/                      # the API (Express): build identity, chain census, receipts, /verify data
│   ├── src/                  # server, RPC reads, account decoders, quote math, seed
│   ├── scripts/verify-chain.mjs   # the keyless verifier
│   └── README.md             # what the service serves and how to run it
├── crank/                    # the settlement crank: records the print and resolves (service.mjs)
├── archiver/                 # stores the Pyth update bytes seen inside each settle window, as evidence
├── keeper/                   # the settlement keeper: specification and runbook
├── backtest/                 # the settle rule replayed over 52 weeks of real Pyth prices
├── .github/workflows/        # program-build.yml: builds the program, runs its tests, deploys nothing
└── docs/
    ├── BUILD-PLAN-PAYDAY-TICKET.md   # the product spec, the pricing model and the build order
    ├── TICKET-EVIDENCE.md            # every devnet transaction, re-fetched
    ├── TERMS.md                      # terms of use: what you pay, what you get, what we control
    ├── NON-CLAIMS.md                 # what this product does not promise, one line each
    ├── GEOFENCE.md                   # where it is not offered, and what is not enforced
    ├── RISK.md                       # the risks, each tied to the mechanism that creates it
    └── WHAT-IS-NEW.md                # what was written here, and what was not
```

## Docs

- [`docs/BUILD-PLAN-PAYDAY-TICKET.md`](docs/BUILD-PLAN-PAYDAY-TICKET.md) — product spec, pricing model, demo script, acceptance checklist
- [`docs/TICKET-EVIDENCE.md`](docs/TICKET-EVIDENCE.md) — every devnet transaction, re-fetched with `getTransaction`, and which of them prove the current build
- [`docs/TERMS.md`](docs/TERMS.md) — terms of use: what you pay, what you get, what we control
- [`docs/NON-CLAIMS.md`](docs/NON-CLAIMS.md) — one line per claim this product does not make
- [`docs/GEOFENCE.md`](docs/GEOFENCE.md) — where it is not offered, and what would have to be built first
- [`docs/RISK.md`](docs/RISK.md) — the risks, each tied to the mechanism that creates it
- [`docs/WHAT-IS-NEW.md`](docs/WHAT-IS-NEW.md) — what was written for this entry, and what was not

---

Devnet only. mUSDC and SOL on devnet have no value. MIT licensed; see [`LICENSE`](LICENSE) and [`NOTICE`](NOTICE).
