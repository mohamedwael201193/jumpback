import { useCallback, useEffect, useRef, useState } from 'react';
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

/**
 * The card in the plate is the designer's, in the designer's place. React does not move it:
 * it writes the four live payouts and the read time into the rows the plate already has, so
 * the composition is exactly the file's and only the numbers are ours. The file ships literal
 * prices, so they are blanked on mount and stay blank until a real quote lands.
 */
function LiveCardWriter({ slot }: { slot: HTMLElement }) {
  const { quote } = useFridayQuote();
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
    const vals = Array.from(slot.querySelectorAll('.prow .v')) as HTMLElement[];
    const stamp = (slot.querySelector('.pquote') || slot.querySelector('.pstamp')) as HTMLElement | null;
    if (!vals.length) return;
    if (!good) {
      if (!slot.hasAttribute('data-blank')) {
        vals.forEach((v) => { v.textContent = '—'; });
        if (stamp) stamp.textContent = 'Reading the four markets…';
        slot.setAttribute('data-blank', '1');
      }
      return;
    }
    vals.forEach((v, i) => {
      if (good.pay[i] !== undefined) v.textContent = usd(good.pay[i]);
    });
    const at = hhmm(good.at);
    if (stamp && at) stamp.textContent = `Quoted ${at}`;
  }, [slot, good]);

  return null;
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

  const wire = useCallback(() => {
    const f = frame.current;
    const doc = f?.contentDocument;
    if (!f || !doc) return;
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
  }, [measure, navigate]);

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
      {slot && <LiveCardWriter slot={slot} />}
    </div>
  );
}
