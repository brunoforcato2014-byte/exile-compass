# Game Identity & Visual Assets

`BuildIdentity` e `CharacterPortrait` mostram nome da build, classe, ascendência e nível. O retrato da ascendência confirmada vem do PoB local. O Overview dá mais espaço ao retrato e reduz a altura dos cards de atributos; a paleta e a navegação existentes permanecem.

`GameLoadout` usa o `itemSet` e `skillSet` confirmados. `EquipmentSlot` mantém dez posições fixas para armas, capacete, armadura, luvas, botas, amuleto, anéis e cinto, mais cinco posições fixas de flask. Jewels e outros itens aparecem em faixa própria. Slots vazios têm marcação discreta; imagens ocupadas preservam a proporção. O nome e a base são lidos do texto importado; flasks sem linha de base explícita são identificados pelo tipo presente no próprio nome. O tooltip flutuante mostra nome, base, raridade e modificadores originais, sem recalcular valores. Sua posição é limitada à viewport e ele abre com mouse ou foco de teclado. A raridade controla moldura e título.

Cada `Skill` do conjunto importado permanece um grupo de links separado. `GemGroupComponent` destaca o grupo indicado por `mainSocketGroup`. Dentro dele, `mainActiveSkill` é aplicado às gemas de skill; se seu índice não corresponder a uma gema desse tipo, a primeira skill do grupo é usada. Essa regra evita marcar uma Support Gem como main skill, como ocorria na build A. A gema principal fica em primeiro plano e seus supports aparecem conectados. Grupos secundários são compactos e recebem rótulos Main, Auras, Linked ou Utility. Auras são identificadas por uma lista explícita de nomes conhecidos, somente quando predominam entre as skills do grupo; essa apresentação não altera os dados importados. Nível, qualidade, ativação e tipo Skill/Support vêm dos atributos importados. A cor do contorno vem dos requisitos de atributos do catálogo local de gemas do PoB, independentemente do tipo Skill/Support.

## Assets e origem

- Retratos e ícones de slot: `src/Assets/ascendants` e `src/Assets/icon_*.png` da instalação local de [Path of Building Community](https://github.com/PathOfBuildingCommunity/PathOfBuilding). São arte do jogo incluída no PoB, sob direitos da Grinding Gear Games; a licença do software PoB não foi tratada como licença de redistribuição da arte.
- Mapeamento de nomes de bases e únicos para caminhos de arte: [poe-art](https://github.com/pobredux/poe-art), versão local registrada em `frontend/public/game-assets/art-map.json`. O resolvedor usa esses caminhos no [CDN oficial do Path of Exile](https://web.poecdn.com/). As imagens continuam sob direitos da Grinding Gear Games.
- Cores de gemas: requisitos `reqStr`, `reqDex` e `reqInt` do `src/Data/Gems.lua` do PoB local. A transformação gera `gem-colors.json` privado.

Execute `node scripts/sync-game-assets.mjs` em `frontend/` para preparar a instalação privada. Defina `POB_ASSETS_ROOT` se o PoB estiver fora do caminho local padrão. A pasta `frontend/public/game-assets/` está no `.gitignore` e não entra no repositório. A aplicação carrega os dois manifestos estáticos quando a visualização precisa deles, guarda URLs e falhas em cache durante a sessão e usa `loading="lazy"` para as imagens. O navegador pode usar seu cache HTTP para o CDN. Ícones sem correspondência usam o ícone de slot local; imagens indisponíveis mostram uma moldura neutra.

O uso dos assets de terceiros está restrito ao desenvolvimento privado autorizado. O build Angular copia os arquivos privados presentes em `public/` para `dist/`; **não publique esse build sem revisar ou remover `game-assets/` e obter autorização de redistribuição aplicável**. Não há chamadas à API de cálculo para resolver imagens nem cálculos adicionais de métricas.

## Limitações

O mapa de arte pode não cobrir itens especiais, alternate art e gemas concedidas por itens. As builds A e B têm exemplos desses casos; eles usam fallback. A disponibilidade das imagens do CDN depende da rede e do caminho permanecer válido. O Overview mostra a variante Current confirmada; Target permanece no Build Manager. As capturas anexadas ao pedido foram usadas apenas como referência e não foram incorporadas.
