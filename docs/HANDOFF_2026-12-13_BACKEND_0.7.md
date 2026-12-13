# Backend → Frontend handoff — 13 Dec 2026 (backend contract 0.7.0)

**Date:** 13 Dec 2026 · **Backend:** `develop` of fileporter-backend, contract **0.7.0** · **From:** backend · **For:** frontend team

This lists everything the backend added on 13 Dec 2026 and what each screen needs to use it. All shapes are additive, with **one behaviour change** in `duplicates_list` (below). The full contract is in the backend repo: `docs/contracts/CHANGELOG.md` (0.7.0), `docs/contracts/0.7.0/*.md`, `docs/contracts/commands.md`, `/bindings` and `/fixtures`.

The sign-off on your 13 Dec requests is in [`FRONTEND_BACKEND_HANDOFF.md`](FRONTEND_BACKEND_HANDOFF.md#backend-sign-off--13-dec-2026).

## 1. Already done in the frontend (this PR)

| Change | File |
|---|---|
| Contract check expects `0.7.0` | `src/backend/bootstrap.ts`, `README.md` |
| **Duplicates loads 50 groups at a time**, with a "Show N more groups" button. Before, it fetched every group: 32,618 groups / 164 requests on a real Downloads folder, so the tab sat on "Loading…" for many seconds. | `src/pages/LiveDuplicates.tsx` |
| Duplicates uses the backend's `checked` flag (kept across restarts) instead of browser storage, so a restart doesn't re-run the check. | `src/pages/LiveDuplicates.tsx` |
| **Project-aware Duplicates:** each group shows its `reason` and a confidence chip (Safe to remove / Check first / Part of a project – keep). Only `preselect` groups are pre-ticked. A banner says how many project/dependency and small groups are hidden, with **Show all** / **Show only my files**. | `src/pages/LiveDuplicates.tsx` |
| Labels for the new action kinds `trashFolder` and `archive` in previews | `src/pages/LivePlan.tsx`, `src/lib/suggestions.ts` |
| Rules editor keeps the new `match` / `trigger` / `order` fields when saving | `src/pages/LiveRules.tsx` |

Checked: `npx tsc --noEmit`, `node --test tests/*.test.mjs` (23 pass) and `npm run build`, against the backend's 0.7.0 bindings.

## 2. Behaviour change to know about

`duplicates_list` with no new fields now returns only **the user's own files of 64 KB or more** (`contexts: ["user"]`, `minSizeBytes: 65536`). On the real Downloads scan this goes from 32,618 groups to **3**: the rest are copies inside code projects and dependency folders (`node_modules`, `.terraform`…), which must not be deleted. For the old view, send `contexts: ["user","project","dependency"], minSizeBytes: 0` (the Duplicates screen's "Show all" does this).

## 3. Frontend work still to do, by screen

Each item gives the backend call to use; the details and payloads are in section 4.

**Overview**
- [ ] Replace the five calls with `overview_summary`: disk-space bar per folder (`folders[].freeBytes/totalBytes`), and lifetime totals (`bytesFreed`, `duplicatesRemoved`, `filesOrganised`).

**Scan**
- [ ] Show `total` from the first `files_list` page ("312 images").
- [ ] Filters `minSize`, `maxSize`, `modifiedAfter`, `modifiedBefore`; a "Largest files" shortcut (`sort: "largest"`).
- [ ] Listen to `folder://changed` and `scans_latest().stale`: "Files changed since this scan · Rescan".

**Organise (Categories / Plan)**
- [ ] "By type / By date" switch (`layout: "date"`); "Leave out folders" (`excludePaths`).
- [ ] When `plan.skippedProjects > 0`: "N code projects left out", with a toggle that previews again with `includeProjects: true`.
- [ ] Category editor in Settings (`categoryExtensions`).

**Duplicates**
- [ ] "Which copy to keep" dropdown (`keepPolicy`: oldest / newest / shortestPath / inFolder + `keepFolderPath`).
- [ ] "Keep all copies" (`duplicates_keep_group` / `duplicates_unkeep_group`), and "N groups you kept · Show" (`includeKept`).
- [ ] "All folders" toggle (`scope: "allFolders"` on `duplicates_find`, `duplicates_list`, `duplicates_preview`).
- [ ] **Project files** section:
  - regenerable folders (`regenerable_folders_list` / `_preview`, with the "you'll need to run `npm install`" warning);
  - identical folders (`folder_duplicates_list` / `_preview`).
