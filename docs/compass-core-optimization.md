# Compass Core Optimization — Sprint 03.2.2

## Resultado e arquitetura

O protótipo continua isolado em `experimental/compass-core`. O navegador carrega o Lua 5.2 do pob-web compilado com Emscripten, o `HeadlessWrapper.lua` do PoB e o adaptador de cálculo em um Web Worker. O Docker continua sendo somente referência de equivalência e ferramenta de compilação. Nenhum arquivo binário gerado entrou no Git. Identidades de fontes, licenças e a correção local do PoB constam em [Compass Core Feasibility](compass-core-feasibility.md); `build.ps1` rejeita imagens e commits diferentes dos fixados.

O empacotador `pack.py` coloca código Lua e arquivos auxiliares na imagem Emscripten, dados de jogo em `game.tar.gz`, `tree.lua` e `sprites.lua` em pacotes por versão da árvore e dados binários Timeless em pacotes por família. Todo o snapshot original é incluído em alguma dessas partes; a divisão não usa as duas fixtures para excluir arquivos. O Worker monta `game` e a árvore padrão antes de inicializar a VM e monta árvores e Timeless referenciados no XML antes de chamar o Lua, pois os acessos ao filesystem do PoB são síncronos. Famílias Timeless não identificadas em um XML que menciona “Timeless Jewel” provocam carregamento conservador de todas as famílias. A seleção de variantes é feita antes do cálculo por `variants.js`, espelhando as regras do resolvedor atual; a ponte não expõe avaliação arbitrária de Lua.

O manifesto contém versão derivada de SHA-256, hashes e tamanhos dos três artefatos Emscripten e de todos os pacotes. O Worker verifica os três artefatos antes de instanciar o módulo; o carregador verifica os pacotes antes da extração. A Cache API persiste pacotes comprimidos entre sessões, remove caches de versões anteriores, descarta um item corrompido e baixa novamente. Download interrompido ou hash incorreto nunca é montado. Erro de quota no `cache.put` deixa o cálculo usar a cópia baixada. `clearCache` elimina o cache da versão atual. Os dados são extraídos por fluxo gzip, arquivo a arquivo; a cópia comprimida é mantida somente durante essa operação.

Comandos executados na raiz: `powershell -NoProfile -File experimental/compass-core/build.ps1`, `node experimental/compass-core/trace-files.mjs`, `npx tsx experimental/compass-core/verify.mjs`, `node experimental/compass-core/recovery.mjs`, `npx tsx experimental/compass-core/timeless-check.mjs`, `npx tsx experimental/compass-core/browser-verify.mjs`, `npm run typecheck` e `npm test`. O servidor de teste foi `python -m http.server 8765 --directory D:/Meu`. Veja o README experimental para preparar as fontes e os commits fixados.

## Tamanhos medidos

Build local Emscripten 6.0.6, manifesto `fc68ff3edf7d2b58caaa`. Bytes decimais; gzip dos artefatos soltos é estimativa local com gzip nível 6, não uma medição de CDN. O servidor Python usado no teste transfere esses artefatos sem compressão HTTP.

| Parte | Descompactado/arquivo | Comprimido no pacote ou gzip local |
| --- | ---: | ---: |
| Código Lua e auxiliares (`compass.data`) | 11.088.365 | 1.778.636 (gzip local) |
| Runtime WASM | 392.818 | 165.854 (gzip local) |
| JavaScript Emscripten | 106.296 | 27.435 (gzip local) |
| Dados gerais do jogo | 40.451.358 | 3.954.257 |
| Árvore padrão 3_30 | 2.821.457 | 361.228 |
| Timeless Lethal Pride, sob demanda | 2.273.641 | 2.274.587 |
| Todas as 55 partes geradas | 385.509.295 | 206.038.928 sem compressão HTTP dos artefatos Emscripten |

Transferência inicial dos artefatos no servidor estático local: **15.902.964 bytes** para `.mjs`, `.wasm`, `.data`, `game` e árvore 3_30, mais manifesto, harness e cabeçalhos HTTP. Para B, acrescentam-se 325.326 bytes da árvore 3_29 e 2.274.587 bytes de Lethal Pride no cache frio. O alvo de 50 MB foi atingido para A/B sem excluir dados, mas outros XML podem pedir partes adicionais. Os cinco pacotes Abyss por família têm 27,6–29,8 MB cada e excedem o limite de 25 MiB por arquivo do Cloudflare Pages; precisariam ser subdivididos ou servidos por R2. Nenhum deploy foi feito, portanto R2, cabeçalhos de cache e cotas reais de produção ainda não estão validados.

## Acessos aos arquivos

`node experimental/compass-core/trace-files.mjs` instrumenta `loadfile`, `require` e `io.open`. Para A, observou 551 tentativas na inicialização (175 `loadfile`, 47 `require`, 329 `open`) e 5 na operação. Para B, a inicialização foi igual e a operação teve 332 tentativas, incluindo árvore 3_29 e `Data/TimelessJewelData/LethalPride.zip`. Muitas tentativas `open` são recursos gráficos que o wrapper headless procura e não carrega; o registro é de tentativa, não de sucesso ou bytes lidos. Dados gerais em `Data/Bases` e outros módulos são carregados já na inicialização, razão para `game` ser inicial. Esses dois casos não provam que outros arquivos possam ser removidos.

