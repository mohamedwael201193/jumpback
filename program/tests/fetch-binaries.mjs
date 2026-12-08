// Fetches the binaries the tests run against, straight from devnet, and pins
// them by sha256. No .so is committed: each run either reuses the cached ELF in
// .binaries/ (verified against the pinned hash) or re-downloads the exact bytes
// that are installed on chain right now, and prints the slot it read them at.
//
//   resolver  9Gcq1FxxE4sPwL3E4cZJtw5Djq28t9wPuC5RitQYyYpa  <- the program under test (pinned)
//   pm-AMM    GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y  <- the market program the resolver CPIs
//   metadata  metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s  <- used by the pm-AMM's initialize_market
//
// The resolver hash is pinned strictly: if the deployed program changes, the
// suite must be re-validated against it, so a mismatch is a hard failure. The
// two third-party programs are recorded and warned about instead, so their
// upgrade does not silently pass as a green run.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const BIN_DIR = path.join(HERE, '.binaries');
const RPC = process.env.SOLANA_RPC_URL || 'https://api.devnet.solana.com';

const UPGRADEABLE_LOADER = 'BPFLoaderUpgradeab1e11111111111111111111111';

const TARGETS = [
  {
    name: 'resolver',
    programId: '9Gcq1FxxE4sPwL3E4cZJtw5Djq28t9wPuC5RitQYyYpa',
    sha256: '651f5a23fd4848e94ecd40ece8b1e26759e32119f32da469427d6ba277c67e23',
    bytes: 111472,
    strict: true,
  },
  {
    name: 'pmamm',
    programId: 'GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y',
    sha256: 'f8c52a12d4355fd6f1b9d82fd1e593513d7492791ec47f7e293cf697f5063460',
    bytes: 1532584,
    strict: false,
  },
  {
    name: 'metadata',
    programId: 'metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s',
    sha256: 'bb0842f6d5740eabe8f9fb3b723b9ecd89cadf9f48ef9ad6a9dc6cfa8a9658e4',
    bytes: 1295344,
    strict: false,
  },
];

const sha256 = (b) => crypto.createHash('sha256').update(b).digest('hex');
const b58 = (d) => {
  const A = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
  let n = BigInt('0x' + (Buffer.from(d).toString('hex') || '0'));
  let s = '';
  while (n > 0n) { s = A[Number(n % 58n)] + s; n /= 58n; }
  for (const byte of d) { if (byte === 0) s = '1' + s; else break; }
  return s || '1';
};

async function rpc(method, params) {
  const res = await fetch(RPC, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
  if (!res.ok) throw new Error(`${RPC} ${method}: HTTP ${res.status}`);
  const body = await res.json();
  if (body.error) throw new Error(`${RPC} ${method}: ${JSON.stringify(body.error)}`);
  return body.result;
}

async function fetchProgram({ programId }) {
  const r = await rpc('getAccountInfo', [programId, { encoding: 'base64' }]);
  if (!r.value) throw new Error(`program ${programId} not found on devnet`);
  const slot = r.context.slot;
  const raw = Buffer.from(r.value.data[0], 'base64');
  if (r.value.owner === UPGRADEABLE_LOADER) {
    const programData = b58(raw.subarray(4, 36));
    const p = await rpc('getAccountInfo', [programData, { encoding: 'base64' }]);
    const pd = Buffer.from(p.value.data[0], 'base64');
    // ProgramData header: 4-byte tag, 8-byte slot, 1-byte authority option,
    // 32-byte authority = 45 bytes, then the ELF.
    return { elf: pd.subarray(45), slot: p.context.slot, programData };
  }
  return { elf: raw, slot, programData: null };
}

async function main() {
  fs.mkdirSync(BIN_DIR, { recursive: true });
  const manifest = { rpc: RPC, fetchedAt: new Date().toISOString(), programs: [] };
  let hardFailure = false;

  for (const t of TARGETS) {
    const file = path.join(BIN_DIR, `${t.name}.so`);
    let entry = { name: t.name, programId: t.programId, file };

    const cached = fs.existsSync(file) ? fs.readFileSync(file) : null;
    if (cached && sha256(cached) === t.sha256) {
      entry = { ...entry, source: 'cache', bytes: cached.length, sha256: t.sha256 };
      console.log(`${t.name.padEnd(9)} cached  ${t.sha256.slice(0, 12)}…  ${cached.length} B`);
      manifest.programs.push(entry);
      continue;
    }

    const { elf, slot, programData } = await fetchProgram(t);
    const hash = sha256(elf);
    entry = { ...entry, source: 'devnet', slot, programData, bytes: elf.length, sha256: hash };
    fs.writeFileSync(file, elf);

    const okBytes = elf.length === t.bytes;
    const okHash = hash === t.sha256;
    console.log(`${t.name.padEnd(9)} devnet  slot ${slot}  ${hash.slice(0, 12)}…  ${elf.length} B`
      + `${okHash && okBytes ? '' : '  (pinned ' + t.sha256.slice(0, 12) + '… ' + t.bytes + ' B)'}`);

    if (!okHash || !okBytes) {
      if (t.strict) {
        hardFailure = true;
        console.error(`\n  FAIL: ${t.name} is not the binary this suite was validated against.`);
        console.error(`  Delete ${file} only if you are re-validating the suite against a new build.`);
      } else {
        console.warn(`  WARN: ${t.name} changed since this suite was written; the run below used the new bytes.`);
      }
    }
    manifest.programs.push(entry);
  }

  fs.writeFileSync(path.join(BIN_DIR, 'manifest.json'), JSON.stringify(manifest, null, 2));
  if (hardFailure) process.exit(1);
  console.log(`\nmanifest: ${path.join(BIN_DIR, 'manifest.json')}`);
}

main().catch((e) => { console.error(e.message); process.exit(1); });