- [ ] Settings → duplicate exclusions (`duplicateExclusions { folders, patterns }`).

**Rules**
- [ ] Match all / any; trigger manual / on change / daily at HH:MM; drag to reorder (`rules_reorder`).
- [ ] Listen to `rule://suggested`: "Rule X has N files to tidy · Review" (and `rules_suggestions` at startup). Nothing is applied without the user.

**History**
- [ ] Filters (kind, status, from/to, search).
- [ ] Partial undo: tick files in the detail, then `operation_undo { id, itemIds }`; status `partiallyUndone`.
- [ ] Thumbnails per row (`history_item_thumbnail`).
- [ ] "Clean up old records" (`history_prune`) and the Settings value `historyRetentionDays` (0 = keep forever, the default).
- [ ] Icon and title for the new `cleanup` operations.

**Devices**
- [ ] Show this computer's address and port for manual add (`device_self`).

**Send / Transfers & Inbox**
- [ ] States `interrupted` (with a `reason` label) and `resuming`; a **Resume** button (`transfer_resume`). The sender also retries on its own for 10 minutes.
- [ ] "48 MB/s · about 3 min left" (`bytesPerSecond`, `secondsLeft`); "Resumed at 60 GB" (`resumedFromBytes`).
- [ ] Keep-awake note: "This computer stays awake while files move. Closing the lid still sleeps it; the transfer resumes when it wakes."
- [ ] `E_DISK_FULL` on accept: keep the card open, show needed and free space.
- [ ] Expand a transfer to list its files (`transfer_items`) with thumbnails (`transfer_item_thumbnail`).

**Settings**
- [ ] Keep awake during transfers, upload speed limit (`bandwidthLimitKbps`), default receive folder (`defaultReceiveFolderId`), watch folders (`watchFolders`).

**Assistant popup**
- [ ] Switch from loading everything in the webview to `suggestions_list` (paged, with per-kind totals). Dismiss and restore through the backend (`suggestions_dismiss` / `suggestions_restore`).
- [ ] Turn the review-only cleanup recommendations into actions with `cleanup_preview` (trash / move to folder / archive), then the normal preview → `operation_apply`.
- [ ] Feature detection: show a feature only if `app_ping().commands` lists its command.

**File details**
- [ ] Show `addedAt` ("Added") when present (macOS).

## 4. Details and payloads by area

Copied from the backend notes in `docs/frontend/handoff-*.md` (backend repo).

## 4.1 Duplicates (project-aware, cleanups, cross-folder)

Contract details: `docs/contracts/0.7.0/duplicates.md`. Types: `bindings/*.ts` (regenerated). Fixtures with full payloads: `fixtures/commands/duplicates_*.json`, `regenerable_folders_*.json`, `folder_duplicates_*.json`.

### Duplicates screen: exact copies

1. **Check**: `duplicates_find({ scanId })` (or `{ scanId, scope: "allFolders" }` when the "All folders" toggle is on). Wait for `op://completed`; its `detail` now also says how many groups are project/dependency files.
2. **List**: `duplicates_list({ scanId, cursor?, limit? })`. The default now shows only **user** files of **64 KB or more**:
   - Banner from `contextCounts`: e.g. `contextCounts[1].groupCount` project groups and `contextCounts[2].groupCount` dependency groups hidden: "31,900 project groups hidden · Show". "Show" → re-request with `contexts: ["user","project","dependency"]`.
   - `smallGroupCount` > 0 → "1,204 small groups hidden · Show all sizes" → `minSizeBytes: 0`.
   - `keptGroupCount` > 0 → "3 groups you kept · Show" → `includeKept: true` (rows have `kept: true`; offer "Stop keeping").
   - `groupCount` / `fileCount` / `recoverableBytes` describe what is listed (filtered), not the whole scan.
3. **Each group row**: show `reason` as the subtitle; a badge from `confidence` (`safe` green "Safe to remove", `review` amber "Check first", `keep` grey "Part of a project"); a context chip from `context`. Pre-tick the extra copies only when `preselect` is true (never the `suggestedKeepId` copy). For `keep` groups, show "Keep all" prominently.
4. **Which copy to keep** (dropdown): `keepPolicy: "oldest" | "newest" | "shortestPath" | "inFolder"`. For "In folder…", send `keepFolderPath` (relative to the scanned folder, e.g. `"Photos"`, or an absolute path from a folder picker inside a granted folder). The suggested copy is always `files[0]`.
5. **Keep all copies**: `duplicates_keep_group({ scanId, groupId })` → `null`; re-fetch the page. Undo with `duplicates_unkeep_group`. Kept groups stay kept after rescans.
6. **Remove**: unchanged `duplicates_preview({ scanId, fileIds, action })`, plus `scope` if listed with `allFolders`. Then `operation_apply({ planId })`.

