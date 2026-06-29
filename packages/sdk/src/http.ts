import type { z } from 'zod'

export interface SdkConfig {
  baseUrl: string
  token?: string
}

export class SdkError extends Error {
  constructor(
    public readonly status: number,
    public readonly body: unknown,
  ) {
    super(`SDK request failed with status ${status}`)
    this.name = 'SdkError'
  }
}

export interface Http {
  post<T>(path: string, body: unknown, responseSchema: z.ZodType<T>): Promise<T>
  get<T>(
    path: string,
    query: Record<string, unknown> | undefined,
    responseSchema: z.ZodType<T>,
  ): Promise<T>
}

export function createHttp(config: SdkConfig): Http {
  const headers = (): Record<string, string> => ({
    'content-type': 'application/json',
    ...(config.token ? { authorization: `Bearer ${config.token}` } : {}),
  })

  const toQueryString = (query: Record<string, unknown> | undefined): string => {
    if (!query) return ''
    const entries = Object.entries(query).filter(([, v]) => v !== undefined)
    if (entries.length === 0) return ''
    const sp = new URLSearchParams()
    for (const [k, v] of entries) sp.set(k, String(v))
    return `?${sp.toString()}`
  }

  async function parse<T>(res: Response, schema: z.ZodType<T>): Promise<T> {
    const json = await res.json().catch(() => null)
    if (!res.ok) throw new SdkError(res.status, json)
    return schema.parse(json)
  }

  return {
    async post(path, body, responseSchema) {
      const res = await fetch(`${config.baseUrl}${path}`, {
        method: 'POST',
        headers: headers(),
        body: JSON.stringify(body),
      })
      return parse(res, responseSchema)
    },
    async get(path, query, responseSchema) {
      const res = await fetch(`${config.baseUrl}${path}${toQueryString(query)}`, {
        method: 'GET',
        headers: headers(),
      })
      return parse(res, responseSchema)
    },
  }
}
