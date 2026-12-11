alter table public.testimonials add column if not exists approved boolean not null default true;

update public.testimonials set approved = true where approved is false;

drop policy if exists "testimonials: read" on public.testimonials;
create policy "testimonials: read" on public.testimonials
  for select
  using (
    (published and approved)
    or public.is_admin()
  );

drop policy if exists "testimonials: public submit" on public.testimonials;
create policy "testimonials: public submit" on public.testimonials
  for insert
  to anon, authenticated
  with check (
    approved = false
    and published = false
  );

drop policy if exists "media: public testimonial upload" on storage.objects;
create policy "media: public testimonial upload" on storage.objects
  for insert
  to anon, authenticated
  with check (
    bucket_id = 'media'
    and (storage.foldername(name))[1] = 'public'
    and (storage.foldername(name))[2] = 'testimonials'
  );
