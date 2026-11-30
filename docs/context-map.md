# Exile Compass — Context Map

## Files to Modify
| File | Purpose | Changes Needed |
|---|---|---|
| `src/builds/model.ts` | Structured build contracts | Preserve classes, slots, mods, gems, trees, jewels, configs, sets, and raw XML nodes |
| `src/builds/importer.ts` | PoB/XML import | Decode URL-safe Base64/zlib, validate XML/root/size, normalize known nodes, preserve unknown data |
| `src/builds/compare.ts` | Structural comparison | Compare slots, modifiers, passives, masteries, gems, jewels, configs and metrics |
| `src/builds/index.ts` | Public exports | Export build contracts/services |
| `src/server.ts` | REST boundary | Add import, retrieval, variants, comparison endpoints while retaining calculations |
| `README.md` | Contract and operations | Document endpoint payloads, limits and limitations |

## Dependencies
| File | Relationship |
|---|---|
| `src/engine/runner.ts` | Existing Docker/PoB calculation adapter remains the source of metric truth |
| `src/contracts/engine.ts` | Existing calculation request/result contract |
| `D:/PathOfBuilding-dev/PathOfBuilding-dev/src/HeadlessWrapper.lua` | Original PoB engine loaded by adapter |
| `ghcr.io/pathofbuildingcommunity/pathofbuilding-tests:latest` | LuaJIT + PoB runtime |

## Test Files
| Test | Coverage |
|---|---|
| `tests/adapter.test.mjs` | Adapter isolation smoke test |
| Hidden/integration tests | Import code/XML, variants, same-build comparison, different-build comparison, preservation and invalid limits |

## Reference Patterns
| File | Pattern |
|---|---|
| PoB `src/calculate.lua` | Numeric output extraction |
| PoB `src/simulate.lua` | Configuration/custom modifier application |
| PoB `spec/System/TestBuilds_spec.lua` | Headless XML loading |

## Risks and limitations
- Build storage is in memory until a persistence layer is selected.
- PoB XML schemas vary; known fields are normalized and all original nodes are retained in `raw`.
- Exact variant-to-calculation mapping requires validating the target PoB schema's set references in Docker fixtures.
- Docker executable and PoB checkout paths remain environment-specific.

## Correções consolidadas

- `src/builds/importer.ts` usa `fast-xml-parser`/`XMLValidator`, limites comprimido/descompactado e preservação integral do XML.
- `src/builds/variants.ts` resolve seleções por IDs reais e produz XML para o motor.
- `src/builds/compare.ts` compara conteúdo, duplicidade, níveis/qualidade/links e configurações por chave/valor.
- `src/engine/runner.ts` aplica variantes, timeout, limite de saída e concorrência.
- `tests/build-import.test.mjs` cobre fixture real, preservação, comparação consigo mesma, variante e entradas inválidas.

## Consolidação funcional (2026-11-26)

- `src/builds/importer.ts`: parser formatado, limites de entrada/compressão, catálogo/slots, sockets de itens, Config Sets, specs passivas, mastery effects e sockets de jewels.
- `src/builds/variants.ts`: modificação XML por `XMLBuilder` e reconstrução completa por reimportação.
- `src/engine/runner.ts`: timeout, remoção explícita do container, limite de saída, concorrência e ambiente `POB_ROOT`/`LUA_PATH` encaminhado.
- `src/server.ts`: comparação estrutural/calculada com seleções independentes e métricas absolutas/percentuais.
- `tests/acceptance.test.mjs`: fluxo de duas variantes, preservação da build e teste Docker opt-in.
- `tests/build-import.test.mjs`: importação, comparação consigo mesma, seleção e entradas inválidas.
- `tests/fixtures/simple.xml`: exportação real usada como base de teste.

## Simulation Engine

- `src/simulations/engine.ts`: operações temporárias, transformação XML por biblioteca, cálculo baseline/pós-operação e diferenças métricas.
- `src/simulations/index.ts`: export público do módulo.
- `src/server.ts`: endpoint `POST /api/simulations`.
- `tests/simulation.test.mjs`: operações estruturais, falhas de validação e preservação da build.

A simulação Docker real de remoção de Helmet foi executada com sucesso; os valores baseline/pós-operação estão documentados no README.

## Recommendation Engine

- `src/recommendations/engine.ts`: candidatos de equipamentos, cache por XML/configuração, baseline único, simulações e classificação determinística.
- `src/recommendations/index.ts`: export público.
- `src/server.ts`: endpoint `POST /api/recommendations`.

O MVP recomenda somente equipamentos da variante objetivo. Gemas e árvore permanecem fora do ranking automático até que suas validações específicas estejam completas.

Testes adicionados: `tests/recommendation.test.mjs` valida a pontuação determinística dos objetivos. A integração Docker de recomendações deve ser executada com duas builds reais importadas e `RUN_POB_INTEGRATION=1`.

## Consolidation follow-up (2026-11-27)

- Added `GET /api/health` with real Docker, image, PoB directory, and effective configuration checks.
- Recommendation job status now includes processed/total/failed/skipped counters and does not falsely mark an active operation cancelled.
- Existing importer behavior preserves active XML variant attributes and resolves them independently for calculations.
