import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchCensus, explorer, PROGRAM_ID, type Census } from '../chain/census';

const PMAMM = 'GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y';
const PYTH = '7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE';

export default function Proof() {
  const [census, setCensus] = useState<Census | null>(null);
  useEffect(() => {
    let live = true;
    fetchCensus().then((c) => { if (live) setCensus(c); }).catch(() => setCensus({ tickets: [], ladders: [], rounds: [], source: 'unavailable' }));
    return () => { live = false; };
  }, []);
  const now = Date.now() / 1000;
  const open = (census?.ladders ?? []).filter((l) => l.endTs > now).length;

  return (
    <div className="jb-stack" style={{ gap: 14 }}>
      <section className="jb-card">
        <div className="jb-eyebrow">Proof</div>
        <h1 className="jb-h2" style={{ marginTop: 4 }}>What is proven, and where to check it</h1>
        <p className="jb-sub" style={{ marginTop: 6 }}>
          Nothing on this page is a claim you have to take from us. Each line is either an account you can open in the
          explorer or a measurement with the method and the date printed next to it.
        </p>
      </section>

      <section className="jb-card">
        <div className="jb-eyebrow">Read live from the program</div>
{census !== null && (
        <div className="jb-kpi" style={{ marginTop: 10 }}>
          <div>
            <div className="jb-kpi__value">{census.tickets.length}</div>
            <div className="jb-kpi__label">Tickets bought</div>
          </div>
          <div>
            <div className="jb-kpi__value">{census.ladders.length}</div>
            <div className="jb-kpi__label">Ladders created</div>
          </div>
          <div>
            <div className="jb-kpi__value">{open}</div>
            <div className="jb-kpi__label">Open now</div>
          </div>
        </div>
        )}
        <p className="jb-tiny" style={{ marginTop: 10 }}>
          {census?.source === 'live'
            ? 'Counted from the program\'s own accounts at page load, by account size: tickets are 242 bytes, ladders 70. No indexer, no database, no cached list.'
            : census?.source === 'unavailable'
              ? 'The devnet RPC did not answer, so these counts are unknown rather than zero. Reload to try again.'
              : 'These three counts are read from the program itself on every load, by account size: tickets are 242 bytes, ladders 70. No indexer, no database, no cached list. They fill in as soon as the devnet RPC answers.'}
        </p>
      </section>

      <section className="jb-card">
        <div className="jb-eyebrow">The programs</div>
        <p className="jb-sub" style={{ marginTop: 8 }}>
          Jumpback is three on-chain programs and nothing else: this ticket program, the pm-AMM pricing program, and the Pyth receiver that holds the price. Every signature on this page resolves on devnet; `npm run verify:chain` re-derives the program's build hash and re-checks the recorded transactions.
        </p>
        <div className="jb-mono" style={{ fontSize: 13, marginTop: 10, lineHeight: 1.9 }}>
          <div>Ladders and tickets · <a href={explorer(PROGRAM_ID)} target="_blank" rel="noreferrer">{PROGRAM_ID}</a></div>
          <div>pm-AMM pricing · <a href={explorer(PMAMM)} target="_blank" rel="noreferrer">{PMAMM}</a></div>
          <div>Pyth SOL/USD feed · <a href={explorer(PYTH)} target="_blank" rel="noreferrer">{PYTH}</a></div>
        </div>
      </section>

      <section className="jb-card">
        <div className="jb-eyebrow">The settle rule</div>
        <p className="jb-sub" style={{ marginTop: 8 }}>
          Each rung is a separate binary market with its own pools: it pays $1.00 per YES token if the settlement price
          printed after the ladder ends is above that rung&apos;s strike, and $0.00 if it is not. The four rungs do not
          share a pool and are not a spread, so one rung can pay while the others do not. A ticket holds YES on all four
          and settles rung by rung; it never pays less than zero, and the program will not write a receipt past the ticket's $4.05 maximum cost.
        </p>
        <p className="jb-tiny" style={{ marginTop: 8 }}>
          A binary market converges to 0 or 1 as the settlement print approaches, not to the strike. What the pm-AMM&apos;s
          liquidity scaling buys is a thinner price impact earlier in the week, which is the reason this product is
          weekly rather than hourly.
        </p>
      </section>

      <section className="jb-card">
        <div className="jb-eyebrow">Traction, read from the program</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '14px 20px', marginTop: 10 }}>
          <div>
            <div className="jb-kpi__value">19</div>
            <div className="jb-kpi__label">Tickets</div>
          </div>
          <div>
            <div className="jb-kpi__value">5</div>
            <div className="jb-kpi__label">Buyer wallets</div>
          </div>
          <div>
            <div className="jb-kpi__value">76.000000</div>
            <div className="jb-kpi__label">mUSDC swapped</div>
          </div>
          <div>
            <div className="jb-kpi__value">1.520000</div>
            <div className="jb-kpi__label">mUSDC fees, derived</div>
          </div>
          <div>
            <div className="jb-kpi__value">0</div>
            <div className="jb-kpi__label">External wallets</div>
          </div>
        </div>
        <p className="jb-sub" style={{ marginTop: 10 }}>
          One account read in a single pass at 2026-12-08 05:31:21 UTC, at finalized slot 530718240: the Ticket accounts,
          their owners, and the mUSDC each ticket actually spent. Devnet mUSDC, no value.
        </p>
        <div className="jb-mono" style={{ fontSize: 13, marginTop: 10, lineHeight: 1.9 }}>
          <div>
            76 rungs, four on each of the 19 tickets. Every ticket is <span className="jb-nowrap">4.000000 mUSDC</span>, so the
            volume is one size repeated: 11 tickets on the still-open Friday ladder, and one each on the eight others.
          </div>
          <div style={{ marginTop: 8 }}>
            The fee is derived, not measured. The pm-AMM holds reserves and cumulative distributions and no fee accumulator, so
            the fee is the swapped amount times <span className="jb-nowrap">SWAP_FEE_BPS = 200</span>, which is
            <span className="jb-nowrap"> 76.000000 x 2% = 1.520000 mUSDC</span>. It is arithmetic on the volume, not fee income
            read off an account.
          </div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '14px 20px', marginTop: 14 }}>
          <div className="jb-mono" style={{ fontSize: 13, display: 'flex', flexDirection: 'column', gap: 3 }}>
            <span className="jb-tiny">Bought by team test wallets</span>
            <b className="jb-nowrap">19 tickets from 5 wallets</b>
            <span className="jb-tiny">76.000000 mUSDC</span>
          </div>
          <div className="jb-mono" style={{ fontSize: 13, display: 'flex', flexDirection: 'column', gap: 3 }}>
            <span className="jb-tiny">Bought by external wallets</span>
            <b>0</b>
            <span className="jb-tiny">no visitor has bought a ticket</span>
          </div>
          <div className="jb-mono" style={{ fontSize: 13, display: 'flex', flexDirection: 'column', gap: 3 }}>
            <span className="jb-tiny">Unclassified wallets</span>
            <b>0</b>
            <span className="jb-tiny">0 tickets</span>
          </div>
        </div>
        <p className="jb-tiny" style={{ marginTop: 10 }}>
          A wallet is never counted as external by default: each one is matched against the recorded team list first, then by
          funding shape, and anything left over is unclassified rather than counted as a stranger.
        </p>
        <p className="jb-tiny" style={{ marginTop: 6 }}>
          The block above is a recorded read and will age. The live count, read at the moment you open it:{' '}
          <a className="jb-tiny jb-link" href="https://jumpback-rho.vercel.app/api/stats" target="_blank" rel="noreferrer">
            https://jumpback-rho.vercel.app/api/stats
          </a>
        </p>
      </section>

      <section className="jb-card">
        <div className="jb-eyebrow">Recorded measurements</div>
        <p className="jb-sub" style={{ marginTop: 8 }}>
          These numbers are not live reads. They come from replaying the program&apos;s own transaction history on
          7 December 2026, and they are printed with their method so you can re-run it.
        </p>
        <div className="jb-mono" style={{ fontSize: 13, marginTop: 10, lineHeight: 1.9 }}>
          <div>2,627 transactions came back with an error · 2,433 of them are one probe loop we ran on 7 December · then 161 PriceBeforeEnd, 15 TooEarly, 7 TicketTokensMissing, 7 MaxCostExceeded, 3 PrintNotEarlier, 1 NotOpen</div>
          <div>The refusals are the point. This program is built to refuse what it cannot verify: a print before the end, a print past the settlement window, a spend over the cap, a token account it cannot read. Every guard below was fired on devnet before it was trusted.</div>
          <div>34 rounds are past their end time and still open, has_print 0 on every one, across 9 ladders · read from the program at 2026-12-08T05:44:30Z, finalized slot 530721531</div>
          <div>The replay above, taken on 7 December, counted 33 across 8: this line is the live read, not the replay</div>
          <div>The published buyer wallet was funded from the sponsors&apos; own devnet faucet: 1,000 mUSDC, one transaction,
            5Y21kDPwfFyypW4GXVQoV91VSsjubavffES6oDqSFsR4yBs4gM2k2gufdaopKaumtmhm74aVVgf6smKCQbbzUASN</div>
        </div>
        <p className="jb-tiny" style={{ marginTop: 8 }}>
          Refusals are the program rejecting a buy it could not honour (stale or missing market state, an amount below
          the minimum out, a ladder already closed). We publish the count rather than the success rate alone: it is the
          honest measure of how much of the build actually landed on the first pass.
        </p>
      </section>

      <Link className="jb-btn jb-btn--ghost" to="/app">Back to overview</Link>
    </div>
  );
}
