# Resolver program tests

Twenty tests for the on-chain program in `program/src/lib.rs`, run against the
binaries that are actually deployed on devnet. Nothing here re-implements the
program: the tests build real instructions, send them through a real SBF runtime,
and read the accounts back.

**Evidence, in one line:** every test runs the deployed program binary, pinned by
sha256 (`9077f825…`, 113,168 B, read from `9Gcq1Fxx…` at a recorded slot), the
first run needs network to `api.devnet.solana.com` to fetch those bytes, and a
green run prints the build, the slot and the hash it tested.

```
cd program/tests
npm install
npm test
```

`npm test` fetches the deployed binaries first (`fetch-binaries.mjs`, ~2.9 MB
from the devnet RPC, cached in `.binaries/` and verified by sha256 on every run),
then runs the suite. A full clean run takes about 10 seconds.

## Harness

- **LiteSVM** (`litesvm` 1.6.3), an in-process SBF runtime, plus Node's own test
  runner. No validator, no wallet, no network writes: every transaction runs
  inside the test process, so the suite is deterministic and cannot touch devnet.
- The programs under test are the deployed ELFs, dumped from the accounts they
  are installed under:

  | program | address | ELF bytes | sha256 |
  | --- | --- | --- | --- |
  | resolver (under test) | `9Gcq1FxxE4sPwL3E4cZJtw5Djq28t9wPuC5RitQYyYpa` | 111,472 | `651f5a23fd4848e94ecd40ece8b1e26759e32119f32da469427d6ba277c67e23` |
  | pm-AMM (the market program the resolver CPIs) | `GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y` | 1,532,584 | `f8c52a12d4355fd6f1b9d82fd1e593513d7492791ec47f7e293cf697f5063460` |
  | token metadata (used by the pm-AMM's `initialize_market`) | `metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s` | 1,295,344 | `bb0842f6d5740eabe8f9fb3b723b9ecd89cadf9f48ef9ad6a9dc6cfa8a9658e4` |

  `.binaries/manifest.json` records, for each one, the ProgramData address, the
  slot it was read at and its hash, so a run says exactly which build it tested.
  The resolver hash is pinned strictly: if the deployed program changes, the
  suite fails until someone re-validates it against the new build.
- The SPL Token program comes with LiteSVM.

## What is real and what is staged

Real: the program binaries, the instruction encoding and account orders, the
pm-AMM's own market creation, liquidity, swap, resolution and claim, and the
strike arithmetic the program performs on chain.

Staged, because a devnet wallet would otherwise have to provide it:

- the mUSDC mint at the program's `USDC_MINT` constant and the wallets' token
  accounts, written in the standard 82- and 165-byte SPL layouts;
- the Pyth SOL/USD account at the program's `SOL_FEED_ACCOUNT` constant. The
  template is the live devnet account (134 bytes, owner = the Pyth receiver,
  Full verification, SOL/USD feed id); only price and publish time are
  rewritten, so a settlement window can be staged at a fixed clock. The layout
  is re-checked against the live account on every run (`assertFeedTemplate`).

## Coverage

| claim the submission makes | test |
| --- | --- |
| `create_ladder` refuses an expiry shorter than `MIN_DURATION` | 1 (and 2: the 303 s boundary is accepted) |
| `create_round` opens a market through the pm-AMM by CPI | 3 |
| the buy takes the buyer's mUSDC and the ticket records what was paid | 4 |
| `record_print` accepts a print inside `[end, end + 600]` | 5, 6 |
| `record_print` refuses a print published before `end` | 7 |
| `record_print` refuses a print past `end + 600` | 8 |
| `record_print` refuses a print not strictly earlier than the stored one, accepts an earlier one that replaces it | 9 |
| `resolve` is permissionless, sets YES iff print > strike, and refuses a second resolve with `NotOpen` | 10 |
| a print exactly on the strike is NO and pays nothing | 11 |
| claim pays exactly the recorded `tokens_per_rung` on a winning rung, zero on a losing one | 12 |
| a buy above `max_cost` is refused with `MaxCostExceeded` | 13 |
| a ticket whose rung holds fewer tokens than it records is refused | 14 |
| `record_print` after settlement is refused with `NotOpen` | 15 |
| `create_round` carries an explicit opening price and the four prices are monotone in the strike | 16 (`initial-price.test.mjs`) |
| `create_round` still accepts the old instruction layout, with no trailing price | 17 (`initial-price.test.mjs`) |
| `resolve` before `end + 600` is refused with `TooEarly`, and the same call lands one second later | 18 |
| a claim closes the position, so the winnings cannot be claimed twice | 19 |
| the pm-AMM's 2% fee splits 1% DAO, 1% creator, 98% pool, and the three legs equal what the buyer paid | 20 |

## Limits

- The suite runs the deployed binary, not a build from source. There is no SBF
  toolchain requirement, and no `.so` is committed: the bytes come from chain.
  If `program/src/lib.rs` changes without a redeploy, the tests still exercise
  the deployed build, which is the thing users interact with.
- `sweep_creator_fee` is not covered: it is a plain PDA-signed SPL transfer and
  the submission does not make a claim about it beyond "funds can only go to the
  creator".
- The first run needs network access to `api.devnet.solana.com`. After that the
  cached binaries in `.binaries/` are enough (override the endpoint with
  `SOLANA_RPC_URL`).
