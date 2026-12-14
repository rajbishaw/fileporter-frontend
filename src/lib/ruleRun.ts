const KEY = "fileporter.ruleUseExistingFolder";

/** Folder names directly inside `parent`, taken from scanned files' locations (empty folders aren't visible). */
export function subfolderNames(files: { location: string[] }[], parent: string[]): Set<string> {
  const names = new Set<string>();
  for (const file of files) {
    if (file.location.length <= parent.length) continue;
    if (parent.every((part, index) => file.location[index]?.toLowerCase() === part.toLowerCase())) {
      names.add(file.location[parent.length].toLowerCase());
    }
  }
  return names;
}

/** "T", or "T (2)", "T (3)"… when a folder with that name already exists. */
export function uniqueFolderName(base: string, existing: Set<string>): string {
  if (!existing.has(base.toLowerCase())) return base;
  for (let n = 2; ; n++) {
    const name = `${base} (${n})`;
    if (!existing.has(name.toLowerCase())) return name;
  }
}

function load(): Record<string, boolean> {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, boolean> : {};
  } catch {
    return {};
  }
}

/** Whether a rule moves files into an existing destination folder (default) or creates a new one. */
export function usesExistingFolder(ruleId: string | undefined): boolean {
  return !ruleId || load()[ruleId] !== false;
}

export function saveUsesExistingFolder(ruleId: string, useExisting: boolean): void {
  const all = load();
  if (useExisting) delete all[ruleId]; else all[ruleId] = false;
  localStorage.setItem(KEY, JSON.stringify(all));
}
