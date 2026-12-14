/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // '/' for tgcloud (host root); '/<repo>/' for GitHub Pages — set by the deploy workflow.
  base: process.env.BASE_PATH || '/',
  server: { host: true, port: 5173 },
  test: {
    // Server tests live outside tgcloud/ and supabase/ so they are never deployed.
    include: ['src/**/*.test.ts', 'test/**/*.test.{js,ts}'],
    environment: 'node',
  },
});
