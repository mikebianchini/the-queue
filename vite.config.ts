import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { queueApiPlugin } from './server/viteApiPlugin';

// Unique id for each production build. The running app compares its own id with
// the one in /version.json to detect that a newer version has been deployed.
const APP_VERSION = new Date().toISOString();

function appVersionPlugin(): Plugin {
  return {
    name: 'the-queue-app-version',
    apply: 'build',
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'version.json',
        source: JSON.stringify({ version: APP_VERSION }),
      });
    },
  };
}

export default defineConfig({
  base: './',
  define: {
    __APP_VERSION__: JSON.stringify(APP_VERSION),
  },
  plugins: [react(), tailwindcss(), queueApiPlugin(), appVersionPlugin()],
  server: {
    host: true,
    port: 5173,
  },
});
