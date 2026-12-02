# Report consistency notes
Points where the report, the SQL and the implementation disagree or need your decision.
Nothing below was changed silently.

1. **Who has a personal schedule?** Section 1.4.3 and FR6 (and the SQL policy) say
   *lecturers*. The problem statement / significance mention *students'* class schedules.
   **Implemented: lecturers only.** Please align the wording or confirm a change.

2. **Choosing "lecturer" at sign-up.** The original schema comment and trigger let users choose
   student or lecturer when registering, so anyone could become a lecturer. Migration 001 makes all
   sign-ups *student*; admins promote verified lecturers. Update FR1 and the registration DFD if
   they describe self-selection.

3. **Report PDF not received.** The DITU 3964 report PDF was not available while building.
   FR numbers and module descriptions were taken from the master prompt and SQL comments.
   Please check them against the report.

4. **Floor plans are images, not traced SVGs.** The official PnP pages are used directly as the
   map background, with an SVG overlay for routes. The column is still named `plan_svg` (ERD
   unchanged) but holds a PNG path. Describe this in the design chapter, or convert to SVG later.

5. **QR table is not publicly readable.** Public users resolve a scanned code through
   `resolve_qr()` instead of reading `qr_checkpoints`. Reflect this in the security section / DFD.

6. **Greyed-out rooms on the PnP.** Rooms shown in grey (FAIX labs, and Lecture Rooms 1–5 on
   Level 1) were seeded as hidden (`is_accessible = false`). Confirm with FTMK which are public.

7. **Data not in the PnP.** No room codes, lecturer offices, lift positions, scale bar or
   distances. These must come from FTMK or on-site measurement. This is a data dependency, not a code defect.

8. **Issue category.** The schema has no category column, so the category is stored as a
   prefix in `description` (e.g. "[Inaccurate route] …").

9. **Colour palette.** The master prompt lists a cobalt palette. The build uses the chosen
   "Deep Navy × Lemon Yellow" palette (navy sidebar, yellow highlights). It is in `css/variables.css`.

10. **Main Meeting Room / Administrative Discussion Room.** These were seeded as public. If they
    are staff-only, set *Public* off in Admin → Locations.