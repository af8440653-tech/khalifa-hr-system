# Khalifa HR — Project Master Reference
Last maintained: 2026-12-02
Repository: https://github.com/af8440653-tech/khalifa-hr-system
Branch: main
Live app: https://af8440653-tech.github.io/khalifa-hr-system/
Employee portal: https://af8440653-tech.github.io/khalifa-hr-system/employee.html
Supabase project: bhziigtzxgusicauqqkn
Current release target: 20261202-33

## Non-negotiable project rules
- Keep the existing free architecture: GitHub Pages + GitHub Actions + Supabase Free.
- Do not add paid services, subscriptions, paid APIs, or external infrastructure without explicit approval.
- Preserve existing employee records, attendance, loans, permissions, notifications, avatars, authentication, and all working UI/flows.
- Make narrow, reversible edits. Fetch the current file and SHA before every GitHub update.
- Never put Supabase service-role keys, VAPID private keys, webhook secrets, or other secrets in frontend files or this repository.
- Do not rewrite/minify the whole app to save conversational context. Keep source files intact; use this reference as the compact map.

## Architecture map
- `index.html`: main manager/employee application shell and asset version references.
- `app.js`: main application logic, roles, dashboard, employee office, attendance, loans, permissions, notifications, push enable/restore, realtime updates.
- `employee.html`: standalone employee portal with login, employee data, realtime notifications, and push enable/restore.
- `styles.css`: visual styling.
- `sw.js`: PWA service worker, cache lifecycle, offline shell, background Push display, notification click routing.
- `update.js`: checks `version.json`, activates new service worker and prompts for update.
- `version.json`: published app version.
- `supabase-config.js`: public Supabase URL/anon key only; never put privileged secrets here.
- `supabase/functions/send-web-push/index.ts`: authenticated device initialization and server-side Web Push delivery.
- `supabase/migrations/`: database schema/functions/triggers history. Existing applied migrations must not be rewritten or removed.

## Notification system — current intended behavior
- Notifications are stored in `public.notifications` and tied to `employees.id`.
- Device subscriptions are stored in `public.push_subscriptions`.
- Users grant browser notification permission once per browser/device. Permission is controlled by the OS/browser; the app cannot override a user revoking it.
- On later login, `app.js` / `employee.html` restore or recreate the Push subscription when permission is already granted.
- Database trigger function `private.dispatch_employee_web_push()` sends all notification kinds for active `employee`, `admin`, and `hussein` accounts to `send-web-push`.
- Edge Function validates the internal webhook secret, active account and allowed role; sends the stored notification title/body; removes expired endpoints (404/410).
- Push click routes managers/Hussein to `notificationsList`, employees to `employeeOfficeNotifications`.
- The in-page realtime notification path also displays title and body.

## Notification-related database change already applied
Migration: `20261202030000_khalifa_push_all_notification_kinds.sql`
Purpose: dispatch every inserted notification kind, not only selected loan/permission kinds.
It uses the Vault secret `khalifa_webpush_webhook_secret`; do not reveal or copy its value.
VAPID public/private keys and webhook secret are held in Supabase Vault, not frontend source.

## Current change in release 20261202-30
Scope: make the actual background Push event reliably display the notification body text on the employee device when the page is closed.
- `sw.js`: Push handler now reads JSON payloads and plain-text payloads safely; accepts body/message/text fields and nested notification payloads; passes the actual text into `showNotification`; sets Arabic direction/language and keeps click URL/tag.
- `index.html`, `employee.html`, `version.json`: release/cache version bumped to `20261202-30` so devices fetch the updated worker and page.
- No employee records, database rows, credentials, business rules, or unrelated UI were changed for this fix.
- The server already sends `notification.body`; the fix is in reliable service-worker payload parsing and display.

## Known limitations / items not to claim as complete
- A real device/background Push test is still required to confirm Android/browser behavior. A successful GitHub deployment is not proof of end-to-end delivery.
- Every separate browser/device must be subscribed once. Hussein currently needs his own device subscription if not already enrolled.
- Automatic Push announcing every new software release is not yet connected to the deploy workflow.
- Older Supabase advisor/security warnings were observed previously and were not changed in this notification task. Do not claim they are fixed.
- Browser notification display/preview length is ultimately controlled by the operating system; long bodies may be visually truncated by Android even though the full text is passed to the notification API.

