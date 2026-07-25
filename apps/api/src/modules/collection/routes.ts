import {
  conflictsQuery,
  conflictsResult,
  correctEntry,
  looseEntriesQuery,
  looseEntriesResult,
  recordEntry,
  recordLooseEntry,
  resolveConflict,
  resolveLooseEntry,
  resourceParams,
  runDetailResult,
  runsListQuery,
  runsListResult,
  setRunDelivery,
  startRun,
} from '@coleta/contracts'
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { reject } from '../../lib/domain-error'
import type { CollectionQueries } from './queries'
import type { CollectionService } from './service'

export interface CollectionRoutesOptions {
  service: CollectionService
  queries: CollectionQueries
}

/**
 * The Collection resources. The field writes are the DRIVER's (origin is the action-role, §origem), the
 * reconciliation writes and every read are the ADMIN's — the driver never reads a run over HTTP, because
 * the future sync pull is what delivers it to the app, exactly as in Routes.
 *
 * Every write that belongs to a run answers with the run detail, so a client never needs a follow-up
 * read. A resolution belongs to no run, so it answers the queue it just changed.
 *
 * The tenant and the author are ALWAYS taken from the token (`req.company_id`, `req.user_id`) and never
 * from a payload — no command schema in this slice even carries them.
 */
export const collectionRoutes: FastifyPluginAsyncZod<CollectionRoutesOptions> = async (
  app,
  opts,
) => {
  const { service, queries } = opts
  const driver = [app.requireCompanyScope, app.requireRole('driver')]
  const admin = [app.requireCompanyScope, app.requireRole('admin')]
  /**
   * Finalising and confirming the delivery are the only two acts BOTH roles perform: the driver closes
   * the day in the field (F5), and the admin closes a run the driver left open. `requireRole` takes one
   * role, so the union is spelled here rather than widened for everyone.
   */
  const driverOrAdmin = [
    app.requireCompanyScope,
    async (req: { roles: string[] }) => {
      if (!req.roles?.some((role) => role === 'driver' || role === 'admin')) {
        reject('role required', "role 'driver' or 'admin' required")
      }
    },
  ]

  const detailOf = async (companyId: string, runId: string) => {
    const detail = await queries.runDetail(companyId, runId)
    if (!detail) reject('run not found')
    return detail
  }

  app.post(
    '/runs',
    {
      preHandler: driver,
      schema: { body: startRun, response: { 200: runDetailResult, 201: runDetailResult } },
    },
    async (req, reply) => {
      const { created } = await service.startRun(req.company_id, req.user_id, req.body)
      const detail = await detailOf(req.company_id, req.body.id)
      return reply
        .code(created ? 201 : 200)
        .header('location', `${req.url.replace(/\/$/, '')}/${req.body.id}`)
        .send(detail)
    },
  )

  app.post(
    '/runs/:id/entries',
    {
      preHandler: driver,
      schema: {
        params: resourceParams,
        body: recordEntry,
        response: { 200: runDetailResult, 201: runDetailResult },
      },
    },
    async (req, reply) => {
      const { created } = await service.recordEntry(
        req.company_id,
        req.user_id,
        req.params.id,
        req.body,
      )
      return reply.code(created ? 201 : 200).send(await detailOf(req.company_id, req.params.id))
    },
  )

  app.post(
    '/runs/:id/loose-entries',
    {
      preHandler: driver,
      schema: {
        params: resourceParams,
        body: recordLooseEntry,
        response: { 200: runDetailResult, 201: runDetailResult },
      },
    },
    async (req, reply) => {
      const { created } = await service.recordLooseEntry(
        req.company_id,
        req.user_id,
        req.params.id,
        req.body,
      )
      return reply.code(created ? 201 : 200).send(await detailOf(req.company_id, req.params.id))
    },
  )

  app.post(
    '/runs/:id/finalization',
    {
      preHandler: driverOrAdmin,
      schema: { params: resourceParams, response: { 200: runDetailResult } },
    },
    async (req) => {
      await service.finalizeRun(req.company_id, req.params.id)
      return detailOf(req.company_id, req.params.id)
    },
  )

  app.post(
    '/runs/:id/reopening',
    { preHandler: admin, schema: { params: resourceParams, response: { 200: runDetailResult } } },
    async (req) => {
      await service.reopenRun(req.company_id, req.params.id)
      return detailOf(req.company_id, req.params.id)
    },
  )

  app.put(
    '/runs/:id/delivery',
    {
      preHandler: driverOrAdmin,
      schema: { params: resourceParams, body: setRunDelivery, response: { 200: runDetailResult } },
    },
    async (req) => {
      await service.setDelivery(req.company_id, req.params.id, req.body)
      return detailOf(req.company_id, req.params.id)
    },
  )

  /**
   * TWO ids of the same shape, deliberately in different places: the PATH names the entry being
   * superseded, the BODY names the NEW event the admin is minting (its uuidv7 is the idempotency key).
   * Swapping them compiles, so the direction is pinned by test/collection-http.test.ts.
   */
  app.post(
    '/entries/:id/corrections',
    {
      preHandler: admin,
      schema: {
        params: resourceParams,
        body: correctEntry,
        response: { 200: runDetailResult, 201: runDetailResult },
      },
    },
    async (req, reply) => {
      const { created } = await service.correctEntry(
        req.company_id,
        req.user_id,
        req.params.id,
        req.body,
      )
      // The correction lives in the entry's run — read it back through the event we just wrote.
      const entry = await queries.runOfEntry(req.company_id, req.body.id)
      if (!entry) reject('entry not found')
      return reply.code(created ? 201 : 200).send(await detailOf(req.company_id, entry))
    },
  )

  app.post(
    '/resolutions',
    {
      preHandler: admin,
      schema: {
        body: resolveConflict,
        response: { 200: conflictsResult, 201: conflictsResult },
      },
    },
    async (req, reply) => {
      const { created } = await service.resolveConflict(req.company_id, req.user_id, req.body)
      return reply.code(created ? 201 : 200).send(await queries.listConflicts(req.company_id, {}))
    },
  )

  app.post(
    '/loose-entries/:id/resolution',
    {
      preHandler: admin,
      schema: {
        params: resourceParams,
        body: resolveLooseEntry,
        response: { 200: looseEntriesResult, 201: looseEntriesResult },
      },
    },
    async (req, reply) => {
      const { created } = await service.resolveLooseEntry(
        req.company_id,
        req.user_id,
        req.params.id,
        req.body,
      )
      return reply
        .code(created ? 201 : 200)
        .send(await queries.listLooseEntries(req.company_id, {}))
    },
  )

  /** Registered BEFORE `/runs/:id`: `conflicts` and `loose-entries` are their own collections. */
  app.get(
    '/conflicts',
    {
      preHandler: admin,
      schema: { querystring: conflictsQuery, response: { 200: conflictsResult } },
    },
    (req) => queries.listConflicts(req.company_id, req.query),
  )

  app.get(
    '/loose-entries',
    {
      preHandler: admin,
      schema: { querystring: looseEntriesQuery, response: { 200: looseEntriesResult } },
    },
    (req) => queries.listLooseEntries(req.company_id, req.query),
  )

  app.get(
    '/runs',
    {
      preHandler: admin,
      schema: { querystring: runsListQuery, response: { 200: runsListResult } },
    },
    (req) => queries.listRuns(req.company_id, req.query),
  )

  app.get(
    '/runs/:id',
    { preHandler: admin, schema: { params: resourceParams, response: { 200: runDetailResult } } },
    (req) => detailOf(req.company_id, req.params.id),
  )
}
