import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: {
    host: '0.0.0.0',
    port: 5173,
    proxy: {
      '/geofences': { target: 'http://localhost:8080', changeOrigin: true },
      '/vehicles': { target: 'http://localhost:8080', changeOrigin: true },
      '/alerts': { target: 'http://localhost:8080', changeOrigin: true },
      '/violations': { target: 'http://localhost:8080', changeOrigin: true },
      '/simulation': { target: 'http://localhost:8080', changeOrigin: true },
      '/ws': { target: 'ws://localhost:8080', ws: true }
    }
  }
})
