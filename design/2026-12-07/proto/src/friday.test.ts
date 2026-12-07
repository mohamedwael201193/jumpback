// Friday ladder — swap-ix port proof + strike checks.
// The buy sends a hand-ported pm-AMM `swap` ix (src/friday.ts). This test
// builds the SAME ix through the @pm-amm/sdk itself (the authority, used
// by api/src/quote.js and the r6 scripts) and asserts identical data +
// account metas. If this test passes, the port is byte-identical to the
// SDK's builder for the exact inputs the buy sends. The SDK is a
// devDependency only — it never ships to the browser.
import { describe, expect, test } from 'vitest';
import { Connection, Keypair, PublicKey } from '@solana/web3.js';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
// Load the SDK + Anchor through Node's CJS loader: the SDK ships both
// builds, but its ESM build does a named `BN` import from CommonJS
// @anchor-lang/core, which Vite's SSR transform cannot resolve
// ("Named export 'BN' not found"). The CJS builds load natively via
// require, where the interop works.
const { PmAmmClient } = require('@pm-amm/sdk') as typeof import('@pm-amm/sdk');
const { AnchorProvider, Wallet } = require('@anchor-lang/core') as typeof import('@anchor-lang/core');
import {
  BUY_RAW_PER_RUNG, FRIDAY, buildSwapIx, buildTicketIx, ticketPda, u64le,
} from './friday';

const keyMeta = (k: { pubkey: PublicKey; isSigner: boolean; isWritable: boolean }) =>
  `${k.pubkey.toBase58()}|${k.isSigner ? 's' : '-'}|${k.isWritable ? 'w' : '-'}`;

describe('friday ladder constants', () => {
  test('strikes are S0 x (10000 + bps) / 10000, exactly as created on chain', () => {
    for (const r of FRIDAY.rungs) {
      const expected = Number((BigInt(FRIDAY.baseSolRaw) * BigInt(10000 + r.offsetBps)) / 10000n);
      expect(r.strikeRaw).toBe(expected);
    }
  });
  test('u64le encodes little-endian', () => {
    expect(Buffer.from(u64le(1_000_000)).toString('hex')).toBe('40420f0000000000');
    expect(Buffer.from(u64le(1797019200)).toString('hex')).toBe('40561c6b00000000');
  });
});

describe('swap ix port vs the SDK builder', () => {
  test('rung 1 swap ix is byte-identical to the SDK ix', async () => {
    const conn = new Connection('https://api.devnet.solana.com', 'confirmed');
    const kp = Keypair.generate();
    const provider = new AnchorProvider(conn, new Wallet(kp), { commitment: 'confirmed' });
    const client = PmAmmClient.fromProvider(
      provider, new PublicKey(FRIDAY.pmAmm), new PublicKey(FRIDAY.usdcMint),
    );
    const market = new PublicKey(FRIDAY.rungs[0].market);
    const auth = new PublicKey(FRIDAY.rungs[0].auth);
    const sdkIx = await client.ix.swap({
      signer: kp.publicKey, market, direction: 'usdcToYes',
      amountIn: BUY_RAW_PER_RUNG, minOutput: 1_639_090, creatorAuthority: auth,
    });
    const mine = buildSwapIx(kp.publicKey, 1, BUY_RAW_PER_RUNG, 1_639_090);
    expect(mine.programId.toBase58()).toBe(sdkIx.programId.toBase58());
    expect(Buffer.from(mine.data).toString('hex')).toBe(Buffer.from(sdkIx.data).toString('hex'));
    expect(mine.keys.map(keyMeta)).toEqual(sdkIx.keys.map(keyMeta));
  }, 60_000);
});

describe('ticket ix port', () => {
  test('create_ticket ix: discriminator [4], key order, data length', () => {
    const owner = Keypair.generate().publicKey;
    const tokens = [1_725_401, 1_725_402, 1_725_402, 1_725_403];
    const ix = buildTicketIx(owner, 1, tokens, 4_737_915);
    expect(ix.programId.toBase58()).toBe(FRIDAY.programId);
    expect(ix.data[0]).toBe(4);
    // 1 + 8 (ticket) + 8 (ladder) + 4*8 (rounds) + 8 (planned) + 4*8 (tokens)
    // + 8 (preUsdc) + 8 (maxCost) = 105 bytes.
    expect(ix.data.length).toBe(105);
    // owner, ticket PDA, ladder PDA, 4 round PDAs, 4 YES ATAs, USDC ATA, System.
    expect(ix.keys.length).toBe(3 + 4 + 4 + 1 + 1);
    expect(ix.keys[0].pubkey.toBase58()).toBe(owner.toBase58());
    expect(ix.keys[0].isSigner).toBe(true);
    expect(ix.keys[1].pubkey.toBase58()).toBe(ticketPda(owner, FRIDAY.ladderId, 1).toBase58());
    expect(ix.keys[1].isWritable).toBe(true);
    // planned amount sits at offset 49 (1 + 8 + 8 + 32).
    const planned = Buffer.from(ix.data).readBigUInt64LE(49);
    expect(planned).toBe(100_000_000n);
    // maxCost is the last u64 (offset 97).
    const maxCost = Buffer.from(ix.data).readBigUInt64LE(97);
    expect(maxCost).toBe(4_050_000n);
  });
});
