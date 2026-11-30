# Exile Compass

Aplicação para importar e comparar builds de Path of Exile, simular alterações e gerar recomendações. O projeto tem uma API Node.js/TypeScript e uma interface Angular.

## Organização do projeto

| Caminho | Responsabilidade |
| --- | --- |
| `src/` | API e regras de negócio: builds, motor de cálculo, recomendações e simulações. |
| `frontend/` | Interface Angular, componentes, serviços e recursos visuais. |
| `tests/` | Testes automatizados da API e fixtures. |
| `docs/` | Planos e documentação técnica. |
| `GPT/` | Cópia plana de arquivos alterados, mantida para consulta. |

Novas funcionalidades devem manter a lógica de negócio em `src/`, a apresentação em `frontend/` e testes de comportamento em `tests/`. Documente decisões e mudanças de fluxo em `docs/` quando necessário.

## Fluxo de branches e commits

`master` é a branch principal e deve conter o código integrado. Para cada alteração, crie uma branch a partir de `master`, faça commits focados e abra um pull request para revisão antes de integrar. Sincronize a branch com `master` antes de concluir o pull request.

Nomeie branches em minúsculas, sem espaços, no formato `<tipo>/<descricao-curta>`. Use `feat/` para funcionalidades, `fix/` para correções, `docs/` para documentação, `refactor/` para reorganização de código e `chore/` para manutenção. Exemplo: `feat/comparacao-de-builds`.

Use Conventional Commits no formato `<tipo>(<escopo opcional>): <descrição no imperativo>`. Os tipos usuais são `feat`, `fix`, `docs`, `refactor`, `test` e `chore`. Prefira um escopo como `frontend`, `api` ou `builds` quando ele tornar o assunto mais claro. Exemplos:

```text
feat(builds): adicionar comparação de variantes
fix(api): tratar falha na importação
docs: definir fluxo de branches e commits
```

Antes de abrir o pull request, rode `npm run typecheck` e `npm test` na raiz. Para mudanças no frontend, rode também os comandos de verificação disponíveis em `frontend/package.json`.

## Execução local

```powershell
# backend
npm install
npm run typecheck
npm test
npx tsx src/server.ts

# frontend (in a second terminal)
cd frontend
npm install
npm start
```

The Angular standalone frontend uses Signals, HttpClient, Router, responsive SCSS and a custom dark Path of Exile inspired visual system. Development requests under `/api` are proxied to `http://localhost:3000`.

The recommendation engine validates inputs, normalizes DPS/EHP/life/Maximum Hit Taken before scoring, uses percentage point deltas for resistances/block/hit chance, keeps unpriced recommendations separate, preserves equipment metadata, isolates candidate failures, applies combat configuration through the PoB adapter, and exposes cancellable local jobs at `/api/recommendations/jobs`.

## Arquivos alterados

Veja `GPT/` para uma cópia plana dos arquivos alterados.

## Engine health and recommendation jobs

`GET /api/health` reports backend availability, Docker availability, the configured PoB image, the configured PoB directory, and the effective read-only engine configuration. The `engine` field is `ready` only when all required local resources are detected; it does not claim that a calculation has been executed.

Recommendation jobs expose `processed`, `total`, `failed`, and `skipped` counters. Cancelling a running job requests cancellation and leaves the job running until the active PoB operation finishes. Clients must avoid overlapping polls and stop polling when the page is destroyed.
