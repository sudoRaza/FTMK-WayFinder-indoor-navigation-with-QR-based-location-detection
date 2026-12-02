-- =====================================================================
-- FTMK WayFinder : TEST DATA (optional, for development only)
-- Run AFTER 01_ftmk_wayfinder_schema.sql.
-- Room names come from the FTMK floor plan (Semester I 2026/2027).
-- Coordinates (x, y) and distances are made up so you can test search,
-- QR scan and the route (including changing floors). Replace them with
-- real data later, and delete the test rows before the final demo.
-- =====================================================================
do $$
declare
  f1 integer; f2 integer;
  n_lobby bigint; n_junction bigint; n_lr6 bigint; n_stairs1 bigint; n_stairs2 bigint; n_dblab bigint;
begin
  select id into f1 from public.floors where level_no = 1;
  select id into f2 from public.floors where level_no = 2;

  -- route nodes ---------------------------------------------------------
  insert into public.route_nodes (floor_id, node_type, x, y, label) values (f1, 'room_entrance', 400, 120, 'Lobby')                  returning id into n_lobby;
  insert into public.route_nodes (floor_id, node_type, x, y, label) values (f1, 'junction',      330, 300, 'Junction Block B')       returning id into n_junction;
  insert into public.route_nodes (floor_id, node_type, x, y, label) values (f1, 'room_entrance', 300, 340, 'Lecture Room 6 door')    returning id into n_lr6;
  insert into public.route_nodes (floor_id, node_type, x, y, label) values (f1, 'staircase',     360, 330, 'Stairs Level 1')          returning id into n_stairs1;
  insert into public.route_nodes (floor_id, node_type, x, y, label) values (f2, 'staircase',     360, 330, 'Stairs Level 2')          returning id into n_stairs2;
  insert into public.route_nodes (floor_id, node_type, x, y, label) values (f2, 'room_entrance', 520, 260, 'Database Lab 1 door')     returning id into n_dblab;

  -- route edges (distance in metres) -----------------------------------
  insert into public.route_edges (from_node_id, to_node_id, distance, edge_type) values
    (n_lobby,    n_junction, 25, 'walkway'),
    (n_junction, n_lr6,      10, 'walkway'),
    (n_junction, n_stairs1,  15, 'walkway'),
    (n_stairs1,  n_stairs2,   8, 'stairs'),
    (n_stairs2,  n_dblab,    30, 'walkway');

  -- locations (names from the floor plan) -------------------------------
  insert into public.locations (floor_id, node_id, block, name_ms, name_en, location_type) values
    (f1, n_lobby, 'A', 'Lobi',                         'Lobby',                       'common_area'),
    (f1, n_lr6,   'B', 'Bilik Kuliah 6',               'Lecture Room 6',              'lecture_room'),
    (f1, null,    'B', 'Bilik Kuliah 7',               'Lecture Room 7',              'lecture_room'),
    (f1, null,    'B', 'Makmal Pengaturcaraan 1',      'Programming Lab 1',           'laboratory'),
    (f1, null,    'B', 'Makmal Pengaturcaraan 2',      'Programming Lab 2',           'laboratory'),
    (f1, null,    'C', 'Makmal Kejuruteraan Perisian 1','Software Engineering Lab 1', 'laboratory'),
    (f2, n_dblab, 'C', 'Makmal Pangkalan Data 1',      'Database Lab 1',              'laboratory');

  -- QR checkpoints --------------------------------------------------------
  insert into public.qr_checkpoints (node_id, qr_code, label) values
    (n_lobby,    'FTMK-L1-LOBBY',      'QR at the Lobby, Level 1'),
    (n_junction, 'FTMK-L1-JUNCTION-B', 'QR at the junction of Block B, Level 1');
end $$;
