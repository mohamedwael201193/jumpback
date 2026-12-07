import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { SNAP, fmtTime } from '../live';
import { CopyHash } from './CopyHash';

/** Thermal ticket-receipt in the dqnamo printer language: mono, stepped feed,
 * torn zigzag. ONE money scale — $ everywhere (adversarial A-4): 1 mUSDC =
 * $1.00 (6 decimals; mUSDC at par), stated once on the receipt.
 * The paper PRINTS via a timed fallback (compliance F-22): it slides out
 * 1.8 s after mount even if the scroll observer never fires, so the printer
 * is never an empty black void (adversarial A-6). Hashes are links + copy
 * buttons (compliance F-17). */
export function Receipt({ animate = true }: { animate?: boolean }) {
  const [printed, setPrinted] = useState(false);
  const [inView, setInView] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const t = window.setTimeout(() => setPrinted(true), 1800);
    const el = wrapRef.current;
    if (!el) return () => window.clearTimeout(t);
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) setInView(true); }, { threshold: 0.1 });
    io.observe(el);
    return () => { window.clearTimeout(t); io.disconnect(); };
  }, []);
  const out = printed || inView;
  const rows = SNAP.rungs.map((r) => (
    <div key={r.rung}>
      <div className="jb-receipt__row"><span>RUNG {r.rung} · {r.offsetBps > 0 ? '+' : ''}{r.offsetBps} bps</span><span>{r.outcome}</span></div>
      <div className="jb-receipt__row"><span>STRIKE</span><span>{r.strikeRaw}</span></div>
      <div className="jb-receipt__row"><span>PRINT</span><span>{SNAP.settlingPrint.priceRaw}</span></div>
      <div className="jb-receipt__row"><span>PUB</span><span>{SNAP.settlingPrint.publishTime}</span></div>
      <div className="jb-receipt__row"><span>CLAIM</span><span>{r.claimMusdc > 0 ? `+$${r.claimMusdc.toFixed(3)}` : '$0'}</span></div>
      {/* N-20 (fix round 3): the two-word tx labels split across lines at
          390px ("RESOLVE" / "TX") and the hash wrapped mid-value. The label
          is nowrap, the value is nowrap as a unit, and the row wraps — so on
          a narrow receipt the value drops below the label intact, and on a
          wide receipt the row still reads on one line. Same treatment on
          the LADDER row, which overflowed the paper the same way. */}
      <div className="jb-receipt__row" style={{ flexWrap: 'wrap' }}><span style={{ whiteSpace: 'nowrap' }}>RESOLVE TX</span><span style={{ whiteSpace: 'nowrap' }}><CopyHash sig={r.resolveTx} /></span></div>
      <div className="jb-receipt__row" style={{ flexWrap: 'wrap' }}><span style={{ whiteSpace: 'nowrap' }}>CLAIM TX</span><span style={{ whiteSpace: 'nowrap' }}><CopyHash sig={r.claimTx} /></span></div>
      <div className="jb-receipt__rule" />
    </div>
  ));
  const paper = (
    <div className="jb-receipt">
      <div style={{ textAlign: 'center' }}>
        <strong>JUMPBACK — PAYDAY TICKET</strong><br />
        <span>devnet · DEMO ladder · recorded run</span><br />
        <span>1 mUSDC = $1.00 (6 decimals; mUSDC at par)</span>
      </div>
      <div className="jb-receipt__rule" />
      <div className="jb-receipt__row" style={{ flexWrap: 'wrap' }}><span style={{ whiteSpace: 'nowrap' }}>LADDER</span><span style={{ whiteSpace: 'nowrap' }}><CopyHash sig={SNAP.ladder.account} kind="addr" /></span></div>
      <div className="jb-receipt__row"><span>S0</span><span>{SNAP.ladder.baseSolRaw} (${SNAP.ladder.baseSolUsd.toFixed(4)})</span></div>
      <div className="jb-receipt__row"><span>END</span><span>{fmtTime(SNAP.ladder.endTs)}</span></div>
      <div className="jb-receipt__row"><span>PRINT</span><span>{SNAP.settlingPrint.priceRaw}</span></div>
      <div className="jb-receipt__rule" />
      {rows}
      <div className="jb-receipt__row"><span>LANDED</span><span>2 / 4 rungs</span></div>
      <div className="jb-receipt__row"><span>COLLECTED</span><span>+$3.415</span></div>
      <div className="jb-receipt__row"><span>BUYER NET</span><span>−$0.585</span></div>
      <div className="jb-receipt__rule" />
      <div style={{ textAlign: 'center' }}>
        <span>Recorded {new Date(SNAP.capturedAt).toISOString().replace('T', ' ').slice(0, 19)} UTC</span><br />
        <span>Verify every row on the devnet explorer ↗</span>
      </div>
      <div className="jb-receipt__tear" aria-hidden="true" />
    </div>
  );
  return (
    <div className="jb-printer" role="img" aria-label="Printed ticket receipt for the demo ladder" ref={wrapRef}>
      <div className="jb-printer__top"><span>JUMPBACK PRINTER · TICKET-01</span><span style={{ display: 'flex', alignItems: 'center', gap: 8 }}><span className="jb-printer__led" /> PRINTED</span></div>
      <div className="jb-printer__slot" />
      <div className="jb-printer__paperwrap">
        {animate ? (
          <motion.div
            initial={{ y: '-101%' }}
            animate={{ y: out ? '0%' : '-101%' }}
            transition={{ duration: 1.3, ease: [0.22, 1, 0.36, 1] }}
          >{paper}</motion.div>
        ) : paper}
      </div>
    </div>
  );
}
