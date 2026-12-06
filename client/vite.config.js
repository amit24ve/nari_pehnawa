import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],

  server: {
    host: '0.0.0.0', // Listen on all network interfaces
    port: 2300,
    strictPort: true,
    cors: true,
    allowedHosts: [
      'naripehnawa.com',
      'www.naripehnawa.com'
    ],
    proxy: {
      '/feed': {
        target: 'https://127.0.0.1:7100',
        changeOrigin: true,
        secure: false,
      },
      '/uploads': {
        target: 'https://127.0.0.1:7100',
        changeOrigin: true,
        secure: false,
      },
      '/api/uploads': {
        target: 'https://127.0.0.1:7100',
        changeOrigin: true,
        secure: false,
      },
      '/api': {
        target: 'https://127.0.0.1:7100',
        changeOrigin: true,
        secure: false,
        rewrite: (path) => path.replace(/^\/api/, ''),
      }
    }
  },

  preview: {
    host: '0.0.0.0',
    port: 2300,
    allowedHosts: [
      'naripehnawa.com',
      'www.naripehnawa.com'
    ],
    proxy: {
      '/feed': {
        target: 'https://127.0.0.1:7100',
        changeOrigin: true,
        secure: false,
      },
      '/uploads': {
        target: 'https://127.0.0.1:7100',
        changeOrigin: true,
        secure: false,
      },
      '/api/uploads': {
        target: 'https://127.0.0.1:7100',
        changeOrigin: true,
        secure: false,
      },
      '/api': {
        target: 'https://127.0.0.1:7100',
        changeOrigin: true,
        secure: false,
        rewrite: (path) => path.replace(/^\/api/, ''),
      }
    }
  },

  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          'react-vendor': ['react', 'react-dom', 'react-router-dom'],
          'icons-vendor': ['lucide-react'],
        },
      },
    },
  },
})