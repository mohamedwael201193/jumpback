import { NavLink, Outlet, Link } from 'react-router-dom';
import { useEffect, useState } from 'react';
import Connect from './Connect';

const IconOverview = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" />
    <rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" />
  </svg>
);
const IconTicket = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4 8.5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v1.2a1.8 1.8 0 0 0 0 3.6v1.2a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-1.2a1.8 1.8 0 0 0 0-3.6Z" />
    <path d="M14 7v10" strokeDasharray="2 2" />
  </svg>
);
const IconActivity = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M3 12h4l2.5 6 4-14L16 12h5" />
  </svg>
);
const IconSettle = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4 7h9M4 12h6M4 17h5" />
    <path d="M15 15.5l2.2 2.2L21 13" />
  </svg>
);
const IconProof = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 3l7 3v6c0 4.2-2.9 7.6-7 9-4.1-1.4-7-4.8-7-9V6Z" />
    <path d="M9 12l2.2 2.2L15.5 10" />
  </svg>
);

const NAV = [
  { to: '/app', label: 'Overview', icon: <IconOverview />, end: true },
  { to: '/app/ticket', label: 'Your ticket', icon: <IconTicket />, end: false },
  { to: '/app/activity', label: 'Activity', icon: <IconActivity />, end: false },
  { to: '/app/settle', label: 'Settle', icon: <IconSettle />, end: false },
  { to: '/app/proof', label: 'Proof', icon: <IconProof />, end: false },
];

export default function Shell() {
  const [walletError, setWalletError] = useState<string | null>(null);

  useEffect(() => {
    const onErr = (e: Event) => setWalletError((e as CustomEvent<string>).detail);
    window.addEventListener('jb:wallet-error', onErr);
    return () => window.removeEventListener('jb:wallet-error', onErr);
  }, []);

  useEffect(() => {
    if (!walletError) return;
    const id = window.setTimeout(() => setWalletError(null), 6000);
    return () => window.clearTimeout(id);
  }, [walletError]);

  return (
    <div className="jb-shell">
      <aside className="jb-rail" aria-label="Sections">
        <Link to="/" className="jb-mark jb-focus" title="Jumpback, back to the site">
          <img src="/mark.svg" alt="" width={24} height={24} />
          JUMPBACK
        </Link>
        <div className="jb-rail__label">The program</div>
        {NAV.map((n) => (
          <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => `jb-rail__item jb-focus${isActive ? ' is-active' : ''}`}>
            {n.icon}
            {n.label}
          </NavLink>
        ))}
        <span className="jb-chip jb-chip--stamp" style={{ marginLeft: 10, marginTop: 6, width: 'fit-content' }}>DEVNET ONLY</span>
        <div className="jb-rail__label">Read the proof</div>
        <a className="jb-rail__item" href="https://github.com/mohamedwael201193/jumpback" target="_blank" rel="noreferrer">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M9 19c-4 1.2-4-2.2-5.5-2.8M15 21v-3.2c0-1 .1-1.4-.5-2 2.3-.3 4.5-1.2 4.5-5a4 4 0 0 0-1.1-2.8 3.7 3.7 0 0 0-.1-2.8s-1.1-.3-3.6 1.3a12 12 0 0 0-6.4 0C5.3 3.1 4.2 3.4 4.2 3.4a3.7 3.7 0 0 0-.1 2.8A4 4 0 0 0 3 9c0 3.8 2.2 4.7 4.5 5-.6.6-.6 1.2-.5 2V21" />
          </svg>
          Public repo
        </a>
        <Link to="/app/risk" className="jb-rail__item jb-focus">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M12 3l7 3v6c0 4.2-2.9 7.6-7 9-4.1-1.4-7-4.8-7-9V6l7-3z" />
            <path d="M12 9v4M12 16h.01" />
          </svg>
          Risk and terms
        </Link>
      </aside>

      {/* The header carries the wordmark and the wallet. Navigation lives in the
          rail on desktop and in the bottom bar on mobile, never in both places. */}
      <header className="jb-topbar">
        <Link to="/" className="jb-mark" style={{ padding: 0 }} title="Jumpback, back to the site">
          <img src="/mark.svg" alt="" width={22} height={22} />
          JUMPBACK
        </Link>
        <Connect compact />
      </header>

      <main className="jb-main">
        <div className="jb-main__inner">
          <Outlet />
        </div>
      </main>

      <nav className="jb-bottomnav" aria-label="Sections">
        {NAV.map((n) => (
          <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => (isActive ? 'is-active' : '')}>
            {n.icon}
            {n.label}
          </NavLink>
        ))}
      </nav>

      {walletError && (
        <div role="alert" className="jb-card" style={{ position: 'fixed', left: '50%', bottom: 24, transform: 'translateX(-50%)', zIndex: 90, maxWidth: 420 }}>
          {walletError}
        </div>
      )}
    </div>
  );
}
