import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchCensus, explorer, PROGRAM_ID, type Census } from '../chain/census';

const usd = (n: number) => `$${n.toFixed(2)}`;
const when = (unix: number) =>
  new Date(unix * 1000).toISOString().replace('T', ' ').slice(0, 16) + ' UTC';

export default function Activity() {
  const [census, setCensus] = useState<Census | null>(null);
  useEffect(() => {
    let live = true;
    fetchCensus().then((c) => { if (live) setCensus(c); }).catch(() => setCensus({ tickets: [], ladders: [], source: 'unavailable' }));
    return () => { live = false; };
  }, []);

  const tickets = census?.tickets ?? [];
  const ladders = census?.ladders ?? [];
  const endOf = (id: number) => ladders.find((l) => l.ladderId === id)?.endTs ?? 0;

  return (
    <div className="jb-stack" style={{ gap: 14 }}>
      <section className="jb-card">
        <div className="jb-eyebrow">Activity</div>
        <h1 className="jb-h2" style={{ marginTop: 4 }}>
          {census === null ? 'Reading the program…' : census.source === 'unavailable'
            ? 'The chain read failed'
            : `${tickets.length} ticket${tickets.length === 1 ? '' : 's'} bought on devnet`}
        </h1>
        <p className="jb-sub" style={{ marginTop: 6 }}>
          {census === null
            ? 'Every row here is a real devnet account. This page reads the program when it loads, so it cannot show anything that is not on chain.'
            : census.source === 'unavailable'
              ? 'The devnet RPC did not answer, so this page cannot tell you what is on chain. It is not saying there is nothing: reload to try again.'
              : 'Read from the program account itself when this page loaded. Every row is an account that exists on devnet, with a link to the explorer. These are fills, not quotes: the YES count is what the money bought at that moment, and the pool has moved since, so the live quote on the ticket page will not match an old fill.'}
        </p>
        {census?.source === 'live' && (
          <p className="jb-tiny" style={{ marginTop: 8 }}>
            Live read · {ladders.length} ladders · program{' '}
            <a href={explorer(PROGRAM_ID)} target="_blank" rel="noreferrer">{PROGRAM_ID.slice(0, 8)}…</a>
          </p>
        )}
      </section>

      {tickets.length > 0 && (
        <section className="jb-card" style={{ padding: 0 }}>
          {tickets.map((t) => {
            const end = endOf(t.ladderId);
            return (
              <div key={t.pubkey} className="jb-row" style={{ padding: '14px 16px', borderTop: '1px solid var(--line)' }}>
                <div className="jb-row__main">
                  <div className="jb-mono" style={{ fontSize: 14 }}>{when(t.createdAt)}</div>
                  <div className="jb-row__sub" style={{ marginTop: 3 }}>
                    Four rungs on ladder {t.ladderId}
                    {end ? ` · settles ${when(end)}` : ''} · paid {usd(t.paidUsd)} ·{' '}
                    {t.tokens[0].toFixed(4)} YES per rung · {t.avgCents.toFixed(1)}c average per YES
                  </div>
                  <div className="jb-tiny" style={{ marginTop: 4 }}>
                    <a href={explorer(t.pubkey)} target="_blank" rel="noreferrer">
                      {t.pubkey.slice(0, 10)}… on explorer
                    </a>
                  </div>
                </div>
                <div className="jb-mono" style={{ fontSize: 13 }}>cap {usd(t.capUsd)}</div>
              </div>
            );
          })}
        </section>
      )}

      {census?.source === 'live' && tickets.length === 0 && (
        <section className="jb-card">
          <p className="jb-sub">The program has no ticket accounts on devnet right now.</p>
        </section>
      )}

      <Link className="jb-btn jb-btn--ghost" to="/app">Back to overview</Link>
    </div>
  );
}
