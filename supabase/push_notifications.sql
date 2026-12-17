-- إشعارات Push لمتجر وصلة Q — يُشغّل مرة واحدة في SQL Editor
-- قبل التشغيل: احفظ سر PUSH_WEBHOOK_SECRET في Vault باسم waslah_push_secret
-- (نفس قيمة سر الدالة) عبر: select public.upsert_waslah_vault_secret('waslah_push_secret','<القيمة>','push webhook');
create table if not exists public.push_subscriptions (
  id bigint generated always as identity primary key,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  audience text not null default 'admin' check (audience in ('admin','customer')),
  created_at timestamptz not null default now()
);
alter table public.push_subscriptions enable row level security;
drop policy if exists push_admin_all on public.push_subscriptions;
create policy push_admin_all on public.push_subscriptions
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
grant select, insert, update, delete on public.push_subscriptions to authenticated;
grant usage, select on sequence public.push_subscriptions_id_seq to authenticated;

create or replace function public.notify_push_new_request()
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
      body := jsonb_build_object('record', to_jsonb(new)),
      headers := jsonb_build_object('Content-Type','application/json','x-push-secret',v_secret),
      timeout_milliseconds := 5000);
  exception when others then return new;
  end;
  return new;
end $$;
revoke all on function public.notify_push_new_request() from public, anon, authenticated;
drop trigger if exists requests_push_notify on public.requests;
create trigger requests_push_notify after insert on public.requests
  for each row execute function public.notify_push_new_request();
notify pgrst, 'reload schema';

-- لإشعارات العملاء والعروض الجديدة شغّل أيضاً supabase/push_customers.sql
