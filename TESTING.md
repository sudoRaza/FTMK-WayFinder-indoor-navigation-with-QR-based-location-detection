# Test plan and results

**Status: not yet run.** No tests were executed while writing this code. There was no
Supabase project, floor plan images or route data available. Fill in "Actual result" as you test.

| # | Test | Steps | Expected result | Actual result |
|---|---|---|---|---|
| 1 | Guest search | Open `index.html` logged out, type "programming" | Matching labs listed; choosing one fills Destination | Not run |
| 2 | Guest QR start | Scan a printed active checkpoint | "Location detected", current location set | Not run |
| 3 | Manual start | Tap *Select location manually*, choose a room | Current location set | Not run |
| 4 | Route found | Set start + linked destination → *Find route* | Path drawn on plan, directions, distance shown | Not run |
| 5 | Multi-floor route | Start Level 1, destination Level 3 (stairs edges exist) | Floor tabs, "Take the stairs up…" step | Not run |
| 6 | Guest blocked | Open `schedule.html`, `admin/dashboard.html` logged out | Redirect to login | Not run |
| 7 | Student | Register, log in, open `schedule.html` | Navigation works; schedule redirects home with "no permission" | Not run |
| 8 | Lecturer schedule | Admin promotes user; lecturer adds/edits/deletes item, taps Navigate | CRUD works; Navigate opens route page | Not run |
| 9 | Lecturer report | Submit issue report | Confirmation + appears as Pending in history | Not run |
| 10 | Admin review | Approve with remarks | Status Approved; lecturer sees remarks; cannot change decision | Not run |
| 11 | Admin data | Add node by clicking map, connect two nodes, link location | Records saved; graph redraws | Not run |
| 12 | Usage charts | Search and navigate a few times, open Usage reports | Real counts appear | Not run |
| 13 | Logout confirm | Tap Log out → Cancel, then Log out → Log out | Cancel keeps session; confirm signs out | Not run |
| 14 | Delete confirm | Delete any admin record | Red confirmation before deletion | Not run |
| 15 | Invalid login | Wrong password | "Incorrect email or password." | Not run |
| 16 | Empty search | Press Enter on empty search | Prompt to type something | Not run |
| 17 | Missing map | Floor without `plan_svg` | "No floor-plan file has been set…" | Not run |
| 18 | Camera denied | Block camera permission | Clear message + manual fallback | Not run |
| 19 | Invalid QR | Scan any non-WayFinder QR | "Not a registered checkpoint" | Not run |
| 20 | Inactive QR | Deactivate a checkpoint, scan it | "Checkpoint inactive" | Not run |
| 21 | No route | Destination not connected | "No connected route…" | Not run |
| 22 | Network error | Go offline, try a search | "Network error…" message | Not run |
| 23 | Responsive | Test at 360 px, 768 px, 1280 px | No horizontal scroll; tables become cards on phone | Not run |

## RLS checks (direct API)
Run in the browser console on any app page while logged in as the stated user:
```js
const { supabase } = await import('./js/supabase-client.js');
// As a STUDENT — each should fail or return no rows:
await supabase.from('schedules').select();                                  // []
await supabase.from('issue_reports').insert({ reporter_id: (await supabase.auth.getUser()).data.user.id, location_id: 1, description: 'test test test' }); // RLS error
await supabase.from('locations').update({ name_en: 'x' }).eq('id', 1).select(); // [] (no change)
await supabase.from('navigation_logs').insert({ activity_type: 'search', user_type: 'admin' }); // RLS error
await supabase.from('qr_checkpoints').select();                             // []
await supabase.rpc('set_user_role', { target_user: (await supabase.auth.getUser()).data.user.id, new_role: 'admin' }); // error
// As a LECTURER: schedules only returns your own rows.
```
Logged out, `supabase.from('locations').select()` returns only rows with `is_accessible = true`.

## Remaining blockers
- Supabase credentials (`js/config.js`)
- Exported floor-plan images
- Route nodes, connections and measured distances
- Official room codes, staff directory and lecturer office locations
- Printed QR codes for phone testing over HTTPS