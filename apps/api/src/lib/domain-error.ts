import type { ProblemCode } from '@coleta/contracts'

/**
 * A domain refusal, thrown by the services and turned into an RFC 9457 response by the problem plugin.
 *
 * This replaces the old `rejected(id, reason)` return value. A refusal used to travel inside an HTTP
 * 200 body, which meant every caller had to remember to inspect `status` — and a caller that forgot
 * silently treated a refusal as a success. As an exception it cannot be ignored, and the status code
 * carries the meaning that the body used to (ADR-0008).
 */
export class DomainError extends Error {
  constructor(
    public readonly code: ProblemCode,
    /** Free-text context for a human. Never parsed — the CODE is the machine-readable half. */
    public readonly detail?: string,
  ) {
    super(detail ?? code)
    this.name = 'DomainError'
  }
}

/** Throws. Reads as a statement at a guard clause: `if (!producer) reject('producer not found')`. */
export function reject(code: ProblemCode, detail?: string): never {
  throw new DomainError(code, detail)
}
