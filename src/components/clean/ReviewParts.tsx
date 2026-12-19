// Pieces of the "Ready to clean" review: tri-state checkbox, category rows, file rows, the details panel and the
// sticky selection bar.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, ChevronRight, EyeOff, Folder, FolderOpen, X } from "lucide-react";
import { FILE_ICONS, FilePreview } from "../FileVisuals";
import { cx } from "../../lib/cx";
import { fileType } from "../../lib/categoryFiles";
import { ago, bytesOf, plural, size, type CleanCategory, type CleanItem } from "./model";

/** A real checkbox with a mixed state, drawn to match the design. */
export function Check({ checked, mixed = false, label, disabled, onChange }: { checked: boolean; mixed?: boolean; label: string; disabled?: boolean; onChange: (checked: boolean) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { if (ref.current) ref.current.indeterminate = mixed && !checked; }, [mixed, checked]);
  return <label className="review-check">
    <input ref={ref} type="checkbox" checked={checked} disabled={disabled} aria-label={label}
      onChange={(event) => onChange(event.target.checked)} />
  </label>;
}

const PAGE = 60;

export function CategoryRow({ category, selection, open, onToggle, onSelect, onDetails, onDismiss, focusRef }: {
  category: CleanCategory;
  selection: ReadonlySet<string>;
  open: boolean;
  onToggle: () => void;
  onSelect: (keys: string[], on: boolean) => void;
  onDetails: (item: CleanItem) => void;
  onDismiss: ((item: CleanItem) => void) | null;
  focusRef?: (element: HTMLElement | null) => void;
}) {
  const [shown, setShown] = useState(PAGE);
  const Icon = category.icon;
  const chosen = category.items.filter((item) => selection.has(item.key));
  const all = category.items.length > 0 && chosen.length === category.items.length;
  const total = bytesOf(category.items) + category.more.bytes;
  const listId = `review-items-${category.id}`;
  return <section className={cx("review-cat", open && "open")} aria-labelledby={`review-cat-${category.id}`} ref={focusRef}>
    <div className="review-cat-row">
      <Check checked={all} mixed={chosen.length > 0} label={`Select all in ${category.name}`} disabled={!category.items.length}
        onChange={(on) => onSelect(category.items.map((item) => item.key), on)} />
      <span className="review-cat-icon" aria-hidden="true"><Icon size={18} strokeWidth={1.8} /></span>
      <button type="button" className="review-cat-main" aria-expanded={open} aria-controls={listId} onClick={onToggle}>
        <span className="review-cat-text">
          <span className="review-cat-title"><b id={`review-cat-${category.id}`}>{category.name}</b><em>{chosen.length}/{category.items.length} selected</em></span>
          <span className="review-cat-desc">{category.description}</span>
        </span>
        <span className="review-cat-size">{chosen.length > 0 && chosen.length < category.items.length ? `${size(bytesOf(chosen))} / ` : ""}{size(total)}</span>
        {open ? <ChevronDown size={16} aria-hidden="true" /> : <ChevronRight size={16} aria-hidden="true" />}
        <span className="sr">{open ? "Hide files" : "Show files"}</span>
      </button>
    </div>
    {open && <div className="review-items" id={listId} role="list" aria-label={`${category.name} items`}>
      {category.items.slice(0, shown).map((item) => <ItemRow key={item.key} item={item} selected={selection.has(item.key)}
        onSelect={(on) => onSelect([item.key], on)} onDetails={() => onDetails(item)} onDismiss={onDismiss && item.suggestionId ? () => onDismiss(item) : null} />)}
      {shown < category.items.length && <button type="button" className="btn sm review-more" onClick={() => setShown((value) => value + PAGE)}>
        Show {Math.min(PAGE, category.items.length - shown)} more of {(category.items.length - shown).toLocaleString()}</button>}
      {category.more.count > 0 && <p className="review-more-note">{plural(category.more.count, "more item")} ({size(category.more.bytes)}) {category.more.count === 1 ? "isn’t" : "aren’t"} listed here. Clean these first, then scan again to see the rest.</p>}
    </div>}
  </section>;
}

