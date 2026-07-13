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
        and(eq(users.phoneCountryCode, phone.country_code), eq(users.phoneNumber, phone.number)),
      )
      .limit(1)

    const userId = existingUser?.id ?? newUuidV7(now)

    // The whole write path is one transaction so a crash between the company and membership inserts
    // cannot leave an orphan company behind (companies.name has no unique constraint, so a re-run would
    // otherwise mint a second one). The idempotency check joins inside the transaction too.
    await db.transaction(async (tx) => {
      if (!existingUser) {
        await tx.insert(users).values({
          id: userId,
          name: adminName,
          phoneCountryCode: phone.country_code,
          phoneNumber: phone.number,
        })
      }

      // Re-running must not mint a second company: an existing membership in a company of this name
      // means the bootstrap already happened.
      const [alreadySeeded] = await tx
        .select({ companyId: companies.id })
        .from(memberships)
        .innerJoin(companies, eq(companies.id, memberships.companyId))
        .where(and(eq(memberships.userId, userId), eq(companies.name, companyName)))
        .limit(1)
      if (alreadySeeded) {
        console.log(
          `already seeded: company ${alreadySeeded.companyId}, admin ${phone.country_code}${phone.number}`,
        )
        return
      }

      const companyId = newUuidV7(now)
      await tx.insert(companies).values({ id: companyId, name: companyName })
      await tx.insert(memberships).values({
        id: newUuidV7(now),
        userId,
        companyId,
        roles: ['admin'],
      })

      console.log(`seeded company ${companyId} with admin ${phone.country_code}${phone.number}`)
    })
  } finally {
    await close()
  }
}

seed().catch((err) => {
  console.error(err)
  process.exit(1)
})
