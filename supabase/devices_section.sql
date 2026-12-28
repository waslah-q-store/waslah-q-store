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

-- سياسة رفع مؤقتة لملف الصوت وحده، تُحذف مباشرة بعد الرفع.
drop policy if exists waslah_audio_temp_upload on storage.objects;
create policy waslah_audio_temp_upload on storage.objects
  for insert to anon, authenticated
  with check (bucket_id = 'waslah-audio' and name = 'waslah-q-out-of-hours-voice.mp3');
create policy waslah_audio_temp_update on storage.objects
  for update to anon, authenticated
  using (bucket_id = 'waslah-audio' and name = 'waslah-q-out-of-hours-voice.mp3')
  with check (bucket_id = 'waslah-audio' and name = 'waslah-q-out-of-hours-voice.mp3');

update public.settings set whatsapp_out_of_hours_test_requested = true where id = 1;

notify pgrst, 'reload schema';

-- ساعات إرسال الصوت كما حددها محمد: 6:00 صباحاً إلى 12:00 ظهراً (الرياض).
update public.settings
   set whatsapp_work_start = '06:00', whatsapp_work_end = '12:00',
       whatsapp_out_of_hours_voice_enabled = true
 where id = 1;
