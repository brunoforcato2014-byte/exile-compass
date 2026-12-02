# Exile Compass

Aplicação para importar e comparar builds de Path of Exile, simular alterações e gerar recomendações. O projeto tem uma API Node.js/TypeScript e uma interface Angular.

## Organização do projeto

| Caminho | Responsabilidade |
| --- | --- |
| `src/` | API e regras de negócio: builds, motor de cálculo, recomendações e simulações. |
| `frontend/` | Interface Angular, componentes, serviços e recursos visuais. |
| `tests/` | Testes automatizados da API e fixtures. |
| `docs/` | Planos e documentação técnica. |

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

### Modo servidor (padrão)

```powershell
# terminal 1: API Node.js; cálculos exigem Docker configurado
npm install
npm run dev

# terminal 2: Angular
cd frontend
npm install
npm start
```

Abra `http://localhost:4200/`. O modo servidor continua o padrão; requisições `/api` são encaminhadas à API em `localhost:3000`. Em Settings, o motor Browser continua disponível como opção experimental.

### Modo standalone (preview)

```powershell
# na raiz, após instalar as dependências da raiz e de frontend/
npm run dev:standalone
# equivalente: npm run dev:all:standalone
```

Abra `http://localhost:4202/`. Esse comando valida a release WASM em `D:/Meu/compass-core-build/releases`, gera o build estático Angular e o serve com os artefatos versionados. Não inicia a API Node.js nem usa Docker. Se a release estiver ausente ou incompleta, o comando termina com uma mensagem de diagnóstico antes de iniciar o servidor. Defina `COMPASS_CORE_RELEASES` para usar outra pasta de releases. Para gerar a release experimental, consulte [experimental/compass-core/README.md](experimental/compass-core/README.md). Reinicie o comando após alterar o código do frontend; esse servidor não faz rebuild automático.

`dev:all:standalone` é um alias do mesmo fluxo: frontend e artefatos locais, sem backend.

No standalone, importação e cálculo ocorrem no navegador. Comparação, simulador e recomendações ainda exigem o modo servidor. Para detalhes e evidências, consulte [docs/browser-standalone.md](docs/browser-standalone.md).

The recommendation engine validates inputs, normalizes DPS/EHP/life/Maximum Hit Taken before scoring, uses percentage point deltas for resistances/block/hit chance, keeps unpriced recommendations separate, preserves equipment metadata, isolates candidate failures, applies combat configuration through the PoB adapter, and exposes cancellable local jobs at `/api/recommendations/jobs`.

## Engine health and recommendation jobs

`GET /api/health` reports backend availability, Docker availability, the configured PoB image, the configured PoB directory, and the effective read-only engine configuration. The `engine` field is `ready` only when all required local resources are detected; it does not claim that a calculation has been executed.

Recommendation jobs expose `processed`, `total`, `failed`, and `skipped` counters. Cancelling a running job requests cancellation and leaves the job running until the active PoB operation finishes. Clients must avoid overlapping polls and stop polling when the page is destroyed.
