# Risk disclosure and terms sketch — DRAFT

**Status: draft.** Written by the team on 2026-12-08. No lawyer has reviewed it, and it is not legal advice. Nothing in this file is an offer, a solicitation, or a promise of any return. It exists so that a reader can see the risks stated in one place instead of having to infer them from the code.

## What this is

Jumpback is a devnet-only demonstration of a weekly payoff ticket on SOL/USD. No mainnet transaction has ever been sent from this repo, and none will be. The mUSDC and SOL involved are devnet tokens with no value. The product ladder that is open now settles on 2026-12-11 at 20:00 UTC, and the payout, if any, is paid in devnet mUSDC.

## Who it is not for

There is no geofence, no KYC, no identity check, no eligibility screen and no sanctions filter: anyone with a devnet wallet and a faucet can use it. If you are looking for a regulated financial product, this is not one and it is not offered as one. Treat it as a technical demonstration.

## The risks, each tied to the mechanism that creates it

**1. A rung settles only on an in-window print, and a missed window still needs one.** Each rung settles on a Pyth print whose `publish_time` falls in `[end, end + 600 s]`, and there is no void instruction, no timeout and no refund. The window bounds the print's `publish_time`, not when `record_print` is called: the instruction never reads the clock, so a round stays open and settles on the first in-window print anyone records, however late that is. A missed window needs a guardian-signed update stamped inside it. The update the devnet pusher has already posted can be reused while it is still on chain: the two recoveries we ran used updates that were 19h34m (70,428 s) and 16h53m (60,816 s) old when we recorded them, measured from each print's `publish_time` to the `record_print` block time. Once the pusher reclaims that account the rung stays missed unless someone supplies a fresh signed update, and the signed-update endpoint needs a Pyth API key we do not have. The proof page's recovery section carries both ladders and the transactions. If none is ever recorded, the rung never settles, `resolve` reverts with `NoPrint` (23), and nothing refunds the money. This is not hypothetical: rounds on devnet are in that state today, none of them holding a print, and the proof page's live count, under "Past end, still open", is the number to quote.

**2. The print rule bounds the choice; it does not make the deciding print unique.** Inside the window a later print is refused (`PrintNotEarlier`, Custom 24) and an earlier one replaces it, so the stored price can only be a real print from inside the window and nobody can invent one. But whoever records first inside that window sets the price unless someone submits an earlier in-window print. The choice is bounded, not eliminated.

**3. A resolver can freeze an unfavourable print, and the program does not stop them.** `record_print` refuses once a round is settled (`NotOpen`, Custom 20) and `resolve` marks the round settled on the stored print, so the print is replaceable only until the first resolution. After that it is final. Resolution is permissionless, and `record_print` never reads the clock: it accepts any print whose `publish_time` falls inside the window whenever the call is made, from the sponsored push account or from a keeper-posted price-update account. So a holder of YES can wait, find an in-window print above their strike, record it days after the window closed, and resolve on it in the same minute. Any holder, including a holder of the losing side, can close the choice for everyone else. Nothing in the program makes a resolver wait for a later print, a better print or a second opinion.

**4. The program is upgradeable by a burner key we do not hold.** The settlement path has no team key: `resolve` takes no outcome argument and is signed by a program PDA. The upgrade path does: the ProgramData authority is `BRP1rUz…`, a burner created for the r4 deploy and not retained, and whoever holds that key can replace the code. We cannot: we do not hold it, so we can neither upgrade the program nor set the authority final. That is a real trust assumption for anything that depends on this program, and it is stated rather than glossed.

**5. The purchase cap is enforced by the app, not by the chain.** The program's cost check compares the mUSDC spent against a pre-buy balance the client supplies, so it can only be as accurate as the number the client reports. The $4.05 cap a user sees is the app's guard. It protects a buyer whose client reports what it actually paid; it is not a protocol-level limit.

**6. Prices come from thin pools we seeded.** The four markets are pm-AMM pools, and the liquidity in them is ours. LPs in the pm-AMM earn no fee and lose to arbitrage. A ticket's maximum payout is whatever the four $1 buys bought at the prices when they filled, so it moves with every trade and is not a fixed return. The same $4 is worth about 6.69 on a ladder that has barely traded (1,673,695 YES for 1,000,000 mUSDC on rung 1, the buy the quote model in `api/src/quote.js` is validated against) and 21.344187 on the Friday ladder after the recorded 04:24:01 UTC buy; both are the arithmetic of the fills, and the app prints the live figure for the ladder you are on with its read slot (it read $15.35 for the four legs at 09:37 UTC on 8 December 2026).

**7. No audit.** The program, the app and the verifier have not had a third-party security review. The code is public, the deployed binary's hash is published and `npm run verify:chain` re-derives it, but none of that is an audit.

**8. Some ladders are demos.** Ladders with near-spot strikes and short lives exist to show the full lifecycle end to end; their strikes are labelled DEMO on chain and they are not the +3/+6/+9/+12 product ladder.

**9. Devnet is not a stable environment.** Devnet RPC can be slow, rate-limited or reset, and a reset would take the accounts with it. The app prints the slot or the time beside every live figure for that reason; a quote is only good at its read slot.

## The two limits a setting cannot change

Both of these live in the program, not in the app, and the app has no switch for either.

- **Who decides the price.** Settlement uses the earliest in-window print anyone records, and the first resolution freezes whatever is stored. A holder can replace a later print with an earlier in-window one, and any holder can resolve on what is there. The team cannot pick a different print, and no key we hold reaches that path (risks 2 and 3).
- **A missed window is not refunded.** There is no void, no timeout and no refund instruction. If no in-window print is ever recorded, `resolve` reverts with `NoPrint` (23) and the money stays where it is (risk 1).

Changing either one means deploying different code, which is risk 4.

## What we do not claim

- We do not claim users. A wallet counts as ours only if the team list names it, and the list carries the classification rule and the funding evidence, in [`api/src/team-wallets.json`](../api/src/team-wallets.json); a wallet off that list whose purchase we ran ourselves is not a user either, and those are named, with the ticket PDA and the slot that created it, in [`api/src/audit-purchases.json`](../api/src/audit-purchases.json). The counts are in the README's traction section.
- We do not claim a hedge against a real loss. The payout is devnet mUSDC.
- We do not claim the deciding print is unique, that a resolver will wait for the best print, that settlement cannot be missed, or that the program is immutable.
- We do not claim any expected return, yield or profit.

## Terms sketch

- **As is.** The software is provided as is, with no warranty of any kind, and used at your own risk.
- **No fees to us.** We charge nothing. The pm-AMM's 1% creator share accrues to our creator PDA on devnet.
- **No account, no data.** There is no sign-up and no server-side account. The app never asks for a seed phrase or a private key, and it cannot move funds that are not in the wallet you connect.
- **Devnet only.** No mainnet transaction will be sent from this repo, and the verifier refuses a mainnet RPC endpoint outright.
- **Defects.** Open an issue on the repository. There is no bug bounty and no support commitment.

## Where the evidence is

- [`README.md`](../README.md) — the honest-limits section, the negative tests, and the traction counts with their derivations
- [`docs/TICKET-EVIDENCE.md`](TICKET-EVIDENCE.md) — every devnet transaction, and which build each one proves
- `cd api && npm install && npm run verify:chain` — re-derives the deployed binary and replays the cited ladder's lifecycle
