import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { explorer, PROGRAM_ID } from '../chain/census';

const PMAMM = 'GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y';
const PYTH = '7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE';
const txLink = (sig: string) => `https://solscan.io/tx/${sig}?cluster=devnet`;
const TEAM_LIST_URL = 'https://raw.githubusercontent.com/mohamedwael201193/jumpback/main/api/src/team-wallets.json';
const TEAM_LIST_HREF = 'https://github.com/mohamedwael201193/jumpback/blob/main/api/src/team-wallets.json';
const AUDIT_LIST_URL = 'https://raw.githubusercontent.com/mohamedwael201193/jumpback/main/api/src/audit-purchases.json';
const AUDIT_LIST_HREF = 'https://github.com/mohamedwael201193/jumpback/blob/main/api/src/audit-purchases.json';

type AuditPurchase = { wallet: string; ticket: string; createdAt: string; note?: string };

// One live read of the API, which reads the program's own accounts on every request.
// Every count on this page comes from this object; nothing is typed in.
interface Stats {
  counts: { tickets: number; rungs: number; prints: number; settled: number; late: number; ladders: number; wallets: number };
  buyingWallets?: string[];
  readSlot: number;
  readAt: string;
  statement: string;
  source: string;
}

// Recorded on-chain recovery runs. These are transactions, not counts: each one either
// exists at that signature or it does not. The prices, slots and signatures are verbatim.
const RECOVERED = [
  {
    ladder: '1796651749',
    endTs: 1796652169,
    print: '61.08851167',
    printPub: 1796652195,
    lagSeconds: 26,
    vaa: 'GLFyq4KB4LaXjfH1sEc3Gep8KhxfpKRdCZx8PZJ4aSv2',
    printTx: 'TSJ4gqtpykBRzUD6RmShrq285a9ir4ute9jKR5Qdfz3dJogzwU8SHHzaNnkTdTuEzPebY1DPyDbXHYH26qXEe6E',
    printSlot: 530779658,
    resolveTx: 'ZeDPdTCK2UUHhU7NYqfKnfYKdUpuG4sAeCWej24yfMUsxm3rAphiQSr2ydeHahL8orqVajKGyfMxMCe6HNm78b7',
    resolveSlot: 530779664,
    rungs: [
      ['17966517492', '60.84371927', 'YES'],
      ['17966517494', '62.73176261', 'NO'],
      ['17966517491', '60.78281465', 'YES'],
      ['17966517493', '60.96552852', 'YES'],
    ],
    pays: '1.607420 + 1.607705 + 1.606500 mUSDC',
  },
  {
    ladder: '1796661074',
    endTs: 1796661494,
    print: '60.23757942',
    printPub: 1796661505,
    lagSeconds: 11,
    vaa: '6txaX4GaFymgwBTGnvV6gC6mFf3mAFU8CkW9tMJ877sm',
    printTx: '55xigSM6YRT8WsosKT7BnyaAkirs4bYpnJ1FNewkn1VBMhzQdD5b1zCfEtg1rbq4FqCZJduJibC6opVosPHGgYcu',
    printSlot: 530778400,
    resolveTx: '2jZLVZgmkMouhjoVwUYiUP5ZFv34fdiqxpxXJvo8XrPQ7twAQPjY2BCJ96iWQiMRUVQZAeKJrda6gpk5C9oSXdx4',
    resolveSlot: 530778422,
    rungs: [
      ['17966610741', '60.24962184', 'NO'],
      ['17966610742', '60.30999220', 'NO'],
      ['17966610743', '60.43073293', 'NO'],
      ['17966610744', '62.18147344', 'NO'],
    ],
    pays: 'nothing: all four rungs settled No',
  },
];

