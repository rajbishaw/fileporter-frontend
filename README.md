# FilePorter

Cross-platform (Windows + macOS) desktop app for smart file organisation and nearby-device file sharing.
Built with **Tauri 2**, **React**, **TypeScript** and **Tailwind CSS**.

The desktop UI connects to the separate `../fileporter-backend` Tauri application. Every screen
except the future Insights tabs uses the backend: overview, scanning, categories, duplicates, folder rules,
history and undo, settings, devices and sharing (backend contract 0.6.0).
The browser-only prototype continues to use sample data.
Sharing and the other live workflows still need end-to-end desktop verification.

## Run

Clone the frontend and backend as sibling directories. The frontend imports generated types from the
backend's `bindings/` directory, so the backend checkout is required even for the frontend build.
This UI needs backend contract 0.6.0 (`develop` branch or later):

```bash
git clone https://github.com/rajbishaw/fileporter-frontend.git fileporter-frontend
git clone -b develop https://github.com/yash-681/fileporter-backend.git fileporter-backend
```

The backend's `src-tauri/tauri.conf.json` (on `develop`) already points at this repo: `build.devUrl` is
`http://localhost:1420`, `build.frontendDist` is `../../fileporter-frontend/dist`, and the CSP is the strict one.
Keep the two checkouts side by side with these folder names.

Run the frontend server in one terminal:

```bash
cd fileporter-frontend
npm install
npm run dev
```

In another terminal, launch the backend's desktop window (requires Rust):

```bash
cd ../fileporter-backend
source ~/.cargo/env
cargo run -p fileporter
```

The frontend's `src-tauri` is a placeholder and does not provide the backend commands.
The backend's debug window loads the frontend from port 1420; its release build loads this repo's `dist/`.

## Themes

Seven dark themes (Graphite Dark default, Midnight Blue, Aurora Purple, Emerald Dark, Cyber Cyan, Vice City – Neon Nights, Crimson Noir – Red Edition) are defined as
CSS variable overrides in `src/index.css` (`:root[data-theme="…"]`). The choice is stored in `localStorage`
(persisted by the Tauri webview across restarts) and applied by `public/theme-init.js` before first paint.

## Settings

Edit preferences and theme together, then use **Save Changes** to apply and persist them or **Discard Changes**
to restore the last saved values. Themes preview only in Settings until saved. When leaving Settings with
unsaved changes, choose whether to save, discard or stay; failed saves keep the draft and prevent navigation.
Unsaved drafts are not persisted across restarts.
Desktop preferences are saved through the backend; theme preferences use local storage. Browser prototype
preferences are stored locally and do not control real file operations or network discovery. Folder access
grant and removal actions are separate and take effect immediately.

## Categories

Categories uses scanned metadata and the backend's `files_reveal` command to show files in Finder or File Explorer.
In the connected desktop app, the global bulb opens FilePotter Suggestions using the latest scan. It offers
organization moves, review-only large files (500 MB or more), and files with conservative temporary-file
extensions. Dismissals are saved locally and apply to the same file version; scan completion and FilePorter
operations refresh suggestions. External file changes require a new scan. Duplicate suggestions, cleanup
operations and archiving are not offered in the assistant. The Duplicates page supports finding and reviewing
copies, and Folder Rules supports creating and previewing rules.
Use the category filters and checkboxes to review suggestions; expand **Review** for more details or to
dismiss a suggestion. Select All includes review-only suggestions, which must be deselected before applying
selected moves. Moves require explicit confirmation and a rebuilt sibling backend with `operation_apply_selected`.
The browser-only prototype retains its simulated Categories preview.
The Small, Medium and Large file views share a preference saved on the device. The same view sizes are available in scan results, duplicate groups, suggestions,
operation previews and transfer file lists. Where the backend provides a scanned file ID, supported files use
real thumbnails; transfer selections and historical items without such IDs use file-type artwork.
The sibling backend must be rebuilt with `files_thumbnail` for previews. Locally available PNG, JPEG, GIF and WebP images within the backend's size
limits receive thumbnails; on macOS, Quick Look also provides previews for supported videos, PDFs, Office documents,
HEIC and TIFF files. Windows currently provides image thumbnails only. Unsupported files, cloud placeholders,
symbolic links and browser sample files use file-type icons instead. The backend does not provide a date-added field.

## Sidebar

Collapse with the toggle at the bottom of the sidebar, or drag its right edge to resize (200–360 px; drag past the
left threshold to collapse, double-click the edge to reset, or focus it and use ←/→). The state is remembered.

## Logo & icons

The master logo (transparent background) is `app-icon.png` (1024×1024). The in-app logo is `src/assets/logo.png`
and the browser favicon is `public/favicon.png`. To regenerate the desktop icons in `src-tauri/icons/` after
changing the logo, run `npx tauri icon app-icon.png` (delete the generated `android/` and `ios/` folders).
To use these as the backend application icons, configure the backend's Tauri `bundle.icon` paths to
point to the frontend icons, then rebuild and restart the backend.

## Structure

```
src/
  App.tsx              App shell: top bar, window, sidebar, page, notes panel, modals, toasts
  index.css            Tailwind + the prototype's design system (component classes)
  backend/             Typed command wrapper, event router and backend startup
  config.ts            Flags for prototype-only features
  types.ts             Shared types
  data/mock.ts         Mock files, rules, history, devices, transfers, navigation
  data/themes.ts       Theme list (Settings › Themes), load/apply + persistence
  lib/                 Formatting helpers (sizes, paths, duplicates), `cx`, sidebar size/collapse prefs
  state/AppContext.tsx React Context store (Immer updates), modal/toast/live-region plumbing
  state/useActions.ts  Browser prototype's simulated cross-screen flows
  components/          Shell pieces and shared UI (chips, empty states, state switcher)
  dialogs/             Modal dialogs grouped by feature
  pages/               One file per screen, each exporting its title, notes and body
src-tauri/             Placeholder Tauri shell (not the backend application)
```
