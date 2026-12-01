export class CompassClient {
  constructor({ workerFactory = () => new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }),
    timeoutMs = 90_000, maxWasmMemoryBytes = 600 * 1024 * 1024,
    assetBase, onProgress = () => {} } = {}) {
    this.workerFactory = workerFactory;
    this.timeoutMs = timeoutMs;
    this.maxWasmMemoryBytes = maxWasmMemoryBytes;
    this.assetBase = assetBase;
    this.onProgress = onProgress;
    this.queue = [];
    this.nextId = 0;
  }

  ensureWorker() {
    if (this.worker) return this.worker;
    const worker = this.workerFactory();
    worker.addEventListener('message', ({ data }) => {
      const active = this.active;
      if (!active || data.id !== active.id) return;
      if (data.type === 'progress') { this.onProgress(data); return; }
      clearTimeout(active.timer);
      active.signal?.removeEventListener('abort', active.abort);
      this.active = undefined;
      if (data.ok) active.resolve(data);
      else active.reject(new Error(data.error));
      if (data.wasmMemoryBytes >= this.maxWasmMemoryBytes) this.stopWorker();
      this.drain();
    });
    worker.addEventListener('error', event => this.failActive(new Error(event.message || 'Worker failure')));
    this.worker = worker;
    return worker;
  }

  drain() {
    if (this.active || !this.queue.length) return;
    const next = this.queue.shift();
    if (next.signal?.aborted) {
      next.signal.removeEventListener('abort', next.abort);
      next.reject(next.signal.reason ?? new Error('Cancelled'));
      this.drain();
      return;
    }
    this.active = next;
    next.timer = setTimeout(() => this.failActive(new Error(`Compass Core timeout: ${next.type}`)), this.timeoutMs);
    try { this.ensureWorker().postMessage({ id: next.id, type: next.type, assetBase: this.assetBase, ...next.payload }); }
    catch (error) { this.failActive(error); }
  }

  call(type, payload = {}, { signal } = {}) {
    const id = ++this.nextId;
    return new Promise((resolve, reject) => {
      const request = { id, type, payload, signal, resolve, reject };
      if (signal?.aborted) { reject(signal.reason ?? new Error('Cancelled')); return; }
      request.abort = () => this.cancel(id, signal.reason);
      signal?.addEventListener('abort', request.abort, { once: true });
      this.queue.push(request);
      this.drain();
    });
  }

  cancel(id, reason = new Error('Cancelled')) {
    if (this.active?.id === id) { this.failActive(reason); return true; }
    const index = this.queue.findIndex(request => request.id === id);
    if (index < 0) return false;
    const request = this.queue.splice(index, 1)[0];
    request.signal?.removeEventListener('abort', request.abort);
    request.reject(reason);
    return true;
  }

  failActive(reason) {
    const active = this.active;
    this.active = undefined;
    if (active) {
      clearTimeout(active.timer);
      active.signal?.removeEventListener('abort', active.abort);
      active.reject(reason);
    }
    this.stopWorker();
    this.drain();
  }

  stopWorker() { this.worker?.terminate(); this.worker = undefined; }

  restart(reason = new Error('Worker restarted')) {
    this.stopWorker();
    if (this.active) {
      clearTimeout(this.active.timer);
      this.active.signal?.removeEventListener('abort', this.active.abort);
      this.active.reject(reason);
      this.active = undefined;
    }
    for (const request of this.queue.splice(0)) {
      request.signal?.removeEventListener('abort', request.abort);
      request.reject(reason);
    }
  }

  close() { this.restart(new Error('Compass Core disposed')); }
}
