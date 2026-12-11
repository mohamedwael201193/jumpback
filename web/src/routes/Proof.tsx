import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { explorer, PROGRAM_ID } from '../chain/census';
import { FRIDAY } from '../chain/friday';
import { utcTime } from '../chain/settle';
import { settlementLine } from '../chain/settlement';

const PMAMM = 'GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y';
const PYTH = '7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE';
const txLink = (sig: string) => `https://solscan.io/tx/${sig}?cluster=devnet`;
const TEAM_LIST_URL = 'https://raw.githubusercontent.com/mohamedwael201193/jumpback/main/api/src/team-wallets.json';
const TEAM_LIST_HREF = 'https://github.com/mohamedwael201193/jumpback/blob/main/api/src/team-wallets.json';
const AUDIT_LIST_URL = 'https://raw.githubusercontent.com/mohamedwael201193/jumpback/main/api/src/audit-purchases.json';
const BACKTEST_HREF = 'https://github.com/mohamedwael201193/jumpback/blob/main/backtest/README.md';
const AUDIT_LIST_HREF = 'https://github.com/mohamedwael201193/jumpback/blob/main/api/src/audit-purchases.json';

type AuditPurchase = { wallet: string; ticket: string; createdAt: string; note?: string };

// One live read of the API, which reads the program's own accounts on every request.
// Every count on this page comes from this object; nothing is typed in.
interface Stats {
  counts: { tickets: number; rungs: number; prints: number; settled: number; late: number; inGrace?: number; openBeforeEnd?: number; ladders: number; wallets: number };
  buyingWallets?: string[];
  records?: { team: { pubkey: string; class?: string }[] | null; audit: AuditPurchase[] | null };
  readSlot: number;
  readAt: string;
  statement: string;
  source: string;
}

// Recorded on-chain recovery runs. These are transactions, not counts: each one either
// exists at that signature or it does not. The prices, slots and signatures are verbatim.
interface Recovered {
  ladder: string;
  endTs: number;
  print: string;
  printPub: number;
  lagSeconds: number;
  vaa: string;
  printTx: string;
  printSlot: number;
  /** What the print transaction carried, when it is not the usual print plus four records. */
  printTxLabel?: string;
  resolveTx?: string;
  resolveSlot?: number;
  /** One resolve transaction per rung, in the same order as `rungs`, when they were not batched. */
  resolves?: [string, number][];
  rungs: [string, string, string][];
  pays: string;
}
const RECOVERED: Recovered[] = [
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
  {
    ladder: '1796646796',
    endTs: 1796647216,
    print: '61.57066184',
    printPub: 1796647500,
    lagSeconds: 284,
    vaa: '8NrGeDfhyUP7JU68JaShPq5YLeaHGtFgc6Hd3T82wuPr',
    printTx: '3HySD8twJ575q1UJwJvHc8o5dWJDCLe5hyihYHDxXvz1q3pD7ABdQyeTZ281ZKuhB65unNJreehFd5HSPfZii8MG',
    printSlot: 530844884,
    printTxLabel: 'record_print ×4 · the signed update was already on chain, so no PostUpdate here',
    resolves: [
      ['EwYHa5cEsgiWxycKePW8pQNHUqqzRMSkTs61KeRw1ycKDxBTLHfWvsjtwT98AqVHxj2sTUdzgq82KMPqQf6wprE', 530845056],
      ['4P5x1ZVFL5CVUreYoqzEwcF7FnyPa3HKTaMVeHFQsqLaa2wjXqnr7xUfagDMFwvqzuRU32e4PHUHj8hioq2ViJNR', 530845073],
      ['3wkEkAabdwoYYk1gbEJtfDfUykWu1n16K6fqqeXgxY2LdrAx1s2tQWoMxm5HUpdZZumgmowhU7sbbPbcRNzmuHES', 530845082],
      ['4r3xJM5YwVsrPENHktRBWLfBUxiq37FRaToSYNZqpuyGfL68RxEFZJTEhuxeK5v8mzidhxPaqJp2F9uSLLZ38ipg', 530845064],
    ],
    rungs: [
      ['17966467961', '61.55400009', 'YES'],
      ['17966467962', '61.61567744', 'NO'],
      ['17966467963', '61.73903215', 'NO'],
      ['17966467964', '63.52767544', 'NO'],
    ],
    pays: '1.722037 mUSDC on the one Yes rung; the other three settled No and pay nothing',
  },
];

