# Sprint 03.2 — PoB no filesystem Linux

## Hipótese e arquitetura

O bind mount do PoB no Windows pode dominar a inicialização do HeadlessWrapper. Os modos `image-run` e `image-exec` usam `/pob/src`, `/pob/runtime/lua` e `/adapter/calculate-json.lua` incorporados à imagem, sem mounts por cálculo. `run` e `exec` continuam disponíveis; `run` permanece padrão. `image-exec` reutiliza o container, mas inicia um LuaJIT novo por cálculo. Cache, deduplicação, fila, timeout, limites de saída e recuperação do container continuam na arquitetura existente.

Nos modos incorporados, a identidade usa o ID efetivo da imagem Docker. Ela dispensa a varredura dos arquivos Windows e invalida entradas quando a tag passa a apontar para outro ID, respeitando o TTL configurado. Nos modos com mount, a identidade continua incluindo os fontes locais e o adaptador. A saúde exige `POB_ROOT` somente nos modos com mount.

## Construção e execução

Configure `POB_ROOT` para a instalação local do Path of Building e execute `node scripts/build-engine-image.mjs`. O script inspeciona a imagem base, cria uma tag local desse ID exato e constrói `exile-compass-engine:linux` por padrão. Inclui fontes e dados de cálculo de `src`, bibliotecas de `runtime/lua`, arquivos de Timeless Jewel e o adaptador. Exclui `.git`, `node_modules`, configurações locais e recursos gráficos. Não adiciona o PoB ao Git. Para atualizar, atualize `POB_ROOT` ou `POB_BASE_IMAGE` e execute o script novamente; reinicie o backend ou aguarde `POB_IDENTITY_TTL_MS` para observar o novo ID.

Use `POB_RUNNER_MODE=image-run` ou `image-exec` e `POB_IMAGE=exile-compass-engine:linux` no backend. `POB_ROOT=<diretório> node scripts/verify-engine-image.mjs` compara o SHA-256 de cada arquivo incorporado ao PoB local e verifica os layers da imagem base. Para benchmark: `POB_ROOT=<diretório> npx tsx scripts/benchmark-linux-runtime.mjs`. O script desativa o cache, fixa concorrência 1, mede três entradas idênticas por build e modo, mede variações à parte, compara todas as métricas com a referência e grava `benchmark-linux-runtime-results.json` localmente. Para equivalência A–B–A e variações, use `RUN_POB_LINUX_INTEGRATION=1 npm test` depois de construir a imagem. Estes testes reais são opt-in devido ao custo.

## Medições locais e equivalência

Imagem base: `sha256:171dc3da232b8c874882e4ae3b3aa4a6e130a6c9450a31904b312435a6bf5daf`. Imagem corrigida: `sha256:93d3e5046262a4bce3816ef1b7c87af5dbc930643a9b87aa4ffa3dbc87e9c4ec`, tamanho **1.039.017.612 bytes** (aproximadamente 991 MiB). A construção levou aproximadamente 70 s, registrados separadamente dos cálculos. A verificação de integridade confirmou 499 arquivos por SHA-256, incluindo 44 de Timeless Jewel, e todos os layers da imagem base.

| Cenário | Build A: amostras e mediana | Build B: amostras e mediana | Equivalência |
| --- | --- | --- | --- |
| `run` com mount | 37,58 / 35,00 / 30,51 s; **35,00 s**, variação 7,07 s | 39,85 / 42,81 / 46,89 s; **42,81 s**, variação 7,04 s | Referência |
| `image-run` | 16,25 / 12,90 / 10,95 s; **12,90 s**, variação 5,30 s | 25,06 / 22,27 / 22,42 s; **22,42 s**, variação 2,79 s | 636/645 métricas equivalentes em todas as amostras A/B |
| `image-exec` | 12,85 / 11,31 / 11,48 s; **11,48 s**, variação 1,54 s | 22,04 / 21,65 / 20,56 s; **21,65 s**, variação 1,48 s | 636/645 métricas equivalentes em todas as amostras A/B |

Todas as amostras usadas nas medianas receberam a mesma entrada por build. A referência B separou `CombinedDPS=155700202.20507` e `FullDPS=200843191.30666`; ambos coincidiram nos três modos. O pacote incompleto da tentativa anterior perdia 277 métricas de B. A investigação encontrou `Data/TimelessJewelData/*.zip.part*` como dependência; a imagem corrigida inclui esses arquivos. Uma métrica foi serializada como `-0` versus `0`, numericamente equivalentes; a comparação verifica todas as chaves e valores numéricos, incluindo os dois DPS.

Na referência, a resolução da identidade levou até 2,4 s quando houve leitura dos fontes, agora incluindo Timeless Jewels. Na imagem incorporada, a primeira resolução levou 0,36 s e as seguintes, dentro do TTL, menos de 1 ms. Para A, o intervalo Docker + LuaJIT + HeadlessWrapper caiu de 25,6–31,8 s para 8,6–12,3 s em `image-run`. O carregamento da build ficou em 1,2–1,9 s e o cálculo em 0,25–0,50 s. A inicialização isolada do container `image-exec` foi 0,63 s na primeira amostra; seu intervalo `docker exec` + LuaJIT + wrapper ficou entre 8,7 e 9,6 s. Os intervalos de `run` incluem várias etapas e não isolam a inicialização do container.

As variações ficaram fora das medianas. A configuração inicialmente medida (`enemyLevel=84`) não alterou as métricas de A: 34,77 / 10,80 / 10,82 s nos três modos. Um teste adicional com `conditionOnConsecratedGround=true` alterou quatro métricas (`CurseEffectOnSelf`, `LifeRegen`, `LifeRegenPercent`, `LifeRegenRecovery`) e manteve equivalência integral: 36,62 / 11,54 / 10,50 s. Com `customMods=+10 to maximum Life`, foram 31,31 / 10,53 / 9,60 s e 52 métricas mudaram em relação à build base, com equivalência entre executores. A integração real sequencial A–B–A mais variações passou nos três modos em 317 s, sem cache.

## Limitações e decisão

Os resultados sustentam a hipótese de que os mounts Windows pesavam na inicialização, principalmente em A. A redução mediana de tempo total foi de 63% em A e 48% em B com `image-run`, e 67% em A e 49% em B com `image-exec`. `image-exec` foi ligeiramente mais rápido, mas usa container compartilhado e mantém riscos de falhas concorrentes descritos na Sprint 03.1. **Recomendo `image-run` como executor padrão quando a imagem estiver disponível no ambiente**, mantendo `run` como referência e fallback. A configuração padrão no código continua `run` nesta branch para não exigir uma imagem ainda não distribuída a outros ambientes. Um worker LuaJIT persistente não foi implementado; pode ser avaliado na 03.3, pois a carga de LuaJIT e wrapper ainda leva cerca de 8–10 s por cálculo.
