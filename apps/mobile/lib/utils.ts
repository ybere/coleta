import { type ClassValue, clsx } from 'clsx'
import { twMerge } from 'tailwind-merge'

// The shadcn/RNR class helper: merge conditional classes (clsx) and resolve Tailwind conflicts
// (tailwind-merge) so later utilities win. Used by every vendored component in components/ui.
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}
