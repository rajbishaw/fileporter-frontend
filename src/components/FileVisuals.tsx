import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Archive, Code2, File, FileAudio, FileImage, FileText, FileVideo, Folder, Grid2X2, LayoutGrid, List, type LucideIcon } from "lucide-react";
import type { FileKind } from "@bindings/FileKind";
import { FILE_VIEW_KEY, fileType, loadFileViewSize, saveFileViewSize, type BrowseFile, type FileViewSize } from "../lib/categoryFiles";

export const FILE_ICONS: Record<FileKind, LucideIcon> = {
  document: FileText, image: FileImage, video: FileVideo, audio: FileAudio,
  archive: Archive, code: Code2, other: File,
};

const listeners = new Set<() => void>();
let currentSize: FileViewSize | undefined;
function subscribe(listener: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key === FILE_VIEW_KEY || event.key === null) {
      currentSize = loadFileViewSize();
      listener();
    }
  };
  listeners.add(listener);
  window.addEventListener("storage", onStorage);
  return () => { listeners.delete(listener); window.removeEventListener("storage", onStorage); };
}
export function useFileViewSize(): [FileViewSize, (size: FileViewSize) => void] {
  const size = useSyncExternalStore(subscribe, () => currentSize ?? loadFileViewSize(), () => "medium" as const);
  return [size, (next) => { currentSize = next; saveFileViewSize(next); listeners.forEach((listener) => listener()); }];
}

export function FileViewSelector({ size, onChange }: { size: FileViewSize; onChange: (size: FileViewSize) => void }) {
  return <div className="file-view-toolbar">
    <span className="small muted">View</span>
    <div className="file-view-selector" role="group" aria-label="File view size">
      {([["small", "Small", List], ["medium", "Medium", LayoutGrid], ["large", "Large", Grid2X2]] as const).map(([value, label, Icon]) =>
        <button type="button" key={value} aria-pressed={size === value} onClick={() => onChange(value)}>
          <Icon size={15} aria-hidden="true" /> {label}
        </button>)}
    </div>
  </div>;
}

export function FilePreview({ file, load, large = false, folder = false }: {
  file: BrowseFile;
  load: (id: string) => Promise<string | null>;
  large?: boolean;
  folder?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [source, setSource] = useState<string | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const Icon = folder ? Folder : FILE_ICONS[file.kind];

  useEffect(() => {
    const element = ref.current;
    if (!element || !file.thumbnailId) return;
    if (!("IntersectionObserver" in window)) { setVisible(true); return; }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) { setVisible(true); observer.disconnect(); }
    }, { rootMargin: "120px" });
    observer.observe(element);
    return () => observer.disconnect();
  }, [file.thumbnailId]);

  useEffect(() => {
    setSource(null);
    setUnavailable(false);
    if (!visible || !file.thumbnailId) return;
    let active = true;
    load(file.thumbnailId).then((value) => {
      if (active) { setSource(value); setUnavailable(!value); }
    }).catch((error: unknown) => {
      console.warn("Could not load file thumbnail.", error);
      if (active) setUnavailable(true);
    });
    return () => { active = false; };
  }, [file.thumbnailId, visible, load]);

  return <div ref={ref} className={`file-preview${large ? " large" : ""}${source ? " has-image" : " no-image"}`}>
    {source ? <img src={source} alt="" onError={() => { setSource(null); setUnavailable(true); }} /> :
      <div className="file-preview-icon">
        <Icon size={large ? 64 : 32} strokeWidth={1.5} aria-hidden="true" />
        <span>{folder ? "Folder" : file.placeholder ? "Cloud file" : file.symlink ? "Symbolic link" : unavailable ? "Preview unavailable" : fileType(file.name)}</span>
      </div>}
  </div>;
}
