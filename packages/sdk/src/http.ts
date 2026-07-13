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

/** A write: every one of them sends a JSON body and parses a JSON response through its schema. */
interface Write {
  <T>(path: string, body: unknown, responseSchema: z.ZodType<T>): Promise<T>
}

export interface Http {
  get<T>(
    path: string,
    query: Record<string, unknown> | undefined,
    responseSchema: z.ZodType<T>,
  ): Promise<T>
  post: Write
  put: Write
  patch: Write
  delete: Write
}

export function createHttp(config: SdkConfig): Http {
  // The API speaks JSON and nothing else, so every request declares it — which is also what makes each
  // one non-simple and therefore preflighted. See the API's CORS allowlist in apps/api/src/server.ts:
  // content-type and authorization are exactly the headers it permits.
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

  /** The one request path every write goes through; the verb is all that differs. */
  const write =
    (method: 'POST' | 'PUT' | 'PATCH' | 'DELETE'): Write =>
    async (path, body, responseSchema) => {
      const res = await fetch(`${config.baseUrl}${path}`, {
        method,
        headers: headers(),
        body: JSON.stringify(body),
      })
      return parse(res, responseSchema)
    }

  return {
    async get(path, query, responseSchema) {
      const res = await fetch(`${config.baseUrl}${path}${toQueryString(query)}`, {
        method: 'GET',
        headers: headers(),
      })
      return parse(res, responseSchema)
    },
    post: write('POST'),
    put: write('PUT'),
    patch: write('PATCH'),
    delete: write('DELETE'),
  }
}
