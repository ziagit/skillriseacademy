alter table public.courses
  add column class_time text,
  add column zoom_url text;

alter table public.courses
  add constraint courses_zoom_url_https_check
  check (zoom_url is null or zoom_url ~* '^https://');
