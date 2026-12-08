const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const express = require('express');
const { mutationQueue } = require('../utils/rbac');

function deferred() {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
}

async function harness(t) {
  const app = express();
  const entered = [];
  const committed = [];
  const signals = new Map();
  const gates = new Map();
  const signal = (kind, name) => {
    const key = `${kind}:${name}`;
    if (!signals.has(key)) signals.set(key, deferred());
    return signals.get(key);
  };
  app.use((req, res, next) => {
    const name = req.path.split('/').pop();
    signal('arrived', name).resolve();
    res.once('close', () => signal('closed', name).resolve());
    next();
  });
  app.use(mutationQueue());
  app.post('/writes/:name', async (req, res) => {
    const { name } = req.params;
    entered.push(name);
    signal('entered', name).resolve();
    if (gates.has(name)) await gates.get(name).promise;
    if (name === 'failure') throw new Error('Simulated write failure');
    committed.push(name);
    res.status(201).json({ name });
  });
  app.use((error, req, res, next) => res.status(500).json({ error: error.message }));
  const server = http.createServer(app);
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  t.after(async () => {
    for (const gate of gates.values()) gate.resolve();
    const closed = new Promise(resolve => server.close(resolve));
    server.closeAllConnections();
    await closed;
  });
  function post(name) {
    let req;
    const result = new Promise(resolve => {
      req = http.request({ hostname: '127.0.0.1', port: server.address().port, method: 'POST', path: `/writes/${name}`, agent: false }, res => {
        res.resume();
        res.once('end', () => resolve({ status: res.statusCode }));
      });
      req.once('error', error => resolve({ error }));
      req.end();
    });
    return { req, result };
  }
  return { post, entered, committed, wait: (kind, name) => signal(kind, name).promise,
    hold(name) { const gate = deferred(); gates.set(name, gate); return gate.resolve; } };
}

test('An aborted active request keeps its write exclusive until its delayed mutation completes', { timeout: 10000 }, async t => {
  const api = await harness(t);
  const release = api.hold('first');
  const first = api.post('first');
  await api.wait('entered', 'first');
  first.req.destroy();
  await api.wait('closed', 'first');

  const second = api.post('second');
  await api.wait('arrived', 'second');
  assert.deepEqual(api.entered, ['first'], 'A disconnected in-flight writer must still exclude the next writer');
  release();
  assert.equal((await second.result).status, 201);
  assert.deepEqual(api.committed, ['first', 'second']);
  await first.result;
});

test('A request aborted while queued is skipped and does not block subsequent writes', { timeout: 10000 }, async t => {
  const api = await harness(t);
  const release = api.hold('first');
  const first = api.post('first');
  await api.wait('entered', 'first');
  const abandoned = api.post('abandoned');
  await api.wait('arrived', 'abandoned');
  abandoned.req.destroy();
  await api.wait('closed', 'abandoned');
  const third = api.post('third');
  await api.wait('arrived', 'third');

  release();
  assert.equal((await first.result).status, 201);
  assert.equal((await third.result).status, 201);
  assert.deepEqual(api.entered, ['first', 'third']);
  assert.deepEqual(api.committed, ['first', 'third']);
  await abandoned.result;
});

test('An asynchronous write error releases the queue through the JSON error response', { timeout: 10000 }, async t => {
  const api = await harness(t);
  const release = api.hold('failure');
  const failure = api.post('failure');
  await api.wait('entered', 'failure');
  const next = api.post('next');
  await api.wait('arrived', 'next');
  release();
  assert.equal((await failure.result).status, 500);
  assert.equal((await next.result).status, 201);
  assert.deepEqual(api.entered, ['failure', 'next']);
  assert.deepEqual(api.committed, ['next']);
});
