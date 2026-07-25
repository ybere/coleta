# Token service genérico, Ed25519 e rotação de chaves por `kid`

O serviço que emite e verifica JWTs é um **primitivo sem domínio**: recebe um conjunto de chaves e uma
descrição de payload, e não sabe o que o token significa. Quem sabe é o módulo que o declara.

```ts
// apps/api/src/modules/auth/token-types.ts — o domínio é dono do formato
export const accessToken = defineToken({
  kind: 'access',
  ttlSeconds: 900,
  payload: z.object({ session_id: uuidV7, user_id: uuidV7, company_id: uuidV7, roles: z.array(role) }),
})

// apps/api/src/plugins/auth.ts — o guard nunca menciona uma chave
const claims = await tokens.decode(accessToken, presented)
```

O algoritmo é **Ed25519 (`EdDSA`)**, único para todo o sistema e fixo no módulo. As chaves vêm de um
**JWK Set** (`AUTH_JWT_KEYS`), e `AUTH_JWT_ACTIVE_KID` escolhe qual assina — as demais continuam
verificando.

## Considerações

- **Por que `kid`.** Antes, `signAccessToken` escrevia apenas `{ alg }` no header e o serviço tinha uma
  chave só. Trocar essa chave invalidava, no mesmo instante, todos os tokens em circulação — ou seja, não
  havia rotação, havia derrubada. Com o `kid` no header protegido, o conjunto de chaves comporta a que sai
  e a que entra ao mesmo tempo, e a rotação é uma operação em três passos sem ninguém deslogar: adicionar
  a chave nova, mover o `AUTH_JWT_ACTIVE_KID`, e remover a antiga depois dos 15 minutos do TTL do access
  token. `pnpm --filter @coleta/api keys:generate` gera a chave e imprime esse procedimento.

- **Por que assimétrico, e por que Ed25519.** Com HS256 quem verifica um token pode emitir um: é a mesma
  chave. Ed25519 separa as duas capacidades, o que já importa hoje (nenhum componente precisa da chave
  privada para conferir um token) e abre um `/.well-known/jwks.json` no futuro a custo quase zero — o
  JWKS público é o mesmo conjunto sem o campo `d`. Ed448 é mais lento e pior suportado sem ganho prático,
  e assinatura pós-quântica (ML-DSA) ainda não existe no `jose` e produziria tokens de vários KB. Ed25519
  é o teto útil.

- **Por que o `kind`.** Todo token carrega o propósito para o qual foi emitido, e o `decode` confere. Sem
  isso, qualquer token assinado pela mesma chave seria aceito em qualquer lugar que a chave alcança —
  exatamente o problema que aparece assim que existe um segundo tipo de token no sistema. É o que permite
  outros módulos emitirem tokens próprios sem que o access token vire uma chave-mestra.

- **Por que o payload é validado, e não convertido.** O código anterior fazia `payload.session_id as string`.
  Um JWT com assinatura legítima mas claim faltando passava pelo guard e quebrava mais adiante, longe da
  causa. Agora o schema Zod do descritor roda no `decode`: um payload fora do formato é `null`, do mesmo
  jeito que uma assinatura inválida. O guard continua querendo só um sim ou um não.

- **Por que dois primitivos.** `token-service.ts` assina JWTs; `secrets.ts` cuida dos segredos opacos
  (token de sessão, código OTP, token de convite — HMAC com pepper, nenhum JWT envolvido). Estavam no
  mesmo módulo, derivando do mesmo `AUTH_HASH_SECRET` por HKDF, e é isso que travava a rotação: as duas
  coisas rotacionam em ritmos opostos. Uma chave de assinatura pode ser aposentada 15 minutos depois de
  parar de assinar; trocar o pepper invalidaria toda sessão, OTP e convite **já gravados no banco**.
  `AUTH_HASH_SECRET` continua existindo, agora só como raiz do pepper.

- **O conjunto de chaves é validado no boot.** `loadConfig` recusa JSON malformado, conjunto vazio, chave
  que não seja Ed25519 privada, `kid` repetido, e `AUTH_JWT_ACTIVE_KID` fora do conjunto — nomeando todos
  de uma vez, como o resto do parser. Um conjunto quebrado derruba o start; deixado para o runtime, o
  mesmo erro apareceria como "ninguém consegue logar" muito depois do deploy.

- **A semântica dos guards não mudou; as dependências e os nomes, sim.** Continuam sendo decorators
  aplicados por rota como `preHandler`, sem nenhum hook global, e a divisão do
  [ADR-0004](0004-sessao-opaca-e-access-token-jwt.md) segue intacta. Três ajustes acompanharam este ADR:

  1. `requireCompanyScope` chama `tokens.decode(accessToken, …)`, que resolve a chave pelo `kid` sozinho —
     o guard não sabe que existe rotação.
  2. O plugin deixou de receber `db` e de montar um repositório. Ele declara a porta `SessionAuthenticator`
     e recebe um adaptador (`modules/identity/session-authenticator.ts`), porque autenticar uma credencial
     é lógica de transporte e não deveria exigir um container para ser testada. `test/auth-guards.test.ts`
     exercita os três guards sem banco, em ~100 ms.
  3. `requireCompany` virou `requireCompanyScope`. Os três guards são uma **escada de escopo** —
     usuário → uma empresa → um papel dentro dela — e o nome descreve a garantia (existe um
     `req.company_id` confiável, o tenant por onde toda query filtra), não o formato da credencial que
     por ora a carrega.

- **De quebra, uma duplicação de regra de segurança sumiu.** "Sessão viva" (não revogada, não expirada)
  estava escrita duas vezes: no repositório e no `mintAccessToken`. Agora é `liveSession(now)`, uma
  definição só, usada pelos dois.