Example request (show everything, keep newest):
```json
{ "scanId": "scan-5b10e2d4", "contexts": ["user","project","dependency"], "minSizeBytes": 0, "keepPolicy": "newest" }
```
Example group:
```json
{ "groupId": "dup-4a1b2c3d4e5f6071", "context": "dependency", "confidence": "keep",
  "reason": "1,324 copies of LICENSE, each inside a different npm package",
  "preselect": false, "kept": false, "fileCount": 1324, "suggestedKeepId": "file-l0", "files": [ … ] }
```

### Duplicates screen: "Project files" cleanups

#### Regenerable folders (node_modules, .terraform, venv, target…)
- `regenerable_folders_list({ scanId })` → `{ items, totalBytes, fileCount }`, biggest first. Row: `name` in `projectName` (`projectRelPath`), `sizeBytes`, `fileCount`, and "To get it back: `restoreHint`".
- Always warn: "You'll need to run `restoreHint` in that project before using it again."
- Remove: `regenerable_folders_preview({ scanId, folderPaths: [relPath, …] })` → `Plan` with `trashFolder` actions (`fileId` = relPath) → `operation_apply`.

#### Identical folders
- `folder_duplicates_list({ scanId, cursor?, limit? })` → `{ items: FolderDuplicateSet[], setCount, recoverableBytes, checked, nextCursor? }`. Needs a finished duplicate check (`checked`). Each set: `folders` (first = `suggestedKeepRelPath`), `sizeBytes` and `fileCount` per copy.
- Remove: `folder_duplicates_preview({ scanId, folderPaths })` → `Plan` → `operation_apply`. Choosing every copy of a set returns `E_INVALID_INPUT` with `details.setId`.

#### History / undo
- Plans show `action: "trashFolder"`. Summaries read "2 folders moved to the Trash." Undo works on macOS (folder put back); on Windows/Linux `undoUnavailableReason` says to restore from the Recycle Bin/Trash.

### Settings screen: duplicate exclusions
- `settings_get()` may include `duplicateExclusions: { folders, patterns }` (absent = none).
- Save with `settings_set({ duplicateExclusions: { folders: ["code/archive"], patterns: ["*.tf", "LICENSE"] } })` (replaces the whole object; send empty lists to clear). Absolute folders outside granted folders → `E_PATH_NOT_ALLOWED` (`details.folder`).
- After saving, re-fetch `duplicates_list`; the first call rebuilds the groups (can take ~0.5 s on very large scans).

### Not built
Similar photos (`similar_images_list`).

## 4.2 Overview, Scan, Organise, Rules, History

What each screen can use now. The full contract is in `docs/contracts/0.7.0/tabs.md`, types are in `/bindings`, and examples are in `/fixtures`.

### Overview

- Replace the separate calls with one call to `overview_summary`.
- Use `folders[].freeBytes` and `totalBytes` for a disk-space bar. When `available: false`, show the folder as unavailable.
- Show `lifetime.bytesFreed`, `duplicatesRemoved` and `filesOrganised` as running totals.
- `duplicates` is absent until a duplicate check has run for the latest scan.

### Scan

- `files_list` returns `total` on the first page, so you can show "312 images". Keep the first page's `total` while paging.
- **Filters:**
  - `minSize` / `maxSize` in bytes
  - `modifiedAfter` / `modifiedBefore` as ISO strings
  - `sort: "largest"` for a "Largest files" shortcut
- **Stale results:**
  - Listen to `folder://changed`. When its `folderId` matches the folder on screen, show "Files changed since this scan" with a Rescan button.
  - `scans_latest` also says `stale: true` after a restart.
  - File IDs from an old scan become `E_NOT_FOUND` after a rescan.
- Users can turn watching off with `settings_set { watchFolders: false }`.

### Organise

