// AppShell — the /app chrome (dashboard.md §2, SKILL.md §7).
// Desktop (>= 1024px): 232px light sidebar, active item = filled accent
// pill, system status + wallet at the bottom, Back to site.
// Mobile (< 1024px): slim sticky top bar (menu, brand, page title) +
// drawer + fixed 5-slot bottom nav (4 items + More). Only the active
// breakpoint's chrome renders (matchMedia), so no duplicated nav exists.
// The landing nav never appears on /app: this shell replaces it entirely.
import { useEffect, useState } from 'react';
import { useWallet } from '@solana/wallet-adapter-react';
import { LogoMark } from './figures';
import { go } from '../live';
import { ConnectWalletButton } from './ConnectWalletButton';

export type AppSectionId = 'overview' | 'journey' | 'buy' | 'activity' | 'receipt';

const NAV: { id: AppSectionId; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'journey', label: 'Your journey' },
  { id: 'buy', label: 'Buy a ticket' },
  { id: 'activity', label: 'Activity' },
  { id: 'receipt', label: 'Receipts' },
];

const BOTTOM_NAV: { id: AppSectionId; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'journey', label: 'Journey' },
  { id: 'buy', label: 'Buy' },
  { id: 'receipt', label: 'Receipts' },
];

function useIsMobile(): boolean {
  const [mobile, setMobile] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(max-width: 1023px)').matches,
  );
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 1023px)');
    const onChange = () => setMobile(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return mobile;
}

export function scrollToSection(id: AppSectionId): void {
  const el = document.getElementById(`jb-app-${id}`);
  if (!el) return;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  window.history.replaceState(null, '', `/app#${id}`);
}

export function AppShell({ liveTag, children }: {
  liveTag: 'LIVE' | 'RECORDED';
  children: React.ReactNode;
}) {
  const mobile = useIsMobile();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [active, setActive] = useState<AppSectionId>('overview');

  // Deep-link into a section on first mount (/app#buy etc.).
  useEffect(() => {
    const hash = window.location.hash.replace('#', '') as AppSectionId;
    if ((NAV as { id: string }[]).some((n) => n.id === hash)) {
      setActive(hash);
      const t = window.setTimeout(() => scrollToSection(hash), 60);
      return () => window.clearTimeout(t);
    }
    return undefined;
  }, []);

  const navTo = (id: AppSectionId) => (e: React.MouseEvent) => {
    e.preventDefault();
    setActive(id);
    setDrawerOpen(false);
    scrollToSection(id);
  };

  const navList = (
    <nav aria-label="App sections">
      {NAV.map((n) => (
        <a
          key={n.id}
          href={`/app#${n.id}`}
          className="jb-app-nav__item"
          aria-current={active === n.id ? 'page' : undefined}
          onClick={navTo(n.id)}
        >
          {n.label}
        </a>
      ))}
      <a
        href="/verify"
        className="jb-app-nav__item"
        onClick={(e) => { e.preventDefault(); go('/verify'); }}
      >
        Proof — verify
      </a>
    </nav>
  );

  const { connected } = useWallet();
  // F-26 — one primary Connect action per view: the Next-step CTA in the
  // journey stepper is the single primary. When disconnected the sidebar
  // shows only a text link that scrolls to the journey; when connected the
  // button shows the short address + menu, not a Connect CTA, so there is
  // no duplication either way.
  const statusCard = (
    <div className="jb-app-status">
      <div>
        <span className="jb-app-status__dot" aria-hidden />
        <b>Pyth · {liveTag === 'LIVE' ? 'live' : 'recorded'}</b>
      </div>
      <span>Devnet · test money only</span>
      <span className="jb-app-status__wallet">
        {connected
          ? <ConnectWalletButton compact />
          : (
            <a
              href="/app#journey"
              onClick={(e) => { e.preventDefault(); setActive('journey'); scrollToSection('journey'); }}
            >
              Connect wallet →
            </a>
          )}
      </span>
    </div>
  );

  if (mobile) {
    return (
      <div className="jb-app jb-app--mobile">
        <header className="jb-app-topbar">
          <button
            type="button"
            className="jb-app-topbar__menu"
            aria-expanded={drawerOpen}
            aria-label="Open navigation"
            onClick={() => setDrawerOpen((v) => !v)}
          >
            ☰
          </button>
          <a
            className="jb-app-topbar__brand"
            href="/"
            aria-label="Jumpback — back to site"
            onClick={(e) => { e.preventDefault(); go('/'); }}
          >
            <LogoMark size={24} /> Jumpback
          </a>
          <span className="jb-app-topbar__title">{NAV.find((n) => n.id === active)?.label ?? 'Overview'}</span>
          <span className={`jb-tag ${liveTag === 'LIVE' ? 'jb-tag--live' : 'jb-tag--recorded'}`}>
            {liveTag}
          </span>
        </header>
        {drawerOpen && (
          <div className="jb-app-drawer" role="dialog" aria-label="App navigation">
            <div className="jb-app-drawer__head">
              <b>Jumpback</b>
              <button type="button" aria-label="Close navigation" onClick={() => setDrawerOpen(false)}>✕</button>
            </div>
            {navList}
            {statusCard}
            <a
              href="/"
              className="jb-app-nav__item"
              onClick={(e) => { e.preventDefault(); go('/'); }}
            >
              ← Back to site
            </a>
          </div>
        )}
        <main className="jb-app-main">{children}</main>
        <nav className="jb-app-bottomnav" aria-label="App sections">
          {BOTTOM_NAV.map((n) => (
            <a
              key={n.id}
              href={`/app#${n.id}`}
              aria-current={active === n.id ? 'page' : undefined}
              onClick={navTo(n.id)}
            >
              {n.label}
            </a>
          ))}
          <button type="button" aria-expanded={drawerOpen} onClick={() => setDrawerOpen((v) => !v)}>
            More
          </button>
        </nav>
      </div>
    );
  }

  return (
    <div className="jb-app">
      <aside className="jb-app-side">
        <a
          className="jb-app-side__brand"
          href="/"
          aria-label="Jumpback — back to site"
          onClick={(e) => { e.preventDefault(); go('/'); }}
        >
          <LogoMark size={28} /> Jumpback
        </a>
        {navList}
        <div className="jb-app-side__foot">
          {statusCard}
          <a
            href="/"
            className="jb-app-nav__item"
            onClick={(e) => { e.preventDefault(); go('/'); }}
          >
            ← Back to site
          </a>
        </div>
      </aside>
      <main className="jb-app-main">{children}</main>
    </div>
  );
}
