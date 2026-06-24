# 18 · Usuários

`screens/18-usuarios.html` · Papel: **Admin (laticínio)** · Fluxo: **Gestão** · Plataforma: iOS/Android (RN)

> Lista da equipe da empresa (motoristas e admins), com busca, papéis por chip e status de convite; FAB para convidar nova pessoa.

---

## Propósito
Permitir que o **admin** veja e gerencie quem tem acesso à empresa: cada linha mostra a pessoa, telefone e seus **papéis** (Admin/Motorista) ou o status `Convite enviado`. A busca filtra por nome/telefone; o FAB abre o convite. Cada linha leva ao detalhe para editar papéis, reenviar convite ou desativar.

## Navegação (de / para)
- **Chega de:** `13-painel.html` (link-row "Usuários" na seção Gestão); `17-avisos.html` (notificação "Convite aceito").
- **Vai para:**
  - `13-painel.html` — `.ab-back` (Voltar).
  - `20-usuario-detalhe.html` — qualquer `.row` da lista.
  - `19-usuario-novo.html` — `.fab` (Convidar usuário).

---

## Componentes

### 1. App bar — voltar + título
- **Propósito:** identificar a seção e voltar ao Painel.
- **Design system:** `.appbar`, `.ab-back` (44px, `aria-label="Voltar"`), `.ab-titles`, `.ab-kicker`, `.appbar h1`.
- **Copy:** kicker `Laticínio Boa Serra` · título `Usuários`.
- **Interação/navegação:** Voltar → `13-painel.html`.

### 2. Busca
- **Propósito:** filtrar a lista por pessoa ou telefone.
- **Design system:** `.search.mt4` (ícone de lupa + `input`).
- **Copy:** placeholder `Buscar pessoa ou telefone`.
- **Acessibilidade:** campo de texto único; recomenda-se `accessibilityLabel` no app real.

### 3. Contador da seção
- **Design system:** `.section-label`.
- **Copy/dados (exemplo):** `4 pessoas`.

### 4. Lista de pessoas (linhas)
- **Propósito:** prestação de contas da equipe — pessoa, telefone e papéis/status.
- **Design system:** `<a>` `.row` com `.r-lead` (avatar de iniciais; variações de cor `.av-a`/`.av-b`/`.av-c`/`.av-d`), `.r-main`>`.r-title`/`.r-sub.num` (telefone tabular), `.r-trail` com `.rolechips` (flex de chips à direita) usando `.chip.brand` (Admin), `.chip` neutro (Motorista) e `.chip.warn` com `.dot` (Convite enviado).
- **Copy/dados (exemplo):**
  - Antônio Silva · `(34) 9 8123-4567` · chips `Admin` + `Motorista` (mesmo usuário com dois papéis).
  - Carla Nunes · `(34) 9 9550-1180` · chip `Motorista`.
  - Marcos Teles · `(34) 9 9712-4408` · chip `Convite enviado` (pendente).
  - Lúcia Ramos · `(34) 9 8841-0092` · chip `Admin`.
- **Acessibilidade:** linha inteira clicável; telefone com tabular-nums (`.num`); chips comunicam papel/status por texto (não só cor).
- **Interação/navegação:** qualquer linha → `20-usuario-detalhe.html`.
- **Regra de domínio:** um mesmo usuário pode acumular papéis admin + motorista — ver [Q9](../02-arquitetura-e-dominio.md).

### 5. FAB — convidar usuário
- **Propósito:** ação principal da tela (adicionar pessoa à empresa).
- **Design system:** `.fab` (ícone +), `aria-label="Convidar usuário"`.
- **Interação/navegação:** → `19-usuario-novo.html`.
- **Regra de domínio:** admin convida usuários **da própria companhia** — ver [C5](../05-revisao-de-consistencia.md), [Q8](../02-arquitetura-e-dominio.md).

---

## Estados
- **Padrão:** lista com pessoas ativas e seus papéis.
- **Convite pendente:** chip `.warn` "Convite enviado" no lugar dos chips de papel (pessoa ainda não aceitou).
- **Busca ativa (esperado):** lista filtrada por nome/telefone (não implementado no protótipo).
- **Vazio (esperado):** sem resultados de busca / empresa sem usuários (não desenhado no protótipo).

## Multiplataforma (iOS / Android · React Native)
- **Status bar:** `[data-statusbar]` via `data-platform` (`ios`) / `?p=android`. Em RN: `StatusBar` + `SafeAreaView`.
- **Áreas seguras:** sem `.home-indicator` nesta tela; no Android usar insets do sistema. Posicionar o FAB respeitando `safe-area-inset-bottom`.
- **Sem tab bar:** tela de pilha (push a partir do Painel); usa `.ab-back` em vez de tabs.
- **Alvos de toque:** `.ab-back` 44px; linhas com altura confortável; FAB ≥56px cobre 44px/48dp.
- **Mapa RN:** lista → `FlatList` com `Pressable`; busca → `TextInput` controlado (filtro client/server); chips → `View`/`Text`; FAB → `Pressable` flutuante; diferenças finas via `Platform.select`.

## Acessibilidade
- `.ab-back` com `aria-label="Voltar"`; FAB com `aria-label`.
- Papéis e status por chip textual, não apenas cor.
- Foco visível por teclado (camada global `app.css`); alvos amplos.

## Regra de domínio relacionada
- [`ref/02-arquitetura-e-dominio.md`](../02-arquitetura-e-dominio.md) — **Q8** multi-tenant (`company_id`), **Q9** papéis admin/motorista (mesmo usuário pode ser os dois).
- [`ref/05-revisao-de-consistencia.md`](../05-revisao-de-consistencia.md) — **C5** admin convida usuários da própria companhia.
- Telas relacionadas: [`19-usuario-novo.md`](19-usuario-novo.md), [`20-usuario-detalhe.md`](20-usuario-detalhe.md).
