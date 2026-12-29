import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'
import vercel from './vercel.json' with { type: 'json' }

// Die lokale Vorschau liefert dieselben Sicherheits-Header wie Vercel.
// So laufen die Browsertests unter den echten Bedingungen.
const productionHeaders = Object.fromEntries(
  vercel.headers.flatMap((rule) => rule.headers.map((h) => [h.key, h.value])),
)

export default defineConfig({
  plugins: [react()],
  build: {
    // Schriften bleiben eigene Dateien, damit die CSP ohne data: für Fonts auskommt.
    assetsInlineLimit: 0,
    // Der Wortschatz ist eine eigene Datei. Nach einem Update der App bleibt er im Browser-Cache.
    rolldownOptions: {
      output: { codeSplitting: { groups: [{ name: 'woerter', test: /Impostor-Wortschatz/ }] } },
    },
  },
  server: { host: '127.0.0.1' },
  preview: { host: '127.0.0.1', headers: productionHeaders },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}', 'tests/**/*.test.{ts,tsx}'],
    css: { modules: { classNameStrategy: 'non-scoped' } },
  },
})
