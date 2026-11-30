import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { runCalculation, shutdownEngine, getEngineStats } from './engine/runner.js';
import { importBuild } from './builds/importer.js';
import { compareBuilds } from './builds/compare.js';
import { resolveBuildVariant } from './builds/variants.js';
import type { Build } from './builds/model.js';
import type { CalculationRequest } from './contracts/engine.js';
import { simulateBuild } from './simulations/engine.js';
import { recommendEquipment } from './recommendations/engine.js';
import { access } from 'node:fs/promises';
import { constants } from 'node:fs';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const builds = new Map<string, Build>();
type RecommendationJob = { status:'queued'|'running'|'completed'|'failed'|'cancelled'; progress:number; processed:number; total:number; failed:number; skipped:number; result?:unknown; error?:string; cancel:boolean; polling:boolean };
const recommendationJobs = new Map<string, RecommendationJob>();
const identityTtl = Number(process.env.POB_IDENTITY_TTL_MS ?? 30000);
const engineOptions = () => ({ docker: process.env.DOCKER ?? 'docker', pobRoot: process.env.POB_ROOT ?? 'D:/PathOfBuilding-dev/PathOfBuilding-dev', image: process.env.POB_IMAGE ?? 'ghcr.io/pathofbuildingcommunity/pathofbuilding-tests:latest', timeoutMs: Number(process.env.POB_TIMEOUT_MS ?? 120000), maxOutputBytes: Number(process.env.POB_MAX_OUTPUT_BYTES ?? 5000000), maxConcurrent: Number(process.env.POB_MAX_CONCURRENT ?? 2), identityTtlMs: Number.isFinite(identityTtl) && identityTtl >= 0 ? identityTtl : 30000, mode: (['run', 'exec', 'image-run', 'image-exec'].includes(process.env.POB_RUNNER_MODE ?? '') ? process.env.POB_RUNNER_MODE : 'run') as 'run' | 'exec' | 'image-run' | 'image-exec' });
process.once('SIGINT', () => { void shutdownEngine().finally(() => process.exit(0)); });
process.once('SIGTERM', () => { void shutdownEngine().finally(() => process.exit(0)); });
const execFileAsync = promisify(execFile);
async function engineHealth() {
  const options = engineOptions();
  let dockerAvailable = false;
  try { await execFileAsync(options.docker, ['--version'], { timeout: 3000 }); dockerAvailable = true; } catch { /* reported below */ }
  let imageAvailable = false;
  if (dockerAvailable) { try { await execFileAsync(options.docker, ['image', 'inspect', options.image], { timeout: 5000 }); imageAvailable = true; } catch { /* image may need pulling */ } }
  let pobDirectory = false;
  if (options.mode === 'run' || options.mode === 'exec') { try { await access(options.pobRoot, constants.R_OK); pobDirectory = true; } catch { /* configured path is unavailable */ } }
  return { backend: true, docker: dockerAvailable, image: imageAvailable, pobDirectory, engine: dockerAvailable && imageAvailable && (pobDirectory || options.mode === 'image-run' || options.mode === 'image-exec') ? 'ready' : 'unavailable', cache: getEngineStats(), config: { docker: options.docker, image: options.image, pobRoot: options.mode.startsWith('image-') ? null : options.pobRoot, timeoutMs: options.timeoutMs, maxConcurrent: options.maxConcurrent, identityTtlMs: options.identityTtlMs, mode: options.mode } };
}
function json(res: ServerResponse, status: number, value: unknown): void { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(value)); }
function readBody(req: IncomingMessage): Promise<string> { return new Promise((resolve, reject) => { let body = ''; req.on('data', chunk => { body += chunk.toString(); if (Buffer.byteLength(body) > 2_000_000) reject(new Error('Input exceeds size limit')); }); req.on('end', () => resolve(body)); req.on('error', reject); }); }
function selected(build: Build, selection: any) { return selection ? resolveBuildVariant(build, selection) : { build, xml: build.rawXml, selection: build.selection }; }
function metricDiff(current: Record<string, number>, target: Record<string, number>) { const result: Array<{ key: string; current?: number; target?: number; absolute?: number; percent?: number | null }> = []; for (const key of new Set([...Object.keys(current), ...Object.keys(target)])) { const a = current[key], b = target[key]; if (a === b) continue; result.push({ key, current: a, target: b, absolute: a === undefined || b === undefined ? undefined : b - a, percent: a === undefined || b === undefined || a === 0 ? null : ((b - a) / Math.abs(a)) * 100 }); } return result; }

