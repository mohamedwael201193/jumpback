// JourneyStepper — "Your ticket's journey" (dashboard.md §1/§4).
// The user's journey on the LIVE Friday ladder (1797019200, ends Fri 11
// Dec 2026 20:00 UTC), not the recorded demo run:
//   1. Connect wallet → 2. Buy the ticket → 3. Settle → 4. Collect → 5. Receipt
// Done/now is derived from LIVE state (wallet connected, Friday YES held,
// ticket PDA on chain) — never from clicks. Each step has one primary
// action; the result appears in the same view, under the stepper.
// Settle and Collect cannot run yet: the ladder ends after the submission
// deadline, so their actions sit in place DISABLED with the true reason
// (nothing to settle/collect until Fri 11 Dec 20:00 UTC). No fake action,
// no dead button pretending to work.
import { useCallback, useEffect, useState } from 'react';
import { useConnection, useWallet } from '@solana/wallet-adapter-react';
import { FRIDAY, findFreeTicketId, getFridayHoldings, ticketPda } from '../friday';
import { fmtUsd, shortHash } from '../live';
import { ConnectWalletButton, NoWalletPanel } from './ConnectWalletButton';
import { scrollToSection } from './AppShell';

type StepId = 'connect' | 'buy' | 'settle' | 'collect' | 'receipt';
type StepState = 'done' | 'now' | 'todo';

interface Step {
  id: StepId; verb: string; sentence: string;
}

const STEPS: Step[] = [
  { id: 'connect', verb: 'Connect wallet', sentence: 'Your wallet is your identity — it signs the buy, and the ticket belongs to it.' },
  { id: 'buy', verb: 'Buy the ticket', sentence: 'One ticket buys YES on all four rungs of the Friday ladder — 1 mUSDC per rung, $4.00.' },
  { id: 'settle', verb: 'Settle', sentence: 'After Fri 11 Dec 20:00 UTC, anyone records the Pyth print and resolves each rung from it — permissionless, one call per rung.' },
  { id: 'collect', verb: 'Collect', sentence: 'Winning rungs pay 1:1 in mUSDC — each landed rung pays your YES balance on it.' },
  { id: 'receipt', verb: 'Receipt', sentence: 'The ticket account is the receipt — owner, ladder, planned amount, YES per rung, and the transactions that made it.' },
];

