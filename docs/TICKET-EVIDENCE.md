# TICKET-EVIDENCE: Payday Ticket ladder on pm-AMM (devnet only)

Scope: devnet feasibility test only. No mainnet transaction was sent. Demo strikes are labelled DEMO and are NOT real round strikes.

## 1. Program
- Program id: `9Gcq1FxxE4sPwL3E4cZJtw5Djq28t9wPuC5RitQYyYpa` (upgraded in place from the r4 resolver; upgrade authority = r4 deployer burner `BRP1rUzFFc36Y3zDYZqX8niqModUtcTrgpZDmATSxynK`).
- Source: `program/src/lib.rs`. Build: SBPF v3 via cargo-build-sbf 4.4.0 (--arch v3, --skip-tools-install), Agave 4.3.2.
- CURRENT BUILD, on chain now: ELF 113,168 bytes, sha256 `9077f825c67bcc30f2fc773afefbdc1a925cecb6159ee73a65b4ad2571c01859`, upgrade tx `BaqaQqqAV3NDvAjNLCvdZaHCNw9UcFqM6cFbHVmiT7bd8VdykxzFXdTwctqcJiq1pLNGYG5t9Urr4mLwkHsHcHY` at slot 530,862,078 (2026-12-08 15:07Z, err null). Read from devnet on 2026-12-08 14:27 UTC with `getAccountInfo` on ProgramData `72D71Mj58V5AuDtwswX2K6GWWjUvXbWu5A4q9YCQ8jRm` at RPC slot 530,852,372: the account is 113,213 bytes (45-byte loader header + 113,168), the header's last-deploy slot is 530862078, and `sha256` of `data[45:]` is the hash above. The command, so it can be repeated:
  `curl -s https://api.devnet.solana.com -H 'content-type: application/json' -d '{"jsonrpc":"2.0","id":1,"method":"getAccountInfo","params":["72D71Mj58V5AuDtwswX2K6GWWjUvXbWu5A4q9YCQ8jRm",{"encoding":"base64"}]}' | jq -r '.result.value.data[0]' | base64 -d | tail -c +46 | sha256sum`
  [`/api/health`](https://jumpback-rho.vercel.app/api/health) re-derives this hash live on every call and reports `matchesDeployedBuild: true`. The older `https://jumpback-api.onrender.com/health` answers the same hash with two stale-constant booleans false, not a mismatch.
- SUPERSEDED, kept because the evidence in this section belongs to it: `3d543a8a47c62949e46817a8f91fc607af0944249a3abfb0eeaf519d3b6c7a25` (110,904 bytes, upgrade tx `qJe561oRUNA4bUnQ95KPH7zAscJes6NWNQAVrwd9PfbDCuYNqigzgCRHehEwv696AqoMGWP5XdHSSTHi2HwK3Sb` at slot 530,462,592) and `8283d69d3d9c824e67a603fbc846b4a5a19ea1bfd008ef0630b47e206948419c` (96,416 bytes). The local .so matched the on-chain bytes of that build exactly, and ProgramData length was 96,416 after that upgrade (83,936 before it). That binary is no longer on chain.
- Upgrade signature (CLI "Signature"): `2pM5jHUrzzogcB9pSfHBjJEKVdMNHFj8DXq6fJFaNXFg8E1tmpYgLayWqYEfAUMAF43k7VHUYcXJBcnuunVTncji`. The CLI also writes many buffer txs; those are included in section 5 only if fetched (see notes). The CLI printed a recovery phrase for an intermediate ephemeral keypair in its output; it was removed from logs/deploy_upgrade.log and is not recorded anywhere in this folder.
- Host unit tests (cargo test): serialized Round (174 B) and Ladder (70 B) sizes match constants; strike math checked.
- Program tests in a VM (`program/tests`, LiteSVM): the resolver program run against the binaries deployed on devnet, pinned by sha256. 15 tests cover the print-window refusals (22, 24, 31), `MaxCostExceeded` (28) and `NotOpen` (20) against the deployed binary. A test in a VM is not an on-chain signature, and none is claimed for 31.

## 2. Demo ladder
- Ladder PDA: `EhbFo44R7sNneFNsZRXPL2eot38WpWsV9pnJ4m4V1QYJ`. Base S0 (Pyth SOL/USD raw, expo -8): 6127072737 (publish_time 1796614389). End (shared): 1796614815.
- Rungs (strike = S0 * (10000 + bps) / 10000, floor, computed on-chain):

| Rung | Offset bps | Round id | Strike (on-chain) | Print price used | Outcome | Buyer mUSDC delta (raw, claim) |
|---|---|---|---|---|---|---|
| 1 | -20 (DEMO) | 17966143951 | 6114818591 | 6127398997 | YES (landed) | 1707340 |
| 2 | -10 (DEMO) | 17966143952 | 6120945664 | 6127398997 | YES (landed) | 1707574 |
| 3 | 10 (DEMO) | 17966143953 | 6133199809 | 6127398997 | NO | 0 |
| 4 | 300 (DEMO) | 17966143954 | 6310884919 | 6127398997 | NO | 0 |

- Offsets -20, -10, +10, +300 bps are DEMO strikes straddling spot, chosen so the run can show both landed and non-landed rungs within minutes. They do not represent a real +3% ticket.

## 3. Balances
- Before: {"main":9.56258284,"mainUSDC":"536785622","deployerSOL":0.849486025,"lpSOL":0.07843485,"lpUSDC":"10000000","buyerSOL":0.029235525,"buyerUSDC":"14323001","crankSOL":0.02998,"crankUSDC":"0"}
- Main wallet outflow: 0.6 SOL to the deployer burner (ledger logs/ledger.json). Total outflow cap 0.8 SOL.
- Mainnet: never touched.

## 4. Negative and key tests
- resolve before end: 21 (TooEarly = 21). PASS.
- record_print before end: Custom 22 (PriceBeforeEnd). PASS.
- Direct pm-AMM resolve_market by non-PDA wallet (before end): Custom 6008 (Unauthorized). PASS. Repeated after end: see table.
- record_print with a later Pyth print after the first stored print: see NEG PrintNotEarlier row (expect Custom 24; stored print must not change). Result: {"err":{"InstructionError":[1,{"Custom":24}]},"storedBefore":1796614826,"storedAfter":1796614826}.
- record_print second attempt once a print is stored, on the deployed build: Custom 24 (PrintNotEarlier), slot 530704348, `4sHa61woQHuxvtPDQwXTRGtuxfVD7Tio1o9adWxTHiwCasuyaWUaFuERJtfg9tMEudJfTWDwG9PMfr3xEfWRXne4`. PASS.
- resolve on a round that is no longer open: Custom 20 (NotOpen), slot 530705003, `5XA247c5ScTkcPqtzft6vmdv2kdQDYE6P6RF85gba2ouDjqYFP67rpWebVPvuiK2fSEUzn6xZBSr6vn9eG7WUMYm`. PASS.
- record_print second attempt on the second ladder (1796704716), on the deployed build: Custom 24 (PrintNotEarlier), slot 530706599, `2bFFXrjZVGSNdHaSUNQjdoZGWFRLvm7ryZpWMuqqzvBVpY3kyLbwZsGFE6aMCxjJF3GAfxats5NUkqLDJVmDKGFu`. PASS.
- Seven refused transactions by this program across four error codes: 21 twice, 22 once, 24 three times, 20 once. Two more (6008, slots 530328854 and 530330539) were refused by the pm-AMM itself when a wallet called `resolve_market` directly; our program is not invoked in either, so they are not counted here. The program account's own counter is a different number (every refused transaction in the program account's signature history); the README's negative-tests section breaks it down by code and names the scope.

