import assert from 'node:assert/strict';
import { createHandler, extractSaudiPhone, normalizeSerial, outOfHoursPeriod } from './index.ts';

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
    if (href.includes('/rest/v1/settings?')) return json([{ whatsapp_ai_enabled: false }]);
    if (href.endsWith('/rest/v1/whatsapp_ai_processed')) return new Response(null, { status: 201 });
    if (href.includes('/rest/v1/whatsapp_ai_chats?select=')) return json([]);
    if (href.includes('/rest/v1/whatsapp_ai_chats?on_conflict=')) return new Response(null, { status: 201 });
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
  assert.ok(calls.length >= 1); // private chat never reaches device activation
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

// Private AI reply trial: incoming text answered via Gemini + GREEN-API,
// outgoing ignored, stop word opts out, duplicate id ignored.
{
  const calls = [];
  const aiEnv = (name) => ({
    SUPABASE_URL: 'https://example.supabase.co',
    SUPABASE_SERVICE_ROLE_KEY: 'service-test-key',
    WHATSAPP_WEBHOOK_TOKEN: 'test-token',
    GEMINI_API_KEY: 'gemini-test',
    GREEN_API_URL: 'https://7107.api.greenapi.com',
    GREEN_API_ID_INSTANCE: '7107',
    GREEN_API_TOKEN: 'green-test',
  }[name]);
  let processed = new Set();
  const aiFetch = async (url, init = {}) => {
    const href = String(url);
    calls.push({ href, method: init.method || 'GET', body: init.body ? JSON.parse(init.body) : null });
    if (href.includes('/rest/v1/settings?')) return json([{ whatsapp_ai_enabled: true, store_name: 'وصلة Q', coverage_note: '', trial_days: 'يومين إلى ثلاثة أيام' }]);
    if (href.endsWith('/rest/v1/whatsapp_ai_processed')) {
      const id = JSON.parse(init.body).id_message;
      if (processed.has(id)) return json({ error: 'duplicate' }, 409);
      processed.add(id); return new Response(null, { status: 201 });
    }
    if (href.includes('/rest/v1/whatsapp_ai_chats?select=')) return json([]);
    if (href.includes('/rest/v1/whatsapp_ai_chats?on_conflict=')) return new Response(null, { status: 201 });
    if (href.includes('/rest/v1/products?')) return json([{ name: 'زين 186', operator: 'Zain', price: 186, stock: 5, track_stock: true }]);
    if (href.includes('/rest/v1/offers?')) return json([]);
    if (href.includes('generativelanguage.googleapis.com')) return json({ candidates: [{ content: { parts: [{ text: 'عرض زين 186 ريالاً، ونفحص التغطية حسب حيك.' }] } }] });
    if (href.includes('/sendMessage/')) return json({ idMessage: 'OUT1' });
    throw new Error(`Unexpected URL: ${href}`);
  };
  const handler = createHandler({ env: aiEnv, fetchFn: aiFetch });
  const priv = (text, id = 'P1', type = 'incomingMessageReceived') => webhook({
    typeWebhook: type, idMessage: id,
    senderData: { chatId: '966555123456@c.us', sender: '966555123456@c.us' },
    instanceData: { wid: '966566677336@c.us' },
    messageData: { typeMessage: 'textMessage', textMessageData: { textMessage: text } },
  });
  let body = await (await handler(priv('كم سعر زين؟'))).json();
  assert.equal(body.ai_reply, 'sent');
  const sent = calls.find((c) => c.href.includes('/sendMessage/'));
  assert.match(sent.body.message, /186/);
  assert.match(sent.body.message, /إيقاف/);
  // Duplicate delivery of same message id -> ignored, no second send.
  const sendsBefore = calls.filter((c) => c.href.includes('/sendMessage/')).length;
  body = await (await handler(priv('كم سعر زين؟'))).json();
  assert.equal(body.reason, 'duplicate_message');
  assert.equal(calls.filter((c) => c.href.includes('/sendMessage/')).length, sendsBefore);
  // Outgoing private message -> ignored.
  body = await (await handler(priv('رد محمد', 'P2', 'outgoingMessageReceived'))).json();
  assert.equal(body.reason, 'outgoing_private');
  // Stop word -> confirmation sent with opt-out saved.
  body = await (await handler(priv('إيقاف', 'P3'))).json();
  assert.equal(body.ai_reply, 'sent');
  const saved = calls.filter((c) => c.href.includes('whatsapp_ai_chats?on_conflict=')).at(-1);
  assert.equal(saved.body.opted_out, true);
}
console.log('whatsapp ai reply tests passed');


