import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.ico', 'apple-touch-icon.png'],
      manifest: {
        name: 'GreenDart Pro',
        short_name: 'GreenDart',
        description: 'Your professional darts scoring application.',
        theme_color: '#ffffff',
        background_color: '#f8fafc',
        display: 'standalone',
        scope: '/',
        start_url: '/',
        icons: [
          {
            src: 'image.png', // <---- Create this icon
            sizes: '192x192',
            type: 'image/png',
          },
          {
            src: 'image.png', // <---- Create this icon
            sizes: '512x512',
            type: 'image/png',
          },
        ],
      },
    }),
  ],
})