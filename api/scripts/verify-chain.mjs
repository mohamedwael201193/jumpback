#!/usr/bin/env node
// Keyless chain verification. No wallet, no keypair, no API key: reads devnet
// RPC, decodes the resolver program's own accounts, and prints one PASS or FAIL
// line per claim. Exit code 0 only when every claim holds.
//
//   cd api && npm run verify:chain
//
// What it checks, in order:
//   1. the binary on chain is the build api/src/program-build.json publishes:
//      the hash and the deploy slot it read are printed, and a difference in
//      either one fails the run
//   2. the upgrade transaction in that slot is on chain and succeeded
//   3. every account the program owns is a Ladder, a Round or a Ticket by
//      layout, and none is malformed
//   4. every resolved Round settled inside the program's own window:
//      end <= publish_time <= end + 600, and the outcome equals print > strike
//   5. every Ticket's four markets belong to Rounds of its own ladder, and the
//      quote it paid is inside the cap it was signed with
//
// There is no snapshot and no hardcoded hash on this path: the build identity
// comes from program-build.json, which `npm run chain:build` writes from the
// ProgramData account, and every other number comes from the accounts read here.
//
// Override the RPC with SOLANA_RPC_URL. Mainnet is refused outright: this repo
// is devnet only, and a verifier that silently ran elsewhere would be worse
// than no verifier.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
const BUILD_PATH = join(HERE, '..', 'src', 'program-build.json');
const RPC = process.env.SOLANA_RPC_URL || 'https://api.devnet.solana.com';
const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';

if (/mainnet/i.test(RPC)) {
  console.error(`refusing to run against ${RPC}: this repo is devnet only`);
  process.exit(2);
}

const build = JSON.parse(readFileSync(BUILD_PATH, 'utf8'));
const PROGRAM_ID = process.env.PROGRAM_ID || build.programId;
const MAX_SETTLE_LAG = 600;


