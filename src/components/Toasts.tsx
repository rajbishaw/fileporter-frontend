import type { CSSProperties } from "react";
import { CheckCircle2 } from "lucide-react";
import { useApp } from "../state/AppContext";

export function Toasts() {
  const { toasts, dismissToast } = useApp();
  return (
    <div className="toasts">
      {toasts.map((t) => (
        <div className={t.tone ? `toast ${t.tone}` : "toast"} key={t.id} role={t.tone ? "status" : undefined} style={{ "--toast-ms": `${t.ms}ms` } as CSSProperties}>
          {t.tone === "ok" && <CheckCircle2 size={18} strokeWidth={2} aria-hidden="true" className="toast-icon" />}
          <span className="flex-1">{t.detail ? <><b className="toast-title">{t.msg}</b><span className="toast-detail">{t.detail}</span></> : t.msg}</span>
          {t.action && (
            <button
              onClick={() => {
                t.fn?.();
                dismissToast(t.id);
              }}
            >
              {t.action}
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
