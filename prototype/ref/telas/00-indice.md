# Documentação de telas — Coleta

Especificação de **componentes por tela** do protótipo de coleta de leite. As telas de **campo** (motorista) são do app (RN, `screens/`); as telas de **gestão** (admin) têm **duas implementações atuais** — o **app (RN, `screens/`)** e a **Central web (`web/`)** —, sendo a **web a referência do padrão compartilhado** (onde o app diverge, é inconsistência a reconciliar, não legado). Exclusivas da web são apenas as **visualizações ricas** (percurso/mapa por heartbeat; mapa com todos os motoristas). Cada arquivo aponta as implementações reais nas duas plataformas. Público: **design + desenvolvimento**.

Cada arquivo cobre, na mesma ordem: **Propósito · Navegação (de/para) · Componentes** (propósito · design system · copy/dados · acessibilidade · interação) **· Estados · Multiplataforma (iOS/Android · RN) · Acessibilidade · Regra de domínio** (links ao `ref/`). Padrão de referência: [`10-finalizar.md`](./10-finalizar.md).

> Base de domínio: [`../00-indice.md`](../00-indice.md) · [`../04-views-e-fluxos.md`](../04-views-e-fluxos.md) (fluxos F1–F14). Convenções visuais em `css/app.css`; comportamento de plataforma em `js/chrome.js`.

---

## Acesso
| Nº | Tela | Arquivo | Papel | Resumo |
|----|------|---------|-------|--------|
| 01 | Entrar | [`01-login.md`](./01-login.md) | Ambos | Login por telefone + código (SMS/WhatsApp), sem senha. |
| 02 | Permissão de localização | [`02-permissao.md`](./02-permissao.md) | Motorista | Consentimento único de localização; negar não bloqueia (F8). |
| 16 | Convite | [`16-convite.md`](./16-convite.md) | Ambos | Aceitar/ignorar convite com nome e empresa (F11). |
| 30 | Entrar (web) | [`30-login-web.md`](./30-login-web.md) | Admin | Login web da Central: telefone + código de 6 dígitos (cola/autofill), entra no painel; variante admin-only de F11. |

## Coleta no campo
| Nº | Tela | Arquivo | Papel | Resumo |
|----|------|---------|-------|--------|
| 03 | Início | [`03-inicio.md`](./03-inicio.md) | Motorista | Rota do dia, iniciar; troca de empresa; bloqueio de rota em aberto; entrega pendente; cobrir rota de colega. |
| 04 | Rota de hoje | [`04-rota.md`](./04-rota.md) | Motorista | Paradas e progresso (ordem livre); coletar fora da rota; finalizar. |
| 05 | Localidade | [`05-localidade.md`](./05-localidade.md) | Motorista | Produtores da localidade; atalho de qualidade; concluir parada. |
| 06 | Registrar litros | [`06-coleta.md`](./06-coleta.md) | Motorista | Teclado grande, litros inteiros (pode ser 0), GPS; valor imutável. |
| 07 | Qualidade | [`07-qualidade.md`](./07-qualidade.md) | Motorista | Form gerado pela config da rota: temperatura, alizarol, pH; evidência e vídeo. |
| 08 | Buscar produtor | [`08-buscar-produtor.md`](./08-buscar-produtor.md) | Motorista | Busca de produtor fora da rota; estado vazio; atalho avulsa. |
| 09 | Registrar avulsa | [`09-avulsa-motorista.md`](./09-avulsa-motorista.md) | Motorista | Coleta avulsa (litros + nota + geo) → revisão; não conta no total. |

## Fim do dia
| Nº | Tela | Arquivo | Papel | Resumo |
|----|------|---------|-------|--------|
| 10 | Finalizar coleta | [`10-finalizar.md`](./10-finalizar.md) | Motorista | Fechamento *hard* + confirmação opcional de entrega no laticínio. |
| 11 | Histórico | [`11-historico.md`](./11-historico.md) | Motorista | Coletas passadas, totais da semana, status (enviado/entrega). |
| 12 | Sincronização | [`12-sync.md`](./12-sync.md) | Motorista | Fila offline-first; envia quando há sinal. |

## Gestão · laticínio
| Nº | Tela | Arquivo | Papel | Resumo |
|----|------|---------|-------|--------|
| 13 | Painel (Visão geral) | [`13-painel.md`](./13-painel.md) | Admin | Hub (painel web): widgets Leite/Produtores/Pendências, tabela **Rotas hoje** (todas as rotas + kebab por status), **Ver no mapa**, percurso, finalizar/reabrir, entrega. |
| 18 | Usuários | [`18-usuarios.md`](./18-usuarios.md) | Admin | Equipe (motoristas e admins); convidar. |
| 19 | Convidar usuário | [`19-usuario-novo.md`](./19-usuario-novo.md) | Admin | Telefone + papéis; envia por SMS/WhatsApp (C5). |
| 20 | Editar usuário | [`20-usuario-detalhe.md`](./20-usuario-detalhe.md) | Admin | Papéis, reenviar, desativar/reativar (soft delete; web é a referência). |
| 21 | Produtores | [`21-produtores.md`](./21-produtores.md) | Admin | Lista e busca de produtores; novo. |
| 22 | Novo produtor | [`22-produtor-novo.md`](./22-produtor-novo.md) | Admin | Cadastro: nome, localidade, telefone, ativo. |
| 23 | Localidades | [`23-localidades.md`](./23-localidades.md) | Admin | Localidades (1..N produtores); criar. |
| 24 | Rotas | [`24-rotas.md`](./24-rotas.md) | Admin | Modelos de rota por dia. |
| 25 | Editar rota | [`25-rota-editar.md`](./25-rota-editar.md) | Admin | Dia, motorista, localidades e **configuração do exame de qualidade** por teste. |
| 26 | Conflitos | [`26-conflitos.md`](./26-conflitos.md) | Admin | Resolver titular × substituto por produtor (F9). |
| 27 | Coleta avulsa | [`27-avulsa.md`](./27-avulsa.md) | Admin | Fila de revisão: vincular / criar-e-vincular / descartar (F10). |
| 28 | Biblioteca | [`28-biblioteca.md`](./28-biblioteca.md) | Admin | Vídeos instrutivos reutilizáveis; envio e seleção. |
| 29 | Detalhe da rota | [`29-rota-detalhe.md`](./29-rota-detalhe.md) | Admin | Correção de valores por produtor (origem: laticínio), §3.1. |

## Conta
| Nº | Tela | Arquivo | Papel | Resumo |
|----|------|---------|-------|--------|
| 14 | Conta | [`14-conta.md`](./14-conta.md) | Ambos | Perfil, papéis, trocar empresa, "ver o app como" (admin/motorista), sair. |
| 15 | Meus dados | [`15-meus-dados.md`](./15-meus-dados.md) | Ambos | Editar nome, telefone, idioma. |
| 17 | Avisos | [`17-avisos.md`](./17-avisos.md) | Ambos | Notificações (conflito, avulsa, convite, rota reaberta) → telas certas. |

---

**30 telas documentadas.** Mapa visual dos fluxos: [`../../map.html`](../../map.html).
