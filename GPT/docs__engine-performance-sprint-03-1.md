# Sprint 03.1 — desempenho do motor

## Decisão

O cache global fica no módulo de cálculo e atende todos os endpoints que usam `runCalculation`. Ele indexa o XML resolvido, seleção, combate, mods e identidade do motor. Nome da build fica fora da chave e é recomposto na resposta. Há deduplicação de chamadas simultâneas, LRU de 64 entradas/64 MiB por padrão e cópia dos resultados na entrada e na saída. Falhas não entram no cache. A API de saúde expõe hits, misses, deduplicações, execuções reais, entradas e bytes.

A identidade inclui o ID da imagem Docker, metadados de arquivos PoB em `src` e `runtime/lua`, e hash do adaptador Lua. Mudanças de conteúdo que preservem tamanho e mtime nos arquivos PoB não são detectadas; reiniciar o backend limpa o cache. A interface `EngineExecutor` permite uma estratégia nativa futura.

`POB_RUNNER_MODE=exec` habilita o container reutilizável experimental. Cada cálculo usa um processo LuaJIT novo por `docker exec -i`. O padrão permanece `docker run --rm`. Uma falha não é repetida automaticamente. Timeout e saída excessiva encerram o cliente e removem o container; a chamada seguinte cria outro. SIGINT/SIGTERM aguardam a limpeza do container.

## Instrumentação

O tempo da fila e da resolução de variantes é medido em Node. Marcadores enviados pelo adaptador no stderr delimitam o fim do carregamento de HeadlessWrapper, da build e do cálculo. No runner original, início do Docker, do LuaJIT e do wrapper compõem um único intervalo; não há medição isolada confiável dessas três etapas. No modo `exec`, a inicialização do container é separada, mas o início de `docker exec`, LuaJIT e wrapper ainda são combinados. A leitura do stderr e o transporte podem acrescentar pequena latência aos intervalos.

## Benchmark reproduzível

Executar `npx tsx scripts/benchmark-engine.mjs` com `POB_ROOT`, `POB_IMAGE` e `DOCKER` se os padrões não servirem. O script usa `tests/fixtures/simple.xml` e `second-build-code.txt` em sequência A, A, B, A. `POB_RUNNER_MODE=exec` mede o modo experimental; `POB_BENCH_NO_CACHE=1` desativa o cache.

Referência antes da mudança, neste ambiente: 34,9 s (A frio), 36,6 s (A repetido), 42,0 s (B), 35,4 s (A novamente). No modo `exec` com cache: 31,1 s, 96 ms, 36,2 s e 51 ms. Houve duas execuções reais evitadas em quatro solicitações. São amostras únicas, não estimativas estatísticas.

O tempo até o fim de HeadlessWrapper no modo `exec` foi de 26,3 s (A) e 27,3 s (B). A inicialização do container levou 0,69 s. O ganho principal vem do cache; reduzir a inicialização LuaJIT/PoB exigiria um worker persistente, que fica fora desta sprint. Antes de adotá-lo, seria necessário provar isolamento A–B–A e equivalência de métricas com o runner original.

O teste de integração com o motor real passou em A–B–A sem cache, comparando o conjunto completo de métricas do runner `exec` com o runner `run`. Também confirmou a falha da primeira chamada após a perda externa do container e a recuperação na chamada seguinte. O modo `exec` permanece experimental: a amostra de benchmark é pequena e o ganho sem cache é modesto, enquanto falhas em um container compartilhado podem afetar cálculos concorrentes.

Um teste separado confirmou timeout por cálculo no runner Docker real. A medição de memória do cache usa o tamanho JSON serializado; o uso real do heap inclui overhead de objetos e pode ser maior.
