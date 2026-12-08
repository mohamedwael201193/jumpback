import './polyfills';
import { StrictMode, useMemo, type ReactNode } from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import '@fontsource-variable/jetbrains-mono';
import './index.css';

import { ConnectionProvider, WalletProvider } from '@solana/wallet-adapter-react';
import { PhantomWalletAdapter } from '@solana/wallet-adapter-wallets';
import { clusterApiUrl } from '@solana/web3.js';

import Shell from './ui/Shell';
import Overview from './routes/Overview';
import TicketRoute from './routes/Ticket';
import Landing from './routes/Landing';
import Activity from './routes/Activity';
import Proof from './routes/Proof';
import Risk from './routes/Risk';
import Settle from './routes/Settle';
import NotFound from './routes/NotFound';

// Devnet only. The app has no mainnet endpoint anywhere.
// Every chain read goes through our own proxy: the public devnet endpoint rate limits a
// single page load, and a throttled read is what left the buy button disabled.
// One config object for the life of the app: a fresh object here makes the provider
// hand out a new Connection on every render, which re-ran every balance read.
const RPC_CONFIG = { commitment: 'confirmed' as const };

const ENDPOINT =
  typeof window !== 'undefined' ? `${window.location.origin}/api/rpc` : clusterApiUrl('devnet');

function plainWalletError(e: Error): string {
  const m = e?.message ?? '';
  if (/rejected|declined|denied|cancel/i.test(m)) return 'You closed the wallet prompt. Nothing was connected.';
  if (/not found|not installed|not detected/i.test(m)) return 'That wallet is not in this browser yet. Install it, then reload.';
  return 'The wallet did not answer. Try once more.';
}

// Phantom only, and nothing connects by itself.
//
// Two rules, both learned the hard way. A connector that mounts its own UI on
// load is a connector that can cover the app: Solflare's SDK mounts a
// full-screen iframe as soon as its adapter connects, and the adapter connects
// on page load when the wallet was chosen in an earlier session. So there is no
// autoConnect here: the app touches a wallet only after the user picks one from
// the sheet. And the Solflare adapter is gone entirely, because its iframe is
// constructed for mainnet-beta by default and this app is devnet only; a
// wallet option that can put a mainnet prompt on a devnet page is worse than a
// missing option. Phantom opens its own extension prompt, which the page does
// not render and cannot be covered by.
function WalletProviders({ children }: { children: ReactNode }) {
  const wallets = useMemo(() => [new PhantomWalletAdapter()], []);
  return (
    <ConnectionProvider endpoint={ENDPOINT} config={RPC_CONFIG}>
      <WalletProvider
        wallets={wallets}
        autoConnect={false}
        onError={(e) => window.dispatchEvent(new CustomEvent('jb:wallet-error', { detail: plainWalletError(e) }))}
      >
        {children}
      </WalletProvider>
    </ConnectionProvider>
  );
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <WalletProviders>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/app" element={<Shell />}>
            <Route index element={<Overview />} />
            <Route path="ticket" element={<TicketRoute />} />
            <Route path="activity" element={<Activity />} />
            <Route path="proof" element={<Proof />} />
            <Route path="settle" element={<Settle />} />
            <Route path="risk" element={<Risk />} />
          </Route>
          <Route path="*" element={<NotFound />} />
        </Routes>
      </BrowserRouter>
    </WalletProviders>
  </StrictMode>,
);

// Remove the first-paint shell in one frame, no cross-fade.
requestAnimationFrame(() => requestAnimationFrame(() => {
  document.getElementById('first-paint')?.remove();
}));
