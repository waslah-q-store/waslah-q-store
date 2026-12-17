-- إشعارات العملاء لمتجر وصلة Q — يُشغّل مرة واحدة في SQL Editor
-- يفترض أن supabase/push_notifications.sql شُغّل قبلاً (الجدول + سر Vault waslah_push_secret).
-- 1) عمود audience: الاشتراكات الحالية (جهاز محمد) تبقى 'admin' فلا تنكسر.
alter table public.push_subscriptions
  add column if not exists audience text not null default 'admin'
  check (audience in ('admin','customer'));
alter table public.push_subscriptions
  add column if not exists customer_phone text,
  add column if not exists customer_email text;

-- 2) اشتراك العميل عبر RPC فقط: النوع يُفرض 'customer' في الخادم،
--    فلا يستطيع العميل تسجيل نفسه إدارة ولا قراءة اشتراكات غيره أو حذفها.
create or replace function public.subscribe_customer_push(
  p_endpoint text, p_p256dh text, p_auth text, p_user_agent text default null
) returns text
language plpgsql security definer
set search_path = public, pg_temp as $$
declare v_audience text;
begin
  if p_endpoint is null or char_length(p_endpoint) not between 20 and 2000
     or p_endpoint not like 'https://%' then
    raise exception 'invalid endpoint';
  end if;
  if p_p256dh is null or char_length(p_p256dh) not between 20 and 300
     or p_auth is null or char_length(p_auth) not between 10 and 200 then
    raise exception 'invalid keys';
  end if;
  insert into public.push_subscriptions (endpoint, p256dh, auth, user_agent, audience)
  values (p_endpoint, p_p256dh, p_auth, left(coalesce(p_user_agent,''), 500), 'customer')
  on conflict (endpoint) do update
    set p256dh = excluded.p256dh,
        auth = excluded.auth,
        user_agent = excluded.user_agent
    -- لا نخفّض اشتراك إدارة إلى عميل ولا نرفع عميلاً إلى إدارة من هنا
  returning audience into v_audience;
  return v_audience;
end $$;
revoke all on function public.subscribe_customer_push(text,text,text,text) from public;
grant execute on function public.subscribe_customer_push(text,text,text,text) to anon, authenticated;

-- لا وصول مباشر للجدول من anon؛ الإدارة فقط عبر سياسة push_admin_all الحالية.
revoke all on public.push_subscriptions from anon;

-- 3) إشعار تلقائي للعملاء عند نشر منتج/عرض جديد (إدخال منشور أو تحويل مسودة إلى منشور)
create or replace function public.notify_push_new_offer()
returns trigger language plpgsql security definer
set search_path = public, vault, net, pg_temp as $$
declare v_secret text;
begin
  begin
    select decrypted_secret into v_secret from vault.decrypted_secrets
     where name = 'waslah_push_secret' limit 1;
    if coalesce(v_secret,'') = '' then return new; end if;
    perform net.http_post(
      url := 'https://sbjmttpfektszhdmsgoy.supabase.co/functions/v1/push-notify',
      body := jsonb_build_object('kind','new_offer','record', to_jsonb(new)),
      headers := jsonb_build_object('Content-Type','application/json','x-push-secret',v_secret),
      timeout_milliseconds := 5000);
  exception when others then return new;
  end;
  return new;
end $$;
revoke all on function public.notify_push_new_offer() from public, anon, authenticated;

drop trigger if exists products_push_new_offer_insert on public.products;
create trigger products_push_new_offer_insert after insert on public.products
  for each row when (new.status = 'published')
  execute function public.notify_push_new_offer();
drop trigger if exists products_push_new_offer_update on public.products;
create trigger products_push_new_offer_update after update of status on public.products
  for each row when (old.status is distinct from 'published' and new.status = 'published')
  execute function public.notify_push_new_offer();

drop trigger if exists offers_push_new_offer_insert on public.offers;
create trigger offers_push_new_offer_insert after insert on public.offers
  for each row when (new.status = 'active')
  execute function public.notify_push_new_offer();
drop trigger if exists offers_push_new_offer_update on public.offers;
create trigger offers_push_new_offer_update after update of status on public.offers
  for each row when (old.status is distinct from 'active' and new.status = 'active')
  execute function public.notify_push_new_offer();

notify pgrst, 'reload schema';
