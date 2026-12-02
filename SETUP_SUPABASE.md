# Setup guide

## 1. Create the Supabase project
1. Go to supabase.com, create a project, and save the database password.
2. **Project Settings → API Keys**: copy the **Project URL** and the **Publishable key**
   (or the legacy *anon* key). Do **not** copy the service_role / secret key.
3. Paste both values into `js/config.js`.

## 2. Create the database
In **SQL Editor → New query**, run these in order:
1. `database/schema.sql` (only if not already run; it creates Levels 1–4)
2. `database/migrations/001_security_and_integrity.sql` (security fixes, safe to re-run)
3. `database/seeds/002_locations_from_pnp.sql` (all rooms from the official PnP)

## 3. Authentication settings
**Authentication → URL Configuration**
- Site URL: your Vercel address, e.g. `https://ftmk-wayfinder.vercel.app`
- Redirect URLs: add `http://127.0.0.1:5500/**` and `https://ftmk-wayfinder.vercel.app/**`

**Authentication → Providers → Email**: keep "Confirm email" ON for real use. You may turn it off temporarily for testing.

## 4. Create the first administrator
Admins are never created through the sign-up form.
1. Register normally in the app (`register.html`) and confirm the email.
2. In **SQL Editor** run:
   ```sql
   update public.profiles set role = 'admin' where email = 'your.email@example.com';
   ```
3. Log out and in again. You are redirected to `admin/dashboard.html`.

## 5. Lecturer accounts
Lecturers register like everyone else (they start as student). An admin verifies them
(e.g. official staff email) and sets the role to **Lecturer** in **Admin → Users & roles**.

## 6. Floor plans (official PnP)
1. Export each page of the FTMK PnP PDF as an image, without cropping:
   - with Poppler: `pdftoppm -png -r 150 FTMK_PnP.pdf assets/floors/level`
     (gives `level-1.png` … `level-4.png`), or
   - with Adobe Acrobat (Export → Image → PNG) or any PDF-to-PNG tool.
2. Put the files in `assets/floors/`.
3. Link them:
   ```sql
   update public.floors set plan_svg = 'assets/floors/level-1.png' where level_no = 1;
   update public.floors set plan_svg = 'assets/floors/level-2.png' where level_no = 2;
   update public.floors set plan_svg = 'assets/floors/level-3.png' where level_no = 3;
   update public.floors set plan_svg = 'assets/floors/level-4.png' where level_no = 4;
   ```
Node positions are stored on a 1308 × 925 grid laid over the image. **Do not replace an image
with a differently cropped version later**, or the nodes will no longer line up.

## 7. Build the route network (Admin pages, in this order)
1. **Route nodes**: choose a floor, turn on *Click map to add node*, and click along the corridors.
   Add a node at every junction, room entrance, staircase and lift. Give useful labels
   (e.g. "Block B staircase"); they appear in the directions.
2. **Route connections**: click two nodes to link them. Enter the **measured walking distance in metres**.
   For stairs or lifts, click the node on one floor, switch floor, then click the matching node.
3. **Locations**: edit each room and choose its entrance node (it must be on the same floor).
4. **QR checkpoints**: add one per printed QR position, link it to a node, then **Generate** a value.
5. **Staff directory**: import the official staff list (template CSV) with office locations.

Tip for a quick demo: complete Level 1 first (around 30–40 nodes and 2–3 QR checkpoints).

## 8. Run locally
1. Open the project folder in VS Code and install the **Live Server** extension.
2. Click **Go Live**, then open `http://127.0.0.1:5500/index.html`.
   ES modules do not work from `file://`, so always use Live Server.
3. The camera works on `127.0.0.1`/`localhost`. Phones on your Wi-Fi need HTTPS, so use Vercel (step 9).

## 9. Deploy to Vercel
1. Push the project to a GitHub repository (the `.gitignore` is included).
2. vercel.com → **Add New → Project** → import the repo.
   Framework preset: **Other**. Build command: *none*. Output directory: project root.
3. Deploy. Every push to the production branch (e.g. `main`) updates the live site;
   other branches create preview deployments.
4. Add the Vercel URL to Supabase redirect URLs (step 3).

## 10. Print the QR codes
Open **Admin → QR checkpoints on the deployed https:// site** (not localhost), click **QR**,
then **Print**. Each code opens `…/scan-qr.html?qr=VALUE`, so a phone's normal camera app works too.
Then test camera access on a real phone over HTTPS.