function ItemRow({ item, selected, onSelect, onDetails, onDismiss }: { item: CleanItem; selected: boolean; onSelect: (on: boolean) => void; onDetails: () => void; onDismiss: (() => void) | null }) {
  const Icon = item.target.type === "folder" ? Folder : FILE_ICONS[item.fileKind];
  return <div className={cx("review-item", selected && "selected", `kind-${item.fileKind}`)} role="listitem">
    <Check checked={selected} label={`Select ${item.name}`} onChange={onSelect} />
    <span className="review-ficon" aria-hidden="true"><Icon size={15} strokeWidth={1.8} /></span>
    <button type="button" className="review-item-main" onClick={onDetails} aria-label={`${item.name}, ${item.folder}. Show details`}>
      <b>{item.name}</b><span>{item.folder}</span>
    </button>
    <span className="review-ev" title={item.reason}>
      <span className={cx("review-dot", item.proof ? "proof" : "hint")} aria-hidden="true" />
      <span className="sr">{item.proof ? "Proof: " : "Hint: "}</span><span className="review-ev-text">{item.reason}</span>
    </span>
    <span className="review-size">{size(item.sizeBytes)}</span>
    <span className="review-when">{item.modifiedAt ? ago(item.modifiedAt) : ""}</span>
    {onDismiss ? <button type="button" className="review-icon-btn" onClick={onDismiss} aria-label={`Not now: ${item.name}`} title="Not now"><EyeOff size={14} aria-hidden="true" /></button>
      : <span className="review-icon-gap" aria-hidden="true" />}
  </div>;
}

/** Renders into the window's main area, so the bar and panel stay put while the review scrolls. */
function InMain({ children }: { children: ReactNode }) {
  const anchor = useRef<HTMLSpanElement>(null);
  const [main, setMain] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => { setMain(anchor.current?.closest("main") ?? null); }, []);
  return <><span ref={anchor} hidden />{main && createPortal(<div className="review-page review-portal">{children}</div>, main)}</>;
}

export function SelectionBar({ count, bytes, onClear, onClean, busy, beside }: { count: number; bytes: number; onClear: () => void; onClean: () => void; busy?: boolean; beside?: boolean }) {
  return <InMain>
    <div className={cx("review-bar", beside && "beside")} role="region" aria-label="Selected items">
      <div className="review-bar-info"><b>{plural(count, "item")} selected</b><span>{size(bytes)} would be freed</span></div>
      <button type="button" className="btn review-bar-clear" onClick={onClear}>Clear selection</button>
      <span className="review-grow" />
      <button type="button" className="btn pri review-bar-go" onClick={onClean} disabled={busy}>Clean up · {size(bytes)}</button>
    </div>
  </InMain>;
}

export function DetailsPanel({ item, selected, onClose, onSelect, onReveal, onDismiss, managerLabel, thumbnail }: {
  item: CleanItem; selected: boolean; onClose: () => void; onSelect: (on: boolean) => void;
  onReveal: (() => void) | null; onDismiss: (() => void) | null; managerLabel: string; thumbnail: ((id: string) => Promise<string | null>) | null;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus({ preventScroll: true }); }, [item.key]);
  const fileId = item.target.type === "file" ? item.target.fileId : undefined;
  const previewable = !!thumbnail && !!fileId && ["image", "video", "document"].includes(item.fileKind);
  return <InMain>
    <aside className="review-drawer" aria-labelledby="review-drawer-title">
      <div className="review-drawer-head"><span>Details</span><button type="button" className="review-icon-btn" onClick={onClose} aria-label="Close details"><X size={16} aria-hidden="true" /></button></div>
      <FilePreview key={item.key} large folder={item.target.type === "folder"} load={thumbnail ?? (async () => null)}
        file={{ id: fileId ?? item.key, name: item.name, kind: item.fileKind, size: item.sizeBytes, path: item.path, thumbnailId: previewable ? fileId : undefined }} />
      <h2 id="review-drawer-title" ref={heading} tabIndex={-1}>{item.name}</h2>
      <p className="review-drawer-kind">{item.target.type === "folder" ? `Folder · ${plural(item.fileCount ?? 0, "file")}` : fileType(item.name)} · {size(item.sizeBytes)}</p>
      <dl>
        <dt>Location</dt><dd>{item.folder}</dd>
        {item.modifiedAt && <><dt>Modified</dt><dd>{ago(item.modifiedAt)}</dd></>}
      </dl>
      <div className="review-why">
        <span className={cx("review-dot", item.proof ? "proof" : "hint")} aria-hidden="true" />
        <span><b>{item.proof ? "Why it can go" : "Why it’s listed"}</b>{item.reason}
          {!item.proof && <> FilePorter can’t tell whether you still need this, so you decide.</>}</span>
      </div>
      <div className="review-drawer-actions">
        <button type="button" className={cx("btn", !selected && "pri")} onClick={() => onSelect(!selected)}>{selected ? "Deselect" : "Select for clean up"}</button>
        {onReveal && <button type="button" className="btn" onClick={onReveal}><FolderOpen size={14} aria-hidden="true" /> Show in {managerLabel}</button>}
        {onDismiss && <button type="button" className="btn" onClick={onDismiss}><EyeOff size={14} aria-hidden="true" /> Not now</button>}
      </div>
    </aside>
  </InMain>;
}
