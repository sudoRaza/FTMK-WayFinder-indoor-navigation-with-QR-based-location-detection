-- Run AFTER schema.sql. Safe to re-run. Fixes found while auditing schema.sql.

-- 1. Self-promotion: handle_new_user trusted raw_user_meta_data.role (client-controlled).
--    Always start as student; an admin grants lecturer via public.set_user_role().
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, full_name, email, role)
  values (new.id, coalesce(nullif(new.raw_user_meta_data ->> 'full_name',''), split_part(new.email,'@',1)), new.email, 'student');
  return new;
end; $$;

-- 2. navigation_logs: old policy was with check (true) -> anyone could forge user_type='admin'.
create or replace function public.current_user_type() returns text
language sql stable security definer set search_path = '' as $$
  select coalesce((select role from public.profiles where id = (select auth.uid())), 'guest');
$$;
grant execute on function public.current_user_type() to anon, authenticated;
drop policy if exists navigation_logs_insert on public.navigation_logs;
create policy navigation_logs_insert on public.navigation_logs for insert to anon, authenticated
  with check (user_type = public.current_user_type());

-- 3. locations.floor_id must equal the floor of its linked route node.
create or replace function public.check_location_floor() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.node_id is not null and (select floor_id from public.route_nodes where id = new.node_id) is distinct from new.floor_id then
    raise exception 'locations.floor_id must match the floor of its route node';
  end if;
  return new;
end; $$;
drop trigger if exists locations_check_floor on public.locations;
create trigger locations_check_floor before insert or update on public.locations for each row execute function public.check_location_floor();