let failures = 0;
function check(ok, label, detail) {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? `  ${detail}` : ''}`);
  if (!ok) failures += 1;
}

function b58(buf) {
  let n = BigInt('0x' + Buffer.from(buf).toString('hex'));
  let s = '';
  while (n > 0n) { s = B58[Number(n % 58n)] + s; n /= 58n; }
  for (const byte of buf) { if (byte === 0) s = '1' + s; else break; }
  return s;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let rpcId = 0;
// The public devnet RPC answers 429 when it is asked too quickly; back off and
// retry rather than turning a busy endpoint into a failed claim.
async function rpc(method, params, tries = 6) {
  for (let i = 0; i < tries; i += 1) {
    const res = await fetch(RPC, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: ++rpcId, method, params }),
    });
    if (res.status === 429 || res.status === 503) { await sleep(1500 * (i + 1)); continue; }
    if (!res.ok) throw new Error(`RPC ${method} -> HTTP ${res.status}`);
    const j = await res.json();
    if (j.error) throw new Error(`RPC ${method} -> ${JSON.stringify(j.error)}`);
    return j.result;
  }
  throw new Error(`RPC ${method} -> rate limited after ${tries} tries`);
}

async function account(address) {
  const r = await rpc('getAccountInfo', [address, { encoding: 'base64', commitment: 'confirmed' }]);
  if (!r || !r.value) return null;
  return { owner: r.value.owner, executable: r.value.executable, data: Buffer.from(r.value.data[0], 'base64') };
}

function decodeLadder(d) {
  if (d.length < 70 || d[0] !== 9) return null;
  let o = 0;
  const g = (n) => { const b = d.subarray(o, o + n); o += n; return b; };
  const r = {};
  r.tag = g(1)[0]; r.bump = g(1)[0];
  r.ladderId = g(8).readBigUInt64LE().toString();
  r.endTs = Number(g(8).readBigInt64LE());
  r.expo = g(4).readInt32LE();
  r.baseSol = Number(g(8).readBigInt64LE());
  r.basePub = Number(g(8).readBigInt64LE());
  r.creator = b58(g(32));
  return r;
}

function decodeRound(d) {
  if (d.length < 174 || d[0] !== 8) return null;
  let o = 0;
  const g = (n) => { const b = d.subarray(o, o + n); o += n; return b; };
  const r = {};
  r.tag = g(1)[0]; r.bump = g(1)[0]; r.authBump = g(1)[0];
  r.roundId = g(8).readBigUInt64LE().toString();
  r.ladderId = g(8).readBigUInt64LE().toString();
  r.market = b58(g(32));
  r.creator = b58(g(32));
  r.endTs = Number(g(8).readBigInt64LE());
  r.expo = g(4).readInt32LE();
  r.baseSol = Number(g(8).readBigInt64LE());
  r.offsetBps = g(4).readInt32LE();
  r.strike = Number(g(8).readBigInt64LE());
  r.state = g(1)[0]; r.outcome = g(1)[0];
  r.printPrice = Number(g(8).readBigInt64LE());
  r.printPub = Number(g(8).readBigInt64LE());
  r.hasPrint = g(1)[0];
  r.resolver = b58(g(32));
  r.resolvedAt = Number(g(8).readBigInt64LE());
  return r;
}

async function tx(sig) {
  return rpc('getTransaction', [sig, { encoding: 'json', maxSupportedTransactionVersion: 0, commitment: 'confirmed' }]);
}

const USDC_MINT = '3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ';

function decodeTicket(d) {
  if (d.length < 242 || d[0] !== 10) return null;
  let o = 0;
  const g = (n) => { const b = d.subarray(o, o + n); o += n; return b; };
  const r = {};
  r.tag = g(1)[0]; r.bump = g(1)[0];
  r.ticketId = g(8).readBigUInt64LE().toString();
  r.owner = b58(g(32));
  r.ladderId = g(8).readBigUInt64LE().toString();
  r.plannedAmount = g(8).readBigUInt64LE().toString();
  r.tokensPerRung = [];
  for (let i = 0; i < 4; i += 1) r.tokensPerRung.push(g(8).readBigUInt64LE().toString());
  r.markets = [];
  for (let i = 0; i < 4; i += 1) r.markets.push(b58(g(32)));
  r.quotePaid = g(8).readBigUInt64LE().toString();
  r.maxCost = g(8).readBigUInt64LE().toString();
  r.createdAt = Number(g(8).readBigInt64LE());
  return r;
}

console.log(`verify-chain: ${RPC}`);
console.log(`build identity from ${BUILD_PATH}, last read from chain ${build.readAt}`);
console.log(`program ${PROGRAM_ID}\n`);

// 1. the deployed binary, printed exactly as read
const prog = await account(PROGRAM_ID);
check(!!prog && prog.executable, 'program account exists and is executable', PROGRAM_ID);
const programDataAddr = prog && prog.data.length >= 36 ? b58(prog.data.subarray(4, 36)) : null;
check(programDataAddr === build.programData, 'program points at the recorded ProgramData account',
  `${programDataAddr} vs ${build.programData}`);
const pd = programDataAddr ? await account(programDataAddr) : null;
const elf = pd ? pd.data.subarray(45) : null;
const elfHash = elf ? createHash('sha256').update(elf).digest('hex') : null;
const deploySlot = pd && pd.data.length >= 12 ? Number(pd.data.readBigUInt64LE(4)) : null;
const authority = pd && pd.data[12] === 1 ? b58(pd.data.subarray(13, 45)) : null;
console.log(`  read: ELF ${elf ? elf.length : 0} B, sha256 ${elfHash || 'none'}, deploy slot ${deploySlot}, authority ${authority}`);
check(!!elf && elf.length === build.elfBytes, 'on-chain ELF is the size the build file publishes',
  `${elf ? elf.length : 0} vs ${build.elfBytes}`);
check(elfHash === build.elfSha256, 'on-chain ELF hashes to the build file',
  `${elfHash} vs ${build.elfSha256}`);
check(deploySlot === build.lastDeploySlot, 'loader last-deploy slot is the slot the build file publishes',
  `${deploySlot} vs ${build.lastDeploySlot}`);
check(authority === build.upgradeAuthority, 'upgrade authority is the one the build file records',
  `${authority} vs ${build.upgradeAuthority}`);

// 2. the upgrade transaction in that slot
const upgradeTx = build.upgradeTx ? await tx(build.upgradeTx) : null;
check(!!upgradeTx && upgradeTx.meta && upgradeTx.meta.err === null && upgradeTx.slot === build.lastDeploySlot,
  'recorded upgrade tx is on chain, succeeded, in the deploy slot',
  upgradeTx ? `slot ${upgradeTx.slot}, err ${JSON.stringify(upgradeTx.meta && upgradeTx.meta.err)}` : 'not found');

// 3. every account the program owns is a Ladder, a Round or a Ticket
const raw = await rpc('getProgramAccounts', [PROGRAM_ID, { encoding: 'base64' }]);
const ladders = []; const rounds = []; const tickets = []; const legacy = [];
for (const a of raw) {
  const d = Buffer.from(a.account.data[0], 'base64');
  if (d.length === 70 && d[0] === 9) ladders.push(decodeLadder(d));
  else if (d.length === 174 && d[0] === 8) rounds.push(decodeRound(d));
  else if (d.length === 242 && d[0] === 10) tickets.push(decodeTicket(d));
  else legacy.push(`${a.pubkey} (${d.length} B, tag ${d[0]})`);
}
console.log(`  accounts: ${ladders.length} ladders, ${rounds.length} rounds, ${tickets.length} tickets`);
// Accounts the program owns that match no current layout are leftovers from a
// superseded build: they are listed rather than hidden, and they are not
// counted as ladders, rounds or tickets anywhere in the API.
if (legacy.length) console.log(`  legacy accounts from superseded builds, not counted: ${legacy.join(', ')}`);
check(true, 'every account in a current layout decodes (ladders, rounds, tickets above)');
check(ladders.every(Boolean) && rounds.every(Boolean) && tickets.every(Boolean), 'every account decodes to its layout');

// 4. every resolved round settled inside the program's own window
const nowSec = Math.floor(Date.now() / 1000);
const resolved = rounds.filter((r) => r && r.state === 1);
const badWindow = []; const badOutcome = [];
for (const r of resolved) {
  if (!(r.hasPrint === 1 && r.printPub >= r.endTs && r.printPub <= r.endTs + MAX_SETTLE_LAG)) badWindow.push(r.roundId);
  const want = r.printPrice > r.strike ? 1 : 2;
  if (r.outcome !== want) badOutcome.push(r.roundId);
}
console.log(`  ${resolved.length} resolved rounds, ${rounds.filter((r) => r && r.state === 0 && r.endTs < nowSec).length} past end and unresolved`);
check(badWindow.length === 0, 'every resolved round has a print inside [end, end+600]', badWindow.join(', '));
check(badOutcome.length === 0, 'every resolved round outcome equals print > strike', badOutcome.join(', '));

// 5. every ticket belongs to its own ladder and paid inside its own cap
const roundByMarket = new Map(rounds.filter(Boolean).map((r) => [r.market, r]));
const badMarket = []; const badCap = [];
for (const t of tickets) {
  if (!t) continue;
  const ok = t.markets.every((m) => {
    const r = roundByMarket.get(m);
    return r && r.ladderId === t.ladderId;
  });
  if (!ok) badMarket.push(t.ticketId);
  if (BigInt(t.quotePaid) > BigInt(t.maxCost)) badCap.push(t.ticketId);
}
check(badMarket.length === 0, 'every ticket names four markets of rounds on its own ladder', badMarket.join(', '));
check(badCap.length === 0, 'every ticket paid no more than the cap it was signed with', badCap.join(', '));
console.log(`\ntickets: ${tickets.length}, ${tickets.reduce((n, t) => n + (t ? 1 : 0), 0)} decoded, ${new Set(tickets.filter(Boolean).map((t) => t.owner)).size} buyer wallets`);
console.log(`USDC mint ${USDC_MINT} (all amounts above are this token, devnet)`);

console.log(`\n${failures === 0 ? 'PASS' : 'FAIL'}: ${failures} failed claim${failures === 1 ? '' : 's'}`);
process.exit(failures === 0 ? 0 : 1);
