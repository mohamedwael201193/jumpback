# Where this is not offered

Jumpback is a devnet demonstration. This file says where we do not offer it, what is true about enforcement today, and what would have to exist before anything carrying value shipped.

## What this file is, and what it is not

It is a statement of where we offer the product, written by the team. It is not a filter: there is no geofence in the program, in the app or at the RPC endpoint, and nothing in this repository can stop a person in any country from opening the page with a devnet wallet. What is true today is in §2, and it is uncomfortable.

## 1. Where we do not offer it

- **Anywhere, as a financial product.** The product is a demonstration, not an offering. We do not offer it for sale, we take no payment for it, and there is nothing with value to buy it with.
- **Any jurisdiction in which buying or selling a token whose payoff depends on a market price is a regulated activity, unless and until that jurisdiction's requirements are met.** The list below is illustrative, drawn from where such activity is most clearly regulated. It is not legal advice and it is not exhaustive; before anything carrying value ships, this list is replaced by a per-jurisdiction opinion rather than a paragraph.
  - the United States of America and its territories
  - Canada
  - the United Kingdom
  - the European Union and the wider European Economic Area
  - Switzerland
  - Japan, Singapore, South Korea, Australia and New Zealand
- **Any country or region subject to comprehensive sanctions,** including the regions named in the US Treasury's comprehensive programmes at the time of writing. That list changes; before anything carrying value ships it is read from the issuing authority on the day, not copied from here.
- **Anyone acting for a person in the categories above,** and anyone we know or reasonably suspect to be doing so.

## 2. What is actually true today

- **There is no geofence, no KYC, no identity check, no eligibility screen and no sanctions filter** in the program or the app. Anyone with a devnet wallet and a faucet can use it. [`docs/RISK.md`](RISK.md) states this in the risk disclosure, and this file does not soften it.
- **The tokens carry no value,** which is the only reason this is tolerable for a demonstration. mUSDC and SOL on devnet cannot be sold or redeemed for anything.
- **We do not advertise, market or solicit in any jurisdiction.** The app is reachable because a hackathon entry has to be reachable. There is no campaign, no referral scheme, no paid placement and no outreach to retail users anywhere.
- **Two things are enforced, and neither is a geofence.** The app refuses to sign a purchase above $4.05, and the verifier refuses a mainnet RPC endpoint outright. Both are client-side, and both are stated as such in [`docs/TERMS.md`](TERMS.md).

## 3. What would have to be built before anything carrying value shipped

None of this exists. It is listed so that the gap is a plan rather than a surprise.

1. **A block at the edge, not only in the app.** A region decision made at the server and at the RPC endpoint, so a client cannot skip it by calling the program directly.
2. **A wallet screen.** A sanctions and risk screen on the connected wallet before the first transaction, with the provider named and the refresh interval stated.
3. **A terms gate with a record.** Signed acceptance of [`docs/TERMS.md`](TERMS.md) tied to the wallet, kept as evidence of what was accepted and when.
4. **An eligibility regime per market.** Whatever the target jurisdictions require, obtained per jurisdiction, with the opinion published in this repo rather than summarised.
5. **A documented blocklist and a kill switch.** Who can add an address or a region, on what evidence, and a single instruction that stops new purchases without touching settlement.
6. **A named operator.** A legal entity, a registered address and a person accountable for the above. There is none today.

Until those exist, the honest statement is the one at the top of this file: the product is not offered to anyone as a financial product, and nothing enforces that but our own restraint.

## 4. If you are in one of the places listed in §1

Do not use it. Nothing here is for you, and no feature of it is designed for you. If you want to read the code or the tests, they are public, and reading them is not use.

## 5. Asking, and changing this policy

Open an issue at [github.com/mohamedwael201193/jumpback](https://github.com/mohamedwael201193/jumpback). This file changes with the repository, and each version carries the date it took effect.

**Effective 2026-12-08.**
