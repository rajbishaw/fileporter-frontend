import { AlertTriangle, CheckCircle2, X, XCircle } from "lucide-react";

export interface NoticeState { tone: "ok" | "warn" | "err"; title: string; text?: string }

/** Result of an undo or a failed action, shown above the list until dismissed. */
export function Notice({ notice, onDismiss }: { notice: NoticeState; onDismiss: () => void }) {
  const Icon = notice.tone === "ok" ? CheckCircle2 : notice.tone === "warn" ? AlertTriangle : XCircle;
  return (
    <div className={`history-note ${notice.tone}`} role={notice.tone === "err" ? "alert" : "status"}>
      <Icon size={16} aria-hidden="true" />
      <div><b>{notice.title}</b>{notice.text && <span>{notice.text}</span>}</div>
      <button type="button" className="history-note-close" aria-label="Dismiss" onClick={onDismiss}><X size={14} aria-hidden="true" /></button>
    </div>
  );
}
