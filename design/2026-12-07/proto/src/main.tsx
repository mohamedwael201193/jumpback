import { StrictMode, useMemo, type ReactNode } from 'react';
import ReactDOM from 'react-dom/client';
import '@fontsource-variable/fraunces';
import '@fontsource-variable/oswald';
import '@fontsource-variable/inter';
import '@fontsource-variable/jetbrains-mono';
import './tokens.css';
import './styles.css';
import { ConnectionProvider, WalletProvider } from '@solana/wallet-adapter-react';
import { WalletModalProvider } from '@solana/wallet-adapter-react-ui';
import { PhantomWalletAdapter, SolflareWalletAdapter } from '@solana/wallet-adapter-wallets';
import { clusterApiUrl } from '@solana/web3.js';
import '@solana/wallet-adapter-react-ui/styles.css';
import App from './App';

// Wallet providers (WALLET-DECISION.md): official Solana wallet adapter v1,
// devnet ONLY — no mainnet anywhere in this app. Phantom first, Solflare
// second (explicit adapter order is the v1 advantage). Wallet Standard
// discovery is NOT used on this path; the two adapters are the list.
// autoConnect keeps the connection across reloads. onError surfaces a
// plain-language sentence (dispatched as jb:wallet-error; the connect
// button shows it) — never a raw stack trace.
const ENDPOINT = clusterApiUrl('devnet');

function plainWalletError(e: Error): string {
  const m = e?.message ?? '';
  if (/rejected|declined|denied|user cancelled|cancelled/i.test(m)) {
    return 'Wallet connection was rejected — nothing was connected. Try again.';
  }
  if (/not found|not installed|not detected/i.test(m)) {
    return 'No wallet found — install Phantom or Solflare first.';
  }
  return 'Wallet error — try again.';
}

function WalletProviders({ children }: { children: ReactNode }) {
  const wallets = useMemo(
    () => [new PhantomWalletAdapter(), new SolflareWalletAdapter()],
    [],
  );
  return (
    <ConnectionProvider endpoint={ENDPOINT}>
      <WalletProvider
        wallets={wallets}
        autoConnect
        onError={(e) => {
          window.dispatchEvent(new CustomEvent('jb:wallet-error', { detail: plainWalletError(e) }));
        }}
      >
        <WalletModalProvider>{children}</WalletModalProvider>
      </WalletProvider>
    </ConnectionProvider>
  );
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <WalletProviders>
      <App />
    </WalletProviders>
  </StrictMode>,
);
// Remove the first-paint shell after mount, no cross-fade.
requestAnimationFrame(() => requestAnimationFrame(() => {
  document.getElementById('first-paint')?.remove();
}));
