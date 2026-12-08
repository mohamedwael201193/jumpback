// Devnet drip for the in-page demo wallet. No Solana library: plain JSON-RPC and a
// hand-built legacy transaction, because a native or ESM-only dependency inside the
// function bundle is what broke the first version at runtime on Vercel.
//
// POST { pubkey, mode }  mode: "sol" (default) | "usdc"
//   sol  -> sends DRIP_SOL lamports from the funder to the visitor (creates nothing else)
//   usdc -> sends DRIP_USDC mUSDC from the funder's token account to the visitor's, which
//           must already exist: the page calls this after its own prep transaction has
//           created the visitor's token accounts, so no PDA work is needed here.
//
// Guards: devnet only, funder configured, one drip per pubkey per mode per instance,
// per-instance budget, funder floor, and every request is a single transaction that the
// RPC simulates before it is sent.
import type { VercelRequest, VercelResponse } from "@vercel/node";
import crypto from "node:crypto";

const RPC = process.env.SOLANA_RPC_URL || "https://api.devnet.solana.com";
const USDC_MINT = process.env.USDC_MINT || "3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ";
const TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const SYSTEM_PROGRAM = "11111111111111111111111111111111";
// 0.02 SOL, not 0.01: the setup step creates eight token accounts, which is 0.0163 SOL of
// rent plus eight fees. A 0.01 drip left that transaction short and the purchase stopped
// on its first step with nothing bought.
const DRIP_SOL = Number(process.env.DRIP_SOL || 0.02);
// 8 mUSDC, not 5: a ticket costs $4.00 with the pm-AMM fee inside it, so 5 funded exactly
// one and a visitor who pressed the button twice found a dead one. Eight is two tickets, so
// the second press works, and it keeps the funder's balance going for about 53 visits rather
// than 35. Do not lower it back to a single ticket, and do not raise it without checking what
// the funder can afford: the judging window is days, not minutes.
const DRIP_USDC = Number(process.env.DRIP_USDC || 8);
const CAP_USDC = Number(process.env.DRIP_CAP_USDC || 200);
const CAP_SOL = Number(process.env.DRIP_CAP_SOL || 2);

const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
function b58decode(s: string): Uint8Array {
  const out: number[] = [];
  for (const ch of s) {
    let carry = B58.indexOf(ch);
    if (carry < 0) throw new Error("bad base58");
    for (let i = 0; i < out.length; i++) {
      carry += out[i] * 58;
      out[i] = carry & 0xff;
      carry >>= 8;
    }
    while (carry) {
      out.push(carry & 0xff);
      carry >>= 8;
    }
  }
  for (const ch of s) {
    if (ch !== "1") break;
    out.push(0);
  }
  return Uint8Array.from(out.reverse());
}
function b58encode(b: Uint8Array): string {
  const digits: number[] = [0];
  for (const byte of b) {
    let carry = byte;
    for (let i = 0; i < digits.length; i++) {
      carry += digits[i] << 8;
      digits[i] = carry % 58;
      carry = (carry / 58) | 0;
    }
    while (carry) {
      digits.push(carry % 58);
      carry = (carry / 58) | 0;
    }
  }
  let s = "";
  for (let i = digits.length - 1; i >= 0; i--) s += B58[digits[i]];
  for (const byte of b) {
    if (byte !== 0) break;
    s = "1" + s;
  }
  return s;
}
const u64 = (n: number) => {
  const b = Buffer.alloc(8);
  b.writeBigUInt64LE(BigInt(Math.round(n)));
  return b;
};
const shortvec = (n: number) => (n < 128 ? Buffer.from([n]) : Buffer.from([(n & 0x7f) | 0x80, n >> 7]));

type Ix = { programId: string; keys: { pubkey: string; isSigner: boolean; isWritable: boolean }[]; data: Buffer };

