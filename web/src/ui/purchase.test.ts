import { describe, expect, it } from 'vitest';
import { Transaction, type Connection } from '@solana/web3.js';
import { sendStep, StepError } from './purchase';

/** The smallest thing sendStep needs from a Connection, so the retry rules can be pinned down. */
function fakeConn(opts: { status?: 'landed' | 'unknown'; blockHeight?: number } = {}) {
  const calls = { blockhash: 0, status: 0, height: 0 };
  const conn = {
    getLatestBlockhash: async () => {
      calls.blockhash += 1;
      return { blockhash: `BH${calls.blockhash}`, lastValidBlockHeight: 1000 };
    },
    getSignatureStatuses: async () => {
      calls.status += 1;
      return {
        context: { slot: 1 },
        value: [opts.status === 'landed' ? { err: null, confirmationStatus: 'confirmed', slot: 1 } : null],
      };
    },
    getBlockHeight: async () => {
      calls.height += 1;
      return opts.blockHeight ?? 900;
    },
  } as unknown as Connection;
  return { conn, calls };
}

const build = () => new Transaction();

describe('sendStep', () => {
  it('retries a stale blockhash and returns the signature that lands', async () => {
    const { conn, calls } = fakeConn({ status: 'landed' });
    let sends = 0;
    const sig = await sendStep({
      build,
      connection: conn,
      send: async () => {
        sends += 1;
        if (sends === 1) throw new Error('Blockhash not found');
        return 'SIG-LANDED';
      },
    });
    expect(sig).toBe('SIG-LANDED');
    expect(sends).toBe(2);
    // A retry builds against a new blockhash, which is the whole point of retrying.
    expect(calls.blockhash).toBe(2);
  });

  it('does not retry a program refusal: that is an answer, not a hiccup', async () => {
    const { conn } = fakeConn({ status: 'landed' });
    let sends = 0;
    await expect(sendStep({
      build,
      connection: conn,
      send: async () => {
        sends += 1;
        throw new Error('custom program error: 0x15');
      },
    })).rejects.toBeInstanceOf(StepError);
    expect(sends).toBe(1);
  });

  it('does not resend when the wallet never answered: the first one may be in flight', async () => {
    const { conn } = fakeConn();
    let sends = 0;
    await expect(sendStep({
      build,
      connection: conn,
      send: async () => {
        sends += 1;
        throw new Error('The wallet did not answer within 90 seconds.');
      },
    })).rejects.toBeInstanceOf(StepError);
    expect(sends).toBe(1);
  });

  it('keeps the signature on the error when a sent transaction never confirms', async () => {
    const { conn } = fakeConn({ status: 'unknown', blockHeight: 900 });
    let sends = 0;
    const err = await sendStep({
      build,
      connection: conn,
      send: async () => {
        sends += 1;
        return 'SIG-UNSEEN';
      },
      attempts: 1,
    }).catch((e) => e);
    expect(err).toBeInstanceOf(StepError);
    expect((err as StepError).sig).toBe('SIG-UNSEEN');
    expect(sends).toBe(1);
  });
});
