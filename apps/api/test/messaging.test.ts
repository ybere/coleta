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