- **Layout:** offer "By type" or "By date" (`layout: "date"`). The `to` paths are under `YYYY/MM Month/`.
- **Leave folders out:** send `excludePaths` (relative paths, e.g. `"Work/Clients"`).
- **Code projects** are skipped by default:
  - When `plan.skippedProjects > 0`, show "N code projects left out".
  - Add a toggle that previews again with `includeProjects: true`.
- **Category editor:**
  - `settings_get().categoryExtensions` is the override table. `settings_set { categoryExtensions: {...} }` replaces it, and `{}` resets it.
  - Errors carry `details.extension`.
  - Changes apply from the next scan, so suggest a rescan.

### Rules

- **Match:** `match: "any" | "all"`.
- **Trigger:**
  - `{ type: "manual" }`
  - `{ type: "onChange" }`
  - `{ type: "daily", time: "HH:MM" }`. A bad time comes back as `details.field: "trigger"`.
- **Order:**
  - Show rules by `order`. Drag to reorder, then call `rules_reorder { ids }` with every rule ID.
  - Earlier rules win when triggered rules match the same file.
- **Suggestions:**
  - Listen to `rule://suggested` and show "Rule X has N files to tidy" with Review and Apply.
  - Review uses `plan_actions { planId }`; Apply uses `operation_apply { planId }`.
  - On start, call `rules_suggestions` for pending ones. Each stays valid for 24 hours.
- A triggered rule rescans the folder first, so expect scan events that the user didn't start.

### History

- **Filters:** `history_list { kind?, status?, from?, to?, query? }`.
- **Partial undo:**
  - `operation_detail` items have `itemId`. Let users tick files, then call `operation_undo { id, itemIds }`.
  - The operation shows `status: "partiallyUndone"` until everything is undone.
  - Items already put back show `outcome: "undone"`.
- **Clean-up:**
  - `history_prune { olderThanDays }` removes file-by-file records but keeps the rows and counts. Those operations can't be undone afterwards.
  - For automatic clean-up at startup, set `settings_set { historyRetentionDays: N }`. 0 keeps everything.

## 4.3 Sharing (resume, keep awake, speed, free space, own address)

Types are in `/bindings` (`TransferState`, `InterruptReason`,
`TransferStateChanged`, `TransferProgress`, `Settings`, `SettingsPatch`,
`Capabilities`, `DeviceSelf`). Full contract notes:
`docs/contracts/0.7.0/sharing.md`.

### Send screen and Transfers & Inbox (both sides)

**New states.** `transfer://state` can now be `interrupted` or `resuming`.

```json
{ "transferId": "tx-1a2b3c4d", "state": "interrupted", "reason": "connectionLost",
  "error": { "code": "E_PEER_DISCONNECTED", "retryable": true,
             "message": "Lost contact with DESKTOP-OPS-02: nothing was heard for a while. It can continue where it stopped.",
             "details": { "reason": "connectionLost" } } }
{ "transferId": "tx-1a2b3c4d", "state": "resuming" }
```

- Show `interrupted` as paused, not failed: keep the progress bar at its last
  value, show `error.message`, and offer **Resume** (`transfer_resume`) and
  **Cancel** (`transfer_cancel`). Suggested short labels by `reason`:
  `connectionLost` "Connection lost", `networkLost` "Wi-Fi or network
  lost", `peerQuit` "The other computer closed FilePorter", `slept` "This
  computer slept", `appClosed` "FilePorter was closed".
- The sender retries by itself for 10 minutes (you'll see `resuming` then
  `interrupted` again while the other computer is away). Resume is still
  useful: it retries at once. It works on the receiving side too.
- `resuming`: "Reconnecting…" (indeterminate). Then `transferring` as usual.
- History rows (`transfers_list`) carry the same `reason` while
  `interrupted`; show the Resume button there too. After an app restart,
  transfers that were running come back as `interrupted` / `appClosed`.
- `transfer_resume` errors: `E_NOT_FOUND` "can't be resumed any more" →
  offer **Retry** instead (sends everything again); `E_PROTOCOL_MISMATCH`
  (other computer is older) → offer Retry; `E_PEER_DISCONNECTED` → "not
  reachable right now".

```ts
await invoke("transfer_resume", { req: { transferId } }); // -> null
```

**Progress.** `transfer://progress` now always carries a smoothed
`bytesPerSecond` and `secondsLeft` once data moves, and
`resumedFromBytes` on a resumed session:

