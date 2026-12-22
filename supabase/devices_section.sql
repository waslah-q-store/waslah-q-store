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
