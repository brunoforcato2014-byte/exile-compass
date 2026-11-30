# Sprint 03.2 — PoB no filesystem Linux

## Hipótese e arquitetura

O bind mount do PoB no Windows pode dominar a inicialização do HeadlessWrapper. Os modos `image-run` e `image-exec` usam `/pob/src`, `/pob/runtime/lua` e `/adapter/calculate-json.lua` incorporados à imagem, sem mounts por cálculo. `run` e `exec` continuam disponíveis; `run` permanece padrão. `image-exec` reutiliza o container, mas inicia um LuaJIT novo por cálculo. Cache, deduplicação, fila, timeout, limites de saída e recuperação do container continuam na arquitetura existente.

Nos modos incorporados, a identidade usa o ID efetivo da imagem Docker. Ela dispensa a varredura dos arquivos Windows e invalida entradas quando a tag passa a apontar para outro ID, respeitando o TTL configurado. Nos modos com mount, a identidade continua incluindo os fontes locais e o adaptador. A saúde exige `POB_ROOT` somente nos modos com mount.

## Construção e execução

Configure `POB_ROOT` para a instalação local do Path of Building e execute `node scripts/build-engine-image.mjs`. O script inspeciona a imagem base, cria uma tag local desse ID exato e constrói `exile-compass-engine:linux` por padrão. Inclui fontes e dados de cálculo de `src`, bibliotecas de `runtime/lua`, arquivos de Timeless Jewel e o adaptador. Exclui `.git`, `node_modules`, configurações locais e recursos gráficos. Não adiciona o PoB ao Git. Para atualizar, atualize `POB_ROOT` ou `POB_BASE_IMAGE` e execute o script novamente; reinicie o backend ou aguarde `POB_IDENTITY_TTL_MS` para observar o novo ID.

Use `POB_RUNNER_MODE=image-run` ou `image-exec` e `POB_IMAGE=exile-compass-engine:linux` no backend. Para benchmark: `POB_ROOT=<diretório> npx tsx scripts/benchmark-linux-runtime.mjs`. O script desativa o cache, fixa concorrência 1, mede três amostras por build e modo, compara todas as métricas com a referência e grava `benchmark-linux-runtime-results.json` localmente. Para equivalência A–B–A e variação de combate, use `RUN_POB_LINUX_INTEGRATION=1 npm test` depois de construir a imagem. Estes testes reais são opt-in devido ao custo.

## Medições locais e equivalência

Imagem base: `sha256:171dc3da232b8c874882e4ae3b3aa4a6e130a6c9450a31904b312435a6bf5daf`. No primeiro pacote experimental, sem arquivos de Timeless Jewel, a imagem tinha 1,58 GB (uso informado por `docker image ls`) e foi construída em aproximadamente um minuto, fora do tempo dos cálculos. A imagem corrigida não teve tamanho final mensurável: o Docker falhou durante a exportação com `read-only file system`. O disco C: tinha cerca de 383 MB livres após a falha.

| Cenário | Build A: amostras e mediana | Build B: amostras e mediana | Equivalência |
| --- | --- | --- | --- |
| `run` com mount | 49,4 / 37,2 / 34,9 s; **37,2 s**, variação 14,6 s | 44,2 / 41,6 / 45,4 s; **44,2 s**, variação 3,8 s | Referência |
| `image-run`, pacote incompleto | 12,0 / 11,9 / 12,3 s; **12,0 s**, variação 0,4 s | 23,4 / 25,3 s; mediana não estabelecida | A: 636 métricas iguais. B: 277 métricas divergentes; pacote inválido para produção |
| `image-exec`, pacote incompleto | 12,6 s; mediana não estabelecida | Não medido | A: 636 métricas iguais; B pendente |

As amostras A em posição 3 usam `enemyLevel=84`; as demais usam a configuração original. A referência B separou `CombinedDPS=155700202.20507` e `FullDPS=200843191.30666`. O pacote incompleto retornou, incorretamente, `1192900.3517667` e `1702805.8557353`. A investigação identificou `Data/TimelessJewelData/*.zip.part*` como dependência da build B; o filtro de construção foi corrigido, mas a exportação da imagem falhou antes da validação. A tentativa de acrescentar apenas recursos gráficos não resolveu a divergência.

Na referência, a resolução da identidade levou aproximadamente 1,4 a 2,4 s por amostra. Na imagem incorporada, a primeira resolução levou 0,26 s e as seguintes, dentro do TTL, menos de 1 ms. Para A, o intervalo Docker + LuaJIT + HeadlessWrapper caiu de aproximadamente 30 a 43 s para 8,9 a 9,5 s. O carregamento da build ficou em 1,4 a 2,4 s e o cálculo em 0,38 a 0,79 s. A inicialização isolada do container `image-exec` foi 0,70 s na primeira amostra; seu intervalo `docker exec` + LuaJIT + wrapper foi 9,0 s. Os intervalos de `run` incluem várias etapas e não isolam a inicialização do container.

## Limitações e decisão

O pacote corrigido precisa ser construído após liberar espaço no disco C: e restaurar o Docker. Então é necessário repetir o benchmark completo e a equivalência de A–B–A, inclusive a variação de combate. A diferença de desempenho em A sustenta a hipótese de custo do mount Windows, mas ainda não há evidência de equivalência para recomendar mudança do padrão. `run` com mount continua padrão. Um worker LuaJIT persistente não foi implementado; só deve ser considerado depois dessa validação, caso a inicialização remanescente continue relevante.
