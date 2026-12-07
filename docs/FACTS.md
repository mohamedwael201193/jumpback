> **Public-repo note:** this file is copied from the internal working notes.
> Section 5 of the original (private analysis of other entries) was removed
> in full before publication. No other content was changed.

# FACTS — Solana Perps & Prediction Markets hackathon (Round 6)

Compiled 2026-12-07 from five files. Short refs used below:
- G = `D:/route/solana/solana-perps-hackathon-guide.md` (line numbers)
- S = `D:/route/solana/solana-perps-round12-synthesis.md`
- W = `D:/route/solana/solana-perps-story-and-winners.md`
- V = `D:/route/solana/fresh-round/r4/FINAL-VERDICT-R5.md`
- B = `D:/route/solana/fresh-round/r4/IDEA-BRIEF-PAYDAY-V3.md`

Deadline: Tue 8 Dec 2026, 21:00 UTC (G:27). Judging runs to 15 Dec (G:106). Today is 7 Dec, so about one day remains.

Labels: VERIFIED = read on the official page or on-chain per the file. INFERENCE = our coordinators' construction. UNVERIFIED = stated in a file but not checked, or contradicted elsewhere.

---

## 1. JUDGES

### Official (what the venue page says)
- Three organisations are listed as "Judging the main track": World (world.xyz), Phoenix (phoenix.trade), Solflare (solflare.com) (G:172-174, VERIFIED).
- Launch post: "With participation and judging from @phoenixtrade, @world_xyz, @solflare, and more" (G:117, G:178, SUPPORTED). "and more" is unnamed everywhere found.
- Named individual judges: UNKNOWN (G:180). Whether the Solana Foundation also judges the main track: UNKNOWN (G:512).
- Judging question, verbatim (G:57, VERIFIED): "could this be a real product that people will actually use?" Judges look for "a real user and problem, a working end-to-end demo, a reason it belongs on Solana, and quality of execution."
- Judge only what you build during the hackathon (G:65).
- Projects stay private until after judging (G:94).
- Criteria, in the page's order (G:139-145, VERIFIED):
  1. Traction, biggest weight: "number of users, trades, volume, and fees generated on the pm-AMM. Show us the numbers."
  2. Why the pm-AMM: explain against order book, LMSR, CP-AMM, parimutuel, and "what it makes possible that they don't."
  3. Narrative: "why does this product matter, why now, and why will people care?"
  4. Depth of pm-AMM integration: "how central and well-built the integration is."
  5. Product today: "what works right now... it should work end to end."
  6. Standalone potential.
- No numeric weights or rubric published (G:61).
- Sponsor track: PREDICT Spark pm-AMM bounty, $1,000, judged on traction (users, trades, volume, fees on the pm-AMM) (G:25, G:139). Up to 3 sponsor tracks per submission. Pitch video at most 3 minutes, at least one link (G:26).

### Per judge (our files; none of this is stated by the judges)
- World (S:140-155, INFERENCE). Described as a Solana prediction-market platform, not Worldcoin, no KYC. Our "loves" list: fully onchain, self-custodial, instant settlement, automated resolution with no human judgment, broad coverage, one-line graspable, agent-native (PayBox MCP). Our bans (S:155): no death, war or assassination markets; no human-judgment resolvers; never cite World volume as a benchmark; never confuse it with Worldcoin.
- Solflare (S:159-173, INFERENCE). Our "loves" list: radical transparency before commitment, security and self-custody first, CEX-simple UX, perps on anything, capped-loss as a wallet-tab product, named wants (perps on creators; Telegram-group bet bot). Our bans (S:173): risk disclosure on every perps surface; never claim "USDC never leaves the wallet" (funds do enter the program vault, S:164); every pitch leads with the perps leg.
- Phoenix (S:175-191, INFERENCE for the loves and bans). Our note: the Prediction category holds only ANTHROPIC-IPO and XAI-IPO, 65 markets total (S:177, UNVERIFIED against the live site in these files). Our bans (S:191): an "onchain-everything" bar; pitch additively, never attack its liquidation engine; no terminal clone; never present a fork as the official program.
- Pm-AMM sponsor (PREDICT Spark, G:25, G:139, G:3210): traction-weighted. Our analysis says sealed or hidden activity hurts the score (G:3210).
- Other judges: UNKNOWN.