## 5. Every transaction (re-fetched with getTransaction at generation time)
| Step | Signature | Slot | CU | Err |
|---|---|---|---|---|
| top up LP burner from deployer burner (creator/payer for 4 rungs) | `3bTnYLVbzjkCDYHATumq5TdYuNPLZUpgJPtzxzdhC6Aa254U3MAgYnrJhQag4mVsyCL69Zgkjre6WQHhFC3jKndU` | 530328596 | 150 | null |
| top up buyer burner from deployer burner | `54Hxet45U7vULCGYTKnJAymRvVUt8VcjFWcgf5cQj4qSv7Hr4d3PueUtZxwg67ENNzBHkkEARpRrAH69ay1uErwf` | 530328602 | 150 | null |
| top up third-wallet burner from deployer burner | `ymJgVnhezdfZHqEbKb6Pc8mUTXgf7re44jy1LrQcjNKcMJVksjqDPbnjoKHgnS3Q3P9JkqzPBYG1K1uTPgr5iCq` | 530328607 | 150 | null |
| create_ladder: records Pyth SOL/USD base S0 and shared end_ts in Ladder PDA (LP burner pays) | `4kucNxP2XrrqTH5G6QgqRJGKQN3q4JxRLj4dTvGQ5eYquXA2iQoZiyZWHnSTXtPXhw1e7CNP9TjmSdJjSq2fyD5x` | 530328612 | 14136 | null |
| create_round rung 1 (demo offset -20 bps, strike = S0*(10000+bps)/10000 on-chain, pm-AMM market by CPI) | `5KjVAyWApDhbykwc1Q9oWhWdUi2Azz7qTs1NrapGb2mcJxHkDwBGLXDv5CpYi7EbMzmuxqwXjdPv7525SUAKw8CV` | 530328618 | 164067 | null |
| create_round rung 2 (demo offset -10 bps, strike = S0*(10000+bps)/10000 on-chain, pm-AMM market by CPI) | `3tFBgKJvSWpNDAZDJ8eKmUS98RYV7NuSTNNoWoHmSFnuhV3swFRsoetyVAxv2BwzUCoN7vbv5428zWN7MrDCecgJ` | 530328643 | 149067 | null |
| create_round rung 3 (demo offset 10 bps, strike = S0*(10000+bps)/10000 on-chain, pm-AMM market by CPI) | `2nCuFs9LG8E7YVaDEqfDfJnSyyqNwve5BhXJ1uxkGbowpbxxyZGZKwi4UMYPQCLtnvuBXtYNJSVyPaTeoVcKWGiX` | 530328648 | 153542 | null |
| create_round rung 4 (demo offset 300 bps, strike = S0*(10000+bps)/10000 on-chain, pm-AMM market by CPI) | `24E47joRssK5FjJfJDniAwg9aTUUWhkCx84VVPK1kuH8UCLEkx9U1qhRyKPVpSYW3Ybro1cMYtMt1xbDADrQaBbp` | 530328654 | 152053 | null |
| deposit_liquidity 2 mUSDC into rung 1 (LP burner) | `2WLMKrTYLqw8WL3cnp9n41adCuKPgGSY2Bb2eJ1WH7TJhan1hjJ38RNSuH9UyyeGhPhNqNGRev9f5SYFLnvfkh7R` | 530328662 | 426368 | null |
| deposit_liquidity 2 mUSDC into rung 2 (LP burner) | `3YYbXW1rAp54BiW3CsuxLZvj3toZi6CPsFwttxvKG3P8bDEmTo35Taat824DS23k3GwXaMr23tmRrmo6H8pwH6BL` | 530328668 | 427870 | null |
| deposit_liquidity 2 mUSDC into rung 3 (LP burner) | `5Z9aiyG65PunY4LK6jQEaRQrF4SnUZiNWhPhovT71g6aqnZhGF2Jr8DpXF1w2PLHDi3dtgjQQXYA6D3zu5BQveys` | 530328678 | 426548 | null |
| deposit_liquidity 2 mUSDC into rung 4 (LP burner) | `4CQCmAdmDUuwg8JWWd5bNPZBYiLwbk23wEAN4nueJ5zHsasHzi1jdck74ZK5pSt9a98KEfjtkW8DbFBePhBSWbJ8` | 530328688 | 427901 | null |
| NEG resolve before end (expect TooEarly Custom 21) | `hKDdzA66fCaaaB9fEpgdZpmTyNjaDdDrefCfCRFsMLJhFcqTGWVHtH2eKmjiXnbxTumfPNn1NwNp5QQVT5DTTaT` | 530328789 | 15732 | `{"InstructionError":[1,{"Custom":21}]}` |
| NEG resolve before end (expect TooEarly Custom 21) | `3KArr4oVeDXit37DkAyiaYp2fnFQEDvaEdLyG1JHR4VN7Q281JozbPeQiLLnsoic2V8X3GsNTA8urvVgHFzeujoe` | 530328828 | 15732 | `{"InstructionError":[1,{"Custom":21}]}` |
| NEG record_print before end (expect PriceBeforeEnd Custom 22) | `2uqj9skdgMNJ6ccoSsWNg2LXX6CjkyBM8NuJ7dkyV7xZc75r1sXzdLUDjwmzpCR6Zo1squFysm7AeHnAqdCrnot5` | 530328841 | 5989 | `{"InstructionError":[1,{"Custom":22}]}` |
| NEG direct pm-AMM resolve_market by non-PDA wallet (expect Unauthorized Custom 6008) | `28KvpMqVZqApUbAqGbtxRa135vwuZNeb8JiChbgfSDZvHeu8a3Hf7CtJxLBvEsrXxkRpyhGruHm8zFBWfNxo8iMW` | 530328854 | 3746 | `{"InstructionError":[1,{"Custom":6008}]}` |
| buyer ATA prep (YES ATAs for 4 rungs, creator/DAO USDC ATAs; idempotent) | `4JmYYaSC7HQdB4AkaepaV8jkfupMZdFunhzcfc1HKdyvPBj8HxurSQv7uSe9FTXDXjecMEB91Xno7TW1tjkJyqMM` | 530328868 | 137827 | null |
| buyer ATA prep for rung 1 (YES, NO, creator USDC ATA, DAO USDC ATA; idempotent) | `39AspAFjhJfr2XwWSCJ548hAXnKbW2LVrE46yKaDn2iq9DcjNrbqRqK2RwyyG2pBxdh9dYKP8Auosxz1Lv4WDFbE` | 530328942 | 35779 | null |
| buyer ATA prep for rung 2 (YES, NO, creator USDC ATA; idempotent) | `4Mrabu2r63SrDrhiQo2htnku6StkCEtM9WMpx93syYDs7LMRhjhrJqYNVJb2HEq6zjJNcuSezbqSrJPJnAzk2JG9` | 530328947 | 37342 | null |
| buyer ATA prep for rung 3 (YES, NO, creator USDC ATA; idempotent) | `457W8PVj2Y5gEYrzJZW2Pv5HxYYbBTUqhmEZ9ru6gqtDj6MFteZXz4HKqspYVFsbcqaFj8FrtWHPc6tiCCYeokXE` | 530328951 | 23842 | null |
| buyer ATA prep for rung 4 (YES, NO, creator USDC ATA; idempotent) | `2NpAezsP91U938Dqr3fgSfkFxRhxm4kYQdWyyXYj3c6W3kRmc1SYy8wBAkZi6c7fLjBQ21vhi2xqCrjEPCKjPJtD` | 530328955 | 31342 | null |
| buyer swaps: 2 x usdcToYes (1 mUSDC each) on rungs 1 and 2 in ONE tx | `2yPDLmexbPQsTqXwdCZjjKv8Sb3CxNkstffN5mqaJPdo28aKqsyrwfWWmDr7moVnvsinJaiWYkWrBnHKVqMAG2x3` | 530328960 | 911693 | null |
| buyer swaps: 2 x usdcToYes (1 mUSDC each) on rungs 3 and 4 in ONE tx | `3FveYQ1aSXv9nktKVutFWquPMJesWodbScA8qLqRDW7j3Q3LtMYykvpqxb16BnBfaEMZXt1hV5SbXd7srooh56Qw` | 530328967 | 912644 | null |
| record_print x4 by third wallet: stores Pyth print (publish_time >= end, first print) into each Round PDA | `3PWUaTj4PVYCxkJG6qH94GaQXrmW3LamgkwFTQpPehTygHXQSbozdHDadc8CwNC4gcZGtZsW7RTyoPfCwFjv9AGM` | 530330423 | 29658 | null |
| NEG record_print with a later Pyth print on rung 4 (expect PrintNotEarlier Custom 24, stored print must not change) | `4EAcknh4mSWFUuopTZqgMVhtwkyXLASjALqhxaZJzy667Gqu4jg4trBm5YfxW1nM3bdVQFMSGBK1h76wUYuVJmS5` | 530330523 | 4493 | `{"InstructionError":[1,{"Custom":24}]}` |
| NEG direct pm-AMM resolve_market by non-PDA third wallet, after end (expect Unauthorized Custom 6008) | `37zkQgjkdBMVXDqQc7Lxd7JWrNJZTpWTEu88G3tVK7ChuwtYc98MrknjmYoj4RvreSbDwjSwJzieTWs33ACw1KTS` | 530330539 | 3746 | `{"InstructionError":[1,{"Custom":6008}]}` |
| resolve rung 1 (permissionless; reads stored print; CPI pm-AMM resolve_market with auth PDA) | `258v5Tg5kcmnvMzQtWKYwcUG1n4Bzx8J8QyNJMCXUzR1dtJYDeHZfkytXc4r4QU9Dt6vBbyUx1AK651NqWujJfxs` | 530330543 | 29364 | null |
| resolve rung 2 (permissionless; reads stored print; CPI pm-AMM resolve_market with auth PDA) | `4raKhUDTyGHHuQysvKxdRb1ueXxfaGDQrUnKZYHjmvaN7JuB8D1ML9uA3qkhYCqtW4Tm4Jv7DjePL7S2M6XsacDc` | 530330548 | 20363 | null |
| resolve rung 3 (permissionless; reads stored print; CPI pm-AMM resolve_market with auth PDA) | `4Lsb8xQNTWJP7T42X1GEhkbMdJXLjUFBYVpztLUUXnFUQaLC4Fe136KBCVjLsaVp9UU1pcH1SeFZf6Me2hzLhVaF` | 530330553 | 21861 | null |
| resolve rung 4 (permissionless; reads stored print; CPI pm-AMM resolve_market with auth PDA) | `3L4cfGS6FTJa6pFbpmWBorfXmqQdTXFcbhvjCRwzerzdU9Y55ChL3WD1tAbRiyrmrLigafdP9cXuUhrirXJynuM1` | 530330559 | 20360 | null |
| buyer claim_winnings rung 1 (outcome YES landed) | `59BMnTp6y2PgtsFHR2Xdsa83sJqyuV2s74cF6MAYndi8z4udPo6pHx6aaKUNXtRYGupsrnbzvvPwS4ke5fUdXPCZ` | 530330576 | 19964 | null |
| buyer claim_winnings rung 2 (outcome YES landed) | `4TUYbWryRAurXUyPhuEfcHzPNtfLdqhuj86UQM1UTAPDvQVPP3cUjAz5cKRfvbLSV391qEj8R4Ez1Ewk4rAnjF2G` | 530330598 | 19964 | null |
| buyer claim_winnings rung 3 (outcome NO, did not land) | `5eLxWPUZCfktaUhxDCkGhmPetRfRWYNUpT642WpXy2QfKtiM7hECyxwm2cs2GFwxVsfP9iwqweaBMx3LsQ3rVzaZ` | 530330612 | 18252 | null |
| buyer claim_winnings rung 4 (outcome NO, did not land) | `49DLJtbNMDnysYEpCGMdcSUjZGbxbdDBwtGct6yWsFrU8ZBxYRLu5xJBHYbh21feSsHqfpbScrcSNE58EDMtWdrY` | 530330628 | 18221 | null |
| sweep leftover SOL from lp burner back to main wallet (own wallet, 0.062952 SOL) | `2FPPUMgucZ8kHLi1Sh2MsdiT8xvXBajZyb6w8mihLpR2Yp6u7SgZ5qFL2MLJxBTGJHswbEdzqFNKa3o9UNyW3gWX` | 530330701 | 150 | null |
| sweep leftover SOL from buyerA burner back to main wallet (own wallet, 0.045158 SOL) | `2GVEJEt2N5i7DhDtm51WxKwFXJS6bSTLCqxKaoYSRhnFAXGm6eNh34T2ARpi9Hrm2rXjzbBoAh9gxcymujDhVHDt` | 530330708 | 150 | null |
| sweep leftover SOL from cranker burner back to main wallet (own wallet, 0.048905 SOL) | `2b7bH8rS72pAMZFoFRVYnK8H2vofbeBxcf3K6o3GYt1pU8dfNXTUqCM6czegyHVjbNag8cce1DiP5GdyuwUAJiy1` | 530330713 | 150 | null |
| sweep leftover SOL from deployer burner back to main wallet (own wallet, 0.688466 SOL) | `2hu8rT4MarP1oA9JBjLioDiMdqaUrKdLaJmcnT8UR9pRT44Qt299cEDsFJhpvPK29t1ZLW9wnqKnJoiXjgVfdUcK` | 530330718 | 150 | null |

