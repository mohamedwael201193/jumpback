// Capture server: serves the built prototype (dist/) AND a same-origin /rpc
// dev proxy that forwards JSON-RPC bodies to Helius devnet.
// Why: the sandbox capture browser cannot reach api.devnet.solana.com directly
// (tunnel/proxy block), while node fetch can (verified working). The prototype
// polls /rpc first and falls back to the public RPC (see src/live.ts).
// The Helius key is SERVER-SIDE ONLY (scripts/helius-key.mjs): it is read from
// the local env file and placed in the upstream URL only — never logged, never
// in the bundle, never in the repo. Without a key the proxy falls back to the
// keyless public RPC. This server is a dev/capture tool only — never deployed.
// Usage: node scripts/serve-capture.mjs  (listens on :5199)
import { createServer } from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { heliusUrl } from './helius-key.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DIST = join(__dirname, '..', 'dist');
const PORT = 5199;
const HELIUS = heliusUrl();
const RPC = HELIUS ?? 'https://api.devnet.solana.com';
if (HELIUS) console.log('capture server: /rpc upstream is Helius devnet (key server-side only)');
else console.log('capture server: no Helius key found — /rpc upstream is the public devnet RPC');

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', `http://localhost:${PORT}`);
  if (req.method === 'POST' && url.pathname === '/rpc') {
    // Forward the JSON-RPC body to Helius (or the public RPC), return its response.
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = Buffer.concat(chunks).toString('utf8');
    try {
      const r = await fetch(RPC, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body,
      });
      const text = await r.text();
      res.writeHead(r.status, { 'content-type': 'application/json', 'access-control-allow-origin': '*' });
      res.end(text);
    } catch (e) {
      res.writeHead(502, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ jsonrpc: '2.0', error: { code: -32000, message: 'proxy upstream failed' }, id: null }));
    }
    return;
  }
  if (req.method === 'GET') {
    let path = url.pathname === '/' ? '/index.html' : url.pathname;
    let file = join(DIST, path);
    if (!existsSync(file) || !file.startsWith(DIST)) file = join(DIST, 'index.html');
    try {
      const data = readFileSync(file);
      res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
      res.end(data);
    } catch {
      res.writeHead(404, { 'content-type': 'text/plain' });
      res.end('not found');
    }
    return;
  }
  res.writeHead(405, { 'content-type': 'text/plain' });
  res.end('method not allowed');
});

server.listen(PORT, () => console.log(`capture server on http://localhost:${PORT}/ (dist + /rpc proxy)`));
