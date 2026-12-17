import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  test: {
    environment: 'jsdom',
    setupFiles: './src/tests/setup.js',
    globals: true,
    exclude: ['**/node_modules/**', '**/e2e/**'],
    // Le cache disque de Vitest 5 (node_modules/.vitest-cache) se corrompt sous Windows
    // et fait échouer tous les tests ("Vitest failed to find the runner").
    fsModuleCache: false,
  },
})