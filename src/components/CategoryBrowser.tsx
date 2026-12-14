import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, FolderOpen } from "lucide-react";
import type { CategorySummary } from "@bindings/CategorySummary";
import type { FileDetail } from "@bindings/FileDetail";
import type { FileKind } from "@bindings/FileKind";
import { api } from "../backend/api";
import { toAppError } from "../backend/call";
import { CATEGORY_LABELS, createThumbnailLoader, fileDate, fileType, type BrowseFile } from "../lib/categoryFiles";
import { fmt } from "../lib/format";
import { FILE_ICONS, FilePreview, FileViewSelector, useFileViewSize } from "./FileVisuals";

export function CategoryBrowser({ categories, kind, onKindChange, files, loading, filesError, onRetry, pagination, desktop, managerLabel, revision }: {
  categories: CategorySummary[];
  kind: FileKind | null;
  onKindChange: (kind: FileKind | null) => void;
  files: BrowseFile[];
  loading: boolean;
  filesError?: boolean;
  onRetry?: () => void;
  pagination?: ReactNode;
  desktop: boolean;
  managerLabel: string;
  revision: string;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<FileDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState("");
  const [revealBusy, setRevealBusy] = useState(false);
  const [viewSize, setViewSize] = useFileViewSize();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const selected = files.find((file) => file.id === selectedId);
  const loadThumbnail = useMemo(() => createThumbnailLoader((id) => api.filesThumbnail({ id })), [revision]);

  useEffect(() => {
    setSelectedId(null);
  }, [kind, revision]);

  useEffect(() => {
    if (!kind || !headingRef.current) return;
    headingRef.current.focus({ preventScroll: true });
    headingRef.current.scrollIntoView({
      block: "nearest",
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
    });
  }, [kind, selectedId]);

  useEffect(() => {
    setDetail(null);
    setDetailError("");
    if (!desktop || !selectedId) {
      setDetailLoading(false);
      return;
    }
    let active = true;
    setDetailLoading(true);
    api.filesGetMetadata({ id: selectedId }).then((result) => {
      if (active) setDetail(result);
    }).catch((error: unknown) => {
      if (active) setDetailError(toAppError(error).message);
    }).finally(() => { if (active) setDetailLoading(false); });
    return () => { active = false; };
  }, [desktop, selectedId]);

  const reveal = async () => {
    if (!selected || revealBusy) return;
    setRevealBusy(true);
    setDetailError("");
    try {
      await api.filesReveal({ id: selected.id });
    } catch (error) {
      setDetailError(toAppError(error).message);
    } finally {
      setRevealBusy(false);
    }
  };

  if (!kind) {
    return (
      <div className="category-grid">
        {categories.map((category) => {
          const Icon = FILE_ICONS[category.kind];
          return (
            <button type="button" className="card category-card" key={category.kind} onClick={() => onKindChange(category.kind)}>
              <span className="category-icon"><Icon size={19} strokeWidth={1.7} aria-hidden="true" /></span>
              <span className="category-card-content">
                <span className="category-card-title">{CATEGORY_LABELS[category.kind]}</span>
                <span className="category-meta"><span><span className="category-count">{category.fileCount.toLocaleString()}</span> {category.fileCount === 1 ? "file" : "files"}</span><span aria-hidden="true">·</span><span>{fmt(category.totalBytes)}</span></span>
              </span>
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <section className="category-browser" aria-label={`${CATEGORY_LABELS[kind]} files`}>
      <div className="row category-heading">
        <button type="button" className="btn sm" onClick={() => selected ? setSelectedId(null) : onKindChange(null)}>
          <ArrowLeft size={15} aria-hidden="true" /> {selected ? `Back to ${CATEGORY_LABELS[kind]}` : "All categories"}
        </button>
        <h2 ref={headingRef} tabIndex={-1}>{selected ? "File details" : CATEGORY_LABELS[kind]}</h2>
        {!selected && <span className="small muted">{categories.find((category) => category.kind === kind)?.fileCount ?? 0} files</span>}
      </div>
      {!selected && (
        <FileViewSelector size={viewSize} onChange={setViewSize} />
      )}
      {selected ? (
        <div className="file-detail card">
          <FilePreview key={`detail-${selected.id}`} file={selected} load={loadThumbnail} large />
          <div className="file-detail-info">
            <span className="small muted">{CATEGORY_LABELS[selected.kind]} / {fileType(selected.name)}</span>
            <h3>{selected.name}</h3>
            {detailError && <div className="banner err" role="alert">{detailError}</div>}
            {detailLoading && <p className="small muted" role="status">Loading file information…</p>}
            <dl className="file-metadata detail-metadata">
              <div><dt>File type</dt><dd>{fileType(selected.name)}</dd></div>
              <div><dt>Size</dt><dd>{fmt(selected.size)}</dd></div>
              <div><dt>Date added</dt><dd>Unavailable</dd></div>
              <div><dt>Created</dt><dd>{fileDate(selected.createdAt)}</dd></div>
              <div><dt>Last modified</dt><dd>{fileDate(selected.modifiedAt)}</dd></div>
              <div><dt>Location</dt><dd className="file-location">{selected.path || "Unavailable"}</dd></div>
              {selected.placeholder && <div><dt>Availability</dt><dd>Cloud placeholder</dd></div>}
              {selected.symlink && <div><dt>Kind</dt><dd>Symbolic link</dd></div>}
              {detail?.isReadOnly && <div><dt>Permissions</dt><dd>Read-only</dd></div>}
              {detail?.isHidden && <div><dt>Visibility</dt><dd>Hidden</dd></div>}
              {detail?.contentHash && <div><dt>Content hash</dt><dd className="file-location">{detail.contentHash}</dd></div>}
            </dl>
            {desktop ? (
              <button type="button" className="btn" disabled={revealBusy} onClick={() => { void reveal(); }}>
                <FolderOpen size={16} aria-hidden="true" /> Show in {managerLabel}
              </button>
            ) : <p className="small muted">File location is unavailable in the browser prototype.</p>}
          </div>
        </div>
      ) : loading ? <p role="status">Loading files…</p> : files.length ? (
        <>
          <div key={viewSize} className={`file-grid file-grid-${viewSize} file-grid-anim`}>
            {files.map((file) => (
              <button type="button" className="file-card" key={file.id} onClick={() => setSelectedId(file.id)}>
                <FilePreview file={file} load={loadThumbnail} />
                <span className="file-card-body">
                  <strong className="file-name" title={file.name}>{file.name}</strong>
                  <span className="file-card-type small muted">{fileType(file.name)}</span>
                  <span className="file-card-size small muted">{fmt(file.size)}</span>
                  <span className="file-card-date small muted">{fileDate(file.modifiedAt)}</span>
                </span>
              </button>
            ))}
          </div>
          {pagination}
        </>
      ) : filesError ? <div className="banner err" role="alert">Could not load files. {onRetry && <button className="btn sm" onClick={onRetry}>Try again</button>}</div>
        : <p className="muted">No files in this category.</p>}
    </section>
  );
}
