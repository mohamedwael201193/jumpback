# BUILD PLAN — Payday Ticket (hand-off to the build agent)

Deadline: submissions close Tue 2026-12-08 21:00 UTC. The target is to publish at least 12 h before the close.
Scope: devnet only. Never send a mainnet transaction.
Rules carried from the user (do not break them):
- Never print or commit any seed or secret.
- No fake data, mocks or simulations presented as real. Anything not tested live is written as NOT TESTED.
- No competitor names in any code, commit, doc, UI or submission text.
- Nothing is published to GitHub without the user's explicit OK.
- The user files the submission himself.

---

## 1. The decision and why (read first)

The idea is **the Payday Ticket**. It merges our Payday line with Weekback's ticket form. Here is why it won over both parents:

- **Two blind sentence picks with fresh readers** (Payday, Weekback and control sentences in random orders): `r6/pick-orders.json`; tallies are in this section.
  - **Round 1 (5 readers):**
    - Weekback's commute sentence hit hardest for 5 of 5 readers.
    - Weekback's $3.20 ticket was the one readers would pay for, 3 of 5.
    - Payday's "It always pumps right before payday" was trusted least by 5 of 5 readers.
  - **Round 2 (5 readers, with the new sentence added):**
    - The Payday Ticket sentence hit hardest for 3 of 5. The commute fell to 1 of 5.
    - The ticket with dollar numbers was still the one readers would pay for.
  - **Lessons:**
    - Lead with a pain that is the payout.
    - Print dollar numbers.
    - Make "no form, the proof is public" the hook.
    - Never claim a market pattern.
- **The audit** (`r6/AUDIT-WEEKBACK-PAYDAY.md`) found three problems:
  - The commute leg has no trust-free oracle; only a trusted committee could settle it.
  - The weekly-shop payout (SOL holding its price) is not causally linked to shop prices.
  - Weekback's $6 full-path bonus is unfunded: $3.20 = 4 × $0.80, and the book loses about $0.14 per ticket at q = 0.7.
- **Facts** (checked against the venue's own pages; the internal notes file that carried other entries' names is not published):
  - The official judging question is "could this be a real product that people will actually use?"
  - The criteria are traction, why pm-AMM, narrative, depth of pm-AMM integration, product today and standalone potential.
  - Per-judge "loves" and "bans" in earlier files are our own guesses, not judge statements.

**The Payday Ticket fixes every one of those:**
- The payout **is** the pain. If SOL jumps before payday, you get paid the jump.
- It settles on Pyth with a keyless program PDA, with no committee and no team key. This is proven live (§4).
- Every rung is a plain binary on the official pm-AMM, bought **by the user's own wallet**. There is no vault trading with itself and no unfunded bonus.

## 2. The product in one breath

**Lead sentence** (use it verbatim on the landing page and in the submission):
> Your pay lands Friday but SOL can jump before then: four dollars buys four rungs of this week's ladder, 23.46 back if the Friday print clears all four, and nothing if it clears none. The app will not sign a purchase above its cap.

**Second face** (the other side of the same markets, for holders):
> Planning to sell some SOL into a pump anyway? Get paid now for the jump you'd sell into.

**How it works:**
- **Who uses it:** someone who buys SOL from each paycheck and fears the price runs up before the money arrives.
- **What they buy on Monday:** a ticket for a planned buy (e.g. $100). The ticket is 4 rungs of YES tokens on a weekly ladder of official pm-AMM binaries:
  "SOL/USD ≥ S0 × 1.03 / 1.06 / 1.09 / 1.12 at Friday 20:00 UTC". S0 is one Pyth print captured on-chain when the ladder opens.
- **What each rung pays:** $1 per YES token. A $4.00 ticket buys one dollar's worth on each rung; measured on the open ladder at 06:05 UTC on 8 December 2026 that was 2.9173 / 4.2071 / 6.3566 / 9.9797 YES, 23.4606 in total.
- **Payout shape:** four cliffs above Monday's opening print (+3%, +6%, +9%, +12%). A rung pays only if the Friday print is strictly above its strike, so +2.9% pays nothing and a print exactly on a strike settles NO.
- **If SOL does not jump or falls:** the ticket pays $0, and the user buys cheaper on Friday. This is the honest hedge: the user's real exposure is a planned buy, and the ticket only pays when that exposure hurts.
- **Price:** quoted live from the pm-AMM pools before signing.
  - Fair cost at 7 days is about **2.4% of the planned buy at 60% vol and about 2.9% at 75% vol**, plus the 2% pm-AMM fee on the USDC spent (≈ +0.05% of planned). Source: `scratchpad/shield.py`, reproduced in §7.
  - Never hard-code "$2.40". Show the live quote and use $2.40 only as the worked example, labelled as an example.
