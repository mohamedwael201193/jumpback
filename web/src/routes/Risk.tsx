// The risk disclosure and terms page. Content is docs/RISK.md in this repo, rendered as
// plain text with no markdown dependency and no network reads: the ladder's end date comes from
// the ladder config, so the page cannot name a Friday that has already passed. A static page a
// judge can find from the rail. Links out to the repo are absolute because this page is served from the app.
import { Link } from 'react-router-dom';
import { endClock, endDateLabel } from '../chain/friday';

const REPO = 'https://github.com/mohamedwael201193/jumpback';

function Risk({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <div style={{ marginTop: 14 }}>
      <div className="jb-row__key" style={{ display: 'block', marginBottom: 4 }}>
        {n}. {title}
      </div>
      <p className="jb-sub" style={{ margin: 0 }}>{children}</p>
    </div>
  );
}

function Bullet({ children }: { children: React.ReactNode }) {
  return (
    <li className="jb-sub" style={{ marginTop: 6 }}>{children}</li>
  );
}

export default function RiskPage() {
  return (
    <div className="jb-stack" style={{ gap: 14 }}>
      <section className="jb-card">
        <div className="jb-card__head">
          <div>
            <div className="jb-eyebrow">Risk disclosure and terms sketch</div>
            <h1 className="jb-h2">What can go wrong, and who this is not for</h1>
          </div>
          <Link className="jb-btn jb-btn--sm jb-btn--ghost" to="/app">Back to overview</Link>
        </div>
        <p className="jb-lead" style={{ marginTop: 10 }}>
          <b>What this page is.</b> The terms are the document that governs your use of the app; this page is a
          plain-language summary of the mechanisms, written by the people who built them and not reviewed by counsel.
          Nothing on this page is an offer, a solicitation, or a promise of any return. It exists so that a reader can see
          the risks stated in one place instead of having to infer them from the code. A longer version of these risks, with the sources, is in the repository at{' '}
          <a className="jb-link" href={`${REPO}/blob/main/docs/RISK.md`} target="_blank" rel="noreferrer">docs/RISK.md</a>. The
          terms of use, the list of things this product does not promise and the policy on where it is not offered are separate
          documents, linked under <b>The terms, in full</b> below.
        </p>
      </section>

      <section className="jb-card">
        <div className="jb-eyebrow">What this is</div>
        <p className="jb-sub" style={{ marginTop: 6 }}>
          A devnet-only demonstration of a weekly payoff ticket on SOL/USD. No mainnet transaction has ever been sent from
          this repo, and none will be. The mUSDC and SOL involved are devnet tokens with no value. The product ladder open
          now settles on {endDateLabel} at {endClock}, and the payout, if any, is paid in devnet mUSDC.
        </p>
        <div className="jb-eyebrow" style={{ marginTop: 14 }}>Who it is not for</div>
        <p className="jb-sub" style={{ marginTop: 6 }}>
          There is no geofence, no KYC, no identity check, no eligibility screen and no sanctions filter: anyone with a
          devnet wallet and a faucet can use it. If you are looking for a regulated financial product, this is not one and
          it is not offered as one. Treat it as a technical demonstration.
        </p>
      </section>

      <section className="jb-card">
        <div className="jb-eyebrow">The risks, each tied to the mechanism that creates it</div>
        <Risk n={1} title="A rung settles only on an in-window print, and a missed window still needs one.">
          Each rung settles on a Pyth print whose publish_time falls in [end, end + 600 s], and there is no void
          instruction, no timeout and no refund. The window bounds the print's publish_time, not when record_print is
          called: the instruction never reads the clock, so a round stays open and settles on the earliest in-window print
          anyone records before the window closes, however late that print was recorded. A missed window needs a signed Pyth update stamped inside it, obtained from somewhere other than the live push
          account. We did that for every stranded rung on this deployment: a keyed historical call to the
          Hermes-compatible endpoint, base64-encoded, posted through the receiver's postUpdateAtomic, six windows and
          twenty-two resolves, every one with a null error. The proof page's recovery section carries the runs and the
          method. It needs a price source outside the program, which is not something the program can do for itself. If
          none is ever recorded, the rung never settles, resolve reverts with NoPrint (23), and nothing refunds the money.
          This is not hypothetical: rounds on devnet have been in that state, and each has since been closed that way. The
          proof page's live count, under "Past the resolve grace, still open", is the number to quote; this page does not
          restate it, because a number written here would go stale while the chain moved.
        </Risk>
        <Risk n={2} title="The print rule bounds the choice; it does not make the deciding print unique.">
          Inside the window a later print is refused (PrintNotEarlier, Custom 24) and an earlier one replaces it, so the
          stored price can only be a real print from inside the window and nobody can invent one. But whoever records first
          inside that window sets the price unless someone submits an earlier in-window print. The choice is bounded, not
          eliminated.
        </Risk>
        <Risk n={3} title="A resolver can freeze an unfavourable print, and the program does not stop them.">
          record_print refuses once a round is settled (NotOpen, Custom 20) and resolve marks the round settled on the
          stored print, so the print is replaceable only until the first resolution. After that it is final. Resolution is
          permissionless, and record_print never reads the clock: it accepts any print whose publish_time falls inside the
          window whenever the call is made. So a holder of YES can wait, find an in-window print above their strike, and record it
          days after the window closed. What they can no longer do is resolve on it before the window is over: since the
          2026-12-08 13:57 UTC upgrade, resolve refuses with TooEarly (21) until end + 600 s, so the choice stays open for
          the whole window and the earliest in-window print anyone records by then is the one that decides. The surviving
          risk is narrower but real: the print that decides is recorded inside the window, and any holder, including a
          holder of the losing side, can still be the one who records it.
        </Risk>
        <Risk n={4} title="A rung the program creates is not tradeable until someone seeds its market.">
          create_round sends SOL to the auth PDA and deposits no USDC into the pm-AMM vault, so a rung created only
          through our own instructions cannot be bought until liquidity is added. Every tradeable rung on devnet exists
          because we seeded it. That is a completeness limit of this build, not a hidden one: it is stated here because
          it is cheaper to state than to be asked. The same auth PDA also holds about 0.016 SOL per rung, 0.064 SOL for a
          full ladder, which no instruction can move out: that SOL is locked, it is real, and it is the buyer's cost of
          creating a ladder rather than a fee anyone collects. The fund itself pays rent, not liquidity: the lamports
          cover the market, the two mints, the vault and the metadata accounts, about 0.034 SOL of a 0.3 SOL fund, the
          surplus parks in the auth PDA and never moves again, and the vault opens at zero. "Each round is funded with a
          fixed amount" would be the wrong sentence; this is what the amount does.
        </Risk>
        <Risk n={5} title="The program is upgradeable.">
          The settlement path has no team key: resolve takes no outcome from its caller (it derives the side from the stored print and passes it to the market maker) and is signed by a program PDA. The
          upgrade path does: the ProgramData authority is a burner key we hold, and whoever holds it can replace the code.
          That is a real trust assumption for anything that depends on this program, and it is stated rather than glossed.
        </Risk>
        <Risk n={6} title="The purchase cap is enforced by the app, not by the chain.">
          The program's cost check compares the mUSDC spent against a pre-buy balance the client supplies, so it can only
          be as accurate as the number the client reports. The $4.05 cap a user sees is the app's guard. It protects a
          buyer whose client reports what it actually paid; it is not a protocol-level limit.
        </Risk>
        <Risk n={7} title="Prices come from thin pools we seeded.">
          The four markets are pm-AMM pools, and the liquidity in them is ours. LPs in the pm-AMM earn no fee and lose to
          arbitrage. A ticket's maximum payout is whatever the four $1 buys bought at the prices when they filled, so it
          moves with every trade and is not a fixed return. The same $4 is worth about 6.69 on a ladder that has barely
          traded (1,673,695 YES for 1,000,000 mUSDC on rung 1, the buy the quote model in api/src/quote.js is validated
          against) and 21.344187 on the Friday ladder after the recorded 04:24:01 UTC buy. The app prints the live figure
          for the ladder you are on, with its read slot: it read $15.35 for the four legs at 09:37 UTC on 8 December 2026.
        </Risk>
        <Risk n={8} title="No audit.">
          The program, the app and the verifier have not had a third-party security review. The code is public, the
          deployed binary's hash is published and the chain verifier re-derives it, but none of that is an audit.
        </Risk>
        <Risk n={9} title="Some ladders are demos.">
          Ladders with near-spot strikes and short lives exist to show the full lifecycle end to end; their strikes are
          labelled DEMO on chain and they are not the +3/+6/+9/+12 product ladder.
        </Risk>
        <Risk n={10} title="Devnet is not a stable environment.">
          Devnet RPC can be slow, rate-limited or reset, and a reset would take the accounts with it. The app prints the
          slot or the time beside every live figure for that reason; a quote is only good at its read slot.
        </Risk>
        <Risk n={11} title="A one-way door on the price feed.">
          record_print requires the print's exponent to equal the exponent stored when the ladder was created. If Pyth
          rescales the SOL/USD feed, every print is refused with Custom 10, no print is ever stored, and resolve then
          reverts NoPrint forever. There is no refund path. It needs Pyth to rescale, so it is unlikely, but it is
          permanent, and it sits next to the missed-window risk rather than behind it.
        </Risk>
        <Risk n={12} title="Round ids are squattable.">
          The pm-AMM's market-id namespace is global, so anyone can initialize market N first, take authority over it, and
          our create_round for round N then fails permanently. The mitigation costs nothing and needs no upgrade: stop
          choosing sequential ids and derive them as ladder_id times 1000 plus the rung index, or from a salted hash, so
          the next id is not guessable. That change is not in yet; the ids this build created are still sequential, and
          this card will say so until it is.
        </Risk>
        <Risk n={13} title="The build warns about stack frames in a dependency.">
          The SBF verifier prints stack-frame warnings for the ed25519 functions in crypto_common, frames of roughly 4.2k
          to 8.3k bytes against a 4k limit. They are in dependency code, they were present before the opening-price change,
          and the binary that carries them passes all twenty program tests. They are left alone deliberately rather than tidied
          at the deadline, and they are stated here rather than left for a reader of the build log to find.
        </Risk>
      </section>

      <section className="jb-card">
        <div className="jb-eyebrow">What we do not claim</div>
        <ul style={{ margin: '8px 0 0', paddingLeft: 18 }}>
          <Bullet>
            We do not claim users. A wallet counts as ours only if the team list names it, and the list carries the
            classification rule and the funding evidence, in{' '}
            <a className="jb-link" href={`${REPO}/blob/main/api/src/team-wallets.json`} target="_blank" rel="noreferrer">api/src/team-wallets.json</a>;
            a wallet off that list whose purchase we ran ourselves is not a user either, and those are named, with the
            ticket PDA and the slot that created it, in{' '}
            <a className="jb-link" href={`${REPO}/blob/main/api/src/audit-purchases.json`} target="_blank" rel="noreferrer">api/src/audit-purchases.json</a>.
            The counts are in the README's traction section.
          </Bullet>
          <Bullet>We do not claim a hedge against a real loss. The payout is devnet mUSDC.</Bullet>
          <Bullet>
            We do not claim the deciding print is unique, that a resolver will wait for the best print, that settlement
            cannot be missed, or that the program is immutable.
          </Bullet>
          <Bullet>We do not claim any expected return, yield or profit.</Bullet>
        </ul>
      </section>

      <section className="jb-card">
        <div className="jb-eyebrow">Terms sketch</div>
        <ul style={{ margin: '8px 0 0', paddingLeft: 18 }}>
          <Bullet>
            <b>As is.</b> The software is provided as is, with no warranty of any kind, and used at your own risk.
          </Bullet>
          <Bullet>
            <b>No fees to us.</b> We charge nothing. The pm-AMM's 1% creator share accrues to our creator PDA on devnet.
          </Bullet>
          <Bullet>
            <b>No account, no data.</b> There is no sign-up and no server-side account. The app never asks for a seed
            phrase or a private key, and it cannot move funds that are not in the wallet you connect.
          </Bullet>
          <Bullet>
            <b>Devnet only.</b> No mainnet transaction will be sent from this repo, and the verifier refuses a mainnet RPC
            endpoint outright.
          </Bullet>
          <Bullet>
            <b>Defects.</b> Open an issue on the repository. There is no bug bounty and no support commitment.
          </Bullet>
        </ul>
      </section>

      <section className="jb-card">
        <div className="jb-eyebrow">The terms, in full</div>
        <ul style={{ margin: '8px 0 0', paddingLeft: 18 }}>
          <Bullet>
            <a className="jb-link" href={`${REPO}/blob/main/docs/TERMS.md`} target="_blank" rel="noreferrer">docs/TERMS.md</a> — the
            terms of use: what you pay, what you get, what we control, and where the risk sits.
          </Bullet>
          <Bullet>
            <a className="jb-link" href={`${REPO}/blob/main/docs/NON-CLAIMS.md`} target="_blank" rel="noreferrer">docs/NON-CLAIMS.md</a> —
            one line per claim this product does not make, with the truth beside it.
          </Bullet>
          <Bullet>
            <a className="jb-link" href={`${REPO}/blob/main/docs/GEOFENCE.md`} target="_blank" rel="noreferrer">docs/GEOFENCE.md</a> —
            where it is not offered, what is enforced today, and what would have to be built before anything carrying value shipped.
          </Bullet>
        </ul>
      </section>

      <section className="jb-card">
        <div className="jb-eyebrow">Where the evidence is</div>
        <ul style={{ margin: '8px 0 0', paddingLeft: 18 }}>
          <Bullet>
            <a className="jb-link" href={`${REPO}#readme`} target="_blank" rel="noreferrer">README.md</a> — the honest-limits
            section, the negative tests, and the traction counts with their derivations.
          </Bullet>
          <Bullet>
            <a className="jb-link" href={`${REPO}/blob/main/docs/TICKET-EVIDENCE.md`} target="_blank" rel="noreferrer">docs/TICKET-EVIDENCE.md</a> —
            every devnet transaction, and which build each one proves.
          </Bullet>
          <Bullet>
            <Link className="jb-link" to="/app/proof">The proof page</Link> — the same claims with the chain reads that back
            them, in the app.
          </Bullet>
        </ul>
      </section>
    </div>
  );
}
