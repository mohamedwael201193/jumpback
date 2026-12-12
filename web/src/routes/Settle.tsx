// Settlement and payout, in the app.
//
// This route exists because the last mile of the product was a terminal: a buyer holding a
// winning YES had to build claim_winnings by hand. Everything here is one of the three
// instructions the program already exposes, signed by the key the program says must sign it.
// The buy path is untouched: nothing on this page can create a ticket or a swap.
//
// The page states its own condition first: how many presses it can actually take right now,
// or that none is left. A round that cannot be pressed renders no button; its refusals sit
// behind a label, in the program's own words and error codes.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { PublicKey, Transaction, type TransactionInstruction } from '@solana/web3.js';
import { useConnection, useWallet } from '@solana/wallet-adapter-react';
import { FRIDAY, roundPda } from '../chain/friday';
import { explorerTx } from '../chain/receipt';
import {
  buildClaimWinningsIx, buildRecordPrintIx, buildResolveIx, fetchSettleRead, humanGap, MAX_SETTLE_LAG,
  noteSeen, noMintPda, positionMap, resolveRefusal, seenPrints, utcTime, windowState,
  yesMintPda, type SettleRead, type SettleRound,
} from '../chain/settle';
import { usd, usdExact, usdReading } from '../ui/format';
import { useDemoWallet } from '../ui/demoWallet';
import { confirmSig, withTimeout } from '../ui/purchase';

const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;
const yes6 = (raw: number) => (raw / 1e6).toFixed(6);
const explorer = (addr: string) => `https://explorer.solana.com/address/${addr}?cluster=devnet`;

type Send = (ixs: TransactionInstruction[]) => Promise<string>;

/** What the program says about one round, and whether each of the three presses would go through. */
interface Facts {
  win: ReturnType<typeof windowState>;
  yesRaw: number;
  noRaw: number;
  winningRaw: number;
  proof: boolean;
  recordReason: string | null;
  resolveReason: string | null;
  collectReason: string | null;
}

function factsFor(
  round: SettleRound,
  read: SettleRead,
  positions: Map<string, number> | null,
  seenPub: number | null,
  checkAddress: string | null,
  signerAddress: string | null,
): Facts {
  const now = Math.floor(Date.now() / 1000);
  const win = windowState(round.endTs, now);
  const yesRaw = positions?.get(yesMintPda(new PublicKey(round.market)).toBase58()) ?? 0;
  const noRaw = positions?.get(noMintPda(new PublicKey(round.market)).toBase58()) ?? 0;
  const winningRaw = round.winningSide === 1 ? yesRaw : round.winningSide === 2 ? noRaw : 0;
  const proof = round.tenorSec > 0 && round.tenorSec < 3600;
  const feedPub = read.feed.publishTime;
  const feedInWindow = feedPub >= round.endTs && feedPub <= round.endTs + 600;
  const storedEarlierThanFeed = round.hasPrint && feedInWindow && round.printPub <= feedPub;

  const recordReason = (() => {
    if (round.state !== 0) return 'This round is resolved, so the program refuses another print (NotOpen, 20).';
    if (round.hasPrint && storedEarlierThanFeed) {
      return `A print from ${utcTime(round.printPub)} is already stored, and the program refuses any print published at or after it (PrintNotEarlier, 24). The stored one stays the deciding print.`;
    }
    if (win.phase === 'before') return `The window has not opened: the program accepts a print published from ${utcTime(win.opensAt)} onwards, which is in ${humanGap(win.seconds)}.`;
    if (win.phase === 'closed') return `The window closed ${humanGap(win.seconds)} ago, and the program refuses a print published after ${utcTime(win.closesAt)} (PrintTooLate, 31).`;
    if (!feedInWindow) return `The feed's latest print is stamped ${utcTime(feedPub)}, which is outside this round's window, so the program would refuse it (PriceBeforeEnd, 22).`;
    return null;
  })();

  const seen = seenPub === null ? null : { roundId: round.roundId, pub: seenPub, priceRaw: 0 };
  const resolveReason = resolveRefusal(round, seen);

  const collectReason = (() => {
    if (!round.marketResolved) return 'The pm-AMM market is not resolved yet, so there is nothing to claim.';
    if (round.winningSide === 0) return 'The market is resolved but carries no winning side, so no claim can be built.';
    if (!checkAddress) return 'No wallet to check. Connect one, or paste an address above.';
    if (winningRaw <= 0) {
      return `This wallet holds no ${round.winningSide === 1 ? 'YES' : 'NO'} on this market, and claim_winnings pays only the winning side it holds.`;
    }
    if (signerAddress && checkAddress !== signerAddress) {
      return `This wallet holds ${yes6(winningRaw)} of the winning side, but only its own key can sign claim_winnings. The instruction below is built for it, not for the signing wallet.`;
    }
    return null;
  })();

  return { win, yesRaw, noRaw, winningRaw, proof, recordReason, resolveReason, collectReason };
}

