# Auth / web3.js version gate — 30-minute gate, 2026-12-07

Source: `~/workspace/jumpback-build/research/auth-decision.md` §3.1.
Gate: port ONE pm-AMM instruction builder to web3.js v3; if it fails inside the
timebox, fall back to the pinned v1 stack. Do not mix v1 and v3 packages.

## Result: GATE FAILED → pinned v1 fallback (§3.3 of the auth decision)

### Evidence 1 — wallet-adapter v3 requires React 19 (verified via npm registry, 2026-12-07)

`npm view @solana/wallet-adapter@3.2.1 peerDependencies`:

```json
{ "react": "^19.3.1", "react-dom": "^19.3.1", "@solana/kit": "^8.6.0", "@solana/web3.js": "^3.0.0" }
```

The build pins React 18 (`rules.md` §6, BUILD-PLAN §5.8, IDENTITY_BRIEF §15).
The v3 adapter cannot be installed under React 18 without breaking its peer
range. This alone fails the gate: the auth decision names this exact case as a
v1-fallback trigger (§5, open question 1).

### Evidence 2 — the pm-AMM SDK is built on the v1 stack

- `@pm-amm/sdk@0.2.0` is published on npm (verified 2026-12-07).
- The only working client of the SDK in this project — the handoff devnet
  scripts that executed the full 4-rung lifecycle — runs on
  `@solana/web3.js ^1.98.0` + `@anchor-lang/core ^1.2.2` +
  `@solana/spl-token ^0.4.9` (`fresh-round/devnet/package.json`).
- The builders the app must use (`client.ix.swap`, `client.send.claimWinnings`,
  `client.fetchMarket`, `PmAmmClient.fromProvider`) are v1-typed
  (`TransactionInstruction`, v1 `PublicKey`, Anchor provider). Porting them to
  v3 is not a builder port — it is a rewrite of the SDK client layer
  (async keygen, `bigint` RPC numbers, `Uint8Array` account data,
  `@solana-program/token` replacing `@solana/spl-token`) with no v3 SDK
  release to target. Outside a 30-minute gate, and outside the remaining
  time to the 8 Dec 23:00 EET deadline.

### Decision

Build on the **pinned v1 stack** (auth-decision.md §3.3):

- `@solana/web3.js@^1.98.0`
- `@solana/wallet-adapter-react@0.15.40`
- `@solana/wallet-adapter-react-ui@^0.9.39`
- `@solana/wallet-adapter-wallets@^0.19.37` (Phantom first, Solflare second)
- `@solana/wallet-adapter-base@^0.9.27`
- `@solana/spl-token@^0.4.9`, `@pm-amm/sdk@0.2.0`, `@anchor-lang/core@^1.2.2`

Resolved versions are recorded in `package-lock.json`. No v1/v3 mixing.
Wallet Standard discovery is not available on this path; Phantom and
Solflare are configured explicitly, in that order. Devnet only; no mainnet
switcher is exposed.

## What the gate did NOT do

No v3 code was written and no v3 package was installed into the app. The
gate was decided on the peer-dependency conflict plus the SDK's v1-only
client surface, both verified against the registry and the working handoff
stack — not on an assumption.
