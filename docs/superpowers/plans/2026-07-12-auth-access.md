# Auth + Access Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the system real identity and tenancy — phone+OTP login, long sessions, company-scoped access tokens, invites and role management — and delete `dev-auth`, which is what finally lets the API boot in production.

**Architecture:** An opaque, hashed, cross-company refresh token (~90d) is exchanged at `auth/issue-access-token` for a short-lived signed JWT scoped to ONE company. The database is consulted at refresh, not on every request. The refresh token travels as an `httpOnly` cookie on web and via `expo-secure-store` + `Authorization` on native; the server accepts both. Two Fastify guards — `requireSession` and `requireCompany` — replace `dev-auth`. OTP delivery goes through a `MessagingPort` whose only implementation in this slice is a dev stub that logs.

**Tech Stack:** Fastify 5 + `fastify-type-provider-zod`, Drizzle + postgres-js, Zod contracts shared by API/SDK, `jose` (JWT), `@fastify/cookie`, Vitest + Testcontainers, React 19 + TanStack Query, Expo Router.

**Source of truth:**
- Spec: [`docs/superpowers/specs/2026-07-12-auth-access-design.md`](../specs/2026-07-12-auth-access-design.md)
- [ADR-0004 — Sessão opaca + access token JWT](../../adr/0004-sessao-opaca-e-access-token-jwt.md)
- [ADR-0005 — Transporte do refresh token](../../adr/0005-transporte-do-refresh-token-por-superficie.md)
- [ADR-0006 — Mensageria como porta](../../adr/0006-mensageria-como-porta.md)

## Global Constraints

- **All code in English** — identifiers, comments, commit messages, docstrings. Conversation is pt-BR; source files are not. (`CLAUDE.md`)
- **The environment is read in exactly ONE file per app.** For the API that is `apps/api/src/config.ts`; only `start()` in `src/server.ts` and the migration/seed CLIs may call `loadConfig()`. Everything else takes values as parameters. Biome's `style/noProcessEnv` enforces this; new allowlisted files must be added to `biome.json` `overrides` deliberately.
- **Tenant, roles, origin and author ALWAYS come from the token, never from the payload.**
- **Every write carries a client-generated UUIDv7 `id`** — it is both the entity identity and the idempotency key. There is no separate `command_id`.
- **Domain rejections are HTTP 200** with `{status:'rejected', reason}`. A genuine 404 is only for a detail query on a missing resource.
- **Pagination is keyset cursor, envelope `{items[], next_cursor}`, never a `total`.** UI counters with product meaning (`active_total`) are separate fields.
- **Soft delete everywhere** — `active` flags, never `DELETE`.
- **Tests are written before the implementation they cover.** Never write a test to assert code that already exists.
- **Time is injected.** Any function whose behavior depends on the clock takes `now: Date` as a parameter. No `Date.now()` inside domain logic.
- **Roles are exactly `admin` | `driver`.**
- **OTP is 6 digits.** Cooldown 60s between sends; max 5 sends per phone per hour; code expires in 10 min; max 5 verification attempts per code. Limits apply per phone AND per IP.
- **Access token TTL: 15 minutes. Session TTL: 90 days, FIXED.** `expiresAt` is set once at `confirm-otp` and never extended — after 90 days the user re-authenticates by OTP, full stop. (`lastActivityAt` is recorded as metadata only and never feeds any decision.)
- **Production boots with messaging DISABLED.** `start()` wires the dev messaging stub only outside production; in production it passes `messaging: null` and `request-otp` answers `rejected('messaging_unavailable')` without generating (or logging) any code. The real provider slice replaces the null with a port.
- **Every session-authenticated endpoint lives under `/v1/auth`.** The web session cookie is scoped `Path=/v1/auth` (ADR-0005); a `requireSession` route mounted anywhere else simply never receives the cookie in a real browser. `app.inject` does not enforce cookie paths, so tests will NOT catch a violation — the mount point is the rule.

---

## File Structure

**`packages/core`** — pure, no I/O. Two new rules, mirroring the existing `catalog/composition.ts` pattern.
- `src/access/admin-invariant.ts` — would this change leave the company with zero admins?
- `src/auth/otp-rate-limit.ts` — given recent sends/attempts and `now`, is this send allowed?

**`packages/contracts`** — Zod, one source for API + SDK.
- `src/common/phone.ts` — the phone value object, used by `auth` and `access`.
- `src/auth/{commands,queries,index}.ts`
- `src/access/{commands,queries,index}.ts`

**`apps/api`**
- `src/modules/identity/schema.ts` — the six new tables. One schema file for the whole identity area: `users`, `companies`, `memberships`, `invites`, `sessions`, `otp_codes` change together and are read together.
- `src/modules/auth/{repository,service,routes,index}.ts`
- `src/modules/access/{repository,service,routes,index}.ts`
- `src/modules/messaging/{port,dev-stub}.ts`
- `src/auth/tokens.ts` — mint/verify the two token types. Pure but for `crypto`; no db, no fastify.
- `src/lib/ids.ts` — `newUuidV7(now)`: every server-generated id (the contracts serialize ids as UUIDv7).
- `src/plugins/auth.ts` — `requireSession` / `requireCompany`. **Replaces** `src/plugins/dev-auth.ts` (deleted).
- `src/db/seed.ts` — bootstrap company + first admin.

**`packages/sdk`**
- `src/tokens.ts` — the `TokenStore` interface.
- `src/http.ts` — modified: `credentials: 'include'`, refresh-on-401.
- `src/{auth,access}.ts` — the two new clients.

**`apps/web`**
- `src/features/auth/{AuthProvider,LoginPage,CompanyPicker,RequireAuth}.tsx`
- `src/features/team/{TeamList,InviteForm,MemberDetail}.tsx`

**`apps/mobile`**
- `app/login.tsx`, `lib/tokenStore.ts`, `lib/ids.ts` — plus a reactive session gate in
  `providers/app.tsx` / `app/_layout.tsx` (the TokenStore is a closure React cannot observe).

---

## Task Order

Stages are serial; tasks inside a stage marked **[parallel]** may run concurrently.

| Stage | Tasks | Deliverable |
| --- | --- | --- |
| **A — Pure rules** | 1, 2 | The two decisions that must never be wrong, testable without a database. |
| **B — Contracts** | 3 → 4 → 5 (serial: 5 imports from 4, and 4/5 both touch the package barrel) | The shared schemas API and SDK both derive from. |
| **C — API** | 6 → 14, 14b, 15 | Real auth end-to-end, `dev-auth` deleted, API boots in production (with messaging disabled there until the provider slice). |
| **D — SDK** | 16, 17 | Token store + transparent refresh + the two clients. |
| **E — Clients** | 18 → 19 → 20 → 20b → 21 → 21b | Admin Web login, company picker, team screens; App login with a reactive session gate. |

---

# Stage A — Pure rules

### Task 1: The "company never without an admin" invariant

The single rule whose failure is silent and expensive: an admin removing their own last admin role locks everyone out of the company forever.

**Files:**
- Create: `packages/core/src/access/admin-invariant.ts`
- Create: `packages/core/test/admin-invariant.test.ts`
- Modify: `packages/core/src/index.ts`

**Interfaces:**
- Consumes: nothing.
- Produces: `type Role = 'admin' | 'driver'`; `interface MembershipSnapshot { membershipId: string; roles: Role[]; active: boolean }`; `function wouldOrphanCompany(params: { memberships: MembershipSnapshot[]; membershipId: string; nextRoles?: Role[]; nextActive?: boolean }): boolean`

- [ ] **Step 1: Write the failing test**

```ts
// packages/core/test/admin-invariant.test.ts
import { describe, expect, it } from 'vitest'
import { type MembershipSnapshot, wouldOrphanCompany } from '../src/access/admin-invariant'

const admin = (id: string, active = true): MembershipSnapshot => ({
  membershipId: id,
  roles: ['admin'],
  active,
})
const driver = (id: string, active = true): MembershipSnapshot => ({
  membershipId: id,
  roles: ['driver'],
  active,
})

describe('wouldOrphanCompany', () => {
  it('rejects removing the admin role from the only admin', () => {
    const memberships = [admin('m1'), driver('m2')]
    expect(
      wouldOrphanCompany({ memberships, membershipId: 'm1', nextRoles: ['driver'] }),
    ).toBe(true)
  })

  it('rejects deactivating the only admin', () => {
    const memberships = [admin('m1'), driver('m2')]
    expect(wouldOrphanCompany({ memberships, membershipId: 'm1', nextActive: false })).toBe(true)
  })

  it('allows removing the admin role when another active admin remains', () => {
    const memberships = [admin('m1'), admin('m2')]
    expect(
      wouldOrphanCompany({ memberships, membershipId: 'm1', nextRoles: ['driver'] }),
    ).toBe(false)
  })

  it('does not count an INACTIVE admin as an admin', () => {
    const memberships = [admin('m1'), admin('m2', false)]
    expect(
      wouldOrphanCompany({ memberships, membershipId: 'm1', nextRoles: ['driver'] }),
    ).toBe(true)
  })

  it('allows a change that keeps the admin role', () => {
    const memberships = [admin('m1')]
    expect(
      wouldOrphanCompany({ memberships, membershipId: 'm1', nextRoles: ['admin', 'driver'] }),
    ).toBe(false)
  })

  it('allows reactivating', () => {
    const memberships = [admin('m1', false), admin('m2')]
    expect(wouldOrphanCompany({ memberships, membershipId: 'm1', nextActive: true })).toBe(false)
  })

  it('ignores an unknown membership id (nothing changes, nothing orphans)', () => {
    const memberships = [admin('m1')]
    expect(
      wouldOrphanCompany({ memberships, membershipId: 'ghost', nextRoles: ['driver'] }),
    ).toBe(false)
  })

  it('rejects a change on the only admin of a single-member company', () => {
    const memberships = [admin('m1')]
    expect(wouldOrphanCompany({ memberships, membershipId: 'm1', nextActive: false })).toBe(true)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @coleta/core test`
Expected: FAIL — `Failed to resolve import "../src/access/admin-invariant"`.

- [ ] **Step 3: Write minimal implementation**

```ts
// packages/core/src/access/admin-invariant.ts
/**
 * Pure guard for the invariant "a company is NEVER left without an admin".
 *
 * The company's access is only as alive as its active admins: an inactive membership carries no
 * access, so an inactive admin does not count. `set-roles` and `set-membership-status` both funnel
 * through here before they touch the database.
 *
 * No I/O: the service loads the company's memberships and asks this what the change would do.
 */
export type Role = 'admin' | 'driver'

export interface MembershipSnapshot {
  membershipId: string
  roles: Role[]
  active: boolean
}

const isActiveAdmin = (m: MembershipSnapshot): boolean => m.active && m.roles.includes('admin')

/**
 * `nextRoles` / `nextActive` describe the intended change; whichever is omitted stays as it is.
 * Returns true when applying the change would leave the company with zero active admins.
 */
export function wouldOrphanCompany(params: {
  memberships: MembershipSnapshot[]
  membershipId: string
  nextRoles?: Role[]
  nextActive?: boolean
}): boolean {
  const { memberships, membershipId, nextRoles, nextActive } = params
  const after = memberships.map((m) =>
    m.membershipId === membershipId
      ? { ...m, roles: nextRoles ?? m.roles, active: nextActive ?? m.active }
      : m,
  )
  return !after.some(isActiveAdmin)
}
```

- [ ] **Step 4: Export it**

```ts
// packages/core/src/index.ts — ADD this line alongside the existing catalog export
export * from './access/admin-invariant'
```

- [ ] **Step 5: Run tests to verify they pass**

Run: `pnpm --filter @coleta/core test`
Expected: PASS — 8 new tests, plus the 8 existing `composition.test.ts` tests still green.

- [ ] **Step 6: Commit**

```bash
git add packages/core/src/access/admin-invariant.ts packages/core/test/admin-invariant.test.ts packages/core/src/index.ts
git commit -m "feat(core): add the company-never-without-an-admin invariant"
```

---

### Task 2: The OTP rate-limit rule

**Depends on:** Task 1 (both touch `packages/core/src/index.ts`).

The whole anti-abuse baseline as one pure function. Every threshold from the spec lives here, and `now` is a parameter — so the tests are instant and exact instead of slow and flaky.

**Files:**
- Create: `packages/core/src/auth/otp-rate-limit.ts`
- Create: `packages/core/test/otp-rate-limit.test.ts`
- Modify: `packages/core/src/index.ts`

**Interfaces:**
- Consumes: nothing.
- Produces: `OTP_POLICY`; `interface OtpSend { sentAt: Date }`; `type RateLimitVerdict = { allowed: true } | { allowed: false; reason: string }`; `function checkOtpSend(params: { recentSends: OtpSend[]; now: Date }): RateLimitVerdict`; `function checkOtpAttempt(params: { attempts: number; expiresAt: Date; consumedAt: Date | null; now: Date }): RateLimitVerdict`

- [ ] **Step 1: Write the failing test**

```ts
// packages/core/test/otp-rate-limit.test.ts
import { describe, expect, it } from 'vitest'
import { checkOtpAttempt, checkOtpSend, OTP_POLICY } from '../src/auth/otp-rate-limit'

const NOW = new Date('2026-07-12T12:00:00Z')
const secondsAgo = (s: number) => new Date(NOW.getTime() - s * 1000)
const minutesAgo = (m: number) => secondsAgo(m * 60)

describe('checkOtpSend', () => {
  it('allows the first send', () => {
    expect(checkOtpSend({ recentSends: [], now: NOW })).toEqual({ allowed: true })
  })

  it('rejects a resend inside the 60s cooldown', () => {
    const verdict = checkOtpSend({ recentSends: [{ sentAt: secondsAgo(30) }], now: NOW })
    expect(verdict).toEqual({ allowed: false, reason: 'cooldown' })
  })

  it('allows a resend exactly at the cooldown boundary', () => {
    expect(checkOtpSend({ recentSends: [{ sentAt: secondsAgo(60) }], now: NOW })).toEqual({
      allowed: true,
    })
  })

  it('rejects the 6th send within the hour', () => {
    const recentSends = [2, 10, 20, 30, 40].map((m) => ({ sentAt: minutesAgo(m) }))
    expect(checkOtpSend({ recentSends, now: NOW })).toEqual({ allowed: false, reason: 'hourly-cap' })
  })

  it('does not count sends older than an hour toward the cap', () => {
    const recentSends = [2, 10, 20, 30, 61, 90].map((m) => ({ sentAt: minutesAgo(m) }))
    expect(checkOtpSend({ recentSends, now: NOW })).toEqual({ allowed: true })
  })

  it('exposes the policy it enforces', () => {
    expect(OTP_POLICY).toEqual({
      codeLength: 6,
      cooldownSeconds: 60,
      maxSendsPerHour: 5,
      expiryMinutes: 10,
      maxAttempts: 5,
    })
  })
})

describe('checkOtpAttempt', () => {
  const fresh = { attempts: 0, expiresAt: new Date(NOW.getTime() + 60_000), consumedAt: null }

  it('allows an attempt on a fresh code', () => {
    expect(checkOtpAttempt({ ...fresh, now: NOW })).toEqual({ allowed: true })
  })

  it('rejects an expired code', () => {
    const expiresAt = new Date(NOW.getTime() - 1000)
    expect(checkOtpAttempt({ ...fresh, expiresAt, now: NOW })).toEqual({
      allowed: false,
      reason: 'expired',
    })
  })

  it('rejects a code already consumed', () => {
    expect(checkOtpAttempt({ ...fresh, consumedAt: minutesAgo(1), now: NOW })).toEqual({
      allowed: false,
      reason: 'consumed',
    })
  })

  it('rejects the 6th attempt', () => {
    expect(checkOtpAttempt({ ...fresh, attempts: 5, now: NOW })).toEqual({
      allowed: false,
      reason: 'too-many-attempts',
    })
  })

  it('allows the 5th attempt', () => {
    expect(checkOtpAttempt({ ...fresh, attempts: 4, now: NOW })).toEqual({ allowed: true })
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @coleta/core test`
Expected: FAIL — `Failed to resolve import "../src/auth/otp-rate-limit"`.

- [ ] **Step 3: Write minimal implementation**

```ts
// packages/core/src/auth/otp-rate-limit.ts
/**
 * The OTP anti-abuse baseline, as pure decisions. Every threshold the spec fixed lives HERE and
 * nowhere else, so there is one place to read them and one place to change them.
 *
 * `now` is a parameter, never `Date.now()`: half of this rule is about time, and a rule you cannot
 * test at an exact instant is a rule you cannot trust. The caller (the auth service) supplies the
 * clock; the same function serves the per-phone and the per-IP limit — it only ever sees a list of
 * recent sends, and does not care how the caller scoped them.
 */
export const OTP_POLICY = {
  codeLength: 6,
  cooldownSeconds: 60,
  maxSendsPerHour: 5,
  expiryMinutes: 10,
  maxAttempts: 5,
} as const

export interface OtpSend {
  sentAt: Date
}

export type RateLimitVerdict = { allowed: true } | { allowed: false; reason: string }

const ALLOWED: RateLimitVerdict = { allowed: true }
const deny = (reason: string): RateLimitVerdict => ({ allowed: false, reason })

/** May a code be sent, given the sends already made? Pass the sends for ONE scope (a phone, or an IP). */
export function checkOtpSend(params: { recentSends: OtpSend[]; now: Date }): RateLimitVerdict {
  const { recentSends, now } = params
  const cooldownStart = now.getTime() - OTP_POLICY.cooldownSeconds * 1000
  if (recentSends.some((s) => s.sentAt.getTime() > cooldownStart)) return deny('cooldown')

  const hourStart = now.getTime() - 3_600_000
  const withinHour = recentSends.filter((s) => s.sentAt.getTime() > hourStart)
  if (withinHour.length >= OTP_POLICY.maxSendsPerHour) return deny('hourly-cap')

  return ALLOWED
}

/** May this code be verified once more? */
export function checkOtpAttempt(params: {
  attempts: number
  expiresAt: Date
  consumedAt: Date | null
  now: Date
}): RateLimitVerdict {
  const { attempts, expiresAt, consumedAt, now } = params
  if (consumedAt) return deny('consumed')
  if (expiresAt.getTime() <= now.getTime()) return deny('expired')
  if (attempts >= OTP_POLICY.maxAttempts) return deny('too-many-attempts')
  return ALLOWED
}
```

- [ ] **Step 4: Export it**

```ts
// packages/core/src/index.ts — ADD alongside the catalog and access exports
export * from './auth/otp-rate-limit'
```

- [ ] **Step 5: Run tests to verify they pass**

Run: `pnpm --filter @coleta/core test`
Expected: PASS — 11 new tests.

- [ ] **Step 6: Commit**

```bash
git add packages/core/src/auth/otp-rate-limit.ts packages/core/test/otp-rate-limit.test.ts packages/core/src/index.ts
git commit -m "feat(core): add the OTP rate-limit policy as pure decisions"
```

---

# Stage B — Contracts

### Task 3: The phone value object

**Depends on:** nothing (may run alongside Stage A).

Both `auth` and `access` take a phone. It gets one definition, and that definition is where the E.164 rules live.

**Files:**
- Create: `packages/contracts/src/common/phone.ts`
- Create: `packages/contracts/test/phone.test.ts`
- Modify: `packages/contracts/src/index.ts`

**Interfaces:**
- Produces: `const phone: z.ZodObject<{country_code, number}>`; `type Phone = { country_code: string; number: string }`

- [ ] **Step 1: Write the failing test**

```ts
// packages/contracts/test/phone.test.ts
import { describe, expect, it } from 'vitest'
import { phone } from '../src/common/phone'

describe('phone', () => {
  it('accepts a Brazilian mobile', () => {
    expect(phone.parse({ country_code: '+55', number: '11987654321' })).toEqual({
      country_code: '+55',
      number: '11987654321',
    })
  })

  it('requires the leading + on the country code', () => {
    expect(phone.safeParse({ country_code: '55', number: '11987654321' }).success).toBe(false)
  })

  it('rejects a country code starting with 0', () => {
    expect(phone.safeParse({ country_code: '+055', number: '11987654321' }).success).toBe(false)
  })

  it('strips a leading zero (carrier prefix) from the number', () => {
    expect(phone.parse({ country_code: '+55', number: '011987654321' })).toEqual({
      country_code: '+55',
      number: '11987654321',
    })
  })

  it('rejects a number with non-digits', () => {
    expect(phone.safeParse({ country_code: '+55', number: '11 98765-4321' }).success).toBe(false)
  })

  it('rejects a number shorter than 8 significant digits', () => {
    expect(phone.safeParse({ country_code: '+55', number: '1234567' }).success).toBe(false)
  })

  it('rejects an empty number', () => {
    expect(phone.safeParse({ country_code: '+55', number: '' }).success).toBe(false)
  })

  it('rejects a number longer than E.164 allows', () => {
    expect(phone.safeParse({ country_code: '+55', number: '1'.repeat(16) }).success).toBe(false)
  })

  it('rejects country code + number exceeding 15 digits combined', () => {
    expect(
      phone.safeParse({ country_code: '+595', number: '123456789012345' }).success,
    ).toBe(false)
  })

  it('rejects extra keys', () => {
    const parsed = phone.safeParse({ country_code: '+55', number: '11987654321', label: 'home' })
    expect(parsed.success && 'label' in parsed.data).toBe(false)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @coleta/contracts test`
Expected: FAIL — `Failed to resolve import "../src/common/phone"`.

- [ ] **Step 3: Write minimal implementation**

```ts
// packages/contracts/src/common/phone.ts
import { z } from 'zod'

/**
 * The phone is the ONLY credential in this system — there is no email and no password. It is therefore
 * a value object, not a loose string, and it is stored split so that lookups never depend on formatting.
 *
 * Normalisation happens HERE, not in the clients: the same real-world phone must never produce two
 * distinct users, and the schema is the one place API, SDK, seed CLI and every client share. Clients
 * strip separators; this contract strips the carrier-prefix leading zeros ("011 98765-4321" and
 * "11 98765-4321" are the same phone) and enforces E.164's 15-digit total cap across both fields.
 */
export const phone = z
  .object({
    country_code: z
      .string()
      .regex(/^\+[1-9]\d{0,2}$/, 'country code must be + followed by 1-3 digits, no leading zero'),
    number: z
      .string()
      .regex(/^\d{1,15}$/, 'number must be 1-15 digits, no separators')
      .transform((n) => n.replace(/^0+/, ''))
      .pipe(z.string().regex(/^[1-9]\d{7,14}$/, 'number must be 8-15 significant digits')),
  })
  .superRefine((p, ctx) => {
    if (p.country_code.length - 1 + p.number.length > 15) {
      ctx.addIssue({
        code: 'custom',
        message: 'country code + number must not exceed 15 digits (E.164)',
        path: ['number'],
      })
    }
  })

export type Phone = z.infer<typeof phone>
```

- [ ] **Step 4: Export it**

```ts
// packages/contracts/src/index.ts — ADD alongside the existing common exports
export * from './common/phone'
```

- [ ] **Step 5: Run tests to verify they pass**

Run: `pnpm --filter @coleta/contracts test`
Expected: PASS — 10 new tests, the 21 existing ones still green.

- [ ] **Step 6: Commit**

```bash
git add packages/contracts/src/common/phone.ts packages/contracts/test/phone.test.ts packages/contracts/src/index.ts
git commit -m "feat(contracts): add the phone value object"
```

---

### Task 4: `auth` contracts **[parallel with Task 5]**

**Depends on:** Task 3.

**Files:**
- Create: `packages/contracts/src/auth/commands.ts`
- Create: `packages/contracts/src/auth/queries.ts`
- Create: `packages/contracts/src/auth/index.ts`
- Create: `packages/contracts/test/auth.test.ts`
- Modify: `packages/contracts/src/index.ts`

