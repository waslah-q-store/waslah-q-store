-- متجر وصلة Q — ترحيل تنبيهات واتساب Green API للطلبات الجديدة
-- شغّل هذا الملف مرة واحدة في Supabase Dashboard > SQL Editor > Run
-- على مشروع قائم سبق أن شُغّل عليه supabase/schema.sql.
-- الملف آمن لإعادة التشغيل، ولا يحتوي أي رقم أو توكن؛ تُدخل البيانات لاحقاً
-- من لوحة التحكم وتُحفظ في Supabase Vault فقط.

-- ---------------------------------------------------------------------------
-- تنبيهات واتساب Green API للطلبات الجديدة
-- بيانات Green API ورقم المستقبل في Supabase Vault فقط؛ لا تُحفظ في جدول عام
-- ولا في الواجهة. غياب الأسرار أو فشل الإرسال لا يمنع إنشاء الطلب.
-- ---------------------------------------------------------------------------

create extension if not exists pg_net;
create extension if not exists supabase_vault;

create or replace function public.upsert_waslah_vault_secret(
  p_name text,
  p_value text,
  p_description text
)
returns void
language plpgsql
security definer
set search_path = public, vault, pg_temp
as $$
declare
  v_secret_id uuid;
begin
  select s.id
    into v_secret_id
    from vault.secrets s
   where s.name = p_name
   limit 1;

  if v_secret_id is null then
    perform vault.create_secret(p_value, p_name, p_description);
  else
    perform vault.update_secret(v_secret_id, p_value, p_name, p_description);
  end if;
end;
$$;

revoke all on function public.upsert_waslah_vault_secret(text, text, text)
  from public, anon, authenticated;

create or replace function public.set_green_api_notification_settings(
  p_api_url text,
  p_id_instance text,
  p_api_token_instance text,
  p_recipient text
)
returns void
language plpgsql
security definer
set search_path = public, vault, pg_temp
as $$
declare
  v_api_url text := lower(rtrim(btrim(coalesce(p_api_url, '')), '/'));
  v_id_instance text := btrim(coalesce(p_id_instance, ''));
  v_api_token text := btrim(coalesce(p_api_token_instance, ''));
  v_recipient text := regexp_replace(coalesce(p_recipient, ''), '[^0-9]', '', 'g');
begin
  if not public.is_admin() then
    raise exception 'غير مصرح: حفظ إعدادات تنبيهات Green API للإدارة فقط.'
      using errcode = '42501';
  end if;

  if v_api_url !~ '^https://([a-z0-9-]+\.)*(green-api|greenapi)\.com$' then
    raise exception 'رابط Green API غير صالح. انسخ apiUrl كما يظهر في لوحة Green API.'
      using errcode = '22023';
  end if;

  if v_id_instance !~ '^[A-Za-z0-9_-]{3,64}$' then
    raise exception 'معرّف idInstance غير صالح.'
      using errcode = '22023';
  end if;

  if v_api_token !~ '^[A-Za-z0-9._~-]{10,255}$' then
    raise exception 'توكن apiTokenInstance غير صالح أو فارغ.'
      using errcode = '22023';
  end if;

  if left(v_recipient, 2) = '00' then
    v_recipient := substr(v_recipient, 3);
  end if;

  if v_recipient !~ '^[1-9][0-9]{7,14}$' then
    raise exception 'رقم استقبال واتساب يجب أن يكون بصيغة دولية صحيحة.'
      using errcode = '22023';
  end if;

  perform public.upsert_waslah_vault_secret(
    'waslah_green_api_url', v_api_url,
    'Waslah Q Green API apiUrl for new-request WhatsApp notifications'
  );
  perform public.upsert_waslah_vault_secret(
    'waslah_green_id_instance', v_id_instance,
    'Waslah Q Green API idInstance for new-request WhatsApp notifications'
  );
  perform public.upsert_waslah_vault_secret(
    'waslah_green_api_token', v_api_token,
    'Waslah Q Green API apiTokenInstance for new-request WhatsApp notifications'
  );
  perform public.upsert_waslah_vault_secret(
    'waslah_green_recipient', v_recipient,
    'Waslah Q WhatsApp recipient for new-request notifications'
  );
