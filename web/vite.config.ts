import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// Dev-only /rpc proxy so the browser never depends on the public RPC's CORS
// behaviour while developing. In production the same path is a Vercel rewrite
// (vercel.json), and friday.ts falls back to the public endpoint on its own.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5200,
    proxy: {
      '/rpc': {
        target: 'https://api.devnet.solana.com',
        changeOrigin: true,
        rewrite: () => '/',
      },
    },
  },
  build: { target: 'es2020', chunkSizeWarningLimit: 2400 },
  // The one test builds the pm-AMM swap through @pm-amm/sdk, which pulls
  // @anchor-lang/core, a CommonJS package. Left external, Vitest cannot give its named
  // exports to the SDK and the suite dies before a single test runs ("Named export 'BN'
  // not found"). Inlining both makes Vite transform them and the suite loads.
  test: {
    server: { deps: { inline: ['@anchor-lang/core', '@pm-amm/sdk'] } },
  },
});