```json
{ "transferId": "tx-1a2b3c4d", "deviceId": "dev-8b20e4f1",
  "bytesDone": 64424509440, "totalBytes": 75161927680, "filesDone": 0, "fileCount": 1,
  "bytesPerSecond": 61000000, "secondsLeft": 176, "resumedFromBytes": 64424509440,
  "currentItem": "Backups/disk.img" }
```

Show "48 MB/s · about 3 min left", and on resume "Resumed at 60 GB" (from
`resumedFromBytes`). The first event of a session may lack the speed; show
"Starting…".

**Keep awake note.** If `platform_capabilities().keepAwake` and the setting
are on, say on the Send and Transfers screens: "This computer stays awake
while files move. Closing the lid still puts it to sleep; the transfer
resumes when it wakes."

### Incoming card (receiver)

- `transfer_accept` can now fail with `E_DISK_FULL`; the card stays open.
  Show the message and let the user pick another folder or free space, then
  call `transfer_accept` again:

```json
{ "code": "E_DISK_FULL", "retryable": true,
  "message": "There isn't enough free space for this transfer: it needs 4.2 GB and 1.1 GB is free. Free up space or choose another folder.",
  "details": { "neededBytes": 4200000000, "freeBytes": 1100000000 } }
```

- Without `destFolderId`, files go to the default receive folder from
  Settings (or Downloads). `defaultDest` on the card already shows it.
- A transfer resumed more than 24 h after it was accepted shows the card
  again (same `transferId`). It always continues into its original folder,
  so hide the folder picker if you can tell (a card for a `transferId`
  already in history).

### Devices screen (manual add)

Show this computer's own address so the user can type it on the other one:

```ts
const me = await invoke("device_self");
// { deviceId: "dev-8b20e4f1", name: "Alex's MacBook Air",
//   addresses: ["192.168.1.24", "fd00::1c2b"], port: 47800 }
```

Display `addresses[0]` (and the rest under "Other addresses") with `port`
when it isn't 47800. `addresses` may be empty (no network).

### Settings screen

New fields in `settings_get` / `settings_set`:

```json
{ "keepAwakeDuringTransfers": true, "bandwidthLimitKbps": 0, "defaultReceiveFolderId": "fld-9c1d2e3f" }
```

- "Keep this computer awake during transfers" toggle →
  `keepAwakeDuringTransfers` (hide or disable when
  `capabilities.keepAwake` is false).
- "Limit upload speed" → `bandwidthLimitKbps` in kilobits per second
  (`0` = no limit). E.g. 10 MB/s = 80000. Applies to running transfers at
  once.
- "Save received files to" → `defaultReceiveFolderId`: a granted folder ID
  from `folders_list`, or `""` for Downloads (the field is then absent in
  the response). An unknown ID fails with `E_NOT_FOUND`.

### Capabilities

`resumableTransfers` is now `true`; new `keepAwake` (true on macOS and
Windows, on Linux when `systemd-inhibit` exists).

## 4.4 Assistant suggestions, cleanup, item previews

Backend contract: `docs/contracts/0.7.0/frontend-requests.md`. Every request goes as `invoke(name, { req })`. Errors use the usual `AppError` shape.

### Startup: feature detection

`app_ping()` now returns `commands: string[]`. Show a feature only when its command is listed. For example, show the assistant only if `commands.includes("suggestions_list")`. Older backends leave out `commands`.

### Assistant / suggestions panel (Files or Home screen)

1. After a scan completes, call:

   ```json
   { "scanId": "scan-5b10e2d4", "limit": 50 }
   ```

   The response:

   ```json
   {
     "items": [
       { "suggestionId": "sg-3f0c…", "kind": "large", "fileId": "file-11",
         "name": "Screen Recording.mov", "path": "/Users/alex/Downloads/Screen Recording.mov",
         "location": [], "sizeBytes": 2400000000, "modifiedAt": "2026-03-02T10:15:00Z",
         "reason": "Large file (2.4 GB)" },
       { "suggestionId": "sg-c2d9…", "kind": "duplicates", "fileId": "file-03",
         "name": "IMG_4021 (1).HEIC", "reason": "Identical copy of “IMG_4021.HEIC” (2 copies)",
         "keepFileId": "file-02", "…": "…" }
     ],
     "nextCursor": "o50",
     "totals": [
       { "kind": "large", "count": 1, "bytes": 2400000000 },
       { "kind": "temporary", "count": 1, "bytes": 81000000 },
       { "kind": "duplicates", "count": 92482, "bytes": 1600313388 },
       { "kind": "old", "count": 159, "bytes": 139208913 }
     ],
     "duplicatesChecked": true
   }
   ```

   - Use `totals` for the section headers or chips ("1 large file · 2.4 GB"); they cover all pages.
   - Page with `cursor: nextCursor`.
   - For one section only, pass `kinds: ["old"]`. The thresholds are optional: `largeFileBytes` (at least 1,000,000) and `olderThanDays` (30–36,500).
   - When `duplicatesChecked` is `false`, the Duplicates section should offer "Check for duplicates" (`duplicates_find`), not show "none".
   - Show `reason` as the secondary line. For duplicates, `keepFileId` is the copy that stays, so you can link to it.
   - Thumbnails: `files_thumbnail({ id: fileId })`.