**Interfaces:**
- Consumes: `phone` (Task 3), `uuidV7` (existing, `src/common/ids.ts`), `commandResult` (existing).
- Produces: `requestOtp`, `confirmOtp`, `issueAccessToken`, `endSession`, `clientHints`, `confirmOtpResult`, `accessTokenResult`, `profileResult`, `companySummary`, `myCompaniesResult`, and their inferred types (`RequestOtp`, `ConfirmOtp`, `IssueAccessToken`, `EndSession`, `ConfirmOtpResult`, `AccessTokenResult`, `ProfileResult`, `CompanySummary`, `MyCompaniesResult`). `my-companies` is an AUTH contract, not an access one: it is authenticated by the session, and every session-authenticated endpoint lives under `/v1/auth` (see Global Constraints — the cookie's `Path` makes that a hard rule, not taste).

- [ ] **Step 1: Write the failing test**

```ts
// packages/contracts/test/auth.test.ts
import { describe, expect, it } from 'vitest'
import {
  accessTokenResult,
  confirmOtp,
  confirmOtpResult,
  endSession,
  issueAccessToken,
  myCompaniesResult,
  profileResult,
  requestOtp,
} from '../src/auth'

const ID = '01890a5d-ac96-774b-bcce-b302099a8057'
const PHONE = { country_code: '+55', number: '11987654321' }

describe('requestOtp', () => {
  it('accepts a client id and a phone', () => {
    expect(requestOtp.parse({ id: ID, phone: PHONE })).toEqual({ id: ID, phone: PHONE })
  })

  it('rejects a non-v7 uuid', () => {
    const v4 = '9f1b8c2e-4d3a-4f5b-8c7d-1e2f3a4b5c6d'
    expect(requestOtp.safeParse({ id: v4, phone: PHONE }).success).toBe(false)
  })
})

describe('confirmOtp', () => {
  it('accepts a 6-digit code and optional client hints', () => {
    const parsed = confirmOtp.parse({
      id: ID,
      phone: PHONE,
      code: '123456',
      client_hints: { platform: 'Android', model: 'Moto G', mobile: true },
    })
    expect(parsed.code).toBe('123456')
    expect(parsed.client_hints?.platform).toBe('Android')
  })

  it('works without client hints', () => {
    expect(confirmOtp.parse({ id: ID, phone: PHONE, code: '123456' }).client_hints).toBeUndefined()
  })

  it('rejects a 5-digit code', () => {
    expect(confirmOtp.safeParse({ id: ID, phone: PHONE, code: '12345' }).success).toBe(false)
  })

  it('rejects a non-numeric code', () => {
    expect(confirmOtp.safeParse({ id: ID, phone: PHONE, code: 'abc123' }).success).toBe(false)
  })
})

describe('confirmOtpResult', () => {
  it('carries the companies and omits the session token on web', () => {
    const parsed = confirmOtpResult.parse({
      companies: [{ company_id: ID, name: 'Laticínio Boa Vista', roles: ['admin'], active: true }],
    })
    expect(parsed.session_token).toBeUndefined()
    expect(parsed.companies).toHaveLength(1)
  })

  it('carries the session token on native', () => {
    const parsed = confirmOtpResult.parse({ companies: [], session_token: 'opaque-token' })
    expect(parsed.session_token).toBe('opaque-token')
  })

  it('accepts zero companies — a user with no membership is legitimate', () => {
    expect(confirmOtpResult.parse({ companies: [] }).companies).toEqual([])
  })
})

describe('issueAccessToken', () => {
  it('takes the company to scope the token to', () => {
    expect(issueAccessToken.parse({ id: ID, company_id: ID }).company_id).toBe(ID)
  })

  it('requires the company — there is no implicit emission', () => {
    expect(issueAccessToken.safeParse({ id: ID }).success).toBe(false)
  })
})

describe('accessTokenResult', () => {
  it('returns the token, its expiry and the roles it carries', () => {
    const parsed = accessTokenResult.parse({
      access_token: 'jwt',
      expires_in: 900,
      company_id: ID,
      roles: ['admin', 'driver'],
    })
    expect(parsed.expires_in).toBe(900)
    expect(parsed.roles).toEqual(['admin', 'driver'])
  })

  it('rejects an unknown role', () => {
    const bad = { access_token: 'jwt', expires_in: 900, company_id: ID, roles: ['owner'] }
    expect(accessTokenResult.safeParse(bad).success).toBe(false)
  })
})

describe('endSession', () => {
  it('defaults the scope to the current session', () => {
    expect(endSession.parse({ id: ID }).scope).toBe('current')
  })

  it('accepts the global logout scope', () => {
    expect(endSession.parse({ id: ID, scope: 'all' }).scope).toBe('all')
  })
})

describe('profileResult', () => {
  it('carries identity plus the roles of the current token', () => {
    const parsed = profileResult.parse({
      user_id: ID,
      name: 'Ana',
      phone: PHONE,
      initials: 'A',
      language: 'pt-BR',
      roles: ['driver'],
    })
    expect(parsed.language).toBe('pt-BR')
  })

  it('rejects an unsupported language', () => {
    const bad = { user_id: ID, name: 'Ana', phone: PHONE, initials: 'A', language: 'fr', roles: [] }
    expect(profileResult.safeParse(bad).success).toBe(false)
  })
})

describe('myCompaniesResult', () => {
  it('carries the companies of the session, zero included', () => {
    expect(myCompaniesResult.parse({ companies: [] }).companies).toEqual([])
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @coleta/contracts test`
Expected: FAIL — `Failed to resolve import "../src/auth"`.

- [ ] **Step 3: Write the commands**

```ts
// packages/contracts/src/auth/commands.ts
import { z } from 'zod'
import { uuidV7 } from '../common/ids'
import { phone } from '../common/phone'

/** Exactly the two roles this system has. Anything else is a contract violation, not a new feature. */
export const role = z.enum(['admin', 'driver'])
export type Role = z.infer<typeof role>

/**
 * Device metadata attached to a session. On the Admin Web this is filled from the `Sec-CH-UA-*` Client
 * Hints headers; on the app the client builds the same shape from `expo-device`. Same column, same
 * shape, two origins — see the spec, §2.
 */
export const clientHints = z.object({
  platform: z.string().max(64).optional(),
  platform_version: z.string().max(64).optional(),
  model: z.string().max(128).optional(),
  mobile: z.boolean().optional(),
  brand: z.string().max(64).optional(),
})
export type ClientHints = z.infer<typeof clientHints>

/** Resending is the SAME command — there is no separate resend verb. */
export const requestOtp = z.object({ id: uuidV7, phone })
export type RequestOtp = z.infer<typeof requestOtp>

export const confirmOtp = z.object({
  id: uuidV7,
  phone,
  code: z.string().regex(/^\d{6}$/, 'the code is exactly 6 digits'),
  client_hints: clientHints.optional(),
})
export type ConfirmOtp = z.infer<typeof confirmOtp>

/**
 * Refresh AND company switch, in one command: same session, no new OTP. Emission is ALWAYS explicit —
 * even with a single membership the client calls this after confirm-otp. One path, no special case.
 */
export const issueAccessToken = z.object({ id: uuidV7, company_id: uuidV7 })
export type IssueAccessToken = z.infer<typeof issueAccessToken>

export const endSession = z.object({
  id: uuidV7,
  scope: z.enum(['current', 'all']).default('current'),
})
export type EndSession = z.infer<typeof endSession>
```

- [ ] **Step 4: Write the queries**

```ts
// packages/contracts/src/auth/queries.ts
import { z } from 'zod'
import { uuidV7 } from '../common/ids'
import { phone } from '../common/phone'
import { role } from './commands'

/** One company the signed-in user belongs to, with the roles they hold there. */
export const companySummary = z.object({
  company_id: uuidV7,
  name: z.string(),
  acronym: z.string().nullable().optional(),
  roles: z.array(role),
  active: z.boolean(),
})
export type CompanySummary = z.infer<typeof companySummary>

/**
 * `session_token` is present ONLY for native clients. On the web the refresh token goes back as an
 * httpOnly cookie and MUST NOT appear in the body — if JavaScript can read it, httpOnly bought nothing
 * (ADR-0005).
 */
export const confirmOtpResult = z.object({
  session_token: z.string().optional(),
  companies: z.array(companySummary),
})
export type ConfirmOtpResult = z.infer<typeof confirmOtpResult>

export const accessTokenResult = z.object({
  access_token: z.string(),
  /** Seconds. The client refreshes before this elapses; it never persists the token. */
  expires_in: z.number().int().positive(),
  company_id: uuidV7,
  roles: z.array(role),
})
export type AccessTokenResult = z.infer<typeof accessTokenResult>

export const profileResult = z.object({
  user_id: uuidV7,
  name: z.string(),
  phone,
  initials: z.string(),
  language: z.enum(['pt-BR', 'es']),
  photo_media_id: uuidV7.nullable().optional(),
  /** From the current token, not from the user: the same person holds different roles per company. */
  roles: z.array(role),
})
export type ProfileResult = z.infer<typeof profileResult>

/**
 * Cross-tenant: served by the SESSION, not by a company-scoped token — which is why it lives in auth.
 * The web session cookie is scoped `Path=/v1/auth`, so a session-authenticated route mounted anywhere
 * else would simply never receive the cookie in a real browser.
 */
export const myCompaniesResult = z.object({ companies: z.array(companySummary) })
export type MyCompaniesResult = z.infer<typeof myCompaniesResult>
```

- [ ] **Step 5: Barrel it and export from the package root**

```ts
// packages/contracts/src/auth/index.ts
export * from './commands'
export * from './queries'
```

```ts
// packages/contracts/src/index.ts — ADD alongside the catalog export
export * from './auth'
```

- [ ] **Step 6: Run tests to verify they pass**

Run: `pnpm --filter @coleta/contracts test`
Expected: PASS — 18 new tests.

- [ ] **Step 7: Commit**

```bash
git add packages/contracts/src/auth packages/contracts/test/auth.test.ts packages/contracts/src/index.ts
git commit -m "feat(contracts): add the auth commands and queries"
```

---

### Task 5: `access` contracts **[serial, after Task 4]**

**Depends on:** Tasks 3 AND 4 — `access/commands.ts` imports `role` from `../auth/commands`, and both tasks modify `packages/contracts/src/index.ts`. Running them in parallel would fail to compile and conflict on the barrel.

**Files:**
- Create: `packages/contracts/src/access/commands.ts`
- Create: `packages/contracts/src/access/queries.ts`
- Create: `packages/contracts/src/access/index.ts`
- Create: `packages/contracts/test/access.test.ts`
- Modify: `packages/contracts/src/index.ts`

**Interfaces:**
- Consumes: `phone` (Task 3), `uuidV7`, `cursorParams` (existing, `src/common/envelope.ts`), `role` (Task 4, from `../auth/commands`).
- Produces: `createInvite`, `resendInvite`, `setRoles`, `setMembershipStatus`, `membersQuery`, `memberQuery`, `memberSummary`, `memberDetail`, `membersResult` + inferred types. (`myCompaniesResult` lives in the AUTH contracts — Task 4 — because the endpoint is session-authenticated and mounted under `/v1/auth`.)

- [ ] **Step 1: Write the failing test**

```ts
// packages/contracts/test/access.test.ts
import { describe, expect, it } from 'vitest'
import {
  createInvite,
  memberDetail,
  membersQuery,
  membersResult,
  setMembershipStatus,
  setRoles,
} from '../src/access'

const ID = '01890a5d-ac96-774b-bcce-b302099a8057'
const PHONE = { country_code: '+55', number: '11987654321' }

describe('createInvite', () => {
  it('takes a phone, an optional name and at least one role', () => {
    const parsed = createInvite.parse({ id: ID, phone: PHONE, name: 'Ana', roles: ['driver'] })
    expect(parsed.roles).toEqual(['driver'])
  })

  it('rejects an empty role set — an invite with no role grants nothing', () => {
    expect(createInvite.safeParse({ id: ID, phone: PHONE, roles: [] }).success).toBe(false)
  })

  it('never takes a company — the tenant comes from the token', () => {
    const parsed = createInvite.parse({
      id: ID,
      phone: PHONE,
      roles: ['admin'],
      company_id: ID,
    })
    expect('company_id' in parsed).toBe(false)
  })
})

describe('setRoles', () => {
  it('takes the COMPLETE desired set, not a delta', () => {
    const parsed = setRoles.parse({ id: ID, membership_id: ID, roles: ['admin', 'driver'] })
    expect(parsed.roles).toEqual(['admin', 'driver'])
  })

  it('rejects an empty set', () => {
    expect(setRoles.safeParse({ id: ID, membership_id: ID, roles: [] }).success).toBe(false)
  })
})

describe('setMembershipStatus', () => {
  it('is one parameterised command, not deactivate + reactivate', () => {
    expect(setMembershipStatus.parse({ id: ID, membership_id: ID, active: false }).active).toBe(false)
    expect(setMembershipStatus.parse({ id: ID, membership_id: ID, active: true }).active).toBe(true)
  })
})

describe('membersQuery', () => {
  it('accepts search, role and status filters plus a cursor', () => {
    const parsed = membersQuery.parse({
      search: 'ana',
      role: 'driver',
      status: 'pending_invite',
      cursor: 'abc',
      limit: '50',
    })
    expect(parsed.limit).toBe(50)
    expect(parsed.status).toBe('pending_invite')
  })

  it('rejects an unknown status', () => {
    expect(membersQuery.safeParse({ status: 'banned' }).success).toBe(false)
  })
})

describe('membersResult', () => {
  it('mixes memberships and invites, discriminated by type, with active_total apart', () => {
    const parsed = membersResult.parse({
      items: [
        {
          type: 'invite',
          invite_id: ID,
          name: 'Ana',
          phone: PHONE,
          roles: ['driver'],
          status: 'pending',
        },
        {
          type: 'membership',
          membership_id: ID,
          user_id: ID,
          name: 'Bruno',
          phone: PHONE,
          roles: ['admin'],
          status: 'active',
        },
      ],
      next_cursor: null,
      active_total: 1,
    })
    expect(parsed.items[0].type).toBe('invite')
    expect(parsed.active_total).toBe(1)
  })

  it('carries NO total — the envelope never counts results', () => {
    const parsed = membersResult.parse({ items: [], next_cursor: null, active_total: 0 })
    expect('total' in parsed).toBe(false)
  })
})

describe('memberDetail', () => {
  it('adds the pending_invite block to the summary', () => {
    const parsed = memberDetail.parse({
      type: 'membership',
      membership_id: ID,
      user_id: ID,
      name: 'Bruno',
      phone: PHONE,
      roles: ['admin'],
      status: 'active',
      pending_invite: { invite_id: ID, sent_at: '2026-07-12T12:00:00Z', expires_at: '2026-07-19T12:00:00Z' },
    })
    expect(parsed.pending_invite?.invite_id).toBe(ID)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @coleta/contracts test`
Expected: FAIL — `Failed to resolve import "../src/access"`.

- [ ] **Step 3: Write the commands**

```ts
// packages/contracts/src/access/commands.ts
import { z } from 'zod'
import { role } from '../auth/commands'
import { uuidV7 } from '../common/ids'
import { phone } from '../common/phone'

/**
 * The tenant is NEVER in the payload — it comes from the token. Zod strips unknown keys by default,
 * so a client that sends `company_id` has it silently discarded rather than honoured, which is the
 * behaviour we want: there is exactly one way to say which company you are acting in.
 */
export const createInvite = z.object({
  id: uuidV7,
  phone,
  name: z.string().min(1).optional(),
  roles: z.array(role).nonempty('an invite must grant at least one role'),
})
export type CreateInvite = z.infer<typeof createInvite>

export const resendInvite = z.object({ id: uuidV7, invite_id: uuidV7 })
export type ResendInvite = z.infer<typeof resendInvite>

/** The COMPLETE desired set, not a delta: the UI confirms the whole thing in one Save. Idempotent. */
export const setRoles = z.object({
  id: uuidV7,
  membership_id: uuidV7,
  roles: z.array(role).nonempty('a membership must hold at least one role'),
})
export type SetRoles = z.infer<typeof setRoles>

/** Soft delete/restore. The UI shows "Deactivate" and "Reactivate"; it is ONE parameterised command. */
export const setMembershipStatus = z.object({
  id: uuidV7,
  membership_id: uuidV7,
  active: z.boolean(),
})
export type SetMembershipStatus = z.infer<typeof setMembershipStatus>
```

- [ ] **Step 4: Write the queries**

```ts
// packages/contracts/src/access/queries.ts
import { z } from 'zod'
import { role } from '../auth/commands'
import { cursorParams } from '../common/envelope'
import { uuidV7 } from '../common/ids'
import { phone } from '../common/phone'

export const memberStatus = z.enum(['active', 'inactive', 'pending_invite'])

/**
 * Invites and memberships share ONE list (screen 18), discriminated by `type` — they are different
 * aggregates that the admin thinks of as one roster.
 */
export const memberSummary = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('membership'),
    membership_id: uuidV7,
    user_id: uuidV7,
    name: z.string(),
    phone,
    roles: z.array(role),
    status: z.enum(['active', 'inactive']),
  }),
  z.object({
    type: z.literal('invite'),
    invite_id: uuidV7,
    name: z.string(),
    phone,
    roles: z.array(role),
    status: z.literal('pending'),
  }),
])
export type MemberSummary = z.infer<typeof memberSummary>

export const membersQuery = cursorParams.extend({
  search: z.string().optional(),
  role: role.optional(),
  status: memberStatus.optional(),
})
export type MembersQuery = z.infer<typeof membersQuery>

/**
 * `active_total` is a UI counter with product meaning, deliberately NOT pagination metadata — the
 * envelope never carries a result total (convention 6). Ordering is fixed by the contract: pending
 * invites first (most recent first), then active memberships A-Z, then inactive A-Z.
 */
export const membersResult = z.object({
  items: z.array(memberSummary),
  next_cursor: z.string().nullable(),
  active_total: z.number().int().nonnegative(),
})
export type MembersResult = z.infer<typeof membersResult>

export const memberQuery = z.object({ membership_id: uuidV7 })
export type MemberQuery = z.infer<typeof memberQuery>

/** MemberDetail ⊃ MemberSummary: the list carries the summary, the detail screen gets the rich block. */
export const memberDetail = z.object({
  type: z.literal('membership'),
  membership_id: uuidV7,
  user_id: uuidV7,
  name: z.string(),
  phone,
  roles: z.array(role),
  status: z.enum(['active', 'inactive']),
  pending_invite: z
    .object({
      invite_id: uuidV7,
      sent_at: z.string(),
      expires_at: z.string(),
    })
    .nullable()
    .optional(),
})
export type MemberDetail = z.infer<typeof memberDetail>
```

- [ ] **Step 5: Barrel it and export from the package root**

```ts
// packages/contracts/src/access/index.ts
export * from './commands'
export * from './queries'
```

```ts
// packages/contracts/src/index.ts — ADD alongside the catalog and auth exports
export * from './access'
```

- [ ] **Step 6: Run tests to verify they pass**

Run: `pnpm --filter @coleta/contracts test`
Expected: PASS — 11 new tests.

- [ ] **Step 7: Commit**

```bash
git add packages/contracts/src/access packages/contracts/test/access.test.ts packages/contracts/src/index.ts
git commit -m "feat(contracts): add the access commands and queries"
```

---

# Stage C — API

### Task 6: The identity schema and its migration

**Depends on:** Task 2 (nothing at compile time, but the enum values must match `Role`).

Six tables in one schema file: they change together and are read together.

**Files:**
- Create: `apps/api/src/modules/identity/schema.ts`
- Create: `apps/api/test/identity-schema.test.ts`
- Create (generated): `apps/api/migrations/0002_*.sql`

**Interfaces:**
- Produces: `users`, `companies`, `memberships`, `invites`, `sessions`, `otpCodes` (Drizzle tables) and their `$inferSelect` / `$inferInsert` types; `roleEnum`, `inviteStatusEnum`.

- [ ] **Step 1: Write the failing test**

The test asserts the constraints that carry meaning — the ones a careless migration would drop.

```ts
// apps/api/test/identity-schema.test.ts
import { role } from '@coleta/contracts'
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createDb } from '../src/db/client'
import { runMigrations } from '../src/db/migrate'
import { companies, invites, memberships, roleEnum, users } from '../src/modules/identity/schema'
import { databaseConfigOf } from './support/database-config'

let container: StartedPostgreSqlContainer
let db: ReturnType<typeof createDb>['db']
let close: () => Promise<void>

const COMPANY = '01890a5d-ac96-774b-bcce-b302099a8001'
const USER = '01890a5d-ac96-774b-bcce-b302099a8002'

beforeAll(async () => {
  container = await new PostgreSqlContainer('postgres:16-alpine').start()
  const config = databaseConfigOf(container)
  await runMigrations(config)
  const created = createDb(config)
  db = created.db
  close = created.close
  await db.insert(companies).values({ id: COMPANY, name: 'Laticínio Boa Vista', city: 'Piracicaba', state: 'SP' })
  await db.insert(users).values({
    id: USER,
    name: 'Ana',
    phoneCountryCode: '+55',
    phoneNumber: '11987654321',
  })
}, 120_000)

afterAll(async () => {
  await close?.()
  await container?.stop()
})

describe('identity schema', () => {
  it('enforces one user per phone, globally', async () => {
    await expect(
      db.insert(users).values({
        id: '01890a5d-ac96-774b-bcce-b302099a8003',
        name: 'Impostor',
        phoneCountryCode: '+55',
        phoneNumber: '11987654321',
      }),
    ).rejects.toThrow()
  })

  it('enforces one membership per (user, company)', async () => {
    await db.insert(memberships).values({
      id: '01890a5d-ac96-774b-bcce-b302099a8004',
      userId: USER,
      companyId: COMPANY,
      roles: ['admin'],
    })
    await expect(
      db.insert(memberships).values({
        id: '01890a5d-ac96-774b-bcce-b302099a8005',
        userId: USER,
        companyId: COMPANY,
        roles: ['driver'],
      }),
    ).rejects.toThrow()
  })

  it('refuses a membership pointing at a company that does not exist', async () => {
    await expect(
      db.insert(memberships).values({
        id: '01890a5d-ac96-774b-bcce-b302099a8006',
        userId: USER,
        companyId: '01890a5d-ac96-774b-bcce-b30209999999',
        roles: ['admin'],
      }),
    ).rejects.toThrow()
  })

  it('refuses a second PENDING invite for the same phone in the same company', async () => {
    const base = {
      companyId: COMPANY,
      phoneCountryCode: '+55',
      phoneNumber: '11900000000',
      roles: ['driver' as const],
      expiresAt: new Date('2026-08-01T00:00:00Z'),
    }
    await db.insert(invites).values({
      ...base,
      id: '01890a5d-ac96-774b-bcce-b302099a8007',
      tokenHash: 'hash-one',
    })
    await expect(
      db.insert(invites).values({
        ...base,
        id: '01890a5d-ac96-774b-bcce-b302099a8008',
        tokenHash: 'hash-two',
      }),
    ).rejects.toThrow()
  })

  it('keeps the pg role enum in lockstep with the contracts role enum', () => {
    // Three sites define the roles (core type, contracts enum, pg enum) with no compile-time link
    // between DB and contracts. This is the tripwire a future third role must trip.
    expect([...roleEnum.enumValues].sort()).toEqual([...role.options].sort())
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @coleta/api test identity-schema`
Expected: FAIL — cannot resolve `../src/modules/identity/schema`.

- [ ] **Step 3: Write the schema**

```ts
// apps/api/src/modules/identity/schema.ts
import { sql } from 'drizzle-orm'
import {
  boolean,
  index,
  inet,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'

/** Exactly the two roles the system has — matches the `role` enum in @coleta/contracts. */
export const roleEnum = pgEnum('role', ['admin', 'driver'])
export const inviteStatusEnum = pgEnum('invite_status', ['pending', 'accepted', 'expired', 'revoked'])

/**
 * users — global and cross-tenant: one user per phone, across every company.
 *
 * The phone is a CREDENTIAL, not the identity: the identity is `id`. That is precisely why changing a
 * phone preserves sessions and memberships — they point at the uuid, never at the number.
 */
export const users = pgTable(
  'users',
  {
    id: uuid('id').primaryKey(),
    name: text('name').notNull(),
    phoneCountryCode: text('phone_country_code').notNull(),
    phoneNumber: text('phone_number').notNull(),
    language: text('language').notNull().default('pt-BR'),
    photoMediaId: uuid('photo_media_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique('users_phone_uq').on(t.phoneCountryCode, t.phoneNumber)],
)

/** companies — the tenant root. Bootstrapped by `pnpm seed` until the super-admin console exists. */
export const companies = pgTable('companies', {
  id: uuid('id').primaryKey(),
  name: text('name').notNull(),
  acronym: text('acronym'),
  city: text('city'),
  state: text('state'),
  active: boolean('active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})

/**
 * memberships — (user, company, roles[]). ONE row per pair, with the roles inside it: that is what lets
 * the same person be admin AND driver in the same company without a duplicate row.
 * Deactivating is soft — it cuts access while preserving history.
 */
export const memberships = pgTable(
  'memberships',
  {
    id: uuid('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id),
    roles: roleEnum('roles').array().notNull(),
    active: boolean('active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique('memberships_user_company_uq').on(t.userId, t.companyId),
    index('memberships_company_id_idx').on(t.companyId),
  ],
)

/**
 * invites — its OWN aggregate. An invite is not a membership: it becomes one at the first OTP login of
 * that phone. They share a list on screen 18 only because the admin thinks of them as one roster.
 *
 * An invite that outlives `expires_at` is treated as expired LAZILY: every query that means "pending"
 * also filters `expires_at > now`. No sweep job — the row's status flips to 'expired' the day something
 * actually needs to write it, and until then the filters make the state real.
 */
export const invites = pgTable(
  'invites',
  {
    id: uuid('id').primaryKey(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id),
    phoneCountryCode: text('phone_country_code').notNull(),
    phoneNumber: text('phone_number').notNull(),
    name: text('name'),
    roles: roleEnum('roles').array().notNull(),
    status: inviteStatusEnum('status').notNull().default('pending'),
    /**
     * The deep-link credential — hashed, like every other credential in this schema. The plaintext
     * token exists only inside the message that carries it; a database dump must never contain a
     * usable deep link. (Losing the plaintext is fine: resending re-delivers, it never re-reads.)
     */
    tokenHash: text('token_hash').notNull().unique(),
    sentAt: timestamp('sent_at', { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    acceptedAt: timestamp('accepted_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('invites_phone_idx').on(t.phoneCountryCode, t.phoneNumber),
    // The roster query is WHERE company_id = ? AND status = 'pending' — a FK does not create an index.
    index('invites_company_status_idx').on(t.companyId, t.status),
    // Two concurrent create-invite calls both pass a SELECT-based duplicate check (read committed);
    // this partial unique is what actually guarantees "one pending invite per phone per company".
    uniqueIndex('invites_pending_phone_uq')
      .on(t.companyId, t.phoneCountryCode, t.phoneNumber)
      .where(sql`status = 'pending'`),
  ],
)

/**
 * sessions — the long, CROSS-COMPANY refresh credential. The TTL is FIXED: `expires_at` is written once
 * at confirm-otp and never extended, so after 90 days the user re-authenticates by OTP. `last_activity_at`
 * is metadata for the future sessions screen; it feeds no decision.
 *
 * `token_hash` and never the token: if the database leaks, the rows are not reusable credentials.
 * `client_hints` is filled from the `Sec-CH-UA-*` headers on the web and from `expo-device` on the app —
 * same shape, two origins. `ip_location` stays NULL in this slice: we store the IP and can resolve it
 * later, rather than take on a geo-IP dependency for a screen that does not exist yet (spec §2).
 *
 * Retention: expired/revoked rows accumulate — `created_ip` is personal data (LGPD), and a purge policy
 * is deliberately a future slice (the sessions screen wants recent history). Nothing here blocks it.
 */
export const sessions = pgTable(
  'sessions',
  {
    id: uuid('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    tokenHash: text('token_hash').notNull().unique(),
    clientHints: jsonb('client_hints'),
    userAgent: text('user_agent'),
    createdIp: inet('created_ip'),
    ipLocation: jsonb('ip_location'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    lastActivityAt: timestamp('last_activity_at', { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
  },
  (t) => [index('sessions_user_id_idx').on(t.userId)],
)

/**
 * otp_codes — this table IS the rate limit. Cooldown, hourly cap and attempt cap are all count queries
 * over it, scoped by phone AND by IP (see @coleta/core `checkOtpSend` / `checkOtpAttempt`).
 *
 * The row id IS the command id the client sent (idempotency: a network retry of the same request-otp
 * hits the PK and is answered `duplicate`, not a second code).
 *
 * The code is stored as an HMAC, never in the clear: 6 digits is a million combinations, which a plain
 * hash in a leaked dump gives up instantly. The HMAC key is the server secret, so the dump alone is useless.
 *
 * Retention: rows are never deleted in this slice, and phone + IP are personal data (LGPD). The rate-limit
 * queries only ever look one hour back, so a future `DELETE WHERE created_at < now() - interval '24h'`
 * job is trivial — the `created_at` indexes below already serve it.
 */
export const otpCodes = pgTable(
  'otp_codes',
  {
    id: uuid('id').primaryKey(),
    phoneCountryCode: text('phone_country_code').notNull(),
    phoneNumber: text('phone_number').notNull(),
    codeHash: text('code_hash').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    attempts: integer('attempts').notNull().default(0),
    consumedAt: timestamp('consumed_at', { withTimezone: true }),
    requestIp: inet('request_ip'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('otp_codes_phone_created_idx').on(t.phoneCountryCode, t.phoneNumber, t.createdAt),
    index('otp_codes_ip_created_idx').on(t.requestIp, t.createdAt),
  ],
)

export type User = typeof users.$inferSelect
export type NewUser = typeof users.$inferInsert
export type Company = typeof companies.$inferSelect
export type NewCompany = typeof companies.$inferInsert
export type Membership = typeof memberships.$inferSelect
export type NewMembership = typeof memberships.$inferInsert
export type Invite = typeof invites.$inferSelect
export type NewInvite = typeof invites.$inferInsert
export type Session = typeof sessions.$inferSelect
export type NewSession = typeof sessions.$inferInsert
export type OtpCode = typeof otpCodes.$inferSelect
export type NewOtpCode = typeof otpCodes.$inferInsert
```

- [ ] **Step 4: Point drizzle-kit at the new schema**

`apps/api/drizzle.config.ts` currently lists only the catalog schema. Add the identity one:

```ts
// apps/api/drizzle.config.ts — the `schema` entry becomes an array
schema: ['./src/modules/catalog/schema.ts', './src/modules/identity/schema.ts'],
```

- [ ] **Step 5: Generate the migration**

Run: `pnpm --filter @coleta/api db:generate`
Expected: a new `apps/api/migrations/0002_*.sql` creating the two enums and the six tables. **Read it** and confirm it contains `users_phone_uq`, `memberships_user_company_uq`, the partial unique `invites_pending_phone_uq` (with its `WHERE status = 'pending'`), `invites_company_status_idx`, and the FKs on `memberships`, `invites`, `sessions`. `db:generate` diffs the schema against the migrations folder and never opens a connection.

- [ ] **Step 6: Run the test to verify it passes**

Run: `pnpm --filter @coleta/api test identity-schema`
Expected: PASS — 5 tests.

- [ ] **Step 7: Commit**

```bash
git add apps/api/src/modules/identity/schema.ts apps/api/test/identity-schema.test.ts apps/api/migrations apps/api/drizzle.config.ts
git commit -m "feat(api): add the identity schema — users, companies, memberships, invites, sessions, otp codes"
```

---

### Task 7: Give the catalog a real owner

**Depends on:** Task 6.

`localities.company_id` and `producers.company_id` are bare uuids today: tenant isolation is a convention. It becomes a constraint.

**Files:**
- Modify: `apps/api/src/modules/catalog/schema.ts:39` and `:83`
- Create (generated): `apps/api/migrations/0003_*.sql`
- Modify: `apps/api/src/modules/catalog/service.test.ts` (seed a company)
- Modify: `apps/api/test/routes.test.ts` (seed a company)
- Modify: `apps/api/test/schema.test.ts` (seed a company)

- [ ] **Step 1: Add the FK to the schema**

```ts
// apps/api/src/modules/catalog/schema.ts — import the identity tables and reference them
import { companies } from '../identity/schema'

// in `localities`:
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id),

// in `producers`:
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id),
```

- [ ] **Step 2: Generate the migration and run the existing suite to watch it fail**

Run: `pnpm --filter @coleta/api db:generate && pnpm --filter @coleta/api test`
Expected: FAIL — the catalog integration tests insert rows with an invented `company_id` that no longer exists. This failure is the point: it proves the constraint bites.

- [ ] **Step 3: Make the migration survive existing data**

Every dev database already has catalog rows whose `company_id` (the old `DEV_COMPANY_ID`) has no
`companies` row — `ADD CONSTRAINT` fails on them, and "recreate your database" is not a migration.
Edit the generated `apps/api/migrations/0003_*.sql` and ADD this backfill ABOVE the generated
`ALTER TABLE ... ADD CONSTRAINT` statements (editing a migration is fine before it is ever applied;
drizzle's migrator runs the file as-is):

```sql
-- Adopt any orphan tenant ids left behind by dev-auth: give them a real companies row so the
-- constraints below hold over existing data. Fresh databases select zero rows and skip this.
INSERT INTO companies (id, name)
SELECT DISTINCT company_id, 'Migrated company' FROM localities
ON CONFLICT (id) DO NOTHING;

INSERT INTO companies (id, name)
SELECT DISTINCT company_id, 'Migrated company' FROM producers
ON CONFLICT (id) DO NOTHING;
```

- [ ] **Step 4: Seed a company in the test fixtures**

In each of the three test files, before the catalog rows are inserted, insert the company the tests use. Example for `apps/api/src/modules/catalog/service.test.ts` — apply the same three lines wherever a `beforeAll`/`beforeEach` creates catalog rows, using whatever constant that file already uses for the tenant:

```ts
import { companies } from '../../modules/identity/schema'

// inside the existing beforeAll, right after `runMigrations` + `createDb`:
await db.insert(companies).values({ id: COMPANY_ID, name: 'Test Dairy' })
// tenant-isolation tests that use a SECOND company must seed it too:
await db.insert(companies).values({ id: OTHER_COMPANY_ID, name: 'Other Dairy' })
```

- [ ] **Step 5: Run the whole API suite to verify it passes**

Run: `pnpm --filter @coleta/api test`
Expected: PASS — every catalog test green again, now against a real FK.

- [ ] **Step 6: Commit**

```bash
git add apps/api/src/modules/catalog/schema.ts apps/api/migrations apps/api/src/modules/catalog/service.test.ts apps/api/test/routes.test.ts apps/api/test/schema.test.ts
git commit -m "feat(api): make catalog company_id a real FK — tenant isolation becomes a constraint"
```

---

### Task 8: The messaging port **[parallel with Task 9]**

**Depends on:** Task 3.

**Files:**
- Create: `apps/api/src/modules/messaging/port.ts`
- Create: `apps/api/src/modules/messaging/dev-stub.ts`
- Create: `apps/api/test/messaging.test.ts`

**Interfaces:**
- Produces: `interface MessagingPort { deliver(input: DeliverInput): Promise<void> }`; `type DeliverInput = { requester_key: string; template: 'otp' | 'invite'; phone: Phone; params: Record<string, string> }`; `function createDevMessaging(log: (msg: string) => void): MessagingPort`

- [ ] **Step 1: Write the failing test**

```ts
// apps/api/test/messaging.test.ts
import { describe, expect, it } from 'vitest'
import { createDevMessaging } from '../src/modules/messaging/dev-stub'

const PHONE = { country_code: '+55', number: '11987654321' }

describe('createDevMessaging', () => {
  it('logs the OTP so a developer can actually sign in', async () => {
    const lines: string[] = []
    const messaging = createDevMessaging((msg) => lines.push(msg))

    await messaging.deliver({
      requester_key: 'otp:01890a5d-ac96-774b-bcce-b302099a8057',
      template: 'otp',
      phone: PHONE,
      params: { code: '123456' },
    })

    expect(lines).toHaveLength(1)
    expect(lines[0]).toContain('123456')
    expect(lines[0]).toContain('+5511987654321')
  })

  it('re-dispatches a resend of the SAME key — one logical delivery, two dispatches', async () => {
    // Per the messaging contract, resending reuses the key: same logical delivery, attempts++.
    // The future deliveries table dedupes CREATION by key; it never swallows a deliberate resend.
    const lines: string[] = []
    const messaging = createDevMessaging((msg) => lines.push(msg))
    const input = {
      requester_key: 'invite:01890a5d-ac96-774b-bcce-b302099a8057',
      template: 'invite' as const,
      phone: PHONE,
      params: { token: 'abc' },
    }

    await messaging.deliver(input)
    await messaging.deliver(input)

    expect(lines).toHaveLength(2)
    expect(lines[1]).toContain('invite:01890a5d-ac96-774b-bcce-b302099a8057')
  })

  it('delivers two different keys separately', async () => {
    const lines: string[] = []
    const messaging = createDevMessaging((msg) => lines.push(msg))

    await messaging.deliver({
      requester_key: 'otp:a',
      template: 'otp',
      phone: PHONE,
      params: { code: '111111' },
    })
    await messaging.deliver({
      requester_key: 'otp:b',
      template: 'otp',
      phone: PHONE,
      params: { code: '222222' },
    })

    expect(lines).toHaveLength(2)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @coleta/api test messaging`
Expected: FAIL — cannot resolve `../src/modules/messaging/dev-stub`.

- [ ] **Step 3: Write the port**

```ts
// apps/api/src/modules/messaging/port.ts
import type { Phone } from '@coleta/contracts'

/**
 * The seam between "we need to tell this person something" and "how it physically reaches them".
 *
 * No caller knows which provider is behind this — which is exactly why swapping the dev stub for the
 * real WhatsApp→SMS lane touches neither `auth` nor `access` (ADR-0006). The channel is a SERVER
 * decision: neither the admin nor the user picks it.
 */
export interface DeliverInput {
  /**
   * 'otp:<otpId>' | 'invite:<inviteId>' — the STABLE identity of one logical delivery. A resend reuses
   * the same key: it is the same logical delivery dispatched again (the future deliveries table will
   * dedupe creation by this key and count re-dispatches as attempts). It is NOT an at-most-once fuse —
   * the key must be stable across resends, which is why it carries the aggregate id, never a command id.
   */
  requester_key: string
  /** The two templates the spec starts with. A third is a product decision, not a refactor. */
  template: 'otp' | 'invite'
  phone: Phone
  params: Record<string, string>
}

export interface MessagingPort {
  deliver(input: DeliverInput): Promise<void>
}
```

- [ ] **Step 4: Write the dev stub**

```ts
// apps/api/src/modules/messaging/dev-stub.ts
import type { DeliverInput, MessagingPort } from './port'

/**
 * The ONLY implementation in this slice: it writes the message to the log. In development that is how a
 * developer reads the OTP and signs in, and it is how the end-to-end test signs in.
 *
 * Acceptable precisely because it does not exist in production: `start()` wires this stub only outside
 * production and passes `messaging: null` there, which makes `request-otp` answer
 * `rejected('messaging_unavailable')` without ever generating (or logging) a code. The real provider
 * slice replaces the null with a port — and no caller changes.
 *
 * Every call is dispatched: a resend with the same key is a deliberate re-dispatch of the same logical
 * delivery, and swallowing it here would hide exactly the behaviour the real provider must have.
 */
export function createDevMessaging(log: (message: string) => void): MessagingPort {
  return {
    async deliver(input: DeliverInput): Promise<void> {
      const to = `${input.phone.country_code}${input.phone.number}`
      const params = Object.entries(input.params)
        .map(([k, v]) => `${k}=${v}`)
        .join(' ')
      log(`[messaging:dev] key=${input.requester_key} template=${input.template} to=${to} ${params}`)
    },
  }
}
```

- [ ] **Step 5: Run tests to verify they pass**

Run: `pnpm --filter @coleta/api test messaging`
Expected: PASS — 3 tests.

- [ ] **Step 6: Commit**

```bash
git add apps/api/src/modules/messaging apps/api/test/messaging.test.ts
git commit -m "feat(api): add the messaging port and its dev stub"
```

---

### Task 9: The token mint and the server-side id **[parallel with Task 8]**

**Depends on:** Task 4 (the `Role` type).

Where the two credentials are made and checked. No database, no Fastify — so it is testable on its own.
This task also creates the server's UUIDv7 helper: the contracts validate every id in a RESPONSE as
UUIDv7 (`src/common/ids.ts`), and the route serializer enforces that — a service that generates ids with
`randomUUID()` (v4) would 500 on serialization the first time it answers with an id it created.

**Files:**
- Modify: `apps/api/package.json` (add `jose`)
- Create: `apps/api/src/auth/tokens.ts`
- Create: `apps/api/test/tokens.test.ts`
- Create: `apps/api/src/lib/ids.ts`
- Create: `apps/api/test/ids.test.ts`

**Interfaces:**
- Produces: `ACCESS_TOKEN_TTL_SECONDS = 900`; `SESSION_TTL_DAYS = 90`; `interface AccessClaims { session_id, user_id, company_id, roles }`; `function createTokens(secret: string)` returning `{ newSessionToken, hashToken, newOtpCode, signAccessToken, verifyAccessToken }`; `function newUuidV7(now: Date): string` (from `src/lib/ids.ts` — every server-generated id in Tasks 12/13/15 goes through it).

- [ ] **Step 1: Add the dependency**

Run: `pnpm --filter @coleta/api add jose`
Expected: `jose` in `apps/api/package.json` dependencies. It is dependency-free and implements JOSE against the Web Crypto API.

- [ ] **Step 2: Write the failing test**

```ts
// apps/api/test/tokens.test.ts
import { describe, expect, it } from 'vitest'
import { ACCESS_TOKEN_TTL_SECONDS, createTokens } from '../src/auth/tokens'

const SECRET = 'a-secret-long-enough-for-hs256-signing-0123456789'
const tokens = createTokens(SECRET)
const NOW = new Date('2026-07-12T12:00:00Z')

const CLAIMS = {
  session_id: '01890a5d-ac96-774b-bcce-b302099a8001',
  user_id: '01890a5d-ac96-774b-bcce-b302099a8002',
  company_id: '01890a5d-ac96-774b-bcce-b302099a8003',
  roles: ['admin' as const],
}

describe('session tokens', () => {
  it('mints a high-entropy token and its hash', () => {
    const { token, hash } = tokens.newSessionToken()
    expect(token.length).toBeGreaterThanOrEqual(32)
    expect(hash).not.toBe(token)
  })

  it('never mints the same token twice', () => {
    expect(tokens.newSessionToken().token).not.toBe(tokens.newSessionToken().token)
  })

  it('hashes deterministically, so a presented token can be looked up', () => {
    const { token, hash } = tokens.newSessionToken()
    expect(tokens.hashToken(token)).toBe(hash)
  })

  it('produces a different hash under a different secret — the hash is peppered', () => {
    const other = createTokens('a-completely-different-secret-0123456789abcd')
    const { token, hash } = tokens.newSessionToken()
    expect(other.hashToken(token)).not.toBe(hash)
  })
})

describe('otp codes', () => {
  it('mints exactly 6 digits', () => {
    for (let i = 0; i < 50; i++) {
      expect(tokens.newOtpCode().code).toMatch(/^\d{6}$/)
    }
  })

  it('hashes the code so a leaked dump cannot be brute-forced without the secret', () => {
    const { code, hash } = tokens.newOtpCode()
    expect(hash).not.toContain(code)
    expect(tokens.hashToken(code)).toBe(hash)
  })
})

describe('access tokens', () => {
  it('round-trips the claims', async () => {
    const jwt = await tokens.signAccessToken(CLAIMS, NOW)
    // The clock is ALWAYS injected: verifying "now" against a fixed NOW would silently start
    // failing 15 minutes after the date in the fixture.
    const verified = await tokens.verifyAccessToken(jwt, NOW)
    expect(verified).toEqual(CLAIMS)
  })

  it('expires after the TTL', async () => {
    const jwt = await tokens.signAccessToken(CLAIMS, NOW)
    const afterExpiry = new Date(NOW.getTime() + (ACCESS_TOKEN_TTL_SECONDS + 60) * 1000)
    expect(await tokens.verifyAccessToken(jwt, afterExpiry)).toBeNull()
  })

  it('is still valid just before the TTL', async () => {
    const jwt = await tokens.signAccessToken(CLAIMS, NOW)
    const justBefore = new Date(NOW.getTime() + (ACCESS_TOKEN_TTL_SECONDS - 60) * 1000)
    expect(await tokens.verifyAccessToken(jwt, justBefore)).toEqual(CLAIMS)
  })

  it('rejects a token signed with another secret', async () => {
    const attacker = createTokens('an-attackers-secret-0123456789abcdefghijkl')
    const forged = await attacker.signAccessToken(CLAIMS, NOW)
    expect(await tokens.verifyAccessToken(forged, NOW)).toBeNull()
  })

  it('rejects a tampered token', async () => {
    const jwt = await tokens.signAccessToken(CLAIMS, NOW)
    expect(await tokens.verifyAccessToken(`${jwt}x`, NOW)).toBeNull()
  })

  it('rejects garbage instead of throwing', async () => {
    expect(await tokens.verifyAccessToken('not-a-jwt', NOW)).toBeNull()
  })
})
```

- [ ] **Step 3: Run test to verify it fails**

Run: `pnpm --filter @coleta/api test tokens`
Expected: FAIL — cannot resolve `../src/auth/tokens`.

- [ ] **Step 4: Write the implementation**

```ts
// apps/api/src/auth/tokens.ts
import { createHmac, hkdfSync, randomBytes, randomInt } from 'node:crypto'
import type { Role } from '@coleta/contracts'
import { jwtVerify, SignJWT } from 'jose'

/**
 * The two credentials, minted and checked in one place. No database and no Fastify here — which is what
 * makes the security-critical part testable on its own.
 *
 * See ADR-0004. The short answer: the SESSION is opaque and stored hashed, so revoking it is a row
 * update; the ACCESS token is a signed JWT, so authenticating a request touches nothing. The database is
 * consulted when a new access token is minted — that is where a revoked session is caught.
 */
export const ACCESS_TOKEN_TTL_SECONDS = 900 // 15 minutes
export const SESSION_TTL_DAYS = 90

export interface AccessClaims {
  session_id: string
  user_id: string
  company_id: string
  roles: Role[]
}

/** The secret is passed in — this module never reads the environment (see CLAUDE.md). */
export function createTokens(secret: string) {
  /**
   * One env var, two DERIVED keys (HKDF): one signs JWTs, the other peppers stored hashes. The point is
   * domain separation — the JWT signing key can later move to its own env var (and rotate on its own
   * schedule) without invalidating every stored session and OTP hash, and no ciphertext of one use is
   * ever a valid input to the other.
   */
  const derive = (info: string): Buffer => Buffer.from(hkdfSync('sha256', secret, '', info, 32))
  const jwtKey = new Uint8Array(derive('coleta:jwt-signing'))
  const hashPepper = derive('coleta:stored-hash-pepper')

  /**
   * HMAC, not a bare hash. A session token is 256 bits of entropy and could not be brute-forced either
   * way — but an OTP code is 6 digits, and a plain SHA-256 of a million possibilities is cracked from a
   * leaked dump in milliseconds. Keying the hash with a server-secret-derived pepper makes the dump
   * alone worthless.
   */
  const hashToken = (value: string): string =>
    createHmac('sha256', hashPepper).update(value).digest('base64url')

  return {
    hashToken,

    newSessionToken(): { token: string; hash: string } {
      const token = randomBytes(32).toString('base64url')
      return { token, hash: hashToken(token) }
    },

    /** `randomInt` is the CSPRNG — `Math.random()` would make the code guessable. */
    newOtpCode(): { code: string; hash: string } {
      const code = String(randomInt(0, 1_000_000)).padStart(6, '0')
      return { code, hash: hashToken(code) }
    },

    signAccessToken(claims: AccessClaims, now: Date): Promise<string> {
      const issuedAt = Math.floor(now.getTime() / 1000)
      return new SignJWT({ ...claims })
        .setProtectedHeader({ alg: 'HS256' })
        .setIssuedAt(issuedAt)
        .setExpirationTime(issuedAt + ACCESS_TOKEN_TTL_SECONDS)
        .sign(jwtKey)
    },

    /** Returns null on ANY failure — expired, forged, tampered, malformed. A guard wants a yes or a no. */
    async verifyAccessToken(token: string, now: Date = new Date()): Promise<AccessClaims | null> {
      try {
        const { payload } = await jwtVerify(token, jwtKey, {
          algorithms: ['HS256'],
          currentDate: now,
        })
        return {
          session_id: payload.session_id as string,
          user_id: payload.user_id as string,
          company_id: payload.company_id as string,
          roles: payload.roles as Role[],
        }
      } catch {
        return null
      }
    },
  }
}

export type Tokens = ReturnType<typeof createTokens>
```

- [ ] **Step 5: Run tests to verify they pass**

Run: `pnpm --filter @coleta/api test tokens`
Expected: PASS — 12 tests.

- [ ] **Step 6: Write the failing id test**

```ts
// apps/api/test/ids.test.ts
import { uuidV7 } from '@coleta/contracts'
import { describe, expect, it } from 'vitest'
import { newUuidV7 } from '../src/lib/ids'

const NOW = new Date('2026-07-12T12:00:00Z')

describe('newUuidV7', () => {
  it('produces an id the contracts accept as a UUIDv7', () => {
    // The route serializer validates response ids against the contracts' uuidV7 — an id this
    // helper mints MUST parse, or every response carrying a server-generated id 500s.
    expect(uuidV7.safeParse(newUuidV7(NOW)).success).toBe(true)
  })

  it('never mints the same id twice', () => {
    expect(newUuidV7(NOW)).not.toBe(newUuidV7(NOW))
  })

  it('orders by time — a later clock sorts lexicographically after an earlier one', () => {
    const earlier = newUuidV7(NOW)
    const later = newUuidV7(new Date(NOW.getTime() + 60_000))
    expect(later > earlier).toBe(true)
  })
})
```

Run: `pnpm --filter @coleta/api test ids`
Expected: FAIL — cannot resolve `../src/lib/ids`.

- [ ] **Step 7: Write the id helper**

```ts
// apps/api/src/lib/ids.ts
import { randomBytes } from 'node:crypto'

/**
 * UUIDv7 (RFC 9562): 48-bit unix-ms timestamp, then random. Every id the SERVER generates goes through
 * here — the contracts validate response ids as UUIDv7, so `randomUUID()` (v4) would fail response
 * serialization the first time a service answers with an id it created. Time-ordered ids also keep
 * index pages append-mostly, which is a small free win.
 *
 * `now` is a parameter, like everywhere else: no `Date.now()` inside domain logic.
 */
export function newUuidV7(now: Date): string {
  const bytes = randomBytes(16)
  const ms = BigInt(now.getTime())
  bytes[0] = Number((ms >> 40n) & 0xffn)
  bytes[1] = Number((ms >> 32n) & 0xffn)
  bytes[2] = Number((ms >> 24n) & 0xffn)
  bytes[3] = Number((ms >> 16n) & 0xffn)
  bytes[4] = Number((ms >> 8n) & 0xffn)
  bytes[5] = Number(ms & 0xffn)
  bytes[6] = (bytes[6] & 0x0f) | 0x70 // version 7
  bytes[8] = (bytes[8] & 0x3f) | 0x80 // variant 10xx
  const hex = bytes.toString('hex')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}
```

- [ ] **Step 8: Run tests to verify they pass**

Run: `pnpm --filter @coleta/api test ids`
Expected: PASS — 3 tests.

- [ ] **Step 9: Commit**

```bash
git add apps/api/package.json apps/api/src/auth/tokens.ts apps/api/test/tokens.test.ts apps/api/src/lib/ids.ts apps/api/test/ids.test.ts pnpm-lock.yaml
git commit -m "feat(api): mint and verify the session and access tokens; add the server-side uuidv7"
```

---

### Task 10: Config — the secret in, `dev-auth` out

**Depends on:** Task 9.

**Files:**
- Modify: `apps/api/src/config.ts`
- Modify: `apps/api/src/config.test.ts`
- Modify: `.env.example`
- Modify: `.env`

**Interfaces:**
- Produces: `AppConfig` gains `auth: { tokenSecret: string; cookieSecure: boolean }` and **loses** `devAuth`.

- [ ] **Step 1: Write the failing tests**

Replace the `DEV_COMPANY_ID` / `DEV_ROLES` / `devAuth` cases in `apps/api/src/config.test.ts` with these. Keep every other existing case as-is.

```ts
// apps/api/src/config.test.ts — the auth cases
const base = {
  POSTGRES_HOST: 'localhost',
  POSTGRES_PORT: '5432',
  POSTGRES_USER: 'coleta',
  POSTGRES_PASSWORD: 'secret',
  POSTGRES_DB: 'coleta',
  AUTH_TOKEN_SECRET: 'a-secret-long-enough-for-hs256-signing-0123456789',
}

describe('auth config', () => {
  it('requires AUTH_TOKEN_SECRET in every environment', () => {
    const { AUTH_TOKEN_SECRET: _omitted, ...withoutSecret } = base
    expect(() => loadConfig(withoutSecret)).toThrow(/AUTH_TOKEN_SECRET/)
  })

  it('rejects a secret too short to sign with', () => {
    expect(() => loadConfig({ ...base, AUTH_TOKEN_SECRET: 'short' })).toThrow(/AUTH_TOKEN_SECRET/)
  })

  it('marks the cookie Secure in production', () => {
    const config = loadConfig({
      ...base,
      NODE_ENV: 'production',
      CORS_ORIGINS: 'https://app.coleta.com',
    })
    expect(config.auth.cookieSecure).toBe(true)
  })

  it('leaves the cookie non-Secure in development, where there is no TLS', () => {
    expect(loadConfig(base).auth.cookieSecure).toBe(false)
  })

  it('no longer knows anything about dev-auth', () => {
    const config = loadConfig({ ...base, DEV_COMPANY_ID: 'ignored', DEV_ROLES: 'admin' })
    expect('devAuth' in config).toBe(false)
  })

  it('parses TRUST_PROXY into the server config, defaulting to false', () => {
    expect(loadConfig(base).server.trustProxy).toBe(false)
    expect(loadConfig({ ...base, TRUST_PROXY: 'true' }).server.trustProxy).toBe(true)
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm --filter @coleta/api test config`
Expected: FAIL — `AUTH_TOKEN_SECRET` is not in the schema and `devAuth` is still on the config.

- [ ] **Step 3: Change the config**

```ts
// apps/api/src/config.ts

// In `envSchema`, REMOVE `DEV_COMPANY_ID` and `DEV_ROLES`, and ADD:
    // 32 chars is the floor for an HS256 key that is not trivially attacked offline.
    AUTH_TOKEN_SECRET: required.min(32, 'must be at least 32 characters'),

// In the `superRefine`, DELETE the DEV_COMPANY_ID block entirely.

// In `AppConfig`, REMOVE `devAuth?: DevAuthConfig` and ADD:
  /**
   * `tokenSecret` is the root the token mint derives its keys from (HKDF): the JWT signing key and the
   * pepper for every stored hash (session tokens, OTP codes, invite tokens). Rotating it invalidates all
   * of them and logs everyone out — acceptable for a root secret; per-use rotation is what the HKDF
   * split exists to enable later.
   */
  auth: { tokenSecret: string; cookieSecure: boolean }

// In the `server` shape of `AppConfig`, ADD:
  /**
   * Behind a load balancer, `req.ip` is the proxy unless Fastify is told how many hops to trust — and
   * the per-IP OTP limit then throttles the whole system as one caller (5 sends/hour TOTAL). Off by
   * default: naive `trustProxy: true` on a directly-exposed server lets any client spoof its IP via
   * X-Forwarded-For, which un-limits the OTP send cap AND falsifies the session audit trail.
   */
  trustProxy: boolean

// In `envSchema`, ADD:
    TRUST_PROXY: z.enum(['true', 'false']).default('false'),

// DELETE `export type DevAuthConfig = ...`

// In the returned object, REPLACE the `devAuth` key with:
    auth: {
      tokenSecret: e.AUTH_TOKEN_SECRET,
      // A Secure cookie is refused by the browser over plain http, so it cannot be on in local dev.
      cookieSecure: isProduction,
    },

// and ADD to the returned `server` object:
    trustProxy: e.TRUST_PROXY === 'true',
```

- [ ] **Step 4: Update the environment files**

```bash
# .env.example and .env — REMOVE these two lines
DEV_COMPANY_ID=...
DEV_ROLES=admin

# and ADD (in .env.example, with a placeholder; in .env, with a real random value)
AUTH_TOKEN_SECRET=change-me-to-at-least-32-random-characters
# Set to true ONLY behind a trusted reverse proxy/load balancer (see config.ts).
TRUST_PROXY=false
```

Generate a real one for `.env`: `openssl rand -base64 48`

- [ ] **Step 5: Run tests to verify they pass**

Run: `pnpm --filter @coleta/api test config`
Expected: PASS. The API will not compile yet — `server.ts` and `dev-auth.ts` still reference `DevAuthConfig`. Task 11 fixes that; do not chase it here.

- [ ] **Step 6: Commit**

```bash
git add apps/api/src/config.ts apps/api/src/config.test.ts .env.example
git commit -m "feat(api): require the auth token secret; drop the dev-auth config"
```

---

### Task 11: The two guards, and the death of `dev-auth`

**Depends on:** Tasks 6, 9, 10.

**Files:**
- Modify: `apps/api/package.json` (add `@fastify/cookie`)
- Create: `apps/api/src/plugins/auth.ts`
- Delete: `apps/api/src/plugins/dev-auth.ts`
- Create: `apps/api/src/modules/identity/repository.ts`
- Create: `apps/api/test/auth-plugin.test.ts`

**Interfaces:**
- Consumes: `createTokens` (Task 9), `sessions`/`memberships` (Task 6).
- Produces: `authPlugin` (Fastify plugin, options `{ db, tokens }`); decorators `app.requireSession`, `app.requireCompany` and `app.requireRole(role)` (`preHandler` hooks); request decorators `req.user_id`, `req.session_id`, `req.company_id`, `req.roles`; `identityRepository(db)` with `findValidSession(tokenHash, now)`, `touchSession(sessionId, now)`, `findActiveMembership(userId, companyId)`, `findUser(userId)`.

- [ ] **Step 1: Add the dependency**

Run: `pnpm --filter @coleta/api add @fastify/cookie`

- [ ] **Step 2: Write the failing test**

```ts
// apps/api/test/auth-plugin.test.ts
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createTokens } from '../src/auth/tokens'
import { createDb } from '../src/db/client'
import { runMigrations } from '../src/db/migrate'
import { companies, memberships, sessions, users } from '../src/modules/identity/schema'
import { buildApp } from '../src/server'
import { databaseConfigOf } from './support/database-config'

const SECRET = 'a-secret-long-enough-for-hs256-signing-0123456789'
const tokens = createTokens(SECRET)

const COMPANY = '01890a5d-ac96-774b-bcce-b302099a8001'
const OTHER_COMPANY = '01890a5d-ac96-774b-bcce-b302099a8002'
const USER = '01890a5d-ac96-774b-bcce-b302099a8003'
const MEMBERSHIP = '01890a5d-ac96-774b-bcce-b302099a8004'
const SESSION = '01890a5d-ac96-774b-bcce-b302099a8005'
const REVOKED_SESSION = '01890a5d-ac96-774b-bcce-b302099a8006'

let container: StartedPostgreSqlContainer
let app: ReturnType<typeof buildApp>
let close: () => Promise<void>
let sessionToken: string
let revokedToken: string

const inNinetyDays = new Date(Date.now() + 90 * 86_400_000)

beforeAll(async () => {
  container = await new PostgreSqlContainer('postgres:16-alpine').start()
  const config = databaseConfigOf(container)
  await runMigrations(config)
  const created = createDb(config)
  close = created.close
  const db = created.db

  await db.insert(companies).values([
    { id: COMPANY, name: 'Test Dairy' },
    { id: OTHER_COMPANY, name: 'Rival Dairy' },
  ])
  await db.insert(users).values({
    id: USER,
    name: 'Ana',
    phoneCountryCode: '+55',
    phoneNumber: '11987654321',
  })
  // The user is a member of COMPANY and of nothing else — which is what the isolation test leans on.
  await db
    .insert(memberships)
    .values({ id: MEMBERSHIP, userId: USER, companyId: COMPANY, roles: ['admin'] })

  const live = tokens.newSessionToken()
  sessionToken = live.token
  await db
    .insert(sessions)
    .values({ id: SESSION, userId: USER, tokenHash: live.hash, expiresAt: inNinetyDays })

  const dead = tokens.newSessionToken()
  revokedToken = dead.token
  await db.insert(sessions).values({
    id: REVOKED_SESSION,
    userId: USER,
    tokenHash: dead.hash,
    expiresAt: inNinetyDays,
    revokedAt: new Date(),
  })

  app = buildApp({ db, authSecret: SECRET, cookieSecure: false, corsOrigins: ['http://localhost:5173'] })
  await app.ready()
}, 120_000)

afterAll(async () => {
  await app?.close()
  await close?.()
  await container?.stop()
})

describe('requireSession', () => {
  it('accepts the session token in the Authorization header (native)', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/v1/auth/my-companies',
      headers: { authorization: `Bearer ${sessionToken}` },
    })
    expect(res.statusCode).toBe(200)
  })

  it('accepts the session token in the cookie (web)', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/v1/auth/my-companies',
      cookies: { coleta_session: sessionToken },
    })
    expect(res.statusCode).toBe(200)
  })

  it('rejects a revoked session', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/v1/auth/my-companies',
      headers: { authorization: `Bearer ${revokedToken}` },
    })
    expect(res.statusCode).toBe(401)
  })

  it('rejects no credential at all', async () => {
    const res = await app.inject({ method: 'GET', url: '/v1/auth/my-companies' })
    expect(res.statusCode).toBe(401)
  })

  it('refuses an ACCESS token where a session is required', async () => {
    const access = await tokens.signAccessToken(
      { session_id: SESSION, user_id: USER, company_id: COMPANY, roles: ['admin'] },
      new Date(),
    )
    const res = await app.inject({
      method: 'GET',
      url: '/v1/auth/my-companies',
      headers: { authorization: `Bearer ${access}` },
    })
    expect(res.statusCode).toBe(401)
  })
})

describe('requireCompany', () => {
  it('accepts a valid access token and scopes the request to its company', async () => {
    const access = await tokens.signAccessToken(
      { session_id: SESSION, user_id: USER, company_id: COMPANY, roles: ['admin'] },
      new Date(),
    )
    const res = await app.inject({
      method: 'GET',
      url: '/v1/catalog/localities',
      headers: { authorization: `Bearer ${access}` },
    })
    expect(res.statusCode).toBe(200)
  })

  it('refuses a SESSION token where an access token is required', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/v1/catalog/localities',
      headers: { authorization: `Bearer ${sessionToken}` },
    })
    expect(res.statusCode).toBe(401)
  })

  it('rejects an expired access token', async () => {
    const longAgo = new Date(Date.now() - 3_600_000)
    const stale = await tokens.signAccessToken(
      { session_id: SESSION, user_id: USER, company_id: COMPANY, roles: ['admin'] },
      longAgo,
    )
    const res = await app.inject({
      method: 'GET',
      url: '/v1/catalog/localities',
      headers: { authorization: `Bearer ${stale}` },
    })
    expect(res.statusCode).toBe(401)
  })

  it('rejects a command from a driver on an admin-only route', async () => {
    const access = await tokens.signAccessToken(
      { session_id: SESSION, user_id: USER, company_id: COMPANY, roles: ['driver'] },
      new Date(),
    )
    const res = await app.inject({
      method: 'POST',
      url: '/v1/catalog/create-locality',
      headers: { authorization: `Bearer ${access}` },
      payload: { id: '01890a5d-ac96-774b-bcce-b302099a8099', name: 'Sítio' },
    })
    expect(res.statusCode).toBe(403)
  })
})

describe('tenant isolation', () => {
  /**
   * The tenant comes from the TOKEN. A locality created under one company must be invisible to a token
   * scoped to another — and, crucially, the caller cannot widen its own scope, because there is nowhere
   * in the request to say which company it is acting in.
   */
  it('a token for company A cannot see company B\'s catalog', async () => {
    const LOCALITY = '01890a5d-ac96-774b-bcce-b302099a8100'

    const tokenA = await tokens.signAccessToken(
      { session_id: SESSION, user_id: USER, company_id: COMPANY, roles: ['admin'] },
      new Date(),
    )
    const created = await app.inject({
      method: 'POST',
      url: '/v1/catalog/create-locality',
      headers: { authorization: `Bearer ${tokenA}` },
      payload: { id: LOCALITY, name: 'Sítio Boa Vista' },
    })
    expect(created.json()).toMatchObject({ status: 'accepted' })

    const seenByA = await app.inject({
      method: 'GET',
      url: '/v1/catalog/localities',
      headers: { authorization: `Bearer ${tokenA}` },
    })
    expect(seenByA.json().items).toHaveLength(1)

    // Same user, same session — but a token minted for the OTHER company.
    const tokenB = await tokens.signAccessToken(
      { session_id: SESSION, user_id: USER, company_id: OTHER_COMPANY, roles: ['admin'] },
      new Date(),
    )
    const seenByB = await app.inject({
      method: 'GET',
      url: '/v1/catalog/localities',
      headers: { authorization: `Bearer ${tokenB}` },
    })
    expect(seenByB.json().items).toHaveLength(0)

    const detail = await app.inject({
      method: 'GET',
      url: `/v1/catalog/locality?locality_id=${LOCALITY}`,
      headers: { authorization: `Bearer ${tokenB}` },
    })
    expect(detail.statusCode).toBe(404)
  })
})
```

- [ ] **Step 3: Run test to verify it fails**

Run: `pnpm --filter @coleta/api test auth-plugin`
Expected: FAIL — `buildApp` does not take `authSecret`, and `/v1/auth/my-companies` does not exist.

- [ ] **Step 4: Write the identity repository**

```ts
// apps/api/src/modules/identity/repository.ts
import { and, eq, gt, isNull } from 'drizzle-orm'
import type { Db } from '../catalog/repository'
import { memberships, sessions, users } from './schema'

/** Reads the identity tables need on the hot path of a request. Writes live in the auth/access services. */
export function identityRepository(db: Db) {
  return {
    /**
     * A session is valid only when it is neither revoked nor expired. Looking it up by HASH is the point:
     * the token itself is never stored, so a database dump yields no usable credential.
     */
    async findValidSession(tokenHash: string, now: Date) {
      const [row] = await db
        .select({ id: sessions.id, userId: sessions.userId })
        .from(sessions)
        .where(
          and(
            eq(sessions.tokenHash, tokenHash),
            isNull(sessions.revokedAt),
            gt(sessions.expiresAt, now),
          ),
        )
        .limit(1)
      return row ?? null
    },

    /**
     * Records last activity — metadata for the future sessions screen. It feeds NO decision: the
     * session TTL is fixed, so `expiresAt` is never extended here or anywhere else.
     */
    async touchSession(sessionId: string, now: Date) {
      await db.update(sessions).set({ lastActivityAt: now }).where(eq(sessions.id, sessionId))
    },

    /** An INACTIVE membership grants nothing — it is the soft delete. */
    async findActiveMembership(userId: string, companyId: string) {
      const [row] = await db
        .select({ id: memberships.id, roles: memberships.roles })
        .from(memberships)
        .where(
          and(
            eq(memberships.userId, userId),
            eq(memberships.companyId, companyId),
            eq(memberships.active, true),
          ),
        )
        .limit(1)
      return row ?? null
    },

    async findUser(userId: string) {
      const [row] = await db.select().from(users).where(eq(users.id, userId)).limit(1)
      return row ?? null
    },
  }
}

export type IdentityRepository = ReturnType<typeof identityRepository>
```

- [ ] **Step 5: Write the guards**

```ts
// apps/api/src/plugins/auth.ts
import type { Role } from '@coleta/contracts'
import type { FastifyReply, FastifyRequest } from 'fastify'
import fp from 'fastify-plugin'
import type { Tokens } from '../auth/tokens'
import type { Db } from '../modules/catalog/repository'
import { identityRepository } from '../modules/identity/repository'

declare module 'fastify' {
  interface FastifyRequest {
    user_id: string
    session_id: string
    company_id: string
    roles: Role[]
  }
  interface FastifyInstance {
    /** Cross-company: authenticated by the SESSION (cookie or header). */
    requireSession: (req: FastifyRequest, reply: FastifyReply) => Promise<void>
    /** Company-scoped: authenticated by the ACCESS token (JWT). */
    requireCompany: (req: FastifyRequest, reply: FastifyReply) => Promise<void>
    /** Layers on top of requireCompany. */
    requireRole: (role: Role) => (req: FastifyRequest, reply: FastifyReply) => Promise<void>
  }
}

export interface AuthPluginOptions {
  db: Db
  tokens: Tokens
}

/** The cookie name the web uses. The app sends the same token as a Bearer instead (ADR-0005). */
export const SESSION_COOKIE = 'coleta_session'

const bearerFrom = (header: string | undefined): string | undefined =>
  header?.startsWith('Bearer ') ? header.slice(7) : undefined

/**
 * Replaces dev-auth. Two credentials travel in the same place, and the distinction is semantic, not
 * syntactic: an access token cannot list your companies, and a session cannot create a producer.
 *
 * The database is touched by `requireSession` only. `requireCompany` verifies a signature and nothing
 * else — which is the whole point of the access token being a JWT (ADR-0004).
 */
export const authPlugin = fp<AuthPluginOptions>(async (app, { db, tokens }) => {
  const repo = identityRepository(db)

  // Fastify 5 forbids a reference-type default on decorateRequest (it would be shared across requests).
  // `roles` is declared with no default and set per-request by the guards, which run before any handler.
  app.decorateRequest('user_id', '')
  app.decorateRequest('session_id', '')
  app.decorateRequest('company_id', '')
  app.decorateRequest('roles')

  app.decorate('requireSession', async (req: FastifyRequest, reply: FastifyReply) => {
    // The cookie first: on the web it is the only credential, and it is the one JavaScript cannot forge
    // out of a stolen access token.
    const presented = req.cookies[SESSION_COOKIE] ?? bearerFrom(req.headers.authorization)
    if (!presented) return reply.code(401).send({ message: 'authentication required' })

    const now = new Date()
    const session = await repo.findValidSession(tokens.hashToken(presented), now)
    // A JWT presented here hashes to nothing that matches a session row, so it lands exactly here.
    if (!session) return reply.code(401).send({ message: 'invalid or expired session' })

    req.session_id = session.id
    req.user_id = session.userId
    // Fire-and-forget, and it MEANS it: last-activity is metadata, and a failed touch must never
    // turn a valid request into a 500. No await, and the rejection is swallowed.
    void repo.touchSession(session.id, now).catch(() => {})
  })

  app.decorate('requireCompany', async (req: FastifyRequest, reply: FastifyReply) => {
    const presented = bearerFrom(req.headers.authorization)
    if (!presented) return reply.code(401).send({ message: 'authentication required' })

    const claims = await tokens.verifyAccessToken(presented)
    // An opaque session token is not a JWT: verification fails and returns null. Same landing spot.
    if (!claims) return reply.code(401).send({ message: 'invalid or expired access token' })

    req.session_id = claims.session_id
    req.user_id = claims.user_id
    req.company_id = claims.company_id
    req.roles = claims.roles
  })

  app.decorate(
    'requireRole',
    (role: Role) => async (req: FastifyRequest, reply: FastifyReply) => {
      if (!req.roles?.includes(role)) {
        return reply.code(403).send({ message: `role '${role}' required` })
      }
    },
  )
})
```

- [ ] **Step 6: Delete `dev-auth`**

```bash
git rm apps/api/src/plugins/dev-auth.ts
```

- [ ] **Step 7: Run the test**

It still fails — `buildApp` has not been rewired and `/v1/auth` does not exist. That is Task 14. Leave the test red and move on; it is the acceptance test for Task 14.

- [ ] **Step 8: Commit**

```bash
git add apps/api/package.json apps/api/src/plugins/auth.ts apps/api/src/modules/identity/repository.ts apps/api/test/auth-plugin.test.ts pnpm-lock.yaml
git commit -m "feat(api): add the requireSession and requireCompany guards; delete dev-auth"
```

---

### Task 12: The `auth` module

**Depends on:** Tasks 2, 4, 6, 8, 9, 11.

The OTP flow, the session, and the token exchange. **The invite→membership conversion lives here** — it fires on the first OTP login, and it is the same function `access/accept-invite` will expose later.

**Files:**
- Create: `apps/api/src/modules/auth/service.ts`
- Create: `apps/api/src/modules/auth/routes.ts`
- Create: `apps/api/src/modules/auth/index.ts`
- Create: `apps/api/src/modules/auth/service.test.ts`

**Interfaces:**
- Consumes: `checkOtpSend`, `checkOtpAttempt`, `OTP_POLICY` (Task 2); `Tokens`, `newUuidV7` (Task 9); `MessagingPort` (Task 8); the identity tables (Task 6).
- Produces: `createAuthService({ db, tokens, messaging: MessagingPort | null, now })` with `requestOtp`, `confirmOtp`, `issueAccessToken`, `issueAccessTokenForSession`, `endSession`, `endSessionById`, `profile`, `companiesOfUser`; `authModule` (Fastify plugin) mounted at `/v1/auth` by server.ts — including `GET /my-companies`, which lives here because the session cookie's `Path` only reaches `/v1/auth`; `convertPendingInvites(tx, userId, phone, now)` — **the one conversion path**, exported for `access` to reuse.

- [ ] **Step 1: Write the failing test**

```ts
// apps/api/src/modules/auth/service.test.ts
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createTokens } from '../../auth/tokens'
import { createDb } from '../../db/client'
import { runMigrations } from '../../db/migrate'
import { databaseConfigOf } from '../../../test/support/database-config'
import { createDevMessaging } from '../messaging/dev-stub'
import { companies, invites, memberships, otpCodes, sessions, users } from '../identity/schema'
import { createAuthService } from './service'

const SECRET = 'a-secret-long-enough-for-hs256-signing-0123456789'
const tokens = createTokens(SECRET)
const COMPANY = '01890a5d-ac96-774b-bcce-b302099a8001'
const PHONE = { country_code: '+55', number: '11987654321' }
const NOW = new Date('2026-07-12T12:00:00Z')
const id = (suffix: string) => `01890a5d-ac96-774b-bcce-b302099a${suffix}`

let container: StartedPostgreSqlContainer
let db: ReturnType<typeof createDb>['db']
let close: () => Promise<void>
let logged: string[]

/** Builds the service with the clock frozen wherever the test needs it. */
const serviceAt = (now: Date) =>
  createAuthService({
    db,
    tokens,
    messaging: createDevMessaging((m) => logged.push(m)),
    now: () => now,
  })

/** The dev stub logs `code=NNNNNN`; that is how a test signs in, exactly as a developer does. */
const lastCode = (): string => {
  const match = logged.at(-1)?.match(/code=(\d{6})/)
  if (!match) throw new Error(`no OTP code in the log: ${logged.at(-1)}`)
  return match[1]
}

beforeAll(async () => {
  container = await new PostgreSqlContainer('postgres:16-alpine').start()
  const config = databaseConfigOf(container)
  await runMigrations(config)
  const created = createDb(config)
  db = created.db
  close = created.close
}, 120_000)

afterAll(async () => {
  await close?.()
  await container?.stop()
})

beforeEach(async () => {
  logged = []
  await db.delete(otpCodes)
  // sessions references users — it MUST be cleared before them or the FK fails the whole suite.
  await db.delete(sessions)
  await db.delete(memberships)
  await db.delete(invites)
  await db.delete(users)
  await db.delete(companies)
  await db.insert(companies).values({ id: COMPANY, name: 'Laticínio Boa Vista' })
})

describe('requestOtp', () => {
  it('delivers a 6-digit code', async () => {
    const result = await serviceAt(NOW).requestOtp(id('9001'), PHONE, '10.0.0.1')
    expect(result.status).toBe('accepted')
    expect(lastCode()).toMatch(/^\d{6}$/)
  })

  it('rejects a resend inside the cooldown', async () => {
    const svc = serviceAt(NOW)
    await svc.requestOtp(id('9001'), PHONE, '10.0.0.1')
    const second = await svc.requestOtp(id('9002'), PHONE, '10.0.0.1')
    expect(second).toMatchObject({ status: 'rejected', reason: 'cooldown' })
  })

  it('allows a resend once the cooldown has passed', async () => {
    await serviceAt(NOW).requestOtp(id('9001'), PHONE, '10.0.0.1')
    const later = new Date(NOW.getTime() + 61_000)
    const second = await serviceAt(later).requestOtp(id('9002'), PHONE, '10.0.0.1')
    expect(second.status).toBe('accepted')
  })

  it('answers duplicate to a retried command id — and does not send a second code', async () => {
    // The command id IS the idempotency key (Global Constraints): a network retry must be a no-op,
    // not a cooldown rejection and not a second SMS.
    const svc = serviceAt(NOW)
    await svc.requestOtp(id('9001'), PHONE, '10.0.0.1')
    const retry = await svc.requestOtp(id('9001'), PHONE, '10.0.0.1')
    expect(retry).toMatchObject({ status: 'duplicate' })
    expect(logged).toHaveLength(1)
  })

  it('rejects with messaging_unavailable when no port is wired — and generates NO code', async () => {
    // Production runs with messaging: null until the provider slice lands. No code may be created,
    // and none may be logged (ADR-0006: the OTP-in-the-log stub must not exist in production).
    const svc = createAuthService({ db, tokens, messaging: null, now: () => NOW })
    const result = await svc.requestOtp(id('9001'), PHONE, '10.0.0.1')
    expect(result).toMatchObject({ status: 'rejected', reason: 'messaging_unavailable' })
    expect(await db.select().from(otpCodes)).toHaveLength(0)
  })

  it('caps sends per hour even from different IPs — the phone is the scope', async () => {
    for (let i = 0; i < 5; i++) {
      const at = new Date(NOW.getTime() + i * 61_000)
      const result = await serviceAt(at).requestOtp(id(`900${i}`), PHONE, `10.0.0.${i}`)
      expect(result.status).toBe('accepted')
    }
    const sixth = new Date(NOW.getTime() + 5 * 61_000)
    const result = await serviceAt(sixth).requestOtp(id('9009'), PHONE, '10.0.0.9')
    expect(result).toMatchObject({ status: 'rejected', reason: 'hourly-cap' })
  })

  it('caps sends per IP even across different phones', async () => {
    for (let i = 0; i < 5; i++) {
      const at = new Date(NOW.getTime() + i * 61_000)
      const phone = { country_code: '+55', number: `1198765432${i}` }
      expect((await serviceAt(at).requestOtp(id(`910${i}`), phone, '10.0.0.1')).status).toBe('accepted')
    }
    const sixth = new Date(NOW.getTime() + 5 * 61_000)
    const other = { country_code: '+55', number: '11999999999' }
    const result = await serviceAt(sixth).requestOtp(id('9109'), other, '10.0.0.1')
    expect(result).toMatchObject({ status: 'rejected', reason: 'hourly-cap' })
  })
})

describe('confirmOtp', () => {
  it('creates the user on first login and returns a session with zero companies', async () => {
    const svc = serviceAt(NOW)
    await svc.requestOtp(id('9001'), PHONE, '10.0.0.1')
    const result = await svc.confirmOtp(id('9002'), PHONE, lastCode(), {})

    expect(result.status).toBe('accepted')
    if (result.status !== 'accepted') return
    expect(result.session_token).toBeTruthy()
    expect(result.companies).toEqual([])
  })

  it('reuses the existing user on a later login — the phone is a credential, not an identity', async () => {
    const first = serviceAt(NOW)
    await first.requestOtp(id('9001'), PHONE, '10.0.0.1')
    await first.confirmOtp(id('9002'), PHONE, lastCode(), {})

    const later = new Date(NOW.getTime() + 3_600_000)
    const second = serviceAt(later)
    await second.requestOtp(id('9003'), PHONE, '10.0.0.1')
    await second.confirmOtp(id('9004'), PHONE, lastCode(), {})

    const rows = await db.select().from(users)
    expect(rows).toHaveLength(1)
  })

  it('converts a pending invite into a membership on the first login', async () => {
    await db.insert(invites).values({
      id: id('8001'),
      companyId: COMPANY,
      phoneCountryCode: PHONE.country_code,
      phoneNumber: PHONE.number,
      name: 'Ana',
      roles: ['driver'],
      tokenHash: 'invite-token-hash',
      expiresAt: new Date(NOW.getTime() + 7 * 86_400_000),
    })

    const svc = serviceAt(NOW)
    await svc.requestOtp(id('9001'), PHONE, '10.0.0.1')
    const result = await svc.confirmOtp(id('9002'), PHONE, lastCode(), {})

    expect(result.status).toBe('accepted')
    if (result.status !== 'accepted') return
    expect(result.companies).toHaveLength(1)
    expect(result.companies[0]).toMatchObject({ company_id: COMPANY, roles: ['driver'] })

    const [invite] = await db.select().from(invites)
    expect(invite.status).toBe('accepted')
  })

  it('does not convert an EXPIRED invite', async () => {
    await db.insert(invites).values({
      id: id('8002'),
      companyId: COMPANY,
      phoneCountryCode: PHONE.country_code,
      phoneNumber: PHONE.number,
      roles: ['driver'],
      tokenHash: 'stale-token-hash',
      expiresAt: new Date(NOW.getTime() - 1000),
    })

    const svc = serviceAt(NOW)
    await svc.requestOtp(id('9001'), PHONE, '10.0.0.1')
    const result = await svc.confirmOtp(id('9002'), PHONE, lastCode(), {})

    expect(result.status).toBe('accepted')
    if (result.status !== 'accepted') return
    expect(result.companies).toEqual([])
  })

  it('re-invites a deactivated member: conversion REACTIVATES the membership with the invite roles', async () => {
    // The admin's natural path to restore access is a new invite. If conversion were an
    // insert-or-nothing, the invite would flip to accepted while the membership stayed inactive —
    // "accepted" on screen, no access in practice.
    const first = serviceAt(NOW)
    await first.requestOtp(id('9001'), PHONE, '10.0.0.1')
    await first.confirmOtp(id('9002'), PHONE, lastCode(), {})
    const [user] = await db.select().from(users)
    await db.insert(memberships).values({
      id: id('7005'),
      userId: user.id,
      companyId: COMPANY,
      roles: ['driver'],
      active: false,
    })
    await db.insert(invites).values({
      id: id('8003'),
      companyId: COMPANY,
      phoneCountryCode: PHONE.country_code,
      phoneNumber: PHONE.number,
      roles: ['admin'],
      tokenHash: 'reinvite-hash',
      expiresAt: new Date(NOW.getTime() + 7 * 86_400_000),
    })

    const later = serviceAt(new Date(NOW.getTime() + 3_600_000))
    await later.requestOtp(id('9003'), PHONE, '10.0.0.1')
    const result = await later.confirmOtp(id('9004'), PHONE, lastCode(), {})

    expect(result.status).toBe('accepted')
    if (result.status !== 'accepted') return
    expect(result.companies).toHaveLength(1)
    expect(result.companies[0]).toMatchObject({ company_id: COMPANY, roles: ['admin'] })
  })

  it('rejects a wrong code and counts the attempt', async () => {
    const svc = serviceAt(NOW)
    await svc.requestOtp(id('9001'), PHONE, '10.0.0.1')
    const result = await svc.confirmOtp(id('9002'), PHONE, '000000', {})
    expect(result).toMatchObject({ status: 'rejected' })
  })

  it('locks the code after 5 wrong attempts', async () => {
    const svc = serviceAt(NOW)
    await svc.requestOtp(id('9001'), PHONE, '10.0.0.1')
    const code = lastCode()
    for (let i = 0; i < 5; i++) await svc.confirmOtp(id(`902${i}`), PHONE, '000000', {})

    const result = await svc.confirmOtp(id('9029'), PHONE, code, {})
    expect(result).toMatchObject({ status: 'rejected', reason: 'too-many-attempts' })
  })

  it('rejects an expired code', async () => {
    await serviceAt(NOW).requestOtp(id('9001'), PHONE, '10.0.0.1')
    const code = lastCode()
    const tooLate = new Date(NOW.getTime() + 11 * 60_000)
    const result = await serviceAt(tooLate).confirmOtp(id('9002'), PHONE, code, {})
    expect(result).toMatchObject({ status: 'rejected', reason: 'expired' })
  })

  it('consumes the code — it cannot be replayed', async () => {
    const svc = serviceAt(NOW)
    await svc.requestOtp(id('9001'), PHONE, '10.0.0.1')
    const code = lastCode()
    await svc.confirmOtp(id('9002'), PHONE, code, {})
    const replay = await svc.confirmOtp(id('9003'), PHONE, code, {})
    expect(replay).toMatchObject({ status: 'rejected', reason: 'consumed' })
  })
})

describe('issueAccessToken', () => {
  const signIn = async () => {
    const svc = serviceAt(NOW)
    await svc.requestOtp(id('9001'), PHONE, '10.0.0.1')
    const result = await svc.confirmOtp(id('9002'), PHONE, lastCode(), {})
    if (result.status !== 'accepted') throw new Error('sign-in failed')
    return result
  }

  it('mints a token scoped to the company, carrying that company\'s roles', async () => {
    const { session_token } = await signIn()
    const [user] = await db.select().from(users)
    await db
      .insert(memberships)
      .values({ id: id('7001'), userId: user.id, companyId: COMPANY, roles: ['admin', 'driver'] })

    const result = await serviceAt(NOW).issueAccessToken(session_token!, COMPANY)
    expect(result.status).toBe('accepted')
    if (result.status !== 'accepted') return

    const claims = await tokens.verifyAccessToken(result.access_token, NOW)
    expect(claims).toMatchObject({ company_id: COMPANY, roles: ['admin', 'driver'] })
  })

  it('refuses a company the user has no membership in', async () => {
    const { session_token } = await signIn()
    const other = id('6001')
    await db.insert(companies).values({ id: other, name: 'Someone Else' })

    const result = await serviceAt(NOW).issueAccessToken(session_token!, other)
    expect(result).toMatchObject({ status: 'rejected', reason: 'no membership in this company' })
  })

  it('refuses a company where the membership is INACTIVE', async () => {
    const { session_token } = await signIn()
    const [user] = await db.select().from(users)
    await db.insert(memberships).values({
      id: id('7002'),
      userId: user.id,
      companyId: COMPANY,
      roles: ['driver'],
      active: false,
    })

    const result = await serviceAt(NOW).issueAccessToken(session_token!, COMPANY)
    expect(result).toMatchObject({ status: 'rejected' })
  })

  it('refuses to mint from a REVOKED session — this is the point of checking at refresh', async () => {
    const { session_token } = await signIn()
    const [user] = await db.select().from(users)
    await db
      .insert(memberships)
      .values({ id: id('7003'), userId: user.id, companyId: COMPANY, roles: ['admin'] })

    await serviceAt(NOW).endSession(session_token!, 'current')

    const result = await serviceAt(NOW).issueAccessToken(session_token!, COMPANY)
    expect(result).toMatchObject({ status: 'rejected', reason: 'invalid or expired session' })
  })

  it('issueAccessTokenForSession mints from a resolved session id — the guard path', async () => {
    // The routes never see the raw cookie token; the guard resolves it to a session id first.
    await signIn()
    const [user] = await db.select().from(users)
    await db
      .insert(memberships)
      .values({ id: id('7004'), userId: user.id, companyId: COMPANY, roles: ['admin'] })
    const [session] = await db.select().from(sessions)

    const result = await serviceAt(NOW).issueAccessTokenForSession(session.id, COMPANY)
    expect(result.status).toBe('accepted')
    if (result.status !== 'accepted') return
    const claims = await tokens.verifyAccessToken(result.access_token, NOW)
    expect(claims).toMatchObject({ session_id: session.id, company_id: COMPANY })
  })

  it('endSessionById revokes by session id — minting afterwards fails', async () => {
    await signIn()
    const [user] = await db.select().from(users)
    await db
      .insert(memberships)
      .values({ id: id('7006'), userId: user.id, companyId: COMPANY, roles: ['admin'] })
    const [session] = await db.select().from(sessions)

    await serviceAt(NOW).endSessionById(session.id, session.userId, 'current')

    const result = await serviceAt(NOW).issueAccessTokenForSession(session.id, COMPANY)
    expect(result).toMatchObject({ status: 'rejected', reason: 'invalid or expired session' })
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @coleta/api test auth/service`
Expected: FAIL — cannot resolve `./service`.

- [ ] **Step 3: Write the service**

```ts
// apps/api/src/modules/auth/service.ts
import type { ClientHints, CompanySummary, Phone, Role } from '@coleta/contracts'
import { checkOtpAttempt, checkOtpSend, OTP_POLICY } from '@coleta/core'
import { and, desc, eq, gt, isNull, sql } from 'drizzle-orm'
import { SESSION_TTL_DAYS, type Tokens } from '../../auth/tokens'
import { newUuidV7 } from '../../lib/ids'
import type { Db } from '../catalog/repository'
import { companies, invites, memberships, otpCodes, sessions, users } from '../identity/schema'
import type { MessagingPort } from '../messaging/port'

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0]

export type AuthResult =
  | { status: 'accepted' }
  | { status: 'duplicate' }
  | { status: 'rejected'; reason: string }

export type ConfirmResult =
  | { status: 'accepted'; session_token: string; companies: CompanySummary[] }
  | { status: 'rejected'; reason: string }

export type TokenResult =
  | { status: 'accepted'; access_token: string; company_id: string; roles: Role[] }
  | { status: 'rejected'; reason: string }

const rejected = (reason: string) => ({ status: 'rejected' as const, reason })

/**
 * Turns every pending, unexpired invite for this phone into a membership. THE one conversion path:
 * the automatic route (first OTP login, here) and the explicit route (`access/accept-invite`, a later
 * slice) both call this, so they cannot drift. Idempotent — an already-accepted invite is not re-applied.
 */
export async function convertPendingInvites(
  tx: Tx,
  userId: string,
  phone: Phone,
  now: Date,
): Promise<void> {
  const pending = await tx
    .select()
    .from(invites)
    .where(
      and(
        eq(invites.phoneCountryCode, phone.country_code),
        eq(invites.phoneNumber, phone.number),
        eq(invites.status, 'pending'),
        gt(invites.expiresAt, now),
      ),
    )

  for (const invite of pending) {
    // A membership may already exist — most commonly a DEACTIVATED one, because a new invite is the
    // admin's natural way to restore access. Accepting the invite must therefore APPLY it: reactivate
    // the row and adopt the invite's roles. An insert-or-nothing here would flip the invite to
    // 'accepted' while leaving the membership inactive — accepted on screen, no access in practice.
    await tx
      .insert(memberships)
      .values({
        id: newUuidV7(now),
        userId,
        companyId: invite.companyId,
        roles: invite.roles,
        active: true,
      })
      .onConflictDoUpdate({
        target: [memberships.userId, memberships.companyId],
        set: { roles: invite.roles, active: true, updatedAt: now },
      })

    await tx
      .update(invites)
      .set({ status: 'accepted', acceptedAt: now })
      .where(eq(invites.id, invite.id))
  }
}

export interface AuthServiceDeps {
  db: Db
  tokens: Tokens
  /**
   * NULL means "no way to reach a phone" — which is production until the provider slice lands.
   * With a null port, request-otp rejects up front and no code is ever generated or logged.
   */
  messaging: MessagingPort | null
  /** The clock, injected — see the Global Constraints. */
  now: () => Date
}

export function createAuthService({ db, tokens, messaging, now }: AuthServiceDeps) {
  /** The companies a user may act in, with the roles they hold there. Inactive memberships grant nothing. */
  async function companiesOf(tx: Tx, userId: string): Promise<CompanySummary[]> {
    const rows = await tx
      .select({
        company_id: companies.id,
        name: companies.name,
        acronym: companies.acronym,
        roles: memberships.roles,
        active: memberships.active,
      })
      .from(memberships)
      .innerJoin(companies, eq(companies.id, memberships.companyId))
      .where(and(eq(memberships.userId, userId), eq(memberships.active, true)))
    return rows.map((r) => ({ ...r, roles: r.roles as Role[] }))
  }

  return {
    /**
     * Sending IS resending — there is no separate verb. The limit is checked twice, once scoped to the
     * phone and once to the IP: a single attacker rotating phones is capped by the IP, and a phone under
     * attack from many IPs is capped by the phone.
     *
     * The check is check-then-insert, so it is serialised by advisory locks scoped to the same keys:
     * without them, N concurrent requests all read "no recent send" and all insert — the cooldown and
     * the hourly cap silently become "whatever fits in a race window", which is SMS pumping (real
     * money) the day a paid provider is behind the port.
     */
    async requestOtp(id: string, phone: Phone, ip: string | undefined): Promise<AuthResult> {
      if (!messaging) return rejected('messaging_unavailable')
      const at = now()
      const hourAgo = new Date(at.getTime() - 3_600_000)

      const outcome = await db.transaction(async (tx) => {
        await tx.execute(
          sql`select pg_advisory_xact_lock(hashtext(${`otp-phone:${phone.country_code}${phone.number}`}))`,
        )
        if (ip) {
          await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`otp-ip:${ip}`}))`)
        }

        // The command id IS the row id: a network retry of the same command finds its own row and is
        // a duplicate, NOT a cooldown rejection — this check must come before the rate limit.
        const [already] = await tx
          .select({ id: otpCodes.id })
          .from(otpCodes)
          .where(eq(otpCodes.id, id))
          .limit(1)
        if (already) return { status: 'duplicate' as const }

        const byPhone = await tx
          .select({ sentAt: otpCodes.createdAt })
          .from(otpCodes)
          .where(
            and(
              eq(otpCodes.phoneCountryCode, phone.country_code),
              eq(otpCodes.phoneNumber, phone.number),
              gt(otpCodes.createdAt, hourAgo),
            ),
          )
        const phoneVerdict = checkOtpSend({ recentSends: byPhone, now: at })
        if (!phoneVerdict.allowed) return rejected(phoneVerdict.reason)

        if (ip) {
          const byIp = await tx
            .select({ sentAt: otpCodes.createdAt })
            .from(otpCodes)
            .where(and(eq(otpCodes.requestIp, ip), gt(otpCodes.createdAt, hourAgo)))
          const ipVerdict = checkOtpSend({ recentSends: byIp, now: at })
          if (!ipVerdict.allowed) return rejected(ipVerdict.reason)
        }

        const { code, hash } = tokens.newOtpCode()
        await tx.insert(otpCodes).values({
          id,
          phoneCountryCode: phone.country_code,
          phoneNumber: phone.number,
          codeHash: hash,
          expiresAt: new Date(at.getTime() + OTP_POLICY.expiryMinutes * 60_000),
          requestIp: ip ?? null,
        })
        return { status: 'accepted' as const, code }
      })

      if (outcome.status !== 'accepted') return outcome

      // Delivery happens OUTSIDE the transaction: no lock held during provider I/O, and a rolled-back
      // insert never leaks a code into a message.
      await messaging.deliver({
        requester_key: `otp:${id}`,
        template: 'otp',
        phone,
        params: { code: outcome.code },
      })
      return { status: 'accepted' }
    },

    /**
     * Verifies the newest live code, creates the user if this phone is new, converts any pending invite,
     * and opens a session. NEVER mints an access token — the client always calls issueAccessToken next,
     * even with a single company. One path, no special case (ADR-0004).
     */
    async confirmOtp(
      _id: string,
      phone: Phone,
      code: string,
      context: { clientHints?: ClientHints; userAgent?: string; ip?: string },
    ): Promise<ConfirmResult> {
      const at = now()

      return db.transaction(async (tx) => {
        // FOR UPDATE is the attempt cap's integrity: without it, N concurrent confirms all read
        // `attempts = 4`, all pass the gate, and the "5 attempts" bound becomes 5 + concurrency —
        // exactly the extra guesses a 6-digit space cannot afford. A blocked transaction re-reads the
        // committed row when the lock frees, so it sees the increments (and the consumption) that beat it.
        const [candidate] = await tx
          .select()
          .from(otpCodes)
          .where(
            and(
              eq(otpCodes.phoneCountryCode, phone.country_code),
              eq(otpCodes.phoneNumber, phone.number),
            ),
          )
          .orderBy(desc(otpCodes.createdAt))
          .limit(1)
          .for('update')

        // Deliberately the SAME reason as a wrong code: "no code was requested" would tell a caller
        // whether someone recently tried to sign in with this phone.
        if (!candidate) return rejected('invalid code')

        const verdict = checkOtpAttempt({
          attempts: candidate.attempts,
          expiresAt: candidate.expiresAt,
          consumedAt: candidate.consumedAt,
          now: at,
        })
        if (!verdict.allowed) return rejected(verdict.reason)

        if (candidate.codeHash !== tokens.hashToken(code)) {
          await tx
            .update(otpCodes)
            .set({ attempts: sql`${otpCodes.attempts} + 1` })
            .where(eq(otpCodes.id, candidate.id))
          return rejected('invalid code')
        }

        await tx.update(otpCodes).set({ consumedAt: at }).where(eq(otpCodes.id, candidate.id))

        const [existing] = await tx
          .select()
          .from(users)
          .where(
            and(
              eq(users.phoneCountryCode, phone.country_code),
              eq(users.phoneNumber, phone.number),
            ),
          )
          .limit(1)

        const userId = existing?.id ?? newUuidV7(at)
        if (!existing) {
          await tx.insert(users).values({
            id: userId,
            // The invite carries a name; a self-serve first login does not. The user fills it in later.
            name: '',
            phoneCountryCode: phone.country_code,
            phoneNumber: phone.number,
          })
        }

        await convertPendingInvites(tx, userId, phone, at)

        const { token, hash } = tokens.newSessionToken()
        await tx.insert(sessions).values({
          id: newUuidV7(at),
          userId,
          tokenHash: hash,
          clientHints: context.clientHints ?? null,
          userAgent: context.userAgent ?? null,
          createdIp: context.ip ?? null,
          expiresAt: new Date(at.getTime() + SESSION_TTL_DAYS * 86_400_000),
        })

        return {
          status: 'accepted' as const,
          session_token: token,
          companies: await companiesOf(tx, userId),
        }
      })
    },

    /**
     * Refresh AND company switch. THIS is where the database is consulted — a revoked or expired session
     * cannot forge a new access token, which is the whole security model of the short-lived JWT.
     */
    async issueAccessToken(sessionToken: string, companyId: string): Promise<TokenResult> {
      const at = now()

      const [session] = await db
        .select({ id: sessions.id, userId: sessions.userId })
        .from(sessions)
        .where(
          and(
            eq(sessions.tokenHash, tokens.hashToken(sessionToken)),
            isNull(sessions.revokedAt),
            gt(sessions.expiresAt, at),
          ),
        )
        .limit(1)
      if (!session) return rejected('invalid or expired session')

      const [membership] = await db
        .select({ roles: memberships.roles })
        .from(memberships)
        .where(
          and(
            eq(memberships.userId, session.userId),
            eq(memberships.companyId, companyId),
            eq(memberships.active, true),
          ),
        )
        .limit(1)
      if (!membership) return rejected('no membership in this company')

      const roles = membership.roles as Role[]
      const access_token = await tokens.signAccessToken(
        { session_id: session.id, user_id: session.userId, company_id: companyId, roles },
        at,
      )
      return { status: 'accepted', access_token, company_id: companyId, roles }
    },

    /**
     * The guard already resolved the cookie/bearer into a session id — the route never sees the raw
     * token (on the web it CANNOT: the cookie is httpOnly and the guard consumed it). Same rules as
     * issueAccessToken, keyed by id.
     */
    async issueAccessTokenForSession(sessionId: string, companyId: string): Promise<TokenResult> {
      const at = now()
      const [session] = await db
        .select({ id: sessions.id, userId: sessions.userId })
        .from(sessions)
        .where(and(eq(sessions.id, sessionId), isNull(sessions.revokedAt), gt(sessions.expiresAt, at)))
        .limit(1)
      if (!session) return rejected('invalid or expired session')

      const [membership] = await db
        .select({ roles: memberships.roles })
        .from(memberships)
        .where(
          and(
            eq(memberships.userId, session.userId),
            eq(memberships.companyId, companyId),
            eq(memberships.active, true),
          ),
        )
        .limit(1)
      if (!membership) return rejected('no membership in this company')

      const roles = membership.roles as Role[]
      const access_token = await tokens.signAccessToken(
        { session_id: session.id, user_id: session.userId, company_id: companyId, roles },
        at,
      )
      return { status: 'accepted', access_token, company_id: companyId, roles }
    },

    /** endSession, keyed by the id the guard resolved. */
    async endSessionById(sessionId: string, userId: string, scope: 'current' | 'all'): Promise<AuthResult> {
      await db
        .update(sessions)
        .set({ revokedAt: now() })
        .where(scope === 'all' ? eq(sessions.userId, userId) : eq(sessions.id, sessionId))
      return { status: 'accepted' }
    },

    /** `current` kills this device; `all` is the panic button. Already-issued JWTs die within 15 minutes. */
    async endSession(sessionToken: string, scope: 'current' | 'all'): Promise<AuthResult> {
      const at = now()
      const [session] = await db
        .select({ id: sessions.id, userId: sessions.userId })
        .from(sessions)
        .where(eq(sessions.tokenHash, tokens.hashToken(sessionToken)))
        .limit(1)
      if (!session) return rejected('invalid or expired session')

      await db
        .update(sessions)
        .set({ revokedAt: at })
        .where(
          scope === 'all' ? eq(sessions.userId, session.userId) : eq(sessions.id, session.id),
        )
      return { status: 'accepted' }
    },

    async profile(userId: string, roles: Role[]) {
      const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1)
      if (!user) return null
      const initials =
        user.name
          .split(/\s+/)
          .filter(Boolean)
          .map((part) => part[0]!.toUpperCase())
          .slice(0, 2)
          .join('') || '?'
      return {
        user_id: user.id,
        name: user.name,
        phone: { country_code: user.phoneCountryCode, number: user.phoneNumber },
        initials,
        language: user.language as 'pt-BR' | 'es',
        photo_media_id: user.photoMediaId,
        roles,
      }
    },

    companiesOfUser(userId: string): Promise<CompanySummary[]> {
      return db.transaction((tx) => companiesOf(tx, userId))
    },
  }
}

