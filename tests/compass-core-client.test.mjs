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
  assert.equal((await first).wasmMemoryBytes, 101);
  assert.equal(workers[0].terminated, true);
  const next = client.call('initialize');
  assert.equal(workers.length, 2);
  workers[1].handlers.message({ data: { id: workers[1].message.id, ok: true } });
  await next;
  client.close();
});

test('normal recycling preserves queued calculations and dispatches them on the new worker', async () => {
  const workers = [];
  const client = new CompassClient({ maxWasmMemoryBytes: 100, workerFactory: () => {
    const worker = { handlers: {}, terminated: false, messages: [],
      addEventListener(type, handler) { this.handlers[type] = handler; },
      postMessage(message) { this.messages.push(message); },
      terminate() { this.terminated = true; } };
    workers.push(worker);
    return worker;
  } });
  const first = client.call('calculate', { request: { xml: 'A' } });
  const second = client.call('calculate', { request: { xml: 'B' } });
  assert.equal(workers[0].messages.length, 1);
  workers[0].handlers.message({ data: { id: workers[0].messages[0].id, ok: true, wasmMemoryBytes: 101 } });
  assert.equal((await first).wasmMemoryBytes, 101);
  assert.equal(workers[0].terminated, true);
  assert.equal(workers.length, 2);
  assert.equal(workers[1].messages[0].request.xml, 'B');
  workers[1].handlers.message({ data: { id: workers[1].messages[0].id, ok: true, wasmMemoryBytes: 20 } });
  assert.equal((await second).wasmMemoryBytes, 20);
  client.close();
});

test('cancelling an active request restarts safely while preserving the next queued request', async () => {
  const workers = [];
  const client = new CompassClient({ workerFactory: () => {
    const worker = { handlers: {}, terminated: false,
      addEventListener(type, handler) { this.handlers[type] = handler; },
      postMessage(message) { this.message = message; },
      terminate() { this.terminated = true; } };
    workers.push(worker);
    return worker;
  } });
  const controller = new AbortController();
  const first = client.call('calculate', {}, { signal: controller.signal });
  const second = client.call('calculate');
  controller.abort(new Error('user cancelled'));
  await assert.rejects(first, /user cancelled/);
  assert.equal(workers[0].terminated, true);
  workers[1].handlers.message({ data: { id: workers[1].message.id, ok: true, ready: true } });
  assert.equal((await second).ready, true);
  client.close();
});

test('cancelling a queued request leaves the active worker untouched', async () => {
  const worker = { handlers: {}, messages: [], terminated: false,
    addEventListener(type, handler) { this.handlers[type] = handler; },
    postMessage(message) { this.messages.push(message); },
    terminate() { this.terminated = true; } };
  const client = new CompassClient({ workerFactory: () => worker });
  const first = client.call('calculate');
  const controller = new AbortController();
  const queued = client.call('calculate', {}, { signal: controller.signal });
  controller.abort(new Error('queued cancelled'));
  await assert.rejects(queued, /queued cancelled/);
  assert.equal(worker.terminated, false);
  worker.handlers.message({ data: { id: worker.messages[0].id, ok: true } });
  await first;
  assert.equal(worker.messages.length, 1);
  client.close();
});
