import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// The app is a static SPA: no backend, no network calls. WebHID is used directly
// from the browser when the user asks for a live device.
export default defineConfig({
  // Relative asset URLs let the same build be served at / or under a subpath.
  base: './',
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    port: 5183,
    strictPort: false,
  },
  preview: {
    host: '127.0.0.1',
    port: 4183,
    strictPort: false,
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
