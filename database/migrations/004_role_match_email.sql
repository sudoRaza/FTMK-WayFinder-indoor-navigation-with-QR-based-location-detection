-- 004: role Student/Lecturer mesti sepadan dengan email
create or replace function public.set_user_role(target_user uuid, new_role text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_email text;
  v_expected text;
begin
  if not public.is_admin() then
    raise exception 'Only administrators can change roles';
  end if;
  if new_role is null or new_role not in ('student', 'lecturer', 'admin') then
    raise exception 'Invalid role: %', new_role;
  end if;
  if target_user = (select auth.uid()) then
    raise exception 'You cannot change your own role';
  end if;
  select email into v_email from public.profiles where id = target_user;
  if not found then
    raise exception 'User not found';
  end if;
  v_expected := public.role_for_email(v_email);
  if new_role <> 'admin' and v_expected is not null and new_role <> v_expected then
    raise exception 'This email can only have the % role (or admin)', v_expected;
  end if;
  update public.profiles set role = new_role where id = target_user;
end;
$$;