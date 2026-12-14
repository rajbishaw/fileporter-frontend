import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Archive, Clock, Copy, FolderInput, FolderOpen, HardDrive, Layers, Lightbulb, Sparkles, X, type LucideIcon } from "lucide-react";
import type { FileKind } from "@bindings/FileKind";
import { CATEGORY_LABELS, type BrowseFile } from "../lib/categoryFiles";
import { fmt } from "../lib/format";
import type { AssistantCategory, Suggestion } from "../lib/suggestions";
import { FilePreview, FileViewSelector, useFileViewSize } from "./FileVisuals";

type Tab = "all" | "savings" | AssistantCategory;
const TYPES: { id: Tab; label: string; icon: LucideIcon; blurb: string }[] = [
  { id: "all", label: "All categories", icon: Layers, blurb: "" },
  { id: "savings", label: "Storage savings", icon: Sparkles, blurb: "Files you could remove to free space" },
  { id: "organize", label: "File movement", icon: FolderInput, blurb: "Could be better organised" },
  { id: "duplicates", label: "Duplicate files", icon: Copy, blurb: "More than one copy found" },
  { id: "large", label: "Large files", icon: HardDrive, blurb: "Taking up significant space" },
  { id: "temporary", label: "Temporary files", icon: Clock, blurb: "Temporary or unfinished" },
  { id: "old", label: "Old files", icon: Archive, blurb: "Not changed in a long time" },
];
const TYPE_BY_ID = Object.fromEntries(TYPES.map((type) => [type.id, type])) as Record<Tab, (typeof TYPES)[number]>;
const DEFAULT_ORDER: AssistantCategory[] = ["organize", "duplicates", "large", "temporary", "old"];
const PAGE_SIZE = 30;

export interface SuggestionView extends Suggestion {
  category: AssistantCategory;
  file: BrowseFile;
  location: string;
}

function SuggestionRow({ item, selected, disabled, load, onSelect, onDismiss, onReveal, managerLabel, showKind, showType }: {
  item: SuggestionView;
  showKind: boolean;
  showType: boolean;
  selected: boolean;
  disabled: boolean;
  load: (id: string) => Promise<string | null>;
  onSelect: (checked: boolean) => void;
  onDismiss?: () => void;
  onReveal?: () => void;
  managerLabel?: string;
}) {
  const [leaving, setLeaving] = useState(false);
  const type = TYPE_BY_ID[item.category];
  const TypeIcon = type.icon;
  const detail = item.category === "organize" ? (item.disabled ? item.explanation : `Move to ${item.destination}`) : item.explanation;
  const dismiss = () => {
    if (!onDismiss) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { onDismiss(); return; }
    setLeaving(true);
    window.setTimeout(onDismiss, 180);
  };
  return <div className={`suggestion-item type-${item.category}${selected && !item.disabled ? " is-selected" : ""}${leaving ? " leaving" : ""}${item.disabled ? " is-disabled" : ""}`}>
    <input type="checkbox" className="suggestion-check" aria-label={`Select ${item.name}`} checked={selected && !item.disabled} disabled={disabled || !!item.disabled}
      onChange={(event) => onSelect(event.target.checked)} />
    <FilePreview file={item.file} load={load} />
    <div className="suggestion-content">
      <div className="suggestion-item-heading">
        <strong title={item.name}>{item.name}</strong>
        {showType && <span className={`suggestion-type type-${item.category}`}><TypeIcon size={11} strokeWidth={2.2} aria-hidden="true" />{type.label}</span>}
      </div>
      <div className="suggestion-detail" title={item.explanation}>{detail}</div>
      <div className="suggestion-info">{item.location}{item.category !== "organize" && <> · {fmt(item.file.size)}</>}</div>
      {item.warning && <div className="suggestion-warning">{item.warning}</div>}
    </div>
    <div className="suggestion-actions">
      {onReveal && item.category !== "organize" && <button type="button" className="suggestion-icon-btn" disabled={disabled} onClick={onReveal}
        aria-label={`Show ${item.name} in ${managerLabel ?? "file manager"}`} title={`Show in ${managerLabel ?? "file manager"}`}><FolderOpen size={14} aria-hidden="true" /></button>}
      {onDismiss && <button type="button" className="suggestion-icon-btn" disabled={disabled || leaving} onClick={dismiss}
        aria-label={`Not now: ${item.name}`} title="Not now"><X size={14} aria-hidden="true" /></button>}
    </div>
    {showKind && <span className="suggestion-kind-slot"><span className={`suggestion-kind-chip kind-${item.file.kind}`}>{CATEGORY_LABELS[item.file.kind]}</span></span>}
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
        <div className="suggestions-title"><span className="suggestions-title-icon"><Lightbulb size={16} aria-hidden="true" /></span><div><h2 id="suggestions-title">Suggestions</h2><p className="small muted">Ways to tidy up and free space. Nothing changes until you confirm.</p></div></div>
        <button type="button" className="suggestions-close" aria-label="Close suggestions" disabled={dismissDisabled} onClick={onClose}><X size={20} aria-hidden="true" /></button>
      </div>
      {children}
    </dialog>,
    document.body,
  );
}

