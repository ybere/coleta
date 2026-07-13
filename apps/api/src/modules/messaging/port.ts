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