Note: the "bans" above are our own internal rules. The official page states no bans.

---

## 2. WINNING STORY PATTERNS

- **One everyday pain, one sentence, the worst case printed in it.** Examples:
  - Flight-delay insurance: "Your flight is 2 hours late — the money is already in your wallet..." (W:233, Insure).
  - Parametric: "Your flight is 45 minutes late — the money is already in your wallet before you reach the gate." (W:248, Etherisc).
  - BNPL layaway: "Buy it today at today's price with 20% down... no market crash can ever take it from you." (W:232, BuyNow).
  - Gaming: "Turn your travel anxiety into profit. Bet on flight delays and cancellations." (W:125, JetLagged; the strongest story in its slice).
  - Judge-facing: "Fresh data or your money back, for AI agents." (W:129, OpenBook).
  - Leverage: "Leverage for prediction markets — without liquidations." (W:180, a Base Batches 003 winner; pre-deposit cap filled before mainnet, self-reported).
- **Floor is the story.** Every winning mechanism prints the worst case before payment (W:238, W:318). 9 of 14 ETHGlobal/Encode winners sell removal of a downside or a payout in one action (W:138).
- **Resolution beats market.** Prediction-market winners win on the resolution, not on the market itself (W:84, W:138). Settlement trust comes before breadth (W:320).
- **Graspable with real users.** "A parity engine never wins" (W:84). Calibro won on a hard live proof: 41 settled games, 144 paid signals, VERIFIED on the official page (W:154).
- **Freeze family failed.** The ten blind-tested sentences produced zero passes. The five freeze sentences were one story told five times (W:9-40). Judge 3 said "the freeze is ONE story told five times" (W:32).
- **Consumer pain alone is not enough.** A "real product in the wrong room" (payday lending, not a perp or prediction product) ranked #3 on product but failed the venue fit (W:56).
- **Verifiable mechanism beats promise.** C1 survived all four adversarial attacks because it "states a verifiable mechanism rather than a promise" (W:35, W:52).
- **Blind sentence winner (our synthesis):** the commute sentence won 2 of 3 blind picks: "Your train is late three mornings in a row, so the ticket pays you before you reach the office, no form and no claim, because the timetable itself is the proof." Readers cited removing the claim form (S:287-291). The coordinator's pick got 0 of 3.
- **Demo shapes that score:**
  - Live txs on the page, one receipt row per settled step (S:55-66).
  - Verification is the receipt: user can check the result (W:243, W:319).
  - Hash-committed replay of a real past wick (hash-committed replay of a real past price move).
  - Live side-by-side: capped vs uncapped through the same wick (G:698).
  - Evidence discipline: deployed JSON, CU table, PDAs, tx links (S:103).

---

## 3. LIVE-PROVEN INVENTORY

Program ID for the official pm-AMM: `GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y`, same on devnet and mainnet-beta (G:217). Upgrade authority on devnet is a single key, `ETGKSFc7KMu32foPegEGiqFiDX3B2bPXhiFhvm8K7R6Y` (G:732).

### LIVE on devnet (tx cited in the file)

