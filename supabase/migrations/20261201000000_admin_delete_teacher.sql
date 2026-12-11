create or replace function public.admin_delete_teacher(p_teacher_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception using errcode = '42501', message = 'Only active admins can delete teacher accounts';
  end if;

  if p_teacher_id is null or p_teacher_id = auth.uid() then
    raise exception using errcode = '22023', message = 'Invalid teacher account';
  end if;

  if not exists (
    select 1 from public.profiles
    where id = p_teacher_id and role = 'teacher'
  ) then
    raise exception using errcode = 'P0002', message = 'Teacher account not found';
  end if;

  delete from public.courses where teacher_id = p_teacher_id;
  delete from auth.users where id = p_teacher_id;
end;
$$;

revoke all on function public.admin_delete_teacher(uuid) from public, anon;
grant execute on function public.admin_delete_teacher(uuid) to authenticated;
