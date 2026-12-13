# FilePorter

Cross-platform (Windows + macOS) desktop app for smart file organisation and nearby-device file sharing.
Built with **Tauri 2**, **React**, **TypeScript** and **Tailwind CSS**.

This repository is the interface. The desktop application (Rust backend, Tauri shell, installers) is
`fileporter-backend`; it bundles this repo's `dist/`. Every screen uses the backend (contract 0.7.0):
overview, scanning, categories, duplicates, folder rules, history and undo, settings, devices and sharing.
Outside the desktop app the page only explains that FilePorter runs as a desktop app.

The `production` branch is the release: developer tools (mode/platform switcher, screen notes, simulated
window frame, browser prototype with sample data and unfinished Insights screens) are removed.

## Build

Clone the frontend and backend as sibling directories. The frontend imports generated types from the
backend's `bindings/` directory, so the backend checkout is required even for the frontend build.

```bash
git clone -b production https://github.com/yash-681/fileporter-frontend.git fileporter-frontend
git clone -b production https://github.com/yash-681/fileporter-backend.git fileporter-backend
cd fileporter-frontend && npm ci && npm run build
cd ../fileporter-backend && npx @tauri-apps/cli@2 build
```

Installers are written to `fileporter-backend/target/release/bundle/` (`.dmg`/`.app` on macOS,
`.msi`/setup `.exe` on Windows). See `fileporter-backend/docs/production.md` for signing, the
end-to-end test and the release checklist.

## Develop

```bash
cd fileporter-frontend && npm install && npm run dev      # Vite on port 1420
cd ../fileporter-backend && cargo run -p fileporter        # debug window loads port 1420
```

Checks: `npx tsc --noEmit`, `node --test tests/*.test.mjs`, `npm run build`.

## Themes

Seven dark themes (Graphite Dark default, Midnight Blue, Aurora Purple, Emerald Dark, Cyber Cyan, Vice City – Neon Nights, Crimson Noir – Red Edition) are defined as
CSS variable overrides in `src/index.css` (`:root[data-theme="…"]`). The choice is stored in `localStorage`
(persisted by the Tauri webview across restarts) and applied by `public/theme-init.js` before first paint.

## Settings

Edit preferences and theme together, then use **Save Changes** to apply and persist them or **Discard Changes**
to restore the last saved values. Themes preview only in Settings until saved. When leaving Settings with
unsaved changes, choose whether to save, discard or stay; failed saves keep the draft and prevent navigation.
Unsaved drafts are not persisted across restarts.
Desktop preferences are saved through the backend; theme preferences use local storage. Folder access
grant and removal actions are separate and take effect immediately.

## Categories

Categories uses scanned metadata and the backend's `files_reveal` command to show files in Finder or File Explorer.
The bulb opens FilePorter Suggestions using the latest scan. It offers
organization moves, review-only large files (500 MB or more), and files with conservative temporary-file
extensions. Dismissals are saved locally and apply to the same file version; scan completion and FilePorter
operations refresh suggestions. External file changes require a new scan. Duplicate suggestions, cleanup
operations and archiving are not offered in the assistant. The Duplicates page supports finding and reviewing
copies, and Folder Rules supports creating and previewing rules.
Use the category filters and checkboxes to review suggestions; expand **Review** for more details or to
dismiss a suggestion. Select All includes review-only suggestions, which must be deselected before applying
selected moves. Moves require explicit confirmation.
The Small, Medium and Large file views share a preference saved on the device. The same view sizes are available in scan results, duplicate groups, suggestions,
operation previews and transfer file lists. Where the backend provides a scanned file ID, supported files use
real thumbnails; transfer selections and historical items without such IDs use file-type artwork.
Locally available PNG, JPEG, GIF and WebP images within the backend's size
limits receive thumbnails; on macOS, Quick Look also provides previews for supported videos, PDFs, Office documents,
HEIC and TIFF files. Windows currently provides image thumbnails only. Unsupported files, cloud placeholders,
symbolic links use file-type icons instead. The backend does not provide a date-added field.

## Sidebar

Collapse with the toggle at the bottom of the sidebar, or drag its right edge to resize (200–360 px; drag past the
left threshold to collapse, double-click the edge to reset, or focus it and use ←/→). The state is remembered.

## Logo & icons

The in-app logo is `src/assets/logo.png` and the favicon is `public/favicon.png`. The application and
installer icons are in the backend (`src-tauri/icons/`).

## Structure

```
src/
  App.tsx              App shell: sidebar, current screen, toasts, sharing overlays
  index.css            Tailwind + the design system (component classes)
  backend/             Typed command wrapper, event router, paging, startup
  types.ts             Shared types
  data/                Navigation and theme list
  lib/                 Formatting, suggestions, settings and sidebar helpers
  state/AppContext.tsx React Context store (Immer updates)
  components/          Shell pieces and shared UI
  pages/               One file per screen (Live*.tsx) and the screen titles
tests/                 Node unit tests
```
