export const SIDEBAR = { defaultWidth: 232, min: 200, max: 360, collapsed: 58, step: 16 };
/** Dragging narrower than this snaps the sidebar into collapsed (icon-only) mode. */
const SNAP_TO_COLLAPSE = 140;
const KEY = "fileporter.sidebar";

export interface SidebarPrefs {
  collapsed: boolean;
  width: number;
}

export const clampWidth = (w: number) => Math.round(Math.min(SIDEBAR.max, Math.max(SIDEBAR.min, w)));

/** Maps a raw dragged width to the resulting sidebar state, keeping the last expanded width when collapsing. */
export function resolveDrag(raw: number, lastWidth: number): SidebarPrefs {
  return raw < SNAP_TO_COLLAPSE ? { collapsed: true, width: lastWidth } : { collapsed: false, width: clampWidth(raw) };
}

export function loadSidebar(): SidebarPrefs {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || "null");
    if (v && typeof v.collapsed === "boolean" && typeof v.width === "number") return { collapsed: v.collapsed, width: clampWidth(v.width) };
  } catch {
    // Fall through to defaults on missing or corrupt data.
  }
  return { collapsed: false, width: SIDEBAR.defaultWidth };
}

export function saveSidebar(prefs: SidebarPrefs) {
  try {
    localStorage.setItem(KEY, JSON.stringify(prefs));
  } catch {
    // Storage unavailable; the layout still works for this session.
  }
}
