-- =====================================================================
-- FTMK WayFinder : database schema for Supabase (PostgreSQL)
-- Matches Figure 4.2 (ERD) of the report: 10 tables + Supabase auth.users
--
-- HOW TO RUN: Supabase Dashboard > SQL Editor > New query > paste this
-- whole file > Run.  Run it ONCE on an empty project.
-- To start again, run the RESET block below first (it deletes all data).
-- =====================================================================

-- ---------------------------------------------------------------------
-- RESET (optional, deletes everything created by this script)
-- Uncomment, run, then comment it again.
-- ---------------------------------------------------------------------
-- drop trigger  if exists on_auth_user_created on auth.users;
-- drop table    if exists public.navigation_logs, public.issue_reports, public.schedules,
--               public.route_edges, public.qr_checkpoints, public.staff_members,
--               public.locations, public.route_nodes, public.floors, public.profiles cascade;
-- drop function if exists public.handle_new_user(), public.set_updated_at(),
--               public.set_issue_review_fields(), public.validate_route_edge(),
--               public.set_user_role(uuid, text), public.is_admin(), public.is_lecturer();


-- =====================================================================
-- 1. TABLES
-- =====================================================================

-- 1.1 profiles : one row per account (links to Supabase auth.users) -----
create table public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  full_name   text not null,
  email       text not null unique,
  role        text not null default 'student'
              check (role in ('student', 'lecturer', 'admin')),
  created_at  timestamptz not null default now()
);

-- 1.2 floors : Level 1 to Level 4 and the SVG floor plan ----------------
create table public.floors (
  id        integer generated always as identity primary key,
  level_no  integer not null unique check (level_no > 0),
  name      text not null,
  plan_svg  text                      -- path or URL of the SVG floor plan
);

-- 1.3 route_nodes : points on the route graph (corridors, stairs, lifts)
create table public.route_nodes (
  id         bigint generated always as identity primary key,
  floor_id   integer not null references public.floors (id) on delete restrict,
  node_type  text not null default 'corridor'
             check (node_type in ('corridor', 'junction', 'room_entrance', 'staircase', 'lift')),
  x          numeric not null,        -- position on the SVG floor plan
  y          numeric not null,
  label      text,
  is_active  boolean not null default true
);

-- 1.4 locations : rooms, labs, offices and facilities -------------------
create table public.locations (
  id             bigint generated always as identity primary key,
  floor_id       integer not null references public.floors (id) on delete restrict,
  node_id        bigint unique references public.route_nodes (id) on delete set null,
  block          char(1) not null check (block in ('A', 'B', 'C', 'D', 'E')),
  room_code      text unique,         -- e.g. B/1-12 (as used in the staff directory)
  name_ms        text,                -- name in Malay, as on the floor plan
  name_en        text not null,       -- name in English
  location_type  text not null default 'lecture_room'
                 check (location_type in ('lecture_room', 'laboratory', 'office', 'facility', 'common_area')),
  is_accessible  boolean not null default true,   -- false = restricted, hidden from non-admin users
  updated_at     timestamptz not null default now()
);

-- 1.5 staff_members : staff directory and their office ------------------
create table public.staff_members (
  id                  bigint generated always as identity primary key,
  office_location_id  bigint references public.locations (id) on delete set null,
  full_name           text not null,
  title               text,
  department          text,
  email               text
);

-- 1.6 qr_checkpoints : printed QR codes placed in FTMK ------------------
create table public.qr_checkpoints (
  id          bigint generated always as identity primary key,
  node_id     bigint not null references public.route_nodes (id) on delete cascade,
  qr_code     text not null unique,   -- the value stored inside the QR code
  label       text,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now()
);

