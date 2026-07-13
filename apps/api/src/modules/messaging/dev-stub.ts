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
      log(
        `[messaging:dev] key=${input.requester_key} template=${input.template} to=${to} ${params}`,
      )
    },
  }
}
