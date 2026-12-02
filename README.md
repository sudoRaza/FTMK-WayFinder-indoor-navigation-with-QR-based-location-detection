# FTMK WayFinder
Indoor navigation for the Faculty of Information and Communication Technology (FTMK), UTeM,
with QR-based location detection. Diploma Project (DITU 3964).

Users search for a classroom, lab, office or facility. They set their starting point by
scanning a QR checkpoint or choosing a location manually. Dijkstra's algorithm, running in
the browser, then calculates the shortest route, which is drawn on the official FTMK floor plan.
There is no GPS, beacon or Wi-Fi positioning, and no offline mode.

## Modules
| Module | Where |
|---|---|
| User authentication (guest, student, lecturer, admin) | `login.html`, `register.html`, `profile.html`, `js/auth.js`, `js/guards.js` |
| Location search + indoor navigation | `index.html`, `navigation.html`, `js/route-engine.js`, `js/map-viewer.js` |
| QR-based location detection | `scan-qr.html`, `js/qr-scanner.js`, SQL `resolve_qr()` |
| Personal schedule (lecturers) | `schedule.html`, `js/schedule.js` |
| Location issue reporting | `issue-report.html` (lecturer), `admin/issue-reports.html` (admin) |
| Admin management + usage reports | `admin/*.html`, `js/admin/*` |

## Technology
HTML5, CSS3, JavaScript (ES modules), Bootstrap 5 (CSS only), Supabase (PostgreSQL, Auth, RLS),
html5-qrcode, qrcodejs, Chart.js, Vercel. No build step, no Node server, no PHP/XAMPP.

## Security model
- Every table uses Row Level Security, so the browser cannot bypass it even by calling the API directly.
- New accounts are always **student**. Admins promote verified lecturers; the first admin is created with SQL.
- Only the public Publishable/anon key is in the frontend. The service_role key is never used.
- QR values are resolved by a database function, so the QR list is not publicly downloadable.

## Folder structure
```
index.html navigation.html scan-qr.html login.html register.html profile.html
schedule.html issue-report.html
admin/      dashboard, users, locations, floors, route-nodes, route-edges,
            qr-checkpoints, staff-members, issue-reports, usage-reports
css/        variables (palette), style (layout), components, responsive
js/         shared modules + one script per page
js/admin/   crud.js (shared data-management engine), tables.js (per-table settings), page scripts
assets/floors/   exported official PnP floor-plan images (you add these)
database/   schema.sql, migrations/, seeds/, templates/ (CSV headers)
```
The six data pages (floors, nodes, connections, locations, QR, staff) share one engine
(`js/admin/crud.js` and `js/admin/tables.js`) instead of six separate scripts.

## Values you must supply
| Value | Where |
|---|---|
| Supabase Project URL | `js/config.js` → `SUPABASE_URL` |
| Supabase Publishable (or anon) key | `js/config.js` → `SUPABASE_PUBLISHABLE_KEY` |
| Floor-plan images (4 PnP pages) | `assets/floors/level-1.png` … `level-4.png` |
| Route nodes, connections, measured distances | Admin → Route nodes / Route connections |
| Official room codes, staff directory, lecturer offices | Admin → Locations / Staff directory |
| QR checkpoint positions | Admin → QR checkpoints |
| (optional) plan units per metre | `js/config.js` → `MAP_UNITS_PER_METRE` |

## Getting started
See **SETUP_SUPABASE.md**. Testing: **TESTING.md**. Report issues found: **REPORT_CONSISTENCY_NOTES.md**.