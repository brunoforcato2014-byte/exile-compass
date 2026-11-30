# Sprint 03.1 — desempenho do motor

## Decisão

O cache global fica no módulo de cálculo e atende todos os endpoints que usam `runCalculation`. Ele indexa o XML resolvido, seleção, combate, mods e identidade do motor. Nome da build fica fora da chave e é recomposto na resposta. Há deduplicação de chamadas simultâneas, LRU de 64 entradas/64 MiB por padrão e cópia dos resultados na entrada e na saída. Falhas não entram no cache. A API de saúde expõe hits, misses, deduplicações, execuções reais, entradas e bytes.

A identidade inclui o ID imutável da imagem Docker, o hash do adaptador Lua e o conteúdo dos arquivos de cálculo PoB (`.lua`, `.json`, `.xml`, `.txt`, `.dat`, `.csv`) em `src` e `runtime/lua`. Ela é resolvida de forma assíncrona uma vez por geração e revalidada após 30 segundos por padrão. Dentro desse prazo, cache hits não fazem inspeção Docker nem varredura dos fontes. `invalidateEngineIdentity()` invalida imediatamente a geração e os resultados; reiniciar o backend tem o mesmo efeito. A revalidação detecta alterações na tag da imagem, no adaptador e nos arquivos listados, mesmo quando tamanho e mtime são preservados. A imagem é executada pelo ID inspecionado. Arquivos de outras extensões exigem invalidação explícita se puderem afetar cálculos. Mudanças no bind mount durante um cálculo em andamento não fornecem snapshot atômico. A interface `EngineExecutor` permite uma estratégia nativa futura.

A primeira requisição após o prazo de 30 segundos aguarda uma nova leitura dos arquivos relevantes; outras requisições simultâneas compartilham essa leitura. Uma alteração externa pode continuar usando a identidade anterior até essa revalidação ou até uma invalidação explícita.

O TTL pode ser configurado com `POB_IDENTITY_TTL_MS` no backend. A resposta de cálculo informa `timings.identityMs` separadamente. Em `npx tsx scripts/benchmark-identity.mjs`, com TTL de 1 segundo e o Docker/PoB local, a primeira resolução levou 1499 ms; o cache hit dentro do TTL levou 75 ms no total e 0 ms de identidade; a primeira solicitação após expirar levou 1426 ms no total, sendo 1383 ms de identidade. Esse script mede inspeção e leitura reais, mas substitui somente a execução do cálculo por um executor de prova para evitar um benchmark PoB extenso. A solicitação pós-TTL ainda foi cache hit, sem nova execução PoB.

Cálculos iniciados antes de `invalidateEngineIdentity()` ainda podem responder aos solicitantes originais, mas não repovoam o cache. A chave usa o XML resolvido e a seleção efetiva, de modo que cálculo direto, comparação e simulação compartilham resultados quando a configuração PoB é de fato equivalente.

No Build Manager, importar e ajustar os quatro seletores produz zero solicitações de cálculo; a confirmação produz uma. Antes, a importação calculava automaticamente uma vez e cada alteração de seletor gerava outra solicitação (cinco no cenário de quatro alterações). O rascunho fica no `AppState` até confirmação, cancelamento ou substituição. A biblioteca mantém configurações de sessão com IDs próprios, distintos do ID do XML.

`POB_RUNNER_MODE=exec` habilita o container reutilizável experimental. Cada cálculo usa um processo LuaJIT novo por `docker exec -i`. O padrão permanece `docker run --rm`. Uma falha não é repetida automaticamente. Timeout e saída excessiva encerram o cliente e removem o container; a chamada seguinte cria outro. A remoção tem prazo padrão de 5 segundos e falhas são contadas em `cleanupFailures` sem bloquear a fila. A remoção de um container compartilhado cancela outros cálculos em andamento nele; eles falham e não são repetidos. SIGINT/SIGTERM aguardam a inicialização que estiver em andamento e encerram o container antes de sair. O executor recusa novas chamadas depois de iniciado o shutdown.

No runner `run`, um timeout muito cedo pode encerrar o cliente antes de o daemon criar o container. A limpeza repete `rm -f` quando recebe `No such container`, aguardando a criação tardia dentro de uma janela limitada. Se o daemon Docker não concluir a criação ou a remoção nessa janela, um container órfão pode permanecer e exigir remoção operacional. O timeout limita a espera da fila, mas não pode garantir que um daemon indisponível conclua a limpeza.

## Instrumentação

O tempo da fila e da resolução de variantes é medido em Node. Marcadores enviados pelo adaptador no stderr delimitam o fim do carregamento de HeadlessWrapper, da build e do cálculo. No runner original, início do Docker, do LuaJIT e do wrapper compõem um único intervalo; não há medição isolada confiável dessas três etapas. No modo `exec`, a inicialização do container é separada, mas o início de `docker exec`, LuaJIT e wrapper ainda são combinados. A leitura do stderr e o transporte podem acrescentar pequena latência aos intervalos.

## Benchmark reproduzível

Executar `npx tsx scripts/benchmark-engine.mjs` com `POB_ROOT`, `POB_IMAGE` e `DOCKER` se os padrões não servirem. O script usa `tests/fixtures/simple.xml` e `second-build-code.txt` em sequência A, A, B, A. `POB_RUNNER_MODE=exec` mede o modo experimental; `POB_BENCH_NO_CACHE=1` desativa o cache.

Referência antes da mudança, neste ambiente: 34,9 s (A frio), 36,6 s (A repetido), 42,0 s (B), 35,4 s (A novamente). No modo `exec` com cache: 31,1 s, 96 ms, 36,2 s e 51 ms. Houve duas execuções reais evitadas em quatro solicitações. São amostras únicas, não estimativas estatísticas.

O tempo até o fim de HeadlessWrapper no modo `exec` foi de 26,3 s (A) e 27,3 s (B). A inicialização do container levou 0,69 s. O ganho principal vem do cache; reduzir a inicialização LuaJIT/PoB exigiria um worker persistente, que fica fora desta sprint. Antes de adotá-lo, seria necessário provar isolamento A–B–A e equivalência de métricas com o runner original.

O teste de integração com o motor real passou em A–B–A sem cache, comparando o conjunto completo de métricas do runner `exec` com o runner `run`. Também confirmou a falha da primeira chamada após a perda externa do container e a recuperação na chamada seguinte. O modo `exec` permanece experimental: a amostra de benchmark é pequena e o ganho sem cache é modesto, enquanto falhas em um container compartilhado podem afetar cálculos concorrentes.

Um teste separado confirmou timeout por cálculo no runner Docker real. A medição de memória do cache usa o tamanho JSON serializado; o uso real do heap inclui overhead de objetos e pode ser maior.