export default function Proof() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [statsFailed, setStatsFailed] = useState(false);
  // The team list is the only place a wallet can be claimed as ours, and it is the same
  // file the README and the risk page point at. Read from the repo, never copied in here,
  // so it cannot drift from the record it is supposed to be.
  const [teamClass, setTeamClass] = useState<Record<string, string> | null>(null);
  useEffect(() => {
    let live = true;
    fetch(TEAM_LIST_URL)
      .then((r) => r.json())
      .then((j: { wallets?: { pubkey: string; class?: string }[] }) => {
        if (!live || !j || !Array.isArray(j.wallets)) return;
        const m: Record<string, string> = {};
        for (const w of j.wallets) if (w && w.pubkey) m[w.pubkey] = String(w.class || 'unknown');
        setTeamClass(m);
      })
      .catch(() => {});
    return () => { live = false; };
  }, []);
  // The purchases we made ourselves, so a wallet off the team list is not read as a stranger.
  // Same file the README points at; nothing about it is typed into this page.
  const [audit, setAudit] = useState<Record<string, AuditPurchase> | null>(null);
  useEffect(() => {
    let live = true;
    fetch(AUDIT_LIST_URL)
      .then((r) => r.json())
      .then((j: { purchases?: AuditPurchase[] }) => {
        if (!live || !j || !Array.isArray(j.purchases)) return;
        const m: Record<string, AuditPurchase> = {};
        for (const x of j.purchases) if (x && x.wallet) m[x.wallet] = x;
        setAudit(m);
      })
      .catch(() => {});
    return () => { live = false; };
  }, []);
  useEffect(() => {
    let live = true;
    const url = `${window.location.origin}/api/stats`;
    fetch(url)
      .then((r) => r.json())
      .then((s: Stats) => { if (live && s && s.counts) setStats(s); else if (live) setStatsFailed(true); })
      .catch(() => { if (live) setStatsFailed(true); });
    return () => { live = false; };
  }, []);
  const c = stats?.counts;
  // Same read, same slot: the wallet list above is the one /api/stats decoded, so the split
  // can never disagree with the counters beside it.
  const split = (() => {
    const list = stats?.buyingWallets;
    if (!teamClass || !list || list.length === 0) return null;
    let ours = 0;
    let funded = 0;
    let mine = 0;
    let unclassified = 0;
    const auditPurchases: AuditPurchase[] = [];
    for (const w of list) {
      const k = teamClass[w];
      if (k === 'team' || k === 'team-not-held') ours += 1;
      else if (k === 'team-funded') funded += 1;
      else if (audit && audit[w]) { mine += 1; auditPurchases.push(audit[w]); }
      else unclassified += 1;
    }
    return { ours, funded, mine, unclassified, auditPurchases, total: list.length };
  })();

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
        <div className="jb-eyebrow">Recovery: frozen rungs, settled on chain</div>
        <p className="jb-sub" style={{ marginTop: 8 }}>
          The program refuses to settle on a print it cannot verify, so a rung whose ten-minute settlement window passed
          with nobody recording a print stays open forever. That is a real failure and it happened here. Both ladders
          below were past their end with no print recorded; both are now settled, by posting a price update that was
          already signed and on chain, and without upgrading the program.
        </p>
        {RECOVERED.map((r) => (
          <div key={r.ladder} className="jb-mono" style={{ fontSize: 13, marginTop: 14, lineHeight: 1.9 }}>
            <div><b>Ladder {r.ladder}</b> · window end {r.endTs} · print <b>{r.print}</b> published {r.printPub} ({r.lagSeconds} s after the end)</div>
            <div>Signed update reused: <a href={explorer(r.vaa)} target="_blank" rel="noreferrer">{r.vaa}</a></div>
            <div>print + record_print ×4 · <a href={txLink(r.printTx)} target="_blank" rel="noreferrer">{r.printTx}</a> · slot {r.printSlot}</div>
            <div>resolve ×4 · <a href={txLink(r.resolveTx)} target="_blank" rel="noreferrer">{r.resolveTx}</a> · slot {r.resolveSlot}</div>
            <div>
              {r.rungs.map(([id, strike, out]) => (
                <span key={id} className="jb-nowrap" style={{ marginRight: 14 }}>{id}: strike {strike} → {out}</span>
              ))}
            </div>
            <div>Ticket payout on those rungs: {r.pays}</div>
          </div>
        ))}
        <p className="jb-tiny" style={{ marginTop: 12 }}>
          The price is not ours and the outcome is not chosen: <code>record_print</code> accepts a print only when
          <span className="jb-nowrap"> end ≤ publish_time ≤ end + 600 s</span>, and both prints above sit inside that bound
          (11 s and 26 s after their end). On ladder 1796651749 the earliest in-window print (4 s after the end,
          61.06785976) was already unrecoverable when we got there; the 26-second print we could recover gives the same
          three-Yes-one-No outcome.
        </p>
        <p className="jb-sub" style={{ marginTop: 10 }}>
          <b>The limit, stated plainly.</b> This recovery is not permissionless. It reuses a guardian-signed update the
          devnet pusher had already posted, and the pusher reclaims that account: a scan of 32 in-window updates for
          ladder 1796646796 found every encoded VAA account already gone. So a missed window is recoverable in practice
          only while the signed update is still on chain, minutes to hours after the fact, not indefinitely. Closing this
          properly needs a program upgrade: record the print while the window is live, or let the program accept a
          signed update at any time.
        </p>
        <p className="jb-sub" style={{ marginTop: 8 }}>
          <b>The claim is the holder&apos;s to sign.</b> The three winning rungs of ladder 1796651749 pay 4.821625 mUSDC
          (1.607420 + 1.607705 + 1.606500) to the ticket holder, and <code>claim_winnings</code> requires the token
          account owner&apos;s signature, so we did not sign it. We simulated it from that wallet&apos;s own accounts
          instead; the pm-AMM returned <span className="jb-mono">&quot;Settled: 1607420 USDC paid&quot;</span> and the
          same for the other two rungs. A simulation is not a payment, and this page does not claim one.
        </p>
      </section>

      <section className="jb-card">
        <div className="jb-eyebrow">Read live from the program, at page load</div>
        {c ? (
          <>
            <div className="jb-kpi" style={{ marginTop: 10 }}>
              <div><div className="jb-kpi__value">{c.tickets}</div><div className="jb-kpi__label">Tickets bought</div></div>
              <div><div className="jb-kpi__value">{c.wallets}</div><div className="jb-kpi__label">Buying wallets</div></div>
              <div><div className="jb-kpi__value">{c.ladders}</div><div className="jb-kpi__label">Ladders created</div></div>
              <div><div className="jb-kpi__value">{c.rungs}</div><div className="jb-kpi__label">Rungs</div></div>
              <div><div className="jb-kpi__value">{c.prints}</div><div className="jb-kpi__label">Prints recorded</div></div>
              <div><div className="jb-kpi__value">{c.settled}</div><div className="jb-kpi__label">Settled</div></div>
              <div><div className="jb-kpi__value">{c.late}</div><div className="jb-kpi__label">Past end, still open</div></div>
            </div>
            <p className="jb-tiny" style={{ marginTop: 10 }}>
              One read of <a className="jb-tiny jb-link" href="/api/stats" target="_blank" rel="noreferrer">/api/stats</a> at
              page load, decoded from the program&apos;s own accounts at finalized slot {stats?.readSlot} at {stats?.readAt}.
              Every count on this page comes from that one object, so the numbers cannot disagree with each other.
            </p>
            <p className="jb-tiny" style={{ marginTop: 6 }}>{stats?.statement}</p>
            {split ? (
              <>
                <div className="jb-mono" style={{ fontSize: 13, marginTop: 10 }}>
                  Buying wallets on this read: {split.ours} ours · {split.funded} funded by us, not operated by us ·{' '}
                  {split.mine} {split.mine === 1 ? 'audit purchase' : 'audit purchases'} of ours · {split.unclassified} unclassified
                </div>
                <div className="jb-mono" style={{ fontSize: 13, marginTop: 4 }}>
                  {split.unclassified === 0
                    ? 'Independent users: 0'
                    : `Independent users: unknown · ${split.unclassified} unclassified`}
                </div>
                <p className="jb-tiny" style={{ marginTop: 6 }}>
                  A wallet counts as ours only if{' '}
                  <a className="jb-tiny jb-link" href={TEAM_LIST_HREF} target="_blank" rel="noreferrer">api/src/team-wallets.json</a>{' '}
                  lists it as a key we hold or a wallet we demonstrably operate. The {split.mine === 1 ? 'wallet' : `${split.mine} wallets`} in
                  the audit bucket {split.mine === 1 ? 'is' : 'are'} off that list because we do not hold the key, and {split.mine === 1 ? 'it is' : 'they are'} ours all the same:
                </p>
                <div className="jb-mono" style={{ fontSize: 13, marginTop: 4, lineHeight: 1.9 }}>
                  {split.auditPurchases.map((a) => (
                    <div key={a.ticket}>
                      ticket <a href={explorer(a.ticket)} target="_blank" rel="noreferrer">{a.ticket}</a> bought by{' '}
                      <span className="jb-nowrap">{a.wallet.slice(0, 8)}…</span> at {a.createdAt.replace('T', ' ').replace('Z', ' UTC')}
                      {a.note ? ` (${a.note})` : ''}
                    </div>
                  ))}
                </div>
                <p className="jb-tiny" style={{ marginTop: 6 }}>
                  They are recorded, with the slot that created each ticket, in{' '}
                  <a className="jb-tiny jb-link" href={AUDIT_LIST_HREF} target="_blank" rel="noreferrer">api/src/audit-purchases.json</a>.
                  A wallet in neither file prints as unclassified above, never as a user: while that count is not zero this
                  line says unknown rather than zero, because a wallet we have not recorded is not yet anything.
                </p>
              </>
            ) : (
              <p className="jb-tiny" style={{ marginTop: 6 }}>
                Each buying wallet is classified, with how it is known, in{' '}
                <a className="jb-tiny jb-link" href={TEAM_LIST_HREF} target="_blank" rel="noreferrer">api/src/team-wallets.json</a>;
                we claim only the wallets listed there.
              </p>
            )}
          </>
        ) : (
          <p className="jb-sub" style={{ marginTop: 8 }}>
            {statsFailed
              ? 'The devnet read did not answer, so these counts are unknown rather than zero. Reload to try again.'
              : 'Reading the program\u2019s accounts\u2026'}
          </p>
        )}
      </section>

      <section className="jb-card">
        <div className="jb-eyebrow">The programs</div>
        <p className="jb-sub" style={{ marginTop: 8 }}>
          Jumpback is three on-chain programs and nothing else: this ticket program, the pm-AMM pricing program, and the
          Pyth receiver that holds the price. Every signature on this page resolves on devnet; `npm run verify:chain`
          re-derives the program&apos;s build hash and re-checks the recorded transactions.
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
          and settles rung by rung; it never pays less than zero, and the program will not write a receipt past the
          ticket&apos;s $4.05 maximum cost.
        </p>
        <p className="jb-tiny" style={{ marginTop: 8 }}>
          A binary market converges to 0 or 1 as the settlement print approaches, not to the strike. What the pm-AMM&apos;s
          liquidity scaling buys is a thinner price impact earlier in the week, which is the reason this product is
          weekly rather than hourly.
        </p>
      </section>

      <section className="jb-card">
        <div className="jb-eyebrow">Recorded measurements, frozen and dated</div>
        <p className="jb-sub" style={{ marginTop: 8 }}>
          This block is a capture, not a live read, and nothing in it is a statement about now. It was taken on
          2026-12-08 at 05:31:21 UTC at finalized slot 530718240. The live block above is the number to quote; this one is
          here so the earlier read can be checked against the same accounts.
        </p>
        <div className="jb-mono" style={{ fontSize: 13, marginTop: 10, lineHeight: 1.9 }}>
          <div>At that read: 19 tickets from 5 buying wallets, 76.000000 mUSDC swapped, 1.520000 mUSDC of swap fee derived as 76.000000 x 2%</div>
          <div>34 rounds were past their end time and still open, has_print 0 on every one, across 9 ladders · read from the program at 2026-12-08T05:44:30Z, finalized slot 530721531</div>
          <div>2,627 transactions had come back with an error · 2,433 of them were one probe loop we ran on 7 December · then 161 PriceBeforeEnd, 15 TooEarly, 7 TicketTokensMissing, 7 MaxCostExceeded, 3 PrintNotEarlier, 1 NotOpen</div>
          <div>Each of those refusals was the program declining something it could not verify: a print stamped before the end, a print past the settlement window, a spend over the cap, a token account it could not read.</div>
          <div>The published buyer wallet was funded from the sponsors&apos; own devnet faucet: 1,000 mUSDC, one transaction,
            5Y21kDPwfFyypW4GXVQoV91VSsjubavffES6oDqSFsR4yBs4gM2k2gufdaopKaumtmhm74aVVgf6smKCQbbzUASN</div>
        </div>
        <p className="jb-tiny" style={{ marginTop: 8 }}>
          The recovery section above is why this capture no longer matches: it recorded 34 open past-end rungs, and the
          recovery settles eight of them. Who bought is classified live in the block above, against both records, and is
          the only place to read it.
        </p>
      </section>

      <Link className="jb-btn jb-btn--ghost" to="/app">Back to overview</Link>
    </div>
  );
}