export type AuthService = ReturnType<typeof createAuthService>
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `pnpm --filter @coleta/api test auth/service`
Expected: PASS — 22 tests.

- [ ] **Step 5: Write the routes**

```ts
// apps/api/src/modules/auth/routes.ts
import {
  accessTokenResult,
  confirmOtp,
  confirmOtpResult,
  endSession,
  issueAccessToken,
  myCompaniesResult,
  profileResult,
  requestOtp,
} from '@coleta/contracts'
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { z } from 'zod'
import { ACCESS_TOKEN_TTL_SECONDS, SESSION_TTL_DAYS } from '../../auth/tokens'
import { SESSION_COOKIE } from '../../plugins/auth'
import type { AuthService } from './service'

export interface AuthRoutesOptions {
  service: AuthService
  cookieSecure: boolean
}

const ok = z.object({ status: z.literal('accepted') })
const dup = z.object({ status: z.literal('duplicate') })
const problem = z.object({ status: z.literal('rejected'), reason: z.string() })
const result = z.union([ok, dup, problem])

/**
 * The web sends `X-Client-Type: web` and gets the refresh token as an httpOnly cookie; native sends
 * `native` and gets it in the body. Explicit, never sniffed from the User-Agent (ADR-0005). Returning it
 * in the body to a browser would hand JavaScript the very token httpOnly exists to hide.
 */
const isWeb = (header: string | undefined) => header !== 'native'

export const authRoutes: FastifyPluginAsyncZod<AuthRoutesOptions> = async (app, { service, cookieSecure }) => {
  app.post(
    '/request-otp',
    { schema: { body: requestOtp, response: { 200: result } } },
    (req) => service.requestOtp(req.body.id, req.body.phone, req.ip),
  )

  app.post(
    '/confirm-otp',
    { schema: { body: confirmOtp, response: { 200: z.union([confirmOtpResult, problem]) } } },
    async (req, reply) => {
      const outcome = await service.confirmOtp(req.body.id, req.body.phone, req.body.code, {
        clientHints: req.body.client_hints,
        userAgent: req.headers['user-agent'],
        ip: req.ip,
      })
      if (outcome.status === 'rejected') return outcome

      if (isWeb(req.headers['x-client-type'] as string | undefined)) {
        reply.setCookie(SESSION_COOKIE, outcome.session_token, {
          httpOnly: true,
          secure: cookieSecure,
          // Strict: the browser refuses to attach this on ANY cross-site navigation or request, which is
          // half of the CSRF defence. The other half is the JSON-only content type (see server.ts).
          sameSite: 'strict',
          path: '/v1/auth',
          maxAge: SESSION_TTL_DAYS * 86_400,
        })
        return { companies: outcome.companies }
      }
      return { session_token: outcome.session_token, companies: outcome.companies }
    },
  )

  app.post(
    '/issue-access-token',
    {
      preHandler: app.requireSession,
      schema: { body: issueAccessToken, response: { 200: z.union([accessTokenResult, problem]) } },
    },
    async (req) => {
      const outcome = await service.issueAccessTokenForSession(req.session_id, req.body.company_id)
      if (outcome.status === 'rejected') return outcome
      return {
        access_token: outcome.access_token,
        expires_in: ACCESS_TOKEN_TTL_SECONDS,
        company_id: outcome.company_id,
        roles: outcome.roles,
      }
    },
  )

  app.post(
    '/end-session',
    { preHandler: app.requireSession, schema: { body: endSession, response: { 200: result } } },
    async (req, reply) => {
      const outcome = await service.endSessionById(req.session_id, req.user_id, req.body.scope)
      reply.clearCookie(SESSION_COOKIE, { path: '/v1/auth' })
      return outcome
    },
  )

  app.get(
    '/profile',
    { preHandler: app.requireSession, schema: { response: { 200: profileResult, 404: problem } } },
    async (req, reply) => {
      // On a session there is no company, so no roles: the profile header shows identity, not authority.
      const profile = await service.profile(req.user_id, [])
      if (!profile) return reply.code(404).send({ status: 'rejected', reason: 'user not found' })
      return profile
    },
  )

  /**
   * Cross-tenant, session-authenticated — and mounted HERE, under /v1/auth, deliberately: the web
   * session cookie is scoped `Path=/v1/auth`, so a browser would never send it to any other mount
   * point. This route is the Admin Web's entire silent refresh ("who am I, and where can I act?").
   */
  app.get(
    '/my-companies',
    { preHandler: app.requireSession, schema: { response: { 200: myCompaniesResult } } },
    async (req) => ({ companies: await service.companiesOfUser(req.user_id) }),
  )
}
```

