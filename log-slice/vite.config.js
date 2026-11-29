import { defineConfig } from 'vite';

// The sandbox serves previews from <port>-<sandbox>.e2b.app, so the dev server
// has to accept arbitrary Host headers. Nothing here is exposed beyond the
// sandbox proxy.
export default defineConfig({
  server: {
    host: '0.0.0.0',
    port: 5173,
    strictPort: false,
    allowedHosts: true,
    headers: {
      'Access-Control-Allow-Origin': '*',
    },
  },
  preview: { host: '0.0.0.0', allowedHosts: true },
  build: { target: 'es2020' },
});