| Capability | Program / market | Key tx prefix, slot | What it proves | Source |
|---|---|---|---|---|
| Official pm-AMM create, buy, resolve, claim | F1 Path Ticket, official program | resolve `3Ukq9uZz…` slot 530294076; claim `4VMoMp5Y…` slot 530294080 | Claim paid 1.550993 mUSDC for 1.550993 YES, 1:1 | G:3208, S:60 |
| Ten markets resolved and claimed | F3 Dip | 10 resolves, 10 claims | Σ 105.879992 mUSDC, 1:1. The dip never happened; every print was late and resolved under a fail-open fallback | G:3209, S:62 |
| Two-leg atomic buy | F2 Four Fridays | mask-3 `3rAHu63Xsgjus…` slot 530291348; mask-12 slot 530291420 | 2+2 buy works. Resolve, claim and payback not run (no Hermes key) | G:3207, S:215 |
| Two-swap v0 via ALT | F3 | `39gSgyKT…` slot 530285124 | Two swaps fit | G:3207 |
| Two-leg buy CU | pm-AMM | 1,284,383 and 1,284,312 CU | Two-leg atomic pair fits under 1.4M | S:61 |
| Composer-created market | composer on official pm-AMM | market `8eD7wm98bNgG7e3omdD3tDa1Gg81VW4kTW7gP89LG5bt`; buys `4QfDigzHrX…`, `4S7Hc2oNfM…` | Market exists and was seeded, YES and NO buys landed | S:209, G:3347 |
| Composer program deploy | composer `BbQavjsPjByYmBTiCnaAgYDNrmAc8pVPRRNMJ15BPDaz` | deployed, 422,300 lamports | Program is live. Run stopped at `j1-place`: place, resolve and claim never completed | G:3347, S:209 |
| Backstop deploy and crash rescue | Backstop `EPQ24mQGioigLt4fcMZJtDgKrUGirt8rWQrHS3CDPSeR` | deploy `3YzuEGTW…` slot 530266725 | Book 8: CALL 64,380,000 + PUT 55,020,000 = 119,400,000 exact. Book 9: 535,518,000 + 459,482,000 = 995,000,000 exact | G:3206, S:52 |
| Backstop void | same program, Book 6 | `3eWfaDcccq…` slot 530263657 | `void_book` executed; refunds exact | G:3206, S:64 |
| Backstop book 12 | same program | PDA `9TBn3eNZig2rjNqE8RQUetS6eRcrfubFXfT4r7qtjJpb` | Reserve funded | G:3347 |
| Max loss per book | backstop | live print | $6.368 | G:3206 |
| Sealed stakes | F6 | Book 1 and Book 2 | Book 1 in = out = 120,000,000. Book 2 forfeit exact. Costs more than it adds | G:3210 |
| Market duration floor | pm-AMM | 302 s pass tx `5RP5J74QKebNnhoSn7…`, slot 530002723, 124,622 CU | 302 s passes; 301 s and below rejected | G:717 |
| Early resolve rejected | pm-AMM | `4CUkXVNzZSYHqKe1…`, slot 530004016, 4,139 CU | MarketNotExpired (6003) | G:718 |
| C1 program deploy | C1 `9CnKF1rDdfQ1cJZ6xB7GX5x4wKaL3b7eqojHPjWshitA` | deployed slot 530022996; ProgramData `9xEQN5GWArfDRtocqXQzUtk2tSR8uTeGBgwTuPJqmB3U`; 283,477 bytes | Program live. Upgrade authority is a single key | G:902-903, G:1095 |
| C1 no-liquidate instruction | C1 | source and build grep | No `liquidate` instruction exists | S:49, S:167 |
| Fork deploy and full cycle | H3 fork `5JCoHVrYez89JKE1Yu6AwskueDw4MQRmjTH2kLkbx37z` | deploy `5vuVfj6V…` slot 530188356 | Full create-trade-resolve-claim cycle and void proven live. 62 s minimum. Not the official program | G:1373, W:38 |
| Resolver PDA keyless resolve (spike) | program `9Gcq1FxxE4sPwL3E4cZJtw5Djq28t9wPuC5RitQYyYpa`, market `6Srvj2JdAsPyLpxpwsdKQe5hG7tKQGEBib7mt9maN8x` | resolve `4tnoPyNbwQ…` slot 530217273 | Permissionless resolve succeeded; two ClaimWinnings succeeded; direct resolve by a non-PDA wallet returned Unauthorized 6008 | V:69-75 |
| Pyth fresh feed | push-receiver PriceUpdateV2 `7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE` | read at $58.73 (conf $0.0214) | Fresh push feed | G:720 |
| Pyth frozen feed (do not use) | legacy `J83w4HKfqxwcq3BEMMkPFSppX3gqekLyLJBexebFVkix` | $85.049, ~961 days behind | Frozen | G:720, G:899 |

