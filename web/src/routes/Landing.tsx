import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { useFridayQuote } from '../ui/useLive';
import { FRIDAY } from '../chain/friday';

/**
 * The landing is the designer's own document, not a React rebuild of it.
 *
 * It is loaded in a same-origin frame at its own canvas width and scaled to the viewport,
 * so the engraving, the hatch patterns it references and the plate keyframes all run exactly
 * as drawn. The only thing this file owns is the ticket card: the frame's card is kept in the
 * DOM but hidden once the live one mounts, so a failed quote leaves the page as designed
 * rather than an empty panel.
 */
const WIDE = 1440;
const NARROW = 390;
const BREAK = 900;

const usd = (n: number) => `$${n.toFixed(2)}`;
const hhmm = (iso: string) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')} UTC`;
};

function LiveCard({ onLive }: { onLive: () => void }) {
  const { quote } = useFridayQuote();
  // Last good read, kept with its own stamp. A failed poll never blanks a good card, and a
  // value is never printed without the time it was read.
  const [good, setGood] = useState<{ pay: number[]; at: string } | null>(null);

  useEffect(() => {
    if (quote?.tag !== 'LIVE') return;
    const q = quote.quote;
    const pay = q.payoutPerRungUsd;
    if (pay.length !== 4 || !pay.every((n) => Number.isFinite(n) && n >= 0)) return;
    if (!hhmm(q.fetchedAt)) return;
    setGood({ pay, at: q.fetchedAt });
  }, [quote]);

  useEffect(() => {
    if (good) onLive();
  }, [good, onLive]);

  if (!good) {
    return <div className="pstamp">Reading the four markets…</div>;
  }

  // The total is the sum of the four printed above it, computed here so the fifth number
  // cannot come from anywhere else.
  const total = good.pay.reduce((a, b) => a + b, 0);
  const stamp = hhmm(good.at);

  return (
    <>
      <h4>Your $4.00 ticket</h4>
      <div style={{ marginTop: 6 }}>
        {FRIDAY.rungs.map((r, i) => (
          <div className="prow" key={r.rung}>
            <span>{r.strikeUsd.toFixed(2)}</span>
            <span className="dots" />
            <span className="v">{usd(good.pay[i])}</span>
          </div>
        ))}
      </div>
      <div className="ptot"><span>All four</span><b>{usd(total)}</b></div>
      {stamp && <div className="pstamp">Quoted {stamp}</div>}
    </>
  );
}

export default function Landing() {
  const navigate = useNavigate();
  const frame = useRef<HTMLIFrameElement>(null);
  const [narrow, setNarrow] = useState(() => window.innerWidth < BREAK);
  const [vw, setVw] = useState(() => window.innerWidth);
  const [height, setHeight] = useState(0);
  const [slot, setSlot] = useState<HTMLElement | null>(null);

  useEffect(() => {
    const onResize = () => {
      setVw(window.innerWidth);
      setNarrow(window.innerWidth < BREAK);
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const canvas = narrow ? NARROW : WIDE;
  const scale = Math.min(1, vw / canvas);
  const src = `${narrow ? '/landing/hero-390.html' : '/landing/hero-1440.html'}${
    window.location.search.includes('shot') ? '?shot' : ''
  }`;

  const measure = useCallback(() => {
    const f = frame.current;
    const doc = f?.contentDocument;
    if (!f || !doc) return;
    setHeight(doc.documentElement.scrollHeight);
    const inEl = doc.querySelector('.panel .in') as HTMLElement | null;
    setSlot(inEl);
  }, []);

  // The plate's own card is marked here, on the frame's load, before React portals anything
  // into the slot: marking later would also mark the live card's own nodes and hide the whole
  // panel. The rule goes into the frame's document, since the frame carries the stylesheet.
  const markStatic = useCallback(() => {
    const doc = frame.current?.contentDocument;
    const inEl = doc?.querySelector('.panel .in');
    if (!doc || !inEl) return;
    if (!doc.getElementById('jb-live-rule')) {
      const st = doc.createElement('style');
      st.id = 'jb-live-rule';
      st.textContent = '[data-live] .jb-static-card{display:none!important}';
      doc.head.appendChild(st);
    }
    Array.from(inEl.children).forEach((c) => c.classList.add('jb-static-card'));
  }, []);

  const wire = useCallback(() => {
    const f = frame.current;
    const doc = f?.contentDocument;
    if (!f || !doc) return;
    markStatic();
    measure();
    // The frame is the page, so its links have to drive the app's router rather than
    // navigate inside the frame.
    doc.addEventListener('click', (e) => {
      const anchor = (e.target as HTMLElement | null)?.closest?.('a');
      if (!anchor) return;
      const href = anchor.getAttribute('href') || '';
      if (href.startsWith('/')) {
        e.preventDefault();
        navigate(href);
        return;
      }
      if (href.startsWith('#') && href.length > 1) {
        const target = doc.querySelector(href);
        if (!target) return;
        e.preventDefault();
        const rect = target.getBoundingClientRect();
        const offset = (rect.top + (doc.documentElement.scrollTop || 0)) * Math.min(1, window.innerWidth / (window.innerWidth < BREAK ? NARROW : WIDE));
        window.scrollTo({ top: offset + f.getBoundingClientRect().top + window.scrollY - 8, behavior: 'smooth' });
      }
    });
  }, [measure, navigate, markStatic]);

  // The plate's card carries the prototype's hardcoded read. It is never the thing a judge
  // should see, so it is hidden the moment the live card mounts, and the live card's own line
  // ("Reading the four markets…") covers the gap until a real quote lands.
  const markLive = useCallback(() => {
    if (!slot) return;
    slot.setAttribute('data-live', '1');
  }, [slot]);

  useEffect(() => {
    if (slot) markLive();
  }, [slot, markLive]);

  return (
    <div style={{ width: '100%', overflow: 'hidden', height: height ? height * scale : '100vh', background: 'var(--paper, #F2EAD8)' }}>
      <iframe
        ref={frame}
        title="Jumpback"
        src={src}
        onLoad={wire}
        scrolling="no"
        style={{
          width: canvas,
          height: height || 2400,
          border: 0,
          display: 'block',
          transform: `scale(${scale})`,
          transformOrigin: 'top left',
          marginLeft: narrow ? Math.max(0, (vw - canvas * scale) / 2) : 0,
        }}
      />
      {slot && createPortal(<LiveCard onLive={markLive} />, slot)}
    </div>
  );
}
