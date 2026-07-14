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
  // `uuid` (ESM-only since v10) so babel can down-compile its `export`/`import` for the CJS jest runtime.
  transformIgnorePatterns: [
    '/node_modules/(?!((jest-)?react-native|@react-native(-community)?)|expo(nent)?|@expo(nent)?/.*|@expo-google-fonts/.*|react-navigation|@react-navigation/.*|@sentry/react-native|native-base|react-native-svg|nativewind|react-native-css-interop|uuid)',
    '/node_modules/react-native-reanimated/plugin/',
  ],
  moduleNameMapper: {
    '\\.css$': '<rootDir>/jest/style-mock.js',
  },
  testPathIgnorePatterns: ['<rootDir>/node_modules/', '<rootDir>/.expo/'],
}
