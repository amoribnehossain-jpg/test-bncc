# Password Change, Flight-Day Deletion, Isolated Dashboard — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cadet self-service password change (verified against current password), permanent flight-day deletion, and a new isolated admin dashboard folder — all writes flowing to Supabase through the Render backend.

**Architecture:** Two new routes in `server/server.js` (Express + `@supabase/supabase-js` service-role client; bcrypt salt rounds 10 via existing `BCRYPT_SALT_ROUNDS`). Small UI additions to `profile.html` and `admin.html`. A new self-contained folder `admin-dashboard/` that talks to the same Render API. Postgres `ON DELETE CASCADE` on `attendance.flight_day_id` (and `cadet_id`) means deleting a `flight_days` row also removes that day's attendance rows.

**Tech Stack:** Node/Express, bcrypt, JWT (`attachUser` non-blocking middleware, `verifyAdmin` guard), static HTML/CSS/JS frontend, Supabase Postgres, no new npm dependencies.

**Spec:** Short design approved in chat 2026-12-13 — cadet password change in profile (verify current pw); permanent flight-date removal in admin; new isolated dashboard folder for user inspection; explicitly NOT doing admin password-viewing or username fields.

## Global Constraints

- User directive: add/remove/edit nothing in the site beyond what these tasks specify.
- Task 5's dashboard lives ONLY in `admin-dashboard/`; the only approved change to main `admin.html` is Task 4's delete control.
- All DB writes stay in `server/server.js` (Render); frontends never touch Supabase directly.
- bcrypt salt rounds = 10 (`BCRYPT_SALT_ROUNDS`); reuse existing constants, don't hardcode new ones.
- New password policy: non-empty required, no minimum length, no complexity rules.
- Each task ends with a commit; commit messages end with:
  `Co-Authored-By: Claude Opus 4.5 <noreply@anthropic.com>`

## Review Focus

Failure modes the spec implies but no automated test can exercise (no test framework in this repo); each gets a manual verification step in its owning task:

- Missing/expired JWT hitting change-password → `attachUser` is non-blocking, so the route itself must check `req.user` and return 401, never throw.
- Wrong current password → 401 with a single generic message; never reveal which step failed.
- A cadet forging another cadet's `cadet_no` in the URL → route must reject when `req.params.cadet_no !== req.user.cadetNo` (403).
- Deleting the currently-selected flight day in admin.html → selection clears, attendance panel shows its empty state, no stale pill highlighted.
- `admin-dashboard/index.html` asset paths from a subfolder → must use `../config.js` and `../images/*` (root `config.js` defines `window.ENV`).
- Render cold start (first request slow) → UI fetch failures show the existing error/empty state, no crash.

---

### Task 1: `POST /api/cadets/:cadet_no/change-password` endpoint

**Files:**
- Modify: `server/server.js` (add route near the existing `PUT /api/cadets/:cadet_no`, ~line 611; register under `attachUser`)

**Interfaces:**
- Consumes: `attachUser` (sets `req.user = { id, cadetNo, name, is_admin }` or null), `supabase` service client, `bcrypt`, `BCRYPT_SALT_ROUNDS`.
- Produces: `POST /api/cadets/:cadet_no/change-password` — body `{ currentPassword, newPassword }`; responses: 400 `{ error: "New password required" }` (empty new pw), 401 `{ error: "Authentication required" }` (no valid `req.user`), 403 `{ error: "You can only change your own password" }` (param ≠ `req.user.cadetNo`), 404 `{ error: "Cadet not found" }`, 401 `{ error: "Current password is incorrect" }`, 200 `{ message: "Password updated" }`.

- [ ] **Step 1: Add the route to `server/server.js`**

  Flow: check `req.user` → 401; check `req.user.cadetNo === req.params.cadet_no` → 403; validate `newPassword` is a non-empty string → 400; fetch cadet `.from('cadets').select('password_hash').eq('cadet_no', req.params.cadet_no).single()` → 404 if null; `bcrypt.compare(currentPassword, password_hash)` → 401 if false; `bcrypt.hash(newPassword, BCRYPT_SALT_ROUNDS)`; update `password_hash` and `last_updated = new Date().toISOString()` `.eq('cadet_no', ...)`. Wrap in the same try/catch style as the PUT route.

- [ ] **Step 2: Syntax check**

  Run: `node --check server/server.js`
  Expected: no output, exit 0.

