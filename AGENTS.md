> **Docs hub:** read [`C:/Coding Projects/secureworks-docs/CLAUDE.md`](C:/Coding Projects/secureworks-docs/CLAUDE.md) first for the where-to-look table + canonical-source decision tree. **Live operational data** (jobs, invoices, contacts, POs) → Supabase `kevgrhcjxspbxgovpmfl`, never the wiki. **Historical/archived docs** (anything under `_archive/`, `strategy/dreaming/`, or carrying a "HISTORICAL SNAPSHOT" banner) are not current canon — cross-check `strategy/master-plan.md` v1.1 (2026-04-17) before acting on anything older than 2026-04.

---

# Claude Code Instructions — ops-dashboard / SecureSuite

## Bug Tracking

When Shaun says **"new bug"**, **"log a bug"**, **"add a bug"**, **"found a bug"**, or any similar phrase:
1. Ask for (or infer from context) the bug description and where it lives
2. Add it as a new row to the bug list in `C:\Users\shaun\.claude\projects\C--Coding-Projects-ops-dashboard\memory\bugs.md`
3. Confirm it's been logged with the bug number

When Shaun asks for the **bug list**, **"what bugs do we have"**, **"show me bugs"**, or similar:
1. Read `C:\Users\shaun\.claude\projects\C--Coding-Projects-ops-dashboard\memory\bugs.md`
2. Present the full table clearly, grouped by status (Open → In Progress → Fixed)

## Trunk Worktree (Do Not Work Here)

This directory (`/Users/marninstobbe/Projects/securedash`) is the trunk worktree. It must always be on `main` and clean. A pre-commit hook will refuse commits here.

For any work, create a named worktree:
- Via `gstack` (preferred): see `gstack` docs.
- Via raw git: `git worktree add ../securedash-<feature-name> -b <branch-name>`.

Why: previously, deploys from stale base worktrees caused production breakage. See `secureworks-docs/architecture/deploy-lane.md`.

> **Note:** This repo does not yet use Husky. The trunk guard is installed as a `.git/hooks/pre-commit` (per-clone, not tracked by git). Adopting Husky would make this hook portable across clones — tracked as a recommended follow-up.

## Testing

Trade App and Ops Dash changes are guarded by a Playwright E2E suite that runs on every pull request (`.github/workflows/trade-app-e2e.yml`). Run it locally with `npm ci && npx playwright install chromium && npm run test:e2e`. Changing `trade.html` or `ops.html` markup or element IDs can break these specs. The suite also carries `tests/e2e/cal-workdays.spec.js` — a pure-node spec that extracts the code between `// <calendar-ops-core>` and `// </calendar-ops-core>` in `ops.html` and asserts against the REAL shipped functions, so renaming or moving those sentinels breaks CI. See `README-tests.md` for the covered flows and the copyable-template details.

Any fixture whose app logic compares a date against "now"/"this week" (e.g. trade.html's weekly-invoice week matching) will date-rot if the fixture's dates are hard-coded absolute strings — it passes until the real week moves past them, then fails identically on every branch with no code change. Derive such dates at test-run time from `perthDate()`/`perthWeekMonday()`/`addIsoDays()` in `tests/helpers/feed-stub.js` (already used this way throughout `tests/fixtures/test.js`), not literals. This bit `tests/e2e/trade-complete-to-invoice.spec.js`'s per-metre scenario in 2026-09: its hard-coded work-order week no longer matched the dynamically-dated `weeklyInvoiceWorkOrders` fixture in `tests/fixtures/test.js` once the real week moved on.

## Ops Dash tab set (`ops.html`)

Captain 2026-10-06: the nav is Calendar, Jobs, Financials, Dispatch, Sales. A
fresh open of the plain address lands on Jobs. Every tab switch writes the tab
into the address bar, so a refresh, a restored browser tab or a bookmark stays on
the tab it names. Today, Inbox (AI annotations) and Approvals are hidden on the
front end only, and Materials became Dispatch; their views, loaders and ops-api
actions stay. `OPS_HIDDEN_VIEWS` / `opsVisibleView` (search `// <ops-tab-set>`)
send every route into a hidden view to Jobs; Finance Health only lost its
sub-tab button, and the old Job P&L panel is replaced by the owner-only Job
profit sub-tab (`// <job-profit>`). Bill Reconciliation (the `materials_recon_*` queue)
moved from Materials to its own Financials sub-tab, and Supplier Price Updates
(`pending_prices`) to the top of Financials > Purchase Orders. Approvals is still the hidden
inline host of the make-safe review cockpit, so keep its DOM. Dispatch's top
section is the real Dispatch view of any job (`modules/ops-dispatch.js`, rebuilt
as Dispatch v2 in Oct 2026: job list with Active beside Archive in folding
pipeline-stage sections, job header with the real pipeline (or Repairs) stage
rail and the Arrival line, Scope and notes with the v1 Working out and sketch
pad, Materials (the Draft list, supplier boxes and held order emails), one
Emails panel (the v2 order emails read only, and the supplier replies) with the
Unmatched supplier emails tray, Deliveries and install (the v1 Deliveries table
for purchase orders, the email-ordered boxes read only, then the install row),
and the right panel of Sources, Context story and Messages; none of the job
sections below Scope and notes is drawn on a make-safe). It reads
`pipeline&dispatch=1&board=v2` (Active and Archive), `dispatch_arrival`,
`dispatch_v2_replies`, `dispatch_v2_materials` and the v1 `dispatch_materials`
(kept for the pad, Deliveries and old purchase orders) once per job open, `dispatch_v2_replies_unmatched` for the tray,
`dispatch_v2_supplier_search` as a person types in Add supplier,
`dispatch_v2_photo_url` when a photo is opened, `dispatch_order_pdf` when an
old order's PDF is opened, `job_detail` (once per job
open; the panel reuses it, never a second call) and `job_notes`; the panel
reads `job_story`, ghl-proxy `get_conversation` and `get_job_conversation` only
when their tab is first shown.
The classic job page Overview shows that job's Dispatch stage (`// <job-dispatch-stage>`,
`OpsDispatch.stageForJob` / `stageCardHtml` / `openJob`): accepted work only, one
`pipeline&dispatch=1&board=v2&view=active&search=<job number>` read per job open
(then `view=archive` only when Active does not list it; cached a minute, through
the same `rowsFromBoard` checks), drawing the real pipeline (or Repairs) stage
as the header rail does, and a failed read says so. Its writes are `add_note` (always
`visibility: 'internal_only'`), a pressed `send_sms` from `+61489267771` (after
"Text this to the client?"), the rail's `update_job_status` (compare-and-set
on `expected_statuses`, `source 'dispatch'`) or `update_repair_stage` (each
after a confirm line; never `set_dispatch_stage` or
`set_dispatch_install_confirmed`), `set_dispatch_next_step`, the six
`dispatch_v2_replies_*` / `dispatch_v2_suggestion_*` presses, and the Materials
writes in secureworks-backend's supplier order emails contract, each on a
person's edit or press and compare-and-set on `expected_updated_at`:
`dispatch_v2_save_line`, `_move_line`, `_delete_line`, `_suggest_draft`,
`_add_supplier`, `_remove_supplier`, `_set_main_supplier`, `_upload_photo`,
`_move_photo`, `_delete_photo`, `_make_email`, `_save_email`, `_discard_email`
and `_send_email`, plus the kept v1 writes `dispatch_materials_save_workings`
(the pad) and `dispatch_delivery_set_expected`, `_set_confirmed` and
`_mark_sighted` (the Deliveries table). A supplier order email goes only from
the "Send this order to <Supplier>?" confirm in Materials, from
admin@secureworkswa.com.au; a TEST copy to admin@ (marked TEST ONLY, its own
confirm) is optional and Send now is open without one (Shaun's ruling, 23 Oct);
the Emails panel only shows order emails and has no send button; a send
whose outcome is unknown is offered again only with `confirm_resend`, and one
the back end says was not recorded is never offered again in that session. A
supplier with no approved order email is shown but cannot be sent to. Sent
lines are locked. One box holds one open email. The screen never writes a
supplier email into `suppliers.email`, never writes to Xero and never calls
`create_po`, `email_po`, `push_po_to_xero`, `send-po-email`, the v1 line,
supplier and order writes (`dispatch_materials_*` other than save_workings,
`dispatch_order_*` other than the PDF read) or `dispatch_order_emails`. Sources
lists quotes and invoices, then (read only, only on a job that has some) the
old purchase orders. A quote with no stored PDF is never
opened through `send-quote/view`, which records a client view. A failed read
never renders as empty. Below it, `#dispatchPurchaseOrders` is the LIVE
purchase order board that was the Materials view (`loadMaterials`, the only
front end for Delete PO, Invoice Rcvd and Mark Paid), loaded when Dispatch
opens; an order made in Dispatch has no Email, Approve & Send or Push to Xero
there. Guards: `tests/e2e/ops-tab-set.spec.js`,
`tests/e2e/ops-dispatch-panel.spec.js`, `tests/e2e/ops-dispatch-v2.spec.js`,
`tests/e2e/ops-dispatch-v2-materials.spec.js`,
`tests/e2e/ops-dispatch-v2-restored.spec.js`.
The v1 / v2 switch (`<dispatch-version>` in ops.html, Shaun 26 Oct 2026): v2 is the
default; `?dispatch_version=v1` in the address loads the kept v1 screen
(`modules/ops-dispatch-v1.js` and `.css`, frozen copies of main at d0b6419)
instead, remembered per browser in localStorage `sw_dispatch_version`, and the v1
screen's "Switch to v2" comes back. Only one of the two files is ever loaded. Never
build on the v1 copy; new work goes in `modules/ops-dispatch.js`. Guard:
`tests/e2e/ops-dispatch-switch.spec.js`.
READ NOW (item 19, Shaun 18 Nov 2026): the v2 screen has no "Switch back to v1".
Read now sits in that corner (`modules/dispatch-read-now.js`). One press sends
ops-api `dispatch_v2_read_now` (backend contract section 3j: reads Outlook now,
then matches supplier replies), then `OpsDispatch.reloadAll()` reads the board,
the tray and the open job again with no page refresh, and one line says what
happened. Reads mail only; never sends. Item 20: the "Emails to sort" chip in
Needs you now is the only way into the Unmatched supplier emails tray (the
separate button is gone); it shows `?` when the tray could not be read. Guards:
`tests/e2e/ops-dispatch-v2-read-now.spec.js`, `tests/unit/dispatch-read-now.test.cjs`,
`tests/e2e/ops-dispatch-v2-needs.spec.js`.

ONLY ORDERS ON ACTIVE JOBS ARE ON THE BOARD (Shaun 2026-10-26). An order with
no job, or on a finished job (complete, invoiced, final_payment, get_review,
archived, cancelled, lost, read from list_pos `job_status`), is kept off the
board, its alerts, its filter lists and the Jarvis count by `poBoardOrders`
(`// <po-board-active-jobs>`). A line says how many are hidden, with Show them,
because this board is the only front end for Delete PO and Mark Paid.
Financials > Purchase Orders still lists every order. Guard:
`tests/e2e/ops-po-all-statuses.spec.js`.

EVERY LIVE PURCHASE ORDER IS SHOWN (Captain 2026-10-12). The board's column for
an order is decided only by `poBoardColumnOf` (`// <po-board-columns>`): `sent` /
`confirmed` / `delivered` share the Sent / Confirmed / Delivered columns of the
older `submitted` / `authorised` / `billed`, and any status the page does not
know lands in a visible Other column. Cancelled orders stay off the board and
the Calendar row on purpose (`poBoardColumnOf` answers `''` for them). Never
match a column on the raw status again; that hid 6 of 22 orders. Every other
read of an order's status in `ops.html` goes through the same function (the
Financials > Purchase Orders chips, the job's material ordering cards, its
"Delivery tomorrow" alert, the awaiting-invoice alerts), and every status badge
is `poStatusBadge`. The stage gate module's "materials ordered" gate takes it as
`options.po_column_of`. The Calendar's Deliveries row (`// <calendar-delivery-row>`)
is built from `list_pos`, because the `calendar` feed's own `deliveries` carries
only draft / submitted / authorised orders; it repaints every time that read
lands, and a failed read falls back to the feed's fresh rows.
Guard: `tests/e2e/ops-po-all-statuses.spec.js`.

## Ops Dash calendar drag (`ops.html`)

