// Verify the three generated Emscripten artifacts before executing the module.
export async function readDownload(response, progress = () => {}) {
  const total = response.headers.get('content-encoding')
    ? undefined : Number(response.headers.get('content-length')) || undefined;
  if (!response.body) {
    const bytes = new Uint8Array(await response.arrayBuffer());
    progress(bytes.length, total);
    return bytes;
  }
  const reader = response.body.getReader();
  const chunks = total ? null : [];
  const bytes = total ? new Uint8Array(total) : null;
  let loaded = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (bytes) {
      if (loaded + value.length > bytes.length) throw new Error('Download exceeds declared length');
      bytes.set(value, loaded);
    } else chunks.push(value);
    loaded += value.length;
    progress(loaded, total);
  }
  if (bytes) {
    if (loaded !== bytes.length) throw new Error('Incomplete download');
    return bytes;
  }
  const combined = new Uint8Array(loaded);
  let offset = 0;
  for (const chunk of chunks) { combined.set(chunk, offset); offset += chunk.length; }
  return combined;
}

export async function loadRuntimeAssets(manifest, base, fetcher = fetch, progress = () => {}) {
  const entries = await Promise.all(['compass.mjs', 'compass.wasm', 'compass.data'].map(async name => {
    const expected = manifest.runtime[name];
    if (!expected) throw new Error(`Missing runtime manifest entry: ${name}`);
    const response = await fetcher(new URL(name, base));
    if (!response.ok) throw new Error(`Runtime ${name}: HTTP ${response.status}`);
    const bytes = await readDownload(response, (loaded, total) => progress(name, loaded, total));
    if (bytes.byteLength !== expected.bytes) throw new Error(`Runtime ${name}: size mismatch`);
    const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))]
      .map(value => value.toString(16).padStart(2, '0')).join('');
    if (hash !== expected.sha256) throw new Error(`Runtime ${name}: SHA-256 mismatch`);
    return [name, bytes];
  }));
  return Object.fromEntries(entries);
}
