import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Lightbulb, X } from "lucide-react";
import type { BrowseFile } from "../lib/categoryFiles";
import { fmt } from "../lib/format";
import type { AssistantCategory, Suggestion } from "../lib/suggestions";
import { FilePreview, FileViewSelector, useFileViewSize } from "./FileVisuals";

type Tab = "all" | AssistantCategory;
const TABS: { id: Tab; label: string }[] = [
  { id: "all", label: "All Categories" }, { id: "organize", label: "Organize" },
  { id: "duplicates", label: "Duplicates" }, { id: "large", label: "Large Files" },
  { id: "temporary", label: "Temporary" }, { id: "old", label: "Old Files" },
];
const PAGE_SIZE = 30;

export interface SuggestionView extends Suggestion {
  category: AssistantCategory;
  file: BrowseFile;
  location: string;
}

const CATEGORY_LABELS = Object.fromEntries(TABS.map((tab) => [tab.id, tab.label])) as Record<Tab, string>;

function SuggestionRow({ item, selected, disabled, load, onSelect, onDismiss, onReveal, managerLabel, showCategory }: {
  item: SuggestionView;
  showCategory: boolean;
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
        {showCategory && <span className={`suggestion-category-chip cat-${item.category}`}>{CATEGORY_LABELS[item.category]}</span>}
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

export function SuggestionsList({ suggestions, selected, onSelect, disabled = false, load, onDismiss, onReveal, managerLabel, counts, emptyDuplicates, footer, initialCategory = "organize" }: {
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
  /** Category shown when the popup opens; defaults to file moves. */
  initialCategory?: Tab;
  emptyDuplicates?: ReactNode;
  footer?: ReactNode;
}) {
  const [tab, setTab] = useState<Tab>(initialCategory);
  const [destination, setDestination] = useState("");
  const [visible, setVisible] = useState(PAGE_SIZE);
  const [size, setSize] = useFileViewSize();
  const inTab = suggestions.filter((item) => tab === "all" || item.category === tab);
  const destinations = [...new Set(inTab.filter((item) => item.category === "organize").map((item) => item.destination))];
  const filtered = tab === "organize" && destination ? inTab.filter((item) => item.destination === destination) : inTab;
  const selectable = filtered.filter((item) => !item.disabled);
  const allSelected = selectable.length > 0 && selectable.every((item) => selected.has(item.id));
  const activate = (next: Tab) => { setTab(next); setDestination(""); setVisible(PAGE_SIZE); };
  const count = (id: Tab) => counts?.[id] ?? (id === "all" ? suggestions.length : suggestions.filter((suggestion) => suggestion.category === id).length);
  return <>
    <div>
      <div className="suggestions-controls">
        <label className="suggestions-category">
          <span className="sr">Suggestion category</span>
          <select aria-label="Suggestion category" value={tab} onChange={(event) => activate(event.target.value as Tab)}>
            {TABS.map((item) => <option key={item.id} value={item.id}>{item.label} ({count(item.id).toLocaleString()})</option>)}
          </select>
        </label>
        <label className="suggestion-select-all"><input type="checkbox" checked={allSelected} disabled={disabled || !selectable.length}
          onChange={(event) => onSelect(selectable.map((item) => item.id), event.target.checked)} /> Select all{tab !== "all" ? " in this category" : ""}</label>
        {tab === "organize" && destinations.length > 1 && <select aria-label="Filter by destination" value={destination}
          onChange={(event) => { setDestination(event.target.value); setVisible(PAGE_SIZE); }}>
          <option value="">All folders</option>{destinations.map((name) => <option key={name}>{name}</option>)}
        </select>}
        <details className="suggestions-view-options"><summary>View options</summary><FileViewSelector size={size} onChange={setSize} /></details>
      </div>
      {filtered.length ? <div key={tab} className={`suggestions-list suggestions-fade file-grid file-grid-${size}`}>
        {filtered.slice(0, visible).map((item) => <SuggestionRow key={item.id} item={item}
          selected={selected.has(item.id)} disabled={disabled} load={load} showCategory={tab === "all"}
          onSelect={(checked) => onSelect([item.id], checked)}
          onDismiss={onDismiss ? () => onDismiss(item.id) : undefined}
          onReveal={onReveal ? () => onReveal(item.id) : undefined} managerLabel={managerLabel} />)}
        {visible < filtered.length && <button type="button" className="btn sm suggestions-show-more" onClick={() => setVisible((previous) => previous + PAGE_SIZE)}>Show more</button>}
      </div> : <div key={tab} className="suggestions-empty suggestions-fade">{tab === "duplicates" && emptyDuplicates ? emptyDuplicates : <p>No suggestions in this category.</p>}</div>}
      {footer}
    </div>
  </>;
}
