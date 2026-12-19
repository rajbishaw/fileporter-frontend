import { useEffect, useRef, useState, type ReactNode } from "react";
import type { FileKind } from "@bindings/FileKind";
import type { EntryStatus } from "./feed";
import { FILE_ICONS, FolderIcon, StatusText } from "./icons";

export interface DetailItem {
  id: string;
  name: string;
  /** Where it was / went, already formatted for display. */
  path?: string;
  kind: FileKind;
  folder?: boolean;
  size?: string;
  status?: EntryStatus;
  /** Can be put back on its own. */
  selectable?: boolean;
  /** ID passed to the thumbnail loader. */
  thumbId?: string;
}

export type ThumbLoader = (id: string) => Promise<string | null>;

function Thumb({ item, load }: { item: DetailItem; load?: ThumbLoader }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    const element = ref.current;
    if (!element || !load || !item.thumbId) return;
    let active = true;
    const thumbId = item.thumbId;
    const fetchThumb = () => load(thumbId).then((value) => { if (active) setSrc(value); }, () => {});
    if (typeof IntersectionObserver === "undefined") { void fetchThumb(); return () => { active = false; }; }
    const observer = new IntersectionObserver((records) => {
      if (records.some((record) => record.isIntersecting)) { observer.disconnect(); void fetchThumb(); }
    }, { rootMargin: "200px" });
    observer.observe(element);
    return () => { active = false; observer.disconnect(); };
  }, [item.thumbId, load]);
  const Icon = item.folder ? FolderIcon : FILE_ICONS[item.kind];
  return (
    <span ref={ref} className="history-thumb" aria-hidden="true">
      {src ? <img src={src} alt="" onError={() => setSrc(null)} /> : <Icon size={16} />}
    </span>
  );
}

/** The expanded part of a History row: a short summary, then the files involved. */
export function DetailPanel({ summary, items, loading, error, onRetry, total, hasMore, loadingMore, onMore, load, selected, onSelect, onPutBack, putBackDisabled, emptyText = "No file details are kept for this entry." }: {
  summary?: ReactNode;
  items: DetailItem[] | null;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  total?: number;
  hasMore?: boolean;
  loadingMore?: boolean;
  onMore?: () => void;
  load?: ThumbLoader;
  selected?: Set<string>;
  onSelect?: (ids: string[], on: boolean) => void;
  onPutBack?: (ids: string[]) => void;
  putBackDisabled?: boolean;
  emptyText?: string;
}) {
  const selectable = items?.filter((item) => item.selectable) ?? [];
  const picked = selected ? selectable.filter((item) => selected.has(item.id)).map((item) => item.id) : [];
  const allPicked = selectable.length > 0 && picked.length === selectable.length;
  return (
    <div className="history-detail">
      {summary && <div className="history-detail-summary">{summary}</div>}
      {loading && !items ? (
        <ul className="history-files" aria-busy="true" aria-label="Loading files">
          {Array.from({ length: 3 }, (_, index) => <li key={index} className="history-file skeleton"><span /><span /></li>)}
        </ul>
      ) : error && !items ? (
        <p className="history-detail-error" role="alert">
          <span>Couldn’t load the files. {error}</span>
          {onRetry && <button type="button" className="btn sm" onClick={onRetry}>Try again</button>}
        </p>
      ) : !items?.length ? (
        <p className="history-detail-empty">{emptyText}</p>
      ) : (
        <>
          {selectable.length > 0 && onSelect && onPutBack && (
            <div className="history-detail-bar">
              <label className="history-check">
                <input type="checkbox" checked={allPicked} disabled={putBackDisabled}
                  ref={(input) => { if (input) input.indeterminate = picked.length > 0 && !allPicked; }}
                  onChange={(e) => onSelect(selectable.map((item) => item.id), e.target.checked)} />
                <span>{picked.length ? `${picked.length.toLocaleString()} selected` : "Select files to put back only those"}</span>
              </label>
              <button type="button" className="btn sm" disabled={!picked.length || putBackDisabled} onClick={() => onPutBack(picked)}>
                Put back selected
              </button>
            </div>
          )}
          <ul className="history-files">
            {items.map((item) => (
              <li key={item.id} className="history-file">
                {item.selectable && onSelect && selected ? (
                  <input type="checkbox" className="history-file-check" aria-label={`Select ${item.name}`} checked={selected.has(item.id)}
                    disabled={putBackDisabled} onChange={(e) => onSelect([item.id], e.target.checked)} />
                ) : onSelect && selectable.length > 0 ? <span className="history-file-check" aria-hidden="true" /> : null}
                <Thumb item={item} load={load} />
                <span className="history-file-text">
                  <b title={item.name}>{item.name}</b>
                  {item.path && <span title={item.path}>{item.path}</span>}
                </span>
                {item.size && <span className="history-file-size">{item.size}</span>}
                {item.status && <StatusText status={item.status} className="history-file-status" />}
              </li>
            ))}
          </ul>
          {error && <p className="history-detail-error" role="alert"><span>{error}</span>{onRetry && <button type="button" className="btn sm" onClick={onRetry}>Try again</button>}</p>}
          {hasMore && onMore && (
            <button type="button" className="btn sm history-more" disabled={loadingMore} onClick={onMore}>
              {loadingMore ? "Loading…" : total ? `Show more (${items.length.toLocaleString()} of ${total.toLocaleString()})` : "Show more"}
            </button>
          )}
        </>
      )}
    </div>
  );
}