Notes: failed attempts that were rejected before send (for example a 1264-byte transaction over the 1232-byte limit, or a swap simulation error) are not on-chain and are not listed; they are in logs/run.log. The resolve-before-end negative test appears twice because an earlier run executed it on-chain before a rerun.

## 6. What worked
- Ladder S0 captured once in a Ladder PDA; all four rungs created with offsets, strikes computed on-chain.
- Buyer bought YES on two rungs in one tx (CU ~912k), then two more in a second tx.
- Negative tests above.

## 7. Not tested / limits (read before trusting the rule)
- The print rule is implemented in `program/src/lib.rs`: a print is accepted only when `end_ts <= publish_time <= end_ts + MAX_SETTLE_LAG` (600 s). `crossing_ok` holds the lower edge, `within_settle_lag` the upper edge, and `record_print` calls both before it stores anything. Inside that window a print stamped at or after the stored one is refused (`PrintNotEarlier`, Custom 24), so the stored print can only be replaced by an earlier one: the rule bounds the choice to real in-window prints and does not make the deciding print unique. Nothing here makes the first print final, and no part of this repo claims that it does. The predecessor term was dropped because the devnet feed stamps `prev_publish_time` exactly one second before `publish_time`, which reduced the old rule to `publish == end` and left about one end second in fourteen with any usable print.
- Three print-rule refusals, and which are proven. A later print refused once a print is stored is on chain (Custom 24, `4EAcknh4mSWFUuopTZqgMVhtwkyXLASjALqhxaZJzy667Gqu4jg4trBm5YfxW1nM3bdVQFMSGBK1h76wUYuVJmS5`, slot 530330523, stored print 1796614826 unchanged). A print before the end is refused on chain too, with `PriceBeforeEnd` (Custom 22, `2uqj9skdgMNJ6ccoSsWNg2LXX6CjkyBM8NuJ7dkyV7xZc75r1sXzdLUDjwmzpCR6Zo1squFysm7AeHnAqdCrnot5`, slot 530328841), and that check runs first, which makes `PrintNotCrossing` (Custom 27) unreachable: `crossing_ok` is `publish_time >= end`, so every print that could fail it has already been refused with 22. A print more than 600 s after end (`PrintTooLate`, Custom 31) is covered by unit tests in `program/src/lib.rs` and by the VM suite against the deployed binary, and has no on-chain signature; none is claimed.
- Recording window: the accepted print must be published inside `[end, end + 600 s]`. A caller supplies the price account, so someone has to call `record_print` with an in-window update, live or posted through the Pyth receiver as a signed VAA (the receiver does not take the raw account bytes our archiver stores; a signed update for a past window can be fetched from a keyed historical endpoint and posted with `postUpdateAtomic`, which is how the twenty-two stranded rungs were closed). The window bounds the print's `publish_time`, not when the call happens, because `record_print` never reads the clock: an in-window print can be recorded long after the window closes. Settlement does not follow at once: `resolve` refuses with `TooEarly` (21) until `end + 600 s`, so the earliest in-window print recorded before the window closes is the one that decides. If no in-window update is ever recorded, the round never settles and `resolve` reverts with `NoPrint` (23); there is no void path.
- Missed-window behaviour: if no caller records a print, resolve reverts with NoPrint (23). No fallback.
- Fee sweep of creator fees: proven once, on the build before the 2026-12-08 04:29 UTC upgrade (`3pDhaMn9QNR6gmhd31qxpT1eUjjsg6aYq8sQsL7aJgpgK2AUH6fH9gAPNdyKBmPWqP2vYWTyS4f7NFJSg17raSET`, slot 530474904, err null, 10,000 raw mUSDC to the creator). Not re-run on the current build, and the fees accrued on rungs 2-4 have not been swept.
- Leftover lamports in each auth PDA (stranded, PDA-owned; not recoverable without a sweep instruction): NOT TESTED.
- Concurrent tickets, multi-rung resolution by different crankers, immutable program: NOT TESTED.
- Claim by a loser holding YES on a NO rung: see table; any on-chain error is recorded as-is.

