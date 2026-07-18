import type { CommandResult } from '@coleta/contracts'

/**
 * The three outcomes every command answers with, spelled once. A domain `rejected` is not an HTTP
 * error — the routes layer ships all three as HTTP 200 (see the modules' routes.ts).
 */
export const accepted = (id: string): CommandResult => ({ status: 'accepted', id })
export const duplicate = (id: string): CommandResult => ({ status: 'duplicate', id })
export const rejected = (id: string, reason: string): CommandResult => ({
  status: 'rejected',
  id,
  reason,
})
