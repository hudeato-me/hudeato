const path = require('node:path')
const { getDefaultConfig } = require('expo/metro-config')

// モノレポの監視対象と node_modules の探索先は、expo の既定設定が自動で整える
const config = getDefaultConfig(__dirname)

const workspaceRoot = path.resolve(__dirname, '../..')

// ワークスペースの共有パッケージは、ビルドせず TypeScript のソースを直接読む
const SOURCE_PACKAGES = {
  '@hudeato/schema': path.join(workspaceRoot, 'packages/schema/src/index.ts'),
  '@hudeato/shared': path.join(workspaceRoot, 'packages/shared/src/index.ts'),
  '@hudeato/shared/phrases': path.join(workspaceRoot, 'packages/shared/src/phrases.ts'),
}

// web と React の版が異なるため、依存先がどこから読んでも mobile の実体ひとつに固定する
const SINGLETONS = /^(react|react-dom|react-native|react-native-web|@tanstack\/react-query)($|\/)/
const singletonOrigin = path.join(__dirname, 'package.json')

config.resolver.resolveRequest = (context, moduleName, platform) => {
  const sourcePath = SOURCE_PACKAGES[moduleName]
  if (sourcePath) {
    return { type: 'sourceFile', filePath: sourcePath }
  }
  const resolutionContext = SINGLETONS.test(moduleName)
    ? { ...context, originModulePath: singletonOrigin }
    : context
  return context.resolveRequest(resolutionContext, moduleName, platform)
}

module.exports = config