- [ ] **Step 3: Safe smoke test against the deployed API**

  Run (read-only path — nonexistent cadet, no mutation): `curl -s -X POST "https://bncc-s1ml.onrender.com/api/cadets/999999/change-password" -H "Content-Type: application/json" -d "{\"currentPassword\":\"x\",\"newPassword\":\"y\"}"`
  Expected: 404 `{"error":"Cadet not found"}` after this task ships (proves the route exists). Note: pre-deploy the API is still the old build, so run this step *after* the Render deploy of Task 1; if the user hasn't deployed yet, record it as the first check after deploy.

- [ ] **Step 4: Commit**

```bash
git add server/server.js
git commit -m "feat: add cadet self-service change-password endpoint

Co-Authored-By: Claude Opus 4.5 <noreply@anthropic.com>"
```

---

### Task 2: Change Password UI in `profile.html`

**Files:**
- Modify: `profile.html` (new card after the Personal Information `.cv-section`; JS near `loadProfile()`, ~line 815)

**Interfaces:**
- Consumes: Task 1's endpoint `POST /api/cadets/<cadetNo>/change-password`; existing `API_URL`, `authHeaders()`, and the logged-in cadet's `cadetNo` (same source `loadProfile` uses for the `/students/` fetch).
- Produces: none (leaf UI task).