- **Worst case:** the ticket price. There is no liquidation, deposit, debt or margin.
- **Settlement:** after Friday 20:00 anyone can press "Settle". The program reads Pyth on-chain and resolves each rung through CPI, signed by a keyless PDA. The user taps "Collect" (one tap per ticket, rungs batched 2 per tx).
- **Every week is a new ladder,** with an "auto-repeat next Monday" toggle. It is shown as a reminder only, unless a real recurring mechanism is built.

## 3. Why it should take first place (head-to-head edges that are TRUE for this build)

Use these only after verifying each on the live build.

| What judges ask | Payday Ticket | Common shape in the field |
|---|---|---|
| Real product people use? | Payday buyers: a weekly, recurring, non-expert habit. The pain is the payout. | Trader tools, sports bets, up/down games, dashboards |
| Why pm-AMM? | Every rung is an official pm-AMM market. Users swap themselves; L_eff·√(T−t) prices the weekly time decay. Remove the pm-AMM and there is no ticket. | Forks or re-implementations of the curve, or pm-AMM as a side leg |
| Depth of integration | Our program creates the markets through CPI with a keyless PDA authority and resolves them through CPI from Pyth. Users buy 2 rungs per tx and claim through pm-AMM. | Team-key resolution, keeper bots |
| Trust | No key can pick an outcome: a direct resolve by any wallet reverts (6008, proven). Settlement uses the unique first Pyth print after end. Resolve before end reverts. | One keeper or relay key settles everything |
| Product today | One page; look without a wallet; ticket → 2 approvals → settle → collect, live on devnet with receipts. | Missing front doors, dead links, simulated legs |
| Narrative | One sentence with the worst case printed in it, beating the field's slogan control in a blind pick. | Slogans with no price or worst case |
| Two-sided by design | Payday buyers take YES; holders who'd sell into a pump take NO. | One-sided pools seeded and traded by the team |

**Honest limits to state in the submission (do not hide):**
- **Liquidity is seeded by us.** pm-AMM LPs earn no fee and lose to LVR. Our creator PDA earns the 1% creator share, which offsets part of the seed's LVR. Seed sizes are disclosed.
- **There is no perp leg.** The ticket is the alternative to a perp: a 1× perp long also protects a planned buy, but it needs margin and can be liquidated on a dip. Show that as a labelled comparison panel. Never imply that a perp is executed.
- **On devnet:** mUSDC and SOL have no value, and demo cycles are short (at least 302 s). Label them as demo settings.
- **The step payout is approximate.** Show the exact payout table, not "pays the difference".

## 4. What is already LIVE (re-verified by RPC; cite in the submission)

### Keyless resolver program
- Program `9Gcq1FxxE4sPwL3E4cZJtw5Djq28t9wPuC5RitQYyYpa`, upgraded in place. Source is `fresh-round/r6/resolver/src/lib.rs`.
- The live `.so` sha256 is `651f5a23fd4848e94ecd40ece8b1e26759e32119f32da469427d6ba277c67e23` (111,472 B of ELF; the ProgramData account is 111,517 B), upgrade tx `38czjBr…`, slot 530,702,670 (2026-12-08 04:29:05 UTC), read from devnet at RPC slot 530,712,540. `3d543a8a…` (110,904 B) and `8283d69d…` (96,416 B) are superseded.
- The upgrade authority is a burner. This must change; see §6 step 7.

**Instructions live today:**
- `create_ladder (3)` stores one Pyth S0 and end time.
- `create_round (0)` takes a signed bps offset. It computes the strike on-chain and creates the official pm-AMM market by CPI, with the authority PDA as signer.
- `record_print (2)` is permissionless. It accepts a print whose `publish_time` falls in `[end, end + 600 s]`, refuses one before the end (`PriceBeforeEnd`, Custom 22, proven on chain) and one past the bound (`PrintTooLate`, Custom 31), and is write-once-earliest: once a print is stored, a later one is refused (`PrintNotEarlier`, Custom 24, proven on chain). It checks confidence <= 1%. If no print inside the window is ever recorded, nothing can settle and there is no void path.
- `resolve (1)` is permissionless and has no outcome argument.