## 8. Balances after the run and money flow
- Main wallet: SOL 10.16258784 before, 10.40806399 after. mUSDC 536.785622 before and after (no mUSDC left the main wallet).
- Main SOL outflow to burners: 0.6 SOL (deployer burner, one transfer). Everything else came from the deployer burner. The sweep returned 0.846 SOL from the burners (lp, buyerA, cranker, deployer) to main, so the net SOL change is +0.246. The increase is burner SOL that predated this run.
- Ledger of main-wallet outflow: 0.6 SOL, within the 0.8 SOL cap.
- Program cost: ProgramData grew from 83936 to 96416 bytes (rent for the extra bytes stays in the program account). The write buffer was refunded to the deployer on upgrade.
- Ticket economics (buyer, mUSDC raw): before buys 14323001, after buys 10323001 (4 mUSDC in, 2 mUSDC at 1 mUSDC per rung), after claims 13737915. Two landed YES rungs paid 1707340 and 1707574 raw (about 1.71 mUSDC each for 1 mUSDC in). Two NO rungs paid 0. Net for the buyer: -0.585086 mUSDC.
- Sweep txs are listed in section 5.

## 9. Verdict
- Proven on the CURRENT build (upgrade tx `BaqaQq…`, slot 530862078, ELF sha256 `9077f825…`): the deployed binary and its hash; ladder 1796704174 with four strikes and four pm-AMM markets created by CPI; four buys and the ticket instruction; a print published 17 s after the end; four resolves through the pm-AMM; four claims, two paying 1848646 raw mUSDC and two paying zero; and the refusals `PrintNotEarlier` (24, slots 530704348 and 530706599) and `NotOpen` (20, slot 530705003). NOT proven on the current build: `PriceBeforeEnd` (22), `TooEarly` (21), `MaxCostExceeded` (28) and `TicketTokensMissing` (29) have on-chain instances only on the build the upgrade replaced (highest such slot 530523188, below 530702670), and the creator-fee sweep ran before the upgrade.

