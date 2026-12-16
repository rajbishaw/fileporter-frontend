# Backend to frontend handoff — 16 Dec 2026

## References and delivery

- Backend changes: [backend handoff branch](https://github.com/rajbishaw/fileporter-backend/tree/handoff/storage-insights-2026-12-16). The upstream backend repository is read-only to the account that prepared this handoff.
- Detailed scope, implementation status and open work: [Mole-inspired storage and product report](./mole-integration-2026-12-16.html). This is a snapshot of the backend report; its API catalog link refers to the backend repository.
- Backend API catalog: [Swagger UI catalog](https://github.com/rajbishaw/fileporter-backend/tree/handoff/storage-insights-2026-12-16/api). It documents Tauri IPC, not an HTTP API; “Try it out” is disabled. See the backend contract and generated bindings for authoritative payloads.
- Backend contract: **0.14.0, draft**. The nullable History value below is a breaking change and requires frontend agreement before release.

## Delivered backend capabilities

### Storage and volumes

- `storage_volumes` reports local mounted volumes independently of folder grants on macOS, Linux and Windows. Capacities can be null, may change, and must not be summed across volumes that share space.
- macOS provides important-use capacity and, where available, APFS snapshot and purgeable-snapshot counts. Counts may be null or time out; purgeable **bytes** are not available.
- Scan results include filesystem allocation and, on supported APFS volumes, private-byte estimates. Allocation deduplicates hard links but not clones and is not a guaranteed upper bound. Private bytes are a separate estimate, not guaranteed reclaimable space. Windows scan allocation is unavailable.

### Known-space insights and cleanup

- `space_insights` measures a fixed platform-specific catalog with bounded work and explicit measured, partial, unavailable and not-measured states. Skipped cloud placeholders and scan limits can make results partial. Do not sum overlapping locations or present partial totals as complete.
- `space_insights_preview({ ids })` supports only explicitly eligible cache/temp IDs. A granted folder and completed scan covering all selected locations are required. The preview uses scanned files, not whole folders; inspect every plan page before applying.
- Cleanup remains an explicit preview → apply flow, with grant and stale-file checks, Trash, History and undo where available. Backups, archives, simulator devices, application data and diagnostic reports remain measurement-only.
- Storage Analytics and these controls are enabled in **desktop development builds only**; production remains gated.

### Scans and access

- Access status and privacy-settings commands expose best-effort protected-folder information. Protected, unavailable and cloud-only skips are reported in scan summaries; online-only files are not opened or hashed.
- A scan may be stale because monitoring was unavailable or interrupted, including after restart. `stale: true` with `changedSinceScan: 0` means changes are unknown, not confirmed. Changes under nested grants also invalidate ancestor scans. Already-open views may need a refresh after monitoring stops.
- Full scans remain necessary. Safe incremental subtree reuse is not implemented.

### Opportunities, duplicates and History

- Installer and old-download suggestions and additional rebuildable locations use the existing paged suggestions and safe cleanup workflows.
- Duplicate estimates account for available filesystem metadata but must not be described as guaranteed reclaimed bytes.
- History pruning preserves item counts. `LifetimeTotals.bytesFreed` is now `number | null`; render **Unavailable** for null, not `0 B`. Trash item sizes are not proof that disk space was freed. Actual operation-attributable freed-byte measurement remains open.
- The frontend changes in this branch handle the nullable value and distinguish unverified scans from confirmed file changes.

### Transfers and AI

- The reported ~25 MB/s Wi-Fi throughput has not been validated on an end-to-end LAN test; no performance improvement is claimed.
- These changes do not add an AI model or AI-powered feature. Storage insights are deterministic measurements and rules.

## Frontend integration checklist

1. Feature-detect commands through `app_ping.commands`; handle unsupported and nullable metrics.
2. Keep whole-volume capacity, indexed scan totals and known-location insights separate. Label allocation, estimates and partial results honestly.
3. Keep production Storage Analytics gated until release approval. Require explicit scan/grant, full plan review and apply for cleanup.
4. Update contract consumers for 0.14.0 and coordinate the breaking nullable History change.
5. Resolve existing frontend/backend mismatches before release: missing `DuplicatesCheckStatus` and `UpdateInfo` bindings and missing `Plan.skippedOnlineOnly`.

## Verification and remaining work

- Backend core/store tests, contract fixtures, scan watcher/startup tests, 46 serial organization integration tests and 10 focused insight-cleanup tests passed on macOS. Linux/Windows filesystem code was cross-compiled, not exercised natively.
- Frontend focused tests and 24 development-browser checks passed; the Vite production bundle passed. The full `npm run build` remains blocked by the contract mismatches above.
- Open: incremental rescans, operation-attributable freed bytes, exact APFS clone extents, purgeable bytes/Finder parity, wider cleanup coverage, production release and real LAN throughput validation.
