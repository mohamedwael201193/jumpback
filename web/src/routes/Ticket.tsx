import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useConnection, useWallet } from '@solana/wallet-adapter-react';
import { PublicKey, Transaction } from '@solana/web3.js';

import Connect from '../ui/Connect';
import Receipt, { Stamp } from '../ui/Receipt';
import { useFridayQuote } from '../ui/useLive';
import {
  BUY_RAW_PER_RUNG, CU_BUY, CU_PREP, CU_TICKET, FRIDAY, MIN_OUT_BPS, USDC_MINT,
  ata, buildPrepIx, buildSwapIx, buildTicketIx, cuIx, findFreeTicketId, ticketPda,
} from '../chain/friday';
import { PROGRAM_ID } from '../chain/friday';

const usd = (n: number, d = 2) => `$${n.toFixed(d)}`;
const solscan = (sig: string) => `https://solscan.io/tx/${sig}?cluster=devnet`;

type Status = 'idle' | 'run' | 'ok' | 'fail';
interface Line { label: string; status: Status; sig?: string; note?: string }

export default function TicketRoute() {
  const { connection } = useConnection();
  const { publicKey, connected, sendTransaction } = useWallet();
  const { quote } = useFridayQuote();

  const [open, setOpen] = useState(false);
  const [lines, setLines] = useState<Line[]>([]);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ sigs: string[]; yesRaw: number[]; preUsdc: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [balances, setBalances] = useState<{ usdc: number | null; sol: number | null }>({ usdc: null, sol: null });

  const q = quote?.tag === 'LIVE' ? quote.quote : null;

  useEffect(() => {
    let alive = true;
    if (!publicKey) { setBalances({ usdc: null, sol: null }); return; }
    (async () => {
      try {
        const [sol, tok] = await Promise.all([
          connection.getBalance(publicKey),
          connection.getTokenAccountBalance(ata(USDC_MINT, publicKey)).catch(() => null),
        ]);
        if (alive) setBalances({ sol: sol / 1e9, usdc: tok ? Number(tok.value.amount) : 0 });
      } catch {
        if (alive) setBalances({ usdc: null, sol: null });
      }
    })();
    return () => { alive = false; };
  }, [publicKey, connection]);

  const enough = useMemo(() => {
    if (balances.usdc === null || balances.sol === null) return null;
    return balances.usdc >= BUY_RAW_PER_RUNG * 4 && balances.sol >= 0.02;
  }, [balances]);

  const setLine = (i: number, patch: Partial<Line>) =>
    setLines((prev) => prev.map((l, k) => (k === i ? { ...l, ...patch } : l)));

  async function buy() {
    if (!publicKey || !q) return;
    setError(null);
    setDone(null);
    setBusy(true);
    const sigs: string[] = [];
    const plan: Line[] = [
      { label: 'Create the four token accounts', status: 'idle' },
      { label: 'Swap 1: rungs +3% and +6%', status: 'idle' },
      { label: 'Swap 2: rungs +9% and +12%', status: 'idle' },
      { label: 'Write the ticket on chain', status: 'idle' },
    ];
    setLines(plan);

    try {
      // 1. ATA prep (idempotent)
      setLine(0, { status: 'run' });
      // 13 creates do not fit one transaction (1264 bytes against the 1232 limit),
      // so they go out in batches. Idempotent, so a retry is safe.
      const prepIxs = buildPrepIx(publicKey);
      let prepSig = '';
      for (let i = 0; i < prepIxs.length; i += 4) {
        const prep = new Transaction().add(cuIx(CU_PREP), ...prepIxs.slice(i, i + 4));
        prepSig = await sendTransaction(prep, connection);
        await connection.confirmTransaction(prepSig, 'confirmed');
        sigs.push(prepSig);
      }
      setLine(0, { status: 'ok', sig: prepSig });

      // Balances before the first buy. The ticket records the deltas, not the balances:
      // a wallet can hold several token accounts for one mint, and a balance carries
      // every earlier ticket with it.
      const preUsdc = Number((await connection.getTokenAccountBalance(ata(USDC_MINT, publicKey))).value.amount);
      const yesBefore: number[] = [];
      for (const r of FRIDAY.rungs) {
        try {
          const b = await connection.getTokenAccountBalance(ata(new PublicKey(r.yes), publicKey));
          yesBefore.push(Number(b.value.amount));
        } catch {
          yesBefore.push(0);
        }
      }

      // 2 and 3. two swaps per tx, the proven devnet path
      const pairs: [number, number][] = [[1, 2], [3, 4]];
      for (let p = 0; p < pairs.length; p++) {
        const idx = p + 1;
        setLine(idx, { status: 'run' });
        const tx = new Transaction().add(cuIx(CU_BUY));
        for (const rung of pairs[p]) {
          const r = q.rungs[rung - 1];
          const minOut = Math.floor(r.yesOutRaw * (MIN_OUT_BPS / 10000));
          tx.add(buildSwapIx(publicKey, rung, BUY_RAW_PER_RUNG, minOut));
        }
        const sig = await sendTransaction(tx, connection);
        await connection.confirmTransaction(sig, 'confirmed');
        sigs.push(sig);
        setLine(idx, { status: 'ok', sig });
      }

      // 4. read the real YES balances, then write the ticket
      setLine(3, { status: 'run' });
      const yesRaw: number[] = [];
      for (let i = 0; i < FRIDAY.rungs.length; i++) {
        const r = FRIDAY.rungs[i];
        try {
          const b = await connection.getTokenAccountBalance(ata(new PublicKey(r.yes), publicKey));
          yesRaw.push(Math.max(0, Number(b.value.amount) - yesBefore[i]));
        } catch {
          yesRaw.push(0);
        }
      }
      const id = await findFreeTicketId(connection, publicKey);
      if (id === null) throw new Error('This wallet already holds three tickets on this ladder.');
      const ttx = new Transaction().add(cuIx(CU_TICKET), buildTicketIx(publicKey, id, yesRaw, preUsdc));
      const tSig = await sendTransaction(ttx, connection);
      await connection.confirmTransaction(tSig, 'confirmed');
      sigs.push(tSig);
      setLine(3, { status: 'ok', sig: tSig });

      setDone({ sigs, yesRaw, preUsdc });
      setOpen(false);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      const friendly = /reject|declin|denied|cancel/i.test(msg)
        ? 'You closed the wallet prompt. The step you were on did not send; the steps above it did.'
        : msg;
      setError(friendly);
      setLines((prev) => prev.map((l) => (l.status === 'run' ? { ...l, status: 'fail', note: friendly } : l)));
    } finally {
      setBusy(false);
    }
  }

  const ticketAddr = publicKey ? ticketPda(publicKey, FRIDAY.ladderId, 1) : null;

  return (
    <div className="jb-stack" style={{ gap: 14 }}>
      <section className="jb-card">
        <div className="jb-card__head">
          <div>
            <div className="jb-eyebrow">Your ticket</div>
            <h1 className="jb-h2">Buy the jump before payday</h1>
          </div>
          <Link className="jb-btn jb-btn--sm jb-btn--ghost" to="/app">Back to overview</Link>
        </div>
        <p className="jb-sub" style={{ maxWidth: 680 }}>
          One ticket, four rungs on the official pm-AMM. Each rung pays if SOL is above its strike at Friday 20:00 UTC.
          The most you can lose is the ticket price, and the price you see is read from the four markets right now.
        </p>
      </section>

      <div className="grid gap-4 xl:grid-cols-[1.4fr_1fr]">
        <section className="jb-card">
          <div className="jb-card__head">
            <div className="jb-eyebrow">The four rungs</div>
            {q && <span className="jb-chip jb-chip--live"><span className="jb-dot jb-dot--pulse" />LIVE QUOTE</span>}
          </div>
          {q ? (
            <div className="jb-rows">
              {q.rungs.map((r, i) => (
                <div className="jb-row" key={r.rung} style={{ gridTemplateColumns: '1.1fr 1fr 1fr 1fr', gap: 8 }}>
                  <div>
                    <div className="jb-row__key">+{(r.offsetBps / 100).toFixed(0)}%</div>
                    <div className="jb-row__sub">{usd(r.strikeUsd)}</div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div className="jb-row__val">{(q.payoutPerRungUsd[i] ?? 0).toFixed(2)}</div>
                    <div className="jb-row__sub">
                      YES at {((q.payoutPerRungUsd[i] ?? 0) > 0 ? 100 / (q.payoutPerRungUsd[i] as number) : 0).toFixed(1)}c average
                    </div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div className="jb-row__val">{usd(BUY_RAW_PER_RUNG / 1e6)}</div>
                    <div className="jb-row__sub">cost</div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div className="jb-row__val jb-good">{usd(q.payoutPerRungUsd[i] ?? 0)}</div>
                    <div className="jb-row__sub">pays if it lands, $1 a YES</div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="jb-sub">Reading the four markets. No price is shown until a real one comes back.</p>
          )}
          <p className="jb-tiny" style={{ marginTop: 10 }}>
            Every ticket buys in all four markets at once, so all four have moved together: $4.00 of buying has the near
            rung quoting about 91c and the other three about 87c. The near rung sits higher because more YES has been
            taken out of it — its pool holds about a third less YES than the other three do. That is the pm-AMM working
            with a thin pool, not a pricing error.
          </p>
          <p className="jb-tiny" style={{ marginTop: 10 }}>
            Prices are the pm-AMM's own implied YES for 1 mUSDC in, computed from the live reserves. The payout column is
            the YES you would actually receive, not a projection.
          </p>
        </section>

        <section className="jb-card">
          <div className="jb-card__head">
            <div className="jb-eyebrow">Before you sign</div>
          </div>
          <div className="jb-rows">
            <div className="jb-row" style={{ gridTemplateColumns: '1fr auto' }}>
              <span className="jb-row__key">Ticket, four rungs</span>
              <span className="jb-row__val">{q ? usd(q.totalGrossUsd) : '—'}</span>
            </div>
            <div className="jb-row" style={{ gridTemplateColumns: '1fr auto' }}>
              <span className="jb-row__key">pm-AMM fee, inside it</span>
              <span className="jb-row__val">{q ? usd(q.totalFeeUsd) : '—'}</span>
            </div>
            <div className="jb-row" style={{ gridTemplateColumns: '1fr auto' }}>
              <span className="jb-row__key">Most you can lose (the on-chain cap)</span>
              <span className="jb-row__val">{q ? usd(q.maxPayUsd) : '—'}</span>
            </div>
            <div className="jb-row" style={{ gridTemplateColumns: '1fr auto' }}>
              <span className="jb-row__key">Your mUSDC</span>
              <span className="jb-row__val">{balances.usdc === null ? '—' : usd(balances.usdc / 1e6)}</span>
            </div>
            <div className="jb-row" style={{ gridTemplateColumns: '1fr auto' }}>
              <span className="jb-row__key">Your SOL, for fees</span>
              <span className="jb-row__val">{balances.sol === null ? '—' : balances.sol.toFixed(4)}</span>
            </div>
          </div>

          {connected && balances.sol === 0 && (
            <p className="jb-tiny" style={{ marginTop: 10 }}>
              This wallet holds nothing on devnet. If your wallet app is set to Mainnet, switch it to Devnet and reload:
              this app only ever reads and writes devnet, so a mainnet wallet will look empty and cannot sign here.
            </p>
          )}

          <div style={{ marginTop: 14 }}>
            {!connected ? (
              <Connect primary label="Connect to buy" />
            ) : (
              <button
                className="jb-btn jb-btn--primary jb-btn--block"
                disabled={!q || busy || enough === false}
                onClick={() => setOpen(true)}
              >
                {busy ? 'Sending…' : 'Review and sign'}
              </button>
            )}
            {enough === false && (
              <p className="jb-tiny jb-bad" style={{ marginTop: 8 }}>
                This wallet needs {usd(4)} of devnet mUSDC and about 0.02 SOL for fees. Send devnet mUSDC to this address,
                then reload.
              </p>
            )}
          </div>
        </section>
      </div>

      {lines.length > 0 && (
        <section className="jb-card">
          <div className="jb-card__head"><div className="jb-eyebrow">This purchase</div></div>
          <div className="jb-rows">
            {lines.map((l) => (
              <div className="jb-row" key={l.label} style={{ gridTemplateColumns: '1fr auto' }}>
                <div>
                  <div className="jb-row__key">{l.label}</div>
                  {l.note && <div className="jb-row__sub jb-bad">{l.note}</div>}
                </div>
                {l.status === 'ok' && l.sig ? (
                  <a className="jb-row__val jb-link jb-good" href={solscan(l.sig)} target="_blank" rel="noreferrer">confirmed ↗</a>
                ) : (
                  <span className={`jb-row__val ${l.status === 'fail' ? 'jb-bad' : ''}`}>
                    {l.status === 'idle' ? 'waiting' : l.status === 'run' ? 'in the wallet…' : 'did not send'}
                  </span>
                )}
              </div>
            ))}
          </div>
          {error && <p role="alert" className="jb-tiny jb-bad" style={{ marginTop: 10 }}>{error}</p>}
        </section>
      )}

      {done && (
        <div className="grid gap-4 xl:grid-cols-[1fr_1fr]">
          <Receipt
            title="printing your ticket"
            lines={[
              { k: 'Ladder', v: FRIDAY.ladderId },
              { k: 'Paid', v: usd(done.preUsdc / 1e6), strong: true },
              { k: 'Rungs', v: '4' },
              { k: 'YES received', v: done.yesRaw.map((n) => (n / 1e6).toFixed(6)).join(' / ') },
              { k: 'Settles', v: 'Fri 11 Dec · 20:00 UTC' },
              { k: 'Ticket PDA', v: ticketAddr ? `${ticketAddr.toBase58().slice(0, 6)}…${ticketAddr.toBase58().slice(-4)}` : '—' },
            ]}
            stamp={<Stamp>On chain</Stamp>}
            footer={
              <div className="jb-stack" style={{ gap: 4 }}>
                {done.sigs.map((s, i) => (
                  <a key={s} className="jb-tiny jb-link" href={solscan(s)} target="_blank" rel="noreferrer">
                    tx {i + 1} ↗ {s.slice(0, 10)}…
                  </a>
                ))}
              </div>
            }
          />
          <section className="jb-card">
            <div className="jb-eyebrow">What happens next</div>
            <h2 className="jb-h2" style={{ margin: '4px 0 8px' }}>Hold it. It settles itself.</h2>
            <p className="jb-sub">
              At Friday 20:00 UTC the ladder ends. Anyone can press Settle, the program reads the Pyth print on chain and
              resolves each rung, then Collect pays the winning rungs into your wallet. There is no claim form and no
              team key in that path.
            </p>
            <div className="flex gap-2" style={{ marginTop: 14 }}>
              <Link className="jb-btn jb-btn--primary" to={`/app/activity#${ticketAddr?.toBase58() ?? ''}`}>See this receipt</Link>
              <Link className="jb-btn jb-btn--ghost" to="/app">Back to overview</Link>
            </div>
          </section>
        </div>
      )}

      {open && q && (
        <div className="jb-scrim" role="dialog" aria-modal="true" aria-label="Review the purchase" onClick={() => !busy && setOpen(false)}>
          <div className="jb-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="jb-card__head">
              <div>
                <div className="jb-eyebrow">Review, nothing signed yet</div>
                <h2 className="jb-h2">The ticket, in full</h2>
              </div>
            </div>
            <div className="jb-rows">
              <div className="jb-row" style={{ gridTemplateColumns: '1fr auto' }}><span className="jb-row__key">Ladder</span><span className="jb-row__val">{FRIDAY.ladderId}</span></div>
              <div className="jb-row" style={{ gridTemplateColumns: '1fr auto' }}><span className="jb-row__key">Rungs</span><span className="jb-row__val">+3 / +6 / +9 / +12%</span></div>
              <div className="jb-row" style={{ gridTemplateColumns: '1fr auto' }}><span className="jb-row__key">Ticket, quoted</span><span className="jb-row__val">{usd(q.totalGrossUsd)} mUSDC</span></div>
              <div className="jb-row" style={{ gridTemplateColumns: '1fr auto' }}><span className="jb-row__key">Fee included</span><span className="jb-row__val">{usd(q.totalFeeUsd)}</span></div>
              <div className="jb-row" style={{ gridTemplateColumns: '1fr auto' }}><span className="jb-row__key">Most you can lose, the on-chain cap</span><span className="jb-row__val">{usd(q.maxPayUsd)}</span></div>
              <div className="jb-row" style={{ gridTemplateColumns: '1fr auto' }}><span className="jb-row__key">Wallet</span><span className="jb-row__val">{publicKey?.toBase58().slice(0, 6)}…{publicKey?.toBase58().slice(-4)}</span></div>
              <div className="jb-row" style={{ gridTemplateColumns: '1fr auto' }}><span className="jb-row__key">Program</span><span className="jb-row__val">{PROGRAM_ID.toBase58().slice(0, 6)}…</span></div>
            </div>
            <details style={{ marginTop: 10 }}>
              <summary className="jb-tiny" style={{ cursor: 'pointer' }}>What the wallet will ask for, step by step</summary>
              <ol className="jb-tiny" style={{ paddingLeft: 18, marginTop: 6, lineHeight: 1.7 }}>
                <li>Create the four YES and NO token accounts and the two fee accounts. No money moves.</li>
                <li>Swap 1 mUSDC into rung 1 and rung 2, with a 95% minimum out on each.</li>
                <li>Swap 1 mUSDC into rung 3 and rung 4, same guard.</li>
                <li>Write the ticket: the program records what you actually spent and refuses to go past the cap.</li>
              </ol>
            </details>
            <div className="flex gap-2" style={{ marginTop: 16 }}>
              <button className="jb-btn jb-btn--primary" disabled={busy} onClick={() => void buy()}>
                {busy ? 'Sending…' : 'Sign the purchase'}
              </button>
              <button className="jb-btn jb-btn--ghost" disabled={busy} onClick={() => setOpen(false)}>Not now</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