> **Note for the implementer:** the routes call `service.issueAccessTokenForSession(sessionId, companyId)` and `service.endSessionById(sessionId, userId, scope)` — both defined (and tested) in Step 1/3 above. The guard has already resolved the session, so the route must not re-hash a raw token it does not have (the cookie is `httpOnly`; the guard read it).

- [ ] **Step 6: Wire the module**

```ts
// apps/api/src/modules/auth/index.ts
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import type { Tokens } from '../../auth/tokens'
import type { Db } from '../catalog/repository'
import type { MessagingPort } from '../messaging/port'
import { authRoutes } from './routes'
import { createAuthService } from './service'

export interface AuthModuleOptions {
  db: Db
  tokens: Tokens
  /** Null in production until the provider slice lands — request-otp rejects, nothing is logged. */
  messaging: MessagingPort | null
  cookieSecure: boolean
}

/** Mounted at /v1/auth by server.ts. The clock is real here and frozen in the tests. */
export const authModule: FastifyPluginAsyncZod<AuthModuleOptions> = async (app, opts) => {
  const service = createAuthService({
    db: opts.db,
    tokens: opts.tokens,
    messaging: opts.messaging,
    now: () => new Date(),
  })
  await app.register(authRoutes, { service, cookieSecure: opts.cookieSecure })
}

export { convertPendingInvites } from './service'
```

- [ ] **Step 7: Commit**

```bash
git add apps/api/src/modules/auth
git commit -m "feat(api): add the auth module — OTP, sessions, access tokens, invite conversion"
```

---

### Task 13: The `access` module

**Depends on:** Tasks 1, 5, 11, 12.

**Files:**
- Create: `apps/api/src/modules/access/service.ts`
- Create: `apps/api/src/modules/access/queries.ts`
- Create: `apps/api/src/modules/access/routes.ts`
- Create: `apps/api/src/modules/access/index.ts`
- Create: `apps/api/src/modules/access/service.test.ts`

