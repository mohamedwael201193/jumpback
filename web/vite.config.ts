import { defineConfig } from 'vite';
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
});