-- 1.7 route_edges : connections between nodes (one row per connection) --
create table public.route_edges (
  id            bigint generated always as identity primary key,
  from_node_id  bigint not null references public.route_nodes (id) on delete cascade,
  to_node_id    bigint not null references public.route_nodes (id) on delete cascade,
  distance      numeric not null check (distance > 0),    -- weight used by Dijkstra
  edge_type     text not null default 'walkway'
                check (edge_type in ('walkway', 'stairs', 'lift')),
  is_active     boolean not null default true,
  constraint route_edges_no_self_loop check (from_node_id <> to_node_id)
);
-- a connection is stored once; (A,B) and (B,A) count as the same connection
create unique index route_edges_pair_uidx
  on public.route_edges (least(from_node_id, to_node_id), greatest(from_node_id, to_node_id));

-- 1.8 schedules : personal schedule of a lecturer -----------------------
create table public.schedules (
  id             bigint generated always as identity primary key,
  profile_id     uuid not null references public.profiles (id) on delete cascade,
  location_id    bigint references public.locations (id) on delete set null,
  title          text not null,
  schedule_type  text not null default 'class'
                 check (schedule_type in ('class', 'meeting', 'consultation', 'other')),
  day_of_week    smallint not null check (day_of_week between 1 and 7),   -- 1 = Monday ... 7 = Sunday
  start_time     time not null,
  end_time       time not null,
  notes          text,
  constraint schedules_time_order check (start_time < end_time)
);

-- 1.9 issue_reports : lecturer reports about wrong location data --------
create table public.issue_reports (
  id                   bigint generated always as identity primary key,
  reporter_id          uuid not null references public.profiles (id) on delete cascade,
  location_id          bigint not null references public.locations (id) on delete cascade,
  reviewed_by          uuid references public.profiles (id) on delete set null,
  description          text not null,
  suggested_correction text,
  status               text not null default 'pending'
                       check (status in ('pending', 'approved', 'rejected')),
  admin_remarks        text,
  created_at           timestamptz not null default now(),
  reviewed_at          timestamptz,
  -- a pending report has no reviewer yet
  constraint issue_reports_pending_check
    check (status <> 'pending' or (reviewed_by is null and reviewed_at is null))
);

-- 1.10 navigation_logs : anonymous usage records for the admin reports --
create table public.navigation_logs (
  id                       bigint generated always as identity primary key,
  destination_location_id  bigint references public.locations (id) on delete set null,
  activity_type            text not null check (activity_type in ('search', 'navigation')),
  user_type                text not null check (user_type in ('student', 'lecturer', 'admin', 'guest')),
  search_query             text,
  start_method             text check (start_method in ('qr', 'manual')),
  created_at               timestamptz not null default now()
);

-- indexes on foreign keys and common searches
create index locations_floor_id_idx         on public.locations (floor_id);
create index locations_block_idx            on public.locations (block);
create index route_nodes_floor_id_idx       on public.route_nodes (floor_id);
create index route_edges_from_idx           on public.route_edges (from_node_id);
create index route_edges_to_idx             on public.route_edges (to_node_id);
create index qr_checkpoints_node_id_idx     on public.qr_checkpoints (node_id);
create index staff_members_office_idx       on public.staff_members (office_location_id);
create index schedules_profile_id_idx       on public.schedules (profile_id);
create index schedules_location_id_idx      on public.schedules (location_id);
create index issue_reports_reporter_idx     on public.issue_reports (reporter_id);
create index issue_reports_location_idx     on public.issue_reports (location_id);
create index issue_reports_status_idx       on public.issue_reports (status);
create index navigation_logs_dest_idx       on public.navigation_logs (destination_location_id);
create index navigation_logs_created_at_idx on public.navigation_logs (created_at);


-- =====================================================================
-- 2. HELPER FUNCTIONS AND TRIGGERS (business rules)
-- =====================================================================

-- who is calling? (used by the security policies) -----------------------
create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles
                 where id = (select auth.uid()) and role = 'admin');
$$;

create or replace function public.is_lecturer()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles
                 where id = (select auth.uid()) and role = 'lecturer');