### Ladder run, 2026-12-07
39 signatures, re-fetched by the coordinator. Every success has err null, and every failure is an intended negative test. Full list: `fresh-round/r6/TICKET-EVIDENCE.md`.
- 4 markets created (`InitializeMarket` × 4) and seeded (`DepositLiquidity` × 4).
- **Buyer swaps:** the buyer bought 2 rungs per tx: `2yPDLmexbP…` (911,693 CU) and `3FveYQ1aSX…` (912,644 CU).
- **Resolves:**
  - `258v5Tg5kc…` → Yes
  - `4raKhUDTyG…` → Yes
  - `4Lsb8xQNTW…` → No
  - `3L4cfGS6FT…` → No
- **Claims:** `59BMnTp6y2…`, `4TUYbWryRA…`, `5eLxWPUZCf…`, `49DLJtbNMD…`. The buyer was paid +1.707340 and +1.707574 mUSDC on the landed rungs.
- **Negative tests:**

  | Attempt | Result | Tx |
  |---|---|---|
  | Resolve before end | Custom 21 | `3KArr4oVeD…`, `hKDdzA66fC…` |
  | record_print before end | Custom 22 | `2uqj9skdgM…` |
  | Newer print cannot overwrite the stored earliest | Custom 24 | `4EAcknh4mS…` |
  | Direct pm-AMM resolve by a non-PDA wallet | 6008 Unauthorized | `28KvpMqVZq…`, `37zkQgjkdB…` |

- The demo strikes were −20/−10/+10/+300 bps around spot, labelled DEMO.

### Earlier proofs you may reuse (own work)
- **Layaway program** `3F4j1P4R4SvfwzveQjA7dz7D5obN1eQTvz5dZUBrC1K7` (`fresh-round/layaway/EVIDENCE.md`):
  - pm-AMM swap and reservation in one tx;
  - claim via CPI signed by the vault PDA;
  - admission revert.
- **First PDA-authority spike** (`fresh-round/r4/SPIKE-EVIDENCE.md`): resolve `4tnoPyNbwQ…`.

## 5. What must be fixed or built (the gaps, exactly)

1. **Unique-print settlement (the last trust hole).**
   - **The hole:** today a cranker could wait and record a later post-end print.
   - **Fix:** read the Pyth push account's previous-timestamp field (legacy price account `prev_timestamp`; verify the offset against the account layout) and accept a print only if `prev_timestamp < end ≤ publish_time`. That print is the unique first print after end.
   - **Fallback (no void exists on official binaries):** if no such print is recorded before `end + 600 s`, accept the earliest recorded print after end. Disclose this rule in the UI.
   - **Tests:** a later print is refused while the unique print is recordable; the fallback path works after timeout.
2. **Ticket account (receipts and one-tap UX).**
   - A `Ticket` PDA (owner, ladder, planned_amount, tokens_per_rung, rung market keys, quote paid, created_at) is written in the buy tx.
   - No custody change: tokens stay in the user's ATAs. The ticket is a receipt and index only.
   - Optional `max_cost` slippage guard: revert if the actual USDC spent exceeds the quoted maximum.
3. **Buy path.**
   - Two txs of 2 swaps each (proven ~0.91M CU). Use an ALT if size requires.
   - Quote = sum of the pm-AMM's quoted cost for n tokens on each rung, read live from pool state just before signing.
   - Show "max you pay" and enforce it on-chain through the slippage guard.
4. **Settle and collect path.**
   - "Settle" = `record_print` + `resolve` for all 4 rungs, which anyone can send.
   - "Collect" = `claim_winnings` on landed rungs, 2 per tx.
   - The UI shows receipt rows: rung, strike, print, publish_time, outcome, tx link.
5. **Weekly ladder operator.**
   - A permissionless `create_ladder` + 4 × `create_round` on Monday, with seed liquidity from a disclosed treasury wallet.
   - Document who seeds, how much, and that the creator fee goes to the authority PDA's ATA.
   - Build `sweep_creator_fee` (PDA-signed, to a disclosed treasury). NOT TESTED today.
6. **Holder face (NO side).**
   - The same ladder, buying NO on chosen rungs, with copy: "get paid now for a jump you'd sell into".
   - No new program logic.
7. **Authority.**
   - Move the program's upgrade authority from the burner to a named 2-of-3 multisig (Squads on devnet, if available), or set it final after the demo is recorded.
   - Disclose which one in the submission. Never leave a single burner key undisclosed.
