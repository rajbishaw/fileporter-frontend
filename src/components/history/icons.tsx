import { AlertTriangle, ArrowDownToLine, ArrowUpFromLine, Archive, CheckCircle2, Copy, File, FileCode, FileText, Film, Folder, FolderInput, History, Image, Info, LoaderCircle, Music, Search, Trash2, Undo2, Wand2, X, XCircle, type LucideIcon } from "lucide-react";
import type { FileKind } from "@bindings/FileKind";
import type { EntryIcon, EntryStatus, StatusIcon } from "./feed";

export const ENTRY_ICONS: Record<EntryIcon, LucideIcon> = {
  scan: Search, cleanup: Trash2, duplicates: Copy, rule: Wand2, organize: FolderInput, undo: Undo2,
  sent: ArrowUpFromLine, received: ArrowDownToLine, other: History,
};

const STATUS_ICONS: Record<StatusIcon, LucideIcon> = {
  ok: CheckCircle2, err: XCircle, warn: AlertTriangle, x: X, undo: Undo2, info: Info, busy: LoaderCircle,
};

export const FILE_ICONS: Record<FileKind, LucideIcon> = {
  document: FileText, image: Image, video: Film, audio: Music, archive: Archive, code: FileCode, other: File,
};
export const FolderIcon = Folder;

export function StatusText({ status, className }: { status: EntryStatus; className?: string }) {
  const Icon = STATUS_ICONS[status.icon];
  return (
    <span className={`history-status ${status.tone}${className ? ` ${className}` : ""}`}>
      <Icon size={14} aria-hidden="true" className={status.icon === "busy" ? "history-spin" : undefined} />
      <span>{status.label}</span>
    </span>
  );
}