end;
$$;

revoke all on function public.set_green_api_notification_settings(text, text, text, text)
  from public, anon, authenticated;
grant execute on function public.set_green_api_notification_settings(text, text, text, text)
  to authenticated;

create or replace function public.notify_green_api_new_request()
returns trigger
language plpgsql
security definer
set search_path = public, vault, net, pg_temp
as $$
declare
  v_api_url text;
  v_id_instance text;
  v_api_token text;
  v_recipient text;
  v_operator text;
  v_item text;
  v_message text;
begin
  begin
    select max(decrypted_secret) filter (where name = 'waslah_green_api_url'),
           max(decrypted_secret) filter (where name = 'waslah_green_id_instance'),
           max(decrypted_secret) filter (where name = 'waslah_green_api_token'),
           max(decrypted_secret) filter (where name = 'waslah_green_recipient')
      into v_api_url, v_id_instance, v_api_token, v_recipient
      from vault.decrypted_secrets
     where name in (
       'waslah_green_api_url',
       'waslah_green_id_instance',
       'waslah_green_api_token',
       'waslah_green_recipient'
     );

    if coalesce(v_api_url, '') = ''
       or coalesce(v_id_instance, '') = ''
       or coalesce(v_api_token, '') = ''
       or coalesce(v_recipient, '') = '' then
      return new;
    end if;

    v_operator := case new.operator
      when 'STC' then 'STC'
      when 'Mobily' then 'موبايلي'
      when 'Zain' then 'زين'
      when 'Salam' then 'سلام'
      else new.operator
    end;

    v_item := coalesce(
      nullif(btrim(new.product_name), ''),
      nullif(btrim(new.offer_title), ''),
      'فحص تغطية عام'
    );

    v_message :=
      'يوجد طلب جديد في متجر وصلة Q' || chr(10) ||
      'نوع الطلب: ' || case when new.type = 'order' then 'طلب شراء' else 'فحص تغطية' end || chr(10) ||
      'الاسم: ' || new.customer_name || chr(10) ||
      'جوال العميل: ' || new.phone || chr(10) ||
      'المدينة والحي: ' || new.city ||
        case when btrim(new.district) <> '' then ' - ' || new.district else '' end || chr(10) ||
      'الشركة: ' || v_operator || chr(10) ||
      'المنتج/العرض: ' || v_item;

    if coalesce(new.total, 0) > 0 then
      v_message := v_message || chr(10) ||
        'الإجمالي: ' || trim(to_char(new.total, 'FM999999999990.00')) || ' ر.س';
    end if;

    if btrim(coalesce(new.message, '')) <> '' then
      v_message := v_message || chr(10) ||
        'الملاحظات: ' || left(btrim(new.message), 500);
    end if;

    v_message := v_message || chr(10) ||
      'رابط المتجر: https://waslah-q-store.github.io/waslah-q-store/';

    perform net.http_post(
      url := rtrim(v_api_url, '/') || '/waInstance' || v_id_instance ||
             '/sendMessage/' || v_api_token,
      body := jsonb_build_object(
        'chatId', regexp_replace(v_recipient, '[^0-9]', '', 'g') || '@c.us',
        'message', v_message,
        'linkPreview', false
      ),
      headers := jsonb_build_object('Content-Type', 'application/json'),
      timeout_milliseconds := 5000
    );
  exception
    when others then
      -- التنبيه جانبي: لا يجوز أن يفشل طلب العميل بسبب Green API أو Vault أو pg_net.
      return new;
  end;

  return new;
end;
$$;

revoke all on function public.notify_green_api_new_request()
  from public, anon, authenticated;

drop trigger if exists requests_green_api_notify on public.requests;
create trigger requests_green_api_notify
  after insert on public.requests
  for each row execute function public.notify_green_api_new_request();

notify pgrst, 'reload schema';
