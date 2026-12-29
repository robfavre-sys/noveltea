import react from '@vitejs/plugin-react'
import { resolve } from 'node:path'
import { defineConfig } from 'electron-vite'

export default defineConfig({
  main: {},
  preload: {},
  renderer: { plugins: [react()], base: '/', worker: { format: 'es' }, build: { rollupOptions: { input: resolve('src/renderer/index.html') } } }
})