Caveats on the LIVE rows:
- The resolver-spike resolve tx `4tnoPyNbwQ…` is claimed in V but its evidence file (SPIKE-EVIDENCE.md) is not in the tree. G:3240 says it must be verified. UNVERIFIED in our files.
- C1 status conflicts: G:773 says "proven in simulation only" (older text). G:902 and G:1095 say deployed. S:167 says live. We take it as deployed per the RPC check at G:902. UNVERIFIED for any wick-proof claim.
- Path Ticket is Spark-INELIGIBLE because the official program has no callable void (`InstructionFallbackNotFound` 101) (G:3208).

### LiteSVM only (not on-chain)
- C1 program: 73/73 tests (44 unit, 29 integration) (G:773). Per-instruction CU 10,698-17,928 (G:719). Wick proof 6/6 in LiteSVM only; a live wick proof is not claimed (S:167).
- Redeem-pair "45/45 receipt hashes re-verified" is claimed in S:148. UNVERIFIED.

### TO BUILD or NOT LIVE
- Combined Weekback ticket program (composer v4). Not built. The demo proves blocks, not the combination (S:85, S:221-223).
- Four-leg atomic slate: infeasible on the official program (S:215, G:3207). Do not claim it.
- Committee attestation wiring: design only (S:149, S:199).
- MCP and x402 agent surface, set-limit signing: TO BUILD (S:70-72).
- Builder Code registration and routed Phoenix hedge leg: TO BUILD (S:186).
- Backstop fee moved to a payoff base (Book 9 winner netted -$0.0518 on a cap-based fee) (S:226, G:3212 area).
- Telegram bot, creator perps and milestone markets, RWA perp hedge: TO BUILD (S:166-169).
- Four Fridays resolve, claim, payback: NOT RUN (no Hermes key) (S:215, G:3242).
- Ghost-Proof F4: failed at deploy, "invalid file header" for the SBPF v3 ELF, 4/4 attempts. Not run (S:213, G:3349).
- Payday v4: no file exists in the tree (G:3196, G:3240). V:79-93 claims 8.05 median for v4, but that is an internal blind score and not a live result. Auditable proxy scored 4.2-6.63 (G:3200).
- Lockday payout: never proven live (W:38).
- F7 fusion: build succeeded (240,136 B, sha256 `3ddf2f17…9581b`), deploy not run, zero live txs (G:3211).

---

## 4. HARD CONSTRAINTS

