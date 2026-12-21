# Question Bank

Um app de estudo para quem se prepara para provas de múltipla escolha: sessões de prática, simulados cronometrados, caderno de erros e estatísticas.

[English](README.md) · **Português**

[![CI](https://github.com/gustavodias-hash/question-bank/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/gustavodias-hash/question-bank/actions/workflows/ci.yml)
![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)
![TypeScript 5.9](https://img.shields.io/badge/TypeScript-5.9-3178c6?logo=typescript&logoColor=white)
![Next.js 16](https://img.shields.io/badge/Next.js-16.3-000000?logo=nextdotjs&logoColor=white)
![React 19](https://img.shields.io/badge/React-19.2-149eca?logo=react&logoColor=white)
![Tailwind CSS 4](https://img.shields.io/badge/Tailwind%20CSS-4.2-06b6d4?logo=tailwindcss&logoColor=white)
![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers%20%C2%B7%20D1%20%C2%B7%20R2-f38020?logo=cloudflare&logoColor=white)

**Demo:** https://banco-questoes.gustavoabreudias86.workers.dev

![Sessão de prática com a figura de um circuito RC, tipografia editorial e alternativas](docs/screenshots/practice-desktop-light.webp)

> A demo usa 15 questões originais de exemplo e instituições fictícias. Clique em **Explorar modo demo** (em inglês, **Try Demo**) na tela de entrada: não precisa de conta.

## Visão geral

O Question Bank ("Banco de Questões" na interface em português) reúne questões de prova em um só lugar e as transforma em sessões de prática, simulados e revisões. Ele roda inteiro em Cloudflare Workers, D1 e R2.

O app completo é privado do dono, com login do Google. A demo pública cria um workspace de exemplo (Algoritmos, Cálculo, Matemática Discreta e Física) no IndexedDB do seu navegador, e tudo o que você faz nela, inclusive criar questões, importar arquivos e fazer simulados, fica salvo só nesse navegador. **Restaurar demo** volta aos dados iniciais.

## Funcionalidades

| Funcionalidade | O que faz |
|---|---|
| **Prática** | Sessões montadas com filtros combinados: busca em texto livre (sem diferenciar acentos nem maiúsculas), disciplinas, assuntos e subassuntos, além de banca, instituição, prova, cargo, dificuldade, ano e histórico de tentativas (já erradas, marcadas para revisão, com comentário). A resposta aparece depois que você confirma, junto com o seu grau de certeza (seguro, dúvida, chute). |
| **Simulados cronometrados** | Distribuição automática ou personalizada em blocos por disciplina, cronômetro opcional, os mesmos filtros de catálogo e um histórico dos simulados concluídos com as notas. |
| **Caderno de erros e revisão** | O caderno reúne as questões erradas, respondidas com dúvida ou no chute, e as marcadas à mão. A fila de revisão recomendada ordena as questões por histórico de tentativas, tempo desde a última revisão, domínio do assunto e marcações manuais, com regras determinísticas e sem IA. |
| **Estatísticas** | Acerto bruto e uma nota de domínio ponderada pelo grau de certeza, gráfico de tendência diária, assuntos mais fortes e mais fracos e detalhamento por disciplina, assunto e subassunto. |
| **Importação em lote** | Arquivos TXT, DOCX e PDF são lidos no navegador (mammoth, pdf.js) e viram candidatas em uma área de conferência. Cada candidata é comparada com o banco para achar duplicatas (igualdade após normalização ou similaridade de tokens ≥ 0,92) antes de você revisar, classificar e confirmar. |
| **Interface bilíngue** | Inglês por padrão, com português do Brasil na barra lateral ou em Configurações. Datas e números seguem o idioma, e as mensagens de erro da API são traduzidas na saída. |
| **Temas claro e escuro** | Um só conjunto de tokens (`app/globals.css`) para os dois temas. A escolha é copiada para um cookie, então até a tela de entrada abre no tema certo. |

## Telas

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/analytics-desktop-dark.webp" alt="Estatísticas no tema escuro: métricas gerais, gráfico de tendência do acerto bruto e do domínio, assuntos em foco"><br><sub><b>Estatísticas</b> (escuro): métricas gerais, tendência diária e assuntos em foco</sub></td>
    <td width="50%"><img src="docs/screenshots/mock-exams-desktop-light.webp" alt="Montagem de simulado: distribuição, disciplinas, cronômetro, filtros de catálogo e histórico de tentativas"><br><sub><b>Simulados</b>: distribuição, cronômetro, filtros de catálogo e histórico de tentativas</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/question-bank-desktop-light.webp" alt="Banco de questões: busca, filtros de status e comentário, lista de questões com ações"><br><sub><b>Banco de questões</b>: busca, filtros e a lista de questões</sub></td>
    <td width="50%" align="center"><img src="docs/screenshots/practice-mobile-dark.webp" width="260" alt="Sessão de prática em um celular de 390 px no tema escuro"><br><sub><b>Celular</b> (escuro, 390 px): sessão de prática com figura e alternativas</sub></td>
  </tr>
</table>

## Stack

| Camada | Tecnologia |
|---|---|
| Framework | Next.js 16.3.4 App Router sobre [vinext](https://github.com/cloudflare/vinext) 1.0.0-beta.5 (Vite 8.0.13) |
| Interface | React 19.2.6, Tailwind CSS 4.2.1, primitivos do Radix UI (shadcn/ui), lucide-react, Recharts 3, sonner |
| Execução | Cloudflare Workers (Wrangler 4.92.0), Service Bindings, D1, R2 |
| Dados | Drizzle Kit 0.31.10 para o schema e as migrations; SQL puro em tempo de execução |
| Importação | mammoth (DOCX), pdfjs-dist (PDF) |
| Linguagem e ferramentas | TypeScript 5.9.3, ESLint 9, Node.js ≥ 22.13, pnpm 11.25.0 |

## Decisões técnicas

### Arquitetura

```mermaid
flowchart LR
    B["Navegador"]
    subgraph SITE["Worker do Site · banco-questoes"]
        G["Portão de acesso<br/>Google OAuth (PKCE) + cookie de sessão assinado"]
        V["App vinext (Next.js App Router)<br/>páginas + proxies /api/*"]
        G --> V
    end
    subgraph API["Worker da API · banco-questoes-api-v2<br/>sem URL pública (workers_dev: false)"]
        R["Lista de rotas permitidas<br/>handlers de domínio /v1/*"]
    end
    D1[("Cloudflare D1<br/>SQLite")]
    R2[("Cloudflare R2<br/>imagens das questões")]
    IDB[("IndexedDB<br/>workspace da demo")]

    B -->|HTTPS| G
    V -->|"Service Binding<br/>+ segredo Bearer (comparação em tempo constante)"| R
    R --> D1
    R --> R2
    B -.->|"sessão demo: /api/* respondido no navegador"| IDB
```

- **Worker do Site** (`site/worker.ts`, `site/auth.ts`). Todo pedido que não é arquivo estático passa pelo portão. Ele cuida do login do Google (Authorization Code + PKCE, cookie `state` assinado, lista de e-mails permitidos), verifica o cookie de sessão assinado com HMAC, remove os cabeçalhos de identidade enviados pelo cliente e grava os confiáveis. Páginas sem sessão redirecionam para a tela de entrada, e chamadas de API recebem `401`.
- **Proxies** (`app/api/**/route.ts`) não têm regra de negócio. Cada um troca `/api/x` por `/v1/x`, acrescenta o segredo Bearer compartilhado e chama o Worker da API pelo Service Binding.
- **Worker da API** (`worker/`) confere o token Bearer com uma comparação em tempo constante e despacha por uma lista explícita de rotas (regex) para os handlers em `worker/domain/api/**`, que executam SQL no D1 e guardam as imagens no R2.
- **O modo demo** é um caminho separado. Uma sessão demo nunca chega ao Worker da API (veja abaixo).

### Decisões

- **Uma API privada, sem rota pública.** O `worker/wrangler.jsonc` define `workers_dev: false` e `preview_urls: false`, então o Worker da API só é alcançado pelo Service Binding do Site. O Site valida a sessão primeiro. A API ainda exige o segredo Bearer, comparado em tempo constante.
- **SQL puro no D1, Drizzle só para o schema.** `db/schema.ts` e o `drizzle-kit` geram as migrations em `drizzle/`. Em tempo de execução, os handlers usam o binding do D1 direto, com prepared statements, e nenhum deles importa `drizzle-orm`.
- **Feito para os limites do plano gratuito do D1:**
  - *100 parâmetros por query:* listas de IDs e filtros de catálogo vão como um único parâmetro JSON, expandido no SQL com `IN (SELECT value FROM json_each(?))`. Assim, um filtro custa um parâmetro, não importa quantos valores tenha.
  - *50 queries por invocação:* cada documento importado é gravado com um único `db.batch()`, que o D1 conta como uma query e executa como uma transação. As linhas do lote apontam para o registro pai com subqueries `(SELECT MAX(id) …)`, porque `last_insert_rowid()` muda a cada linha inserida, inclusive as alternativas. Cada pedido tem limite de 40 questões na conferência e 2 confirmações, e a interface divide seleções maiores em lotes (`lib/import-batch.ts`).
- **Demo equivalente no navegador.** `lib/demo/` reimplementa a API sobre um estado em memória salvo no IndexedDB. Ela reaproveita os mesmos módulos puros de correção, métricas, validação e leitura de importação e repete os contratos JSON e as mensagens de erro da API, então a interface e a tradução se comportam do mesmo jeito. O isolamento tem duas camadas. No navegador, um interceptador de `fetch` só é montado em sessões demo. No servidor, o proxy responde a toda sessão que não é do dono pela camada demo, antes de tocar no segredo da API ou no Service Binding. Os testes garantem zero chamadas à API para a demo e para papéis desconhecidos.
- **Sem CDN de terceiros para fontes ou arquivos.** Source Serif 4, Source Sans 3 e Source Code Pro são servidas pelo próprio site como subconjuntos WOFF2 variáveis (latin, latin-ext e greek) em `public/fonts/`.
- **Contraste garantido por testes.** Os testes do design system leem os tokens do tema e exigem ≥ 4,5:1 para pares de texto e estado e ≥ 3:1 para bordas de controles, anéis de foco e bordas semânticas, nos dois temas.
- **Exibição segura do conteúdo das questões.** Enunciados, textos-base e comentários passam pelo `StudyText` (`components/shared/study-text.tsx`), que monta blocos de código e parágrafos só com nós de texto do React. Conteúdo do usuário nunca passa por `dangerouslySetInnerHTML`.
- **Uploads conferidos pela assinatura.** Imagens destinadas ao R2 precisam bater com o tipo declarado nos bytes iniciais (cabeçalho PNG, JPEG `FF D8 FF`, `RIFF…WEBP`), na extensão e no limite de 8 MB (`lib/media-validation.ts`). As mídias são servidas com `nosniff`.

## Qualidade

Medido em 21/12/2026. O workflow de CI roda as quatro verificações a cada push e pull request para a `main`.

| Verificação | Resultado |
|---|---|
| `npm test`: suíte do Site (`node:test` com remoção de tipos, JSDOM) | 825 testes passando |
| `npm run test:worker`: integração do Worker da API no Miniflare com D1/R2 descartáveis | 23 testes passando |
| `npm run typecheck` (`tsc --noEmit`) | 0 erros |
| `npm run lint` | limpo |

## Como rodar

Requisitos: Node.js ≥ 22.13.0 e pnpm 11.25.0 (fixado com o `pnpm-lock.yaml`).

```sh
npx --yes pnpm@11.25.0 install --frozen-lockfile
```

1. Crie os arquivos de ambiente, ignorados pelo Git, a partir dos modelos (nenhum valor real está no repositório):
   - `.dev.vars` a partir de `frontend.dev.vars.example` (Site: URL local da API, segredo compartilhado, segredo de sessão, `LOCAL_MOCK_AUTH="1"`);
   - `worker/.dev.vars` a partir de `worker/dev.vars.example` (`API_SHARED_SECRET`, o mesmo valor de `BANCO_QUESTOES_API_SECRET` do Site).
2. Gere o Worker da API e aplique as migrations em um D1 **local**:

   ```sh
   node worker/build.mjs
   node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 migrations apply DB --local --config worker/wrangler.jsonc --persist-to .wrangler/worker-state
   ```

3. Rode os dois Workers, em dois terminais:

   ```sh
   # Worker da API em 127.0.0.1:8787 (D1/R2 do Miniflare)
   node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js dev --config worker/wrangler.jsonc --local --persist-to .wrangler/worker-state --ip 127.0.0.1 --port 8787 --inspector-port 0

   # Site em http://localhost:5173
   npm run dev
   ```

4. Entre localmente em `http://localhost:5173/auth/dev-login?return_to=/`. Essa rota só existe em HTTP de loopback com `LOCAL_MOCK_AUTH="1"` e devolve 404 em qualquer outro lugar. O **modo demo** também funciona localmente.

Testes e builds:

```sh
npm test                 # suíte do Site
npm run test:worker      # gera o Worker da API e o executa no Miniflare
npm run typecheck
npm run lint
npm run build            # Site → dist/client + dist/server (dist/server/wrangler.json)
node worker/build.mjs    # Worker da API → worker/dist/index.js
npm run db:generate      # nova migration depois de editar db/schema.ts
```

## Publicação

**Ordem de publicação: primeiro o Worker da API, depois o Site.** O Service Binding do Site só funciona quando o `banco-questoes-api-v2` existe, e uma versão nova do Site pode depender de rotas novas da API.

1. Worker da API: `node worker/build.mjs`, aplique as migrations novas com `wrangler d1 migrations apply DB --remote --config worker/wrangler.jsonc` e depois `wrangler deploy --config worker/wrangler.jsonc`.
2. Site: `npm run build` e depois `wrangler deploy --config dist/server/wrangler.json`.

Os segredos de produção são definidos com `wrangler secret put`, nunca na configuração: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `SESSION_SECRET`, `ALLOWED_GOOGLE_EMAIL` e `BANCO_QUESTOES_API_SECRET` no Site, e `API_SHARED_SECRET` no Worker da API. Veja em `docs/infrastructure.md` todos os bindings e recursos, e em `CLAUDE.md` as notas completas de arquitetura e as convenções (os dois em inglês).

## Estrutura

```text
app/          páginas e proxies /api/* (Next.js App Router)
components/   uma pasta por página, mais shell/, shared/, providers/, demo/ e ui/ (shadcn)
lib/          lógica pura, catálogos de i18n, workspace da demo e helpers de servidor
site/         entrada do Worker do Site, login do Google e controle de sessão
worker/       Worker da API: lista de rotas e handlers de domínio /v1/*
db/, drizzle/ schema e migrations
tests/        suítes node:test, fixtures e helpers
docs/         infraestrutura, formato de importação e prints
scripts/      dev, build, instalação e testes
```

## Como foi feito

Eu defini o produto, as funcionalidades e as regras. O código foi escrito com agentes de IA, principalmente o Claude Code, e eu revisei cada mudança.

## Créditos

- Fontes: [Source Serif 4](https://github.com/adobe-fonts/source-serif), [Source Sans 3](https://github.com/adobe-fonts/source-sans) e [Source Code Pro](https://github.com/adobe-fonts/source-code-pro), da Adobe, sob a SIL Open Font License 1.1.
- Primitivos de interface: [shadcn/ui](https://ui.shadcn.com) sobre [Radix UI](https://www.radix-ui.com), com ícones [Lucide](https://lucide.dev).
- Worker de PDF em `public/`: [PDF.js](https://mozilla.github.io/pdf.js/), da Mozilla, sob a Apache License 2.0.

## Licença

MIT © 2026 [Gustavo Abreu Dias](https://github.com/gustavodias-hash)
