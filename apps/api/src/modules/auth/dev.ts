import { authModuleWith } from './index'

/**
 * The dev master code: `POST /v1/auth/otp/confirm` accepts it alongside the real delivered code, so signing in
 * locally never requires grepping the API log. It exists only through the module below — the
 * production module bakes in null.
 */
export const DEV_OTP_CODE = '000000'

/**
 * Same interface as authModule — a drop-in. Only `start()` may mount it, and only when
 * `!isProduction` — the same construction-based guarantee that keeps the messaging stub out of
 * production (ADR-0006).
 */
export const devAuthModule = authModuleWith(DEV_OTP_CODE)
