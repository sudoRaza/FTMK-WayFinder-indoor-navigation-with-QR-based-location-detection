-- =====================================================================
-- FTMK WayFinder : security and data-integrity fixes
-- Run AFTER database/schema.sql (Supabase > SQL Editor > New query > Run).
-- Safe to run more than once. Deletes NO data. Every change is explained.
-- =====================================================================

-- ---------------------------------------------------------------------
-- A. Sign-up can never create a lecturer or admin.
-- Problem: the original trigger trusted raw_user_meta_data->>'role', which
-- any visitor can set when calling signUp(), so anyone could self-register
-- as a lecturer. Fix: every new account is 'student'. Lecturers are promoted
-- by an administrator (Users & roles page); admins are created with SQL.
-- ---------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, full_name, email, role)
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''), split_part(new.email, '@', 1)),
    new.email,
    'student'
  );
  return new;
end;
$$;

-- ---------------------------------------------------------------------
-- B. Role changes: admin only, never on your own account (prevents an
-- admin accidentally removing the last admin), and fail clearly if the
-- user does not exist.
-- ---------------------------------------------------------------------
create or replace function public.set_user_role(target_user uuid, new_role text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'Only administrators can change roles';
  end if;
  if new_role not in ('student', 'lecturer', 'admin') then
    raise exception 'Invalid role: %', new_role;
  end if;
  if target_user = (select auth.uid()) then
    raise exception 'You cannot change your own role';
  end if;
  update public.profiles set role = new_role where id = target_user;
  if not found then
    raise exception 'User not found';
  end if;
end;
$$;
revoke execute on function public.set_user_role(uuid, text) from public, anon;
grant  execute on function public.set_user_role(uuid, text) to authenticated;

-- ---------------------------------------------------------------------
-- C. Usage logs cannot be forged.
-- Problem: "with check (true)" let anyone insert user_type = 'admin' etc.
-- Fix: guests may only log 'guest'; signed-in users may only log their
-- real role from profiles.
-- ---------------------------------------------------------------------
create or replace function public.current_user_type()
returns text language sql stable security definer set search_path = '' as $$
  select coalesce((select role from public.profiles where id = (select auth.uid())), 'guest');
$$;
grant execute on function public.current_user_type() to anon, authenticated;

drop policy if exists navigation_logs_insert      on public.navigation_logs;
drop policy if exists navigation_logs_insert_anon on public.navigation_logs;
drop policy if exists navigation_logs_insert_auth on public.navigation_logs;
create policy navigation_logs_insert_anon on public.navigation_logs
  for insert to anon with check (user_type = 'guest');
create policy navigation_logs_insert_auth on public.navigation_logs
  for insert to authenticated with check (user_type = public.current_user_type());

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'navigation_logs_query_len') then
    alter table public.navigation_logs
      add constraint navigation_logs_query_len
      check (search_query is null or char_length(search_query) <= 200) not valid;
  end if;
end $$;

-- ---------------------------------------------------------------------
-- D. QR checkpoints are resolved through a function, not listed publicly.
-- Problem: anyone could download every QR value and "teleport" by typing
-- one in. Fix: only admins read the table; the app sends the scanned value
-- to resolve_qr(), which returns only that one checkpoint's node.
-- ---------------------------------------------------------------------
drop policy if exists qr_checkpoints_read on public.qr_checkpoints;
create policy qr_checkpoints_read on public.qr_checkpoints
  for select to authenticated using (public.is_admin());
revoke select on public.qr_checkpoints from anon;

create or replace function public.resolve_qr(p_code text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare r record;
begin
  if p_code is null or length(p_code) = 0 or length(p_code) > 200 then
    return null;
  end if;
  select q.id, q.label, q.is_active as qr_active,
         n.id as node_id, n.floor_id, n.label as node_label, n.is_active as node_active
    into r
    from public.qr_checkpoints q
    join public.route_nodes n on n.id = q.node_id
   where q.qr_code = p_code;
  if not found then
    return null;                                    -- not a registered checkpoint
  end if;
  if not (r.qr_active and r.node_active) then
    return jsonb_build_object('status', 'inactive'); -- registered but switched off
  end if;
  return jsonb_build_object('status', 'ok', 'checkpoint_id', r.id, 'node_id', r.node_id,
                            'floor_id', r.floor_id, 'label', r.label, 'node_label', r.node_label);
end;
$$;
revoke execute on function public.resolve_qr(text) from public;
grant  execute on function public.resolve_qr(text) to anon, authenticated;

-- ---------------------------------------------------------------------
-- E. A location must be on the same floor as its route node.
-- ---------------------------------------------------------------------
create or replace function public.validate_location_floor()
returns trigger language plpgsql security definer set search_path = '' as $$
declare node_floor integer;
begin
  if new.node_id is not null then
    select floor_id into node_floor from public.route_nodes where id = new.node_id;
    if node_floor is distinct from new.floor_id then
      raise exception 'Location floor must match the floor of its route node';
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists locations_validate_floor on public.locations;
create trigger locations_validate_floor
  before insert or update of floor_id, node_id on public.locations
  for each row execute function public.validate_location_floor();

-- Moving a node to another floor would break linked locations and the
-- walkway/stairs rules of its connections, so block it.
create or replace function public.validate_node_floor_change()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.floor_id <> old.floor_id then
    if exists (select 1 from public.locations where node_id = new.id) then
      raise exception 'This node is linked to a location. Unlink it before moving it to another floor';
    end if;
    if exists (select 1 from public.route_edges where from_node_id = new.id or to_node_id = new.id) then
      raise exception 'This node has route connections. Delete them before moving it to another floor';
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists route_nodes_floor_change on public.route_nodes;
create trigger route_nodes_floor_change
  before update of floor_id on public.route_nodes
  for each row execute function public.validate_node_floor_change();

-- ---------------------------------------------------------------------
-- F. Issue reports: the lecturer's original text cannot be edited during
-- review, and a decision (approved/rejected) is final. Remarks can still
-- be updated. Allows reviewed_by to become NULL when the reviewing admin's
-- account is deleted (ON DELETE SET NULL).
-- ---------------------------------------------------------------------
create or replace function public.set_issue_review_fields()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.reporter_id          := old.reporter_id;
  new.location_id          := old.location_id;
  new.description          := old.description;
  new.suggested_correction := old.suggested_correction;
  new.created_at           := old.created_at;

  if old.status = 'pending' and new.status in ('approved', 'rejected') then
    new.reviewed_by := (select auth.uid());
    new.reviewed_at := now();
  elsif old.status = 'pending' and new.status = 'pending' then
    new.reviewed_by := null;
    new.reviewed_at := null;
  elsif new.status is distinct from old.status then
    raise exception 'A reviewed report''s decision is final';
  else
    new.reviewed_at := old.reviewed_at;
    if new.reviewed_by is not null then
      new.reviewed_by := old.reviewed_by;
    end if;
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------
-- G. Checks you can run afterwards (read-only)
-- ---------------------------------------------------------------------
-- Locations whose floor does not match their node (should return 0 rows):
--   select l.id, l.name_en from public.locations l
--   join public.route_nodes n on n.id = l.node_id where n.floor_id <> l.floor_id;
-- Policies now in force:
--   select tablename, policyname, roles, cmd from pg_policies where schemaname = 'public' order by 1, 2;