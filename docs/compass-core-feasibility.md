# Sprint 03.2.1 — Compass Core Feasibility

## Resultado e escopo

**Decisão: não substituir o executor Docker nesta sprint.** O reaproveitamento do pob-web é tecnicamente promissor, mas a API WASM publicada não expõe o estado de cálculo nem executa o adaptador `calculate-json.lua`. Não houve cálculo PoB client-side demonstrado. O harness em `experimental/compass-core` comprova somente download e compilação de um WASM em Web Worker; recusa pedidos de cálculo e não produz métricas falsas. Nenhuma equivalência, latência de cálculo, memória ou recuperação após falha foi medida no navegador.

## Arquitetura investigada e versões

| Dependência | Referência fixada para esta investigação | Papel |
| --- | --- | --- |
| [pob-web](https://github.com/atty303/pob-web/tree/083e2027888ed061a5ae944255e9932c2bae4033) | `083e2027888ed061a5ae944255e9932c2bae4033` | Driver C/Emscripten, Worker, ponte JS e empacotador |
| Lua 5.2 do pob-web | submódulo `vendor/lua` em `afbf5f5b136e2a2d27db066dfac2fc3551618018` | Interpretador compilado em WASM |
| luautf8 do pob-web | submódulo `vendor/luautf8` em `f36cc914ae9015cd3045987abadd83bbcfae98f0` | Biblioteca C de UTF-8 |
| PoB local | manifest `2.69.0`; imagem `sha256:93d3e5046262a4bce3816ef1b7c87af5dbc930643a9b87aa4ffa3dbc87e9c4ec` | Fontes e dados da referência Docker; não há commit Git verificável no checkout local |

O pob-web compila Lua 5.2 e uma ponte C no `packages/driver/CMakeLists.txt` com `-sENVIRONMENT=worker`, `-sWASMFS`, crescimento de memória e zlib. `packages/driver/src/js/worker.ts` baixa `driver.wasm`, instancia o módulo Emscripten, cria renderer e inicializa o PoB. `boot.lua` fornece compatibilidade com LuaJIT (`bit`, `loadstring`, `unpack`, `getfenv`/`setfenv`, `jit.opt`), carrega `Launch.lua` e importa build pelo fluxo da interface. A diferença de runtime ainda requer ensaio numérico: Lua 5.2 usa números double e `bit32`, enquanto o motor atual usa LuaJIT e seu módulo `bit`.

O empacotador `packages/packer/src/pack.ts` cria `root.zip` de `src` e `runtime/lua`, incluindo `.lua`, `.json`, `.zip` e `.part*`. Imagens ficam fora do ZIP, no CDN. O broker e o filesystem WASM/JS fornecem arquivos sob demanda. O Worker usa Comlink/MessagePort e funções C exportadas como `load_build_from_code`, mas não exporta execução de Lua arbitrário, `loadBuildFromXML` nem `mainOutput`. O adaptador atual usa `HeadlessWrapper.lua`, injeta `combat`/`customMods`, chama `BuildOutput()` e serializa todos os números de `mainOutput`; portar esse caminho exige um entry point C/Lua específico e controlar estado entre builds. Nenhuma fórmula precisa ser traduzida para TypeScript.

As alternativas examinadas foram: (1) reaproveitar o driver sem alteração, bloqueado pela ausência da API de métricas e pela inicialização visual; (2) adicionar entry point headless ao fork do driver e compilar com Emscripten, opção recomendada para um experimento futuro; (3) compilar o `HeadlessWrapper.lua` diretamente com Lua 5.2/WASM, que evita UI mas exige implementar a ponte de filesystem e funções nativas. `emcc` não está instalado neste ambiente; o clone raso do pob-web não contém os submódulos compilados nem artefatos `dist/release/driver.wasm`. Não foi executado um build WASM local.

## Tamanhos observados

Medição local na imagem Docker fixada acima, por `du -sb`, `find`/`wc -c` e `tar | gzip -9 | wc -c`. São tamanhos da referência Linux, **não** um bundle WASM distribuível. Diretórios se sobrepõem: não somar linhas de `src`, `Data` e Timeless.

| Categoria | Bytes | Observação |
| --- | ---: | --- |
| Runtime WASM | não disponível | Ainda não compilado |
| Código Lua de `src` | 205.764.486 | 403 arquivos, soma do conteúdo |
| `runtime/lua` auxiliar | 343.279 | `du -sb` |
| Dados do jogo (`src/Data`) | 217.967.768 | Inclui Timeless |
| Timeless Jewels | 178.148.995 | Parte de `src/Data`; 44 arquivos na verificação anterior |
| Adaptador atual | 1.536 | Não portado para WASM |
| Todo `src` | 384.954.708 | 486 arquivos |
| `src` + `runtime/lua`, gzip | 195.934.996 | Tar comprimido, aproximação de transferência, não HTTP Brotli |
| Imagem Docker | 1.039.017.612 | Inclui base Linux, LuaJIT e outros layers |

O `src/Data` fora de Timeless ocupa aproximadamente 39,8 MB. Os dados Timeless foram necessários para a equivalência da build B na Sprint 03.2; não há base para excluí-los. Uma distribuição viável precisaria separar pacotes por versão/jogo, manter os arquivos Timeless acessíveis sob demanda e usar cache persistente (Cache API ou OPFS/IndexedDB) com chave por hash de conteúdo. Isso ainda não foi implementado ou medido. O ZIP usado pelo pob-web e o CDN indicam um caminho de empacotamento, mas não estabelecem o tamanho transferido do Compass Core.

## Prova de conceito e equivalência

Abra `experimental/compass-core/index.html` por servidor HTTP local e informe uma URL WASM. O Worker mede bytes baixados e tempos de download/compilação, lista imports/exports e sinaliza explicitamente `calculationAvailable: false`. Ele não carrega XML, variantes ou dados PoB. Nenhum resultado do Docker é apresentado como resultado de navegador.

| Cenário solicitado | Resultado client-side |
| --- | --- |
| `tests/fixtures/simple.xml` | Bloqueado antes do primeiro cálculo: falta API de avaliação no WASM |
| `second-build-code.txt`, A–B–A, mods, combate, variantes | Não executados; dependem da primeira build |
| Todas as métricas, `CombinedDPS` e `FullDPS` | Sem comparação client-side; nenhum valor numérico inventado |

O runner Docker existente permanece referência. A Sprint 03.2 registrou equivalência de todas as 636 métricas da build A e 645 métricas da build B entre seus modos Linux e separou `CombinedDPS` de `FullDPS` na build B, mas esse resultado **não** valida WASM. A seleção de variantes já ocorre no backend antes de `calculate-json.lua`; precisará de caminho equivalente no módulo isolado. O risco principal de reutilizar uma instância é estado global Lua/cache entre A–B–A; reinicialização por build ou limpeza verificável deve ser testada antes de recomendar Worker persistente.

## Performance, navegadores e distribuição

Download inicial, inicialização de PoB, primeiro cálculo, cálculos subsequentes, memória, responsividade e recuperação de falha: **não medidos** para Compass Core. A referência Docker anterior registrou 12–22 s com imagem de 991 MiB, mas não prediz desempenho no browser. O harness não comprova suporte a uma build PoB em Chrome, Edge, Firefox ou Safari. O pob-web usa Worker, WASMFS, OffscreenCanvas e WebGL2 para sua interface; um core sem GUI pode ter requisitos menores, a validar em cada navegador. [Emscripten documenta](https://emscripten.org/docs/porting/files/packaging_files.html) preload e arquivos virtuais; a estratégia de carregamento sob demanda precisa de protótipo e medição em rede real.

Hospedar WASM e dados estáticos na Cloudflare é plausível sem containers se o cálculo integral e o cache funcionarem no navegador. Ainda não é uma viabilidade comprovada: faltam build headless, integridade/versionamento de assets, medição de transferência e memória, compatibilidade entre navegadores e equivalência numérica. Não houve deploy.

## Licenças e recomendação

O pob-web declara licença MIT em `LICENSE`; o checkout PoB também contém `LICENSE.md` com permissões MIT. Ao redistribuir código, runtime e dados, incluir as respectivas notas de copyright e licenças, inclusive Lua e luautf8, e auditar dependências transitivas e assets antes de publicar. Esta branch não copia esses binários ou dados para Git.

**Recomendo uma continuação curta e condicionada:** criar um entry point headless no driver do pob-web, compilar com toolchain fixada, calcular `simple.xml` no navegador e comparar a lista completa de métricas com Docker. Se esse marco falhar ou exigir acoplar a interface inteira, encerrar a abordagem. Até lá, manter Docker como motor de produção.
