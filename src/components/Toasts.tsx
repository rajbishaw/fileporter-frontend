import { useApp } from "../state/AppContext";

export function Toasts() {
  const { toasts, dismissToast } = useApp();
  return (
    <div className="toasts">
      {toasts.map((t) => (
        <div className="toast" key={t.id}>
          <span className="flex-1">{t.msg}</span>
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
