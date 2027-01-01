import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

// 純粋なロジックのテストだけを動かす（画面の確認は e2e と実機で行う）。
// vite.config.ts のプラグインは読み込まない
export default defineConfig({
    resolve: {
        alias: { '~': fileURLToPath(new URL('./src', import.meta.url)) },
    },
    test: {
        environment: 'node',
        include: ['src/**/*.test.ts'],
    },
})