## Equivalência e desempenho

Chrome headless local, Playwright Core 1.65.1, servidor Python somente de arquivos estáticos e runner Docker de referência. `browser-verify.mjs` executa comparações de **todas** as chaves numéricas por igualdade exata, sem tolerância; falha em qualquer divergência ou chamada a `/api/calculations`. Também compara `CombinedDPS` e `FullDPS` separadamente. Foram executados A (636 métricas, três amostras), B (645, três amostras), A novamente, custom mods, combate, build inválida seguida de válida, duas variantes, reinício do Worker, nova sessão com cache quente, limpeza do cache, interrupção de download e recuperação na tentativa seguinte. Todos os casos concluídos tiveram zero divergências com a referência Docker. A variante 1 tinha 621 métricas; a variante 2 tinha 645. O custom mod `+10 to maximum Life` alterou 52 métricas em A (Life 3.565 → 3.586) e o combate em solo consagrado alterou quatro (LifeRegen 176,6 → 399,4); `CombinedDPS` permaneceu igual nesses dois casos. Nenhuma das 64 requisições observadas foi para o endpoint de cálculo.

| Cenário Chrome | Tempo medido |
| --- | ---: |
| Inicialização fria | 9.271 ms |
| A, três cálculos | 1.332 / 1.182 / 1.462 ms |
| B, três cálculos | 8.898 / 6.754 / 8.823 ms; a terceira inclui reinicialização separada de 9.250 ms |
| A após B | 1.812 ms |
| Inicialização em nova sessão, cache quente | 9.082 ms |

Esses tempos incluem processamento do navegador local; a inicialização inclui download, verificação, extração e execução Lua. O tempo de download isolado e a memória total do processo/Worker não foram medidos de maneira confiável. A memória linear do WASM foi medida: no experimento sem limite, cresceu de 394 MB após A para 473 MB após A repetida, 567/769/970 MB nas três B e 1,07 GB após voltar a A. Isso aponta retenção de memória relevante no ciclo de builds. Como mitigação experimental, `CompassClient` encerra o Worker após entregar um resultado que atinja 600 MiB de memória linear, e o pedido seguinte inicializa uma VM nova; no teste com limite, o maior valor observado foi 870 MB em B2 e B3 voltou a 473 MB após recriação. O pico de um cálculo individual ainda pode ultrapassar o limite. A fila do Worker serializa cálculos na mesma VM. `CompassClient` rejeita uma chamada após timeout, termina o Worker e o recria no próximo pedido. A ponte C fecha o estado Lua após falhas, restaura a pilha, serializa caracteres de controle em mensagens de erro e uma inicialização malsucedida não deixa a instância pronta. Testes unitários cobrem timeout, limite de memória, cache frio/quente, corrupção, invalidação e quota; o navegador cobriu build inválida seguida de válida, reinício e recuperação de download interrompido.

## Timeless Jewels

O aviso `Missing LUT: Lethal Pride` também aparece na referência Docker atual (353 ocorrências em B, ao retirar a supressão de impressão). O wrapper headless do PoB substitui `Inflate` por uma função vazia; portanto a paridade padrão reproduz uma **limitação comum** de ambos os motores, e não prova aplicação correta dos modificadores Timeless. Em um experimento local, o Docker com `uncompress` via LuaJIT FFI e o WASM com zlib nativo produziram **645/645 métricas idênticas** para B. Vinte métricas diferiram da referência legada: `CombinedDPS` passou de 155.700.202,20507 para 176.853.307,3898, e `FullDPS` de 200.843.191,30666 para 228.093.890,79474. O modo corrigido é opt-in (`accurateTimeless: true`) no harness; não altera a API atual. Outras famílias e builds com efeitos efetivamente aplicados ainda precisam de validação antes de chamar esse modo de completo.

## Limites e recomendação

Chrome/Chromium foi executado. Firefox e WebKit não estavam instalados nesta máquina; compatibilidade neles permanece não validada. A API `DecompressionStream`, Cache API, WebAssembly e Worker de módulo são exigências do navegador. O cache de pacotes comprime uso de rede, mas a VM ainda materializa dados no filesystem virtual; o crescimento observado da memória exige investigação de retenções Lua e teste de pico, memória total do processo e quota em dispositivos reais antes de produção. A seleção de pacotes por inspeção de XML é conservadora e deverá ser exercitada com mais builds, versões de árvore, Timeless e falhas de rede. O modo Timeless legado afeta a exatidão da referência atual.

**Recomendação:** prosseguir com investigação e integração experimental 03.2.3 somente após reduzir ou conter melhor o crescimento de memória, ampliar a matriz de builds e testar dispositivos reais; manter Docker como referência e fallback até validar Timeless e distribuição dos pacotes grandes. O pacote inicial medido é viável para Cloudflare Pages, mas a distribuição integral exige R2 ou subdivisão adicional para os cinco pacotes Abyss. Não há evidência ainda para remover containers de produção.
