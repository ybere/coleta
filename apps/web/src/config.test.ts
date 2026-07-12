import { describe, expect, it } from 'vitest'
import { loadConfig } from './config'

describe('loadConfig', () => {
  it('parses the environment into a hierarchical config', () => {
    expect(loadConfig({ VITE_API_URL: 'https://api.coleta.app' })).toEqual({
      api: { baseUrl: 'https://api.coleta.app' },
    })
  })

  it('defaults the API base URL to the local API', () => {
    expect(loadConfig({}).api.baseUrl).toBe('http://localhost:3000')
  })

  it('treats an empty value as absent and falls back to the default', () => {
    expect(loadConfig({ VITE_API_URL: '' }).api.baseUrl).toBe('http://localhost:3000')
  })

  it('rejects a malformed API base URL instead of shipping it to the browser', () => {
    expect(() => loadConfig({ VITE_API_URL: 'not-a-url' })).toThrow(/VITE_API_URL/)
  })
})
