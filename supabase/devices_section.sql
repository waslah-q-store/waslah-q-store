-- قسم «الأجهزة» في متجر وصلة Q: توسيع قيد الأقسام وإضافة منتج Xbox One S.
-- آمن لإعادة التشغيل: المنتج يُضاف مرة واحدة فقط.

alter table public.products drop constraint if exists products_operator_check;
alter table public.products add constraint products_operator_check
  check (operator in ('STC', 'Mobily', 'Zain', 'Salam', 'Netflix', 'Shahid', 'Devices'));

alter table public.offers drop constraint if exists offers_operator_check;
alter table public.offers add constraint offers_operator_check
  check (operator in ('STC', 'Mobily', 'Zain', 'Salam', 'Netflix', 'Shahid', 'Devices'));

alter table public.requests drop constraint if exists requests_operator_check;
alter table public.requests add constraint requests_operator_check
  check (operator in ('STC', 'Mobily', 'Zain', 'Salam', 'Netflix', 'Shahid', 'Devices'));

insert into public.products
  (name, operator, category, price, compare_at, stock, track_stock, status,
   description, features, details, image_url, featured, sort_order)
select
  'Xbox One S 1 تيرا',
  'Devices',
  'أجهزة ألعاب',
  500,
  null,
  1,
  true,
  'published',
  'Xbox One S بسعة 1 تيرا، حالة نظيفة ومستخدم استخداماً نظيفاً، مع يد تحكم أصلية وبطارية قابلة للشحن وسماعة أصلية، البيع بدون ألعاب، الاستلام في أبها أو خميس مشيط.',
  'يد تحكم أصلية
بطارية قابلة للشحن
سماعة أصلية
حالة نظيفة ومستخدم استخداماً نظيفاً',
  'البيع بدون ألعاب. الاستلام في أبها أو خميس مشيط.',
  'https://i.ibb.co/m5M07fRp/xbox-one-s.jpg',
  false,
  1
where not exists (
  select 1 from public.products
  where operator = 'Devices' and name = 'Xbox One S 1 تيرا'
);

-- أجهزة رسيفر GAZAL: بيع الجهاز فقط بمواصفاته التقنية، دون أي اشتراكات.
insert into public.products
  (name, operator, category, price, compare_at, stock, track_stock, status,
   description, features, details, image_url, featured, sort_order)
select v.name, 'Devices', 'رسيفرات', v.price, null, 10, true, 'published',
  v.description, v.features, 'البيع للجهاز فقط.', v.image_url, false, v.sort_order