**Interfaces:**
- Consumes: `wouldOrphanCompany` (Task 1); `MessagingPort` (Task 8); `Tokens` (Task 9 — the invite token is stored hashed); the identity tables (Task 6).
- Produces: `createAccessService({ db, tokens, messaging: MessagingPort | null, now })` with `createInvite`, `resendInvite`, `setRoles`, `setMembershipStatus`; `accessQueries(db, now)` with `members`, `member`; `accessModule` mounted at `/v1/access`. (`my-companies` lives in the AUTH module — Task 12 — because the session cookie's `Path` only reaches `/v1/auth`.)

- [ ] **Step 1: Write the failing test — the invariant is the headline**

```ts
// apps/api/src/modules/access/service.test.ts
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createTokens } from '../../auth/tokens'
import { createDb } from '../../db/client'
import { runMigrations } from '../../db/migrate'
import { databaseConfigOf } from '../../../test/support/database-config'
import { companies, invites, memberships, users } from '../identity/schema'
import { createDevMessaging } from '../messaging/dev-stub'
import { createAccessService } from './service'

const COMPANY = '01890a5d-ac96-774b-bcce-b302099a8001'
const OTHER_COMPANY = '01890a5d-ac96-774b-bcce-b302099a8002'
const ADMIN_USER = '01890a5d-ac96-774b-bcce-b302099a8010'
const DRIVER_USER = '01890a5d-ac96-774b-bcce-b302099a8011'
const ADMIN_MEMBERSHIP = '01890a5d-ac96-774b-bcce-b302099a8020'
const DRIVER_MEMBERSHIP = '01890a5d-ac96-774b-bcce-b302099a8021'
const NOW = new Date('2026-07-12T12:00:00Z')
const PHONE = { country_code: '+55', number: '11900000001' }
const id = (s: string) => `01890a5d-ac96-774b-bcce-b302099a${s}`

let container: StartedPostgreSqlContainer
let db: ReturnType<typeof createDb>['db']
let close: () => Promise<void>
let logged: string[]

const SECRET = 'a-secret-long-enough-for-hs256-signing-0123456789'
const tokens = createTokens(SECRET)

const service = (at: Date = NOW) =>
  createAccessService({
    db,
    tokens,
    messaging: createDevMessaging((m) => logged.push(m)),
    now: () => at,
  })

/** The dev stub logs `token=...` for invites; the message is the ONLY place the plaintext exists. */
const lastToken = (): string => {
  const match = logged.at(-1)?.match(/token=([\w-]+)/)
  if (!match) throw new Error(`no invite token in the log: ${logged.at(-1)}`)
  return match[1]
}

beforeAll(async () => {
  container = await new PostgreSqlContainer('postgres:16-alpine').start()
  const config = databaseConfigOf(container)
  await runMigrations(config)
  const created = createDb(config)
  db = created.db
  close = created.close
}, 120_000)

afterAll(async () => {
  await close?.()
  await container?.stop()
})

beforeEach(async () => {
  logged = []
  await db.delete(memberships)
  await db.delete(invites)
  await db.delete(users)
  await db.delete(companies)
  await db.insert(companies).values([
    { id: COMPANY, name: 'Laticínio Boa Vista' },
    { id: OTHER_COMPANY, name: 'Rival Dairy' },
  ])
  await db.insert(users).values([
    { id: ADMIN_USER, name: 'Ana', phoneCountryCode: '+55', phoneNumber: '11911111111' },
    { id: DRIVER_USER, name: 'Bruno', phoneCountryCode: '+55', phoneNumber: '11922222222' },
  ])
  await db.insert(memberships).values([
    { id: ADMIN_MEMBERSHIP, userId: ADMIN_USER, companyId: COMPANY, roles: ['admin'] },
    { id: DRIVER_MEMBERSHIP, userId: DRIVER_USER, companyId: COMPANY, roles: ['driver'] },
  ])
})

describe('the company is never left without an admin', () => {
  it('rejects removing the admin role from the only admin', async () => {
    const result = await service().setRoles(COMPANY, {
      id: id('9001'),
      membership_id: ADMIN_MEMBERSHIP,
      roles: ['driver'],
    })
    expect(result).toMatchObject({ status: 'rejected', reason: 'the company would be left without an admin' })
  })

  it('rejects deactivating the only admin', async () => {
    const result = await service().setMembershipStatus(COMPANY, {
      id: id('9002'),
      membership_id: ADMIN_MEMBERSHIP,
      active: false,
    })
    expect(result).toMatchObject({ status: 'rejected' })
  })

  it('allows it once a second admin exists', async () => {
    await service().setRoles(COMPANY, {
      id: id('9003'),
      membership_id: DRIVER_MEMBERSHIP,
      roles: ['admin'],
    })
    const result = await service().setRoles(COMPANY, {
      id: id('9004'),
      membership_id: ADMIN_MEMBERSHIP,
      roles: ['driver'],
    })
    expect(result.status).toBe('accepted')
  })

  it('does not count an admin from ANOTHER company', async () => {
    await db.insert(memberships).values({
      id: id('8030'),
      userId: DRIVER_USER,
      companyId: OTHER_COMPANY,
      roles: ['admin'],
    })
    const result = await service().setRoles(COMPANY, {
      id: id('9005'),
      membership_id: ADMIN_MEMBERSHIP,
      roles: ['driver'],
    })
    expect(result).toMatchObject({ status: 'rejected' })
  })
})

describe('createInvite', () => {
  it('creates a pending invite and delivers it', async () => {
    const result = await service().createInvite(COMPANY, {
      id: id('9010'),
      phone: PHONE,
      name: 'Carla',
      roles: ['driver'],
    })
    expect(result.status).toBe('accepted')
    const [invite] = await db.select().from(invites)
    expect(invite.status).toBe('pending')
    expect(logged.at(-1)).toContain('template=invite')
  })

  it('hard-rejects a phone that is already an active member', async () => {
    const result = await service().createInvite(COMPANY, {
      id: id('9011'),
      phone: { country_code: '+55', number: '11922222222' },
      roles: ['driver'],
    })
    expect(result).toMatchObject({ status: 'rejected', reason: 'already a member' })
  })

  it('hard-rejects a phone that already has a pending invite', async () => {
    await service().createInvite(COMPANY, { id: id('9012'), phone: PHONE, roles: ['driver'] })
    const again = await service().createInvite(COMPANY, {
      id: id('9013'),
      phone: PHONE,
      roles: ['admin'],
    })
    expect(again).toMatchObject({ status: 'rejected', reason: 'already invited' })
  })

  it('allows inviting a phone that is a member of a DIFFERENT company', async () => {
    await db.insert(memberships).values({
      id: id('8031'),
      userId: DRIVER_USER,
      companyId: OTHER_COMPANY,
      roles: ['driver'],
    })
    const result = await service().createInvite(OTHER_COMPANY, {
      id: id('9014'),
      phone: PHONE,
      roles: ['driver'],
    })
    expect(result.status).toBe('accepted')
  })

  it('is idempotent on the command id', async () => {
    await service().createInvite(COMPANY, { id: id('9015'), phone: PHONE, roles: ['driver'] })
    const replay = await service().createInvite(COMPANY, {
      id: id('9015'),
      phone: PHONE,
      roles: ['driver'],
    })
    expect(replay.status).toBe('duplicate')
  })

  it('stores the invite token HASHED — the message carries the only plaintext', async () => {
    await service().createInvite(COMPANY, { id: id('9016'), phone: PHONE, roles: ['driver'] })
    const [invite] = await db.select().from(invites)
    const token = lastToken()
    // A database dump must never contain a usable deep link.
    expect(invite.tokenHash).toBe(tokens.hashToken(token))
    expect(invite.tokenHash).not.toBe(token)
  })

  it('re-inviting after expiry retires the stale invite and creates a live one', async () => {
    await service().createInvite(COMPANY, { id: id('9017'), phone: PHONE, roles: ['driver'] })

    // 8 days later the first invite has outlived its 7-day TTL but is still marked 'pending'.
    const eightDaysLater = new Date(NOW.getTime() + 8 * 86_400_000)
    const result = await service(eightDaysLater).createInvite(COMPANY, {
      id: id('9018'),
      phone: PHONE,
      roles: ['driver'],
    })

    expect(result.status).toBe('accepted')
    const rows = await db.select().from(invites)
    expect(rows.find((i) => i.id === id('9017'))?.status).toBe('expired')
    expect(rows.find((i) => i.id === id('9018'))?.status).toBe('pending')
  })
})

describe('resendInvite', () => {
  it('re-delivers a pending invite, leaving it pending', async () => {
    await service().createInvite(COMPANY, { id: id('9020'), phone: PHONE, roles: ['driver'] })
    const [invite] = await db.select().from(invites)

    const result = await service().resendInvite(COMPANY, { id: id('9021'), invite_id: invite.id })
    expect(result.status).toBe('accepted')

    const [after] = await db.select().from(invites)
    expect(after.status).toBe('pending')
  })

  it('rejects resending an invite from another company — the tenant comes from the token', async () => {
    await service().createInvite(COMPANY, { id: id('9022'), phone: PHONE, roles: ['driver'] })
    const [invite] = await db.select().from(invites)

    const result = await service().resendInvite(OTHER_COMPANY, {
      id: id('9023'),
      invite_id: invite.id,
    })
    expect(result).toMatchObject({ status: 'rejected' })
  })

  it('a resend MINTS a new token but reuses the SAME requester_key — one logical delivery', async () => {
    await service().createInvite(COMPANY, { id: id('9024'), phone: PHONE, roles: ['driver'] })
    const firstToken = lastToken()
    const firstKey = logged.at(-1)?.match(/key=(\S+)/)?.[1]

    const [invite] = await db.select().from(invites)
    await service().resendInvite(COMPANY, { id: id('9025'), invite_id: invite.id })
    const secondToken = lastToken()
    const secondKey = logged.at(-1)?.match(/key=(\S+)/)?.[1]

    // The key is the STABLE identity of the delivery (the invite id, never a command id) — the
    // future deliveries table dedupes creation by it and counts this dispatch as attempts++.
    expect(secondKey).toBe(firstKey)
    // The stored hash cannot be re-read into a link, so a resend rotates the credential: the old
    // message stops working the moment the new one is sent.
    expect(secondToken).not.toBe(firstToken)
    const [after] = await db.select().from(invites)
    expect(after.tokenHash).toBe(tokens.hashToken(secondToken))
  })
})

describe('setMembershipStatus', () => {
  it('is a soft delete — the row survives, deactivated', async () => {
    await service().setRoles(COMPANY, {
      id: id('9030'),
      membership_id: DRIVER_MEMBERSHIP,
      roles: ['admin'],
    })
    const result = await service().setMembershipStatus(COMPANY, {
      id: id('9031'),
      membership_id: ADMIN_MEMBERSHIP,
      active: false,
    })
    expect(result.status).toBe('accepted')

    const rows = await db.select().from(memberships)
    expect(rows).toHaveLength(2)
    expect(rows.find((m) => m.id === ADMIN_MEMBERSHIP)?.active).toBe(false)
  })

  it('refuses to touch a membership of another company', async () => {
    const result = await service().setMembershipStatus(OTHER_COMPANY, {
      id: id('9032'),
      membership_id: DRIVER_MEMBERSHIP,
      active: false,
    })
    expect(result).toMatchObject({ status: 'rejected', reason: 'membership not found' })
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @coleta/api test access/service`
Expected: FAIL — cannot resolve `./service`.

- [ ] **Step 3: Write the service**

```ts
// apps/api/src/modules/access/service.ts
import type {
  CommandResult,
  CreateInvite,
  Phone,
  ResendInvite,
  Role,
  SetMembershipStatus,
  SetRoles,
} from '@coleta/contracts'
import { type MembershipSnapshot, wouldOrphanCompany } from '@coleta/core'
import { randomBytes } from 'node:crypto'
import { and, eq, lte } from 'drizzle-orm'
import type { Tokens } from '../../auth/tokens'
import type { Db } from '../catalog/repository'
import { invites, memberships, users } from '../identity/schema'
import type { MessagingPort } from '../messaging/port'

const accepted = (id: string): CommandResult => ({ status: 'accepted', id })
const duplicate = (id: string): CommandResult => ({ status: 'duplicate', id })
const rejected = (id: string, reason: string): CommandResult => ({ status: 'rejected', id, reason })

const INVITE_TTL_DAYS = 7
const ORPHAN_REASON = 'the company would be left without an admin'

const isUniqueViolation = (err: unknown): boolean =>
  typeof err === 'object' && err !== null && (err as { code?: string }).code === '23505'

export interface AccessServiceDeps {
  db: Db
  /** Hashes the invite token — the same pepper that protects sessions and OTP codes. */
  tokens: Tokens
  /** Null in production until the provider slice lands — invites reject, nothing is logged. */
  messaging: MessagingPort | null
  now: () => Date
}

/**
 * Team management. Every command is scoped by the `companyId` the CALLER supplies from the token — an
 * admin acts only in their own company, and a membership id from another tenant is simply not found.
 */
export function createAccessService({ db, tokens, messaging, now }: AccessServiceDeps) {
  /** The company's memberships, in the shape the pure invariant wants. */
  const snapshotOf = async (
    tx: Parameters<Parameters<Db['transaction']>[0]>[0],
    companyId: string,
  ): Promise<MembershipSnapshot[]> => {
    const rows = await tx
      .select({ membershipId: memberships.id, roles: memberships.roles, active: memberships.active })
      .from(memberships)
      .where(eq(memberships.companyId, companyId))
    return rows.map((r) => ({ ...r, roles: r.roles as Role[] }))
  }

  return {
    /**
     * Hard reject, guided — never a silent duplicate. An active member gets "already a member"; a pending
     * invite gets "already invited", and the UI turns that into a Resend button.
     *
     * Delivery happens OUTSIDE the transaction: a rolled-back insert must never have leaked a link into
     * a message.
     */
    async createInvite(companyId: string, cmd: CreateInvite): Promise<CommandResult> {
      if (!messaging) return rejected(cmd.id, 'messaging_unavailable')
      const at = now()

      let outcome: { token: string } | CommandResult
      try {
        outcome = await db.transaction(async (tx) => {
          const [existing] = await tx.select().from(invites).where(eq(invites.id, cmd.id)).limit(1)
          if (existing) return duplicate(cmd.id)

          const [member] = await tx
            .select({ id: memberships.id })
            .from(memberships)
            .innerJoin(users, eq(users.id, memberships.userId))
            .where(
              and(
                eq(memberships.companyId, companyId),
                eq(memberships.active, true),
                eq(users.phoneCountryCode, cmd.phone.country_code),
                eq(users.phoneNumber, cmd.phone.number),
              ),
            )
            .limit(1)
          if (member) return rejected(cmd.id, 'already a member')

          // Lazy expiry, write side: an invite past its TTL is still MARKED 'pending' (nothing sweeps),
          // and the partial unique index only looks at the status — so stale rows are retired here,
          // the one place that actually flips a row to 'expired'.
          await tx
            .update(invites)
            .set({ status: 'expired' })
            .where(
              and(
                eq(invites.companyId, companyId),
                eq(invites.phoneCountryCode, cmd.phone.country_code),
                eq(invites.phoneNumber, cmd.phone.number),
                eq(invites.status, 'pending'),
                lte(invites.expiresAt, at),
              ),
            )

          const [pending] = await tx
            .select({ id: invites.id })
            .from(invites)
            .where(
              and(
                eq(invites.companyId, companyId),
                eq(invites.status, 'pending'),
                eq(invites.phoneCountryCode, cmd.phone.country_code),
                eq(invites.phoneNumber, cmd.phone.number),
              ),
            )
            .limit(1)
          if (pending) return rejected(cmd.id, 'already invited')

          const token = randomBytes(24).toString('base64url')
          await tx.insert(invites).values({
            id: cmd.id,
            companyId,
            phoneCountryCode: cmd.phone.country_code,
            phoneNumber: cmd.phone.number,
            name: cmd.name ?? null,
            roles: cmd.roles,
            // Hashed, like every credential in this schema. The plaintext lives only in the message.
            tokenHash: tokens.hashToken(token),
            sentAt: at,
            expiresAt: new Date(at.getTime() + INVITE_TTL_DAYS * 86_400_000),
          })
          return { token }
        })
      } catch (err) {
        // Two concurrent create-invite calls both pass the SELECT check (read committed); the partial
        // unique index `invites_pending_phone_uq` resolves the race, and the loser is told the truth.
        if (isUniqueViolation(err)) return rejected(cmd.id, 'already invited')
        throw err
      }
      if ('status' in outcome) return outcome

      await messaging.deliver({
        // The key is the invite's stable identity (the command id IS the row id), reused verbatim by
        // any future resend: same logical delivery, re-dispatched.
        requester_key: `invite:${cmd.id}`,
        template: 'invite',
        phone: cmd.phone,
        params: { token: outcome.token },
      })
      return accepted(cmd.id)
    },

    async resendInvite(companyId: string, cmd: ResendInvite): Promise<CommandResult> {
      if (!messaging) return rejected(cmd.id, 'messaging_unavailable')
      const at = now()

      const outcome = await db.transaction(
        async (tx): Promise<{ token: string; phone: Phone; inviteId: string } | CommandResult> => {
          const [invite] = await tx
            .select()
            .from(invites)
            .where(and(eq(invites.id, cmd.invite_id), eq(invites.companyId, companyId)))
            .limit(1)
          if (!invite) return rejected(cmd.id, 'invite not found')
          if (invite.status !== 'pending') return rejected(cmd.id, 'invite is not pending')

          // The stored HASH cannot be re-read into a link, so a resend mints a fresh token — which also
          // rotates the credential: the old message stops working the moment the new one is sent.
          const token = randomBytes(24).toString('base64url')
          await tx
            .update(invites)
            .set({
              tokenHash: tokens.hashToken(token),
              sentAt: at,
              expiresAt: new Date(at.getTime() + INVITE_TTL_DAYS * 86_400_000),
            })
            .where(eq(invites.id, invite.id))

          return {
            token,
            phone: { country_code: invite.phoneCountryCode, number: invite.phoneNumber },
            inviteId: invite.id,
          }
        },
      )
      if ('status' in outcome) return outcome

      // The SAME requester_key as the original send (the invite id, never the resend command id): a
      // resend is the same logical delivery dispatched again — the future deliveries table dedupes
      // creation by this key and counts this as attempts++ (ADR-0006).
      await messaging.deliver({
        requester_key: `invite:${outcome.inviteId}`,
        template: 'invite',
        phone: outcome.phone,
        params: { token: outcome.token },
      })
      return accepted(cmd.id)
    },

    /** The complete desired set, not a delta. Idempotent. Guarded by the invariant. */
    async setRoles(companyId: string, cmd: SetRoles): Promise<CommandResult> {
      return db.transaction(async (tx) => {
        const [membership] = await tx
          .select({ id: memberships.id })
          .from(memberships)
          .where(and(eq(memberships.id, cmd.membership_id), eq(memberships.companyId, companyId)))
          .limit(1)
        if (!membership) return rejected(cmd.id, 'membership not found')

        const snapshot = await snapshotOf(tx, companyId)
        if (
          wouldOrphanCompany({
            memberships: snapshot,
            membershipId: cmd.membership_id,
            nextRoles: cmd.roles,
          })
        ) {
          return rejected(cmd.id, ORPHAN_REASON)
        }

        await tx
          .update(memberships)
          .set({ roles: cmd.roles, updatedAt: now() })
          .where(eq(memberships.id, cmd.membership_id))
        return accepted(cmd.id)
      })
    },

    /** Soft delete/restore — ONE parameterised command, though the UI shows two buttons. */
    async setMembershipStatus(
      companyId: string,
      cmd: SetMembershipStatus,
    ): Promise<CommandResult> {
      return db.transaction(async (tx) => {
        const [membership] = await tx
          .select({ id: memberships.id })
          .from(memberships)
          .where(and(eq(memberships.id, cmd.membership_id), eq(memberships.companyId, companyId)))
          .limit(1)
        if (!membership) return rejected(cmd.id, 'membership not found')

        const snapshot = await snapshotOf(tx, companyId)
        if (
          wouldOrphanCompany({
            memberships: snapshot,
            membershipId: cmd.membership_id,
            nextActive: cmd.active,
          })
        ) {
          return rejected(cmd.id, ORPHAN_REASON)
        }

        await tx
          .update(memberships)
          .set({ active: cmd.active, updatedAt: now() })
          .where(eq(memberships.id, cmd.membership_id))
        return accepted(cmd.id)
      })
    },
  }
}

export type AccessService = ReturnType<typeof createAccessService>
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `pnpm --filter @coleta/api test access/service`
Expected: PASS — 16 tests.

- [ ] **Step 5: Write the queries**

```ts
// apps/api/src/modules/access/queries.ts
import type { MemberDetail, MembersQuery, MembersResult, Role } from '@coleta/contracts'
import { and, asc, count, desc, eq, gt, ilike, or, type SQL } from 'drizzle-orm'
import type { Db } from '../catalog/repository'
import { invites, memberships, users } from '../identity/schema'

/**
 * Reads for screens 18 and 20.
 *
 * `members` merges two aggregates into one roster, ordered as the contract fixes it: pending invites
 * first (most recent first), then active memberships A-Z, then inactive A-Z. `active_total` counts ONLY
 * active memberships and is a field of its own — the envelope never carries a result total.
 *
 * Every query that means "pending" also filters `expires_at > now` — expiry is LAZY (nothing sweeps
 * the table), so the filter is what makes an expired invite actually stop existing for the UI.
 */
export function accessQueries(db: Db, now: () => Date) {
  return {
    async members(companyId: string, q: MembersQuery): Promise<MembersResult> {
      const at = now()
      const limit = q.limit ?? 50
      const search = q.search?.trim()

      const wantsInvites = !q.status || q.status === 'pending_invite'
      const wantsMemberships = !q.status || q.status === 'active' || q.status === 'inactive'

      const inviteRows = wantsInvites
        ? await db
            .select()
            .from(invites)
            .where(
              and(
                eq(invites.companyId, companyId),
                eq(invites.status, 'pending'),
                gt(invites.expiresAt, at),
                search ? ilike(invites.name, `%${search}%`) : undefined,
              ),
            )
            .orderBy(desc(invites.sentAt))
        : []

      const membershipFilters: (SQL | undefined)[] = [eq(memberships.companyId, companyId)]
      if (q.status === 'active') membershipFilters.push(eq(memberships.active, true))
      if (q.status === 'inactive') membershipFilters.push(eq(memberships.active, false))
      if (search) {
        membershipFilters.push(
          or(ilike(users.name, `%${search}%`), ilike(users.phoneNumber, `%${search}%`)),
        )
      }

      const membershipRows = wantsMemberships
        ? await db
            .select({
              membership_id: memberships.id,
              user_id: memberships.userId,
              name: users.name,
              country_code: users.phoneCountryCode,
              number: users.phoneNumber,
              roles: memberships.roles,
              active: memberships.active,
            })
            .from(memberships)
            .innerJoin(users, eq(users.id, memberships.userId))
            .where(and(...membershipFilters))
            .orderBy(desc(memberships.active), asc(users.name))
        : []

      const items: MembersResult['items'] = [
        ...inviteRows.map((i) => ({
          type: 'invite' as const,
          invite_id: i.id,
          name: i.name ?? '',
          phone: { country_code: i.phoneCountryCode, number: i.phoneNumber },
          roles: i.roles as Role[],
          status: 'pending' as const,
        })),
        ...membershipRows
          .filter((m) => !q.role || (m.roles as Role[]).includes(q.role))
          .map((m) => ({
            type: 'membership' as const,
            membership_id: m.membership_id,
            user_id: m.user_id,
            name: m.name,
            phone: { country_code: m.country_code, number: m.number },
            roles: m.roles as Role[],
            status: (m.active ? 'active' : 'inactive') as 'active' | 'inactive',
          })),
      ]

      const [{ value: active_total }] = await db
        .select({ value: count() })
        .from(memberships)
        .where(and(eq(memberships.companyId, companyId), eq(memberships.active, true)))

      // The roster of one dairy is small; a page is the whole list. `next_cursor` stays in the envelope
      // because the contract promises it, and the day a company outgrows one page nothing else moves.
      return { items: items.slice(0, limit), next_cursor: null, active_total }
    },

    async member(companyId: string, membershipId: string): Promise<MemberDetail | null> {
      const at = now()
      const [row] = await db
        .select({
          membership_id: memberships.id,
          user_id: memberships.userId,
          name: users.name,
          country_code: users.phoneCountryCode,
          number: users.phoneNumber,
          roles: memberships.roles,
          active: memberships.active,
        })
        .from(memberships)
        .innerJoin(users, eq(users.id, memberships.userId))
        .where(and(eq(memberships.id, membershipId), eq(memberships.companyId, companyId)))
        .limit(1)
      if (!row) return null

      const [pending] = await db
        .select({ invite_id: invites.id, sent_at: invites.sentAt, expires_at: invites.expiresAt })
        .from(invites)
        .where(
          and(
            eq(invites.companyId, companyId),
            eq(invites.status, 'pending'),
            gt(invites.expiresAt, at),
            eq(invites.phoneCountryCode, row.country_code),
            eq(invites.phoneNumber, row.number),
          ),
        )
        .limit(1)

      return {
        type: 'membership',
        membership_id: row.membership_id,
        user_id: row.user_id,
        name: row.name,
        phone: { country_code: row.country_code, number: row.number },
        roles: row.roles as Role[],
        status: row.active ? 'active' : 'inactive',
        pending_invite: pending
          ? {
              invite_id: pending.invite_id,
              sent_at: pending.sent_at.toISOString(),
              expires_at: pending.expires_at.toISOString(),
            }
          : null,
      }
    },

  }
}

export type AccessQueries = ReturnType<typeof accessQueries>
```

> `my-companies` is NOT here: it is session-authenticated, and the web session cookie only travels to
> `/v1/auth` (its `Path`). The query and route live in the auth module — Task 12.

- [ ] **Step 6: Write the routes and wire the module**

```ts
// apps/api/src/modules/access/routes.ts
import {
  commandResult,
  createInvite,
  memberDetail,
  memberQuery,
  membersQuery,
  membersResult,
  resendInvite,
  setMembershipStatus,
  setRoles,
} from '@coleta/contracts'
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { z } from 'zod'
import type { AccessQueries } from './queries'
import type { AccessService } from './service'

export interface AccessRoutesOptions {
  service: AccessService
  queries: AccessQueries
}

const notFound = z.object({ message: z.string() })

/**
 * Team management: admin-only and company-scoped, every route. The one cross-tenant read the module
 * used to be imagined with — `my-companies` — is session-authenticated and therefore lives under
 * `/v1/auth` (the session cookie's Path), in the auth module.
 */
export const accessRoutes: FastifyPluginAsyncZod<AccessRoutesOptions> = async (app, { service, queries }) => {
  const admin = [app.requireCompany, app.requireRole('admin')]

  app.post(
    '/create-invite',
    { preHandler: admin, schema: { body: createInvite, response: { 200: commandResult } } },
    (req) => service.createInvite(req.company_id, req.body),
  )

  app.post(
    '/resend-invite',
    { preHandler: admin, schema: { body: resendInvite, response: { 200: commandResult } } },
    (req) => service.resendInvite(req.company_id, req.body),
  )

  app.post(
    '/set-roles',
    { preHandler: admin, schema: { body: setRoles, response: { 200: commandResult } } },
    (req) => service.setRoles(req.company_id, req.body),
  )

  app.post(
    '/set-membership-status',
    { preHandler: admin, schema: { body: setMembershipStatus, response: { 200: commandResult } } },
    (req) => service.setMembershipStatus(req.company_id, req.body),
  )

  app.get(
    '/members',
    { preHandler: admin, schema: { querystring: membersQuery, response: { 200: membersResult } } },
    (req) => queries.members(req.company_id, req.query),
  )

  app.get(
    '/member',
    {
      preHandler: admin,
      schema: { querystring: memberQuery, response: { 200: memberDetail, 404: notFound } },
    },
    async (req, reply) => {
      const detail = await queries.member(req.company_id, req.query.membership_id)
      if (!detail) return reply.code(404).send({ message: 'member not found' })
      return detail
    },
  )
}
```

```ts
// apps/api/src/modules/access/index.ts
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import type { Tokens } from '../../auth/tokens'
import type { Db } from '../catalog/repository'
import type { MessagingPort } from '../messaging/port'
import { accessQueries } from './queries'
import { accessRoutes } from './routes'
import { createAccessService } from './service'

export interface AccessModuleOptions {
  db: Db
  tokens: Tokens
  /** Null in production until the provider slice lands — invites reject, nothing is logged. */
  messaging: MessagingPort | null
}

export const accessModule: FastifyPluginAsyncZod<AccessModuleOptions> = async (app, opts) => {
  const now = () => new Date()
  const service = createAccessService({
    db: opts.db,
    tokens: opts.tokens,
    messaging: opts.messaging,
    now,
  })
  await app.register(accessRoutes, { service, queries: accessQueries(opts.db, now) })
}
```

- [ ] **Step 7: Commit**

```bash
git add apps/api/src/modules/access
git commit -m "feat(api): add the access module — invites, roles, membership status, team roster"
```

---

### Task 14: Wire the server, and close the CSRF hole Fastify leaves open

**Depends on:** Tasks 11, 12, 13.

This is where the API stops refusing production. It is also where a real trap gets sprung: **Fastify registers a `text/plain` body parser by default**. `text/plain` is a CORS-"simple" content type — it does **not** trigger a preflight — so a cross-site `<form>` could post to a cookie-authenticated endpoint without CORS ever being consulted. The allowlist would never see it. ADR-0005's defence only holds if that parser is removed.

**Files:**
- Modify: `apps/api/src/server.ts`
- Modify: `apps/api/test/cors.test.ts`
- Modify: `apps/api/test/health.test.ts`
- Create: `apps/api/test/content-type.test.ts`

- [ ] **Step 1: Write the failing security test**

```ts
// apps/api/test/content-type.test.ts
import { describe, expect, it } from 'vitest'
import { buildApp } from '../src/server'

const SECRET = 'a-secret-long-enough-for-hs256-signing-0123456789'

/**
 * The CSRF defence rests on every request being preflighted, and a request is only preflighted when its
 * content type is NOT one of the three "simple" ones. Fastify ships a text/plain parser by default —
 * leaving it registered would let a cross-site <form> post to a cookie-authenticated endpoint without
 * the browser ever asking CORS for permission. See ADR-0005.
 */
describe('simple content types are refused', () => {
  // The routes must EXIST for a content-type rejection to be observable: Fastify parses the body
  // AFTER routing, so an app built without them answers 404 for every case below and the test
  // proves nothing. No handler ever runs (the parser or the schema rejects first), so the database
  // is never touched — an empty stub is enough.
  const app = buildApp({
    db: {} as never,
    authSecret: SECRET,
    cookieSecure: false,
    corsOrigins: ['http://localhost:5173'],
  })

  it('refuses text/plain', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/v1/auth/request-otp',
      headers: { 'content-type': 'text/plain' },
      payload: '{"id":"x"}',
    })
    expect(res.statusCode).toBe(415)
  })

  it('refuses application/x-www-form-urlencoded', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/v1/auth/request-otp',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      payload: 'id=x',
    })
    expect(res.statusCode).toBe(415)
  })

  it('refuses multipart/form-data', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/v1/auth/request-otp',
      headers: { 'content-type': 'multipart/form-data; boundary=x' },
      payload: '--x--',
    })
    expect(res.statusCode).toBe(415)
  })

  it('accepts application/json — the only content type this API speaks', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/v1/auth/request-otp',
      headers: { 'content-type': 'application/json' },
      payload: { id: 'not-a-uuid' },
    })
    // 400 from validation, NOT 415: the parser accepted it and the schema rejected it.
    expect(res.statusCode).toBe(400)
  })
})
```

- [ ] **Step 2: Update the CORS test — three surgical changes**

The existing `apps/api/test/cors.test.ts` needs exactly this:

**(a)** The `beforeAll` builds the app with the OLD signature (`devAuth`). Replace it:

```ts
// apps/api/test/cors.test.ts — the new beforeAll
beforeAll(async () => {
  app = buildApp({
    authSecret: 'a-secret-long-enough-for-hs256-signing-0123456789',
    cookieSecure: false,
    corsOrigins: [ALLOWED],
  })
  await app.ready()
})
```

**(b)** The `it.each(['GET','POST','PUT','PATCH','DELETE'])('permits %s...')` case dies: the SDK loses
`put`/`patch`/`delete` in Task 16, and the server allowlist shrinks to match. Replace it with:

```ts
it.each(['GET', 'POST'])('permits %s, which the SDK can issue', async (verb) => {
  const res = await app.inject({
    method: 'OPTIONS',
    url: '/v1/catalog/create-locality',
    headers: {
      origin: ALLOWED,
      'access-control-request-method': verb,
      'access-control-request-headers': 'content-type',
    },
  })
  expect(String(res.headers['access-control-allow-methods'])).toContain(verb)
})

it('does not advertise verbs no client sends — a smaller preflight surface', async () => {
  const res = await app.inject({
    method: 'OPTIONS',
    url: '/v1/catalog/create-locality',
    headers: {
      origin: ALLOWED,
      'access-control-request-method': 'PUT',
      'access-control-request-headers': 'content-type',
    },
  })
  expect(String(res.headers['access-control-allow-methods'])).not.toContain('PUT')
})
```

**(c)** ADD these two cases (there is no credentials assertion today — this is where ADR-0005's
"CORS becomes credentials: true" materialises):

```ts
it('allows credentials, because the web authenticates with an httpOnly cookie', async () => {
  const res = await app.inject({
    method: 'OPTIONS',
    url: '/v1/auth/confirm-otp',
    headers: {
      origin: 'http://localhost:5173',
      'access-control-request-method': 'POST',
      'access-control-request-headers': 'content-type',
    },
  })
  expect(res.headers['access-control-allow-credentials']).toBe('true')
})

