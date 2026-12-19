import { useEffect, useId, useRef } from "react";

export interface UndoRequest {
  entryKey: string;
  title: string;
  /** Put back only these files (from the detail view). */
  itemIds?: string[];
}

/** "Undo …?" confirmation. Native modal dialog: traps focus, Escape cancels. */
export function UndoConfirm({ request, starting, onCancel, onConfirm }: {
  request: UndoRequest | null;
  starting: boolean;
  onCancel: () => void;
  onConfirm: (request: UndoRequest) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const primary = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  const titleId = useId();
  const textId = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (request && !dialog.open) {
      returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      if (typeof dialog.showModal === "function") dialog.showModal();
      else dialog.setAttribute("open", "");
      primary.current?.focus();
    } else if (!request && dialog.open) {
      dialog.close();
      const target = returnFocus.current;
      returnFocus.current = null;
      if (target?.isConnected && !(target instanceof HTMLButtonElement && target.disabled)) target.focus();
    }
  }, [request]);

  const count = request?.itemIds?.length ?? 0;
  return (
    <dialog ref={ref} className="history-dialog" aria-labelledby={titleId} aria-describedby={textId}
      onCancel={(e) => { e.preventDefault(); if (!starting) onCancel(); }}
      onClick={(e) => { if (e.target === e.currentTarget && !starting) onCancel(); }}>
      {request && <div className="history-dialog-body">
        <h2 id={titleId}>{count ? `Put back ${count.toLocaleString()} selected ${count === 1 ? "file" : "files"}?` : `Undo “${request.title}”?`}</h2>
        <p id={textId}>Files are restored only where it’s still safe to do so. Anything that changed since stays as it is.</p>
        <div className="history-dialog-foot">
          <button type="button" className="btn" disabled={starting} onClick={onCancel}>Keep it</button>
          <button type="button" className="btn pri" ref={primary} disabled={starting} onClick={() => onConfirm(request)}>
            {starting ? "Starting…" : count ? "Put back" : "Undo"}
          </button>
        </div>
      </div>}
    </dialog>
  );
}