function message(feePayer: string, ixs: Ix[], blockhash: string): Buffer {
  const keys: { pubkey: string; isSigner: boolean; isWritable: boolean }[] = [];
  const add = (k: { pubkey: string; isSigner: boolean; isWritable: boolean }) => {
    const found = keys.find((x) => x.pubkey === k.pubkey);
    if (found) {
      found.isSigner = found.isSigner || k.isSigner;
      found.isWritable = found.isWritable || k.isWritable;
    } else keys.push({ ...k });
  };
  add({ pubkey: feePayer, isSigner: true, isWritable: true });
  for (const ix of ixs) for (const k of ix.keys) add(k);
  // Program ids are account keys too, appended as readonly non-signers, or the
  // program index points at nothing and the RPC rejects the transaction.
  for (const ix of ixs) add({ pubkey: ix.programId, isSigner: false, isWritable: false });
  const order = (k: any) => (k.isSigner ? (k.isWritable ? 0 : 1) : k.isWritable ? 2 : 3);
  keys.sort((a, b) => order(a) - order(b));
  const signed = keys.filter((k) => k.isSigner).length;
  const roSigned = keys.filter((k) => k.isSigner && !k.isWritable).length;
  const roUnsigned = keys.filter((k) => !k.isSigner && !k.isWritable).length;
  const parts: Buffer[] = [Buffer.from([signed, roSigned, roUnsigned]), shortvec(keys.length)];
  for (const k of keys) parts.push(Buffer.from(b58decode(k.pubkey)));
  parts.push(Buffer.from(b58decode(blockhash)));
  parts.push(shortvec(ixs.length));
  for (const ix of ixs) {
    parts.push(Buffer.from([keys.findIndex((k) => k.pubkey === ix.programId)]));
    parts.push(shortvec(ix.keys.length));
    for (const k of ix.keys) parts.push(Buffer.from([keys.findIndex((x) => x.pubkey === k.pubkey)]));
    parts.push(shortvec(ix.data.length));
    parts.push(ix.data);
  }
  return Buffer.concat(parts);
}

