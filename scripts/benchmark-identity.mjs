import { readFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { runCalculation, getEngineStats, shutdownEngine } from '../src/engine/runner.ts';

const xml = readFileSync(new URL('../tests/fixtures/simple.xml', import.meta.url), 'utf8');
const ttl = Number(process.env.POB_IDENTITY_TTL_MS ?? 1000);
const options = {
  docker: process.env.DOCKER ?? 'docker',
  pobRoot: process.env.POB_ROOT ?? 'D:/PathOfBuilding-dev/PathOfBuilding-dev',
  image: process.env.POB_IMAGE ?? 'ghcr.io/pathofbuildingcommunity/pathofbuilding-tests:latest',
  identityTtlMs: ttl,
  executor: { identity: 'identity-probe', async execute() {
    return { name: 'identity-probe', metrics: {}, requestedMods: '', engine: { source: 'path-of-building', version: null } };
  } },
};
try {
  for (const label of ['cold', 'within TTL', 'after TTL']) {
    if (label === 'after TTL') await new Promise(resolve => setTimeout(resolve, ttl + 50));
    const started = performance.now();
    const result = await runCalculation({ xml, name: label }, options);
    console.log(JSON.stringify({ label, elapsedMs: Math.round(performance.now() - started), identityMs: Math.round(result.timings?.identityMs ?? 0), cache: result.timings?.cache, probeExecutions: getEngineStats().executions }));
  }
} finally { await shutdownEngine(); }
