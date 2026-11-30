import { readFileSync, writeFileSync } from 'node:fs';
import { importBuild } from '../../src/builds/importer.ts';

const code = readFileSync(new URL('../../tests/fixtures/second-build-code.txt', import.meta.url), 'utf8');
const xml = importBuild(code, 'pob-code').rawXml;
writeFileSync('D:/Meu/compass-core-build/dist/second.xml', xml);
console.log(JSON.stringify({ fixture: 'second-build-code.txt', xmlBytes: Buffer.byteLength(xml) }));