async function rpc(method: string, params: any[]) {
  const r = await fetch(RPC, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  const j: any = await r.json();
  if (j.error) throw new Error(`${method}: ${JSON.stringify(j.error).slice(0, 160)}`);
  return j.result;
}

const seen = new Set<string>();
let spentSol = 0;
let spentUsdc = 0;

// PKCS8 DER prefix for an Ed25519 private key: the 16-byte header Node expects,
// followed by the 32-byte seed.
const PKCS8_ED25519_PREFIX = "302e020100300506032b657004220420";

function privateKeyFromSeed(seed: Uint8Array) {
  return crypto.createPrivateKey({
    key: Buffer.concat([Buffer.from(PKCS8_ED25519_PREFIX, "hex"), Buffer.from(seed)]),
    format: "der",
    type: "pkcs8",
  });
}

function funderFrom(raw: string): string {
  const secret = Uint8Array.from(JSON.parse(raw));
  const seed = secret.slice(0, 32);
  // Derive the public key from the private key (the documented path), then take
  // the 32 raw bytes that follow the SPKI header.
  const spki = crypto.createPublicKey(privateKeyFromSeed(seed)).export({ format: "der", type: "spki" }) as Buffer;
  return b58encode(spki.subarray(12));
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader("cache-control", "no-store");
  if (!/devnet/.test(RPC)) return res.status(500).json({ error: "not a devnet RPC" });
  const rawEnv = process.env.DEMO_FUNDER_KEYPAIR || "";
  if (!rawEnv) return res.status(503).json({ error: "demo funder not configured" });

  // GET: what the demo wallet has left, and roughly how many visits that covers.
  // The page states the limit rather than letting a visitor discover it, so this
  // is a live read of the funder's own balances, not a number we typed.
  if (req.method === "GET") {
    try {
      const funder = funderFrom(rawEnv);
      const [bal, owned] = await Promise.all([
        rpc("getBalance", [funder]),
        rpc("getTokenAccountsByOwner", [funder, { mint: USDC_MINT }, { encoding: "jsonParsed" }]),
      ]);
      const sol = (bal?.value ?? 0) / 1e9;
      const usdc = owned?.value?.[0]?.account?.data?.parsed?.info?.tokenAmount?.uiAmount ?? 0;
      // A visit needs one SOL drip (fees) and one mUSDC drip (the ticket), so the
      // tighter of the two sets the count. The funder keeps 0.02 SOL for its own fees.
      const bySol = Math.floor(Math.max(0, sol - 0.02) / DRIP_SOL);
      const byUsdc = Math.floor(usdc / DRIP_USDC);
      const capSol = Math.max(0, Math.floor(CAP_SOL / DRIP_SOL) - spentSol);
      const capUsdc = Math.max(0, Math.floor(CAP_USDC / DRIP_USDC) - spentUsdc);
      return res.status(200).json({
        funder, sol, usdc, visits: Math.max(0, Math.min(bySol, byUsdc, capSol, capUsdc)),
        perVisitSol: DRIP_SOL, perVisitUsdc: DRIP_USDC,
      });
    } catch (e: any) {
      return res.status(502).json({ error: String(e?.message || e).slice(0, 200) });
    }
  }
  if (req.method !== "POST") return res.status(405).json({ error: "GET or POST only" });

  const mode = String((req.body || {}).mode || "sol");
  let visitor: string;
  try {
    const bytes = b58decode(String((req.body || {}).pubkey || ""));
    if (bytes.length !== 32) throw new Error("not 32 bytes");
    visitor = b58encode(bytes);
  } catch {
    return res.status(400).json({ error: "bad pubkey" });
  }
  const key = `${visitor}:${mode}`;
  if (seen.has(key)) return res.status(429).json({ error: "already dripped" });
  if (mode === "sol" && spentSol + DRIP_SOL > CAP_SOL) return res.status(429).json({ error: "SOL budget spent" });
  if (mode === "usdc" && spentUsdc + DRIP_USDC > CAP_USDC) return res.status(429).json({ error: "mUSDC budget spent" });
  if (mode !== "sol" && mode !== "usdc") return res.status(400).json({ error: "mode must be sol or usdc" });

  const raw = rawEnv;
  const secret = Uint8Array.from(JSON.parse(raw));
  const seed = secret.slice(0, 32);
  const funder = funderFrom(raw);

  try {
    const bal = await rpc("getBalance", [funder]);
    if (bal.value < 20_000_000) return res.status(503).json({ error: "funder is low on SOL" });

    let ix: Ix;
    if (mode === "sol") {
      ix = {
        programId: SYSTEM_PROGRAM,
        keys: [
          { pubkey: funder, isSigner: true, isWritable: true },
          { pubkey: visitor, isSigner: false, isWritable: true },
        ],
        data: Buffer.concat([Buffer.from([2, 0, 0, 0]), u64(DRIP_SOL * 1e9)]),
      };
    } else {
      const owned: any = await rpc("getTokenAccountsByOwner", [funder, { mint: USDC_MINT }, { encoding: "jsonParsed" }]);
      if (!owned.value?.length) return res.status(503).json({ error: "funder holds no mUSDC account" });
      const src = owned.value[0].pubkey;
      const dsts: any = await rpc("getTokenAccountsByOwner", [visitor, { mint: USDC_MINT }, { encoding: "jsonParsed" }]);
      if (!dsts.value?.length) return res.status(409).json({ error: "visitor has no mUSDC account yet" });
      ix = {
        programId: TOKEN_PROGRAM,
        keys: [
          { pubkey: src, isSigner: false, isWritable: true },
          { pubkey: dsts.value[0].pubkey, isSigner: false, isWritable: true },
          { pubkey: funder, isSigner: true, isWritable: false },
        ],
        data: Buffer.concat([Buffer.from([3]), u64(DRIP_USDC * 1e6)]),
      };
    }

    const bh = await rpc("getLatestBlockhash", [{ commitment: "confirmed" }]);
    const blockhash = bh?.value?.blockhash;
    if (!blockhash) return res.status(502).json({ error: "no blockhash" });
    const msg = message(funder, [ix], blockhash);
    const sig = crypto.sign(null, msg, privateKeyFromSeed(seed));
    const tx = Buffer.concat([shortvec(1), sig, msg]).toString("base64");
    const sent = await rpc("sendTransaction", [tx, { encoding: "base64", skipPreflight: false }]);

    if (mode === "sol") spentSol += DRIP_SOL;
    else spentUsdc += DRIP_USDC;
    seen.add(key);
    return res.status(200).json({ sig: sent, mode, amount: mode === "sol" ? DRIP_SOL : DRIP_USDC });
  } catch (e: any) {
    return res.status(502).json({ error: String(e?.message || e).slice(0, 220), stack: String(e?.stack || "").split("\n").slice(0,5).join(" | ") });
  }
}
