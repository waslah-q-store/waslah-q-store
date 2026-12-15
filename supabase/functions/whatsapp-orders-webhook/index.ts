// Waslah Q — WhatsApp orders group webhook (GREEN-API).
//
// Flow: a message posted in the WhatsApp orders group (by staff or the linked
// number itself) is delivered by GREEN-API to this Edge Function. Every device
// serial found in the message text is matched against public.devices and
// marked activated. When the message also contains a Saudi mobile number and
// the matched device(s) have a known operator, one request per operator is
// created in public.requests and linked via devices.request_id. Devices with
// an unknown operator are activated only — no operator is invented.
//
// Security:
// - Optional shared secret WHATSAPP_WEBHOOK_TOKEN (Edge Function secret).
//   When set, GREEN-API must send it as "Authorization: Bearer <token>"
//   (webhookUrlToken in GREEN-API settings) or as ?token=<token> on the URL.
// - Optional WHATSAPP_ORDERS_GROUP_ID restricts processing to one group
//   chatId (e.g. 120363000000000000@g.us). Without it, any group message
//   containing a known serial activates that device.
// - Database access uses SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY, which
//   Supabase injects automatically into Edge Functions. Never put the
//   service-role key in the frontend or GitHub.
//
// Deploy with JWT verification disabled (GREEN-API cannot send a Supabase JWT;
// this function does its own optional token check):
//   supabase functions deploy whatsapp-orders-webhook --no-verify-jwt

declare const Deno: {
  env: { get(name: string): string | undefined };
  serve(handler: (request: Request) => Promise<Response>): void;
};

type JsonRecord = Record<string, unknown>;
type Operator = "STC" | "Mobily" | "Zain" | "Salam";

type Device = {
  id: number;
  name: string;
  serial: string;
  operator: string | null;
  status: string;
  request_id: number | null;
};

type HandlerDependencies = {
  fetchFn?: typeof fetch;
  env?: (name: string) => string | undefined;
};

const OPERATOR_ALIASES: Record<string, Operator> = {
  stc: "STC",
  "اس تي سي": "STC",
  "إس تي سي": "STC",
  "الاتصالات السعودية": "STC",
  mobily: "Mobily",
  "موبايلي": "Mobily",
  zain: "Zain",
  "زين": "Zain",
  salam: "Salam",
  "سلام": "Salam",
};

const KNOWN_CITIES = [
  "خميس مشيط", "أبها", "ابها", "الرياض", "جدة", "مكة", "المدينة المنورة",
  "الدمام", "الخبر", "الطائف", "تبوك", "حائل", "جازان", "نجران", "الباحة",
  "القصيم", "بريدة", "ينبع", "الأحساء", "الجبيل", "عرعر", "سكاكا",
];

function envValue(deps: HandlerDependencies, name: string): string {
  if (deps.env) return deps.env(name) || "";
  return (typeof Deno !== "undefined" && Deno.env.get(name)) || "";
}

function jsonResponse(status: number, body: JsonRecord): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

function ignored(reason: string): Response {
  return jsonResponse(200, { ok: true, ignored: true, reason });
}

/** Arabic-Indic digits -> Western digits, so ٠٥٥٥… and SN١٢٣ match. */
export function normalizeDigits(text: string): string {
  return text.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0));
}

/** Loose form for serial matching: case/space/dash/underscore insensitive. */
export function normalizeSerial(text: string): string {
  return normalizeDigits(text).toUpperCase().replace(/[\s\-_./]/g, "");
}

export function extractSaudiPhone(text: string): string | null {
  const cleaned = normalizeDigits(text).replace(/[\s\-()]/g, "");
  const match = cleaned.match(/(?:\+?966|00966|0)(5\d{8})(?!\d)/);
  return match ? `966${match[1]}` : null;
}

export function normalizeOperator(value: string | null | undefined): Operator | null {
  if (!value) return null;
  return OPERATOR_ALIASES[value.trim().toLowerCase()] || null;
}

function extractCity(text: string): string {
  for (const city of KNOWN_CITIES) {
    if (text.includes(city)) return city === "ابها" ? "أبها" : city;
  }
  return "غير محددة";
}

function messageText(payload: JsonRecord): string {
  const messageData = (payload.messageData || {}) as JsonRecord;
  const textData = (messageData.textMessageData || {}) as JsonRecord;
  const extendedData = (messageData.extendedTextMessageData || {}) as JsonRecord;
  const text = textData.textMessage || extendedData.text || "";
  return typeof text === "string" ? text : "";
}

function tokenMatches(expected: string, provided: string): boolean {
  if (!expected || expected.length !== provided.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) {
    diff |= expected.charCodeAt(i) ^ provided.charCodeAt(i);
  }
  return diff === 0;
}

