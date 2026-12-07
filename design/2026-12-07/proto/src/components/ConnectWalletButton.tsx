// ConnectWalletButton — the reusable wallet button for the app shell.
// Official Solana wallet adapter v1 (see WALLET-DECISION.md): the stock
// WalletModal lists Phantom first, Solflare second (explicit adapter order).
// The app never holds keys and never signs on its own — every transaction
// is signed in the wallet after the user approves the prompt.
// States (dashboard.md §5), one plain sentence + one action each:
//   - not installed (no configured wallet reports Installed): the no-wallet
//     panel with Phantom / Solflare install links + "try again".
//   - connecting: "Connecting…" (disabled).
//   - rejected: the adapter's onError surfaces a plain sentence; the button
//     stays "Connect wallet" so the user can try again.
//   - connected: short address + copy + disconnect menu.
// autoConnect (set on WalletProvider in main.tsx) keeps the connection
// across reloads; disconnect clears it.
import { useEffect, useState } from 'react';
import { useWallet } from '@solana/wallet-adapter-react';
import { useWalletModal } from '@solana/wallet-adapter-react-ui';

function shortAddr(addr: string): string {
  return `${addr.slice(0, 4)}…${addr.slice(-4)}`;
}

/** Plain-language wallet error from WalletProvider.onError (main.tsx). */
function useWalletError(): string | null {
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    const onErr = (e: Event) => {
      setErr((e as CustomEvent<string>).detail);
      window.setTimeout(() => setErr(null), 8000);
    };
    window.addEventListener('jb:wallet-error', onErr);
    return () => window.removeEventListener('jb:wallet-error', onErr);
  }, []);
  return err;
}

export function ConnectWalletButton({ compact = false }: { compact?: boolean }) {
  const { publicKey, connected, connecting, disconnect } = useWallet();
  const { setVisible } = useWalletModal();
  const [menuOpen, setMenuOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const walletError = useWalletError();

  if (connected && publicKey) {
    const addr = publicKey.toBase58();
    return (
      <span className="jb-app-wallet" style={{ position: 'relative' }}>
        <button
          type="button"
          className="jb-app-wallet__btn"
          aria-expanded={menuOpen}
          aria-label={`Wallet connected: ${addr}. Open wallet menu.`}
          onClick={() => setMenuOpen((v) => !v)}
        >
          <i className="jb-app-wallet__dot" aria-hidden />
          {shortAddr(addr)}
        </button>
        {menuOpen && (
          <span className="jb-app-wallet__menu" role="menu">
            <button
              type="button"
              onClick={async () => {
                try { await navigator.clipboard.writeText(addr); } catch { /* clipboard unavailable */ }
                setCopied(true);
                window.setTimeout(() => setCopied(false), 1600);
              }}
            >
              {copied ? 'Copied' : 'Copy address'}
            </button>
            <button
              type="button"
              onClick={() => { setMenuOpen(false); void disconnect(); }}
            >
              Disconnect
            </button>
          </span>
        )}
      </span>
    );
  }

  return (
    <span style={{ display: 'inline-flex', flexDirection: 'column', gap: 6, alignItems: 'flex-start' }}>
      <button
        type="button"
        className={`jb-btn jb-btn--primary ${compact ? 'jb-app-wallet__connect--compact' : ''}`}
        disabled={connecting}
        onClick={() => setVisible(true)}
      >
        {connecting ? 'Connecting…' : 'Connect wallet'}
      </button>
      {walletError && <span role="alert" style={{ fontSize: 13, color: 'var(--jb-bad)' }}>{walletError}</span>}
    </span>
  );
}

/** Shown when no configured wallet is installed: install links + retry. */
export function NoWalletPanel() {
  const { setVisible } = useWalletModal();
  return (
    <div className="jb-app-nowallet" role="status">
      <p><b>No Solana wallet found.</b> To buy a ticket you need a wallet. Your keys never leave your wallet.</p>
      <p>
        <a href="https://phantom.app/" target="_blank" rel="noreferrer">Install Phantom ↗</a>
        {' · '}
        <a href="https://solflare.com/" target="_blank" rel="noreferrer">Install Solflare ↗</a>
      </p>
      <p>
        <button type="button" className="jb-btn jb-btn--ghost" onClick={() => setVisible(true)}>
          I&rsquo;ve installed one — try again
        </button>
      </p>
    </div>
  );
}