## Safe test procedure
1. Open the employee portal on Chrome on the employee's phone and sign in.
2. Enable notifications once and allow the browser permission.
3. Confirm the UI says notifications are enabled.
4. Close the page completely; do not merely leave it in the foreground.
5. From the manager app, create a test notification for that employee with a distinctive title and body.
6. Confirm the phone notification shows both title and body before opening the app.
7. Tap it and confirm it opens the employee notifications section.
8. Repeat for Hussein and each employee device. Record actual results; do not infer success from server logs alone.

## Future change protocol
- Before editing, inspect this file and fetch the exact current source file(s) from branch `main`.
- Change only the requested behavior; preserve IDs, data contracts, Supabase schema, routes, and unrelated UI.
- If database schema/functions change, add a new migration; never edit an already-applied migration.
- If the service worker changes, increment the release/cache version consistently in `sw.js`, `index.html`, `employee.html`, and `version.json`.
- Deploy Edge Functions only when their source changes; keep `supabase/functions/` source synchronized with the deployed code.
- Verify the GitHub Actions run and re-fetch changed files after deployment.
- For any claimed Push fix, distinguish source/deployment checks from a real closed-page device test.

## Recent preserved feature areas
- Manager and employee role-specific workspaces.
- Employee profiles and avatar upload/display.
- Attendance with work-location validation and Cairo-time rules.
- Loan and deduction records, requests, approvals/rejections.
- Permission requests and status tracking.
- Realtime presence/online employee status.
- Persistent browser Push permission/subscription restoration.
- Notification list with read/delete actions and correct deep links.
- PWA cache/offline shell and version-aware update prompt.


## Release 20261202-31 — notification routing and RPC hardening
- Background notification click targets are now constrained by the Service Worker to the same origin and within its registered app path; arbitrary external notification URLs fall back to the app root.
- Employee Push notifications now target the employee portal `employee.html`; manager/Hussein notifications target the main app. Each notification carries a fragment anchor for its matching notification card, so it opens the specific notification rather than a generic or unrelated page.
- Employee portal realtime notifications use the same employee-portal route. Notification cards expose matching fragment IDs.
- Service Worker cache/build version is `20261202-31`; the employee-page refresh cache-buster is aligned to the same version.
- Supabase migration `20261202050000_khalifa_revoke_anon_employee_rpcs.sql` revokes anonymous execution of `employee_check_in` and `record_employee_portal_login` while preserving authenticated execution. Permission checks were queried after applying it.
- Remaining security findings at this review: leaked-password protection is disabled; three SECURITY DEFINER functions remain executable by authenticated users (two also had anon execute, now revoked for those two); `pg_net` remains in public schema. Review these deliberately before altering permissions because attendance/login/avatar workflows depend on some RPCs. All 11 current public base tables were confirmed RLS-enabled; internal `scheduled_notification_log` and `work_location_settings` intentionally have no user-facing policies.
- No claim of a WAF/firewall or complete protection: GitHub Pages is static hosting and does not provide configurable server firewall rules. See future hardening work below.


## Release 20261202-32 — leave requests and approval workflow
- Employee request UI is renamed to `طلب إجازة` / `طلبات الإجازة` in the main app and standalone employee portal.
- New leave form uses two required weekday selectors (من يوم / إلى يوم) plus a required reason.
- Existing `permissions` table and all historical records are retained. Legacy `permission_date`, `from_time`, and `to_time` remain for old records but are nullable; new `from_day` and `to_day` carry weekday ranges with validation constraints.
- Migration `20261202053000_khalifa_leave_requests_weekday_range_and_review.sql` updates request notifications to include `request_id` and sends employee decision notifications.
- RPC `public.manager_decide_permission(uuid,text,uuid)` checks manager/Hussein role, locks pending requests, applies approve/reject once, and removes the manager's matching request notification. Execute is granted to authenticated and revoked from anon/public.
- A BEFORE UPDATE trigger prevents changing request details during review and only permits pending-to-approved/rejected transitions by a manager.
- Manager notification cards now show approve/reject actions for leave requests, using the RPC rather than direct table updates.
- Historical leave rows render with their original date/time fields; new rows render weekday ranges. No rows were deleted.


