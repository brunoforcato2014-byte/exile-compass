import { readFileSync } from 'node:fs';
import { loadNodeRuntime } from './load-node.mjs';

const dist = 'D:/Meu/compass-core-build/dist';
const { runtime, prepare } = await loadNodeRuntime(dist);
const calculate = runtime.cwrap('compass_calculate', 'string', ['string']);
for (const [name, path] of [
  ['A', 'tests/fixtures/simple.xml'],
  ['B', `${dist}/second.xml`],
]) {
  const xml = readFileSync(path, 'utf8');
  await prepare(xml);
  const result = JSON.parse(calculate(JSON.stringify({ xml, name, traceFiles: true })));
  if (result.error) throw new Error(result.error);
  console.log(JSON.stringify({ name, accesses: result.fileAccesses }));
}
runtime._compass_dispose();
