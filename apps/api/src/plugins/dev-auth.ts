import fp from 'fastify-plugin'

declare module 'fastify' {
  interface FastifyRequest {
    company_id: string
    roles: string[]
  }
}

const DEFAULT_COMPANY = '01890000-0000-7000-8000-000000000000'

/**
 * DEV-ONLY auth: injects a fixed company_id + roles from env so tenant-scoped handlers work before the
 * real OTP/session auth slice exists. Tenant + roles must come from request context, never the payload.
 */
export const devAuth = fp(async (app) => {
  const companyId = process.env.DEV_COMPANY_ID ?? DEFAULT_COMPANY
  const roles = (process.env.DEV_ROLES ?? 'admin')
    .split(',')
    .map((r) => r.trim())
    .filter(Boolean)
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
