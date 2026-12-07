// Chart demo page — the prototype's App (main.tsx imports ./App).
// NOTE for the prototype builder: this page is the CHART + ICONS agent's demo
// surface for the design gate. It is deliberately self-contained: the live
// chart (LiveChart) + the icon set (CoinIcons) + provenance. If the landing
// composition wants the chart embedded elsewhere, mount <LiveChart /> there
// and keep this page as the standalone demo.
import { useEffect, useState } from 'react';
import LiveChart from './components/LiveChart';
import { SolIcon, UsdcIcon, YesTokenIcon, NoTokenIcon, CoinChip } from './components/CoinIcons';
import { SNAP, fetchLivePrice, fmtTime, fmtUsd, type LivePrice } from './live';

export default function ChartDemo() {
  const [live, setLive] = useState<LivePrice | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    const ctrl = new AbortController();
    fetchLivePrice(ctrl.signal)
      .then((p) => setLive(p))
      .catch(() => setErr('Devnet RPC unreachable — showing the last recorded print.'));
    return () => ctrl.abort();
  }, []);

  const shown = live ?? {
    priceUsd: SNAP.pythLive.priceUsd,
    publishTime: SNAP.pythLive.publishTime,
    tag: 'RECORDED' as const,
  };

  return (
    <main>
      <header className="jb-nav">
        <div className="jb-nav__in">
          <a className="jb-nav__brand" href="/">
            Jumpback
          </a>
          <nav className="jb-nav__links" aria-label="Demo">
            <a href="#chart">Live chart</a>
            <a href="#icons">Icons</a>
            <a href="#provenance">Provenance</a>
          </nav>
        </div>
      </header>

      <section className="wrap jb-hero" aria-labelledby="chart-h">
        <p className="jb-mono jb-muted" style={{ margin: 0 }}>
          Jumpback · devnet only · chart + icons demo · 2026-12-07
        </p>
        <h1 id="chart-h" className="jb-display">
          The live ladder,
          <br />
          priced by Pyth.
        </h1>
        <p className="jb-hero__lead">
          Your pay lands Friday but SOL can jump before then: a $2.40 ticket pays you $3 for every 3%
          it jumps, up to $12 — no form, no claim, the price itself is the proof — and $2.40 is the
          most you can lose.
        </p>
        <div className="jb-hero__quote">
          <span>
            SOL{' '}
            <span className="jb-price">
              {fmtUsd(shown.priceUsd, 4)}
            </span>
          </span>
          <span className={`jb-tag ${live && !err ? 'jb-tag--live' : 'jb-tag--recorded'}`}>
            {live && !err ? 'LIVE' : 'RECORDED'}
          </span>
          <span className="jb-mono jb-muted">{fmtTime(shown.publishTime)}</span>
          {err && (
            <span className="jb-mono" role="alert" style={{ color: 'var(--jb-bad)' }}>
              {err}
            </span>
          )}
        </div>

        <div id="chart" className="jb-card" style={{ padding: 24, marginTop: 32 }}>
          <LiveChart />
        </div>
      </section>

      <section id="icons" className="wrap" aria-labelledby="icons-h">
        <h2 id="icons-h" className="jb-h2">
          The coin set
        </h2>
        <p style={{ maxWidth: '60ch' }}>
          One consistent set, self-hosted. SOL and USDC are the official marks; YES and NO are
          original Jumpback drawings — the print crossing a rung, or holding below it.
        </p>
        <div className="jb-card" style={{ padding: 24 }}>
          <dl style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 24, margin: 0 }}>
            <div>
              <dt style={{ fontWeight: 600 }}>SOL</dt>
              <dd style={{ margin: '8px 0 0', display: 'flex', gap: 12, alignItems: 'center' }}>
                <SolIcon size={16} />
                <SolIcon size={24} />
                <SolIcon size={32} />
              </dd>
              <dd className="jb-mono jb-muted" style={{ margin: '8px 0 0' }}>Official mark · 16 / 24 / 32 px</dd>
            </div>
            <div>
              <dt style={{ fontWeight: 600 }}>USDC (mUSDC)</dt>
              <dd style={{ margin: '8px 0 0', display: 'flex', gap: 12, alignItems: 'center' }}>
                <UsdcIcon size={16} />
                <UsdcIcon size={24} />
                <UsdcIcon size={32} />
              </dd>
              <dd className="jb-mono jb-muted" style={{ margin: '8px 0 0' }}>Official token · 16 / 24 / 32 px</dd>
            </div>
            <div>
              <dt style={{ fontWeight: 600 }}>YES token</dt>
              <dd style={{ margin: '8px 0 0', display: 'flex', gap: 12, alignItems: 'center' }}>
                <YesTokenIcon size={16} />
                <YesTokenIcon size={24} />
                <YesTokenIcon size={32} />
              </dd>
              <dd className="jb-mono jb-muted" style={{ margin: '8px 0 0' }}>Original · print crosses the rung</dd>
            </div>
            <div>
              <dt style={{ fontWeight: 600 }}>NO token</dt>
              <dd style={{ margin: '8px 0 0', display: 'flex', gap: 12, alignItems: 'center' }}>
                <NoTokenIcon size={16} />
                <NoTokenIcon size={24} />
                <NoTokenIcon size={32} />
              </dd>
              <dd className="jb-mono jb-muted" style={{ margin: '8px 0 0' }}>Original · print holds below</dd>
            </div>
          </dl>
          <p style={{ margin: '24px 0 0', display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <CoinChip coin="sol" label="SOL" />
            <CoinChip coin="usdc" label="mUSDC" />
            <CoinChip coin="yes" label="YES +3%" />
            <CoinChip coin="no" label="NO +3%" />
          </p>
        </div>
      </section>

      <section id="provenance" className="wrap" aria-labelledby="prov-h">
        <h2 id="prov-h" className="jb-h2">
          Where every number comes from
        </h2>
        <div className="jb-receipt" style={{ maxWidth: 720 }}>
          <div className="jb-receipt__row">
            <span>Live feed</span>
            <span>Pyth SOL/USD push · 7UVimffx…pjLiE</span>
          </div>
          <div className="jb-receipt__row">
            <span>Cross-check</span>
            <span>Jupiter v3 $61.88108 vs Pyth $61.90520</span>
          </div>
          <div className="jb-receipt__row">
            <span>Cross-check time</span>
            <span>2026-12-07 05:13:44 UTC · Δ 0.04%</span>
          </div>
          <div className="jb-receipt__row">
            <span>Demo S0</span>
            <span>$61.27072737 · pub 1796614389</span>
          </div>
          <div className="jb-receipt__row">
            <span>Settling print</span>
            <span>$61.27398997 · pub 1796614826</span>
          </div>
          <div className="jb-receipt__rule" />
          <p style={{ margin: 0 }}>
            No candles, no backfill, no smoothing. Every dot on the chart is a real Pyth print;
            gaps are shown as gaps. Full fetch log: jumpback-build/CHART.md.
          </p>
        </div>
      </section>
    </main>
  );
}
