import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

const studio = { host: '127.0.0.1', port: 4399, strictPort: true };

export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          translations: [fileURLToPath(new URL('./src/i18n/messages.js', import.meta.url))],
          gameplay: [fileURLToPath(new URL('./src/gameplay/registry.js', import.meta.url))],
        },
      },
    },
  },
  preview: studio,
  server: {
    ...studio,
    cors: false,
    fs: { deny: ['.env', '.env.*', '*.{crt,pem,key,db,sqlite}', '**/.git/**', '**/backend/data/**'] },
    proxy: {
      // 前端 -> 后端 API 代理，打通三层通信
      '/api': {
        target: process.env.VITE_BACKEND_URL || 'http://127.0.0.1:7500',
        changeOrigin: true,
      },
    },
  },
});
