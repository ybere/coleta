// MUST stay first: polyfills crypto.getRandomValues, which Hermes lacks natively and the `uuid` package
// (loaded transitively below, e.g. via lib/ids) needs at import time to mint UUIDv7s on device.
import 'react-native-get-random-values'
import '../global.css'

import { QueryClientProvider } from '@tanstack/react-query'
import { Stack } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { loadConfig } from '../config'
import { queryClient } from '../lib/queryClient'
import { AppProviders, useSession } from '../providers/app'
import LoginScreen from './login'

// The expo-router entry point, and so the only place that reads the environment: it parses the config once
// and injects it — with the SDK built from it — through AppProviders.
const config = loadConfig()

/** Inside AppProviders, so useSession works. Reactive: login flips the status, the tree swaps. */
function Gate() {
  const { status } = useSession()
  if (status === 'restoring') return null // the splash screen is still up
  if (status === 'signed-out') return <LoginScreen />
  return <Stack screenOptions={{ headerShown: false }} />
}

// Root layout: wires the config/SDK context and the data layer (TanStack Query) around the expo-router
// navigation stack. global.css enables NativeWind class names.
export default function RootLayout() {
  return (
    <AppProviders config={config}>
      <QueryClientProvider client={queryClient}>
        <SafeAreaProvider>
          <StatusBar style="auto" />
          <Gate />
        </SafeAreaProvider>
      </QueryClientProvider>
    </AppProviders>
  )
}
