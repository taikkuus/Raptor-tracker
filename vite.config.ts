import {VitePWA} from 'vite-plugin-pwa';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(({command, isPreview}) => {
  const code = process.env.GOATCOUNTER_CODE ?? '';
  const enabled = command === 'build' && /^[a-z0-9][a-z0-9-]{0,48}[a-z0-9]$/.test(code);
  return {
    define: { __GOATCOUNTER_CODE__: JSON.stringify(enabled ? code : '') },
    base: command === 'build' || isPreview ? '/Raptor-tracker/' : '/',
    plugins: [react(), tailwindcss(), VitePWA({
      manifest: false,
      injectRegister: 'script',
      workbox: {
        cacheId: 'raptor-tracker',
        clientsClaim: true,
        globPatterns: ['**/*.{html,js,css,png,webmanifest}'],
        navigateFallback: null,
      },
    })],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modifyâfile watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
