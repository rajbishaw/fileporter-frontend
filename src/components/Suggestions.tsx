import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Lightbulb, X } from "lucide-react";
import type { FileKind } from "@bindings/FileKind";
import { CATEGORY_LABELS, type BrowseFile } from "../lib/categoryFiles";
import { fmt } from "../lib/format";
import type { AssistantCategory, Suggestion } from "../lib/suggestions";
import { FilePreview, FileViewSelector, useFileViewSize } from "./FileVisuals";

type Tab = "all" | AssistantCategory;
const TABS: { id: Tab; label: string }[] = [
  { id: "all", label: "All" }, { id: "organize", label: "Organize" },
  { id: "duplicates", label: "Duplicates" }, { id: "large", label: "Large Files" },
  { id: "temporary", label: "Temporary" }, { id: "old", label: "Old Files" },
];
const PAGE_SIZE = 30;

export interface SuggestionView extends Suggestion {
  category: AssistantCategory;
  file: BrowseFile;
  location: string;
}

function SuggestionRow({ item, selected, disabled, load, onSelect, onDismiss, onReveal, managerLabel, showKind }: {
  item: SuggestionView;
  showKind: boolean;
  selected: boolean;
  disabled: boolean;
  load: (id: string) => Promise<string | null>;
  onSelect: (checked: boolean) => void;
  onDismiss?: () => void;
  onReveal?: () => void;
  managerLabel?: string;
}) {
  const [expanded, setExpanded] = useState(false);
  return <div className="suggestion-item">
    <FilePreview file={item.file} load={load} />
    <div className="suggestion-content">
      <div className="suggestion-item-heading">
        <label className="suggestion-select">
          <input type="checkbox" checked={selected && !item.disabled} disabled={disabled || !!item.disabled}
            onChange={(event) => onSelect(event.target.checked)} />
          <strong title={item.name}>{item.name}</strong>
        </label>
        {showKind && <span className={`suggestion-kind-chip kind-${item.file.kind}`}>{CATEGORY_LABELS[item.file.kind]}</span>}
        <button type="button" className="suggestion-review-toggle" aria-expanded={expanded}
          aria-label={`Review ${item.name}`} onClick={() => setExpanded(!expanded)}>Review</button>
      </div>
      <div className="suggestion-info">
        <span>{item.category === "organize" ? "Currently in" : "Location"}: {item.location}</span>
        {item.category === "organize" ? <span>Suggested location: {item.destination}</span> : <span>File size: {fmt(item.file.size)}</span>}
      </div>
      {item.warning && <div className="suggestion-warning">{item.warning}</div>}
      {expanded && <div className="suggestion-review-content">
        <p>{item.explanation}</p>
        {item.category !== "organize" && <p>Select it to preview a clean-up. Nothing changes until you confirm.</p>}
        <div className="row">
          {onReveal && item.category !== "organize" && <button type="button" className="btn sm" disabled={disabled} onClick={onReveal}>Show in {managerLabel}</button>}
          {onDismiss && <button type="button" className="btn sm" disabled={disabled} onClick={onDismiss}>Dismiss suggestion</button>}
        </div>
      </div>}
    </div>
  </div>;
}

export function SuggestionsLauncher({ count, onOpen, visible = false }: { count: number; onOpen: () => void; visible?: boolean }) {
  const anchor = useRef<HTMLSpanElement>(null);
  const [container, setContainer] = useState<HTMLElement | null>(null);
  useEffect(() => { setContainer(anchor.current?.closest("main") ?? null); }, []);
  return <>
    <span ref={anchor} hidden />
    {container && (count > 0 || visible) && createPortal(
      <button type="button" className="suggestions-launcher" onClick={onOpen} aria-label={`Open FilePorter Suggestions, ${count} pending`} aria-haspopup="dialog">
        <Lightbulb size={19} aria-hidden="true" />
        <span className="suggestions-badge" aria-hidden="true">{count}</span>
      </button>, container,
    )}
  </>;
}

export function SuggestionsPopup({ onClose, children, dismissDisabled = false }: { onClose: () => void; children: ReactNode; dismissDisabled?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    dialog.showModal();
    return () => { dialog.close(); };
  }, []);
  return createPortal(
    <dialog ref={ref} className="suggestions-popup" aria-labelledby="suggestions-title"
      onKeyDown={(event) => { if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); if (!dismissDisabled) onClose(); } }}
      onCancel={(event) => { event.preventDefault(); if (!dismissDisabled) onClose(); }}>
      <div className="suggestions-popup-heading">
        <div><h2 id="suggestions-title">FilePorter Suggestions</h2><p className="small muted">Here are a few ways to organize and clean up your files.</p></div>
        <button type="button" className="suggestions-close" aria-label="Close suggestions" disabled={dismissDisabled} onClick={onClose}><X size={20} aria-hidden="true" /></button>
      </div>
      {children}
    </dialog>,
    document.body,
  );
}

export function SuggestionsSummary({ count, bytes }: { count: number; bytes: number }) {
  return <div className="suggestions-summary" aria-label="Suggestions summary">
    <span>Files found: <strong>{count.toLocaleString()}</strong></span>
    <span>Space identified: <strong>{fmt(bytes)}</strong></span>
  </div>;
}

