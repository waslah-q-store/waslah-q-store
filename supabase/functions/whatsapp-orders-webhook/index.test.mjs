import assert from 'node:assert/strict';
import { createHandler, extractSaudiPhone, normalizeSerial } from './index.ts';

const env = (name) => ({
  SUPABASE_URL: 'https://example.supabase.co',
  SUPABASE_SERVICE_ROLE_KEY: 'service-test-key',
  WHATSAPP_WEBHOOK_TOKEN: 'test-token',
}[name]);

function json(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
}

function makeFetch(devices, calls) {
  return async (url, init = {}) => {
    const href = String(url);
    calls.push({ href, method: init.method || 'GET', body: init.body ? JSON.parse(init.body) : null });
    assert.equal(init.headers.Authorization, 'Bearer service-test-key');
    if (href.includes('/rest/v1/devices?select=')) return json(devices);
    if (href.includes('/rest/v1/requests?select=id')) return json([]);
    if (href.endsWith('/rest/v1/requests')) return json([{ id: 77 }], 201);
    if (href.includes('/rest/v1/devices?id=in.')) return new Response(null, { status: 204 });
    throw new Error(`Unexpected URL: ${href}`);
  };
}

function webhook(payload, token = 'test-token') {
  return new Request('https://example.supabase.co/functions/v1/whatsapp-orders-webhook', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload),
  });
}

function groupMessage(text) {
  return {
    typeWebhook: 'incomingMessageReceived',
    idMessage: 'MSG123',
    senderData: { chatId: '120363000000000000@g.us', senderName: 'موظف' },
    messageData: { typeMessage: 'textMessage', textMessageData: { textMessage: text } },
  };
}

// Helpers.
assert.equal(extractSaudiPhone('جوال العميل 0555 123 456'), '966555123456');
assert.equal(extractSaudiPhone('رقم ٠٥٥٥١٢٣٤٥٦'), '966555123456');
assert.equal(extractSaudiPhone('بدون رقم'), null);
assert.equal(normalizeSerial('sn-123 456'), 'SN123456');

// Wrong token -> 401, no DB calls.
{
  const calls = [];
  const handler = createHandler({ env, fetchFn: makeFetch([], calls) });
  const res = await handler(webhook(groupMessage('SN123456'), 'wrong'));
  assert.equal(res.status, 401);
  assert.equal(calls.length, 0);
}

// Private chat and unrelated events -> 200 ignored.
{
  const calls = [];
  const handler = createHandler({ env, fetchFn: makeFetch([], calls) });
  const priv = groupMessage('SN123456');
  priv.senderData.chatId = '966555123456@c.us';
  assert.equal((await (await handler(webhook(priv))).json()).ignored, true);
  const other = { typeWebhook: 'stateInstanceChanged' };
  assert.equal((await (await handler(webhook(other))).json()).ignored, true);
  assert.equal(calls.length, 0);
}

// Serial + phone + known operator -> request created, device activated+linked.
{
  const calls = [];
  const devices = [{ id: 5, name: 'راوتر زين', serial: 'SN-123456', operator: 'Zain', status: 'inactive', request_id: null }];
  const handler = createHandler({ env, fetchFn: makeFetch(devices, calls) });
  const res = await handler(webhook(groupMessage('طلب جديد أبها، الجهاز SN123456، جوال العميل 0555123456')));
  const body = await res.json();
  assert.equal(res.status, 200);
  assert.deepEqual(body.activated, [5]);
  assert.deepEqual(body.requests, [77]);
  const insert = calls.find((c) => c.href.endsWith('/rest/v1/requests'));
  assert.equal(insert.body.operator, 'Zain');
  assert.equal(insert.body.phone, '966555123456');
  assert.equal(insert.body.city, 'أبها');
  const patch = calls.find((c) => c.method === 'PATCH');
  assert.deepEqual(patch.body, { status: 'activated', request_id: 77 });
}

// Unknown operator -> activated only, no invented request.
{
  const calls = [];
  const devices = [{ id: 6, name: 'جهاز', serial: 'ABC999', operator: null, status: 'inactive', request_id: null }];
  const handler = createHandler({ env, fetchFn: makeFetch(devices, calls) });
  const body = await (await handler(webhook(groupMessage('تم تسليم ABC999 للعميل 0555123456')))).json();
  assert.deepEqual(body.activated, [6]);
  assert.deepEqual(body.requests, []);
  assert.equal(calls.some((c) => c.href.endsWith('/rest/v1/requests')), false);
}

// No matching serial -> ignored.
{
  const calls = [];
  const handler = createHandler({ env, fetchFn: makeFetch([], calls) });
  const body = await (await handler(webhook(groupMessage('طلب بدون جهاز 0555123456')))).json();
  assert.equal(body.ignored, true);
  assert.equal(body.reason, 'no_device_serial');
}

console.log('whatsapp-orders-webhook tests passed');
