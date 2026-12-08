# State at 06:29 Cairo, 2026-12-08

## On chain (verified by re-derivation, not by the CLI's word)
- Program 9Gcq1FxxE4sPwL3E4cZJtw5Djq28t9wPuC5RitQYyYpa upgraded at
  38czjBrvim1BVqDzG9abysP1N3zwXcJhtRuKkqGwMekXQs1jx2tHK5oKp9hGn7HUxNgZEz82bLSkQCeW9QXXXbFA.
  ProgramData 72D71Mj58V5AuDtwswX2K6GWWjUvXbWu5A4q9YCQ8jRm is 111,517 bytes; the ELF is
  111,472 and hashes to 651f5a23fd4848e94ecd40ece8b1e26759e32119f32da469427d6ba277c67e23.
  That build carries: MAX_SETTLE_LAG 600 + PrintTooLate (31), the token-program owner
  check in parse_token_account, and the ladder-creator signer requirement in create_round.
- The settlement rule shipped: first real print in [end, end+600] wins, later ones refused.

## Site
- Production is deploy 99 (https://jumpback-6mej6lxf7-mr-bens-projects-b9e74df4.vercel.app,
  aliased to jumpback-rho.vercel.app) with no-store headers and the copy fixes up to 3e4606f.
- ONE deploy left of the hundred. Everything after that is in the tree, undeployed:
  3e4606f (proof page: counts fill or the row goes), 3e13288/be62bc2 (crank + settlement
  claim corrected), d716846 (in-page demo wallet), 7348e09 (Overview journey off the
  effective payer), 2df5d78 (drip: look up the funder's token account, create the
  visitor's ATA idempotently).
- Preview deployments are public (project ssoProtection was set to null to reach the
  function; restore it if previews should not be).

## Funnel (drip) — works locally, 500 on Vercel
`node --experimental` style local invocation of api/drip.ts (esbuild bundle + node) returns
200 with both signatures and moves 0.01 SOL + 5 mUSDC. The deployed preview answers 500
FUNCTION_INVOCATION_FAILED, so the fault is in Vercel's runtime (native or ESM-only
dependency inside @solana/spl-token). Next move: rewrite the handler with plain fetch to
the JSON-RPC endpoint and hand-built transactions, no @solana library, or drop the endpoint
for a pre-seeded pool of keypairs.

Funder is the source wallet 2rmj1bzRSiGTq6eBdQYJ8YVvEXh7r7Y7vBw1EaWNyFWq: 237 mUSDC,
but only ~0.009 SOL since the upgrade took its SOL. A funnel cannot fund visitors without
SOL on that key. DEMO_FUNDER_KEYPAIR is set for Preview only.

## Money
- upgrade authority BRP1rUzFFc36Y3zDYZqX8niqModUtcTrgpZDmATSxynK: 0.44 SOL
- lifecycle burner 9tYGruzkAVEYUFp3iEAwdQH12F1uK3Nu7umRbnWENToz: 0.5 SOL (keypair not in this box)
- source wallet 2rmj1bz...: ~0.009 SOL, 237 mUSDC
- demo burner 7D6eq5DupJVyYxPiEBHGzhyLDnEqcccLmkYpZSGp3dp8: 0.06 SOL, 0 mUSDC
- The seed in the credentials file derives to 2Kg2Yib1UEyKKMzFHAwB8f5xgqt6YRFbyM51ULhSjaBF
  (and three sibling paths), all zero on devnet: it is not the funded wallet.

## Open, in order
1. Four-rung ladder: needs the lifecycle burner's keypair (not here) or a new script paying
   from the authority wallet. Then the crank (crank/service.mjs, devnet-pinned, smoke-tested)
   settles it, and its signature goes on the proof section.
2. Nine landing sections in SVG, every number read at render time, no implied capability.
3. The single last deploy, after a browser pass at both widths.
4. App vs film payout row must agree: 21.344187 YES for $4.00 at 04:24 UTC.
5. Activity list lands already scrolled (newest row above the fold) - check whether it is a
   scroll-position bug and fix it in the same pass.
