// jest-expo runs RN/Expo through babel; the SDK is mocked in tests so no network is needed.
//
// ⚠️ nativewind is pinned EXACT to 4.1.23 in package.json — do NOT bump to ^4.2.x without first
// migrating to reanimated 4 (RN new arch). 4.2.x ships react-native-css-interop 0.2.x, whose babel
// preset unconditionally requires 'react-native-worklets/plugin' (reanimated 4 only). This project
// uses reanimated 3.16 (the Expo SDK 52 peer), which does not ship that plugin, so 4.2.x breaks every
// babel/jest/Metro transform with an opaque error. 4.1.23 -> css-interop 0.1.22 has no such reference.
module.exports = {
  preset: 'jest-expo',
  setupFilesAfterEnv: ['@testing-library/react-native/extend-expect'],
  // jest-expo's default list, extended to let nativewind + its css-interop runtime transform.
  transformIgnorePatterns: [
    '/node_modules/(?!((jest-)?react-native|@react-native(-community)?)|expo(nent)?|@expo(nent)?/.*|@expo-google-fonts/.*|react-navigation|@react-navigation/.*|@sentry/react-native|native-base|react-native-svg|nativewind|react-native-css-interop)',
    '/node_modules/react-native-reanimated/plugin/',
  ],
  moduleNameMapper: {
    '\\.css$': '<rootDir>/jest/style-mock.js',
  },
  testPathIgnorePatterns: ['<rootDir>/node_modules/', '<rootDir>/.expo/'],
}