## Release 20261202-33 — dedicated leave-notification relation
- Notifications now use a dedicated nullable `permission_request_id` FK for leave requests; the existing `request_id` foreign key remains dedicated to loans and is not repurposed.
- Migration `20261202060000_khalifa_permission_notification_reference.sql` updates the request trigger and decision RPC accordingly.
- Verified the full insert → manager decision → status update path inside a rolled-back SQL transaction: a temporary leave request reached `approved` through the manager RPC; the transaction was rolled back so no test record or notification was retained.
- Manager notification UI now matches leave notification rows by `permission_request_id`, while loan notifications continue matching by `request_id`.


## Notification preview verification — 2026-12-02
- Reviewed the live source in release 20261202-33: `supabase/functions/send-web-push/index.ts` sends the stored notification title and body; `sw.js` parses JSON/plain-text payloads and passes the body to `showNotification` with `visibility: 'public'`.
- The foreground notification paths in `app.js` and `employee.html` also pass the actual `notifications.body` value to the Service Worker notification API. No frontend path intentionally replaces the notification body with a “content hidden” message.
- Android can still hide notification previews through lock-screen/privacy settings. Web code cannot override the device owner's privacy choice. On Android, enable “Show sensitive content” / “Show all notification content” for lock-screen notifications, and ensure Chrome (or the installed Khalifa HR web app, if listed separately) is allowed to show notification content. Exact labels vary by Android version and device manufacturer.
- The app source is confirmed to pass the text; a real-device test is still required to confirm how Android renders it. Do not claim that the OS privacy setting has been changed remotely or that the preview issue is solved until verified on the phone.

## Explicit publication gate — effective 2026-12-02
- GitHub Pages deployment is now gated in `.github/workflows/deploy.yml`.
- Ordinary commits to `main` update the repository source but do NOT deploy to the live Pages site.
- A live deployment happens only when the final release commit message includes the exact marker `[publish]`, or when the workflow is explicitly manually dispatched.
- Workflow validation remains in place before deployment. For multi-file staged updates, make all requested source/documentation commits first, then make the final release commit with `[publish]`; that commit deploys the complete branch state and the existing `update.js` version prompt notifies Hussein/employees when the published `version.json` is incremented.
- Do not increment the public app version or publish while preparing changes. Preserve the current live version `20261202-33` until the user explicitly says: “ارسلي آخر تحديث”.
- When the user gives that exact approval, review the complete staged diff, bump version/cache references consistently if app assets changed, validate, then create the final `[publish]` commit and verify the Pages workflow succeeds. If the user has not approved, do not create a `[publish]` commit.
- This gate applies to all future changes, including manager/Hussein pages and employee pages. Do not redesign, alter, or publish either interface unless the user explicitly requests that specific change and later approves the final update.


## Staged candidate — employee office, attendance, and manager dashboard (2026-12-02)
- Staged source-only changes on `main`; these commits have not been published to GitHub Pages. Live release remains `20261202-33`.
- `index.html`: employee office shortcut strip now contains exactly three side-by-side actions: attendance/checkout, loan request, and leave request. The shortcut targets scroll to the corresponding in-page section. Loan and leave panels have stable IDs. The manager dashboard's two requested cards (`متابعة الفريق` and `اختصارات سريعة`) were removed; command bar, staff count, Razan, notifications, profile, and all other dashboard elements remain.
- `styles.css`: compact three-column shortcut styling and independently scrollable loan/leave history boxes; all other existing styles retained.
- `app.js`: attendance window presentation changed to 10:00–15:00 Cairo time; check-in still requires fresh high-accuracy geolocation and server-side `employee_check_in`; out-of-radius errors show the requested “سجّل حضور من مكان العمل” message. Checkout now calls the planned server RPC `employee_check_out` so the database records server press time. Attendance views and Hussein's employee weekly sheet now show status and notes. Manager inbox filters request notifications against still-pending requests, in addition to existing decision RPC deletion.
- `employee.html`: standalone employee portal attendance window and checkout action were aligned with the same 10:00–15:00 rules and planned server checkout RPC; attendance notes/status are displayed when present.
- `index.html` employee weekly sheet and attendance table include notes/status columns. No employee data or existing attendance rows have been modified.
- GitHub Actions was split into `validate` and gated `deploy`: every staged commit runs JS/file validation, while Pages deployment remains skipped unless a final commit message contains `[publish]` or workflow is manually dispatched. Latest validation run `46813110787` passed; `deploy` was skipped. This is not a production deployment.
- The staged frontend now expects the future database migration to add `attendance_status`, `notes`, and the authenticated `employee_check_out()` RPC, and to update `employee_check_in()` to 10:00–15:00. No Supabase migration has been applied for these new attendance changes yet; do not publish the frontend until the migration is prepared, applied, and verified.
- Weekly work calendar confirmed by the user on 2026-12-02: Friday is the company's weekly day off; all other days (Saturday, Sunday, Monday, Tuesday, Wednesday, Thursday) are workdays. Use ISO weekday values `work_days = ARRAY[1,2,3,4,6,7]` (1=Monday, 5=Friday, 7=Sunday). Automatic 15:00 late rows and 17:00 absence processing must skip Friday completely. Do not infer any additional holidays; only the confirmed weekly Friday rest day is encoded unless the user later supplies official holidays.
- Intended attendance rules after the migration is approved: geolocated check-in from 10:00 until 15:00; after 15:00 a scheduled server process records a 15:00 check-in placeholder and `يوم تأخير` for active employees who have no check-in, on confirmed workdays only; if no checkout exists at the configured workday end (currently 17:00), mark the row `غياب` with a note. The checkout button remains available until pressed; checkout is server-timestamped and updates the status accordingly. Do not apply retroactively to historical rows.
- Push source review: the database dispatch trigger forwards the actual `notifications.title` and `notifications.body` to the Edge Function; the Edge Function sends both fields, and the Service Worker passes the body to the OS notification API. Android lock-screen preview visibility remains a device/browser privacy setting; no code can override a user's OS-level hidden-content preference. Real-device employee test remains required.