- The resolve gate added by the 2026-12-08 15:07 UTC upgrade (`resolve` refuses with `TooEarly`, 21, until `end + MAX_SETTLE_LAG`, 600 s, has passed) is proven in both directions, but not by the same kind of evidence. It is proven *passing* on chain: twenty-two resolves in the recovery runs and the one in section 13 all landed after their window had closed, every one `err: null`. It is proven *refusing* by a simulation, not a transaction: on 2026-12-08 14:26:09 UTC, before that window closed, a resolve against the deployed binary reverted Custom 21 `TooEarly`, nothing was sent, and no such transaction exists on chain. The VM test at `end + 599 s` in `program/tests` covers the same rule against the built binary. A simulation is weaker evidence than a landed transaction and is described as such here; there is no on-chain instance of this refusal on this build.
- Proven under the EARLIER rule (the lifecycle in sections 2 to 8): create ladder, buy, record_print, resolve and claim. Those receipts carry `ruleUsed: legacy-write-once-earliest`, so the end-to-end run below is not evidence for the strict rule the deployed program implements. `api/snapshot.json` says the same: "no full lifecycle under the strict rule has completed".
- Works on devnet: upgrade in place (sha256 match), ladder with shared S0, 4 on-chain strikes, 2 buy txs with 2 swaps each, record_print x4 in one tx, resolve x4 by a third wallet, claims on landed and non-landed rungs, and negative tests (TooEarly 21, PriceBeforeEnd 22, PrintNotEarlier 24, Unauthorized 6008 before and after end).
- Caveat: the rule bounds lateness at 600 s and refuses any print stamped at or after the stored one. A cranker therefore has a ten-minute window in which it can choose which real in-window update ends up stored, and it cannot reach outside the window or invent a price. That bounded choice is the price of having no predecessor term; it is stated here rather than glossed.
- Demo strikes only. Not a real +3% ticket. Not a real risk test.

