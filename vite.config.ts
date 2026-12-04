import { defineConfig } from 'vite';
import { pwa } from './build/pwa-plugin';

// Base path: BASE_PATH env or `vite build --base=/play/smelt/`. Defaults to "/".
export default defineConfig({
  base: process.env.BASE_PATH || '/',
  plugins: [pwa('thin-ice')],
  server: { host: '127.0.0.1', port: 5441, strictPort: true },
  preview: { host: '127.0.0.1', port: 5442, strictPort: true },
});
