import test from 'node:test';
import assert from 'node:assert/strict';
import { CompassClient } from '../experimental/compass-core/client.js';

test('timed out calculation terminates worker and next request uses a new worker', async () => {
  const workers = [];
  class FakeWorker {
    listeners = new Map();
    terminated = false;
    constructor() { workers.push(this); }
    addEventListener(type, callback) { this.listeners.set(type, callback); }
    postMessage(data) { this.request = data; }
    terminate() { this.terminated = true; }
    reply(data) { this.listeners.get('message')({ data }); }
  }
  const client = new CompassClient({ workerFactory: () => new FakeWorker(), timeoutMs: 10 });
  await assert.rejects(client.call('calculate', { xml: '<x/>' }), /timeout/i);
  assert.equal(workers[0].terminated, true);
  const next = client.call('initialize');
  workers[1].reply({ id: workers[1].request.id, ok: true, ready: true });
  assert.equal((await next).ready, true);
  client.close();
});

test('memory ceiling recycles a worker after delivering its calculation', async () => {
  const workers = [];
  const client = new CompassClient({ maxWasmMemoryBytes: 100, workerFactory: () => {
    const worker = {
      handlers: {}, terminated: false,
      addEventListener(type, handler) { this.handlers[type] = handler; },
      postMessage(message) { this.message = message; },
      terminate() { this.terminated = true; },
    };
    workers.push(worker);
    return worker;
  } });
  const first = client.call('calculate');
  workers[0].handlers.message({ data: { id: workers[0].message.id, ok: true, wasmMemoryBytes: 101 } });
  assert.equal((await first).workerRecycled, true);
  assert.equal(workers[0].terminated, true);
  const next = client.call('initialize');
  assert.equal(workers.length, 2);
  workers[1].handlers.message({ data: { id: workers[1].message.id, ok: true } });
  await next;
  client.close();
});