2. Dismiss ("Not now"): `suggestions_dismiss({ suggestionIds: [id] })` returns `{ changed, dismissedTotal }`. Remove the row, then refresh `totals` with the next `suggestions_list`.
   - Dismissals survive restarts.
   - A file that changes (size or modified time) comes back with a new ID.
3. "Show dismissed again" in settings: `suggestions_restore({ all: true })`. To restore some, use `{ suggestionIds: [...] }`.
4. Acting on suggestions always goes through a preview (next section). Nothing is changed by the list itself.

### Cleanup (from suggestions or any file selection)

```json
cleanup_preview { "scanId": "scan-5b10e2d4", "fileIds": ["file-11","file-12"], "action": "trash" }
cleanup_preview { "scanId": "…", "fileIds": [...], "action": "moveToFolder" }                      // into "FilePorter Review"
cleanup_preview { "scanId": "…", "fileIds": [...], "action": "moveToFolder", "destFolderId": "fld-…" }
cleanup_preview { "scanId": "…", "fileIds": [...], "action": "archive", "archiveName": "Old reports" }
```

- The response is the same `Plan` as the other previews (`kind: "cleanup"`). Reuse the existing preview dialog, then `operation_apply({ planId })` and the usual `op://progress` / `op://completed`.
  - Archive progress shows phase `archiving` (with `bytesDone`/`bytesTotal`), then `trashing`.
- Archive copy for the dialog: "The files are zipped into ‘Old reports.zip’, the zip is checked against the originals, then the originals go to the Trash. Undo puts them back."
  - Every archive action has the same `to` (the zip path). Show it once, not per row.
- Errors to handle:
  - `E_INVALID_INPUT` with `details.groupId`: the selection includes every copy of a duplicate group. Say "Keep at least one copy".
  - `E_INVALID_INPUT` with `details.field: "archiveName"`: the name is invalid.
  - `E_PLAN_STALE` on apply: preview again.
- When an archive can't finish (a file changed while zipping, the name was taken, or the check failed), `op://completed` has `status: "failed"`. `error.message` says nothing was changed; show it as is.

### History screen

- Rows of kind `cleanup` are new. Use a broom or archive icon; the title comes from the backend ("Archive 3 files into “Old stuff.zip”").
- `itemCount` and `succeeded` are now correct for Trash-only operations (duplicates or cleanup to the Trash). They used to show 0.
- Detail rows now have `itemId`. For a thumbnail, call `history_item_thumbnail({ operationId, itemId })`. It returns a PNG data URL or `null`; on `null` show the file-type icon.
  - It is `null` for files now in the Trash and for the zip row (`action: "archive"`, the first row of an archive operation).
- Undo of an archive puts the originals back, then moves the zip to the Trash. On Windows/Linux it is refused, and `undoUnavailableReason` explains why. Show it.

### Transfers & Inbox

- To expand a transfer row, call `transfer_items({ transferId, limit: 100 })` and page with `cursor`. It returns `{ itemId, name, relPath, sizeBytes }`.
  - Older sent transfers list the top-level items that were chosen (`itemId` like `src-0`, `sizeBytes` 0 for folders).
  - Both sent and received transfers list every file (recorded at send and after each received file is saved). Transfers from before 0.7.0 list only the top-level items that were chosen, or nothing for received ones; hide the expander when `items` is empty.
- For a thumbnail, call `transfer_item_thumbnail({ transferId, itemId })`. It returns a data URL or `null` (the file isn't on this computer any more, or it's a folder or a format without a preview).

### File details panel

`files_get_metadata` may return `addedAt` (macOS "Date Added": when the file arrived in this folder). Show it as "Added" when present. It is absent on Windows/Linux.
