# Jumpback

**Devnet only. No mainnet transaction has ever been sent, and none will be from this repo.**

**Live on devnet: [jumpback-rho.vercel.app](https://jumpback-rho.vercel.app)** · Verify it yourself: `cd api && npm install && npm run verify:chain`

## Three things to try, in order

1. **Buy a ticket without a wallet.** Open [jumpback-rho.vercel.app](https://jumpback-rho.vercel.app) and press **Try a ticket, no wallet**. The page makes a burner key in the browser, the demo drip funds it with 0.02 SOL and 5 mUSDC, and the ticket is bought on the live Friday ladder for $4.00 of devnet mUSDC. No install, no extension, no account.
2. **Check a claim against the chain.** Open [the proof page](https://jumpback-rho.vercel.app/app/proof). The accounts and signatures it prints open in the Solana explorer, and every figure carries the slot it was read at.
3. **Run the tests against the exact binary on devnet.** `cd program/tests && npm install && npm test` downloads the resolver the chain is running right now, checks it against the pinned sha256 `9077f825…` (113,168 bytes), and runs 20 tests. All 20 pass.

Open the app, connect a devnet wallet (Phantom or any injected wallet, network set to Devnet), and buy the ticket: the buy control, then confirm in the wallet. Nothing to install, no account, no sign-up, and no API key to read the proofs. Every live figure on the page is read from devnet RPC at page load and stamped with the time it was read, and the two numbers the proof page prints as recorded measurements are labelled as records rather than reads. The app will not sign a purchase above its $4.05 cap. That cap is the app's guard, not one the chain enforces: `create_ticket` measures what was spent as a balance the buyer's own client supplies before the first buy, so the program cannot verify it.

> Your pay lands Friday but SOL can jump before then. A four-rung ticket on the Friday ladder costs $4.00, with the pm-AMM's $0.08 fee inside that, and the app will not sign a purchase above $4.05. Each YES pays $1.00 if its strike clears at Friday 20:00 UTC, and a rung pays whether or not the others do. What each rung pays moves with the pools, so the app prints it live and stamps the slot it read it at.

> Planning to sell some SOL into a pump anyway? Get paid now for the jump you'd sell into.

Jumpback is a weekly ticket on Solana. You buy it on Monday for a planned SOL buy on Friday. If SOL jumps before payday, the ticket pays you the jump. If it doesn't jump — or falls — the ticket pays $0, and you buy your SOL cheaper on Friday. That is the whole hedge: the payout is the pain.

Every rung of the ticket is a plain binary market on the **official pm-AMM**. The ticket is settled by a **keyless program PDA** reading a **Pyth** price on-chain. Anyone can record the print; nobody can invent one. `record_print` accepts a print only when its `publish_time` falls in `[end, end + 600 s]`, and it refuses any print stamped at or after the one already stored. So the rule bounds the choice to real prints published inside that ten-minute window, and nothing in the program makes the first print final: an earlier in-window print still replaces a later one. Resolution closes that choice: `resolve` marks the round settled, `record_print` then refuses any further print (`NotOpen`, Custom 20), and the stored print is final, so the first resolution fixes the outcome among the in-window prints. `record_print` also never reads the clock: it accepts a print whose `publish_time` is inside the window whenever the call is made, so an in-window print can be recorded long after the window closes, while `resolve` refuses to settle until the window is over (`TooEarly`, Custom 21). No committee, no team key, no claim form.

---

## How it works

```
Monday                          Friday 20:00 UTC
  │                                     │
  │  Ladder opens: one Pyth print       │  Ladder ends: anyone can press
  │  S0 is captured on-chain            │  Settle. The program reads Pyth,
  │  and four rungs are created:        │  resolves each rung, and you tap
  │                                     │  Collect. Money lands in mUSDC.
  ▼                                     ▼
```

### The ladder — four rungs, one ticket

<svg xmlns="http://www.w3.org/2000/svg" width="640" height="220" viewBox="0 0 640 220" role="img" aria-label="Jumpback ladder: four rungs at plus 3, 6, 9 and 12 percent above the Monday price">
  <rect x="0" y="0" width="640" height="220" fill="#0e1116" rx="8"/>
  <text x="24" y="30" fill="#e6e6e6" font-family="sans-serif" font-size="15" font-weight="bold">One ticket, four rungs — each rung holds its own YES, and a YES pays $1.00</text>
  <line x1="40" y1="180" x2="600" y2="180" stroke="#3a4356" stroke-width="2"/>
  <line x1="40" y1="60" x2="40" y2="180" stroke="#3a4356" stroke-width="2"/>
  <text x="24" y="200" fill="#9aa4b2" font-family="sans-serif" font-size="12">Monday price S0 (one Pyth print, captured on-chain)</text>
  <g font-family="sans-serif" font-size="13" font-weight="bold">
    <line x1="120" y1="150" x2="280" y2="150" stroke="#4ade80" stroke-width="3"/>
    <text x="120" y="140" fill="#4ade80">+3%</text>
    <line x1="220" y1="120" x2="380" y2="120" stroke="#4ade80" stroke-width="3"/>
    <text x="220" y="110" fill="#4ade80">+6%</text>
    <line x1="320" y1="90" x2="480" y2="90" stroke="#4ade80" stroke-width="3"/>
    <text x="320" y="80" fill="#4ade80">+9%</text>
    <line x1="420" y1="60" x2="580" y2="60" stroke="#4ade80" stroke-width="3"/>
    <text x="420" y="50" fill="#4ade80">+12%</text>
  </g>
  <text x="24" y="215" fill="#9aa4b2" font-family="sans-serif" font-size="11">No jump, or a fall → $0, and you buy cheaper on Friday. Worst case: the ticket price.</text>
</svg>

Measured on the open Friday ladder on 8 December 2026. The strikes are fixed from the ladder's opening print of 60.16386232, published at 14:39:01 UTC on 7 December 2026 (Pyth `publish_time` 1796654341, read from the ladder account), at +3%, +6%, +9% and +12% above it; at the spot when the ladder was priced that was +4.57%, +7.62%, +10.66% and +13.71%, and both anchors describe the same four strikes.

| Rung | Strike (USD) | Offset from the spot at pricing |
|---|---|---|
| +3% | 61.96877818 | +4.57% |
| +6% | 63.77369405 | +7.62% |
| +9% | 65.57860992 | +10.66% |
| +12% | 67.38352579 | +13.71% |

This file does not print the ladder's live prices, because a README cannot be a live read: the four prices, the YES a dollar buys and the payout move with every trade. The app quotes them from the pm-AMM pools at the moment you look, with the read slot beside the number, and the landing prints the same quote from the same read.

The take at 04:24:01 UTC on 8 December, on the Friday ladder in the table above: **21.344187 mUSDC of YES for $4.00**, four fills of 2.839561, 4.010979, 5.850995 and 8.642652 YES, bought at 1 mUSDC per rung. That is the record of one purchase, not a quote. Its ticket write is [`5AahRwTk…`](https://solscan.io/tx/5AahRwTk6eHLd6mGaCAVvKbMCUQ8g6LQDwVbSfK391ZY2Lu55RfTFWQJP5QsiaRCJ3jRQuuRXUpKzrFPymrASVzU?cluster=devnet) at slot 530701404 with `err: null`; the on-chain log reads `ticket created id=3 ladder=1797019200 planned=100000000 quote_paid=4000000 max_cost=4050000`, and the ticket account it writes holds exactly those four amounts. `planned=100000000` is 100 mUSDC recorded as the planned buy: 23 of the 24 tickets carry that value and the one written after today's fix carries 4000000. It is a receipt field the program stores and never reads back, so it changes neither what the ticket cost nor what it pays. Because each rung is bought with 1 mUSDC of YES rather than one YES, the most this ticket can pay is the sum of its four fills, 21.344187 mUSDC. On a ladder that has barely traded the same $4 buys far more: the rung-1 buy the quote model in `api/src/quote.js` is validated against returned **1,673,695 YES for 1,000,000 mUSDC**, so four rungs at that price top out near **6.694780 mUSDC**. An earlier version of this line said "about 4.03", which was wrong by roughly 1.7x. What counts is the live figure, which the app prints beside the quote with its read slot: the ticket page read **$15.35** for the four legs at 09:37 UTC on 8 December 2026. A print exactly on a strike pays nothing: the rule is print > strike for YES, so a tie settles NO. A rung pays whether or not the others do, and every winning rung is claimed on its own market.

The ticket price is a **live quote with its read slot**, not a fixed price. The four markets opened at the pm-AMM's default price rather than at a model's probability, so the prices they quote are where trading has left them; the landing's fair-value line states the model, the fitted volatility and the inputs, so anyone can redo that arithmetic. Never take a quote as a promise past its read slot: the quote is what you pay.

### The two faces of the same ladder

- **Payday buyer (YES side):** you plan to buy SOL from your paycheck and fear the price runs up first. The ticket pays you when that fear comes true.
- **Holder (NO side):** you were going to sell some SOL into a pump anyway. Buying NO pays you now for the jump you'd sell into.

### Settlement — the price itself is the proof

<svg xmlns="http://www.w3.org/2000/svg" width="640" height="200" viewBox="0 0 640 200" role="img" aria-label="Settlement flow: Pyth print, keyless PDA resolver, official pm-AMM, claim to your wallet">
  <rect x="0" y="0" width="640" height="200" fill="#0e1116" rx="8"/>
  <g font-family="sans-serif" font-size="13">
    <rect x="20" y="70" width="120" height="60" rx="8" fill="#1b2432" stroke="#3a4356"/>
    <text x="80" y="95" fill="#e6e6e6" text-anchor="middle" font-weight="bold">Pyth</text>
    <text x="80" y="113" fill="#9aa4b2" text-anchor="middle" font-size="11">SOL/USD print</text>
    <line x1="140" y1="100" x2="180" y2="100" stroke="#4ade80" stroke-width="2"/>
    <polygon points="180,100 172,95 172,105" fill="#4ade80"/>
    <rect x="180" y="70" width="150" height="60" rx="8" fill="#1b2432" stroke="#3a4356"/>
    <text x="255" y="95" fill="#e6e6e6" text-anchor="middle" font-weight="bold">Resolver PDA</text>
    <text x="255" y="113" fill="#9aa4b2" text-anchor="middle" font-size="11">keyless, no outcome arg</text>
    <line x1="330" y1="100" x2="370" y2="100" stroke="#4ade80" stroke-width="2"/>
    <polygon points="370,100 362,95 362,105" fill="#4ade80"/>
    <rect x="370" y="70" width="120" height="60" rx="8" fill="#1b2432" stroke="#3a4356"/>
    <text x="430" y="95" fill="#e6e6e6" text-anchor="middle" font-weight="bold">pm-AMM</text>
    <text x="430" y="113" fill="#9aa4b2" text-anchor="middle" font-size="11">resolve by CPI</text>
    <line x1="490" y1="100" x2="530" y2="100" stroke="#4ade80" stroke-width="2"/>
    <polygon points="530,100 522,95 522,105" fill="#4ade80"/>
    <rect x="530" y="70" width="90" height="60" rx="8" fill="#1b2432" stroke="#3a4356"/>
    <text x="575" y="95" fill="#e6e6e6" text-anchor="middle" font-weight="bold">You</text>
    <text x="575" y="113" fill="#9aa4b2" text-anchor="middle" font-size="11">tap Collect</text>
  </g>
  <text x="24" y="30" fill="#e6e6e6" font-family="sans-serif" font-size="15" font-weight="bold">Settlement: the print decides, in a ten-minute window</text>
  <text x="24" y="165" fill="#9aa4b2" font-family="sans-serif" font-size="12">A direct resolve by any wallet reverts (Unauthorized, 6008) — proven live, twice.</text>
  <text x="24" y="183" fill="#9aa4b2" font-family="sans-serif" font-size="12">Resolve before the end reverts. A later print cannot overwrite the stored first print.</text>
</svg>

1. **Monday — the ladder opens.** `create_ladder` stores one Pyth SOL/USD price (S0) and the shared end time in a Ladder PDA. `create_round` creates each rung: the strike is computed on-chain as `S0 × (10000 + offset_bps) / 10000`, and the official pm-AMM market is created by CPI with the resolver's PDA as authority.
2. **Monday — you buy.** Your own wallet swaps mUSDC for YES tokens on the rungs you want, one rung per transaction, which is how the app sends them today. It does not pair them because its own pm-AMM swap measures 698k-751k CU, so two in one transaction exceed the 1.4M cap and the purchase aborted on the second swap (`web/src/routes/Ticket.tsx`); the demo run's buys, two swaps each at 911,693 and 912,644 CU, are a different shape that did fit. The whole purchase is eight wallet prompts: three setup transactions for the token accounts (thirteen instructions, six per transaction), four swaps of one rung each, and the ticket write. The first three prompts move no money. The tokens stay in your own token accounts. No vault holds your money and no vault trades with itself.
3. **Friday 20:00 UTC — the ladder ends.** Settlement runs from the crank and the CLI, and anyone can record the print: `record_print` stores a real Pyth print stamped in [end, end + 600 s] (confidence ≤ 1%), and refuses any print stamped at or after the one already stored, so an earlier in-window print can still replace a later one; then `resolve` settles each rung through CPI, signed by the keyless PDA. `resolve` takes no outcome argument — the program reads the print and the strike and decides.
4. **Collect.** There is no Collect button in the app: a winning rung is claimed by calling the pm-AMM's `claim_winnings` for that market, and the pm-AMM requires the signature of the token account's owner, so it is the holder's own transaction. Our keeper's runbook describes that call, but nothing in this build presses it for you. The mUSDC lands in the wallet that signs.

One round shows what the settlement path guarantees. Round 17967047161 on ladder 1796704716 took its print 21 s after `end`, and it was resolved 56 minutes after the window closed, in one transaction at slot 530720467: YES, print 5952072438 against strike 5896963956, `d23pRA8zi3aG4bAxquPZaFE8Yy3za7KiuGARCA5HAt99FtaPWKvzWVvLzFH7P8dVhcaSNGTs5fdvd8iURSeawg5`. The resolver was a fresh burner we funded ourselves: 0.01 SOL from our deployer one second before it resolved, so it is not evidence of an independent resolver, and no independent resolver exists yet. What it does show is the property the program guarantees. `resolve` takes no outcome argument, it needs no key of ours, the caller signs only to pay the fee, and the decision is signed by the round's own `auth` PDA when it CPIs the pm-AMM.

---

## Why the pm-AMM, and not something else

A four-dollar ticket four days out has no counterparty on an order book, so there is no quote to buy against. An LMSR needs an operator to subsidise it, and the last trader can bend the price. A constant-product pool cannot express a hard Friday expiry or a clean dollar-a-YES payout. The pm-AMM gives us four things we could not build ourselves: a price that exists from the first dollar, an expiry the program enforces, 1:1 redemption at resolution, and a market authority we hand to a PDA, so settlement is keyless. We deploy no fork and hold no authority over it: the pm-AMM is the official program on devnet, called as it ships.

## Live proof on devnet

Everything below was executed on Solana devnet and re-fetched from RPC. Full transaction list: [`docs/TICKET-EVIDENCE.md`](docs/TICKET-EVIDENCE.md).

### Programs and accounts

| What | Address | Explorer |
|---|---|---|
| Jumpback resolver program | `9Gcq1FxxE4sPwL3E4cZJtw5Djq28t9wPuC5RitQYyYpa` | [Solscan](https://solscan.io/account/9Gcq1FxxE4sPwL3E4cZJtw5Djq28t9wPuC5RitQYyYpa?cluster=devnet) |
| Official pm-AMM program | `GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y` | [Solscan](https://solscan.io/account/GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y?cluster=devnet) |
| Pyth SOL/USD push feed | `7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE` | [Solscan](https://solscan.io/account/7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE?cluster=devnet) |
| mUSDC mint (devnet) | `3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ` | [Solscan](https://solscan.io/account/3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ?cluster=devnet) |

Verified by RPC at repo creation (devnet slot 530,349,408): the resolver program exists and is executable under the BPF loader upgradeable program; the pm-AMM program exists and is executable; the Pyth feed account exists under the Pyth push owner; the mUSDC mint exists under the Token program.

The deployed resolver binary is 113,168 bytes of ELF, SBPF v3, sha256 `9077f825c67bcc30f2fc773afefbdc1a925cecb6159ee73a65b4ad2571c01859`, installed by upgrade tx [`3WHdq3…`](https://solscan.io/tx/BaqaQqqAV3NDvAjNLCvdZaHCNw9UcFqM6cFbHVmiT7bd8VdykxzFXdTwctqcJiq1pLNGYG5t9Urr4mLwkHsHcHY?cluster=devnet) at slot 530,862,078 on 2026-12-08 15:07 UTC. The ProgramData account that holds it, `72D71Mj58V5AuDtwswX2K6GWWjUvXbWu5A4q9YCQ8jRm`, is 113,213 bytes: a 45-byte loader header plus the ELF. Read from devnet with `getAccountInfo` on that account at 2026-12-08 15:07 UTC, RPC slot 530,862,078. The program is upgraded in place, so this is the binary on chain now: [`/api/health`](https://jumpback-rho.vercel.app/api/health) re-derives that hash live from the ProgramData account on every call and reports `matchesDeployedBuild: true`, and anyone can re-derive it with `npm run verify:chain` without a wallet or an API key. An older service at `https://jumpback-api.onrender.com/health` answers the same hash but prints `programHashMatchesPrefixedBuild` and `programHashMatchesUpgradedBuild` as false: its pinned constants are from the previous build and that service cannot be redeployed, so those two falses are stale constants, not a mismatch. Source: [`program/src/lib.rs`](program/src/lib.rs). No `.so` is committed, so this repo does not claim a reproducible build; it publishes the on-chain hash and the source. Five earlier builds are superseded and the evidence recorded against them stays attached to them: `f63b5381…` (111,576 B, the build before the opening-price field, installed 2026-12-08 13:57 UTC), `651f5a23…` (111,472 B, the build before the resolve gate, installed 2026-12-08 04:29:05 UTC), `3d543a8a…` (110,904 B, installed 2026-12-07 12:29:40 UTC), `ea78c612…` (96,080 B, strict-rule build) and `8283d69d…` (96,416 B, pre-fix build).

### The lifecycle on the deployed build — 2026-12-08

Ladder 1796704174 ran end to end on the build deployed at slot 530702670 (04:29:05 UTC): the ladder and its four pm-AMM markets by CPI, four buys at one leg per rung, the ticket, a print whose `publish_time` is 17 s after the end, four resolves, four claims (two paying 1.848646 mUSDC, two paying zero), and the two refusals that build produced (`PrintNotEarlier`, 24; `NotOpen`, 20). Every step with its slot, time and signature is in [`docs/TICKET-EVIDENCE.md` §10](docs/TICKET-EVIDENCE.md). The 2026-12-07 run below settled under the rule the upgrade replaced and is kept as history, not as evidence for the deployed rule.

### The refusal counter, and what it counts

Most of the program account's refused transactions are one deliberate loop, not a failure rate. 2,433 of them are a single probe loop that fired the same invalid call between 06:27 and 14:35 UTC on 7 December, on purpose, to confirm a guard fires; the rest are guards fired one at a time while the program was tested. The proof page prints that counter as a snapshot taken at a moment in time. The per-code breakdown, the method and the read time are in [`docs/TICKET-EVIDENCE.md`](docs/TICKET-EVIDENCE.md) §11, and the refusals that stand as evidence are the ones with slots and signatures under [Negative tests](#negative-tests--the-program-refuses-what-it-should-refuse).

### The 4-rung demo lifecycle — 2026-12-07

A full lifecycle ran on devnet: **38 transactions** in the evidence table, plus the program-upgrade transaction — every success has `err: null`, and every failure is an intended negative test.

**That run settled under the settlement rule the deployed build no longer implements.** Its receipts carry `ruleUsed: legacy-write-once-earliest` with no stored `prev_publish_time`, and this repo's own capture says so in as many words: *no full lifecycle under the strict rule has completed* (`api/snapshot.json`, ladder note). Everything in the table below is on chain and re-checked by `verify-chain.mjs`; what it does not prove is the current rule, end to end. The checklist entry near the bottom of this README is unticked for that reason, and `docs/TICKET-EVIDENCE.md` §9 lists which parts are proven on the current build.

Demo ladder PDA: `EhbFo44R7sNneFNsZRXPL2eot38WpWsV9pnJ4m4V1QYJ`. Base price S0: 61.27072737 (Pyth raw 6127072737, expo −8). Settling print: 61.27398997. The demo strikes were **−20 / −10 / +10 / +300 bps around spot, labelled DEMO** — chosen so the run could show both landed and non-landed rungs within minutes. They are not a real +3% ticket.

| Rung | Demo offset | Strike | Print | Outcome | Buyer claim |
|---|---|---|---|---|---|
| 1 | −20 bps | 61.14818591 | 61.27398997 | YES (landed) | +1.707340 mUSDC |
| 2 | −10 bps | 61.20945664 | 61.27398997 | YES (landed) | +1.707574 mUSDC |
| 3 | +10 bps | 61.33199809 | 61.27398997 | NO | 0 |
| 4 | +300 bps | 63.10884919 | 61.27398997 | NO | 0 |

The buyer put in 1 mUSDC per rung (4 mUSDC total) and collected 1.707340 + 1.707574 mUSDC on the two landed rungs. Net for the buyer on this demo run: **−0.585086 mUSDC** — a demo run is not a profit claim.

Key transactions (all devnet):

| Step | Signature |
|---|---|
| Ladder created (S0 + end stored) | [`4kucNxP2XrrqTH5G6QgqRJGKQN3q4JxRLj4dTvGQ5eYquXA2iQoZiyZWHnSTXtPXhw1e7CNP9TjmSdJjSq2fyD5x`](https://solscan.io/tx/4kucNxP2XrrqTH5G6QgqRJGKQN3q4JxRLj4dTvGQ5eYquXA2iQoZiyZWHnSTXtPXhw1e7CNP9TjmSdJjSq2fyD5x?cluster=devnet) |
| Buyer buys rungs 1+2 in one tx (~912k CU) | [`2yPDLmexbPQsTqXwdCZjjKv8Sb3CxNkstffN5mqaJPdo28aKqsyrwfWWmDr7moVnvsinJaiWYkWrBnHKVqMAG2x3`](https://solscan.io/tx/2yPDLmexbPQsTqXwdCZjjKv8Sb3CxNkstffN5mqaJPdo28aKqsyrwfWWmDr7moVnvsinJaiWYkWrBnHKVqMAG2x3?cluster=devnet) |
| Buyer buys rungs 3+4 in one tx (~913k CU) | [`3FveYQ1aSXv9nktKVutFWquPMJesWodbScA8qLqRDW7j3Q3LtMYykvpqxb16BnBfaEMZXt1hV5SbXd7srooh56Qw`](https://solscan.io/tx/3FveYQ1aSXv9nktKVutFWquPMJesWodbScA8qLqRDW7j3Q3LtMYykvpqxb16BnBfaEMZXt1hV5SbXd7srooh56Qw?cluster=devnet) |
| Print recorded (one tx, all 4 rungs) | [`3PWUaTj4PVYCxkJG6qH94GaQXrmW3LamgkwFTQpPehTygHXQSbozdHDadc8CwNC4gcZGtZsW7RTyoPfCwFjv9AGM`](https://solscan.io/tx/3PWUaTj4PVYCxkJG6qH94GaQXrmW3LamgkwFTQpPehTygHXQSbozdHDadc8CwNC4gcZGtZsW7RTyoPfCwFjv9AGM?cluster=devnet) |
| Resolves (rungs 1–4) | [`258v5Tg5kcmnvMzQtWKYwcUG1n4Bzx8J8QyNJMCXUzR1dtJYDeHZfkytXc4r4QU9Dt6vBbyUx1AK651NqWujJfxs`](https://solscan.io/tx/258v5Tg5kcmnvMzQtWKYwcUG1n4Bzx8J8QyNJMCXUzR1dtJYDeHZfkytXc4r4QU9Dt6vBbyUx1AK651NqWujJfxs?cluster=devnet) · [`4raKhUDTyGHHuQysvKxdRb1ueXxfaGDQrUnKZYHjmvaN7JuB8D1ML9uA3qkhYCqtW4Tm4Jv7DjePL7S2M6XsacDc`](https://solscan.io/tx/4raKhUDTyGHHuQysvKxdRb1ueXxfaGDQrUnKZYHjmvaN7JuB8D1ML9uA3qkhYCqtW4Tm4Jv7DjePL7S2M6XsacDc?cluster=devnet) · [`4Lsb8xQNTWJP7T42X1GEhkbMdJXLjUFBYVpztLUUXnFUQaLC4Fe136KBCVjLsaVp9UU1pcH1SeFZf6Me2hzLhVaF`](https://solscan.io/tx/4Lsb8xQNTWJP7T42X1GEhkbMdJXLjUFBYVpztLUUXnFUQaLC4Fe136KBCVjLsaVp9UU1pcH1SeFZf6Me2hzLhVaF?cluster=devnet) · [`3L4cfGS6FTJa6pFbpmWBorfXmqQdTXFcbhvjCRwzerzdU9Y55ChL3WD1tAbRiyrmrLigafdP9cXuUhrirXJynuM1`](https://solscan.io/tx/3L4cfGS6FTJa6pFbpmWBorfXmqQdTXFcbhvjCRwzerzdU9Y55ChL3WD1tAbRiyrmrLigafdP9cXuUhrirXJynuM1?cluster=devnet) |
| Claims (rungs 1–4) | [`59BMnTp6y2PgtsFHR2Xdsa83sJqyuV2s74cF6MAYndi8z4udPo6pHx6aaKUNXtRYGupsrnbzvvPwS4ke5fUdXPCZ`](https://solscan.io/tx/59BMnTp6y2PgtsFHR2Xdsa83sJqyuV2s74cF6MAYndi8z4udPo6pHx6aaKUNXtRYGupsrnbzvvPwS4ke5fUdXPCZ?cluster=devnet) · [`4TUYbWryRAurXUyPhuEfcHzPNtfLdqhuj86UQM1UTAPDvQVPP3cUjAz5cKRfvbLSV391qEj8R4Ez1Ewk4rAnjF2G`](https://solscan.io/tx/4TUYbWryRAurXUyPhuEfcHzPNtfLdqhuj86UQM1UTAPDvQVPP3cUjAz5cKRfvbLSV391qEj8R4Ez1Ewk4rAnjF2G?cluster=devnet) · [`5eLxWPUZCfktaUhxDCkGhmPetRfRWYNUpT642WpXy2QfKtiM7hECyxwm2cs2GFwxVsfP9iwqweaBMx3LsQ3rVzaZ`](https://solscan.io/tx/5eLxWPUZCfktaUhxDCkGhmPetRfRWYNUpT642WpXy2QfKtiM7hECyxwm2cs2GFwxVsfP9iwqweaBMx3LsQ3rVzaZ?cluster=devnet) · [`49DLJtbNMDnysYEpCGMdcSUjZGbxbdDBwtGct6yWsFrU8ZBxYRLu5xJBHYbh21feSsHqfpbScrcSNE58EDMtWdrY`](https://solscan.io/tx/49DLJtbNMDnysYEpCGMdcSUjZGbxbdDBwtGct6yWsFrU8ZBxYRLu5xJBHYbh21feSsHqfpbScrcSNE58EDMtWdrY?cluster=devnet) |

### Negative tests — the program refuses what it should refuse

Seven refused transactions across four error codes, each one a guard firing in our own program on devnet: `TooEarly` (21) twice, `PriceBeforeEnd` (22), `PrintNotEarlier` (24) three times, and `NotOpen` (20) once. Four of the seven are on the 2026-12-07 demo ladder 1796614395; the other three are on the deployed build, two of them on the cited ladder 1796704174 and one on ladder 1796704716. Every row is a real transaction with its signature. The pm-AMM refused two more, listed separately below because our program is not invoked in either one.

| Attempt | Result | Transaction |
|---|---|---|
| Resolve before end | `TooEarly` (Custom 21), twice, ladder 1796614395 | [`hKDdzA66fCaaaB9fEpgdZpmTyNjaDdDrefCfCRFsMLJhFcqTGWVHtH2eKmjiXnbxTumfPNn1NwNp5QQVT5DTTaT`](https://solscan.io/tx/hKDdzA66fCaaaB9fEpgdZpmTyNjaDdDrefCfCRFsMLJhFcqTGWVHtH2eKmjiXnbxTumfPNn1NwNp5QQVT5DTTaT?cluster=devnet) · [`3KArr4oVeDXit37DkAyiaYp2fnFQEDvaEdLyG1JHR4VN7Q281JozbPeQiLLnsoic2V8X3GsNTA8urvVgHFzeujoe`](https://solscan.io/tx/3KArr4oVeDXit37DkAyiaYp2fnFQEDvaEdLyG1JHR4VN7Q281JozbPeQiLLnsoic2V8X3GsNTA8urvVgHFzeujoe?cluster=devnet) |
| Record a print before end | `PriceBeforeEnd` (Custom 22), ladder 1796614395 | [`2uqj9skdgMNJ6ccoSsWNg2LXX6CjkyBM8NuJ7dkyV7xZc75r1sXzdLUDjwmzpCR6Zo1squFysm7AeHnAqdCrnot5`](https://solscan.io/tx/2uqj9skdgMNJ6ccoSsWNg2LXX6CjkyBM8NuJ7dkyV7xZc75r1sXzdLUDjwmzpCR6Zo1squFysm7AeHnAqdCrnot5?cluster=devnet) |
| Overwrite the stored print with a later one | `PrintNotEarlier` (Custom 24), stored print unchanged, ladder 1796614395 | [`4EAcknh4mSWFUuopTZqgMVhtwkyXLASjALqhxaZJzy667Gqu4jg4trBm5YfxW1nM3bdVQFMSGBK1h76wUYuVJmS5`](https://solscan.io/tx/4EAcknh4mSWFUuopTZqgMVhtwkyXLASjALqhxaZJzy667Gqu4jg4trBm5YfxW1nM3bdVQFMSGBK1h76wUYuVJmS5?cluster=devnet) |
| Second print attempt once a print is stored, on the deployed build | `PrintNotEarlier` (Custom 24), slot 530704348, ladder 1796704174 | [`4sHa61woQHuxvtPDQwXTRGtuxfVD7Tio1o9adWxTHiwCasuyaWUaFuERJtfg9tMEudJfTWDwG9PMfr3xEfWRXne4`](https://solscan.io/tx/4sHa61woQHuxvtPDQwXTRGtuxfVD7Tio1o9adWxTHiwCasuyaWUaFuERJtfg9tMEudJfTWDwG9PMfr3xEfWRXne4?cluster=devnet) |
| Resolve a round that has already settled | `NotOpen` (Custom 20), slot 530705003, ladder 1796704174 | [`5XA247c5ScTkcPqtzft6vmdv2kdQDYE6P6RF85gba2ouDjqYFP67rpWebVPvuiK2fSEUzn6xZBSr6vn9eG7WUMYm`](https://solscan.io/tx/5XA247c5ScTkcPqtzft6vmdv2kdQDYE6P6RF85gba2ouDjqYFP67rpWebVPvuiK2fSEUzn6xZBSr6vn9eG7WUMYm?cluster=devnet) |
| Second print attempt on the second ladder, on the deployed build | `PrintNotEarlier` (Custom 24), slot 530706599, ladder 1796704716 | [`2bFFXrjZVGSNdHaSUNQjdoZGWFRLvm7ryZpWMuqqzvBVpY3kyLbwZsGFE6aMCxjJF3GAfxats5NUkqLDJVmDKGFu`](https://solscan.io/tx/2bFFXrjZVGSNdHaSUNQjdoZGWFRLvm7ryZpWMuqqzvBVpY3kyLbwZsGFE6aMCxjJF3GAfxats5NUkqLDJVmDKGFu?cluster=devnet) |

#### Refused by the pm-AMM, not by our program

These two transactions never reach the resolver program: a wallet called the pm-AMM's `resolve_market` directly, without the PDA our program requires, and the pm-AMM refused it with its own `Unauthorized` code. They belong in the record because they show the market program refusing a caller that tried to go around the resolver, and they must not be counted as refusals by our program.

| Attempt | Result | Transaction |
|---|---|---|
| Direct pm-AMM resolve by a non-PDA wallet | `Unauthorized` (Custom 6008), before and after end | [`28KvpMqVZqApUbAqGbtxRa135vwuZNeb8JiChbgfSDZvHeu8a3Hf7CtJxLBvEsrXxkRpyhGruHm8zFBWfNxo8iMW`](https://solscan.io/tx/28KvpMqVZqApUbAqGbtxRa135vwuZNeb8JiChbgfSDZvHeu8a3Hf7CtJxLBvEsrXxkRpyhGruHm8zFBWfNxo8iMW?cluster=devnet) · [`37zkQgjkdBMVXDqQc7Lxd7JWrNJZTpWTEu88G3tVK7ChuwtYc98MrknjmYoj4RvreSbDwjSwJzieTWs33ACw1KTS`](https://solscan.io/tx/37zkQgjkdBMVXDqQc7Lxd7JWrNJZTpWTEu88G3tVK7ChuwtYc98MrknjmYoj4RvreSbDwjSwJzieTWs33ACw1KTS?cluster=devnet) |

The proof page prints a counter over the program account's whole signature history, which counts every refused transaction since deploy, most of them one probe loop. What that counter counts, and what it does not, is under [the refusal counter](#the-refusal-counter-and-what-it-counts) in the live-proof section. The evidence is the rows above: two refusals on the cited ladder, each with its slot, its code and its signature.

---

## Traction, derived from chain rather than claimed

Every number here comes from one command, `cd api && npm install && npm run chain:index`, which enumerates the program's own accounts and then traces how each wallet that bought a ticket was funded. Read at finalized slot **530,854,883**, block time 2026-12-08 16:37 UTC, so the block will age.

| What | Count | How it is derived |
|---|---|---|
| Tickets bought | 27 | Ticket PDAs: `getProgramAccounts` on `9Gcq1Fxx…`, data size 242, tag byte 10 |
| Buyer wallets | 11 | distinct `owner` fields across those 27 tickets |
| Rungs in tickets | 108 | 27 tickets × 4. A rung is a position inside a ticket, pointing at one round; several tickets can point at the same round |
| Round PDAs on chain | 50 | Round PDAs, data size 174, tag byte 8, spread across 20 ladders |
| Ladders created | 20 | Ladder PDAs, data size 70, tag byte 9 |
| Prints recorded | 46 | rounds whose stored print is non-zero |
| Rounds settled | 46 | rounds with an outcome and a resolver |
| mUSDC spent, as the tickets report it | 108.000000 | sum of `Ticket.quote_paid` over the 27 tickets, 27 × 4.000000. Ticket-reported, not a measured swap delta |
| pm-AMM fee derived on that spend | 2.160000 | reported spend × `SWAP_FEE_BPS` 200, which is 2% on the USDC leg split 1% creator / 1% protocol DAO. Derived, not measured per trade |

That block is a recorded read at slot 530,854,883 and it will age. The live count, decoded from the program's accounts at request time, is at [jumpback-rho.vercel.app/api/stats](https://jumpback-rho.vercel.app/api/stats).

At that read 46 of the 50 rounds were settled, 46 held a print, and no round was past its end and still open. Nothing on chain expires an open round: the window bounds the print's `publish_time`, not when `record_print` is called, so a round stays open and settles on the earliest in-window print recorded before the window closes, however late that recording happens. What a missed window costs is the easy path: the live push account no longer holds an update from inside it, so someone has to supply a signed update stamped inside the window for that rung. Every rung that was in that state on this deployment has since been closed that way; see the proof page. If none ever is, `resolve` reverts with `NoPrint` (23) and nothing refunds the money.

The precise position, because two true statements sat side by side and read as a contradiction. The program sets no deadline on `record_print`: it bounds the print's `publish_time`, not when the call is made. Reaching a round after its window needs a signed Pyth update stamped inside that window, posted through the Pyth receiver, which takes the VAA rather than raw account bytes. Every rung that was stranded on this deployment has been recovered that way and is settled on chain: the [recovery section of the proof page](https://jumpback-rho.vercel.app/app/proof) carries the runs, their signed updates, their print and resolve transactions and their rung outcomes. The limit is stated there too, and it is real: the recovery needs an outside price source and it is not a refund. It is not something the program can do for itself, which is why `resolve` now refuses to settle before the recording window closes.

An open round cannot settle until an in-window print is recorded for it, and nothing refunds the money.

Settlement does not need us, and it does not expire with the window. Round 17967047161 on ladder 1796704716 recorded a print stamped 1796705052, 21 s after `end`, so its window closed at 1796705631, and the round was resolved 56 minutes later at slot 530720467: YES, print 5952072438 against strike 5896963956, signature `d23pRA8zi3aG4bAxquPZaFE8Yy3za7KiuGARCA5HAt99FtaPWKvzWVvLzFH7P8dVhcaSNGTs5fdvd8iURSeawg5` ([explorer](https://solscan.io/tx/d23pRA8zi3aG4bAxquPZaFE8Yy3za7KiuGARCA5HAt99FtaPWKvzWVvLzFH7P8dVhcaSNGTs5fdvd8iURSeawg5?cluster=devnet)). The resolver was a burner we funded with 0.01 SOL from our deployer one second before it resolved, at slot 530720462, 05:40:12 UTC, so this shows that resolution needs no key of ours and no outcome argument. It is not evidence of an independent resolver, and none exists yet.

The ten buyer wallets, and why each is accounted for:

| Buyer wallet | Tickets | Class | Evidence |
|---|---|---|---|
| `2rmj1bz…` | 10 | team | key held: the demo drip funder and the primary test buyer |
| `7KXHKS…` | 3 | team-funded | funded from `2rmj1bz` with 0.15 SOL before its first purchase, 2026-12-07 21:14 UTC |
| `9nb5V8…` | 3 | team-funded | funded from `2rmj1bz` with 0.02 SOL before its first purchase, 2026-12-08 02:27 UTC |
| `9WoQkZ…` | 2 | team-funded | funded from `2rmj1bz` with 0.05 SOL before its first purchase, 2026-12-07 21:18 UTC |
| `9tYGruzk…` | 1 | team, key not held | created ladder 1796704174 and recorded its print; we do not hold the key |
| `C6qSx7By…` | 1 | team, funnel test | created and funded by us at 2026-12-08 04:40 UTC, one ticket on ladder 1797019200 |
| `HjGpEkRX…` | 1 | team, funnel test | created and funded by us at 2026-12-08 04:42 UTC, one ticket on ladder 1797019200 |
| `2nVmhk9D…` | 1 | our review purchase | ticket [`6wn5DbLm…`](https://solscan.io/account/6wn5DbLmaVK1MJVDeomGVXB8qzYY2hLUxme7GRHUmdCy?cluster=devnet), slot 530776103, 2026-12-08 09:22:51 UTC |
| `5cxQdFcc…` | 1 | our review purchase | ticket [`7Ymdbwq4…`](https://solscan.io/account/7Ymdbwq4ffN7wH9iiBwjXbzYD1LQpLUXNyQK72XfWhvD?cluster=devnet), slot 530779543, 2026-12-08 09:36:35 UTC |
| `A466kyiw…` | 3 | audit purchases by reviewers | tickets [`CrBHHjiH…`](https://solscan.io/account/CrBHHjiHG6R2eakAT5csxUQYSo3KJuqWwXMDejtubbvF?cluster=devnet) at 2026-12-08 09:57:49 UTC, the app's no-wallet path; [`6wULa3cu…`](https://solscan.io/account/6wULa3cu5NcWcM3E6jiu2fBTLndZ2rosC2U9SCXTXR7F?cluster=devnet) at 12:24:02 UTC; [`H6SBqKo9…`](https://solscan.io/account/H6SBqKo9EKoQa9PUz8GVAPPrC7aoj5nR4f13DZ5Nj4HJ?cluster=devnet) at 12:41:23 UTC |

All 10 owner addresses are accounted for, and every one is named in one of two records: [`api/src/team-wallets.json`](api/src/team-wallets.json) for the wallets we operate and the wallets we funded, and [`api/src/audit-purchases.json`](api/src/audit-purchases.json) for the purchases made while testing the live product end to end. Two of the ten we operate, five we funded but did not operate, and three are audit purchases: `2nVmhk9D…` bought ticket `6wn5DbLmaVK1MJVDeomGVXB8qzYY2hLUxme7GRHUmdCy` at 2026-12-08 09:22:51 UTC, `5cxQdFcc…` bought `7Ymdbwq4ffN7wH9iiBwjXbzYD1LQpLUXNyQK72XfWhvD` at 09:36:35 UTC, and `A466kyiw…` bought `CrBHHjiHG6R2eakAT5csxUQYSo3KJuqWwXMDejtubbvF` at 09:57:49 UTC, the last one by a reviewer exercising the app's no-wallet path. That is 26 tickets from 10 wallets, read at finalized slot 530840553, with 0 unclassified and independent users 0: a wallet counts as ours only if one of those two files names it, and anything in neither file is unclassified, never claimed as a user.

One of the ten is ours but we cannot sign for it: `9tYGruzk…` created ladder 1796704174 and recorded its print, and we do not hold that key. It is listed because we operated it, not because we can prove who holds it today, and that row should be read with that caveat.

**Independent users: 0.** That is not an assertion about the world, it is the output of a rule that is written down in [`api/src/team-wallets.json`](api/src/team-wallets.json) and [`api/src/audit-purchases.json`](api/src/audit-purchases.json): a wallet counts as ours only if one of those two files names it, with the funding or purchase evidence that put it there; a wallet funded by the demo drip at the drip amount is a visitor wallet created in a browser; anything else is classed `unknown` and never `independent`. Every wallet that has bought a ticket, created a ladder or supplied liquidity appears on that list, and each entry names the transaction that proves how it was funded. The proof page prints the same counts at page load from the same accounts. Every wallet that has bought a ticket is named in one of those two files, and a wallet the demo drip paid that never bought a ticket is not a user of the product either.

---

## Honest limits — read before trusting the ticket

- **Devnet only.** mUSDC and SOL on devnet have no value. Nothing here is a real-money product, and no mainnet transaction has been sent.
- **The print rule bounds the choice; it does not make the deciding print unique.** `record_print` accepts a print only when `end <= publish_time <= end + 600 s` (`crossing_ok` plus the `MAX_SETTLE_LAG` check in `program/src/lib.rs`), refuses a print stamped at or after the one already stored (`PrintNotEarlier`, Custom 24) and refuses a print past the bound (`PrintTooLate`, Custom 31). Because only a later print is refused, a caller holding an earlier in-window print can still replace the stored one, so within that ten-minute window the choice of which real print sticks belongs to whoever records it. What the rule removes is the ability to invent a price or to reach outside the window. Custom 24 is proven on chain; Custom 31 is exercised by the VM test suite against the deployed binary but has no on-chain signature. Resolution closes the choice as well: once any wallet calls `resolve` the round is settled and `record_print` refuses with `NotOpen` (Custom 20), so the stored print becomes final. A holder of YES therefore still has a reason to record an in-window print that suits them whenever they find one, because `record_print` never reads the clock and the window bounds the print's timestamp, not the caller's timing. What changed on 2026-12-08 15:07 UTC is resolution: `resolve` now refuses with `TooEarly` (21) until `end + 600 s`, so the choice stays open for the whole window and the earliest in-window print recorded before it closes is the one that decides. See `docs/TICKET-EVIDENCE.md` §7.
- **Liquidity is seeded by us.** pm-AMM LPs earn no fee and lose to arbitrage (LVR). Our creator PDA earns the 1% creator share, which offsets part of the seed's loss. Seed sizes are disclosed in the build plan; the fee sweep is built and proven on chain.
- **Every rung opens at the pm-AMM's default parity price, and that is a seeding choice, not a limit of the program.** `initialize_market` takes an `initial_price_bps` argument, but `create_round` in this program passes it 0 (`program/src/lib.rs`), so a ladder opens at four 50/50 markets and a bigger jump is not priced as less likely until someone trades it. Trading is what moves a rung: each one is its own pool, and the app prints the four live quotes with the slot they were read at. Those opening prices are our opening, not a market's discovery.
- **There is no perp leg.** The ticket is the alternative to a perp: a 1× perp long also protects a planned buy, but it needs margin and can be liquidated on a dip. No perp is executed anywhere in this product.
- **The demo run's wallets are ours; the app has since been used by wallets that are not team wallets.** The buyer, the liquidity provider, the deployer and the settler in the recorded lifecycle run are our own devnet burners. Since then the live app has taken purchases from burner wallets the app itself funded through its no-wallet route, and from wallets we funded by hand. Every one of them is named in [`api/src/team-wallets.json`](api/src/team-wallets.json) or [`api/src/audit-purchases.json`](api/src/audit-purchases.json), and none is claimed as a user: independent users 0, at the slot in the traction section above.
- **Demo cycles are short and labelled DEMO.** Real tickets run Monday → Friday 20:00 UTC. The demo ladder ran for minutes with near-spot strikes so the full lifecycle could be shown end to end.
- **The upgrade authority is a single burner key, and we do not hold it** (`BRP1rUzFFc36Y3zDYZqX8niqModUtcTrgpZDmATSxynK`). It was created for the r4 deploy and not retained. The program is upgradeable by whoever holds that key; we cannot upgrade it, move the authority to a multisig, or set it final. Disclosed, not hidden.
- **Settlement needs a print recorded inside a ten-minute window.** The accepted print is one whose `publish_time` falls in `[end, end + 600 s]`; anything later is refused (`PrintTooLate`, Custom 31), and a print stamped at or after the one already stored is refused (`PrintNotEarlier`, Custom 24). The bound limits the choice to real in-window prints; it does not make the deciding print unique, because an earlier in-window print still replaces a later one. The cost is honest: a missed window needs a signed update stamped inside it from somewhere other than the live push account. `record_print` never reads the clock, so the window bounds the print's `publish_time` and not when the call is made: an in-window print can be recorded long after the window closes, but it is only resolved on once the window has closed. What a missed window costs is the easy path. The archiver service saves the raw Pyth update bytes seen inside the window as evidence, and those raw account bytes cannot be posted back, because the Pyth receiver accepts only signed Wormhole updates. So a rung whose window passed settles only if someone can obtain a signed update stamped inside that window. We did that for every stranded rung on this deployment: a keyed historical call to the Hermes-compatible endpoint, base64-encoded, posted through the receiver's `postUpdateAtomic`, six windows and twelve post transactions and twenty-two resolves, all `err: null`. That is an outside price source and not something the program can do for itself, which is why `resolve` now refuses to settle before the window closes. The [proof page's recovery section](https://jumpback-rho.vercel.app/app/proof) carries the earlier runs, their transactions and the method. If no in-window print is ever recorded, the rung never settles, `resolve` reverts with `NoPrint` (23), and there is no void path at either layer.
- **The settlement rule can still be changed by whoever holds that burner.** We cannot change it, because we do not hold the key. What a reader can hold us to is the binary on chain and the source: the ProgramData account hashes to the published build, and `/api/health` re-derives that hash on every call. That is evidence of what is deployed now, not a promise about what stays deployed.
- **The cap is checked against a figure the client supplies.** `pre_usdc_balance` is read by the buyer before the first buy and passed in; the program cannot verify it. The cap therefore protects a buyer who reports what they actually paid.
- **One ladder, one print, by construction of the transaction.** All four rungs settle off the same Pyth print because the four `record_print` calls go in a single transaction: one price and one `publish_time` for the whole ladder, and a transaction is all-or-nothing, so a ladder cannot end up with rungs recorded from different prints. Splitting the recordings across transactions would lose that guarantee, and the program does not enforce it.
- **The payout is four cliffs, not a ratchet.** A rung pays only when the Friday print is strictly above its strike; at +2.9% the ticket pays nothing, and at +3.0% the first rung pays. Each rung is an independent market, and each winning rung is claimed separately.
- **Not tested yet:** leftover lamports stranded in auth PDAs; concurrent tickets; missed-window behaviour if nobody records a print (resolve reverts with `NoPrint`, error 23 — no fallback exists today). See `docs/TICKET-EVIDENCE.md` §7.

---

## Status — acceptance checklist

From `docs/BUILD-PLAN-PAYDAY-TICKET.md` §9. Checked means proven live on devnet with a transaction link; anything else is written as not done.

- [x] **Full lifecycle on devnet, under the rule the deployed build implements.** Ladder 1796704174 ran end to end on the build deployed at slot 530702670 (2026-12-08 04:29:05 UTC), on demo strikes of -200/-100/+100/+300 bps: created at 04:29:35 with `end=1796704525`, four pm-AMM markets created by CPI, four single-leg buys, one ticket, a print recorded at 04:35:46 whose `publish_time` is 17 s after the end, four resolves at 04:36:26-29 (two YES, two NO) and four claims at 04:36:41-54, two paying 1.848646 mUSDC and two paying zero. The refusals on the same build are `PrintNotEarlier` (24, slots 530704348 and 530706599) and `NotOpen` (20, slot 530705003). Signatures: `2j919ZCMQXmUMd7dLg86AXtAYUGZbG1catCJuK4wkECCgkFCAphPJUmFqpGK5PwV6VP6TQYwhCxHbNtjVJ4SwvVV` (ladder), `3YR3TjNfxqQ77qNnYfFDpSAacRQTjMww2qd9X1eePTSyA527qwMc7KoVDovFZRmhrY4c3x937xVbpvJcQmQHes6s` (print), `GeNrhKVCHFoLYKkPZMZyvgbGDLWkMWWqPeEqgV3KvMpbfuKyUJgceubV6f8Qh4VqfRoFcqweHMQsFLmuB3FFzPq` / `3Y5X5sPpVenzbZrQ2Uiytgj2dwCSvmWyQqKRh6r9Vz5tuj6ob8V5ntRQJGe4yAnQgzMv5je6sATL2VHtzfi5D8Uu` / `2YHtECjZWuA1CCS4WdeNCmLeHR4LUNCmCQv7uGWj8P9FakrRTYa2sQtQ3k6Zq9zky1DDvvAD5Pg5pAbvWSLm85qS` / `22Apyr4DBEZUwZe9tUjKM9nyQqsYCB1KAoRQAiHzy2rNw4rTCTpywfqE1ubss2ks68t4KwRVDDNm835vUVYqt4N6` (resolves), `89Mjwpkk5dnRj2PHetDtHmHNB1MvCnf3VP5YYRndysENBVmboeneXnkNyewZQKLHbbL6dxWhR3qmXeKAviHTpqZ` / `548LfLQJATvcp33bqy12qv93B21kNKkkzVTY6Gsw7HZ7jRGT9RFjJowmgSTwnANhEih6rNmrmUdTV6DUQqE1ZEjB` / `qwXcNmtNhBcBRFnD7hz2McFyL52SyUgPcx4o6J9fQLDSvZTLKmwMFiYdffJzHTf12Z6NTNAYnRzfT9H5vLNjpGE` / `5oAmKfRMiTg4e82vzSnP3VgDLtgg8L4oJ9QnF743tWjxywaEGiP9YwhuVKfxHY5YkCck9k6KAYALmzQMF7b7E6AY` (claims). The 2026-12-07 lifecycle settled under the rule the upgrade replaced; it stays in `docs/TICKET-EVIDENCE.md` as history, not as evidence for this box.
- [x] **The print rule is implemented, with a refused-later-print test on chain.** A print stamped at or after the one already stored is refused (Custom 24, `4EAcknh4mSWFUuopTZqgMVhtwkyXLASjALqhxaZJzy667Gqu4jg4trBm5YfxW1nM3bdVQFMSGBK1h76wUYuVJmS5`, slot 530330523) and the stored print did not move: 1796614826 before and after. That is the limit of it: an earlier in-window print would replace it, so the box does not claim a unique deciding print. A print before the end is refused on chain as well, with `PriceBeforeEnd` (Custom 22, `2uqj9skdgMNJ6ccoSsWNg2LXX6CjkyBM8NuJ7dkyV7xZc75r1sXzdLUDjwmzpCR6Zo1squFysm7AeHnAqdCrnot5`, slot 530328841). The out-of-window refusal (`PrintTooLate`, Custom 31) is exercised by the VM test suite against the deployed binary; this repo holds no on-chain signature for it, and none is claimed. `PrintNotCrossing` (Custom 27) is declared in the error enum but unreachable: `crossing_ok` is `publish_time >= end`, and the `PriceBeforeEnd` check above it fires first, so 27 can never be the error a caller sees on the deployed build. The account's history does hold 2,433 `PrintNotCrossing` refusals, all at slots below the upgrade (highest 530494088, against upgrade slot 530702670), from the build the upgrade replaced.
- [x] `max_cost` slippage guard, proven: a ticket whose cap is too low reverts with Custom 28, and one with too few tokens reverts with Custom 29.
- [x] Creator-fee sweep proven on chain, once: 10,000 raw mUSDC swept to the creator by a PDA-signed instruction on rung 1 (`3pDhaMn9QNR6gmhd31qxpT1eUjjsg6aYq8sQsL7aJgpgK2AUH6fH9gAPNdyKBmPWqP2vYWTyS4f7NFJSg17raSET`, slot 530474904, `err: null`). That was before the 2026-12-08 04:29 UTC upgrade, so it is not re-proven on the current build, and the fees accrued on rungs 2-4 have not been swept.
- [x] A real-strike Friday ladder open: ladder 1797019200, +3/+6/+9/+12%, ends Fri 2026-12-11 20:00 UTC. Its rungs are quoted live by the app. Every wallet that has bought is ours and the roles are listed in this repo.
- [~] Public site live at https://jumpback-rho.vercel.app, reading SOL/USD and the four pm-AMM markets from devnet RPC in the browser, with the wallet path wired. A dedicated `/verify` page is in progress. The proof page counts tickets and ladders from the program's own accounts and states the settle rule; the transaction-by-transaction record is in `docs/TICKET-EVIDENCE.md`, not on the page.
- [x] Upgrade authority disclosed: it is a single devnet key (BRP1rUzF…), stated plainly here rather than moved to a multisig.
- [ ] **No competing entry is named anywhere in this repo's current tree.** One deleted internal note, still reachable in the history a clone fetches, names another entrant and records that it was ineligible; the other third parties the history names are a judging organisation, third-party program ids and an RPC provider. None of those files is in the tree and the history was not rewritten, so the box stays unticked until it is, which is a force-push and has not been done.
- [x] No secrets in this repo.
- [x] Every limit in the section above is stated here.

---

## Repo map

```
jumpback/
├── README.md                 # this file: the product, the proof, the limits
├── package.json              # root scripts only: `npm run verify:chain`
├── program/                  # the resolver program (Rust, SBPF v3, devnet only)
│   ├── src/lib.rs            # create_ladder / create_round / record_print / resolve
│   └── tests/                # LiteSVM tests against the binaries deployed on devnet
├── web/                      # the app and the landing page (Vite + TypeScript), deployed
│   ├── src/chain/            # pm-AMM quote, swap and ticket builders, RPC reads
│   ├── src/ui/               # the purchase flow, the wallet path, the guards
│   ├── src/routes/           # the app's screens
│   ├── src/landing/          # the landing page's live writer
│   ├── src/public/           # the recorded capture the app ships, and the traction snapshot
│   └── scripts/              # build steps, including the landing hook checker
├── api/                      # the API (Express): receipts index, ladder state, /verify data
│   ├── src/                  # server, RPC reads, account decoders, quote math, seed
│   ├── snapshot.json         # the recorded devnet capture the verifier checks against
│   ├── scripts/verify-chain.mjs   # the keyless verifier below
│   └── README.md             # what the service serves and how to run it
├── crank/                    # the settlement crank: records the print and resolves (service.mjs)
├── archiver/                 # stores the Pyth update bytes seen inside the settle window, as evidence
├── keeper/                   # the settlement keeper: specification and runbook, not deployed
├── .github/workflows/        # program-build.yml: builds the program, runs its tests, deploys nothing
└── docs/
    ├── BUILD-PLAN-PAYDAY-TICKET.md   # the product spec, the pricing model and the build order
    ├── TICKET-EVIDENCE.md            # every devnet transaction, re-fetched
    ├── RISK.md                       # the risks, each tied to the mechanism that creates it
    └── WHAT-IS-NEW.md                # what was written here, and what was not
```

## Build and test

The program deploys on devnet only, SBPF v3 (SIMD-0500 rejects v0/v1/v2). What actually worked for the deployed build:

- Agave CLI 4.3.2 + `cargo-build-sbf` 4.4.0, `--skip-tools-install`
- Build: `cargo build-sbf --arch v3` (from `program/`)
- Host unit tests: `cargo test` (checks the serialized `Round`/`Ladder` sizes and strike math)
- Program tests in a VM: `cd program/tests && npm install && npm test` (15 tests that run the resolver program in LiteSVM against the binaries deployed on devnet, pinned by sha256, so the print-window refusals (`PriceBeforeEnd` 22, `PrintNotEarlier` 24, `PrintTooLate` 31), `MaxCostExceeded` (28) and `NotOpen` (20) are exercised against the deployed binary rather than only in unit tests. About 1.5 s; the first run fetches roughly 2.9 MB of program bytes, so it needs network once. CI runs them on every push that touches `program/`.)
- Deploy/upgrade: `solana program deploy --program-id 9Gcq1FxxE4sPwL3E4cZJtw5Djq28t9wPuC5RitQYyYpa --upgrade-authority <deployer-keypair> program/target/deploy/resolver.so --url devnet`
- pm-AMM compute, measured rather than estimated. The demo run's two buy transactions consumed 911,693 CU and 912,644 CU, two swaps each, about 456k per swap (`docs/TICKET-EVIDENCE.md` §5, re-fetched with `getTransaction`). The app's own swaps measure 698k-751k CU each, which is why it sends one swap per transaction: two of those exceed the 1.4M cap and the purchase aborted on the second. Markets need at least 300 s duration.

## Demo

- App: https://jumpback-rho.vercel.app/app
- Landing page: https://jumpback-rho.vercel.app

**The two-minute judge path.**

1. Open the app. No wallet, no account, no sign-up: the page reads SOL/USD from the Pyth feed and the four pm-AMM markets from devnet RPC and prints them, with the time of the read stamped under the card.
2. Read the ticket card: four strikes at +3, +6, +9 and +12 percent over the ladder's opening print, each rung paying $1.00 if it clears, the $4.00 ticket price, and the $4.05 cap the app will not sign past.
3. Look at the buy control. It stays disabled while the live quote and the app's cap disagree, and the card says why in one sentence. A disabled control with a stated reason is the product working, not a broken button.
4. Open `/app/proof`: it counts tickets and ladders from the program's own accounts at page load, lists the three program addresses with explorer links, states the settle rule, and prints its two recorded measurements with the method and the date beside them. The recorded devnet run itself — the ladder, the print, and every create, buy, resolve and claim transaction — is in [`docs/TICKET-EVIDENCE.md`](docs/TICKET-EVIDENCE.md), and step 5 re-checks it against devnet RPC without a wallet.
5. Re-derive the whole thing yourself: `cd api && npm install && npm run verify:chain` prints PASS or FAIL for every check with no wallet and no API key, and replays the cited ladder's lifecycle transaction by transaction.
6. To sign a purchase, connect a devnet wallet (Phantom, network set to Devnet). Devnet mUSDC comes from a faucet. The app never asks for a seed phrase or a private key, and nothing in it can move mainnet funds.

**Walkthrough video: pending.** This line will carry the link to the two-minute demo as soon as it is filmed.

## Verify it yourself, no wallet and no API key

One command re-derives the claims in this repo from devnet RPC and replays the cited ladder's whole lifecycle, and prints PASS or FAIL for each check. It needs Node 20 and one `npm install` in `api/`, because the verifier uses the API's own chain reader; no keypair, no API key, no account, no sign-up.

```bash
cd api && npm install && npm run verify:chain
```

What it checks:

- the binary on chain hashes to the build published above: sha256 of the ProgramData ELF, 113,168 bytes, the loader's last-deploy slot, the upgrade authority, and the upgrade transaction in that slot with `err: null`
- every ladder, round and ticket account decodes to its layout, every resolved round carries a print inside `[end, end + 600]` and an outcome equal to `print > strike`, and every ticket names four markets of rounds on its own ladder and paid no more than the cap it was signed with
- ladder 1796704174 end to end: four Round PDAs on chain, each round's print transaction, the print's `publish_time` inside the window, each outcome against that print, a claim transaction for every settled round, and each claim paying exactly the `tokens_per_rung` the Ticket PDA recorded, 0 on a losing rung
- the two refusals on that ladder: exactly two, Custom 24 (`PrintNotEarlier`) after the print that was stored, and Custom 20 (`NotOpen`) after the round had settled

Exit code is 0 only when every claim holds, so it drops straight into CI. `SOLANA_RPC_URL` overrides the endpoint; a mainnet URL is refused outright, because this repo is devnet only. Last run at 2026-12-08 07:23 EET from a clone of `origin/main`: 24 checks, 24 PASS, 0 FAIL, exit 0.

## Docs

- [`docs/BUILD-PLAN-PAYDAY-TICKET.md`](docs/BUILD-PLAN-PAYDAY-TICKET.md) — product spec, pricing model, demo script, acceptance checklist
- [`docs/TICKET-EVIDENCE.md`](docs/TICKET-EVIDENCE.md) — every devnet transaction, re-fetched with `getTransaction`, and which of them prove the current build
- [`docs/WHAT-IS-NEW.md`](docs/WHAT-IS-NEW.md) — what was written for this entry, and what was not
- [`docs/RISK.md`](docs/RISK.md) — a draft risk disclosure and terms sketch, marked as the draft it is
