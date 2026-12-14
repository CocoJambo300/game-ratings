/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // Mini App is served from the host root (https://app<app_id>.tgcloud.ai/).
  base: '/',
  server: { host: true, port: 5173 },
  test: {
    // Server tests live outside tgcloud/ so they are never deployed.
    include: ['src/**/*.test.ts', 'test/**/*.test.js'],
    environment: 'node',
  },
});
