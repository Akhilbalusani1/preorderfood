import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  // Inlined fonts and images would be blocked by the content security policy.
  build: { assetsInlineLimit: 0, target: 'es2022' },
  server: { port: 5173, strictPort: true, proxy: { '/api': 'http://localhost:4000' } },
});
