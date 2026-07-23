import { PROBLEM_MEDIA_TYPE } from '@coleta/contracts'
import Fastify, { type FastifyInstance } from 'fastify'
import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { DomainError } from '../src/lib/domain-error'
import { problemPlugin } from '../src/plugins/problem'

/**
 * The 500 body is deliberately mute — an internal message can name a table, a column or a query, so
 * the client gets a code and nothing else. That makes the LOG the only account of what happened, and
 * a silent 500 an unfixable one: `GET /v1/access/members` answered 500 for days precisely because the
 * server was built with `logger: false` and the handler below wrote into a no-op logger.
 *
 * So these tests assert the log line, not the response: which route failed, for which tenant, and the
 * whole chain of causes — the reason a serialization failure gives is one or two `cause` links below
 * the wrapper that surfaces.
 */

/** Collects the app's log lines as parsed objects. */
function buildLoggingApp(): { app: FastifyInstance; lines: Record<string, unknown>[] } {
  const lines: Record<string, unknown>[] = []
  const app = Fastify({
    logger: {
      level: 'error',
      stream: {
        write: (chunk: string) => {
          lines.push(JSON.parse(chunk))
        },
      },
    },
  })
  app.register(problemPlugin)
  app.decorateRequest('company_id', '')
  app.decorateRequest('user_id', '')
  return { app, lines }
}

const errorLine = (lines: Record<string, unknown>[]) =>
  lines.find((l) => l.msg === 'unhandled error')

describe('a 500 always leaves an account of itself in the log', () => {
  it('logs the route, the tenant and the cause chain', async () => {
    const { app, lines } = buildLoggingApp()
    app.get('/boom/:id', async (req) => {
      req.company_id = 'company-1'
      req.user_id = 'user-1'
      throw new Error('Failed query', { cause: new Error('column "nome" does not exist') })
    })
    await app.ready()

    const res = await app.inject({ method: 'GET', url: '/boom/42' })

    expect(res.statusCode).toBe(500)
    expect(res.headers['content-type']).toContain(PROBLEM_MEDIA_TYPE)
    // The wire says nothing beyond the code — that is the point of logging it instead.
    expect(res.json()).toEqual({
      type: '/errors/internal-error',
      title: 'Internal error',
      status: 500,
      code: 'internal error',
    })

    const line = errorLine(lines)
    expect(line).toMatchObject({
      level: 50,
      method: 'GET',
      url: '/boom/42',
      // The parameterised route, so all failures of one endpoint aggregate together.
      route: '/boom/:id',
      company_id: 'company-1',
      user_id: 'user-1',
    })
    // The reason is the SECOND link: a log that stopped at "Failed query" would say nothing.
    expect(line?.causes).toEqual(['Error: Failed query', 'Error: column "nome" does not exist'])
  })

  it('spells out a Zod failure issue by issue', async () => {
    const { app, lines } = buildLoggingApp()
    app.get('/bad-response', async () => {
      // Shaped like a serialization failure: the wrapper Fastify raises, the ZodError underneath.
      const zodError = z.object({ name: z.string() }).safeParse({}).error
      throw new Error('Response does not match the schema', { cause: zodError })
    })
    await app.ready()

    await app.inject({ method: 'GET', url: '/bad-response' })

    const causes = errorLine(lines)?.causes as string[]
    expect(causes[0]).toBe('Error: Response does not match the schema')
    // Not the JSON blob ZodError.message is — the offending path, readable in a log viewer.
    expect(causes[1]).toContain('name')
  })

  it('does not log a domain refusal — a 404 is an answer, not a failure', async () => {
    const { app, lines } = buildLoggingApp()
    app.get('/missing', async () => {
      throw new DomainError('membership not found')
    })
    await app.ready()

    const res = await app.inject({ method: 'GET', url: '/missing' })

    expect(res.statusCode).toBe(404)
    expect(errorLine(lines)).toBeUndefined()
  })
})
