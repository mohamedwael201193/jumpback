/**
 * Browser globals that @solana/web3.js needs and the browser does not have.
 * web3.js derives program addresses with Buffer internally, so this is not
 * optional and it is not ours to remove: it must be installed before any chain
 * module runs, which is why this file is the first import in main.tsx.
 */
import { Buffer as NodeBuffer } from 'buffer';

const g = globalThis as unknown as { Buffer?: typeof NodeBuffer; process?: { env: Record<string, string> } };
if (!g.Buffer) g.Buffer = NodeBuffer;
if (!g.process) g.process = { env: {} };
