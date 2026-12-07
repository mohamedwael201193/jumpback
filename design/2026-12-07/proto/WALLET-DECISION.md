# Wallet decision — v1 adapter stack (recorded 2026-12-07)

Auth decision (`~/workspace/jumpback-build/research/auth-decision.md` §3.1)
requires this record when the v3 gate fails. The gate failed on two points,
so the prototype ships the pinned **v1 fallback stack** (§3.3):

- `@solana/web3.js@1.99.0`
- `@solana/wallet-adapter-base@0.9.28`
- `@solana/wallet-adapter-react@0.15.40`
- `@solana/wallet-adapter-react-ui@0.9.40`
- `@solana/wallet-adapter-wallets@0.19.40`
- `@solana/spl-token@0.4.15`

## Why v1, not v3

1. **The pm-AMM instruction path is written against web3.js v1.** The
   `@pm-amm/sdk@0.2.0` (the only authority for the `swap` instruction the
   buy sends) declares `web3.js ^1.98.4` as a peer dependency, and the
   r6 buy scripts that proved this exact buy path run on v1. Porting the
   SDK interop to v3's async/bigint/Uint8Array API inside the remaining
   gate time was the §3.1 risk — and the swap instruction is hand-ported
   from the SDK IDL instead (`src/friday.ts`, proven by
   `src/friday.test.ts` against the SDK's own builder), which only works
   because the port targets the v1 `TransactionInstruction` shape the
   adapter v1 signs.
2. **CI runs Node 20; v3 requires Node 24+.** The v3 template's own
   requirement. The cloud build gate (`.github/workflows/build-capture.yml`,
   `setup-node: 20`) cannot run the v3 path.
3. **React 18.** The prototype pins React 18.3.1; v3's React peer range
   was unverified in the research (open question 1). v1 is proven with
   React 18.

## What v1 buys

- Explicit Phantom-first, Solflare-second modal order (the v1 advantage;
  v3 orders by discovery).
- The stock `WalletMultiButton` modal with install links for
  configured-but-not-installed wallets, plus the app's own no-wallet panel.
- `autoConnect` for reconnect across reloads.

## What is NOT in the browser bundle

`@pm-amm/sdk` is a **devDependency only** — the test oracle for the swap-ix
port (`src/friday.test.ts`). No Anchor dependency ships to the browser.
