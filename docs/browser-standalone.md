# Sprint 03.2.4 — Standalone Browser Preview

## Implementação

O build estático standalone inicia com Compass Core (`legacy`) como motor obrigatório. O importador XML compartilhado em `src/builds/importer-core.ts` mantém a extração de variantes, itens e configurações usada pelo servidor. A entrada do navegador descomprime códigos PoB com `fflate`, usa `crypto.randomUUID()` para IDs locais e passa o XML ao mesmo importador. A entrada Node preserva sua API e `node:zlib`. O Build Manager mantém rascunhos, resultados confirmados, Current, Target e Build Library em memória durante a sessão. A troca de variante usa o resolvedor já integrado ao Compass Core.

`runtime-config.js` ativa o modo apenas no build standalone. Para desenvolvimento, `?standalone=1` também o ativa. Um interceptor bloqueia toda URL `/api/` nesse modo, inclusive funcionalidades que ainda não foram migradas. O health check não é iniciado. Comparação, simulador e recomendações ficam identificados como **Server only** na navegação; suas operações não estão disponíveis no preview. O modo servidor continua padrão no build Angular normal. Reciclar o Worker deixa resultados compatíveis quando distribuição e precisão coincidem; o estado `ready` da VM não participa da identidade do resultado.

## Build e execução local

```powershell
cd D:/Meu/exile-compass
npm run dev:standalone
```

`dev:standalone` valida a release versionada existente em `D:/Meu/compass-core-build/releases` (ou `COMPASS_CORE_RELEASES`) antes do build. O script verifica a presença e o tamanho dos 58 artefatos referenciados no manifesto, copia a release apontada por `latest.json` para a saída estática e grava o sinalizador standalone no `runtime-config.js` da saída. O Worker verifica manifesto, versão e hashes antes de executar. O comando serve o Angular em `localhost:4202`, com fallback de rota para `index.html`; não inicia Node API nem Docker. Para executar a automação local com Chrome e Playwright instalado em `D:/Meu/compass-core-build`, use `node experimental/compass-core/standalone-verify.mjs` na raiz. O servidor estático não faz rebuild automático.

## Evidência e limites

Em Chrome headless, a saída estática servida por Python calculou `simple.xml` como Current e `second-build-code.txt` como Target: Combined DPS **939.664** e **155.700.202**, Effective HP **34.500** e **713.348**. Ao selecionar a variante `1` nos quatro conjuntos de Target, a interface exibiu Combined DPS **6**, como na referência da Sprint 03.2.3. O rastreamento Playwright observou **0 requisições `/api/`**. O teste automático confirmou três configurações na Build Library. Na última execução, os tempos acumulados desde a abertura do navegador foram **17,9 s** após Current, **30,4 s** após Target e **39,3 s** após a variante; incluem importação, inicialização e cálculo, e não são benchmarks isolados.

Na saída estática local da release `24d936a0a3b5c2afdf50`, todos os arquivos totalizaram **196,96 MiB**. Os cinco pacotes Abyss variaram de **26,32 a 28,42 MiB** cada, ultrapassando o limite de **25 MiB por arquivo** do Cloudflare Pages. Uma publicação futura deve colocar esses pacotes em R2 com URL versionada, ou subdividi-los mantendo o manifesto e hashes coerentes. O projeto não faz upload nem deploy nesta sprint. A saída gerada e os binários permanecem fora do Git. `__COMPASS_CORE_ASSET_BASE__` permite apontar o Worker a uma origem versionada diferente; é preciso configurar CORS, CSP, tipos MIME e cabeçalhos de cache na hospedagem futura.

## Verificações

Revisão pontual: a decisão standalone é fixada no carregamento da página, inclusive quando a navegação Angular remove `?standalone=1`. O teste unitário exercita essa transição. O comando `dev:standalone` validou os 58 arquivos da release antes de iniciar; com uma pasta ausente, saiu com código 1 e mensagem indicando `latest.json`. No teste de navegador, toda rota `/api/` foi configurada para falhar, simulando backend indisponível. Mesmo assim, navegação Settings → Builds, importação e cálculo A/B, variante e Build Library passaram, com zero tentativas de `/api/` e três configurações salvas. O processo da API local que já estava ativo na máquina não foi usado pelo teste.

`npm run typecheck` e `npm test` na raiz: **44 passaram, 4 opt-in ignorados**. `npx ngc -p tsconfig.app.json`, `npm test -- --watch=false` e `npm run build:standalone` no frontend: passaram; **28/28** testes frontend. Firefox, WebKit, persistência da Build Library entre recargas, Timeless corrigido e módulos de comparação/simulação/recomendação não foram validados no modo standalone. O modo `legacy` preserva a equivalência já aprovada; a correção experimental de Timeless continua separada.
