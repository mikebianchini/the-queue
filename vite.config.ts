import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { queueApiPlugin } from './server/viteApiPlugin';

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), queueApiPlugin()],
  server: {
    host: true,
    port: 5173,
  },
});