- [ ] **Step 1: Add the card markup**

  A section styled like the existing `.cv-section` (reuse its classes; no new stylesheet file): heading "Change Password", three password inputs — Current password (`#curPw`), New password (`#newPw`), Confirm new password (`#confirmPw`) — and a `.btn.btn-primary` submit button. Message element for success/error (reuse the site's response styling).

- [ ] **Step 2: Add the submit handler**

  On submit: client-side check `newPw === confirmPw` (else show "New passwords do not match" and stop); POST to `API_URL + '/api/cadets/' + cadetNo + '/change-password'` with `authHeaders()` and JSON `{ currentPassword: curPw, newPassword: newPw }`. 200 → success message, clear all three fields. 401/403/400 → show the server's `error` text. catch (network) → "Server unavailable".

- [ ] **Step 3: Verify in browser (manual)**

  Open `profile.html` logged in as a cadet, change the password, log out, log back in with the new password, and confirm Manage-Page still loads. Also confirm wrong current password shows "Current password is incorrect".

- [ ] **Step 4: Commit**

```bash
git add profile.html
git commit -m "feat: add change-password section to cadet profile

Co-Authored-By: Claude Opus 4.5 <noreply@anthropic.com>"
```

---

### Task 3: `DELETE /api/flight-days/:id` endpoint

**Files:**
- Modify: `server/server.js` (add next to the existing flight-days routes, ~line 708-721)

**Interfaces:**
- Consumes: `verifyAdmin`, `supabase` service client. Cascade FKs in `supabase_schema_complete.sql` remove the day's `attendance` rows automatically.
- Produces: `DELETE /api/flight-days/:id` — 403 (non-admin, via `verifyAdmin`), 404 `{ error: "Flight day not found" }`, 200 `{ message: "Flight day deleted", deleted: true }`.

- [ ] **Step 1: Add the route**

  `app.delete('/api/flight-days/:id', verifyAdmin, ...)`: fetch the row `.from('flight_days').select('id, date').eq('id', req.params.id).maybeSingle()`; null → 404; else `.from('flight_days').delete().eq('id', req.params.id)`; respond with the date so the UI can confirm which day went.

- [ ] **Step 2: Syntax check**

  Run: `node --check server/server.js`
  Expected: exit 0.

- [ ] **Step 3: Safe smoke test (post-deploy)**

  Run: `curl -s -X DELETE "https://bncc-s1ml.onrender.com/api/flight-days/999999" -H "Authorization: Bearer <adminToken>"`
  Expected: 404 `{"error":"Flight day not found"}` — proves the route exists without deleting real data. (Skip with an explanation if no admin token is handy; Task 4's manual test covers it end-to-end.)

- [ ] **Step 4: Commit**

```bash
git add server/server.js
git commit -m "feat: add admin flight-day deletion endpoint

Co-Authored-By: Claude Opus 4.5 <noreply@anthropic.com>"
```

---

### Task 4: Flight-day delete control in `admin.html`

**Files:**
- Modify: `admin.html` (pill rendering in `loadFlightDays()`, ~line 1184-1203; new `deleteFlightDay(fdId)` function near `selectFlightDay`, ~line 1227; mobile CSS block ~line 155-276 if needed)

**Interfaces:**
- Consumes: Task 3's `DELETE /api/flight-days/:id`; existing `loadFlightDays()`, `loadAttendanceForDay()`, `loadSummary()`, `authHeaders()`, `fmtDate()`, `selectedFlightDay` state var.
- Produces: none (leaf UI task).

- [ ] **Step 1: Make each pill deletable**

  A pill is currently a `<button>`; a button inside a button is invalid. Wrap: render each pill as a `span.fd-pill-wrap` containing the existing `.fd-pill` button plus a small `.fd-pill-del` ✕ button calling `deleteFlightDay(fdId)`. Keep the pill's `data-fd`/active-class behavior intact; size the ✕ for the 768px mobile breakpoint so it stays tappable.

- [ ] **Step 2: Implement `deleteFlightDay(fdId)`**

  Fetch the day's date from `allFlightDays` cache or the pill label for the confirm text: `confirm("Permanently delete <date> and ALL of its attendance records? This cannot be undone.")` — on cancel, stop. DELETE with `authHeaders()`; 403 → show the admin error (session likely expired); 404 → "Day no longer exists"; success → if `selectedFlightDay === fdId`, reset the attendance panel to its empty state and set `selectedFlightDay = null`; then `loadFlightDays()` + `loadSummary()`; clear the pill row's active state.

- [ ] **Step 3: Verify in browser (manual, production-safe)**

  In the deployed admin page: add a scratch flight day, mark a few cadets for it, delete it via the ✕, confirm the day and its attendance rows are gone (reload the page; check the DB if in doubt). Also confirm canceling the dialog changes nothing.

- [ ] **Step 4: Commit**

```bash
git add admin.html
git commit -m "feat: add permanent flight-day delete control to admin panel

Co-Authored-By: Claude Opus 4.5 <noreply@anthropic.com>"
```

---

### Task 5: Isolated dashboard in `admin-dashboard/`

**Files:**
- Create: `admin-dashboard/index.html` (single self-contained page: inline CSS + JS, Font Awesome + Google Fonts CDN as the other pages use)

**Interfaces:**
- Consumes: `../config.js` (for `window.ENV.API_URL`), `../images/*` for hero/logo; API endpoints `GET /api/cadets`, `GET /api/flight-days`, `GET /api/attendance/flight-day/:id`, `POST /api/flight-days`, `DELETE /api/flight-days/:id` (Task 3).
- Produces: an inspectable standalone dashboard; **no changes to main `admin.html` or any other root file** (user inspects before anything is promoted).

- [ ] **Step 1: Scaffold the page**

  Copy the site's look: same font families, `:root` tokens read directly from current `admin.html`'s CSS (do not guess values), same hero-jets background treatment and dark overlay. Admin gate: read `localStorage` token the way `admin.html` does; if missing or not `is_admin`, show a "Admin login required" screen with a link to `../login.html`. All relative paths use `../` (subfolder).

- [ ] **Step 2: Dashboard sections (mobile-first)**

  1. **Overview cards:** total cadets, total flight days, and for the most recent day — present/absent/suspended counts.
  2. **Flight days:** list (newest first) with add-day input and a per-day ✕ delete (reusing Task 3/4's confirm pattern).
  3. **Attendance for selected day:** table reusing the `/api/attendance/flight-day/:id` shape the main admin page uses.
  4. **Cadet roster:** read-only table with a search box (no editing in this version).
  Mobile: single-column stack at `max-width: 768px` matching how main `admin.html` behaves there.

- [ ] **Step 3: Verify locally, no deploy needed**

  Serve the folder (e.g. `npx serve .` from the project root) and open `admin-dashboard/index.html` at desktop and 375px width. CORS is permissive, so it reads the live API. Confirm all four sections render, delete works, and nothing under `admin.html` at the root was touched (`git status` shows only new-folder + root-file diff is empty for admin.html).

- [ ] **Step 4: Commit**

```bash
git add admin-dashboard/
git commit -m "feat: add isolated admin dashboard for inspection

Co-Authored-By: Claude Opus 4.5 <noreply@anthropic.com>"
```

---

## Out of scope (explicit)

- No password-viewing UI anywhere; no username field or edits (user dropped both).
- No schema migration: cascade FKs already exist.
- Task 5 stays in `admin-dashboard/` until the user inspects it and approves promotion to the main admin page.
