import { inflateSync, unzlibSync } from 'fflate';
import { importXmlBuild, MAX_XML_INPUT, MAX_COMPRESSED_INPUT } from '../../../../src/builds/importer-core.js';

export function importBrowserBuild(input: string, source: 'pob-code' | 'xml') {
  if (source === 'xml') return importXmlBuild(input, source, () => crypto.randomUUID());
  if (input.length > MAX_COMPRESSED_INPUT) throw new Error('Input exceeds compressed size limit');
  const normalized = input.trim().replace(/-/g, '+').replace(/_/g, '/').replace(/\s+/g, '');
  if (!normalized || !/^[A-Za-z0-9+/]*={0,2}$/.test(normalized)) throw new Error('Invalid Base64 PoB code');
  let bytes: Uint8Array;
  try { bytes = Uint8Array.from(atob(normalized), char => char.charCodeAt(0)); }
  catch { throw new Error('Invalid Base64 PoB code'); }
  if (bytes.byteLength > MAX_COMPRESSED_INPUT) throw new Error('Input exceeds compressed size limit');
  for (const decompress of [inflateSync, unzlibSync]) {
    try {
      const xmlBytes = decompress(bytes);
      if (xmlBytes.byteLength > MAX_XML_INPUT) throw new Error('Decompressed XML exceeds size limit');
      return importXmlBuild(new TextDecoder('utf-8', { fatal: true }).decode(xmlBytes), source, () => crypto.randomUUID());
    } catch (cause) {
      if (cause instanceof Error && (cause.message.includes('exceeds size limit') || cause.message.startsWith('Malformed XML') || cause.message.includes('PathOfBuilding root'))) throw cause;
    }
  }
  throw new Error('Invalid compressed PoB code');
}
