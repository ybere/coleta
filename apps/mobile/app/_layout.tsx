import '../global.css'

import { QueryClientProvider } from '@tanstack/react-query'
import { Stack } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { loadConfig } from '../config'
import { queryClient } from '../lib/queryClient'
import { AppProviders } from '../providers/app'

// The expo-router entry point, and so the only place that reads the environment: it parses the config once
// and injects it — with the SDK built from it — through AppProviders.
const config = loadConfig()

// Root layout: wires the config/SDK context and the data layer (TanStack Query) around the expo-router
// navigation stack. global.css enables NativeWind class names.
export default function RootLayout() {
  return (
    <AppProviders config={config}>
      <QueryClientProvider client={queryClient}>
        <SafeAreaProvider>
          <StatusBar style="auto" />
          <Stack screenOptions={{ headerShown: false }} />
        </SafeAreaProvider>
      </QueryClientProvider>
    </AppProviders>
  )
}
