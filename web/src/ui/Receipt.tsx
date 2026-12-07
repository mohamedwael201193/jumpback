import type { ReactNode } from 'react';

export interface ReceiptLine {
  k: string;
  v: ReactNode;
  strong?: boolean;
}

/**
 * The signature object: a ticket printer that feeds a receipt out of a slot.
 * The paper animates once, then stays. Under reduced motion the receipt is
 * simply printed (no animation), which is the final state either way.
 */
export default function Receipt({
  title,
  lines,
  stamp,
  footer,
  animate = true,
}: {
  title: string;
  lines: ReceiptLine[];
  stamp?: ReactNode;
  footer?: ReactNode;
  animate?: boolean;
}) {
  return (
    <div className="jb-printer">
      <div className="jb-printer__body">
        <div className="jb-printer__row">
          <span className="jb-printer__status">{title}</span>
          <span className="jb-printer__led" aria-hidden="true" />
        </div>
        <div className="jb-printer__slot" aria-hidden="true" />
      </div>
      <div className={`jb-receipt${animate ? ' jb-print-anim' : ''}`}>
        <div className="jb-receipt__line" style={{ borderBottom: '1px dashed var(--rule)', paddingBottom: 8, marginBottom: 6 }}>
          <b>JUMPBACK</b>
          <span>devnet</span>
        </div>
        {lines.map((l) => (
          <div className="jb-receipt__line" key={l.k}>
            <span>{l.k}</span>
            {l.strong ? <b>{l.v}</b> : <span>{l.v}</span>}
          </div>
        ))}
        {stamp && <div style={{ marginTop: 12 }}>{stamp}</div>}
        {footer && <div style={{ marginTop: 10 }}>{footer}</div>}
      </div>
    </div>
  );
}

export function Stamp({ children, kind = 'yes' }: { children: ReactNode; kind?: 'yes' | 'no' }) {
  return <span className={`jb-stamp${kind === 'no' ? ' jb-stamp--no' : ''}`}>{children}</span>;
}
