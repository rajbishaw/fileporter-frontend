# FilePorter — Frontend → Backend Handoff

## Frontend update — 14–15 Dec 2026 (living section)

> **How to use this section.** This is the running log between frontend and backend. Newest dates go first.
> Every backend need found during frontend work is added to **Backend Team Requirements — Pending** below,
> with expected behaviour and acceptance criteria. Items move to *Delivered* when `app_ping.commands` lists them.
> The frontend never simulates missing backend behaviour; it states the limitation in the UI and feature-detects
> new commands with `hasCommand(ping, name)`.

Baseline: backend `production` v0.2.2, contract **0.7.0**. No backend code, schema, contract or branch was changed
by the frontend work below. All frontend changes are on `main` (frontend repo).

### What changed in the frontend (context for the backend team)

**14 Dec 2026**
- Development-environment stability (no product code change): on an 8 GB Mac with a nearly full disk, two VS Code
  windows each running rust-analyzer (backend workspace plus the frontend's placeholder `src-tauri`) pushed memory
  to 12–13 GB and macOS killed processes. The frontend's placeholder `src-tauri` is no longer analysed. Tip for
  backend developers on small machines: build with `CARGO_BUILD_JOBS=2` and keep ≥ 25 GB free; `target/` is ~5 GB.

**15 Dec 2026**
- **Clean up workspace (formerly Scan & Organize, Categories, Duplicates).** One sidebar item, **Clean up**, with tabs
  **Scan · Plan · Duplicates**. Tabs reuse the existing routes `?page=scan`, `?page=categories` (Plan) and
  `?page=duplicates`, so deep links, Back/Forward and `go("duplicates")` keep working. Each tab stays mounted, so
  filters and selection survive tab switches. Tab badges: Plan = `categorize_preview.actionCount`,
  Duplicates = `overview_summary.duplicates.groupCount`.
- **Scan tab.** One-line folder bar (folder picker, "Scanned … · N files · size", search, sort, filters, view, New scan);
  category chips (All files, To organise, Duplicates, Large, then each `FileKind` with `categories_summary` counts);
  a table with Name / Location / Size / Modified / Flags. Flags shown today: *Large* (size ≥ 500 MB), *Cloud file*
  (`isPlaceholder`), *Link* (`isSymlink`); *Duplicate/Keep* and *To organise →* only inside those filters (see B-9).
  Filtering, sorting and paging still use `files_list` exactly as before.
- **Duplicates tab.** Presentation-only redesign (same commands: `duplicates_*`, `regenerable_folders_*`,
  `folder_duplicates_*`, keep policies, previews).
- **Overview.** New order: Computer access panel → **Storage · Entire computer** (startup-disk total/used/free from
  `overview_summary.folders[].totalBytes/freeBytes`) → Opportunities → **Recent scans** (latest scan as a compact row
  with Rescan and expandable category totals) → Recent activity / Quick actions. Folder-scan figures are never shown as
  computer-wide figures.
- **Computer access (Phase 1, frontend-only).** Grant workflow authorises standard locations (Home, Desktop, Documents,
  Downloads, Pictures, Videos, Music — paths from the Tauri path API) one at a time through `folders_grant`, then
  indexes them sequentially with `files_scan`. Manage dialog: authorised / inaccessible / not authorised / exclusions
  (stated as unavailable), re-index, remove (`folders_revoke`). Status is always *Partial access* or *Not granted*;
  *Full access* is reachable only once B-1…B-4 exist. Code: `src/components/ComputerAccess.tsx`
  (`COMPUTER_ACCESS_COMMANDS` lists the commands the UI will switch to).
- **Computer access panel redesign (15 Dec).** The separate metrics strip (Indexed files / Accessible locations / Disk
  capacity) is gone. The panel now shows: computer name (`device_self`) + OS (`app_ping`) with a status badge →
  large authorised-location count (`folders_list`, available only) with a "standard folders" coverage meter (OS paths
  from the Tauri path API; hidden when paths can't be resolved) → compact location chips (first 4, *View all*) →
  *Authorise more locations* (primary) / *Manage access* → an indexing footer: `latestScan.filesScanned` indexed files ·
  *Incomplete* · last indexed `latestScan.finishedAt`, "from {folder} only, not the whole computer". Browse files was
  removed from the panel (lives in Clean up). No new backend need: a computer-wide figure and real last-sync time come
  with B-6 (`index_status`); *Full access* still waits on B-1…B-4.

- **Unified scope selection (15 Dec).** Clean up (Scan, Plan, Duplicates — which also hold Categories and Large
  files) now opens on *"What would you like to work with?"* with two choices: **All accessible files & folders** or
  **Choose a specific folder** (native picker through `folders_grant`, so nested folders work). Nothing is loaded or
  scanned until the user picks; the old "latest scan" is no longer shown by default. After choosing, a compact scope
  bar (*Entire computer* / *Desktop › Projects › Website*) with a *Change* menu replaces the cards. One shared model:
  `src/state/scope.ts` (`state.scopes.cleanup`), `src/components/ScopeGate.tsx`, and a frontend registry of the
  newest completed scan per folder (`src/backend/knownScans.ts`, filled from `scan://completed` and `scans_latest`)
  so switching to a folder that was already scanned doesn't rescan it. Scan/Plan/Duplicates share the scope; a
  scope change remounts their results so nothing from the previous scope can show. Overview cards that say
  *"from your last scan of …"* open Clean up focused on that folder.
  **Limitations (no simulation):** *All accessible* shows one authorised location at a time with a location strip
  (unindexed ones offer *Index*), because `files_list`, `categories_summary`, `categorize_preview` and
  `suggestions_list` are per scan; Duplicates in that mode use the existing `scope: "allFolders"`. Choosing a
  subfolder of an authorised folder creates its own grant and scan (B-13). Scan IDs per folder are remembered
  locally until B-11 exists.

- **"Authorise more locations" picker investigation (15 Dec).** Traced Overview → Grant dialog → `folders_grant` →
  `pick_folder` → `canonicalize` → `folder_grant`. The backend authorises exactly the folder returned by the OS
  picker (canonical path, symlinks resolved, dedupe on exact path) and never substitutes another. Root cause:
  `folders_grant` opens the picker with only a title and **no starting directory**, so macOS opens it in the last-used
  folder (usually Downloads). Clicking *Open* there authorises that folder (or returns the existing Downloads grant).
  The dialog then said "added as its own location" even when nothing was added, and the requested folder stayed
  unauthorised. Frontend fixes (no backend change):
  - the picker message names the exact path ("Select Pictures (/Users/…/Pictures), then click Open");
  - each row gets *Copy path* for ⌘⇧G;
  - an already-authorised result says nothing changed;
  - a newly authorised different folder asks *Keep* / *Remove it* (Remove calls `folders_revoke` for that grant only);
  - cancellation says "Nothing changed";
  - success shows the exact authorised path;
  - path comparison is Unicode-normalised (NFC).
  The app isn't sandboxed, so security-scoped bookmarks don't apply.
  Needs B-14 to open the picker in the right folder.

- **Overview access + storage, simplified (15 Dec, afternoon).** The computer header now has two buttons only:
  - *Grant computer access*: picker for the home folder, which covers Desktop, Documents, Downloads, Pictures,
    Movies and Music.
  - *Select a folder*.

  The user expects *Grant computer access* to raise a real macOS/Windows permission request for the whole computer.
  The backend can't do that today:
  - only `tauri_plugin_dialog` is registered and capabilities are `core:default` (no opener, so the UI can't even
    open System Settings);
  - `folders_grant` rejects volume roots;
  - there's no Full Disk Access check.

  **Highest-priority backend items: B-1 + B-4 (request/verify computer-wide access, open the Full Disk Access
  pane) and B-5/B-6 (index and categorise all authorised storage).** Until then the button uses the home-folder
  grant and says so.

  *Files by type* now sums the newest known scan of every authorised location. Nested locations are counted once,
  and unindexed ones are listed with *Index*. It shows what share of used disk space that covers. This is
  aggregated client-side from `categories_summary` per scan; B-5 should replace it.

- **Storage moved to Storage Analytics; Overview gets "FilePorter has saved you" (15 Dec, afternoon).**
  - *Insights → Storage Analytics* is now live in the desktop app (the rest of Insights stays *Soon*). It holds the
    disk figures, the per-location *Files by type* bar and the savings chart.
  - Overview shows the lifetime savings (`overview_summary.lifetime`) and an 8-week stacked chart from
    `history_list` (`succeeded` items by kind; undone/failed/cancelled excluded).
  - The chart counts items, not bytes, because `OperationSummary` has no byte totals (B-15).

- **Overview → impact dashboard (15 Dec, late afternoon).** New order:
  1. A welcome.
  2. *Your FilePorter impact*: `lifetime.bytesFreed` as "recovered" (Trash only; organising is shown separately and
     never counted as savings). A daily activity heatmap (4/8/12 weeks) built from `history_list`, paged up to 3,000
     rows; per-day tooltips split files cleaned up from files organised.
  3. The compact computer row.
  4. Storage.
  5. Opportunities as one row with actions revealed on hover.
  6. A recent-activity timeline from the same History rows.

  The savings bar chart now lives only in Storage Analytics. Per-operation "storage recovered" in the timeline
  needs B-15.

### Backend Team Requirements — Pending

All additive; every 0.7.0 command must keep working. List new commands in `app_ping.commands`.

| ID | Requirement | Expected behaviour | Acceptance criteria |
|---|---|---|---|
| B-1 | Computer-wide authorisation | `computer_access_status` → `{ state: notGranted \| partial \| granted, locations[], fullDiskAccess }`; `computer_access_grant` runs the OS flow and returns per-location results. | Never `granted` unless verified at call time; partial results explicit; no silent skips; status calls never trigger OS prompts. |
| B-2 | Batch standard-folder access | `computer_access_propose` lists existing standard locations (Home, Desktop, Documents, Downloads, Pictures, Movies/Videos, Music, other top-level user folders); `computer_access_grant(ids)` grants several without a picker per folder. | Only proposed locations skip the picker; volume roots still refused; idempotent; tests for granted/denied/missing/duplicate on macOS and Windows. |
| B-3 | Real permission status | Per location `granted \| denied \| notDetermined \| unavailable \| missing` from a read-only directory probe; Windows access-denied → `denied`. Add `NSDesktopFolderUsageDescription`, `NSDocumentsFolderUsageDescription`, `NSDownloadsFolderUsageDescription`, `NSRemovableVolumesUsageDescription`, `NSNetworkVolumesUsageDescription` to `Info.plist`. | `granted` only after a successful probe; no file contents read; < 200 ms typical; unit test per status. |
| B-4 | Full Disk Access detection + Settings deep link | macOS `fullDiskAccess: granted \| notGranted \| unknown` (metadata-only probe of a TCC-protected path); `open_privacy_settings({ pane: fullDiskAccess \| filesAndFolders })` opens allow-listed System Settings URLs; Windows → `notApplicable` / `E_UNSUPPORTED`. | No caller-supplied URLs; errors reported; `platform_capabilities` advertises support. |
| B-5 | Computer-wide disk and category statistics | `storage_summary` → every mounted local volume (name, mount point, total, free, `isSystem`) independent of granted folders, plus file-category totals across all indexed locations with `complete` and `indexedLocations`. | Disk figures available with no folder granted; category totals never presented as disk usage; `complete=false` until every authorised location is indexed. |
| B-6 | Persistent index across authorised locations | Background index reusing the scan job and SQLite rows; watcher updates rows incrementally (create/modify/rename/move/delete) instead of only marking stale; reconciliation after missed events/overflow/offline; `index_status` + `index://progress`; `files_list`, duplicates, large files, categorize accept `scope: allFolders`. | No full rescan for ordinary changes; survives restarts; paged queries only; tests per change type and for reconciliation. |
| B-7 | Revocation deletes indexed data; indexing exclusions | `folders_revoke` deletes the location's scans, file rows, hashes, duplicate groups, thumbnails and pending plans/suggestions (keeps History needed for Undo) and stops watching; new setting `indexExclusions { folders, patterns }` separate from `duplicateExclusions`. | **Never touches user files** (test asserts on-disk contents unchanged); revoked/excluded paths return no data and are never reported as indexed; batched, crash-safe deletion. |
| B-8 | Contract 0.8.0 | `CONTRACT_VERSION = 0.8.0`; `docs/contracts/0.8.0` + CHANGELOG; regenerated ts-rs bindings. | All 0.7.0 commands unchanged; bindings committed with no diff after regeneration; `cargo test` green on macOS and Windows. |
| B-9 | Per-file flags in `files_list` *(new 15 Dec)* | Optional fields on `FileItem`: `duplicateGroupId?`, `isSuggestedKeep?`, `organiseTo?` (planned destination), so the Scan table can flag every row without loading duplicate groups or a plan. | Present only after a duplicate check / for the current categorize settings; cheap (indexed join); no change for clients that ignore them. |
| B-10 | Count of files to organise without creating a plan *(new 15 Dec)* | `categorize_count({ scanId })` or `organisableCount` in `overview_summary`. Today Overview, the Plan tab badge and the "To organise" chip call `categorize_preview`, which stores a plan on every call. | Same number as `categorize_preview.actionCount`; no plan row written; < 100 ms for 100k files. |
| B-11 | Scan history per folder *(new 15 Dec)* | `scans_list({ limit })` → latest completed scan per granted folder (folderId, folderName, files, bytes, finishedAt, stale) for Overview → Recent scans. Today only `latestScan` exists, so Recent scans shows one row. | Sorted newest first; excludes revoked folders; paged. |
| B-12 | Computer-wide Opportunities *(new 15 Dec)* | Duplicate, large-file and organise totals in `overview_summary` across all indexed locations (depends on B-6). Today they cover the latest scan only and the UI says "From your last scan of …". | Totals match `scope: allFolders` queries; flagged incomplete while indexing. |
| B-13 | Subfolder scope on existing scans *(new 15 Dec)* | Optional `pathPrefix` (relative to the scanned folder) on `files_list`, `categories_summary`, `duplicates_list`, `categorize_preview`, `suggestions_list`; or `folders_resolve({ path })` returning the authorised ancestor + scan. Lets "Choose a specific folder" reuse the parent's index instead of a new grant + full scan of the subfolder. | Results match a fresh scan of the subfolder; no new grant needed when an ancestor is authorised; picker still required for unauthorised folders. |
| B-14 | Picker start folder for `folders_grant` *(new 15 Dec)* | Optional `startPath` on `GrantFolderRequest`; backend calls `picker.set_directory(startPath)` (rfd → `NSOpenPanel.directoryURL` / `IFileDialog::SetFolder`) after checking it is an existing directory. Optional `expectPath`: if the chosen canonical path differs, return it with `mismatch: true` **without granting** so the UI can ask before anything is authorised. | "Authorise Pictures" opens in Pictures; the picker still lets the user go anywhere; `expectPath` mismatch never writes a grant; invalid `startPath` falls back to the default without error. |
| B-15 | Bytes per History operation *(new 15 Dec)* | `bytesAffected` / `bytesFreed` on `OperationSummary` (moved/trashed bytes, excluding undone items), and optionally `history_stats({ from, bucket: week })`. | Sums match `lifetime.bytesFreed`; undo updates the totals; cheap to query for 6–12 months. |

### Frontend follow-ups once delivered
- B-1…B-4 → enable *Full access* state, batch grant, Full Disk Access status and "Open System Settings".
- B-5 → disk panel for all volumes even with nothing authorised; category bar on *Storage · Entire computer*.
- B-6/B-12 → computer-wide indexed-file count and last sync in the Computer access footer, indexing progress, Opportunities across the computer.
- B-7 → exclusions UI in Manage access; revoke copy updated.
- B-9 → Duplicate / To organise flags on every Scan row. B-10 → replace preview calls used only for counts.
- B-11 → multiple rows in Recent scans; replace the local per-folder scan registry (`knownScans.ts`).
- B-6 (`scope: allFolders` everywhere) → *All accessible files & folders* shows combined results instead of one location at a time.
- B-13 → nested-folder scope without a separate grant/scan.
- B-14 → open the picker in the requested folder; use `expectPath` instead of the Keep / Remove prompt after a mismatched grant.

### Delivered
- *(none yet from this section)*


## Contract 0.7.0 update — 14 Dec 2026

The frontend now targets contract **0.7.0** from backend `production` (v0.2.2) and uses every command in
`docs/frontend/handoff-*.md`: transfer resume/items/thumbnails, `device_self`, project-aware duplicates
(keep policies, keep/unkeep, all-folders scope, regenerable and identical folders, exclusions),
`overview_summary`, scan filters and `folder://changed`, organise layout/excludes/projects, category overrides,
rule match/triggers/reorder/`rule://suggested`, history filters/partial undo/prune/item thumbnails,
`suggestions_*` and `cleanup_preview`. Most of the "Outstanding requests" below are now delivered by the backend.
Features added in 0.7.0 are shown only when `app_ping.commands` lists them.

Notes for the backend team:
- `docs/contracts/0.7.0/*.md` are empty files; `CHANGELOG.md` lost its 0.4–0.6 entries.
- Fixtures: `app_ping.json` still reports contract 0.5.0 without `commands`, and `transfers_list.json`
  repeats `tx-18c`.
- Verified with mocked IPC built from `fixtures/commands`; native end-to-end testing is still needed.

### Request: rules across all folders, and "use existing folder or create a new one"

Product asks for (1) rules that apply to every granted folder, not one scan, and (2) a per-rule choice for
the destination's last folder: move into it when it already exists, or create a new folder ("T (2)") each run.

Today's frontend workaround: **Run on all folders** scans each available granted folder and previews the rule
for each, one plan at a time. When "use existing folder" is off, it scans the destination, picks a free name from
scanned file locations (empty folders aren't visible, so they can be reused by mistake), and previews a hidden,
disabled copy of the rule that targets that name, deleting it afterwards. The choice is stored per device in
`localStorage`, not in the rule.

Proposed contract (0.8.0):
- `rules_preview { ruleId, scanId? , folderIds? }`: without `scanId`, preview against the latest (or fresh) scan
  of each listed folder, or every available granted folder, returning one `Plan` (actions may span folders).
- `RuleAction` move/copy gains `existingFolder: "use" | "createNew"` (default `"use"`). With `"createNew"` the
  planner picks the next free name (`T`, `T (2)`, …) by checking the filesystem, and the plan's `to` paths use it.
- Triggered rules (`onChange`, `daily`) follow the same options.

## Earlier integration addendum — 13 Dec 2026

This addendum supersedes the historical prototype snapshot below. It describes the current
working trees, not a released or merged contract. For the agreed API, use the backend's
`docs/contracts/commands.md` and generated `bindings/` after the teams reconcile these changes.

### Baseline and delivery status

- The desktop frontend uses Tauri IPC and expects contract **0.6.0**. The browser-only prototype
  uses simulated data; it is not evidence that a backend feature works.
- The sibling backend working tree contains the `origin/develop` 0.6.0 duplicate, rule and
  pagination changes, plus local additions described below. These backend changes are **uncommitted**;
  they have not been merged or published as part of this handoff. Some files present on
  `origin/develop` are untracked in the current `main` working tree. Do not treat a diff that
  ignores untracked files as a complete integration.
- Backend team: integrate the existing work onto the appropriate backend branch, preserving the
  local additions and generated bindings. Review and test schema migrations 4–7, including upgrade
  from schema 3 and backup/recovery. The local desktop database was backed up before migration.
- The frontend imports types directly from the sibling backend `bindings/`; publish compatible
  generated bindings and update the advertised contract version when changes are agreed.

### Existing local backend additions to review and deliver

| Addition | Current behavior and acceptance requirements |
|---|---|
| `files_thumbnail({ id })` | Uses a scanned file ID, not a frontend-supplied path. Resolves within the granted root and rejects symlinks/placeholders. Returns a bounded PNG data URL or `null` when unsupported; other errors remain explicit. PNG/JPEG/GIF/WebP images are limited to 20 MiB source size and 512 px output. macOS additionally uses Quick Look for supported document/video formats, with a 2 GiB source limit and timeout. Other platforms currently return image previews only. Verify permissions, malicious/large files, Quick Look failures, and macOS/Windows behavior. |
| `operation_apply_selected({ planId, actionIds, confirmReplace })` | Applies **only** the selected actions from a categorization plan. Reject empty, duplicate or unknown IDs and non-categorization plans; revalidate paths and staleness. Require replacement confirmation only if a selected action replaces an existing file. Consume the original plan after applying; a new preview is needed for remaining actions. Preserve progress, partial/failure reporting, History and available Undo behavior. |

These are already implemented in the **local** backend working tree; they are not requests to
reimplement them from scratch. Review `crates/fp-fs/src/thumbnail.rs`,
`src-tauri/src/commands/files.rs`, `crates/fp-organize/src/plan.rs`,
`src-tauri/src/commands/organize.rs`, their registrations, tests, fixtures, and
`bindings/ApplySelectedRequest.ts` in the backend repository.

### Contract details the frontend currently relies on

- `duplicates_find` is an asynchronous job; `duplicates_list` returns the 0.6.0 paged
  `DuplicatesPage`, including global totals. Groups include at most 50 file records and a separate
  `fileCount`; unlisted copies must remain protected by the backend's keep-one-copy validation.
  `duplicates_preview`, rule save/list/delete/preview, and the normal preview/apply flow are
  available in the integrated backend. They are **not** implemented by the browser prototype.
- `categorize_preview`, `duplicates_preview` and `rules_preview` may return only the first 100
  actions and `nextActionsCursor`. The frontend fetches all remaining pages via `plan_actions`
  and refuses to apply an incomplete preview. `operation_detail` and duplicate groups are also
  paged. Preserve cursor, total-count and expiration semantics, and return errors for invalid or
  expired cursors/plans rather than silently returning incomplete results.
- Every operation remains preview-first; no file changes occur until the user explicitly confirms.
  Events use the operation ID and include progress and completed/partial/failed/cancelled outcomes.
  Keep the existing stale-plan, conflict, Trash/Recycle Bin, journal and Undo safeguards.
- Duplicate removal requires a review followed by a separate confirmation. The frontend now brings
  that confirmation into view and shows full affected paths. A reported removal failure has not
  yet been reproduced end-to-end in the native app; no new backend command is established as needed.
  Backend QA should verify actual Trash/Recycle Bin removal, per-file failures, refresh, and Undo
  with isolated fixtures on both platforms. Capture the error and operation ID if it still fails.
- `folders_grant` opens the native picker and returns no folder on cancellation; `files_scan`
  starts a scan only after a folder is selected. The recent **Choose a new folder** dropdown fix
  is frontend-only and requires no new backend command. Folder access grants remain immediate,
  separate from staged Settings changes.
- The frontend loads scan metadata and plan pages into memory for the global suggestions popup.
  For large scans, coordinate on bounded/paged recommendation delivery and cancellation rather
  than changing 0.6.0 paging shapes without a versioned contract.

### Outstanding requests for the backend team

The following are proposed follow-up work, not capabilities currently claimed by the popup:

1. **Duplicate suggestions:** agree how the assistant can consume real duplicate groups without
   automatically starting expensive detection or suggesting the last copy for removal. Existing
   `duplicates_find/list/preview` already support the Duplicates page; reuse them where suitable.
   The assistant's Duplicates filter currently has no recommendations or direct removal action.
2. **Cleanup and archive actions:** define safe, previewable actions for explicitly selected large
   or temporary files and, if supported, archiving. Currently these recommendations are review-only;
   the UI uses a 500,000,000-byte large-file threshold and conservative temporary extensions
   (`tmp`, `temp`, `part`, `crdownload`, `download`). These heuristics do not prove a file is safe
   to remove. Prefer Trash/Recycle Bin over permanent deletion, report exact affected files and
   per-file outcomes, and support Undo where technically possible. Agree supported platforms and
   confirmation semantics before exposing actions.
3. **Suggestion freshness and dismissal:** agree a scalable change-notification or invalidation
   contract for external file changes and scan replacements. Today the UI refreshes after FilePorter
   scan/operation events; external changes require a new scan. Dismissals are local to the webview,
   keyed by category, path, size and modified time. Define stable identities and persistence only
   if cross-device or backend-owned dismissal is required; do not silently reuse stale file IDs.
4. **Preview coverage:** discuss safe thumbnail support for selected transfer items and history
   entries that lack scanned file IDs, and Windows document/video previews. Do not accept arbitrary
   paths from the UI; specify authorization, size/resource limits and an unsupported-file fallback.
   The current backend does not expose a date-added field; distinguish it from creation time if added.
5. **Compatibility and validation:** add contract/version checks for the two local commands, generate
   fixtures and bindings, and exercise mixed versions, >100-action previews, >50-copy duplicate
   groups, stale/expired plans, concurrent changes, cancelled pickers, partial failures and undo on
   macOS and Windows. Confirm recovery after interrupted operations and failed migrations.

### Verification recorded for this integration

- Frontend production build and 23 Node tests passed.
- Backend isolated integration passed 11 IPC tests, including duplicate/rule workflows, and 25
  `fp-organize` tests, including selected categorization, duplicate safety and undo.
- The rebuilt local desktop reported contract 0.6.0, migrated to schema 7 and connected to the UI;
  a live duplicate check completed. Folder-picker interaction was checked with mocked desktop IPC.
  Full native end-to-end coverage, Windows and two-device sharing remain to be verified.

## Backend sign-off — 13 Dec 2026

**Status: signed off by the backend, contract 0.7.0** (fileporter-backend `develop`). Every item in the addendum above was reviewed. Each was built and tested, or is answered below; nothing is left open on the backend side. The frontend work these enable is listed in [`HANDOFF_2026-12-14.md`](HANDOFF_2026-12-14.md) (the latest update and handoff; it includes the 13 Dec handoff).

### Baseline and delivery

| Item | Result |
|---|---|
| Integrate the working-tree backend changes onto the right branch | Done. Backend PR #2 is merged into `develop`, with the 0.6.0 duplicate, rule and paging work. Icons now live in the backend repo and `frontendDist` uses the real folder name, so CI doesn't need a sibling checkout. |
| Review and test migrations 4–7, upgrade from schema 3, backup and recovery | Done. Migrations now run 1–11. **Before upgrading an existing database the backend saves a copy** (`fileporter.db.pre-<n>.bak`, the last 2 kept). Tests: `upgrade_backs_up_the_old_database` and `failed_migration_leaves_the_database_usable`. Checked on the real 300 MB desktop database: upgraded from schema 7 to 11 in about 3 s, with a backup written first. |
| Publish compatible bindings; update the contract version | Done. `/bindings` is regenerated (CI checks it's current). The contract is **0.7.0**, and the frontend check is updated in this PR. |

### Local backend additions

| Addition | Result |
|---|---|
| `files_thumbnail({ id })` | Merged and tested: IPC test plus fixture. It resolves only scanned file IDs inside granted folders and rejects symlinks and placeholders. Limits: 20 MiB / 512 px for images; Quick Look up to 2 GiB on macOS. Windows/Linux preview images only, and return `null` for documents and videos (documented). |
| `operation_apply_selected` | Merged and tested. It refuses empty, duplicate, unknown and non-categorise selections, and checks the plan isn't stale. Replace confirmation is needed only for a selected Replace. The plan is used up after applying. Progress, History and Undo are unchanged. New test: 150-action preview applied through it. |

### Contract details the frontend relies on

| Detail | Result |
|---|---|
| `duplicates_find` job; paged `duplicates_list` with totals; at most 50 files per group; unlisted copies protected | Kept. Test: a 60-copy group cleanup keeps a copy and can be undone. 0.7.0 adds project-aware groups. **Behaviour change:** the default list is the user's own files of 64 KB or more; see the new handoff, section 2. |
| Previews return the first 100 actions plus `plan_actions`; incomplete previews refused; errors for expired or invalid cursors | Kept. Tests: 150-action apply; expired plan; bad cursor. |
| Preview first; events with operation ID; stale, conflict, Trash, journal and Undo safeguards | Kept for every new action (`trashFolder`, `archive`, cleanup, partial undo). Every new change is journalled before it happens. |
| **Duplicate removal failure (not reproduced)** | **Found and fixed.** Every operation that only moves files to the Trash (duplicate removal, cleanup) showed **0 files** in History and in the operation detail, though the files really were moved and undo worked. Counting now includes Trash rows (except the one a Replace makes). Test `duplicates_trash_counts_in_history_and_undo` sends duplicates to the Trash through IPC with a real folder, checks the counts in both views, then undoes. |
| `folders_grant` returns nothing on cancel; scans start only after a folder is picked | Unchanged; no backend change needed. |
| The suggestions popup loads scan metadata and plan pages into memory | Answered with paged `suggestions_list` (below). The 0.6.0 paging shapes are unchanged. |

### Outstanding requests

| # | Request | Result |
|---|---|---|
| 1 | Duplicate suggestions without starting detection or suggesting the last copy | **Done.** `suggestions_list` kind `duplicates` reads only finished checks (`duplicatesChecked: false` otherwise, never starts one), and never suggests the copy that stays (`keepFileId`). Duplicate groups also carry `context`, `confidence`, `reason` and `preselect`, which the Duplicates screen uses in this PR. |
| 2 | Safe, previewable cleanup and archive actions | **Done.** `cleanup_preview { action: trash \| moveToFolder \| archive }` returns a normal plan applied with `operation_apply`, with per-file outcomes, History and Undo. Archive zips the files, checks every entry against the originals with BLAKE3, and only then moves the originals to the Trash; if anything fails, nothing changes. Undo puts the originals back, then trashes the zip. Archive undo is macOS only (Windows/Linux refuse it with a reason). It never deletes permanently and never removes the last copy of a duplicate. Large (≥ 500 MB, adjustable), temporary and old files are suggestion kinds. |
| 3 | Freshness and dismissal | **Done.** Granted folders are watched (`folder://changed`, `ScanSummary.stale`, setting `watchFolders`, capability `folderMonitoring: true`). Dismissals are stored in the backend (`suggestions_dismiss` / `suggestions_restore`) under a stable ID from folder, path, size and modified time, so a changed file comes back. Old file IDs after a rescan stay `E_NOT_FOUND` and are never reused. |
| 4 | Preview coverage | **Done.** `transfer_item_thumbnail` and `history_item_thumbnail` resolve paths from the backend's own records (sharing now records every sent and received file) and never accept a path from the UI. `FileDetail.addedAt` is the macOS "Date Added", separate from creation time. **Limit:** document and video previews on Windows return `null`; images work everywhere. |
| 5 | Compatibility and validation | **Done.** `app_ping().commands` lists every command, for feature detection; a test checks each command has a fixture. Tests added: >100-action previews, >50-copy groups, stale and expired plans, a concurrent change, a partial failure then undo, recovery after an interrupted operation, a failed migration, and duplicate Trash plus undo end to end. Windows and Linux are compiled and tested by CI on every push. |

### Also delivered (from the backend enhancement review)

- **Sharing:**
  - resume from the last verified byte, with automatic retry and `transfer_resume`;
  - a heartbeat that spots a lost link in 20 s;
  - keeps the computer awake during transfers;
  - a free-space check before accepting;
  - speed and time left;
  - `device_self` for manual add;
  - batched flush on Windows;
  - an upload limit and a default receive folder.
- **Overview, Scan, Organise, Rules, History:**
  - `overview_summary`;
  - list totals and filters;
  - organise by date, with code projects left out;
  - custom categories;
  - rules on change or daily (preview only);
  - rule order and any/all matching;
  - partial undo;
  - history filters and optional cleanup.
- **Duplicates:**
  - which copy to keep;
  - kept groups remembered;
  - exclusions;
  - dependency folders you can reinstall (`node_modules`…);
  - identical folders;
  - duplicates across all folders.
- **Not built:** similar photos and faster rescans. Faster rescans were measured: skipping unchanged folders would miss edited files and save little.

### Verification

- Backend, on the merged code:
  - `cargo fmt --check` and `cargo clippy --workspace --all-targets --all-features -D warnings` are clean;
  - **339 tests pass, 0 fail**;
  - the sharing and app tests passed 3 times in a row.
- Release-build timings on a real 194K-file Downloads scan:
  - first duplicates page 85–101 ms;
  - `suggestions_list` duplicates 73 ms;
  - `overview_summary` 89 ms in a debug build.
- Desktop app: rebuilt and restarted on the real database, which upgraded from schema 7 to 11 with a backup first. Duplicate groups are kept across restarts and not rebuilt.
- Frontend (this PR): `tsc`, 23 Node tests and `npm run build` pass.
- **Not covered here:** Windows and Linux run only in CI. Two-computer sharing over real Wi-Fi was tested with two nodes on one machine (drop, restart, tamper, heartbeat and bandwidth cases), not on two physical computers.

---

> Historical prototype snapshot: this document predates the backend integration and does not
> describe current live functionality. Use the backend's `docs/frontend/INTEGRATION_GUIDE.md`
> and `docs/contracts/` for the current contract.

> **Audience:** the backend (Rust / Tauri) developer.
> **Purpose:** describe everything the frontend implements today — screens, workflows, data the UI expects, and every point that must be connected to real backend services — so backend work can start without repeated clarification.
> **Source of truth:** this document was written by inspecting the code in this repository (`src/`, `src-tauri/`, `index.html`). Where something was requested but does **not** exist in the code, it is stated explicitly.
> **Date of inspection:** 12 Dec 2026 · frontend version `0.1.0`.

---

## 0. How to read this document

### 0.1 Status legend

Every feature in this document carries one of these labels.

| Label | Meaning |
|---|---|
| ✅ **Implemented** | Works fully in the frontend and needs no backend (e.g. theme switching, sidebar resize, table sorting). |
| 🟡 **Mocked** | UI and interaction flow are complete, but data comes from `src/data/mock.ts` or behaviour is simulated with timers / random values. **Needs a backend.** |
| 🟠 **Partial / inert** | Control is rendered but does nothing yet (no handler) or is only partly wired. |
| 🔒 **Planned (locked)** | Future-release screen or control. Rendered behind a "future work" overlay or hidden by the `SHOW_FUTURE` flag. |
| ⛔ **Not implemented** | Mentioned in requirements but not present in the frontend at all. |
| 📐 **Proposed contract** | API shapes, payloads and schemas suggested by this document. **Nothing in the backend exists yet; all contracts must be agreed before implementation.** |

### 0.2 Naming

* The product, window title, sidebar brand, Tauri `productName` and bundle identifier all use **FilePorter** (`com.fileporter.app`). Some external material (and the logo source file `FilePotter_Folder_Transfer_Logo_HQ.png`) uses **"FilePotter"**. This document uses **FilePorter** to match the code and UI. The final product name is an open decision (see §12).
* Feature names are quoted exactly as they appear in the UI: *Overview, Scan & Organize, Categories, Duplicates, Folder Rules, History & Undo, Nearby Devices, Send Files, Transfers & Inbox, Storage Analytics, AI Suggestions, Document Search, QR Pairing, Settings*.

### 0.3 Requested vs. actually present (read this first)

| Requested topic | What the code actually contains |
|---|---|
| "Seven themes" | **Six** themes exist: Graphite Dark, Midnight Blue, Aurora Purple, Emerald Dark, Cyber Cyan, Vice City – Neon Nights (§6). A seventh is not implemented. |
| Linux support | ⛔ The UI models only **macOS and Windows** (`type Platform = "mac" \| "win"`). Tauri 2 can target Linux, but no Linux-specific UI, copy, permissions or paths exist (§12). |
| "Smooth transitions between tabs and pages" | ⛔ **No page/tab transition animation exists.** Navigation swaps content instantly; only sidebar, colour, progress and toggle transitions exist (§5). §5 lists what is implemented and the *proposed* expectations. |
| "Managed assistant" | ⛔ No assistant/chat UI exists. The only related UI is the locked 🔒 **AI Suggestions** screen (§9). |
| "Fast file transfers" | 🟡 Transfer speed in the UI is a **static string** (`42 MB/s`). No transfer engine exists (§8). |
| "API endpoints and HTTP methods" | The architecture is **Tauri 2 + Rust**: the UI talks to the backend through **Tauri IPC commands (`invoke`) and events (`listen`)**, not HTTP. §10 gives proposed commands and, for completeness, an optional REST mapping. |
| Authentication | Local-first desktop app with **no user accounts**. "Auth" = OS folder permissions + device pairing/trust (§10.4). |

---

## 1. Project overview

### 1.1 What FilePorter is

FilePorter is a **local-first, cross-platform desktop application** with two pillars:

1. **Smart File Organisation** — scan a folder the user grants access to, categorise files by type, detect exact duplicates (by checksum), apply user-defined folder rules, and record every change in a history with **Undo**. Every bulk change is **previewed before it happens**.
2. **Universal File Sharing** — discover nearby computers running FilePorter on the same network, **pair** them once by comparing a 6-digit code, then **send/receive files and folders** with receiver approval, end-to-end encryption and checksum verification.

Privacy principle (from the original project brief and repeated throughout the UI copy): file operations happen **on the user's device**; FilePorter only looks inside folders the user explicitly chooses, and scans read metadata only.

### 1.2 Core features and their status

| Area | Feature | Status |
|---|---|---|
| Organise | Folder scan with progress, results table, search/filter/sort | 🟡 Mocked (scan is simulated; table filtering/sorting ✅) |
| Organise | Categories by file type + "Organize by category" | 🟡 Mocked |
| Organise | Exact-duplicate detection & removal | 🟡 Mocked (grouping logic runs on mock checksums) |
| Organise | Folder Rules (create/edit/delete/toggle/preview/apply) | 🟡 Mocked |
| Organise | History & Undo | 🟡 Mocked |
| Share | Nearby device discovery & pairing | 🟡 Mocked |
| Share | Send Files wizard (6 steps) | 🟡 Mocked |
| Share | Transfers & Inbox (receive, conflicts, history) | 🟡 Mocked |
| App | Settings (path display, themes, etc.) | ✅ / 🟠 mixed (§3.14) |
| App | Six dark themes, persisted | ✅ Implemented |
| App | Collapsible, resizable sidebar, persisted | ✅ Implemented |
| Future | Storage Analytics, AI Suggestions, Document Search, QR Pairing | 🔒 Planned (locked screens) |

### 1.3 Platforms

| Platform | UI support today | Notes |
|---|---|---|
| macOS | ✅ Modeled | Copy and dialogs reference Finder, Trash, Privacy & Security, Bonjour/mDNS, Local Network permission, macOS firewall. |
| Windows | ✅ Modeled | Copy references Explorer, Recycle Bin, Controlled Folder Access, Defender Firewall, Private network profile, 260-char paths. |
| Linux | ⛔ Not modeled | No copy, permissions, or path formats. Requires product decision (§12). |

In the prototype the platform is **switched manually** with the *Platform* toggle in the top bar (§3.0). In production the backend must report the real OS (`platform_capabilities()`, §10).

### 1.4 Current state in one sentence

The frontend is a **complete, clickable prototype** of every first-release screen with **mock data and simulated backend behaviour**; no Tauri command is called yet, and the Rust side (`src-tauri/src/lib.rs`) contains only the default Tauri builder with the `opener` plugin.

---

## 2. Frontend architecture

### 2.1 Technology stack (from `package.json`, `vite.config.ts`, `src-tauri/`)

| Layer | Technology | Version (manifest) | Notes |
|---|---|---|---|
| Desktop shell | **Tauri 2** | `@tauri-apps/cli ^2`, `tauri = "2"` | Window 1440×900, min 1100×700 (`tauri.conf.json`). CSP is `null`. |
| Tauri JS API | `@tauri-apps/api` | `^2` | **Installed but not used yet** (no `invoke`/`listen` calls in `src/`). |
| Tauri plugin | `@tauri-apps/plugin-opener` / `tauri-plugin-opener` | `^2` / `2` | Registered in Rust; not used by the UI yet (candidate for "Show in Finder/Explorer"). |
| UI framework | **React** | `^19.1.0` | Function components + hooks, `React.StrictMode`. |
| Language | **TypeScript** | `~6.0.3` | `strict`, `noUnusedLocals/Parameters`. |
| Bundler / dev server | **Vite** | `^8.0.16` | Dev server fixed at `http://localhost:1420` (`strictPort`). |
| Styling | **Tailwind CSS v4** (`@tailwindcss/vite`) + a hand-written design system in `src/index.css` | `^4.3.5` | Tailwind **preflight is intentionally disabled**; spacing tokens pinned to px (§2.7). |
| State | React Context + `useState`, updates via **Immer** `produce` | `immer ^11.2.14` | No Redux/Zustand. |
| Icons | **lucide-react** | `^1.91.0` | Sidebar navigation icons only (§4.5). Page content still uses emoji glyphs from the prototype. |
| Routing | **None (no router library)** | — | Navigation is a `page: PageKey` value in app state (§2.4). |
| Rust crates | `tauri`, `tauri-plugin-opener`, `serde`, `serde_json` | — | No business logic yet. |

Commands:

```bash
npm install
npm run dev          # browser preview at http://localhost:1420 (UI only)
npm run tauri dev    # desktop app (requires Rust toolchain)
npm run build        # tsc + vite build → dist/
```

### 2.2 Directory structure

```
FilePorter-Frontend/
├─ index.html                 Applies saved theme before first paint (inline script); favicon
├─ app-icon.png               1024×1024 transparent master logo (source for `tauri icon`)
├─ public/favicon.png
├─ docs/FRONTEND_BACKEND_HANDOFF.md   ← this file
├─ src/
│  ├─ main.tsx                React root (StrictMode)
│  ├─ App.tsx                 Shell layout, page host, future-lock overlay, keyboard shortcuts, persistence effects
│  ├─ index.css               Tailwind imports + design tokens + all component classes + theme palettes
│  ├─ config.ts               SHOW_FUTURE flag
│  ├─ types.ts                Shared domain types (FileItem, Rule, Device, Transfer, …) and PageDef
│  ├─ assets/logo.png         In-app logo (256 px, transparent)
│  ├─ data/
│  │  ├─ mock.ts              ALL mock data: files, rules, history, devices, transfers, send pool, NAV
│  │  └─ themes.ts            Theme list, loadTheme/applyTheme, localStorage persistence
│  ├─ lib/
│  │  ├─ format.ts            fmt (bytes), formatPath, dupGroups, isDupSelected, sum, OS wording helpers
│  │  ├─ sidebarPrefs.ts      Sidebar width/collapse limits, drag resolution, persistence
│  │  └─ cx.ts                className joiner
│  ├─ state/
│  │  ├─ AppContext.tsx       AppState, initial state, ModalSpec union, toasts, live region, navigation
│  │  └─ useActions.ts        Cross-screen flows + ALL simulated backend behaviour (timers)
│  ├─ components/
│  │  ├─ TopBar.tsx           Prototype bar: platform switch, "Screen notes" toggle
│  │  ├─ WindowChrome.tsx     Simulated macOS / Windows title bar
│  │  ├─ Sidebar.tsx          Navigation, collapse toggle, resize grip
│  │  ├─ PageChrome.tsx       PageHeader + SpecPanel ("About this screen")
│  │  ├─ ModalHost.tsx        Renders the active dialog from ModalSpec
│  │  ├─ Toasts.tsx           Toast stack
│  │  └─ ui.tsx               FutureChip, StatusChip, EmptyBox, StateSwitch, Kbd, NeedScan, CollisionSelect
│  ├─ dialogs/                Scan, Operation, Duplicate, Rule, Device, Transfer dialogs
│  └─ pages/                  One file per screen + index.ts registry (PAGES)
└─ src-tauri/                 Rust crate (default builder only), tauri.conf.json, capabilities, icons
```

### 2.3 Component tree

```mermaid
graph TD
  main[main.tsx] --> App
  App --> AppProvider["AppProvider: state, modal, toasts, live region"]
  AppProvider --> Shell
  Shell --> TopBar
  Shell --> Window[.window]
  Window --> WindowChrome
  Window --> Body[.body]
  Body --> Sidebar
  Body --> Main[main]
  Main --> PageHeader
  Main --> Content[".content → PageContent"]
  Content -->|future page and SHOW_FUTURE off| FutureLock[Locked overlay + faded preview]
  Content -->|otherwise| PageBody["PAGES[page].Body"]
  Body --> SpecPanel["SpecPanel (About this screen)"]
  Window --> ModalHost --> Dialog["dialogs/* by ModalSpec.type"]
  Window --> Toasts
  Window --> LiveRegion["aria-live region"]
```

### 2.4 Routing / navigation model

* There is **no URL routing**. `AppState.page: PageKey` selects the screen; `PAGES` in `src/pages/index.ts` maps each key to a `PageDef`.
* `PageKey` values: `overview, scan, categories, duplicates, rules, history, devices, send, transfers, storage, ai, search, qr, settings`.
* `go(page)` (in `AppContext`) sets `page` and increments `navTick`; an effect in `App.tsx` then **resets the content scroll to top and moves keyboard focus to the content pane** (`#content`, `tabIndex=-1`).
* Each `PageDef` contains: `title`, `sub` (subtitle), optional `future`, `spec` (screen notes: purpose, available features, flow, placeholder backend commands, states), optional `Head` (header slot, used for the *Preview state* switcher) and `Body`.
* The current page is **not persisted**; the app always opens on *Overview*.

### 2.5 State management

Single React context (`src/state/AppContext.tsx`):

| Piece | Description |
|---|---|
| `AppState` | One object holding all UI and (mock) domain state: `plat, page, navTick, pathMode, theme, sidebar, showSpec, scan, files, filter, q, sort, states, dupSel, history, rules, devices, selDevice, send, transfers, incoming, selCat, expandedHistory, removedDuplicates, docQuery, op`. |
| `update(recipe)` | Immer-based updater: `update(s => { s.files = … })`. |
| `go`, `setPreviewState` | Navigation and forced demo state per page. |
| `pathOf(dir, name)` | Formats a location according to `plat` + `pathMode` (§3.14). |
| Modal API | `openModal(spec)`, `closeModal()`, `modal`, `modalKey` — a discriminated union `ModalSpec` (16 dialog types). |
| Toast API | `toast(msg, action?, fn?, ms = 5000)`, `dismissToast(id)`. |
| Live region | `announce(text)` → visually hidden `aria-live="polite"` element. |

Cross-screen flows live in `src/state/useActions.ts` (`useActions()` hook): `pickFolder, startScan, cancelScan, applyOp, cancelOp, undoOp, doUndo, dupConfirm, runDup, selectSuggestedDuplicates, rulePreview, pair, pairEnd, resetSend, startTransfer, confirmCancelTransfer`. **This file is the main seam where backend calls will replace timers** (§11).

Persistence today (browser/webview `localStorage` only):

| Key | Value | Owner |
|---|---|---|
| `fileporter.theme` | theme id string, e.g. `"midnight"` | `data/themes.ts`, read early by `index.html` |
| `fileporter.sidebar` | JSON `{ "collapsed": boolean, "width": number }` | `lib/sidebarPrefs.ts` |

Everything else (scan results, rules created, history, devices, path mode, settings) **resets on reload**.

### 2.6 Reusable components and patterns

| Component / class | File | Used for |
|---|---|---|
| `FutureChip` | `components/ui.tsx` | "FUTURE" dashed pill. |
| `StatusChip` | `components/ui.tsx` | Maps `OpStatus` → chip: completed (green), partial (amber), undone (grey), failed (red), cancelled (amber). Used by History, Overview, Transfers. |
| `EmptyBox` | `components/ui.tsx` | Icon + title + text + actions for empty/error states. |
| `StateSwitch` | `components/ui.tsx` | Prototype-only "Preview state" pills in page headers. |
| `NeedScan` | `components/ui.tsx` | Empty state for screens that require a scan first. |
| `CollisionSelect` | `components/ui.tsx` | "If a name already exists" policy picker: `keep` (Keep both, add " (2)"), `skip`, `replace`. |
| `Kbd` | `components/ui.tsx` | Keyboard key glyph. |
| CSS classes | `index.css` | `.card, .btn(.pri/.dan/.ghost/.sm), .chip(.ok/.warn/.err/.info/.mute/.future), .banner(.ok/.warn/.err/.info/.future), .bar, .stepper, .dev, .optc, .toggle, .dupg, .empty, .spin, .pulse, .kbd, .modal, .toast, .themec` |

Dialogs (`ModalSpec.type` → component):

| Type | Component | Purpose |
|---|---|---|
| `pickFolder` | `PickFolderDialog` | Stand-in for native folder picker (Downloads, Desktop, Documents, Pictures). |
| `permission` | `PermissionDialog` | OS access prompt: *Allow* / *Don't Allow*. |
| `categoryPreview` | `CategoryPreviewDialog` | Preview of category moves + collision policy. |
| `operation` | `OperationDialog` | Progress for any bulk operation, with Cancel. |
| `confirmReplace` | `ConfirmReplaceDialog` | Mandatory acknowledgement before "Replace existing". |
| `undo` | `UndoDialog` | Confirm undo of a history entry. |
| `keepOneCopy` | `KeepOneCopyDialog` | Guard when every copy in a duplicate group is selected. |
| `duplicatesConfirm` | `DuplicatesConfirmDialog` | Confirm Trash / review-folder move. |
| `ruleEdit` | `RuleEditDialog` | Create / edit / delete rule. |
| `rulePreview` / `ruleNoMatch` | `RulePreviewDialog` / `RuleNoMatchDialog` | Preview of rule matches / zero-match notice. |
| `pair` | `PairDialog` | Outgoing pairing with 6-digit code. |
| `forget` | `ForgetDeviceDialog` | Un-trust a device. |
| `incomingPair` | `IncomingPairDialog` | Another device wants to pair. |
| `cancelTransfer` | `CancelTransferDialog` | Confirm cancelling an outgoing transfer. |
| `incomingConflict` | `IncomingConflictDialog` | Filename conflict on receive: Keep both / Replace / Skip. |

Dialog behaviour: rendered inside `.window` over a scrim; `Esc` closes; focus moves to the element with `data-focus` (else first button) when a dialog opens; each opening remounts the dialog (fresh local state). Clicking the scrim does **not** close dialogs.

### 2.7 Styling system

* `src/index.css` imports Tailwind's **theme** and **utilities** layers only (no preflight) so browser defaults match the original prototype.
* The prototype's design system lives in `@layer components`; Tailwind utilities (e.g. `mt-2`, `w-[260px]`) override it where used.
* Because `html { font-size: 14px }`, Tailwind's rem-based tokens are pinned: `--spacing: 4px`, `--radius-lg: 8px`, `--radius-xl: 12px`.
* All colours come from CSS custom properties (§6.3), switched by `<html data-theme="…">`.
* Breakpoint: `@media (max-width:1250px)` collapses 3- and 4-column grids to 2 columns. Theme picker uses container queries (§3.14).

### 2.8 Accessibility features already implemented

* Sidebar buttons expose `aria-current="page"`; icons are `aria-hidden` (Lucide default), so accessible names are the labels.
* Resize grip is a focusable `role="separator"` with `aria-valuemin/max/now`, keyboard-adjustable (§4.3).
* Dialogs use `role="dialog"` + `aria-modal`; progress bars use `role="progressbar"`.
* Toast and completion messages are announced through a polite live region.
* Visible focus outline (`2px solid var(--focus)`) on buttons, inputs, selects and `[tabindex]`.
* `prefers-reduced-motion: reduce` disables sidebar transitions.
* Theme palettes were checked for WCAG AA text contrast (≥ 4.5 : 1 for body text).

---

## 3. Page-by-page documentation

Each screen below lists: **status**, **purpose**, **UI components**, **actions**, **states**, **data the UI expects**, and the **workflow**. The "placeholder backend commands" are quoted verbatim from each page's `spec.cmds` (shown in the in-app *About this screen* panel); they are **names only — no contract has been agreed** ("Names are placeholders until agreed in `/docs/contracts`").

### 3.0 Global shell (present on every screen)

| Element | Status | Description | Production note |
|---|---|---|---|
| **Top bar** (`TopBar.tsx`) | ✅ prototype-only | "FilePorter prototype · clickable flows (mock data, no backend) · future-release screens locked"; **Platform** switch (macOS / Windows); **ⓘ Screen notes** toggle. | Remove or hide in production; platform must come from the OS. |
| **Window chrome** (`WindowChrome.tsx`) | ✅ prototype-only | Simulated title bar: macOS traffic lights + centred "FilePorter", or Windows logo + "FilePorter" + — ☐ ✕. Purely visual (buttons do nothing). | Decide native vs custom title bar (§12). |
| **Sidebar** | ✅ | See §4. | — |
| **Page header** (`PageHeader`) | ✅ | Title, subtitle, *FUTURE* chip for future pages, and optional header slot (Preview-state switcher). | — |
| **About this screen** (`SpecPanel`) | ✅ prototype-only | 340 px right panel: purpose, "What's available here", user flow, states to design & test, placeholder backend contract. Toggled by *Screen notes*. | Developer documentation; remove from production UI. |
| **Preview state switcher** (`StateSwitch`) | ✅ prototype-only | Pills that force a page into a demo state (e.g. *Empty*, *Error*, *Cancelled*). Present on Scan, Duplicates, Folder Rules, History, Nearby Devices, Send Files. | These states must instead be driven by real backend results/errors. |
| **Toasts** | ✅ | Bottom-right stack; default 5 s, operation toasts 8 s with an *Undo* action. | Same behaviour; backend events trigger them. |
| **Keyboard** | ✅ | `⌘/Ctrl + O` → go to Scan & open folder picker; `Esc` → close dialog. | `⌘F`, `⌘Z` are listed in Settings but **not implemented** (🟠). |

---

### 3.1 Overview (`pages/Overview.tsx`) — 🟡 Mocked

**Purpose:** home dashboard with three headline counts and recent activity.

| UI component | Data | Action |
|---|---|---|
| Card "Files scanned" | `files.length` or "—" before any scan | **Scan a folder** / **Browse files** → Scan & Organize |
| Card "Duplicate groups" | number of duplicate groups, "—" before scan | **Review duplicates** → Duplicates |
| Card "Trusted devices nearby" | count of devices with `state = trusted` | **Send files** → Send Files |
| "Recent activity" list | first 4 history entries: status chip, title, kind, time | **See full history →** → History & Undo |
| Suggestions card | 🔒 hidden (`SHOW_FUTURE = false`): "Free up 137 MB", "Create Finance › 2026" | Review / See suggestion |

States: *First run (no folder scanned)*, *Returning user*.
Placeholder commands: `history_list(limit: 3)`, `devices_list(state: trusted)`.

**Expected data:** latest scan summary (file count, duplicate group count), trusted+online device count, last N operations.

---

### 3.2 Scan & Organize (`pages/Scan.tsx`) — 🟡 Mocked

**Purpose:** entry point for organisation. The user grants access to one folder, the backend scans it and streams progress, then the file browser shows results. *"FilePorter reads metadata only and never changes files during a scan."*

**States (`scan.state` + forced preview states):**

| State | UI |
|---|---|
| `idle` | Empty state "Scan a folder to get started" · **Choose folder…** · shortcut hint `⌘ + O` / `Ctrl + O`. |
| Folder picker | Dialog listing Downloads, Desktop, Documents, Pictures (mock for native picker). **Choose** → permission dialog. |
| Permission | "Allow FilePorter to access "{folder}"?" with OS-specific copy. **Allow** → scanning. **Don't Allow** → *Error* state. |
| `scanning` | Card: spinner, "Scanning {folder}…", "{n} of 3,880 files", progress bar, current file path, **Cancel scan**, note "Reading names, sizes, dates and checksums". |
| `results` | Green banner "Scan of **{folder}** complete · N files · total size · K duplicate groups found · Review →"; toolbar (search, type filter, "{n} shown", **Scan another folder**); table. |
| Empty (preview) | "This folder is empty" + **Choose another folder**. |
| Error (preview / Don't Allow) | Red banner "FilePorter can't read "Downloads"." with OS-specific fix instructions, **Open System Settings** / **Open Windows Security** (🟠 inert), **Try again**, code `E_PERMISSION_DENIED · retryable`. |
| Cancelled | Amber banner "Scan cancelled. 1,204 of 3,880 files were scanned…" + **Scan again**, **Choose different folder**. Partial results are intentionally **not shown**. |

**Results table columns:** Name (icon + name) · Type (category chip) · Size · Modified · Location.
✅ Implemented client-side: case-insensitive name search, type filter (All + 7 categories), sortable Name/Type/Size/Modified (click toggles ▲/▼).

**Simulation:** progress advances every 180 ms by 4–11 %; at 100 % the result is always the same 20 seed files (`SEED`) regardless of chosen folder; "3,880 files" is a fixed number.

Placeholder commands: `files_scan(folder) → operationId`, `event scan://progress {operationId, scanned, total}`, `event scan://completed`, `files_cancel(operationId)`, errors `E_PERMISSION_DENIED`, `E_PATH_NOT_FOUND`.

**Expected data per file** (current `FileItem`): `id`, `name`, `t` (category key), `size` (bytes), `mod` (`YYYY-MM-DD`), `dir` (folder segments relative to the user's home, e.g. `["Downloads","Work"]`), `hash` (checksum prefix).

```mermaid
sequenceDiagram
  actor U as User
  participant UI
  participant BE as Backend (proposed)
  U->>UI: Choose folder… (⌘/Ctrl+O)
  UI->>BE: native folder picker + OS permission
  alt denied
    BE-->>UI: E_PERMISSION_DENIED
    UI-->>U: Error banner (retryable)
  else granted
    UI->>BE: files_scan(folder)
    BE-->>UI: operationId
    loop throttled
      BE-->>UI: scan://progress {scanned,total,currentPath}
    end
    BE-->>UI: scan://completed {scanId, summary}
    UI->>BE: fetch files for scanId
    UI-->>U: Results table
  end
  U->>UI: Cancel scan
  UI->>BE: files_cancel(operationId)
  BE-->>UI: scan://cancelled {scanned,total}
```

---

### 3.3 Categories (`pages/Categories.tsx`) — 🟡 Mocked

**Purpose:** smart categorisation by file type; organise a whole folder by category in one reviewed step.

| UI component | Behaviour |
|---|---|
| Header row | "Based on the last scan of **{folder}**" · **Organize by category…** |
| 7 category cards (4-column grid) | Icon, name, file count, total size, extension list. Click → selected (outlined) and shows file table below. |
| Selected-category table | Name · Size · Current location · Would move to (`{scanFolder} › {Category}`). |
| Without a scan | `NeedScan` empty state → Go to Scan & Organize. |

**Category catalogue** (`CATS` in `data/mock.ts`):

| Key | Name | Extensions (display) | Colour (Storage chart) |
|---|---|---|---|
| `doc` | Documents | pdf, docx, pptx, xlsx, txt | `#0f766e` |
| `img` | Images | jpg, png, heic, svg | `#2563eb` |
| `vid` | Videos | mp4, mov, mkv | `#9333ea` |
| `aud` | Audio | mp3, wav, m4a | `#db2777` |
| `zip` | Archives | zip, rar, 7z, dmg | `#ea580c` |
| `code` | Code | js, py, json, sh | `#475569` |
| `other` | Other | anything else | `#a3a3a3` |

**"Organize by category…" workflow:** preview dialog (wide) → amber banner for name conflicts (mock: `project-assets (2).zip` already exists in Archives) → table File / From / To with `conflict` chip → **If a name already exists** policy (`keep` default, `skip`, `replace`) → **Move N files** → if `replace`, mandatory *Replace existing files?* acknowledgement → progress dialog → History entry (kind `Categorize`) + toast with **Undo**.

Placeholder commands: `categorize_preview(folder) → PlannedOperation[]`, `operation_apply(planId) → operationId`, `event op://progress`, `operation_undo(operationId)`.
States: *No scan yet, Categories, Preview, Applying, Completed, Partial success*.

---

### 3.4 Duplicates (`pages/Duplicates.tsx`) — 🟡 Mocked

**Purpose:** review **exact** duplicate groups (identical checksum, any name) and safely remove extra copies. One copy per group is always kept.

| UI component | Behaviour |
|---|---|
| Sticky action bar | "{n} groups · {k} copies selected · frees {size}" · **Select suggested** · **Clear** · **Move to review folder…** · **Move {k} to Trash…** / **Recycle Bin…** (disabled when nothing selected). |
| Group card (`.dupg`) | Header: icon, name, "{n} copies · {size} each · checksum {hash}…", chip *Keeping N* (green) or *At least one copy must be kept* (red). Rows: checkbox, name, *oldest – suggested keep* chip on the first copy, location, modified date. |
| Partial-success banner (preview state) | "12 of 14 duplicates moved to Trash. 2 were skipped… (E_FILE_IN_USE)" + **Retry 2 files** (🟠 inert) + **See details** → History. |
| Empty states | *No duplicates found* (preview) · *No duplicates left* + **Open History** (after removing all). |

**Selection rules (✅ implemented client-side):** by default every copy **except the first in each group** is selected; user overrides are stored per file id. If any group has all copies selected, the confirm action opens *Keep at least one copy* instead of proceeding.

> ⚠️ "oldest – suggested keep" is currently just the **first file in scan order**, not computed from dates. The backend should define the keep-suggestion rule (§12).

**Confirm dialog:** Trash mode — "They will go to the {Trash|Recycle Bin}, not be permanently deleted. You can Undo from History…"; review-folder mode — moved to `{scanFolder} › FilePorter Duplicates`. Lists up to 6 files + "…and N more", "Space freed".
**On completion:** History entry (kind `Duplicates`, title "Removed N duplicate files" / "Moved N duplicate files"), removed files disappear from the file list and counts; Undo restores them.

Placeholder commands: `duplicates_find(scanId) → DuplicateGroup[]`, `operation_preview / operation_apply`, `event op://progress`, `operation_undo`, `E_FILE_IN_USE (partial)`.
States: *No duplicates, Groups, Confirming, Running, Completed, Partial success*.

---

### 3.5 Folder Rules (`pages/Rules.tsx`, `dialogs/RuleDialogs.tsx`) — 🟡 Mocked

**Purpose:** user-defined rules describing where files should go; every rule is previewed before it changes anything.

| UI component | Behaviour |
|---|---|
| **＋ New rule** | Opens editor. |
| Rules table | On (toggle) · Rule (name) · When (condition text) · Then (action text) · **Edit** · **Preview & apply** (disabled when rule is off). |
| Footer note | "Rules run in list order. A file matched by one rule is not touched by later rules in the same run." |
| Auto-run toggle | 🔒 hidden: "Run rules automatically when new files arrive". |
| Empty (preview) | "No rules yet" + **Create your first rule**. |

**Seed rules:**

| id | Name | On | When | Then |
|---|---|---|---|---|
| 1 | Invoices to Finance | ✅ | Name contains "invoice" | Move to Documents › Finance |
| 2 | Screenshots to Pictures | ✅ | Name starts with "Screenshot" | Move to Pictures › Screenshots |
| 3 | Old installers | ❌ | Extension is dmg / exe / msi | Move to Downloads › Installers |

**Rule editor fields:**

| Field | Control | Options / validation |
|---|---|---|
| Rule name | text, required | Error "Give the rule a name and a condition value." |
| When a file… | select + text value (required) | `name contains`, `extension is`, `is older than (days)`, `is larger than (MB)` |
| Then… | select + destination text + **Browse…** (🟠 inert) | `Move to`, `Copy to`, `Rename using pattern`; destination default "Sorted"; segments split on `›`, `/`, `\` |
| Apply to folder | select (🟠 not used) | `{last scanned folder or Downloads}`, Desktop |
| Delete rule | (edit mode only) | Removes immediately + toast "Rule deleted" (no confirmation). |

> ⚠️ **Mock limitation:** whatever condition type is chosen, matching is implemented as *"file name contains any of the comma-separated values (case-insensitive)"*. "Older than", "larger than", "extension is", "Copy to" and "Rename using pattern" have **no real semantics yet** — the backend must implement them (§7.4).

**Preview & apply:** wide dialog "Preview: {rule}" · "{n} files match · {condition} → {action}" · table with per-file checkboxes (🟠 not honoured — all matches are applied) · collision policy · **Apply to N files** → progress → History (kind `Rule applied`) + Undo toast. Zero matches → "No files match "{rule}". Nothing would change."

Placeholder commands: `rules_list / rules_save / rules_delete`, `rules_preview(ruleId, folder) → PlannedOperation[]`, `operation_apply(planId)`, `event op://progress`.
States: *No rules, Rule list, Editor (with validation), Preview: 0 matches / N matches, Applying, Done*.

---

### 3.6 History & Undo (`pages/History.tsx`) — 🟡 Mocked

**Purpose:** operation journal — the single place to review and reverse changes. *"Undo is only offered while every affected file is still where FilePorter put it."*

| Column | Content |
|---|---|
| When | e.g. "Today, 11:42", "Just now" (display strings in mock) |
| Type | `kind`: Rule applied, Duplicates, Categorize, Rename, Copy |
| What | **title** + operation id (monospace) |
| Files | count |
| Status | `StatusChip`: completed / partial / undone / failed / cancelled |
| (action) | **↩ Undo** when `undo = true`, otherwise "—" |

Click a row → expands a detail line (`detail` text, e.g. "Undo window closed: 34 files have since been changed by other apps…"). **Undo** → confirm dialog ("{n} files will be put back… If any file has been changed since, it will be skipped and listed.") → entry becomes *Undone*; for `Duplicates` entries the removed files are restored to the list.

Seed history covers all statuses: `op-7f21` completed+undo, `op-7e90` partial+undo, `op-7d11` completed without undo (files changed since), `op-7c02` undone, `op-7b55` failed (`E_DEST_UNAVAILABLE`).

Placeholder commands: `history_list(limit, cursor)`, `operation_detail(operationId)`, `operation_undo(operationId)`, `E_UNDO_UNAVAILABLE (files changed since)`.
States: *Empty history, List, Undo in progress, Undo partial*.

> 🟠 Undo is instantaneous in the mock (no progress dialog, never partial). The "Undo in progress / Undo partial" states are specified but not rendered yet.

---

### 3.7 Nearby Devices (`pages/Devices.tsx`, `dialogs/DeviceDialogs.tsx`) — 🟡 Mocked

**Purpose:** discovery and secure pairing. *"Pairing creates a trusted, encrypted link; both users compare a 6-digit code."*

Layout: status row (spinner "Searching continuously on this network" + **Simulate incoming pairing request**) and a two-column grid: device list (left) and detail card (right).

| Device list row | Detail card |
|---|---|
| Avatar icon, name, "{OS} · {last seen}", state chip | Name + state chip; table System / Address / Status / Fingerprint (`7F:A2:19:C4:…:0B` when trusted, otherwise "Shown after pairing"); state-specific actions |

**Device states** (`DeviceState`) and detail-card actions:

| State | Chip | Actions |
|---|---|---|
| `trusted` | Trusted (green) | **Send files to this device** (→ Send Files, device preselected; jumps to step 3 if items already chosen) · **Forget device** (confirm → state becomes `new`) |
| `new` | New (info) | Explanation + **Pair with this device** |
| `pairing` | Pairing… (amber) | (dialog open) |
| `failed` | Pairing failed (red) | Red banner + **Try pairing again** |
| `unavailable` | Unavailable (grey) | Info banner "hasn't been seen for a while…"; row is dimmed and not selectable as a send target |

Seed devices: Pavan's MacBook Pro (trusted, macOS 15, 192.168.1.24) · DESKTOP-OPS-02 (trusted, Windows 11) · Naman's ThinkPad (new) · Studio iMac (new) · Meeting-Room-PC (unavailable, "Last seen 3 days ago").

**Pairing dialogs:**
* *Outgoing* — "Pair with {name}" · random 6-digit code shown as `123 456` · "Waiting for the other computer to approve… (times out in 60 s)" · **Cancel**, **Simulate: they decline**, **Simulate: they approve** → toast "✅ {name} is now trusted. Transfers are end-to-end encrypted." or "Pairing with {name} didn't complete."
* *Incoming* — "Studio iMac wants to pair" · fixed code `482 913` · **Decline** / **Codes match – Approve**.

Preview states: *Searching* (pulsing radar), *None found* ("Guest Wi-Fi and VPNs often block discovery", **Search again** 🟠 inert), *Network blocked* (firewall banner with OS-specific copy, **Open settings** 🟠 inert, **Try again**, `E_DISCOVERY_BLOCKED · retryable`).
Sidebar badge on *Nearby Devices* = number of `new` devices.

Placeholder commands: `devices_discover_start / stop`, `event device://found, device://lost`, `pair_request(deviceId) → pairingId, code`, `event pair://approved | rejected | timeout`, `devices_forget(deviceId)`.
States: *Searching, No devices found, List, Pairing (waiting), Trusted, Failed / rejected, Unavailable, Firewall / network blocked*.

---

### 3.8 Send Files (`pages/Send.tsx`) — 🟡 Mocked

**Purpose:** desktop-to-desktop transfer wizard. *"The receiver must approve; the file is checked with a checksum after it arrives."*

**Stepper:** 1 Choose files → 2 Choose device → 3 Receiver approval → 4 Transfer → 5 Verify → 6 Done.

| Step | UI | Actions |
|---|---|---|
| 1 | "What do you want to send?" · **Choose files…** / **Choose folder…** (🟠 inert — native picker needed) · "Or drag files here" (🟠 no drop handling) · demo list of 4 items (Q3 Board Deck.pptx 8.4 MB · Design assets folder 48 files 310 MB · standup-recording.mov 96 MB · meeting-notes.txt 9 KB) | Tick items; "{n} selected · {size}"; **Next: choose device →** (disabled until ≥1 item) |
| 2 | "Send to…" device cards. Trusted = selectable ("{OS} · ready"); New = disabled with "Not paired yet – pair first in Nearby Devices" + **Pair** button (→ Nearby Devices); others "Unavailable" | **← Back**, **Send request** (disabled until a device is selected) |
| 3 | ⏳ "Waiting for {device} to accept" · "They'll see what you're sending ({n} items, {size}) and choose where to save it." | **Cancel request**, **Simulate: declined**, **Simulate: accepted** |
| 4 | "Sending to {device}" · chip 🔒 *End-to-end encrypted* · "{sent} of {total} · 42 MB/s · ~{s} s left" · progress bar · per-item rows: *queued* / `NN%` / *sent* | **Cancel transfer** → confirm dialog |
| 5 | "Verifying files on {device}" · spinner · each item *checking checksum…* | — |
| 6 | ✅ "Sent and verified" · "Checksums match, so the files are identical to yours." | **View in Transfers**, **Send more** |

Result states (preview / real): *Declined* ("Nothing was sent", **Send again**), *Failed* ("Transfer failed at 62%. The connection to DESKTOP-OPS-02 was lost. The partial file was removed on their side.", **Retry from start** 🟠 inert, 🔒 **Resume**, `E_PEER_DISCONNECTED · retryable`), *Cancelled* ("Files that already arrived completely were kept…", **Start new transfer**).

**Simulation:** progress every 200 ms by 5–11 %; "42 MB/s" is static; time left = `(100 − pct) / 12` s; per-item progress is derived from overall percent (items assumed equal size); verify lasts 1.4 s; completion adds a `sent / completed / verified` row to Transfers.

Placeholder commands: `transfer_send(deviceId, items[]) → transferId`, `event transfer://awaiting_approval | accepted | declined`, `event transfer://progress {transferId, bytes, total}`, `event transfer://verifying | completed | failed`, `transfer_cancel(transferId)`, `transfer_retry(transferId) – resumable transfers are a future release`.
States: *Nothing selected, Selected, Awaiting approval, Declined, Transferring, Verifying, Completed, Failed, Cancelled*.

---

### 3.9 Transfers & Inbox (`pages/Transfers.tsx`, `dialogs/TransferDialogs.tsx`) — 🟡 Mocked

**Purpose:** receive side of sharing plus transfer history. *"Receiving always needs approval; name conflicts need an explicit choice."*

| UI component | Behaviour |
|---|---|
| **Simulate incoming transfer** | Creates an incoming request from DESKTOP-OPS-02 with `Q3 Board Deck.pptx, budget-2027.xlsx, logo.svg` (9.1 MB). |
| Incoming request card (highlighted) | 📥 "{sender} wants to send you {n} files" · *Trusted* chip · size + names · **Save to** select (`Downloads › FilePorter`, Desktop, Choose… — 🟠 value not used) · **Decline** (toast "Declined. The sender was told.") · **Accept** |
| Conflict dialog | "“Q3 Board Deck.pptx” already exists in {path}" · comparison table (Your file 8.4 MB 30 Sep 2026 vs Incoming 8.6 MB 11 Dec 2026) · radio cards **Keep both** (saved as "Q3 Board Deck (2).pptx", default) / **Replace** (current file → Trash/Recycle Bin) / **Skip** · "Do this for all conflicts in this transfer" (🟠 not wired) · Replace requires ticking "I understand my current file will be replaced" and turns the button red · **Cancel transfer** (closes dialog only) / **Continue** |
| Transfer history table | Direction icon 📤/📥 · Items (+ red error line) · Device · Size · When · Status chip + *✔ verified* chip · action: **Show in Finder/Explorer** (completed, 🟠 inert) or **Retry** (failed, 🟠 inert) |
| Sidebar badge | Red **1** on *Transfers & Inbox* while an incoming request is pending |

Seed history: `tx-1a2` sent completed verified · `tx-19f` received folder (48 files) completed verified · `tx-18c` sent cancelled · `tx-17b` received failed "Integrity check failed – file was re-requested".

Placeholder commands: `event transfer://incoming {transferId, from, items, size}`, `transfer_accept(transferId, destFolder) / transfer_decline`, `event transfer://conflict {name, existing}`, `transfer_resolve_conflict(transferId, choice, applyToAll)`, `transfers_list()`.
States: *No incoming, Incoming request, Conflict, Receiving, History (completed / failed / cancelled)*.

> 🟠 There is no "Receiving" progress UI on the receiver side yet; accepting completes immediately in the mock.

---

### 3.10 – 3.13 Future screens (Insights group) — 🔒 Planned

All four are listed in the sidebar under **INSIGHTS** (with a *FUTURE* chip), dimmed (opacity 0.5) and titled "Future release". Opening one renders the planned screen **faded, blurred and inert** (`inert`, `aria-hidden`) behind a centred card: 🔒 *FUTURE* "{Screen} is future work" + purpose + **Back to Overview**. Setting `SHOW_FUTURE = true` in `src/config.ts` unlocks them for design review.

| § | Screen | Planned purpose (spec) | Preview content (mock) | Placeholder command(s) |
|---|---|---|---|---|
| 3.10 | **Storage Analytics** | Storage dashboard built on scan metadata. | Total scanned, recoverable from duplicates (fallback "137 MB"), file count, stacked bar by type with legend, top 5 largest files. | `storage_summary(scanId)` *(to be agreed)* |
| 3.11 | **AI Suggestions** | AI-assisted classification, folder suggestions, similar-file detection. *Suggestions never apply automatically.* | 3 suggestion cards (Finance › 2026, Photos › Nov 2026 phone import, Meetings) with **Preview** (toast) / **Dismiss**; "Similar files" table (94 % burst shot, 88 % 3 slides changed). | `suggestions_list()`, `similar_find()` *(to be agreed)* |
| 3.12 | **Document Search** | PDF/PPT text extraction and in-document search. | Search box (default "revenue"), type filter, "Indexed 212 of 240 documents", 3 results with highlighted snippet, **Open** / **Show in Finder/Explorer**. | `docs_index_status()`, `docs_search(query)` *(to be agreed)* |
| 3.13 | **QR Pairing** | Alternative pairing method when discovery is blocked. | Generated pseudo-QR, 4 steps, "Code expires in 4:32", manual code `FLOW-482-913`, **Refresh code**. | `pair_qr_create() → token, expiresAt` *(to be agreed)* |

---

### 3.14 Settings (`pages/Settings.tsx`) — mixed ✅ / 🟠

| Card | Contents | Status |
|---|---|---|
| **How file locations are shown** | Radio cards: *Friendly labels* (`Downloads › Work › file.pptx`), *Shortened path* (`…/Work/file.pptx`), *Full path* (`/Users/yashwant/Downloads/Work/file.pptx` or `C:\Users\yashwant\…`). Changes every path in the app immediately. | ✅ works, **not persisted**; "open decision in the plan (section 6)" |
| **Safety defaults** | "When a file name already exists" (Keep both (recommended) / Skip / Ask every time; *"Replace" always asks for confirmation and can't be the default*) · "Removed duplicates go to" (Trash/Recycle Bin / A review folder) · "Always show a preview before bulk changes" toggle *locked on* | 🟠 selects not saved or used |
| **Folder access** | Downloads *Allowed* (**Remove**), Desktop *Allowed* (**Remove**), Documents *Not granted* (**Grant…** → folder picker) | 🟠 static list; Remove inert |
| **Sharing** | "This computer's name" (default `Yashwant's MacBook Air` / `YASHWANT-LAPTOP`) · *Visible to nearby computers* toggle · *Ask before receiving files (required)* *locked on* · 🔒 *Watch folders in background and run rules* (disabled + FUTURE) | 🟠 not saved; toggles static |
| **Platform capabilities – macOS / Windows** | Static table of OS behaviour (folder access, deleted files, discovery, firewall, Windows long paths) | 🟡 static copy; should come from `platform_capabilities()` |
| **Keyboard & accessibility** | ⌘/Ctrl O (✅), ⌘/Ctrl F (🟠 not implemented), ⌘/Ctrl Z (🟠 not implemented), Esc (✅), Tab / ↑ ↓ | mixed |
| **Themes** (full width) | 6 theme preview cards; click applies instantly and persists (§6) | ✅ implemented + persisted |

Theme picker grid uses a container query: 3 columns by default, 6 when the card is ≥ 1100 px wide, 2 when ≤ 560 px.

Placeholder commands: `settings_get / settings_set`, `platform_capabilities()`.

> Note: `formatPath` builds full paths from a **hard-coded user name `yashwant`** and home-relative `dir` segments. The backend must supply real absolute paths (§10.3).

---

## 4. Navigation & sidebar (`components/Sidebar.tsx`, `lib/sidebarPrefs.ts`) — ✅ Implemented

### 4.1 Sections and items (from `NAV` in `data/mock.ts`)

| Section (heading icon) | Item | `PageKey` | Lucide icon | Badge |
|---|---|---|---|---|
| **START** (`House`) | Overview | `overview` | `LayoutDashboard` | — |
| **ORGANIZE** (`FolderOpen`) | Scan & Organize | `scan` | `ScanSearch` | file count after a scan |
| | Categories | `categories` | `Shapes` | — |
| | Duplicates | `duplicates` | `Copy` | number of duplicate groups |
| | Folder Rules | `rules` | `FolderCog` | — |
| | History & Undo | `history` | `History` | — |
| **SHARE** (`Share2`) | Nearby Devices | `devices` | `Radar` | number of `new` devices |
| | Send Files | `send` | `Send` | — |
| | Transfers & Inbox | `transfers` | `ArrowLeftRight` | red **1** while an incoming request is pending |
| **INSIGHTS** (`Lightbulb`) + *FUTURE* chip | Storage Analytics · AI Suggestions · Document Search · QR Pairing | `storage, ai, search, qr` | `ChartPie`, `Sparkles`, `FileSearch`, `QrCode` | — (items dimmed, tooltip "Future release") |
| **APP** (`AppWindow`) | Settings | `settings` | `Settings` | — |

Badges are derived from state. When the backend exists they must reflect real data (latest scan, live discovery, pending inbox).

### 4.2 Collapsible sidebar

| Behaviour | Detail |
|---|---|
| Toggle | Footer button **Collapse sidebar** (`PanelLeftClose`) / **Expand sidebar** (`PanelLeftOpen`); `aria-expanded`, `aria-controls="sidebar-nav"`. |
| Collapsed width | **58 px** (icon rail). |
| Collapsed visuals | Labels, brand text and section headings fade out; each heading becomes a short divider line; icons stay centred; counts become a small badge on the icon; hovering an item shows its label as a native tooltip (`title`). Logo stays visible. |
| Navigation in collapsed mode | Fully functional. |

### 4.3 Adjustable width

| Parameter | Value |
|---|---|
| Default width | **232 px** |
| Min / max (expanded) | **200 px / 360 px** |
| Drag to collapse | Dragging narrower than **140 px** snaps to collapsed (keeps last expanded width) |
| Drag from collapsed | Dragging outward expands again |
| Keyboard | Focus the grip (`role="separator"`), **← / →** adjusts by **16 px**; ← at minimum collapses; → when collapsed expands |
| Reset | **Double-click** the grip → 232 px, expanded |
| Grip affordance | 7 px hit area on the right edge, `col-resize` cursor, 2 px accent line on hover/focus/drag |
| Drag implementation | Live width kept in local component state; committed to app state + storage on pointer-up (no app-wide re-render while dragging) |
| Persistence | `localStorage["fileporter.sidebar"] = {"collapsed": bool, "width": number}`; width re-clamped on load; corrupt data → defaults |

### 4.4 Active states

* Active item: background `--nav-on-bg`, text `--nav-on-ink`, weight 600, `aria-current="page"`.
* Vice City adds an inset 2 px neon-pink bar + subtle glow on the active item.
* Hover: background `--surf`. Future items: opacity .5 (.75 hover, .85 active).

### 4.5 Theme-aware icons

* All nav icons: Lucide, **18 px, stroke 1.75**, in an 18×21 box (keeps each row 35 px tall). Section heading icons: **12 px, stroke 2.6** (same rendered line weight ≈ 1.3 px).
* Colours are CSS tokens computed per theme:
  * inactive `--nav-ic = color-mix(--acc 35 %, --ink3)`;
  * hover `--nav-ic-hover = color-mix(--acc 55 %, --ink2)`;
  * active `--nav-ic-on = --acc`.
  * Vice City overrides: inactive/hover blended with purple `#9b5cff`, active neon pink `#ff3cac`.
* Section headings: `--grp-ink = color-mix(--acc 45 %, --ink2)` (Vice City `#b48cff`), weight 600, letter-spacing .1em, uppercase 11 px.
* Measured contrast vs sidebar: inactive icons 4.7–7.2 : 1, active 4.4–12 : 1 across themes.

### 4.6 Navigation interactions

* Click (or Enter/Space on the focused button) → `go(page)` → instant content swap, scroll reset to top, focus to content pane.
* `⌘/Ctrl + O` from anywhere → Scan & Organize + folder picker.
* Cross-links between screens (e.g. *Review →*, *Send files to this device*, *Pair*, *View in Transfers*, *See full history →*) use the same `go()`.

---

## 5. UI transitions & animations

### 5.1 What is implemented today (from `src/index.css`)

| Element | Property | Duration | Easing | Notes |
|---|---|---|---|---|
| Sidebar container (`.sidewrap`) | `width` | 200 ms | `ease` | Disabled while dragging (`.dragging`). |
| Brand row | `padding` | 200 ms | `ease` | Logo re-centres when collapsing. |
| Nav labels, brand text, heading content | `opacity` | 150 ms | `ease` | Fade on collapse/expand. |
| Heading divider (collapsed) | `opacity` | 150 ms | `ease` | — |
| Nav item | `background-color`, `color` | 250 ms | `ease` | Hover/active and theme switch. |
| Nav icon | `color` | 250 ms | `ease` | Theme switch fades icon colour. |
| Section heading | `color` | 250 ms | `ease` | Theme switch. |
| Resize grip line | `opacity` | 150 ms | default | Hover/focus/drag. |
| Progress bar fill (`.bar > i`) | `width` | 200 ms | default | All progress bars (scan, operations, transfer). |
| Toggle knob | all | 150 ms | default | — |
| Spinner (`.spin`) | rotate 360° | 800 ms loop | linear | Loading indicator. |
| Pulse (`.pulse`) | opacity 1 → .45 → 1 | 1.4 s loop | ease-in-out | "Searching" radar, "Waiting for … to accept". |
| `prefers-reduced-motion: reduce` | — | — | — | Disables sidebar transitions only. |

### 5.2 What is **not** implemented

* ⛔ **No page/tab transition animation.** Navigation replaces the page body instantly; the header, sidebar and notes panel do not move. There is no cross-fade, slide or route animation library.
* ⛔ No skeleton loaders, and no dialog open/close or toast enter/exit animations.
* ⛔ No suspense or async data loading exists (all data is in memory), so no loading state is ever shown during navigation.

### 5.3 Transition and loading expectations — 📐 proposed (to agree with frontend)

Requirement: *navigation should feel seamless without unnecessary flickering, abrupt content changes or layout shifts.*

| Topic | Proposed expectation | Backend implication |
|---|---|---|
| Page switch | Keep the instant swap, or add a ≤ 150 ms opacity fade on `.content` only. Never animate the sidebar/header on navigation. Respect `prefers-reduced-motion`. | Screens must render from cached data first; do **not** block navigation on IPC. |
| Data loading | Show cached/previous data immediately. Show a skeleton or spinner only if a request takes **> 300 ms**, and keep it for ≥ 300 ms once shown, to avoid flicker. | List/summary commands should answer from SQLite in **< 100 ms** typical. |
| Layout stability | Reserve space for counts, tables and badges (no jump when data arrives). | Return totals with list responses so the UI can size tables up front. |
| Progress | Bars animate width over 200 ms; UI throttles to ~10 updates/s. | Emit `*://progress` events **≤ 10 per second** per operation, with monotonic values. |
| Long operations | Always cancellable; the result is shown in place (banner/toast) without navigating away. | Every long command returns an `operationId` immediately and finishes via events. |
| Theme switch | Colours fade 250 ms on nav items/icons/headings; the rest switches instantly. | — |

---

## 6. Theme system (`data/themes.ts`, `index.css`) — ✅ Implemented

> **Count:** the code contains **six** themes. A seventh theme was requested in the handoff brief but does not exist; see §12.

### 6.1 Themes

| # | Id (`data-theme`) | Name | Tags | Window bg `--win` | Sidebar `--side` | Cards `--surf` | Borders `--line` | Text `--ink` | Primary accent `--acc` | Focus / selection `--focus` | Active nav bg / text |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | `graphite` *(default)* | **Graphite Dark** | Clean · Neutral · Distraction-free | `#121315` | `#0e0f11` | `#18191c` | `#26282c` | `#e8e9eb` | `#e8e9eb` | `#9aa0a8` | `#26282d` / `#e8e9eb` |
| 2 | `midnight` | **Midnight Blue** | Modern · Technical · Trustworthy | `#0a1020` | `#080d1a` | `#0f1729` | `#1a2440` | `#e8eef8` | `#398bff` | `#398bff` | `#14284a` / `#cfe0ff` |
| 3 | `aurora` | **Aurora Purple** | Futuristic · Creative · Premium | `#130f20` | `#0f0c1a` | `#1a1529` | `#251e38` | `#ece8f8` | `#a78bfa` | `#a78bfa` | `#2c2150` / `#e2d8ff` |
| 4 | `emerald` | **Emerald Dark** | Fresh · Balanced · Efficient | `#0b1715` | `#091311` | `#10201d` | `#172b27` | `#e6f4ef` | `#34d399` | `#34d399` | `#123a2e` / `#c9f5e3` |
| 5 | `cyan` | **Cyber Cyan** | Energetic · Digital · Modern | `#09151c` | `#071117` | `#0e1e27` | `#152a35` | `#e4f4f8` | `#22d3ee` | `#22d3ee` | `#0f3644` / `#c6f3fb` |
| 6 | `vicecity` | **Vice City – Neon Nights** | Neon · Retro · Synthwave | `#100b1c` | `#171027` | `#211634` | `#38234b` | `#f5eeff` | `#00e5ff` (cyan) | `#9b5cff` (purple) | `#3c173c` / `#ff3cac` (pink) |

**Vice City specifics:** neon pink `#FF3CAC` for selected navigation, electric cyan `#00E5FF` for primary actions and progress, electric purple `#9B5CFF` for focus/selection/info/headings, sunset orange `#FF8A3D` only for warnings (`--warn`) and a thin pink→orange→purple line under the window chrome. Subtle glows (`box-shadow`/`drop-shadow`) on: active nav item, primary buttons (stronger on hover, none when disabled), progress fill, toggles, active preview-state pill, current stepper step, selected device/category/theme cards, logo, heading text.

All themes are dark (`color-scheme: dark`); status colours (`--ok`, `--err`) are shared across themes.

### 6.2 Switching and persistence

```mermaid
sequenceDiagram
  participant HTML as index.html (before React)
  participant LS as localStorage
  participant App
  HTML->>LS: getItem("fileporter.theme")
  HTML->>HTML: set html data-theme to saved id or graphite (no flash)
  App->>LS: loadTheme() → validate id (fallback graphite)
  Note over App: User clicks a theme card in Settings › Themes
  App->>App: update(s => s.theme = id)
  App->>HTML: effect: document.documentElement.dataset.theme = id
  App->>LS: setItem("fileporter.theme", id)
```

* Switching is instant (CSS variables), with 250 ms colour fades on sidebar elements.
* Persistence uses `localStorage`, which survives restarts inside the Tauri webview. **No backend is required for themes.** Optionally, `settings_set({theme})` could mirror it in SQLite (§12).
* An invalid stored value falls back to Graphite.

### 6.3 Design-token reference

Defined on `:root` (Graphite values) and overridden per `:root[data-theme="…"]`:

| Group | Tokens |
|---|---|
| Surfaces | `--bg` (outside window), `--win`, `--side`, `--surf`, `--surf2`, `--surf3`, `--sunken`, `--raised`, `--chrome`, `--top-bg` |
| Lines | `--line`, `--line2`, `--seg-line`, `--row-line`, `--win-edge`, `--top-line` |
| Text | `--ink`, `--ink2`, `--ink3`, `--top-ink`, `--grp-ink` |
| Accent | `--acc`, `--accink` (text on accent), `--onacc`, `--acc-dim` (gradient start), `--pri-hover`, `--ring`, `--focus`, `--sel-bg`, `--hl` (search highlight) |
| Navigation | `--nav-on-bg`, `--nav-on-ink`, `--nav-ic`, `--nav-ic-hover`, `--nav-ic-on` |
| Controls | `--control`, `--toggle-on`, `--knob`, `--knob-on`, `--track`, `--scroll`, `--row-hover` |
| Status | `--ok/--okbg`, `--warn/--warnbg`, `--err/--errbg`, `--info/--infobg`, `--fut/--futbg`, `--futcard-bg` |
| Type | `--font` (system UI stack), `--mono` (ui-monospace/SF Mono/Consolas), `--r` (10 px radius) |

Adding a theme = one `:root[data-theme="id"]{…}` block in `index.css` + one entry in `THEMES` (`data/themes.ts`) + extending `ThemeId`.

---

## 7. File management

All file-management features share one model, which the backend should implement once: **scan → plan (preview) → apply (operation with progress) → journal (history) → undo**.

### 7.1 Scanning — 🟡

| Requirement visible in UI | Detail |
|---|---|
| Scope | Only folders the user picked and granted (macOS Files & Folders / security-scoped access; Windows Controlled Folder Access may block). |
| Read-only | "Reads names, sizes, dates and checksums. Files are not opened for editing." |
| Progress | Scanned / total count, current file path, percentage. |
| Cancel | Partial results are **discarded** in the UI ("so nothing looks complete when it isn't"). |
| Outcomes | results · empty folder · permission error (retryable) · path not found · cancelled. |
| Output per file | name, category, size, modified date, location (folder segments), checksum. |

### 7.2 Categories — 🟡

Classification is **by file type/extension** into 7 categories (§3.3). The backend must own the extension → category map (the UI only shows display lists such as "pdf, docx, pptx, xlsx, txt"). The destination for "Organize by category" is `{scanned folder}/{Category name}`.

### 7.3 Duplicate detection — 🟡

* Definition shown to users: *"Exact duplicates are files with identical content (same checksum), even if their names differ."*
* The UI groups files by `hash` and shows the checksum **prefix** (e.g. `a1f3…`).
* The backend must compute full content hashes (algorithm to be agreed, §12), probably with a size pre-filter, and return groups with a suggested "keep" file.
* Removal modes: **Trash / Recycle Bin** (recoverable) or **review folder** `{scan folder}/FilePorter Duplicates`.
* Partial success is expected (`E_FILE_IN_USE`), with a per-file outcome and a retry for the skipped files.

### 7.4 Folder Rules — 🟡

| Element | Values the UI offers | Backend semantics to implement |
|---|---|---|
| Condition | `name contains` · `extension is` · `is older than (days)` · `is larger than (MB)` | Real evaluation per type. Comma-separated lists are allowed ("dmg, exe, msi"). The seed also shows "Name starts with". |
| Action | `Move to` · `Copy to` · `Rename using pattern` | The rename pattern syntax is undefined (§12). |
| Destination | Text path using `›` separators, **Browse…** | Must resolve to an absolute path inside granted folders. |
| Order | "Rules run in list order. A file matched by one rule is not touched by later rules in the same run." | Ordered evaluation, first match wins. |
| Enabled flag | Toggle; disabled rules cannot be previewed | Persist. |
| Auto-run | 🔒 "Run rules automatically when new files arrive" / "Watch folders in background" | Future file-watcher service. |

### 7.5 Operations, collisions and progress — 🟡

Every bulk change (categorise, rule apply, duplicate removal) goes through the same UI pipeline (`applyOp` in `useActions.ts`):

```mermaid
stateDiagram-v2
  [*] --> Preview: preview command returns a Plan
  Preview --> ConfirmReplace: policy = replace
  ConfirmReplace --> Running: user acknowledges
  Preview --> Running: Move / Apply (keep | skip)
  Running --> Completed
  Running --> Partial: some items failed (e.g. E_FILE_IN_USE)
  Running --> Cancelled: Cancel (items already moved stay moved)
  Running --> Failed: fatal error (e.g. E_DEST_UNAVAILABLE)
  Completed --> Undone: operation_undo
  Partial --> Undone
  Cancelled --> Undone: if ≥ 1 item changed
  Undone --> [*]
```

* **Collision policy** (per preview): `keep` → add " (2)" (default), `skip`, `replace` (the overwritten file goes to Trash/Recycle Bin; *FilePorter's Undo cannot bring it back automatically*; it always needs an explicit acknowledgement and can't be the default).
* **Progress dialog:** "{title}…", bar, "{done} of {n} files", **Cancel**.
* **On finish:** a new History entry (top of list) and a toast (8 s): "✅ {title} – N files." + **Undo**, or "⚠️ Done with issues: …", or "Cancelled. X of N files were already changed." + **Undo those**.

### 7.6 History & Undo — 🟡

* Every operation is journalled with: id, timestamp, kind, title, file count, status, undo availability, human-readable detail.
* **Undo safety rule** (UI copy): offered only "while every affected file is still where FilePorter put it". If files have changed since, either refuse (`E_UNDO_UNAVAILABLE`) or undo partially, skipping and listing those files.
* Undo itself is an operation: it needs progress and partial-result handling (the UI states exist in the spec, but the mock is instant).

---

## 8. File transfer

### 8.1 Device discovery — 🟡

* Continuous discovery while the app is open ("Searching continuously on this network").
* Each device has a name, OS + version, IP address, state, a type icon (laptop/desktop), and a last-seen text.
* Blocking conditions surfaced to the user: guest Wi-Fi / VPN, macOS Local Network permission, macOS firewall, Windows Defender Firewall / Public network profile (`E_DISCOVERY_BLOCKED`).
* The UI copy references **Bonjour / mDNS** on both platforms (Settings › Platform capabilities).

### 8.2 Device trust (pairing) — 🟡

```mermaid
stateDiagram-v2
  [*] --> new: device found
  new --> pairing: pair_request
  pairing --> trusted: approved (codes matched on both screens)
  pairing --> failed: rejected, timed out (60 s) or cancelled
  failed --> pairing: Try pairing again
  trusted --> new: devices_forget
  new --> unavailable: device lost (not seen)
  trusted --> unavailable: device lost
  unavailable --> trusted: seen again (if previously trusted)
```

* A 6-digit code is displayed as `NNN NNN` on both devices; the user approves only if they match.
* Incoming pairing requests open a dialog on the receiving side (Decline / *Codes match – Approve*).
* After pairing, the device fingerprint is shown (e.g. `7F:A2:19:C4:…:0B`), with the message "Transfers are end-to-end encrypted."
* Only `trusted` devices can be send targets; `new` devices show **Pair** instead.

### 8.3 Sending — 🟡

```mermaid
sequenceDiagram
  actor S as Sender UI
  participant SB as Sender backend
  participant RB as Receiver backend
  actor R as Receiver UI
  S->>SB: transfer_send(deviceId, items)
  SB->>RB: transfer request (items, sizes)
  SB-->>S: transfer://awaiting_approval
  RB-->>R: transfer://incoming {from, items, size}
  alt declined
    R->>RB: transfer_decline
    RB-->>SB: declined
    SB-->>S: transfer://declined
  else accepted
    R->>RB: transfer_accept(destFolder)
    RB-->>SB: accepted
    SB-->>S: transfer://accepted
    loop chunks (encrypted)
      SB->>RB: data
      SB-->>S: transfer://progress {bytes,total}
    end
    opt name conflict on receiver
      RB-->>R: transfer://conflict {name, existing}
      R->>RB: transfer_resolve_conflict(choice, applyToAll)
    end
    SB-->>S: transfer://verifying
    RB->>RB: verify checksums
    RB-->>SB: verified
    SB-->>S: transfer://completed
    RB-->>R: transfer://completed (verified)
  end
```

Sender UI expectations:
* Show bytes sent / total, speed, estimated time left, and per-item state (queued / % / sent / checking checksum).
* Cancel at any time. Files that already arrived completely are kept on the receiver; the in-progress file is removed.
* Failure (`E_PEER_DISCONNECTED`): the partial file is removed on the receiver, and the user can **Retry from start**. Resumable transfers are 🔒 future.

### 8.4 Receiving (Transfers & Inbox) — 🟡

* Receiving **always** needs approval (Settings shows "Ask before receiving files (required)" locked on).
* The incoming card shows the sender (with *Trusted* chip), item names, total size and a destination picker (default `Downloads › FilePorter`).
* For each name conflict the user chooses Keep both / Replace / Skip, with an optional *apply to all*. Replace moves the current file to Trash/Recycle Bin and needs explicit acknowledgement.
* Completion is announced with "📥 Received and verified N files from {sender}".

### 8.5 Status indicators

| Indicator | Where | Values |
|---|---|---|
| Transfer status chip | Transfers table | completed · cancelled · failed (shared `OpStatus` chip; `partial`/`undone` are unused for transfers) |
| Verified chip | Transfers table | `✔ verified` when the checksum was confirmed |
| Error line | Transfers table | e.g. "Integrity check failed – file was re-requested" |
| Direction | Transfers table | 📤 sent / 📥 received |
| Encryption chip | Send step 4 | 🔒 End-to-end encrypted |
| Stepper | Send | Done ✓ / current (accent ring) / upcoming |
| Badges | Sidebar | pending incoming (red), new devices |

### 8.6 Cross-platform expectations (from UI copy)

| Topic | macOS | Windows |
|---|---|---|
| Discovery | Bonjour/mDNS; OS asks for **Local Network** permission | mDNS; requires the **Private** network profile |
| Firewall | May prompt for incoming connections | Defender Firewall prompt on first run |
| Removed files | Trash | Recycle Bin |
| Reveal file | "Show in Finder" | "Show in Explorer" |
| Paths | `/Users/<user>/…` | `C:\Users\<user>\…`; long paths over 260 characters need special handling |
| Folder access | Per-folder permission in Privacy & Security | Controlled Folder Access may block writes |
| Linux | ⛔ not specified in the UI | — |

Mac ↔ Windows transfers are an explicit scenario (seed devices mix macOS and Windows peers).

---

## 9. Managed assistant & future features

### 9.1 Assistant

⛔ **There is no managed assistant, chatbot, or conversational UI in the frontend.** The only AI-related surfaces are:

| Surface | Status | Behaviour |
|---|---|---|
| **AI Suggestions** screen | 🔒 Locked | Faded preview of suggestion cards ("Create “Finance › 2026”" etc.) and a "Similar files" table. **Preview** shows a toast ("In P1 this opens the normal preview → apply → undo flow."). **Dismiss** is inert. |
| Overview "Suggestions" section | 🔒 Hidden (`SHOW_FUTURE`) | "Free up 137 MB", "Create Finance › 2026". |

Design constraint stated in the spec: *"Suggestions never apply automatically"*. Any accepted suggestion must go through the normal **preview → apply → undo** pipeline (§7.5).

### 9.2 Future features inventory

| Feature | Where | Status |
|---|---|---|
| Storage Analytics | Insights › Storage Analytics | 🔒 locked screen |
| AI Suggestions + similar-file detection | Insights › AI Suggestions; Overview card | 🔒 locked / hidden |
| Document Search (PDF/PPT text extraction) | Insights › Document Search | 🔒 locked screen |
| QR Pairing | Insights › QR Pairing; "Pair with QR code" button in Devices › None found | 🔒 locked / hidden |
| Run rules automatically / watch folders | Folder Rules toolbar (hidden); Settings › Sharing (disabled + FUTURE) | 🔒 |
| Resumable transfers (**Resume**) | Send › Failed state | 🔒 hidden |

The `SHOW_FUTURE` flag (`src/config.ts`) unlocks all of them for design review only; none of them has backend logic.

---

## 10. Frontend-to-backend integration — 📐 proposed contracts

> Everything in this section is a **proposal** derived from the UI's needs and the placeholder names in each screen's notes. Command names reuse those placeholders where they exist. Nothing here is implemented in `src-tauri/`.

### 10.1 Transport and conventions

**Transport.** The frontend runs inside the Tauri webview and the backend is the Rust core in the same process, so communication should use **Tauri IPC**:

* **Commands** (request/response): `invoke<T>(name, args)` from `@tauri-apps/api/core` → `#[tauri::command] async fn name(...) -> Result<T, AppError>`.
* **Events** (server push / streaming): `listen<T>(name, cb)` from `@tauri-apps/api/event` ← `app.emit(name, payload)`.
* **No local HTTP server** is needed or recommended for UI ↔ backend; §10.6 maps commands to REST only in case the team decides otherwise.
* Device-to-device traffic (discovery, pairing, transfer) is a **separate network protocol** that the backend owns (§12).

| Convention | Proposal |
|---|---|
| Command names | `snake_case`, `<domain>_<verb>` (keep the existing placeholders: `files_scan`, `operation_apply`, …) |
| Arg/field casing | `camelCase` in JSON (Tauri converts command args; use `#[serde(rename_all = "camelCase")]`) |
| Event names | `<domain>://<event>` (e.g. `scan://progress`, `transfer://incoming`) |
| IDs | Opaque strings (`"op_01J…"`, ULID/UUID). **Current mock uses numbers for files/rules — the UI will switch to strings.** |
| Timestamps | ISO-8601 UTC strings (`"2026-12-12T10:42:00Z"`); the UI formats "Today, 11:42". |
| Sizes | Integer bytes (`u64`, serialised as JSON number). |
| Paths | Absolute OS path **plus** home-relative segments, e.g. `{ "absPath": "/Users/ana/Downloads/Work/a.pdf", "relSegments": ["Downloads","Work"] }`, so all three display modes work. |
| Long operations | The command returns `{ operationId }` immediately; progress/completion arrive via events carrying that id. |
| Progress throttling | ≤ 10 events/s per operation; `scanned`/`bytes` monotonic; always a final completion event. |
| Errors | `Result<T, AppError>` serialised as shown in §10.2. |

TypeScript call pattern the frontend will use (illustrative):

```ts
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

const { operationId } = await invoke<{ operationId: string }>("files_scan", { folderId });
const un = await listen<ScanProgress>("scan://progress", (e) => {
  if (e.payload.operationId === operationId) update((s) => { s.scan.pct = e.payload.pct; });
});
```

### 10.2 Error model and catalogue

```jsonc
{
  "code": "E_PERMISSION_DENIED",
  "message": "FilePorter can't read “Downloads”.",
  "retryable": true,
  "details": { "path": "/Users/ana/Downloads", "platformHint": "macos_files_and_folders" }
}
```

| Code | Seen in UI | Meaning | Retryable | UI handling |
|---|---|---|---|---|
| `E_PERMISSION_DENIED` | Scan error banner | OS denied folder access (macOS privacy / Windows CFA) | yes | Error banner with OS-specific fix + Try again |
| `E_PATH_NOT_FOUND` | Scan spec | Folder no longer exists | yes | Error banner (copy to be written) |
| `E_FILE_IN_USE` | Duplicates partial banner | File locked by another app | yes | Partial result + "Retry N files" |
| `E_UNDO_UNAVAILABLE` | History spec | Files changed since the operation | no | Undo hidden or disabled, with explanation |
| `E_DEST_UNAVAILABLE` | History seed (failed copy) | Destination drive disconnected | yes | Operation `failed`, "Nothing was changed." |
| `E_DISCOVERY_BLOCKED` | Devices "Network blocked" | Firewall / network profile blocks discovery | yes | Banner + Open settings + Try again |
| `E_PEER_DISCONNECTED` | Send "Failed" | Connection lost mid-transfer | yes | Retry from start |
| *(proposed)* `E_INTEGRITY_FAILED` | Transfers seed "Integrity check failed – file was re-requested" | Checksum mismatch after transfer | yes | Error line in history |
| *(proposed)* `E_NOT_TRUSTED` | — | Command targets a device that isn't trusted | no | Block send |
| *(proposed)* `E_VALIDATION` | Rule editor | Invalid input; `details.fields` lists offending fields | no | Inline errors |
| *(proposed)* `E_CONFLICT` | — | Plan is stale (files changed since preview) | yes | Re-run preview |
| *(proposed)* `E_CANCELLED` | — | Operation cancelled by the user | — | Cancelled banner/toast |

### 10.3 Data models

**Mapping from current frontend types (`src/types.ts`) to proposed backend entities:**

| Frontend type (mock) | Fields today | Proposed backend entity | Changes needed |
|---|---|---|---|
| `FileItem` | `id:number, name, t, size, mod:"YYYY-MM-DD", dir:string[], hash` | `FileEntry` | String id, `category`, `sizeBytes`, `modifiedAt` ISO, `absPath` + `relSegments`, full `checksum` (+ `checksumShort`), `scanId` |
| `Category` | `k, n, ext, c` | static catalogue (`category_catalog()`) | Backend owns the extension map |
| `HistoryEntry` | `id, when, kind, title, n, status, undo, detail` | `Operation` | `createdAt` ISO, `kind` enum, `fileCount`, `undoAvailable` + `undoBlockedReason`, `items[]` (detail) |
| `Rule` | `id:number, name, on, cond:string, act:string, match:fn, dest:string[]` | `Rule` | Structured condition/action instead of display strings; **no functions** |
| `Device` | `id, name, os, ip, state, icon, last` | `Device` | `platform`, `osVersion`, `address`, `lastSeenAt`, `fingerprint`, `kind` (`laptop`/`desktop`) |
| `Transfer` | `id, dir, what, size, peer, when, status, verified?, err?` | `Transfer` + `TransferItem[]` | `direction`, `peerDeviceId`, `items[]`, `createdAt`, `error` |
| `SendItem` | `n, size, t, c?` | `TransferItemInput` | Absolute paths; folder → file count |
| `Incoming` | `from, items:string[], size` | `IncomingTransfer` | `transferId`, `fromDevice`, `items[]` with sizes |
| `OpStatus` | `completed, partial, undone, failed, cancelled` | same enum (+ `running` for live) | — |
| `DeviceState` | `trusted, new, unavailable, pairing, failed` | same enum | — |

**Proposed TypeScript interfaces (shared contract):**

```ts
// 📐 PROPOSED — to be agreed
type Platform = "macos" | "windows" | "linux";
type Category = "doc" | "img" | "vid" | "aud" | "zip" | "code" | "other";
type OpStatus = "running" | "completed" | "partial" | "undone" | "failed" | "cancelled";
type OpKind = "categorize" | "rule_applied" | "duplicates" | "rename" | "copy" | "undo";
type CollisionPolicy = "keep" | "skip" | "replace";

interface Location { absPath: string; relSegments: string[] }

interface FileEntry {
  id: string; scanId: string; name: string; category: Category;
  sizeBytes: number; modifiedAt: string; location: Location;   // location = containing folder
  checksum: string; checksumShort: string;                     // e.g. "a1f3"
}

interface ScanSummary { scanId: string; folderId: string; folderName: string; fileCount: number;
  totalBytes: number; duplicateGroupCount: number; completedAt: string }

interface DuplicateGroup { checksum: string; sizeBytes: number; files: FileEntry[];
  suggestedKeepId: string; recoverableBytes: number }

interface PlannedMove { fileId: string; name: string; from: Location; to: Location;
  conflict: boolean; conflictWith?: string }

interface Plan { planId: string; kind: OpKind; title: string; items: PlannedMove[];
  conflictCount: number; expiresAt: string }

interface Operation { id: string; kind: OpKind; title: string; createdAt: string; fileCount: number;
  status: OpStatus; undoAvailable: boolean; undoBlockedReason?: string; detail: string }

interface OperationItemResult { fileId: string; name: string; outcome: "done" | "skipped" | "failed";
  errorCode?: string; from: Location; to?: Location }

type RuleCondition =
  | { type: "name_contains"; values: string[] }
  | { type: "name_starts_with"; values: string[] }
  | { type: "extension_is"; values: string[] }        // without dot, lowercase
  | { type: "older_than_days"; days: number }
  | { type: "larger_than_mb"; mb: number };

type RuleAction =
  | { type: "move"; destination: Location }
  | { type: "copy"; destination: Location }
  | { type: "rename"; pattern: string };              // pattern syntax: OPEN DECISION

interface Rule { id: string; name: string; enabled: boolean; order: number; folderId: string;
  condition: RuleCondition; action: RuleAction; createdAt: string; updatedAt: string }

interface Device { id: string; name: string; platform: Platform; osVersion: string; kind: "laptop" | "desktop";
  address: string | null; state: "trusted" | "new" | "unavailable" | "pairing" | "failed";
  lastSeenAt: string | null; fingerprint: string | null }

interface TransferItem { name: string; isFolder: boolean; fileCount?: number; sizeBytes: number;
  state: "queued" | "sending" | "sent" | "verifying" | "verified" | "failed" | "skipped" }

interface Transfer { id: string; direction: "sent" | "received"; peerDeviceId: string; peerName: string;
  items: TransferItem[]; totalBytes: number; createdAt: string;
  status: "awaiting_approval" | "running" | "verifying" | "completed" | "failed" | "cancelled" | "declined";
  verified: boolean; destFolder?: Location; error?: AppError }

interface AppError { code: string; message: string; retryable: boolean; details?: Record<string, unknown> }
```

### 10.4 Authentication, authorisation and security

FilePorter is local-first: **no user accounts, no login, no cloud service.** The security boundaries are:

| Boundary | Requirement |
|---|---|
| UI ↔ backend | Commands are only callable from the app's own webview. Register commands explicitly and restrict them in `src-tauri/capabilities/*.json`. **Do not** expose a localhost HTTP API. Consider setting a CSP (currently `null`). |
| File system scope | Operate **only** inside folders the user granted (Settings › Folder access). Persist grants: macOS security-scoped bookmarks; Windows handles Controlled Folder Access failures. Every command that takes a path must check it is inside a granted folder, after canonicalising and resolving symlinks. Reject anything else with `E_PERMISSION_DENIED`. |
| Destructive actions | Deletions go to Trash/Recycle Bin (never permanent). "Replace" needs explicit confirmation in the UI, and the backend should also require `confirmReplace: true` in the request. |
| Device identity | Each install has a long-term key pair; the fingerprint is shown in the UI. Pairing authenticates both sides with a 6-digit short authentication string (compare-and-approve), times out after 60 s, and stores the peer's public key as trusted. |
| Transfer authorisation | Accept connections only from **trusted** devices; the receiver must **always** approve each transfer (the "Ask before receiving files (required)" setting is locked on). |
| Encryption & integrity | All device traffic end-to-end encrypted with peer keys; per-file checksum verified after transfer ("Checksums match, so the files are identical to yours"). Remove partial files on failure or cancel. |
| Visibility | "Visible to nearby computers" toggle → stop advertising (still able to browse?) — **open decision**. |

### 10.5 Per-feature contracts

Each table lists **commands** (`invoke`) and **events** (`listen`), with the screens that use them.

#### A. App, platform and settings

| Command | Args | Returns | Used by |
|---|---|---|---|
| `platform_capabilities` | — | `{ platform, osVersion, trashName: "Trash" \| "Recycle Bin", fileManagerName: "Finder" \| "Explorer", homeDir, longPathSupport: boolean, notes: {topic, text}[] }` | Window chrome, OS-specific copy, Settings › Platform capabilities (replaces Top-bar Platform switch) |
| `settings_get` | — | `Settings` | Settings |
| `settings_set` | `Partial<Settings>` | `Settings` | Settings |
| `reveal_in_file_manager` | `{ absPath }` | `void` | "Show in Finder/Explorer" (could use `tauri-plugin-opener`) |
| `open_os_settings` | `{ target: "files_and_folders" \| "local_network" \| "firewall" \| "windows_security" }` | `void` | "Open System Settings" / "Open Windows Security" / "Open settings" |

```jsonc
// Settings — 📐 proposed
{
  "pathDisplay": "friendly",            // "friendly" | "short" | "full"
  "defaultCollision": "keep",           // "keep" | "skip" | "ask"  (never "replace")
  "duplicatesDestination": "trash",     // "trash" | "review_folder"
  "alwaysPreview": true,                // locked on
  "deviceName": "Ana's MacBook Air",
  "visibleToNearby": true,
  "askBeforeReceiving": true,           // locked on (required)
  "theme": "graphite"                   // optional mirror of localStorage (§12)
}
```

Validation: `deviceName` 1–63 characters, trimmed. `defaultCollision` must not be `replace`. `alwaysPreview` and `askBeforeReceiving` cannot be set to `false`.
DB: `settings` (key/value).

#### B. Folder access and scanning

| Command / event | Args / payload | Returns | Notes |
|---|---|---|---|
| `folders_pick` | `{ purpose: "scan" \| "rule_destination" \| "receive" }` | `GrantedFolder \| null` | Shows the native picker (Tauri dialog plugin) and persists the grant; `null` if the user cancels |
| `folders_list` | — | `GrantedFolder[]` | Settings › Folder access |
| `folders_revoke` | `{ folderId }` | `void` | Settings › **Remove** |
| `files_scan` | `{ folderId }` | `{ operationId }` | Scan & Organize |
| `files_cancel` | `{ operationId }` | `void` | Cancel scan |
| `scan://progress` | `{ operationId, scanned, total \| null, pct, currentPath }` | — | `total` may be unknown early; UI shows "{scanned} of {total} files" |
| `scan://completed` | `{ operationId, summary: ScanSummary }` | — | — |
| `scan://cancelled` | `{ operationId, scanned, total }` | — | Drives the "Scan cancelled. 1,204 of 3,880…" banner |
| `scan://failed` | `{ operationId, error: AppError }` | — | `E_PERMISSION_DENIED`, `E_PATH_NOT_FOUND` |
| `scan_latest` | `{ folderId? }` | `ScanSummary \| null` | Overview, Categories header, sidebar badge |

```jsonc
// GrantedFolder — 📐 proposed
{ "id": "fld_01J8…", "name": "Downloads",
  "location": { "absPath": "/Users/ana/Downloads", "relSegments": ["Downloads"] },
  "status": "allowed", "grantedAt": "2026-12-12T09:00:00Z" }
```

```jsonc
// scan://progress — 📐 proposed
{ "operationId": "op_01J8X…", "scanned": 1204, "total": 3880, "pct": 31.0,
  "currentPath": { "absPath": "/Users/ana/Downloads/Phone import/IMG_4415.HEIC",
                   "relSegments": ["Downloads", "Phone import"] } }
```

Validation: the folder must be granted and exist. Only one scan per folder at a time (return the existing `operationId`).
DB: `granted_folders`, `scans`, `files`.

#### C. Files and categories

| Command | Args | Returns | Notes |
|---|---|---|---|
| `files_list` | `{ scanId, category?, query?, sort?: { key: "name" \| "category" \| "size" \| "modified", dir: "asc" \| "desc" }, cursor?, limit? }` | `{ items: FileEntry[], total, nextCursor }` | The UI filters/sorts client-side today; server-side support is needed for large folders (§12) |
| `category_catalog` | — | `{ key, name, extensions: string[] }[]` | Replaces `CATS` |
| `categories_summary` | `{ scanId }` | `{ category, fileCount, totalBytes }[]` | Category cards |
| `categorize_preview` | `{ scanId, collision: CollisionPolicy }` | `Plan` | "Organize by category…" |

```jsonc
// categorize_preview → Plan (excerpt) — 📐 proposed
{
  "planId": "plan_01J8…", "kind": "categorize", "title": "Organized Downloads by type",
  "conflictCount": 1, "expiresAt": "2026-12-12T10:15:00Z",
  "items": [
    { "fileId": "f_13", "name": "project-assets (2).zip",
      "from": { "absPath": "/Users/ana/Downloads", "relSegments": ["Downloads"] },
      "to":   { "absPath": "/Users/ana/Downloads/Archives", "relSegments": ["Downloads","Archives"] },
      "conflict": true, "conflictWith": "project-assets (2).zip" }
  ]
}
```

#### D. Duplicates

| Command | Args | Returns |
|---|---|---|
| `duplicates_find` | `{ scanId }` | `{ groups: DuplicateGroup[], totalRecoverableBytes }` |
| `duplicates_preview` | `{ scanId, removeFileIds: string[], mode: "trash" \| "review_folder" }` | `Plan` (kind `duplicates`) |

Validation (enforce in the backend too): at least one file per group must remain (`E_VALIDATION` with `details.groups`), and every id must belong to the scan.
Partial results: `operation://completed` with `status: "partial"` and per-item `errorCode: "E_FILE_IN_USE"`.

#### E. Operations and history (shared by Categories, Duplicates, Rules, Undo)

| Command / event | Args / payload | Returns |
|---|---|---|
| `operation_apply` | `{ planId, collision: CollisionPolicy, confirmReplace?: boolean, excludeFileIds?: string[] }` | `{ operationId }` |
| `operation_cancel` | `{ operationId }` | `void` |
| `operation_undo` | `{ operationId }` | `{ operationId: string /* the undo op */ }` |
| `operation_detail` | `{ operationId }` | `Operation & { items: OperationItemResult[] }` |
| `history_list` | `{ limit, cursor? }` | `{ items: Operation[], nextCursor }` |
| `op://progress` | `{ operationId, done, total, currentName }` | — |
| `op://completed` | `{ operation: Operation, summary: { done, skipped, failed } }` | — |
| `op://failed` | `{ operationId, error: AppError }` | — |

```jsonc
// operation_apply — request / response — 📐 proposed
{ "planId": "plan_01J8…", "collision": "keep" }
{ "operationId": "op_7f21" }
```

```jsonc
// op://completed (partial) — 📐 proposed
{
  "operation": { "id": "op_7e90", "kind": "duplicates", "title": "Removed duplicate photos",
    "createdAt": "2026-12-11T11:35:00Z", "fileCount": 14, "status": "partial",
    "undoAvailable": true, "detail": "12 moved to Trash. 2 skipped: file in use by another app." },
  "summary": { "done": 12, "skipped": 0, "failed": 2 }
}
```

Rules:
* `operation_apply` with `collision: "replace"` and without `confirmReplace: true` returns `E_VALIDATION`.
* Plans expire. If the files changed since the preview, return `E_CONFLICT` so the UI re-previews.
* Cancel keeps the changes already made and records the operation as `cancelled` with the count done; that is undoable if > 0.
* Undo checks that every file is still at its recorded destination. Otherwise it skips those files and reports a partial result, or returns `E_UNDO_UNAVAILABLE`.

DB: `operations`, `operation_items`, `plans` (transient).

#### F. Folder Rules

| Command | Args | Returns |
|---|---|---|
| `rules_list` | `{ folderId? }` | `Rule[]` (ordered) |
| `rules_save` | `Omit<Rule, "id" \| "createdAt" \| "updatedAt"> & { id?: string }` | `Rule` |
| `rules_delete` | `{ ruleId }` | `void` |
| `rules_reorder` | `{ ruleIds: string[] }` | `Rule[]` *(UI has no reorder control yet)* |
| `rules_set_enabled` | `{ ruleId, enabled }` | `Rule` |
| `rules_preview` | `{ ruleId, folderId, collision }` | `Plan` (empty `items` → "No files match") |

```jsonc
// rules_save — request — 📐 proposed
{
  "name": "Invoices to Finance", "enabled": true, "order": 0, "folderId": "fld_downloads",
  "condition": { "type": "name_contains", "values": ["invoice"] },
  "action": { "type": "move",
              "destination": { "absPath": "/Users/ana/Documents/Finance", "relSegments": ["Documents","Finance"] } }
}
```

Validation (mirrors and extends the UI): `name` is required (1–80 characters, unique per folder recommended). Condition values are required: non-empty strings, extensions without dots, and positive numbers for days/MB. Move/copy destinations must be inside a granted folder and must not be the source folder itself. The rename pattern must be valid (syntax to be agreed).
Errors: `E_VALIDATION` with `details.fields: ["name","condition.values"]`.
DB: `rules`.

#### G. Nearby devices and pairing

| Command / event | Args / payload | Returns / meaning |
|---|---|---|
| `devices_discover_start` / `devices_discover_stop` | — | Start/stop mDNS browsing (start when the app opens) |
| `devices_list` | `{ state? }` | `Device[]` (Overview uses `state: "trusted"`) |
| `device://found` | `Device` | Add/update the device in the list |
| `device://updated` | `Device` | State, address or last-seen change |
| `device://lost` | `{ deviceId, lastSeenAt }` | Mark unavailable |
| `discovery://blocked` | `AppError` (`E_DISCOVERY_BLOCKED`) | Drives the "Network blocked" banner |
| `pair_request` | `{ deviceId }` | `{ pairingId, code: "482913", expiresAt }` |
| `pair_cancel` | `{ pairingId }` | `void` |
| `pair://incoming` | `{ pairingId, fromDevice: Device, code }` | Incoming pairing dialog |
| `pair_respond` | `{ pairingId, approve: boolean }` | `void` |
| `pair://approved` / `pair://rejected` / `pair://timeout` | `{ pairingId, deviceId }` | Device → `trusted` / `failed` |
| `devices_forget` | `{ deviceId }` | Device → `new` (keys removed) |
| `device_identity` | — | `{ deviceName, fingerprint }` (this computer) |

```jsonc
// Device — 📐 proposed
{ "id": "dev_7FA219C4", "name": "Pavan's MacBook Pro", "platform": "macos", "osVersion": "15",
  "kind": "laptop", "address": "192.168.1.24", "state": "trusted",
  "lastSeenAt": "2026-12-12T10:40:00Z", "fingerprint": "7F:A2:19:C4:…:0B" }
```

Validation: pairing is only allowed with `new` or `failed` devices; the 6-digit code expires after 60 s; only one active pairing per device.
DB: `devices`, `device_keys` (or OS keychain — open decision).

#### H. Transfers (send and receive)

| Command / event | Args / payload | Returns / meaning |
|---|---|---|
| `transfer_pick_items` | `{ mode: "files" \| "folder" }` | `TransferItemInput[]` from the native picker (Send step 1) |
| `transfer_send` | `{ deviceId, items: { absPath: string }[] }` | `{ transferId }` |
| `transfer://awaiting_approval` / `accepted` / `declined` | `{ transferId }` | Send steps 3 → 4, or *Declined* |
| `transfer://progress` | `{ transferId, bytes, total, bytesPerSec, etaSec, items: { name, state, pct }[] }` | Send step 4 (replaces static "42 MB/s") |
| `transfer://verifying` | `{ transferId }` | Send step 5 |
| `transfer://completed` | `{ transfer: Transfer }` | Send step 6; Transfers history row |
| `transfer://failed` | `{ transferId, error: AppError, pctAtFailure }` | *Failed* state (`E_PEER_DISCONNECTED`, `E_INTEGRITY_FAILED`) |
| `transfer_cancel` | `{ transferId }` | `transfer://cancelled { transferId, keptItems }` |
| `transfer_retry` | `{ transferId }` | `{ transferId }` (restart; resume is future) |
| `transfer://incoming` | `{ transferId, fromDevice: Device, items: { name, sizeBytes, isFolder, fileCount? }[], totalBytes }` | Incoming card + red sidebar badge |
| `transfer_accept` | `{ transferId, destFolderId }` | `void` |
| `transfer_decline` | `{ transferId }` | `void` (the sender is told) |
| `transfer://conflict` | `{ transferId, conflictId, name, existing: { sizeBytes, modifiedAt }, incoming: { sizeBytes, modifiedAt }, destination: Location }` | Conflict dialog |
| `transfer_resolve_conflict` | `{ transferId, conflictId, choice: "keep" \| "replace" \| "skip", applyToAll: boolean, confirmReplace?: boolean }` | `void` |
| `transfers_list` | `{ limit, cursor? }` | `{ items: Transfer[], nextCursor }` |

```jsonc
// transfer://incoming — 📐 proposed
{
  "transferId": "tx_19f",
  "fromDevice": { "id": "dev_ops02", "name": "DESKTOP-OPS-02", "platform": "windows", "state": "trusted" },
  "items": [
    { "name": "Q3 Board Deck.pptx", "sizeBytes": 8600000, "isFolder": false },
    { "name": "budget-2027.xlsx",   "sizeBytes": 420000,  "isFolder": false },
    { "name": "logo.svg",           "sizeBytes": 80000,   "isFolder": false }
  ],
  "totalBytes": 9100000
}
```

```jsonc
// transfer://progress — 📐 proposed
{ "transferId": "tx_1a2", "bytes": 2800000, "total": 8400000, "bytesPerSec": 44040192, "etaSec": 6,
  "items": [ { "name": "Q3 Board Deck.pptx", "state": "sending", "pct": 33 } ] }
```

Validation: the target device must be `trusted` (`E_NOT_TRUSTED`); items must exist and be readable; the destination must be a granted folder; `replace` requires `confirmReplace`.
DB: `transfers`, `transfer_items`.

#### I. Future features (names only — to be agreed)

| Screen | Placeholder |
|---|---|
| Storage Analytics | `storage_summary(scanId)` → totals, by category, largest files/folders, recoverable bytes |
| AI Suggestions | `suggestions_list()`, `similar_find()`; accepting a suggestion must produce a normal `Plan` |
| Document Search | `docs_index_status()`, `docs_search(query)` → `{ file, location: "Slide 4" \| "Page 1", snippet, highlights }` |
| QR Pairing | `pair_qr_create()` → `{ token, expiresAt, manualCode: "FLOW-482-913" }` |
| Auto-run rules | file-watcher service + `rules_autorun_set({ enabled })` |

### 10.6 Optional REST mapping (only if a local HTTP API is chosen — not recommended)

| Command | Method & path |
|---|---|
| `settings_get` / `settings_set` | `GET /settings` · `PATCH /settings` |
| `folders_list` / `folders_revoke` | `GET /folders` · `DELETE /folders/{id}` |
| `files_scan` / `files_cancel` | `POST /folders/{id}/scans` · `POST /operations/{opId}/cancel` |
| `files_list` | `GET /scans/{scanId}/files?category=&q=&sort=&cursor=` |
| `categories_summary` / `categorize_preview` | `GET /scans/{scanId}/categories` · `POST /scans/{scanId}/plans/categorize` |
| `duplicates_find` / `duplicates_preview` | `GET /scans/{scanId}/duplicates` · `POST /scans/{scanId}/plans/duplicates` |
| `operation_apply` / `operation_undo` / `operation_detail` | `POST /plans/{planId}/apply` · `POST /operations/{id}/undo` · `GET /operations/{id}` |
| `history_list` | `GET /operations?limit=&cursor=` |
| `rules_*` | `GET /rules` · `POST /rules` · `PUT /rules/{id}` · `DELETE /rules/{id}` · `POST /rules/{id}/preview` |
| `devices_list` / `devices_forget` | `GET /devices` · `DELETE /devices/{id}/trust` |
| `pair_request` / `pair_respond` | `POST /devices/{id}/pairings` · `POST /pairings/{id}/response` |
| `transfer_send` / `transfer_cancel` / `transfer_retry` | `POST /transfers` · `POST /transfers/{id}/cancel` · `POST /transfers/{id}/retry` |
| `transfer_accept` / `transfer_decline` / `transfer_resolve_conflict` | `POST /transfers/{id}/accept` · `POST /transfers/{id}/decline` · `POST /transfers/{id}/conflicts/{cid}` |
| Events | Server-Sent Events `GET /events` or WebSocket `/ws` carrying the same `<domain>://<event>` payloads |

### 10.7 Database (SQLite) — 📐 proposed schema

```sql
CREATE TABLE settings          (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE granted_folders   (id TEXT PRIMARY KEY, name TEXT, abs_path TEXT UNIQUE NOT NULL,
                                bookmark BLOB, status TEXT NOT NULL, granted_at TEXT NOT NULL);
CREATE TABLE scans             (id TEXT PRIMARY KEY, folder_id TEXT REFERENCES granted_folders(id),
                                status TEXT NOT NULL, file_count INTEGER, total_bytes INTEGER,
                                started_at TEXT, completed_at TEXT);
CREATE TABLE files             (id TEXT PRIMARY KEY, scan_id TEXT REFERENCES scans(id), name TEXT NOT NULL,
                                abs_path TEXT NOT NULL, rel_path TEXT NOT NULL, category TEXT NOT NULL,
                                size_bytes INTEGER NOT NULL, modified_at TEXT NOT NULL, checksum TEXT);
CREATE INDEX files_by_checksum ON files(scan_id, checksum);
CREATE TABLE rules             (id TEXT PRIMARY KEY, folder_id TEXT, name TEXT NOT NULL, enabled INTEGER NOT NULL,
                                ord INTEGER NOT NULL, condition_json TEXT NOT NULL, action_json TEXT NOT NULL,
                                created_at TEXT, updated_at TEXT);
CREATE TABLE operations        (id TEXT PRIMARY KEY, kind TEXT NOT NULL, title TEXT NOT NULL, created_at TEXT NOT NULL,
                                file_count INTEGER NOT NULL, status TEXT NOT NULL, undo_available INTEGER NOT NULL,
                                undo_blocked_reason TEXT, detail TEXT, undo_of TEXT REFERENCES operations(id));
CREATE TABLE operation_items   (operation_id TEXT REFERENCES operations(id), seq INTEGER, file_id TEXT,
                                from_path TEXT NOT NULL, to_path TEXT, outcome TEXT NOT NULL, error_code TEXT,
                                replaced_trash_path TEXT, content_checksum TEXT, PRIMARY KEY (operation_id, seq));
CREATE TABLE devices           (id TEXT PRIMARY KEY, name TEXT, platform TEXT, os_version TEXT, kind TEXT,
                                last_address TEXT, state TEXT NOT NULL, fingerprint TEXT, public_key BLOB,
                                last_seen_at TEXT, paired_at TEXT);
CREATE TABLE transfers         (id TEXT PRIMARY KEY, direction TEXT NOT NULL, peer_device_id TEXT REFERENCES devices(id),
                                status TEXT NOT NULL, total_bytes INTEGER, verified INTEGER, dest_path TEXT,
                                error_code TEXT, error_message TEXT, created_at TEXT, completed_at TEXT);
CREATE TABLE transfer_items    (transfer_id TEXT REFERENCES transfers(id), seq INTEGER, name TEXT, rel_path TEXT,
                                is_folder INTEGER, size_bytes INTEGER, checksum TEXT, state TEXT,
                                conflict_choice TEXT, PRIMARY KEY (transfer_id, seq));
```

`operation_items.content_checksum` supports the undo safety check ("every affected file is still where FilePorter put it").

### 10.8 Real-time communication summary

| Event | Emitted when | Consumed by |
|---|---|---|
| `scan://progress / completed / cancelled / failed` | During and after a scan | Scan & Organize, Overview, sidebar badge |
| `op://progress / completed / failed` | Apply, cancel, undo | Operation dialog, toasts, History, Duplicates/Categories lists |
| `device://found / updated / lost`, `discovery://blocked` | mDNS changes | Nearby Devices, Send step 2, Overview count, sidebar badge |
| `pair://incoming / approved / rejected / timeout` | Pairing | Pairing dialogs, device states, toasts |
| `transfer://awaiting_approval / accepted / declined / progress / verifying / completed / failed / cancelled` | Outgoing transfer | Send Files, Transfers history |
| `transfer://incoming / conflict / completed` | Incoming transfer | Transfers & Inbox, sidebar badge, conflict dialog, toast |

---

## 11. Backend integration checklist

Every item below is currently mock data, a simulation, a placeholder or an inert control that must eventually connect to the backend. File paths are relative to `src/`.

### 11.1 Mock data sources

| # | Mock | Location | Replace with |
|---|---|---|---|
| M1 | `SEED` — 20 sample files (4 duplicate groups) | `data/mock.ts` | `files_list` (after `files_scan`) |
| M2 | `CATS` — category catalogue and extension lists | `data/mock.ts` | `category_catalog` |
| M3 | `INITIAL_RULES` — 3 rules | `data/mock.ts` | `rules_list` |
| M4 | `INITIAL_HISTORY` — 5 operations | `data/mock.ts` | `history_list` |
| M5 | `INITIAL_DEVICES` — 5 devices | `data/mock.ts` | `devices_list` + `device://*` events |
| M6 | `INITIAL_TRANSFERS` — 4 transfers | `data/mock.ts` | `transfers_list` |
| M7 | `SEND_POOL` — 4 selectable send items | `data/mock.ts` | `transfer_pick_items` (native picker) + drag-and-drop |
| M8 | Folder picker options (Downloads, Desktop, Documents, Pictures) | `dialogs/ScanDialogs.tsx` | `folders_pick` (native dialog) |
| M9 | Folder access list (Downloads/Desktop allowed, Documents not granted) | `pages/Settings.tsx` | `folders_list` / `folders_revoke` |
| M10 | Device name defaults "Yashwant's MacBook Air" / "YASHWANT-LAPTOP" | `pages/Settings.tsx` | `device_identity` / `settings_get` |
| M11 | Platform capabilities table (static copy) | `pages/Settings.tsx` | `platform_capabilities` |
| M12 | Hard-coded user `yashwant` in full/short paths | `lib/format.ts` (`formatPath`) | `Location.absPath` from the backend |
| M13 | Platform chosen by the top-bar switch | `components/TopBar.tsx`, `AppState.plat` | `platform_capabilities().platform` |
| M14 | Future-screen preview data (storage totals, suggestions, search results, QR) | `pages/Insights.tsx` | Future commands (§10.5 I) |

### 11.2 Simulated actions (`state/useActions.ts` unless stated)

| # | Simulation | Current behaviour | Replace with |
|---|---|---|---|
| S1 | `startScan` | `setInterval` 180 ms, +4–11 %, always returns `SEED` | `files_scan` + `scan://progress/completed/failed` |
| S2 | Scan counters | Fixed "of 3,880 files", fake current file path | `scan://progress.total/currentPath` |
| S3 | `cancelScan` | Stops the timer; fixed "1,204 of 3,880" copy | `files_cancel` + `scan://cancelled` |
| S4 | Permission "Don't Allow" | Forces the Scan error state | Real OS permission result → `E_PERMISSION_DENIED` |
| S5 | `applyOp` | `setInterval` 220 ms, +12 %, random `op-xxxx` id, builds the History entry client-side | `operation_apply` + `op://*` |
| S6 | `cancelOp` | Sets a flag | `operation_cancel` |
| S7 | `doUndo` | Instantly marks undone; restores removed duplicates client-side | `operation_undo` + `op://*` |
| S8 | `runDup` | Removes files from state client-side | `duplicates_preview` → `operation_apply` |
| S9 | Duplicate grouping and keep suggestion | `dupGroups` groups by `hash`; first file = suggested keep | `duplicates_find` (`suggestedKeepId`) |
| S10 | Category preview | First 20 files; hard-coded conflict `project-assets (2).zip` | `categorize_preview` |
| S11 | `saveRule` | `Date.now()` id; condition compiled to a "name contains" regex for every type | `rules_save` with structured condition |
| S12 | Rule toggle / delete | Client-side state | `rules_set_enabled` / `rules_delete` |
| S13 | `rulePreview` | Client-side match against scan or `SEED` | `rules_preview` |
| S14 | `pair` | Random 6-digit code; outcome chosen by **Simulate** buttons | `pair_request` + `pair://*` |
| S15 | Incoming pairing | Fixed "Studio iMac", code `482 913` | `pair://incoming` + `pair_respond` |
| S16 | Forget device | Sets state `new` | `devices_forget` |
| S17 | Receiver approval | **Simulate: accepted / declined** buttons | `transfer://accepted / declined` |
| S18 | `startTransfer` | `setInterval` 200 ms, +5–11 %; static "42 MB/s"; ETA `(100−pct)/12` s | `transfer://progress` |
| S19 | Verify | `setTimeout` 1.4 s; always succeeds | `transfer://verifying / completed / failed` |
| S20 | `confirmCancelTransfer` | Adds a cancelled row (`id: "tx-c"`, peer "—") | `transfer_cancel` + `transfer://cancelled` |
| S21 | Incoming transfer | **Simulate incoming transfer** creates a fixed request | `transfer://incoming` |
| S22 | Conflict dialog | Always "Q3 Board Deck.pptx" with fixed sizes/dates | `transfer://conflict` |
| S23 | Accept/finish incoming | Completes instantly; adds a `received` row (`id: "tx-n"`) | `transfer_accept` + `transfer_resolve_conflict` + events |
| S24 | Decline incoming | Clears the card + toast | `transfer_decline` |
| S25 | Overview counts and sidebar badges | Derived from mock state | `scan_latest`, `devices_list`, live events |
| S26 | AI Suggestions **Preview** | Toast only | Future `suggestions_*` → `Plan` |

### 11.3 Inert or partially wired controls (🟠)

| Control | Screen | Needs |
|---|---|---|
| **Open System Settings** / **Open Windows Security** | Scan error | `open_os_settings` |
| **Open settings** | Devices › Network blocked | `open_os_settings` |
| **Search again** | Devices › None found | `devices_discover_start` |
| **Retry 2 files** | Duplicates partial banner | New command, e.g. `operation_retry_failed(operationId)` *(proposed)* |
| **Choose files…** / **Choose folder…** / drag-and-drop | Send step 1 | `transfer_pick_items` + Tauri drag-drop event |
| **Retry from start** | Send › Failed | `transfer_retry` |
| **Browse…** | Rule editor | `folders_pick({purpose:"rule_destination"})` |
| "Apply to folder" select | Rule editor | `Rule.folderId` |
| Per-file checkboxes | Rule preview | `operation_apply.excludeFileIds` |
| **Show in Finder/Explorer** | Transfers history | `reveal_in_file_manager` |
| **Retry** | Transfers history (failed) | `transfer_retry` |
| "Save to" select | Incoming request card | `transfer_accept.destFolderId` |
| "Do this for all conflicts" checkbox | Conflict dialog | `transfer_resolve_conflict.applyToAll` |
| Safety defaults selects, sharing toggles, device name field | Settings | `settings_get/set` |
| **Remove** (folder access) | Settings | `folders_revoke` |
| ⌘/Ctrl F, ⌘/Ctrl Z shortcuts | Settings (listed) | Frontend work (+ `operation_undo` for the latest op) |
| Undo progress / partial states; receiver-side receiving progress | History; Transfers | Frontend work driven by `op://*` / `transfer://progress` |
| **Dismiss**, **Open**, **Refresh code** | Future screens | Future features |

### 11.4 Prototype-only UI to remove or gate before release

* Top bar (prototype label, Platform switch, Screen notes toggle) — `components/TopBar.tsx`
* About this screen panel — `SpecPanel` in `components/PageChrome.tsx`
* Preview state switchers — `StateSwitch` usages in page `Head`s
* All **Simulate …** buttons (Devices, Send, Transfers, Pair dialog)
* Simulated window chrome — `components/WindowChrome.tsx` (if native decorations are kept)
* `SHOW_FUTURE` flag and the future-lock overlay (keep or remove per release plan)

### 11.5 Frontend-owned state that should stay local

| State | Storage | Backend involvement |
|---|---|---|
| Theme | `localStorage["fileporter.theme"]` | None (optional mirror in `settings`) |
| Sidebar width / collapsed | `localStorage["fileporter.sidebar"]` | None |
| Current page, table search/filter/sort, selected category/device, expanded history row, open dialog | React state | None |

---

## 12. Technical dependencies, assumptions and open questions

### 12.1 Expected backend dependencies (suggested, not yet added)

| Need | Candidates |
|---|---|
| Native folder/file picker | `tauri-plugin-dialog` |
| Reveal file / open OS settings | `tauri-plugin-opener` (already registered) |
| Async runtime | `tokio` (bundled with Tauri) |
| SQLite | `rusqlite` or `sqlx` (sqlite feature); migrations |
| Directory walking | `walkdir` / `jwalk` |
| Checksums | `blake3` or `sha2` |
| Trash / Recycle Bin | `trash` crate |
| File watching (future auto-run rules) | `notify` |
| mDNS discovery | `mdns-sd` |
| Secure transport | `rustls` + `quinn` (QUIC) or TLS over TCP; or the Noise protocol (`snow`) |
| Key storage | OS keychain (`keyring`) or encrypted SQLite |
| macOS folder bookmarks | security-scoped bookmarks (needs entitlements if sandboxed) |

### 12.2 Assumptions made in this document

1. UI ↔ backend uses Tauri IPC (commands and events), consistent with the original architecture brief ("Tauri APIs and events to communicate with the Rust backend").
2. SQLite is the single local database (from the original brief).
3. There are no user accounts; trust is per device via pairing.
4. Destructive actions are always recoverable (Trash/Recycle Bin) except "Replace", which needs explicit confirmation.
5. Sizes are formatted by the UI in **decimal** units (`1 KB = 1,000 B`, `1 MB = 10^6 B`; `lib/format.ts`). The backend sends raw bytes.
6. The UI will migrate numeric mock ids (files, rules) to opaque string ids.
7. All UI copy is English and hard-coded (no i18n layer).

### 12.3 Open decisions and questions requiring agreement

| # | Topic | Question | Default proposal |
|---|---|---|---|
| Q1 | Product name | "FilePorter" (code/UI) or "FilePotter" (brief/logo file)? | Keep FilePorter until confirmed |
| Q2 | Seventh theme | The brief mentions seven themes; six exist. Is one missing? | Confirm the list |
| Q3 | Linux | In scope for v1? It needs paths, freedesktop trash, Avahi/mDNS, firewall copy, UI `Platform` type | Out of v1 unless confirmed |
| Q4 | Title bar | Native window decorations or the custom chrome shown in the prototype? | Native decorations; drop `WindowChrome` |
| Q5 | Transport | Tauri IPC only, or also a local HTTP API? | IPC only (§10.1) |
| Q6 | Device protocol | mDNS service type (e.g. `_fileporter._tcp`), port, QUIC vs TLS/TCP, chunk size, concurrency, max transfer size | Backend to propose |
| Q7 | Pairing crypto | Key exchange, SAS derivation for the 6-digit code, fingerprint format, key storage | Backend to propose; UI shows 6 digits as `NNN NNN` and fingerprint `XX:XX:…` |
| Q8 | Checksum | Algorithm (BLAKE3 vs SHA-256); compute during scan or lazily for size-collisions only | BLAKE3, size pre-filter |
| Q9 | Scale | Pagination/virtualisation for large scans; incremental rescans; caching | `files_list` with cursor; UI to add virtualisation |
| Q10 | Categories | Extension map, MIME sniffing, user-editable categories? | Static extension map |
| Q11 | Duplicates | Keep-suggestion rule ("oldest" — by modified date? created date? path depth?) | Oldest modified, then shortest path |
| Q12 | Rules | Rename pattern syntax; "older than" = modified or created; MB decimal or binary; case sensitivity; multiple conditions? | Modified date, decimal MB, case-insensitive, single condition (as UI) |
| Q13 | Collisions | Naming scheme for "Keep both" (`name (2).ext`, then `(3)`…); "Ask every time" flow | `(n)` increments; "ask" = conflict prompt like receive |
| Q14 | Undo | How long undo stays available; history retention; detail per file | Until files change; keep 90 days |
| Q15 | Settings storage | Persist path display mode and settings in SQLite; mirror theme/sidebar? | SQLite for settings; theme/sidebar stay in localStorage |
| Q16 | Visibility | Does "Visible to nearby computers" = off stop advertising only, or also browsing? | Stop advertising and incoming pairing |
| Q17 | Receive destination | Must it be a granted folder? Is `Downloads/FilePorter` auto-created and granted? | Yes; auto-create on first receive after consent |
| Q18 | macOS distribution | Sandboxed / App Store (affects bookmarks and Local Network permission)? | Decide before implementing folder grants |
| Q19 | Page transitions | Keep instant navigation or add a ≤ 150 ms content fade (§5.3)? | Instant + skeleton only after 300 ms |
| Q20 | Error copy | Copy for `E_PATH_NOT_FOUND`, `E_INTEGRITY_FAILED`, `E_NOT_TRUSTED`, `E_CONFLICT` | Frontend to write once codes are agreed |
| Q21 | Security hardening | Set a CSP (currently `null`); restrict capabilities to the needed commands | Required before release |
| Q22 | Resumable transfers | Data model now (chunk offsets) even if the feature is future? | Store chunk progress from day one |
| Q23 | Contracts location | Screen notes reference `/docs/contracts`; generate TS types from Rust (`ts-rs`/`specta`)? | `specta` + `tauri-specta` for typed commands |

---

## Appendix A — Where to find things in the frontend code

| Topic | File(s) |
|---|---|
| Screen list and metadata (title, subtitle, placeholder commands) | `src/pages/*.tsx`, `src/pages/index.ts` |
| Sidebar sections and icons | `src/data/mock.ts` (`NAV`), `src/components/Sidebar.tsx` |
| All mock data | `src/data/mock.ts` |
| All simulated backend behaviour | `src/state/useActions.ts` |
| App state shape and dialogs | `src/state/AppContext.tsx` |
| Domain types | `src/types.ts` |
| Dialogs | `src/dialogs/*.tsx`, `src/components/ModalHost.tsx` |
| Formatting (bytes, paths, duplicates) | `src/lib/format.ts` |
| Themes (list + persistence) | `src/data/themes.ts`; palettes in `src/index.css` |
| Sidebar sizing/persistence | `src/lib/sidebarPrefs.ts` |
| Future-feature flag | `src/config.ts` |
| Tauri config / Rust entry | `src-tauri/tauri.conf.json`, `src-tauri/src/lib.rs`, `src-tauri/capabilities/default.json` |

## Appendix B — Glossary

| Term | Meaning in FilePorter |
|---|---|
| **Scan** | Read-only metadata pass over one granted folder. |
| **Plan / Preview** | List of planned file moves, produced before anything changes. |
| **Operation** | Execution of a plan; journalled in History with a status and undo availability. |
| **Collision policy** | What to do when a destination name exists: Keep both / Skip / Replace. |
| **Review folder** | `{scan folder}/FilePorter Duplicates` — alternative to the Trash for duplicates. |
| **Trusted device** | A device that has completed pairing (codes matched on both screens). |
| **Fingerprint** | Short representation of a device's public key, shown after pairing. |
| **Receiver approval** | The receiving user's mandatory Accept/Decline for every incoming transfer. |
| **Verified** | Post-transfer checksum match between sender and receiver. |
| **Preview state** | Prototype-only switch that forces a screen into a demo state. |
| **Future / locked** | Screen or control planned for a later release (`SHOW_FUTURE`). |

### 2026-12-15 — B-16: create a destination folder for organising
Organise now reads "Move … from … to … into <folder> by … but leave out …". For **into → A new folder…** the UI asks for a name, but the backend has no command to create a folder, so the frontend opens `folders_grant` and asks the user to make it with the macOS picker's **New Folder** button.
Needed: `folders_create { parentFolderId, name } -> GrantedFolder` (create + grant), or `categorize_preview { destSubpath }` so moves can target `<dest>/<name>/<Type>/` directly. Also see B-14 (picker start directory) so the picker can open inside the chosen location.

### 2026-12-15 — B-16 withdrawn; new B-17, B-18, B-19
- **B-16 withdrawn:** the custom Organise page was removed (Folder Rules covers named destinations).
- **B-17** Report OS-protected folders skipped during a scan (`ScanSummary.skippedProtected`) and don't fail the scan. A real home-folder scan missed Desktop/Documents/Pictures (macOS TCC) and a later one failed.
- **B-18** `overview_summary.duplicates.fileCount` (98,622) disagrees with `duplicates_list` (34 files / 17 groups) for the same scan.
- **B-19** `Plan.byKind` per-type totals on `categorize_preview`, so the Type dropdown needs one preview instead of eight.
Details and priorities: backend repo `docs/frontend/handoff-cleanup-revamp.md` (branch `frontend-handoff`).

### 2026-12-16 — E2E fixes; Storage Analytics deferred; new B-20
- Fixed all 16 findings of the 15 Dec E2E run (see `reports/e2e-2026-12-16/index.html`; `npm run e2e:checks` → 21/21).
- **Storage Analytics is locked for the next release**; B-5 moves with it (Overview keeps `overview_summary.folders`).
- **B-20** `suggestions_totals({ scanIds })` — per-scan totals in one call; the Large empty state and Overview call `suggestions_list` once per indexed location today.
- Backend doc: `docs/frontend/handoff-2026-12-16.md` (backend repo, branch `frontend-handoff`).
