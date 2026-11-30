export class CompassClient {
  constructor({ workerFactory = () => new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }),
    timeoutMs = 90_000, maxWasmMemoryBytes = 600 * 1024 * 1024 } = {}) {
    this.workerFactory = workerFactory;
    this.timeoutMs = timeoutMs;
    this.maxWasmMemoryBytes = maxWasmMemoryBytes;
    this.pending = new Map();
    this.nextId = 0;
  }

  ensureWorker() {
    if (this.worker) return this.worker;
    const worker = this.workerFactory();
    worker.addEventListener('message', ({ data }) => {
      const pending = this.pending.get(data.id);
      if (!pending) return;
      clearTimeout(pending.timer);
      this.pending.delete(data.id);
      if (data.ok) {
        if (data.wasmMemoryBytes >= this.maxWasmMemoryBytes) this.recycleRequested = true;
        if (this.recycleRequested && this.pending.size === 0) {
          pending.resolve({ ...data, workerRecycled: true });
          this.restart();
        } else pending.resolve(data);
      }
      else {
        pending.reject(new Error(data.error));
        if (this.recycleRequested && this.pending.size === 0) this.restart();
      }
    });
    worker.addEventListener('error', event => this.restart(new Error(event.message || 'Worker failure')));
    this.worker = worker;
    return worker;
  }

  call(type, payload = {}) {
    const worker = this.ensureWorker();
    const id = ++this.nextId;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => this.restart(new Error(`Compass Core timeout: ${type}`)), this.timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      worker.postMessage({ id, type, ...payload });
    });
  }

  restart(reason = new Error('Worker restarted')) {
    this.worker?.terminate();
    this.worker = undefined;
    this.recycleRequested = false;
    for (const pending of this.pending.values()) {
      clearTimeout(pending.timer);
      pending.reject(reason);
    }
    this.pending.clear();
  }

  close() { this.restart(new Error('Compass Core disposed')); }
}
