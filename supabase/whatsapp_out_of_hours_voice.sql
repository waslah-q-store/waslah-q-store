-- Waslah Q — out-of-hours WhatsApp voice (GREEN-API).
-- Run once in Supabase Dashboard > SQL Editor. Safe to re-run.
-- Defaults are editable in the admin panel (الإعدادات): work hours
-- 09:00-22:00 Asia/Riyadh; outside them each private customer gets the
-- voice once per out-of-hours period. No secrets in this file.

alter table public.settings
  add column if not exists whatsapp_out_of_hours_voice_enabled boolean not null default true,
  add column if not exists whatsapp_work_start time not null default '09:00',
  add column if not exists whatsapp_work_end time not null default '22:00',
  add column if not exists whatsapp_out_of_hours_voice_url text not null
    default 'https://sbjmttpfektszhdmsgoy.supabase.co/storage/v1/object/public/waslah-audio/waslah-q-out-of-hours-voice.mp3';

alter table public.whatsapp_ai_chats
  add column if not exists out_of_hours_voice_period text;

grant select, insert, update on public.whatsapp_ai_chats to service_role;
grant select, insert on public.whatsapp_ai_processed to service_role;
grant select, update on public.settings to service_role;

-- Public bucket for the voice file GREEN-API fetches by URL.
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