export function SuggestionsList({ suggestions: allSuggestions, selected, onSelect, disabled = false, load, onDismiss, onReveal, managerLabel, counts: totals, emptyDuplicates, footer, fileKind = "", onFileKindChange }: {
  suggestions: SuggestionView[];
  selected: ReadonlySet<string>;
  onSelect: (ids: string[], checked: boolean) => void;
  disabled?: boolean;
  load: (id: string) => Promise<string | null>;
  onDismiss?: (id: string) => void;
  onReveal?: (id: string) => void;
  managerLabel?: string;
  /** Totals across every page, from the backend; falls back to the loaded items. */
  counts?: Partial<Record<Tab, number>>;
  emptyDuplicates?: ReactNode;
  footer?: ReactNode;
  /** File category (Images, Documents…) the suggestions are limited to; "" shows every file. */
  fileKind?: FileKind | "";
  onFileKindChange?: (kind: FileKind | "") => void;
}) {
  const suggestions = fileKind ? allSuggestions.filter((item) => item.file.kind === fileKind) : allSuggestions;
  // Backend totals cover every file; once filtered, count what is loaded.
  const counts = fileKind ? undefined : totals;
  const [tab, setTab] = useState<Tab>("all");
  const [destination, setDestination] = useState("");
  const [visible, setVisible] = useState(PAGE_SIZE);
  const [size, setSize] = useFileViewSize();
  const id = useId();
  const inTab = suggestions.filter((item) => tab === "all" || item.category === tab);
  const destinations = [...new Set(inTab.filter((item) => item.category === "organize").map((item) => item.destination))];
  const filtered = tab === "organize" && destination ? inTab.filter((item) => item.destination === destination) : inTab;
  const selectable = filtered.filter((item) => !item.disabled);
  const allSelected = selectable.length > 0 && selectable.every((item) => selected.has(item.id));
  const activate = (next: Tab) => { setTab(next); setDestination(""); setVisible(PAGE_SIZE); };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const index = TABS.findIndex((item) => item.id === tab);
    const next = event.key === "ArrowRight" ? (index + 1) % TABS.length
      : event.key === "ArrowLeft" ? (index - 1 + TABS.length) % TABS.length
      : event.key === "Home" ? 0 : event.key === "End" ? TABS.length - 1 : -1;
    if (next < 0) return;
    event.preventDefault();
    activate(TABS[next].id);
    event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus();
  };
  return <>
    <div className="suggestions-tabs" role="tablist" aria-label="Suggestion categories" onKeyDown={onKeyDown}>
      {TABS.map((item) => <button key={item.id} type="button" role="tab" id={`${id}-${item.id}`} aria-controls={`${id}-panel`}
        aria-selected={tab === item.id} tabIndex={tab === item.id ? 0 : -1} className={tab === item.id ? "active" : ""}
        onClick={() => activate(item.id)}>{item.label} <span>{counts?.[item.id] ?? (item.id === "all" ? suggestions.length : suggestions.filter((suggestion) => suggestion.category === item.id).length)}</span></button>)}
    </div>
    <div role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-${tab}`}>
      <div className="suggestions-controls">
        {onFileKindChange && <label className="suggestions-file-kind">
          <span className="sr">Show suggestions for</span>
          <select aria-label="Show suggestions for" value={fileKind} onChange={(event) => { onFileKindChange(event.target.value as FileKind | ""); setVisible(PAGE_SIZE); setDestination(""); }}>
            <option value="">All files</option>
            {(Object.keys(CATEGORY_LABELS) as FileKind[]).map((kind) => <option key={kind} value={kind}>{CATEGORY_LABELS[kind]}</option>)}
          </select>
        </label>}
        <label className="suggestion-select-all"><input type="checkbox" checked={allSelected} disabled={disabled || !selectable.length}
          onChange={(event) => onSelect(selectable.map((item) => item.id), event.target.checked)} /> Select all{tab !== "all" ? " in this category" : ""}</label>
        {tab === "organize" && destinations.length > 1 && <select aria-label="Filter by destination" value={destination}
          onChange={(event) => { setDestination(event.target.value); setVisible(PAGE_SIZE); }}>
          <option value="">All folders</option>{destinations.map((name) => <option key={name}>{name}</option>)}
        </select>}
        <details className="suggestions-view-options"><summary>View options</summary><FileViewSelector size={size} onChange={setSize} /></details>
      </div>
      {filtered.length ? <div key={`${fileKind}:${tab}`} className={`suggestions-list suggestions-fade file-grid file-grid-${size}`}>
        {filtered.slice(0, visible).map((item) => <SuggestionRow key={item.id} item={item}
          selected={selected.has(item.id)} disabled={disabled} load={load} showKind={!fileKind}
          onSelect={(checked) => onSelect([item.id], checked)}
          onDismiss={onDismiss ? () => onDismiss(item.id) : undefined}
          onReveal={onReveal ? () => onReveal(item.id) : undefined} managerLabel={managerLabel} />)}
        {visible < filtered.length && <button type="button" className="btn sm suggestions-show-more" onClick={() => setVisible((previous) => previous + PAGE_SIZE)}>Show more</button>}
      </div> : <div key={`${fileKind}:${tab}:empty`} className="suggestions-empty suggestions-fade">{tab === "duplicates" && !fileKind && emptyDuplicates ? emptyDuplicates : <p>No suggestions in this category.</p>}</div>}
      {footer}
    </div>
  </>;
}
