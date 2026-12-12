import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// PWA instalable que funciona sin conexión (PA2, sección 6.1)
export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg'],
      manifest: {
        name: 'RutaVerde AQP',
        short_name: 'RutaVerde',
        description: 'Recojo de reciclables en Cerro Colorado, Arequipa',
        lang: 'es-PE',
        theme_color: '#1b6b45',
        background_color: '#f7f9f8',
        display: 'standalone',
        start_url: '/',
        icons: [{ src: 'favicon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }],
      },
      workbox: {
        navigateFallback: '/index.html',
        runtimeCaching: [
          {
            // mosaicos del mapa: se guardan para ver la ruta sin señal
            urlPattern: /^https:\/\/[abc]\.tile\.openstreetmap\.org\/.*/,
            handler: 'CacheFirst',
            options: { cacheName: 'mapa-osm', expiration: { maxEntries: 400, maxAgeSeconds: 7 * 24 * 3600 } },
          },
        ],
      },
    }),
  ],
})
