// The persisted session pair lives in expo-secure-store; the same in-memory fake as tokenStore.test.ts
// lets the test watch which keys get written and deleted.
jest.mock('expo-secure-store', () => {
  const items = new Map<string, string>()
  return {
    __items: items,
    setItemAsync: jest.fn(async (key: string, value: string) => void items.set(key, value)),
    deleteItemAsync: jest.fn(async (key: string) => void items.delete(key)),
    getItemAsync: jest.fn(async (key: string) => items.get(key) ?? null),
  }
})

// AppProviders builds the client with createSdk and hands it the secure store + the onSessionDead callback.
// Faking createSdk captures that callback so the test can fire it exactly like a refused refresh would, while
// requireActual keeps createMemoryTokenStore (which the real secure store wraps) intact.
jest.mock('@coleta/sdk', () => {
  const actual = jest.requireActual('@coleta/sdk')
  return {
    ...actual,
    createSdk: jest.fn((config: { tokens: unknown }) => ({
      catalog: {},
      auth: {
        issueAccessToken: jest.fn().mockResolvedValue({
          access_token: 'jwt',
          expires_in: 900,
          company_id: 'company-1',
          roles: ['driver'],
        }),
      },
      access: {},
      tokens: config.tokens,
    })),
  }
})

import { createSdk, type SdkConfig } from '@coleta/sdk'
import { act, render, screen, waitFor } from '@testing-library/react-native'
import * as SecureStore from 'expo-secure-store'
import { Text } from 'react-native'
import { AppProviders, useSession } from '../providers/app'

const SESSION_KEY = 'coleta.session'
const COMPANY_KEY = 'coleta.company'
const items = (SecureStore as unknown as { __items: Map<string, string> }).__items

function StatusProbe() {
  const { status } = useSession()
  return <Text>{`status:${status}`}</Text>
}

describe('AppProviders onSessionDead', () => {
  beforeEach(() => {
    items.clear()
    jest.clearAllMocks()
  })

  it('clears the persisted session pair and falls back to signed-out when the session dies', async () => {
    // A live session on disk: the cold start restores it and mints the first access token, landing signed-in.
    items.set(SESSION_KEY, 'opaque')
    items.set(COMPANY_KEY, 'company-1')

    await render(
      <AppProviders config={{ api: { baseUrl: 'http://localhost:3000' } }}>
        <StatusProbe />
      </AppProviders>,
    )

    await waitFor(() => expect(screen.getByText('status:signed-in')).toBeTruthy())

    // The restore path wrote the pair back; ignore those and watch only what onSessionDead deletes.
    ;(SecureStore.deleteItemAsync as jest.Mock).mockClear()

    const config = (createSdk as jest.Mock).mock.calls.at(-1)?.[0] as SdkConfig
    await act(async () => {
      config.onSessionDead?.()
    })

    expect(screen.getByText('status:signed-out')).toBeTruthy()
    expect(SecureStore.deleteItemAsync).toHaveBeenCalledWith(SESSION_KEY)
    expect(SecureStore.deleteItemAsync).toHaveBeenCalledWith(COMPANY_KEY)
  })
})
