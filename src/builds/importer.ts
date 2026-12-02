import { inflateRawSync, inflateSync } from 'node:zlib';
import { randomUUID } from 'node:crypto';
import { importXmlBuild, MAX_XML_INPUT, MAX_COMPRESSED_INPUT } from './importer-core.js';

export { MAX_COMPRESSED_INPUT } from './importer-core.js';

function decodePobCode(code: string): string {
  if (code.length > MAX_COMPRESSED_INPUT) throw new Error('Input exceeds compressed size limit');
  const normalized = code.trim().replace(/-/g, '+').replace(/_/g, '/').replace(/\s+/g, '');
  let compressed: Buffer;
  try {
    compressed = Buffer.from(normalized, 'base64');
    if (!compressed.length) throw new Error('empty');
  } catch {
    throw new Error('Invalid Base64 PoB code');
  }
  for (const inflate of [inflateRawSync, inflateSync]) {
    try {
      const xml = inflate(compressed, { maxOutputLength: MAX_XML_INPUT + 1 }).toString('utf8');
      if (Buffer.byteLength(xml) > MAX_XML_INPUT) throw new Error('Decompressed XML exceeds size limit');
      return xml;
    } catch (error) {
      if (error instanceof Error && error.message.includes('exceeds size limit')) throw error;
    }
  }
  throw new Error('Invalid compressed PoB code');
}

export { MAX_XML_INPUT } from './importer-core.js';
export function importBuild(input: string, source: 'pob-code' | 'xml' = 'xml') {
  const xml = source === 'pob-code' ? decodePobCode(input) : input;
  return importXmlBuild(xml, source, randomUUID);
}