from (values
  ('GAZAL Linux Turbo 2027', 650, 'رسيفر GAZAL Linux Turbo 2027 بدقة 4K ووايرس داخلي ونظام لينكس، مع ريموتين هدية. البيع للجهاز فقط.', '4K Ultra HD
وايرس داخلي 5G
نظام لينكس
ريموتان هدية', 'https://i.ibb.co/NnSSzQkM/gazal-linux-turbo.jpg', 2),
  ('GAZAL 3030 Forever Super', 450, 'رسيفر GAZAL 3030 Forever Super برام 2 جيجا ووايرس داخلي وبلوتوث وفلاش 16MB ويوتيوب وقرآن كريم. البيع للجهاز فقط.', 'رام 2 جيجا
وايرس داخلي 5G
بلوتوث
فلاش 16MB
يوتيوب وقرآن كريم', 'https://i.ibb.co/TDZC7Kxy/gazal-3030.jpg', 3),
  ('GAZAL 8080 Forever Super', 500, 'رسيفر GAZAL 8080 Forever Super برام 4 جيجا ودقة 4K ووايرس داخلي ويوتيوب وقرآن كريم. البيع للجهاز فقط.', 'رام 4 جيجا
4K Ultra HD
وايرس داخلي 5G
يوتيوب وقرآن كريم', 'https://i.ibb.co/9k8L87d1/gazal-8080.jpg', 4),
  ('GAZAL 5050 Super', 299, 'رسيفر GAZAL 5050 Super مع يوتيوب وقرآن كريم. البيع للجهاز فقط.', 'يوتيوب وقرآن كريم', 'https://i.ibb.co/PG6YFsr9/gazal-5050.jpg', 5),
  ('GAZAL 3737 Forever Super', 350, 'رسيفر GAZAL 3737 Forever Super بوايرس داخلي ويوتيوب وقرآن كريم. البيع للجهاز فقط.', 'وايرس داخلي 5G
يوتيوب وقرآن كريم', 'https://i.ibb.co/S4fctX8Q/gazal-3737.jpg', 6),
  ('GAZAL 1000 Super 8K', 600, 'جهاز GAZAL 1000 Super 8K بأندرويد 11 ورام 8GB وذاكرة 64GB ومعالج RK3566 وواي فاي 2.4/5G ومنفذ USB 3.0، شامل التوصيل. البيع للجهاز فقط.', 'أندرويد 11
رام 8GB
ذاكرة 64GB
معالج RK3566
واي فاي 2.4/5G
USB 3.0
شامل التوصيل', 'https://i.ibb.co/C3GpY3YR/gazal-1000.jpg', 7),
  ('GAZAL IP4K', 450, 'رسيفر GAZAL IP4K مع ريموتين، شامل التوصيل. البيع للجهاز فقط.', 'ريموتان
شامل التوصيل', 'https://i.ibb.co/Ngg8SzpV/gazal-ip4k.jpg', 8)
) as v(name, price, description, features, image_url, sort_order)
where not exists (
  select 1 from public.products p
  where p.operator = 'Devices' and p.name = v.name
);

-- صوت خارج الدوام على واتساب (2026-12-28): إعدادات الدوام في اللوحة،
-- من 06:00 صباحاً إلى 12:00 ظهراً بتوقيت الرياض كما حدد محمد، ومرة واحدة لكل عميل في الفترة.
alter table public.settings
  add column if not exists whatsapp_out_of_hours_voice_enabled boolean not null default true,
  add column if not exists whatsapp_work_start time not null default '06:00',
  add column if not exists whatsapp_work_end time not null default '12:00',
  add column if not exists whatsapp_out_of_hours_voice_url text not null
    default 'https://sbjmttpfektszhdmsgoy.supabase.co/storage/v1/object/public/waslah-audio/waslah-q-out-of-hours-voice.mp3',
  add column if not exists whatsapp_out_of_hours_test_requested boolean not null default false;

alter table public.whatsapp_ai_chats
  add column if not exists out_of_hours_voice_period text;

grant select, insert, update on public.whatsapp_ai_chats to service_role;
grant select, insert on public.whatsapp_ai_processed to service_role;
grant select, update on public.settings to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('waslah-audio', 'waslah-audio', true, 10485760, array['audio/mpeg', 'audio/mp3'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists waslah_audio_public_read on storage.objects;
create policy waslah_audio_public_read on storage.objects
  for select to anon, authenticated
  using (bucket_id = 'waslah-audio');

notify pgrst, 'reload schema';

-- صوت خارج الدوام ألغاه محمد نهائياً في 2026-12-28، فيبقى معطّلاً.
update public.settings
   set whatsapp_work_start = '06:00', whatsapp_work_end = '12:00',
       whatsapp_out_of_hours_voice_enabled = false
 where id = 1;

-- ---------------------------------------------------------------------------
-- إشعار عميل جديد يتصفح عرضاً: مُلحق هنا لأن سير عمل هذا الملف هو
-- الطريق القائم لتطبيق SQL على المشروع الحي، وتطبيق GitHub لا يملك
-- صلاحية إنشاء ملفات سير عمل جديدة. النسخة الأصلية في
-- supabase/customer_browse_alerts.sql ويجب إبقاؤهما متطابقتين.
-- ---------------------------------------------------------------------------

-- إشعار صاحب المتجر عند تسجيل عميل جديد وتصفحه أول عرض.
-- يُسجَّل حدث واحد فقط لكل عميل، وفقط إذا فتح صفحة عرض خلال 72 ساعة
-- من إنشاء حسابه. لا تُجمع أي بيانات إضافية: لا موقع ولا جهاز ولا متصفح.
-- القراءة للإشعارات محمية بسرّ لا يُحفظ هنا إلا هاشه SHA-256،
-- والجوال لا يخرج من الدالة إلا آخر 4 أرقام منه.

create table if not exists public.customer_offer_views (
  id bigint generated by default as identity primary key,
  customer_id uuid not null unique
    references public.customer_accounts (id) on delete cascade,
  product_id bigint references public.products (id) on delete set null,
  offer_id bigint references public.offers (id) on delete set null,
  offer_name text not null default '' check (char_length(offer_name) <= 200),
  operator text not null default '' check (char_length(operator) <= 40),
  viewed_at timestamptz not null default now(),
  check (product_id is not null or offer_id is not null)
);

create index if not exists customer_offer_views_viewed_idx
  on public.customer_offer_views (viewed_at desc);

create table if not exists public.customer_browse_alert_config (
  id integer primary key check (id = 1),
  secret_hash text not null check (char_length(secret_hash) = 64)
);

insert into public.customer_browse_alert_config (id, secret_hash)
values (1, '0cf301fb394ecc94f298178e3e4ad886750138abdeb061b22f01263abc5e2351')
on conflict (id) do update set secret_hash = excluded.secret_hash;

alter table public.customer_offer_views enable row level security;
alter table public.customer_browse_alert_config enable row level security;

revoke all on public.customer_offer_views, public.customer_browse_alert_config
  from public, anon, authenticated;

-- تسجيل أول تصفح لعرض من عميل مسجل حديثاً. الجلسة هي الإثبات،
-- ولا يُقبل منتج غير منشور أو عرض غير مفعّل.
create or replace function public.record_customer_offer_view(
  p_session_token text,
  p_product_id bigint default null,
  p_offer_id bigint default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_customer_id uuid;
  v_registered_at timestamptz;
  v_name text;
  v_operator text;
  v_inserted integer;
begin
  if coalesce(p_session_token, '') !~ '^[0-9a-f]{64}$' then
    return jsonb_build_object('recorded', false);
  end if;
  if (p_product_id is null) = (p_offer_id is null) then
    return jsonb_build_object('recorded', false);
  end if;

  select c.id, c.created_at
    into v_customer_id, v_registered_at
    from public.customer_sessions s
    join public.customer_accounts c on c.id = s.customer_id
   where s.token_hash = public.customer_session_token_hash(p_session_token)
     and s.revoked_at is null
     and s.expires_at > now()
   limit 1;

  if not found or v_registered_at < now() - interval '72 hours' then
    return jsonb_build_object('recorded', false);
  end if;

  if p_product_id is not null then
    select name, operator into v_name, v_operator
      from public.products
     where id = p_product_id and status = 'published';
  else
    select title, operator into v_name, v_operator
      from public.offers
     where id = p_offer_id and status = 'active';
  end if;

  if not found then
    return jsonb_build_object('recorded', false);
  end if;

  insert into public.customer_offer_views
    (customer_id, product_id, offer_id, offer_name, operator)
  values
    (v_customer_id, p_product_id, p_offer_id, coalesce(v_name, ''), coalesce(v_operator, ''))
  on conflict (customer_id) do nothing;

  get diagnostics v_inserted = row_count;
  return jsonb_build_object('recorded', v_inserted > 0);
end;
$$;

revoke all on function public.record_customer_offer_view(text, bigint, bigint)
  from public, anon, authenticated;
grant execute on function public.record_customer_offer_view(text, bigint, bigint)
  to anon, authenticated;

-- جلب أحداث جديدة بعد آخر معرف تم إشعاره، بسرّ صاحب المتجر فقط.
create or replace function public.get_new_customer_browse_alerts(
  p_secret text,
  p_after_id bigint default 0
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_hash text;
  v_events jsonb;
begin
  select secret_hash into v_hash
    from public.customer_browse_alert_config
   where id = 1;

  if v_hash is null
     or encode(extensions.digest(coalesce(p_secret, ''), 'sha256'), 'hex') <> v_hash then
    raise exception 'unauthorized' using errcode = '42501';
  end if;

  select coalesce(jsonb_agg(event order by (event ->> 'id')::bigint), '[]'::jsonb)
    into v_events
    from (
      select jsonb_build_object(
        'id', v.id,
        'registered_at', c.created_at,
        'viewed_at', v.viewed_at,
        'offer_name', v.offer_name,
        'operator', v.operator,
        'phone_last4', right(c.phone, 4)
      ) as event
      from public.customer_offer_views v
      join public.customer_accounts c on c.id = v.customer_id
      where v.id > greatest(coalesce(p_after_id, 0), 0)
      order by v.id asc
      limit 50
    ) rows;

  return v_events;
end;
$$;

revoke all on function public.get_new_customer_browse_alerts(text, bigint)
  from public, anon, authenticated;
grant execute on function public.get_new_customer_browse_alerts(text, bigint)
  to anon, authenticated;

notify pgrst, 'reload schema';
