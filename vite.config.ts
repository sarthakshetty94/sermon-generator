import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  base: '/sermon-generator/',
  server: { port: 5173, strictPort: true },
  preview: { port: 4173, strictPort: true },
  test: { include: ['src/**/*.test.ts', 'relay/**/*.test.ts'] },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg', 'apple-touch-icon.png'],
      manifest: {
        id: '/sermon-generator/',
        name: 'Emmaus – sermon preparation',
        short_name: 'Emmaus',
        description: 'Choose a passage and gather stories, news and missionary accounts for your sermon.',
        theme_color: '#1c2b3a',
        background_color: '#1c2b3a',
        display: 'standalone',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Bible books are cached one by one as they are opened (src/lib/bible.ts).
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        globIgnores: ['bibles/**', '**/*{cyrillic,greek,vietnamese}*'],
      },
    }),
  ],
})
