// Verify the three generated Emscripten artifacts before executing the module.
export async function loadRuntimeAssets(manifest, base, fetcher = fetch) {
  const entries = await Promise.all(['compass.mjs', 'compass.wasm', 'compass.data'].map(async name => {
    const expected = manifest.runtime[name];
    if (!expected) throw new Error(`Missing runtime manifest entry: ${name}`);
    const response = await fetcher(new URL(name, base));
    if (!response.ok) throw new Error(`Runtime ${name}: HTTP ${response.status}`);
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.byteLength !== expected.bytes) throw new Error(`Runtime ${name}: size mismatch`);
    const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))]
      .map(value => value.toString(16).padStart(2, '0')).join('');
    if (hash !== expected.sha256) throw new Error(`Runtime ${name}: SHA-256 mismatch`);
    return [name, bytes];
  }));
  return Object.fromEntries(entries);
}