const server = createServer(async (req, res) => {
  try {
    const url = req.url ?? '';
    if (req.method === 'GET' && url === '/api/health') return json(res, 200, await engineHealth());
    if (req.method === 'POST' && url === '/api/calculations') return json(res, 200, await runCalculation(JSON.parse(await readBody(req)), engineOptions()));
    if (req.method === 'POST' && url === '/api/builds/import') { const input = JSON.parse(await readBody(req)); if (!input.xml && !input.code) throw new Error('xml or code is required'); const build = importBuild(input.xml ?? input.code, input.xml ? 'xml' : 'pob-code'); builds.set(build.id, build); return json(res, 201, build); }
    const match = url.match(/^\/api\/builds\/([^/]+)(\/variants)?$/);
    if (req.method === 'GET' && match) { const build = builds.get(match[1]); if (!build) return json(res, 404, { error: 'Build not found' }); return json(res, 200, match[2] ? { itemSets: build.itemSets, skillSets: build.skillSets, passiveTreeSpecs: build.passiveTreeSpecs, configSets: build.configSets } : build); }
    if (req.method === 'POST' && url === '/api/recommendations') {
      const input = JSON.parse(await readBody(req));
      const current = builds.get(input.currentBuildId);
      const target = builds.get(input.targetBuildId);
      if (!current || !target) throw new Error('Both build ids are required');
      return json(res, 200, await recommendEquipment({ current, target, currentSelection: input.currentSelection, targetSelection: input.targetSelection, objective: input.objective, budget: input.budget, prices: input.prices, slots: input.slots, maxCandidates: input.maxCandidates, combat: input.combat, weights: input.weights }, engineOptions()));
    }
    if (req.method === 'POST' && url === '/api/recommendations/jobs') {
      const input = JSON.parse(await readBody(req));
      const id = randomUUID(); const job: RecommendationJob = { status:'queued', progress:0, processed:0, total:0, failed:0, skipped:0, cancel:false, polling:false }; recommendationJobs.set(id, job);
      void (async () => { try { job.status='running'; job.progress=0; const current=builds.get(input.currentBuildId), target=builds.get(input.targetBuildId); if (!current || !target) throw new Error('Both build ids are required'); if (job.cancel) { job.status='cancelled'; return; } const result=await recommendEquipment({ current, target, currentSelection:input.currentSelection, targetSelection:input.targetSelection, objective:input.objective, budget:input.budget, prices:input.prices, slots:input.slots, maxCandidates:input.maxCandidates, combat:input.combat, weights:input.weights, onProgress:(done,total)=>{ if(job.cancel) throw new Error('__cancelled__'); job.processed=done; job.total=total; job.progress=total?Math.round((done/total)*100):0; } }, engineOptions()); job.processed=result.processedCandidates; job.total=result.candidateCount; job.skipped=Math.max(0, result.candidateCount-result.processedCandidates); if (job.cancel) job.status='cancelled'; else { job.result=result; job.progress=100; job.status='completed'; } } catch (error) { if (error instanceof Error && error.message==='__cancelled__') job.status='cancelled'; else { job.status='failed'; job.error=error instanceof Error ? error.message : String(error); } } })();
      return json(res, 202, { id });
    }
    const jobMatch = url.match(/^\/api\/recommendations\/jobs\/([^/]+)(\/cancel)?$/);
    if (jobMatch && req.method === 'GET') { const job=recommendationJobs.get(jobMatch[1]); if (!job) return json(res,404,{error:'Job not found'}); return json(res,200,job); }
    if (jobMatch && req.method === 'POST' && jobMatch[2]) { const job=recommendationJobs.get(jobMatch[1]); if (!job) return json(res,404,{error:'Job not found'}); job.cancel=true; if (job.status==='queued') job.status='cancelled'; return json(res,200,{...job, cancellationRequested: job.status==='running'}); }
    if (req.method === 'POST' && url === '/api/simulations') {
      const input = JSON.parse(await readBody(req));
      const build = builds.get(input.buildId);
      if (!build) throw new Error('Build not found');
      if (!Array.isArray(input.operations)) throw new Error('operations must be an array');
      return json(res, 200, await simulateBuild(build, { selection: input.selection, operations: input.operations }, engineOptions()));
    }
    if (req.method === 'POST' && url === '/api/builds/compare') {
      const input = JSON.parse(await readBody(req));
      const current = builds.get(input.currentBuildId); const target = builds.get(input.targetBuildId);
      if (!current || !target) throw new Error('Both build ids are required');
      const currentVariant = selected(current, input.currentSelection); const targetVariant = selected(target, input.targetSelection);
      const structural = compareBuilds(currentVariant.build, targetVariant.build);
      if (input.mode !== 'calculated') return json(res, 200, { mode: 'structural', currentSelection: currentVariant.selection, targetSelection: targetVariant.selection, ...structural });
      const calcRequest = (variant: ReturnType<typeof selected>): CalculationRequest => ({ xml: variant.xml, name: 'Exile Compass comparison', selections: variant.selection });
      const [currentCalculation, targetCalculation] = await Promise.all([runCalculation(calcRequest(currentVariant), engineOptions()), runCalculation(calcRequest(targetVariant), engineOptions())]);
      return json(res, 200, { mode: 'calculated', currentSelection: currentCalculation.selection ?? currentVariant.selection, targetSelection: targetCalculation.selection ?? targetVariant.selection, structural, metrics: { current: currentCalculation.metrics, target: targetCalculation.metrics, differences: metricDiff(currentCalculation.metrics, targetCalculation.metrics), CombinedDPS: { current: currentCalculation.metrics.CombinedDPS, target: targetCalculation.metrics.CombinedDPS }, FullDPS: { current: currentCalculation.metrics.FullDPS, target: targetCalculation.metrics.FullDPS } } });
    }
    return json(res, 404, { error: 'Not found' });
  } catch (error) { return json(res, 400, { error: error instanceof Error ? error.message : String(error) }); }
});
server.listen(Number(process.env.PORT ?? 3000));




