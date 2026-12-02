export interface CompassProgress {
  id: number;
  type: 'progress';
  phase: string;
  asset?: string;
  loadedBytes?: number;
  totalBytes?: number;
  message?: string;
}

export interface CompassResponse {
  id: number;
  ok: true;
  result?: { metrics: Record<string, number>; engine?: { version?: string } };
  distributionVersion?: string;
  initializeMs?: number;
  calculateMs?: number;
  wasmMemoryBytes?: number;
  luaMemoryBytes?: number;
  cleared?: boolean;
}

export class CompassClient {
  constructor(options?: {
    workerFactory?: () => Worker;
    timeoutMs?: number;
    maxWasmMemoryBytes?: number;
    assetBase?: string;
    onProgress?: (event: CompassProgress) => void;
  });
  call(type: string, payload?: Record<string, unknown>, options?: { signal?: AbortSignal }): Promise<CompassResponse>;
  restart(reason?: Error): void;
  close(): void;
}
