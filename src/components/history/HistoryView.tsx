import { useEffect, useId, useMemo, useState, type ReactNode } from "react";
import { ChevronDown, History as HistoryIcon, Info, RotateCw, Search, SearchX, TriangleAlert, Undo2, X } from "lucide-react";
import "../../styles/history.css";
import { FILTER_LABELS, groupByDay, relativeTime, type HistoryEntryView, type HistoryFilter } from "./feed";
import { ENTRY_ICONS, StatusText } from "./icons";
import { UndoConfirm, type UndoRequest } from "./UndoConfirm";

export interface UndoProgress { entryKey: string; text: string; onCancel?: () => void }

export interface HistoryViewProps {
  retention: string;
  /** null until the first load finishes. */
  entries: HistoryEntryView[] | null;
  /** Failure of the list itself (never shown as "empty"). */
  error: string | null;
  onRetry: () => void;
  filter: HistoryFilter;
  filters: HistoryFilter[];
  onFilter: (filter: HistoryFilter) => void;
  query: string;
  onQuery: (query: string) => void;
  hasMore: boolean;
  loadingMore: boolean;
  onLoadMore: () => void;
  /** Undo running right now (only one at a time). */
  undoing: UndoProgress | null;
  confirm: UndoRequest | null;
  confirmStarting: boolean;
  onAskUndo: (request: UndoRequest) => void;
  onCancelUndo: () => void;
  onConfirmUndo: (request: UndoRequest) => void;
  onRetryTransfer: (entry: HistoryEntryView) => void;
  retryingKey?: string | null;
  renderDetail: (entry: HistoryEntryView) => ReactNode;
  notice?: ReactNode;
  footer?: ReactNode;
  headExtra?: ReactNode;
}

function Row({ entry, open, onToggle, props, now }: { entry: HistoryEntryView; open: boolean; onToggle: () => void; props: HistoryViewProps; now: number }) {
  const panelId = useId();
  const reasonId = useId();
  const Icon = ENTRY_ICONS[entry.icon];
  const busy = props.undoing?.entryKey === entry.key;
  const when = new Date(entry.at);
  const cantUndo = !entry.undoable && entry.status?.icon === "info" && !!entry.undoReason;
  return (
    <li className={`history-row${open ? " open" : ""}${entry.undone ? " undone" : ""}`}>
      <div className="history-line">
        <button type="button" className="history-main" aria-expanded={open} aria-controls={panelId} onClick={onToggle}
          aria-describedby={cantUndo ? reasonId : undefined}>
          <Icon size={17} className="history-icon" aria-hidden="true" />
          <span className="history-text">
            <b>{entry.title}</b>
            <span>{entry.detail}</span>
          </span>
          <time className="history-time" dateTime={when.toISOString()} title={when.toLocaleString()}>{relativeTime(entry.at, now)}</time>
          <ChevronDown size={15} className="history-chev" aria-hidden="true" />
        </button>
        <div className="history-end">
          {busy ? <>
            <span className="history-status mut" role="status"><span className="history-spinner" aria-hidden="true" /><span>{props.undoing?.text}</span></span>
            {props.undoing?.onCancel && <button type="button" className="btn sm" onClick={props.undoing.onCancel} aria-label={`Stop undoing ${entry.title}`}>Stop</button>}
          </>
            : entry.undoable ? (
              <button type="button" className="btn sm history-undo" disabled={!!props.undoing || props.confirmStarting}
                aria-label={`Undo ${entry.title}`} onClick={() => props.onAskUndo({ entryKey: entry.key, title: entry.title })}>
                <Undo2 size={14} aria-hidden="true" />Undo
              </button>
            ) : cantUndo ? (
              <button type="button" className="history-cant" aria-expanded={open} aria-controls={panelId} onClick={onToggle}
                aria-label={`Can’t undo ${entry.title}. ${open ? "Hide" : "Show"} why`}>
                <Info size={14} aria-hidden="true" />Can’t undo
              </button>
            ) : entry.status ? <StatusText status={entry.status} /> : null}
          {entry.retryLabel && (
            <button type="button" className="btn sm" disabled={props.retryingKey === entry.key} onClick={() => props.onRetryTransfer(entry)}
              aria-label={`${entry.retryLabel}: ${entry.title}`}>
              <RotateCw size={13} aria-hidden="true" />{props.retryingKey === entry.key ? "Starting…" : entry.retryLabel}
            </button>
          )}
        </div>
      </div>
      {cantUndo && !open && <span id={reasonId} className="sr">{entry.undoReason}</span>}
      {open && (
        <div id={panelId} className="history-panel" role="region" aria-label={`Details: ${entry.title}`}>
          {!entry.undoable && entry.undoReason && (
            <p className="history-reason" id={reasonId}><Info size={14} aria-hidden="true" /><span><b>Can’t undo.</b> {entry.undoReason}</span></p>
          )}
          {props.renderDetail(entry)}
        </div>
      )}
    </li>
  );
}

