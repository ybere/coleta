import { PROBLEM_MEDIA_TYPE, PROBLEM_STATUS, type ProblemCode, toProblem } from '@coleta/contracts'
import type { FastifyInstance, FastifyReply } from 'fastify'
import fp from 'fastify-plugin'
import { DomainError } from '../lib/domain-error'

/**
 * ONE place turns a failure into a response body. Before this plugin, four `routes.ts` each shaped
 * their own `{ message }` for a 404 while domain refusals rode inside HTTP 200 — two error dialects
 * for the same thing, neither of them machine-readable.
 *
 * Everything that fails now leaves as `application/problem+json` (RFC 9457): the `code` is stable and
 * switchable by the clients, the status is derived from that code by the contract's single table, and
 * `detail` is the only free text.
 */
export const problemPlugin = fp(async (app: FastifyInstance) => {
  const send = (reply: FastifyReply, code: ProblemCode, detail?: string) =>
    reply.code(PROBLEM_STATUS[code]).type(PROBLEM_MEDIA_TYPE).send(toProblem(code, detail))

  app.setErrorHandler((raw, req, reply) => {
    // The Zod type provider widens the error to `unknown`; everything Fastify hands here is an Error,
    // and the fields below are the optional ones it decorates that Error with.
    const err = raw as Error & { validation?: unknown; statusCode?: number }

    if (err instanceof DomainError) return send(reply, err.code, err.detail)

    // Body/query/params failed their Zod schema. The compiler already refused it; we only reshape.
    if (err.validation || err.statusCode === 400) {
      return send(reply, 'validation failed', err.message)
    }

    // A 5xx is the one case the client is not entitled to a description of: an internal message can
    // name a table, a column, or a query. It goes to the log, not to the wire.
    if (!err.statusCode || err.statusCode >= 500) {
      req.log.error({ err }, 'unhandled error')
      return send(reply, 'internal error')
    }

    // Anything else Fastify itself raised (415 from a missing parser, 405, …) keeps its own status,
    // but still leaves in the house shape.
    return reply.code(err.statusCode).type(PROBLEM_MEDIA_TYPE).send({
      type: '/errors/http',
      title: err.name,
      status: err.statusCode,
      code: 'http error',
      detail: err.message,
    })
  })

  app.setNotFoundHandler((_req, reply) => send(reply, 'no such endpoint'))
})
