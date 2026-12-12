import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';

// The compact traction panel: who bought, split by the classifier we already keep, with the
// slot the numbers were read at. It is the same read as /api/stats and the same rule as the
// full panel on the proof page: a wallet counts as ours only if team-wallets.json names it, a
// wallet in audit-purchases.json is ours to account for but not ours to sign, and a wallet in
// neither file prints as unclassified, never as a user. No claim beyond that.
interface Stats {
  counts: { tickets: number; wallets: number };
  buyingWallets?: string[];
  records?: { team: { pubkey: string; class?: string }[] | null; audit: { wallet: string }[] | null };
  readSlot: number;
  readAt: string;
}

export default function TractionSplit() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    let timer: number | undefined;
    // One failed read is usually a cold function or an RPC hiccup, not a dead endpoint. A judge
    // who lands in that window would see an empty panel, so try twice more before saying so.
    const retry = (n: number) => {
      if (!live) return;
      if (n >= 2) { setFailed(true); return; }
      timer = window.setTimeout(() => attempt(n + 1), 1500);
    };
    const attempt = (n: number) => {
      fetch(`${window.location.origin}/api/stats`)
        .then((r) => r.json())
        .then((s: Stats) => { if (!live) return; if (s && s.counts) setStats(s); else retry(n); })
        .catch(() => retry(n));
    };
    attempt(0);
    return () => { live = false; if (timer) window.clearTimeout(timer); };
  }, []);

  const split = (() => {
    const list = stats?.buyingWallets;
    const team = stats?.records?.team;
    const audit = stats?.records?.audit;
    if (!list || list.length === 0 || !Array.isArray(team) || !Array.isArray(audit)) return null;
    const cls: Record<string, string> = {};
    for (const w of team) if (w && w.pubkey) cls[w.pubkey] = String(w.class || 'unknown');
    const audited = new Set(audit.filter((a) => a && a.wallet).map((a) => a.wallet));
    let ours = 0;
    let funded = 0;
    let mine = 0;
    let unclassified = 0;
    for (const w of list) {
      const k = cls[w];
      if (k === 'team' || k === 'team-not-held') ours += 1;
      else if (k === 'team-funded') funded += 1;
      else if (audited.has(w)) mine += 1;
      else unclassified += 1;
    }
    return { ours, funded, mine, unclassified, total: list.length };
  })();

  return (
    <section className="jb-card">
      <div className="jb-card__head">
        <div className="jb-eyebrow">Who bought, decoded from the program&apos;s own accounts</div>
        <Link className="jb-tiny jb-link" to="/app/proof">the full split</Link>
      </div>
      {failed && <p className="jb-tiny">The stats read did not come back, so this panel shows nothing rather than an old number. Reload to try again.</p>}
      {!failed && !stats && <p className="jb-tiny">Reading the program&apos;s accounts…</p>}
      {stats && !split && (
        <p className="jb-tiny">
          {stats.counts.tickets} tickets from {stats.counts.wallets} buying wallets, read at finalized slot{' '}
          {String(stats.readSlot)} on {stats.readAt}.
        </p>
      )}
      {stats && split && (
        <>
          <div className="jb-mono" style={{ fontSize: 13, marginTop: 8 }}>
            Buying wallets on this read: {split.ours} ours · {split.funded} funded by us, not operated by us ·{' '}
            {split.mine} {split.mine === 1 ? 'audit purchase' : 'audit purchases'} of ours · {split.unclassified} unclassified
          </div>
          <div className="jb-mono" style={{ fontSize: 13, marginTop: 4 }}>
            Independent users: unknown · {split.unclassified} unclassified
          </div>
          <p className="jb-tiny" style={{ marginTop: 6 }}>
            {stats.counts.tickets} tickets from {stats.counts.wallets} buying wallets, read at finalized slot{' '}
            {stats.readSlot} at {stats.readAt} by{' '}
            <a className="jb-tiny jb-link" href="/api/stats" target="_blank" rel="noreferrer">/api/stats</a>. A wallet counts
            as ours only if{' '}
            <a className="jb-tiny jb-link" href="https://github.com/mohamedwael201193/jumpback/blob/main/api/src/team-wallets.json" target="_blank" rel="noreferrer">team-wallets.json</a>{' '}
            names it. A wallet in neither that list nor the audit record prints as unclassified, never as an independent
            user, so this line says unknown while that count is not zero.
          </p>
        </>
      )}
    </section>
  );
}