CP1 drag-to-reschedule is behind a feature flag that is now DEFAULT ON. Kill
switch: `?dragv2=0` or `localStorage.sw_cal_dragv2='0'`; `?dragv2=1` / `'1'`
still force it on.
Flag off must stay byte-identical to the old behaviour — that is why V1
`buildMovePayload` (calendar-delta shift) lives alongside `buildMovePayloadV2`
(drop day = new START, duration preserved in WORKING days, weekend-skip); do not
"clean up" the V1 path while the flag exists. One Captain-authorized exception
(ruling cp1-askuser-2): the flag-off Schedule-modal create computes its end date
with `localDateStr`, not `toISOString()` — the UTC conversion rolled local
midnight back a day in Perth (UTC+8) and wrote inverted 1-day spans; same
intended calendar-day span, now in local time, so do not "restore" byte-identity
by reverting it. Weekends are opt-in: interior Sat/Sun are breaks, a weekend
counts only as a deliberately chosen endpoint.
Duration precedence: the rendered `scheduled_date..scheduled_end` span wins over
`duration_days` (legacy rows all carry the unused default 1 — a drag must never
collapse a visible multi-day bar). The reschedule SMS (`send_client_update`,
trigger `install_rescheduled`) fires ONLY from an explicit Yes in the confirm
modal, and only when the START day changed. The same modal offers the crew
text (ticked; `// <crew-reschedule-text>`): one ghl-proxy `send_sms` per person
whose own days changed, from `+61489267771`, `recipientRole: 'crew'` +
`aboutJobId` (never `jobId`), naming anyone with no phone as not texted. The Schedule modal's real-crew
requirement is deliberately UNFLAGGED: `create_assignment` takes camelCase keys
and a required `userId` — name-only rows are invisible to the Trade App's
my-jobs filter and the backend rejects them.

The calendar has TWO views and BOTH must stay draggable: Crew (swimlane,
per-assignment blocks) and Schedule (`renderScheduleView`, job-grouped bars;
the active view persists in `localStorage.sw_cal_view_mode`, so one click on
the toggle silently sticks forever — this is how "drag is broken" shipped once
already: only Crew view had drag wiring). Schedule-view drops carry only a DAY
(no crew rows — a drop there never reassigns) and move ONLY THE GRABBED BAR
(Captain 2026-10-27, each booking stands on its own; `moveSchedSegment` →
`CalOpsCore.barRows` → `CalOpsCore.planJobMove`): the bar's live (not ghost,
cancelled or completed) rows move by the same working days, the drop day their
new first day, each keeping its own `user_id`; the job's other days, in view
or not, never move with it, and being out of view never refuses it (no "widen
the view" refusal). Only the same person's booking of the job already on a
target date refuses the drop, naming the person and day (Shaun, 27 Oct).
The bar's edge handles sit on that bar's own first and last day for any crew
count and stretch it for everyone on it (`stretchSchedJob` →
`CalOpsCore.planJobStretch`): per-day crews gain rows (`create_assignment` with
`suppress_notifications: true`, or inside the one whole-job call) or lose deleted rows (an invoiced row's refusal
is shown in words), spanning rows move their own end. The popup's Remove
(`// <calendar-job-remove>`) takes one person off one day, or clears one day
(`CalOpsCore.planDayRemoval`); every booking comes off only from the explicit
"Remove whole job from calendar", which keeps invoiced days. Crew-view callers keep
name resolution because it powers cross-row reassignment. Every move shows ONE
combined "Crew Unavailable" confirm across every affected crew
(Captain ruling — never one modal per crew). With dragv2 ON a Crew-view
single-assignment move runs the SAME span-depth check —
every painted day of the moved span (`CalOpsCore.movedSpanV2`, the only
derivation of a moved span, shared by warning and write) through the shared
`collectSpanClashes`/`confirmClashesOrProceed` helpers, one combined confirm,
identical wording (ruling cp1-askuser-2); flag off keeps the drop-day-only
check. With dragv2 ON the Schedule view lays active dates via
`CalOpsCore.paintedSpanDates`, so weekend-crossing jobs render as broken
segments like the Crew view; flag OFF keeps the every-calendar-day loop byte-identical. Bars float
on a `pointer-events:none` overlay above the day
cells, so bars themselves must accept `dragover`/`drop` and fall through to
the cell under the pointer.
Drag regression checks live in `tests/e2e/cal-drag-real-input.spec.js` and use
ONLY trusted pointer input (Playwright `page.mouse` press-move-release) —
synthetic `dispatchEvent` checks pass even when a real user cannot drag, which
is exactly the masking that hid the Schedule-view gap. Keep it that way.
A V2 save paints at once and writes behind it (a Schedule bar that is the whole
of a job of several bookings, confirmed by an uncached ops-api `job_bookings`
read taken as the save starts (`calSaveBarOrWholeJob`): ONE all-or-nothing
`reschedule_job_bookings` call, `calSaveJobReschedule`; anything else, or that
read failing or showing any other booking, `calSaveJobPlan`: batches from
`CalOpsCore.planWriteBatches` sent concurrently, the last write leaving each
date in a later batch so ghost reconcile stays right; a failure puts the
calendar back and names the row), then re-reads only the feed without blanking
the grid (`refreshCalendarQuietly`). Schedule bars may be backed by several same-person day rows; every V2
move/resize must stage through `CalOpsCore.stageCollisionSafeMoves` before
writing so `(job_id,user_id,scheduled_date)` chains free destination dates in
safe order, and it stages against `calStagingOccupancy(jobId)` — the loaded
window PLUS the dragged job's full assignment set from the existing
`job_detail` read (`calJobRows`, started at drag start and cached a minute;
`job_bookings` carries no cancelled rows and no booking type, so it is not
used here) — because the window alone is blind past its edge and when
the feed is truncated. The bar's own rows move together, so they never block it. A Schedule-bar drag is all-or-nothing: if any
crew chain would collide with a row that stays put (another booking of the job,
or a cancelled or completed one), nothing is written,
every row stays where it is, and one warning toast names the blocking existing
visits counted as real holders (`staged.blockers`), never cascaded candidates.
A single-row move/resize onto a held date is skipped with both visits kept,
never deleted or allowed to abort the drag; a skip with no genuine holder (two
rows of one bar collapsing onto one date, e.g. deliberately scheduled Sat+Sun
rows) says so instead of blaming an existing visit. Ghost observer rows remain
backend-owned and absent from the calendar feed; the `job_detail` read supplies
them, but a key held ONLY by a ghost does not block, because ops-api releases
the manager's own mirror off `(job_id,user_id,scheduled_date)` before writing a
real crew row there. Staging drops ghosts from occupancy, so they are never a
holder, a named blocker or a count; a real row on that same key still blocks
exactly as before. Known residual: the backend releases only the RESOLVED ops
manager's own ghost mirror on `(job, user, date)`, so a stale ghost belonging
to a former or second ops manager can still surface the duplicate-key toast
for that user's own real row; widening the release is backend follow-up
`opsapi-ghost-release-any-manager`. That read also carries
cancelled/completed rows the feed hides; they block too, and a toast names them
as "(cancelled|completed visit still holds that date)". Guard:
`tests/e2e/ops-calendar-move-collision.spec.js`.

The sidebar "Divisions" filter (`cal-sidebar-item` checkboxes with
`data-caldiv`, `toggleCalDivision`, `syncCalDivCheckboxes`, `_calDivFilters`
persisted at `localStorage.sw_cal_divs`) is on screen and applied only with
calendar v3 OFF (v3 is default on, hides the sidebar and filters through its
own Show / Type row; see the next section). It is a flat list of independently
toggleable job-type buckets, not a hierarchy — Repair (Captain ruling
2026-09-16) is its own division alongside Patios/Fencing/Make Safes, never
folded under Make Safes. Which bucket an event belongs to is decided in ONE
place, `calDivisionOf(ev)`: `repair` when the feed's `job_family` is `repair`
(case-insensitive) OR `job_type === 'repair'`, else the job_type mapping
(decking -> patio, makesafes -> makesafe). That family-first rule mirrors the
board's `isRepairJob`, so a job moved onto the Repairs pipeline by family
metadata alone (jobs.type still makesafe/fencing) files under Repair on the
calendar too; `job_family` is a nullable feed field owned by the backend lane
calendar-feed-job-family, and while absent the fallback is byte-identical to
job_type. It is a FILTER bucket, not the type glyph — the Crew-view type icon
still reads raw `job_type`, so decking keeps its own glyph. Adding a division
touches three spots: the sidebar `<label>` markup, `allDivs` in
`toggleCalDivision` (drives the "every division ticked -> collapse to All"
rule), and `calDivisionOf` (plus its `.cal-schedule-bar.<div>` colour class),
which `renderScheduleView`'s division filter compares against with
`f === calDivisionOf(ev)` — the only place that actually drops non-matching
events; the Crew swimlane view only dims. Guard:
`tests/e2e/ops-calendar-repair-division.spec.js`.

## Ops Dash calendar v3 look (`ops.html`)

The job-based (Schedule) view's signed-off design is behind
`window.__SW_CAL_V3_ENABLED`, DEFAULT ON. ONE off switch:
`localStorage.sw_cal_v3='0'`, or `?calv3=0` for one page load; there is no
force-on spelling. It is a LOOK, not a second calendar: v3 adds
classes and markup inside the same `renderScheduleView` bars and cells, so drag,
resize, the popup and every write path are shared. Flag off must stay
byte-identical (checked against the default branch when this shipped), so every
v3 branch sits behind the one `v3` variable and its CSS is scoped to
`#viewCalendar.cal-v3`; do not style a calendar class outside that scope. A
bar's `left`/`width` stay plain percentages that match the day columns
(weighted when v3 narrows weekend columns with nothing booked on them), with no
`calc()` and no pixel offsets, so the overlap and resize guards keep measuring
the real box; v3 insets the line with transparent side borders instead.
Line format: type square, client, job number, staff circles, lock; a job line
carries no start time (a business line keeps its time) and no readiness dot
(readiness stays in the tooltip and popup). TWO states
only (Captain ruling 2026-10-13): placeholder, and client locked in
(`confirmation_status === 'confirmed'`); trade acceptance is not drawn. Colour is
one of four types via `calV3Symbol` (patio / fencing / repair / make safe,
family-first through `calDivisionOf`; anything else, such as general or
miscellaneous, sits with patios). The v3 Type filter and deliveries read that
same `calV3Symbol`, so a job cannot vanish under the filter it is coloured for;
the flag-off sidebar Divisions rule is unchanged. A business line is decided in
ONE place, `calV3IsBusiness`: a meeting, a reminder (linked to a job or not), a
job-less label row, plus org events. Business lines take the TOP lanes of the
week and jobs start under them; an org event stretches across its days instead
of the corner badge, and a meeting on a job is its own grey line, never merged
into the job's line. The Show / Type row is tick boxes, all ticked to start
(`_calPick`, `setCalPick`, stored at `sw_cal_pick`; Insurance ticks Repairs and
Make Safes together; search `// <calendar-tick-filters>`) and works in BOTH views. Show sets the in-memory
`_calEventFilters`; a calendar row is let through only by `calEventShown`
(business lines follow the business filters, only jobs follow Jobs). Type is
read off `_calPick` by
`calV3TypeShown`, which DROPS other jobs in the Crew view too (no crew-row dim
with v3 on) and never filters a business line. Neither writes the sidebar's
storage keys or `_calDivFilters`, so "Insurance" is a VIEW filter only: Repair
stays its own division (ruling 2026-09-16). Reminders show under Everything and
Business; leave and unavailable marks under Everything and Leave (its own box,
in the business grey; `// <calendar-leave>`); holidays and company days under Everything and Holidays. Deliveries are read-only and come from
`calV3Deliveries`, which is `calDeliveryList` / `calDeliveryDay` (every live
order, see `// <calendar-delivery-row>`) passed through the Show and Type
focus; both views use it, and Materials with none in view says "No deliveries
booked". A delivery takes its colour, job number and address from the job's
event in view, else from the order's own `job_type`, `job_number` and
`delivery_address`. Staff circles are first + surname initial from `full_name`
when the feed sends it, else from a raw user name of two or more words; a
one-word name shows ONE letter, never two letters that read as initials
(`list_users` sends no `full_name` today).
`sw_cal_v3_intro` lands a first-time browser on Schedule + Month ONCE; a spec
that picks its own view must set it to `'1'` first or its choice is overwritten.
Search `// <calendar-v3>`. Guard: `tests/e2e/ops-calendar-v3.spec.js`; the
sidebar Divisions guard (`ops-calendar-repair-division.spec.js`) runs with v3
off because the sidebar only exists there.

## Ops Insurance Repairs board (`ops.html`)

A NEW pipeline tab (`Repairs`, next to Patio) that is PARALLEL to and separate
from the make-safe (SES) board. Repair-family work (RAPID REPAIR / repair WO)
lives here, never in the make-safe Docs Ready / TRI / Prime columns. It is ONE
cohesive LIGHT kanban (same `.kanban-col` chrome + `renderKanbanCard` as
Fencing/Patio) with nine fixed columns: WO In → Scoping → Quoted → Variation →
Approved → Materials → Scheduled → On Site → Complete, split by a quiet
`Quote`/`Job` section label over the first four / last five columns. Captain UI
lock: NO dark Sales drawer, NO inverted theme, NO dark cards, no council/deposit
in v1 — do not port Patio's dark Sales column here. Search
`// <insurance-repairs-board>` (`renderRepairKanban`, `REPAIR_STAGES`,
`isRepairJob`, `repairStageOf`). Placement prefers the server `repair_stage`
(then `board_stage`, then a status fallback map); non-repair rows are dropped and
an unrecognised stage surfaces in a subtle "Unmapped" column rather than
vanishing. The intake→board FEED that routes repair rows here (and off the
make-safe board) is owned by the backend sibling lane
`insurance-repairs-intake-board-v1`; this UX adds NO client filter to the
make-safe board (it stays server-driven). Guard:
`tests/e2e/ops-repairs-board.spec.js`; evidence in
`docs/evidence/insurance-repairs-board-2026-08-13/`.

## Ops Restoration board (`modules/ops-restoration-board.js`)

A pipeline tab (`Restoration`, next to Repairs) for restoration work, which the
server takes off the make-safe board (secureworks-backend
`docs/restoration-board-v1.md`). Seven fixed light columns (New, Booked, Report
due, Quote with builder, Works in progress, Invoiced, Closed) in the same
`.kanban-col` chrome as Repairs, no dark Sales drawer. It reads ops-api
`restoration_board` once per open and moves a card only through
`restoration_set_stage` from the card's `moves` (a refused move is disabled with
its `needs` words; Closed with `needs` asks for a `no_charge_reason`), then
repaints from the card returned. It derives no stage; a failed read says so and
never draws an empty board; a refusal shows the back end's words, never a code.
Rules live in the pure `RestorationBoardCore` between `// <restoration-board-core>`
sentinels; ops.html only routes the tab (`// <restoration-board>`, `loadJobs`,
`renderJobs`, `searchJobs`). Office only (invoice amounts). Guard:
`tests/e2e/ops-restoration-board.spec.js`.

