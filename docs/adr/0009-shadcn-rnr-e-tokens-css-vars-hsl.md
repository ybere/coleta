# shadcn/ui (web) e react-native-reusables (mobile) sobre tokens como CSS variables HSL

O frontend deixou de escrever cada primitiva de UI à mão. O `apps/web` adota **shadcn/ui** e o
`apps/mobile` adota **react-native-reusables** (RNR) — a dupla que dá paridade de API e estética entre
as plataformas sem abrir mão do princípio que rege o resto do repo: o código dos componentes é
**vendorizado** (copy-paste, vive no nosso `src/components/ui`), não um pacote de runtime opaco. Ambos
falam o mesmo esquema de tema — **CSS variables em HSL** com pares cor/foreground e dark mode
(`--primary`, `--primary-foreground`, `--ring`, `--radius`) — enquanto `@coleta/tokens` era hex com
nomes próprios (`primary`, `surface`, `muted`, `milk`, `*Wash`, `*Ink`) num preset CJS único
compartilhado por Vite (web) e NativeWind/Metro (mobile).

A decisão é **derivar** o esquema shadcn da mesma fonte única, não fork á-la: `tokens.ts` continua o
único lugar onde uma cor nasce (hex canônico); o HSL é calculado a partir dele e as CSS variables são
geradas por código, guardadas pelo mesmo teste anti-drift que já protege a ponte tokens↔preset.

```
tokens.ts (hex, fonte única)
  └─ hexToHslTriple()  → '<H S% L%>'        (packages/tokens/src/hsl.ts)
  └─ semantic{light,dark} (referencia primitivos por NOME)   (semantic.ts)
        └─ buildThemeCss() → :root{…} .dark{…}   (theme-css.ts)
              ├─ apps/web/src/index.css
              └─ apps/mobile/global.css
  tailwind-preset.cjs  → cada cor vira 'hsl(var(--x))'   (Vite + NativeWind)
```

## Considerações

- **Por que derivar HSL, e não reautorar os tokens em HSL.** Reescrever `tokens.ts` para HSL apagaria os
  comentários que ligam cada valor ao oklch do protótipo e criaria uma segunda fonte a manter em sincronia
  manual. Uma função pura `hexToHslTriple` mantém o hex como verdade e o HSL como consequência — o mesmo
  padrão de "uma fonte, uma ponte testada" que o `tailwind-preset.cjs` já encarna. O shadcn consome
  `hsl(var(--x))`, então o triplo `<H S% L%>` (sem o wrapper `hsl()`) é exatamente o que a variable guarda.

- **A colisão do `primary` some por indireção.** O shadcn assume `primary = hsl(var(--primary))`; hoje
  `primary` é hex direto no preset. Trocar o valor do preset para `hsl(var(--primary))` — com `--primary`
  = HSL de `#0d6f45` — deixa `bg-primary` renderizando o mesmo verde de sempre e, de brinde, habilita o par
  `--primary-foreground` que os componentes shadcn esperam. Nenhuma tela muda.

- **A colisão do `muted` foi resolvida pela semântica canônica.** No nosso vocabulário `muted` (#626c64)
  era **cor de texto** (`text-muted`, ~53 usos); no shadcn `muted` é **fundo** sutil e `muted-foreground`
  é o texto. Escolhemos alinhar ao shadcn: `--muted-foreground` recebe o #626c64 (a cor não muda) e
  `--muted` passa a ser `surface2`. Um codemod mecânico troca `text-muted → text-muted-foreground` no
  código de feature. A alternativa — manter `muted`=texto e adaptar cada componente vendorizado — evitaria
  o codemod mas cobraria fricção a cada componente novo e divergiria do que o CLI/MCP gera.

- **Por que o `--radius` não usa a cadeia `calc()` do shadcn.** O shadcn deriva `rounded-sm/md/lg` de um
  `--radius` via `calc()`. Adotar isso redefiniria nossa escala px (`sm=12 / DEFAULT=18 / lg=26`).
  Emitimos `--radius: 18px` só para satisfazer o esquema, mas mantemos nosso `borderRadius` no preset;
  como somos donos dos componentes, ajustamos o `rounded-md` deles para a nossa escala na hora de instalar.

- **Dark mode é `class` nos dois apps, e a paleta escura começa mínima.** `darkMode: ['class']` no web e
  `darkMode: 'class'` no mobile (NativeWind v4 lê `.dark` do CSS de entrada). O `semantic.dark` inverte
  `background↔foreground` e deriva superfícies/estados dos primitivos que já temos; onde falta um primitivo
  escuro dedicado, ele parte do claro e será refinado depois — dívida visual explícita, que não bloqueia a
  fundação.

- **spacing/fontSize/borderRadius seguem px literais.** Só as **cores** passam por CSS variables. As
  escalas de espaçamento (que sombreiam de propósito os defaults em rem do Tailwind, mantendo `p-4`=16px e
  `h-tap`=56px) e de tipografia continuam valores fixos no preset — não há motivo para indireção ali.

Relacionado: [ADR-0003](0003-contratos-zod-fonte-unica.md) — a mesma disciplina de fonte única e teste que
falha em drift, agora aplicada ao tema. O preset permanece CJS de propósito, para ser `require`-ado tanto
pelo Vite quanto pelo Metro.
