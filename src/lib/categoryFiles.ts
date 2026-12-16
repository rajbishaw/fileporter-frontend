import type { FileKind } from "@bindings/FileKind";
import type { FileType } from "../types";

export const CATEGORY_LABELS: Record<FileKind, string> = {
  document: "Documents",
  image: "Images",
  video: "Videos",
  audio: "Audio",
  archive: "Archives",
  code: "Code",
  other: "Other",
};

export interface BrowseFile {
  id: string;
  name: string;
  kind: FileKind;
  size: number;
  path: string;
  createdAt?: string;
  modifiedAt?: string;
  placeholder?: boolean;
  symlink?: boolean;
  thumbnailId?: string;
}

export const PROTOTYPE_FILE_KINDS: Record<FileType, FileKind> = {
  doc: "document", img: "image", vid: "video", aud: "audio", zip: "archive", code: "code", other: "other",
};

/** Category colours, shared by Overview's storage bar and Organize's category chips. */
export const KIND_COLORS: Record<FileKind, string> = {
  document: "var(--info)",
  image: "var(--ok)",
  video: "var(--warn)",
  audio: "color-mix(in srgb, var(--acc) 70%, var(--info))",
  archive: "var(--err)",
  code: "color-mix(in srgb, var(--ok) 50%, var(--info))",
  other: "var(--ink3)",
};

export function inferFileKind(name: string): FileKind {
  const ext = name.includes(".") ? name.split(".").pop()?.toLowerCase() : "";
  if (["png", "jpg", "jpeg", "gif", "webp", "heic", "tiff", "bmp"].includes(ext ?? "")) return "image";
  if (["mp4", "mov", "mkv", "avi", "webm"].includes(ext ?? "")) return "video";
  if (["mp3", "wav", "aac", "flac", "m4a", "ogg"].includes(ext ?? "")) return "audio";
  if (["pdf", "doc", "docx", "txt", "ppt", "pptx", "xls", "xlsx"].includes(ext ?? "")) return "document";
  if (["zip", "rar", "7z", "tar", "gz", "dmg"].includes(ext ?? "")) return "archive";
  if (["js", "ts", "tsx", "jsx", "py", "rs", "go", "json", "sh", "html", "css"].includes(ext ?? "")) return "code";
  return "other";
}

export type FileViewSize = "small" | "medium" | "large";
export const FILE_VIEW_KEY = "fileporter.fileViewSize";

export function loadFileViewSize(): FileViewSize {
  try {
    const value = localStorage.getItem(FILE_VIEW_KEY);
    return value === "small" || value === "large" ? value : "medium";
  } catch (error) {
    console.error("Could not load the saved file view size.", error);
    return "medium";
  }
}

export function saveFileViewSize(value: FileViewSize): void {
  try {
    localStorage.setItem(FILE_VIEW_KEY, value);
  } catch (error) {
    console.error("Could not save the selected file view size.", error);
  }
}

export function fileType(name: string): string {
  const index = name.lastIndexOf(".");
  return index > 0 && index < name.length - 1 ? `${name.slice(index + 1).toUpperCase()} file` : "File";
}

export function fileDate(value?: string): string {
  if (!value) return "Unavailable";
  const date = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00`) : new Date(value);
  return Number.isNaN(date.getTime()) ? "Unavailable" : date.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

/** Thumbnails kept in memory (the backend also caches them on disk). */
const THUMBNAIL_MEMORY_ENTRIES = 300;

export function createThumbnailLoader(fetchThumbnail: (id: string) => Promise<string | null>) {
  const cache = new Map<string, Promise<string | null>>();
  const queue: (() => void)[] = [];
  let running = 0;
  const run = () => {
    while (running < 3 && queue.length) {
      running++;
      queue.shift()?.();
    }
  };
  return (id: string): Promise<string | null> => {
    const existing = cache.get(id);
    if (existing) {
      // Most recently used last, so eviction drops the least recently used.
      cache.delete(id);
      cache.set(id, existing);
      return existing;
    }
    const result = new Promise<string | null>((resolve, reject) => {
      queue.push(() => {
        fetchThumbnail(id).then(resolve, reject).finally(() => { running--; run(); });
      });
      run();
    });
    cache.set(id, result);
    result.catch(() => { if (cache.get(id) === result) cache.delete(id); });
    if (cache.size > THUMBNAIL_MEMORY_ENTRIES) {
      const oldest = cache.keys().next().value;
      if (oldest !== undefined) cache.delete(oldest);
    }
    return result;
  };
}