- **Per-transaction CU cap: 1,400,000** (G:719, S:61). Solana's default is 200,000 per transaction. Every pm-AMM tx must set `setComputeUnitLimit` explicitly (G:719).
- **pm-AMM CU:** deposit about 425-427k; swap about 483-556k; observed max 556,439 (G:719). One swap about 610,000 flat, independent of size. Four swaps about 2.44M, so over the cap (G:3207, S:215). A 3-swap v0 via ALT failed at exactly 1,400,000 (G:3207).
- **Legs per transaction: 2 is the atomic ceiling** on the official pm-AMM (S:50, S:61, S:278). Two-leg pair fits at 1,284,383 CU. Any four-leg atomic claim is false (S:278-279).
- **Market minimum duration:** on-chain `MIN_DURATION_SECS = 300`, strict `end_ts > now + 300`, error `InvalidDuration` 6012 (G:717). 301 s nominal rejected; 302 s passes. Client operational minimum 305 s (G:717). Fork minimum 62 s (W:38, G:1409).
- **Other on-chain limits:** vault commit window at least 60 s; minimum commit 1 USDC; names 1-64 bytes (leg names 1-32); `initialPriceBps` 100-9900; group legs 2-32; vault-group legs 2-8. Full create-trade-resolve-claim cycle about 5 minutes on devnet (G:241).
- **No early resolution:** `resolve_market` requires `now >= end_ts` (`MarketNotExpired` 6003) (G:718). No "create long, resolve early" path.
- **Resolution is authority-only:** the creator resolves; there is no oracle built in (G:243). The pm-AMM is "not audited" and has no third-party audit (G:275).
- **Void:** the official program has no callable void (`void_market` returns `InstructionFallbackNotFound` 101) (G:3208, S:88). Our fork does have void (G:1373). Our backstop has `void_book` (G:3206).
- **SBPF v3 deploy-only on devnet:** SIMD-0500 (`disable_sbpf_v0_v1_v2_deployment`, feature `B8JJXCy5…`) activated at slot 528,768,000. v0, v1 and v2 deploys are rejected cluster-wide (S:214, G:3349). One v3 ELF was rejected (F4), while the composer v3 deployed the same night. The cause is unresolved (S:213).
- **Hermes (Pyth REST): HTTP 401** on `/v2/updates/price/latest` without a Pyth API key, verified twice (G:899, G:1160-1161). Later checks returned HTTP 403 Cloudflare 1010 (G:1353). The metadata endpoint `/v2/price_feeds` returns 200 with no prices (G:1162). A key is needed.
- **Pyth push cadence:** sparse and irregular; gaps 22-40 s; a 60 s window holds about 2 pushes (G:1151). Only 2 of 64,750 SOL/USD accounts were fresh within an hour (G:720).
- **Pyth feed rule:** use the push-receiver PriceUpdateV2 family (`7UVimffx…`), never legacy `J83w4HKf…` (G:720). Our C1 client uses a 3600 s max-age guard (G:720). The synthesis proposes a confidence cap of 100 bps (S:51) and a 500 bps refusal test (S:65).
- **pm-AMM fee split:**
  - 2% (200 bps) on the USDC leg only; YES and NO swaps are fee-free (G:2899).
  - 1% creator share to the treasury; 50% of each swap fee to the protocol DAO (G:1809).
  - LPs receive no fee. LP return is curve spread minus LVR (G:287, G:2806, V:97).
  - The fee is on the USDC traded, not notional (B:44).
- **Faucet:** the RPC faucet returns HTTP 410 (closed). Use the web faucet at faucet.solana.com (G:721). The OrbitFlare key returned HTTP 403 (G:721).
- **Deploy gate:** the team set a 2.5 SOL wallet gate before deploys (G:3213). A 240 KB deploy costs about 1.7 SOL in rent (G:3211).
- **Durable nonces: deprecated.** Removal expected about 6 months after a replacement; SIMD-0723 blocks activation before 2027-05-05 (W:268). Do not build on them.
- **Transaction expiry:** about 30 seconds after blockhash at 200 ms slots (W:287).
- **Drift and Velocity:** about $285-295m drained 1 Apr 2026. Do not depend on them (W:299).
- **Token-2022 extension combinations** that fail at mint init (`InvalidExtensionCombination` 0x33) (W:287). Mint type is fixed at creation.
- **Our no-liquidate claim is source-verified, not an on-chain test** (S:49). The official pm-AMM has no `liquidate` instruction either; the C1 claim depends on our own program.

---

## 5. COMPETITOR ANALYSIS — REMOVED FOR THE PUBLIC REPO

This section held private analysis of other hackathon entries. It is not
part of the public submission and has been removed in full. Nothing in this
repo names another team or entry.

## 5. CONFLICTS AND STALE ITEMS

- C1 "simulation only" (G:773) vs "deployed" (G:902, G:1095) vs "live" (S:167). Deployed per RPC at G:902.
- Fork: "BUILT, NOT DEPLOYED" (G:1357) is stale. The fork is deployed and proven (G:1373, W:38).
- Payday v4 "8.05 defended" (V:7, V:52) has no v4 file in the tree (G:3196). Treat it as unverified.
- Hermes: 401 (G:899, G:1160) then 403 Cloudflare 1010 (G:1353). Both mean no working key.
- The Phoenix "Prediction category holds only two" fact (S:177) is not re-checked in these files. UNVERIFIED.
- The "judge loves" and "bans" lists (S:136-191) are our construction, not judge statements.
