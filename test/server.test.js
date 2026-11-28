'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.PORT = '0';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'bolkhata-'));
delete process.env.OPENAI_API_KEY;
const { server } = require('../server.js');

const base = () => `http://127.0.0.1:${server.address().port}`;
const j = async (method, url, body) => {
  const r = await fetch(base() + url, { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
  return { status: r.status, body: await r.json() };
};

test.after(() => server.close());

test('starts without any key and serves the app', async () => {
  await new Promise((r) => (server.listening ? r() : server.on('listening', r)));
  const html = await (await fetch(base() + '/')).text();
  assert.match(html, /Bol Khata/);
  const s = await j('GET', '/api/state');
  assert.strictEqual(s.body.config.aiKeySet, false);
  assert.strictEqual(s.body.customers.length, 7);
});

test('credit, payment, undo update the balance', async () => {
  const before = (await j('GET', '/api/customers/c3')).body.customer.balance;
  let r = await j('POST', '/api/transactions', { customerId: 'c3', type: 'credit', amount: 250, clientId: 'x1' });
  assert.strictEqual(r.body.customer.balance, before + 250);
  r = await j('POST', '/api/transactions', { customerId: 'c3', type: 'credit', amount: 250, clientId: 'x1' });
  assert.strictEqual(r.body.duplicate, true, 'retried offline entry saved once');
  r = await j('POST', '/api/transactions', { customerId: 'c3', type: 'payment', amount: 100 });
  assert.strictEqual(r.body.customer.balance, before + 150);
  r = await j('POST', '/api/undo');
  assert.strictEqual(r.body.removed.amount, 100);
  assert.strictEqual(r.body.customer.balance, before + 250);
});

test('validation and AI key message', async () => {
  assert.strictEqual((await j('POST', '/api/transactions', { customerId: 'c3', type: 'credit', amount: -5 })).status, 400);
  const ai = await j('POST', '/api/ai-parse', { text: 'hello' });
  assert.strictEqual(ai.status, 503);
  assert.strictEqual(ai.body.error, 'key not set');
});

test('summary and reminders', async () => {
  const s = await j('GET', '/api/summary?days=7');
  assert.ok(s.body.credit > 0);
  const rem = await j('GET', '/api/reminders?olderThanDays=7');
  assert.ok(rem.body.length >= 2);
  assert.ok(rem.body.every((c) => c.balance > 0 && c.oldestUnpaidDays >= 7));
});
