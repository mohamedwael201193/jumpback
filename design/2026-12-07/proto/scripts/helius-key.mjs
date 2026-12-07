// Helius key reader — SERVER-SIDE ONLY. Never imported by browser code, never
// logged, never printed, never committed as a value. The key lives in the local
// env file (~/workspace/user/files/env-996061d6.txt, variable helius_api_key);
// this helper returns the value so the dev server and the capture server can
// proxy /rpc to Helius with the key in the upstream URL only. If the file or
// the line is missing, it returns null and callers fall back to the keyless
// public devnet RPC. Env files may carry trailing CRLF and duplicate key lines
// (see AGENTS.md): strip \r\n and take the FIRST match.
import { readFileSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

export function heliusKeyFile() {
  return process.env.HELIUS_KEY_FILE ?? join(homedir(), 'workspace', 'user', 'files', 'env-996061d6.txt');
}

export function heliusKey() {
  try {
    const file = heliusKeyFile();
    if (!existsSync(file)) return null;
    const text = readFileSync(file, 'utf8');
    const line = text.split('\n').find((l) => l.startsWith('helius_api_key='));
    if (!line) return null;
    const value = line.split('=').slice(1).join('=').replace(/[\r\n]+/g, '').trim();
    return value || null;
  } catch {
    return null;
  }
}

/** Full upstream Helius devnet URL (key in the query string), or null. */
export function heliusUrl() {
  const k = heliusKey();
  return k ? `https://devnet.helius-rpc.com/?api-key=${k}` : null;
}
