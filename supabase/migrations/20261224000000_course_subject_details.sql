alter table public.courses
  add column whatsapp_url text,
  add column promotional_banner_url text;

alter table public.courses
  add constraint courses_whatsapp_url_https_check
  check (
    whatsapp_url is null
    or whatsapp_url ~* '^https://'
  );
