// CopyHash — compliance F-17: every hash/address is a link to the devnet
// explorer AND has a copy button (copies the full hash, shows the full hash
// on hover/focus — never truncate without a way to see the whole value).
import { useState } from 'react';
import { shortHash, txUrl } from '../live';

export function CopyHash({ sig, kind = 'tx' }: { sig: string; kind?: 'tx' | 'addr' }) {
  const [copied, setCopied] = useState(false);
  const href = kind === 'tx' ? txUrl(sig) : `https://explorer.solana.com/address/${sig}?cluster=devnet`;
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
      <a className="jb-mono" href={href} target="_blank" rel="noreferrer" title={sig}>{shortHash(sig)} ↗</a>
      <button
        type="button"
        className="jb-copy"
        title={sig}
        aria-label={`Copy full ${kind === 'tx' ? 'transaction signature' : 'address'}`}
        onClick={async () => {
          try { await navigator.clipboard.writeText(sig); } catch { /* clipboard unavailable */ }
          setCopied(true);
          window.setTimeout(() => setCopied(false), 1600);
        }}
      >{copied ? 'Copied' : 'Copy'}</button>
    </span>
  );
}