$$;

-- new account -> profile row. Users can only choose student or lecturer;
-- an admin account is never created from the sign-up form (FR1). ---------
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, full_name, email, role)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data ->> 'full_name', ''), split_part(new.email, '@', 1)),
    new.email,
    case when new.raw_user_meta_data ->> 'role' = 'lecturer' then 'lecturer' else 'student' end
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- only an administrator can change a role (FR1, FR7) ---------------------
create or replace function public.set_user_role(target_user uuid, new_role text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'Only administrators can change roles';
  end if;
  if new_role not in ('student', 'lecturer', 'admin') then
    raise exception 'Invalid role: %', new_role;
  end if;
  update public.profiles set role = new_role where id = target_user;
end;
$$;

-- keep locations.updated_at correct --------------------------------------
create or replace function public.set_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger locations_set_updated_at
  before update on public.locations
  for each row execute function public.set_updated_at();

-- issue report workflow: pending -> approved / rejected (FR9) ------------
-- fills in the reviewer and the review time automatically
create or replace function public.set_issue_review_fields()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.status = 'pending' and new.status in ('approved', 'rejected') then
    new.reviewed_by := (select auth.uid());
    new.reviewed_at := now();
  elsif old.status <> 'pending' and new.status = 'pending' then
    raise exception 'A reviewed report cannot be set back to pending';
  end if;
  return new;
end;
$$;

create trigger issue_reports_review_fields
  before update on public.issue_reports
  for each row execute function public.set_issue_review_fields();

-- navigation validation: stairs/lifts join different floors, walkways
-- stay on one floor (FR5) -------------------------------------------------
create or replace function public.validate_route_edge()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  floor_from integer;
  floor_to   integer;
begin
  select floor_id into floor_from from public.route_nodes where id = new.from_node_id;
  select floor_id into floor_to   from public.route_nodes where id = new.to_node_id;
  if new.edge_type = 'walkway' and floor_from <> floor_to then
    raise exception 'A walkway must connect two nodes on the same floor';
  end if;
  if new.edge_type in ('stairs', 'lift') and floor_from = floor_to then
    raise exception 'Stairs and lifts must connect nodes on different floors';
  end if;
  return new;
end;
$$;

create trigger route_edges_validate
  before insert or update on public.route_edges
  for each row execute function public.validate_route_edge();


-- =====================================================================
-- 3. ROW LEVEL SECURITY (who can do what)  -- NFR2
-- =====================================================================
alter table public.profiles        enable row level security;
alter table public.floors          enable row level security;
alter table public.route_nodes     enable row level security;
alter table public.locations       enable row level security;
alter table public.staff_members   enable row level security;
alter table public.qr_checkpoints  enable row level security;
alter table public.route_edges     enable row level security;
alter table public.schedules       enable row level security;
alter table public.issue_reports   enable row level security;
alter table public.navigation_logs enable row level security;

-- profiles: see your own profile (admin sees all); change your own name only
create policy profiles_select on public.profiles for select to authenticated
  using (id = (select auth.uid()) or public.is_admin());
create policy profiles_update on public.profiles for update to authenticated
  using (id = (select auth.uid()) or public.is_admin())
  with check (id = (select auth.uid()) or public.is_admin());

-- public map data: guests and users can read, only admin can change
create policy floors_read on public.floors for select to anon, authenticated using (true);
create policy floors_admin on public.floors for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy locations_read on public.locations for select to anon, authenticated
  using (is_accessible or public.is_admin());              -- restricted rooms stay hidden
create policy locations_admin on public.locations for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy route_nodes_read on public.route_nodes for select to anon, authenticated
  using (is_active or public.is_admin());
create policy route_nodes_admin on public.route_nodes for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy route_edges_read on public.route_edges for select to anon, authenticated
  using (is_active or public.is_admin());
create policy route_edges_admin on public.route_edges for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy qr_checkpoints_read on public.qr_checkpoints for select to anon, authenticated
  using (is_active or public.is_admin());
create policy qr_checkpoints_admin on public.qr_checkpoints for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy staff_members_read on public.staff_members for select to anon, authenticated using (true);
create policy staff_members_admin on public.staff_members for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- schedules: a lecturer manages only his or her own schedule (FR6)
create policy schedules_owner on public.schedules for all to authenticated
  using (profile_id = (select auth.uid()) and public.is_lecturer())
  with check (profile_id = (select auth.uid()) and public.is_lecturer());

-- issue reports: lecturers submit and see their own, admin reviews all (FR9)
create policy issue_reports_select on public.issue_reports for select to authenticated
  using (reporter_id = (select auth.uid()) or public.is_admin());
create policy issue_reports_insert on public.issue_reports for insert to authenticated
  with check (reporter_id = (select auth.uid()) and public.is_lecturer()
              and status = 'pending' and reviewed_by is null and reviewed_at is null);
create policy issue_reports_review on public.issue_reports for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- usage logs: anyone can add a record (guests included), only admin reads (FR8)
create policy navigation_logs_insert on public.navigation_logs for insert to anon, authenticated
  with check (true);
create policy navigation_logs_select on public.navigation_logs for select to authenticated
  using (public.is_admin());


-- =====================================================================
-- 4. PERMISSIONS (GRANTs) -- required for the Supabase Data API
-- New projects no longer expose new tables automatically, so every
-- table must be granted explicitly. RLS above decides the rows.
-- =====================================================================
revoke all on public.profiles, public.floors, public.route_nodes, public.locations,
              public.staff_members, public.qr_checkpoints, public.route_edges,
              public.schedules, public.issue_reports, public.navigation_logs
  from anon, authenticated;

grant usage on schema public to anon, authenticated;

-- map data: everyone reads, RLS lets only admin write
grant select on public.floors, public.route_nodes, public.locations, public.route_edges,
                public.qr_checkpoints, public.staff_members to anon, authenticated;
grant insert, update, delete on public.floors, public.route_nodes, public.locations,
                public.route_edges, public.qr_checkpoints, public.staff_members to authenticated;

-- profiles: read, and update the name only (role changes go through set_user_role)
grant select on public.profiles to authenticated;
grant update (full_name) on public.profiles to authenticated;

grant select, insert, update, delete on public.schedules to authenticated;
grant select, insert, update on public.issue_reports to authenticated;
grant insert on public.navigation_logs to anon, authenticated;
grant select on public.navigation_logs to authenticated;

-- helper functions
grant execute on function public.is_admin(), public.is_lecturer() to anon, authenticated;
revoke execute on function public.set_user_role(uuid, text) from public, anon;
grant  execute on function public.set_user_role(uuid, text) to authenticated;

-- server side (service role) keeps full access
grant all on public.profiles, public.floors, public.route_nodes, public.locations,
             public.staff_members, public.qr_checkpoints, public.route_edges,
             public.schedules, public.issue_reports, public.navigation_logs
  to service_role;


-- =====================================================================
-- 5. STARTER DATA : the four levels of FTMK
-- =====================================================================
insert into public.floors (level_no, name) values
  (1, 'Level 1'), (2, 'Level 2'), (3, 'Level 3'), (4, 'Level 4');


-- =====================================================================
-- 6. OPTIONAL (not needed now): block overlapping schedule items.
-- Uncomment to enable the "schedule conflict detection" rule.
-- (Not tested by me: needs the btree_gist extension, which Supabase provides.)
-- =====================================================================
-- create extension if not exists btree_gist with schema extensions;
-- alter table public.schedules add constraint schedules_no_overlap
--   exclude using gist (
--     profile_id with =, day_of_week with =,
--     tsrange(('2000-01-01'::date + start_time), ('2000-01-01'::date + end_time)) with &&
--   );
