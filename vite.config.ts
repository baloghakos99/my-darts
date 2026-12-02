/// <reference types="vitest/config" />
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'prompt',
      devOptions: {
        enabled: false,
      },
      includeAssets: ['favicon.ico', 'apple-touch-icon.png'],
      manifest: {
        name: 'DartCounter Pro',
        short_name: 'DartCounter',
        description: 'Your professional darts scoring application.',
        theme_color: '#ffffff',
        background_color: '#f8fafc',
        display: 'standalone',
        scope: '/',
        start_url: '/',
        icons: [
          {
            src: 'icon.png', // <---- Create this icon
            sizes: '192x192',
            type: 'image/png',
          },
          {
            src: 'icon.png', // <---- Create this icon
            sizes: '512x512',
            type: 'image/png',
          },
        ],
      },
    }),
  ],
  test: {
    environment: 'node',
    include: ['utils/**/*.test.ts'],
  },
})