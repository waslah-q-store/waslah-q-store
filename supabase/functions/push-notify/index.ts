// إرسال إشعارات Push لمتجر وصلة Q
// 1) تلقائي عند طلب جديد: يتحقق من سر x-push-secret (من Vault عبر trigger).
// 2) يدوي من لوحة التحكم: يتحقق من جلسة إدارة Supabase ودالة is_admin().
// الأسرار من Supabase Edge Function secrets فقط، لا تظهر في الواجهة.
import webpush from "npm:web-push@3.6.7";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") || "";

webpush.setVapidDetails(
  "mailto:isabi20220899@gmail.com",
  Deno.env.get("VAPID_PUBLIC_KEY")!,
  Deno.env.get("VAPID_PRIVATE_KEY")!,
);

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-push-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: CORS });
}

async function isAdminRequest(req: Request): Promise<boolean> {
  const auth = req.headers.get("Authorization") || "";
  const token = auth.replace(/^Bearer\s+/i, "").trim();
  if (!token || token === ANON_KEY) return false;
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/is_admin`, {
      method: "POST",
      headers: {
        apikey: ANON_KEY,
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: "{}",
    });
    if (!res.ok) return false;
    return (await res.json()) === true;
  } catch {
    return false;
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405);

  const payload = await req.json().catch(() => ({}));
  const manual = payload?.manual === true;

  let title: string;
  let body: string;
  let url: string;

  if (manual) {
    // إرسال يدوي من لوحة التحكم — إدارة فقط
    if (!(await isAdminRequest(req))) {
      return json({ error: "غير مصرح: سجّل دخول الإدارة أولاً" }, 401);
    }
    title = String(payload.title || "").trim().slice(0, 80);
    body = String(payload.body || "").trim().slice(0, 240);
    url = String(payload.url || "/").trim() || "/";
    if (!url.startsWith("/")) url = "/";
    if (!title || !body) {
      return json({ error: "اكتب عنوان الإشعار ونصه أولاً" }, 400);
    }
  } else {
    // إشعار طلب جديد من قاعدة البيانات
    if (req.headers.get("x-push-secret") !== Deno.env.get("PUSH_WEBHOOK_SECRET")) {
      return json({ error: "unauthorized" }, 401);
    }
    const r = payload.record || payload;
    const item = r.product_name || r.offer_title || "طلب جديد";
    title = "طلب جديد في متجر وصلة Q 🔔";
    body = `${r.customer_name || ""} · ${item}`.trim();
    url = "/#waslah-control";
  }

  const res = await fetch(
    `${SUPABASE_URL}/rest/v1/push_subscriptions?select=*`,
    { headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}` } },
  );
  const subs = await res.json();
  const list = Array.isArray(subs) ? subs : [];
  let sent = 0;
  let failed = 0;
  for (const s of list) {
    try {
      await webpush.sendNotification(
        { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        JSON.stringify({ title, body, url }),
      );
      sent++;
    } catch (e) {
      failed++;
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) {
        await fetch(
          `${SUPABASE_URL}/rest/v1/push_subscriptions?endpoint=eq.${
            encodeURIComponent(s.endpoint)
          }`,
          {
            method: "DELETE",
            headers: {
              apikey: SERVICE_KEY,
              Authorization: `Bearer ${SERVICE_KEY}`,
            },
          },
        );
      }
    }
  }
  return json({ sent, failed, total: list.length });
});
