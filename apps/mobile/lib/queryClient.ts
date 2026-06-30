import { QueryClient } from '@tanstack/react-query'

// Shared TanStack Query client. retry:false keeps failures fast and deterministic
// (this minimal online thread has no offline cache to fall back on).
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: false },
  },
})
