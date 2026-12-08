// Is the program on chain the build this repo publishes? Answered on the site's own origin.
//
// Before this function, /api/health was caught by the rewrite that serves the app, so it
// returned the app's HTML with a 200: a health check that answers nothing, and a 200 with
// HTML at a health path is worse than a 404. This answers JSON or it fails loudly.
//
// Self-contained on purpose. A Vercel function under web/ cannot import from the api/
// tree, so nothing here uses express, pg or anything from api/src. The one thing copied
// from there is the published build hash: api/src/program-build.json, written by
// `npm run chain:build` from this same ProgramData account. The response names that file
// so a reader can check the constant against it instead of trusting it.
//
// What it reads: the ProgramData account of the upgradeable loader (4-byte enum tag, 8-byte
// slot, 1-byte option tag, 32-byte authority, then the ELF), sha256 of the ELF from byte 45,
// and a finalized slot at request time. Nothing is cached and nothing is typed by hand.
import type { VercelRequest, VercelResponse } from "@vercel/node";
import crypto from "node:crypto";

const RPC = process.env.SOLANA_RPC_URL || "https://api.devnet.solana.com";
const PROGRAM_ID = "9Gcq1FxxE4sPwL3E4cZJtw5Djq28t9wPuC5RitQYyYpa";
const PROGRAM_DATA = "72D71Mj58V5AuDtwswX2K6GWWjUvXbWu5A4q9YCQ8jRm";
const LOADER = "BPFLoaderUpgradeab1e11111111111111111111111";
const HEADER_BYTES = 45;
const PROGRAM_DATA_TAG = 3;

// api/src/program-build.json, as of the resolve-gate upgrade of 2026-12-08 (elfBytes 113168,
// deploy slot 530862078). If the program is ever upgraded, that file and this constant move
// together; a mismatch here is what this endpoint exists to report, not something to paper over.
const EXPECTED = {
  hash: "9077f825c67bcc30f2fc773afefbdc1a925cecb6159ee73a65b4ad2571c01859",
  elfBytes: 113168,
  accountBytes: 113213,
  lastDeploySlot: 530862078,
  source: "api/src/program-build.json",
};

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

/** The endpoint without its key: this response is public, and the key is not. */
function redact(url: string): string {
  return url.replace(/([?&](?:api-)?key=)[^&]*/i, "$1***");
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader("cache-control", "no-store");
  if (req.method !== "GET" && req.method !== "HEAD") {
    return res.status(405).json({ error: "GET only" });
  }
  const readAt = new Date().toISOString();
  try {
    const [acct, slot] = await Promise.all([
      rpc<{ value: { owner: string; executable: boolean; data: [string, string] } | null }>(
        "getAccountInfo",
        [PROGRAM_DATA, { encoding: "base64", commitment: "confirmed" }],
      ),
      rpc<number>("getSlot", [{ commitment: "finalized" }]),
    ]);
    if (!acct?.value) {
      return res.status(503).json({
        ok: false, matchesDeployedBuild: false, readSlot: slot, readAt,
        programId: PROGRAM_ID, programData: PROGRAM_DATA,
        error: "the ProgramData account was not found on devnet",
        rpc: redact(RPC),
      });
    }
    const data = Buffer.from(acct.value.data[0], "base64");
    const ownerOk = acct.value.owner === LOADER;
    const tag = data.length >= 4 ? data.readUInt32LE(0) : -1;
    if (!ownerOk || tag !== PROGRAM_DATA_TAG || data.length <= HEADER_BYTES) {
      return res.status(503).json({
        ok: false, matchesDeployedBuild: false, readSlot: slot, readAt,
        programId: PROGRAM_ID, programData: PROGRAM_DATA,
        programOwner: acct.value.owner,
        error: ownerOk
          ? `the account is not ProgramData (tag ${tag}, ${data.length} bytes)`
          : `the account is not owned by the upgradeable loader (owner ${acct.value.owner})`,
        rpc: redact(RPC),
      });
    }
    const hash = crypto.createHash("sha256").update(data.subarray(HEADER_BYTES)).digest("hex");
    const elfBytes = data.length - HEADER_BYTES;
    const matches = hash === EXPECTED.hash;
    const body = {
      service: "jumpback-web-health",
      network: "devnet",
      programId: PROGRAM_ID,
      programData: PROGRAM_DATA,
      programOwner: acct.value.owner,
      programHash: hash,
      programBytes: elfBytes,
      accountBytes: data.length,
      headerBytes: HEADER_BYTES,
      expectedHash: EXPECTED.hash,
      expectedElfBytes: EXPECTED.elfBytes,
      expectedSource: EXPECTED.source,
      expectedLastDeploySlot: EXPECTED.lastDeploySlot,
      matchesDeployedBuild: matches,
      readSlot: slot,
      readAt,
      rpc: redact(RPC),
      ok: matches,
      statement: matches
        ? `The program at ${PROGRAM_ID} is the build published in ${EXPECTED.source}: sha256 ${hash} over ${elfBytes} bytes of ELF, read at finalized slot ${slot}.`
        : `The program at ${PROGRAM_ID} is not the build published in ${EXPECTED.source}: on-chain sha256 ${hash} over ${elfBytes} bytes, published ${EXPECTED.hash} over ${EXPECTED.elfBytes} bytes, read at finalized slot ${slot}.`,
    };
    return res.status(matches ? 200 : 503).json(body);
  } catch (e: any) {
    return res.status(502).json({
      ok: false, matchesDeployedBuild: false, readAt,
      programId: PROGRAM_ID, programData: PROGRAM_DATA,
      error: String(e?.message || e).slice(0, 240),
      rpc: redact(RPC),
    });
  }
}
