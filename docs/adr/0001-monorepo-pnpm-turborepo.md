# Monorepo único com pnpm + Turborepo para as três superfícies

As três superfícies (App, Admin Web, API) compartilham o **contrato de casos de uso** — os
comandos tipados `<domain>/<action>` e o envelope de sync são os mesmos que o motorista
enfileira na outbox, que a Admin Web chama via REST e que a API valida. Para manter essa
fonte única coesa e versionada junto, adotamos um **monorepo único** com **pnpm workspaces**
+ **Turborepo** (cache/orquestração de `build`/`lint`/`test`/`typecheck`), em vez de
repositórios separados que fariam o contrato divergir.

## Forma

```
apps/
  api/       Fastify + Drizzle + PostgreSQL — fatias verticais por domínio
  web/   React + Vite (SPA) + TanStack Query — admin online
  mobile/    React Native/Expo + Expo Router + expo-sqlite/Drizzle — offline-first (motorista)
packages/
  contracts/ Schemas Zod (comandos, consultas, envelope de sync) — fonte única
  sdk/       Cliente HTTP tipado sobre contracts
  core/      Domínio puro sem I/O (projeção do ledger, resolução de roster) — api + mobile + web
  config/    Presets: tsconfig base, Biome, Vitest
  tokens/    Design tokens (cores/spacing/tipografia) — Tailwind (web) + NativeWind (mobile)
```

Transversais: Biome (lint/format), Vitest (+ jest-expo onde o RN exigir), scope npm
`@coleta/*`, Node LTS, TypeScript ESM. CI (GitHub Actions) adiado. O `prototype/` permanece
como referência viva ao lado do monorepo.
