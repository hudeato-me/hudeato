import sharedConfig from '@hudeato/config/eslint.config.js'
import reactHooks from 'eslint-plugin-react-hooks'

export default [
    ...sharedConfig,
    { ignores: ['.output/**', '.nitro/**', '.tanstack/**', 'src/routeTree.gen.ts'] },
    {
        files: ['src/**/*.{ts,tsx}'],
        plugins: { 'react-hooks': reactHooks },
        rules: {
            'react-hooks/rules-of-hooks': 'error',
            'react-hooks/exhaustive-deps': 'warn',
        },
    },
]