## Staged change — Friday attendance closure (2026-12-02)
- User requested employee check-in and check-out controls be disabled every Friday, based on the `Africa/Cairo` calendar day, in both the main employee workspace and standalone employee portal.
- On Friday, attendance action buttons are disabled and check-in button is labelled `إجازة أسبوعية`. The employee sees a separate dismissible notice reading `النهارده الجمعة يا غبي`.
- The notice is shown once per employee per Friday per browser/device. Tapping it dismisses it and stores that dismissal for the date; it does not return on refresh or relogin that Friday. A new Friday gets a new notice.
- Both check-in and check-out handlers guard against Friday in addition to disabling the UI. Weekday behavior remains unchanged.
- The standalone portal's attendance-hours description is also aligned to 10:00 AM–3:00 PM Cairo time and explicitly states Friday is the weekly rest day.
- Source-only staging on `main`; do not publish or change `version.json` until the user explicitly says `ارسلي آخر تحديث`.


## Staged change — Hussein leave inbox cleanup, reminder, avatars, and employee notifications (2026-12-02)
- No public release/version bump. Live Pages version remains `20261202-33`.
- Hussein's leave-request inbox now recognizes legacy request notifications without `permission_request_id`, matching employee name and legacy date/day range. Migration `20261202070000_khalifa_cleanup_legacy_leave_notifications.sql` removes all manager-side notification rows tied to a request after approval or rejection, including matching legacy duplicates. Migration is staged only and has not been applied to Supabase.
- Replaced the old reminder in both employee entry points with the same timed modal: heading `صلي على النبي`, subtext `اهتموا شوية بالبرنامج`; Cairo font weight and gold/navy styling updated while preserving its existing display/close behavior.
- Employee avatar uploads in both employee interfaces now resize to a maximum 1600px edge and JPEG-compress before upload, removing the old 5MB source-file rejection while staying within the current `employee-avatars` bucket limit of 5MB. Existing one-time avatar rule and avatar RPC remain unchanged.
- Account/device audit: all 9/9 active employee records have linked Auth accounts; 7/9 have recorded portal logins; 7/9 have at least one Push device subscription (9 subscriptions total). Two active employee accounts currently have no Push device subscription. Login restores Push automatically when browser notification permission is already granted; employees without a subscription must allow notifications once on their own device. No credentials or employee rows were changed.
- The database notification dispatcher already covers every inserted notification kind for active employee/admin/Hussein roles. Existing automatic subscription restoration remains enabled in both employee entry points. No notification rows were changed.


