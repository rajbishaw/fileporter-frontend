export type ViewMode = "development" | "normal";

const KEY = "fileporter.viewMode";

export function loadViewMode(): ViewMode {
  try {
    return localStorage.getItem(KEY) === "normal" ? "normal" : "development";
  } catch (error) {
    console.error("Could not load the saved preview mode.", error);
    return "development";
  }
}

export function saveViewMode(mode: ViewMode) {
  try {
    localStorage.setItem(KEY, mode);
  } catch (error) {
    console.error("Could not save the selected preview mode.", error);
  }
}
