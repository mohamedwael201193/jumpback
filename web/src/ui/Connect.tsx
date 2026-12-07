import { useEffect, useMemo, useState } from 'react';
import { useWallet } from '@solana/wallet-adapter-react';

const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;

/**
 * Connect wallet. Uses the official Solana wallet adapter. The sheet lists only
 * wallets the adapter actually found in this browser, so a wallet that is not
 * installed is shown as "not installed" with the reason, never as a dead button.
 */
export default function Connect({ primary = false, label, compact = false }: { primary?: boolean; label?: string; compact?: boolean }) {
  const { wallets, select, connect, connected, publicKey, disconnect, connecting, wallet } = useWallet();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const address = publicKey?.toBase58();

  if (connected && address) {
    // In the phone header there is room for one control, so the chip is the control:
    // it opens the wallet actions instead of sitting next to a second button.
    if (compact) {
      return (
        <>
          <button
            className="jb-chip jb-chip--live jb-chip--btn"
            title={address}
            aria-label={`Wallet ${short(address)}, open wallet actions`}
            onClick={() => setOpen(true)}
          >
            <span className="jb-dot" />
            <span className="jb-chip__text">{short(address)}</span>
          </button>
          {open && (
            <div className="jb-scrim" role="dialog" aria-modal="true" aria-label="Your wallet" onClick={() => setOpen(false)}>
              <div className="jb-sheet" onClick={(e) => e.stopPropagation()}>
                <div className="jb-card__head">
                  <div>
                    <div className="jb-eyebrow">Devnet only</div>
                    <h2 className="jb-h2">Your wallet</h2>
                  </div>
                  <button className="jb-btn jb-btn--sm jb-btn--ghost" onClick={() => setOpen(false)}>Close</button>
                </div>
                <div className="jb-rows">
                  <div className="jb-row" style={{ gridTemplateColumns: '1fr auto', padding: '10px 2px' }}>
                    <span className="jb-row__key">Connected</span>
                    <span className="jb-mono" style={{ fontSize: 13 }}>{short(address)}</span>
                  </div>
                </div>
                <button
                  className="jb-btn jb-btn--ghost jb-btn--block"
                  style={{ marginTop: 12 }}
                  onClick={() => { setOpen(false); void disconnect(); }}
                >
                  Disconnect
                </button>
              </div>
            </div>
          )}
        </>
      );
    }
    return (
      <div className="jb-wrap" style={{ gap: 8, alignItems: 'center' }}>
        <span className="jb-chip jb-chip--live" title={address}>
          <span className="jb-dot" />
          {short(address)}
        </span>
        <button className="jb-btn jb-btn--sm jb-btn--ghost" onClick={() => void disconnect()}>Disconnect</button>
      </div>
    );
  }

  const pick = async (name: string) => {
    setErr(null);
    setBusy(true);
    try {
      select(name as never);
      await connect();
      setOpen(false);
    } catch (e) {
      const m = e instanceof Error ? e.message : String(e);
      setErr(/reject|declin|denied|cancel/i.test(m) ? 'You closed the prompt. Nothing was connected.' : 'That wallet did not connect. Try once more.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <button className={`jb-btn ${primary ? 'jb-btn--primary' : ''}`} onClick={() => setOpen(true)}>
        {label ?? 'Connect wallet'}
      </button>
      {open && (
        <div className="jb-scrim" role="dialog" aria-modal="true" aria-label="Connect a wallet" onClick={() => setOpen(false)}>
          <div className="jb-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="jb-card__head">
              <div>
                <div className="jb-eyebrow">Devnet only</div>
                <h2 className="jb-h2">Connect a wallet</h2>
              </div>
              <button className="jb-btn jb-btn--sm jb-btn--ghost" onClick={() => setOpen(false)}>Close</button>
            </div>
            <div className="jb-rows">
              {wallets.map((w) => (
                <button
                  key={w.adapter.name}
                  className="jb-row jb-focus"
                  style={{ gridTemplateColumns: '1fr auto', background: 'none', border: 0, borderTop: '1px solid var(--rule)', cursor: 'pointer', textAlign: 'left', padding: '12px 2px' }}
                  onClick={() => void pick(w.adapter.name)}
                  disabled={busy || connecting}
                >
                  <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    {w.adapter.icon && <img src={w.adapter.icon} alt="" width={20} height={20} />}
                    <span style={{ fontWeight: 600 }}>{w.adapter.name}</span>
                  </span>
                  <span className="jb-tiny">
                    {w.readyState === 'Installed' ? 'Installed' : w.readyState === 'Loadable' ? 'Loadable' : 'Not installed'}
                  </span>
                </button>
              ))}
            </div>
            {err && <p role="alert" className="jb-tiny jb-bad" style={{ marginTop: 10 }}>{err}</p>}
            <p className="jb-tiny" style={{ marginTop: 12 }}>
              This app talks to Solana devnet only. Nothing here can move mainnet funds.
            </p>
          </div>
        </div>
      )}
    </>
  );
}
