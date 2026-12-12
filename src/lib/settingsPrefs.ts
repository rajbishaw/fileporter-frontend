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

export function changedBackendSettings(saved: Settings, draft: Settings): SettingsPatch {
  const patch: SettingsPatch = {};
  if (draft.pathDisplayMode !== saved.pathDisplayMode) patch.pathDisplayMode = draft.pathDisplayMode;
  if (draft.defaultConflictPolicy !== saved.defaultConflictPolicy) patch.defaultConflictPolicy = draft.defaultConflictPolicy;
  if (draft.defaultDuplicateAction !== saved.defaultDuplicateAction) patch.defaultDuplicateAction = draft.defaultDuplicateAction;
  if (draft.deviceName !== saved.deviceName) patch.deviceName = draft.deviceName;
  return patch;
}
