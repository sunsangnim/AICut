import { defineConfig } from 'electron-vite'
import react from '@vitejs/plugin-react'
import { resolve } from 'node:path'
export default defineConfig({
  main: {}, preload: {},
  renderer: { resolve: { alias: { 'rvfc-polyfill': resolve('src/renderer/src/no-rvfc.ts') } }, plugins: [react()], optimizeDeps: { exclude: ['jassub'] }, worker: { format: 'es' } },
})
