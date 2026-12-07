# Strict audit: Weekback (Round 12 synthesis) and Payday v3 brief

Date: 2026-12-07. Devnet only. Read-only RPC (https://api.devnet.solana.com). No transactions sent. No secrets read or printed.

Status key: LIVE = executed on devnet with a full signature or program evidence that was re-checked here; PARTIAL = some piece exists or was measured, but the claim as stated is not shown; NOT BUILT = no artifact found.

---

## 1. On-chain facts re-checked by RPC

| Item | Address | Result |
|---|---|---|
| Composer (claimed Weekback base) | BbQavjsPjByYmBTiCnaAgYDNrmAc8pVPRRNMJ15BPDaz | exists, executable, BPFLoaderUpgradeable. Upgrade authority CpTxsgPj... |
| Backstop | EPQ24mQGioigLt4fcMZJtDgKrUGirt8rWQrHS3CDPSeR | exists, executable. Upgrade authority CpTxsgPj... (same as composer and C1) |
| C1 "no liquidate" | 9CnKF1rDdfQ1cJZ6xB7GX5x4wKaL3b7eqojHPjWshitA | exists, executable. Upgrade authority CpTxsgPj... |
| Weekback market | 8eD7wm98bNgG7e3omdD3tDa1Gg81VW4kTW7gP89LG5bt | exists, owner = official pm-AMM GV1FMGHR..., 443 bytes |
| Official pm-AMM | GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y | exists, executable, upgrade authority ETGKSFc7... (single key, not checked for multisig) |
| Payday resolver spike | 9Gcq1FxxE4sPwL3E4cZJtw5Djq28t9wPuC5RitQYyYpa | exists, executable. Upgrade authority BRP1rUzF... (a burner per SPIKE-EVIDENCE.md, so NOT immutable) |
| Payday resolver market | 6Srvj2JdAsPyLpxpwsdKQe5hG7tKQGEBib7mt9maN8x | exists, owner = official pm-AMM |
| Payday v2 core | 3F4j1P4R4SvfwzveQjA7dz7D5obN1eQTvz5dZUBrC1K7 | exists, executable. Upgrade authority KtPiPDD7... |
| Resolver tx 4tnoPyNb...Xcksx9 (full sig from SPIKE-EVIDENCE.md) | slot 530217273 | err = null. Logs: "Market 1796587256 resolved: winning_side=Yes", "resolved outcome=1" |

Program binary scan (ELF strings in the programData account):
- C1: 0 hits for "liquidat". 3 hits for "void". 13 for "pyth".
- Backstop: 0 "liquidat". 1 "void".
- Composer: 0 "liquidat". 8 "resolve".
- Payday v2 core: 0 "liquidat".
- Official pm-AMM: 0 "liquidat". 8 "void". 27 "resolve".

Reading: "no liquidate" is consistent with the binaries. It is a string scan only, not an instruction-table check. A strict judge would want the IDL or instruction list.

Other programs checked:
- Phoenix DEX PhoeNiXZ8ByJGLkxNfZRnkUfjvmuYqLR89jjFHGqdXY: EXISTS on devnet (executable). This is the spot CLOB program, per the search results below. The perps program was not confirmed.
- Helius-listed "beta Phoenix perps" phDEVv4w6BcfkLrLNeXr8HhhgQxnxziVGXpGPcaadMf: NOT FOUND on devnet.
- Drift dRiftyHA39MWEi3m9aunc5MzRF1JYuBsbn6VPcn33UH: EXISTS on devnet (executable). Drift state PDA 5zpq7DvB... (seed "drift_state") exists, 992 bytes. SOL-PERP market account and its oracle price were NOT parsed, so the live price is UNVERIFIED.

Not verified because the full signature is missing from the workspace:
- Weekback Round 11 txs 3Ukq9uZz..., 4VMoMp5Y..., 3eWfaDcc..., 4QfDig..., 4S7Hc2oN... and slots 530294076, 530263657. A search of the D:\route\solana tree (timed out at 60 s, so partial) did not find full signatures. Treated as UNVERIFIED.
- The 1,284,383 and 1,284,312 CU two-leg buys: no signatures cited.
- Book 8 backstop numbers: arithmetic checks out (64,380,000 + 55,020,000 = 119,400,000), but no signature is cited.

---

## 2. Part A: Weekback claims

### "What the program guarantees on-chain"

| Claim | Status | Evidence and gap |
|---|---|---|
| No liquidation by absence | PARTIAL | C1 program exists and its ELF has no "liquidat" string. The combined Weekback program is not deployed. The claim is about a program that does not yet exist as a product. |
| Atomic hedge, 2 legs per tx | PARTIAL | Compute ceiling claimed (1.28M CU for 2 legs, 4-leg fails at 1.4M). No signature cited. The composer's place-to-resolve-to-claim flow never completed (synthesis line 209: last log stage-start j1-place, then stage-fatal). So "atomic pair through the composer" is NOT LIVE. |
| Proof gate (fresh, conf ≤ 100 bps, named feed) | PARTIAL | "F3 guard 5 of 5" claimed, no tx. Logic not in any file I checked. |
| Committee attestation | NOT BUILT | The file itself says "a design, not a proof". |
| Capped loss, Book 8 rescue | PARTIAL | Arithmetic exact, no signature. Also: "max loss per book $6.368" contradicts the "$3.20 is the most you can lose" line. Two different loss caps are stated. |
| Void refunds in full | PARTIAL | Backstop void was live in Book 6 (signature truncated). The official pm-AMM has no callable void (synthesis line 88). Weekback's own void program is NOT BUILT. |

### "The 2-minute demo"

| Step | Status |
|---|---|
| Landing page with this week's ticket and worst-case box | NOT BUILT (build step 4 not started) |
| Last week's settled ticket with receipt rows | NOT BUILT (no ticket has ever settled) |
| Connect, approve pair one, approve pair two | PARTIAL (two-leg atomic not shown through composer) |
| Claim a landed $1 leg | NOT BUILT for Weekback. An official-market claim exists (1.550993 mUSDC, signature truncated) |
| Void row, refunded in full | PARTIAL (backstop void, truncated signature) |
| "No liquidate instruction" shown in instruction list | PARTIAL (binary string check only) |
| Ticket resolves with Pyth $60.58 vs $60, YES | PARTIAL (official market, truncated signature, not re-fetchable) |
| Ten resolves, ten claims, 105.879992 mUSDC | PARTIAL (no signature list in the workspace) |
| Guard refuses stale feed, zero funds moved | PARTIAL (no signature) |

Honest-limits lines in the file are accurate: the combined program is not deployed; the committee is a design.

### Judge maps (World, Solflare, Phoenix)

| Judge claim | Status | Note |
|---|---|---|
| World: fully onchain, instant settlement | PARTIAL | Official market claims with truncated signatures |
| World: self-custodial, backstop program | PARTIAL | Backstop exists on devnet |
| World: automated resolution, committee | NOT BUILT (committee) / PARTIAL (proof gate) | |
| World: broad market catalogue | NOT BUILT | "TO BUILD" in the file |
| World: agent MCP with set limits | NOT BUILT | |
| World: pre-commitment ticket | NOT BUILT | |
| Solflare: pre-commitment ticket with live odds | NOT BUILT | |
| Solflare: capped-loss (C1) | PARTIAL | Program exists, no liquidate string |
| Solflare: perps on anything (RWA hedge leg) | NOT BUILT | No perp CPI in any file |
| Solflare: creator perps, Telegram bot | NOT BUILT | |
| Phoenix: unified spot + perps position | NOT BUILT | No Phoenix perp leg |
| Phoenix: prediction gap filled (broad markets) | NOT BUILT | Catalogue TO BUILD |
| Phoenix: Builder Code routing | NOT BUILT | |
| Phoenix: atomic liquidations | PARTIAL | Backstop only |

---

## 3. Part A: weaknesses a strict judge would hit

### 3.1 Train/commute parametric leg on devnet
- No trusted-key-free oracle exists for a train delay. Pyth and Switchboard carry prices, not transit timetables or delay events.
- The on-chain pm-AMM resolver can be a PDA (the Payday spike proves this, tx 4tnoPy verified above). But a PDA can only act on a fact it can read on-chain. A timetable is off-chain.
- The only workable settlement is an attester committee. That is NOT BUILT, and "committee of independent operators" is a trusted set. So the "no trusted key" claim fails for this leg.
- Verdict: NOT buildable trustlessly on devnet. Realistic option: a named threshold committee, stated as trusted, with the attesters listed. Either that, or drop the leg.

### 3.2 Causal link: weekly-shop pain vs SOL price
- The shopper's pain is USD grocery prices. The payout is SOL above a level. These are not causally linked.
- A SOL-up leg pays in the world where SOL rises, which may have nothing to do with grocery costs. A shopper without SOL gets no offset.
- The phrase "the price holds where your pay can reach it" is undefined in the file.
- No correlation study or regression is cited. A judge would call this a non-sequitur.
- Verdict: the pain is not causally linked to the payout as written. The demo can show a link only by changing the pain (for example, a SOL-denominated savings goal).

### 3.3 Funding of the $6 full-path bonus and the $3.20 price
Model: four legs, each landing pays $1, all four pay $6 total (so a $2 bonus on top of $4). Ticket price $3.20.

Let q = market probability of each leg (pm-AMM price). Fee 2% on the USDC leg, applied to leg cost.

Buyer expected payout E = 4q + 2q^4.
- q = 0.70 (given): 2.80 + 0.4802 = 3.2802
- q = 0.50 (given): 2.00 + 0.125 = 2.125
- q = 0.80: 3.20 + 0.8192 = 4.0192

Buyer breakeven (before fee): 4q + 2q^4 = 3.20 gives q ≈ 0.689. With the 2% fee on the $3.20 stake (0.064): q ≈ 0.70.

Book economics per ticket (the seller side):
- q = 0.70: leg cost 4q = 2.80. Fee 2% = 0.056. Margin = 3.20 − 2.80 − 0.056 = 0.344. Expected bonus = 2q^4 = 0.480. Book net = 0.344 − 0.480 = −0.136 per ticket. The book LOSES on average.
- q = 0.50: margin = 3.20 − 2.00 − 0.04 = 1.16. Expected bonus = 0.125. Book net = +1.035. But the buyer's expected payout is 2.125 against 3.20, so the buyer loses about 1.075 on average. No rational buyer takes it.

Conclusions:
- The product is buyer-positive only when leg probabilities are high (q ≥ about 0.70). In that regime the book loses about $0.14 per ticket.
- At 0.80 per leg, the $3.20 price equals 4 × 0.80 exactly. The price looks chosen to match a leg price with no bonus and no fee. The file does not derive $3.20 from anything.
- Who funds the $2 bonus: NOT SPECIFIED. The backstop reserve "never pays winners" (synthesis line 53), so it cannot fund it. The shared pool is ruled out by the file's own claim. The file never names a source.
- Also "all four pay $6" can be read as $6 replacing the $4. Under that reading the bonus is $2 for four winners, i.e. $6 total. Either reading needs the sentence fixed.

### 3.4 Perp leg: where is it live?
- The Weekback program itself has no perp leg. The perp appears only in the judge maps and the "Phoenix hedge" line, and is marked TO BUILD.
- Phoenix devnet: the DEX program PhoeNiXZ8ByJGLkxNfZRnkUfjvmuYqLR89jjFHGqdXY exists on devnet (verified). Its perps program was NOT confirmed. The Helius-listed beta perps ID is not on devnet. Search source: https://www.helius.dev/parsed-data/phoenix/beta-phoenix-perpetuals (ID listed; network not stated). Phoenix docs: https://ellipsis-labs.gitbook.io/phoenix-dex/tRIkEFlLUzWK9uKO3W2V/getting-started/technical-overview
- Drift devnet: program and state PDA exist on devnet (verified). SOL-PERP is market index 0 on devnet per a Solana developer template (https://solana.com/developers/templates/drift-hello-world). The oracle feed for devnet SOL-PERP and any live price were NOT verified. A search also mentions a Drift exploit dated Apr 1, 2026 (source not checked). UNVERIFIED.
- Verdict: no perp leg is live with a verified real price. Use the honest label "perp leg: not on devnet" or verify Drift SOL-PERP price on-chain before claiming it.

---

## 4. Part B: Payday v3 brief vs FINAL-VERDICT-R5

### Claims checked

| Claim (IDEA-BRIEF-PAYDAY-V3) | Status | Evidence and gap |
|---|---|---|
| Reserve with 15% down, pay rest on payday | NOT BUILT (v3). PARTIAL (v2 core exists) | Program 3F4j1P exists. No reservation flow in any file checked. |
| Liquidation cannot happen, no liquidate instruction | PARTIAL | v2 core ELF has 0 "liquidat" hits. But verdict fix 5 ("perp delivery" on mainnet) makes the vault liquidatable. |
| Effective price ≤ K + fee | NOT BUILT | |
| Crash-odds ladder on pm-AMM, rungs x = 0.95 to 0.60 | NOT BUILT | Only a single resolver market 6Srvj2 exists (one binary, not a ladder). |
| Vault hedge by permissionless batch crank | NOT BUILT | Verdict attack 2: sandwich on crank. Fix is atomic hedge (v4), not built. |
| Fee from live ladder pool prices | NOT BUILT | Verdict attack 2 applies. |
| Admission rule revert (proven live in v2) | PARTIAL | Not verified by any signature in the files read. |
| Resolver PDA, keyless resolve | LIVE | Re-fetched tx 4tnoPy: err null, "resolved outcome=1", program 9Gcq1F exists. Caveats: upgrade authority is a burner, not immutable; resolver accepts prints in [end, end+120 s] (verdict attack 4, unfixed); no void path. |
| Direct pm-AMM resolve by non-PDA wallet reverts, Unauthorized 6008 | PARTIAL | Stated in verdict, no signature re-fetched here. |
| Resolve before end reverts (TooEarly, Custom 21) | PARTIAL | Stated, no signature here. |
| Two ClaimWinnings succeeded | PARTIAL | Stated, no signature here. |
| Oracle latency fix: K = max(Pyth, EMA) + band | NOT BUILT | |
| Completion needs no price | NOT BUILT | |
| Upgrade authority: 2-of-3 multisig, frozen after hackathon | NOT MET | Payday v2 authority KtPiPDD7... and resolver authority BRP1rUzF... are single addresses. Neither is shown to be a multisig. The resolver is a burner by its own file. Nothing is frozen. |
| Perp leg at real price on devnet | NOT BUILT | Verdict: none live. Drift exists on devnet (see 3.4). |
| Field check: no layaway/BNPL entry among 1,124 repos | UNVERIFIED | Not re-checked in this audit. |
| Economics: pm-AMM pays 1% creator share to vault | PARTIAL, contradicted | Verdict: $1M weekly notional gives about $1–4k through pm-AMM and $22–87 in fees. The vault's stated earnings from this source are tiny. Memory file: pm-AMM LPs earn no fee. |
| Example quote: 3.1% crash odds, fee $0.4x | CONTRADICTED, not fixed | Verdict attack 7: at 75% vol the probability is 5.8% and fair fee about $0.53. The brief (line 16) still says 3.1% and $0.4x. |
| "It always pumps before payday" | CONTRADICTED by own verdict | Verdict attack 6: user pays above the payday market price in about 52% of weeks. Brief does not disclose this number. |
| Two-sided market: buyers, depositors, crash-odds traders | NOT BUILT | Depositors' yield depends on a vault that does not exist. |

### Judge scores (FINAL-VERDICT-R5)
- Median 8.05 for Payday "as executed", but 7.3 for "live only". The live-only figure is the one a strict judge will use. Current live state: resolver spike only.
- The verdict's "blind judges" are generated by the same agent family that wrote the idea (the verdict is marked private analysis, written by the same workflow). CLAUDE.md forbids self-grading by the generating agent. Treat the 8.05 as unauditable, not as evidence.
- The verdict itself says 9.0 is unreached and no candidate exceeds 8.5 across 20 judge reports. Two gaps named: outside NO-side liquidity and a live perp at a real price. Both remain open.

---

## 5. Summary for the filing decision

- Weekback: the sentence and the $3.20 / $1 / $6 numbers are not derived from the leg probabilities. At leg probability 0.70 the book loses about $0.14 per ticket. The bonus has no named funder. Train leg needs a trusted committee. Weekly-shop pain is not causally linked to SOL. Perp leg: not live on devnet (Drift exists, price unverified; Phoenix perps not confirmed). Only the C1/backstop/pm-AMM programs exist on-chain; no Weekback program is deployed; the composer flow never completed.
- Payday v3: the resolver PDA spike is the only fully re-verified live item. The vault, ladder, atomic hedge, oracle-latency fix, and multisig freeze are all NOT BUILT. The brief still carries the wrong 3.1% quote. Judge scores are self-generated.

---

## 6. Sources

- Phoenix devnet/mainnet program ID (DEX): PhoeNiXZ8ByJGLkxNfZRnkUfjvmuYqLR89jjFHGqdXY (verified on devnet RPC above). Search: https://www.helius.dev/parsed-data/phoenix/beta-phoenix-perpetuals
- Phoenix technical overview: https://ellipsis-labs.gitbook.io/phoenix-dex/tRIkEFlLUzWK9uKO3W2V/getting-started/technical-overview
- Drift devnet SOL-PERP index 0 (template): https://solana.com/developers/templates/drift-hello-world
- Solana devnet faucet: https://faucet.solana.com (no devnet perp venue found in search)

Search did not confirm a devnet perp venue with a live price. Status: UNVERIFIED.

---

## 7. Files read
- D:\route\solana\solana-perps-round12-synthesis.md
- D:\route\solana\fresh-round\r4\IDEA-BRIEF-PAYDAY-V3.md
- D:\route\solana\fresh-round\r4\FINAL-VERDICT-R5.md
- D:\route\solana\fresh-round\r4\SPIKE-EVIDENCE.md (for the resolver full signature)
- D:\route\solana\fresh-round\devnet\EVIDENCE.md, results.json (searched for signatures; no Weekback full signatures found there)
