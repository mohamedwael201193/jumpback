// Settlement builders: the three instructions this route sends, checked against the program's
// own IDL rather than against my reading of it.
//
// claim_winnings is the one that matters. It is the only press in the product that moves money
// to a person, it is hand-ported from the @pm-amm/sdk IDL (the browser bundle carries no Anchor),
// and a wrong account order would fail at the worst possible moment: after a round has resolved
// and the holder is trying to collect. So the port is asserted byte-identical to the SDK's own
// builder for the exact inputs the page sends.
import { describe, expect, test } from 'vitest';
import { Connection, Keypair, PublicKey } from '@solana/web3.js';
import { AnchorProvider, Wallet } from '@anchor-lang/core';
import { PmAmmClient } from '@pm-amm/sdk';
import { FRIDAY } from './friday';
import {
  buildClaimWinningsIx, buildRecordPrintIx, buildResolveIx, PYTH_FEED, windowState,
} from './settle';

const keyMeta = (k: { pubkey: PublicKey; isSigner: boolean; isWritable: boolean }) =>
  `${k.pubkey.toBase58()}|${k.isSigner ? 's' : '-'}|${k.isWritable ? 'w' : '-'}`;

describe('claim_winnings port vs the SDK builder', () => {
  test('the claim ix is byte-identical to the SDK ix, accounts and data', async () => {
    const conn = new Connection('https://api.devnet.solana.com', 'confirmed');
    const kp = Keypair.generate();
    const provider = new AnchorProvider(conn, new Wallet(kp), { commitment: 'confirmed' });
    const client = PmAmmClient.fromProvider(
      provider, new PublicKey(FRIDAY.pmAmm), new PublicKey(FRIDAY.usdcMint),
    );
    const market = new PublicKey(FRIDAY.rungs[0].market);
    const amount = 1_724_111;
    const sdkIx = await client.ix.claimWinnings({ signer: kp.publicKey, market, amount });
    const mine = buildClaimWinningsIx(kp.publicKey, market, amount);
    expect(mine.programId.toBase58()).toBe(sdkIx.programId.toBase58());
    expect(Buffer.from(mine.data).toString('hex')).toBe(Buffer.from(sdkIx.data).toString('hex'));
    expect(mine.keys.map(keyMeta)).toEqual(sdkIx.keys.map(keyMeta));
  }, 60_000);

  test('the claim amount is the last u64 of the data, in raw units', () => {
    const ix = buildClaimWinningsIx(Keypair.generate().publicKey, new PublicKey(FRIDAY.rungs[1].market), 4_000_001);
    expect(ix.data.length).toBe(16);
    expect(Buffer.from(ix.data).readBigUInt64LE(8)).toBe(4_000_001n);
  });
});

describe('record_print and resolve ports', () => {
  test('record_print: tag 2, caller signs, round writable, the Pyth feed read-only', () => {
    const caller = Keypair.generate().publicKey;
    const round = Keypair.generate().publicKey;
    const ix = buildRecordPrintIx(caller, round);
    expect(ix.programId.toBase58()).toBe(FRIDAY.programId);
    expect(Array.from(ix.data)).toEqual([2]);
    expect(ix.keys.map(keyMeta)).toEqual([
      `${caller.toBase58()}|s|w`,
      `${round.toBase58()}|-|w`,
      `${PYTH_FEED.toBase58()}|-|-`,
    ]);
  });

  test('resolve: tag 1, no outcome argument, five accounts in the program order', () => {
    const cranker = Keypair.generate().publicKey;
    const round = Keypair.generate().publicKey;
    const auth = Keypair.generate().publicKey;
    const market = new PublicKey(FRIDAY.rungs[0].market);
    const ix = buildResolveIx(cranker, round, auth, market);
    // One byte of data is the whole instruction: the program decides YES or NO from the
    // stored print, so there is no argument here for anyone to choose an outcome with.
    expect(Array.from(ix.data)).toEqual([1]);
    expect(ix.keys.map(keyMeta)).toEqual([
      `${cranker.toBase58()}|s|w`,
      `${round.toBase58()}|-|w`,
      `${auth.toBase58()}|-|-`,
      `${market.toBase58()}|-|w`,
      `${FRIDAY.pmAmm}|-|-`,
    ]);
  });
});

describe('the settlement window', () => {
  const end = 1_800_000_000;
  test('before the end the window is not open', () => {
    const w = windowState(end, end - 10);
    expect(w.phase).toBe('before');
    expect(w.seconds).toBe(10);
  });
  test('inside [end, end + 600] it is open', () => {
    expect(windowState(end, end).phase).toBe('open');
    expect(windowState(end, end + 600).phase).toBe('open');
  });
  test('one second past the bound it is closed, and by how long', () => {
    const w = windowState(end, end + 601);
    expect(w.phase).toBe('closed');
    expect(w.seconds).toBe(1);
  });
});
