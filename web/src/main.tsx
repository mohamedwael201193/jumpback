import './polyfills';
import { StrictMode, useMemo, type ReactNode } from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import '@fontsource-variable/inter';
import '@fontsource-variable/jetbrains-mono';
import './index.css';

import { ConnectionProvider, WalletProvider } from '@solana/wallet-adapter-react';
import { PhantomWalletAdapter, SolflareWalletAdapter } from '@solana/wallet-adapter-wallets';
import { clusterApiUrl } from '@solana/web3.js';

import Shell from './ui/Shell';
import Overview from './routes/Overview';
import TicketRoute from './routes/Ticket';
import Landing from './routes/Landing';
import Activity from './routes/Activity';
import Proof from './routes/Proof';
import NotFound from './routes/NotFound';

// Devnet only. The app has no mainnet endpoint anywhere.
const ENDPOINT = clusterApiUrl('devnet');

function plainWalletError(e: Error): string {
  const m = e?.message ?? '';
  if (/rejected|declined|denied|cancel/i.test(m)) return 'You closed the wallet prompt. Nothing was connected.';
  if (/not found|not installed|not detected/i.test(m)) return 'That wallet is not in this browser yet. Install it, then reload.';
  return 'The wallet did not answer. Try once more.';
}

function WalletProviders({ children }: { children: ReactNode }) {
  const wallets = useMemo(() => [new PhantomWalletAdapter(), new SolflareWalletAdapter()], []);
  return (
    <ConnectionProvider endpoint={ENDPOINT}>
      <WalletProvider
        wallets={wallets}
        autoConnect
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
