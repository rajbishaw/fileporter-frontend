import { useMemo } from "react";
import { api } from "../backend/api";
import { createThumbnailLoader, inferFileKind, type BrowseFile } from "../lib/categoryFiles";
import { suggestionFolder, type AssistantSuggestion } from "../lib/suggestions";
import { SuggestionsList } from "./Suggestions";

export function AssistantSuggestions({ suggestions, selected, disabled, managerLabel, files, revision, onSelect, onDismiss, onReveal }: {
  suggestions: AssistantSuggestion[];
  selected: ReadonlySet<string>;
  disabled: boolean;
  managerLabel: string;
  files: ReadonlyMap<string, BrowseFile>;
  revision: string;
  onSelect: (ids: string[], checked: boolean) => void;
  onDismiss: (suggestion: AssistantSuggestion) => void;
  onReveal: (fileId: string) => void;
}) {
  const load = useMemo(() => createThumbnailLoader((id) => api.filesThumbnail({ id })), [revision]);
  const byId = new Map(suggestions.map((item) => [item.id, item]));
  return <SuggestionsList suggestions={suggestions.map((item) => {
    const file = files.get(item.fileId) ?? { id: item.fileId, name: item.name, kind: inferFileKind(item.name), size: item.sizeBytes, path: "" };
    return { ...item, file, location: suggestionFolder(file.path) };
  })} selected={selected} disabled={disabled} load={load} onSelect={onSelect} managerLabel={managerLabel}
    onDismiss={(id) => { const item = byId.get(id); if (item) onDismiss(item); }}
    onReveal={(id) => { const item = byId.get(id); if (item) onReveal(item.fileId); }} />;
}