export function SuggestionsSummary({ count, bytes }: { count: number; bytes: number }) {
  return <div className="suggestions-summary" aria-label="Suggestions summary">
    <span><strong>{count.toLocaleString()}</strong> {count === 1 ? "file" : "files"}</span>
    <span><strong>{fmt(bytes)}</strong> identified</span>
  </div>;
}

interface SavingsGroup { id: "duplicates" | "large"; items: SuggestionView[]; bytes: number }

/**
 * Duplicate copies and large files from the backend's suggestions, each file counted once: a large file that is
 * also an extra duplicate copy stays under Duplicates, so the totals never add the same bytes twice.
 */
function savingsGroups(suggestions: SuggestionView[]): SavingsGroup[] {
  const bySize = (a: SuggestionView, b: SuggestionView) => b.file.size - a.file.size || a.name.localeCompare(b.name);
  const duplicates = suggestions.filter((item) => item.category === "duplicates");
  const duplicateFiles = new Set(duplicates.map((item) => item.file.id));
  const large = suggestions.filter((item) => item.category === "large" && !duplicateFiles.has(item.file.id));
  return ([["duplicates", duplicates], ["large", large]] as const)
    .map(([id, items]) => ({ id, items: [...items].sort(bySize), bytes: items.reduce((total, item) => total + item.file.size, 0) }))
    .filter((group) => group.items.length)
    .sort((a, b) => b.bytes - a.bytes);
}

const SAVINGS_NOTES: Record<SavingsGroup["id"], { tone: string; label: string; hint: string }> = {
  duplicates: { tone: "ok", label: "Safe to remove", hint: "Extra copies; one copy of each file is kept." },
  large: { tone: "warn", label: "Review first", hint: "These may be your only copies." },
};