it('never answers a preflight from an origin outside the allowlist', async () => {
  const res = await app.inject({
    method: 'OPTIONS',
    url: '/v1/auth/confirm-otp',
    headers: {
      origin: 'https://evil.example.com',
      'access-control-request-method': 'POST',
    },
  })
  expect(res.headers['access-control-allow-origin']).toBeUndefined()
})
```

- [ ] **Step 3: Run the tests to verify they fail**

Run: `pnpm --filter @coleta/api test content-type cors`
Expected: FAIL — `text/plain` currently returns 400 (parsed, then rejected by the schema) instead of 415, and `access-control-allow-credentials` is absent.

- [ ] **Step 4: Rewrite `buildApp` and `start`**

```ts
// apps/api/src/server.ts
import { fileURLToPath } from 'node:url'
import cookie from '@fastify/cookie'
import cors from '@fastify/cors'
import Fastify from 'fastify'
import {
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod'
import { createTokens } from './auth/tokens'
import { loadConfig } from './config'
import { createDb } from './db/client'
import { accessModule } from './modules/access'
import { authModule } from './modules/auth'
import { catalogPlugin } from './modules/catalog'
import type { Db } from './modules/catalog/repository'
import { createDevMessaging } from './modules/messaging/dev-stub'
import type { MessagingPort } from './modules/messaging/port'
import { authPlugin } from './plugins/auth'

/**
 * Builds the app from values passed in — it never reads the environment, so tests can construct any
 * configuration without touching process.env (see CLAUDE.md).
 */
export function buildApp(opts: {
  db?: Db
  authSecret: string
  cookieSecure: boolean
  corsOrigins?: string[]
  /**
   * Omitted/null means "no way to reach a phone": request-otp and create-invite answer
   * rejected('messaging_unavailable') and no code is generated or logged. `start()` wires the dev
   * stub outside production and NOTHING in production — the OTP-in-the-log stub must not exist
   * there (ADR-0006).
   */
  messaging?: MessagingPort | null
  /** Hops to trust for X-Forwarded-For. False unless the deployment is behind a known proxy. */
  trustProxy?: boolean
}) {
  const app = Fastify({ logger: false, trustProxy: opts.trustProxy ?? false }).withTypeProvider<ZodTypeProvider>()
  app.setValidatorCompiler(validatorCompiler)
  app.setSerializerCompiler(serializerCompiler)

  /**
   * SECURITY, not tidiness. Fastify registers a text/plain parser by default, and text/plain is one of
   * the three CORS-"simple" content types — a request carrying it is NOT preflighted, so a cross-site
   * <form> could reach a cookie-authenticated endpoint without the browser ever consulting the CORS
   * allowlist. Removing the parser makes such a request a 415 before it reaches a handler, which is what
   * keeps the preflight the real gate. application/x-www-form-urlencoded and multipart have no parser to
   * begin with. See ADR-0005.
   */
  app.removeContentTypeParser('text/plain')

  // Registered first so a preflight is answered before anything else runs. The browser sends neither
  // Authorization nor the cookie on a preflight, which is exactly why CORS must not sit behind auth.
  app.register(cors, {
    // An explicit allowlist, never '*' — and with credentials on, the browser would refuse '*' anyway.
    origin: opts.corsOrigins ?? [],
    methods: ['GET', 'POST', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Client-Type'],
    // The web authenticates with an httpOnly cookie, so the browser must be told it may attach it.
    credentials: true,
    maxAge: 86_400,
  })
  app.register(cookie)

  app.get('/health', async () => ({ status: 'ok' }))

  // Everything below needs a database: a health-only app stays db-free.
  if (opts.db) {
    const tokens = createTokens(opts.authSecret)
    const messaging = opts.messaging ?? null

    app.register(authPlugin, { db: opts.db, tokens })
    app.register(authModule, {
      prefix: '/v1/auth',
      db: opts.db,
      tokens,
      messaging,
      cookieSecure: opts.cookieSecure,
    })
    app.register(accessModule, { prefix: '/v1/access', db: opts.db, tokens, messaging })
    app.register(catalogPlugin, { prefix: '/v1/catalog', db: opts.db })
  }
  return app
}

// A top-level script: it reads the config once and passes the values down.
export async function start() {
  const config = loadConfig()
  const { db } = createDb(config.database)
  const app = buildApp({
    db,
    authSecret: config.auth.tokenSecret,
    cookieSecure: config.auth.cookieSecure,
    corsOrigins: config.server.corsOrigins,
    trustProxy: config.server.trustProxy,
    // The dev stub writes OTP codes to the log — anyone reading aggregated logs could sign in as
    // anyone, so it is wired ONLY outside production. In production messaging stays null until the
    // provider slice lands: the API boots, and login answers messaging_unavailable (ADR-0006).
    messaging: config.server.isProduction ? null : createDevMessaging((msg) => console.log(msg)),
  })
  await app.listen({ port: config.server.port, host: '0.0.0.0' })
  // eslint-disable-next-line no-console
  console.log(`api listening on :${config.server.port}`)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  start().catch((err) => {
    console.error(err)
    process.exit(1)
  })
}
```

Note what is **gone**: the `devAuth` option, the `/dev/context` route, and the `throw` that refused to boot in production. That `throw` existed because there was no authentication strategy. There is one now — and the same "by construction" posture moved to messaging: production gets `messaging: null`, so the API boots and serves, but `request-otp` answers `rejected('messaging_unavailable')` and no OTP code is ever generated or written to a log. A production login becomes possible the day the provider slice replaces that null with a port, and no caller changes.

- [ ] **Step 5: Fix `health.test.ts`**

It asserts dev-auth injection, which no longer exists. Reduce it to what it can still claim:

```ts
// apps/api/test/health.test.ts
import { describe, expect, it } from 'vitest'
import { buildApp } from '../src/server'

describe('health', () => {
  it('answers without a database', async () => {
    const app = buildApp({
      authSecret: 'a-secret-long-enough-for-hs256-signing-0123456789',
      cookieSecure: false,
    })
    const res = await app.inject({ method: 'GET', url: '/health' })
    expect(res.statusCode).toBe(200)
    expect(res.json()).toEqual({ status: 'ok' })
  })

  it('exposes no /dev/context — dev-auth is gone', async () => {
    const app = buildApp({
      authSecret: 'a-secret-long-enough-for-hs256-signing-0123456789',
      cookieSecure: false,
    })
    const res = await app.inject({ method: 'GET', url: '/dev/context' })
    expect(res.statusCode).toBe(404)
  })
})
```

- [ ] **Step 6: Run the wired-server tests**

Run: `pnpm --filter @coleta/api test content-type cors health`
Expected: PASS. Also run `pnpm --filter @coleta/api test auth-plugin`: its `requireSession` cases (the
`/v1/auth/my-companies` ones) go green now; its `requireCompany` and tenant-isolation cases stay RED —
they hit `/v1/catalog/*`, which is only guarded in Task 14b. `routes.test.ts` also still fails (it
builds the app with the old `devAuth` signature) — Task 14b fixes it. Both are expected here.

- [ ] **Step 7: Commit**

```bash
git add apps/api/src/server.ts apps/api/test/cors.test.ts apps/api/test/health.test.ts apps/api/test/content-type.test.ts
git commit -m "feat(api): wire real auth into the server; the API can boot in production"
```

---

### Task 14b: Guard the catalog routes

**Depends on:** Task 14. (Split from it so no task exceeds five files.)

The catalog was written under dev-auth: `req.company_id` used to be injected by a plugin that no longer
exists. Every route now declares its guard — and `auth-plugin.test.ts` (red since Task 11 on its
catalog cases) is the acceptance test.

**Files:**
- Modify: `apps/api/src/modules/catalog/routes.ts`
- Modify: `apps/api/test/routes.test.ts`

- [ ] **Step 1: Guard the routes**

```ts
// apps/api/src/modules/catalog/routes.ts — add a preHandler to every route.
// Commands are admin-only; queries are open to ANY active member, because the driver reads the catalog.
export const catalogRoutes: FastifyPluginAsyncZod<CatalogRoutesOptions> = async (app, opts) => {
  const { service, queries } = opts
  const admin = [app.requireCompany, app.requireRole('admin')]
  const member = app.requireCompany

  app.post(
    '/create-producer',
    { preHandler: admin, schema: { body: createProducer, response: { 200: commandResult } } },
    (req) => service.createProducer(req.company_id, req.body),
  )
  // ...the same `preHandler: admin` on every other POST,
  // and `preHandler: member` on every GET. The handler bodies do not change:
  // req.company_id now comes from the access token instead of dev-auth.
}
```

- [ ] **Step 2: Fix the catalog route tests**

`apps/api/test/routes.test.ts` builds the app with the old `devAuth` signature and sends no
credentials. In its `beforeAll`: build with the new signature (mirroring `auth-plugin.test.ts` —
`buildApp({ db, authSecret: SECRET, cookieSecure: false, corsOrigins: [...] })`), seed a user +
membership + session exactly as that file does, mint an access token with
`createTokens(SECRET).signAccessToken(...)`, and send
`headers: { authorization: \`Bearer ${accessToken}\` }` on every inject.

- [ ] **Step 3: Run the whole API suite**

Run: `pnpm --filter @coleta/api test`
Expected: PASS — including `auth-plugin.test.ts` in full (red since Task 11) and `routes.test.ts`.

- [ ] **Step 4: Purge dev-auth from the READMEs**

`README.md` (repo root) and `apps/api/README.md` still describe dev-auth and `DEV_COMPANY_ID`.
Remove those passages; where the API README explains how to call the API locally, describe the real
flow in one paragraph (seed → request-otp → code in the dev log → confirm-otp → issue-access-token).
Documentation is part of the task.

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/modules/catalog/routes.ts apps/api/test/routes.test.ts README.md apps/api/README.md
git commit -m "feat(api): guard the catalog routes with requireCompany and requireRole"
```

---

### Task 15: The bootstrap seed

**Depends on:** Task 14b.

Without this, nobody can get into the freshly-migrated system: there is no company and no admin, and `create-invite` requires an admin.

**Files:**
- Create: `apps/api/src/db/seed.ts`
- Modify: `apps/api/package.json` (the `seed` script)
- Modify: `biome.json` (allow `seed.ts` to call `loadConfig`)
- Modify: `CLAUDE.md` (the config table)

- [ ] **Step 1: Write the seed**

```ts
// apps/api/src/db/seed.ts
import { phone as phoneSchema } from '@coleta/contracts'
import { and, eq } from 'drizzle-orm'
import { loadConfig } from '../config'
import { newUuidV7 } from '../lib/ids'
import { companies, memberships, users } from '../modules/identity/schema'
import { createDb } from './client'

/**
 * Bootstraps the first company and its first admin. Until the super-admin console exists, this IS company
 * creation — the spec says so, and `access/create-invite` needs an admin to already be there, so the very
 * first one cannot be invited.
 *
 * A top-level script, so it may call loadConfig (see the table in CLAUDE.md).
 *
 * Idempotent, FULLY: running it twice with the same phone creates neither a second user nor a second
 * company — if the user already administers a company of that name, the seed says so and exits. The
 * phone goes through the CONTRACT schema, because a seeded phone that differs by one leading zero from
 * what the admin later types into the login screen is an admin who cannot enter their own company.
 *
 * Usage: pnpm --filter @coleta/api seed "Laticínio Boa Vista" +55 11987654321 "Ana Souza"
 */
async function seed() {
  const [companyName, countryCode, rawNumber, adminName] = process.argv.slice(2)
  if (!companyName || !countryCode || !rawNumber || !adminName) {
    throw new Error('usage: seed "<company>" <+country> <number> "<admin name>"')
  }
  // Same normalisation as every client: the login lookup is by exact text.
  const phone = phoneSchema.parse({ country_code: countryCode, number: rawNumber })

  const config = loadConfig()
  const { db, close } = createDb(config.database)
  const now = new Date()

  try {
    const [existingUser] = await db
      .select()
      .from(users)
      .where(
        and(
          eq(users.phoneCountryCode, phone.country_code),
          eq(users.phoneNumber, phone.number),
        ),
      )
      .limit(1)

    const userId = existingUser?.id ?? newUuidV7(now)
    if (!existingUser) {
      await db.insert(users).values({
        id: userId,
        name: adminName,
        phoneCountryCode: phone.country_code,
        phoneNumber: phone.number,
      })
    }

    // Re-running must not mint a second company: an existing membership in a company of this name
    // means the bootstrap already happened.
    const [alreadySeeded] = await db
      .select({ companyId: companies.id })
      .from(memberships)
      .innerJoin(companies, eq(companies.id, memberships.companyId))
      .where(and(eq(memberships.userId, userId), eq(companies.name, companyName)))
      .limit(1)
    if (alreadySeeded) {
      // eslint-disable-next-line no-console
      console.log(`already seeded: company ${alreadySeeded.companyId}, admin ${phone.country_code}${phone.number}`)
      return
    }

    const companyId = newUuidV7(now)
    await db.insert(companies).values({ id: companyId, name: companyName })
    await db.insert(memberships).values({
      id: newUuidV7(now),
      userId,
      companyId,
      roles: ['admin'],
    })

    // eslint-disable-next-line no-console
    console.log(`seeded company ${companyId} with admin ${phone.country_code}${phone.number}`)
  } finally {
    await close()
  }
}

seed().catch((err) => {
  console.error(err)
  process.exit(1)
})
```

- [ ] **Step 2: Add the script**

```json
// apps/api/package.json — in "scripts"
"seed": "tsx --env-file-if-exists=../../.env src/db/seed.ts"
```

- [ ] **Step 3: Allow it to read the config**

`biome.json`'s `overrides` list the files permitted to call `loadConfig` / read the environment. Add `apps/api/src/db/seed.ts` next to the existing `apps/api/src/server.ts` and `apps/api/src/db/migrate.ts` entries. This is a deliberate architectural decision, not a lint escape: the seed is a top-level script, exactly like the migration CLI.

- [ ] **Step 4: Update the config table in `CLAUDE.md`**

The table's `api` row lists who may call `loadConfig()`. It must now read:

```
| `api` | `src/config.ts` | `server`, `database`, `auth` | `start()` in `src/server.ts`, the migration CLI in `src/db/migrate.ts`, the seed CLI in `src/db/seed.ts` |
```

And the paragraph beginning **"dev-auth is not a production strategy…"** must be **deleted** — dev-auth no longer exists. Replace it with:

```markdown
**Authentication is real, and the API has a production mode.** Identity is a phone plus a 6-digit OTP;
a login opens an opaque, hashed, cross-company session (90 days, FIXED — after that, a new OTP), which
is exchanged at `auth/issue-access-token` for a short-lived JWT scoped to ONE company and its roles.
The database is consulted at that exchange, not on every request — so a revoked session cannot mint a
new access token, while an already-issued one dies within 15 minutes. Two Fastify guards enforce the
split: `requireSession` for cross-company endpoints (all mounted under `/v1/auth`, where the web
session cookie's `Path` reaches), `requireCompany` for company-scoped ones. In production, messaging is
deliberately absent until the provider slice lands: the API boots, and `request-otp` answers
`rejected('messaging_unavailable')` — the dev stub that logs OTP codes never runs there. See
[ADR-0004](docs/adr/0004-sessao-opaca-e-access-token-jwt.md),
[ADR-0005](docs/adr/0005-transporte-do-refresh-token-por-superficie.md) and
[ADR-0006](docs/adr/0006-mensageria-como-porta.md).

The first company and its first admin are created by `pnpm --filter @coleta/api seed` — until the
super-admin console exists, that script IS company creation, and the first admin cannot be invited
because inviting requires an admin.
```

- [ ] **Step 5: Prove the whole flow end to end, by hand**

```bash
docker compose up -d
pnpm --filter @coleta/api migrate
pnpm --filter @coleta/api seed "Laticínio Boa Vista" +55 11987654321 "Ana Souza"
pnpm --filter @coleta/api dev
```

In another terminal:

```bash
curl -s localhost:3000/v1/auth/request-otp -H 'content-type: application/json' \
  -d '{"id":"01890a5d-ac96-774b-bcce-b302099a8057","phone":{"country_code":"+55","number":"11987654321"}}'
```

Expected: `{"status":"accepted"}`, and the API log prints `[messaging:dev] key=otp:01890a5d-… template=otp to=+5511987654321 code=NNNNNN`. Use that code:

```bash
curl -s localhost:3000/v1/auth/confirm-otp -H 'content-type: application/json' -H 'x-client-type: native' \
  -d '{"id":"01890a5d-ac96-774b-bcce-b302099a8058","phone":{"country_code":"+55","number":"11987654321"},"code":"NNNNNN"}'
```

Expected: a `session_token` and one company. Exchange it, then read the catalog with the access token. **This is the moment the slice is real** — do not proceed to the SDK until this works.

- [ ] **Step 6: Commit**

```bash
git add apps/api/src/db/seed.ts apps/api/package.json biome.json CLAUDE.md
git commit -m "feat(api): add the bootstrap seed; document real auth in CLAUDE.md"
```

---

# Stage D — SDK

### Task 16: The token store and transparent refresh

**Depends on:** Tasks 4, 15.

`createSdk({ baseUrl, token })` freezes the token at construction. There are now two tokens; one expires every 15 minutes and the other changes when you switch company. The signature has to change.

The refresh lives **here**, not in the web app, because the app needs exactly the same behaviour — and the only thing that differs between the two surfaces is *where the token is kept*.

**Files:**
- Create: `packages/sdk/src/tokens.ts`
- Modify: `packages/sdk/src/http.ts`
- Modify: `packages/sdk/test/http.test.ts`

(`packages/sdk/src/index.ts` is untouched here — Task 17 rewrites it when the clients land.)

**Interfaces:**
- Produces: `interface TokenStore { getAccessToken(); setAccessToken(t); getSessionToken(); setSessionToken(t); getCompanyId(); setCompanyId(id) }`; `createMemoryTokenStore(): TokenStore`; `SdkConfig` becomes `{ baseUrl: string; tokens?: TokenStore; clientType?: 'web' | 'native'; onSessionDead?: () => void }`. Credential selection is BY PATH: requests under `/v1/auth` carry the session token, everything else the access token — mirroring the server's two guards.

- [ ] **Step 1: Write the failing test**

Rewrite `packages/sdk/test/http.test.ts`. The old file exercises `put`/`patch`/`delete` (removed in
this task — reduce any `BODY_METHODS` table to `post` and delete their cases) and constructs the SDK
with the old `{ token }` config. Keep the JSON/error-parsing cases, port their construction to
`{ baseUrl, tokens }`, and ADD:

```ts
// packages/sdk/test/http.test.ts — the new cases
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createHttp } from '../src/http'
import { createMemoryTokenStore } from '../src/tokens'
import { z } from 'zod'

const schema = z.object({ ok: z.boolean() })
const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

describe('credentials', () => {
  beforeEach(() => vi.restoreAllMocks())

  it('sends cookies — the web authenticates with an httpOnly session cookie', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(jsonResponse({ ok: true }))
    const http = createHttp({ baseUrl: 'http://api.test', tokens: createMemoryTokenStore() })

    await http.get('/v1/thing', undefined, schema)

    expect(fetchSpy.mock.calls[0][1]).toMatchObject({ credentials: 'include' })
  })

  it('declares the client type so the API knows where to put the refresh token', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(jsonResponse({ ok: true }))
    const http = createHttp({
      baseUrl: 'http://api.test',
      tokens: createMemoryTokenStore(),
      clientType: 'native',
    })

    await http.get('/v1/thing', undefined, schema)

    const headers = fetchSpy.mock.calls[0][1]?.headers as Record<string, string>
    expect(headers['x-client-type']).toBe('native')
  })
})

describe('transparent refresh', () => {
  beforeEach(() => vi.restoreAllMocks())

  it('refreshes on a 401 and retries the request exactly once', async () => {
    const tokens = createMemoryTokenStore()
    tokens.setAccessToken('stale')
    tokens.setCompanyId('01890a5d-ac96-774b-bcce-b302099a8001')

    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(jsonResponse({ message: 'expired' }, 401))
      .mockResolvedValueOnce(
        jsonResponse({
          access_token: 'fresh',
          expires_in: 900,
          company_id: '01890a5d-ac96-774b-bcce-b302099a8001',
          roles: ['admin'],
        }),
      )
      .mockResolvedValueOnce(jsonResponse({ ok: true }))

    const http = createHttp({ baseUrl: 'http://api.test', tokens })
    const result = await http.get('/v1/catalog/localities', undefined, schema)

    expect(result).toEqual({ ok: true })
    expect(fetchSpy).toHaveBeenCalledTimes(3)
    expect(fetchSpy.mock.calls[1][0]).toContain('/v1/auth/issue-access-token')
    expect(tokens.getAccessToken()).toBe('fresh')

    const retryHeaders = fetchSpy.mock.calls[2][1]?.headers as Record<string, string>
    expect(retryHeaders.authorization).toBe('Bearer fresh')
  })

  it('gives up when the refresh itself fails — the session is dead', async () => {
    const tokens = createMemoryTokenStore()
    tokens.setAccessToken('stale')
    tokens.setCompanyId('01890a5d-ac96-774b-bcce-b302099a8001')

    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(jsonResponse({ message: 'expired' }, 401))
      .mockResolvedValueOnce(jsonResponse({ message: 'no session' }, 401))

    const http = createHttp({ baseUrl: 'http://api.test', tokens })

    await expect(http.get('/v1/catalog/localities', undefined, schema)).rejects.toMatchObject({
      status: 401,
    })
    expect(tokens.getAccessToken()).toBeUndefined()
  })

  it('does not try to refresh when there is no company to refresh into', async () => {
    const tokens = createMemoryTokenStore()
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(jsonResponse({ message: 'unauthenticated' }, 401))

    const http = createHttp({ baseUrl: 'http://api.test', tokens })

    await expect(http.get('/v1/catalog/localities', undefined, schema)).rejects.toMatchObject({
      status: 401,
    })
    expect(fetchSpy).toHaveBeenCalledTimes(1)
  })

  it('never refreshes a 401 that came FROM the refresh endpoint — that would recurse', async () => {
    const tokens = createMemoryTokenStore()
    tokens.setCompanyId('01890a5d-ac96-774b-bcce-b302099a8001')
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(jsonResponse({ message: 'no session' }, 401))

    const http = createHttp({ baseUrl: 'http://api.test', tokens })

    await expect(
      http.post('/v1/auth/issue-access-token', {}, schema),
    ).rejects.toMatchObject({ status: 401 })
    expect(fetchSpy).toHaveBeenCalledTimes(1)
  })

  it('authenticates the refresh with the SESSION token — never the expired access token', async () => {
    // On native there is no cookie: if the refresh carried the (expired) access token, requireSession
    // would hash a JWT, find no session row, and the user would be bounced once every 15 minutes.
    const tokens = createMemoryTokenStore()
    tokens.setAccessToken('stale')
    tokens.setSessionToken('opaque-session')
    tokens.setCompanyId('01890a5d-ac96-774b-bcce-b302099a8001')

    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(jsonResponse({ message: 'expired' }, 401))
      .mockResolvedValueOnce(
        jsonResponse({
          access_token: 'fresh',
          expires_in: 900,
          company_id: '01890a5d-ac96-774b-bcce-b302099a8001',
          roles: ['admin'],
        }),
      )
      .mockResolvedValueOnce(jsonResponse({ ok: true }))

    const http = createHttp({ baseUrl: 'http://api.test', tokens, clientType: 'native' })
    await http.get('/v1/catalog/localities', undefined, schema)

    const refreshHeaders = fetchSpy.mock.calls[1][1]?.headers as Record<string, string>
    expect(refreshHeaders.authorization).toBe('Bearer opaque-session')
  })

  it('coalesces concurrent refreshes — many 401s, ONE issue-access-token call', async () => {
    const tokens = createMemoryTokenStore()
    tokens.setAccessToken('stale')
    tokens.setCompanyId('01890a5d-ac96-774b-bcce-b302099a8001')

    let refreshCalls = 0
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      if (String(url).includes('/v1/auth/issue-access-token')) {
        refreshCalls++
        return jsonResponse({
          access_token: 'fresh',
          expires_in: 900,
          company_id: '01890a5d-ac96-774b-bcce-b302099a8001',
          roles: ['admin'],
        })
      }
      const headers = init?.headers as Record<string, string>
      return headers.authorization === 'Bearer fresh'
        ? jsonResponse({ ok: true })
        : jsonResponse({ message: 'expired' }, 401)
    })

    const http = createHttp({ baseUrl: 'http://api.test', tokens })
    await Promise.all([
      http.get('/v1/catalog/localities', undefined, schema),
      http.get('/v1/catalog/producers', undefined, schema),
      http.get('/v1/access/members', undefined, schema),
    ])

    expect(refreshCalls).toBe(1)
  })

  it('discards a refresh that raced a company switch — a stale token must not cross tenants', async () => {
    const tokens = createMemoryTokenStore()
    tokens.setAccessToken('stale')
    tokens.setCompanyId('01890a5d-ac96-774b-bcce-b302099a8001')

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      if (String(url).includes('/v1/auth/issue-access-token')) {
        // The user switched company while this refresh was in flight.
        tokens.setCompanyId('01890a5d-ac96-774b-bcce-b302099a8002')
        return jsonResponse({
          access_token: 'token-for-the-OLD-company',
          expires_in: 900,
          company_id: '01890a5d-ac96-774b-bcce-b302099a8001',
          roles: ['admin'],
        })
      }
      return jsonResponse({ message: 'expired' }, 401)
    })

    const http = createHttp({ baseUrl: 'http://api.test', tokens })
    await expect(http.get('/v1/catalog/localities', undefined, schema)).rejects.toMatchObject({
      status: 401,
    })
    // Accepting it would silently render company A's data inside company B's UI.
    expect(tokens.getAccessToken()).not.toBe('token-for-the-OLD-company')
  })

  it('signals session death exactly when the refresh itself is refused', async () => {
    const tokens = createMemoryTokenStore()
    tokens.setAccessToken('stale')
    tokens.setCompanyId('01890a5d-ac96-774b-bcce-b302099a8001')
    const onSessionDead = vi.fn()

    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(jsonResponse({ message: 'expired' }, 401))
      .mockResolvedValueOnce(jsonResponse({ message: 'no session' }, 401))

    const http = createHttp({ baseUrl: 'http://api.test', tokens, onSessionDead })
    await expect(http.get('/v1/catalog/localities', undefined, schema)).rejects.toMatchObject({
      status: 401,
    })

    expect(onSessionDead).toHaveBeenCalledTimes(1)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @coleta/sdk test`
Expected: FAIL — cannot resolve `../src/tokens`.

- [ ] **Step 3: Write the token store**

```ts
// packages/sdk/src/tokens.ts
/**
 * Where the two credentials live. This is the ONLY thing that differs between the surfaces:
 *
 * - Admin Web: the access token sits in RAM and NOTHING is persisted. The refresh token is an httpOnly
 *   cookie the browser attaches by itself — which is exactly why `getSessionToken()` returns undefined
 *   there. JavaScript cannot read it, and that is the point (ADR-0005).
 * - App: the access token sits in RAM; the refresh token comes from expo-secure-store (Keychain /
 *   Keystore) and rides in the Authorization header.
 *
 * `companyId` is here because a refresh IS a company-scoped operation: to mint a new access token you
 * must say which company it is for. It is the last company the user chose.
 */
export interface TokenStore {
  getAccessToken(): string | undefined
  setAccessToken(token: string | undefined): void
  /** undefined on the web: the cookie is invisible to JavaScript, and the browser sends it for us. */
  getSessionToken(): string | undefined
  setSessionToken(token: string | undefined): void
  getCompanyId(): string | undefined
  setCompanyId(companyId: string | undefined): void
}

/** RAM only. The web uses this as-is; the app wraps it to persist the session token. */
export function createMemoryTokenStore(): TokenStore {
  let accessToken: string | undefined
  let sessionToken: string | undefined
  let companyId: string | undefined

  return {
    getAccessToken: () => accessToken,
    setAccessToken: (t) => {
      accessToken = t
    },
    getSessionToken: () => sessionToken,
    setSessionToken: (t) => {
      sessionToken = t
    },
    getCompanyId: () => companyId,
    setCompanyId: (id) => {
      companyId = id
    },
  }
}
```

- [ ] **Step 4: Rewrite the HTTP layer**

```ts
// packages/sdk/src/http.ts
import type { z } from 'zod'
import { createMemoryTokenStore, type TokenStore } from './tokens'

export interface SdkConfig {
  baseUrl: string
  tokens?: TokenStore
  /** 'web' gets the refresh token as an httpOnly cookie; 'native' gets it in the body. Defaults to web. */
  clientType?: 'web' | 'native'
  /**
   * Fired exactly when a refresh is REFUSED by the server (401 from issue-access-token): the session
   * is dead and no retry will fix it. The app uses this to fall back to the login screen — without it,
   * a session that dies mid-use leaves the UI "signed in" over queries that all fail.
   */
  onSessionDead?: () => void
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
  tokens: TokenStore
}

const REFRESH_PATH = '/v1/auth/issue-access-token'

/** A UUIDv7 for the refresh command's idempotency key. Good enough without pulling in a dependency. */
const uuidV7 = (): string => {
  const bytes = new Uint8Array(16)
  crypto.getRandomValues(bytes)
  const ts = BigInt(Date.now())
  for (let i = 0; i < 6; i++) bytes[i] = Number((ts >> BigInt(8 * (5 - i))) & 0xffn)
  bytes[6] = (bytes[6] & 0x0f) | 0x70
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

export function createHttp(config: SdkConfig): Http {
  const tokens = config.tokens ?? createMemoryTokenStore()
  const clientType = config.clientType ?? 'web'

  /**
   * The credential is selected BY PATH, mirroring the server's two guards: routes under /v1/auth are
   * session-authenticated; everything else wants the access token. `access ?? session` would be a bug —
   * an EXPIRED access token in the store would outrank the perfectly valid session on native, and the
   * refresh itself would 401 forever.
   */
  const headers = (path: string): Record<string, string> => {
    const bearer = path.startsWith('/v1/auth')
      ? tokens.getSessionToken() // undefined on the web — the httpOnly cookie rides along instead
      : tokens.getAccessToken()
    return {
      'content-type': 'application/json',
      'x-client-type': clientType,
      ...(bearer ? { authorization: `Bearer ${bearer}` } : {}),
    }
  }

  const toQueryString = (query: Record<string, unknown> | undefined): string => {
    if (!query) return ''
    const entries = Object.entries(query).filter(([, v]) => v !== undefined)
    if (entries.length === 0) return ''
    const sp = new URLSearchParams()
    for (const [k, v] of entries) sp.set(k, String(v))
    return `?${sp.toString()}`
  }

  /**
   * Mint a new access token from the session. Returns false when there is nothing to refresh INTO or the
   * session itself is dead — in which case the caller lets the original 401 through and the app sends the
   * user back to the login screen.
   */
  async function doRefresh(): Promise<boolean> {
    const companyId = tokens.getCompanyId()
    if (!companyId) return false

    const res = await fetch(`${config.baseUrl}${REFRESH_PATH}`, {
      method: 'POST',
      headers: headers(REFRESH_PATH), // the SESSION credential — see headers()
      credentials: 'include',
      body: JSON.stringify({ id: uuidV7(), company_id: companyId }),
    })
    if (res.status === 401) {
      // The server refused the SESSION itself. No retry will fix this; the app must re-login.
      tokens.setAccessToken(undefined)
      config.onSessionDead?.()
      return false
    }
    if (!res.ok) {
      tokens.setAccessToken(undefined)
      return false
    }
    const body = (await res.json()) as { access_token?: string }
    if (!body.access_token) {
      tokens.setAccessToken(undefined)
      return false
    }
    // The user may have switched company while this refresh was in flight. A token minted for the OLD
    // company must be discarded, or every subsequent query would silently render another tenant's data
    // under the new company's UI.
    if (tokens.getCompanyId() !== companyId) return false
    tokens.setAccessToken(body.access_token)
    return true
  }

  /**
   * Single-flight: N concurrent 401s (a page full of queries expiring together) must produce ONE
   * issue-access-token call that everyone awaits, not N parallel mints.
   */
  let refreshInFlight: Promise<boolean> | null = null
  function refresh(): Promise<boolean> {
    refreshInFlight ??= doRefresh().finally(() => {
      refreshInFlight = null
    })
    return refreshInFlight
  }

  /**
   * ONE request path. On a 401 it refreshes once and replays — the access token is short-lived by design,
   * so an expiry mid-session is the normal case, not an error the user should ever see.
   *
   * The refresh endpoint is excluded, or a dead session would recurse forever.
   */
  async function send(path: string, init: RequestInit, retry = true): Promise<Response> {
    const res = await fetch(`${config.baseUrl}${path}`, {
      ...init,
      headers: headers(path),
      credentials: 'include',
    })
    if (res.status === 401 && retry && path !== REFRESH_PATH && (await refresh())) {
      return send(path, init, false)
    }
    return res
  }

  async function parse<T>(res: Response, schema: z.ZodType<T>): Promise<T> {
    const json = await res.json().catch(() => null)
    if (!res.ok) throw new SdkError(res.status, json)
    return schema.parse(json)
  }

  return {
    tokens,
    async get(path, query, responseSchema) {
      const res = await send(`${path}${toQueryString(query)}`, { method: 'GET' })
      return parse(res, responseSchema)
    },
    async post(path, body, responseSchema) {
      const res = await send(path, { method: 'POST', body: JSON.stringify(body) })
      return parse(res, responseSchema)
    },
  }
}
```

> **Note:** `put`, `patch` and `delete` are removed. No client method ever used them, the API has no such
> route, and keeping them meant the CORS `methods` allowlist had to permit verbs nothing sends. YAGNI.

- [ ] **Step 5: Run the tests**

Run: `pnpm --filter @coleta/sdk test`
Expected: PASS — the refresh cases green; the catalog client tests still pass because `get`/`post` keep their signatures.

- [ ] **Step 6: Commit**

```bash
git add packages/sdk/src/tokens.ts packages/sdk/src/http.ts packages/sdk/test/http.test.ts
git commit -m "feat(sdk): add the token store and transparent refresh-on-401"
```

---

### Task 17: The `auth` and `access` clients

**Depends on:** Tasks 4, 5, 16.

**Files:**
- Create: `packages/sdk/src/auth.ts`
- Create: `packages/sdk/src/access.ts`
- Modify: `packages/sdk/src/index.ts`
- Create: `packages/sdk/test/auth.test.ts`

**Interfaces:**
- Produces: `createSdk(config)` returns `{ catalog, auth, access, tokens }`. `sdk.auth` = `{ requestOtp, confirmOtp, issueAccessToken, endSession, profile, myCompanies }`; `sdk.access` = `{ createInvite, resendInvite, setRoles, setMembershipStatus, members, member }`. (`myCompanies` is an AUTH method: session-authenticated, served from `/v1/auth/my-companies`.)

- [ ] **Step 1: Write the failing test**

```ts
// packages/sdk/test/auth.test.ts
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createSdk } from '../src'

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

const ID = '01890a5d-ac96-774b-bcce-b302099a8057'
const PHONE = { country_code: '+55', number: '11987654321' }

describe('sdk.auth', () => {
  beforeEach(() => vi.restoreAllMocks())

  it('posts request-otp to the right path', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(jsonResponse({ status: 'accepted' }))
    const sdk = createSdk({ baseUrl: 'http://api.test' })

    await sdk.auth.requestOtp({ id: ID, phone: PHONE })

    expect(fetchSpy.mock.calls[0][0]).toBe('http://api.test/v1/auth/request-otp')
  })

  it('validates the input locally before it reaches the network', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    const sdk = createSdk({ baseUrl: 'http://api.test' })

    // A 5-digit code cannot be right, and there is no reason to spend a round trip discovering that.
    await expect(sdk.auth.confirmOtp({ id: ID, phone: PHONE, code: '12345' })).rejects.toThrow()
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('stores the access token and the company after issuing a token', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      jsonResponse({ access_token: 'fresh', expires_in: 900, company_id: ID, roles: ['admin'] }),
    )
    const sdk = createSdk({ baseUrl: 'http://api.test' })

    await sdk.auth.issueAccessToken({ id: ID, company_id: ID })

    expect(sdk.tokens.getAccessToken()).toBe('fresh')
    expect(sdk.tokens.getCompanyId()).toBe(ID)
  })

  it('stores the session token when the API returns one (native)', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      jsonResponse({ session_token: 'opaque', companies: [] }),
    )
    const sdk = createSdk({ baseUrl: 'http://api.test', clientType: 'native' })

    await sdk.auth.confirmOtp({ id: ID, phone: PHONE, code: '123456' })

    expect(sdk.tokens.getSessionToken()).toBe('opaque')
  })

  it('stores no session token on the web — there is none in the body, only a cookie', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(jsonResponse({ companies: [] }))
    const sdk = createSdk({ baseUrl: 'http://api.test' })

    await sdk.auth.confirmOtp({ id: ID, phone: PHONE, code: '123456' })

    expect(sdk.tokens.getSessionToken()).toBeUndefined()
  })

  it('clears both tokens on end-session', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(jsonResponse({ status: 'accepted' }))
    const sdk = createSdk({ baseUrl: 'http://api.test' })
    sdk.tokens.setAccessToken('a')
    sdk.tokens.setSessionToken('s')

    await sdk.auth.endSession({ id: ID, scope: 'current' })

    expect(sdk.tokens.getAccessToken()).toBeUndefined()
    expect(sdk.tokens.getSessionToken()).toBeUndefined()
  })

  it('clears the tokens even when end-session fails on the wire — logout must never be refused', async () => {
    // Another tab may have revoked the session first (the server answers 401), or the network may be
    // down. Locally, the user asked to leave: the client-side state is dropped no matter what.
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(jsonResponse({ message: 'no session' }, 401))
    const sdk = createSdk({ baseUrl: 'http://api.test' })
    sdk.tokens.setAccessToken('a')
    sdk.tokens.setSessionToken('s')

    await expect(sdk.auth.endSession({ id: ID, scope: 'current' })).rejects.toMatchObject({
      status: 401,
    })

    expect(sdk.tokens.getAccessToken()).toBeUndefined()
    expect(sdk.tokens.getSessionToken()).toBeUndefined()
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @coleta/sdk test auth`
Expected: FAIL — `sdk.auth` is undefined.

- [ ] **Step 3: Write the auth client**

```ts
// packages/sdk/src/auth.ts
import {
  accessTokenResult,
  type ConfirmOtp,
  confirmOtp,
  confirmOtpResult,
  type EndSession,
  endSession,
  type IssueAccessToken,
  issueAccessToken,
  myCompaniesResult,
  profileResult,
  type RequestOtp,
  requestOtp,
} from '@coleta/contracts'
import { z } from 'zod'
import type { Http } from './http'

const commandOutcome = z.union([
  z.object({ status: z.literal('accepted') }),
  z.object({ status: z.literal('rejected'), reason: z.string() }),
])

/**
 * The auth client owns the token store's lifecycle: it is the only place tokens are written, so no caller
 * ever has to remember to save one. Inputs are validated against the contract BEFORE the request goes
 * out — a five-digit code should not cost a round trip.
 */
export function createAuthClient(http: Http) {
  return {
    requestOtp: (cmd: RequestOtp) =>
      http.post('/v1/auth/request-otp', requestOtp.parse(cmd), commandOutcome),

    async confirmOtp(cmd: ConfirmOtp) {
      const result = await http.post(
        '/v1/auth/confirm-otp',
        confirmOtp.parse(cmd),
        z.union([confirmOtpResult, z.object({ status: z.literal('rejected'), reason: z.string() })]),
      )
      // Present only for native. On the web the refresh token came back as an httpOnly cookie and is,
      // by design, invisible here.
      if ('session_token' in result && result.session_token) {
        http.tokens.setSessionToken(result.session_token)
      }
      return result
    },

    async issueAccessToken(cmd: IssueAccessToken) {
      const result = await http.post(
        '/v1/auth/issue-access-token',
        issueAccessToken.parse(cmd),
        z.union([accessTokenResult, z.object({ status: z.literal('rejected'), reason: z.string() })]),
      )
      if ('access_token' in result) {
        http.tokens.setAccessToken(result.access_token)
        // Remembered so a later 401 knows which company to refresh back into.
        http.tokens.setCompanyId(result.company_id)
      }
      return result
    },

    async endSession(cmd: EndSession) {
      // finally, not then: the request may fail (network down, or another tab already revoked the
      // session and the server 401s). The user asked to leave — locally, they always do.
      try {
        return await http.post('/v1/auth/end-session', endSession.parse(cmd), commandOutcome)
      } finally {
        http.tokens.setAccessToken(undefined)
        http.tokens.setSessionToken(undefined)
        http.tokens.setCompanyId(undefined)
      }
    },

    profile: () => http.get('/v1/auth/profile', undefined, profileResult),

    /** Session-authenticated and cross-tenant — the Admin Web's entire silent refresh on boot. */
    myCompanies: () => http.get('/v1/auth/my-companies', undefined, myCompaniesResult),
  }
}
```

- [ ] **Step 4: Write the access client**

```ts
// packages/sdk/src/access.ts
import {
  commandResult,
  type CreateInvite,
  createInvite,
  memberDetail,
  type MembersQuery,
  membersQuery,
  membersResult,
  type ResendInvite,
  resendInvite,
  type SetMembershipStatus,
  setMembershipStatus,
  type SetRoles,
  setRoles,
} from '@coleta/contracts'
import type { Http } from './http'

export function createAccessClient(http: Http) {
  return {
    createInvite: (cmd: CreateInvite) =>
      http.post('/v1/access/create-invite', createInvite.parse(cmd), commandResult),
    resendInvite: (cmd: ResendInvite) =>
      http.post('/v1/access/resend-invite', resendInvite.parse(cmd), commandResult),
    setRoles: (cmd: SetRoles) => http.post('/v1/access/set-roles', setRoles.parse(cmd), commandResult),
    setMembershipStatus: (cmd: SetMembershipStatus) =>
      http.post(
        '/v1/access/set-membership-status',
        setMembershipStatus.parse(cmd),
        commandResult,
      ),

    members: (query: MembersQuery = {}) =>
      http.get('/v1/access/members', membersQuery.parse(query), membersResult),
    member: (membershipId: string) =>
      http.get('/v1/access/member', { membership_id: membershipId }, memberDetail),
  }
}
```

- [ ] **Step 5: Assemble the SDK**

```ts
// packages/sdk/src/index.ts
import { createAccessClient } from './access'
import { createAuthClient } from './auth'
import { createCatalogClient } from './catalog'
import { createHttp, type SdkConfig } from './http'

export function createSdk(config: SdkConfig) {
  const http = createHttp(config)
  return {
    catalog: createCatalogClient(http),
    auth: createAuthClient(http),
    access: createAccessClient(http),
    /** Exposed so the app can read the current company/roles and hand the session token to storage. */
    tokens: http.tokens,
  }
}
export type Sdk = ReturnType<typeof createSdk>
export type { SdkConfig } from './http'
export { SdkError } from './http'
export { createMemoryTokenStore, type TokenStore } from './tokens'
```

- [ ] **Step 6: Run the tests**

Run: `pnpm --filter @coleta/sdk test`
Expected: PASS — 7 new auth cases plus the existing catalog/http ones.

- [ ] **Step 7: Commit**

```bash
git add packages/sdk/src packages/sdk/test/auth.test.ts
git commit -m "feat(sdk): add the auth and access clients"
```

---

# Stage E — Clients

### Task 18: The web auth provider and login screen

**Depends on:** Task 17.

**Files:**
- Create: `apps/web/src/features/auth/AuthProvider.tsx`
- Create: `apps/web/src/features/auth/LoginPage.tsx`
- Create: `apps/web/src/features/auth/AuthProvider.test.tsx`
- Create: `apps/web/src/features/auth/LoginPage.test.tsx`
- Modify: `apps/web/src/providers/app.tsx`

**Interfaces:**
- Produces: `AuthProvider`; `useAuth(): { status, companies, company, roles, signIn, chooseCompany, signOut }` where `status` is `'loading' | 'signed-out' | 'choosing-company' | 'signed-in'`.

- [ ] **Step 1: Write the failing tests**

```tsx
// apps/web/src/features/auth/AuthProvider.test.tsx
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SdkProvider } from '../../providers/app'
import { AuthProvider, useAuth } from './AuthProvider'

const COMPANY = '01890a5d-ac96-774b-bcce-b302099a8001'
const OTHER = '01890a5d-ac96-774b-bcce-b302099a8002'

const TWO_COMPANIES = [
  { company_id: COMPANY, name: 'Boa Vista', roles: ['admin'], active: true },
  { company_id: OTHER, name: 'Rival', roles: ['driver'], active: true },
]

const fakeSdk = (over: Record<string, unknown> = {}) =>
  ({
    tokens: { getCompanyId: () => undefined, setCompanyId: vi.fn(), getAccessToken: () => undefined },
    auth: {
      // my-companies is an AUTH method: session-authenticated, mounted under /v1/auth.
      myCompanies: vi.fn().mockResolvedValue({ companies: [] }),
      issueAccessToken: vi.fn(),
      endSession: vi.fn().mockResolvedValue({ status: 'accepted' }),
      ...(over.auth as object),
    },
    access: {},
  }) as never

function Probe() {
  const { status, companies } = useAuth()
  return (
    <div>
      <span data-testid="status">{status}</span>
      <span data-testid="count">{companies.length}</span>
    </div>
  )
}

const renderWith = (sdk: never) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <SdkProvider sdk={sdk}>
        <AuthProvider>
          <Probe />
        </AuthProvider>
      </SdkProvider>
    </QueryClientProvider>,
  )

