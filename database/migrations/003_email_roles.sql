-- 003: role ikut email UTeM
begin;

create or replace function public.role_for_email(p_email text)
returns text language sql immutable set search_path = '' as $$
  select case
    when lower(trim(p_email)) ~ '^[a-z][0-9]{6,12}@student\.utem\.edu\.my$' then 'student'
    when lower(trim(p_email)) ~ '^[a-z0-9][a-z0-9._-]*@utem\.edu\.my$' then 'lecturer'
  end;
$$;

-- A. Akaun baru: UTeM sahaja, role ikut email
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_role text := public.role_for_email(new.email);
begin
  if v_role is null then
    raise exception 'Only UTeM email addresses can register';
  end if;
  insert into public.profiles (id, full_name, email, role)
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''), split_part(new.email, '@', 1)),
    lower(trim(new.email)),
    v_role
  );
  return new;
end;
$$;

-- B. Admin boleh betulkan role, tapi email student tak boleh jadi lecturer
create or replace function public.set_user_role(target_user uuid, new_role text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_email text;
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
  if new_role = 'lecturer' and public.role_for_email(v_email) = 'student' then
    raise exception 'A student email cannot be given the Lecturer role';
  end if;
  update public.profiles set role = new_role where id = target_user;
end;
$$;

-- C. Tukar email: jenis dan domain mesti sama, profiles ikut dikemas kini
create or replace function public.handle_user_email_change()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if split_part(lower(new.email), '@', 2) is distinct from split_part(lower(old.email), '@', 2)
     or public.role_for_email(new.email) is distinct from public.role_for_email(old.email) then
    raise exception 'The new email must use the same UTeM domain';
  end if;
  update public.profiles set email = lower(trim(new.email)) where id = new.id;
  return new;
end;
$$;

drop trigger if exists on_auth_user_email_change on auth.users;
create trigger on_auth_user_email_change
  after update of email on auth.users
  for each row when (old.email is distinct from new.email)
  execute function public.handle_user_email_change();

commit;

-- Semakan: student, lecturer, student, NULL, NULL
select e, public.role_for_email(e) from (values
  ('d032410421@student.utem.edu.my'), ('razak@utem.edu.my'),
  ('D032410421@STUDENT.utem.edu.my'), ('ali@gmail.com'), ('ali@utem.edu.my.fake.com')
) t(e);