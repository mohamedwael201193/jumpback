// The program's own counters, on the site's own origin.
//
// This is the same read the app does in the browser (web/src/chain/census.ts): three
// getProgramAccounts calls, decoded from the account bytes. It exists because the only
// other place a /stats could come from is a service that cannot be redeployed and answers
// with a different system's numbers (1 ladder, 4 rounds), which is worse than no answer.
//
// Nothing is cached and nothing is typed by hand: every figure below is decoded at request
// time from the accounts on devnet, and readSlot says where.
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { RESOLVE_GRACE_SECONDS, settlementCounts, settlementLine } from "../src/chain/settlement.js";

const RPC = process.env.SOLANA_RPC_URL || "https://api.devnet.solana.com";
const PROGRAM = "9Gcq1FxxE4sPwL3E4cZJtw5Djq28t9wPuC5RitQYyYpa";

const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
function b58(bytes: Uint8Array): string {
  let n = 0n;
  for (const b of bytes) n = n * 256n + BigInt(b);
  let s = "";
  while (n > 0n) { s = B58[Number(n % 58n)] + s; n /= 58n; }
  for (const b of bytes) { if (b !== 0) break; s = "1" + s; }
  return s;
}

async function rpc<T>(method: string, params: unknown[]): Promise<T> {
  const r = await fetch(RPC, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  const j: any = await r.json().catch(() => null);
  if (!j) throw new Error(`${method}: the RPC did not answer with JSON (HTTP ${r.status})`);
  if (j.error) throw new Error(`${method}: ${String(j.error.message || JSON.stringify(j.error)).slice(0, 160)}`);
  return j.result as T;
}

type Acct = { pubkey: string; account: { data: [string, string] } };

async function gpa(dataSize: number): Promise<Acct[]> {
  const out = await rpc<Acct[]>("getProgramAccounts", [
    PROGRAM,
    { encoding: "base64", filters: [{ dataSize }] },
  ]);
  return Array.isArray(out) ? out : [];
}

const bytesOf = (b64: string) => new Uint8Array(Buffer.from(b64, "base64"));
const u64 = (d: Uint8Array, o: number) => Number(new DataView(d.buffer, d.byteOffset).getBigUint64(o, true));
const i64 = (d: Uint8Array, o: number) => Number(new DataView(d.buffer, d.byteOffset).getBigInt64(o, true));

const REPO_RECORDS = "https://raw.githubusercontent.com/mohamedwael201193/jumpback/main/api/src";

// The two records that say who a wallet is, read server-side so a browser never depends on a
// CDN edge that may be holding an older copy. A failed read returns null and the page falls
// back to printing the wallet as unclassified, never as a user.
async function record(name: string): Promise<any> {
  const fallback = new Promise<null>((resolve) => setTimeout(() => resolve(null), 2500));
  const read = fetch(`${REPO_RECORDS}/${name}?t=${Date.now()}`, { headers: { "cache-control": "no-cache" } })
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null);
  try {
    return await Promise.race([read, fallback]);
  } catch {
    return null;
  }
}

function redact(url: string): string {
  return url.replace(/([?&](?:api-)?key=)[^&]*/i, "$1***");
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader("cache-control", "no-store");
  if (req.method !== "GET" && req.method !== "HEAD") return res.status(405).json({ error: "GET only" });
  const readAt = new Date().toISOString();
  try {
    const [ticketsRaw, laddersRaw, roundsRaw, slot] = await Promise.all([
      gpa(242), gpa(70), gpa(174), rpc<number>("getSlot", [{ commitment: "finalized" }]),
    ]);
    const now = Date.now() / 1000;
    const rounds = roundsRaw.map(({ account }) => {
      const d = bytesOf(account.data[0]);
      return { endTs: i64(d, 83), state: d[115], hasPrint: d[133] === 1 };
    });
    const owners = ticketsRaw.map(({ account }) => b58(bytesOf(account.data[0]).subarray(10, 42)));
    const wallets = [...new Set(owners)];
    // Settlement state comes from the one shared rule: an unsettled rung inside the
    // 600-second resolve grace is normal, and only a rung past the grace is late.
    const settle = settlementCounts(rounds.map((r) => ({ endTs: r.endTs, settled: r.state === 1 })), now);
    const counts = {
      tickets: ticketsRaw.length,
      rungs: rounds.length,
      prints: rounds.filter((r) => r.hasPrint).length,
      settled: settle.settled,
      late: settle.overdue,
      inGrace: settle.inGrace,
      openBeforeEnd: settle.openBeforeEnd,
      ladders: laddersRaw.length,
      wallets: wallets.length,
    };
    const [teamFile, auditFile] = await Promise.all([record("team-wallets.json"), record("audit-purchases.json")]);
    const team = Array.isArray(teamFile?.wallets)
      ? teamFile.wallets.map((w: any) => ({ pubkey: String(w?.pubkey || ""), class: String(w?.class || "unknown") })).filter((w: any) => w.pubkey)
      : null;
    const audit = Array.isArray(auditFile?.purchases)
      ? auditFile.purchases.map((x: any) => ({
          wallet: String(x?.wallet || ""),
          ticket: String(x?.ticket || ""),
          createdAt: String(x?.createdAt || ""),
          note: x?.note ? String(x.note) : undefined,
        })).filter((x: any) => x.wallet)
      : null;
    return res.status(200).json({
      service: "jumpback-web-stats",
      network: "devnet",
      program: PROGRAM,
      source: "getProgramAccounts on the resolver program, decoded at request time",
      counts,
      buyingWallets: wallets.slice().sort(),
      records: { team, audit },
      readSlot: slot,
      readAt,
      rpc: redact(RPC),
      statement:
        `Decoded from the program's own accounts at finalized slot ${slot}: ${counts.tickets} tickets bought, ` +
        `${counts.rungs} rungs created, ${counts.prints} with a print recorded, ${counts.settled} settled, ` +
        `${counts.late} open past the ${RESOLVE_GRACE_SECONDS}-second resolve grace, across ${counts.ladders} ladders and ${counts.wallets} buying wallets. ` +
        "Each buying wallet is matched against two recorded lists: api/src/team-wallets.json (keys we hold, " +
        "wallets we operate, wallets we funded) and api/src/audit-purchases.json (purchases we ran from a wallet " +
        "on neither list). Being on neither list means only that we cannot place the wallet, so it is counted as " +
        "unclassified and never as an outside user: the lists identify our own wallets, they cannot prove a " +
        "stranger used the product. " +
        settlementLine(settle),
    });
  } catch (e: any) {
    return res.status(502).json({
      ok: false,
      readAt,
      program: PROGRAM,
      error: String(e?.message || e).slice(0, 240),
      rpc: redact(RPC),
    });
  }
}