describe('AuthProvider', () => {
  beforeEach(() => localStorage.clear())

  it('silently refreshes on boot: the cookie survives a reload even though the access token does not', async () => {
    const sdk = fakeSdk({
      auth: {
        myCompanies: vi
          .fn()
          .mockResolvedValue({ companies: [{ company_id: COMPANY, name: 'Boa Vista', roles: ['admin'], active: true }] }),
        issueAccessToken: vi
          .fn()
          .mockResolvedValue({ access_token: 'fresh', expires_in: 900, company_id: COMPANY, roles: ['admin'] }),
      },
    })

    renderWith(sdk)

    // One company: it is picked automatically. Emission is still explicit — the SDK calls the endpoint.
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('signed-in'))
  })

  it('is signed-out when the session cookie is gone', async () => {
    const sdk = fakeSdk({
      auth: { myCompanies: vi.fn().mockRejectedValue({ status: 401 }) },
    })

    renderWith(sdk)

    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('signed-out'))
  })

  it('asks which company when the user belongs to more than one', async () => {
    const sdk = fakeSdk({
      auth: { myCompanies: vi.fn().mockResolvedValue({ companies: TWO_COMPANIES }) },
    })

    renderWith(sdk)

    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('choosing-company'))
    expect(screen.getByTestId('count')).toHaveTextContent('2')
  })

  it('returns straight to the LAST chosen company on reload — no re-picking on every F5', async () => {
    // The company id is not a secret (it is in every URL the admin sees); ADR-0005 forbids persisting
    // TOKENS, not this. Without it, a multi-company user re-picks on every reload.
    localStorage.setItem('coleta:company', OTHER)
    const sdk = fakeSdk({
      auth: {
        myCompanies: vi.fn().mockResolvedValue({ companies: TWO_COMPANIES }),
        issueAccessToken: vi
          .fn()
          .mockResolvedValue({ access_token: 'fresh', expires_in: 900, company_id: OTHER, roles: ['driver'] }),
      },
    })

    renderWith(sdk)

    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('signed-in'))
  })

  it('a user with NO membership is signed-in-nowhere, not crashed', async () => {
    const sdk = fakeSdk()

    renderWith(sdk)

    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('choosing-company'))
    expect(screen.getByTestId('count')).toHaveTextContent('0')
  })

  it('falls back to signed-out when the session dies mid-use', async () => {
    // The http layer fires this when a refresh is refused. Without it, a session that dies with the
    // page open leaves the UI "signed in" over queries that all fail.
    const sdk = fakeSdk({
      auth: {
        myCompanies: vi
          .fn()
          .mockResolvedValue({ companies: [{ company_id: COMPANY, name: 'Boa Vista', roles: ['admin'], active: true }] }),
        issueAccessToken: vi
          .fn()
          .mockResolvedValue({ access_token: 'fresh', expires_in: 900, company_id: COMPANY, roles: ['admin'] }),
      },
    })

    renderWith(sdk)
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('signed-in'))

    window.dispatchEvent(new Event('coleta:session-dead'))

    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('signed-out'))
  })
})
```

```tsx
// apps/web/src/features/auth/LoginPage.test.tsx
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { SdkProvider } from '../../providers/app'
import { AuthProvider } from './AuthProvider'
import { LoginPage } from './LoginPage'

const sdkWith = (requestOtp: unknown, confirmOtp: unknown) =>
  ({
    tokens: { getCompanyId: () => undefined, setCompanyId: vi.fn() },
    auth: {
      requestOtp,
      confirmOtp,
      issueAccessToken: vi.fn(),
      myCompanies: vi.fn().mockRejectedValue({ status: 401 }),
    },
    access: {},
  }) as never

const renderLogin = (sdk: never) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <SdkProvider sdk={sdk}>
        <AuthProvider>
          <LoginPage />
        </AuthProvider>
      </SdkProvider>
    </QueryClientProvider>,
  )

describe('LoginPage', () => {
  it('asks for the phone first, then the code', async () => {
    const user = userEvent.setup()
    const requestOtp = vi.fn().mockResolvedValue({ status: 'accepted' })
    renderLogin(sdkWith(requestOtp, vi.fn()))

    await user.type(await screen.findByLabelText(/telefone/i), '11987654321')
    await user.click(screen.getByRole('button', { name: /enviar código/i }))

    await waitFor(() => expect(screen.getByLabelText(/código/i)).toBeInTheDocument())
    expect(requestOtp).toHaveBeenCalledWith(
      expect.objectContaining({ phone: { country_code: '+55', number: '11987654321' } }),
    )
  })

  it('shows the rejection reason instead of pretending it worked', async () => {
    const user = userEvent.setup()
    const requestOtp = vi.fn().mockResolvedValue({ status: 'rejected', reason: 'cooldown' })
    renderLogin(sdkWith(requestOtp, vi.fn()))

    await user.type(await screen.findByLabelText(/telefone/i), '11987654321')
    await user.click(screen.getByRole('button', { name: /enviar código/i }))

    expect(await screen.findByRole('alert')).toHaveTextContent(/aguarde/i)
    expect(screen.queryByLabelText(/código/i)).not.toBeInTheDocument()
  })

  it('surfaces a wrong code without losing the step', async () => {
    const user = userEvent.setup()
    const requestOtp = vi.fn().mockResolvedValue({ status: 'accepted' })
    const confirmOtp = vi.fn().mockResolvedValue({ status: 'rejected', reason: 'invalid code' })
    renderLogin(sdkWith(requestOtp, confirmOtp))

    await user.type(await screen.findByLabelText(/telefone/i), '11987654321')
    await user.click(screen.getByRole('button', { name: /enviar código/i }))
    await user.type(await screen.findByLabelText(/código/i), '000000')
    await user.click(screen.getByRole('button', { name: /entrar/i }))

    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(screen.getByLabelText(/código/i)).toBeInTheDocument()
  })
})
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `pnpm --filter @coleta/web test auth`
Expected: FAIL — cannot resolve `./AuthProvider`.

- [ ] **Step 3: Write the provider**

```tsx
// apps/web/src/features/auth/AuthProvider.tsx
import type { CompanySummary, Role } from '@coleta/contracts'
import { useQueryClient } from '@tanstack/react-query'
import { createContext, type ReactNode, useCallback, useContext, useEffect, useState } from 'react'
import { useSdk } from '../../providers/app'
import { uuidv7 } from '../../lib/ids'

/**
 * The chosen company id persists across reloads. It is NOT a secret — it appears in every screen the
 * admin sees — and ADR-0005 forbids persisting TOKENS, not this. Without it, a multi-company user
 * re-picks a company on every F5.
 */
const COMPANY_STORAGE_KEY = 'coleta:company'

/**
 * The access token lives in RAM and nowhere else, so a reload throws it away — and that is the design,
 * not a bug (ADR-0005). What survives is the httpOnly cookie, which JavaScript cannot see. So on boot we
 * simply ASK the API who we are: if the cookie is still good, `my-companies` answers; if not, it 401s and
 * we are signed out. That single call is the whole silent-refresh.
 */
export type AuthStatus = 'loading' | 'signed-out' | 'choosing-company' | 'signed-in'

interface AuthState {
  status: AuthStatus
  companies: CompanySummary[]
  company?: CompanySummary
  roles: Role[]
  signIn: (companies: CompanySummary[]) => Promise<void>
  chooseCompany: (companyId: string) => Promise<void>
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthState | null>(null)

export function useAuth(): AuthState {
  const auth = useContext(AuthContext)
  if (!auth) throw new Error('useAuth must be used inside <AuthProvider>')
  return auth
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const sdk = useSdk()
  const queryClient = useQueryClient()
  const [status, setStatus] = useState<AuthStatus>('loading')
  const [companies, setCompanies] = useState<CompanySummary[]>([])
  const [company, setCompany] = useState<CompanySummary>()

  const chooseCompany = useCallback(
    async (companyId: string) => {
      const result = await sdk.auth.issueAccessToken({ id: uuidv7(), company_id: companyId })
      if (!('access_token' in result)) {
        setStatus('choosing-company')
        return
      }
      localStorage.setItem(COMPANY_STORAGE_KEY, companyId)
      // Cached queries belong to the PREVIOUS company. Serving them under the new one would silently
      // show another tenant's data until the refetch lands.
      queryClient.clear()
      setCompany(companies.find((c) => c.company_id === companyId))
      setStatus('signed-in')
    },
    [sdk, companies, queryClient],
  )

  /**
   * After confirm-otp or the boot refresh. One company is chosen for the user; a remembered one is
   * chosen again; zero or several-without-memory need a decision.
   */
  const signIn = useCallback(
    async (list: CompanySummary[]) => {
      setCompanies(list)
      const remembered = localStorage.getItem(COMPANY_STORAGE_KEY)
      const target =
        list.length === 1
          ? list[0]
          : list.find((c) => c.company_id === remembered)
      if (!target) {
        setStatus('choosing-company')
        return
      }
      const result = await sdk.auth.issueAccessToken({ id: uuidv7(), company_id: target.company_id })
      if (!('access_token' in result)) {
        setStatus('choosing-company')
        return
      }
      localStorage.setItem(COMPANY_STORAGE_KEY, target.company_id)
      setCompany(target)
      setStatus('signed-in')
    },
    [sdk],
  )

  const signOut = useCallback(async () => {
    // finally, not then: the server call is best-effort (network down, session already revoked by
    // another tab) — locally, the user who asked to leave ALWAYS leaves.
    try {
      await sdk.auth.endSession({ id: uuidv7(), scope: 'current' })
    } finally {
      localStorage.removeItem(COMPANY_STORAGE_KEY)
      queryClient.clear()
      setCompanies([])
      setCompany(undefined)
      setStatus('signed-out')
    }
  }, [sdk, queryClient])

  useEffect(() => {
    let cancelled = false
    sdk.auth
      .myCompanies()
      .then(({ companies: list }) => {
        if (cancelled) return
        void signIn(list)
      })
      .catch(() => {
        if (!cancelled) setStatus('signed-out')
      })
    return () => {
      cancelled = true
    }
  }, [sdk, signIn])

  useEffect(() => {
    // Fired by the http layer when a refresh is REFUSED (see SdkConfig.onSessionDead): the session
    // died mid-use, and every screen must fall back to the login without knowing about auth.
    const onDead = () => {
      queryClient.clear()
      setCompanies([])
      setCompany(undefined)
      setStatus('signed-out')
    }
    window.addEventListener('coleta:session-dead', onDead)
    return () => window.removeEventListener('coleta:session-dead', onDead)
  }, [queryClient])

  const value: AuthState = {
    status,
    companies,
    company,
    roles: company?.roles ?? [],
    signIn,
    chooseCompany,
    signOut,
  }
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
```

- [ ] **Step 4: Write the login page**

```tsx
// apps/web/src/features/auth/LoginPage.tsx
import { type FormEvent, useState } from 'react'
import { uuidv7 } from '../../lib/ids'
import { useSdk } from '../../providers/app'
import { useAuth } from './AuthProvider'

/** The only country this ships in. When a second one arrives it becomes a picker, not a guess. */
const COUNTRY_CODE = '+55'

/** The reasons the API returns, in words a person can act on. */
const MESSAGES: Record<string, string> = {
  cooldown: 'Aguarde um minuto antes de pedir outro código.',
  'hourly-cap': 'Muitas tentativas. Tente novamente em uma hora.',
  expired: 'O código expirou. Peça um novo.',
  consumed: 'Esse código já foi usado. Peça um novo.',
  'too-many-attempts': 'Código bloqueado por excesso de tentativas. Peça um novo.',
  'invalid code': 'Código incorreto.',
}
const humanise = (reason: string) => MESSAGES[reason] ?? reason

export function LoginPage() {
  const sdk = useSdk()
  const { signIn } = useAuth()
  const [step, setStep] = useState<'phone' | 'code'>('phone')
  const [number, setNumber] = useState('')
  const [code, setCode] = useState('')
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)

  const phone = { country_code: COUNTRY_CODE, number }

  async function sendCode(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError(undefined)
    try {
      const result = await sdk.auth.requestOtp({ id: uuidv7(), phone })
      if (result.status === 'rejected') return setError(humanise(result.reason))
      setStep('code')
    } finally {
      setBusy(false)
    }
  }

  async function confirm(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError(undefined)
    try {
      const result = await sdk.auth.confirmOtp({ id: uuidv7(), phone, code })
      if ('status' in result && result.status === 'rejected') return setError(humanise(result.reason))
      if ('companies' in result) await signIn(result.companies)
    } finally {
      setBusy(false)
    }
  }

  return (
    <main>
      <h1>Entrar</h1>
      {error && <p role="alert">{error}</p>}

      {step === 'phone' ? (
        <form onSubmit={sendCode}>
          <label htmlFor="phone">Telefone</label>
          <input
            id="phone"
            inputMode="numeric"
            autoComplete="tel-national"
            value={number}
            onChange={(e) => setNumber(e.target.value.replace(/\D/g, ''))}
          />
          <button type="submit" disabled={busy || number.length < 10}>
            Enviar código
          </button>
        </form>
      ) : (
        <form onSubmit={confirm}>
          <label htmlFor="code">Código</label>
          <input
            id="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
          />
          <button type="submit" disabled={busy || code.length !== 6}>
            Entrar
          </button>
          <button type="button" onClick={sendCode} disabled={busy}>
            Reenviar código
          </button>
        </form>
      )}
    </main>
  )
}
```

- [ ] **Step 5: Give the web a token store**

```tsx
// apps/web/src/providers/app.tsx — the SDK is built ONCE with a memory store.
// The access token never leaves RAM; the refresh token is a cookie the browser owns.
export function AppProviders({ config, children }: { config: AppConfig; children: ReactNode }) {
  const sdk = useMemo(
    () =>
      createSdk({
        baseUrl: config.api.baseUrl,
        clientType: 'web',
        // The http layer learns the session died (a refresh was refused) below the AuthProvider in
        // the tree; a DOM event carries the news up without a circular dependency.
        onSessionDead: () => window.dispatchEvent(new Event('coleta:session-dead')),
      }),
    [config.api.baseUrl],
  )
  return <SdkProvider sdk={sdk}>{children}</SdkProvider>
}
```

- [ ] **Step 6: Run the tests**

Run: `pnpm --filter @coleta/web test auth`
Expected: PASS — 9 AuthProvider/LoginPage tests.

- [ ] **Step 7: Commit**

```bash
git add apps/web/src/features/auth apps/web/src/providers/app.tsx
git commit -m "feat(web): add the auth provider and the login screen"
```

---

### Task 19: Guard the routes and pick the company

**Depends on:** Task 18.

**Files:**
- Create: `apps/web/src/features/auth/CompanyPicker.tsx`
- Create: `apps/web/src/features/auth/RequireAuth.tsx`
- Create: `apps/web/src/features/auth/RequireAuth.test.tsx`
- Modify: `apps/web/src/App.tsx`
- Modify: `apps/web/test/App.test.tsx`

(The `/team` routes land in Task 20, WITH their screens — a route to a component that does not exist
yet does not compile.)

- [ ] **Step 1: Write the failing test**

```tsx
// apps/web/src/features/auth/RequireAuth.test.tsx
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SdkProvider } from '../../providers/app'
import { AuthProvider } from './AuthProvider'
import { RequireAuth } from './RequireAuth'

const COMPANY = '01890a5d-ac96-774b-bcce-b302099a8001'

const sdkWithCompanies = (companies: unknown[]) =>
  ({
    tokens: { getCompanyId: () => undefined, setCompanyId: vi.fn() },
    auth: {
      myCompanies: vi.fn().mockResolvedValue({ companies }),
      issueAccessToken: vi
        .fn()
        .mockResolvedValue({ access_token: 'x', expires_in: 900, company_id: COMPANY, roles: ['admin'] }),
      endSession: vi.fn(),
    },
    access: {},
  }) as never

const renderGuarded = (sdk: never) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <SdkProvider sdk={sdk}>
        <AuthProvider>
          <RequireAuth>
            <p>protected content</p>
          </RequireAuth>
        </AuthProvider>
      </SdkProvider>
    </QueryClientProvider>,
  )

describe('RequireAuth', () => {
  beforeEach(() => localStorage.clear())

  it('shows the login screen when signed out', async () => {
    const sdk = {
      tokens: { getCompanyId: () => undefined, setCompanyId: vi.fn() },
      auth: { myCompanies: vi.fn().mockRejectedValue({ status: 401 }) },
      access: {},
    } as never

    renderGuarded(sdk)

    expect(await screen.findByRole('heading', { name: /entrar/i })).toBeInTheDocument()
    expect(screen.queryByText('protected content')).not.toBeInTheDocument()
  })

  it('renders the content once a company is scoped', async () => {
    renderGuarded(
      sdkWithCompanies([{ company_id: COMPANY, name: 'Boa Vista', roles: ['admin'], active: true }]),
    )

    expect(await screen.findByText('protected content')).toBeInTheDocument()
  })

  it('asks which company when there are several', async () => {
    renderGuarded(
      sdkWithCompanies([
        { company_id: COMPANY, name: 'Boa Vista', roles: ['admin'], active: true },
        { company_id: '01890a5d-ac96-774b-bcce-b302099a8002', name: 'Rival', roles: ['driver'], active: true },
      ]),
    )

    expect(await screen.findByRole('button', { name: /boa vista/i })).toBeInTheDocument()
    expect(screen.queryByText('protected content')).not.toBeInTheDocument()
  })

  it('tells a user with no company that they have none, instead of a blank screen', async () => {
    renderGuarded(sdkWithCompanies([]))

    await waitFor(() =>
      expect(screen.getByText(/você ainda não faz parte de nenhuma empresa/i)).toBeInTheDocument(),
    )
  })
})
```

- [ ] **Step 2: Run it — it fails**

Run: `pnpm --filter @coleta/web test RequireAuth`
Expected: FAIL — cannot resolve `./RequireAuth`.

- [ ] **Step 3: Write the picker and the guard**

```tsx
// apps/web/src/features/auth/CompanyPicker.tsx
import { useAuth } from './AuthProvider'

/**
 * Zero companies is a LEGITIMATE state, not an error: a user can sign in with a phone that has never been
 * invited anywhere. It gets a sentence, not a blank screen or a crash.
 */
export function CompanyPicker() {
  const { companies, chooseCompany } = useAuth()

  if (companies.length === 0) {
    return (
      <main>
        <h1>Nenhuma empresa</h1>
        <p>
          Você ainda não faz parte de nenhuma empresa. Peça a um administrador para convidar o seu
          telefone.
        </p>
      </main>
    )
  }

  return (
    <main>
      <h1>Escolha a empresa</h1>
      <ul>
        {companies.map((company) => (
          <li key={company.company_id}>
            <button type="button" onClick={() => chooseCompany(company.company_id)}>
              {company.name}
            </button>
          </li>
        ))}
      </ul>
    </main>
  )
}
```

```tsx
// apps/web/src/features/auth/RequireAuth.tsx
import type { ReactNode } from 'react'
import { useAuth } from './AuthProvider'
import { CompanyPicker } from './CompanyPicker'
import { LoginPage } from './LoginPage'

/**
 * One gate for the whole app. It is a component and not a router loader because the state it reads is the
 * auth context — and because a session can die mid-session (the refresh fails), at which point every
 * screen must fall back to the login without any of them knowing about auth.
 */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { status } = useAuth()

  if (status === 'loading') return <p>Carregando…</p>
  if (status === 'signed-out') return <LoginPage />
  if (status === 'choosing-company') return <CompanyPicker />
  return <>{children}</>
}
```

- [ ] **Step 4: Put the gate around the Shell — inside the providers**

The gate CANNOT be a route element wrapping `<App />`: it is `App` that renders the router
(`AppProviders → QueryClientProvider → BrowserRouter → Shell`), and `AuthProvider` needs `useSdk` and
`useQueryClient`, which only exist inside those providers. The gate wraps the `Shell`:

```tsx
// apps/web/src/App.tsx — only the composition inside <BrowserRouter> changes.
// The whole app is behind the gate; there is no public page in the Admin Web.
import { AuthProvider } from './features/auth/AuthProvider'
import { RequireAuth } from './features/auth/RequireAuth'

export function App({ config }: { config: AppConfig }) {
  return (
    <AppProviders config={config}>
      <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <AuthProvider>
            <RequireAuth>
              <Shell />
            </RequireAuth>
          </AuthProvider>
        </BrowserRouter>
      </QueryClientProvider>
    </AppProviders>
  )
}
```

- [ ] **Step 5: Add the sign-out affordance to the Shell**

In the `Shell`'s nav, show the current company name and a sign-out button, via `useAuth()`:

```tsx
// apps/web/src/App.tsx — inside Shell's <nav>, after the existing links
const { company, signOut } = useAuth()
// ...
<span className="ml-auto">{company?.name}</span>
<button type="button" onClick={signOut}>
  Sair
</button>
```

(The "Equipe" nav link arrives with its screen in Task 20.)

- [ ] **Step 6: Run the tests**

Run: `pnpm --filter @coleta/web test`
Expected: PASS — including the existing catalog screens, now rendered inside the gate.
`apps/web/test/App.test.tsx` builds a fake SDK: it must now answer `auth.myCompanies()` (resolve one
company) and `auth.issueAccessToken(...)`, or every screen test dies at the gate showing the login.

- [ ] **Step 7: Commit**

```bash
git add apps/web/src/features/auth apps/web/src/App.tsx apps/web/test/App.test.tsx
git commit -m "feat(web): gate the app behind auth and add the company picker"
```

---

### Task 20: The team hooks and roster

**Depends on:** Task 19. (The invite form, the member detail and the routes follow in Task 20b — split
so no task exceeds five files.)

**Files:**
- Create: `apps/web/src/features/team/hooks.ts`
- Create: `apps/web/src/features/team/TeamList.tsx`
- Create: `apps/web/src/features/team/TeamList.test.tsx`
- Modify: `apps/web/test/render.tsx`

- [ ] **Step 1: Write the failing test**

