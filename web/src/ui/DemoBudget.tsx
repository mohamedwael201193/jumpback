import { useEffect, useState } from 'react';

/**
 * The demo wallet's remaining budget, read live from the drip endpoint.
 *
 * The limit is stated here rather than discovered by a visitor whose purchase
 * fails: the endpoint reports the funder's own devnet balances, and the number of
 * visits is the tighter of what the SOL drip and the mUSDC drip allow. A read that
 * fails prints nothing, because a budget nobody could read is not a budget of zero.
 */
type Budget = {
  funder: string;
  sol: number;
  usdc: number;
  visits: number;
  perVisitSol: number;
  perVisitUsdc: number;
};

export default function DemoBudget() {
  const [b, setB] = useState<Budget | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    fetch('/api/drip')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('no budget'))))
      .then((j: Budget) => { if (live) setB(j); })
      .catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, []);

  if (failed) return null;
  if (!b) {
    return <p className="jb-tiny" style={{ marginTop: 6 }}>Reading the demo wallet&rsquo;s budget&hellip;</p>;
  }
  return (
    <p className="jb-tiny" style={{ marginTop: 6 }}>
      The demo wallet holds <span className="jb-nowrap">{b.sol.toFixed(3)} SOL</span> and{' '}
      <span className="jb-nowrap">{b.usdc.toFixed(0)} mUSDC</span> on devnet, about{' '}
      <span className="jb-nowrap"><b>{b.visits}</b> visit{b.visits === 1 ? '' : 's'}</span> at {b.perVisitSol} SOL and{' '}
      {b.perVisitUsdc} mUSDC each. It is a faucet key, not a treasury.
    </p>
  );
}
