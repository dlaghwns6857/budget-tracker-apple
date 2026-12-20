import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icons/apple-touch-icon.png'],
      manifest: {
        name: '가계부',
        short_name: '가계부',
        description: '개인용 모바일 가계부',
        lang: 'ko',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        // iPad is used in both orientations; locking portrait made the home
        // screen app feel like a stretched phone.
        orientation: 'any',
        background_color: '#eaf2f3',
        theme_color: '#eaf2f3',
        // Long-pressing the home screen icon jumps straight to the entry
        // sheet. iOS reads these from the manifest for installed PWAs.
        shortcuts: [
          {
            name: '지출 추가',
            short_name: '추가',
            description: '빠른 입력으로 바로 기록하기',
            url: '/?action=add',
            icons: [{ src: 'icons/icon-192.png', sizes: '192x192' }],
          },
        ],
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          {
            src: 'icons/icon-512-maskable.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        // Supabase responses must never be served from the cache. A stale
        // balance is worse than an error message, and writes must not be
        // replayed from a cached POST.
        navigateFallbackDenylist: [/^\/rest\//, /^\/auth\//],
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.hostname.endsWith('.supabase.co'),
            handler: 'NetworkOnly',
          },
        ],
      },
      devOptions: { enabled: false },
    }),
  ],
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.js'],
    include: ['src/**/*.test.{js,jsx}'],
    coverage: { provider: 'v8', reporter: ['text', 'html'], include: ['src/**'] },
  },
})
