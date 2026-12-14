import type { Settings } from "@bindings/Settings";
import type { SettingsPatch } from "@bindings/SettingsPatch";
import type { PathMode, Platform } from "../types";

export interface PreviewSettings {
  pathMode: PathMode;
  conflict: "keepBoth" | "skip" | "ask";
  duplicates: "trash" | "review";
  names: Record<Platform, string>;
  visible: boolean;
}

const KEY = "fileporter.previewSettings";

export function defaultPreviewSettings(): PreviewSettings {
  return {
    pathMode: "friendly",
    conflict: "keepBoth",
    duplicates: "trash",
    names: { mac: "Yashwant’s MacBook Air", win: "YASHWANT-LAPTOP" },
    visible: true,
  };
}

export function loadPreviewSettings(): PreviewSettings {
  const saved = localStorage.getItem(KEY);
  if (!saved) return defaultPreviewSettings();
  const value: unknown = JSON.parse(saved);
  if (typeof value !== "object" || value === null || !("names" in value) ||
      typeof value.names !== "object" || value.names === null ||
      !("mac" in value.names) || typeof value.names.mac !== "string" ||
      !("win" in value.names) || typeof value.names.win !== "string" ||
      !("pathMode" in value) || (value.pathMode !== "friendly" && value.pathMode !== "short" && value.pathMode !== "full") ||
      !("conflict" in value) || (value.conflict !== "keepBoth" && value.conflict !== "skip" && value.conflict !== "ask") ||
      !("duplicates" in value) || (value.duplicates !== "trash" && value.duplicates !== "review") ||
      !("visible" in value) || typeof value.visible !== "boolean") {
    throw new Error("Saved preview settings are invalid.");
  }
  return {
    pathMode: value.pathMode,
    conflict: value.conflict,
    duplicates: value.duplicates,
    names: { mac: value.names.mac, win: value.names.win },
    visible: value.visible,
  };
}

export function savePreviewSettings(settings: PreviewSettings) {
  localStorage.setItem(KEY, JSON.stringify(settings));
}

const SCALAR_SETTINGS = [
  "pathDisplayMode", "defaultConflictPolicy", "defaultDuplicateAction", "deviceName", "discoverable",
  "keepAwakeDuringTransfers", "bandwidthLimitKbps", "watchFolders", "historyRetentionDays",
] as const satisfies readonly (keyof Settings & keyof SettingsPatch)[];

function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.entries(value).filter(([, item]) => item !== undefined).sort(([a], [b]) => a.localeCompare(b))
      .map(([key, item]) => `${JSON.stringify(key)}:${stable(item)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

export function changedBackendSettings(saved: Settings, draft: Settings): SettingsPatch {
  const patch: Record<string, unknown> = {};
  for (const key of SCALAR_SETTINGS) {
    if (draft[key] !== saved[key]) patch[key] = draft[key];
  }
  // An absent receive folder means Downloads; "" clears it.
  if ((draft.defaultReceiveFolderId ?? "") !== (saved.defaultReceiveFolderId ?? "")) patch.defaultReceiveFolderId = draft.defaultReceiveFolderId ?? "";
  const exclusions = (value: Settings["duplicateExclusions"]) => ({
    folders: (value?.folders ?? []).map((item) => item.trim()).filter(Boolean),
    patterns: (value?.patterns ?? []).map((item) => item.trim()).filter(Boolean),
  });
  if (stable(exclusions(draft.duplicateExclusions)) !== stable(exclusions(saved.duplicateExclusions))) {
    patch.duplicateExclusions = exclusions(draft.duplicateExclusions);
  }
  const categories = (value: Settings["categoryExtensions"] | undefined) => Object.fromEntries(Object.entries(value ?? {})
    .map(([kind, extensions]) => [kind, (extensions ?? []).map((item) => item.trim()).filter(Boolean)] as const)
    .filter(([, extensions]) => extensions.length)) as Settings["categoryExtensions"];
  if (stable(categories(draft.categoryExtensions)) !== stable(categories(saved.categoryExtensions))) patch.categoryExtensions = categories(draft.categoryExtensions);
  return patch as SettingsPatch;
}
