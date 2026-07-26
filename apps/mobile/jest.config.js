// jest-expo runs RN/Expo through babel; the SDK is injected in tests so no network is needed.
//
// nativewind 4.2.x needs reanimated 4 (its css-interop 0.2.x babel preset requires
// 'react-native-worklets/plugin'). Expo SDK 57 ships reanimated 4 + react-native-worklets, so the old
// exact pin to 4.1.23 is no longer needed — that constraint is satisfied, not forgotten.
//
// @testing-library/react-native no longer exposes 'extend-expect': since v13 the matchers are built in,
// so there is nothing to add to setupFilesAfterEnv.
module.exports = {
  preset: 'jest-expo',
  // jest-expo's default list, extended to let nativewind + its css-interop runtime transform, plus
  // `uuid` (ESM-only since v10) and `standard-navigation` (`"type": "module"`, shipped untranspiled and
  // pulled in by expo-router's own entry point) so babel can down-compile their `export`/`import` for
  // the CJS jest runtime. Any suite importing `expo-router` for real hits the latter.
  transformIgnorePatterns: [
    '/node_modules/(?!((jest-)?react-native|@react-native(-community)?)|expo(nent)?|@expo(nent)?/.*|@expo-google-fonts/.*|react-navigation|@react-navigation/.*|@sentry/react-native|native-base|react-native-svg|nativewind|react-native-css-interop|uuid|standard-navigation)',
    '/node_modules/react-native-reanimated/plugin/',
  ],
  moduleNameMapper: {
    '\\.css$': '<rootDir>/jest/style-mock.js',
  },
  testPathIgnorePatterns: ['<rootDir>/node_modules/', '<rootDir>/.expo/'],
  // Jest's default cache lives under /tmp, which WSL wipes on every reboot — each first run of the day
  // then re-babelizes all of React Native (~45s of CPU). node_modules/.cache survives reboots and is
  // invalidated together with the dependencies themselves.
  cacheDirectory: '<rootDir>/node_modules/.cache/jest',
  // Half the cores keeps a lone run fast while leaving headroom for concurrent suites (parallel
  // subagents, turbo running api/web/mobile tests at once).
  maxWorkers: '50%',
}