export function SuggestionsList({ suggestions: allSuggestions, selected, onSelect, disabled = false, load, onDismiss, onReveal, managerLabel, counts: totals, emptyDuplicates, footer, fileKind = "", onFileKindChange, loading = false, initialTab }: {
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
  /** Suggestions are still being generated. */
  loading?: boolean;
  /** View to open on, e.g. Storage savings from Overview. */
  initialTab?: Tab;
}) {
  const suggestions = fileKind ? allSuggestions.filter((item) => item.file.kind === fileKind) : allSuggestions;
  // Backend totals cover every file; once filtered, count what is loaded.
  const counts = fileKind ? undefined : totals;
  const savings = savingsGroups(suggestions);
  const savingsItems = savings.flatMap((group) => group.items);
  const savingsBytes = savings.reduce((total, group) => total + group.bytes, 0);
  const count = (id: Tab) => id === "savings" ? savingsItems.length
    : counts?.[id] ?? (id === "all" ? suggestions.length : suggestions.filter((item) => item.category === id).length);
  // Until the user picks a type, open on the requested view or the first type that has suggestions; the choice then stays while the dialog is open.
  const [chosen, setChosen] = useState<Tab | null>(initialTab ?? null);
  const tab: Tab = chosen ?? DEFAULT_ORDER.find((id) => count(id) > 0) ?? "organize";
  const [destination, setDestination] = useState("");
  const [visible, setVisible] = useState(PAGE_SIZE);
  const [size, setSize] = useFileViewSize();
  const inTab = tab === "savings" ? savingsItems : suggestions.filter((item) => tab === "all" || item.category === tab);
  const destinations = [...new Set(inTab.filter((item) => item.category === "organize").map((item) => item.destination))];
  const filtered = tab === "organize" && destination ? inTab.filter((item) => item.destination === destination) : inTab;
  const selectable = filtered.filter((item) => !item.disabled);
  const selectedHere = selectable.filter((item) => selected.has(item.id)).length;
  const allSelected = selectable.length > 0 && selectedHere === selectable.length;
  const activate = (next: Tab) => { setChosen(next); setDestination(""); setVisible(PAGE_SIZE); };
  const current = TYPE_BY_ID[tab];
  return <>
    <div className="suggestions-controls">
      <label className="suggestions-type">
        <span className="sr">Suggestion type</span>
        <select aria-label="Suggestion type" value={tab} onChange={(event) => activate(event.target.value as Tab)}>
          {TYPES.map((item) => <option key={item.id} value={item.id}>{item.label} ({count(item.id).toLocaleString()})</option>)}
        </select>
      </label>
      {onFileKindChange && <label className="suggestions-file-kind">
        <span className="sr">Show suggestions for</span>
        <select aria-label="Show suggestions for" value={fileKind} onChange={(event) => { onFileKindChange(event.target.value as FileKind | ""); setVisible(PAGE_SIZE); setDestination(""); }}>
          <option value="">All files</option>
          {(Object.keys(CATEGORY_LABELS) as FileKind[]).map((kind) => <option key={kind} value={kind}>{CATEGORY_LABELS[kind]}</option>)}
        </select>
      </label>}
      {tab === "organize" && destinations.length > 1 && <select aria-label="Filter by destination" value={destination}
        onChange={(event) => { setDestination(event.target.value); setVisible(PAGE_SIZE); }}>
        <option value="">All folders</option>{destinations.map((name) => <option key={name}>{name}</option>)}
      </select>}
      <span className="flex-1"></span>
      <details className="suggestions-view-options"><summary>View</summary><FileViewSelector size={size} onChange={setSize} /></details>
    </div>
    <div className="suggestions-listbar">
      <label className="suggestion-select-all"><input type="checkbox" checked={allSelected} disabled={disabled || !selectable.length}
        ref={(input) => { if (input) input.indeterminate = selectedHere > 0 && !allSelected; }}
        onChange={(event) => onSelect(selectable.map((item) => item.id), event.target.checked)} /> {selectedHere ? `${selectedHere} of ${selectable.length} selected` : "Select all"}</label>
      {tab !== "all" && tab !== "savings" && <span className="suggestions-blurb">{current.blurb}</span>}
      {tab === "savings" && <>
        <span className="suggestions-blurb">{savingsItems.length ? <><b>{fmt(savingsBytes)}</b> recoverable</> : current.blurb}</span>
        <button type="button" className="btn sm ghost suggestions-all" onClick={() => activate("all")}>All suggestions</button>
      </>}
    </div>
    {loading && !filtered.length ? <div className="suggestions-list file-grid file-grid-small" role="status" aria-label="Finding suggestions">
      {Array.from({ length: 4 }, (_, index) => <div key={index} className="suggestion-item suggestion-skeleton"><span /><span /></div>)}
    </div> : tab === "savings" && filtered.length ? <div key={`${fileKind}:savings`} className="savings-groups suggestions-fade">
      {savings.map((group) => {
        const type = TYPE_BY_ID[group.id];
        const TypeIcon = type.icon;
        const note = SAVINGS_NOTES[group.id];
        return <section key={group.id} className="savings-group" aria-label={`${type.label}, ${fmt(group.bytes)} recoverable`}>
          <header className="savings-group-head">
            <span className={`suggestion-type type-${group.id}`}><TypeIcon size={11} strokeWidth={2.2} aria-hidden="true" />{type.label}</span>
            <span className="savings-count">{group.items.length.toLocaleString()} {group.items.length === 1 ? "file" : "files"} · <b>{fmt(group.bytes)}</b></span>
            <span className={`savings-note tone-${note.tone}`} title={note.hint}>{note.label}</span>
            <span className="savings-hint">{note.hint}</span>
          </header>
          <div className={`suggestions-list file-grid file-grid-${size}`}>
            {group.items.slice(0, visible).map((item) => <SuggestionRow key={item.id} item={item}
              selected={selected.has(item.id)} disabled={disabled} load={load} showKind={!fileKind} showType={false}
              onSelect={(checked) => onSelect([item.id], checked)}
              onDismiss={onDismiss ? () => onDismiss(item.id) : undefined}
              onReveal={onReveal ? () => onReveal(item.id) : undefined} managerLabel={managerLabel} />)}
          </div>
        </section>;
      })}
      {savings.some((group) => visible < group.items.length) && <button type="button" className="btn sm suggestions-show-more" onClick={() => setVisible((previous) => previous + PAGE_SIZE)}>Show more</button>}
    </div> : filtered.length ? <div key={`${fileKind}:${tab}`} className={`suggestions-list suggestions-fade file-grid file-grid-${size}`}>
      {filtered.slice(0, visible).map((item) => <SuggestionRow key={item.id} item={item}
        selected={selected.has(item.id)} disabled={disabled} load={load} showKind={!fileKind} showType={tab === "all"}
        onSelect={(checked) => onSelect([item.id], checked)}
        onDismiss={onDismiss ? () => onDismiss(item.id) : undefined}
        onReveal={onReveal ? () => onReveal(item.id) : undefined} managerLabel={managerLabel} />)}
      {visible < filtered.length && <button type="button" className="btn sm suggestions-show-more" onClick={() => setVisible((previous) => previous + PAGE_SIZE)}>Show more</button>}
    </div> : <div key={`${fileKind}:${tab}:empty`} className="suggestions-empty suggestions-fade">
      {(tab === "duplicates" || tab === "savings") && !fileKind && emptyDuplicates ? emptyDuplicates
        : tab === "savings" ? <><b>No space to recover</b><p>There are no duplicate or large-file suggestions for this folder right now.</p></>
        : <><b>{allSuggestions.length ? "Nothing here" : "You’re all tidy"}</b><p>{allSuggestions.length ? "No suggestions match this type and file category." : "There are no suggestions for this folder right now."}</p></>}
    </div>}
    {footer}
  </>;
}