async function supabaseRest(
  deps: HandlerDependencies,
  path: string,
  init: { method?: string; body?: unknown; prefer?: string } = {},
): Promise<unknown> {
  const base = envValue(deps, "SUPABASE_URL").replace(/\/$/, "");
  const key = envValue(deps, "SUPABASE_SERVICE_ROLE_KEY");
  if (!base || !key) throw new Error("Supabase environment is not configured");
  const fetchFn = deps.fetchFn || fetch;
  const response = await fetchFn(`${base}/rest/v1/${path}`, {
    method: init.method || "GET",
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
      ...(init.prefer ? { Prefer: init.prefer } : {}),
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
  const text = await response.text();
  if (!response.ok) {
    throw new Error(`Supabase REST ${response.status}: ${text.slice(0, 300)}`);
  }
  return text ? JSON.parse(text) : null;
}

export function createHandler(deps: HandlerDependencies = {}) {
  return async (request: Request): Promise<Response> => {
    if (request.method === "GET") {
      return jsonResponse(200, { ok: true, service: "whatsapp-orders-webhook" });
    }
    if (request.method !== "POST") return ignored("method");

    // Optional shared-secret check.
    const expectedToken = envValue(deps, "WHATSAPP_WEBHOOK_TOKEN");
    if (expectedToken) {
      const auth = request.headers.get("authorization") || "";
      const bearer = auth.replace(/^Bearer\s+/i, "");
      const queryToken = new URL(request.url).searchParams.get("token") || "";
      if (!tokenMatches(expectedToken, bearer) && !tokenMatches(expectedToken, queryToken)) {
        return jsonResponse(401, { ok: false, error: "unauthorized" });
      }
    }

    let payload: JsonRecord;
    try {
      payload = await request.json();
    } catch {
      return ignored("invalid_json");
    }

    const typeWebhook = String(payload.typeWebhook || "");
    if (typeWebhook !== "incomingMessageReceived" && typeWebhook !== "outgoingMessageReceived") {
      return ignored("event_type");
    }

    const senderData = (payload.senderData || {}) as JsonRecord;
    const chatId = String(senderData.chatId || "");
    if (!chatId.endsWith("@g.us")) return ignored("not_group");

    const allowedGroup = envValue(deps, "WHATSAPP_ORDERS_GROUP_ID");
    if (allowedGroup && chatId !== allowedGroup) return ignored("other_group");

    const text = messageText(payload).trim();
    if (!text) return ignored("no_text");

    try {
      const rows = await supabaseRest(
        deps,
        "devices?select=id,name,serial,operator,status,request_id&limit=10000",
      ) as Device[];
      const normalizedText = normalizeSerial(text);
      const matched = (rows || []).filter((device) => {
        const serial = normalizeSerial(String(device.serial || ""));
        return serial.length >= 4 && normalizedText.includes(serial);
      });
      if (!matched.length) return ignored("no_device_serial");

      const phone = extractSaudiPhone(text);
      const idMessage = String(payload.idMessage || "");
      const marker = idMessage ? `[whatsapp:${idMessage}]` : "";

      // Group devices by known operator; unknown-operator devices are
      // activated only, never assigned an invented operator/request.
      const byOperator = new Map<Operator, Device[]>();
      const unknownOperator: Device[] = [];
      for (const device of matched) {
        const operator = normalizeOperator(device.operator);
        if (operator) {
          byOperator.set(operator, [...(byOperator.get(operator) || []), device]);
        } else {
          unknownOperator.push(device);
        }
      }

      const activated: number[] = [];
      const createdRequests: number[] = [];

      const activate = async (devices: Device[], requestId: number | null) => {
        if (!devices.length) return;
        const ids = devices.map((d) => d.id).join(",");
        const body: JsonRecord = { status: "activated" };
        if (requestId) body.request_id = requestId;
        await supabaseRest(deps, `devices?id=in.(${ids})`, {
          method: "PATCH",
          body,
          prefer: "return=minimal",
        });
        activated.push(...devices.map((d) => d.id));
      };

      for (const [operator, devices] of byOperator) {
        // Devices already linked to a request keep that link (idempotent
        // against GREEN-API retries / repeated messages).
        const unlinked = devices.filter((d) => !d.request_id);
        let requestId: number | null = null;

        if (phone && unlinked.length) {
          if (marker) {
            const existing = await supabaseRest(
              deps,
              `requests?select=id&message=like.*${encodeURIComponent(marker)}*&limit=1`,
            ) as Array<{ id: number }>;
            if (existing && existing[0]) requestId = existing[0].id;
          }
          if (!requestId) {
            const inserted = await supabaseRest(deps, "requests", {
              method: "POST",
              prefer: "return=representation",
              body: {
                type: "order",
                operator,
                customer_name: "عميل واتساب",
                phone,
                city: extractCity(text),
                district: "",
                product_name: unlinked.map((d) => `${d.name} (${d.serial})`).join("، ").slice(0, 200),
                message: `${text}\n${marker}`.trim().slice(0, 2000),
                status: "new",
              },
            }) as Array<{ id: number }>;
            requestId = inserted && inserted[0] ? inserted[0].id : null;
            if (requestId) createdRequests.push(requestId);
          }
        }
        await activate(unlinked, requestId);
        await activate(devices.filter((d) => d.request_id), null);
      }

      await activate(unknownOperator, null);

      return jsonResponse(200, {
        ok: true,
        matched: matched.map((d) => d.serial),
        activated,
        requests: createdRequests,
        phone_found: Boolean(phone),
      });
    } catch (error) {
      console.error("whatsapp-orders-webhook error:", error);
      return jsonResponse(500, { ok: false, error: "internal_error" });
    }
  };
}

export const handler = createHandler();

if (typeof Deno !== "undefined" && import.meta.main) {
  Deno.serve(handler);
}