8. **Front end.**
   - Stack: React 18 + Vite + TypeScript + Tailwind, framer-motion, react-query, zod, vitest. No Next.js.
   - **Pages:**
     - `/`: lead sentence, live quote, worst-case box ABOVE the buy button, payout table, last week's receipts. No wallet needed to look.
     - `/ticket/:id`: rungs, live odds, settle and collect buttons, receipts.
     - `/verify`: recomputes, client-side from RPC, the program hash, the PDAs, each resolve's print versus strike and each claim amount.
     - `/how`: the math, limits and comparison panel versus a 1× perp, labelled as a comparison.
   - Every button sends a real tx or is hidden with a plain reason.
   - Labels:
     - The worked $2.40 example is labelled "example at today's quote".
     - Demo strikes and short cycles are labelled DEMO.

## 6. Build order (no time pressure on quality — finish each before the next)

1. Unique-print fix + tests on devnet (§5.1). Re-run the 4-rung lifecycle with the fix, re-fetch every sig, and write `EVIDENCE.md`.
2. Ticket PDA + `max_cost` guard (§5.2–5.3), plus a negative test where `max_cost` is exceeded and the tx reverts.
3. `sweep_creator_fee` + seed disclosure (§5.5). Prove one sweep live.
4. Front end against the live program (§5.8). No mocks on money paths.
5. **Real-strike week.** Open a ladder with the REAL offsets (+3/+6/+9/+12%) and a real Friday 20:00 UTC end. Leave it running so that judges see a live, unresolved, real-parameter ticket.
   - The fast DEMO ladder (≥ 302 s, near-spot offsets) is the clickable proof of the full lifecycle.
   - At least 3 different wallets buy tickets; at least one wallet buys twice; one holder wallet buys NO.
   - These are our own test wallets. Label them as team test wallets and never present them as users.
6. `/verify` page + deployed JSON: program hash, PDAs, CU table, all tx links, solvency assertions (sum of claims ≤ pool payouts, every escrow at zero).
7. Authority move (§5.7).
8. Demo video and submission text, prepared for the user to file himself.

## 7. Numbers (reproducible)
Pricing assumes zero rates and a driftless lognormal. Each rung pays `step` per $1 planned. 4 rungs, 7 days:

| Vol | Rungs | Fair cost (% of planned buy) | Plus fee |
|---|---|---|---|
| 60% | +3 / 6 / 9 / 12% | 2.38% | 2.43% |
| 75% | +3 / 6 / 9 / 12% | 2.86% | 2.92% |
| 60% | +2.5 / 5 / 7.5 / 10% | 2.33% | — |
| 75% | +2.5 / 5 / 7.5 / 10% | 2.70% | — |

- The rung probabilities at 75% vol are 0.368, 0.270, 0.189 and 0.127.
- The live quote comes from the pm-AMM pool, not from this model. The model is for the `/how` page only, labelled as a model.

## 8. The 2-minute demo script
| Time | Step |
|---|---|
| 0:00 | Landing page, no wallet: the lead sentence, the live quote for a $100 planned buy, the worst-case box. |
| 0:15 | Payout table: the four rungs, what a dollar buys on each, and the total if all four clear. |
| 0:25 | Connect. Approve the buy: one swap per rung, six transactions, then the ticket receipt with tx links. |
| 0:50 | Open the DEMO ladder that ended a minute ago. A different wallet presses Settle: the Pyth print and outcome per rung show up, with tx links. |
| 1:10 | Collect: mUSDC lands. The receipt row shows strike vs print. |
| 1:25 | Trust: a direct resolve by a team wallet reverts (6008, tx link). A newer print cannot overwrite the first (tx link). |
| 1:40 | `/verify`: program hash and every number recomputed in the browser. |
| 1:50 | The live real-strike ticket for this Friday, still open. The holder face (NO side). |
| 2:00 | Close on: "Your pay lands Friday. The jump doesn't get to win." |

## 9. Acceptance checklist (all must be true and linked before filing)
- [ ] The unique-print rule is live, with a refused-later-print test tx and a fallback test.
- [ ] Full lifecycle: create ladder → 2 buy txs → settle by a stranger → collect. All sigs re-fetched with err null, except the intended negatives.
- [ ] `max_cost` revert proven.
- [ ] Creator-fee sweep proven.
- [ ] A real-strike Friday ladder is open, with at least 3 team test wallets labelled as such.
- [ ] The site is live on a public URL, with every button real and `/verify` recomputing from RPC.
- [ ] Upgrade authority is a multisig or final, disclosed.
- [ ] No competitor names anywhere in the repo, site or submission. No secrets in the repo.
- [ ] Every limit in §3 is stated on `/how` and in the submission.
