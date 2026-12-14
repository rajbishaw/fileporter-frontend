import type { AppError } from "@bindings/AppError";
import type { CopyContext } from "@bindings/CopyContext";
import type { DuplicateConfidence } from "@bindings/DuplicateConfidence";
import type { DuplicateGroup } from "@bindings/DuplicateGroup";
import type { DuplicatesPage } from "@bindings/DuplicatesPage";

export const ALL_CONTEXTS: CopyContext[] = ["user", "project", "dependency"];

export const CONFIDENCE: Record<DuplicateConfidence, { label: string; chip: string }> = {
  safe: { label: "Safe to remove", chip: "ok" },
  review: { label: "Check first", chip: "warn" },
  keep: { label: "Part of a project", chip: "mute" },
};

export const CONTEXT_LABELS: Record<CopyContext, string> = {
  user: "Your files",
  project: "Project files",
  dependency: "Dependency files",
};

/** Adds default ticks for new groups: extra copies only when the backend preselects them, never the suggested keep. */
export function initialSelection(groups: DuplicateGroup[], previous: Record<string, boolean>): Record<string, boolean> {
  const out = { ...previous };
  for (const group of groups) {
    for (const file of group.files) {
      out[file.id] = previous[file.id] ?? (group.preselect && !group.kept && file.id !== group.suggestedKeepId);
    }
  }
  return out;
}

/** True when the selection would remove every copy of a group (the backend refuses this). */
export function removesEveryCopy(group: DuplicateGroup, selected: Record<string, boolean>): boolean {
  return group.files.filter((file) => selected[file.id]).length >= group.fileCount;
}

export interface HiddenNotice {
  key: "contexts" | "small" | "kept";
  text: string;
  action: string;
}

type PageCounts = Pick<DuplicatesPage, "contextCounts" | "smallGroupCount" | "keptGroupCount">;

export function hiddenNotices(page: PageCounts, shown: { contexts: CopyContext[]; allSizes: boolean; includeKept: boolean }): HiddenNotice[] {
  const notices: HiddenNotice[] = [];
  const hidden = page.contextCounts.filter((count) => !shown.contexts.includes(count.context) && count.groupCount > 0);
  if (hidden.length) {
    notices.push({
      key: "contexts",
      text: `${hidden.map((count) => `${count.groupCount.toLocaleString()} ${count.context} ${count.groupCount === 1 ? "group" : "groups"}`).join(" and ")} hidden`,
      action: "Show",
    });
  }
  if (!shown.allSizes && page.smallGroupCount > 0) {
    notices.push({ key: "small", text: `${page.smallGroupCount.toLocaleString()} small ${page.smallGroupCount === 1 ? "group" : "groups"} hidden`, action: "Show all sizes" });
  }
  if (!shown.includeKept && page.keptGroupCount > 0) {
    notices.push({ key: "kept", text: `${page.keptGroupCount.toLocaleString()} ${page.keptGroupCount === 1 ? "group" : "groups"} you kept`, action: "Show" });
  }
  return notices;
}

export function errorDetail(error: AppError, key: string): string | undefined {
  const details = error.details;
  if (!details || typeof details !== "object" || Array.isArray(details)) return undefined;
  const value = (details as Record<string, unknown>)[key];
  return typeof value === "string" ? value : undefined;
}