## Restoration panel on a make-safe job (`modules/ops-restoration.js`)

Restoration work is a make-safe board card whose family is Restoration, run one
of two ways: do and charge, or assess and quote (secureworks-backend
`docs/restoration-workflow-v1.md`). `renderMakesafeOpsDetail` leaves a
`[data-restoration-plan]` host and `RestorationOps.paint(data)` fills it from
ONE ops-api `restoration_plan` read per job open: the mode, the phase, the next
step, the builder's authority limit beside the invoice proposal, the current
quote with who sent or decided it, and a link to the quote PDF. It is read
only (it never posts), office only (the quote is priced), paints nothing for a
job that is not restoration, and nothing while the back end answers "Unknown
action"; any other failed read says so in words. Every rule is in the pure
`RestorationOpsCore` between `// <ops-restoration-core>` sentinels. Recording a
quote, that it was sent, or the builder's answer is done from the terminal
tools today, not this screen. Guards: `npm run test:ops-restoration` (in
`test:e2e`) and `tests/e2e/ops-restoration-panel.spec.js`.
The board card shows the same phase as a chip (`// <makesafe-restoration-phase>`)
from the price-free `restoration` block on the canonical `makesafe_board` row
(a sent quote reads "Quote sent · waiting on builder approval"); it never
re-derives the phase or moves the card. Guard:
`tests/e2e/ops-makesafe-restoration-phase.spec.js`.

## Restoration first visit: the trade books it (`trade.html`)

A new restoration job comes in with its crew on it and no date (owner,
20 Nov 2026). On the make-safe report screen, a trade whose own booking on a
restoration job has no date sees "Book the visit" (`// <restoration-book-visit>`):
date (today on) and an optional start time, posted to ops-api
`book_restoration_visit`, which dates his and Marnin's undated bookings. A dated
booking is the office's to move, so the card then disappears. Guard:
`tests/e2e/trade-restoration-book-visit.spec.js`.
SecureWorks Crew has the same step (11 Dec 2026): on a restoration job where
the trade's own booking has no date and none is coming up, the job's foot is
"Book the visit" (`// <restoration-book-visit>` in `crew/js/screens/job.js`,
`bookRestorationVisit` in `crew/js/lib/data.js`): a day in the next two weeks
or a later day up to 120 days ahead, and an optional start time. Guard:
`tests/e2e/crew-restoration-book-visit.spec.js`.

## On-site client waiver (`modules/trade-job-waiver.js`)

Owner, 9 Dec 2026: the client signs a waiver on the trade's phone. A "Client
waiver" card (`// <trade-job-waiver>` in `trade.html`) sits on the make-safe /
restoration report screen and on any assigned job's Work tab; "Get it signed"
opens the sheet: pick one of the server's four templates (ops-api
`job_waivers` GET, which also lists what is already signed), the client reads
the wording, types their name, ticks and signs, and Save posts
`submit_job_waiver` (secureworks-backend `job_waivers.ts`), which files the
signed PDF on the job. The app never words a waiver itself: the clauses shown
are the server's. Nothing is emailed, texted or queued offline; a failure says
"Not saved" in words and a retry reuses the same `request_id`, so the server
files one copy. Rules live in the pure `TradeJobWaiverCore` between
`// <trade-job-waiver-core>` sentinels. Guards: `npm run test:trade-job-waiver`
(in `test:e2e`) and `tests/e2e/trade-job-waiver.spec.js`; the template fixture
`tests/fixtures/job-waiver-templates.json` is a copy of the backend's, so
refresh it when the wording changes.

Since 11 Dec 2026 Jean's app is SecureWorks Crew (`crew/js/screens/waiver.js`,
route `#/job/<id>/waiver`), and the old app is kept only for the four older
forms. In Crew a form is signed two ways: "Sign here now" (`submit_job_waiver`)
or "Send the client a link" (`create_waiver_link`; the app sends nothing, it
opens the phone's own text app with the server's message, and a pending link
can be stopped with `cancel_waiver_link`). The Authority to Proceed form needs
the technician's signature too (`requires_technician_signature`); only the
insured owner or their representative may sign, never a tenant. The client
signs on `sign-waiver.html?t=<token>` (ops-api `waiver_link_public` /
`waiver_link_sign` with the anon key); `?demo=1` shows made-up data and calls
nothing. Guards: `tests/e2e/crew-waiver.spec.js`,
`tests/e2e/sign-waiver-page.spec.js`.

## Add job photos page (`job-photos.html`)

One job's photo upload from a link (`job-photos.html?jobId=<job uuid>`), for a
trade who is filing a make-safe or restoration report through an AI and not
the Trade app (secureworks-jarvis `sw_submit_makesafe_report`, which hands out
this link). It is the Trade app's own upload and nothing else: the same
sign-in (the shared Supabase session; its own small sign-in form when there is
none), the same three calls (`get_upload_url`, the storage PUT,
`confirm_upload` with phase `completion`) and the same picture size (longest
side 1600, `compressImage` in `trade.html`; change the two together). It reads
`trade_job_detail` once to name the job and count the photos on this visit,
accepts only a job UUID, files no report and sends nothing; ops-api's own
access check decides who may add photos. Rules live in the pure
`JobPhotosCore` between `// <job-photos-core>` sentinels
(`modules/job-photos.js`). Guards: `npm run test:job-photos` (in `test:e2e`)
and `tests/e2e/job-photos-page.spec.js`.

## Ops make-safe board (`ops.html`)

The board's data source is `ops-api?action=makesafe_board` (`makesafe-board.v1.2`,
projection `ops`; v1 remains accepted during deploy skew) — the same canonical
feed the Trade board uses, and the only one
carrying `canonical_stage` (declared `board_stage` + the captain display ledger).
Column placement comes from `canonical_stage` and nothing else; the client
re-derives no stage. Search `// <makesafe-board-canonical>` in `ops.html`.
This is the board's primary feed; it did not previously have a
`makesafe_board` fallback. Do not describe the migration as fallback logic.
`makesafe_pipeline?history=all` is still fetched alongside, but only as a
presentation join over the identical job set (`MAKESAFE_ENRICH_FIELDS`) for the
close-out fields the canonical projection drops — has_wo, invoice_status,
requesting_company_slug, intake date, suburb, family label. Never put a stage,
status or column key in that whitelist, and never let it decide which cards exist:
that is exactly the overlay-blindness this migration removed. When either the
feed's `intake_exceptions.degraded` marker or the enrichment join is missing, the
board says so in a banner (`renderMakesafeFeedNotices`) rather than losing data
silently. Guard: `tests/e2e/ops-makesafe-canonical-board.spec.js`; verification
evidence in `docs/evidence/ops-makesafe-canonical-board-2026-08-01/`.
The make-safe MAP pairs its location feed with `makesafe-board.v1.2` by job id,
and the CREW WEEK PLANNER reads the canonical board rows directly. Both take
stage and substatus only from that canonical feed: a missing stage is “Stage not
confirmed”, never “New”; the planner's active/backlog and age ordering use those
same canonical values. Guard: `tests/e2e/ops-makesafe-stage-retirement.spec.js`.

Archive is on demand (backend `column_scope=active` default): the default feed
omits Archive cards but publishes `column_counts.archive` + `archive` meta. The
column badge must use that census, never `cards.length` while not loaded — a
fake zero looks like data loss. Load control: `include_archive=1` via
`loadMakesafeArchive()`. Search `// <makesafe-archive-on-demand>`; guard
`tests/e2e/ops-makesafe-archive-on-demand.spec.js`.
Three things follow from that and are part of the contract, not polish.
ARCHIVE IS STICKY: `_makesafeArchiveWanted` is set when the Captain loads history
and cleared only by closing the column, and `fetchMakesafeBoardData()` — the ONE
board read on this page, used by the default load, the 5-minute auto-refresh, the
post-transition reload and the archive load alike (`opts.includeArchive` is their
only difference) — re-requests `include_archive=1` while it is set, so a refresh
can never take history back mid-review. That function returns `null` when a newer
board read superseded it; the loser commits nothing. A CAPPED PAGE IS NOT THE
ARCHIVE: when `archive.returned`/the delivered cards fall short of the census the
state is `partial`, and the badge reads `loaded/total` with the shortfall named —
the mirror of the forbidden fake zero. THE LIST VIEW OWES THE SAME HONESTY:
`renderJobList` opens with `renderMakesafeArchiveListNotice()` (census, reason,
same load control) rather than quietly dropping ~301 rows out of the table, and
it syncs the toolbar census itself rather than inheriting the kanban renderer's
call. Because that notice is an ON switch it also carries the OFF switch
(`unloadMakesafeArchive`, which clears the flag then re-reads active scope) — the
kanban toggle is unreachable from the table, so without it the session-long
~301-card fetch could be started and never stopped. A board that answers
`include_archive=1` with no history at all lands in the error state naming what
came back, never a repainted "Load archive" shell that reads as a dead click.
The JOB DETAIL's stage lookup is scope-aware for the same reason: a job the
default read did not name is re-read with `include_archive=1`
(`ensureMakesafeCanonicalStageForJob`, tracked by
`_makesafeCanonicalStagesCoverArchive`) BEFORE anyone concludes its stage is
unknown — otherwise every archived make-safe opens as "Stage not confirmed".

The JOB DETAIL obeys the same rule: it never derives a make-safe's stage from
substatus. `resolveMakesafeDetailStage` takes `canonical_stage` off the
`job_detail` payload if that producer ever carries one (it does not today), else
the stage the canonical feed published for that job id, else says "Stage not
confirmed" — and the Next step forward-move buttons are gated on that stage, so a
terminal (archive/cancelled/completed) or unconfirmed card offers no move. A bare
`board_stage` is the DECLARED stage and is deliberately not trusted here.
FRESHNESS IS PART OF THAT CONTRACT: the remembered stage is a read, so every
make-safe transition this page performs (`advanceMakesafeSubstatus`, board drag,
cancel, reopen) calls `afterMakesafeStageTransition()`, which DROPS the whole map,
re-reads the canonical feed and repaints the open detail from that response.
If EITHER the canonical read or the `job_detail` read fails, that job id is marked
in `_makesafeStageReadFailedIds` and `resolveMakesafeDetailStage` refuses to name
a stage for it — so the badge reads "Stage not confirmed" and no forward move is
offered, never the pre-write stage. That mark lives in the RESOLVER, not on the
payload and not with the callers: `refreshJobDetail()` is called from ~10 places
that know nothing about make-safe stages, and each replaces `_currentJobData`, so
a payload-borne flag is silently dropped by the next ordinary refresh. Only a
canonical read that actually SUCCEEDED clears it (`clearMakesafeStageReadFailures`
inside `ensureMakesafeCanonicalStages`); a successful `job_detail` is not evidence
about the board's stage. Do not add a stage argument to `refreshJobDetail` — the
point is that no caller can forget one. Search
`// <makesafe-detail-canonical-stage>`.

