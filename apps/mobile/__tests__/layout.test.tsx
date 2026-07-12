import { render } from '@testing-library/react-native'
import type React from 'react'

// Mock expo-router's Stack so the layout can mount without a navigation container.
jest.mock('expo-router', () => {
  const ReactLocal = require('react')
  const { View } = require('react-native')
  return {
    Stack: () => ReactLocal.createElement(View, { testID: 'router-stack' }),
  }
})

// SafeAreaProvider only renders children once a native layout pass measures insets,
// which never happens under the test renderer. Replace it with a passthrough whose
// function name is NOT "SafeAreaProvider" so nativewind's css-interop does not try to
// hijack/measure it, and it renders children synchronously.
jest.mock('react-native-safe-area-context', () => {
  const ReactLocal = require('react')
  const Passthrough = ({ children }: { children?: React.ReactNode }) =>
    ReactLocal.createElement(ReactLocal.Fragment, null, children)
  return {
    SafeAreaProvider: Passthrough,
    SafeAreaView: Passthrough,
    useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  }
})

// No SDK mock needed: the layout only *builds* the client from the config (a pure object construction, no
// request), and the screens that would call it are not mounted here.
import RootLayout from '../app/_layout'

describe('RootLayout (T16 expo boot)', () => {
  it('mounts the provider tree (QueryClientProvider + SafeAreaProvider + Stack) without crashing', async () => {
    // RNTL 14: render() is async — it awaits React's concurrent commit before handing back the queries.
    const { getByTestId } = await render(<RootLayout />)
    expect(getByTestId('router-stack')).toBeTruthy()
  })
})