## 10. The 2026-12-08 lifecycle on the deployed build

Ladder 1796704174, demo offsets -200/-100/+100/+300 bps, `base_sol=5952620487`, `end=1796704525` (04:35:25 UTC). Every row below ran on the build deployed at slot 530702670.

| Step | Slot | Time (UTC) | Signature |
|---|---|---|---|
| create_ladder | 530702797 | 04:29:35 | `2j919ZCMQXmUMd7dLg86AXtAYUGZbG1catCJuK4wkECCgkFCAphPJUmFqpGK5PwV6VP6TQYwhCxHbNtjVJ4SwvVV` |
| create_round x4 (CPI InitializeMarket) | 530702801-530702815 | 04:29:36-39 | `4NigganpMf8Q8iowEZ3bZs3UreLnTS6Hbgn9gbe4WazrTPe7CU8UezDGmUTBxkxwNzFPDZJXVhaX2hrcTFpFA1NQ`, `38TqoTZYfJp5zpXTo3JT6U55zedjrNEFjmse6UqXUvk8xeXLkY1Egfdniuxy2b6bUrMsxxzf34yjDna8DGyk2ysw`, `67m2kZvgEW6gAUVnG5cC343izQSbZZpohKN9sWNgAXtbPi59tkYoqoBcJsErfQrL6hkUoSUdW5z3yiCqX2QGXk4D`, `45myEeBLcAzPNbJRFpVmHbhWnwhqE37GDG3TXQTo7KNKxbNa2LjJfmzTKmvioZW5icwGrHvJCd5NpsGRvrRPRSfB` |
| deposit_liquidity x4 | 530702819-530702833 | 04:29:40-43 | `2RPa5dKn2FFu8UZn6qunMGfUsvr9hDpbiEiPHA2uAPNgUMqbrSFf47otDvFWMwFBXjZcCqzJLRtLBBtqFeSbhU9s`, `8UR3yedNM2BUBqyA4rEHzXVgx4WZkFYGyhqXRVM6FWV7D7FB4RGsBgMn6jESvrUFePaHZDbngZVKvtUhoGUcoaC`, `2Ecs7zYGmwwZ9cMf381x1j3b5SAEVr7R9iuSfW5GHqQ3E9yoyRswh38uZC7etfn9Dow6yjfkcrnq2sa4EzQJb1Ls`, `4GWQEWsYvbxeFckGNBpvZyxWCpFkCUvxzB9dAJ6LvKinnZWBr6MsMUBrD15kQ7PQMbn6JBkMsvL4NxURBXmL4mEz` |
| buy rungs 1-4, one leg each | 530702889-530702901 | 04:29:57-04:30:00 | `28QgfHnZaEbzNtkr4jbvGDZbeBjdeuv4x3mQw9mEPEJq99wpaLQvmCNY8UmtfEVS7k5bjUriqdRYaWxf1HCxTPjH`, `4o4zdE9GQVJHHYthgLn477KiZDSjhShSQ9krkavpkPjMKKKLKC2mo8YhmcXCxYWbz2ki7EouW5wdC5NNAMf1bQPy`, `4u6EbVBkV8E3qcAxes3Rccqa95ikVC1EXhHhA5VyPSP8yuXyLDHRCc7vbidg4WXpvFpUG9u9vrTbwH6C5ZNRzcCL`, `517wdf9xLdgBoA8AWLfjtWmTxzrjoGdbwsBu8ZiShcCfAk6X7snxHajauCecSRNh6LU6yew685BitcNqaSLUmsDM` |
| create_ticket (quote_paid 4000000, max_cost 4050000) | 530702907 | 04:30:01 | `5z5raoNRQ3B37EL7vHeis2zSrEV4vZ5D9grcTKVCUQTKwN37coQcqqzvnv1ZQTpkTCzo4BBLxghfRnvpDfVzadFQ` |
| record_print x4, publish_time 1796704542 (end + 17 s) | 530704344 | 04:35:46 | `3YR3TjNfxqQ77qNnYfFDpSAacRQTjMww2qd9X1eePTSyA527qwMc7KoVDovFZRmhrY4c3x937xVbpvJcQmQHes6s` |
| refused second print (24) | 530704348 | 04:35:47 | `4sHa61woQHuxvtPDQwXTRGtuxfVD7Tio1o9adWxTHiwCasuyaWUaFuERJtfg9tMEudJfTWDwG9PMfr3xEfWRXne4` |
| resolve rungs 1-4 (two YES, two NO) | 530704512-530704524 | 04:36:26-29 | `GeNrhKVCHFoLYKkPZMZyvgbGDLWkMWWqPeEqgV3KvMpbfuKyUJgceubV6f8Qh4VqfRoFcqweHMQsFLmuB3FFzPq`, `3Y5X5sPpVenzbZrQ2Uiytgj2dwCSvmWyQqKRh6r9Vz5tuj6ob8V5ntRQJGe4yAnQgzMv5je6sATL2VHtzfi5D8Uu`, `2YHtECjZWuA1CCS4WdeNCmLeHR4LUNCmCQv7uGWj8P9FakrRTYa2sQtQ3k6Zq9zky1DDvvAD5Pg5pAbvWSLm85qS`, `22Apyr4DBEZUwZe9tUjKM9nyQqsYCB1KAoRQAiHzy2rNw4rTCTpywfqE1ubss2ks68t4KwRVDDNm835vUVYqt4N6` |
| claim rungs 1-2, 1848646 raw each | 530704576, 530704600 | 04:36:41-47 | `89Mjwpkk5dnRj2PHetDtHmHNB1MvCnf3VP5YYRndysENBVmboeneXnkNyewZQKLHbbL6dxWhR3qmXeKAviHTpqZ`, `548LfLQJATvcp33bqy12qv93B21kNKkkzVTY6Gsw7HZ7jRGT9RFjJowmgSTwnANhEih6rNmrmUdTV6DUQqE1ZEjB` |
| claim rungs 3-4, 0 paid, losing burned | 530704607, 530704628 | 04:36:49-54 | `qwXcNmtNhBcBRFnD7hz2McFyL52SyUgPcx4o6J9fQLDSvZTLKmwMFiYdffJzHTf12Z6NTNAYnRzfT9H5vLNjpGE`, `5oAmKfRMiTg4e82vzSnP3VgDLtgg8L4oJ9QnF743tWjxywaEGiP9YwhuVKfxHY5YkCck9k6KAYALmzQMF7b7E6AY` |
| refused resolve after settlement (20) | 530705003 | 04:38:23 | `5XA247c5ScTkcPqtzft6vmdv2kdQDYE6P6RF85gba2ouDjqYFP67rpWebVPvuiK2fSEUzn6xZBSr6vn9eG7WUMYm` |
| second ladder 1796704716: create, one round, print, refused second print (24) | 530705061-530706599 | 04:38:37-04:44:46 | `3zw7JUuJ7XAqRbULDEUsbrRAysBGpo8kawLofk1iD6CXjiNce3fo3kqCyd1SwCYMwBQBsqETQqrv63ThzKpbuuAL`, `hdg2A6g64UpX6mLNEGMVfH9idDfZZnDmAtyeknUsdheonPdijKGMCtUbPd4aDfazxg1kV54db3TLjMGCPLer4yN`, `39dn2AumChuRdX6311jqrS4BWPixjkmtbKbo66rj78v9c1CJZzgAGtw4wLwAqFqcbqpqNDrujFFs1QhLUpCKPeAL`, `2bFFXrjZVGSNdHaSUNQjdoZGWFRLvm7ryZpWMuqqzvBVpY3kyLbwZsGFE6aMCxjJF3GAfxats5NUkqLDJVmDKGFu` |