export function JourneyStepper() {
  const { connection } = useConnection();
  const { publicKey, connected, wallets } = useWallet();
  const [selected, setSelected] = useState<StepId>('connect');
  const [heldYesRaw, setHeldYesRaw] = useState(0);
  const [hasTicket, setHasTicket] = useState(false);
  const anyInstalled = wallets.some((w) => w.readyState === 'Installed');

  const refresh = useCallback(async () => {
    if (!publicKey) { setHeldYesRaw(0); setHasTicket(false); return; }
    try {
      const h = await getFridayHoldings(connection, publicKey);
      setHeldYesRaw(h.yesRaw.reduce((a, b) => a + b, 0));
      const freeId = await findFreeTicketId(connection, publicKey);
      setHasTicket(freeId !== 1);
    } catch { /* stays as-is; the stepper never blocks on a failed read */ }
  }, [connection, publicKey]);
  useEffect(() => {
    void refresh();
    const id = window.setInterval(() => void refresh(), 30_000);
    return () => window.clearInterval(id);
  }, [refresh]);

  const states: Record<StepId, StepState> = {
    connect: connected ? 'done' : 'now',
    buy: heldYesRaw > 0 ? 'done' : connected ? 'now' : 'todo',
    settle: 'todo',
    collect: 'todo',
    receipt: hasTicket ? 'done' : 'todo',
  };
  const nowId: StepId = (STEPS.find((s) => states[s.id] === 'now')?.id ?? 'connect');

  useEffect(() => { setSelected(nowId); }, [nowId]);

  const ticketAddr = publicKey ? ticketPda(publicKey, FRIDAY.ladderId, 1).toBase58() : null;

  const detail = (id: StepId): React.ReactNode => {
    switch (id) {
      case 'connect':
        return connected && publicKey ? (
          <>
            <p>Connected: <span className="jb-mono">{shortHash(publicKey.toBase58())}</span> — the ticket will belong to this wallet.</p>
            <p><button type="button" className="jb-btn jb-btn--primary" onClick={() => scrollToSection('buy')}>Next: buy the ticket →</button></p>
          </>
        ) : (
          <>
            <p>Wallet connect opens the real wallet chooser — Phantom or Solflare. Nothing is signed until you buy. Use the Connect wallet button in the Next row above.</p>
            {!anyInstalled && <NoWalletPanel />}
          </>
        );
      case 'buy':
        return heldYesRaw > 0 ? (
          <>
            <p>You hold <b>{(heldYesRaw / 1e6).toFixed(4)} YES</b> on the Friday ladder — the buy is done.</p>
            <p><button type="button" className="jb-btn jb-btn--secondary" onClick={() => scrollToSection('receipt')}>See the receipt ↓</button></p>
          </>
        ) : (
          <>
            <p>The Friday ladder is open until Fri 11 Dec 20:00 UTC. The live quote and the buy button are in the Buy section below.</p>
            <p><button type="button" className="jb-btn jb-btn--primary" onClick={() => scrollToSection('buy')}>See the live quote →</button></p>
          </>
        );
      case 'settle':
        return (
          <>
            <p>Settlement is the strict rule: the recorded print must straddle end (prev &lt; end ≤ print). Proven on-chain — a non-straddling print was refused (Custom 27).</p>
            <p><button type="button" className="jb-btn jb-btn--primary" disabled>Settle the ladder</button></p>
            <p className="jb-app-buy__why">Settlement opens after Fri 11 Dec 20:00 UTC — nothing to settle yet.</p>
          </>
        );
      case 'collect':
        return (
          <>
            <p>Each landed rung pays its YES balance, 1:1 in mUSDC. The recorded demo ticket collected +$3.415 this way (rungs 1–2 paid, 3–4 paid $0).</p>
            <p><button type="button" className="jb-btn jb-btn--primary" disabled>Collect winnings</button></p>
            <p className="jb-app-buy__why">Nothing to collect yet — the ladder settles Fri 11 Dec 20:00 UTC.</p>
          </>
        );
      case 'receipt':
        return hasTicket && ticketAddr ? (
          <>
            <p>Your ticket is on chain: <a className="jb-mono" href={`https://explorer.solana.com/address/${ticketAddr}?cluster=devnet`} target="_blank" rel="noreferrer">{shortHash(ticketAddr)} ↗</a></p>
            <p><button type="button" className="jb-btn jb-btn--secondary" onClick={() => scrollToSection('receipt')}>See the receipt ↓</button></p>
          </>
        ) : (
          <>
            <p>Your receipt prints when the ticket is created — owner, ladder, planned {fmtUsd(100)}, YES per rung, and the transactions.</p>
            <p><button type="button" className="jb-btn jb-btn--primary" onClick={() => scrollToSection('buy')}>Buy the ticket →</button></p>
          </>
        );
    }
  };

  const step = STEPS.find((s) => s.id === selected)!;
  const nextCta = nowId === 'connect'
    ? <ConnectWalletButton />
    : nowId === 'buy'
      ? <button type="button" className="jb-btn jb-btn--primary" onClick={() => scrollToSection('buy')}>Buy the ticket →</button>
      : <button type="button" className="jb-btn jb-btn--primary" disabled>{STEPS.find((s) => s.id === nowId)!.verb}</button>;

  return (
    <div className="jb-app-journey" aria-label="Your journey">
      <ol className="jb-app-steps">
        {STEPS.map((s, i) => (
          <li key={s.id} className={`is-${states[s.id]}${selected === s.id ? ' is-selected' : ''}`}>
            <button type="button" onClick={() => setSelected(s.id)} aria-current={selected === s.id ? 'step' : undefined}>
              <span className="jb-app-steps__dot" aria-hidden>
                {states[s.id] === 'done' ? '✓' : i + 1}
              </span>
              <span className="jb-app-steps__label">{s.verb}</span>
            </button>
          </li>
        ))}
      </ol>
      <div className="jb-app-journey__next">
        <span>Next: <b>{STEPS.find((s) => s.id === nowId)!.verb}</b></span>
        {nextCta}
      </div>
      <div className="jb-app-journey__detail">
        <h3>Step {STEPS.findIndex((s) => s.id === selected) + 1} · {step.verb}</h3>
        <p>{step.sentence}</p>
        {detail(selected)}
      </div>
    </div>
  );
}