// Out-of-hours voice: period math (Asia/Riyadh = UTC+3).
assert.equal(outOfHoursPeriod(Date.UTC(2026, 11, 28, 3, 0), '06:00', '12:00'), '2026-12-28'); // 06:00 Riyadh, window opens
assert.equal(outOfHoursPeriod(Date.UTC(2026, 11, 28, 8, 59), '06:00', '12:00'), '2026-12-28'); // 11:59 Riyadh
assert.equal(outOfHoursPeriod(Date.UTC(2026, 11, 28, 9, 0), '06:00', '12:00'), null); // 12:00 Riyadh, window closed
assert.equal(outOfHoursPeriod(Date.UTC(2026, 11, 28, 2, 59), '06:00', '12:00'), null); // 05:59 Riyadh


// Out-of-hours voice sent once per period, AI reply still follows.
{
  const calls = [];
  const voiceEnv = (name) => ({
    SUPABASE_URL: 'https://example.supabase.co',
    SUPABASE_SERVICE_ROLE_KEY: 'service-test-key',
    WHATSAPP_WEBHOOK_TOKEN: 'test-token',
    GEMINI_API_KEY: 'gemini-test-key',
    GREEN_API_URL: 'https://7107.api.greenapi.com',
    GREEN_API_ID_INSTANCE: '7107',
    GREEN_API_TOKEN: 'green-test-token',
  }[name]);
  let chatRow = null;
  const processedIds = new Set();
  const voiceFetch = async (url, init = {}) => {
    const href = String(url);
    calls.push({ href, method: init.method || 'GET', body: init.body ? JSON.parse(init.body) : null });
    if (href.includes('/rest/v1/settings?')) return json([{
      whatsapp_ai_enabled: true, store_name: 'وصلة Q', coverage_note: '', trial_days: '',
      whatsapp: '966566677336',
      whatsapp_out_of_hours_voice_enabled: true,
      // Voice window covering the current Riyadh time (dynamic below).
      whatsapp_work_start: workStart, whatsapp_work_end: workEnd,
      whatsapp_out_of_hours_voice_url: 'https://example.supabase.co/storage/v1/object/public/waslah-audio/waslah-q-out-of-hours-voice.mp3',
    }]);
    if (href.endsWith('/rest/v1/whatsapp_ai_processed')) {
      const id = JSON.parse(init.body).id_message;
      if (processedIds.has(id)) return json({ error: 'duplicate' }, 409);
      processedIds.add(id); return new Response(null, { status: 201 });
    }
    if (href.includes('/rest/v1/whatsapp_ai_chats?select=')) return json(chatRow ? [chatRow] : []);
    if (href.includes('/rest/v1/whatsapp_ai_chats?on_conflict=')) {
      chatRow = { ...(chatRow || {}), ...JSON.parse(init.body) };
      return new Response(null, { status: 201 });
    }
    if (href.includes('/rest/v1/products?')) return json([]);
    if (href.includes('/rest/v1/offers?')) return json([]);
    if (href.includes('generativelanguage.googleapis.com')) return json({ candidates: [{ content: { parts: [{ text: 'أهلاً بك.' }] } }] });
    if (href.includes('/sendFileByUrl/')) return json({ idMessage: 'VOICE1' });
    if (href.includes('/sendMessage/')) return json({ idMessage: 'OUT1' });
    throw new Error(`Unexpected URL: ${href}`);
  };
  // Pick a voice window covering the current Riyadh time.
  const riyadhHour = new Date(Date.now() + 3 * 3600 * 1000).getUTCHours();
  const fmt = (h) => `${String(((h % 24) + 24) % 24).padStart(2, '0')}:00`;
  const workStart = fmt(riyadhHour - 1);
  const workEnd = fmt(riyadhHour + 2);
  const handler = createHandler({ env: voiceEnv, fetchFn: voiceFetch });
  const priv = (id) => webhook({
    typeWebhook: 'incomingMessageReceived', idMessage: id,
    senderData: { chatId: '966555123456@c.us', sender: '966555123456@c.us' },
    instanceData: { wid: '966566677336@c.us' },
    messageData: { typeMessage: 'textMessage', textMessageData: { textMessage: 'السلام عليكم' } },
  });
  let body = await (await handler(priv('V1'))).json();
  assert.equal(body.ai_reply, 'sent');
  assert.equal(calls.filter((c) => c.href.includes('/sendFileByUrl/')).length, 1);
  const voiceCall = calls.find((c) => c.href.includes('/sendFileByUrl/'));
  assert.equal(voiceCall.body.chatId, '966555123456@c.us');
  assert.match(voiceCall.body.urlFile, /waslah-q-out-of-hours-voice\.mp3$/);
  // Second message in the same period: no second voice.
  body = await (await handler(priv('V2'))).json();
  assert.equal(body.ai_reply, 'sent');
  assert.equal(calls.filter((c) => c.href.includes('/sendFileByUrl/')).length, 1);
}
console.log('out-of-hours voice tests passed');
