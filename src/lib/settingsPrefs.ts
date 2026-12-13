import type { Settings } from "@bindings/Settings";
import type { SettingsPatch } from "@bindings/SettingsPatch";

export function changedBackendSettings(saved: Settings, draft: Settings): SettingsPatch {
  const patch: SettingsPatch = {};
  if (draft.pathDisplayMode !== saved.pathDisplayMode) patch.pathDisplayMode = draft.pathDisplayMode;
  if (draft.defaultConflictPolicy !== saved.defaultConflictPolicy) patch.defaultConflictPolicy = draft.defaultConflictPolicy;
  if (draft.defaultDuplicateAction !== saved.defaultDuplicateAction) patch.defaultDuplicateAction = draft.defaultDuplicateAction;
  if (draft.deviceName !== saved.deviceName) patch.deviceName = draft.deviceName;
  return patch;
}
