// JSON-RPC proxy for the browser. The app reads devnet through /rpc, and without
// this function every read went straight at the public endpoint and was rate
// limited (429) within one page load, which is why quotes sat blank.
//
// What it does: forwards the JSON-RPC body to one devnet endpoint, caches the read
// methods that repeat inside a page load for a couple of seconds, retries a 429
// with a short backoff, and answers a JSON-RPC error the app can render instead of
// a 405 or an HTML page.
//
// POST only. No key is required and none is stored here: the upstream is the public
// devnet endpoint unless SOLANA_RPC_URL is set in the project environment.
import type { VercelRequest, VercelResponse } from "@vercel/node";

const UPSTREAM = process.env.SOLANA_RPC_URL || "https://api.devnet.solana.com";

// Read methods that repeat within one page load. Two seconds is long enough to
// collapse a burst from a single render and short enough that a judge never sees
// a stale price; getSlot moves every 400 ms, so it gets the shortest window.
const CACHE_TTL_MS: Record<string, number> = {
  getAccountInfo: 2000,
  getMultipleAccounts: 2000,
  getTokenAccountBalance: 2000,
  getBalance: 2000,
  getTokenAccountsByOwner: 4000,
  getProgramAccounts: 4000,
  getLatestBlockhash: 1000,
  getSlot: 500,
};

type Entry = { at: number; body: string };

// Module scope survives between invocations of a warm function, which is exactly
// the window that matters here. It is a cache, never a source of truth: a miss
// simply goes upstream.
const cache = new Map<string, Entry>();

function cacheKey(method: string, params: unknown): string {
  return method + ":" + JSON.stringify(params ?? null);
}

async function callUpstream(payload: any, attempt = 0): Promise<Response> {
  const r = await fetch(UPSTREAM, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
  // 429 and 5xx are worth one more try each; anything else is the caller's problem.
  if ((r.status === 429 || r.status >= 500) && attempt < 2) {
    await new Promise((res) => setTimeout(res, 150 * (attempt + 1)));
    return callUpstream(payload, attempt + 1);
  }
  return r;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader("cache-control", "no-store");
  if (req.method !== "POST") {
    return res.status(405).json({ error: "POST only" });
  }
  if (!/devnet/.test(UPSTREAM)) {
    return res.status(500).json({ error: "not a devnet RPC" });
  }

  let payload: any = req.body;
  if (typeof payload === "string") {
    try {
      payload = JSON.parse(payload);
    } catch {
      return res.status(400).json({ error: "body is not JSON" });
    }
  }
  if (!payload || typeof payload !== "object" || typeof payload.method !== "string") {
    return res.status(400).json({ error: "not a JSON-RPC request" });
  }

  const method: string = payload.method;
  const ttl = CACHE_TTL_MS[method];
  const key = ttl ? cacheKey(method, payload.params) : "";
  if (ttl) {
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < ttl) {
      res.setHeader("x-jb-cache", "hit");
      return res.status(200).send(hit.body);
    }
  }

  try {
    const upstream = await callUpstream(payload);
    const body = await upstream.text();
    if (upstream.status !== 200) {
      // Hand back a JSON-RPC shaped error so the app can show one sentence
      // instead of failing to parse a page.
      return res.status(200).json({
        jsonrpc: "2.0",
        id: payload.id ?? 1,
        error: { code: -32005, message: `upstream ${upstream.status}` },
      });
    }
    if (ttl) cache.set(key, { at: Date.now(), body });
    res.setHeader("x-jb-cache", "miss");
    return res.status(200).send(body);
  } catch (e: any) {
    return res.status(200).json({
      jsonrpc: "2.0",
      id: payload.id ?? 1,
      error: { code: -32005, message: String(e?.message || e).slice(0, 160) },
    });
  }
}
