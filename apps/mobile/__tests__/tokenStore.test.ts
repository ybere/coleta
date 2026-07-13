jest.mock('expo-secure-store', () => {
  const items = new Map<string, string>()
  return {
    __items: items,
    setItemAsync: jest.fn(async (key: string, value: string) => void items.set(key, value)),
    deleteItemAsync: jest.fn(async (key: string) => void items.delete(key)),
    getItemAsync: jest.fn(async (key: string) => items.get(key) ?? null),
  }
})

import * as SecureStore from 'expo-secure-store'
import { createSecureTokenStore, restoreSession } from '../lib/tokenStore'

const items = (SecureStore as unknown as { __items: Map<string, string> }).__items

describe('createSecureTokenStore', () => {
  beforeEach(() => {
    items.clear()
    jest.clearAllMocks()
    ;(SecureStore.setItemAsync as jest.Mock).mockImplementation(
      async (key: string, value: string) => void items.set(key, value),
    )
    ;(SecureStore.getItemAsync as jest.Mock).mockImplementation(
      async (key: string) => items.get(key) ?? null,
    )
  })

  it('persists the session token AND the chosen company — the pair a cold start needs', async () => {
    const store = createSecureTokenStore()
    store.setSessionToken('opaque')
    store.setCompanyId('company-1')

    const coldStart = createSecureTokenStore()
    expect(await restoreSession(coldStart)).toBe(true)
    expect(coldStart.getSessionToken()).toBe('opaque')
    expect(coldStart.getCompanyId()).toBe('company-1')
  })

  it('never persists the ACCESS token — RAM only, exactly like the web', () => {
    const store = createSecureTokenStore()
    store.setAccessToken('jwt')
    expect(SecureStore.setItemAsync).not.toHaveBeenCalled()
  })

  it('clears the persisted pair on sign-out', async () => {
    const store = createSecureTokenStore()
    store.setSessionToken('opaque')
    store.setCompanyId('company-1')
    store.setSessionToken(undefined)
    store.setCompanyId(undefined)

    expect(await restoreSession(createSecureTokenStore())).toBe(false)
  })

  it('survives a broken keystore: writes are swallowed and restore reports no session', async () => {
    // A passcode change or a restore-from-backup can make the keystore unreadable. The cost must be
    // "sign in again", never a crash or an unhandled rejection.
    ;(SecureStore.setItemAsync as jest.Mock).mockRejectedValue(new Error('keystore corrupted'))
    ;(SecureStore.getItemAsync as jest.Mock).mockRejectedValue(new Error('keystore corrupted'))

    const store = createSecureTokenStore()
    expect(() => store.setSessionToken('opaque')).not.toThrow()
    expect(await restoreSession(store)).toBe(false)
  })
})
