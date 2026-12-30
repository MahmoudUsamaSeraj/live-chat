import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const api = 'http://localhost:5115'

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: true,
    // The browser sees a single origin, as it does when the API serves the built files.
    proxy: {
      '/api': api,
      '/hubs': { target: api, ws: true },
    },
  },
  build: {
    outDir: '../src/LiveChat.Api/wwwroot',
    emptyOutDir: true,
  },
})
