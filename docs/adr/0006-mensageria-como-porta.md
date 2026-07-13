# Mensageria é uma porta, não uma integração

A entrega de OTP e de convites passa por uma **interface com um método**, injetada como parâmetro nos
serviços que a usam:

```ts
interface MessagingPort {
  deliver(input: {
    requester_key: string        // 'otp:<id>' | 'invite:<id>' — idempotência
    template: 'otp' | 'invite'
    phone: { country_code: string; number: string }
    params: Record<string, string>
  }): Promise<void>
}
```

A fatia de autenticação implementa **apenas o stub de desenvolvimento**, que escreve no logger. O
provedor real (WhatsApp prioritário, com fallback automático para SMS) vem numa fatia própria — e
**nenhum caller muda**, que é o ponto inteiro de ter a porta.

## Considerações

- **Sem isto, `auth` deixaria de ser uma fatia.** Login por OTP depende de entregar o código, e um
  provedor real significa conta contratada, credenciais, e um webhook público para callback de status.
  A fatia travaria numa dependência comercial, e os testes passariam a depender de um serviço externo
  — ou de um mock que é, na prática, este mesmo stub.

- **O canal é decisão do servidor.** Nem o admin nem o usuário escolhem entre WhatsApp e SMS. Nenhum
  caller sabe qual provedor está atrás, e é por isso que trocá-lo não toca `auth` nem `access`.

## Consequências

- Ficam **fora** desta fatia, deliberadamente: a tabela de entregas, `messaging/delivery-status` e o
  webhook `messaging/status-callback`. Eles existem porque um provedor real é **assíncrono e falível**;
  com um stub síncrono, seriam cerimônia. A fatia do provedor os traz.

- **Em desenvolvimento, o código do OTP aparece no log.** É assim que se loga manualmente, e é assim
  que o teste ponta-a-ponta loga. Isso é aceitável exatamente porque o stub **não existe em produção —
  e isso é imposto por construção, não por convenção**: `start()` só liga o stub fora de produção; em
  produção passa `messaging: null`, e com a porta nula `request-otp` responde
  `rejected('messaging_unavailable')` **sem gerar código nenhum** (não há o que vazar num log que a
  equipe de infra lê). A API sobe em produção; o login passa a funcionar no dia em que a fatia do
  provedor substituir o null por uma porta — e nenhum caller muda.

- **`requester_key` é a identidade ESTÁVEL de uma entrega lógica** (`otp:<otpId>`,
  `invite:<inviteId>` — sempre o id do agregado, nunca o id de um comando). Reenviar **reusa a mesma
  chave**: é a mesma entrega lógica, re-disparada — a futura tabela de entregas deduplica a criação
  pela chave e conta o re-disparo como `attempts++`. A porta **não** é um fusível at-most-once.