Two claims on a make-safe surface are canonical-row-or-nothing. The BOARD CARD's
family tag comes from `getMakesafeCardFamilyLabel` — canonical `ses_family` /
`ses_family_label` or "Family not determined", with no path to the
`inferMakesafeFamilyFromText` regex. (`getMakesafeTypeLabel` keeps that legacy
chain for the detail / calendar / list surfaces, whose feeds carry no
`ses_family` at all.) PACK EXISTENCE comes from `makesafeHasDraftedPack`, which
reads only the canonical row's `pack` block (`drafted`, `state`, `sent`,
`sent_at`) — never the `resume_action` / `pack_status` enrichment fields, and
never `stage + substatus`, which describe a column and a workflow flag rather
than a document. Docs Ready keeps its name and meaning (captain decision C.4 is
still open) but a card the canonical row cannot prove has a pack says "No pack
drafted", and the column states how many packs exist.
THE REVIEW/SEND DOOR IS THE DRAFTED PACK, NOT THE QUEUE.
`makesafeCardHasReviewAffordance` / `openMakesafeJob` open the same overlay for
any Docs Ready card with a canonical drafted pack (`_makesafeCanonicalPackById`).
Queue membership is not the door — a drafted card missing `_msSesReviewQueue`
used to click into job detail. An assessment with no pack must stay on job
detail; do not invent a pack. Card chips prefer pack artifacts
(`makesafeChipFactsFromSesPack` / `_makesafePackChipById`) over enrichment
`has_wo` / `missing_docs`; READY TO SEND is withheld when the chips still say
WO missing and pack facts have not loaded. Hours and wording edits on the
overlay (`_msSesRenderSendEditors` / `_msSesApplySendPreview`) are RECORDED on
the exact docket revision via `record_ses_review_feedback` (the Feedback
channel), so the revised pack carries them; until it lands, the edited values
overlay the view as a preview keyed to that docket revision
(`_msSesSendPreview`, invalidated by `_msSesPreviewOf` on any revision/hash
change) and APPROVE AND SEND is locked — the press may never send content
different from what is shown. Retyping the pack's original values WITHDRAWS
the recorded edit: a countermanding note is recorded on the same docket, the
lock clears, and the press re-arms only from a fresh pack read — never from
the stale context. Only a labour line (`_msSesInvoiceLineIsLabour`: an
explicit labour line type, or a labour/attendance/make-safe work description
with no hire/material/surcharge-style noun — the same predicate that prefills
the Hours field from the pack) is rescaled by an hours edit — never "the first
line" and never a bare "hour" match. Guard:
`tests/e2e/ops-ses-loop-overlay.spec.js`;
proof shots `docs/evidence/ses-loop-ux-overlay-v1/`.

Guard: `tests/e2e/ops-makesafe-ui-truth.spec.js`. Live verification evidence in
`docs/evidence/ses-b2-ui-truth-2026-08-02/`, regenerated end to end by
`scripts/makesafe-ui-truth-census.js` — that script is also the pattern for any
read-only live-board measurement here: it routes every request, aborts non-GETs,
and redacts client data out of every response body before it can reach the DOM or
a screenshot.

LOADING THE BOARD IS A READ AND MUST STAY ONE. `loadJobs()` used to await
`auto_approve_clean_intake_drafts` (`triggered_by: 'ops_board_autoload'`) before
fetching the board, so opening the board batch-approved intake drafts — which
CREATE LIVE MAKE-SAFE JOBS — with nobody ticking anything, and made click-to-paint
~32s against a ~3s board API. Advancement is now the explicit "Advance clean"
control on the INTAKE column (`runMakesafeCleanIntakeSweep`, trigger
`ops_intake_review_sweep`); the unattended path is the backend's own clock
(`makesafe-ses-poll` every 2 minutes, plus `makesafe_reporting_intake_pass`), not
this page. The old `?noAutoIntake=1` / `?autoIntake=0` escape hatch is GONE
because it is no longer needed — a read-only live-board session needs no opt-out.
ops-api independently refuses live approval for any non-allow-listed trigger, so a
stale cached copy of this page cannot resurrect it. Guard:
`scripts/test-makesafe-intake-sweep-explicit.js`.

A STORED LINK IS NOT A PORTAL BECAUSE IT SAYS IT IS. 20% of live `external_links`
rows (59 of 299, all `kind: builder_portal`) are branding images, email signatures
or SES open/click trackers that Claude extraction lifted out of email HTML
(`ses-links-truth-audit-v1`). `urlIsBuilderPortalLink` / `urlLooksLikeAssetOrTracking`
in both `ops.html` and `trade.html` (`// <makesafe-portal-link-hygiene>`) mirror the
ops-api merge-boundary predicate: a URL is offered as a portal only if it is
http(s), carries a share/report-style path segment, and is neither an image
extension nor an `awstrack.me` host. Ops applies it once inside the SHARED
`collectMakesafeExternalLinks`, so the job-detail Builder links panel and the board
card link row are filtered from one place; trade applies it in
`normaliseTradeExternalLinks` and in `ReportDoneCore.portalUrl()`, so a polluted
`kind=builder_portal` row can never become the "Open builder report portal" CTA.
LIVENESS IS NEVER CHECKED: an expired share is an AGED JOB, not a broken link
(captain domain fact — Prime shares expire around 30 days), so it stays visible and
the trade panel explains the builder-resend path. This is display hygiene only; it
strips no stored rows, and cleaning up the 62 polluted rows is a separate
captain-gated tranche. Guard: `scripts/test-f5-portal-link-hygiene.js` (runs before
Playwright via `npm run test:e2e`) plus the card-face case in
`tests/e2e/ops-makesafe-ui-truth.spec.js`. Live evidence, and the read-only census
that scores this fix ALONGSIDE the work-order identity and trade-confirmation fixes
on every card at once, in `docs/evidence/ses-f5b-combined-truth-2026-08-02/`
(`scripts/ses-f5b-combined-truth-census.js`). Note its finding before assuming a
single card can demonstrate all three: on today's board the multi-work-order cards
and the polluted-link cards are DISJOINT sets.

A make-safe card can carry the work orders of TWO DIFFERENT builder instructions —
11 of 440 live cards do, and on 10 the two carry different POs. So NO make-safe
surface may pick one work order and hide the rest. `buildMakesafeWorkOrderSlots`
lists every work order on the card, preferring the one whose file name carries the
card's own PO where it declares one and otherwise ranking none, and the viewer
warns by count and by PO (`// <makesafe-workorder-identity>`); the intake review
screen does the same over a draft's attachments (`intakeWorkOrderPdfs`, replacing
"first attachment wins"). Identity comes from the PO alone: the file name embeds
the builder CLAIM ref too (`work_order_MLB-26183PO-54000_...`) and both work orders
of a claim share it, so only `extractPoRef` can discriminate. Supplier
`purchase_orders` are a different numbering namespace from the builder PO and are
deliberately not consulted. Guard:
`tests/e2e/ops-makesafe-workorder-identity.spec.js`; live evidence + the board-wide
census in `docs/evidence/ses-f2-workorder-viewer-identity-2026-08-02/`
(`scripts/ses-f2-workorder-identity-census.js`).

