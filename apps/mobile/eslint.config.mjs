import config from '@hudeato/config/eslint.config.js'
import reactHooks from 'eslint-plugin-react-hooks'

export default [
  ...config,
  {
    files: ['**/*.{ts,tsx}'],
    plugins: { 'react-hooks': reactHooks },
    rules: reactHooks.configs.recommended.rules,
  },
  {
    // Metro の設定は Node の CommonJS として読まれる
    files: ['metro.config.js'],
    languageOptions: {
      sourceType: 'commonjs',
      globals: { require: 'readonly', module: 'writable', __dirname: 'readonly' },
    },
    rules: { '@typescript-eslint/no-require-imports': 'off' },
  },
  { ignores: ['.expo', 'dist', 'node_modules', 'ios', 'android'] },
]
