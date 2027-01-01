import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import { defineConfig } from 'vite'
import tsConfigPaths from 'vite-tsconfig-paths'
import viteReact from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// どの画面でも読むライブラリは別のファイルに分け、アプリの更新後もキャッシュを使い回せるようにする
const VENDOR_CHUNKS: [string, RegExp][] = [
  ['react', /\/node_modules\/(react|react-dom|scheduler)\//],
  ['router', /\/node_modules\/@tanstack\/(react-router|router-core|history)\//],
  ['motion', /\/node_modules\/(motion|motion-dom|motion-utils|framer-motion)\//],
]

export default defineConfig({
  server: {
    port: 3000,
  },
  environments: {
    client: {
      build: {
        rollupOptions: {
          output: {
            manualChunks: (id) => VENDOR_CHUNKS.find(([, test]) => test.test(id))?.[0],
          },
        },
      },
    },
  },
  plugins: [
    tailwindcss(),
    tsConfigPaths({
      projects: ['./tsconfig.json'],
    }),
    tanstackStart({
      srcDirectory: 'src',
    }),
    viteReact(),
  ],
})
