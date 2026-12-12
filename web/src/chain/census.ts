// Live census of what this program has actually done on devnet.
// Everything here is read from the chain at page load; nothing is a static list.
const PROGRAM = '9Gcq1FxxE4sPwL3E4cZJtw5Djq28t9wPuC5RitQYyYpa';
const PUBLIC_RPC = typeof window !== 'undefined' ? `${window.location.origin}/api/rpc` : 'https://api.devnet.solana.com';

const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
function b58(bytes: Uint8Array): string {
  let n = 0n;
  for (const b of bytes) n = n * 256n + BigInt(b);
  let s = '';
  while (n > 0n) { s = B58[Number(n % 58n)] + s; n /= 58n; }
  for (const b of bytes) { if (b !== 0) break; s = '1' + s; }
  return s;
}
const u64 = (d: Uint8Array, o: number) => Number(new DataView(d.buffer, d.byteOffset).getBigUint64(o, true));
const i64 = (d: Uint8Array, o: number) => Number(new DataView(d.buffer, d.byteOffset).getBigInt64(o, true));

async function gpa(path: string, dataSize: number): Promise<Array<{ pubkey: string; data: Uint8Array }>> {
  const body = JSON.stringify({
    jsonrpc: '2.0', id: 1, method: 'getProgramAccounts',
    params: [PROGRAM, { encoding: 'base64', filters: [{ dataSize }] }],
  });
  const j = await (await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body })).json();
  if (j.error || !Array.isArray(j.result)) throw new Error(j.error?.message || 'RPC read failed');
  return j.result.map((a: { pubkey: string; account: { data: [string, string] } }) => {
    const bin = atob(a.account.data[0]);
    const d = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) d[i] = bin.charCodeAt(i);
    return { pubkey: a.pubkey, data: d };
  });
}

export interface TicketRow {
  pubkey: string; owner: string; ladderId: number; paidUsd: number; capUsd: number;
  tokens: number[]; createdAt: number; avgCents: number;
}
export interface LadderRow { pubkey: string; ladderId: number; endTs: number; creator: string; baseUsd: number }

export interface RoundRow {
  pubkey: string; roundId: number; endTs: number; state: number; hasPrint: boolean;
  strikeUsd: number; printUsd: number;
  /** The print's publish time, from offset 125: the moment the number belongs to. */
  printPub: number;
  /** The ladder this rung belongs to, read from the round account at offset 11, the same field
   *  Settle reads. It is what links a ticket's ladder to the rungs that decided it. */
  ladderId: number;
  /** The rung's own strike offset in bps, from offset 103. */
  offsetBps: number;
  /** 0 none, 1 YES, 2 NO, from offset 116: the side this rung resolved to, as the program recorded it. */
  outcome: number;
}

export interface Census { tickets: TicketRow[]; ladders: LadderRow[]; rounds: RoundRow[]; source: 'live' | 'unavailable' }

export async function fetchCensus(): Promise<Census> {
  // PUBLIC_RPC is /api/rpc in a browser and the public endpoint elsewhere. There
  // is no separate "/rpc" attempt: on Vercel that path serves the SPA's HTML.
  for (const path of [PUBLIC_RPC]) {
    try {
      const [tRaw, lRaw, rRaw] = await Promise.all([gpa(path, 242), gpa(path, 70), gpa(path, 174)]);
      const tickets = tRaw.map(({ pubkey, data }) => {
        const tokens = [0, 1, 2, 3].map((i) => u64(data, 58 + i * 8) / 1e6);
        const paidUsd = u64(data, 218) / 1e6;
        const sum = tokens.reduce((a, b) => a + b, 0);
        return {
          pubkey, owner: b58(data.subarray(10, 42)), ladderId: u64(data, 42),
          paidUsd, capUsd: u64(data, 226) / 1e6, tokens, createdAt: i64(data, 234),
          avgCents: sum > 0 ? (paidUsd / sum) * 100 : 0,
        };
      }).sort((a, b) => b.createdAt - a.createdAt);
      const ladders = lRaw.map(({ pubkey, data }) => ({
        pubkey, ladderId: u64(data, 2), endTs: i64(data, 10), creator: b58(data.subarray(38, 70)),
        baseUsd: u64(data, 22) / 1e6,
      })).sort((a, b) => b.ladderId - a.ladderId);
      const rounds = rRaw.map(({ pubkey, data }) => ({
        pubkey, roundId: u64(data, 3), endTs: i64(data, 83), state: data[115],
        hasPrint: data[133] === 1, strikeUsd: i64(data, 107) / 1e8, printUsd: i64(data, 117) / 1e8,
        printPub: i64(data, 125),
        ladderId: u64(data, 11), offsetBps: new DataView(data.buffer, data.byteOffset).getInt32(103, true),
        outcome: data[116],
      })).sort((a, b) => b.roundId - a.roundId);
      return { tickets, ladders, rounds, source: 'live' };
    } catch { /* try the next RPC path */ }
  }
  return { tickets: [], ladders: [], rounds: [], source: 'unavailable' };
}

export const explorer = (addr: string) => `https://explorer.solana.com/address/${addr}?cluster=devnet`;
export const PROGRAM_ID = PROGRAM;
