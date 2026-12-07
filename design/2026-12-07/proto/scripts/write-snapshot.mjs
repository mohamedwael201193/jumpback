// Build public/snapshot.json from REAL devnet reads + the recorded evidence rows.
// Devnet only. Read-only. No keys.
import fs from 'node:fs';
const RPC = 'https://api.devnet.solana.com';
const PYTH = '7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE';
const LADDER = 'EhbFo44R7sNneFNsZRXPL2eot38WpWsV9pnJ4m4V1QYJ';
const PROGRAM = '9Gcq1FxxE4sPwL3E4cZJtw5Djq28t9wPuC5RitQYyYpa';
const PMAMM = 'GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y';
const MUSDC = '3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ';
const EXPLORER = 'https://explorer.solana.com/tx/';
async function rpc(method, params) {
  const r = await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
  const j = await r.json();
  if (j.error) throw new Error(method + ': ' + JSON.stringify(j.error));
  return j.result;
}
const capturedAt = new Date().toISOString();
const slot = await rpc('getSlot', []);
const pyth = await rpc('getAccountInfo', [PYTH, { encoding: 'base64' }]);
const ladder = await rpc('getAccountInfo', [LADDER, { encoding: 'base64' }]);
const pb = Buffer.from(pyth.value.data[0], 'base64');
const lb = Buffer.from(ladder.value.data[0], 'base64');
// PriceUpdateV2: price i64 @73, conf u64 @81, expo i32 @89, publish_time i64 @93,
// prev_publish_time i64 @101, prev_price i64 @109, prev_conf u64 @117
const live = {
  priceRaw: pb.readBigInt64LE(73).toString(),
  confRaw: pb.readBigUInt64LE(81).toString(),
  expo: pb.readInt32LE(89),
  publishTime: Number(pb.readBigInt64LE(93)),
  prevPublishTime: Number(pb.readBigInt64LE(101)),
  prevPriceRaw: pb.readBigInt64LE(109).toString(),
  prevConfRaw: pb.readBigUInt64LE(117).toString(),
  priceUsd: Number(pb.readBigInt64LE(73)) / 1e8,
  account: PYTH, slot,
};
const lad = {
  tag: lb[0], bump: lb[1], ladderId: lb.readBigUInt64LE(2).toString(),
  endTs: Number(lb.readBigInt64LE(10)), expo: lb.readInt32LE(18),
  baseSolRaw: lb.readBigInt64LE(22).toString(), baseSolUsd: Number(lb.readBigInt64LE(22)) / 1e8,
  basePub: Number(lb.readBigInt64LE(30)), account: LADDER, owner: PROGRAM,
};
const snap = {
  capturedAt, network: 'devnet', rpcSlot: slot,
  source: 'RE-FROZEN post-v3-upgrade: live /health program hash + live /receipts buyYesRaw; demo-run rows unchanged (recorded run 2026-12-07 03:40 UTC)',
  // RE-FROZEN 2026-12-07 ~13:00 UTC for the v3 build (Ticket PDA + max_cost
  // guard + creator-fee sweep). Previous ea78c612 build (96,080 B) SUPERSEDED.
  program: { id: PROGRAM, soSha256: '3d543a8a47c62949e46817a8f91fc607af0944249a3abfb0eeaf519d3b6c7a25', soBytes: 110904, sbpf: 'v3', previousSoSha256: 'ea78c612693a2384ac586c8f07364611ea2f7b1249da07e3f8f61473bb0f851b', previousSoBytes: 96080 },
  programHistory: [
    { build: '8283d69d…', bytes: 96416, upgradeTx: '2pM5jHUrzzogcB9pSfHBjJEKVdMNHFj8DXq6fJFaNXFg8E1tmpYgLayWqYEfAUMAF43k7VHUYcXJBcnuunVTncji', slot: 530327988, status: 'superseded — pre-fix build' },
    { build: 'ea78c612…', bytes: 96080, upgradeTx: '4GWMgFmygYhpLRdW3bUVCxBY1bDpQ1oFB71WuW6fdHspg7XcDKz31dVAbAjD3nHo1yyFwKdQYL3azWqftw9WDAvG', slot: 530367482, status: 'superseded — strict-rule build; its Custom-27 proof is 2imFFuoW2BUMPJwoQMop6yA63qm8rvj9PJfovH91NQabbMXBwcRf6JfDQw4GYaUx1arUypswmqyeR1jvUG7RBDb (slot 530372173)' },
    { build: '3d543a8a…', bytes: 110904, upgradeTx: 'qJe561oRUNA4bUnQ95KPH7zAscJes6NWNQAVrwd9PfbDCuYNqigzgCRHehEwv696AqoMGWP5XdHSSTHi2HwK3Sb', slot: 530462592, status: 'live' },
  ],
  pmAmm: PMAMM, musdcMint: MUSDC,
  pythLive: live, ladder: lad,
  settlingPrint: { priceRaw: '6127398997', priceUsd: 61.27398997, publishTime: 1796614826 },
  rungs: [
    { rung: 1, offsetBps: -20, demo: true, strikeRaw: '6114818591', strikeUsd: 61.14818591, outcome: 'YES', claimMusdc: 1.70734, claimRaw: 1707340, resolveTx: '258v5Tg5kcmnvMzQtWKYwcUG1n4Bzx8J8QyNJMCXUzR1dtJYDeHZfkytXc4r4QU9Dt6vBbyUx1AK651NqWujJfxs', claimTx: '59BMnTp6y2PgtsFHR2Xdsa83sJqyuV2s74cF6MAYndi8z4udPo6pHx6aaKUNXtRYGupsrnbzvvPwS4ke5fUdXPCZ', buyYesRaw: '1673695', buyYesActualRaw: '1707340' },
    { rung: 2, offsetBps: -10, demo: true, strikeRaw: '6120945664', strikeUsd: 61.20945664, outcome: 'YES', claimMusdc: 1.707574, claimRaw: 1707574, resolveTx: '4raKhUDTyGHHuQysvKxdRb1ueXxfaGDQrUnKZYHjmvaN7JuB8D1ML9uA3qkhYCqtW4Tm4Jv7DjePL7S2M6XsacDc', claimTx: '4TUYbWryRAurXUyPhuEfcHzPNtfLdqhuj86UQM1UTAPDvQVPP3cUjAz5cKRfvbLSV391qEj8R4Ez1Ewk4rAnjF2G', buyYesRaw: '1687291', buyYesActualRaw: '1707574' },
    { rung: 3, offsetBps: 10, demo: true, strikeRaw: '6133199809', strikeUsd: 61.33199809, outcome: 'NO', claimMusdc: 0, claimRaw: 0, resolveTx: '4Lsb8xQNTWJP7T42X1GEhkbMdJXLjUFBYVpztLUUXnFUQaLC4Fe136KBCVjLsaVp9UU1pcH1SeFZf6Me2hzLhVaF', claimTx: '5eLxWPUZCfktaUhxDCkGhmPetRfRWYNUpT642WpXy2QfKtiM7hECyxwm2cs2GFwxVsfP9iwqweaBMx3LsQ3rVzaZ', buyYesRaw: '1683842', buyYesActualRaw: '1707996' },
    { rung: 4, offsetBps: 300, demo: true, strikeRaw: '6310884919', strikeUsd: 63.10884919, outcome: 'NO', claimMusdc: 0, claimRaw: 0, resolveTx: '3L4cfGS6FTJa6pFbpmWBorfXmqQdTXFcbhvjCRwzerzdU9Y55ChL3WD1tAbRiyrmrLigafdP9cXuUhrirXJynuM1', claimTx: '49DLJtbNMDnysYEpCGMdcSUjZGbxbdDBwtGct6yWsFrU8ZBxYRLu5xJBHYbh21feSsHqfpbScrcSNE58EDMtWdrY', buyYesRaw: '1680692', buyYesActualRaw: '1708468' },
  ],
  // H-9 (full union, counted 2026-12-07 13:44 UTC from live devnet — see
  // txCounts.note): 74 = 39 evidence + 17 named extras + 17 further
  // program invocations + 1 sweep. The old 56 was evidence + named
  // extras only; it omitted the 17 further invocations and the sweep.
  // H-28: buyYesActualRaw is the YES the buyer actually received
  // on-chain (buy-tx token deltas, round-7 honesty re-derivation);
  // rung 3/4 by resolve-pool mapping (rung 3 = 1,707,996, rung 4 =
  // 1,708,468). buyYesRaw understates actual on all 4 rungs.
  txCounts: { evidenceRows: 39, upgradeSig: 2, custom27Sig: 2, extraFailed: 2, stagingSig: 1, v3RunSig: 10, namedExtras: 17, furtherProgramSig: 17, sweepSig: 1, programSigTotal: 50, unionOverlap: 15, total: 74, asOf: '2026-12-07 13:44 UTC', asOfSlot: 530474904, note: 'Full union, counted 2026-12-07 13:44 UTC from live devnet (newest ticket-program signature slot 530474904): 39 distinct signatures in TICKET-EVIDENCE.md (incl. legacy upgrade 2pM5jHUr) + 17 named extras (2 extra Custom-21 failures 5FtUjThNAReU/27X53bt2Mv9z + 2 upgrades outside the file V3 4GWMgFmyg, current qJe561oRUNA + 2 Custom-27 proofs v2 2imFFuoW, current 5t6KDWPS + 1 staging tx 2dJQDJfFnzMf + 10 v3-run program invocations, 6 succeeded, 4 failed) + 17 further ticket-program invocations (slots 530214810-530370017, listed in furtherProgramSigs) + 1 creator-fee sweep (3pDhaMn9, slot 530474904) = 74. The union is evidence (39) ∪ ticket-program signatures (50), overlap 15. The pm-AMM program\'s own signatures are not counted, so 74 is a floor for \'all devnet transactions\'. The snapshot\'s other data froze 13:02:49 UTC; only this count is as of 13:44 UTC.',
    stagingTx: '2dJQDJfFnzMf3KGtBjh7CsvPcdty71tYAoNoTf8jjdUTtwUaUCk8GhRJfncxehBWhxTxKKAG8Mbt36gPBM3rN8GA',
    stagingTxSlot: 530462113,
    sweepTx: '3pDhaMn9QNR6gmhd31qxpT1eUjjsg6aYq8sQsL7aJgpgK2AUH6fH9gAPNdyKBmPWqP2vYWTyS4f7NFJSg17raSET',
    sweepTxSlot: 530474904,
    v3RunAggregateSigs: [
      { sig: '35Pg6FTyf9s18WxHDWxYbRaV38br1mQS5KaEAe83udUfZAqAUVcAgu4We5oCgLnywtBe8dYAJNSct9W6tb46nWth', slot: 530463498 },
      { sig: '5duNV4arvb9nVXdkkgpiP7hLqVCRQVqj6CPszaUY2Hhh4bPVn3cgx3vexf4rrgJ8oWcKSMm566qjTsLVmRoTKxck', slot: 530463503 },
      { sig: '4mUfEUVjA21Pmz91L1RBMcjvSc8vDZANQTP6Br2vBXe1L9JNzFuv1bAhmipQFa4dYtFeLmsR3rT1cwEmYwBV72ge', slot: 530463508 },
      { sig: '3qqZNRETFgLj84mUBLJDMrFsRN1b6d41EKKeVEB1XaRkQFPGxT5AyB9MDuZvpVsrYDnUdsRmEaPdhh6vyTybvqk', slot: 530463512 },
      { sig: '4YY8p3DWwQYRNteyGREReTN4BNWeYdry8hfcyxtBeTLCTGZHLQkR49wrLgckLXBF8UUmr1TZFFmQpGfKZ59CVdkj', slot: 530463516 },
    ],
    furtherProgramSigs: [
      { sig: '5v55b2swBfKMTrXYwemd6bw3H29dxXAcpMAEoGzk1z6NNhmcur1LEKTzX3cdzpiUDe1jgBHppCz1uQgPE2HWaUC6', slot: 530214810 },
      { sig: '2cTrKPrUh1HiFasCJr5gL2TuceUHbW46R8Qg7VzXyf5W8FDJtArdqBneWPfUWW7cdk8pSnxM92SD1baz5H4t1J3U', slot: 530215757 },
      { sig: '5pxjBASfp1XXCLySBVKA8VZgTZQbmgUiViwGnoRvBeQJJUuoNM9sBdgWFpdRAHw7dTDRWJL8X315DRAKdVPPWT8c', slot: 530215782 },
      { sig: '5cbPdpQFogsmq68uQCNro71foMWZfCcWd5D1x7GtPNChx6eZzYU8o4BQ3nFedeyrBRgKTC7vAQPt81n53qF5g3MS', slot: 530215898 },
      { sig: '4MdLMCUVPZ2FH3bPUuFWRgEs9JhD6Aty9gJku4GYwozmvwUxB8FV3Bmfa2dWs1sEBh3BhQEDhSkx3VsShKExYhaD', slot: 530215927 },
      { sig: '2XQysJwDCxbaoRHtvsCUPQZhDj86BwzeBgHDrkTP781CGLUAZitkUaXw7GfzpSuVxqDYjodDfdCQpj1GMfzE6Lh', slot: 530215968 },
      { sig: '4tnoPyNbwQkTDYp7ZX7DqXg5eMjHajhu72HsyBNf9H1tnjPcGEm11KjL7VZhrX2N1dHtjndi9qy9aEzrRXWcksx9', slot: 530217273 },
      { sig: '2daHH5ZjZr7tY7BR4gM1mNkff9UEPi6SkixFL6n4kGoucKLyQ75ihjtXQtiDC1XjF48zBrbZftnwXpDirgzeDnH6', slot: 530327955 },
      { sig: 'YqSLy3G9wzb1yHjjwHmKHh1dgBxjuAETgriCMtprNTF2tyiv1AuXp5CPXA5LJzPimEsTFZL2nNM46mTqkrvR1ot', slot: 530328795 },
      { sig: '45oYDArws17feBoUonLHNYbQ62syp5j3fcQyhVX3mXJMD77pZWKB3Hz6w1CxLhGKaBGEWgJu7QEU5dkiMjsHZD7u', slot: 530369836 },
      { sig: '5NEhQc6SBfYPAhFr1oF3bz4snDMLCWni7jzbkxB2qxD4sWg6LEeQRCxVPmQK9xddQwmbk3R4sZrtrdDebPaENpn8', slot: 530369841 },
      { sig: 'F8MJq6BdQYJycrf7LkmP5euntZzYhL3nHtQRzSXLtna9oo53nbbF5P3ffD9KXfPMHqfbqSTGpYBG45AUjqPoL8v', slot: 530369846 },
      { sig: '4asZ5oZKzyTg8DGyJbNY1N6d2pBFm5x9dMHpNLARXhMHzRimdTma4r1jLaLmgytESQQzdYfjYwtfYAVmLQTnoenY', slot: 530369851 },
      { sig: '5hNqi7XyY3bRtuevpkGuL5jiqzhA5fpYmqN5ckcwUZTJgggfmVUGWWCrbJWtWkjC1Wt1xefFmb7v7zaFWBstTDHz', slot: 530369855 },
      { sig: '5BRu2ZE9fJz9PS52eqoxHhu8xwBr6tWesn3366vnP8S6TFuMRxGLZZjPgawqGntH1Ab6Mbs9F6WPmvMfJ3CQeNc8', slot: 530369885 },
      { sig: '3vPKuDYTifJgZCqjN1ZAQ3WdALVW9ZkKvNnLUE694nsGUicmmPPYVrXBtKRWwUYYpD3nFropJCBTnmskFdAfcSqf', slot: 530369889 },
      { sig: '4EwunhLDNLYrg9o1iAS3MDemT9QApCfkfN3cwXodqxG9jQFL5br3w85HrKb8WfkmmH6it65gEGxZ8AKWyeusZ5ot', slot: 530370017 },
    ],
  },
  buys: [
    { tx: '2yPDLmexbPQsTqXwdCZjjKv8Sb3CxNkstffN5mqaJPdo28aKqsyrwfWWmDr7moVnvsinJaiWYkWrBnHKVqMAG2x3', cu: 911693, rungs: '1+2' },
    { tx: '3FveYQ1aSXv9nktKVutFWquPMJesWodbScA8qLqRDW7j3Q3LtMYykvpqxb16BnBfaEMZXt1hV5SbXd7srooh56Qw', cu: 912644, rungs: '3+4' },
  ],
  ladderTx: '4kucNxP2XrrqTH5G6QgqRJGKQN3q4JxRLj4dTvGQ5eYquXA2iQoZiyZWHnSTXtPXhw1e7CNP9TjmSdJjSq2fyD5x',
  upgradeTx: '2pM5jHUrzzogcB9pSfHBjJEKVdMNHFj8DXq6fJFaNXFg8E1tmpYgLayWqYEfAUMAF43k7VHUYcXJBcnuunVTncji',
  negatives: [
    { label: 'Resolve before end', code: 'Custom 21', tx: '3KArr4oVeDXit37DkAyiaYp2fnFQEDvaEdLyG1JHR4VN7Q281JozbPeQiLLnsoic2V8X3GsNTA8urvVgHFzeujoe' },
    { label: 'record_print before end', code: 'Custom 22', tx: '2uqj9skdgMNJ6ccoSsWNg2LXX6CjkyBM8NuJ7dkyV7xZc75r1sXzdLUDjwmzpCR6Zo1squFysm7AeHnAqdCrnot5' },
    { label: 'Later print cannot overwrite first', code: 'Custom 24', tx: '4EAcknh4mSWFUuopTZqgMVhtwkyXLASjALqhxaZJzy667Gqu4jg4trBm5YfxW1nM3bdVQFMSGBK1h76wUYuVJmS5' },
    { label: 'Direct pm-AMM resolve by non-PDA wallet', code: '6008', tx: '28KvpMqVZqApUbAqGbtxRa135vwuZNeb8JiChbgfSDZvHeu8a3Hf7CtJxLBvEsrXxkRpyhGruHm8zFBWfNxo8iMW' },
    { label: 'Direct pm-AMM resolve by non-PDA wallet, after end', code: '6008', tx: '37zkQgjkdBMVXDqQc7Lxd7JWrNJZTpWTEu88G3tVK7ChuwtYc98MrknjmYoj4RvreSbDwjSwJzieTWs33ACw1KTS' },
    { label: 'Resolve before end (upgrade run, rung 1)', code: 'Custom 21', tx: '5FtUjThNAReU9eZRszrmHbQAZcnNPECJgUTh5oTMLgqDJwxZJA2PFUDFZEDpNH7UvmVLo8ESiJLoLEdhPFDbyVAn', slot: '530328738' },
    { label: 'Resolve before end (upgrade run, rung 1)', code: 'Custom 21', tx: '27X53bt2Mv9zgM1UwZZuxTk5PksRd73KTbLUb8toD9LnMAGMq1rdeLynDTbTAomWkLcWQeg6WfijXX4Tu3xFsVem', slot: '530328692' },
    { label: 'Resolve before end (v3 build, rung 1)', code: 'Custom 21', tx: '2yfrBKNwQKg5hKx5HAHMZtTB1rcowR8AvYvmiDjuNXfiPHTdCBVWEabPZZ47DJJCUFDqXLJrWQx5KhfcJy4BeJkV', slot: '530463547' },
    { label: 'record_print before end (v3 build)', code: 'Custom 22', tx: '5KHry9bzR8a6MxgPxAFGfzPA4BJqHuMVjuQV6YsQfrfqVDDvwk4gcH5WgbcWADaJwmEYANrt6Y7h7SvjUkfn7pHG', slot: '530463551' },
    { label: 'Direct pm-AMM resolve by non-PDA wallet (v3 build)', code: '6008', tx: '4RbCTGFtYSUudMvC3AZ86udTfGBT7yKPSvQpjbhnSZLviNQJcEQtdYGn9zp7bVyS6m6UFUk3MFYcK8zyaPNq35gv', slot: '530463564' },
    { label: 'max_cost guard reverts (v3 build) — create_ticket with max_cost below actual spend', code: 'Custom 28', tx: '3H5AWh8Vhxmf63WEW2kxEpk3pfJUayDfx9vpPoohQz4hFm5ZMHxEhycK2QH5j9yaBcHGdYBKnREJCvn2uMcUSRmy', slot: '530463607' },
    { label: 'Ticket tokens missing (v3 build) — tokens_per_rung above actual YES balances', code: 'Custom 29', tx: '4nCcnvXzFcs7RG4bk6kFYVR7XnZWG2vVBWdsUEn7P8hdAXeutSnMnHxyK7Sr6b5STkBBSQFsWLYHazVBEdNLz68E', slot: '530463611' },
    { label: 'Later print refused, nothing stored (v3 build) — strict rule on the CURRENT build', code: 'Custom 27', tx: '5t6KDWPSyZNRD1WcdfxK6wLFoZWAs7ttPbHoQP6awoqdHLHgnCgynaBRUeu1rFfo6x3A5K1rA3AFRdfCCYdcfW5k', slot: '530468862' },
  ],
  // Upgrade history (all three upgrade txs in the record). upgradeTx /
  // upgradeTxV3 always point at the CURRENT upgrade.
  upgradeTx: 'qJe561oRUNA4bUnQ95KPH7zAscJes6NWNQAVrwd9PfbDCuYNqigzgCRHehEwv696AqoMGWP5XdHSSTHi2HwK3Sb',
  upgradeTxLegacy: '2pM5jHUrzzogcB9pSfHBjJEKVdMNHFj8DXq6fJFaNXFg8E1tmpYgLayWqYEfAUMAF43k7VHUYcXJBcnuunVTncji',
  upgradeTxLegacyNote: 'Installed the OLD build (so sha256 8283d69d…, 96,416 B), slot 530327988. Never the current upgrade.',
  upgradeTxSlot: 530462592,
  upgradeTxV3: 'qJe561oRUNA4bUnQ95KPH7zAscJes6NWNQAVrwd9PfbDCuYNqigzgCRHehEwv696AqoMGWP5XdHSSTHi2HwK3Sb',
  upgradeTxV3Slot: 530462592,
  upgradeTxV3Superseded: '4GWMgFmygYhpLRdW3bUVCxBY1bDpQ1oFB71WuW6fdHspg7XcDKz31dVAbAjD3nHo1yyFwKdQYL3azWqftw9WDAvG',
  upgradeTxV3SupersededSlot: 530367482,
  custom27Tx: '5t6KDWPSyZNRD1WcdfxK6wLFoZWAs7ttPbHoQP6awoqdHLHgnCgynaBRUeu1rFfo6x3A5K1rA3AFRdfCCYdcfW5k',
  custom27TxSlot: 530468862,
  custom27TxSuperseded: '2imFFuoW2BUMPJwoQMop6yA63qm8rvj9PJfovH91NQabbMXBwcRf6JfDQw4GYaUx1arUypswmqyeR1jvUG7RBDb',
  custom27TxSupersededSlot: 530372173,
  ticketTx: '5XBvdbDEnSr5z2gL5RLkvcDNAyYrtbJYQNcFZxrY2k9GSWCjruVKBPLnyEkR9y34csrmJBSMGK2xrc942M1CZtWL',
  ticketTxSlot: 530463600,
  ticketTxNote: 'Ticket PDA created standalone (owner buyerA, ladder 1796646796, planned 100000000, quotePaid 4000000, maxCost 4050000). The in-buy-tx append failed (tx too large 1303 > 1232 bytes), so the ticket was written seconds after the buys — not in the buy tx as planned.',
  maxCostTx: '3H5AWh8Vhxmf63WEW2kxEpk3pfJUayDfx9vpPoohQz4hFm5ZMHxEhycK2QH5j9yaBcHGdYBKnREJCvn2uMcUSRmy',
  maxCostTxSlot: 530463607,
  stagingTx: '2dJQDJfFnzMf3KGtBjh7CsvPcdty71tYAoNoTf8jjdUTtwUaUCk8GhRJfncxehBWhxTxKKAG8Mbt36gPBM3rN8GA',
  stagingTxSlot: 530462113,
  sweepTx: '3pDhaMn9QNR6gmhd31qxpT1eUjjsg6aYq8sQsL7aJgpgK2AUH6fH9gAPNdyKBmPWqP2vYWTyS4f7NFJSg17raSET',
  sweepTxSlot: 530474904,
  stuckLadder: {
    account: '46iNhQxDQyHn7XcCounydtB9iNLjfQJ3RYzEMAmsTJNk',
    baseSolRaw: '6197595708',
    endTs: 1796624717,
    endTime: '2026-12-07 06:25:17 UTC',
    state: 'STUCK — no print stored, no resolve, no claims',
    lpSeedMusdc: 8,
    buyerStrandedMusdc: 4,
    lpSeedRecovery: 'NOT TESTED',
    cause: 'crossing update lived ~1-4 s in a Pyth burst; both recorders missed it',
  },
  stuckLadderV3: {
    account: '36vvNgw3QbryCmSFqkZAhgVkpvtQKbBLvCGTUbdN1zGv',
    ladderId: '1796646796',
    baseSolRaw: '6167735480',
    endTs: 1796647216,
    endTime: '2026-12-07 12:40:16 UTC',
    state: 'STUCK — no print stored, no resolve, no claims',
    lpSeedMusdc: 8,
    buyerStrandedMusdc: 4,
    lpSeedRecovery: 'NOT TESTED',
    cause: 'crossing update missed — the settle step was not armed in the window (phase2 never started before end); no archiver was running for this ladder',
    ticketTx: '5XBvdbDEnSr5z2gL5RLkvcDNAyYrtbJYQNcFZxrY2k9GSWCjruVKBPLnyEkR9y34csrmJBSMGK2xrc942M1CZtWL',
    maxCostTx: '3H5AWh8Vhxmf63WEW2kxEpk3pfJUayDfx9vpPoohQz4hFm5ZMHxEhycK2QH5j9yaBcHGdYBKnREJCvn2uMcUSRmy',
    tokensMissingTx: '4nCcnvXzFcs7RG4bk6kFYVR7XnZWG2vVBWdsUEn7P8hdAXeutSnMnHxyK7Sr6b5STkBBSQFsWLYHazVBEdNLz68E',
    strictRuleProofTx: '5t6KDWPSyZNRD1WcdfxK6wLFoZWAs7ttPbHoQP6awoqdHLHgnCgynaBRUeu1rFfo6x3A5K1rA3AFRdfCCYdcfW5k',
  },
  buyer: '2rmj1bzRSiGTq6eBdQYJ8YVvEXh7r7Y7vBw1EaWNyFWq',
  buyerWalletClass: 'team',
  buyerNetMusdc: -0.585086,
  payoutTable: [ { jump: '+3%', pays: 3 }, { jump: '+6%', pays: 6 }, { jump: '+9%', pays: 9 }, { jump: '+12%', pays: 12 } ],
  explorerTx: EXPLORER,
};
fs.mkdirSync('/home/hatch/workspace/jumpback/design/2026-12-07/proto/public', { recursive: true });
fs.writeFileSync('/home/hatch/workspace/jumpback/design/2026-12-07/proto/public/snapshot.json', JSON.stringify(snap, null, 2));
console.log(JSON.stringify({ capturedAt, slot, live, lad }, null, 2));