The Docs Ready "review & send" pane (`showMsReportingDetail` /
`_msSesRenderDetail` in `modules/ops-makesafe-reporting-cockpit.js`, feedback
composer in `modules/ops-makesafe-feedback-notes.js`) is built to the captain's
blueprint at secureworks-wiki
`coding/work/campaigns/makesafe-system/MAKESAFE-SYSTEM-BLUEPRINT.html`
(acceptance criteria RV-1..RV-11), with its visual/interaction model ported
from the approved references in `docs/evidence/cockpit-blueprint-targets/`
(the job-view mockup's State A/B honesty pair + the lavish review sample).
Its design system lives in `ops.html` under
`/* MAKE-SAFE DOCS READY REVIEW PANE */` (class prefix `.msr-`); CALM IS THE
INSTRUCTION — one type family, tight scale, one accent at a time. Compact is
the product goal: the captain should scan the whole pack in a couple of
seconds without endless scrolling. The reading order is a design contract:
identity (job number + suburb — no client name/street on this surface), ONE
next action (derived from the backend control flags alone), the compact calm-blue
caveat block when held, then document tabs over ONE compact stage — THE INVOICE
IS A DOCUMENT here (the bound Xero PDF, else the proposal rendered as an
invoice page; never a separate section) and MULTIPLE WORK
ORDERS EACH GET A TAB (`<makesafe-workorder-identity>`: no surface may pick
one and hide the rest; discriminated by `extractPoRef` when possible) — then
missing documents named in one line (RV-1; SWMS stays "not in this pack",
never "not required" — EXCEPT where the family owes no SWMS, when it shows NO
tile and NO cross at all: `_msSesSwmsNotApplicable` reads the backend
`family_evidence.swms` not_applicable state, else a temporary-fencing family
fallback. Captain ruling 2026-08-13: a SWMS red X on an AJS temp-fence job is a
family lie), condensed email previews (one-line To/Cc/Subject +
short body excerpt + attachment chips only — no "why this" essays). THE HOLD
BLOCK IS BACKEND-SOURCED AND COMPACT (Captain ruling 2026-08-13, no yellow
novel): blockers come from `cockpit.verdict.blockers` (structured entries that
may carry `evidence.route_kind`) and fall back to the legacy
`sections.status.reasons` strings only when that list is absent or yields no
readable fact — a blockers array that all normalises away must never silence the
reasons. Each caveat renders as ONE line: a short route tag + the fact VERBATIM
(never paraphrased). There is NO per-blocker "what clears it" paragraph, no lede,
and no "no override" copy — those were the essay the captain rejected
(`_msSesBlockerClears` survives only inside the dedupe key). Captain ruling
2026-08-24 supersedes the former SOFT/HARD split: every missing-document,
pricing, work-order, photo, SWMS and email-draft fact is a caveat for the Captain
to weigh, never a client-side send wall. `_msSesBlockerIsSoftDraft` now only adds
the "fills in on the next run" hint to email-draft caveats; `_msSesClassifyHold`
returns no hard hold. Arming falls through to the backend control flags alone
(`approve_invoice.enabled || send_it.enabled`), while the exact-revision chain
still guards every real write/send. Dedupe is over exactly what
renders (fact, case-insensitively + route tag + resolved clear path), so the
backend habit of emitting one blocker per route collapses while a genuinely
route-specific hold survives. THE INLINE STAGE IS THE BROWSER'S BUILT-IN PDF
READER, JUST TALL (Captain ruling 2026-08-14, superseding the 13-Aug custom
canvas viewers): a PDF embeds via `<iframe src="...#view=Fit">` in a
fixed-height dark stage whose height is the single knob
`--msr-stage-h: clamp(420px, 65vh, 900px)` in `ops.html` (mobile override in the
same file). Do NOT reintroduce a custom canvas/zoom viewer on the stage — the
native toolbar owns scroll and zoom. Corner chrome: OPEN DOCUMENT top-left
(`.msr-stage-open`), FIT TO PAGE tag top-right. Known, ruled-acceptable
trade-off: the native plugin can refuse a signed URL served
`Content-Disposition: attachment` (the pre-#262 "grey empty pane"); the
Open-document hatch is the escape. PDF TILE THUMBNAILS are still painted by
pdf.js (`<makesafe-pdf-preview>`, vendored lazily at `shared/vendor/pdfjs/`,
tiles fall back to the page glyph if it cannot load) because an iframe gives no
thumbnail. Headless captures of the stage need the FULL browser
(`channel: 'chromium'`; the headless shell has no PDF viewer) and no catch-all
`page.route` (interception starves the viewer's stream) — see
`scripts/ses-review-pane-native-shot.js`. A named DOCUMENT
role (`supporting_report_pdf`/`swms_artifact`) that ships in the pack with NO
minted signed URL renders an honest `doc_unavailable` tile ("on the pack, link
could not be loaded"), never the old silent drop that read as "no report
submitted" while `closeout.report` was true. Every pdf/image stage still carries
an "Open document" link to a full-size read in a new tab — keep that escape hatch if
you touch `_msRenderDocStage`, and keep it behind `_msOpenDocFullSize`: signed
pack URLs live 300s, this pane never auto-refreshes, and a calm read easily
outlasts them, so the hatch shares `_msSesPackUrlsStale` with the tab switcher
and re-reads the pack before it hands a new tab a link (fresh pack: it returns
true and the anchor's own href opens natively). For AJS builders, when the backend still builds
three routes, the pane HEADLINES the intended two-email shape (report+invoice,
then photos) labelled plainly as a preview and never as what SEND IT will send
today, AND keeps the real routes on the same surface in a collapsed "What SEND
IT actually sends today" fold — a synthesized shape may never REPLACE the
truth on a money-and-send screen. `_msSesAjsIntendedEmails` therefore consumes
at most one report / invoice / photo route and returns everything else as
`leftovers`, which render as their own cards: a fourth route or a duplicate
kind (a second builder instruction's invoice) is never dropped, the same rule
as `<makesafe-workorder-identity>`. Its merged Cc is filtered against the
merged To so no address is printed on both, while a Cc-only address survives.
When the backend has landed two routes, the truth IS the headline and there is
no preview framing and no fold. Photos, trade notes and feedback are collapsed
by default; the photo set stays READ-ONLY inside its fold (the release revision
fixes it, and a toggle that cannot change anything is a fake control — settled
Captain ruling) — but the Feedback fold is not allowed to hide anything: the
feedback module calls `_msSesOnFeedbackThreadRendered` on every thread render,
which opens the fold and badges its summary when the thread is non-empty or
`list_draft_notes` failed. THIS PANE RENDERS INTO TWO HOSTS (inline Approvals
panel + board overlay) that can hold the same job's ids at once, so every
per-job element lookup goes through `_msSesScopedEl`, which resolves inside
`ctx.panelId` — the panel that owns the open detail — before falling back to
document scope; the feedback module routes its thread host and composer through
it too (`_msNotesEl`). A bare `getElementById` here writes to whichever copy is
first in the DOM, which is the hidden one. PRIMARY ACTIONS sit in a pinned
panel foot at the BOTTOM — a flex sibling OUTSIDE the scroll body, deliberately
not `position:sticky` (sticky overlays content on a full-page shot and fights
the flex column). THE FOOT IS ONE COMPACT BAND (captain ruling 2026-08-13,
`docs/evidence/makesafe-review-pane-layout-2026-08-13/`): small stamp beside a
one-line note that always keeps the irreversibility warning visible, with the
full press sentence folded verbatim into "What one press does" — decoration
never keeps its size at the document preview's expense (viewport-realistic
capture pattern: `scripts/ses-review-pane-viewport-shot.js`; full-page shots
hide foot-vs-preview bugs). APPROVE INVOICE then SEND IT, always visible; armed ONLY by
`controls.approve_invoice.enabled` / `controls.send_it.enabled`; a disabled
stamp has no id and no onclick, both action functions re-check the flag, and
an enabled stamp's note renders the backend's own `plan` text verbatim. A
DISABLED STAMP OWES A REASON: its note is `controls.<stamp>.disabled_reason`
verbatim when the backend sends one (that is how an invoice already AUTHORISED
in Xero reads as "already authorised" instead of a silent grey stamp), and only
when that field is absent does it fall back to the local Xero
status / not-unlocked copy. A missing field means honest fallback text, never a
placeholder implying a value that is not there. Note the money semantics that
copy must respect (Option B, backend PR 563): the agents mint the Xero DRAFT
invoice, so APPROVE INVOICE AUTHORISES an existing draft — it does not create
one. The mockup's single combined "Approve & send pack" button is the RETIRED 410 path
and is deliberately not ported (settled Captain ruling). Guard: the module's
own `ops-makesafe-reporting-cockpit.smoke.mjs` (run with
`node modules/ops-makesafe-reporting-cockpit.smoke.mjs`) encodes literal UI
copy as behavioral contracts — expect to update its string assertions
deliberately when this pane's wording changes, not to route around them.
`scripts/ses-docs-ready-review-shot.js` +
`tests/e2e/fixtures/ses-docs-ready-bertram.js` capture this pane offline (no
network) from a fixture built off the live Bertram AJBR-70271 job (job
identity/builder-routing facts only; no client name/phone/street) — the
reusable pattern for any future before/after screenshot pair of a make-safe
surface. DOCUMENT COMPLETENESS AND CAPTAIN REVIEWABILITY ARE SEPARATE (Captain
ruling 2026-08-24): `makesafePackCompletenessVerdict` marks a drafted pack
`reviewable` even when required/closeout truth is missing, malformed or reports
gaps, while `complete` alone may drive a Ready-to-send claim. The current live
`makesafe-board.v1.2` producer supplies `pack.required_documents` (null when
family/builder authority is unresolved) plus `pack.closeout_documents`.
`pack.required_documents` plus its resolution marker are the sole requirement
authority; assessment and no-additional-charge exceptions pass through unchanged.
A v1 payload with no map, or a v1.2 row with unresolved requirements, shows CHECK
DOCUMENTS and a visible REQUIREMENTS UNKNOWN caveat. Keep Review job pack and any
backend-armed APPROVE AND SEND control visible, show the engine's unresolved
reason when present, and never infer a demand or document presence from family,
builder, status or a pointer. PREVIEW AVAILABILITY IS THE ONLY
ADDITIONAL CLIENT GATE: the byte-exact pack and at least one outgoing route must
be visible before the control arms. If invoice authorisation creates a fresh
docket revision, repaint it and stop for renewed Captain review; the next press
sends that displayed revision. Never carry a same-press send across an unseen
invoice-bound repack.

WHAT BECOMES A DOCUMENT TAB IS DECIDED BY BYTES, NEVER BY A ROLE ALLOWLIST.
`_msSesDocsFromArtifacts` used to map six known artifact roles and silently drop
the rest, so the portal roof capture was invisible on the review screen while
the pack served it with a working signed URL — and the server label is no help
(`sesReviewArtifactDisplayLabel` still returns null for 13 of 14 roles, in the
backend repo). `_msSesArtifactIsDocumentBytes` now admits any artifact carrying
PDF or IMAGE bytes; the role is consulted only for the tab's NAME, and an
unrecognised role renders under its stored file name and says the role is
unlabelled. JSON/text/HTML artifacts stay non-documents — they are plan files the
routes and invoice sections already render — so a future readable document
shipped as HTML would still be invisible. Search
`// <ses-pack-document-visibility>`.
The capture's own facts come from the pack's JSON `portal_roof_report` manifest,
read off its signed URL once per load (`_msSesHydratePortalCaptureFacts`); a
failed read says so and never lets an undated capture read as a fresh one.
IDENTICAL BYTES ARE ONE PIECE OF EVIDENCE: captures sharing a `content_hash`
collapse to ONE tab that states the copy count (a retake that only changed a
file name broke the producer's idempotency), while captures whose bytes differ
each keep a tab, per `<makesafe-workorder-identity>`. A capture from an earlier
attendance cycle is labelled as one, and a card that OWES a capture (backend
`family_evidence.roof_report_capture`) and has none states the gap where the tab
would be, quoting the backend's reason and recovery action — missing evidence
must look missing. Search `// <ses-roof-capture-provenance>` and
`// <ses-roof-capture-absence>`; guards in the module smoke; evidence in
`docs/evidence/ses-roof-capture-document-tab-2026-08-06/`.
KNOWN GAP recorded there: for `ordinary_roof_portal` cards the pack's
`portal_roof_report_screenshot` is a producer PLACARD proving the form was
submitted and locked, not the form itself; the readable 4-page roof report lives
only in `job_documents` (`type: roof_report`) and is not in the pack, so this
pane cannot show it. Do not "fix" that by joining job documents into the pack's
tab strip without a Captain ruling — this pane renders the byte-exact pack.

The LIVE PORTAL READER THUMB on roof/assessment cards (kanban + Docs Ready
cockpit header) shows the board's stored Prime/PrimeEco screenshot and an honest
chip WITHOUT a human opening the portal: Locked / Filling n-of-n / Link gone /
Locked · link gone. The chip's LATEST result decides reachability, the SHOWN shot
decides "was it ever locked" — a later `unreachable` never erases a prior `done`
(an expired link after lock is an aged job, not waiting). The thumb opens the
STORED screenshot only; the Prime share URL is never carried here (it expires
~30 days and would read as a dead click). Source: the canonical board row's
`portal_capture` block (backend sweep lane owns writing it from
`makesafe_portal_capture_revisions`); the UX reads only those fields and derives
the chip. Search `// <makesafe-portal-live-thumb>` in `ops.html`; the cockpit
header calls `renderMakesafePortalThumbForJob`. Only a signed http(s) read (or an
inline `data:image` from the offline harness) is showable — never a storage key
or `data:text/html`. Guard: `tests/e2e/ops-makesafe-portal-live-thumb.spec.js`;
visual proof `scripts/ses-portal-thumb-shot.js` +
`tests/e2e/fixtures/ses-portal-thumb-glendalough.js` (drawn facsimile, never the
live capture), evidence in `docs/evidence/ses-portal-live-thumb-2026-08-13/`.

## Sales Booking screen (`modules/ops-sales-booking.js`)

Live module (loaded by `ops.html`), not dead code. Layout and responsive
behavior are owned by [docs/sales-booking-ui.md](docs/sales-booking-ui.md). Every Send this
text / Book it press records `sales_booking_approval_write` for the exact
content on screen, then calls `sales_booking_send` / `sales_booking_book` with
`{approval_id}` and states the result in words; an unknown action reads "not
connected yet", never success. When the read advertises `owner-authored-v1`,
a picked visit and any edited or owner-written text take two
presses: an `owner_input` `dry_run` check shown back exactly, then
Approve with that check's `prepared_at` + `content_hash`, then the executor; an
unedited engine text keeps the one-press engine path until a time is picked.
A proposed time stays the default shown first (one-press Book it); every card
offers Pick a different time. A successful book or offer updates occupancy, then re-reads
quietly.
A picked visit is always held with the text. An edited text is
bound by the browser's copy of ops-api `bookingContentHash` (`sha256Hex` + `canonicalJson`), so keep the two in
step. Contract and copy: `docs/sales-booking-ui.md`,
`docs/booking-confirm-contract.md`. Guards: `npm run test:sales-booking` (runs in
`test:e2e`) and `tests/e2e/sales-booking-redesign.spec.js` against
`tests/fixtures/booking-confirm/friday.html`.

## Debt Workshop: the Debt tab (`modules/ops-debt-workshop.js`)

Live module behind a hidden tab: the Debt nav buttons (`data-debt-nav`) show only with
`?debt=1`, `localStorage.sw_debt_ws === '1'` or the overview's `settings.tab_visible`
(`debtWsProbeVisibility()` runs once after login and fails silent). Screen, actions and
shapes: [docs/debt-workshop.md](docs/debt-workshop.md); contract: secureworks-wiki
`coding/capabilities/debt-follow-up/debt-workshop-spec.md` section 9. Every rule the
screen applies lives in the pure `DebtWorkshopCore` between `// <debt-workshop-core>`
sentinels. Send stays disabled while `settings.sending_on` is false; owner-only
controls follow `settings.viewer_is_owner`; refusals are shown in words, never as codes.
Keep the module free of long dashes and emojis. Guards: `npm run test:debt-workshop`
(in `test:e2e`, fails on either character) and `tests/e2e/ops-debt-workshop.spec.js`.
This is the only debt screen: the old Clear Debt screens (Financials > Clear Debt) were removed in stage 6.

## Tie to Xero (`modules/ops-xero-tieout.js`)

Financials > Job profit has a third chip, Tie to Xero (`jpSetMode('tieout')`, host `#jpTieout`,
search `// <xero-tieout>`). It reads ops-api `xero_tieout` once per open (months 6, 12 or 24) and
writes nothing: by month, every supplier bill dollar in our copy of Xero as on a job, trade-app
labour, overhead or not placed yet, with the reasons and whether the month adds up. Every figure
is the server's (secureworks-backend `xero_tieout_monthly`); the page sorts no bill and adds no
bucket. A part the server has not read (card spend, credit notes) reads "Not read yet", never
$0.00, and a failed read or an answer without its months never draws an empty table. The same
answer may carry a second read, `spend_revenue` (`xero_spend_revenue_monthly`): card and bank
spend by Xero account and customer invoices against Job Profit, drawn beside the bills and never
added to them. A month whose card lines are not read says "Not read yet"; without the second
read, or when it failed (said in words), the page is the bills page. Rules live
in the pure `XeroTieoutCore` between `// <xero-tieout-core>` sentinels. Same viewers as Job
profit. Guards: `npm run test:xero-tieout` (in `test:e2e`, fails on a long dash or emoji) and
`tests/e2e/ops-xero-tieout.spec.js`.

## Financials > Work Orders: every job work order (`modules/ops-work-orders-list.js`)

Listed like Quotes and Invoices (Marnin, 16 Nov 2026). One ops-api
`list_work_orders?kind=job` read per open; each approved row's `cap` (allowed,
billed by every trade, left, billed in full, over) is the server's, the same
rule the invoice doors refuse by, and the page works none out. A cap not read
is "Not read", never $0.00; a failed read never draws an empty list. Read
only: a row opens `JobWorkOrderOps.openForJob`, a draft's Set amount / Approve
scrolls to its row in the office fill queue below (`ops-office-wo-queue.js`,
flag `job_work_order_office_fill_v1`), which owns those writes. Old crew work
orders sit folded under it. Rules in `WorkOrdersListCore`
(`// <work-orders-list-core>`). Guard: `tests/e2e/ops-work-orders-list.spec.js`.

## Job profit: is the cost final (`ops.html`)

Financials > Job profit words the server's `cost_close` answer (ops-api `job_profit` and
`job_profit_list`, rule in secureworks-backend `docs/job-profit-read-contract.md`): a tag on each
list row and the "Is the cost final?" section on a job. The page decides nothing: a failed read or a
job the server did not answer is Not known, never Final and never Open, and an answer without the
field draws nothing. Search `// <job-profit-cost-close>`. Guard:
`tests/e2e/ops-job-profit-cost-close.spec.js`.

## Matching: the Context reconciliation list (`modules/ops-recon.js`)

On by default since TP-11 (the tab, `data-recon-nav`, is headed Needs a person): after sign in
`reconProbeVisibility()` reads `recon_daily_list` once (limit 1) and shows the tab when the
server answers it, hides it when the server refuses (admin, owner and ops manager may use it);
a read that fails for another reason keeps what the browser last saw (`sw_recon_seen`).
`?recon=0` or `localStorage.sw_recon === '0'` turns it off, `?recon=1` / `'1'` forces it on.
Below the daily list, Bills to place lists the open bills (`materials_recon_queue` status open,
joined by `xero_invoice_id` to `materials_ai_placements` view=left) with the best guess, its
reason and which keys agreed or disagreed. Decide here opens Bill Reconciliation's own decision
panel in the card: ops.html exposes `BillsToPlace` (the one `_matRecon` state, `_mrqDetailHtml`,
`_mrqWireHost`, `onChange` repaint), so the two-press confirm, the Xero Projects checks, Split
and the writes (`_matReconAction`, the only poster of `materials_recon_assign` and
`materials_recon_not_job_related`) are that code. Never copy them into the module; a typed bill
box is read in the place being pressed (`_mrqActiveHost` / `_mrqQ`), because both places draw
the same `data-mrq-*` ids. `mrqOpenBill(id)` still opens a bill in Financials. The message cards
are a separate matter: they read ops-api
`recon_daily_list` and records one `recon_record_decision` per confirmed tap, sending back the
`evidence_hash` and `cause` the card was shown with and never a person (the backend takes the
signed-in user). A choice says which job something belongs to; it never moves money, sends
anything or changes an invoice, so never add such a control here. Every rule lives in the pure
`ReconCore` between `// <recon-core>` sentinels. Guards: `npm run test:recon` (in `test:e2e`,
fails on a long dash or emoji) and `tests/e2e/ops-recon.spec.js`.

## Trade App job cards (`trade.html`)

All job types (make-safe, fencing, patio, decking, reno, repair) render through ONE card
grammar: the `UnifiedJobCard` module (search `// <unified-jobcard>`) → `.jc-*`
CSS. `.ql-*` is the shared quick-look sheet, `.dh-*` the full-view detail header.
`.jc.<type>` sets `--jc-a` (job-type accent from the `--jt-*` tokens); the
primary/Allocate action uses `var(--jc-a)`, never brand orange (captain ruling).
The allocate sheet (`#allocSheet`) is a DETACHED overlay — it can't inherit a
card's `--jc-a`, so `openAllocateSheet` stamps the job-type class onto it and
`.alloc-sheet.<type>` sets the var; keep that stamping or the Allocate button
silently falls back to orange.
Two status vocabularies exist, scoped by vertical — they are never merged. On
every make-safe assignment and board surface the four user-facing statuses are
the ONLY vocabulary: New / Allocated / Complete / Archive (+ live "On site").
All-tab and MakeSafe Board database-search cards are jobs, not allocations —
chip and open rules live in ALL-TAB SEARCH CARDS below, never a default New.
The separate fencing
field-work Board vertical has its own six column words: Ready / Scheduled / On
site / Done / Attention / Cancelled (`FencingBoardCore`, detail in
`trade-app.md`). Neither set may be renamed onto the other's surfaces.
The legacy `.ms-*` run card, `.tjc-*` card bodies, and the runsheet reorder
controls are retired — do not revive them. The calendar keeps its own
`.ncal`/`.sh-*` timeline grammar (shares the type accents).

Trade Today deliberately borrows make-safe assignments from This Week/Upcoming
and past-dated work from Needs Report. Those borrowed strips are report-debt
views, not history: filter them through `shouldShowTodayMakesafeLeftover`, which
reuses `isOpenMakesafePoolJob` and `isReportSubmittedForTradeCard` so archived or
terminal jobs and submitted/post-trade reports cannot leak back in. A live
make-safe that still owes the trade's report remains visible even after the
attendance assignment is complete. All and History keep their historical scope.
Guard: `scripts/test-trade-today-run-list.js` (wired into `npm run test:e2e`).

## Job page Overview v2 (`modules/ops-job-overview-v2.js`)

The job page Overview rebuilt around the job context system (customer and money,
files strip, timeline, story, conversation). Off by default: `?overview=v2` or
`localStorage.sw_overview_v2 = '1'`, `?overview=classic` wins; staff get a
Try / Back to classic link. `renderOverviewView` calls `JobOverviewV2.render(data)`
after the make-safe branch (`// <job-overview-v2-switch>`) and paints the classic
Overview whenever it returns false, so a throw there must keep returning false,
never break the page. It reads `job_detail` plus ops-api `job_overview` (slow:
cached per job for 3 minutes, one read at a time, stale answers dropped) and
writes only `request_job_story` and the Comms tab's own `send_sms` request. Keep
its ids `ov2`-prefixed and its CSS under `.ov2` (injected on first render); never
reuse Comms ids, which the Comms poll writes into. Pure rules live between
`// <job-overview-v2-core>` sentinels. Contract, data rules and states:
`docs/job-overview-v2.md`. Guard: `tests/e2e/ops-job-overview-v2.spec.js`.
The middle Job Story card reads the live card's `now`, timeline, money and loops;
the Quoted band uses only a recorded current-quote value. Backend `notes` is an
object with `items[]`, and its invoice rows need the matching `job_detail` row
for the Xero link id. Refresh re-reads the card; Rewrite asks for new prose.
**Where each bill counts** (`C.billOutcomes`/`C.billLine`) reads `job_overview.bills` only and
uses the CIO card display contract r6 words (sha256 `c317ed45...`; table in the doc): no amount,
every line ends "See Money", unknown is never "counts here", a failed read is never "no bills".
Guard: `tests/e2e/ops-job-overview-v2-bills.spec.js`.

## Scope reader (`modules/job-scope-record.js`)

Every job view reads `scope_json` / `pricing_json` through `JobScopeRecord.read(job)`:
the Scope Engine patio record (`tool: 'patio-scoper'`), the fence designer / Scope
Engine fence shape and the older patio page. Teach a new tool there, never in a caller.
Money is a number or null; null is "Not known yet", never `$0`. `scopeToolUrlFor(type, job)`
sends a Scope Engine record to the Scope Engine. Contract: `docs/job-scope-record.md`.
Guards: `modules/job-scope-record.test.cjs`, `tests/e2e/ops-job-page-scope-engine.spec.js`.

## Fencing scoping-tool notes (`ops.html`, `trade.html`)

The fence-designer scoping tool writes every internal note into
`jobs.scope_json.job` (`siteNotes`, `checklist.finalNotes`, `removal.notes`,
`supplierNotes`) — `job_detail`/`trade_job_detail` already deliver that blob to
both apps. `fenceScopingNoteFields(scope_json)` (`ops.html`, next to
`renderScopeSummary`) is the ONE list of those four fields: add a field there,
never in a caller. Dispatch's scoper lines (`modules/ops-dispatch.js`) read it,
and so does `renderFenceScopingNotes(scope_json)`, which is called from
the job detail drawer's Overview tab (default tab, does not go through
`renderScopeSummary`), the pinned read-only header of the Notes rail
(`buildNotesHTML` — distinct from the deletable two-way `job_events` notes
below it), and the fencing branch of `renderScopeSummary` (Peek/Money/Build/WO
panels). All four fields show on the OpsDash. In `trade.html`,
`renderEnhancedScope`'s "Scoper's notes" block renders `siteNotes`,
`checklist.finalNotes` and `removal.notes` only — `supplierNotes` is withheld
from every trade surface (commercial/supplier instruction, may carry pricing
language). It renders through the existing `escSowText`/`redactTradePriceText`
(never the backend `pack_trade_quote.ts` quote-pack stripper), which strips
explicit currency amounts for allocated crews but leaves bare dimension
numbers (`2100`, `2.1`, `65x65`) intact — do not route this block through a
different stripper. Guards: `tests/e2e/ops-fence-scoping-notes.spec.js`,
`tests/e2e/trade-fence-scoping-notes.spec.js`.

## Repair vertical (`trade.html`)

Repair is a first-class job vertical alongside make-safe/fencing/patio
(Captain Shaun, 2026-09-17). ONE helper decides it everywhere:
`tradeJobVertical(job, assignment, ev)` (search `// <trade-repair-vertical>`,
wraps `isTradeRepairJob`/`tradeJobFamily`) — a job/calendar-event is Repair
when its own `type`/`job_type` says `repair`, OR its `job_family`/`ses_family`
metadata says `repair` (checked BEFORE `isTradeMakesafeJob`'s fuzzy text
matcher, which would otherwise misfile a repair-family make-safe like
SWMS-261319 as make-safe purely from its `/^SWMS-/` job-number prefix).
Mirrors ops.html's `calDivisionOf` (PR #316). `getTradeJobType(job, assignment)`
is a thin wrapper over it and remains the call every renderer uses — never call
`isTradeMakesafeJob` directly to decide routing (four such bypasses —
`window.openJob`'s cached-job check, `loadMakesafeReport`'s offline fallback
and both `loadServiceReport` branches — caused exactly this misfile before
being fixed).
The new calendar's type filter (`NC.type`) gained a `repair` chip (unconditional,
like Make-safe) alongside Make-safe/Fencing. Repair mode is fed by
`caFetchRepairCalendarModel`, which reads `api('calendar')` directly — never the
make-safe board (`MakesafeTradeV5.calendarBlocks`/`makesafe_board` deliberately
excludes repair-family jobs, same as the Insurance Repairs board above) — and
classifies each row via `CalAdapterCore.mapVertical(ev)` before building blocks,
so a repair-family row renders Repair even though `eventToBlock`'s `type` field
otherwise comes straight from `job_type`. Badge/accent: `--jt-rp`/`.rp` (teal
`#0D9488`, matching ops.html's Repair division colour) — added to every place
that already had `.ms/.fc/.pt/.dk/.rn/.nt` variants (`.jc`, `.jcsr`, `.ql`,
`.dh`, `.alloc-sheet`, and the `.ncal` component's own `--ms/--fc/--pt/--nt`
token family). Job detail: a repair job always lands on the normal job detail
(Work/Scope/Files/Photos/Comms/Log, documents under Files) and never the
make-safe report flow — including through the two REPORT entry points,
`openJobReport` and `loadMakesafeReport`, which used to set MakeSafe mode
unconditionally and now hand a repair-vertical job back to `openJob`. The
classifier needs the detail feed's own signal for that: `trade_job_detail`
publishes the resolved family BESIDE the job (top-level `job_family` /
`vertical`, plus the overlay under `makesafe_details`) while the jobs row can
still say `type: 'makesafe'`, so `adoptTradeJobDetailFamily` folds those onto
the job record before any type decision — that is what makes a `?jobId=` deep
link or cold reload (no card cache) classify exactly like a card click. Guards:
`tests/e2e/trade-repair-vertical.spec.js`,
`tests/e2e/trade-repair-job-screen.spec.js`.

## Trade weekly invoice: one per week (`trade.html`)

ONE invoice per trade per week, no exceptions (Captain ruling 2026-09-23; ops-api
also answers 409 `WEEK_ALREADY_INVOICED`). Search `// <invoice-week-choice>`. The
week picker marks a week holding a live invoice as done and keeps Continue shut
(`_loadInvoicedWeeks` from `my_trade_invoices`; draft/failed/ops-reject are
released, as on the server). The builder shows its week at the top and changes it
in place, carrying searched-in jobs to the same weekday. Every weekly submit goes
through `_confirmOneInvoiceForWeek`, a `showConfirm` with `opts.ack`: `#confirmOk`
stays disabled until `#confirmAck` is ticked, so specs must
`check('#confirmAck')` before clicking OK. After a successful submit
`_moveToWeekAfter` moves the Pay hub and picker on to the next week. Do not add a
second-invoice, supplementary or redo path without a Captain ruling. Guard:
`tests/e2e/trade-invoice-week-choice.spec.js`.

A running draft for that same week shows when `my_hours.running_invoice_draft`
is true; ops-api sends true unless `users.trade_details.runningInvoiceDraft`
is false. `?invdraft=1` shows Save on one browser and `?invdraft=0` hides it. Save posts `save_running_invoice_draft`
and does not call `generate_trade_invoice`. Submit stays `#invSubmitBtn`.
GST, super and the weekly deduction are still worked out only on submit.
Search `modules/trade-invoice-running-draft.js`. Opening that week's draft from
Invoice history opens the weekly builder for its week from the saved builder,
never a rebuilt copy of its priced lines (`// <running-draft-open>`). A save
refused 409 `draft_replaced` drops the stale draft id (memory and phone copy),
reads the week again (`get_running_invoice_draft`; the 409's `current_draft_id`
only when the read names none), keeps the person's edits on top of the fresh
draft and saves once more. No other save goes out while that read runs: a save
with no draft id replaces the week's draft unread. A second refusal is shown,
autosave stops, and only a pressed Save reads again (`// <running-draft-replaced>`). A week sent elsewhere meanwhile is not
saved over. Deductions alone are not something to invoice: Submit refuses
"A deduction takes money off. Add the job and the hours first." Guards:
`scripts/test-trade-invoice-running-draft.js`,
`tests/e2e/trade-invoice-running-draft.spec.js`,
`tests/e2e/trade-invoice-draft-recovery.spec.js`.

A daily hours nudge uses that same flag (`// <daily-hours-nudge>`,
`modules/trade-daily-hours-nudge.js`). Calendar and Pay show "Add today's
hours" when a job today has no start and finish on the draft. One tap opens
this week's invoice on that day. "Not today" hides it until tomorrow. It reads
`get_running_invoice_draft` and never calls `generate_trade_invoice`. A failed
read stays hidden. Guards: `scripts/test-trade-daily-hours-nudge.js`,
`tests/e2e/trade-daily-hours-nudge.spec.js`.

## Trade variation request: trade requests, office approves (`trade.html`)

Request Variation (Scope tab, confirmed/in-progress assignment) posts
`create_variation` with `{job_id, description, estimated_cost?, photo_url?}`
only; ops-api takes identity from the sign-in, files every trade request
pending office approval, withholds `share_token`, and answers an unassigned,
ghost or cancelled caller 403 `variation_requires_assignment`
(secureworks-backend#906). Staff using the trade app may be auto-approved
under $200; that success shows the server message and approved wording. A
trade request never reads as approved. The form never shows or uses a share
link, and never queues a refused or unsent request offline. Search
`// <trade-variation-request>`; guard `tests/e2e/trade-variation-request.spec.js`.

## Trade invoice rate: a box once ops-api honours it (`trade.html`)

The app never shows a rate the server will not pay (Captain 2026-10-13), and
today's ops-api bills its own rate on an assigned job whatever the browser
posts. So the rate box on an assigned hours card (`[data-cardrate]`) is DORMANT
until `my_hours` answers `trade_rate_editable: true` (`_assignedRateEditable`);
absent or false, the read-only office rate of 2026-09-23 stands. No usual rate
on file is the contact-the-office wording and block in both states. A rate the
trade types lives in `typed_rate` on the card, and `c.rate` / `rate_source`
come only from `_pinAssignedCardRates`, so a typed rate in a draft bills
nothing until the capability is on. `trade.html` makes no `set_trade_rate`
call and Profile stays read-only. `_hoursData` and `_tradeRate` clear in
`resetInvoiceSession` and on the `onLogin` owner-change path so one trade's
rate cannot show on the next trade's card before that user's `my_hours` lands.
Both states, the on-card wording, the description of work box and the back end
contract: `trade-app.md` → "Rate and description". Guard:
`tests/e2e/trade-invoice-rate-box.spec.js` (fixture option `tradeRateEditable`;
off, its invoice stub refuses a typed assigned rate).

## Trade time entry: date, start and finish (`trade.html`, `ops.html`)

Trades say when they worked when they invoice (Captain ruling 2026-10-12). Every
line that bills a trade's time carries `work_date`, `start_time`, `finish_time`
and optional `break_minutes`; hours are worked out and NEVER typed, so do not
add an hours input back to an invoice card, an extras row or the job-view hours
row. ops-api recomputes the hours and refuses a time line without the fields
(`time_entry_required`). One line is one job on one day: a second day is its
own Extras row. The date worked cannot be after today (Perth), or more than a year
before it, anywhere a trade gives it, and the app never invents, remembers or carries a date or a time
onto a line: no default date or start, no device memory, no prefill from the
schedule or the clock alone. The one prefill is the trade's own saved times
(`logged_time_entry` on `my_hours`: confirmed at clock off, which asks about a
break, or saved on the job view), filled once into an empty card and shown for
the trade to check (`// <clock-off-times>`, `// <invoice-saved-times>`). Otherwise a card, an Extras row and the job-view row open
blank; a card shows hours on record only as a reminder. The job-view row
records times against the job and never promises the week or the invoice.
Lines that are not time carry none of the fields. Search
`// <trade-time-entry>` (`TradeTimeEntryCore`) in `trade.html` and
`// <trade-time-entry-ops>` in `ops.html` (ops shows the times beside the hours
only when a line carries them). The full contract, the list of every place a
trade enters time and the defaults live in `trade-app.md` → "Pay tab: when the
time was worked". Specs fill the date and times through `tests/helpers/invoice-time.js`, and
a spec that enters times on the fixture week's jobs needs
`test.use({ appWeekDay: 6 })` or it fails early in the week.
Guards: `scripts/test-trade-time-entry.js`,
`tests/e2e/trade-invoice-time-entry.spec.js`,
`tests/e2e/ops-trade-invoice-times.spec.js`.

## Trade adds themselves to a job from the invoice (`trade.html`)

Being on a job (allocated, or accepted with "I'm on it") is what lets a trade
invoice it (Marnin, 11 Nov 2026). Picking a job in the invoice's "+ Add job"
is unchanged; when ops-api refuses the invoice with `extra_job_not_allowed`
(403, nothing saved), the app asks to add the trade to each refused job for
the day worked (`self_allocate_for_invoice`, which books only the caller,
never texts) and then opens the one-invoice confirm again. The refusal's
`refused_jobs` (`{job_id, job_number}`) lists the jobs adding yourself would
fix, empty when it would not (commission, another company's job); a line typed
with only a job number is booked with the id it gives. Older servers send only
`jobs` (job numbers), read when `refused_jobs` is absent. Crew does the same (`crew/js/screens/review.js`). Never book the
trade at pick time: the app cannot see an invoice-any-job grant, and those
trades' searched-in cards move between days and weeks. Search
`// <invoice-self-allocate>`; contract in `trade-app.md` → "Pay tab: adding
yourself to a job you invoice". Guard:
`tests/e2e/trade-invoice-self-allocate-clock-off.spec.js`.

## Trade invoice: the job decides how it is billed (`trade.html`)

Marnin, 11 Nov 2026. A Weekly Invoice card starts in ops-api's `invoice_mode`
for the job (`my_hours` rows; `trade_invoice_job_modes` for a searched-in job):
hourly shows no work-order or commission choice, a work order keeps a small
"Bill by hours instead", a group work order goes to the group, and Commission
shows only where `can_claim_commission` is true. Never restate the rule in the
app; with no mode (older ops-api, `invoice_mode_unavailable`, a failed read)
the old Hours / Work Order / Commission toggle stays exactly as it was. A
trade's own switch (`mode_picked`) is never undone. "+ Take an amount off" only
deducts: an hours card still owes its times. A work-order job whose row
carries `work_order_agreed_ex` (Marnin, 12 Nov 2026: an approved job work
order) bills that amount read only, re-pinned from the server before every
paint and submit and never kept from a saved draft; only without that field
does an approved job work order still force hours (`tradeJobWoRetiresTypedBox`).
ops-api's `work_order_amount_not_agreed` refusal is shown in words, never
queued. The estimate takes no super on commission. Search `// <invoice-job-mode>`;
contract in `trade-app.md` → "Pay tab: the job decides how it is billed".
Guard: `tests/e2e/trade-invoice-job-mode.spec.js`.

## Trade weekly deduction: server figures only (`trade.html`, `ops.html`)

A trade who hires a ute from us has a weekly amount taken off what he is paid
(Captain 2026-10-13). ops-api owns the rule and the money; both apps show only
what the reads send: `recurring_deduction` `{label, amount}`,
`payable_before_deduction`, the reduced `trade_payable`, and
`recurring_deduction_week` before submit. The paid figure is ALWAYS
`trade_payable`; never work it out in the browser, and a deduction without it
reads unavailable. The Work Order Invoice screen is NOT built for it yet,
although the server applies it to a weekly Work Order Invoice: add it there
before any per-metre trade is given a rule. `my_hours` works its outcome out
from clocked hours and a draft save from the typed extras alone, so before
submit only the label and amount are shown; the not-taken reason is shown
only from the submit response. My money period cards keep every figure as it
was; a period holding deduction invoices only gains one line naming the total
taken off. ops-api names the GST figure `gst`, never `gst_amount`, and
`_invoicePersistedMoney` reads `gst` ONLY for an invoice carrying a deduction:
a GST-on invoice with none still reads unavailable as on main (known gap, its
own task; see `trade-app.md`). With none of the fields every
screen, the PDF and the Trade Bills table stay exactly as they were, which
`tests/e2e/trade-invoice-recurring-deduction.spec.js` holds to the pre-change
markup; a change to the invoice money summary updates those strings on purpose.
Search `// <trade-recurring-deduction>` (`MyMoneyCore.deductionOf` /
`deductionWeekOf`) and `// <trade-recurring-deduction-ops>`. Contract, screens
and wording: `trade-app.md` → "Pay tab: a weekly deduction".

## Trade pay after the office's changes in Xero: server figures only (`trade.html`, `ops.html`)

The office adds its own lines to a crew bill in Xero after it is pushed (a
vehicle loan repayment, an overpayment taken back; Group WO V10, 3 Nov 2026).
xero-sync reads them from the bill and the reads send `xero_adjustments`
`{total, lines [{description, amount, account_code, kind}]}`,
`payable_after_xero` and `xero_pays` (the bill's total in Xero). Once read,
the pay figure is `payable_after_xero` (my_money's `payable` already is); each
line is named beside it, and when `xero_pays` differs (a GST bill entered in
Xero without GST) the invoice says so instead of hiding it. Absent fields mean
the bill is not read yet and every screen reads exactly as before. Never work
a figure out in the browser. Search `// <trade-xero-changes>` and
`swTradeInvoiceXeroChangesHtml`; checks in `scripts/test-trade-my-money.js`.

## Trade own work: Today, History, Calendar default (`trade.html`)

"My work" is ONE list: `ownAssignmentRows` (`// <trade-own-work>`) keeps the
viewer's own `my_jobs` rows and drops other crews' rows (manager Everyone lens)
and ghost `role:'observer'` rows. The empty Today state ("No jobs today" + next
job, never Pay), the calendar default vertical (`ncAdoptOwnWorkDefault`, most
common of `OWN_WORK_CALENDAR_TYPES` — makesafe/fencing/patio/repair — after a
cached or live `my_jobs` list is painted; office keeps the managed default; a
trade-picked vertical is never overridden; Reset in the filter sheet returns
to that default; decking is not a calendar vertical, so a blank-period next
job of that type opens via `openJob`) and the
blank-day/week "next job" offer all read it. History only filters what
`my_jobs` loaded (about 30 days, make-safe about 180): From stays unset until
that list is on screen (never stamp today on an empty cache), dates are then
clamped to the loaded range, and it points to All search for older jobs; a
paged own-history is backend work. Guard: `tests/e2e/trade-jobs-calendar-clarity.spec.js`.

## Trade clock recovery (`trade.html`)

`checkServerClockRecovery` runs after every `my_jobs` load. The Everyone-feed
flag is `canUseEveryoneLens() && _adminViewAll`, the same derivation
`fetchMyJobsForActiveLens` uses. It may adopt a server clock as this device's
running timer ONLY when the row is the signed-in trade's own (`user.id`/
`user_id`; an unowned row only on the personal feed, never Everyone, which
carries every crew's rows), on a live job, clocked on today or yesterday
(Perth). All-tab own-row preference and the failed-mine rematch use that same
check (`isOwnClockRow`). Merged own rows are stamped with the viewer's id, so
they still pass that check. An own clock that fails those gets the "ask the
office to close it" notice, never adoption. A clock_event the server refuses
('Not your assignment', any non-transient 4xx, `success:false`) is a refusal
(`isClockEventRefusal`): never queued offline, never "Saved locally", and a
queued one is dropped on replay. Search `// <trade-clock-recovery>`; guards
`tests/e2e/trade-clock-recovery.spec.js` and the load-without-crash cases in
`tests/e2e/trade-all-search-truth.spec.js`.

## Crew roster & lead installer (`trade.html`)

The authoritative crew and lead-installer contract, including absence semantics,
authority boundaries, shared-renderer ownership, and regression coverage, lives
in [`trade-app.md`](trade-app.md#job-detail-view). Keep this file focused on
cross-session invariants; update the owner document when the product contract
changes.

## Trade visibility & the manager view (`trade.html`)

Canonical make-safe BOARD PLACEMENT is 100% SERVER-DRIVEN by the `makesafe_board`
feed (`makesafe-board.v1.2`, edge function — not in this repo).
`MakesafeTradeV5.board()` renders every returned card in its returned column and
never derives stage or action rights locally. A manager's full board still comes
from `permissions.sees_all_makesafes:true` / `can_allocate:true`; a non-manager's
canonical rows may still be `allocated_only` + `can_allocate:false`. FINDABILITY
is deliberately broader than those columns: a typed MakeSafe Board search also
uses authenticated `search_all_jobs`, keeps only make-safe hits absent from the
feed, and renders them in the uncolumned **MakeSafe database matches** list. Never
merge those search rows into canonical columns because that feed carries no stage.
They may open the report path, but search visibility grants no Allocate or write
authority.

A managed-vertical lead (`users.managed_verticals`, e.g. Henry with `['fencing']`)
is NOT an ops manager — he keeps `role = lead_installer` and gains only his own
vertical. Widening stays server-side: the client asks through the authorized
`my_jobs?mode=all` (fencing Board vertical + My Jobs) and
`trade_calendar?type=fencing&mode=all` (`trade-calendar.v1`) paths and renders what
comes back. So for fencing the Everyone/Mine lens is an AUTHORIZATION request, not
a client filter; for make-safe the calendar `scope` stays a presentation lens over
rows the feed already chose to send (`ncSeesAll()` accepts `permissions.sees_all`
or `sees_all_makesafes`). Every per-viewer cache (job list, board, calendar) is
keyed by user + vertical + lens; keep those keys or a lens switch repaints the
broader payload. Fencing week selection must filter the complete assignment rows
before one-card-per-job dedupe, because one job may have valid visits in several
weeks. The Board ingests the backend `unscheduled` bucket and treats open-pool
rows as Unscheduled even when their transport date is synthetic. Successful
assignment lifecycle writes clear Board and Calendar planning caches through
`_invalidateAssignmentLifecycleCaches()`. Visibility still is not authority:
another crew's job detail is VIEW-ONLY (`// <foreign-job-readonly>`) and `api()`
refuses the write rather than queueing it. The My Jobs All tab is the same story
on the job table instead of the assignment table: an empty query asks
`search_all_jobs` for the whole company feed only when the viewer already holds
the Everyone lens, and it is painted only when the server answers
`lens: 'company'` — scroll paging then follows the server's `next_offset`
(`// <all-tab-full-feed>`). A typed All query is available to every authenticated
trade; global results render ONLY on All. Today, Assigned, This Week, Active, and
History remain assignment/day-scoped. Search-card chips, open rules and lead
own-row merge: ALL-TAB SEARCH CARDS below. Surface-level feed/paging detail lives
in `trade-app.md`.

ALL-TAB SEARCH CARDS ARE JOBS, NOT ALLOCATIONS (`// <all-tab-search-card-truth>`).
"All means all" (captain, 2026-09-23): leads, quotes, drafts and archived records
stay in search, so the chip must tell the truth. It says Allocated only from an
assignment row the viewer's feed carries (own row preferred; same ownership
check as Trade clock recovery) or a backend
`assigned_to_me`/`allocated` flag, never from job status; otherwise the pipeline
word (Draft, Lead, Quote, Not scheduled, Scheduled, Complete, Cancelled,
Archived). A make-safe hit still opens the report path (unallocated included);
its chip never says New just because it is live. A hit with no suburb/address
and no job number uses the client name as the title; a missing place otherwise
still titles Suburb TBC (job number stays on the meta line). Pre-sale/dead records are
view-only with a hint; Office can still open any hit. A numbered delivery-stage
job opens and the server's access check decides (403/404 renders "not on your
jobs", no retry). Search hits already rendered as the viewer's own cards are not
repeated. A managed lead's Everyone read covers only their managed verticals, so
`fetchMyJobsForActiveLens` also reads `mode=mine` and merges own rows
(`// <lead-own-rows-merge>`); a failed personal read keeps the previously shown
own rows and still names the miss; merged today rows sort by date/time before
the run list freezes. Everyone-toggle wording is ACCESS IS NAMED. List
money is MONEY IS OFFICE-ONLY. Guard:
`tests/e2e/trade-all-search-truth.spec.js`.

A GHOST `role:'observer'` ASSIGNMENT ROW IS A WATCHER AND NEVER SPEAKS FOR A
JOB'S SCHEDULE. Ops staff are mirrored onto a job so it shows in their own list;
that row is not moved when the crew's real assignment is rescheduled, so its date
goes stale the moment anyone drags the job on the Ops Dash calendar. Both
calendars (ops.html and the Trade calendar, via `trade_calendar`) read the
`calendar_events` view, which is defined `WHERE is_ghost = false`, so neither can
see one. `my_jobs` selects `job_assignments` RAW — only `.neq('status','cancelled')`
— so the fencing Board is the one surface that receives ghosts and must apply the
rule itself: `FencingBoardCore.isObserverRow` drops them at intake and reports
`observerRowsDropped` rather than dropping them silently. Match on `role`, not
`is_ghost`: the feed does not publish `is_ghost`, and on every live row the two
agree. This matters because the Board's one-card-per-job dedupe ranks by
`status` alone, so a ghost TIES with the real crew row and the feed's
`scheduled_date`-ascending order then hands the tie to the staler date. Guard:
`scripts/test-fencing-board-ghost-rows.js` (runs in `pr-check.yml`).

THE NEW CALENDAR'S NON-MAKESAFE, NON-REPAIR VERTICALS (fencing, patio, decking,
… and `all` for every one of them at once) ALL CROSS ONE SHARED CONTRACT:
`TradeCalendarSource` (`trade.html`, `<trade-calendar-source-all>`), whose single
registered loader calls `trade_calendar` with `type` set to the requested
vertical, or OMITTED for `all` (the backend's documented shape for "every
vertical this viewer may see"); never hardcode one vertical into that loader or
its `adaptV1` — Patio and All then fetch nothing for every viewer, silently.
`adaptV1`/`validateModel` check each row against the RAW `job_type`
(`block._rawType`), never the family-aware
`mapVertical` bucket (Captain ruling 2026-09-18): a `job_type: patio` row carrying
`job_family: repair` legitimately comes back under `type=patio`, files as Repair
downstream and simply drops out of the Patio view via `passType` — it must never
throw away the whole payload. `NC.type`'s All chip stays dispatcher /
`managesTradeVertical('all')`. Make-safe and Repair stay unconditional. Patio
and Fencing are also offered when that vertical is in the viewer's own
assignments (`ncOwnVerticals`). Everyone is per-vertical (`ncEveryoneAllowed`):
office, or a manager of that vertical; an own-work chip stays Mine. Guard:
`tests/e2e/trade-calendar-patio-missing.spec.js`,
`tests/e2e/trade-jobs-calendar-clarity.spec.js`.

MONEY IS OFFICE-ONLY (Captain rule 2026-09-23). Only office (`_isAdmin`:
admin / ops_manager) sees quote / job values or another trade's pay or rates;
a tier-3 or managed-vertical lead is NOT office. `tradeCanSeeSowPricing()` is
office-only, and `tradeOfficeMoneyDoor` inside `api()`
(`// <trade-office-money-door>`) strips money from `trade_job_detail`,
`my_jobs`, `search_all_jobs`, other trades' `my_work_orders` rows and
`crew_charges_on_my_jobs` before any render or cache. Other trades' names and
HOURS stay for sign-off; a trade's own pay (Pay, invoices, own work orders)
stays. The job-detail Cost Breakdown asks non-office viewers for `mode=mine`
only. Backend enforcement is a separate change. Guard:
`tests/e2e/trade-office-money-door.spec.js`.

ACCESS IS NAMED, NEVER TIERED. `TradeAccessCore` (`// <trade-access-core>`) is
the one place that labels a person's access (Office / "<Vertical> manager" /
Lead installer / Work-order trade / Crew, plus pay basis) from office role,
`managed_verticals` and `invoice_type`, and the Everyone scope text
(`everyoneLensLabel()`: "Everyone · all trades" / "Everyone · fencing") used by
the Jobs toggle and the Calendar filter. Profile, the header user menu and the
first-run card all render `tradeAccessBlockHTML`; never show `trade_tier` as an
access label (tier 3 is not office; a lead_installer can be tier 1). The Board
nav shows for office/managers, and for anyone else only once the make-safe feed
returns their cards or fails (`syncBoardNav`). Guards:
`scripts/test-trade-access-labels.js`, `tests/e2e/trade-access-labels.spec.js`.

Regression guards: `tests/e2e/manager-visibility.spec.js` (manager sees
unallocated+allocated), `installer-board-readonly.spec.js` (non-manager view-only),
`fencing-manager-visibility.spec.js` + `scripts/test-fencing-manager-visibility.js`
(managed fencing lead across multi-week/Unscheduled Board rows, My Jobs and
Calendar, other-crew read-only, one explicitly stubbed `allocate_job` write, and
own-assignment lifecycle refresh writes with no unapproved write),
`all-jobs-feed.spec.js` (All-tab company feed paging and server-lens authority),
and `trade-makesafe-search-visibility.spec.js` (unallocated make-safe search/open
from All and Board while Today remains assignment-scoped).
NB: board cards are `role="button"` and their accessible names contain
"Allocated"/"Nobody allocated", so a `getByRole('button',{name:'Allocate'})` count
matches cards too — target the `button.act.primary` class for the real Allocate
action. Reattendance behavior is documented in `trade-app.md`, and Ops report
cycles in `ops-dashboard.md`; keep those documents authoritative rather than
duplicating the contracts here.

Gotchas:
- `ops.html` module tags used frozen `?v=` queries. GitHub Pages deploys from `main` with no rewrite step (`build_type: legacy`), so a merge that only changed a module left the captain on the cached copy. `__swOpsStampAssets` (`// <ops-asset-cache-bust>`) restamps those tags at load with `Date.now()`; keep new `?v=` assets on that helper, do not go back to a fixed query.
- `trade.html`'s body script is IIFE-wrapped: only `window.*` fns are global —
  an inline `onclick="fn(...)"` on a rendered string reaches ONLY `window.fn`.
  `generatePOPdf` shipped as a dead button this way; expose the fn or the
  button silently throws. An inline ASSIGNMENT is worse: it throws nothing,
  `oninput="_wizSigName=this.value"` just wrote `window._wizSigName` and every
  completion saved a blank client name; route inline input through a
  `window.*` setter. Completion-wizard specs must sign off through
  `tests/helpers/wizard-signoff.js` (contract in `trade-app.md`). To
  QA internal renderers, serve over http (the browser extension blocks `file://`)
  and eval the sentinel-delimited modules in a harness.
- Inside the big `<style>` block, never write `*/` inside a `/* */` comment (e.g.
  a class name like `.tjc-*/.tjb-`). It closes the comment early and SILENTLY
  drops the next CSS rule — this once shipped every job-type accent as grey.
- In `ops.html`, NEVER derive an assignment's span end as
  `scheduled_end || scheduled_date`. A row whose `scheduled_end` precedes its
  `scheduled_date` is inverted, and a `day >= start && day <= end` sweep then
  matches zero days and drops the job silently, while Schedule view's lane packer
  and percentage widths garble it instead. Read every span through
  `CalOpsCore.spanEnd(ev)`, which clamps a backwards range to a single day at its
  start. The write side has the mirror rule: serialise a computed end Date with
  `localDateStr`, never `toISOString().slice(0, 10)` — Perth is UTC+8, so UTC
  serialisation lands the previous day, which is what minted these inverted spans
  in the first place. Guards: `tests/e2e/ops-inverted-span-surfaces.spec.js` and
  `tests/e2e/ops-schedule-lane-overlap.spec.js`.

## SecureWorks Crew: the new trades' app (`crew/`)

A from-scratch trades' app that runs beside `trade.html` (Marnin, 13 Nov 2026):
same sign-in, same ops-api actions, so a trade can use either on the same day.
`trade.html` stays the live app until the owner moves the crews over; do not
retire, redirect or edit it from here. Conventions, file map, the look and the
rules that must hold: `crew/README.md`; the decisions and how to reverse them:
`crew/DECISIONS.md`. Five tabs (Today, Schedule, Jobs, Pay, Profile) in the
accepted Scope Engine look, light only. No build step (plain ES modules,
vendored Preact). It has its own storage keys (`crew:`), its own outbox and its
own service worker scoped to `crew/`; it never reads or writes the old app's
queues. Never put `trade` in a path or file name under `crew/`: `sw-trade.js`
caches any path that contains it. Money follows the contract in
secureworks-projects `job-profit/trade-app/contract.md`: the server owns every
figure (anything computed in the app is labelled an estimate), an invoice is
never sent twice, the app never guesses how a job is billed (`invoice_mode`
from the server; unknown asks the office), expenses stay outside the invoice
total, and the week's draft is the server's saved weekly draft in the shape
`trade.html` writes, so either app picks up the other's. In `useWeek`
(`crew/js/screens/timesheet.js`) a save refused `draft_replaced` reads the week
again, puts the typing on top and saves once (a second refusal holds autosave
until a Save button under the draft line is pressed), and a save answered with
a non-empty `restored_agent_keys` reads the week again before any further save,
keeping typing done since. Without that re-read the next save, which names the
draft, drops the agent's lines. Guard: `tests/e2e/crew-draft-fixes.spec.js`. Lines
typed in the old app that Crew cannot bill (typed rows, card travel, an amount
off a work order card) are listed in words with one Remove press
(`oldAppLines` / `withoutOldAppLines`, `OldLinesNote`); never tell a trade to
send from the old app. A lump deduction is never sent (the server refuses it):
it is a line problem with Remove. Work order helpers are picked from the job's
booked crew (`trade_job_detail` crew), never typed. Check:
`node tests/unit/crew-old-app-lines.test.mjs`. `?demo` runs it on
made-up data with no network (`crew/js/demo/`), and that is what
`tests/e2e/crew-*.spec.js` drive (every screen at 360, 390 and 430 wide).
Booking yourself on any job (Jan, 11 Dec 2026) is ops-api `self_book_job` /
`self_unbook_job` (secureworks-backend `docs/trade-self-booking-v1.md`): pick
days today or up to 180 days ahead in `BookSheet` (`crew/js/screens/job.js`),
then a confirm screen ("Book yourself on this job?") that names the job and
every day; only "Yes, book me" writes. Never book from a tap without that
screen. An older ops-api without the action falls back to today only, in words.
Two behaviours still depend on ops-api switches that ship off: opening a job
you are not on, and typing your rate; with a switch off the app falls back in
words, never with an error. Guard: `tests/e2e/crew-book-any-job.spec.js`. `pr-check.yml` runs `tidy` on every changed `.html`, so
keep only real pages under `crew/` (design canvases with custom elements fail it).

## Maintaining this file

Keep this file for knowledge useful to almost every future agent session in this project.
Do not repeat what the codebase already shows; point to the authoritative file or command instead.
Prefer rewriting or pruning existing entries over appending new ones.
When updating this file, preserve this bar for all agents and keep entries concise.
