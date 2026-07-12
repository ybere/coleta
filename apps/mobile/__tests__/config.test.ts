import { loadConfig } from '../config'

describe('loadConfig', () => {
  it('parses the environment into a hierarchical config', () => {
    expect(loadConfig({ EXPO_PUBLIC_API_URL: 'https://api.coleta.app' })).toEqual({
      api: { baseUrl: 'https://api.coleta.app' },
    })
  })

  it('defaults the API base URL to the local API', () => {
    expect(loadConfig({}).api.baseUrl).toBe('http://localhost:3000')
  })

  it('treats an empty value as absent and falls back to the default', () => {
    expect(loadConfig({ EXPO_PUBLIC_API_URL: '' }).api.baseUrl).toBe('http://localhost:3000')
  })

  it('rejects a malformed API base URL instead of shipping it in the bundle', () => {
    expect(() => loadConfig({ EXPO_PUBLIC_API_URL: 'not-a-url' })).toThrow(/EXPO_PUBLIC_API_URL/)
  })
})
