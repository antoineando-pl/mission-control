import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

const port = Number(process.env.PORT ?? 4242)

export default defineConfig({
  root: 'web',
  // Relative asset URLs: the Electron app loads dist/index.html from disk
  base: './',
  plugins: [
    react(),
    {
      // Strict CSP for the built app (dev needs inline scripts and websockets for hot reload).
      // xterm.js sets inline styles, hence style-src 'unsafe-inline'.      // v131: frames only for the Artifacts tab's pages; http(s) too, so a link followed in a page reaches the main
      // process's will-frame-navigate (which opens it in the browser) instead of being blocked here first.
      // v133: images from mc-artifact: too, a markdown artifact's (formatted in the window, not in a frame).
      name: 'csp',
      apply: 'build',
      transformIndexHtml: () => [
        {
          tag: 'meta',
          attrs: {
            'http-equiv': 'Content-Security-Policy',
            content: "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: mc-artifact: https://github.com https://*.githubusercontent.com; connect-src 'self'; frame-src mc-artifact: https: http:",
          },
          injectTo: 'head-prepend',
        },
      ],
    },
  ],
  // Fonts stay files: an inlined one is a data: URL, which the CSP's font-src (default-src 'self') refuses
  build: { outDir: '../dist', emptyOutDir: true, assetsInlineLimit: (file) => (/\.woff2?$/.test(file) ? false : undefined) },
  // In dev, vite serves the UI on PORT and forwards /api to the server on PORT + 1
  server: { port, host: '127.0.0.1', strictPort: true, proxy: { '/api': `http://127.0.0.1:${port + 1}` } },
  test: { root: '.', include: ['test/**/*.test.ts'] },
})
