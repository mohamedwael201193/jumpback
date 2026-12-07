// Placeholder App — scaffolding only.
// DESIGN GATE 2026-12-07: no production visual/route implementation until
// the harsh design judges sign off on the Identity Brief + running prototype.
// This placeholder exists so the toolchain (tsc, vite build, vercel.json
// rewrite, first-paint shell removal) can be verified end to end.
export default function App() {
  return (
    <main
      style={{
        minHeight: '100vh',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'flex-start',
        justifyContent: 'center',
        maxWidth: 720,
        margin: '0 auto',
        padding: 24,
        boxSizing: 'border-box',
      }}
    >
      <h1
        style={{
          fontSize: 40,
          lineHeight: 1.05,
          margin: '0 0 16px 0',
          fontWeight: 700,
        }}
      >
        Buy the jump before payday.
      </h1>
      <p style={{ fontSize: 16, lineHeight: 1.5, margin: '0 0 16px 0' }}>
        Your pay lands Friday but SOL can jump before then: a $2.40 ticket pays
        you $3 for every 3% it jumps, up to $12 — no form, no claim, the price
        itself is the proof — and $2.40 is the most you can lose.
      </p>
      <p style={{ fontSize: 13, color: '#9a3412' }}>
        Devnet only · Full site under design review.
      </p>
    </main>
  );
}