export function HistoryView(props: HistoryViewProps) {
  const { entries, error, filter, query } = props;
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);
  const groups = useMemo(() => entries ? groupByDay(entries, now) : [], [entries, now]);
  const filtered = filter !== "all" || !!query.trim();
  const clear = () => { props.onFilter("all"); props.onQuery(""); };

  let body: ReactNode;
  if (error && !entries?.length) {
    body = (
      <div className="history-state" role="alert">
        <TriangleAlert size={28} aria-hidden="true" />
        <b>Couldn’t load your history</b>
        <span>{error}</span>
        <button type="button" className="btn" onClick={props.onRetry}>Try again</button>
      </div>
    );
  } else if (!entries) {
    body = (
      <div className="history-skeleton" aria-busy="true" aria-label="Loading history">
        <span className="history-day-skel" />
        {Array.from({ length: 6 }, (_, index) => <div key={index} className="history-skel-row"><i /><span><em /><em /></span></div>)}
      </div>
    );
  } else if (!entries.length) {
    body = filtered ? (
      <div className="history-state">
        <SearchX size={28} aria-hidden="true" />
        <b>No matching activity</b>
        <span>Try another search or filter.</span>
        <button type="button" className="btn" onClick={clear}>Clear filters</button>
      </div>
    ) : (
      <div className="history-state">
        <HistoryIcon size={28} aria-hidden="true" />
        <b>No history yet</b>
        <span>Cleanups, moves and transfers show up here, and most can be undone.</span>
      </div>
    );
  } else {
    body = (
      <>
        {groups.map((group) => (
          <section key={group.label} className="history-group" aria-label={group.label}>
            <h2 className="history-day">{group.label}</h2>
            <ul className="history-list">
              {group.entries.map((entry) => (
                <Row key={entry.key} entry={entry} now={now} props={props} open={openKey === entry.key}
                  onToggle={() => setOpenKey((key) => key === entry.key ? null : entry.key)} />
              ))}
            </ul>
          </section>
        ))}
        {error && (
          <p className="history-inline-error" role="alert">
            <TriangleAlert size={14} aria-hidden="true" /><span>Couldn’t load older entries. {error}</span>
            <button type="button" className="btn sm" onClick={props.onLoadMore}>Try again</button>
          </p>
        )}
        {props.hasMore && !error && (
          <div className="history-load-more">
            <button type="button" className="btn sm" disabled={props.loadingMore} onClick={props.onLoadMore}>
              {props.loadingMore ? "Loading…" : "Show older activity"}
            </button>
          </div>
        )}
      </>
    );
  }

  return (
    <div className="history-page">
      <header className="history-head">
        <div>
          <h1>History</h1>
          <p>{props.retention}</p>
        </div>
        {props.headExtra}
      </header>
      {props.notice}
      <div className="history-tools" role="search">
        <label className="history-search">
          <Search size={14} aria-hidden="true" />
          <input type="search" placeholder="Search history" aria-label="Search history" value={query}
            onChange={(e) => props.onQuery(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Escape" && query) { e.preventDefault(); props.onQuery(""); } }} />
          {query && <button type="button" className="history-search-clear" aria-label="Clear search" onClick={() => props.onQuery("")}><X size={13} aria-hidden="true" /></button>}
        </label>
        <div className="history-chips" role="group" aria-label="Show">
          {props.filters.map((key) => (
            <button key={key} type="button" className={`history-chip${filter === key ? " on" : ""}`} aria-pressed={filter === key}
              onClick={() => props.onFilter(key)}>{FILTER_LABELS[key]}</button>
          ))}
        </div>
      </div>
      <p className="sr" role="status">{entries && filtered ? `${entries.length.toLocaleString()} ${entries.length === 1 ? "entry" : "entries"} shown` : ""}</p>
      <div className="history-body" aria-busy={!entries && !error}>{body}</div>
      {props.footer}
      <UndoConfirm request={props.confirm} starting={props.confirmStarting} onCancel={props.onCancelUndo} onConfirm={props.onConfirmUndo} />
    </div>
  );
}
