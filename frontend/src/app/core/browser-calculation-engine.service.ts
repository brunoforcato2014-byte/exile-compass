import { Injectable, InjectionToken, inject, signal } from '@angular/core';
import { Observable } from 'rxjs';
import { CompassClient, CompassProgress, CompassResponse } from '../../../../experimental/compass-core/client.js';
import { resolveVariantXml } from '../../../../experimental/compass-core/variants.js';
import { Build, Calculation, VariantSelection } from './models';

export type BrowserEnginePhase = 'not-initialized'|'downloading-runtime'|'loading-game-data'|
  'initializing-engine'|'ready'|'calculating'|'error';

export const COMPASS_CORE_ASSET_BASE = new InjectionToken<string>('Compass Core asset base', {
  providedIn: 'root',
  factory: () => (globalThis as typeof globalThis & { __COMPASS_CORE_ASSET_BASE__?: string })
    .__COMPASS_CORE_ASSET_BASE__ || '/compass-core-build/releases/',
});

@Injectable({ providedIn: 'root' })
export class BrowserCalculationEngine {
  private readonly base = inject(COMPASS_CORE_ASSET_BASE);
  private readonly maxWasmMemoryBytes = 600 * 1024 * 1024;
  private client?: CompassClient;
  private epoch = 0;
  readonly phase = signal<BrowserEnginePhase>('not-initialized');
  readonly progress = signal<{ asset?: string; loadedBytes: number; totalBytes?: number } | null>(null);
  readonly error = signal('');
  readonly distributionVersion = signal('');
  readonly wasmMemoryBytes = signal<number | null>(null);
  readonly luaMemoryBytes = signal<number | null>(null);
  readonly timings = signal<{ initializeMs?: number; calculateMs?: number }>({});

  private getClient(): CompassClient {
    return this.client ??= new CompassClient({
      assetBase: this.base,
      timeoutMs: 120_000,
      maxWasmMemoryBytes: this.maxWasmMemoryBytes,
      workerFactory: () => new Worker('/compass-core/worker.js', { type: 'module' }),
      onProgress: (event: CompassProgress) => {
        this.phase.set(event.phase as BrowserEnginePhase);
        if (event.loadedBytes !== undefined) this.progress.set({ asset: event.asset,
          loadedBytes: event.loadedBytes, totalBytes: event.totalBytes });
        else if (event.phase === 'ready' || event.phase === 'calculating') this.progress.set(null);
        if (event.phase === 'error') this.error.set(event.message || 'Compass Core failed');
      },
    });
  }

  calculate(build: Build, selection: VariantSelection, name: string): Observable<Calculation> {
    return new Observable(subscriber => {
      const controller = new AbortController();
      let finished = false;
      const epoch = this.epoch;
      try {
        if (!build.rawXml) throw new Error('Build XML unavailable');
        const resolved = resolveVariantXml(build.rawXml, selection);
        this.error.set('');
        this.getClient().call('calculate', { request: { xml: resolved.xml, name, accurateTimeless: false } },
          { signal: controller.signal }).then((response: CompassResponse) => {
            if (subscriber.closed) return;
            if (epoch !== this.epoch) { subscriber.error(new Error('Engine restarted')); return; }
            if (!response.result) throw new Error('Compass Core returned no result');
            this.distributionVersion.set(response.distributionVersion || '');
            this.wasmMemoryBytes.set(response.wasmMemoryBytes ?? null);
            this.luaMemoryBytes.set(response.luaMemoryBytes ?? null);
            this.timings.set({ initializeMs: response.initializeMs, calculateMs: response.calculateMs });
            this.phase.set((response.wasmMemoryBytes ?? 0) >= this.maxWasmMemoryBytes ? 'not-initialized' : 'ready');
            finished = true;
            subscriber.next({ metrics: response.result.metrics, selection: resolved.selection,
              engine: { source: 'path-of-building', strategy: 'browser', accuracy: 'legacy',
                version: response.result.engine?.version, distributionVersion: response.distributionVersion,
                cacheIdentity: `browser:${response.distributionVersion}:legacy` } });
            subscriber.complete();
          }).catch((cause: unknown) => {
            if (subscriber.closed) return;
            const message = cause instanceof Error ? cause.message : String(cause);
            if (epoch === this.epoch) {
              this.error.set(message);
              this.phase.set('error');
            }
            finished = true;
            subscriber.error(new Error(message));
          });
      } catch (cause) {
        finished = true;
        this.error.set(cause instanceof Error ? cause.message : String(cause));
        this.phase.set('error');
        subscriber.error(cause);
      }
      return () => {
        if (!finished) {
          controller.abort(new Error('Calculation cancelled'));
          this.phase.set('not-initialized');
          this.progress.set(null);
        }
      };
    });
  }

  initialize(): Promise<void> {
    this.error.set('');
    const epoch = this.epoch;
    return this.getClient().call('initialize').then(response => {
      if (epoch !== this.epoch) return;
      this.distributionVersion.set(response.distributionVersion || '');
      this.wasmMemoryBytes.set(response.wasmMemoryBytes ?? null);
      this.luaMemoryBytes.set(response.luaMemoryBytes ?? null);
      this.phase.set('ready');
    }).catch((cause: unknown) => {
      if (epoch === this.epoch) {
        this.error.set(cause instanceof Error ? cause.message : String(cause));
        this.phase.set('error');
      }
      throw cause;
    });
  }

  restart(): void {
    this.epoch++;
    this.client?.restart();
    this.phase.set('not-initialized');
    this.progress.set(null);
    this.error.set('');
    this.distributionVersion.set('');
    this.wasmMemoryBytes.set(null);
    this.luaMemoryBytes.set(null);
    this.timings.set({});
  }

  clearCache(): Promise<boolean> {
    return this.getClient().call('clearCache').then(response => Boolean(response.cleared));
  }
}
