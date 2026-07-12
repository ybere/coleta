import fp from 'fastify-plugin'
import type { DevAuthConfig } from '../config'

declare module 'fastify' {
  interface FastifyRequest {
    company_id: string
    roles: string[]
  }
}

/**
 * DEV-ONLY auth: injects a fixed company_id + roles so tenant-scoped handlers work before the real
 * OTP/session auth slice exists. Tenant + roles must come from request context, never the payload.
 *
 * The values are plugin options — this module never reads the environment (see CLAUDE.md).
 */
export const devAuth = fp<DevAuthConfig>(async (app, { companyId, roles }) => {
  // Fastify 5 forbids a reference-type default on decorateRequest (an array/object default would be
  // shared across requests). `roles` is declared with no default and set per-request in the hook
  // below, which runs before any handler — so the declared types always hold at handler time.
  app.decorateRequest('company_id', '')
  app.decorateRequest('roles')
  app.addHook('onRequest', async (req) => {
    req.company_id = companyId
    // Copy so a handler mutating req.roles cannot leak into the shared array across requests.
    req.roles = [...roles]
  })
})