## Staged change — employee push activation recovery (2026-12-02)
- Confirmed the 9 active employee records have Auth-linked accounts. Seven have recorded portal logins and seven have at least one Push subscription (9 device subscriptions total). Ahmed Gamil has a recorded login but no Push device subscription; Kazem has neither a recorded portal login nor a Push device subscription.
- Root cause is device/browser opt-in and subscription, not missing employee accounts or missing notification dispatch. The browser requires each employee to grant notification permission; the app cannot silently enable notifications on a device.
- Updated both employee interfaces to show a prominent device-specific activation action when permission is still default, clear browser-settings instructions when permission is denied, and a retry action when subscription persistence fails. Once permission is granted, the app automatically restores/upserts the current device subscription on login and after refresh; successful devices show a persistent active state. The button remains available for a retry after the user changes site permission settings.
- Added a test OS notification immediately after explicit opt-in, so the employee can verify that the device accepted the subscription. No employee credentials, user rows, notification rows, or push subscriptions were changed by this source update.
- This is a staged code change only. No release version bump, no Pages publication, and no Supabase migration application. The two employees still need to open their employee account on the actual device and tap the activation button (and allow notifications in Android/browser settings if previously denied).


## Release 20261202-34 — Razan workday reminders and update delivery
- Published release candidate includes all previously staged employee-office, Friday attendance closure, avatar compression, leave-notification cleanup, and Push activation recovery changes; existing records and credentials are preserved.
- Updated the server-side scheduled notification dispatcher used by the existing active pg_cron job (every 30 minutes). It sends Cairo-time reminders at 12:00, 13:00, 14:00, and 14:30, then motivational messages at 15:00, 18:00, 21:00, and 00:00.
- Every scheduled message is idempotent per employee/date/code through `scheduled_notification_log`. The dispatcher skips Friday and skips an employee after a checkout has been recorded for the current workday; the midnight message checks the preceding workday's checkout.
- Scheduled messages are inserted into `public.notifications`, so the existing database Web Push dispatcher sends them to enrolled employee devices. Devices still require browser notification permission and a saved Push subscription.
- Added source migration `khalifa_razan_workday_and_motivation_notifications` to document the dispatcher change.
- Applied attendance compatibility migration: `attendance_status` and `notes` columns, geolocated check-in window 10:00–15:00 Cairo time with Friday guard, and authenticated `employee_check_out()` server-timestamp RPC. Existing work settings retain 14:00 start and 17:00 end. Historical attendance rows were not rewritten.
- Applied the previously staged legacy leave-notification cleanup function update.
- Release version and service-worker cache are now `20261202-34`. On opening the app, the existing updater checks the published page and version; if a newer release is available, it displays the `تحديث جديد متاح · تحديث البرنامج` button. Tapping it activates the new service worker, clears older app-shell caches, and reloads the current page.
- The existing `khalifa-scheduled-notifications` pg_cron job remains active on its 30-minute schedule; no duplicate cron job was created.
- Actual device delivery still depends on each employee/Hussein having granted notification permission and an active Push subscription. A real-device notification test is required after deployment.

- Update prompt behavior hardening: the updater now checks/registers the service worker on page open and shows the existing update button when a new worker is waiting. The new worker no longer skips the user confirmation automatically; pressing the button activates it and reloads the app.


## Staged change — XO persistent wins and player/spectator routing (2026-12-10)
- Reviewed `games/xo.html` and the applied XO database functions/migrations. Existing round continuation was present, but the page only showed a per-round local score and did not persist each employee's wins.
- Updated the game page to show each employee's saved win total and refresh it after a completed win.
- The live-games list now contains only matches available for third-party spectators. A player is routed directly into their own active match and is not shown a watch button for that match.
- Realtime/polling refresh now switches the inviter into the newly accepted match even if another spectator view was previously open. Accepting the invite opens the shared game immediately for the invited employee.
- Added invitation safeguards against inviting while already playing, and staged secure win accounting in `xo_player_stats`; the winning move increments exactly once in the same database transaction as the game result.
- Automatic next-round continuation remains idempotent through `next_game_id`; database move authorization still rejects any non-player, including spectators.
- Source-only staging: no version bump, no publication, and no Supabase migration application yet. Apply `20261210120000_khalifa_xo_persistent_wins_and_player_routing.sql` before releasing the updated page.


