// The build identity, answered from the chain instead of from a service we cannot
// redeploy. Reads the ProgramData account on devnet, hashes the ELF it holds, and
// compares that against api/src/program-build.json, which is generated from the
// chain by `npm run chain:build` and is the only place these numbers are written
// down. Nothing here is typed by hand.
import type { VercelRequest, VercelResponse } from "@vercel/node";
import crypto from "node:crypto";
import build from "../../api/src/program-build.json";

const RPC = process.env.SOLANA_RPC_URL || "https://api.devnet.solana.com";
const HEADER_BYTES = build.headerBytes;

export default async function handler(_req: VercelRequest, res: VercelResponse) {
  res.setHeader("cache-control", "no-store");
  if (!/devnet/.test(RPC)) return res.status(500).json({ error: "not a devnet RPC" });
  try {
    const r = await fetch(RPC, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "getAccountInfo",
        params: [build.programData, { encoding: "base64", commitment: "confirmed" }],
      }),
    });
    const j: any = await r.json();
    const encoded = j?.result?.value?.data?.[0];
    if (!encoded) {
      return res.status(502).json({ error: "no ProgramData account returned", upstream: j?.error ?? null });
    }
    const bytes = Buffer.from(encoded, "base64");
    const elf = bytes.subarray(HEADER_BYTES);
    const sha256 = crypto.createHash("sha256").update(elf).digest("hex");
    const slot: number | null = j?.result?.context?.slot ?? null;
    res.status(200).json({
      network: build.network,
      programId: build.programId,
      programData: build.programData,
      elfBytes: elf.length,
      elfSha256: sha256,
      slot,
      upgradeAuthority: build.upgradeAuthority,
      expected: {
        elfBytes: build.elfBytes,
        elfSha256: build.elfSha256,
        lastDeploySlot: build.lastDeploySlot,
        upgradeTx: build.upgradeTx,
        readAt: build.readAt,
        readCommand: build.readCommand,
      },
      matchesPublishedBuild: sha256 === build.elfSha256 && elf.length === build.elfBytes,
    });
  } catch (e: any) {
    res.status(502).json({ error: String(e?.message || e).slice(0, 200) });
  }
}
