# What this product does not promise

One line per claim a reader could reasonably read into Jumpback, and the truth beside it. Every sentence here is something we would stand behind if a judge, a lawyer or a buyer asked about it. Where a number appears, it is a read with its slot; where a rule appears, it is the rule the program enforces.

**Not an investment, and not a yield.** There is no expected return, no APY, no yield, no profit share and no appreciation. A ticket either pays what its rungs bought or pays nothing.

**Not a hedge against a real loss.** The payout is devnet mUSDC, which has no value. The hedge story is about a plan to buy SOL on Friday; it is not a financial hedge and nothing here protects real money.

**Not insurance, and not a cover product.** We do not underwrite anything, we hold no reserve and we pay no claim out of our own funds. Every payout comes from the pm-AMM's vaults because a buyer on the other side paid in.

**Not a regulated product, anywhere.** No licence, no registration, no prospectus, no offering document, no eligibility screen, no KYC and no sanctions filter. See [`docs/GEOFENCE.md`](GEOFENCE.md) for where it is not offered and [`docs/TERMS.md`](TERMS.md) §2.

**Not audited.** No third party has reviewed the program, the app or the verifier. The deployed binary's hash is published and can be re-derived; that is reproducibility, not an audit.

**Not immutable.** The upgrade authority is a burner key we hold, and we used it on 2026-12-08. The code under you can change.

**Not a promise that a rung settles.** Settlement needs a Pyth print with `publish_time` inside `[end, end + 600 s]`. There is no void instruction, no timeout and no refund: with no in-window print, `resolve` reverts with `NoPrint` (23) and the money stays where it is. Every stranded rung on this deployment has since been closed with a signed update fetched for its window, and that took a key and an outside price source, not the program.

**Not a unique deciding print.** The rule bounds the choice to real in-window prints and refuses a later print over an earlier one, but whoever records inside the window sets the price unless someone submits an earlier one. The choice is bounded, not eliminated.

**Not a fair price, and not a model price on the live ladder.** The four markets on the open ladder were created before the opening-price build and opened at the pm-AMM's default rather than at a model's probability. The build that shipped on 2026-12-08 accepts a seed price from the ladder creator, so the next ladder opens where its seed puts it. Neither is a claim that the price is fair: the fair-value model is printed with its fitted volatility and its inputs so that anyone can redo the arithmetic and disagree.

**Not a fixed payout, and not a promise of liquidity.** What a ticket pays is what its four fills bought at the prices they filled at. The pools are thin and we seeded them. LP positions in the pm-AMM earn no fee and lose to arbitrage.

**Not private.** Positions are public token accounts against a public wallet. Anyone can read what you hold and what you paid. We do not hide it and we do not ask for identity to let you in.

**Not a user base.** On the last read, at finalized slot 530872123 on 2026-12-08, the program held 28 tickets from 12 buying wallets. Four of those wallets are ours, five were funded by us before their first purchase, and three are wallets we bought from that are on neither list. Zero were unclassified. Independent users: unknown. The classifier is an address list in [`api/src/team-wallets.json`](../api/src/team-wallets.json), so a wallet that is not on it prints as unclassified, never as an independent user.

**Not a claim that the cap is enforced on chain.** The $4.05 limit is the app's guard. `create_ticket` compares the spend against a balance the buyer's own client supplies, so the program can be only as accurate as that number.

**Not mainnet ready.** Devnet only. No mainnet transaction has ever been sent from this repo and none will be. The verifier refuses a mainnet RPC endpoint outright. Nothing here has been run against real funds, and no plan to do so is implied.

**Not a token, and no airdrop.** Nothing is being distributed. The YES tokens are pm-AMM market tokens on devnet that redeem 1:1 for devnet mUSDC if their rung clears, and there is nothing else to receive.

**Not the first, the best, or better than anyone.** We make no ranking claim and no comparison to any other product. This file names none.

**Not a service with support.** There is no support commitment, no bug bounty and no uptime promise. Devnet RPC can be slow, rate-limited or reset, and a reset would take the accounts with it.

**Not legal, tax or investment advice.** Nothing in this repository or the app is advice about whether to use the product.

If any sentence above turns out to be wrong, that is a defect: it belongs in an issue at [github.com/mohamedwael201193/jumpback](https://github.com/mohamedwael201193/jumpback), and the sentence gets fixed rather than defended.
