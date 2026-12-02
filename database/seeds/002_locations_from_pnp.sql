-- =====================================================================
-- Every room on the official PnP plan:
-- "Ruang-ruang Umum bagi Tujuan Pentadbiran dan Pengajaran & Pembelajaran",
-- Unit Teknikal dan Makmal FTMK, Semester I 2026/2027 (V.1), Levels 1–4.
--
-- * Names are copied exactly from the plan. Room codes are NOT on the plan,
--   so room_code is left empty: add the official codes later.
-- * Rooms shown GREYED OUT on the plan (mostly FAIX labs, and Lecture
--   Rooms 1–5 on Level 1) are inserted with is_accessible = false (hidden
--   from the public) until FTMK confirms they are public.
-- * location_type is my best mapping. Adjust it in Admin → Locations.
-- * node_id is empty: link each room to its entrance node after you build
--   the route graph.
-- * Safe to re-run: a room already present (same floor + block + English
--   name) is skipped.
-- =====================================================================
insert into public.locations (floor_id, block, name_ms, name_en, location_type, is_accessible)
select f.id, v.block, v.name_ms, v.name_en, v.location_type, v.is_accessible
from (values
  -- LEVEL 1
  (1,'A','C-ACT','C-ACT','facility',true),
  (1,'A','Lobi','Lobby','common_area',true),
  (1,'B','Bilik Kuliah 6','Lecture Room 6','lecture_room',true),
  (1,'B','Bilik Kuliah 7','Lecture Room 7','lecture_room',true),
  (1,'B','Bilik VIVA','VIVA Room','facility',true),
  (1,'B','Makmal Pengaturcaraan 1','Programming Lab 1','laboratory',true),
  (1,'B','Makmal Pengaturcaraan 2','Programming Lab 2','laboratory',true),
  (1,'B','Makmal Penyelidikan BIOCORE','BIOCORE Lab','laboratory',false),
  (1,'B','Makmal Penyelidikan OPTIMASS','OPTIMASS Research Lab','laboratory',false),
  (1,'C','Makmal Kejuruteraan Perisian 1','Software Engineering Lab 1','laboratory',true),
  (1,'C','Makmal Kejuruteraan Perisian 2','Software Engineering Lab 2','laboratory',true),
  (1,'C','Makmal Kejuruteraan Perisian 3','Software Engineering Lab 3','laboratory',true),
  (1,'C','Bilik Kuliah 5','Lecture Room 5','lecture_room',false),
  (1,'C','Bilik Kuliah 4','Lecture Room 4','lecture_room',false),
  (1,'C','Bilik Kuliah 3','Lecture Room 3','lecture_room',false),
  (1,'C','Bilik Kuliah 2','Lecture Room 2','lecture_room',false),
  (1,'C','Bilik Kuliah 1','Lecture Room 1','lecture_room',false),
  (1,'D','Studio Metasemesta','Metaverse Studio','laboratory',true),
  (1,'D','Bilik Kuliah 14','Lecture Room 14','lecture_room',true),
  (1,'D','Bilik Umum Pelajar','Students'' Common Room','common_area',true),
  (1,'E','Arena Permainan','Game Arena','facility',true),
  (1,'E','Bilik Kuliah 13','Lecture Room 13','lecture_room',true),
  (1,'E','Makmal MTDS (FAIX)','MTDS Lab (FAIX)','laboratory',false),
  -- LEVEL 2
  (2,'A','Bilik Bincang','Discussion Room','facility',true),
  (2,'B','Makmal Kepintaran Buatan 3 (FAIX)','Artificial Intelligence Lab 3 (FAIX)','laboratory',false),
  (2,'B','Makmal Kepintaran Buatan 1 (FAIX)','Artificial Intelligence Lab 1 (FAIX)','laboratory',false),
  (2,'B','Makmal Kepintaran Buatan 2 (FAIX)','Artificial Intelligence Lab 2 (FAIX)','laboratory',false),
  (2,'B','Bilik ReCap','ReCap Room','facility',true),
  (2,'B','Makmal Kepintaran Buatan 4 (FAIX)','Artificial Intelligence Lab 4 (FAIX)','laboratory',false),
  (2,'C','Makmal Pangkalan Data 3','Database Lab 3','laboratory',true),
  (2,'C','Makmal Pangkalan Data 2','Database Lab 2','laboratory',true),
  (2,'C','Makmal Pangkalan Data 1','Database Lab 1','laboratory',true),
  (2,'C','Makmal Rangkaian 2','Network Lab 2','laboratory',true),
  (2,'C','Bilik C-Act','C-Act Room','facility',true),
  (2,'D','Bilik CLeaR FTMK','FTMK CLeaR Room','facility',true),
  (2,'D','Makmal Permainan Komputer','Computer Games Lab','laboratory',true),
  (2,'D','Makmal Multimedia 2','Multimedia Lab 2','laboratory',true),
  (2,'D','Makmal Multimedia 1','Multimedia Lab 1','laboratory',true),
  (2,'E','Cybersecurity Competence Center (FAIX)','Cybersecurity Competence Center (FAIX)','laboratory',false),
  (2,'E','Makmal CCNA & CCNP','CCNA & CCNP Lab','laboratory',true),
  (2,'E','Makmal Fiber Optic','Fiber Optic Lab','laboratory',true),
  -- LEVEL 3
  (3,'A','Bilik Bincang Pentadbiran','Administrative Discussion Room','facility',true),
  (3,'B','Bengkel SKK','SKK Lab','laboratory',true),
  (3,'B','Makmal Robotik (FAIX)','Robotics Lab (FAIX)','laboratory',false),
  (3,'B','Bengkel BITI (FAIX)','BITI Workshop (FAIX)','laboratory',false),
  (3,'B','Makmal CMERP (FAIX)','CMERP Lab (FAIX)','laboratory',false),
  (3,'B','Bilik Kuliah 15','Lecture Room 15','lecture_room',true),
  (3,'B','Makmal Penyelidikan IS3','IS3 Research Lab','laboratory',true),
  (3,'C','Makmal Sistem dan Perkakasan','Systems and Hardware Lab','laboratory',true),
  (3,'C','Makmal Sistem','Systems Lab','laboratory',true),
  (3,'C','Makmal Rangkaian 1','Network Lab 1','laboratory',true),
  (3,'C','Makmal Eksekutif','Executive Lab','laboratory',true),
  (3,'C','Bengkel Pelajar','Students'' Workshop','laboratory',true),
  (3,'D','Makmal Multimedia 4','Multimedia Lab 4','laboratory',true),
  (3,'D','Makmal Realiti Maya','Virtual Reality Lab','laboratory',true),
  (3,'D','Makmal Multimedia 3','Multimedia Lab 3','laboratory',true),
  (3,'D','Teater Mini','Mini Theatre','facility',true),
  (3,'D','Bilik Rakaman Audio 1','Audio Recording Room 1','facility',true),
  (3,'D','Bilik Rakaman Audio 2','Audio Recording Room 2','facility',true),
  (3,'D','Studio Pengambaran','Shooting Studio','facility',true),
  (3,'E','Makmal Tanpa Wayar','Wireless Lab','laboratory',true),
  (3,'E','Makmal Keselamatan 2 (FAIX)','Security Lab 2 (FAIX)','laboratory',false),
  (3,'E','Makmal Pengkomputeran Awan','Cloud Computing Lab','laboratory',true),
  -- LEVEL 4
  (4,'A','Dewan Seminar','Seminar Hall','facility',true),
  (4,'A','Bilik Mesyuarat Utama','Main Meeting Room','facility',true),
  (4,'B','Bilik Kuliah 16','Lecture Room 16','lecture_room',true),
  (4,'B','Makmal Penyelidikan INFORSNET (FAIX)','INFORSNET Research Lab (FAIX)','laboratory',false),
  (4,'C','Makmal Pengaturcaraan 3','Programming Lab 3','laboratory',true),
  (4,'C','Makmal Pengaturcaraan 4','Programming Lab 4','laboratory',true),
  (4,'C','Bengkel BITD','BITD Workshop','laboratory',true)
) as v(level_no, block, name_ms, name_en, location_type, is_accessible)
join public.floors f on f.level_no = v.level_no
where not exists (
  select 1 from public.locations l
  where l.floor_id = f.id and l.block = v.block and l.name_en = v.name_en
);