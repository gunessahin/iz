import { execSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

function appVersion() {
  const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string }
  const [major, minor] = pkg.version.split('.')
  try {
    const commits = execSync('git rev-list --count HEAD', { encoding: 'utf8' }).trim()
    return `${major}.${minor}.${commits}`
  } catch {
    return pkg.version
  }
}

export default defineConfig({
  base: './',
  server: { allowedHosts: ['.prod-runtime.all-hands.dev'] },
  preview: { allowedHosts: ['.prod-runtime.all-hands.dev'] },
  worker: { format: 'es' },
  define: { global: 'globalThis', __APP_VERSION__: JSON.stringify(appVersion()) },
  resolve: {
    alias: {
      crypto: fileURLToPath(new URL('./src/lib/cryptoShim.ts', import.meta.url)),
      stream: 'stream-browserify',
      events: 'events',
      util: 'util',
      process: 'process/browser'
    }
  },
  plugins: [
    react(),
    VitePWA({
      registerType: 'prompt',
      injectRegister: null,
      includeAssets: ['icon.svg', 'icon-192.png', 'icon-512.png'],
      manifest: {
        name: 'Bilirkişi Rapor Asistanı',
        short_name: 'Rapor Asistanı',
        description:
          'Dosyanızı bırakın, raporunuzu indirin.',
        lang: 'tr',
        theme_color: '#0f2b46',
        background_color: '#f4f6fa',
        display: 'standalone',
        start_url: './',
        scope: './',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          {
            src: 'icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable'
          }
        ]
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2,csv,json,pdf,xlsx}'],
        globIgnores: ['tesseract/**'],
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
        navigateFallback: 'index.html',
        runtimeCaching: [
          {
            urlPattern: /\/tesseract\/.*/,
            handler: 'CacheFirst',
            options: {
              cacheName: 'tesseract-assets',
              expiration: { maxEntries: 20, maxAgeSeconds: 60 * 60 * 24 * 365 }
            }
          },
        ]
      },
      devOptions: { enabled: false }
    })
  ],
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    globals: false,
    include: ['src/**/*.test.{ts,tsx}']
  }
})