The two landed claims paid 1848646 raw mUSDC each against 1848646 raw YES redeemed, so 1:1 on the token; the two losing rungs paid 0 and burned 1848783 and 1848776 raw YES.

## 11. The program account's refusal counter

The proof page prints a counter over the program account's own signature history. It counts every transaction in that history that returned an error, so it is not a failure rate and it is not the list in §4.

Read at 13:39 UTC on 2026-12-08 with `getSignaturesForAddress` on `9Gcq1FxxE4sPwL3E4cZJtw5Djq28t9wPuC5RitQYyYpa`, three pages of 1,000: 2,744 signatures, 2,627 of them carrying an error. The signature count rises with every purchase; the error count does not, because it counts the refusals this section is about. Re-run the command below for the figure at the moment you read this.

| Code | Meaning | Count |
|---|---|---|
| 27 | `PrintNotCrossing`, one probe loop, 06:27-14:35 UTC on 2026-12-07 | 2,433 |
| 22 | `PriceBeforeEnd` | 161 |
| 21 | `TooEarly` | 15 |
| 29 | `TicketTokensMissing` | 7 |
| 28 | `MaxCostExceeded` | 7 |
| 24 | `PrintNotEarlier` | 3 |
| 20 | `NotOpen` | 1 |

The 2,433 are one loop that fired the same invalid call on purpose to confirm a guard fires. All of the 27s, 22s, 21s, 28s and 29s sit at slots below the 2026-12-08 04:29 UTC upgrade (highest 530523188, against upgrade slot 530702670), and so do all the refusals of the 04:29 build; the only refusals on the 04:29 build are the three 24s and the 20 listed in §4, and the 13:57 build has produced none yet.

Scope matters, and it is why two counts of "refusals" can both be right: this table counts the program account's own signature history. Count the accounts the program owns instead (`npm run chain:index`) and the total is smaller, 2,097, because a transaction that mentions the program without invoking it appears in one scope and not the other. The proof page counts the first.

## 12. A late resolve by a burner we funded

