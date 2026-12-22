# Question Bank

Um app de estudo para provas de múltipla escolha, com sessões de prática, simulados cronometrados, caderno de erros e estatísticas.

[English](README.md) · **Português**

[![CI](https://github.com/gustavodias-hash/question-bank/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/gustavodias-hash/question-bank/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

**[Abrir a demo](https://banco-questoes.gustavoabreudias86.workers.dev)**, sem precisar de conta

<p>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/practice-desktop-dark-pt.webp">
  <img src="docs/screenshots/practice-desktop-light-pt.webp" alt="Sessão de prática: uma questão de física com a figura de um circuito RC e uma alternativa marcada">
</picture>
</p>

> As questões, as provas e as instituições da demo são fictícias.

O Question Bank reúne questões de prova em um só lugar e as transforma em prática, simulados e revisões. Cada resposta registra o quanto você tinha certeza, então um chute certo pesa menos do que algo que você sabe. O app completo é privado do dono, com login do Google, e a demo pública tem as mesmas telas com dados de exemplo. A interface é em inglês e em português do Brasil, onde o app se chama Banco de Questões.

**Stack:** TypeScript, React, Next.js (App Router, sobre vinext), Tailwind CSS, Cloudflare Workers, D1 e R2.

## Experimente

Abra a [demo](https://banco-questoes.gustavoabreudias86.workers.dev) e clique em **Explorar modo demo** (**Try Demo**, em inglês). Ela vem com questões de algoritmos, cálculo, matemática discreta e física, 15 em português e 15 em inglês, e com um histórico de respostas, então as estatísticas e a fila de revisão já aparecem preenchidas.

Você pode responder, criar, importar e apagar o que quiser. As mudanças ficam só no seu navegador, e **Restaurar demo** traz os dados iniciais de volta.

## Recursos

- Sessões de prática montadas com filtros combinados: idioma da questão, disciplina, assunto, banca, ano, dificuldade, seu próprio histórico e texto livre
- Simulados divididos por disciplina, com cronômetro ou tempo limite, e as notas dos anteriores
- Caderno de erros com as questões que você errou, chutou ou marcou
- Fila de revisão ordenada por regras fixas, a partir do seu histórico, do tempo desde a última revisão e do seu domínio de cada assunto
- Estatísticas com acerto, domínio ponderado pela certeza, tendência diária e os assuntos em que focar
- Importação de TXT, DOCX e PDF, com busca de duplicatas e uma revisão antes de qualquer questão entrar no banco
- Temas claro e escuro

## Telas

<table>
  <tr>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/mock-exam-desktop-dark-pt.webp">
        <img src="docs/screenshots/mock-exam-desktop-light-pt.webp" alt="Simulado em andamento, com a barra de progresso, o cronômetro e o mapa das dez questões">
      </picture>
      <br><sub>Simulado em andamento</sub>
    </td>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/analytics-desktop-dark-pt.webp">
        <img src="docs/screenshots/analytics-desktop-light-pt.webp" alt="Estatísticas, com acerto, domínio, tendência diária e assuntos em foco">
      </picture>
      <br><sub>Estatísticas</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/review-desktop-dark-pt.webp">
        <img src="docs/screenshots/review-desktop-light-pt.webp" alt="Revisão recomendada, com a fila de questões e os assuntos prioritários">
      </picture>
      <br><sub>Revisão recomendada</sub>
    </td>
    <td width="50%" align="center">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/practice-mobile-dark-pt.webp">
        <img src="docs/screenshots/practice-mobile-light-pt.webp" width="160" alt="A mesma sessão de prática no celular">
      </picture>
      <br><sub>Prática no celular</sub>
    </td>
  </tr>
</table>

## Como funciona

```mermaid
flowchart LR
    B["Navegador"] -->|HTTPS| S["Worker do Site<br/>login, sessão e páginas"]
    S -->|"Service Binding<br/>e segredo compartilhado"| A["Worker da API<br/>regras e SQL, sem endereço público"]
    A --> D1[("D1<br/>questões e respostas")]
    A --> R2[("R2<br/>imagens")]
    B -.->|"sessão demo"| I[("IndexedDB<br/>dados de exemplo")]
```

O Worker do Site confere a sessão, serve as páginas e repassa cada requisição ao Worker da API, que guarda as regras e conversa com o banco. Uma sessão demo nunca chega até lá, porque as requisições dela são respondidas dentro do navegador. As partes estão descritas em [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md#architecture), em inglês.

## Decisões técnicas

- **API sem endereço público.** Só o Site alcança o Worker da API, por um Service Binding. Mesmo assim, a API confere um segredo compartilhado e responde a uma lista fixa de rotas.
- **Demo sem servidor.** O visitante ganha um espaço que pode alterar sem tocar no banco do dono. A demo implementa a mesma API sobre o IndexedDB e usa o mesmo código de correção, métricas e importação, e os testes conferem que uma sessão demo nunca chama a API.
- **Consultas que cabem no plano gratuito.** Nele, o D1 aceita 50 consultas por requisição e 100 parâmetros por consulta. Um filtro vai como um único parâmetro JSON, cada documento importado é gravado em um só lote, e um teste falha quando uma rota passa do número de consultas dela.
- **Regras em vez de IA na fila de revisão.** O mesmo histórico dá sempre a mesma ordem, e cada questão mostra a sua pontuação.
- **Contraste conferido por testes.** Os dois temas saem de um só conjunto de cores, e um teste falha quando um texto fica abaixo de 4,5:1 ou a borda de um controle abaixo de 3:1.

## Qualidade

- **Testes:** a cada push, o CI confere os tipos, o estilo e as dependências, testa a interface, o login e a demo, roda a API com um banco local temporário e abre o app montado em um navegador de verdade para percorrer os fluxos principais só pelo teclado.
- **Velocidade:** com 100 visitantes simultâneos em produção, 95% das requisições levaram até 113 ms e nenhuma falhou, em 21/12/2026. O método, as notas do Lighthouse e o custo de cada consulta estão em [docs/performance.md](docs/performance.md).
- **Segurança:** Content Security Policy restrita, limites de requisições e imagens conferidas pelo conteúdo e guardadas sem metadados. Os detalhes estão em [docs/infrastructure.md](docs/infrastructure.md#security).
- **Privacidade:** sem analytics e sem cookies de rastreamento. O que é guardado, e por quanto tempo, está em [docs/privacy.md](docs/privacy.md).

## Desenvolvimento

Com Node.js 22.19 ou mais novo:

```sh
git clone https://github.com/gustavodias-hash/question-bank.git
cd question-bank
npx --yes pnpm@11.25.0 install --frozen-lockfile
npm test
```

Para rodar o app, é preciso criar dois arquivos pequenos de configuração e um banco local. Os passos, os comandos, a estrutura do projeto e a publicação estão em [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md), em inglês.

## Como foi feito

Eu defini o produto, as funcionalidades e as regras. O código foi escrito com agentes de IA, principalmente o Claude Code, e eu revisei cada mudança.

## Créditos

As fontes são [Source Serif 4](https://github.com/adobe-fonts/source-serif), [Source Sans 3](https://github.com/adobe-fonts/source-sans) e [Source Code Pro](https://github.com/adobe-fonts/source-code-pro), da Adobe, sob a SIL Open Font License 1.1. A interface usa [shadcn/ui](https://ui.shadcn.com), [Radix UI](https://www.radix-ui.com) e [Lucide](https://lucide.dev), e os arquivos PDF são lidos com o [PDF.js](https://mozilla.github.io/pdf.js/), da Mozilla, sob a Apache License 2.0.

## Licença

MIT © 2026 [Gustavo Abreu Dias](https://github.com/gustavodias-hash)
