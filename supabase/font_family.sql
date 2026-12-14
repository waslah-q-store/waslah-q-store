-- متجر وصلة Q — خط الموقع القابل للاختيار من لوحة التحكم
-- شغّل هذا الملف مرة واحدة في Supabase Dashboard > SQL Editor > Run
-- على مشروع قائم سبق أن شُغّل عليه supabase/schema.sql.
-- الملف آمن لإعادة التشغيل ولا يحذف أي بيانات.
--
-- القيمة الافتراضية system تعني خط نظام الجهاز الحالي. القيم الأخرى
-- تطابق خيارات Google Fonts العربية في لوحة التحكم.

alter table public.settings
  add column if not exists font_family text;

update public.settings
set font_family = 'system'
where font_family is null
   or font_family not in (
     'system',
     'cairo',
     'tajawal',
     'ibm-plex-sans-arabic',
     'rubik',
     'almarai',
     'noto-kufi-arabic'
   );

alter table public.settings
  alter column font_family set default 'system',
  alter column font_family set not null;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'settings_font_family_allowed'
      and conrelid = 'public.settings'::regclass
  ) then
    alter table public.settings
      add constraint settings_font_family_allowed
      check (font_family in (
        'system',
        'cairo',
        'tajawal',
        'ibm-plex-sans-arabic',
        'rubik',
        'almarai',
        'noto-kufi-arabic'
      ));
  end if;
end $$;

notify pgrst, 'reload schema';
