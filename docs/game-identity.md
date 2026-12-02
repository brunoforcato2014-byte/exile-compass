# Game Identity & Visual Assets

Os cards Current e Target e o Overview usam `BuildIdentity` e `CharacterPortrait` para apresentar nome da build, classe, ascendência e nível quando disponíveis. O retrato é um sigilo vetorial tipográfico criado com CSS e letras de classe, com fallback `?` para classes ausentes ou desconhecidas. O tom da Target segue a cor de defesa existente.

`GameLoadout` mostra os slots equipados do `itemSet` confirmado e os grupos de `skillSet` confirmados. `game-identity.ts` lê somente o catálogo e os nós importados do PoB. Cada grupo `Skill` representa uma conexão; grupos no mesmo slot permanecem separados. Gemas de suporte são identificadas pelo `gemId` ou `skillId`; estados desabilitados são preservados. Raridade e modificadores são extraídos do texto original do item. O tooltip pode ser acessado por foco de teclado.

## Origem e permissões

Os sigilos, molduras e símbolos de slots são arte vetorial/Unicode produzida para este projeto, sem imagens externas ou pacotes adicionais. As quatro capturas fornecidas no pedido foram usadas apenas como referência e não foram incorporadas, pois não há licença comprovada para redistribuí-las. Não há solicitações de imagens pela rede; todos os elementos visuais são renderizados localmente e sob demanda pelo Angular.

## Limitações

Os sigilos não reproduzem retratos oficiais, e os símbolos de slot são genéricos. Não há ícones oficiais de itens ou gemas. O texto de itens do PoB não separa de forma confiável todos os tipos de modificador; o tooltip exibe as linhas de modificadores importadas, sem recalcular valores. Slots sem item e dados ausentes não recebem conteúdo inventado. O Overview mostra a variante Current confirmada; Target continua no Build Manager.
