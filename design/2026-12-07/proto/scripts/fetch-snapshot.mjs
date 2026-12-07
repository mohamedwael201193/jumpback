// Fetch REAL devnet data for the Jumpback design prototype snapshot.
// Devnet only. No keys, no signing, read-only getAccountInfo.
import fs from 'node:fs';
const RPC = 'https://api.devnet.solana.com';
const PYTH = '7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE';
const LADDER = 'EhbFo44R7sNneFNsZRXPL2eot38WpWsV9pnJ4m4V1QYJ';
const PROGRAM = '9Gcq1FxxE4sPwL3E4cZJtw5Djq28t9wPuC5RitQYyYpa';
async function rpc(method, params) {
  const r = await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
  const j = await r.json();
  if (j.error) throw new Error(method + ': ' + JSON.stringify(j.error));
  return j.result;
}
const nowIso = new Date().toISOString();
const slot = await rpc('getSlot', []);
const pyth = await rpc('getAccountInfo', [PYTH, { encoding: 'base64' }]);
const ladder = await rpc('getAccountInfo', [LADDER, { encoding: 'base64' }]);
const prog = await rpc('getAccountInfo', [PROGRAM, { encoding: 'base64' }]);
const pb = Buffer.from(pyth.value.data[0], 'base64');
const lb = Buffer.from(ladder.value.data[0], 'base64');
// Scan pyth account for plausible i64 fields
const scan = [];
for (let o = 0; o + 8 <= pb.length; o += 1) {
  const v = pb.readBigInt64LE(o);
  if (v > 1000000000n && v < 10000000000n) scan.push({ off: o, kind: 'price?', v: v.toString() });
  if (v > 1700000000n && v < 2000000000n) scan.push({ off: o, kind: 'unix?', v: v.toString() });
}
console.log('pyth len', pb.length, 'owner', pyth.value.owner, 'slot', slot);
console.log('scan', JSON.stringify(scan, null, 1));
console.log('pyth expo i32 @', pb.readInt32LE(0), pb.readInt32LE(8));
for (const o of [24, 25, 28, 29, 32, 33, 36, 40, 41, 44, 48, 52, 56, 60, 64, 68, 72, 76, 80, 84, 88, 92, 93, 96, 100, 101, 104, 105]) {
  if (o + 4 <= pb.length) console.log('i32@' + o, pb.readInt32LE(o), 'i64@' + o, o + 8 <= pb.length ? pb.readBigInt64LE(o).toString() : '');
}
console.log('ladder len', lb.length, 'owner', ladder.value.owner);
console.log('ladder tag', lb[0], 'bump', lb[1], 'ladder_id', lb.readBigUInt64LE(2).toString(),
  'end_ts', lb.readBigInt64LE(10).toString(), 'expo', lb.readInt32LE(18),
  'base_sol', lb.readBigInt64LE(22).toString(), 'base_pub', lb.readBigInt64LE(30).toString(),
  'creator', lb.subarray(38, 70).toString('hex'));
console.log('program len', prog.value.data ? Buffer.from(prog.value.data[0], 'base64').length : null, 'owner', prog.value.owner, 'executable', prog.value.executable);
fs.writeFileSync('/home/hatch/workspace/jumpback/design/2026-12-07/proto/scripts/_pyth-scan.json', JSON.stringify({ nowIso, slot, scan, pythLen: pb.length, ladderLen: lb.length }, null, 2));