export default function Proof() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [statsFailed, setStatsFailed] = useState(false);
  // One request carries the counts, the buying wallets and both records, so the classification
  // and the numbers beside it come from the same read and cannot disagree.
  useEffect(() => {
    let live = true;
    fetch(`${window.location.origin}/api/stats`)
      .then((r) => r.json())
      .then((s: Stats) => { if (live && s && s.counts) setStats(s); else if (live) setStatsFailed(true); })
      .catch(() => { if (live) setStatsFailed(true); });
    return () => { live = false; };
  }, []);
  // Cards arrive as the reader reaches them, and never stay hidden: a fallback timer reveals
  // everything if the observer is unavailable, and reduced motion skips the transform entirely.
  useEffect(() => {
    const cards = Array.from(document.querySelectorAll('.jb-round'));
    if (!cards.length) return;
    if (!('IntersectionObserver' in window) || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      cards.forEach((el) => el.classList.add('is-in'));
      return;
    }
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target); } });
    }, { rootMargin: '0px 0px -10% 0px', threshold: 0.15 });
    cards.forEach((el) => io.observe(el));
    const fallback = window.setTimeout(() => cards.forEach((el) => el.classList.add('is-in')), 10000);
    return () => { io.disconnect(); window.clearTimeout(fallback); };
  }, [stats]);

  const c = stats?.counts;
  // The grace fields are newer than the rest of the payload. When they are absent the
  // breakdown is unknown, never zero, and the segmented meter is not drawn at all.
  const breakdown = c && typeof c.inGrace === 'number' && typeof c.openBeforeEnd === 'number' && typeof c.late === 'number'
    ? { grace: c.inGrace, before: c.openBeforeEnd, overdue: c.late }
    : null;
  // The settlement sentence comes from the same rule the API uses, so this page and /api/stats
  // cannot describe a grace-window rung differently. Absent fields mean an older read: no sentence.
  const settle = c && typeof c.inGrace === 'number' && typeof c.openBeforeEnd === 'number' && typeof c.late === 'number'
    ? { settled: c.settled, openBeforeEnd: c.openBeforeEnd, inGrace: c.inGrace, overdue: c.late, pastEndOpen: c.inGrace + c.late }
    : null;
  const split = (() => {
    const list = stats?.buyingWallets;
    const teamList = stats?.records?.team;
    const auditList = stats?.records?.audit;
    if (!list || list.length === 0 || !Array.isArray(teamList) || !Array.isArray(auditList)) return null;
    const teamClass: Record<string, string> = {};
    for (const w of teamList) if (w && w.pubkey) teamClass[w.pubkey] = String(w.class || 'unknown');
    const auditBy: Record<string, AuditPurchase> = {};
    for (const a of auditList) if (a && a.wallet) auditBy[a.wallet] = a;
    let ours = 0;
    let funded = 0;
    let mine = 0;
    let unclassified = 0;
    const auditPurchases: AuditPurchase[] = [];
    for (const w of list) {
      const k = teamClass[w];
      if (k === 'team' || k === 'team-not-held') ours += 1;
      else if (k === 'team-funded') funded += 1;
      else if (auditBy[w]) { mine += 1; auditPurchases.push(auditBy[w]); }
      else unclassified += 1;
    }
    return { ours, funded, mine, unclassified, auditPurchases, total: list.length };
  })();

  return (
    <div className="jb-stack" style={{ gap: 14 }}>
      <section className="jb-card">
        <div className="jb-eyebrow">Proof</div>
        <h1 className="jb-h2" style={{ marginTop: 4 }}>What is proven, and where to check it</h1>
        <p className="jb-lead" style={{ marginTop: 8 }}>
          Nothing on this page is a claim you have to take from us. The live counts are decoded from the program&apos;s own
          accounts at page load; the historical cards further down are separate, and each carries its own date and
          signatures.
        </p>
        {c ? (
          <div className="jb-verdict" style={{ marginTop: 16 }}>
            <div className="jb-verdict__main">
              <div className="jb-verdict__n">
                {c.settled}<span className="jb-verdict__of">/{c.rungs}</span>
              </div>
              <div className="jb-verdict__l">rungs settled on chain, Yes or No, by the program itself</div>
            </div>
            <div className="jb-verdict__side">
              <div className="jb-verdict__row">
                <span className="jb-verdict__k">Before expiry</span>
                <span className="jb-verdict__v">{breakdown ? breakdown.before : 'unknown'}</span>
              </div>
              <div className="jb-verdict__row">
                <span className="jb-verdict__k">Waiting to settle, inside the grace</span>
                <span className="jb-verdict__v">{breakdown ? breakdown.grace : 'unknown'}</span>
              </div>
              <div className="jb-verdict__row">
                <span className="jb-verdict__k">Still open after the grace period</span>
                <span className="jb-verdict__v">{breakdown ? breakdown.overdue : 'unknown'}</span>
              </div>
              <a className="jb-cta" href="#evidence">See the evidence<span aria-hidden="true"> →</span></a>
            </div>
          </div>
        ) : (
          <div className="jb-verdict jb-verdict--unread" style={{ marginTop: 16 }}>
            <div className="jb-verdict__main">
              <div className="jb-verdict__n">—</div>
              <div className="jb-verdict__l">the read did not answer</div>
            </div>
            <div className="jb-verdict__side">
              <p className="jb-sub" style={{ margin: 0 }}>
                {statsFailed
                  ? 'Nothing on this page is a count while the chain read is down: the numbers are unknown, not zero.'
                  : 'Reading the program’s accounts…'}
              </p>
            </div>
          </div>
        )}
        {c && (
          <div className="jb-meter" style={{ marginTop: 14 }}>
            {breakdown === null ? (
              <p className="jb-tiny" style={{ margin: 0 }}>
                This read did not return the grace fields, so the breakdown is unknown rather than zero.
              </p>
            ) : (
            <>
            <div className="jb-meter__cells">
              {Array.from({ length: c.rungs }).map((_, i) => (
                <span
                  key={i}
                  className={
                    i < c.settled
                      ? 'jb-meter__c is-settled'
                      : i < c.settled + breakdown.grace
                        ? 'jb-meter__c is-grace'
                        : i < c.settled + breakdown.grace + breakdown.before
                          ? 'jb-meter__c is-before'
                          : 'jb-meter__c is-overdue'
                  }
                />
              ))}
            </div>
            <div className="jb-meter__key">
              <span><i className="jb-meter__c is-settled" /> settled {c.settled}</span>
              <span><i className="jb-meter__c is-grace" /> waiting to settle {breakdown.grace}</span>
              <span><i className="jb-meter__c is-before" /> before expiry {breakdown.before}</span>
              <span><i className="jb-meter__c is-overdue" /> open past the grace {breakdown.overdue}</span>
            </div>
            </>
            )}
          </div>
        )}
        {c && settle && (settle.overdue > 0 || settle.inGrace > 0) && (
          <p className="jb-tiny" style={{ marginTop: 12 }}>{settlementLine(settle)}</p>
        )}
      </section>

      <section className="jb-card">
        <div className="jb-eyebrow">Read live from the program, at page load</div>
        {c ? (
          <>
            <div className="jb-figs">
              <div className="jb-fig jb-fig--lead">
                <div>
                  <div className="jb-fig__l">Tickets bought</div>
                  <div className="jb-fig__n">{c.tickets}</div>
                </div>
                <p className="jb-fig__note">
                  Ticket accounts the program holds, each one written by a purchase.
                </p>
              </div>
              <div className="jb-fig">
                <div className="jb-fig__l">Buying wallets</div>
                <div className="jb-fig__n">{c.wallets}</div>
                <p className="jb-fig__note">Distinct wallets that own at least one ticket.</p>
              </div>
              <div className="jb-fig">
                <div className="jb-fig__l">Ladders created</div>
                <div className="jb-fig__n">{c.ladders}</div>
                <p className="jb-fig__note">Ladder accounts the program has opened.</p>
              </div>
              <div className="jb-fig">
                <div className="jb-fig__l">Rungs</div>
                <div className="jb-fig__n">{c.rungs}</div>
                <p className="jb-fig__note">Rung accounts, one binary market each.</p>
              </div>
              <div className="jb-fig">
                <div className="jb-fig__l">Prints recorded</div>
                <div className="jb-fig__n">{c.prints}</div>
                <p className="jb-fig__note">Rungs with a settlement print written on chain.</p>
              </div>
            </div>
            <p className="jb-tiny" style={{ marginTop: 12 }}>
              Independent users: unknown. Wallets are matched against two recorded lists, and a wallet on neither is
              unclassified, never counted as a user.
            </p>
            <details className="jb-more">
              <summary className="jb-ev__sum">How these figures were read, and who the wallets are</summary>
              <div className="jb-ev__body">
            <div className="jb-foot">
              <p className="jb-foot__h">The read behind those figures</p>
              <p className="jb-tiny">
                One read of <a className="jb-tiny jb-link" href="/api/stats" target="_blank" rel="noreferrer">/api/stats</a> at
                page load, decoded from the program&apos;s own accounts at finalized slot {stats?.readSlot} at {stats?.readAt}.
                Every count on this page comes from that one object, so the numbers cannot disagree with each other.
              </p>
              <p className="jb-tiny">{stats?.statement}</p>
              {split ? (
                <>
                  <div className="jb-machine">
                    Buying wallets on this read: {split.ours} ours · {split.funded} funded by us, not operated by us ·{' '}
                    {split.mine} {split.mine === 1 ? 'audit purchase' : 'audit purchases'} of ours · {split.unclassified} unclassified
                  </div>
                  <div className="jb-machine">
                    Independent users: unknown · {split.unclassified} unclassified
                  </div>
                  <p className="jb-tiny">
                    A wallet counts as ours only if{' '}
                    <a className="jb-tiny jb-link" href={TEAM_LIST_HREF} target="_blank" rel="noreferrer">api/src/team-wallets.json</a>{' '}
                    lists it as a key we hold or a wallet we demonstrably operate. The {split.mine === 1 ? 'wallet' : `${split.mine} wallets`} in
                    the audit bucket {split.mine === 1 ? 'is' : 'are'} off that list because we do not hold the key: ours to
                    account for, not ours to sign, each made by a reviewer through the app&apos;s own burner, and none an
                    independent user of the product:
                  </p>
                  <div className="jb-machine">
                    {split.auditPurchases.map((a) => (
                      <div key={a.ticket}>
                        ticket <a href={explorer(a.ticket)} target="_blank" rel="noreferrer">{a.ticket}</a> bought by{' '}
                        <span className="jb-nowrap">{a.wallet.slice(0, 8)}…</span> at {a.createdAt.replace('T', ' ').replace('Z', ' UTC')}
                        {a.note ? ` (${a.note})` : ''}
                      </div>
                    ))}
                  </div>
                  <p className="jb-tiny">
                    They are recorded, with the slot that created each ticket, in{' '}
                    <a className="jb-tiny jb-link" href={AUDIT_LIST_HREF} target="_blank" rel="noreferrer">api/src/audit-purchases.json</a>.
                    A wallet in neither file prints as unclassified above, never as a user, and the independent-user count
                    stays unknown rather than zero: the classifier is an address list, so a wallet we funded but do not operate
                    could have been driven by anyone, and zero unclassified proves only that every wallet is accounted for.
                  </p>
                </>
              ) : (
                <p className="jb-tiny">
                  Each buying wallet is classified, with how it is known, in{' '}
                  <a className="jb-tiny jb-link" href={TEAM_LIST_HREF} target="_blank" rel="noreferrer">api/src/team-wallets.json</a>;
                  we claim only the wallets listed there.
                </p>
              )}
            </div>
              </div>
            </details>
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
        <h2 className="jb-h2" id="evidence" tabIndex={-1} style={{ marginTop: 0, marginBottom: 6 }}>
          Recovery: three frozen rounds, settled on chain
        </h2>
        <p className="jb-sub" style={{ marginTop: 10 }}>
          <b>This was a real failure.</b> Nobody recorded a print inside those ten-minute windows, so the rounds sat open
          with nothing the program could settle them on. Each was closed afterwards with a signed price update posted from
          outside the program, and without upgrading the program.
        </p>
        <div className="jb-tl" style={{ marginTop: 12 }}>
          <div className="jb-tl__head">The live ladder&apos;s print window, {utcTime(FRIDAY.endTs).slice(0, 10)}</div>
          <div className="jb-tl__row">
            <span className="jb-tl__t">{utcTime(FRIDAY.endTs)}</span>
            <span className="jb-tl__d">window opens: a Pyth print stamped from this moment can settle the round</span>
          </div>
          <div className="jb-tl__row">
            <span className="jb-tl__t">{utcTime(FRIDAY.endTs + 600)}</span>
            <span className="jb-tl__d">window closes: a print stamped inside it still counts if it is recorded later</span>
          </div>
          <div className="jb-tl__row">
            <span className="jb-tl__t">{utcTime(FRIDAY.endTs + 600)}</span>
            <span className="jb-tl__d">resolve becomes legal, once a print is stored: before that the program refuses (TooEarly, 21)</span>
          </div>
        </div>
        {RECOVERED.map((r, i) => {
          const yes = r.rungs.filter(([, , out]) => /yes/i.test(out)).length;
          const no = r.rungs.length - yes;
          return (
            <article key={r.ladder} className="jb-round" style={{ ['--step' as string]: i }}>
              <div className="jb-round__head">
                <span className="jb-round__no">{String(i + 1).padStart(2, '0')}</span>
                <div className="jb-round__id">
                  <div className="jb-round__k">Ladder {r.ladder}</div>
                  <div className="jb-round__v">print {r.print} · {r.lagSeconds} s after the end</div>
                </div>
                <div className="jb-round__tally">
                  <div className="jb-split" aria-hidden="true">
                    <span className="jb-split__yes" style={{ flexGrow: yes || 0.0001 }} />
                    <span className="jb-split__no" style={{ flexGrow: no || 0.0001 }} />
                  </div>
                  <span className="jb-tag jb-tag--yes">{yes} YES</span>
                  <span className="jb-tag jb-tag--no">{no} NO</span>
                </div>
              </div>
              <p className="jb-round__pays">Payout on those rungs: {r.pays}</p>
              <details className="jb-ev">
                <summary className="jb-ev__sum">The update, the print and the resolves</summary>
                <div className="jb-ev__body">
                  <div className="jb-machine">
                    <div>Window end {r.endTs} · print <b>{r.print}</b> published {r.printPub}</div>
                    <div>Signed update reused: <a href={explorer(r.vaa)} target="_blank" rel="noreferrer">{r.vaa}</a></div>
                    <div>{r.printTxLabel ?? 'print + record_print ×4'} · <a href={txLink(r.printTx)} target="_blank" rel="noreferrer">{r.printTx}</a> · slot {r.printSlot}</div>
                    {r.resolveTx && (
                      <div>resolve ×4 · <a href={txLink(r.resolveTx)} target="_blank" rel="noreferrer">{r.resolveTx}</a> · slot {r.resolveSlot}</div>
                    )}
                    {r.resolves?.map(([sig, slot], k) => (
                      <div key={sig}>
                        resolve {r.rungs[k]?.[0]} · <a href={txLink(sig)} target="_blank" rel="noreferrer">{sig}</a> · slot {slot}
                      </div>
                    ))}
                    <div>
                      {r.rungs.map(([id, strike, out]) => (
                        <span key={id} className="jb-nowrap" style={{ marginRight: 14 }}>{id}: strike {strike} → {out}</span>
                      ))}
                    </div>
                  </div>
                </div>
              </details>
            </article>
          );
        })}
        <p className="jb-tiny" style={{ marginTop: 12 }}>
          The price is not ours, and the outcome follows from the print rather than from anyone&apos;s say-so: <code>record_print</code> accepts a print only when
          <span className="jb-nowrap"> end ≤ publish_time ≤ end + 600 s</span>, and every print above sits inside that bound
          (11 s, 26 s and 284 s after their end). On ladder 1796651749 an earlier in-window print had already gone by the time we
          reached it; the one we could recover gives the same three-Yes-one-No outcome.
        </p>
        <details className="jb-more">
          <summary className="jb-ev__sum">How the recovery was done, and what it does not prove</summary>
          <div className="jb-ev__body">
        <p className="jb-sub">
          <b>The limit, stated plainly.</b> This recovery is not permissionless in the way that matters: it needs a price
          source from outside the program. Closing a missed window means obtaining a signed update for that window&apos;s
          seconds, and for the last 22 rungs that was a keyed historical call to the Hermes-compatible endpoint, one signed
          update per window taken as the earliest inside that window, posted through the receiver&apos;s
          <code> postUpdateAtomic</code>: six windows, twelve post transactions, twenty-two resolves, every one with a null
          error. The encoding matters and is worth stating: <code>base64</code>, because <code>hex</code> returns a bare VAA
          that the receiver rejects as an invalid accumulator message.
        </p>
        <p className="jb-sub" style={{ marginTop: 8 }}>
          None of that is something the program can do on its own, which is exactly why it now refuses to settle before the
          recording window has closed. What waits is resolution, not the recording: a print stamped inside the window can
          still be recorded after it closes, as the three below were. Measured from each
          print&apos;s publish_time to the blockTime of the record_print transaction cited above, the three updates we used
          first were 19h34m (70,428 s), 16h53m (60,816 s) and 25h12m (90,763 s) old when we recorded them, and the 25h12m
          one is the longest we have managed.
        </p>
        <p className="jb-sub" style={{ marginTop: 8 }}>
          <b>Who did it in production: us.</b> The settlement crank is a script we run by hand, not a live service, and it
          recorded a print and resolved the round in the same pass, the moment the window opened; those runs predate the resolve
          gate, and the crank now records inside the window and settles only once it has closed. In those runs the outcome was whichever print it happened to see first,
          and an earlier in-window print arriving a second later could not replace it. That is not a hypothetical
          attacker racing the product; it was our own operation, on the rounds it settled. The fix is one clock check in
          <code> resolve</code>: refuse to settle until the recording window has closed, so the earliest in-window print
          has had its chance before an outcome is written.
        </p>
        <p className="jb-sub" style={{ marginTop: 8 }}>
          <b>The claim is the holder&apos;s to sign.</b> The three winning rungs of ladder 1796651749 pay 4.821625 mUSDC
          (1.607420 + 1.607705 + 1.606500) to the ticket holder, and <code>claim_winnings</code> requires the token
          account owner&apos;s signature, so we did not sign it. We simulated it from that wallet&apos;s own accounts
          instead; the pm-AMM returned <span className="jb-mono">&quot;Settled: 1607420 USDC paid&quot;</span> and the
          same for the other two rungs. A simulation is not a payment, and this page does not claim one.
        </p>
          </div>
        </details>
      </section>

      <section className="jb-card">
        <div className="jb-eyebrow">What the ticket&apos;s maximum actually is</div>
        <p className="jb-sub" style={{ marginTop: 8 }}>
          The advertised maximum is a price artefact, not a fixed return: the payout moves with every trade.
        </p>
        <details className="jb-more">
          <summary className="jb-ev__sum">Why the maximum moves</summary>
          <div className="jb-ev__body">
            <p className="jb-sub">
              The rungs are independent pools, so the same $4 buys 6.69 YES at a parity open and 21.34 on the live ladder.
              Saying so is cheaper than being asked, and it makes the live figure above mean something.
            </p>
          </div>
        </details>
      </section>

      <section className="jb-card">
        <div className="jb-eyebrow">The rule, run over 52 weeks of real prices</div>
        <p className="jb-sub" style={{ marginTop: 8 }}>
          208 rung-rounds on real Pyth SOL/USD prices: 34 YES and 174 NO, and every week produced a print inside its window.
          This is a backtest of the rule, not a record of trading: no positions, no payouts, no counterparties, and not
          evidence that anyone used the product.
        </p>
        <details className="jb-more">
          <summary className="jb-ev__sum">The full backtest, its method and its limits</summary>
          <div className="jb-ev__body">
            <p className="jb-sub">
              Over the 52 weeks from 12 December 2025 to 4 December 2026 the resolution rule settled 208 rung-rounds: 34 YES
              and 174 NO. The +3% rung cleared 17 times in 52 weeks, +6% nine times, +9% five and +12% three. Every week
              produced a print inside its ten-minute window, so the rule never failed for want of data; the devnet rounds
              that went unsettled did so because nobody recorded a print, which is an operator failure and not a property
              of the rule. Twenty-six of the 52 weeks settle on the exact signed update the program would consume; the other
              twenty-six predate Pyth&apos;s historical update store and use Pyth&apos;s own one-minute bar open instead,
              which at the minute boundaries these ladders use matches the signed print exactly in every case where both
              exist. This is a backtest of the rule, not a record of trading: it contains no positions, no payouts and no
              counterparties, and it is not evidence that anyone used the product.
            </p>
            <p className="jb-sub">
              One difference from the shipped product, stated rather than left out: the backtest opens each ladder at the
              moment the previous one settled, so each ladder runs a full week, while the shipped product opens ladders by
              hand a few days before expiry and so gives the strike a shorter runway.
            </p>
            <p className="jb-tiny">
              The script and its output are in the repo:{' '}
              <a className="jb-tiny jb-link" href={BACKTEST_HREF} target="_blank" rel="noreferrer">backtest/README.md</a>, with{' '}
              <a className="jb-tiny jb-link" href="https://github.com/mohamedwael201193/jumpback/blob/main/backtest/resolve-backtest.json" target="_blank" rel="noreferrer">the row-by-row JSON</a>{' '}
              it produces. Every row can be checked without a key; the script only needs PYTH_API_KEY to re-fetch.
            </p>
          </div>
        </details>
      </section>

      <section className="jb-card">
        <div className="jb-eyebrow">The programs</div>
        <p className="jb-sub" style={{ marginTop: 8 }}>
          Three on-chain programs and nothing else: this ticket program, the pm-AMM that prices it, and the Pyth receiver
          that holds the price. Every address opens in the explorer.
        </p>
        <details className="jb-more">
          <summary className="jb-ev__sum">The addresses, and how to re-check the build</summary>
          <div className="jb-ev__body">
            <p className="jb-sub">
              Every signature on this page resolves on devnet; <code>npm run verify:chain</code> re-derives the
              program&apos;s build hash and re-checks the recorded transactions.
            </p>
            <div className="jb-machine" style={{ marginTop: 10 }}>
              <div>Ladders and tickets · <a href={explorer(PROGRAM_ID)} target="_blank" rel="noreferrer">{PROGRAM_ID}</a></div>
              <div>pm-AMM pricing · <a href={explorer(PMAMM)} target="_blank" rel="noreferrer">{PMAMM}</a></div>
              <div>Pyth SOL/USD feed · <a href={explorer(PYTH)} target="_blank" rel="noreferrer">{PYTH}</a></div>
            </div>
          </div>
        </details>
      </section>

      <section className="jb-card">
        <div className="jb-eyebrow">The settle rule</div>
        <div className="jb-facts" style={{ marginTop: 10 }}>
          <div className="jb-fact">
            <div className="jb-fact__n">$1.00</div>
            <div className="jb-fact__l">paid per YES token when the printed price finishes above that rung&apos;s strike, and $0.00 when it does not</div>
          </div>
          <div className="jb-fact">
            <div className="jb-fact__n">4</div>
            <div className="jb-fact__l">separate pools, settled rung by rung, so one can pay while the others do not</div>
          </div>
          <div className="jb-fact">
            <div className="jb-fact__n">$4.05</div>
            <div className="jb-fact__l">the app&apos;s own cost guard, not a limit the chain enforces</div>
          </div>
        </div>
        <details className="jb-more">
          <summary className="jb-ev__sum">How the payout and the cost guard actually work</summary>
          <div className="jb-ev__body">
            <p className="jb-sub">
              Each rung is a separate binary market with its own pools: it pays $1.00 per YES token if the settlement price
              printed after the ladder ends is above that rung&apos;s strike, and $0.00 if it is not. The four rungs do not
              share a pool and are not a spread. A ticket holds YES on all four and settles rung by rung; it never pays less
              than zero. The maximum cost is the app&apos;s guard, not the program&apos;s: the program compares the spend
              against a pre-buy balance the client supplies, so its check can only be as accurate as that number.
            </p>
            <p className="jb-tiny">
              A binary market converges to 0 or 1 as the settlement print approaches, not to the strike. What the
              pm-AMM&apos;s liquidity scaling buys is a thinner price impact earlier in the week, which is the reason this
              product is weekly rather than hourly.
            </p>
          </div>
        </details>
      </section>

      <section className="jb-card">
        <div className="jb-eyebrow">Recorded measurements, frozen and dated</div>
        <p className="jb-sub" style={{ marginTop: 8 }}>
          A capture from 2026-12-08 at 05:31:21 UTC, at finalized slot 530718240: not a live read, and not a statement
          about now. The live block above is the number to quote; this one lets the earlier read be checked against the
          same accounts.
        </p>
        <div className="jb-facts" style={{ marginTop: 10 }}>
          <div className="jb-fact">
            <div className="jb-fact__n">19</div>
            <div className="jb-fact__l">tickets from 5 buying wallets at 2026-12-08 05:31:21 UTC</div>
          </div>
          <div className="jb-fact">
            <div className="jb-fact__n">76.000000</div>
            <div className="jb-fact__l">mUSDC of reported spend, with 1.520000 mUSDC of fee derived as 76.000000 × 2%</div>
          </div>
          <div className="jb-fact">
            <div className="jb-fact__n">34</div>
            <div className="jb-fact__l">rounds past their end and still open at that capture, has_print 0 on every one</div>
          </div>
        </div>
        <p className="jb-sub" style={{ marginTop: 10 }}>
          The recovery section above is why this capture no longer matches: it recorded 34 open past-end rungs, and every
          one of them has since been settled. Who bought is classified live in the block above, against both records, and
          that block is the only place to read it.
        </p>
        <details className="jb-more">
          <summary className="jb-ev__sum">The refusals, the buyer wallet and the exact slots</summary>
          <div className="jb-ev__body">
            <div className="jb-machine">
              <div>34 rounds were past their end time and still open, has_print 0 on every one, across 9 ladders · read from the program at 2026-12-08T05:44:30Z, finalized slot 530721531</div>
              <div>2,627 transactions had come back with an error · 2,433 of them were one probe loop we ran on 7 December · then 161 PriceBeforeEnd, 15 TooEarly, 7 TicketTokensMissing, 7 MaxCostExceeded, 3 PrintNotEarlier, 1 NotOpen</div>
              <div>Each of those refusals was the program declining something it could not verify: a print stamped before the end, a print past the settlement window, a reported spend over the cap the caller passed in, a token account it could not read. The cost check reads a pre-buy balance the caller supplies, so the cap is the app&apos;s, twice over: the app refuses to build the purchase and the program refuses the number it is given.</div>
              <div>The published buyer wallet was funded in one transaction signed by the mUSDC mint authority: 1,000 mUSDC,
                5Y21kDPwfFyypW4GXVQoV91VSsjubavffES6oDqSFsR4yBs4gM2k2gufdaopKaumtmhm74aVVgf6smKCQbbzUASN</div>
            </div>
          </div>
        </details>
      </section>

      <Link className="jb-btn jb-btn--ghost jb-btn--onfield" to="/app">Back to overview</Link>
    </div>
  );
}