interface PanelProps {
  round: SettleRound;
  read: SettleRead;
  send: Send | null;
  signerAddress: string | null;
  checkAddress: string | null;
  positions: Map<string, number> | null;
  seenPub: number | null;
  onDone: () => void;
}

/** A round with a press available now: the one place on this page that carries buttons. */
function RoundPanel({ round, read, send, signerAddress, checkAddress, positions, seenPub, onDone }: PanelProps) {
  const [busy, setBusy] = useState<string | null>(null);
  const [sig, setSig] = useState<{ what: string; value: string } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const f = factsFor(round, read, positions, seenPub, checkAddress, signerAddress);

  const run = async (what: string, build: () => TransactionInstruction[]) => {
    if (!send) return;
    setBusy(what);
    setErr(null);
    setSig(null);
    try {
      const s = await send(build());
      setSig({ what, value: s });
      onDone();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  const chip = round.state === 1
    ? `Resolved · ${round.outcome === 1 ? 'YES won' : round.outcome === 2 ? 'NO won' : 'no outcome'}`
    : f.win.phase === 'open' ? 'Window open' : f.win.phase === 'before' ? 'Window not open' : 'Window closed';

  return (
    <article className="jb-card" style={{ padding: 14 }}>
      <div className="jb-card__head" style={{ marginBottom: 8 }}>
        <div>
          <div className="jb-eyebrow">
            {round.offsetBps === 0 ? 'at the print' : `${round.offsetBps > 0 ? '+' : '−'}${(Math.abs(round.offsetBps) / 100).toFixed(1)}%`}
            {' · '}round {round.roundId}
            {f.proof ? ' · short-tenor proof round' : ''}
          </div>
          <h3 className="jb-h3" style={{ margin: '2px 0 0' }}>Strike {usdExact(round.strikeUsd)}</h3>
        </div>
        <span className="jb-chip">{chip}</span>
      </div>

      <div className="jb-rows">
        <div className="jb-row" style={{ padding: '6px 0' }}>
          <span className="jb-row__key">Window</span>
          <span className="jb-row__val" style={{ textAlign: 'right' }}>
            {f.win.phase === 'before' && `opens ${utcTime(f.win.opensAt)}, in ${humanGap(f.win.seconds)}`}
            {f.win.phase === 'open' && `open until ${utcTime(f.win.closesAt)}, ${humanGap(f.win.seconds)} left`}
            {f.win.phase === 'closed' && `closed at ${utcTime(f.win.closesAt)}, ${humanGap(f.win.seconds)} ago`}
          </span>
        </div>
        <div className="jb-row" style={{ padding: '6px 0' }}>
          <span className="jb-row__key">Print stored</span>
          <span className="jb-row__val" style={{ textAlign: 'right' }}>
            {round.hasPrint ? `${usdExact(round.printUsd)} · ${utcTime(round.printPub)}` : 'none'}
          </span>
        </div>
        <div className="jb-row" style={{ padding: '6px 0' }}>
          <span className="jb-row__key">{checkAddress ? `${short(checkAddress)} holds` : 'Position'}</span>
          <span className="jb-row__val" style={{ textAlign: 'right' }}>
            {checkAddress ? `${yes6(f.yesRaw)} YES · ${yes6(f.noRaw)} NO` : '—'}
          </span>
        </div>
      </div>

      <div style={{ display: 'grid', gap: 10, marginTop: 10 }}>
        <Action
          label="Record the print"
          note="permissionless · reads the Pyth feed now"
          reason={f.recordReason}
          busy={busy === 'record'}
          disabled={!send}
          onClick={() => void run('record', () => [buildRecordPrintIx(new PublicKey(signerAddress!), roundPda(round.roundId))])}
        />
        <Action
          label="Resolve"
          note="permissionless · the round's auth PDA signs the pm-AMM call"
          reason={f.resolveReason}
          busy={busy === 'resolve'}
          disabled={!send}
          onClick={() => void run('resolve', () => [buildResolveIx(new PublicKey(signerAddress!), roundPda(round.roundId), new PublicKey(round.auth), new PublicKey(round.market))])}
        />
        <Action
          label={`Collect${f.winningRaw > 0 ? ` ${yes6(f.winningRaw)}` : ''}`}
          note={f.winningRaw > 0
            ? `claim_winnings · ${usd(f.winningRaw / 1e6)} to the holder`
            : 'claim_winnings · signed by the holder'}
          reason={f.collectReason}
          busy={busy === 'claim'}
          disabled={!send}
          onClick={() => void run('claim', () => [buildClaimWinningsIx(new PublicKey(checkAddress!), new PublicKey(round.market), f.winningRaw)])}
        />
      </div>

      {sig && (
        <p className="jb-tiny" style={{ marginTop: 8 }}>
          {sig.what === 'record' ? 'Print recorded' : sig.what === 'resolve' ? 'Round resolved' : 'Payout claimed'} on devnet:{' '}
          <a className="jb-link" href={explorerTx(sig.value)} target="_blank" rel="noreferrer">{short(sig.value)} ↗</a>
        </p>
      )}
      {err && <p className="jb-tiny jb-bad" style={{ marginTop: 8 }} role="alert">{err}</p>}
    </article>
  );
}

function Action({ label, note, reason, busy, disabled, onClick }: {
  label: string; note: string; reason: string | null; busy: boolean; disabled: boolean; onClick: () => void;
}) {
  const off = disabled || !!reason || busy;
  return (
    <div>
      <div className="flex items-center gap-2" style={{ flexWrap: 'wrap' }}>
        <button className="jb-btn jb-btn--sm" onClick={onClick} disabled={off}>
          {busy ? 'Signing…' : label}
        </button>
        <span className="jb-tiny">{note}</span>
      </div>
      {reason && <p className="jb-tiny" style={{ margin: '4px 0 0' }}>{reason}</p>}
    </div>
  );
}

/** One round as a row: what the program holds, and its refusals behind a label. */
function RoundRow({ round, f, label }: { round: SettleRound; f: Facts; label: string }) {
  const line = (name: string, reason: string | null) => (
    <span key={name}><b>{name}</b>: {reason ?? 'available now, no refusal from the program.'}</span>
  );
  return (
    <tr>
      <td data-k="Rung">
        <div className="jb-etable__num">
          {round.offsetBps === 0 ? 'at the print' : `${round.offsetBps > 0 ? '+' : '−'}${(Math.abs(round.offsetBps) / 100).toFixed(1)}%`}
        </div>
        <div className="jb-etable__sub">round {round.roundId}</div>
        {f.proof && <div className="jb-etable__sub">short-tenor proof round</div>}
      </td>
      <td data-k="Strike"><span className="jb-etable__num">{usdExact(round.strikeUsd)}</span></td>
      <td data-k="Print">
        <span className="jb-etable__num">{round.hasPrint ? usdExact(round.printUsd) : 'no print'}</span>
        {round.hasPrint && <div className="jb-etable__sub">{utcTime(round.printPub)}</div>}
      </td>
      <td data-k="Outcome">
        {round.state === 1
          ? `${round.outcome === 1 ? 'YES won' : round.outcome === 2 ? 'NO won' : 'no outcome'}`
          : 'not resolved'}
        <div className="jb-etable__sub">
          {round.state === 1
            ? `market ${round.marketResolved ? (round.winningSide === 1 ? 'YES' : round.winningSide === 2 ? 'NO' : 'unresolved') : 'unresolved'}`
            : 'still open'}
        </div>
      </td>
      <td data-k="Window">
        {f.win.phase === 'before' && `opens ${utcTime(f.win.opensAt)}, in ${humanGap(f.win.seconds)}`}
        {f.win.phase === 'open' && `open until ${utcTime(f.win.closesAt)}, ${humanGap(f.win.seconds)} left`}
        {f.win.phase === 'closed' && `closed ${utcTime(f.win.closesAt)}, ${humanGap(f.win.seconds)} ago`}
        <div className="jb-etable__sub">
          <a className="jb-link" href={explorer(roundPda(round.roundId).toBase58())} target="_blank" rel="noreferrer">the round ↗</a>
        </div>
      </td>
      <td data-k="Presses">
        <details className="jb-more jb-etable__why">
          <summary className="jb-ev__sum jb-tiny">{label}</summary>
          <div className="jb-ev__body">
            <div className="jb-tiny" style={{ display: 'grid', gap: 4, paddingTop: 6 }}>
              {line('Record the print', f.recordReason)}
              {line('Resolve', f.resolveReason)}
              {line('Collect', f.collectReason)}
              <span className="jb-tiny">
                {round.hasPrint
                  ? `the program's own print ${usdExact(round.printUsd)} at ${utcTime(round.printPub)}`
                  : 'the program holds no print for this round'}
              </span>
            </div>
          </div>
        </details>
      </td>
    </tr>
  );
}




export default function Settle() {
  const { connection } = useConnection();
  const { connected, publicKey, sendTransaction } = useWallet();
  const demo = useDemoWallet();
  const [read, setRead] = useState<SettleRead | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [checked, setChecked] = useState('');
  const [positions, setPositions] = useState<Map<string, number> | null>(null);
  const [tick, setTick] = useState(0);
  const [seen, setSeen] = useState<Record<string, number>>(() => {
    const all = seenPrints();
    const out: Record<string, number> = {};
    for (const k of Object.keys(all)) out[k] = all[k].pub;
    return out;
  });

  const signerAddress = connected && publicKey ? publicKey.toBase58() : demo.publicKey.toBase58();
  const signerPk = connected && publicKey ? publicKey : demo.publicKey;
  const checkAddress = (checked.trim() || signerAddress) || null;

  // One read per tick. The slot on the page is the slot of this read.
  useEffect(() => {
    let live = true;
    fetchSettleRead()
      .then((r) => {
        if (!live) return;
        setRead(r);
        setErr(null);
        // Keep the earliest in-window print this page sees, per round. This is what lets the
        // panel refuse to resolve on a later print than the one it watched arrive.
        const now = Math.floor(Date.now() / 1000);
        const next: Record<string, number> = {};
        for (const round of r.rounds) {
          if (now < round.endTs || now > round.endTs + 600) continue;
          const pub = r.feed.publishTime;
          if (pub < round.endTs || pub > round.endTs + 600) continue;
          const kept = noteSeen({ roundId: round.roundId, pub, priceRaw: 0 });
          if (kept) next[String(round.roundId)] = kept.pub;
        }
        if (Object.keys(next).length > 0) setSeen((prev) => ({ ...prev, ...next }));
      })
      .catch((e) => { if (live) setErr(e instanceof Error ? e.message : String(e)); });
    return () => { live = false; };
  }, [tick]);

  // A window that is open now moves in seconds, so the read is quicker then and calm otherwise.
  useEffect(() => {
    const now = Math.floor(Date.now() / 1000);
    const anyOpen = (read?.rounds ?? []).some((r) => r.state === 0 && now >= r.endTs && now <= r.endTs + 600);
    const id = window.setInterval(() => setTick((t) => t + 1), anyOpen ? 6000 : 20000);
    return () => window.clearInterval(id);
  }, [read]);

  // One call for the whole wallet: its token accounts, by mint.
  useEffect(() => {
    if (!checkAddress) { setPositions(null); return; }
    let live = true;
    let owner: PublicKey;
    try { owner = new PublicKey(checkAddress); } catch { setPositions(null); return; }
    positionMap(connection, owner).then((m) => { if (live) setPositions(m); }).catch(() => { if (live) setPositions(null); });
    return () => { live = false; };
  }, [connection, checkAddress, tick]);

  // The same two signers the buy path uses, in the same order: the visitor's own wallet if one
  // is connected, otherwise the burner this page makes. sendTx fills the blockhash and the fee
  // payer, which is what the ticket route already relies on.
  const send: Send | null = useMemo(() => {
    if (!signerPk) return null;
    return async (ixs) => {
      const tx = new Transaction();
      for (const ix of ixs) tx.add(ix);
      if (connected && publicKey && sendTransaction) {
        const sig = await withTimeout(sendTransaction(tx, connection), 90_000, 'The wallet did not answer');
        await withTimeout(confirmSig(connection, sig), 90_000, 'The network did not confirm');
        return sig;
      }
      // The in-page demo wallet signs the permissionless calls. It is the same burner the buy
      // page makes, so a visitor who bought with no wallet can also settle and collect with none.
      const ok = await demo.dripSol(connection);
      if (!ok) throw new Error("This browser's demo wallet has no devnet SOL for the fee, and the drip did not land.");
      return demo.signAndSend(tx, connection);
    };
  }, [connected, publicKey, sendTransaction, connection, signerPk, demo]);

  const refresh = useCallback(() => setTick((t) => t + 1), []);
  const rounds = read?.rounds ?? [];
  const live = rounds.filter((r) => r.ladderId === FRIDAY.ladderId).slice().sort((a, b) => a.offsetBps - b.offsetBps);
  const others = rounds.filter((r) => r.ladderId !== FRIDAY.ladderId).slice(0, 8);
  const now = Math.floor(Date.now() / 1000);

  const facts = useMemo(() => {
    const out = new Map<string, Facts>();
    if (!read) return out;
    for (const r of rounds) {
      out.set(r.roundPda, factsFor(r, read, positions, seen[String(r.roundId)] ?? null, checkAddress, signerPk.toBase58()));
    }
    return out;
  }, [read, rounds, positions, seen, checkAddress, signerPk]);

  // A press counts only when the program would actually accept it, and only when this page can
  // sign: the demo wallet or a connected one. Nothing else renders a button.
  const pressable = send ? rounds.filter((r) => {
    const f = facts.get(r.roundPda);
    if (!f) return false;
    return !f.recordReason || !f.resolveReason || (positions !== null && !f.collectReason);
  }) : [];
  const openNow = rounds.filter((r) => r.state === 0 && now >= r.endTs && now <= r.endTs + 600);
  const waiting = rounds.filter((r) => r.state === 0 && r.hasPrint && now >= r.endTs + MAX_SETTLE_LAG);
  const pressLabel = (f: Facts): string => {
    const names = availableFor(f);
    if (names.length === 0) return 'Why no press';
    return send ? names.join(' · ') : `${names.join(' · ')} · connect a wallet`;
  };
  const availableFor = (f: Facts): string[] => [
    !f.recordReason ? 'Record the print' : null,
    !f.resolveReason ? 'Resolve' : null,
    positions !== null && !f.collectReason ? 'Collect' : null,
  ].filter((x): x is string => x !== null);
  const ladderSettled = live.length > 0 && live.every((r) => r.state === 1);
  const ladderPrint = live.find((r) => r.hasPrint) ?? null;
  const yesWon = live.filter((r) => r.outcome === 1).length;
  const noWon = live.filter((r) => r.outcome === 2).length;

  const headline = (() => {
    if (err) return 'The chain read failed.';
    if (!read) return 'Reading the chain.';
    if (pressable.length > 0) return `${pressable.length} round${pressable.length === 1 ? '' : 's'} can take a press now.`;
    if (waiting.length > 0) return `${waiting.length} print${waiting.length === 1 ? '' : 's'} waiting to be resolved.`;
    if (openNow.length > 0) return 'A window is open; no print is stored yet.';
    return 'Nothing left to press.';
  })();

  const lead = (() => {
    if (err) return `The chain read returned an error, so no round is shown below: this page prints what it read or nothing at all.`;
    if (!read) return 'The first read has not answered yet. Every number below comes from that read.';
    if (pressable.length > 0) {
      return `${pressable.length} of the ${rounds.length} rounds this page reads will take one of the three presses right now. Those rounds carry the buttons; every other round shows its evidence and its refusals instead.`;
    }
    if (waiting.length > 0) {
      const base = `${waiting.length} round${waiting.length === 1 ? ' holds a print and can be resolved' : 's hold a print and can be resolved'}`;
      return send ? `${base}. The presses are on those rounds below.` : `${base}. Connect a wallet to send the press.`;
    }
    if (openNow.length > 0) {
      return send
        ? 'The window is open and the feed has not yet stamped a print inside it. Record the print is the press that moves this round, and anyone may send it.'
        : 'The window is open and the feed has not yet stamped a print inside it. Connect a wallet to send the press.';
    }
    if (ladderSettled && ladderPrint) {
      return `Every round this page reads is resolved. The ladder that closed at ${utcTime(ladderPrint.endTs + MAX_SETTLE_LAG)} settled at print ${usdReading(ladderPrint.printUsd)}: ${yesWon} Yes · ${noWon} No, ${humanGap(now - (ladderPrint.endTs + MAX_SETTLE_LAG))} ago.`;
    }
    return 'Every round this page reads is resolved, so nothing on this page can be pressed.';
  })();

  return (
    <div className="jb-stack" style={{ gap: 14 }}>
      <section className="jb-card">
        <div className="jb-card__head" style={{ marginBottom: 6 }}>
          <div>
            <div className="jb-eyebrow">Settlement</div>
            <h1 className="jb-h2">{headline}</h1>
          </div>
          <span className="jb-chip">
            {read ? `read at slot ${read.slot}` : err ? 'read failed' : 'reading the chain'}
          </span>
        </div>
        <p className="jb-lead">{lead}</p>
        <div className="jb-rows" style={{ marginTop: 10 }}>
          <div className="jb-row" style={{ padding: '6px 0' }}>
            <span className="jb-row__key">Read</span>
            <span className="jb-row__val" style={{ textAlign: 'right' }}>
              {read ? `${read.rounds.length} rounds · slot ${read.slot} · ${utcTime(Math.floor(Date.parse(read.readAt) / 1000))}` : '—'}
            </span>
          </div>
          <div className="jb-row" style={{ padding: '6px 0' }}>
            <span className="jb-row__key">Pyth feed now</span>
            <span className="jb-row__val" style={{ textAlign: 'right' }}>
              {read ? `${usdExact(read.feed.priceUsd)} · ${utcTime(read.feed.publishTime)}` : '—'}
            </span>
          </div>
          <div className="jb-row" style={{ padding: '6px 0' }}>
            <span className="jb-row__key">Signing as</span>
            <span className="jb-row__val" style={{ textAlign: 'right' }}>
              {connected && publicKey ? `your wallet ${short(publicKey.toBase58())}` : `this browser's demo wallet ${short(demo.publicKey.toBase58())}`}
            </span>
          </div>
          <div className="jb-row jb-row--check" style={{ padding: '6px 0' }}>
            <span className="jb-row__key">Check a wallet&apos;s position</span>
            <span className="jb-row--check__ctl">
              <input
                className="jb-input"
                style={{ width: 260, minWidth: 0, fontSize: 12, padding: '4px 8px' }}
                placeholder={signerAddress}
                value={checked}
                onChange={(e) => setChecked(e.target.value)}
                aria-label="Wallet address to check"
              />
              <button className="jb-btn jb-btn--sm jb-btn--ghost" onClick={refresh}>Refresh</button>
            </span>
          </div>
        </div>
        {err && <p className="jb-tiny jb-bad" role="alert" style={{ marginTop: 8 }}>The chain read failed ({err}).</p>}

        <div className="jb-presses">
          <div className="jb-press">
            <span className="jb-press__k">Record the print</span>
            <span className="jb-press__d">Writes the Pyth price the round settles on. It reads the feed at the moment it lands, so the print is whatever the feed says then.</span>
            <span className="jb-press__w">anyone may send it</span>
          </div>
          <div className="jb-press">
            <span className="jb-press__k">Resolve</span>
            <span className="jb-press__d">Takes no outcome from its caller: it reads the stored print, derives the side, and passes that side to the market maker&apos;s resolve instruction.</span>
            <span className="jb-press__w">anyone may send it · the round&apos;s own auth PDA signs</span>
          </div>
          <div className="jb-press">
            <span className="jb-press__k">Collect</span>
            <span className="jb-press__d">claim_winnings on the pm-AMM, paying the winning side the holder actually holds. Nothing is paid to any other wallet.</span>
            <span className="jb-press__w">only the winning-side holder signs</span>
          </div>
        </div>
      </section>

      {pressable.length > 0 && (
        <section className="jb-fieldnote">
          <div className="jb-card__head" style={{ margin: '4px 0 8px' }}>
            <div>
              <div className="jb-eyebrow">Presses waiting now</div>
              <h2 className="jb-h2">{pressable.length === 1 ? 'One round can move.' : `${pressable.length} rounds can move.`}</h2>
            </div>
          </div>
          <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))' }}>
            {pressable.map((r) => (
              <RoundPanel key={r.roundPda} round={r} read={read!} send={send} signerAddress={signerPk.toBase58()}
                checkAddress={checkAddress} positions={positions} seenPub={seen[String(r.roundId)] ?? null} onDone={refresh} />
            ))}
          </div>
        </section>
      )}

      <section className="jb-card">
        <div className="jb-card__head" style={{ margin: '4px 0 8px' }}>
          <div>
            <div className="jb-eyebrow">The live ladder</div>
            <h2 className="jb-h2">Four rungs, one print, {utcTime(FRIDAY.endTs)}</h2>
          </div>
        </div>
        {live.length === 0
          ? <p className="jb-tiny jb-fieldnote__note">{read ? 'This read carried none of the four product rounds.' : 'Reading the four rounds…'}</p>
          : (
            <table className="jb-etable">
              <thead>
                <tr><th>Rung</th><th>Strike</th><th>Print</th><th>Outcome</th><th>Window</th><th>Presses</th></tr>
              </thead>
              <tbody>
                {live.map((r) => <RoundRow key={r.roundPda} round={r} f={facts.get(r.roundPda)!} label={pressLabel(facts.get(r.roundPda)!)} />)}
              </tbody>
            </table>
          )}
      </section>

      <section className="jb-card">
        <div className="jb-card__head" style={{ margin: '4px 0 8px' }}>
          <div>
            <div className="jb-eyebrow">Every other round on devnet</div>
            <h2 className="jb-h2">The newest eight, whatever ladder they belong to</h2>
          </div>
        </div>
        <p className="jb-sub" style={{ maxWidth: 700, marginBottom: 8 }}>
          The settlement panel is not tied to the product ladder: it reads every round the program has ever created,
          so a short-tenor proof round settles here too. A round opened and closed inside the hour is labelled as a
          proof round, never as the weekly ticket.
        </p>
        {others.length === 0
          ? <p className="jb-tiny jb-fieldnote__note">{read ? 'This read carried no other rounds.' : 'Reading the other rounds…'}</p>
          : (
            <table className="jb-etable">
              <thead>
                <tr><th>Round</th><th>Strike</th><th>Print</th><th>Outcome</th><th>Window</th><th>Presses</th></tr>
              </thead>
              <tbody>
                {others.map((r) => <RoundRow key={r.roundPda} round={r} f={facts.get(r.roundPda)!} label={pressLabel(facts.get(r.roundPda)!)} />)}
              </tbody>
            </table>
          )}
      </section>

      <section className="jb-card">
        <div className="jb-eyebrow">What this does not change</div>
        <p className="jb-sub" style={{ marginTop: 6 }}>
          There is no void and no refund: a round that never gets an in-window print never settles, and the money
          stays where it is. The deciding print is not unique on chain, so this app records the earliest print it
          sees and refuses to resolve on a later one. The program&apos;s upgrade authority is a single key we do not
          hold, which is why these limits are stated on the risk page rather than fixed in the program.
        </p>
      </section>
    </div>
  );
}
