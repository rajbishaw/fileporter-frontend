# Apps page: backend request

Status: **requested, not started.** The desktop Apps tab shows "Removing apps isn't available in this version yet" until these commands exist and `app_ping.commands` lists them. The browser prototype (`npm run dev`) shows the intended experience on sample data (`src/data/apps.ts`, `src/pages/Apps.tsx`).

All additions are additive to contract 0.7.0. Names follow the existing style in `src/backend/api.ts`: snake_case commands, camelCase ts-rs types, long work returns `JobStarted` and reports through `op://progress` / `op://completed`, failures are `AppError` with a user-safe `message`.

## What the page needs

1. A list of installed apps with size, version, last used, install date and whether the app is open now.
2. For each app, the related files it leaves behind (caches, preferences, saved state, settings, sign-in data), each with a kind, path, size and whether it is safe to remove without asking.
3. A preview that turns the user's selection into a plan (nothing touched yet), then an apply that moves everything to the Trash / Recycle Bin with a per-item outcome, recorded in History and undoable.
4. Login items (things that open at login) with an on/off switch.

## Capabilities

Add to `Capabilities`:

```ts
/** Installed apps can be listed and uninstalled to the bin (`apps_*` commands). */
appUninstall: boolean;
/** Login items can be listed and switched on or off (`login_items_*`). */
loginItems: boolean;
```

The UI hides the Uninstall or Startup view when its flag is `false` and keeps today's "not available" state.

## Commands

| Command | Request | Response | Notes |
|---|---|---|---|
| `apps_list` | `AppsListRequest?` | `Page<InstalledApp>` | Fast (< 500 ms typical). Sizes may be estimates until `apps_measure` finishes. |
| `apps_measure` | none | `JobStarted` | Measures exact app and related-file sizes in the background; emits `op://progress`, then `apps://changed`. Optional if `apps_list` is already exact and fast. |
| `apps_related_files` | `AppRef` | `AppRelatedFiles` | Leftover files for one app. Read-only, metadata only. |
| `apps_uninstall_preview` | `AppsUninstallPreviewRequest` | `Plan` (`kind: "uninstall"`) | Nothing is touched. Actions are `trash` / `trashFolder`, one per selected app bundle and related item. |
| `operation_apply` (existing) | `ApplyRequest` | `JobStarted` | Applies the uninstall plan. Per-item `ItemOutcome` in `operation_detail`; History entry with Undo. |
| `operation_undo` (existing) | `UndoRequest` | `JobStarted` | Puts apps and their files back from the bin. |
| `login_items_list` | none | `LoginItem[]` | |
| `login_items_set` | `LoginItemSetRequest` | `LoginItem` | Returns the item as the OS now reports it. |

Events: `apps://changed` (no payload) when an app is installed, removed, opened or quit, so the list can refresh.

## Types

```ts
export type AppsListRequest = {
  query?: string;
  sort?: "size" | "name" | "lastUsed" | "installed";
  descending?: boolean;
  cursor?: string;
  limit?: number;
};

export type AppRef = { appId: string };

export type InstalledApp = {
  /** Stable across launches: bundle id on macOS, product code / AUMID on Windows. */
  appId: string;
  name: string;
  version?: string;
  /** Path of the .app bundle or install folder (display only). */
  path: string;
  /** Size of the app itself in bytes. */
  sizeBytes: number;
  /** Size of related files that are safe to remove with the app. */
  leftoverBytes: number;
  /** Size of related files the user should review (settings, sign-in data). */
  reviewBytes: number;
  /** `false` while `apps_measure` is still running for this app. */
  sizeExact: boolean;
  lastUsedAt?: string;   // ISO 8601; absent when the OS doesn't know
  installedAt?: string;  // ISO 8601
  /** The app is open now; it can't be removed until it's quit. */
  running: boolean;
  /** System or OS-protected apps are listed but can't be removed. */
  removable: boolean;
  /** Why `removable` is false, safe to show (e.g. "Part of macOS"). */
  notRemovableReason?: string;
  /** Small PNG data URL of the real icon; the UI falls back to a letter tile. */
  iconDataUrl?: string;
  source: "appStore" | "direct" | "msStore" | "installer" | "other";
};

export type RelatedFileKind =
  | "application"
  | "cache"
  | "httpStorage"
  | "savedState"
  | "preferences"
  | "logs"
  | "applicationSupport"   // "Settings and local data"
  | "groupContainer"       // "Sign-in and license data"
  | "launchAgent"
  | "other";

export type RelatedFile = {
  itemId: string;
  kind: RelatedFileKind;
  /** Absolute path (display only). */
  path: string;
  sizeBytes: number;
  isFolder: boolean;
  /**
   * `true` for caches, HTTP storage, saved window state, preferences and the app itself:
   * pre-ticked when the app is selected. `false` for settings, local data and sign-in
   * or license data: shown as "Review first" and unticked.
   */
  safeToRemove: boolean;
  /** Shared with another installed app; never pre-ticked. */
  sharedWith?: string[];
};

export type AppRelatedFiles = { appId: string; files: RelatedFile[]; totalBytes: number };

export type AppsUninstallPreviewRequest = {
  apps: Array<{
    appId: string;
    /** Related files to include. Omitted means every `safeToRemove` item. */
    itemIds?: string[];
  }>;
  /** Shortcut for "Also remove data": include every related file. */
  includeData?: boolean;
};

export type LoginItem = {
  loginItemId: string;
  name: string;
  appId?: string;
  /** opens: opens a window at login; services: background services; helper: a helper process. */
  what: "opens" | "services" | "helper";
  enabled: boolean;
  /** Rough effect on startup time. */
  impact: "low" | "medium" | "high";
  /** The item points to an app that is no longer installed. */
  broken: boolean;
  /** Managed by the OS or an admin and can't be changed here. */
  locked: boolean;
};

export type LoginItemSetRequest = { loginItemId: string; enabled: boolean };
```

