# Compass Core — harness de inspeção

Execute `python -m http.server 8765 --directory experimental/compass-core` na raiz do repositório e abra `http://localhost:8765`. Informe a URL de um arquivo `.wasm` acessível no mesmo host (ou com CORS). O Worker baixa e compila esse arquivo e lista suas dependências e exportações.

Este harness é um diagnóstico do artefato WASM. Não inicializa o PoB nem calcula builds: pedidos de cálculo retornam erro explícito. Não há binários ou dados do jogo no Git. Consulte `docs/compass-core-feasibility.md` para o bloqueio e o próximo experimento necessário.
