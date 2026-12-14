import type { ActionKind } from "@bindings/ActionKind";
import type { PlannedAction } from "@bindings/PlannedAction";
import type { ConflictPolicy } from "@bindings/ConflictPolicy";
import type { FileItem } from "@bindings/FileItem";
import type { SuggestionItem } from "@bindings/SuggestionItem";
import type { SuggestionKind } from "@bindings/SuggestionKind";

export interface Suggestion {
  id: string;
  name: string;
  action: string;
  explanation: string;
  destination: string;
  warning?: string;
  disabled?: boolean;
}

export type AssistantCategory = "organize" | SuggestionKind;

export interface AssistantSuggestion extends Suggestion {
  category: AssistantCategory;
  fileId: string;
  sizeBytes: number;
  dismissalKey: string;
  path?: string;
  /** Backend suggestion ID; dismissals of these are stored by the backend. */
  suggestionId?: string;
  keepFileId?: string;
}

export function suggestionFolder(path: string): string {
  const parts = path.split(/[\\/]/).filter(Boolean);
  return parts.length > 1 ? parts[parts.length - 2] : "Unavailable";
}

export function dismissalKey(category: AssistantCategory, file: FileItem): string {
  return JSON.stringify([category, file.path, file.sizeBytes, file.modifiedAt ?? null]);
}

/** Backend suggestions are review-first: selecting them leads to a clean-up preview, never a direct change. */
export function backendSuggestion(item: SuggestionItem): AssistantSuggestion {
  return {
    id: `${item.kind}:${item.suggestionId}`, suggestionId: item.suggestionId, fileId: item.fileId,
    category: item.kind, name: item.name, sizeBytes: item.sizeBytes, path: item.path,
    action: "Review", explanation: item.reason, destination: "", dismissalKey: item.suggestionId,
    ...(item.keepFileId ? { keepFileId: item.keepFileId } : {}),
  };
}

export function groupSuggestions(suggestions: Suggestion[]): Map<string, Suggestion[]> {
  const groups = new Map<string, Suggestion[]>();
  for (const suggestion of suggestions) {
    const items = groups.get(suggestion.destination) ?? [];
    items.push(suggestion);
    groups.set(suggestion.destination, items);
  }
  return groups;
}

export function suggestionPageNumbers(page: number, pages: number): (number | null)[] {
  const visible = [...new Set([0, page - 1, page, page + 1, pages - 1])]
    .filter((value) => value >= 0 && value < pages)
    .sort((a, b) => a - b);
  const result: (number | null)[] = [];
  for (const value of visible) {
    const previous = result[result.length - 1];
    if (typeof previous === "number" && value - previous === 2) result.push(previous + 1);
    else if (typeof previous === "number" && value - previous > 2) result.push(null);
    result.push(value);
  }
  return result;
}

export function conflictWarning(policy: ConflictPolicy, trashLabel: string, resolvedName?: string): string {
  switch (policy) {
    case "skip":
      return "A file with this name already exists. This file will be skipped.";
    case "replace":
      return `A file with this name already exists. The existing file will be moved to ${trashLabel} and replaced.`;
    case "keepBoth":
      return resolvedName
        ? `A file with this name already exists. Both will be kept; this file will be named “${resolvedName}”.`
        : "A file with this name already exists. Both will be kept using different names.";
  }
}

export function plannedSuggestion(action: PlannedAction, trashLabel: string): Suggestion {
  const parts = action.to?.split(/[\\/]/).filter(Boolean) ?? [];
  const destination = action.action === "trash" || action.action === "trashFolder" ? trashLabel : parts[parts.length - 2] ?? "Unavailable";
  const newName = parts[parts.length - 1];
  const skipped = action.conflict?.policy === "skip";
  const labels: Record<ActionKind, string> = { move: "Move", copy: "Copy", rename: "Rename", trash: "Move to trash", trashFolder: "Move folder to trash", archive: "Archive" };
  const explanations: Record<ActionKind, string> = {
    move: `Move this file into the ${destination} folder.`,
    copy: `Copy this file into the ${destination} folder.`,
    rename: newName ? `Rename this file to “${newName}”.` : "Rename this file.",
    trash: `Move this file to ${trashLabel}.`,
    trashFolder: `Move this folder to ${trashLabel}.`,
    archive: newName ? `Add this file to “${newName}”, then move the original to ${trashLabel}.` : `Archive this file, then move the original to ${trashLabel}.`,
  };
  return {
    id: action.actionId,
    name: action.name,
    action: skipped ? "Skip" : labels[action.action],
    explanation: skipped ? "This file will stay where it is." : explanations[action.action],
    destination,
    disabled: skipped,
    warning: action.conflict && conflictWarning(action.conflict.policy, trashLabel, action.conflict.resolvedName),
  };
}
