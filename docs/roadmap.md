# Exile Compass — roadmap

Estados em 02/12/2026. “Concluída” indica a entrega já integrada ou implementada; “em validação” indica implementação existente com critérios de aceite pendentes; “planejada” indica etapa futura. As etapas não precisam ocorrer estritamente na ordem numérica quando já houver trabalho parcial.

| Sprint | Estado | Objetivo resumido |
| --- | --- | --- |
| 01: Importação e variantes | Concluída | Importar códigos/XML do PoB e preservar conjuntos e seleções. |
| 02: Design System | Concluída | Definir identidade visual e componentes de interface. |
| 02.1: Build Manager | Concluída | Gerenciar builds e suas variantes na interface. |
| 03.1: Engine Performance | Concluída | Implementar cache, deduplicação, limites e instrumentação do motor. |
| 03.1.1: Build Confirmation | Concluída | Exigir confirmação antes de calcular uma build importada. |
| 03.2: Linux Filesystem Performance | Concluída e integrada | Incorporar PoB à imagem Linux e comprovar equivalência e desempenho. |
| 03.2.1: Compass Core Feasibility | Prova de conceito funcional na branch | Lua WASM headless calcula A–B–A, mods e combate no navegador com equivalência ao Docker. Ver `compass-core-feasibility.md`. |
| 03.2.2: Compass Core Optimization | Concluída na branch | Dados particionados, cache versionado, equivalência no navegador e limite experimental de memória. Ver `compass-core-optimization.md`. |
| 03.2.3: Compass Core Angular Integration | Concluída e integrada | Build Manager calcula Current e Target em Worker com seleção persistente em Settings; Docker segue padrão. Ver `compass-core-angular-integration.md`. |
| 03.2.4: Standalone Browser Preview | Concluída e integrada | Importação local e cálculo Angular sem API ou Docker, com build estático versionado. Ver `browser-standalone.md`. |
| 03.3: Persistent Docker Worker | Suspensa | Retomar apenas se a arquitetura client-side não atender aos critérios de produção. |
| 03.4: Game Identity & Visual Assets | Implementada na branch | Identidade de personagem, equipamentos e grupos de gemas das variantes confirmadas. Ver `game-identity.md`. |
| 03.5: Build Comparison | Parcial | Ampliar a comparação estrutural e calculada já existente. |
| 03.6: Passive Tree Viewer | Planejada | Exibir árvore passiva e alocações da build. |
| 03.7: Passive Tree Comparison | Planejada | Destacar diferenças entre árvores passivas. |
| 04: Upgrade Simulator | Parcial | Evoluir a simulação de equipamentos já implementada. |
| 04.1: Passive Tree Simulator | Planejada | Simular alterações de pontos e nós passivos. |
| 05: Recommendation Engine | Parcial | Evoluir recomendações calculadas, pontuação e limites já existentes. |
| 06: Cloudflare Deployment & Persistence | Planejada | Implantar serviços e persistir dados. |
| 07: Trade Integration | Planejada | Integrar preços e disponibilidade do mercado. |
| 08: Budget Optimizer | Planejada | Otimizar upgrades sob orçamento. |
| 09: Progression History | Planejada | Registrar e comparar evolução da build. |
| 10: Boss Readiness | Planejada | Avaliar preparo para encontros específicos. |
| 11: Passive Tree Optimizer | Planejada | Recomendar redistribuição de pontos passivos. |
