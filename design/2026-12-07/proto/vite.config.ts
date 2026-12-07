import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { heliusKey } from './scripts/helius-key.mjs';

// Dev-server /rpc proxy → Helius devnet. The key is read server-side only
// (scripts/helius-key.mjs) and is NEVER in the bundle, the repo, or a log:
// it is set on the outgoing proxy request path, which the browser never sees.
// Without a key the proxy is disabled and the app falls back to the keyless
// public devnet RPC (see src/live.ts).
const KEY = heliusKey();
if (!KEY) console.warn('[vite] Helius key not found — /rpc proxy disabled; live reads use the public RPC.');

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5199,
    proxy: KEY
      ? {
          '/rpc': {
            target: 'https://devnet.helius-rpc.com',
            changeOrigin: true,
            secure: true,
            configure: (proxy) => {
              proxy.on('proxyReq', (proxyReq) => {
                proxyReq.path = `/?api-key=${KEY}`;
              });
            },
          },
        }
      : undefined,
  },
});
