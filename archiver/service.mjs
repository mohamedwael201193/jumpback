// Jumpback print archiver.
//
// The sponsored Pyth account holds one update at a time, so the print stamped at a
// ladder's expiry second is gone a second later. This service polls that account,
// stores every distinct update (its exact bytes, its publish_time and the
// prev_publish_time it carries), and serves the one stamped at a given second.
//
// This is evidence, not a recovery path. What it stores are the raw bytes of the push
// account, and the Pyth receiver will not accept those back: it takes a guardian-signed
// VAA. The signed-update endpoint needs a Pyth API key, which this repo has none of, so
// an archived update cannot be turned into one the program would accept. See the note
// under the README's traction table.
//
// Endpoints
//   GET /health              liveness and counters
//   GET /print?ts=<unix>     the archived update whose publish_time == ts
//   GET /print/after?ts=     the first archived update with publish_time >= ts
//   GET /recent?n=20         the last n updates, metadata only
import http from 'node:http';
import fs from 'node:fs';
import { Connection, PublicKey } from '@solana/web3.js';

const RPC = process.env.RPC_URL || 'https://api.devnet.solana.com';
const FEED = new PublicKey(process.env.PYTH_FEED || '7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE');
const PORT = Number(process.env.PORT || 8080);
const STORE = process.env.STORE_FILE || './prints.jsonl';
const POLL_MS = Number(process.env.POLL_MS || 400);
const TOKEN = process.env.ARCHIVER_TOKEN || '';

const conn = new Connection(RPC, 'confirmed');
const index = new Map(); // publish_time -> row
let polls = 0, stored = 0, errors = 0, lastPublish = 0, lastError = '';

function loadExisting() {
  if (!fs.existsSync(STORE)) return;
  for (const line of fs.readFileSync(STORE, 'utf8').split('\n')) {
    if (!line.trim()) continue;
    try { const r = JSON.parse(line); index.set(r.publish_time, r); } catch { /* skip a torn line */ }
  }
}

function readUpdate(data) {
  if (!data || data.length < 134) return null;
  if (data[40] !== 1) return null; // Full verification only
  const price = data.readBigInt64LE(73);
  const conf = data.readBigUInt64LE(81);
  const expo = data.readInt32LE(89);
  const publish_time = Number(data.readBigInt64LE(93));
  const prev_publish_time = Number(data.readBigInt64LE(101));
  if (price <= 0n) return null;
  return { price: price.toString(), conf: conf.toString(), expo, publish_time, prev_publish_time };
}

async function poll() {
  polls++;
  try {
    const info = await conn.getAccountInfo(FEED, 'confirmed');
    if (!info) throw new Error('feed account missing');
    const u = readUpdate(info.data);
    if (!u) throw new Error('not a Full PriceUpdateV2');
    lastPublish = u.publish_time;
    if (!index.has(u.publish_time)) {
      const row = { ...u, received_at: new Date().toISOString(), owner: info.owner.toBase58(), bytes: Buffer.from(info.data).toString('base64') };
      index.set(u.publish_time, row);
      fs.appendFileSync(STORE, JSON.stringify(row) + '\n');
      stored++;
    }
  } catch (e) { errors++; lastError = String(e).slice(0, 200); }
}

const send = (res, code, body) => { const s = JSON.stringify(body); res.writeHead(code, { 'content-type': 'application/json', 'access-control-allow-origin': '*' }); res.end(s); };

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (TOKEN && url.pathname.startsWith('/print') && url.searchParams.get('token') !== TOKEN) return send(res, 401, { error: 'token' });
  if (url.pathname === '/health') {
    return send(res, 200, { ok: true, polls, stored, errors, lastPublish, lastError, rows: index.size, feed: FEED.toBase58(), rpc: RPC });
  }
  if (url.pathname === '/print') {
    const ts = Number(url.searchParams.get('ts'));
    const row = index.get(ts);
    if (!row) return send(res, 404, { error: 'no print stamped at that second', ts });
    return send(res, 200, row);
  }
  if (url.pathname === '/print/after') {
    const ts = Number(url.searchParams.get('ts'));
    const keys = [...index.keys()].filter((k) => k >= ts).sort((a, b) => a - b);
    if (!keys.length) return send(res, 404, { error: 'no print at or after that second', ts });
    return send(res, 200, index.get(keys[0]));
  }
  if (url.pathname === '/recent') {
    const n = Math.min(Number(url.searchParams.get('n') || 20), 500);
    const keys = [...index.keys()].sort((a, b) => b - a).slice(0, n);
    return send(res, 200, keys.map((k) => { const r = index.get(k); return { publish_time: r.publish_time, prev_publish_time: r.prev_publish_time, price: r.price, received_at: r.received_at }; }));
  }
  send(res, 404, { error: 'not found' });
}).listen(PORT, () => console.log(`archiver listening on ${PORT}, feed ${FEED.toBase58()}`));

loadExisting();
setInterval(poll, POLL_MS);
poll();
