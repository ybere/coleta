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
  que o teste ponta-a-ponta loga. Isso é aceitável exatamente porque o stub **não existe em produção**:
  a fatia do provedor real é pré-requisito do primeiro deploy com usuários.
