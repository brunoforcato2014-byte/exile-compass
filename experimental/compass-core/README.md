# Compass Core — protótipo headless

Lua 5.2 do pob-web é compilado com Emscripten, inicializa o `HeadlessWrapper.lua` do PoB e calcula builds em um Web Worker. A interface C expõe somente `initialize`, `calculate` e `dispose`; o harness não chama `/api/calculations`. O servidor Python serve apenas arquivos estáticos.

## Preparação no disco D:

Execute na raiz de `D:/Meu/exile-compass`:

```powershell
git clone https://github.com/atty303/pob-web.git D:/Meu/pob-web-research
git -C D:/Meu/pob-web-research checkout 083e2027888ed061a5ae944255e9932c2bae4033
git -C D:/Meu/pob-web-research submodule update --init
docker pull emscripten/emsdk:6.0.6
New-Item -ItemType Directory -Force D:/Meu/compass-core-build | Out-Null
docker create --name compass-core-source exile-compass-engine:linux
docker cp compass-core-source:/pob D:/Meu/compass-core-build/pob
docker rm compass-core-source
powershell -NoProfile -File experimental/compass-core/build.ps1
npx tsx experimental/compass-core/prepare-fixtures.mjs
python -m http.server 8765 --directory D:/Meu
```

Abra `http://localhost:8765/exile-compass/experimental/compass-core/index.html`. Os botões inicializam PoB, calculam `simple.xml`, executam A–B–A com mods e combate, reiniciam o Worker e limpam o cache. O resultado é JSON real do PoB no Worker. Os pacotes são montados antes de cada chamada Lua, verificados por SHA-256 e persistidos na Cache API. O manifesto versionado também verifica os três artefatos Emscripten antes da instanciação. `CompassClient` aplica timeout e recria o Worker após um cálculo que alcance 600 MiB de memória linear WASM; cálculos dentro da VM são sequenciais.

Verificações na raiz do projeto:

```powershell
node experimental/compass-core/smoke.mjs
npx tsx experimental/compass-core/verify.mjs
node experimental/compass-core/recovery.mjs
node experimental/compass-core/trace-files.mjs
npx tsx experimental/compass-core/timeless-check.mjs
npx tsx experimental/compass-core/browser-verify.mjs
```

`verify.mjs` e `browser-verify.mjs` falham se qualquer métrica divergir da referência Docker. Para o teste de navegador, instale `playwright-core` e `tsx` em `D:/Meu/compass-core-build` ou ajuste o caminho local de `browser-verify.mjs`; Chrome e o servidor estático na porta 8765 são necessários. O script não usa o endpoint `/api/calculations`. `timeless-check.mjs` compara a opção `accurateTimeless: true` com uma referência Docker de desenvolvimento que habilita zlib; a referência padrão do projeto mantém um `Inflate` vazio no wrapper headless.

O build conserva `dist` para o harness e publica cópias independentes em `D:/Meu/compass-core-build/releases/<versão>/`, com `releases/latest.json` atualizado atomicamente. O Angular lê essa distribuição versionada pelo proxy de desenvolvimento. Após iniciar o servidor estático acima, inicie a API (`npx tsx src/server.ts`) e `npm start` em `frontend/`; escolha **Browser — Compass Core (Experimental)** em Settings e use Finish & Calculate no Build Manager. `node experimental/compass-core/angular-verify.mjs` automatiza esse fluxo no Chrome. A URL dos artefatos pode ser definida pelo token `COMPASS_CORE_ASSET_BASE` ou por `globalThis.__COMPASS_CORE_ASSET_BASE__` antes do bootstrap Angular. Os artefatos e resultados locais ficam fora do Git.

O build confere commits dos submódulos e aplica uma correção de sintaxe com hash verificado à cópia do PoB. Consulte [o relatório de viabilidade](../../docs/compass-core-feasibility.md) para identidades e licenças, [a otimização](../../docs/compass-core-optimization.md) para tamanhos e [a integração Angular](../../docs/compass-core-angular-integration.md) para o fluxo e limites atuais.