Round 17967047161 on ladder 1796704716 (round PDA `5rUiX2ufhzpEucJxwC7XaRKGgNay5ncYuigsXXeXKbt`, strike 5896963956, end 1796705031, expo -8).

- `record_print` at slot 530706472, blockTime 1796705056, storing `publish_time` 1796705052: 21 s after end, inside the window. `39dn2AumChuRdX6311jqrS4BWPixjkmtbKbo66rj78v9c1CJZzgAGtw4wLwAqFqcbqpqNDrujFFs1QhLUpCKPeAL`
- A later print refused on the same round, slot 530706599, blockTime 1796705086, `PrintNotEarlier` (Custom 24): `2bFFXrjZVGSNdHaSUNQjdoZGWFRLvm7ryZpWMuqqzvBVpY3kyLbwZsGFE6aMCxjJF3GAfxats5NUkqLDJVmDKGFu`
- `resolve` at slot 530720467, blockTime 1796708413: 3,382 s after end, which is 56 minutes after the window closed at 1796705631. `d23pRA8zi3aG4bAxquPZaFE8Yy3za7KiuGARCA5HAt99FtaPWKvzWVvLzFH7P8dVhcaSNGTs5fdvd8iURSeawg5`

The signer, and the resolver recorded on the round, is `HgPWbCgx3Tpy56d8e5yT8fhPZPPUbLxPzVWuWHYS6VNW`: a fresh burner that our own deployer and upgrade authority funded with 0.01 SOL at slot 530720462, blockTime 1796708412 (2026-12-08T05:40:12Z), one second before it resolved. It paid a 5,000-lamport fee out of that 0.01 SOL. The program logged `Market 17967047161 resolved: winning_side=Yes` and `resolved round=17967047161 outcome=1 print=5952072438 strike=5896963956`.

What it proves: the round stayed open past its window, and resolution took no outcome argument, no key of ours and no authority over anything, because `resolve` accepts neither and the pm-AMM side is signed by the round's own `auth` PDA. What it does not prove: that an independent party resolved it, since we funded the resolver one second earlier, or anything about the freshness of the price at resolution, since the print was recorded inside the window and only the resolution came later.

## 13. The full loop driven from the settle page on the deployed build (2026-12-08)

Round `17967399221`, build sha256 `f63b5381…` (upgrade tx `3WHdq3…`, slot 530,849,832), the build it ran on. Every signature below was re-fetched with `getTransaction` at `confirmed` commitment; slot, `err` and the program log lines are quoted from that read.

| Step | Signature | Slot | err | What the transaction itself says |
| --- | --- | --- | --- | --- |
| `create_round` | `44Svrh5ct9EbPshsp2SD5PFRi4H6Zpr3QE8kdKKYuYG5KLYAQREw6rgNKS1A39tpUpsLaTV5ioUZecMgEFm9jKkn` | 530,850,324 | null | round funded 50,000,000 raw mUSDC |
| buy YES | `hGHG9aj5Eq9uJfBeYyhs1ZRC5LPE4FdqLTuxkVuzWojTaDvTeDGSqH4LmhS5x2anrkyqtn4hgF8ZhQyrFNjSXKG` | 530,850,340 | null | 900,000 raw mUSDC in, 1,392,526 raw YES out (token balance deltas in that transaction) |
| `record_print` | `dEdUqznUaDigVL4EzM8reHAaKoZt2YZCTAHD6WW6nLJVMUxTGUQaB7YSruUqKXHJsTzTsUuZkyD1oT7M7Ci7ZHD` | 530,851,878 | null | `print recorded round=17967399221 price=5963508500 publish_time=1796739927` |
| `resolve` | `3E7FvzhM4paH6AzBrgAuPNHMxaFsENyh8bua9PKKdnU71hVYkMkWHgerydvggvHYs3YbRXRqnsVnrGYUcFjNEvqR` | 530,854,378 | null | `resolved round=17967399221 outcome=1 print=5963508500 strike=5678443550` |
| claim | `5kQ4Wc3pK8AEGXTgB1xWaUuCiuxUFxsjtwJKkqj74rrSvK5o56f8bFjJ3WgFEEqzaY8Dvi9uXFcL4ZT1Yhk5FDGf` | 530,854,487 | null | YES account closed, mUSDC paid |

How it was driven: `record_print`, `resolve` and the claim were button presses on [the settle page](https://jumpback-rho.vercel.app/app/settle) by the holder wallet `362L3Vhd9ckcHhiu4C7BuCxpybtsbzqQwVFuK4EMCoQu`. The buy was script-signed, not a UI purchase: the ticket page buys the Friday ladder only, so a position on this round could not be opened from it.

The price and the outcome are the program's, not ours. The stored print is `59.63508500` USD, published at 14:25:27 UTC, and the strike it crossed is `56.78443550`. The resolve landed at 14:35:37 UTC. Because the round's end is at or before the print's `publish_time`, that resolve ran at least 600 s after the end of the recording window, so it also proves the resolve gate *passing* on this build.

Payout, from the claim transaction's own token balances and not from a wallet screenshot: before, the holder had 1,392,526 raw YES and 24,111 raw mUSDC; after, the YES account is closed and the mUSDC account holds 1,416,637. That is exactly 1,392,526 raw mUSDC paid (1.392526 mUSDC), one raw unit per YES token, on a position bought for 900,000 raw mUSDC.

Before that window closed the gate refused the same call: at 14:26:09 UTC a resolve transaction simulated against the deployed binary reverted Custom 21 `TooEarly`, nothing was sent, and the page kept its Resolve button disabled with the gate line shown. That is a simulation, not a landed transaction, and this page does not present it as one.
