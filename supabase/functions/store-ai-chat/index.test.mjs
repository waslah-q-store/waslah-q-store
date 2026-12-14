import assert from 'node:assert/strict';
import { createHandler } from './index.ts';

const env = (name) => ({
  SUPABASE_URL: 'https://example.supabase.co',
  SUPABASE_ANON_KEY: 'anon-test-key',
  SUPABASE_SERVICE_ROLE_KEY: 'service-test-key',
  GEMINI_API_KEY: 'gemini-test-key',
  GEMINI_MODEL: 'gemini-3.5-flash-lite',
  ALLOWED_ORIGINS: 'https://waslah-q-store.github.io'
}[name]);

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' }
  });
}

function makeFetch({ geminiReply, geminiStatus = 200, inserted = [] } = {}) {
  return async (url, init = {}) => {
    const href = String(url);
    if (href.includes('/rpc/validate_customer_session')) {
      return json({ valid: true, phone: '966500000000' });
    }
    if (href.includes('/rest/v1/settings')) {
      return json([{ store_name: 'متجر وصلة Q', slogan: 'الإنترنت المناسب يبدأ من عندنا!', whatsapp: '', announcement: '', city: '', coverage_note: '', trial_days: 'يومان إلى ثلاثة أيام' }]);
    }
    if (href.includes('/rest/v1/products')) {
      return json([{ id: 3, name: 'Zain 186', operator: 'Zain', category: 'router', price: 186, compare_at: null, stock: 10, track_stock: true, description: '', features: '', details: '186 شهرياً', featured: true }]);
    }
    if (href.includes('/rest/v1/offers')) return json([]);
    if (href.includes('generativelanguage.googleapis.com')) {
      assert.equal(init.headers['x-goog-api-key'], 'gemini-test-key');
      if (geminiStatus !== 200) return json({ error: { message: 'quota' } }, geminiStatus);
      return json({ candidates: [{ content: { parts: [{ text: JSON.stringify(geminiReply) }] } }] });
    }
    if (href.endsWith('/rest/v1/requests')) {
      const payload = JSON.parse(init.body);
      inserted.push(payload);
      return json([{ id: 42, status: 'new', ...payload }], 201);
    }
    throw new Error(`Unexpected URL: ${href}`);
  };
}

function request(messages) {
  return new Request('https://example.supabase.co/functions/v1/store-ai-chat', {
    method: 'POST',
    headers: {
      Origin: 'https://waslah-q-store.github.io',
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ session_token: 'a'.repeat(64), messages })
  });
}

// Normal chat reply, no request.
{
  const handler = createHandler({
    env,
    fetchFn: makeFetch({ geminiReply: { reply: 'هلا بك، عندنا Zain 186 بسعر 186 ريال.', action: null } })
  });
  const response = await handler(request([{ role: 'user', content: 'وش عندكم؟' }]));
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.match(body.reply, /Zain 186/);
  assert.equal(body.request, null);
}

// Confirmed request uses verified phone and catalog price.
{
  const inserted = [];
  const handler = createHandler({
    env,
    now: () => 1_000_000,
    fetchFn: makeFetch({
      inserted,
      geminiReply: {
        reply: 'تمام، أنشئ الطلب الآن.',
        action: {
          type: 'create_request',
          request_type: 'order',
          customer_name: 'محمد',
          city: 'أبها',
          district: 'العرين',
          operator: 'Zain',
          product_id: 3,
          offer_id: null,
          notes: '',
          confirmed: true
        }
      }
    })
  });
  const response = await handler(request([
    { role: 'assistant', content: 'أكد الطلب؟' },
    { role: 'user', content: 'نعم، أكد الطلب' }
  ]));
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.request.id, 42);
  assert.match(body.reply, /رقم الطلب 42/);
  assert.equal(inserted.length, 1);
  assert.equal(inserted[0].phone, '966500000000');
  assert.equal(inserted[0].total, 186);
  assert.equal(inserted[0].product_name, 'Zain 186');
}

// Model cannot create a request without explicit latest confirmation.
{
  const inserted = [];
  const handler = createHandler({
    env,
    now: () => 2_000_000,
    fetchFn: makeFetch({
      inserted,
      geminiReply: {
        reply: 'أنشئه؟',
        action: {
          type: 'create_request',
          request_type: 'coverage',
          customer_name: 'محمد',
          city: 'أبها',
          district: 'العرين',
          operator: 'Zain',
          product_id: null,
          offer_id: null,
          notes: '',
          confirmed: true
        }
      }
    })
  });
  const response = await handler(request([{ role: 'user', content: 'أبي فحص تغطية' }]));
  assert.equal(response.status, 409);
  assert.equal(inserted.length, 0);
}

// Gemini quota becomes a safe Arabic error without provider details.
{
  const handler = createHandler({
    env,
    fetchFn: makeFetch({ geminiStatus: 429 })
  });
  const response = await handler(request([{ role: 'user', content: 'هلا' }]));
  assert.equal(response.status, 429);
  const body = await response.json();
  assert.match(body.reply, /حد الاستخدام/);
  assert.doesNotMatch(JSON.stringify(body), /gemini-test-key/);
}

// CORS preflight and origin restriction.
{
  const handler = createHandler({ env, fetchFn: makeFetch() });
  const ok = await handler(new Request('https://example.supabase.co/functions/v1/store-ai-chat', {
    method: 'OPTIONS',
    headers: { Origin: 'https://waslah-q-store.github.io' }
  }));
  assert.equal(ok.status, 204);
  assert.equal(ok.headers.get('Access-Control-Allow-Origin'), 'https://waslah-q-store.github.io');

  const blocked = await handler(new Request('https://example.supabase.co/functions/v1/store-ai-chat', {
    method: 'POST',
    headers: { Origin: 'https://evil.example', 'Content-Type': 'application/json' },
    body: '{}'
  }));
  assert.equal(blocked.status, 403);
}

console.log('store-ai-chat tests passed');
