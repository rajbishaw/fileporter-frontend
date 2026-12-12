export type ThemeId = "graphite" | "midnight" | "aurora" | "emerald" | "cyan" | "vicecity" | "crimson";

export interface ThemeDef {
  id: ThemeId;
  name: string;
  tags: string;
  /** Colours used to paint the preview card; the live palette lives in index.css. */
  preview: { bg: string; ink: string; muted: string; acc: string; onacc: string; swatches: string[] };
}

export const DEFAULT_THEME: ThemeId = "graphite";
const STORAGE_KEY = "fileporter.theme";

export const THEMES: ThemeDef[] = [
  {
    id: "graphite",
    name: "Graphite Dark",
    tags: "Clean · Neutral · Distraction-free",
    preview: { bg: "#121315", ink: "#e8e9eb", muted: "#a4a8ae", acc: "#e8e9eb", onacc: "#000", swatches: ["#0e0f11", "#1f2125", "#383b41", "#8a8f96", "#e8e9eb"] },
  },
  {
    id: "midnight",
    name: "Midnight Blue",
    tags: "Modern · Technical · Trustworthy",
    preview: { bg: "#0a1020", ink: "#e8eef8", muted: "#9fabbf", acc: "#398bff", onacc: "#06101f", swatches: ["#080d1a", "#152036", "#2a3756", "#398bff", "#e8eef8"] },
  },
  {
    id: "aurora",
    name: "Aurora Purple",
    tags: "Futuristic · Creative · Premium",
    preview: { bg: "#130f20", ink: "#ece8f8", muted: "#aca4c2", acc: "#a78bfa", onacc: "#140f22", swatches: ["#0f0c1a", "#211b33", "#3a3052", "#a78bfa", "#ece8f8"] },
  },
  {
    id: "emerald",
    name: "Emerald Dark",
    tags: "Fresh · Balanced · Efficient",
    preview: { bg: "#0b1715", ink: "#e6f4ef", muted: "#9db5ad", acc: "#34d399", onacc: "#04150f", swatches: ["#091311", "#152824", "#264139", "#34d399", "#e6f4ef"] },
  },
  {
    id: "cyan",
    name: "Cyber Cyan",
    tags: "Energetic · Digital · Modern",
    preview: { bg: "#09151c", ink: "#e4f4f8", muted: "#9bb3bc", acc: "#22d3ee", onacc: "#03141a", swatches: ["#071117", "#132630", "#243f4d", "#22d3ee", "#e4f4f8"] },
  },
  {
    id: "vicecity",
    name: "Vice City – Neon Nights",
    tags: "Neon · Retro · Synthwave",
    preview: { bg: "#100b1c", ink: "#f5eeff", muted: "#c4b6dc", acc: "#ff3cac", onacc: "#1a0614", swatches: ["#211634", "#ff3cac", "#00e5ff", "#9b5cff", "#ff8a3d"] },
  },
  {
    id: "crimson",
    name: "Crimson Noir – Red Edition",
    tags: "Elegant · Refined · Crimson",
    preview: { bg: "#10090B", ink: "#F4E9EA", muted: "#C3A8AD", acc: "#FF4545", onacc: "#10090B", swatches: ["#10090B", "#190D11", "#271218", "#421923", "#FF4545"] },
  },
];

const isTheme = (v: unknown): v is ThemeId => THEMES.some((t) => t.id === v);

export function loadTheme(): ThemeId {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    return isTheme(saved) ? saved : DEFAULT_THEME;
  } catch {
    return DEFAULT_THEME;
  }
}

/** Applies the palette via <html data-theme> and remembers it (localStorage persists in the Tauri webview). */
export function applyTheme(id: ThemeId) {
  document.documentElement.dataset.theme = id;
  try {
    localStorage.setItem(STORAGE_KEY, id);
  } catch {
    // Storage can be unavailable (e.g. private mode); the theme still applies for this session.
  }
}