## Release 2026-12-10 — V1.6.3 XO persistent wins, shared timer, and automatic exit
- Applied Supabase migrations `khalifa_xo_persistent_wins_and_player_routing` and `khalifa_xo_shared_timer_and_auto_exit` to project `bhziigtzxgusicauqqkn`.
- Persistent employee win totals are stored in `public.xo_player_stats`; the authenticated profile and both scoreboard player labels read the database totals. Winning move and counter increment commit atomically.
- Added a server-timestamped shared match start time, carried through each automatic next round. Both players and spectators see the same elapsed match duration.
- Added authenticated player heartbeats and an explicit leave RPC. A player leaving the game page sends a best-effort leave request; the other player's heartbeat detects a disconnected opponent after 60 seconds and closes the match. A manual `إنهاء المباراة والخروج` action closes it immediately. Spectators cannot ping, move, or close a match.
- Added automatic stale-match cleanup when the live-games list is loaded. Closed matches are removed from the live spectator list.
- The XO page's inline JavaScript is now validated in the GitHub Pages deployment workflow. No changes were made to employee attendance, employee login/Gmail, Hussein B1, or the employee V1 page.
- Release cache/version updated to V1.6.3. Publish is gated by the `[publish]` commit marker; the next release commit will trigger the Pages deployment workflow.


## Release 2026-12-10 — V1.6.4 Razan notification expiry and game launcher
- Employee-facing device notifications use the Khalifa company logo as icon, badge, and image; push payloads include the database creation timestamp so stale Razan notifications can be recognized.
- Razan scheduled notifications (titles beginning `رزان:` and `رسالة تحفيزية من رزان`) are removed from the employee notification history after 24 hours. A Supabase cron job runs every 30 minutes and deletes only those Razan notification rows older than 24 hours; other management/request notifications are not affected.
- The service worker closes expired Razan notifications when it activates, receives a push, or receives the cleanup message from the employee office. Exact-time removal while Android/browser is fully asleep is not guaranteed by the platform.
- The final attendance panel in `مكتبي` now shows only today's attendance row; historical attendance records remain available in the employee attendance sheet and database.
- The employee game room now opens with a dedicated XO launch button and a disabled `انتظر لعبة ليدو` placeholder. XO opens the existing game page; Ludo is visual-only and has no game implementation yet.
- No employee credentials, attendance records, Hussein B1 page, or XO database/game rules were changed.

- GitHub Actions validation passed for V1.6.4 before publication. Supabase migration `khalifa_razan_notification_expiry_24h` is applied; the active cron job `khalifa-expire-razan-notifications` runs every 30 minutes. Initial cleanup removed 378 expired Razan notifications; verification found zero expired Razan rows remaining. `send-web-push` Edge Function deployed as version 7 with `created_at` included in push payloads.


## Release 2026-12-10 — V1.6.5 Sayed Gmail confirmation restart
- Diagnosed Sayed's existing employee record and Google identity: the employee account remains active and the Gmail-link flow is pending confirmation. No duplicate account was created and no employee record, password, or attendance data was deleted.
- Improved the Gmail confirmation screen to show the masked destination email returned by `finalize-employee-google-link`, focus the code field, and clearly state the 10-minute validity.
- Updated the resend action to explicitly restart the pending confirmation by requesting a fresh code (`action: set_email`), clear the old entered code, show the masked destination, and focus the six-digit input. Only the newest code is valid.
- Added Android-friendly one-time-code autocomplete, numeric input mode, LTR formatting, and a centered six-digit code field.
- Scope: employee Gmail confirmation UI and cache version only. No changes to Hussein B1, employee roster, attendance, payroll, or other employee credentials.

- V1.6.5 application JavaScript validation is expected to run in GitHub Actions; publication is explicitly triggered by the release commit tagged `[publish]`.

## Release 2026-12-14 — V1.10.9 employee welcome, avatar placement, and Ludo visual skin
- Extended the employee New Year 2027 welcome overlay to 13 seconds with a cool sky-blue 3D presentation, falling snow layers, a realistic Santa portrait, and the existing soft female English voice playback with a manual replay control.
- Moved the employee avatar upload control into the account identity area beside the logout action. The employee's circular photo and name now appear together there; the duplicate photo/name greeting card inside the personal office is hidden while its existing upload behavior remains available.
- Changed Ahmed Gamil's employee-facing role label to رئيس مجلس الإدارة only for the matching Ahmed Gamil account; other employee titles remain unchanged.
- Applied the supplied Ludo reference's royal-blue/gold visual direction to the existing Ludo game page. Kept the current multiplayer invitations, accept/decline flow, voice connection, music, sound effects, and game logic intact.
- Employee release cache/version bumped to V1.10.9. No employee records, passwords, attendance rows, or Hussein B1 files were changed.