```tsx
// apps/web/src/features/team/TeamList.test.tsx
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../../../test/render'
import { TeamList } from './TeamList'

const ID = '01890a5d-ac96-774b-bcce-b302099a8001'
const PHONE = { country_code: '+55', number: '11987654321' }

const roster = {
  items: [
    { type: 'invite', invite_id: ID, name: 'Carla', phone: PHONE, roles: ['driver'], status: 'pending' },
    {
      type: 'membership',
      membership_id: '01890a5d-ac96-774b-bcce-b302099a8002',
      user_id: ID,
      name: 'Ana',
      phone: PHONE,
      roles: ['admin'],
      status: 'active',
    },
  ],
  next_cursor: null,
  active_total: 1,
}

describe('TeamList', () => {
  it('shows invites and members in ONE list, and the active count apart', async () => {
    const members = vi.fn().mockResolvedValue(roster)
    renderWithProviders(<TeamList />, { sdk: { access: { members } } })

    expect(await screen.findByText('Ana')).toBeInTheDocument()
    expect(screen.getByText('Carla')).toBeInTheDocument()
    // The counter counts memberships only — an invite is not a member yet.
    expect(screen.getByText(/1 ativo/i)).toBeInTheDocument()
  })

  it('marks a pending invite as pending, not as a member', async () => {
    const members = vi.fn().mockResolvedValue(roster)
    renderWithProviders(<TeamList />, { sdk: { access: { members } } })

    const carla = (await screen.findByText('Carla')).closest('li')
    expect(carla).toHaveTextContent(/convite pendente/i)
  })

  it('passes the search term to the API', async () => {
    const user = userEvent.setup()
    const members = vi.fn().mockResolvedValue({ items: [], next_cursor: null, active_total: 0 })
    renderWithProviders(<TeamList />, { sdk: { access: { members } } })

    await user.type(await screen.findByLabelText(/buscar/i), 'ana')

    await waitFor(() =>
      expect(members).toHaveBeenLastCalledWith(expect.objectContaining({ search: 'ana' })),
    )
  })
})
```

> `renderWithProviders` is the existing helper in `apps/web/test/render.tsx`. If it does not yet accept a
> partial `sdk` override, extend it to merge the given object over a default fake — the catalog screens'
> tests already need something equivalent, so follow whatever shape it has. Two things it MUST now do:
> wrap the tree in `<AuthProvider>` (the team hooks call `useAuth()` for the cache key), and give the
> default fake an `auth.myCompanies` resolving one company plus an `auth.issueAccessToken` — without
> them the provider rejects on boot and pollutes the test output. Count `render.tsx` as this task's
> fifth file.

- [ ] **Step 2: Run it — it fails**

Run: `pnpm --filter @coleta/web test TeamList`
Expected: FAIL — cannot resolve `./TeamList`.

- [ ] **Step 3: Write the hooks**

```ts
// apps/web/src/features/team/hooks.ts
import type { MembersQuery } from '@coleta/contracts'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { uuidv7 } from '../../lib/ids'
import { useSdk } from '../../providers/app'
import { useAuth } from '../auth/AuthProvider'

const KEY = ['team'] as const

export function useMembers(query: MembersQuery) {
  const sdk = useSdk()
  // The company id is part of the key: the AuthProvider clears the cache on switch/logout, and this
  // is the second line of defence — a cache entry can never be served across tenants by key collision.
  const { company } = useAuth()
  return useQuery({
    queryKey: [...KEY, company?.company_id, query],
    queryFn: () => sdk.access.members(query),
  })
}

export function useMember(membershipId: string) {
  const sdk = useSdk()
  const { company } = useAuth()
  return useQuery({
    queryKey: [...KEY, company?.company_id, 'member', membershipId],
    queryFn: () => sdk.access.member(membershipId),
  })
}

/**
 * Every team command invalidates the roster, because every one of them changes it — an invite adds a row,
 * a role change rewrites one, a deactivation moves one to the bottom of the ordering.
 */
function useTeamCommand<TInput>(run: (input: TInput) => Promise<unknown>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: run,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: KEY }),
  })
}

export function useCreateInvite() {
  const sdk = useSdk()
  return useTeamCommand((input: { phone: { country_code: string; number: string }; name?: string; roles: ['admin' | 'driver', ...('admin' | 'driver')[]] }) =>
    sdk.access.createInvite({ id: uuidv7(), ...input }),
  )
}

export function useResendInvite() {
  const sdk = useSdk()
  return useTeamCommand((inviteId: string) =>
    sdk.access.resendInvite({ id: uuidv7(), invite_id: inviteId }),
  )
}

export function useSetRoles() {
  const sdk = useSdk()
  return useTeamCommand(
    (input: { membershipId: string; roles: ['admin' | 'driver', ...('admin' | 'driver')[]] }) =>
      sdk.access.setRoles({ id: uuidv7(), membership_id: input.membershipId, roles: input.roles }),
  )
}

export function useSetMembershipStatus() {
  const sdk = useSdk()
  return useTeamCommand((input: { membershipId: string; active: boolean }) =>
    sdk.access.setMembershipStatus({
      id: uuidv7(),
      membership_id: input.membershipId,
      active: input.active,
    }),
  )
}
```

- [ ] **Step 4: Write the roster (screen 18)**

```tsx
// apps/web/src/features/team/TeamList.tsx
import type { MemberSummary } from '@coleta/contracts'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useMembers } from './hooks'

const ROLE_LABEL: Record<string, string> = { admin: 'Administrador', driver: 'Motorista' }

/**
 * Invites and memberships share one list, discriminated by `type` — different aggregates, one roster in
 * the admin's head. `active_total` is a product counter, deliberately not a pagination total.
 */
function MemberRow({ member }: { member: MemberSummary }) {
  const roles = member.roles.map((r) => ROLE_LABEL[r] ?? r).join(', ')

  if (member.type === 'invite') {
    return (
      <li>
        <span>{member.name || member.phone.number}</span>
        <span>{roles}</span>
        <span>Convite pendente</span>
      </li>
    )
  }

  return (
    <li>
      <Link to={`/team/${member.membership_id}`}>{member.name || member.phone.number}</Link>
      <span>{roles}</span>
      <span>{member.status === 'active' ? 'Ativo' : 'Inativo'}</span>
    </li>
  )
}

export function TeamList() {
  const [search, setSearch] = useState('')
  const { data, isPending, isError } = useMembers(search ? { search } : {})

  return (
    <main>
      <header>
        <h1>Equipe</h1>
        {data && <p>{data.active_total} ativo(s)</p>}
        <Link to="/team/new">Convidar</Link>
      </header>

      <label htmlFor="search">Buscar</label>
      <input id="search" value={search} onChange={(e) => setSearch(e.target.value)} />

      {isPending && <p>Carregando…</p>}
      {isError && <p role="alert">Não foi possível carregar a equipe.</p>}
      {data && (
        <ul>
          {data.items.map((member) => (
            <MemberRow
              key={member.type === 'invite' ? member.invite_id : member.membership_id}
              member={member}
            />
          ))}
        </ul>
      )}
    </main>
  )
}
```

- [ ] **Step 5: Run the tests**

Run: `pnpm --filter @coleta/web test TeamList`
Expected: PASS — 3 tests.

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/features/team apps/web/test/render.tsx
git commit -m "feat(web): add the team hooks and the roster screen"
```

---

### Task 20b: The invite form, the member detail, and the routes

**Depends on:** Task 20.

**Files:**
- Create: `apps/web/src/features/team/InviteForm.tsx`
- Create: `apps/web/src/features/team/MemberDetail.tsx`
- Modify: `apps/web/src/router.tsx`
- Modify: `apps/web/src/App.tsx`

- [ ] **Step 1: Write the invite form (screen 19) and the member detail (screen 20)**

```tsx
// apps/web/src/features/team/InviteForm.tsx
import type { Role } from '@coleta/contracts'
import { type FormEvent, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useCreateInvite } from './hooks'

const REASONS: Record<string, string> = {
  'already a member': 'Esse telefone já é membro da empresa.',
  'already invited': 'Esse telefone já tem um convite pendente.',
}

/** The admin does not choose the channel — Messaging decides (WhatsApp, falling back to SMS). */
export function InviteForm() {
  const navigate = useNavigate()
  const createInvite = useCreateInvite()
  const [number, setNumber] = useState('')
  const [name, setName] = useState('')
  const [roles, setRoles] = useState<Role[]>(['driver'])
  const [error, setError] = useState<string>()

  const toggle = (role: Role) =>
    setRoles((current) =>
      current.includes(role) ? current.filter((r) => r !== role) : [...current, role],
    )

  async function submit(event: FormEvent) {
    event.preventDefault()
    setError(undefined)
    const result = await createInvite.mutateAsync({
      phone: { country_code: '+55', number },
      name: name || undefined,
      roles: roles as [Role, ...Role[]],
    })
    if (result && typeof result === 'object' && 'status' in result && result.status === 'rejected') {
      return setError(REASONS[(result as { reason: string }).reason] ?? (result as { reason: string }).reason)
    }
    navigate('/team')
  }

  return (
    <main>
      <h1>Convidar</h1>
      {error && <p role="alert">{error}</p>}
      <form onSubmit={submit}>
        <label htmlFor="phone">Telefone</label>
        <input
          id="phone"
          inputMode="numeric"
          value={number}
          onChange={(e) => setNumber(e.target.value.replace(/\D/g, ''))}
        />

        <label htmlFor="name">Nome</label>
        <input id="name" value={name} onChange={(e) => setName(e.target.value)} />

        <fieldset>
          <legend>Papéis</legend>
          <label>
            <input type="checkbox" checked={roles.includes('admin')} onChange={() => toggle('admin')} />
            Administrador
          </label>
          <label>
            <input type="checkbox" checked={roles.includes('driver')} onChange={() => toggle('driver')} />
            Motorista
          </label>
        </fieldset>

        <button type="submit" disabled={roles.length === 0 || number.length < 10}>
          Enviar convite
        </button>
      </form>
    </main>
  )
}
```

```tsx
// apps/web/src/features/team/MemberDetail.tsx
import type { Role } from '@coleta/contracts'
import { useState } from 'react'
import { useParams } from 'react-router-dom'
import { useMember, useResendInvite, useSetMembershipStatus, useSetRoles } from './hooks'

const ORPHAN = 'the company would be left without an admin'

/**
 * The invariant is enforced by the SERVER; the UI merely explains it. So we do not try to predict it —
 * we attempt the command and, if the server rejects it, we say why. That way the UI cannot drift out of
 * step with the rule.
 */
export function MemberDetail() {
  const { membershipId = '' } = useParams()
  const { data: member, isPending } = useMember(membershipId)
  const setRoles = useSetRoles()
  const setStatus = useSetMembershipStatus()
  const resend = useResendInvite()
  const [error, setError] = useState<string>()

  if (isPending || !member) return <p>Carregando…</p>

  const run = async (action: Promise<unknown>) => {
    setError(undefined)
    const result = await action
    if (result && typeof result === 'object' && 'status' in result && result.status === 'rejected') {
      const { reason } = result as { reason: string }
      setError(
        reason === ORPHAN
          ? 'A empresa ficaria sem administrador. Promova outra pessoa antes.'
          : reason,
      )
    }
  }

  const toggleRole = (role: Role) => {
    const next = member.roles.includes(role)
      ? member.roles.filter((r) => r !== role)
      : [...member.roles, role]
    if (next.length === 0) return setError('A pessoa precisa de ao menos um papel.')
    return run(setRoles.mutateAsync({ membershipId, roles: next as [Role, ...Role[]] }))
  }

  return (
    <main>
      <h1>{member.name || member.phone.number}</h1>
      {error && <p role="alert">{error}</p>}

      <fieldset>
        <legend>Papéis</legend>
        <label>
          <input
            type="checkbox"
            checked={member.roles.includes('admin')}
            onChange={() => toggleRole('admin')}
          />
          Administrador
        </label>
        <label>
          <input
            type="checkbox"
            checked={member.roles.includes('driver')}
            onChange={() => toggleRole('driver')}
          />
          Motorista
        </label>
      </fieldset>

      {member.pending_invite && (
        <button
          type="button"
          onClick={() => run(resend.mutateAsync(member.pending_invite!.invite_id))}
        >
          Reenviar convite
        </button>
      )}

      <button
        type="button"
        onClick={() => run(setStatus.mutateAsync({ membershipId, active: member.status !== 'active' }))}
      >
        {member.status === 'active' ? 'Desativar' : 'Reativar'}
      </button>
    </main>
  )
}
```

- [ ] **Step 2: Register the routes and the nav link**

```tsx
// apps/web/src/router.tsx — add alongside the existing catalog routes
import { InviteForm } from './features/team/InviteForm'
import { MemberDetail } from './features/team/MemberDetail'
import { TeamList } from './features/team/TeamList'

  { path: '/team', element: <TeamList /> },
  { path: '/team/new', element: <InviteForm /> },
  { path: '/team/:membershipId', element: <MemberDetail /> },
```

```tsx
// apps/web/src/App.tsx — a third <Link> in the Shell's nav, next to Produtores and Localidades
<Link to="/team" className="font-medium text-primary">
  Equipe
</Link>
```

- [ ] **Step 3: Run the whole web suite**

Run: `pnpm --filter @coleta/web test`
Expected: PASS.

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/features/team apps/web/src/router.tsx apps/web/src/App.tsx
git commit -m "feat(web): add the invite form, the member detail and the team routes"
```

---

### Task 21: The secure token store

**Depends on:** Task 17. (The login screen and the session gate follow in Task 21b — split so no task
exceeds five files.)

The app keeps the refresh token in the Keychain/Keystore and — just as important — the chosen
`company_id` next to it: `issue-access-token` requires a company ("there is no implicit emission"),
so a session restored WITHOUT its company cannot mint anything, and a signed-in app would be 100%
broken.

**Files:**
- Modify: `apps/mobile/package.json` (add `expo-secure-store`, `expo-device`)
- Create: `apps/mobile/lib/tokenStore.ts`
- Create: `apps/mobile/lib/ids.ts`
- Create: `apps/mobile/__tests__/tokenStore.test.ts`

- [ ] **Step 1: Add the dependencies**

Run: `pnpm --filter @coleta/mobile exec expo install expo-secure-store expo-device`

- [ ] **Step 2: Write the failing test**

```tsx
// apps/mobile/__tests__/tokenStore.test.ts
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
```

- [ ] **Step 3: Run it — it fails**

Run: `pnpm --filter @coleta/mobile test tokenStore`
Expected: FAIL — cannot resolve `../lib/tokenStore`.

- [ ] **Step 4: Write the secure token store**

```ts
// apps/mobile/lib/tokenStore.ts
import { createMemoryTokenStore, type TokenStore } from '@coleta/sdk'
import * as Device from 'expo-device'
import * as SecureStore from 'expo-secure-store'

const SESSION_KEY = 'coleta.session'
const COMPANY_KEY = 'coleta.company'

/**
 * The app keeps the refresh token in the Keychain (iOS) / Keystore (Android), NOT in a cookie.
 *
 * httpOnly defends against XSS, which is a browser problem — there is none here. What the app needs is
 * storage the operating system protects on a lost or rooted device, and one it can READ: the offline
 * slice will have to answer "do I still have a session?" without a network round trip, which an opaque
 * cookie jar cannot do. See ADR-0005.
 *
 * The chosen company persists NEXT TO the session, because the pair is what a cold start needs:
 * `issue-access-token` requires a company (no implicit emission), so a session without one cannot mint
 * anything. The access token itself stays in RAM, exactly as on the web.
 */
export function createSecureTokenStore(): TokenStore {
  const memory = createMemoryTokenStore()

  // Fire-and-forget with the rejection SWALLOWED — `void promise` alone does not absorb one, and a
  // broken keystore must cost only "sign in again after a restart", never a crash. The in-memory copy
  // still carries the running session.
  const persist = (key: string, value: string | undefined) => {
    const write = value ? SecureStore.setItemAsync(key, value) : SecureStore.deleteItemAsync(key)
    write.catch(() => {})
  }

  return {
    ...memory,
    setSessionToken(token) {
      memory.setSessionToken(token)
      persist(SESSION_KEY, token)
    },
    setCompanyId(companyId) {
      memory.setCompanyId(companyId)
      persist(COMPANY_KEY, companyId)
    },
  }
}

/**
 * Called once at boot. Returns whether a session was there — the session GATE decides what to render,
 * so the result must be observable, not fire-and-forget.
 */
export async function restoreSession(store: TokenStore): Promise<boolean> {
  try {
    const [token, companyId] = await Promise.all([
      SecureStore.getItemAsync(SESSION_KEY),
      SecureStore.getItemAsync(COMPANY_KEY),
    ])
    if (!token) return false
    store.setSessionToken(token)
    if (companyId) store.setCompanyId(companyId)
    return true
  } catch {
    // Unreadable keystore (passcode change, restore from backup): there is no session. Sign in again.
    return false
  }
}

/** The same shape the web fills from the Sec-CH-UA-* headers — built here from the device itself. */
export const clientHints = () => ({
  platform: Device.osName ?? undefined,
  platform_version: Device.osVersion ?? undefined,
  model: Device.modelName ?? undefined,
  brand: Device.brand ?? undefined,
  mobile: true,
})
```

- [ ] **Step 5: Copy the id helper**

Copy `apps/web/src/lib/ids.ts` VERBATIM to `apps/mobile/lib/ids.ts` (it exports `uuidv7()`).
Duplicating ~20 lines beats making a package for it; when a third caller appears, extract.

- [ ] **Step 6: Run the tests**

Run: `pnpm --filter @coleta/mobile test tokenStore`
Expected: PASS — 4 tests.

- [ ] **Step 7: Commit**

```bash
git add apps/mobile/package.json apps/mobile/lib/tokenStore.ts apps/mobile/lib/ids.ts apps/mobile/__tests__/tokenStore.test.ts pnpm-lock.yaml
git commit -m "feat(mobile): add the secure token store — session and company survive a restart"
```

---

### Task 21b: The app signs in, and the layout reacts

**Depends on:** Task 21.

Three things have to be true, and each one has bitten a real app:

1. **After the OTP, an access token must be minted.** Every screen is behind `requireCompany`; a
   session alone reads nothing. One company auto-enters; several ask; zero explains itself.
2. **The gate must be REACTIVE.** The TokenStore is a closure — invisible to React. The session state
   lives in a `useState` inside the provider, or the user confirms the OTP and stays stuck on the
   login forever.
3. **A cold start must self-recover.** Restore session + company from the Keychain, mint an access
   token, and only then decide which tree to render.

**Files:**
- Create: `apps/mobile/app/login.tsx`
- Modify: `apps/mobile/providers/app.tsx`
- Modify: `apps/mobile/app/_layout.tsx`
- Create: `apps/mobile/__tests__/login.test.tsx`

- [ ] **Step 1: Write the failing test**

```tsx
// apps/mobile/__tests__/login.test.tsx
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native'
import LoginScreen from '../app/login'
import { SdkProvider, SessionProvider } from '../providers/app'

const ID = '01890a5d-ac96-774b-bcce-b302099a8001'
const COMPANY = (name: string, company_id = ID) => ({ company_id, name, roles: ['driver'], active: true })

const sdkWith = (auth: object) =>
  ({ auth, access: {}, tokens: { setSessionToken: jest.fn() } }) as never

const session = () => ({
  status: 'signed-out' as const,
  markSignedIn: jest.fn(),
  markSignedOut: jest.fn(),
})

const renderLogin = (sdk: never, s = session()) => {
  render(
    <SdkProvider sdk={sdk}>
      <SessionProvider value={s}>
        <LoginScreen />
      </SessionProvider>
    </SdkProvider>,
  )
  return s
}

describe('LoginScreen', () => {
  it('requests a code for the typed phone', async () => {
    const requestOtp = jest.fn().mockResolvedValue({ status: 'accepted' })
    renderLogin(sdkWith({ requestOtp }))

    fireEvent.changeText(screen.getByPlaceholderText(/telefone/i), '11987654321')
    fireEvent.press(screen.getByText(/enviar código/i))

    await waitFor(() =>
      expect(requestOtp).toHaveBeenCalledWith(
        expect.objectContaining({ phone: { country_code: '+55', number: '11987654321' } }),
      ),
    )
  })

  it('shows the code field only after the code was sent', async () => {
    const requestOtp = jest.fn().mockResolvedValue({ status: 'accepted' })
    renderLogin(sdkWith({ requestOtp }))

    expect(screen.queryByPlaceholderText(/código/i)).toBeNull()

    fireEvent.changeText(screen.getByPlaceholderText(/telefone/i), '11987654321')
    fireEvent.press(screen.getByText(/enviar código/i))

    await waitFor(() => expect(screen.getByPlaceholderText(/código/i)).toBeTruthy())
  })

  it('surfaces the cooldown rejection', async () => {
    const requestOtp = jest.fn().mockResolvedValue({ status: 'rejected', reason: 'cooldown' })
    renderLogin(sdkWith({ requestOtp }))

    fireEvent.changeText(screen.getByPlaceholderText(/telefone/i), '11987654321')
    fireEvent.press(screen.getByText(/enviar código/i))

    await waitFor(() => expect(screen.getByText(/aguarde/i)).toBeTruthy())
  })

  it('with ONE company: issues the access token and enters', async () => {
    // A session alone reads nothing — every screen is behind requireCompany. Skipping this call
    // would leave the app "signed in" and 100% broken.
    const requestOtp = jest.fn().mockResolvedValue({ status: 'accepted' })
    const confirmOtp = jest.fn().mockResolvedValue({
      session_token: 'opaque',
      companies: [COMPANY('Boa Vista')],
    })
    const issueAccessToken = jest.fn().mockResolvedValue({
      access_token: 'jwt',
      expires_in: 900,
      company_id: ID,
      roles: ['driver'],
    })
    const s = renderLogin(sdkWith({ requestOtp, confirmOtp, issueAccessToken }))

    fireEvent.changeText(screen.getByPlaceholderText(/telefone/i), '11987654321')
    fireEvent.press(screen.getByText(/enviar código/i))
    await waitFor(() => screen.getByPlaceholderText(/código/i))
    fireEvent.changeText(screen.getByPlaceholderText(/código/i), '123456')
    fireEvent.press(screen.getByText(/confirmar/i))

    await waitFor(() =>
      expect(issueAccessToken).toHaveBeenCalledWith(expect.objectContaining({ company_id: ID })),
    )
    expect(s.markSignedIn).toHaveBeenCalled()
  })

  it('with SEVERAL companies: asks which one before entering', async () => {
    const OTHER = '01890a5d-ac96-774b-bcce-b302099a8002'
    const requestOtp = jest.fn().mockResolvedValue({ status: 'accepted' })
    const confirmOtp = jest.fn().mockResolvedValue({
      session_token: 'opaque',
      companies: [COMPANY('Boa Vista'), COMPANY('Rival', OTHER)],
    })
    const issueAccessToken = jest.fn().mockResolvedValue({
      access_token: 'jwt',
      expires_in: 900,
      company_id: OTHER,
      roles: ['driver'],
    })
    const s = renderLogin(sdkWith({ requestOtp, confirmOtp, issueAccessToken }))

    fireEvent.changeText(screen.getByPlaceholderText(/telefone/i), '11987654321')
    fireEvent.press(screen.getByText(/enviar código/i))
    await waitFor(() => screen.getByPlaceholderText(/código/i))
    fireEvent.changeText(screen.getByPlaceholderText(/código/i), '123456')
    fireEvent.press(screen.getByText(/confirmar/i))

    fireEvent.press(await screen.findByText('Rival'))

    await waitFor(() =>
      expect(issueAccessToken).toHaveBeenCalledWith(expect.objectContaining({ company_id: OTHER })),
    )
    expect(s.markSignedIn).toHaveBeenCalled()
  })

  it('a phone with NO company gets a sentence, not a broken sign-in', async () => {
    const requestOtp = jest.fn().mockResolvedValue({ status: 'accepted' })
    const confirmOtp = jest.fn().mockResolvedValue({ session_token: 'opaque', companies: [] })
    const s = renderLogin(sdkWith({ requestOtp, confirmOtp }))

    fireEvent.changeText(screen.getByPlaceholderText(/telefone/i), '11987654321')
    fireEvent.press(screen.getByText(/enviar código/i))
    await waitFor(() => screen.getByPlaceholderText(/código/i))
    fireEvent.changeText(screen.getByPlaceholderText(/código/i), '123456')
    fireEvent.press(screen.getByText(/confirmar/i))

    await waitFor(() => expect(screen.getByText(/nenhuma empresa/i)).toBeTruthy())
    expect(s.markSignedIn).not.toHaveBeenCalled()
  })
})
```

- [ ] **Step 2: Run it — it fails**

Run: `pnpm --filter @coleta/mobile test login`
Expected: FAIL — cannot resolve `../app/login` (and `SessionProvider` does not exist).

- [ ] **Step 3: Write the login screen**

```tsx
// apps/mobile/app/login.tsx
import type { CompanySummary } from '@coleta/contracts'
import { useState } from 'react'
import { Pressable, Text, TextInput, View } from 'react-native'
import { uuidv7 } from '../lib/ids'
import { clientHints } from '../lib/tokenStore'
import { useSdk, useSession } from '../providers/app'

const COUNTRY_CODE = '+55'

const MESSAGES: Record<string, string> = {
  cooldown: 'Aguarde um minuto antes de pedir outro código.',
  'hourly-cap': 'Muitas tentativas. Tente novamente em uma hora.',
  expired: 'O código expirou. Peça um novo.',
  consumed: 'Esse código já foi usado. Peça um novo.',
  'too-many-attempts': 'Código bloqueado. Peça um novo.',
  'invalid code': 'Código incorreto.',
  messaging_unavailable: 'Envio de código indisponível no momento.',
}

export default function LoginScreen() {
  const sdk = useSdk()
  const { markSignedIn } = useSession()
  const [step, setStep] = useState<'phone' | 'code' | 'company'>('phone')
  const [number, setNumber] = useState('')
  const [code, setCode] = useState('')
  const [companies, setCompanies] = useState<CompanySummary[]>([])
  const [error, setError] = useState<string>()

  const phone = { country_code: COUNTRY_CODE, number }
  const say = (reason: string) => setError(MESSAGES[reason] ?? reason)

  async function sendCode() {
    setError(undefined)
    const result = await sdk.auth.requestOtp({ id: uuidv7(), phone })
    if (result.status === 'rejected') return say(result.reason)
    setStep('code')
  }

  /** issueAccessToken stores the token AND the company; the secure store persists the pair. */
  async function enter(companyId: string) {
    setError(undefined)
    const result = await sdk.auth.issueAccessToken({ id: uuidv7(), company_id: companyId })
    if (!('access_token' in result)) return say(result.reason)
    markSignedIn()
  }

  async function confirm() {
    setError(undefined)
    const result = await sdk.auth.confirmOtp({
      id: uuidv7(),
      phone,
      code,
      client_hints: clientHints(),
    })
    if ('status' in result && result.status === 'rejected') return say(result.reason)
    if (!('companies' in result)) return
    // The session is open, but every screen is behind requireCompany: WITHOUT an access token the
    // app would be signed in and 100% broken. The company is chosen (or auto-chosen) before entering.
    if (result.companies.length === 0) {
      return setError(
        'Você ainda não faz parte de nenhuma empresa. Peça a um administrador para convidar o seu telefone.',
      )
    }
    if (result.companies.length === 1) return enter(result.companies[0].company_id)
    setCompanies(result.companies)
    setStep('company')
  }

  return (
    <View className="flex-1 justify-center gap-4 bg-background px-6">
      <Text className="text-2xl font-bold text-foreground">Entrar</Text>
      {error ? <Text className="text-danger">{error}</Text> : null}

      {step === 'phone' && (
        <>
          <TextInput
            placeholder="Telefone"
            keyboardType="number-pad"
            value={number}
            onChangeText={(text) => setNumber(text.replace(/\D/g, ''))}
            className="h-tap rounded-lg border border-border px-4 text-lg"
          />
          <Pressable onPress={sendCode} className="h-tap items-center justify-center rounded-full bg-primary">
            <Text className="text-lg font-semibold text-white">Enviar código</Text>
          </Pressable>
        </>
      )}

      {step === 'code' && (
        <>
          <TextInput
            placeholder="Código"
            keyboardType="number-pad"
            value={code}
            onChangeText={(text) => setCode(text.replace(/\D/g, '').slice(0, 6))}
            className="h-tap rounded-lg border border-border px-4 text-2xl tracking-widest"
          />
          <Pressable onPress={confirm} className="h-tap items-center justify-center rounded-full bg-primary">
            <Text className="text-lg font-semibold text-white">Confirmar</Text>
          </Pressable>
        </>
      )}

      {step === 'company' && (
        <>
          <Text className="text-lg text-foreground">Escolha a empresa</Text>
          {companies.map((company) => (
            <Pressable
              key={company.company_id}
              onPress={() => enter(company.company_id)}
              className="h-tap items-center justify-center rounded-lg border border-border"
            >
              <Text className="text-lg text-foreground">{company.name}</Text>
            </Pressable>
          ))}
        </>
      )}
    </View>
  )
}
```

- [ ] **Step 4: Make the provider own the session state**

```tsx
// apps/mobile/providers/app.tsx — ADD alongside the existing Sdk context (which stays as-is)
import { createSdk, type Sdk } from '@coleta/sdk'
import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react'
import type { AppConfig } from '../config'
import { uuidv7 } from '../lib/ids'
import { createSecureTokenStore, restoreSession } from '../lib/tokenStore'

export type SessionStatus = 'restoring' | 'signed-out' | 'signed-in'

export interface SessionState {
  status: SessionStatus
  markSignedIn: () => void
  markSignedOut: () => void
}

const SessionContext = createContext<SessionState | null>(null)

export function useSession(): SessionState {
  const session = useContext(SessionContext)
  if (!session) throw new Error('useSession must be used inside <AppProviders> or <SessionProvider>')
  return session
}

/** Test seam: inject any session state without SecureStore or a network. */
export function SessionProvider({ value, children }: { value: SessionState; children: ReactNode }) {
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>
}

export function AppProviders({ config, children }: { config: AppConfig; children: ReactNode }) {
  const store = useMemo(() => createSecureTokenStore(), [])
  /**
   * The TokenStore is a closure — INVISIBLE to React. The gate re-renders because this status lives
   * in useState; reading store.getSessionToken() during render would never update, and the user
   * would confirm the OTP and stay stuck on the login forever.
   */
  const [status, setStatus] = useState<SessionStatus>('restoring')

  const sdk = useMemo(
    () =>
      createSdk({
        baseUrl: config.api.baseUrl,
        tokens: store,
        clientType: 'native',
        // A refused refresh = the 90-day session expired or was revoked. Back to the login.
        onSessionDead: () => setStatus('signed-out'),
      }),
    [config.api.baseUrl, store],
  )

  useEffect(() => {
    let cancelled = false
    ;(async (): Promise<SessionStatus> => {
      // Cold start: restore the session + company pair, then mint the first access token HERE — a
      // dead session is discovered now, not as a failed query on the first screen.
      if (!(await restoreSession(store))) return 'signed-out'
      const companyId = store.getCompanyId()
      if (!companyId) return 'signed-out'
      const result = await sdk.auth.issueAccessToken({ id: uuidv7(), company_id: companyId })
      return 'access_token' in result ? 'signed-in' : 'signed-out'
    })()
      .catch((): SessionStatus => 'signed-out')
      .then((next) => {
        if (!cancelled) setStatus(next)
      })
    return () => {
      cancelled = true
    }
  }, [sdk, store])

  const session = useMemo<SessionState>(
    () => ({
      status,
      markSignedIn: () => setStatus('signed-in'),
      markSignedOut: () => setStatus('signed-out'),
    }),
    [status],
  )

  return (
    <SdkProvider sdk={sdk}>
      <SessionContext.Provider value={session}>{children}</SessionContext.Provider>
    </SdkProvider>
  )
}
```

- [ ] **Step 5: Gate the layout**

```tsx
// apps/mobile/app/_layout.tsx — the Stack renders only for a live session
import { AppProviders, useSession } from '../providers/app'
import LoginScreen from './login'

/** Inside AppProviders, so useSession works. Reactive: login flips the status, the tree swaps. */
function Gate() {
  const { status } = useSession()
  if (status === 'restoring') return null // the splash screen is still up
  if (status === 'signed-out') return <LoginScreen />
  return <Stack screenOptions={{ headerShown: false }} />
}

export default function RootLayout() {
  return (
    <AppProviders config={config}>
      <QueryClientProvider client={queryClient}>
        <SafeAreaProvider>
          <StatusBar style="auto" />
          <Gate />
        </SafeAreaProvider>
      </QueryClientProvider>
    </AppProviders>
  )
}
```

- [ ] **Step 6: Run the tests**

Run: `pnpm --filter @coleta/mobile test`
Expected: PASS — 6 login tests, 4 tokenStore tests, plus the existing suite. The existing
`layout.test.tsx` renders the gate now: give its fake tree a `SessionProvider` with
`status: 'signed-in'` (or adapt whatever it asserts — the layout's contract changed on purpose).

- [ ] **Step 7: Commit**

```bash
git add apps/mobile
git commit -m "feat(mobile): sign in with phone and OTP; gate the app on a reactive session"
```

---

## Final verification

- [ ] **Whole monorepo is green**

Run: `pnpm test && pnpm typecheck && pnpm lint`
Expected: PASS everywhere.

- [ ] **The slice is real** — repeat the manual flow from Task 15, then open the Admin Web (`pnpm --filter @coleta/web dev`), sign in with the seeded phone using the code from the API log, invite a driver, and watch the invite appear in the roster.

- [ ] **The production gate is gone** — confirm `apps/api/src/server.ts` no longer throws on `NODE_ENV=production`, which was the whole point:

```bash
NODE_ENV=production CORS_ORIGINS=https://app.coleta.com pnpm --filter @coleta/api start
```

Expected: it boots. That single fact is the deliverable of this slice.

- [ ] **Production leaks no OTP** — against that same production process, POST `/v1/auth/request-otp`
with a valid body. Expected: `{"status":"rejected","reason":"messaging_unavailable"}`, and NOT ONE
line in the log containing `code=`. The dev stub must not exist in production (ADR-0006); this is the
check that it does not.


