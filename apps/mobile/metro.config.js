// Metro config for an Expo app inside a pnpm monorepo.
// pnpm uses nested symlinks that Metro does not follow, so we:
//  - watch the monorepo root (two levels up from apps/mobile),
//  - disable hierarchical node_modules lookup,
//  - point Metro at the app + root node_modules explicitly.
// NativeWind is wired via withNativeWind with the global.css input.
const path = require('node:path')
const { getDefaultConfig } = require('expo/metro-config')
const { withNativeWind } = require('nativewind/metro')

const projectRoot = __dirname
const workspaceRoot = path.resolve(projectRoot, '../..')

const config = getDefaultConfig(projectRoot)

config.watchFolders = [workspaceRoot]
config.resolver.disableHierarchicalLookup = true
config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, 'node_modules'),
  path.resolve(workspaceRoot, 'node_modules'),
]

module.exports = withNativeWind(config, { input: './global.css' })