`PlanKind` gains `"uninstall"`. `Plan` already carries `actionCount`, `totalBytes` and paged `PlannedAction`s; for uninstall plans add:

```ts
/** Uninstall plans only: apps that are open now and will be skipped unless quit first. */
runningApps?: Array<{ appId: string; name: string }>;
/** Uninstall plans only: bytes of settings and sign-in data left in place. */
keptBytes?: number;
```

## Behaviour and acceptance criteria

- **Read-only listing.** `apps_list`, `apps_related_files` and `login_items_list` never change anything, never trigger OS permission prompts and never read file contents.
- **Trash only.** Uninstall moves every item to the Trash / Recycle Bin. No permanent delete, no running uninstallers silently. If an app can only be removed by its own uninstaller (common on Windows), return it with `removable: false` and `notRemovableReason`, or a later `apps_open_uninstaller(AppRef)` command; never delete Program Files contents directly.
- **Open apps.** If an app is running at apply time its items are `skipped` with `AppError { code: "E_IN_USE", message: "Slack is open. Quit it, then try again." }` in `operation_detail`; other apps continue. Status `partial`; successful removals stay removed.
- **Per-item outcomes.** `operation_detail` lists each item with `ItemOutcome` so the UI can show "Removed 2 apps. 1 couldn't be removed".
- **Undo.** `operation_undo` puts every item back where it was (bundle and related files). If the bin was emptied or the path is now taken, that item fails with a user-safe message.
- **History.** The operation appears in `history_list` with a title like "Removed 2 apps" and `bytesAffected`.
- **Protected items.** System apps, FilePorter itself and anything outside the user's apps and Library / AppData locations are never offered.
- **Shared files.** Related files used by more than one installed app (e.g. a vendor's shared Group Container) set `sharedWith` and are never `safeToRemove`.
- **Login items.** `login_items_set` changes only the login item, never uninstalls; returns `E_PERMISSION` with a clear message when the OS refuses; `locked` items are listed but not changeable. Broken items can be switched off.
- **Platforms.** macOS: `/Applications`, `~/Applications`, `~/Library/{Caches,HTTPStorages,Saved Application State,Preferences,Application Support,Group Containers,Containers,Logs}`, login items via `SMAppService` / Background Task Management. Windows: Uninstall registry keys + MSIX packages, `%LOCALAPPDATA%`, `%APPDATA%`, `%PROGRAMDATA%`, Startup folder, `Run` keys and Task Manager startup approvals.
- **Tests.** Fixture apps with related files on both platforms; running-app skip; partial undo; no files outside the plan touched (assert on-disk contents).

## Frontend follow-ups once delivered

- Replace `LiveApps` (desktop branch in `src/pages/Apps.tsx`) with the same Uninstall / Startup views the prototype uses, fed by `apps_list` and `apps_related_files`.
- Confirm dialog from `apps_uninstall_preview` (`totalBytes`, `keptBytes`, `runningApps`); progress from `op://progress`; result from `operation_detail`; Undo through `operation_undo`.
- Add the commands to `src/backend/api.ts` and the `Capabilities` flags to the capability checks.
