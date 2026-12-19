import { useEffect, useRef } from "react";

/** Fired by the app shell for ⌘ + Delete (Ctrl + Delete on Windows), outside text fields and dialogs. */
export const REMOVE_SELECTED_EVENT = "fileporter:remove-selected";

export const requestRemoveSelected = () => window.dispatchEvent(new Event(REMOVE_SELECTED_EVENT));

/**
 * Runs `handler` on the remove shortcut while `enabled`. Pages open their own confirmation for the current
 * selection; nothing is removed without it. Pass `enabled` false while the page is hidden (kept-mounted panes).
 */
export function useRemoveShortcut(handler: () => void, enabled = true) {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => {
    if (!enabled) return;
    const run = () => ref.current();
    window.addEventListener(REMOVE_SELECTED_EVENT, run);
    return () => window.removeEventListener(REMOVE_SELECTED_EVENT, run);
  }, [enabled]);
}
