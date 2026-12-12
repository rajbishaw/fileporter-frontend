# FilePorter

Cross-platform (Windows + macOS) desktop app for smart file organisation and nearby-device file sharing.
Built with **Tauri 2**, **React**, **TypeScript** and **Tailwind CSS**.

The desktop UI connects to the separate `../fileporter-backend` Tauri application. Overview, scanning,
categories, history, settings, devices and sharing use the backend. Duplicates and rules are not
implemented by the backend; these screens are unavailable in the desktop app.
The browser-only prototype continues to use sample data.
Sharing and the other live workflows still need end-to-end desktop verification.

## Run

Clone the frontend and backend as sibling directories. The frontend imports generated types from the
backend's `bindings/` directory, so the backend checkout is required even for the frontend build.
The integration was developed against backend commit `7ff23a86392324232a6f3089b10ebb1f588cfa87`
(contract 0.4.0):

```bash
git clone https://github.com/rajbishaw/fileporter-frontend.git FilePorter-Frontend
git clone https://github.com/yash-681/fileporter-backend.git fileporter-backend
```

In `fileporter-backend/src-tauri/tauri.conf.json`, set `build.devUrl` to `http://localhost:1420`
and `build.frontendDist` to `../../FilePorter-Frontend/dist`. Remove `beforeDevCommand` when using
`cargo run`. Keep the `main` window and `app.withGlobalTauri` enabled. Set `app.security.csp` to
`default-src 'self'; script-src 'self'; connect-src ipc: http://ipc.localhost; img-src 'self' data:; style-src 'self'`
and remove `dangerousDisableAssetCspModification`. These backend configuration changes are not
included in this frontend repository.

Run the frontend server in one terminal:

```bash
cd FilePorter-Frontend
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
