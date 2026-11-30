// Isolated capability probe. No metrics are returned until PoB's calculation API is ported.
self.onmessage = async ({ data }) => {
  if (data?.type !== 'probe') {
    self.postMessage({ ok: false, error: 'Operação não implementada: cálculo PoB indisponível.' });
    return;
  }
  const started = performance.now();
  try {
    if (!data.url) throw new Error('Informe a URL de um artefato WASM.');
    const response = await fetch(data.url);
    if (!response.ok) throw new Error(`Download HTTP ${response.status}`);
    const bytes = await response.arrayBuffer();
    const downloaded = performance.now();
    const module = await WebAssembly.compile(bytes);
    self.postMessage({
      ok: true,
      byteLength: bytes.byteLength,
      downloadMs: downloaded - started,
      compileMs: performance.now() - downloaded,
      imports: WebAssembly.Module.imports(module),
      exports: WebAssembly.Module.exports(module),
      calculationAvailable: false,
    });
  } catch (error) {
    self.postMessage({ ok: false, error: String(error), calculationAvailable: false });
  }
};
