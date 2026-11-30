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

Abra `http://localhost:8765/exile-compass/experimental/compass-core/index.html`. Os botões inicializam PoB, calculam `simple.xml`, executam A–B–A com mods e combate e descartam a VM. O resultado é JSON real do PoB no Worker. Para verificação adicional, execute `node experimental/compass-core/smoke.mjs` e `npx tsx experimental/compass-core/verify.mjs`. O segundo script compara todas as métricas com o runner Docker sem tolerância.

Os artefatos `compass.mjs`, `.wasm`, `.data`, fixtures preparadas e resultados locais ficam em `D:/Meu/compass-core-build/dist`, fora do Git. O build confere commits dos submódulos e aplica uma correção de sintaxe com hash verificado à cópia do PoB. Consulte [o relatório](../../docs/compass-core-feasibility.md) para identidades, resultados, tamanhos, licenças e limitações.
