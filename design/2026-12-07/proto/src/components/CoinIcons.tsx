// Coin icons — one consistent set, all self-hosted under public/icons/.
// SOL + USDC are the official marks (see public/icons/ICONS.md for sources).
// YES / NO are original Jumpback drawings in the identity's hairline style
// (ladder-rung glyphs: YES = print crossing up through a rung, NO = print
// holding below it). No hotlinks, no emoji, no mismatched packs.

export type IconSize = 16 | 24 | 32;

function OfficialImg({ src, alt, size }: { src: string; alt: string; size: IconSize }) {
  return (
    <img
      src={src}
      alt={alt}
      width={size}
      height={size}
      loading="lazy"
      decoding="async"
      style={{ width: size, height: size, flex: 'none', display: 'inline-block', verticalAlign: 'middle' }}
    />
  );
}

export function SolIcon({ size = 24 }: { size?: IconSize }) {
  return <OfficialImg src="/icons/sol.svg" alt="Solana (SOL)" size={size} />;
}

export function UsdcIcon({ size = 24 }: { size?: IconSize }) {
  return <OfficialImg src="/icons/usdc.svg" alt="USDC (mUSDC on devnet)" size={size} />;
}

/** YES token — original. Rung line (ink) + print line crossing up through it (identity green #157a3a: money moves — the old rust #c2410c is retired with the JumpArc palette, fix round P1-6). */
export function YesTokenIcon({ size = 24 }: { size?: IconSize }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      role="img"
      aria-label="YES token: the print crosses up through the rung"
      style={{ width: size, height: size, flex: 'none', display: 'inline-block', verticalAlign: 'middle' }}
    >
      <title>YES — the print crosses up through the rung</title>
      <line x1="1.5" y1="10" x2="14.5" y2="10" stroke="#0e1219" strokeWidth="1" strokeLinecap="round" />
      <path d="M2.5 13.5 L13 3" stroke="#157a3a" strokeWidth="1" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="13.5" cy="2.5" r="1.6" fill="#157a3a" />
    </svg>
  );
}

/** NO token — original. Rung line (ink) + print line holding flat below it (ink only: no money moves). */
export function NoTokenIcon({ size = 24 }: { size?: IconSize }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      role="img"
      aria-label="NO token: the print holds below the rung"
      style={{ width: size, height: size, flex: 'none', display: 'inline-block', verticalAlign: 'middle' }}
    >
      <title>NO — the print holds below the rung</title>
      <line x1="1.5" y1="5" x2="14.5" y2="5" stroke="#0e1219" strokeWidth="1" strokeLinecap="round" />
      <line x1="2.5" y1="12" x2="12" y2="12" stroke="#0e1219" strokeWidth="1" strokeLinecap="round" />
      <circle cx="13.5" cy="12" r="1.6" fill="#0e1219" />
    </svg>
  );
}

/** Coin + label chip, as used on the payout table and ticket rows. */
export function CoinChip({ coin, label, size = 16 }: { coin: 'sol' | 'usdc' | 'yes' | 'no'; label: string; size?: IconSize }) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
      {coin === 'sol' ? (
        <SolIcon size={size} />
      ) : coin === 'usdc' ? (
        <UsdcIcon size={size} />
      ) : coin === 'yes' ? (
        <YesTokenIcon size={size} />
      ) : (
        <NoTokenIcon size={size} />
      )}
      <span>{label}</span>
    </span>
  );
}
