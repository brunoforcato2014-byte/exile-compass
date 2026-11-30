# Sprint 03.2.1 — Headless WASM Runtime

## Conclusão

**Viabilidade funcional demonstrada em navegador.** Lua 5.2 compilado com Emscripten executou o `HeadlessWrapper.lua` e as fórmulas originais do PoB em um Web Worker. `simple.xml` retornou 636 métricas reais em JSON. A build B retornou 645. Uma sequência A–B–A, um custom mod e uma condição de combate funcionaram na mesma instância. A comparação por chave e valor numérico com o runner Docker teve **zero divergências** nos cinco casos, sem tolerâncias. O motor de produção e o frontend Angular não foram alterados.

Esta é uma prova de conceito local, ainda inadequada para distribuição: `compass.data` tem 385 MB, o PoB local contém um erro de sintaxe que precisou de patch controlado, e compatibilidade, memória e comportamento com outras builds ainda precisam de validação.

## Fontes e toolchain fixadas

| Componente | Identidade |
| --- | --- |
| [pob-web](https://github.com/atty303/pob-web/tree/083e2027888ed061a5ae944255e9932c2bae4033) | `083e2027888ed061a5ae944255e9932c2bae4033` |
| `vendor/lua` do pob-web | `afbf5f5b136e2a2d27db066dfac2fc3551618018` |
| `vendor/luautf8` do pob-web | `f36cc914ae9015cd3045987abadd83bbcfae98f0` |
| Emscripten | `emscripten/emsdk:6.0.6`, digest `sha256:be96eff5810e42c632f3f8b795388a6b596e4fb21ec28b9e1fb1bc49bb3b1eef` |
| PoB de referência | Imagem `sha256:93d3e5046262a4bce3816ef1b7c87af5dbc930643a9b87aa4ffa3dbc87e9c4ec`; manifest local `2.69.0`. O checkout local não tem commit Git verificável. |

Os artefatos e caches ficaram em `D:/Meu/compass-core-build`; o clone de pesquisa do pob-web ficou em `D:/Meu/pob-web-research`. O Git contém apenas fontes da ponte e scripts. Emscripten é usado por Docker **só para compilar**; o servidor de teste é `python -m http.server`, que serve arquivos estáticos e não executa Lua nem Docker.

Comandos de reprodução a partir de `D:/Meu/exile-compass`:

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

Abra `http://localhost:8765/exile-compass/experimental/compass-core/index.html`. Para diagnóstico sem navegador: `node experimental/compass-core/smoke.mjs`. Para comparação completa: `npx tsx experimental/compass-core/verify.mjs`. O script de build confere os commits do pob-web e dos submódulos. A imagem PoB precisa corresponder à identidade acima; a origem do checkout local não permite pin por commit.

## Ponte e dados

`headless.c` expõe apenas `compass_initialize`, `compass_calculate` e `compass_dispose`; não há API pública para avaliar código Lua arbitrário. `worker.js` traduz mensagens JavaScript para essas funções e executa chamadas em série. O C instancia Lua, registra `lua-utf8` do submódulo, muda o diretório virtual para `/pob/src`, carrega a compatibilidade LuaJIT/Lua 5.2 e inicializa o HeadlessWrapper. `calculate.lua` adapta o fluxo do `src/engine/calculate-json.lua`: decodifica o pedido JSON, carrega XML, aplica `combat` e `customMods`, executa `BuildOutput()` e serializa todos os números de `mainOutput`. O Worker mantém a VM entre cálculos; `dispose` fecha a VM. Seleção explícita de variantes ainda depende do XML selecionado pelo chamador e não foi adicionada à API experimental.

O pacote de filesystem inclui **todos** os arquivos de `src` e `runtime/lua` da imagem, inclusive Timeless Jewels. Durante a inicialização, os logs mostraram carga dos dados e sprites da árvore 3.30, processamento da árvore e bancos de uniques/rares. A build B provocou carga da árvore 3.29 e mensagens `Missing LUT: Lethal Pride` na execução de verificação. Apesar delas, as 645 métricas de B coincidiram com Docker; isso não prova que outras identidades Timeless estejam corretas. Arquivos foram empacotados integralmente nesta etapa; ainda não há carregamento sob demanda ou cache persistente.

O arquivo PoB `Classes/CompareBuySimilar.lua:80` da imagem fixada contém `or tradeName)?.:lower()`, rejeitado por Lua 5.2 durante o startup. O build corrige **somente a cópia em D:** para `or tradeName):lower()` e exige SHA-256 original `bf8851961835b1c6f81ceee0221b09d958b6794ce00ba359a57d255ce25d2ffb`. A referência Docker usa a imagem original. Outra diferença exigiu as funções `bit`, `jit.opt`, `arg`, `unpack`, `loadstring`, `getfenv` e `setfenv` de compatibilidade; `lua-utf8` foi compilado em C. A pilha WASM de 4 MiB evitou acesso fora dos limites durante o processamento da árvore.

## Artefatos e medições locais

| Artefato | Bytes gerados | Função |
| --- | ---: | --- |
| `compass.wasm` | 366.529 | Lua 5.2, luautf8 e ponte C |
| `compass.mjs` | 130.039 | Loader Emscripten |
| `compass.data` | 385.009.152 | PoB `src`, `runtime/lua`, compatibilidade e adaptador |
| Total | 385.505.720 | Sem HTTP compression |

Medição em navegador local, uma execução no browser da aplicação: inicialização completa **9.571,3 ms**. Resource Timing do Worker registrou `.data` em **830,3 ms**, `decodedBodySize=385.009.152`, `transferSize=385.009.452` (servidor estático sem compressão); `.wasm` em **11,1 ms**, resposta 304 do cache, portanto `transferSize=300` não representa download inicial. A inicialização inclui download, preparação do filesystem e startup PoB. Memória do processo do navegador não foi medida. O Worker deixou a página responsiva durante o cálculo, mas não foi feito benchmark de interação.

| Caso no navegador | Métricas | CombinedDPS | FullDPS | Cálculo |
| --- | ---: | ---: | ---: | ---: |
| A (`simple.xml`) | 636 | 939663.9933699 | 0 | 1.196,3 ms |
| B (`second-build-code.txt` convertido em XML estático) | 645 | 155700202.20507 | 200843191.30666 | 8.035,8 ms |
| A novamente | 636 | 939663.9933699 | 0 | 1.657,3 ms |
| A + `+10 to maximum Life` | 636 | 939663.9933699 | 0 | 1.170,3 ms; `Life` 3565 → 3586 |
| A + `conditionOnConsecratedGround=true` | 636 | 939663.9933699 | 0 | 1.534,6 ms; `LifeRegen` 176,6 → 399,4 |

Tempos são amostras únicas em ambiente local, não medianas. O servidor Python registrou apenas GET de `index.html`, `worker.js`, `simple.xml`/`second.xml`, `compass.mjs`, `.data` e `.wasm`; não houve solicitação a `/api/calculations`. Nenhum backend calculou os resultados exibidos no navegador.

## Equivalência

`verify.mjs` executou os cinco pedidos sequenciais no mesmo WASM e invocou separadamente `runCalculation` em modo Docker `image-run`, sem cache. Comparou a união das chaves e cada valor com `!==`, sem tolerância:

| Caso | WASM / Docker | Divergências |
| --- | ---: | ---: |
| A | 636 / 636 | 0 |
| B | 645 / 645 | 0 |
| A após B | 636 / 636 | 0 |
| Custom mods | 636 / 636 | 0 |
| Combate | 636 / 636 | 0 |

O primeiro resultado integral no navegador foi conferido pelo resumo determinístico das 636 métricas (`FNV32=4176735881`, JSON ordenado com 15.726 caracteres), igual ao JSON do WASM em Node; este, por sua vez, coincidiu chave por chave com Docker. Os demais casos no navegador exibiram contagem e métricas principais; a comparação integral desses casos foi feita no mesmo artefato WASM em Node. A ordem A–B–A mostrou reutilização sem contaminação nas métricas observadas, mas não estabelece isolamento para todas as builds possíveis.

## Limitações e decisão

O protótipo usa um filesystem Emscripten pré-carregado de 385 MB. A distribuição por Cloudflare Pages/R2 é possível em princípio, porém requer reduzir transferência **sem excluir dados necessários**, separar recursos para carregamento sob demanda, criar cache versionado e medir memória em navegadores e dispositivos reais. Só o navegador local da aplicação foi testado; Chrome, Edge, Firefox e Safari externos não foram validados. Não houve deploy. A falha e recuperação após erro de cálculo ainda não foram testadas. A correção de sintaxe no PoB precisa ser resolvida no upstream ou mantida como patch rastreável. Os logs `Missing LUT` de B exigem investigação específica de Timeless antes de prometer equivalência geral.

Recomendo continuar com um pacote de dados particionado e uma bateria mais ampla de builds, mantendo Docker como executor de produção até validar tamanho, memória, compatibilidade e Timeless. As notas de licença do pob-web, PoB, Lua e luautf8 foram preservadas em `experimental/compass-core/LICENSE.*`; uma distribuição futura também deve auditar as demais dependências e dados. Nenhum binário WASM nem dado PoB foi adicionado ao Git.
