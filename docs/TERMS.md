# Terms of use

**Effective 2026-12-08.** These terms cover the Jumpback app at https://jumpback-rho.vercel.app and the program it calls on Solana devnet. They were written by the team and have not been reviewed by a lawyer; they are not legal advice. They exist so that what you are agreeing to is stated in one place instead of being left to a footer.

## 1. What you are using

A devnet demonstration of a weekly payoff ticket on SOL/USD: four binary markets on the official pm-AMM, created from one Pyth print, settled by a keyless program PDA at Friday 20:00 UTC. No mainnet transaction has ever been sent from this repo, and none will be. The SOL and mUSDC involved are devnet tokens with no value: they cannot be bought, sold or redeemed for anything.

The program is `9Gcq1FxxE4sPwL3E4cZJtw5Djq28t9wPuC5RitQYyYpa` on devnet. The deployed binary's sha256, its size and its last-deploy slot are published in [`api/src/program-build.json`](../api/src/program-build.json), and `cd api && npm install && npm run verify:chain` re-derives them from RPC without a wallet or an API key.

## 2. Who it is for, and where it is not offered

It is not offered as a financial product, to anyone, in any jurisdiction. It is a technical demonstration published as a hackathon entry: anyone with a devnet wallet can use it, and no eligibility screen, identity check, geofence or sanctions filter stands in the way. [`docs/GEOFENCE.md`](GEOFENCE.md) states where we do not offer it and what would have to be built before anything of value shipped.

## 3. What you pay, and where the money goes

- **To us: nothing.** We charge no fee and take no cut of a purchase. The pm-AMM's 1% creator share on the markets we create accrues to our creator PDA on devnet, in devnet mUSDC we cannot sell.
- **To the market: the price.** A ticket is four buys of YES, one per rung, and each fill pays the pm-AMM's fee out of what you spend. At the four-rung ticket size the fee is about $0.08 inside the $4.00. The fee is 2% of each buy, and it splits: 1% of the buy goes to the protocol DAO, 1% to the market's creator account, and the remaining 98% into the pool. That split is pinned by a test against the deployed pm-AMM, not asserted here (test 20 in `program/tests`).
- **The cap is the app's.** The app will not sign a purchase above $4.05. That cap is enforced by the client, not by the program: `create_ticket` compares what you spent against a balance your own client reports, so the program can be only as accurate as that number. This is risk 6 in [`docs/RISK.md`](RISK.md).
- **Nothing of yours is held for you.** We run no vault holding your money and keep no account for you. Your mUSDC moves to the pm-AMM's vaults when you buy, and the YES tokens land in a token account you own.

## 4. What you get

A claim on each rung you bought, redeemable for devnet mUSDC at 1:1 if that rung's strike clears at settlement. A rung pays whether or not the others do. What a ticket pays is whatever the four fills bought at the prices they filled at, which moves with every trade: it is not a fixed return and there is no promised amount. A print exactly on a strike settles NO. A rung that does not clear is worth zero and there is no refund.

## 5. Your keys and your transactions

Every purchase and every claim is signed by you, from your own wallet. We never ask for a seed phrase or a private key, and the app cannot move funds that are not in the wallet you connect. The no-wallet route makes a burner key inside your browser; it exists only in that page, and once you close it neither we nor you can recover it. Claiming a winning rung is your own transaction: the app has no Collect button, and the pm-AMM requires the signature of the token account's owner.

## 6. What we control

- **The code.** The ProgramData upgrade authority is `BRP1rUzFFc36Y3zDYZqX8niqModUtcTrgpZDmATSxynK`, a burner key we hold, and we used it on 2026-12-08 to ship the build this document describes. Whoever holds that key can replace the program, and that includes us. The settlement path itself has no key of ours: `resolve` takes no outcome argument and is signed by a program PDA.
- **The app and the docs.** We can change or take down the app and this repository at any time.
- **The ladder is not ours to change.** The four rungs of an open ladder are existing accounts. We cannot alter their strikes, their end time or their settlement once they are created.

## 7. What we do not promise

[`docs/NON-CLAIMS.md`](NON-CLAIMS.md) is the list, one line per claim someone might read into this product. The short version: no return, no hedge against a real loss, no audit, no immutability, no guarantee that a rung settles, no privacy, no users.

## 8. The risks

[`docs/RISK.md`](RISK.md) states each risk beside the mechanism that creates it, including the two the app has no switch for: who records the deciding print, and the fact that a missed window is not refunded.

## 9. No warranty, and where the risk sits

The software is provided as is, with no warranty of any kind, express or implied, including fitness for a particular purpose. You use it at your own risk. We accept no liability for any loss arising from your use of it, and nothing here transfers risk to us. Devnet is not a stable environment: a reset would take the accounts with it, and nobody would be made whole.

Nothing here is advice about whether to use the product, and we are not asking you to rely on any statement in it.

## 10. Defects

Open an issue at [github.com/mohamedwael201193/jumpback](https://github.com/mohamedwael201193/jumpback). There is no bug bounty and no support commitment. A way to take devnet tokens that are not yours is a defect worth reporting, not a feature.

## 11. Changes

These terms change with the repository. Each version carries the date it took effect and the commit that introduced it, so the git history is the record of what applied when.

## 12. The documents

- [`docs/RISK.md`](RISK.md) — the risks, each tied to the mechanism that creates it
- [`docs/NON-CLAIMS.md`](NON-CLAIMS.md) — what this product does not promise
- [`docs/GEOFENCE.md`](GEOFENCE.md) — where it is not offered, and what would have to be built first
- [`docs/TICKET-EVIDENCE.md`](TICKET-EVIDENCE.md) — every devnet transaction, and which build each one proves
